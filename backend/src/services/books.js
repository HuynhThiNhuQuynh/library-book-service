import { transaction } from '../db.js';
import { ApiError } from '../errors.js';

const bookSelect = `SELECT b.id, b.title, b.isbn, b.price::float8 AS price,
 b.publicationyear AS "publicationYear", b.pagecount AS "pageCount", b.language,
 b.summary, b.coverurl AS "coverUrl", b.status, b.totalquantity AS "totalQuantity",
 b.availablequantity AS "availableQuantity", b.createdat AS "createdAt", b.updatedat AS "updatedAt",
 b.reservedquantity AS "reservedQuantity",b.availablequantity-b.reservedquantity AS "availableToBorrow",b.version::float8 AS version,
 b.rentalprice::float8 AS "rentalPrice",b.depositprice::float8 AS "depositPrice",
 (e.id IS NOT NULL) AS "hasEbook",e.accesslevel AS "ebookAccessLevel",e.totalpages AS "ebookTotalPages",
 json_build_object('id', c.id, 'name', c.name) AS category,
 json_build_object('id', p.id, 'name', p.name) AS publisher,
 COALESCE((SELECT json_agg(json_build_object('id', a.id, 'name', a.name, 'role', ba.authorrole) ORDER BY a.id)
   FROM bookauthors ba JOIN authors a ON a.id = ba.authorid WHERE ba.bookid = b.id), '[]') AS authors,
 (SELECT json_build_object('average', COALESCE(round(avg(r.rating), 2), 0), 'totalReviews', count(*))
   FROM reviews r WHERE r.bookid = b.id AND r.ishidden = false) AS rating
 FROM books b JOIN categories c ON c.id = b.categoryid JOIN publishers p ON p.id = b.publisherid LEFT JOIN ebookfiles e ON e.bookid=b.id`;

const logColumns = `id, bookid AS "bookId", changequantity AS "changeQuantity", previousavailable AS "previousAvailable",
 newavailable AS "newAvailable", transactiontype AS "transactionType", referenceid AS "referenceId", note, createdat AS "createdAt"`;
const reviewColumns = `id, bookid AS "bookId", userid AS "userId", rating, comment, ishidden AS "isHidden", createdat AS "createdAt", updatedat AS "updatedAt"`;

export function bookService(pool) {
  async function requireBook(client, id, lock = false, active = false) {
    const { rows } = await client.query(`SELECT * FROM books WHERE id = $1${active ? " AND status = 'ACTIVE'" : ''}${lock ? ' FOR UPDATE' : ''}`, [id]);
    if (!rows[0]) throw new ApiError(404, 'Sách không tồn tại hoặc đã ngừng lưu hành.');
    return rows[0];
  }
  async function validateReferences(client, input) {
    if (input.categoryId !== undefined && !(await client.query('SELECT id FROM categories WHERE id = $1', [input.categoryId])).rowCount)
      throw new ApiError(400, 'Thể loại không tồn tại.');
    if (input.publisherId !== undefined && !(await client.query('SELECT id FROM publishers WHERE id = $1', [input.publisherId])).rowCount)
      throw new ApiError(400, 'Nhà xuất bản không tồn tại.');
    if (input.authorIds && (await client.query('SELECT id FROM authors WHERE id = ANY($1::int[])', [input.authorIds])).rowCount !== input.authorIds.length)
      throw new ApiError(400, 'Một hoặc nhiều tác giả không tồn tại.');
  }
  async function addAuthors(client, id, authorIds) {
    await client.query('INSERT INTO bookauthors (bookid, authorid) SELECT $1, unnest($2::int[])', [id, authorIds]);
  }
  async function addLog(client, id, change, previous, available, type, reference, note) {
    await client.query(`INSERT INTO inventorylogs (bookid, changequantity, previousavailable, newavailable, transactiontype, referenceid, note)
      VALUES ($1,$2,$3,$4,$5,$6,$7)`, [id, change, previous, available, type, reference, note ?? null]);
  }
  return {
    async list(q) {
      const values = [], conditions = ["b.status = 'ACTIVE'"];
      const bind = v => { values.push(v); return `$${values.length}`; };
      if (q.keyword) {
        // Escape wildcards so a user's % or _ is a literal search character.
        const term = bind(`%${q.keyword.replace(/[\\%_]/g, '\\$&')}%`);
        conditions.push(`(b.title ILIKE ${term} OR b.isbn ILIKE ${term} OR EXISTS
          (SELECT 1 FROM bookauthors ba JOIN authors a ON a.id = ba.authorid WHERE ba.bookid = b.id AND a.name ILIKE ${term}))`);
      }
      if (q.categoryId) conditions.push(`b.categoryid = ${bind(q.categoryId)}`);
      if (q.publisherId) conditions.push(`b.publisherid = ${bind(q.publisherId)}`);
      if (q.authorId) conditions.push(`EXISTS (SELECT 1 FROM bookauthors ba WHERE ba.bookid = b.id AND ba.authorid = ${bind(q.authorId)})`);
      if (q.availableOnly) conditions.push('b.availablequantity-b.reservedquantity > 0');
      if(q.hasEbook!==undefined)conditions.push(`${q.hasEbook?'':'NOT '}EXISTS (SELECT 1 FROM ebookfiles ef WHERE ef.bookid=b.id)`);
      if(q.ebookAccessLevel)conditions.push(`EXISTS (SELECT 1 FROM ebookfiles ef WHERE ef.bookid=b.id AND ef.accesslevel=${bind(q.ebookAccessLevel)})`);
      const where = ` WHERE ${conditions.join(' AND ')}`;
      const total = (await pool.query(`SELECT count(*)::int AS total FROM books b${where}`, values)).rows[0].total;
      const data = (await pool.query(`${bookSelect}${where} ORDER BY b.id LIMIT ${bind(q.limit)} OFFSET ${bind((q.page - 1) * q.limit)}`, values)).rows;
      return { data, pagination: { page: q.page, limit: q.limit, total } };
    },
    async detail(id) {
      const { rows } = await pool.query(`${bookSelect} WHERE b.id = $1 AND b.status = 'ACTIVE'`, [id]);
      if (!rows[0]) throw new ApiError(404, 'Sách không tồn tại hoặc đã ngừng lưu hành.');
      return rows[0];
    },
    async create(input, userId) {
      return transaction(pool, async client => {
        await validateReferences(client, input);
        const { rows: [b] } = await client.query(`INSERT INTO books
          (title,isbn,categoryid,publisherid,price,publicationyear,pagecount,language,summary,coverurl,totalquantity,availablequantity,rentalprice,depositprice)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$11,$12,$13)
          RETURNING id, title, totalquantity AS "totalQuantity", availablequantity AS "availableQuantity",reservedquantity AS "reservedQuantity",
          version::float8 AS version,rentalprice::float8 AS "rentalPrice",depositprice::float8 AS "depositPrice",false AS "hasEbook"`,
        [input.title,input.isbn,input.categoryId,input.publisherId,input.price,input.publicationYear ?? null,input.pageCount ?? null,
          input.language,input.summary ?? null,input.coverUrl ?? null,input.initialQuantity,input.rentalPrice,input.depositPrice]);
        await addAuthors(client, b.id, input.authorIds);
        await addLog(client, b.id, input.initialQuantity, 0, input.initialQuantity, 'INITIAL', userId, 'Nhập kho ban đầu');
        return b;
      });
    },
    async update(id, input) {
      return transaction(pool, async client => {
        await requireBook(client, id, true, true);
        await validateReferences(client, input);
        const columns = { title:'title',categoryId:'categoryid',publisherId:'publisherid',price:'price',publicationYear:'publicationyear',pageCount:'pagecount',language:'language',summary:'summary',coverUrl:'coverurl',rentalPrice:'rentalprice',depositPrice:'depositprice' };
        const values = [id], assignments = ['updatedat = CURRENT_TIMESTAMP','version=version+1'];
        for (const [key, column] of Object.entries(columns)) if (Object.hasOwn(input, key)) { values.push(input[key]); assignments.push(`${column} = $${values.length}`); }
        const { rows: [b] } = await client.query(`UPDATE books SET ${assignments.join(',')} WHERE id = $1 RETURNING id,title`, values);
        if (input.authorIds) {
          // Keep roles of existing authors; remove only the deselected links.
          await client.query('DELETE FROM bookauthors WHERE bookid = $1 AND NOT (authorid = ANY($2::int[]))', [id,input.authorIds]);
          await client.query(`INSERT INTO bookauthors (bookid,authorid) SELECT $1,unnest($2::int[]) ON CONFLICT (bookid,authorid) DO NOTHING`, [id,input.authorIds]);
        }
        return b;
      });
    },
    async discontinue(id) {
      return transaction(pool, async client => {
        const b = await requireBook(client, id, true, true);
        if (b.availablequantity < b.totalquantity||b.reservedquantity>0) throw new ApiError(409, 'Không thể ngừng lưu hành sách đang được mượn hoặc giữ.');
        await client.query("UPDATE books SET status = 'DISCONTINUED',version=version+1, updatedat = CURRENT_TIMESTAMP WHERE id = $1", [id]);
        return { id, status: 'DISCONTINUED' };
      });
    },
    async restock(id, input, userId) {
      return transaction(pool, async client => {
        const b = await requireBook(client, id, true, true);
        const { rows: [updated] } = await client.query(`UPDATE books SET totalquantity = totalquantity + $2,
          availablequantity = availablequantity + $2,version=version+1, updatedat = CURRENT_TIMESTAMP WHERE id = $1
          RETURNING totalquantity AS "newTotalQuantity", availablequantity AS "newAvailableQuantity"`, [id,input.addedQuantity]);
        await addLog(client,id,input.addedQuantity,b.availablequantity,updated.newAvailableQuantity,'RESTOCK',userId,input.note);
        return { bookId:id, addedQuantity:input.addedQuantity, ...updated };
      });
    },
    async stock(id, input) {
      return transaction(pool, async client => {
        await requireBook(client, id, true);
        // The book row lock serializes retries too, without a schema change.
        const { rows: [previous] } = await client.query(`SELECT changequantity, previousavailable, newavailable FROM inventorylogs
          WHERE bookid=$1 AND referenceid=$2 AND transactiontype=$3 ORDER BY id LIMIT 1`, [id,input.referenceId,input.transactionType]);
        if (previous) {
          if (previous.changequantity !== input.changeQuantity) throw new ApiError(409, 'Phiếu mượn đã cập nhật kho với số lượng khác.');
          return { bookId:id, changeQuantity:previous.changequantity, previousAvailable:previous.previousavailable, newAvailableQuantity:previous.newavailable };
        }
        const { rows: [b] } = await client.query(`UPDATE books SET availablequantity = availablequantity + $2, updatedat = CURRENT_TIMESTAMP
          WHERE id = $1 AND status = 'ACTIVE' AND availablequantity::bigint + $2 BETWEEN 0 AND totalquantity
          RETURNING availablequantity AS "newAvailableQuantity", availablequantity - $2 AS "previousAvailable"`, [id,input.changeQuantity]);
        if (!b) throw new ApiError(400, 'Không đủ sách khả dụng, trả vượt tổng kho hoặc sách đã ngừng lưu hành.');
        await addLog(client,id,input.changeQuantity,b.previousAvailable,b.newAvailableQuantity,input.transactionType,input.referenceId,input.note);
        return { bookId:id, changeQuantity:input.changeQuantity, ...b };
      });
    },
    async statistics() {
      return (await pool.query(`WITH active_books AS (
        SELECT id,categoryid,totalquantity,availablequantity,reservedquantity FROM books WHERE status='ACTIVE'
      ), category_counts AS (
        SELECT c.name AS category,count(*)::int AS count
        FROM active_books b JOIN categories c ON c.id=b.categoryid GROUP BY c.name
      )
        SELECT count(*)::int AS "totalTitles",count(*)::int AS "totalPhysicalTitles",COALESCE(sum(totalquantity),0)::float8 AS "totalCopies",
        COALESCE(sum(availablequantity),0)::float8 AS "availableCopies",COALESCE(sum(reservedquantity),0)::float8 AS "reservedCopies",
        COALESCE(sum(availablequantity-reservedquantity),0)::float8 AS "availableToBorrowCopies",COALESCE(sum(totalquantity-availablequantity),0)::float8 AS "borrowedCopies",
        (SELECT count(*)::int FROM ebookfiles e JOIN active_books b ON b.id=e.bookid) AS "totalEbooks",
        (SELECT count(*)::int FROM readingprogress p JOIN ebookfiles e ON e.id=p.ebookfileid JOIN active_books b ON b.id=e.bookid) AS "readerEbookPairs",
        (SELECT COALESCE(json_agg(cc ORDER BY cc.category),'[]') FROM category_counts cc) AS "byCategory"
        FROM active_books`)).rows[0];
    },
    async logs(id, q) {
      await requireBook(pool,id);
      const values=[id], where=q.type ? ' AND transactiontype = $2' : '';
      if(q.type) values.push(q.type);
      const total=(await pool.query(`SELECT count(*)::int AS total FROM inventorylogs WHERE bookid=$1${where}`,values)).rows[0].total;
      values.push(q.limit,(q.page-1)*q.limit);
      const data=(await pool.query(`SELECT ${logColumns} FROM inventorylogs WHERE bookid=$1${where} ORDER BY id DESC LIMIT $${values.length-1} OFFSET $${values.length}`,values)).rows;
      return { data, pagination:{page:q.page,limit:q.limit,total} };
    },
    async reviews(id,q) {
      await requireBook(pool,id,false,true);
      const stats=(await pool.query(`SELECT COALESCE(round(avg(rating),2),0)::float8 AS "averageRating", count(*)::int AS "totalReviews"
        FROM reviews WHERE bookid=$1 AND ishidden=false`,[id])).rows[0];
      const data=(await pool.query(`SELECT ${reviewColumns} FROM reviews WHERE bookid=$1 AND ishidden=false ORDER BY id DESC LIMIT $2 OFFSET $3`,[id,q.limit,(q.page-1)*q.limit])).rows;
      return {data,...stats,pagination:{page:q.page,limit:q.limit,total:stats.totalReviews}};
    },
    async upsertReview(id,input,userId) {
      return transaction(pool, async client => {
        await requireBook(client,id,true,true);
        // An edit by the reader never unhides a review moderated by staff.
        return (await client.query(`INSERT INTO reviews (bookid,userid,rating,comment) VALUES ($1,$2,$3,$4)
          ON CONFLICT (bookid,userid) DO UPDATE SET rating=EXCLUDED.rating,comment=EXCLUDED.comment,updatedat=CURRENT_TIMESTAMP
          RETURNING ${reviewColumns}`,[id,userId,input.rating,input.comment])).rows[0];
      });
    },
    async hideReview(id,reviewId,isHidden) {
      const {rows:[r]}=await pool.query(`UPDATE reviews SET ishidden=$3,updatedat=CURRENT_TIMESTAMP WHERE bookid=$1 AND id=$2 RETURNING id AS "reviewId",ishidden AS "isHidden"`,[id,reviewId,isHidden]);
      if(!r) throw new ApiError(404,'Đánh giá không tồn tại trong cuốn sách này.');
      return r;
    },
    async moderation(id,q) {
      await requireBook(pool,id);
      const values=[id],where=q.isHidden===undefined?'':' AND ishidden=$2';
      if(q.isHidden!==undefined)values.push(q.isHidden);
      const total=(await pool.query(`SELECT count(*)::int AS n FROM reviews WHERE bookid=$1${where}`,values)).rows[0].n;
      values.push(q.limit,(q.page-1)*q.limit);
      const data=(await pool.query(`SELECT ${reviewColumns} FROM reviews WHERE bookid=$1${where} ORDER BY createdat DESC,id DESC LIMIT $${values.length-1} OFFSET $${values.length}`,values)).rows;
      return {data,pagination:{page:q.page,limit:q.limit,total}};
    },
    async readStatistics(q) {
      const step={hour:'1 hour',day:'1 day',week:'1 week',month:'1 month'}[q.granularity];
      const duration={hour:3600000,day:86400000,week:604800000,month:2419200000}[q.granularity];
      if((Date.parse(q.to)-Date.parse(q.from))/duration>10000)throw new ApiError(400,'Khoảng thời gian vượt 10000 kỳ thống kê.');
      const result=(await pool.query(`WITH sessions AS (
        SELECT userid,effectivetier,date_trunc($3,startedat AT TIME ZONE 'Asia/Ho_Chi_Minh') AS bucket
        FROM readingsessions WHERE startedat >= $1::timestamptz AND startedat < $2::timestamptz AND ($4::int IS NULL OR bookid=$4)
      ), aggregates AS (
        SELECT bucket,count(*)::int AS total,count(*) FILTER (WHERE effectivetier='FREE')::int AS free,
        count(*) FILTER (WHERE effectivetier='VIP')::int AS vip FROM sessions GROUP BY bucket
      ), buckets AS (
        SELECT generate_series(date_trunc($3,$1::timestamptz AT TIME ZONE 'Asia/Ho_Chi_Minh'),
        date_trunc($3,($2::timestamptz-interval '1 microsecond') AT TIME ZONE 'Asia/Ho_Chi_Minh'),$5::interval) AS bucket
      ) SELECT (SELECT count(DISTINCT userid)::int FROM sessions) AS "uniqueReaders",
      json_build_object('FREE',COALESCE(sum(a.free),0),'VIP',COALESCE(sum(a.vip),0)) AS "byMemberTier",
      COALESCE(json_agg(json_build_object('start',b.bucket AT TIME ZONE 'Asia/Ho_Chi_Minh','free',COALESCE(a.free,0),
      'vip',COALESCE(a.vip,0),'totalReads',COALESCE(a.total,0)) ORDER BY b.bucket),'[]') AS series
      FROM buckets b LEFT JOIN aggregates a USING(bucket)`,[q.from,q.to,q.granularity,q.bookId??null,step])).rows[0];
      const {byMemberTier,uniqueReaders,series}=result;
      const total=byMemberTier.FREE+byMemberTier.VIP;
      // Older Book clients still consume the *Reads and bucketStart aliases.
      return {from:q.from,to:q.to,granularity:q.granularity,timezone:'Asia/Ho_Chi_Minh',
        total,byMemberTier,uniqueReaders,totalReads:total,
        series:series.map(point=>({...point,bucketStart:point.start,freeReads:point.free,vipReads:point.vip}))};
    },
  };
}
