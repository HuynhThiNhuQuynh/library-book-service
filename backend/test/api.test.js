import {before,after,test} from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import {createApp} from '../src/app.js';
import {startTestPostgres} from './postgres-helper.js';
import {readConfig} from '../src/config.js';
import {PDFDocument} from 'pdf-lib';
import {randomUUID} from 'node:crypto';
import {mkdtemp,rm,readdir,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import http from 'node:http';
import {stockService} from '../src/services/stock.js';
import {bookService} from '../src/services/books.js';
import {testIssuer} from './auth-fixture.js';

const issuer=testIssuer();
const config={nodeEnv:'test',corsOrigins:[],jwt:issuer.config,internalKeys:{BORROW:'borrow-to-book-test-key-0123456789abcdef',ADMIN:'admin-to-book-test-key-0123456789abcdef'},bookToUserKey:'book-to-user-test-key-0123456789abcdef',bookToAdminKey:'book-to-admin-test-key-0123456789abcdef'};
let db,app,staff,reader,admin,upstream,storage;
let policy=10,userUnavailable=false,adminUnavailable=false,adminCalls=0;
const users=new Map([[3,{status:'ACTIVE',membershipTier:'FREE',vipExpiredAt:null}],[4,{status:'ACTIVE',membershipTier:'VIP',vipExpiredAt:'2099-01-01T00:00:00Z'}]]);
const sign=(role,extra={})=>{const token=issuer.sign(role);if(extra.status==='BANNED')issuer.sessions.get(token).active=false;return token;};
const authorized=(method,url,token=staff)=>request(app)[method](url).set('Authorization',`Bearer ${token}`);
const internal=(url,method='patch')=>request(app)[method](url).set('X-Internal-Api-Key',url.includes('/stats/')||url.includes('/statistics')?config.internalKeys.ADMIN:config.internalKeys.BORROW);
const reserve=async(items,requestId=randomUUID(),userId=3)=>internal('/api/books/reserve-stock','post').send({requestId,userId,items});
const bookVersion=async id=>Number((await db.pool.query('SELECT version FROM books WHERE id=$1',[id])).rows[0].version);
before(async()=>{
  db=await startTestPostgres();storage=await mkdtemp(path.join(tmpdir(),'libhub-ebooks-test-'));config.ebookStorageDir=storage;
  upstream=http.createServer(async(req,res)=>{
    res.setHeader('Content-Type','application/json');
    if(req.headers['x-internal-api-key']!==(req.url.includes('/admin/')?config.bookToAdminKey:config.bookToUserKey)){res.writeHead(401);return res.end('{}');}
    if(req.url==='/api/v1/internal/oauth2/introspect'&&req.method==='POST'){
      assert.match(req.headers['content-type'],/^application\/x-www-form-urlencoded/);
      let body='';for await(const chunk of req)body+=chunk;
      const form=new URLSearchParams(body);assert.equal(form.get('token_type_hint'),'access_token');
      if(userUnavailable){res.writeHead(503);return res.end('{}');}
      const data=issuer.introspection(form.get('token'));
      if(data.active&&users.get(Number(data.sub))?.status!=='ACTIVE'&&users.has(Number(data.sub)))return res.end('{"active":false}');
      return res.end(JSON.stringify(data));
    }
    const match=/^\/api\/v1\/internal\/users\/(\d+)$/.exec(req.url);
    if(match){const id=Number(match[1]);if(userUnavailable){res.writeHead(503);return res.end('{}');}return res.end(JSON.stringify({success:true,data:{id,...users.get(id)}}));}
    if(req.url==='/api/v1/admin/packages/FREE'){adminCalls++;if(adminUnavailable){res.writeHead(503);return res.end('{}');}return res.end(JSON.stringify({success:true,data:{membershipTier:'FREE',freeEbookPreviewPercent:policy}}));}
    res.writeHead(404);res.end('{}');
  });
  await new Promise(resolve=>upstream.listen(0,'127.0.0.1',resolve));
  config.userServiceUrl=config.adminServiceUrl=`http://127.0.0.1:${upstream.address().port}`;
  app=createApp({pool:db.pool,config});staff=sign('LIBRARIAN');reader=sign('READER');admin=sign('ADMIN');
},{timeout:90000});
after(async()=>{if(upstream)await new Promise(resolve=>upstream.close(resolve));if(db)await db.stop();if(storage&&path.dirname(storage)===tmpdir()&&path.basename(storage).startsWith('libhub-ebooks-test-'))await rm(storage,{recursive:true,force:true});});

test('Health, Swagger and both API prefixes work with seeded PostgreSQL',async()=>{
  await request(app).get('/health').expect(200);
  const docs=await request(app).get('/openapi.json').expect(200);
  assert.equal(Object.values(docs.body.paths).reduce((n,p)=>n+Object.keys(p).length,0),34);
  const statsSchema=name=>docs.body.paths['/internal/stats/'+name].get.responses[200].content['application/json'].schema.properties.data;
  assert.deepEqual(statsSchema('books').properties.byCategory.items.required,['category','count']);
  assert.ok(statsSchema('reads').required.includes('total'));
  assert.deepEqual(statsSchema('reads').properties.byMemberTier.required,['FREE','VIP']);
  for(const field of ['start','free','vip'])assert.ok(statsSchema('reads').properties.series.items.required.includes(field));
  assert.equal(docs.body.paths['/books/statistics'],undefined);
  assert.equal(docs.body.components.securitySchemes.InternalApiKey.name,'X-Internal-Api-Key');
  await request(app).get('/docs/').expect(200);
  const result=await request(app).get('/api/books').expect(200);
  assert.equal(result.body.pagination.total,10);
  assert.equal(result.body.data[0].title,'Lập trình C# nâng cao');
  assert.equal(result.body.data[0].authors.length,2);
  await request(app).get('/api/v1/books/1').expect(200);
});
test('Search and filters; invalid query, IDs, JSON and pagination return JSON errors',async()=>{
  const response=await request(app).get('/api/books').query({keyword:'Robert C. Martin',categoryId:1,authorId:2,publisherId:3,availableOnly:'true',page:1,limit:2}).expect(200);
  assert.equal(response.body.pagination.total,3);
  assert.equal(response.body.data.length,2);
  for(const query of [{page:0},{limit:101},{page:'1.5'},{availableOnly:'yes'},{authorId:-1},{unknown:'x'}]) await request(app).get('/api/books').query(query).expect(400);
  assert.equal((await request(app).get('/api/books').query({keyword:"' OR 1=1 --"}).expect(200)).body.data.length,0);
  await request(app).get('/api/books/not-an-int').expect(400);
  await request(app).get('/api/books/999999').expect(404);
  await authorized('post','/api/books').set('Content-Type','application/json').send('{oops').expect(400);
  await request(app).get('/not-a-route').expect(404);
});
test('Authentication: role checks, bad/expired JWT and internal-only stock',async()=>{
  await request(app).post('/api/books').send({}).expect(401);
  await authorized('post','/api/books',reader).send({}).expect(403);
  await authorized('post','/api/books',sign('LIBRARIAN',{status:'BANNED'})).send({}).expect(401);
  await authorized('post','/api/books','invalid').send({}).expect(401);
  const expired=jwt.sign({sub:'2',exp:1},'legacy-secret',{algorithm:'HS256'});
  await authorized('post','/api/books',expired).send({}).expect(401);
  await authorized('patch','/api/books/stock').send({}).expect(401);
  await request(app).get('/api/books/statistics').expect(401);
  await authorized('get','/api/books/statistics',reader).expect(403);
  await authorized('get','/api/books/statistics',admin).expect(200);
  await request(app).get('/api/books/statistics').set('X-Internal-Service-Token','legacy-token').expect(401);
});
test('Canonical Admin stats path scopes service keys and rejects the legacy header',async()=>{
  const url='/api/v1/internal/stats/books';
  await request(app).get(url).expect(401);
  await request(app).get(url).set('X-Internal-Api-Key','incorrect').expect(401);
  await authorized('get',url,reader).expect(403);
  await authorized('get',url,admin).expect(200);
  const stats=await request(app).get(url).set('X-Internal-Api-Key',config.internalKeys.ADMIN).expect(200);
  assert.equal(stats.body.success,true);
  assert.equal(stats.body.data.totalTitles,10);
  assert.deepEqual(Object.fromEntries(stats.body.data.byCategory.map(c=>[c.category,c.count])),{
    'Công nghệ thông tin':4,'Văn học - Tiểu thuyết':4,'Kinh tế & Quản trị':2,
  });
  assert.equal(stats.body.data.byCategory.reduce((sum,c)=>sum+c.count,0),stats.body.data.totalTitles);
  assert.equal(stats.body.data.availableCopies+stats.body.data.borrowedCopies,stats.body.data.totalCopies);
  const legacy=await request(app).get('/api/books/statistics').set('X-Internal-Api-Key',config.internalKeys.ADMIN).expect(200);
  assert.deepEqual(stats.body.data,legacy.body.data);
  await request(app).get(url).set('X-Internal-Api-Key','incorrect').set('X-Internal-Service-Token','legacy').expect(401);
  await request(app).get(url).set('X-Internal-Api-Key',config.internalKeys.BORROW).expect(403);
  await request(app).patch('/api/books/stock').set('X-Internal-Api-Key',config.internalKeys.ADMIN).send({}).expect(403);
  await request(app).post('/api/books').set('X-Internal-Api-Key',config.internalKeys.BORROW).send({}).expect(403);
  const held=await reserve([{bookId:1,quantity:1,version:await bookVersion(1)}]);assert.equal(held.status,200);
  const stock={referenceId:91001,transactionType:'BORROW',reservationId:held.body.data.reservationId,items:[{bookId:1,quantity:1}]};
  await internal('/api/books/stock').send(stock).expect(200);
  const {reservationId,...returned}=stock;
  await internal('/api/books/stock').send({...returned,transactionType:'RETURN'}).expect(200);
});
test('Directional key configuration has no shared-key fallback',()=>{
  const c=readConfig({INTERNAL_API_KEY:'old',INTERNAL_SERVICE_TOKEN:'old'});
  assert.deepEqual(c.internalKeys,{BORROW:'',ADMIN:''});assert.equal(c.bookToUserKey,'');assert.equal(c.bookToAdminKey,'');
  assert.deepEqual(readConfig({BORROW_TO_BOOK_KEY:'borrow',ADMIN_TO_BOOK_KEY:'admin'}).internalKeys,{BORROW:'borrow',ADMIN:'admin'});
});
test('All 12 catalog endpoints: create, update, list, duplicate, restricted delete and delete',async()=>{
  const records=[['categories',{name:'Test category',description:'description'}],['authors',{name:'Test author',bio:'bio'}],['publishers',{name:'Test publisher',address:'address',phoneNumber:'123',email:'test@example.com',website:'https://example.com'}]];
  for(const [name,input] of records) {
    const base=`/api/${name}`;
    const created=await authorized('post',base).send(input).expect(201);
    const id=created.body.data.id;
    assert.ok((await request(app).get(base).expect(200)).body.data.some(x=>x.id===id));
    await authorized('post',base).send(input).expect(409);
    await authorized('put',`${base}/${id}`).send({...input,name:input.name+' edited'}).expect(200);
    await authorized('delete',`${base}/${id}`).expect(200);
    await authorized('delete',`${base}/${id}`).expect(404);
    await authorized('put',`${base}/99999`).send(input).expect(404);
    await authorized('delete',`${base}/1`).expect(400);
    await authorized('post',base).send({name:'   '}).expect(400);
  }
});
test('Book creation, references, duplicate ISBN, partial edit and locked quantity fields',async()=>{
  const input={title:'Integration book',isbn:'TEST-BOOK-001',categoryId:1,publisherId:1,authorIds:[1,2],initialQuantity:2,price:125.50};
  await authorized('post','/api/books').send({...input,authorIds:[99999]}).expect(400);
  assert.equal((await db.pool.query('SELECT count(*)::int AS n FROM books')).rows[0].n,10);
  const response=await authorized('post','/api/books').send(input).expect(201);
  const id=response.body.data.id;
  assert.equal(response.body.data.availableQuantity,2);
  await authorized('post','/api/books').send(input).expect(409);
  await authorized('put',`/api/books/${id}`).send({title:'Edited book',authorIds:[2,3]}).expect(200);
  const detail=await request(app).get(`/api/books/${id}`).expect(200);
  assert.deepEqual(detail.body.data.authors.map(x=>x.id),[2,3]);
  for(const payload of [{totalQuantity:100},{availableQuantity:100},{isbn:'another'},{price:-1},{authorIds:[]},{}]) await authorized('put',`/api/books/${id}`).send(payload).expect(400);
  await authorized('post',`/api/books/${id}/restock`).send({addedQuantity:3,note:'Restock'}).expect(200);
  const logs=await authorized('get',`/api/books/${id}/inventory-logs`).expect(200);
  assert.equal(logs.body.pagination.total,2);
  assert.deepEqual(logs.body.data.map(x=>x.transactionType),['RESTOCK','INITIAL']);
  const filtered=await authorized('get',`/api/books/${id}/inventory-logs?type=RESTOCK`).expect(200);
  assert.equal(filtered.body.data.length,1);
  await authorized('delete',`/api/books/${id}`).expect(200);
  await request(app).get(`/api/books/${id}`).expect(404);
  await authorized('get',`/api/books/${id}/inventory-logs`).expect(200);
});
test('Review upsert, moderation, hidden aggregates and path scope',async()=>{
  const first=await authorized('post','/api/books/1/reviews',reader).send({rating:4,comment:'Updated review'}).expect(200);
  const id=first.body.data.id;
  assert.ok(first.body.data.updatedAt);
  await authorized('post','/api/books/1/reviews',reader).send({rating:6,comment:'Invalid'}).expect(400);
  await authorized('patch',`/api/books/2/review/${id}/hide`).send({isHidden:true}).expect(404);
  await authorized('patch',`/api/books/1/review/${id}/hide`).send({isHidden:true}).expect(200);
  await authorized('post','/api/books/1/reviews',reader).send({rating:5,comment:'Still hidden'}).expect(200);
  const hidden=await request(app).get('/api/books/1/reviews').expect(200);
  assert.equal(hidden.body.totalReviews,0);
  assert.equal(hidden.body.averageRating,0);
  assert.equal((await request(app).get('/api/books/1').expect(200)).body.data.rating.totalReviews,0);
  await authorized('patch',`/api/books/1/reviews/${id}/hide`).send({isHidden:false}).expect(200);
  assert.equal((await request(app).get('/api/books/1/reviews').expect(200)).body.totalReviews,1);
  await authorized('patch',`/api/books/1/review/${id}/hide`).send({}).expect(400);
});
test('Atomic concurrent borrowing, idempotent retries, returns and soft delete',async()=>{
  const input={title:'Concurrency book',isbn:'TEST-CONCURRENCY',categoryId:1,publisherId:1,authorIds:[1],initialQuantity:1};
  const id=(await authorized('post','/api/books').send(input).expect(201)).body.data.id;
  const operations=await Promise.all([1001,1002].map(n=>reserve([{bookId:id,quantity:1,version:1}],`concurrency-${n}`)));
  assert.deepEqual(operations.map(x=>x.status).sort(),[200,409]);
  const winner=operations.find(x=>x.status===200).body.data.reservationId;
  await authorized('delete',`/api/books/${id}`).expect(409);
  const body={referenceId:1001,transactionType:'BORROW',reservationId:winner,items:[{bookId:id,quantity:1}]};
  const borrowed=await internal('/api/books/stock').send(body).expect(200);
  const retry=await internal('/api/books/stock').send(body).expect(200);
  assert.deepEqual(retry.body,borrowed.body);
  await internal('/api/books/stock').send({...body,items:[{bookId:id,quantity:2}]}).expect(409);
  await authorized('delete',`/api/books/${id}`).expect(409);
  const returned={referenceId:1001,transactionType:'RETURN',items:[{bookId:id,quantity:1}]};
  await internal('/api/books/stock').send({...returned,items:[{bookId:id,quantity:2}]}).expect(409);
  await internal('/api/books/stock').send({...returned,items:[{bookId:id,quantity:-1}]}).expect(400);
  const done=await internal('/api/books/stock').send(returned).expect(200);
  assert.deepEqual((await internal('/api/books/stock').send(returned).expect(200)).body,done.body);
  const logs=await authorized('get',`/api/books/${id}/inventory-logs`).expect(200);
  assert.equal(logs.body.pagination.total,3);
  await authorized('delete',`/api/books/${id}`).expect(200);
});
test('A failed inventory log rolls the stock change back',async()=>{
  await db.pool.query(`CREATE FUNCTION test_reject_log() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'test failure'; END $$`);
  await db.pool.query(`CREATE TRIGGER test_log_failure BEFORE INSERT ON inventorylogs FOR EACH ROW EXECUTE FUNCTION test_reject_log()`);
  const before=(await db.pool.query('SELECT availablequantity,totalquantity FROM books WHERE id=2')).rows[0];
  try { await authorized('post','/api/books/2/restock').send({addedQuantity:4}).expect(500); }
  finally { await db.pool.query('DROP TRIGGER test_log_failure ON inventorylogs');await db.pool.query('DROP FUNCTION test_reject_log()'); }
  assert.deepEqual((await db.pool.query('SELECT availablequantity,totalquantity FROM books WHERE id=2')).rows[0],before);
});

test('Expanded BookDB schema and seed support optional Ebooks, reservations and read statistics',async()=>{
  const tables=(await db.pool.query("SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE' ORDER BY table_name")).rows.map(r=>r.table_name);
  assert.deepEqual(tables,['authors','bookauthors','books','categories','ebookfiles','inventorylogs','publishers','readingprogress','readingsessions','reviews','stockreservationitems','stockreservations']);
  const columns=(await db.pool.query("SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name='books'")).rows.map(r=>r.column_name);
  assert.equal(columns.length,20);
  for(const name of ['reservedquantity','version','rentalprice','depositprice']) assert.ok(columns.includes(name));
  for(const name of ['hasphysicalcopy','hasebook','readcount','availabletoborrow']) assert.ok(!columns.includes(name));
  assert.equal((await db.pool.query("SELECT count(*)::int AS n FROM pg_constraint WHERE contype='f' AND connamespace='public'::regnamespace")).rows[0].n,12);
  const stats=(await db.pool.query(`SELECT count(*)::int AS reads,count(DISTINCT userid)::int AS readers,
    count(*) FILTER (WHERE effectivetier='FREE')::int AS free,
    count(*) FILTER (WHERE effectivetier='VIP')::int AS vip FROM readingsessions WHERE bookid=1`)).rows[0];
  assert.deepEqual(stats,{reads:3,readers:2,free:2,vip:1});
  const held=(await db.pool.query(`SELECT b.id FROM books b LEFT JOIN (
    SELECT i.bookid,sum(i.quantity) AS held FROM stockreservationitems i JOIN stockreservations r ON r.id=i.reservationid
    WHERE r.status='HELD' GROUP BY i.bookid) q ON q.bookid=b.id WHERE b.reservedquantity<>COALESCE(q.held,0)`)).rows;
  assert.deepEqual(held,[]);
});

test('New SQL constraints reject invalid data and removing an Ebook preserves read counts',async()=>{
  const client=await db.pool.connect();
  try {
    await client.query('BEGIN');
    const reject=async(sql,code)=>{
      await client.query('SAVEPOINT invalid_data');
      await assert.rejects(client.query(sql),error=>[].concat(code).includes(error.code));
      await client.query('ROLLBACK TO SAVEPOINT invalid_data');
    };
    for(const sql of [
      'UPDATE books SET reservedquantity=availablequantity+1 WHERE id=1',
      'UPDATE books SET rentalprice=-1 WHERE id=1',
      'UPDATE books SET depositprice=-1 WHERE id=1',
      'UPDATE books SET version=0 WHERE id=1',
      "UPDATE books SET status='INVALID' WHERE id=1",
      'UPDATE ebookfiles SET filesizebytes=52428801 WHERE id=1',
      "UPDATE ebookfiles SET accesslevel='INVALID' WHERE id=1",
      'UPDATE readingprogress SET maxpageread=currentpage-1 WHERE id=1',
      "UPDATE readingsessions SET effectivetier='EXPIRED' WHERE id=1",
      "UPDATE stockreservations SET status='COMMITTED' WHERE id=1",
      "UPDATE stockreservations SET status='RELEASED' WHERE id=1",
      "UPDATE stockreservations SET expiresat=createdat-interval '1 minute' WHERE id=1",
      'UPDATE stockreservationitems SET quantity=0 WHERE id=1'
    ]) await reject(sql,'23514');
    await reject('UPDATE ebookfiles SET bookid=1 WHERE id=2','23505');
    await reject('UPDATE readingsessions SET sessionid=(SELECT sessionid FROM readingsessions WHERE id=1) WHERE id=2','23505');
    await reject("INSERT INTO inventorylogs(bookid,changequantity,previousavailable,newavailable,transactiontype,referenceid) VALUES(9,-1,6,5,'BORROW',7001)",'23505');
    await reject('DELETE FROM books WHERE id=1',['23503','23001']);
    await client.query('DELETE FROM ebookfiles WHERE id=1');
    assert.equal((await client.query('SELECT count(*)::int AS n FROM readingprogress WHERE ebookfileid=1')).rows[0].n,0);
    assert.equal((await client.query('SELECT count(*)::int AS n FROM readingsessions WHERE bookid=1 AND ebookfileid IS NULL')).rows[0].n,3);
    assert.equal((await client.query('SELECT count(*)::int AS n FROM books WHERE id=1')).rows[0].n,1);
  } finally { await client.query('ROLLBACK');client.release(); }
});

test('Multi-book stock is atomic, validates all versions, and preserves exact retry snapshots',async()=>{
  const ids=[];
  for(let i=0;i<2;i++)ids.push((await authorized('post','/api/books').send({title:`Batch ${i}`,isbn:`BATCH-${i}`,categoryId:1,publisherId:1,authorIds:[1],initialQuantity:3,rentalPrice:1000,depositPrice:9000}).expect(201)).body.data.id);
  const items=ids.map(bookId=>({bookId,quantity:2,version:1})),requestId=randomUUID();
  const held=await reserve(items,requestId);assert.equal(held.status,200);
  assert.deepEqual((await reserve([...items].reverse(),requestId)).body,held.body);
  assert.equal((await reserve([{...items[0],quantity:1},items[1]],requestId)).status,409);
  assert.equal((await reserve(items,randomUUID())).status,409);
  for(const id of ids)assert.equal((await request(app).get(`/api/books/${id}`).expect(200)).body.data.availableToBorrow,1);
  const body={referenceId:85001,transactionType:'BORROW',reservationId:held.body.data.reservationId,items:items.map(({version,...i})=>i)};
  await internal('/api/books/stock').send({...body,items:[body.items[0]]}).expect(409);
  await db.pool.query(`CREATE FUNCTION test_batch_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.bookid=${ids[1]} AND NEW.transactiontype='BORROW' THEN RAISE EXCEPTION 'test'; END IF; RETURN NEW; END $$`);
  await db.pool.query('CREATE TRIGGER test_batch_failure BEFORE INSERT ON inventorylogs FOR EACH ROW EXECUTE FUNCTION test_batch_failure()');
  try{await internal('/api/books/stock').send(body).expect(500);}finally{await db.pool.query('DROP TRIGGER test_batch_failure ON inventorylogs');await db.pool.query('DROP FUNCTION test_batch_failure()');}
  for(const id of ids)assert.deepEqual((await db.pool.query('SELECT availablequantity,reservedquantity FROM books WHERE id=$1',[id])).rows[0],{availablequantity:3,reservedquantity:2});
  const committed=await internal('/api/books/stock').send(body).expect(200);
  await authorized('post',`/api/books/${ids[0]}/restock`).send({addedQuantity:1}).expect(200);
  assert.deepEqual((await internal('/api/books/stock').send(body).expect(200)).body,committed.body);
  assert.deepEqual((await reserve(items,requestId)).body.data.items,held.body.data.items);
  await internal('/api/books/release-stock','post').send({reservationId:held.body.data.reservationId,reason:'INVALID'}).expect(409);
  await internal('/api/books/stock').send({referenceId:85001,transactionType:'RETURN',items:body.items}).expect(200);
  const heldAgain=await reserve([{bookId:ids[0],quantity:1,version:await bookVersion(ids[0])}]);assert.equal(heldAgain.status,200);
  const releaseBody={reservationId:heldAgain.body.data.reservationId,reason:'DEPOSIT_HOLD_FAILED'};
  const released=await internal('/api/books/release-stock','post').send(releaseBody).expect(200);
  assert.deepEqual((await internal('/api/books/release-stock','post').send(releaseBody).expect(200)).body,released.body);
  const expired=await reserve([{bookId:ids[0],quantity:1,version:await bookVersion(ids[0])}]);assert.equal(expired.status,200);
  await db.pool.query("UPDATE stockreservations SET createdat=now()-interval '2 minutes',expiresat=now()-interval '1 minute' WHERE id=$1",[expired.body.data.reservationId]);
  await stockService(db.pool,config).expire();
  assert.equal((await db.pool.query('SELECT status FROM stockreservations WHERE id=$1',[expired.body.data.reservationId])).rows[0].status,'EXPIRED');
  const invalid=[{items:[]},{items:[items[0],items[0]]},{userId:0},{items:[{...items[0],version:0}]}];
  for(const change of invalid)await internal('/api/books/reserve-stock','post').send({requestId:randomUUID(),userId:3,items,...change}).expect(400);
});

const pdf=async count=>{const doc=await PDFDocument.create();for(let i=0;i<count;i++)doc.addPage().drawText(`Page ${i+1}`);return Buffer.from(await doc.save());};
const binary=(res,done)=>{const chunks=[];res.on('data',c=>chunks.push(c));res.on('end',()=>done(null,Buffer.concat(chunks)));};
const reader4=()=>issuer.sign('READER',4);
test('Ebook upload, preview enforcement, sessions, version changes, and deletion preserve history correctly',async()=>{
  const id=(await authorized('post','/api/books').send({title:'PDF integration',isbn:'PDF-INTEGRATION',categoryId:1,publisherId:1,authorIds:[1],initialQuantity:2}).expect(201)).body.data.id;
  const base=`/api/books/${id}/ebook`,original=await pdf(12);
  await authorized('put',base,reader).field('accessLevel','VIP').attach('file',original,{filename:'book.pdf',contentType:'application/pdf'}).expect(403);
  await authorized('put',base).field('accessLevel','VIP').attach('file',Buffer.from('invalid'),{filename:'book.pdf',contentType:'application/pdf'}).expect(400);
  const created=await authorized('put',base).field('accessLevel','VIP').attach('file',original,{filename:'book.pdf',contentType:'application/pdf'}).expect(201);
  assert.equal(created.body.data.totalPages,12);assert.equal(created.body.data.fileVersion,1);
  assert.equal('storageKey' in created.body.data,false);
  await authorized('put',base).send({accessLevel:'FREE',totalPages:100}).expect(400);
  const unseen=await authorized('get',`${base}/progress`,reader).expect(200);assert.equal(unseen.body.data,null);assert.equal(unseen.body.resumePage,1);
  await authorized('get',`${base}/read?page=1`,reader).expect(400);
  const session=randomUUID();
  const denied=await authorized('get',`${base}/read?page=2`,reader).set('X-Reading-Session-Id',session).expect(403);
  assert.equal(denied.body.code,'EBOOK_PREVIEW_LIMIT');assert.equal(denied.body.previewPages,1);
  const read=()=>authorized('get',`${base}/read?page=1`,reader).set('X-Reading-Session-Id',session).buffer(true).parse(binary);
  const page=await read().expect(200);
  assert.equal(page.headers['x-ebook-total-pages'],'12');assert.equal(page.headers['x-ebook-preview-pages'],'1');
  assert.match(page.headers['cache-control'],/no-store/);assert.equal((await PDFDocument.load(page.body)).getPageCount(),1);
  await read().expect(200);
  assert.equal((await db.pool.query('SELECT count(*)::int AS n FROM readingsessions WHERE bookid=$1',[id])).rows[0].n,1);
  await authorized('put',`${base}/progress`,reader).send({currentPage:1,fileVersion:1}).expect(200);
  await authorized('put',`${base}/progress`,reader).send({currentPage:2,fileVersion:1}).expect(403);
  await authorized('get',`${base}/read?page=1`,reader4()).set('X-Reading-Session-Id',session).expect(409);
  users.set(3,{status:'ACTIVE',membershipTier:'VIP',vipExpiredAt:'2099-01-01T00:00:00Z'});
  await authorized('get',`${base}/read?page=10`,reader).set('X-Reading-Session-Id',randomUUID()).expect(200);
  await authorized('put',`${base}/progress`,reader).send({currentPage:7,fileVersion:1}).expect(200);
  users.set(3,{status:'ACTIVE',membershipTier:'VIP',vipExpiredAt:'2020-01-01T00:00:00Z'});
  const expired=await authorized('get',`${base}/progress`,reader).expect(200);assert.equal(expired.body.data.resumePage,1);assert.equal(expired.body.data.currentPage,7);assert.equal(expired.body.data.maxPageRead,10);
  const updated=await authorized('put',base).field('accessLevel','VIP').attach('file',await pdf(3),{filename:'new.pdf',contentType:'application/pdf'}).expect(200);
  assert.equal(updated.body.data.fileVersion,2);assert.equal((await readdir(storage)).length,1);
  assert.equal((await authorized('get',`${base}/progress`,reader).expect(200)).body.data.needsRestart,true);
  const stale=await authorized('put',`${base}/progress`,reader).send({currentPage:1,fileVersion:1}).expect(409);assert.equal(stale.body.code,'EBOOK_VERSION_CHANGED');
  await authorized('get',`${base}/read?page=1`,reader).set('X-Reading-Session-Id',session).expect(409);
  await authorized('get',`${base}/read?page=1`,reader).set('X-Reading-Session-Id',randomUUID()).expect(200);
  const restarted=await authorized('get',`${base}/progress`,reader).expect(200);assert.equal(restarted.body.data.maxPageRead,1);assert.equal(restarted.body.data.needsRestart,false);
  const history=await authorized('get','/api/me/reading-history',reader).expect(200);assert.ok(history.body.data.some(b=>b.bookId===id));assert.equal(JSON.stringify(history.body).includes('storageKey'),false);
  const f4=await authorized('get','/api/me/reading-history',reader4()).expect(200);assert.ok(!f4.body.data.some(b=>b.bookId===id));
  await authorized('delete',base).expect(200);
  assert.equal((await readdir(storage)).length,0);
  assert.equal((await db.pool.query('SELECT count(*)::int AS n FROM readingsessions WHERE bookid=$1 AND ebookfileid IS NULL',[id])).rows[0].n,3);
  await request(app).get(`/api/books/${id}`).expect(200);
  await authorized('get',`${base}/read?page=1`,reader).set('X-Reading-Session-Id',randomUUID()).expect(404);
  assert.ok(!(await authorized('get','/api/me/reading-history',reader).expect(200)).body.data.some(b=>b.bookId===id));
  await authorized('put',base).field('accessLevel','FREE').attach('file',await pdf(3),{filename:'free.pdf',contentType:'application/pdf'}).expect(201);
  adminUnavailable=true;const calls=adminCalls;
  try{await authorized('get',`${base}/read?page=3`,reader).set('X-Reading-Session-Id',randomUUID()).expect(200);assert.equal(adminCalls,calls);}finally{adminUnavailable=false;}
  await authorized('put',base).send({accessLevel:'VIP'}).expect(200);
  policy=0;assert.equal((await authorized('get',`${base}/progress`,reader).expect(200)).body.data.resumePage,null);
  await authorized('get',`${base}/read?page=1`,reader).set('X-Reading-Session-Id',randomUUID()).expect(403);policy=10;
  userUnavailable=true;try{await authorized('get',`${base}/read?page=1`,reader).set('X-Reading-Session-Id',randomUUID()).expect(503);}finally{userUnavailable=false;}
  adminUnavailable=true;try{await authorized('get',`${base}/progress`,reader).expect(503);}finally{adminUnavailable=false;}
  users.set(3,{status:'BANNED',membershipTier:'FREE',vipExpiredAt:null});await authorized('get',`${base}/progress`,reader).expect(401);
  users.set(3,{status:'ACTIVE',membershipTier:'FREE',vipExpiredAt:null});
  const huge=Buffer.alloc(52428801);await authorized('put',base).field('accessLevel','FREE').attach('file',huge,{filename:'large.pdf',contentType:'application/pdf'}).expect(413);
});

test('Admin catalog counts exclude discontinued titles without removing reading history',async()=>{
  const client=await db.pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("UPDATE books SET status='DISCONTINUED' WHERE id<>1");
    const service=bookService(client);
    const single=await service.statistics();
    assert.equal(single.totalTitles,1);
    assert.deepEqual(single.byCategory,[{category:'Công nghệ thông tin',count:1}]);
    await client.query("UPDATE books SET status='DISCONTINUED' WHERE id=1");
    const empty=await service.statistics();
    assert.equal(empty.totalTitles,0);
    assert.deepEqual(empty.byCategory,[]);
    const history=await service.readStatistics({from:'2026-12-01T00:00:00Z',to:'2026-12-05T00:00:00Z',granularity:'day',bookId:1});
    assert.equal(history.total,3);
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
});

test('Admin reads use the same [from,to) and book filters for totals, tiers and series',async()=>{
  const url='/api/v1/internal/stats/reads';
  const query={from:'2026-12-02T02:00:00Z',to:'2026-12-03T02:00:00Z'};
  for(const granularity of ['hour','day','week','month']){
    const {body:{data}}=await internal(url,'get').query({...query,granularity}).expect(200);
    assert.equal(data.total,3);
    assert.deepEqual(data.byMemberTier,{FREE:2,VIP:1});
    assert.equal(data.total,data.totalReads);
    assert.equal(data.series.reduce((n,b)=>n+b.free,0),data.byMemberTier.FREE);
    assert.equal(data.series.reduce((n,b)=>n+b.vip,0),data.byMemberTier.VIP);
    for(const b of data.series){
      assert.ok(Number.isFinite(Date.parse(b.start)));
      assert.deepEqual([b.start,b.free,b.vip,b.free+b.vip],[b.bucketStart,b.freeReads,b.vipReads,b.totalReads]);
    }
    if(granularity==='day')assert.equal(Date.parse(data.series[0].start),Date.parse('2026-12-02T00:00:00+07:00'));
  }
  const scoped=await internal(url,'get').query({...query,granularity:'day',bookId:1}).expect(200);
  assert.equal(scoped.body.data.total,2);
  assert.deepEqual(scoped.body.data.byMemberTier,{FREE:1,VIP:1});
  const empty=await internal(url,'get').query({...query,granularity:'day',bookId:4}).expect(200);
  assert.equal(empty.body.data.total,0);
  assert.deepEqual(empty.body.data.byMemberTier,{FREE:0,VIP:0});
  assert.deepEqual(empty.body.data.series.map(b=>[b.free,b.vip]),[[0,0],[0,0]]);
});

test('Ebook filters, moderation, and read statistics return correct scoped and empty buckets',async()=>{
  const ebooks=await request(app).get('/api/books?hasEbook=true&ebookAccessLevel=VIP').expect(200);assert.ok(ebooks.body.data.every(b=>b.hasEbook&&b.ebookAccessLevel==='VIP'));
  await request(app).get('/api/books?hasEbook=false&ebookAccessLevel=FREE').expect(400);
  await request(app).get('/api/books?hasPhysicalCopy=true').expect(400);
  const visible=await request(app).get('/api/books?hasEbook=false').expect(200);assert.ok(visible.body.data.every(b=>!b.hasEbook));
  await authorized('get','/api/books/1/reviews/moderation',reader).expect(403);
  const moderation=await authorized('get','/api/books/1/reviews/moderation?isHidden=false').expect(200);assert.ok(moderation.body.data.length>0);assert.ok(moderation.body.data.every(r=>r.isHidden===false));
  await authorized('get','/api/books/1/reviews/moderation?isHidden=yes').expect(400);
  const query='from=2026-12-01T00%3A00%3A00%2B07%3A00&to=2026-12-05T00%3A00%3A00%2B07%3A00&granularity=day&bookId=1';
  await request(app).get(`/api/internal/stats/reads?${query}`).expect(401);
  const result=await internal(`/api/internal/stats/reads?${query}`,'get').expect(200);
  assert.equal(result.body.data.totalReads,3);assert.equal(result.body.data.uniqueReaders,2);assert.equal(result.body.data.series.length,4);
  assert.equal(result.body.data.series.reduce((n,b)=>n+b.freeReads+b.vipReads,0),3);
  assert.equal(result.body.data.series[0].totalReads,0);
  await internal('/api/internal/stats/reads?from=invalid','get').expect(400);
});

test('Migration upgrades legacy seven-table schema without losing data and can run twice',async()=>{
  const c=await db.pool.connect();
  try {
    await c.query('CREATE SCHEMA migration_test');
    // Exclude public so legacy DROP statements can never resolve public test tables.
    await c.query('SET search_path TO migration_test');
    await c.query(await readFile(new URL('./fixtures/BookDB_legacy.sql',import.meta.url),'utf8'));
    await c.query(await readFile(new URL('./fixtures/BookDB_legacy_seed.sql',import.meta.url),'utf8'));
    const names=['authors','categories','publishers','books','bookauthors','reviews','inventorylogs'];
    const before={};
    for(const name of names)before[name]=(await c.query(`SELECT count(*)::int AS n FROM ${name}`)).rows[0].n;
    const titles=(await c.query('SELECT id,title,isbn,availablequantity FROM books ORDER BY id')).rows;
    const migration=await readFile(new URL('../sql/migrations/001_book_ereading.sql',import.meta.url),'utf8');
    await c.query(migration);await c.query(migration);
    for(const name of names)assert.equal((await c.query(`SELECT count(*)::int AS n FROM ${name}`)).rows[0].n,before[name]);
    assert.deepEqual((await c.query('SELECT id,title,isbn,availablequantity FROM books ORDER BY id')).rows,titles);
    assert.equal((await c.query("SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema='migration_test'")).rows[0].n,12);
    assert.equal((await c.query('SELECT count(*)::int AS n FROM readingsessions')).rows[0].n,0);
    assert.equal((await c.query('SELECT count(*)::int AS n FROM stockreservations')).rows[0].n,0);
    assert.equal((await c.query('SELECT sum(reservedquantity)::int AS n FROM books')).rows[0].n,0);
  }finally{await c.query('ROLLBACK');await c.query('SET search_path TO public');await c.query('DROP SCHEMA IF EXISTS migration_test CASCADE');c.release();}
});
