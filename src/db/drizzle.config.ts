import { defineConfig } from 'drizzle-kit';
import * as dotenv from 'dotenv';

dotenv.config();

const sqlHost = process.env['SQL_HOST'];
const sqlDbName = process.env['SQL_DB_NAME'];
const user = process.env['SQL_ADMIN_USER'];
const password = process.env['SQL_ADMIN_PASSWORD'];

if (!sqlHost) throw new Error('SQL_HOST must be set in environment variables.');
if (!sqlDbName) throw new Error('SQL_DB_NAME must be set in environment variables.');
if (!user) throw new Error('SQL_ADMIN_USER must be set in environment variables.');
if (!password) throw new Error('SQL_ADMIN_PASSWORD must be set in environment variables.');

const normalizedHost = sqlHost.trim().toLowerCase();
const isLocalDbHost =
  normalizedHost === 'localhost' ||
  normalizedHost === '127.0.0.1' ||
  normalizedHost === '::1';
const sslFlag = (process.env['SQL_SSL'] ?? '').trim().toLowerCase();
const sslOption =
  sslFlag === 'false' || (sslFlag === '' && isLocalDbHost)
    ? false
    : { rejectUnauthorized: true };

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  schemaFilter: ['public'],
  dbCredentials: {
    host: sqlHost,
    user,
    password,
    database: sqlDbName,
    ssl: sslOption,
  },
  verbose: true,
});
