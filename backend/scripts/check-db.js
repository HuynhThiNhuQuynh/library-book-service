import { readConfig } from '../src/config.js';
import { createPool,checkDatabase } from '../src/db.js';

const config=readConfig();
let pool;
try { pool=createPool(config.db); console.table(await checkDatabase(pool)); }
catch(err) {
  const hints={ DB_PASSWORD_MISSING:'Chưa nhập DB_PASSWORD trong .env. Chạy npm run setup để cấu hình.', '28P01':'Sai username hoặc mật khẩu PostgreSQL.', '3D000':'Tên database không tồn tại (kiểm tra đúng BookDB/bookdb).', '42P01':'Thiếu bảng hoặc đang kết nối nhầm database.', ECONNREFUSED:'PostgreSQL chưa chạy hoặc sai host/port.' };
  console.error(hints[err.code] || `Không kết nối được PostgreSQL (${err.code || err.name}).`);
  process.exitCode=1;
} finally { if(pool) await pool.end(); }
