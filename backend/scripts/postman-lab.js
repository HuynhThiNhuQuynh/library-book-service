import http from 'node:http';
import {randomBytes,randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {mkdir,mkdtemp,writeFile,rm,access} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {PDFDocument} from 'pdf-lib';
import {startTestPostgres} from '../test/postgres-helper.js';
import {createApp} from '../src/app.js';
import {stockService} from '../src/services/stock.js';
import {testIssuer} from '../test/auth-fixture.js';

// This executable never reads .env database settings: startTestPostgres creates
// its own cluster, seeds it and removes only that verified temporary directory.
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const postman=path.join(root,'postman');
const apiPort=Number(process.env.POSTMAN_API_PORT||3102),mockPort=Number(process.env.POSTMAN_MOCK_PORT||3101);
if(![apiPort,mockPort].every(n=>Number.isInteger(n)&&n>1024&&n<=65535)||apiPort===mockPort)throw Error('Invalid lab ports');
const borrowKey=randomBytes(32).toString('hex'),adminKey=randomBytes(32).toString('hex'),userKey=randomBytes(32).toString('hex'),policyKey=randomBytes(32).toString('hex'),labKey=randomBytes(32).toString('hex');
const issuer=testIssuer();
const config={nodeEnv:'test',corsOrigins:[],internalKeys:{BORROW:borrowKey,ADMIN:adminKey},bookToUserKey:userKey,bookToAdminKey:policyKey,serviceTimeoutMs:2000,
  reservationTtlSeconds:0,jwt:issuer.config,
  userServiceUrl:`http://127.0.0.1:${mockPort}`,adminServiceUrl:`http://127.0.0.1:${mockPort}`};
let db,mocks,server,storage,stopping=false;
let state={};
const reset=()=>{state={readerTier:'FREE',readerStatus:'ACTIVE',previewPercent:10,userUnavailable:false,adminUnavailable:false};};reset();
async function fault(enabled,bookId){
  await db.pool.query('DROP TRIGGER IF EXISTS postman_fault ON inventorylogs');
  await db.pool.query('DROP FUNCTION IF EXISTS postman_fault()');
  if(enabled){
    if(!Number.isInteger(bookId)||bookId<1)throw Error('bookId must be an integer');
    await db.pool.query(`CREATE FUNCTION postman_fault() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.bookid=${bookId} AND NEW.transactiontype='BORROW' THEN RAISE EXCEPTION 'postman intentional failure'; END IF; RETURN NEW; END $$`);
    await db.pool.query('CREATE TRIGGER postman_fault BEFORE INSERT ON inventorylogs FOR EACH ROW EXECUTE FUNCTION postman_fault()');
  }
}
async function stop(){
  if(stopping)return;stopping=true;
  if(server)await new Promise(r=>server.close(r));
  if(mocks)await new Promise(r=>mocks.close(r));
  if(db)await db.stop();
  if(storage&&path.dirname(storage)===path.resolve(tmpdir())&&path.basename(storage).startsWith('libhub-postman-ebooks-'))await rm(storage,{recursive:true,force:true});
}
const listen=s=>new Promise((resolve,reject)=>{s.once('error',reject);s.once('listening',resolve);});
try{
  console.log('Creating isolated PostgreSQL lab (about 60-90 seconds). Application BookDB is not used.');
  db=await startTestPostgres();storage=await mkdtemp(path.join(tmpdir(),'libhub-postman-ebooks-'));config.ebookStorageDir=storage;
  mocks=http.createServer(async(req,res)=>{
    const send=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(data));};
    try{
      if(req.url.startsWith('/__lab/')){
        if(req.headers['x-lab-key']!==labKey)return send(401,{success:false});
        if(req.url==='/__lab/health'&&req.method==='GET')return send(200,{success:true,mode:'isolated-postman-lab'});
        if(req.method!=='POST')return send(405,{success:false});
        if(req.url==='/__lab/shutdown'){send(200,{success:true});setImmediate(()=>stop().then(()=>process.exit(0)).catch(()=>process.exit(1)));return;}
        let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>4096)return send(413,{success:false});}
        const body=JSON.parse(raw||'{}');
        if(req.url==='/__lab/state'){
          if(body.reset===true){reset();await fault(false);}
          for(const [name,value]of Object.entries(body)){
            if(name==='reset')continue;
            if(!Object.hasOwn(state,name))return send(400,{success:false});
            if(name==='readerTier'&&!['FREE','VIP','EXPIRED'].includes(value))return send(400,{success:false});
            if(name==='readerStatus'&&!['ACTIVE','BANNED','DELETED'].includes(value))return send(400,{success:false});
            if(name==='previewPercent'&&(typeof value!=='number'||value<0||value>100))return send(400,{success:false});
            if(name.endsWith('Unavailable')&&typeof value!=='boolean')return send(400,{success:false});
            state[name]=value;
          }
          return send(200,{success:true,data:state});
        }
        if(req.url==='/__lab/fault'){await fault(body.enabled===true,body.bookId);return send(200,{success:true});}
        if(req.url==='/__lab/expire'){
          if(!Number.isInteger(body.reservationId)||body.reservationId<1)return send(400,{success:false});
          await db.pool.query("UPDATE stockreservations SET createdat=now()-interval '2 minutes',expiresat=now()-interval '1 minute' WHERE id=$1 AND status='HELD'",[body.reservationId]);
          await stockService(db.pool,config).expire();
          return send(200,{success:true});
        }
        return send(404,{success:false});
      }
      if(req.headers['x-internal-api-key']!==(req.url.includes('/admin/')?policyKey:userKey))return send(401,{success:false});
      if(req.url==='/api/v1/internal/oauth2/introspect'&&req.method==='POST'){
        if(state.userUnavailable)return send(503,{success:false});
        if(!req.headers['content-type']?.startsWith('application/x-www-form-urlencoded'))return send(400,{active:false});
        let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>20000)return send(413,{active:false});}
        const form=new URLSearchParams(raw);if(form.get('token_type_hint')!=='access_token')return send(400,{active:false});
        const data=issuer.introspection(form.get('token'));
        if(data.active&&data.sub==='3'&&state.readerStatus!=='ACTIVE')return send(200,{active:false});
        return send(200,data);
      }
      const match=/^\/api\/v1\/internal\/users\/(\d+)$/.exec(req.url);
      if(match){
        if(state.userUnavailable)return send(503,{success:false});
        const id=Number(match[1]),tier=id===4?'VIP':state.readerTier;
        return send(200,{success:true,data:{id,status:id===4?'ACTIVE':state.readerStatus,membershipTier:tier==='EXPIRED'?'VIP':tier,
          vipExpiredAt:tier==='VIP'?new Date(Date.now()+30*86400000).toISOString():tier==='EXPIRED'?'2020-01-01T00:00:00Z':null}});
      }
      if(req.url==='/api/v1/admin/packages/FREE')return state.adminUnavailable?send(503,{success:false}):send(200,{success:true,data:{membershipTier:'FREE',freeEbookPreviewPercent:state.previewPercent,version:1}});
      send(404,{success:false});
    }catch(e){send(400,{success:false,message:'Invalid lab control request'});}
  }).listen(mockPort,'127.0.0.1');await listen(mocks);
  server=createApp({pool:db.pool,config}).listen(apiPort,'127.0.0.1');await listen(server);
  await mkdir(path.join(postman,'.local'),{recursive:true});await mkdir(path.join(postman,'files'),{recursive:true});
  for(const pages of [20,6]){
    const destination=path.join(postman,'files',`LibHub_${pages}_pages.pdf`);
    try{await access(destination);continue;}catch(e){if(e.code!=='ENOENT')throw e;}
    const pdf=await PDFDocument.create();for(let i=0;i<pages;i++)pdf.addPage().drawText(`LibHub Postman test - Page ${i+1} of ${pages}`);
    await writeFile(destination,await pdf.save());
  }
  await writeFile(path.join(postman,'files','invalid.pdf'),'This is intentionally not a PDF.');
  await writeFile(path.join(postman,'files','too-large.pdf'),Buffer.alloc(52428801));
  const sign=(role,id)=>issuer.sign(role,id);
  const values={serverUrl:`http://127.0.0.1:${apiPort}`,baseUrl:`http://127.0.0.1:${apiPort}/api/v1`,labUrl:`http://127.0.0.1:${mockPort}`,
    borrowBookKey:borrowKey,adminBookKey:adminKey,labKey,adminToken:sign('ADMIN',1),librarianToken:sign('LIBRARIAN',2),readerToken:sign('READER',3),vipToken:sign('READER',4)};
  const environment={id:randomUUID(),name:'LibHub - isolated Postman lab',values:Object.entries(values).map(([key,value])=>({key,value,type:/Token|Key/.test(key)?'secret':'default',enabled:true})),_postman_variable_scope:'environment'};
  const target=path.join(postman,'.local','LibHub.local.postman_environment.json');
  await writeFile(target,JSON.stringify(environment,null,2),{mode:0o600});
  console.log(`LAB READY: ${values.serverUrl}/docs/`);
  console.log(`Import environment: ${target}`);
  console.log(`Postman working directory: ${postman}`);
  console.log('Import collection: postman/LibHub_34_API.postman_collection.json');
  console.log('RS256 tokens expire in 1 hour; roles come from mock introspection. Keep this terminal open. Run npm run postman:stop from another terminal for graceful cleanup.');
  for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>stop().then(()=>process.exit(0)).catch(()=>process.exit(1)));
}catch(e){console.error('Postman lab failed:',e.code||e.name);await stop();process.exitCode=1;}
