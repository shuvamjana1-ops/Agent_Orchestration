import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

export const createPool = () => {
  if (!global._postgresPool) {
    const sqlHost = (process.env['SQL_HOST'] ?? '').trim().toLowerCase();
    const isLocalHost =
      !sqlHost ||
      sqlHost === 'localhost' ||
      sqlHost === '127.0.0.1' ||
      sqlHost === '::1' ||
      sqlHost.startsWith('/');
    const sslFlag = (process.env['SQL_SSL'] ?? '').trim().toLowerCase();
    const ssl =
      sslFlag === 'false' || (sslFlag === '' && isLocalHost)
        ? false
        : { rejectUnauthorized: true };

    global._postgresPool = new Pool({
      host: process.env['SQL_HOST'],
      user: process.env['SQL_USER'],
      password: process.env['SQL_PASSWORD'],
      database: process.env['SQL_DB_NAME'],
      ssl,
      max: 10,
      idleTimeoutMillis: 15000,
      connectionTimeoutMillis: 15000,
      statement_timeout: 15000,
      query_timeout: 15000,
    });

    global._postgresPool.on('error', (err) => {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code ?? '')
          : '';
      const msg = err instanceof Error ? err.message : 'unknown error';
      if (
        code === '57P01' ||
        code === 'ECONNRESET' ||
        msg.includes('Connection terminated unexpectedly')
      ) {
        console.warn(`Idle SQL pool connection closed (${code || 'terminated'}). Pool will open a new connection on the next request.`);
        return;
      }
      console.error(`Unexpected error on idle SQL pool client${code ? ` [${code}]` : ''}: ${msg}`);
    });
  }
  return global._postgresPool;
};

const pool = createPool();
export const db = drizzle(pool, { schema });
