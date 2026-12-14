import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import net from 'node:net';
import pg from 'pg';

const exec=promisify(execFile);
export async function startTestPostgres() {
  // Always create a separate cluster. Never use the application's DB_* variables.
  const bin=process.env.PG_BIN || (process.platform==='win32' ? 'C:/Program Files/PostgreSQL/18/bin' : (await exec('pg_config',['--bindir'])).stdout.trim());
  const suffix=process.platform==='win32'?'.exe':'';
  const root=await mkdtemp(path.join(tmpdir(),'book-service-test-'));
  const data=path.join(root,'data');
  const run=(command,args)=>exec(path.join(bin,command+suffix),args,{windowsHide:true,timeout:60000});
  const listener=net.createServer();
  await new Promise(resolve=>listener.listen(0,'127.0.0.1',resolve));
  const port=listener.address().port;
  await new Promise(resolve=>listener.close(resolve));
  let pool,started=false;
  async function stop() {
    if(pool) await pool.end();
    if(started) {
      try {await run('pg_ctl',['-D',data,'-m','fast','-w','stop']);}
      catch(error) {
        // Windows Ctrl+C can also stop the child PostgreSQL process. Only
        // tolerate an already-stopped cluster; never delete an active data dir.
        try {await readFile(path.join(data,'postmaster.pid'));throw error;}
        catch(check){if(check.code!=='ENOENT')throw check;}
      }
      started=false;
    }
    const resolved=path.resolve(root);
    if(path.dirname(resolved)!==path.resolve(tmpdir()) || !path.basename(resolved).startsWith('book-service-test-')) throw new Error('Unexpected test directory');
    await rm(resolved,{recursive:true,force:true});
  }
  try {
    await run('initdb',['-D',data,'-A','trust','-U','postgres','--no-locale','--no-sync','-E','UTF8']);
    await run('pg_ctl',['-D',data,'-o',`-p ${port} -h 127.0.0.1`,'-l',path.join(root,'postgres.log'),'-w','start']);
    started=true;
    pool=new pg.Pool({host:'127.0.0.1',port,user:'postgres',database:'postgres',max:20});
    await pool.query(await readFile(new URL('../sql/BookDB.sql',import.meta.url),'utf8'));
    await pool.query(await readFile(new URL('../sql/BookDB_SeedData.sql',import.meta.url),'utf8'));
    return {pool,stop};
  } catch(err) { await stop(); throw err; }
}
