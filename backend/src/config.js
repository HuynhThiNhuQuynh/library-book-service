import 'dotenv/config';

export function readConfig(env = process.env) {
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
    jwt: { secret: env.JWT_SECRET || '', issuer: env.JWT_ISSUER || 'library-user-service', audience: env.JWT_AUDIENCE || 'library-services' },
    internalToken: env.INTERNAL_SERVICE_TOKEN || '',
    corsOrigins: (env.CORS_ORIGINS || '').split(',').map(x => x.trim()).filter(Boolean),
  };
}
