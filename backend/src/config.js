import 'dotenv/config';
import path from 'node:path';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const backendRoot=fileURLToPath(new URL('../',import.meta.url));

export function readConfig(env = process.env) {
  const publicKeyPath=path.resolve(backendRoot,env.JWT_PUBLIC_KEY_PATH||'src/config/user-access-public.pem');
  let publicKey='';try{publicKey=readFileSync(publicKeyPath,'utf8');}catch{/* Startup validates this; DB tooling remains usable. */}
  return {
    nodeEnv: env.NODE_ENV || 'development',
    host: env.HOST || '127.0.0.1',
    port: Number(env.PORT || 3002),
    db: {
      host: env.DB_HOST || 'localhost', port: Number(env.DB_PORT || 5432),
      database: env.DB_NAME || 'BookDB', user: env.DB_USER || 'postgres',
      password: env.DB_PASSWORD || '',
      ssl: env.DB_SSL === 'true' ? { rejectUnauthorized: true } : false,
      max: 10, connectionTimeoutMillis: 5000, statement_timeout: 10000,
    },
    jwt: {publicKey,publicKeyPath,issuer:env.JWT_ISSUER||'urn:library:user-service',audience:env.JWT_AUDIENCE||'library-api',kid:env.JWT_KEY_ID||'user-access-v1'},
    internalKeys:{BORROW:env.BORROW_TO_BOOK_KEY||'',ADMIN:env.ADMIN_TO_BOOK_KEY||''},
    userServiceUrl:env.USER_SERVICE_URL || '',adminServiceUrl:env.ADMIN_SERVICE_URL || '',
    bookToUserKey:env.BOOK_TO_USER_KEY||'',bookToAdminKey:env.BOOK_TO_ADMIN_KEY||'',
    serviceTimeoutMs:Number(env.SERVICE_TIMEOUT_MS || 5000),
    ebookStorageDir:path.resolve(env.EBOOK_STORAGE_DIR || 'storage/ebooks'),
    reservationTtlSeconds:Number(env.RESERVATION_TTL_SECONDS || 0),
    corsOrigins: (env.CORS_ORIGINS || '').split(',').map(x => x.trim()).filter(Boolean),
  };
}
