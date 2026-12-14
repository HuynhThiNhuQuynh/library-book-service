import {readFile} from 'node:fs/promises';
const env=JSON.parse(await readFile(new URL('../postman/.local/LibHub.local.postman_environment.json',import.meta.url),'utf8'));
const values=Object.fromEntries(env.values.map(x=>[x.key,x.value]));
const url=new URL('/__lab/shutdown',values.labUrl);
if(url.hostname!=='127.0.0.1'||url.protocol!=='http:')throw Error('Only stop the local Postman lab');
try{
  const response=await fetch(url,{method:'POST',headers:{'X-Lab-Key':values.labKey},signal:AbortSignal.timeout(5000)});
  if(!response.ok)throw Error(`HTTP ${response.status}`);
  console.log('Postman lab is shutting down and cleaning its temporary database.');
}catch(error){console.error('Cannot reach the lab:',error.cause?.code||error.message);process.exitCode=1;}
