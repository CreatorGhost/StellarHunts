import { registerAs } from '@nestjs/config';

function toBoolean(value: string | undefined): boolean {
  if (value === undefined) return false;
  return value === 'true' || value === '1';
}

/** Parses an integer env var, keeping an explicit `0` (unlike `|| fallback`). */
function toInt(value: string | undefined, fallback: number): number {
  const parsed = parseInt(value ?? '', 10);
  return Number.isNaN(parsed) ? fallback : parsed;
}

export default registerAs('database', () => ({
  host: process.env.DATABASE_HOST || 'localhost',
  port: parseInt(process.env.DATABASE_PORT, 10) || 5432,
  user: process.env.DATABASE_USER,
  password: process.env.DATABASE_PASSWORD,
  name: process.env.DATABASE_NAME,
  synchronize:
    process.env.NODE_ENV !== 'production' &&
    toBoolean(process.env.DATABASE_SYNC),
  autoload: toBoolean(process.env.DATABASE_LOAD) || true,
  // Connection pool and timeouts. Without these, node-postgres waits
  // indefinitely for a free connection and the server applies no statement
  // limit, so a traffic burst or a slow query can exhaust the pool and hang
  // requests. Defaults mirror the Joi schema in `config.validation.ts`.
  poolMax: toInt(process.env.DATABASE_POOL_MAX, 10),
  poolMin: toInt(process.env.DATABASE_POOL_MIN, 0),
  connectionTimeoutMs: toInt(process.env.DATABASE_CONNECTION_TIMEOUT_MS, 10000),
  idleTimeoutMs: toInt(process.env.DATABASE_IDLE_TIMEOUT_MS, 30000),
  statementTimeoutMs: toInt(process.env.DATABASE_STATEMENT_TIMEOUT_MS, 30000),
}));
