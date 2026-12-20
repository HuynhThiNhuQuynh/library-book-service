import {before,after,test} from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import {generateKeyPairSync,randomUUID,randomBytes,createPublicKey} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {authentication} from '../src/auth.js';
import {errorHandler} from '../src/errors.js';
import {readConfig} from '../src/config.js';
import {validateSecurityConfig} from '../src/security-config.js';

const {publicKey,privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
const config={nodeEnv:'test',jwt:{publicKey:publicKey.export({type:'spki',format:'pem'}),issuer:'urn:library:user-service',audience:'library-api',kid:'user-access-v1'},
  internalKeys:{BORROW:randomBytes(32).toString('hex'),ADMIN:randomBytes(32).toString('hex')},bookToUserKey:randomBytes(32).toString('hex'),serviceTimeoutMs:100};
let upstream,app,reply,calls=0,mode='ok',currentRoles=['LIBRARIAN'];
const issue=(claims={},header={})=>jwt.sign({iss:config.jwt.issuer,aud:config.jwt.audience,sub:'2',sid:randomUUID(),iat:Math.floor(Date.now()/1000),exp:Math.floor(Date.now()/1000)+3600,...claims},privateKey,{algorithm:'RS256',header:{kid:'user-access-v1',typ:'at+jwt',...header}});
before(async()=>{
  upstream=http.createServer(async(req,res)=>{
    calls++;assert.equal(req.url,'/api/v1/internal/oauth2/introspect');assert.equal(req.method,'POST');
    assert.equal(req.headers['x-internal-api-key'],config.bookToUserKey);assert.match(req.headers['content-type'],/^application\/x-www-form-urlencoded/);
    let raw='';for await(const part of req)raw+=part;
    const form=new URLSearchParams(raw);assert.equal(form.get('token_type_hint'),'access_token');
    const claims=jwt.decode(form.get('token'));
    const data={active:true,sub:claims.sub,sid:claims.sid,iss:claims.iss,aud:claims.aud,iat:claims.iat,exp:claims.exp,token_type:'Bearer',roles:currentRoles};
    if(mode==='http'){res.writeHead(401);res.end('{}');return;}
    if(mode==='timeout'){setTimeout(()=>res.end('{}'),300).unref();return;}
    if(mode==='json'){res.end('not-json');return;}
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(reply?reply(data):data));
  });
  await new Promise(r=>upstream.listen(0,'127.0.0.1',r));config.userServiceUrl=`http://127.0.0.1:${upstream.address().port}`;
  app=express();const auth=authentication(config);
  app.use(auth.serviceIdentity);
  app.get('/public',(req,res)=>res.json({success:true}));
  app.get('/protected',...auth.staff,(req,res)=>res.json(req.user));
  app.get('/internal/stats/books',auth.adminOrInternal,(req,res)=>res.json({service:req.service?.name,user:req.user}));
  app.get('/internal/stats/reads',auth.internal,(req,res)=>res.json(req.service));
  app.patch('/books/stock',auth.internal,(req,res)=>res.json(req.service));
  app.post('/books/reserve-stock',auth.internal,(req,res)=>res.json(req.service));
  app.get('/books/:id',(req,res)=>res.json({success:true}));app.use(errorHandler);
});
after(async()=>{await new Promise(r=>upstream.close(r));});
const protectedRequest=token=>request(app).get('/protected').set('Authorization',`Bearer ${token}`);

test('Official public key is copied unchanged and config has strict directional requirements',async()=>{
  const original=await readFile(new URL('../../../user-access-public.pem',import.meta.url));
  const copy=await readFile(new URL('../src/config/user-access-public.pem',import.meta.url));assert.deepEqual(copy,original);
  assert.equal(createPublicKey(copy).asymmetricKeyDetails.modulusLength,3072);
  assert.deepEqual(validateSecurityConfig(config),[]);
  assert.ok(validateSecurityConfig({...config,bookToUserKey:''}).some(x=>x.includes('BOOK_TO_USER_KEY')));
  assert.ok(validateSecurityConfig({...config,internalKeys:{BORROW:config.internalKeys.ADMIN,ADMIN:config.internalKeys.ADMIN}}).length);
  assert.ok(validateSecurityConfig({...config,nodeEnv:'production'}).some(x=>x.includes('HTTPS')));
  const c=readConfig({});assert.equal(c.jwt.issuer,'urn:library:user-service');assert.equal(c.jwt.audience,'library-api');assert.equal(c.jwt.kid,'user-access-v1');
  assert.equal('secret' in c.jwt,false);assert.deepEqual(c.internalKeys,{BORROW:'',ADMIN:''});
});

test('Protected routes introspect every time; current roles and revocation override token/header roles',async()=>{
  mode='ok';reply=undefined;currentRoles=['LIBRARIAN'];const token=issue(),start=calls;
  const response=await protectedRequest(token).expect(200);assert.deepEqual(response.body.roles,['LIBRARIAN']);assert.equal(response.body.id,2);
  await protectedRequest(token).expect(200);assert.equal(calls,start+2);
  currentRoles=['READER'];await protectedRequest(token).expect(403);
  await protectedRequest(issue({role:'ADMIN',roles:['ADMIN']})).set('X-Role','ADMIN').set('X-User-Id','1').expect(403);
  currentRoles=['READER','ADMIN'];await protectedRequest(token).expect(200);
  reply=()=>({active:false});await protectedRequest(token).expect(401);reply=undefined;currentRoles=['LIBRARIAN'];
});

test('RS256 JWT contract rejects invalid headers, claims, lifetime and old HS256 without introspection',async()=>{
  const now=Math.floor(Date.now()/1000),start=calls;
  await request(app).get('/protected').expect(401);
  const invalid=[
    issue({}, {kid:'other'}),issue({}, {typ:'JWT'}),issue({iss:'wrong'}),issue({aud:'wrong'}),issue({sub:'0'}),issue({sub:'2147483648'}),issue({sid:'invalid'}),
    issue({iat:now+31,exp:now+3600}),issue({iat:now-4000,exp:now-400}),issue({iat:now,exp:now+3601}),
    jwt.sign({sub:'2'},privateKey,{algorithm:'RS256',header:{kid:'user-access-v1',typ:'at+jwt'}}),
    jwt.sign({sub:'2'},'test-legacy-key',{algorithm:'HS256'})
  ];
  for(const token of invalid)await protectedRequest(token).expect(401);
  assert.equal(calls,start);
  await protectedRequest(issue({aud:['another-api','library-api']})).expect(200);
  await protectedRequest(issue({iat:now-3605,exp:now-5})).expect(200);
});

test('Introspection failures distinguish inactive 401 from unavailable or malformed 503',async()=>{
  const token=issue();
  for(const failure of ['http','json','timeout']){mode=failure;await protectedRequest(token).expect(503);}
  mode='ok';
  for(const transform of [d=>({success:true,data:d}),d=>({...d,sub:'99'}),d=>({...d,sid:randomUUID()}),d=>({...d,iss:'wrong'}),d=>({...d,aud:'wrong'}),d=>({...d,exp:d.exp+1}),d=>({...d,iat:d.iat+1}),d=>({...d,roles:'ADMIN'}),d=>({...d,roles:[null]}),d=>({...d,token_type:'refresh_token'}),()=>({})]){
    reply=transform;await protectedRequest(token).expect(503);
  }
  reply=undefined;
  const unconfigured=express(),auth=authentication({...config,bookToUserKey:''});unconfigured.get('/protected',auth.requireJwt,(req,res)=>res.end());unconfigured.use(errorHandler);
  await request(unconfigured).get('/protected').set('Authorization',`Bearer ${token}`).expect(503);
  const start=calls;mode='http';await request(app).get('/public').expect(200);assert.equal(calls,start);mode='ok';
});

test('API keys identify callers with method/path scopes; JWT cannot replace service identity',async()=>{
  const call=(method,url,key)=>{const r=request(app)[method](url);return key?r.set('X-Internal-Api-Key',key):r;};
  await call('patch','/books/stock',config.internalKeys.BORROW).expect(200);
  await call('post','/books/reserve-stock',config.internalKeys.BORROW).expect(200);
  await call('get','/books/1',config.internalKeys.BORROW).expect(200);
  await call('get','/internal/stats/books',config.internalKeys.ADMIN).expect(200);
  await call('get','/internal/stats/reads',config.internalKeys.ADMIN).expect(200);
  await call('patch','/books/stock',config.internalKeys.ADMIN).expect(403);
  await call('get','/internal/stats/books',config.internalKeys.BORROW).expect(403);
  await call('post','/books/stock',config.internalKeys.BORROW).expect(403);
  await call('get','/protected',config.internalKeys.ADMIN).expect(403);
  await call('get','/internal/stats/books','wrong').set('Authorization',`Bearer ${issue()}`).expect(401);
  await call('patch','/books/stock').set('Authorization',`Bearer ${issue()}`).expect(401);
  await call('patch','/books/stock').set('X-Internal-Service-Token',config.internalKeys.BORROW).expect(401);
});
