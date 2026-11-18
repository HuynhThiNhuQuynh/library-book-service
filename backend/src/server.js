import { readConfig } from './config.js';
import { createPool,checkDatabase } from './db.js';
import { createApp } from './app.js';

const config=readConfig();
if(!config.jwt.secret || config.jwt.secret.length<32 || config.internalToken.length<32) {
  console.error('Chạy npm run setup để cấu hình JWT_SECRET và INTERNAL_SERVICE_TOKEN (ít nhất 32 ký tự).');
  process.exit(1);
}
let pool;
try {
  pool=createPool(config.db);
  const stats=await checkDatabase(pool);
  console.log(`Đã kết nối ${stats.database}: ${stats.books} sách.`);
  const server=createApp({pool,config}).listen(config.port,config.host,()=>{
    console.log(`Book Service: http://${config.host}:${config.port}`);
    if(config.nodeEnv!=='production') console.log(`Swagger: http://${config.host}:${config.port}/docs`);
  });
  const stop=()=>server.close(async()=>{await pool.end();process.exit(0);});
  process.on('SIGINT',stop);
  process.on('SIGTERM',stop);
  server.on('error',async err=>{console.error('Không mở được cổng HTTP:',err.code);await pool.end();process.exitCode=1;});
} catch(err) {
  console.error(`Không kết nối/đọc được BookDB (${err.code || err.name}). ${err.code==='DB_PASSWORD_MISSING' ? err.message : 'Kiểm tra .env, chạy npm run db:check.'} Backend không tạo bảng hoặc chạy seed.`);
  if(pool) await pool.end();
  process.exitCode=1;
}
