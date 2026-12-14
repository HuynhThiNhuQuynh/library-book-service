import {createHash} from 'node:crypto';
import {transaction} from '../db.js';
import {ApiError} from '../errors.js';

const ordered=items=>[...items].sort((a,b)=>a.bookId-b.bookId);
const signature=items=>JSON.stringify(ordered(items).map(i=>({bookId:i.bookId,quantity:i.quantity})));
const conflict=message=>new ApiError(409,message);
const version=value=>{
  const n=Number(value);
  if(!Number.isSafeInteger(n))throw conflict('Phiên bản sách vượt giới hạn API.');
  return n;
};
export function stockService(pool,config) {
  const advisory=(c,key)=>c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[key]);
  async function lockBooks(c,items) {
    const rows=(await c.query('SELECT * FROM books WHERE id=ANY($1::int[]) ORDER BY id FOR UPDATE',[items.map(i=>i.bookId)])).rows;
    if(rows.length!==items.length)throw new ApiError(404,'Một hoặc nhiều sách không tồn tại.');
    return new Map(rows.map(b=>[b.id,b]));
  }
  const detail=(c,id)=>c.query(`SELECT bookid AS "bookId",quantity,rentalpricesnapshot::float8 AS "rentalPrice",
    depositpricesnapshot::float8 AS "depositPrice" FROM stockreservationitems WHERE reservationid=$1 ORDER BY bookid`,[id]).then(r=>r.rows);
  async function unhold(c,r,status,reason) {
    const items=await detail(c,r.id);
    await lockBooks(c,items);
    for(const i of items)await c.query('UPDATE books SET reservedquantity=reservedquantity-$2,version=version+1,updatedat=now() WHERE id=$1',[i.bookId,i.quantity]);
    await c.query('UPDATE stockreservations SET status=$2,releasedat=now(),releasereason=$3 WHERE id=$1',[r.id,status,reason]);
    return {reservationId:r.id,status,items:items.map(i=>({bookId:i.bookId,releasedQuantity:i.quantity}))};
  }
  return {
    async reserve(input) {
      const items=ordered(input.items);
      const fingerprint=createHash('sha256').update(JSON.stringify({userId:input.userId,items})).digest('hex');
      return transaction(pool,async c=>{
        await advisory(c,`reserve:${input.requestId}`);
        let r=(await c.query('SELECT * FROM stockreservations WHERE requestid=$1 FOR UPDATE',[input.requestId])).rows[0];
        if(r) {
          if(r.requestfingerprint!==fingerprint)throw conflict('requestId đã được dùng cho nội dung khác.');
          if(r.status==='HELD'&&r.expiresat&&new Date(r.expiresat)<=new Date()) {
            await unhold(c,r,'EXPIRED','RESERVATION_EXPIRED');r.status='EXPIRED';
          }
          const snapshot=r.reserveresult || {reservationId:r.id,expiresAt:r.expiresat,items:await detail(c,r.id)};
          return {...snapshot,status:r.status};
        }
        const books=await lockBooks(c,items);
        for(const i of items) {
          const b=books.get(i.bookId);
          if(b.status!=='ACTIVE'||version(b.version)!==i.version||b.availablequantity-b.reservedquantity<i.quantity)
            throw conflict('Sách ngừng lưu hành, hết kho hoặc version đã thay đổi.');
        }
        const ttl=config.reservationTtlSeconds || 0;
        r=(await c.query(`INSERT INTO stockreservations(requestid,requestfingerprint,userid,status,expiresat)
          VALUES($1,$2,$3,'HELD',CASE WHEN $4::int>0 THEN now()+make_interval(secs=>$4::int) ELSE NULL END) RETURNING *`,[input.requestId,fingerprint,input.userId,ttl])).rows[0];
        const result={reservationId:r.id,status:'HELD',expiresAt:r.expiresat,items:[]};
        for(const i of items) {
          const b=books.get(i.bookId);
          await c.query(`INSERT INTO stockreservationitems(reservationid,bookid,quantity,rentalpricesnapshot,depositpricesnapshot) VALUES($1,$2,$3,$4,$5)`,[r.id,i.bookId,i.quantity,b.rentalprice,b.depositprice]);
          const updated=(await c.query('UPDATE books SET reservedquantity=reservedquantity+$2,version=version+1,updatedat=now() WHERE id=$1 RETURNING version',[i.bookId,i.quantity])).rows[0];
          result.items.push({bookId:i.bookId,quantity:i.quantity,rentalPrice:Number(b.rentalprice),depositPrice:Number(b.depositprice),version:version(updated.version)});
        }
        await c.query('UPDATE stockreservations SET reserveresult=$2 WHERE id=$1',[r.id,result]);
        return result;
      });
    },
    async release(input) {
      return transaction(pool,async c=>{
        const r=(await c.query('SELECT * FROM stockreservations WHERE id=$1 FOR UPDATE',[input.reservationId])).rows[0];
        if(!r)throw new ApiError(404,'Reservation không tồn tại.');
        if(r.status==='COMMITTED')throw conflict('Reservation đã xuất kho; cần nghiệp vụ trả riêng.');
        if(['RELEASED','EXPIRED'].includes(r.status))return {reservationId:r.id,status:r.status,items:(await detail(c,r.id)).map(i=>({bookId:i.bookId,releasedQuantity:i.quantity}))};
        const expired=r.expiresat&&new Date(r.expiresat)<=new Date();
        return unhold(c,r,expired?'EXPIRED':'RELEASED',expired?'RESERVATION_EXPIRED':input.reason);
      });
    },
    async apply(input) {
      const items=ordered(input.items),isBorrow=input.transactionType==='BORROW';
      const result=await transaction(pool,async c=>{
        // Serialize BORROW and RETURN of the same ticket, including first-time calls.
        await advisory(c,`ticket:${input.referenceId}`);
        const r=(await c.query(`SELECT * FROM stockreservations WHERE ${isBorrow?'id':'borrowticketid'}=$1 FOR UPDATE`,[isBorrow?input.reservationId:input.referenceId])).rows[0];
        const previous=(await c.query('SELECT * FROM inventorylogs WHERE referenceid=$1 AND transactiontype=$2 ORDER BY bookid',[input.referenceId,input.transactionType])).rows;
        if(previous.length) {
          if(signature(previous.map(l=>({bookId:l.bookid,quantity:Math.abs(l.changequantity)})))!==signature(items))throw conflict('Retry khác tập sách hoặc số lượng.');
          if(isBorrow&&(!r||r.borrowticketid!==input.referenceId||r.status!=='COMMITTED'))throw conflict('Sai reservation của phiếu.');
          if(previous[0].operationresult)return previous[0].operationresult;
          return {referenceId:input.referenceId,transactionType:input.transactionType,...(isBorrow?{reservationId:r.id}:{}),status:isBorrow?'COMMITTED':'RETURNED',items:previous.map(l=>({bookId:l.bookid,changeQuantity:l.changequantity,availableQuantity:l.newavailable}))};
        }
        if(isBorrow) {
          if(!r)throw new ApiError(404,'Reservation không tồn tại.');
          if(r.status!=='HELD')throw conflict('Reservation không còn HELD.');
          if(r.expiresat&&new Date(r.expiresat)<=new Date()) {
            await unhold(c,r,'EXPIRED','RESERVATION_EXPIRED');return {expired:true};
          }
          if(signature(await detail(c,r.id))!==signature(items))throw conflict('Phải xuất đủ items của reservation.');
          if((await c.query('SELECT id FROM stockreservations WHERE borrowticketid=$1',[input.referenceId])).rowCount)throw conflict('Phiếu đã gắn reservation khác.');
        } else {
          const borrowed=(await c.query("SELECT bookid,changequantity FROM inventorylogs WHERE referenceid=$1 AND transactiontype='BORROW' ORDER BY bookid",[input.referenceId])).rows;
          if(!borrowed.length||signature(borrowed.map(l=>({bookId:l.bookid,quantity:-l.changequantity})))!==signature(items))throw conflict('RETURN phải khớp đầy đủ lần BORROW của phiếu.');
        }
        const books=await lockBooks(c,items);
        const response={referenceId:input.referenceId,transactionType:input.transactionType,...(isBorrow?{reservationId:r.id}:{}),status:isBorrow?'COMMITTED':'RETURNED',items:[]};
        for(const i of items) {
          const b=books.get(i.bookId),change=isBorrow?-i.quantity:i.quantity;
          if(isBorrow&&(b.status!=='ACTIVE'||b.reservedquantity<i.quantity||b.availablequantity<i.quantity))throw conflict('Sách không thể xuất kho.');
          if(!isBorrow&&b.availablequantity+i.quantity>b.totalquantity)throw conflict('Trả vượt tổng kho.');
          const updated=(await c.query(`UPDATE books SET availablequantity=availablequantity+$2,reservedquantity=reservedquantity-$3,version=version+1,updatedat=now()
            WHERE id=$1 RETURNING availablequantity,reservedquantity,version`,[i.bookId,change,isBorrow?i.quantity:0])).rows[0];
          await c.query(`INSERT INTO inventorylogs(bookid,changequantity,previousavailable,newavailable,transactiontype,referenceid,note)
            VALUES($1,$2,$3,$4,$5,$6,$7)`,[i.bookId,change,b.availablequantity,updated.availablequantity,input.transactionType,input.referenceId,input.note??null]);
          response.items.push({bookId:i.bookId,changeQuantity:change,availableQuantity:updated.availablequantity,reservedQuantity:updated.reservedquantity,availableToBorrow:updated.availablequantity-updated.reservedquantity,version:version(updated.version)});
        }
        if(isBorrow)await c.query("UPDATE stockreservations SET status='COMMITTED',borrowticketid=$2,committedat=now() WHERE id=$1",[r.id,input.referenceId]);
        // Store a complete operation response on its first log, atomically with the stock.
        await c.query(`UPDATE inventorylogs SET operationresult=$3 WHERE referenceid=$1 AND transactiontype=$2 AND bookid=$4`,[input.referenceId,input.transactionType,response,items[0].bookId]);
        return response;
      });
      if(result.expired)throw conflict('Reservation đã hết hạn và đã nhả kho.');
      return result;
    },
    async expire() {
      const ids=(await pool.query("SELECT id FROM stockreservations WHERE status='HELD' AND expiresat<=now() ORDER BY id LIMIT 100")).rows;
      for(const r of ids)await this.release({reservationId:r.id,reason:'RESERVATION_EXPIRED'}).catch(e=>{if(e.status!==409)throw e;});
      return ids.length;
    }
  };
}
