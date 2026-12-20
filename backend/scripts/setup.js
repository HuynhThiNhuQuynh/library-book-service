import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { randomBytes } from 'node:crypto';
import { readFile,writeFile } from 'node:fs/promises';
import { parse } from 'dotenv';

let existing={};
try { existing=parse(await readFile('.env','utf8')); } catch(err) { if(err.code!=='ENOENT') throw err; }
const rl=createInterface({input:process.stdin,output:process.stdout});
async function ask(label,key,fallback) { const value=(await rl.question(`${label} [${existing[key] || fallback}]: `)).trim();return value || existing[key] || fallback; }
console.log('Nhập thông tin ở pgAdmin → chuột phải server → Properties → Connection. Không thay đổi CSDL.');
const host=await ask('Host','DB_HOST','localhost'),port=await ask('Port','DB_PORT','5432'),database=await ask('Database','DB_NAME','BookDB'),user=await ask('Username','DB_USER','postgres');
rl.close();
process.stdout.write('Mật khẩu PostgreSQL (ẩn khi nhập, Enter để giữ mật khẩu đã lưu): ');
const silentOutput=new Writable({write(chunk,encoding,callback){callback();}});
const secretRl=createInterface({input:process.stdin,output:silentOutput,terminal:process.stdin.isTTY});
const password=await secretRl.question('');
secretRl.close();process.stdout.write('\n');
const values={NODE_ENV:'development',HOST:'127.0.0.1',PORT:'3002',DB_HOST:host,DB_PORT:port,DB_NAME:database,DB_USER:user,DB_PASSWORD:password || existing.DB_PASSWORD || '',DB_SSL:'false',
  JWT_ISSUER:'urn:library:user-service',JWT_AUDIENCE:'library-api',JWT_KEY_ID:'user-access-v1',JWT_PUBLIC_KEY_PATH:existing.JWT_PUBLIC_KEY_PATH||'src/config/user-access-public.pem',
  BORROW_TO_BOOK_KEY:existing.BORROW_TO_BOOK_KEY||randomBytes(32).toString('hex'),ADMIN_TO_BOOK_KEY:existing.ADMIN_TO_BOOK_KEY||randomBytes(32).toString('hex'),
  USER_SERVICE_URL:existing.USER_SERVICE_URL || '',ADMIN_SERVICE_URL:existing.ADMIN_SERVICE_URL || '',
  BOOK_TO_USER_KEY:existing.BOOK_TO_USER_KEY||'',BOOK_TO_ADMIN_KEY:existing.BOOK_TO_ADMIN_KEY||'',
  SERVICE_TIMEOUT_MS:existing.SERVICE_TIMEOUT_MS || '5000',EBOOK_STORAGE_DIR:existing.EBOOK_STORAGE_DIR || 'storage/ebooks',RESERVATION_TTL_SECONDS:existing.RESERVATION_TTL_SECONDS || '0',
  CORS_ORIGINS:existing.CORS_ORIGINS || 'http://localhost:5173,http://localhost:3000'};
// Single quoted dotenv values preserve # and backslashes in passwords.
for(const value of Object.values(values)) if(/[\r\n']/.test(value)) throw new Error('Giá trị chứa dấu nháy đơn hoặc xuống dòng: hãy cấu hình .env trực tiếp.');
await writeFile('.env',Object.entries(values).map(([key,value])=>`${key}='${value}'`).join('\n')+'\n',{mode:0o600});
console.log('Đã lưu .env (được .gitignore bỏ qua). Tiếp theo: npm run db:check, npm run dev.');
console.log('Book chỉ verify Public Key. Nhận USER_SERVICE_URL/BOOK_TO_USER_KEY từ User; BOOK_TO_ADMIN_KEY từ Admin. Chia sẻ riêng hai khóa Book cấp cho đúng Borrow/Admin. Test độc lập bằng npm run postman:lab.');
