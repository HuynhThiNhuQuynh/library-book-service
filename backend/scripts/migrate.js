import {readFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readConfig} from '../src/config.js';
import {createPool} from '../src/db.js';

const config=readConfig(),pool=createPool(config.db);
try {
  const names=['authors','categories','publishers','books','bookauthors','reviews','inventorylogs'];
  const counts=async()=>Object.fromEntries(await Promise.all(names.map(async name=>[name,(await pool.query(`SELECT count(*)::int AS n FROM ${name}`)).rows[0].n])));
  const before=await counts();
  const backup=path.resolve('backups',`before-34-api-${new Date().toISOString().replace(/[:.]/g,'-')}.dump`);
  await mkdir(path.dirname(backup),{recursive:true,mode:0o700});
  const executable=process.env.PG_BIN?path.join(process.env.PG_BIN,process.platform==='win32'?'pg_dump.exe':'pg_dump'):
    process.platform==='win32'?'C:/Program Files/PostgreSQL/18/bin/pg_dump.exe':'pg_dump';
  await promisify(execFile)(executable,['--host',config.db.host,'--port',String(config.db.port),'--username',config.db.user,'--dbname',config.db.database,'--format=custom','--file',backup],
    {windowsHide:true,timeout:120000,env:{...process.env,PGPASSWORD:config.db.password,PGSSLMODE:config.db.ssl?'verify-full':'prefer'}});
  await pool.query(await readFile(new URL('../sql/migrations/001_book_ereading.sql',import.meta.url),'utf8'));
  const after=await counts();
  if(JSON.stringify(before)!==JSON.stringify(after))throw Error('Unexpected row counts after migration');
  console.log(JSON.stringify({migration:'001_book_ereading',database:config.db.database,before,after,backup},null,2));
} catch(e) {console.error('Migration failed:',e.code||e.name);process.exitCode=1;}
finally {await pool.end();}
