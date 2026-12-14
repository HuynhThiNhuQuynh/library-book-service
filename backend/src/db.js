import pg from 'pg';

export function createPool(config) {
  if (!config.password) {
    const error = new Error('Chưa nhập DB_PASSWORD trong .env. Chạy npm run setup để cấu hình.');
    error.code = 'DB_PASSWORD_MISSING';
    throw error;
  }
  const pool = new pg.Pool(config);
  pool.on('error', err => console.error('PostgreSQL pool error:', err.code || 'UNKNOWN'));
  return pool;
}

export async function transaction(pool, work) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function checkDatabase(pool) {
  // Read only: never migrate, recreate tables or seed the user's database.
  const result = await pool.query(`SELECT current_database() AS database,
    (SELECT count(*)::int FROM books) AS books,
    (SELECT count(*)::int FROM authors) AS authors,
    (SELECT count(*)::int FROM categories) AS categories,
    (SELECT count(*)::int FROM publishers) AS publishers,
    (SELECT count(*)::int FROM bookauthors) AS "bookAuthors",
    (SELECT count(*)::int FROM reviews) AS reviews,
    (SELECT count(*)::int FROM inventorylogs) AS "inventoryLogs",
    (SELECT count(*)::int FROM ebookfiles) AS "ebookFiles",
    (SELECT count(*)::int FROM readingprogress) AS "readingProgress",
    (SELECT count(*)::int FROM readingsessions) AS "readingSessions",
    (SELECT count(*)::int FROM stockreservations) AS "stockReservations",
    (SELECT count(*)::int FROM stockreservationitems) AS "stockReservationItems"`);
  await pool.query('SELECT reservedquantity,version,rentalprice,depositprice FROM books LIMIT 0');
  await pool.query('SELECT operationresult FROM inventorylogs LIMIT 0');
  await pool.query('SELECT reserveresult FROM stockreservations LIMIT 0');
  return result.rows[0];
}
