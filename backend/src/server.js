import { readConfig } from './config.js';
import { createPool,checkDatabase } from './db.js';
import { createApp } from './app.js';
import {stockService} from './services/stock.js';

const config=readConfig();
if(!Number.isInteger(config.reservationTtlSeconds)||config.reservationTtlSeconds<0||config.reservationTtlSeconds>2147483647||!Number.isInteger(config.serviceTimeoutMs)||config.serviceTimeoutMs<1||config.serviceTimeoutMs>60000) {
  console.error('RESERVATION_TTL_SECONDS hoặc SERVICE_TIMEOUT_MS không hợp lệ.');process.exit(1);
}
if(!config.jwt.secret || config.jwt.secret.length<32 || config.internalToken.length<32) {
  console.error('Chạy npm run setup để cấu hình JWT_SECRET và INTERNAL_API_KEY hoặc INTERNAL_SERVICE_TOKEN cũ (ít nhất 32 ký tự).');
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
  const stock=stockService(pool,config);
  let expiring=false;
  const expiryJob=setInterval(async()=>{
    if(expiring)return;expiring=true;
    try {await stock.expire();}catch(e){console.error('Reservation expiry failed:',e.code||e.name);}finally{expiring=false;}
  },30000);
  expiryJob.unref();
  const stop=()=>{clearInterval(expiryJob);server.close(async()=>{await pool.end();process.exit(0);});};
  process.on('SIGINT',stop);
  process.on('SIGTERM',stop);
  server.on('error',async err=>{console.error('Không mở được cổng HTTP:',err.code);await pool.end();process.exitCode=1;});
} catch(err) {
  console.error(`Không kết nối/đọc được BookDB (${err.code || err.name}). ${err.code==='DB_PASSWORD_MISSING' ? err.message : 'Kiểm tra .env; schema cũ cần npm run db:migrate rồi npm run db:check.'} Backend không tự chạy migration hoặc seed.`);
  if(pool) await pool.end();
  process.exitCode=1;
}
