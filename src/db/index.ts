import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
  var _postgresDb: NodePgDatabase<typeof schema> | undefined;
  var _postgresMode: 'local-postgres' | 'sandbox-postgres' | undefined;
  var _postgresHostLabel: string | undefined;
}

function buildDefaultPool(): Pool {
  const newPool = new Pool({
    host: process.env.SQL_HOST || '127.0.0.1',
    port: process.env.SQL_PORT ? Number(process.env.SQL_PORT) : 5432,
    user: process.env.SQL_USER || 'postgres',
    password: process.env.SQL_PASSWORD,
    database: process.env.SQL_DB_NAME || 'lumina_research',
    max: 10,
    connectionTimeoutMillis: 15000,
  });

  newPool.on('error', (err) => {
    console.error('Unexpected error on idle SQL pool client:', err);
  });
  return newPool;
}

export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = buildDefaultPool();
    global._postgresMode = process.env.SQL_HOST && process.env.SQL_HOST.startsWith('/')
      ? 'sandbox-postgres'
      : 'local-postgres';
    global._postgresHostLabel = process.env.SQL_HOST?.startsWith('/')
      ? 'Local PostgreSQL (Workspace Socket)'
      : `${process.env.SQL_HOST || '127.0.0.1'}:${process.env.SQL_PORT || 5432}`;
  }
  return global._postgresPool;
};

export function getActivePool(): Pool {
  return createPool();
}

export function getActiveDb(): NodePgDatabase<typeof schema> {
  if (!global._postgresDb) {
    global._postgresDb = drizzle(getActivePool(), { schema });
  }
  return global._postgresDb;
}

export function getActiveConnectionMeta(): {
  mode: 'local-postgres' | 'sandbox-postgres';
  hostLabel: string;
} {
  createPool();
  return {
    mode: global._postgresMode ?? 'local-postgres',
    hostLabel: global._postgresHostLabel ?? '127.0.0.1:5432',
  };
}

/**
 * Switches the active runtime Pool + Drizzle instance to a newly migrated Local PostgreSQL database.
 */
export async function switchActiveLocalPool(config: {
  host: string;
  port: number;
  user: string;
  password?: string;
  database: string;
}) {
  const nextPool = new Pool({
    host: config.host,
    port: config.port,
    user: config.user,
    password: config.password,
    database: config.database,
    max: 10,
    connectionTimeoutMillis: 5000,
  });
  nextPool.on('error', (err) => {
    console.error('Unexpected error on local PostgreSQL pool client:', err);
  });

  // Verify connectivity before swapping
  const client = await nextPool.connect();
  client.release();

  const previousPool = global._postgresPool;
  global._postgresPool = nextPool;
  global._postgresDb = drizzle(nextPool, { schema });
  global._postgresMode = 'local-postgres';
  global._postgresHostLabel = `${config.host}:${config.port}`;

  if (previousPool && previousPool !== nextPool) {
    previousPool.end().catch(() => {});
  }
}

// Backwards-compatible proxies so existing imports always hit the active pool/db
export const pool: Pool = new Proxy({} as Pool, {
  get(_target, prop) {
    const active = getActivePool();
    const val = Reflect.get(active, prop, active);
    return typeof val === 'function' ? val.bind(active) : val;
  },
});

export const db: NodePgDatabase<typeof schema> = new Proxy({} as NodePgDatabase<typeof schema>, {
  get(_target, prop) {
    const active = getActiveDb();
    const val = Reflect.get(active, prop, active);
    return typeof val === 'function' ? val.bind(active) : val;
  },
});
