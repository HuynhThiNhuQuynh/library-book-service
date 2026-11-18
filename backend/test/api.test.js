import {before,after,test} from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import {createApp} from '../src/app.js';
import {startTestPostgres} from './postgres-helper.js';

const config={nodeEnv:'test',corsOrigins:[],jwt:{secret:'isolated-test-jwt-secret-0123456789abcdef',issuer:'test-user-service',audience:'test-services'},internalToken:'isolated-test-internal-service-token-12345'};
let db,app,staff,reader,admin;
const sign=(role,extra={})=>jwt.sign({role,status:'ACTIVE',...extra},config.jwt.secret,{issuer:config.jwt.issuer,audience:config.jwt.audience,subject:role==='READER'?'3':role==='ADMIN'?'1':'2',expiresIn:'1h'});
const authorized=(method,url,token=staff)=>request(app)[method](url).set('Authorization',`Bearer ${token}`);
const internal=(url)=>request(app).patch(url).set('X-Internal-Service-Token',config.internalToken);
before(async()=>{db=await startTestPostgres();app=createApp({pool:db.pool,config});staff=sign('LIBRARIAN');reader=sign('READER');admin=sign('ADMIN');}, {timeout:90000});
after(async()=>{if(db) await db.stop();});

test('Health, Swagger and both API prefixes work with seeded PostgreSQL',async()=>{
  await request(app).get('/health').expect(200);
  const docs=await request(app).get('/openapi.json').expect(200);
  assert.equal(Object.values(docs.body.paths).reduce((n,p)=>n+Object.keys(p).length,0),24);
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
  await authorized('post','/api/books',sign('LIBRARIAN',{status:'BANNED'})).send({}).expect(403);
  await authorized('post','/api/books','invalid').send({}).expect(401);
  const expired=jwt.sign({role:'LIBRARIAN',sub:'2',exp:1},config.jwt.secret,{issuer:config.jwt.issuer,audience:config.jwt.audience});
  await authorized('post','/api/books',expired).send({}).expect(401);
  await authorized('patch','/api/books/1/stock').send({changeQuantity:-1,referenceId:1,transactionType:'BORROW'}).expect(401);
  await request(app).get('/api/books/statistics').expect(401);
  await authorized('get','/api/books/statistics',reader).expect(403);
  await authorized('get','/api/books/statistics',admin).expect(200);
  await request(app).get('/api/books/statistics').set('X-Internal-Service-Token',config.internalToken).expect(200);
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
  const operations=await Promise.all([1001,1002].map(referenceId=>internal(`/api/books/${id}/stock`).send({changeQuantity:-1,referenceId,transactionType:'BORROW'})));
  assert.deepEqual(operations.map(x=>x.status).sort(),[200,400]);
  const winner=operations.findIndex(x=>x.status===200)+1001;
  const retry=await internal(`/api/books/${id}/stock`).send({changeQuantity:-1,referenceId:winner,transactionType:'BORROW'}).expect(200);
  assert.equal(retry.body.data.newAvailableQuantity,0);
  await internal(`/api/books/${id}/stock`).send({changeQuantity:-2,referenceId:winner,transactionType:'BORROW'}).expect(409);
  await authorized('delete',`/api/books/${id}`).expect(400);
  await internal(`/api/books/${id}/stock`).send({changeQuantity:2,referenceId:winner,transactionType:'RETURN'}).expect(400);
  await internal(`/api/books/${id}/stock`).send({changeQuantity:-1,referenceId:winner,transactionType:'RETURN'}).expect(400);
  await internal(`/api/books/${id}/stock`).send({changeQuantity:1,referenceId:winner,transactionType:'RETURN'}).expect(200);
  await internal(`/api/books/${id}/stock`).send({changeQuantity:1,referenceId:winner,transactionType:'RETURN'}).expect(200);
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
