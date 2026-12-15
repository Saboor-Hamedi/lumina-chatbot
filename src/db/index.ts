import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import fs from 'fs';
import os from 'os';
import path from 'path';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
  var _postgresDb: NodePgDatabase<typeof schema> | undefined;
  var _postgresMode: 'local-postgres' | 'sandbox-postgres' | undefined;
  var _postgresHostLabel: string | undefined;
}

/**
 * Look up a password in the standard libpq password file
 * (%APPDATA%\postgresql\pgpass.conf on Windows, ~/.pgpass elsewhere,
 * or $PGPASSFILE). Returns undefined when no matching entry exists.
 * This lets a password-protected local PostgreSQL work without an
 * SQL_PASSWORD in .env, exactly like psql does.
 */
export function lookupPgpassPassword(host: string, port: number, database: string, user: string): string | undefined {
  const pgpassPath =
    process.env.PGPASSFILE ||
    (process.platform === 'win32'
      ? path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'postgresql', 'pgpass.conf')
      : path.join(os.homedir(), '.pgpass'));
  try {
    if (!fs.existsSync(pgpassPath)) return undefined;
    for (const rawLine of fs.readFileSync(pgpassPath, 'utf8').split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      // Honor backslash escapes for ':' and '\' inside fields.
      const fields = line
        .replace(/\\\\/g, '\u0000')
        .replace(/\\:/g, '\u0001')
        .split(':')
        .map((f) => f.replace(/\u0000/g, '\\').replace(/\u0001/g, ':'));
      if (fields.length !== 5) continue;
      const [h, p, db, u, password] = fields;
      const matches = (want: string, got: string) => want === '*' || want === got;
      if (
        matches(h, host) &&
        matches(p, String(port)) &&
        matches(db, database) &&
        matches(u, user)
      ) {
        return password;
      }
    }
  } catch {
    // Ignore unreadable pgpass files; env vars remain the primary source.
  }
  return undefined;
}

function buildDefaultPool(): Pool {
  const host = process.env.SQL_HOST || '127.0.0.1';
  const port = process.env.SQL_PORT ? Number(process.env.SQL_PORT) : 5432;
  const user = process.env.SQL_USER || 'postgres';
  const database = process.env.SQL_DB_NAME || 'lumina_research';
  const newPool = new Pool({
    host,
    port,
    user,
    password:
      process.env.SQL_PASSWORD ||
      lookupPgpassPassword(host, port, database, user) ||
      undefined,
    database,
    max: 10,
    connectionTimeoutMillis: 3000,
  });

  // Silent: idle-client failures are normal before first-run migration.
  newPool.on('error', () => {});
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
  const resolvedPassword =
    config.password ||
    lookupPgpassPassword(config.host, config.port, config.database, config.user) ||
    undefined;

  const nextPool = new Pool({
    host: config.host,
    port: config.port,
    user: config.user,
    password: resolvedPassword,
    database: config.database,
    max: 10,
    connectionTimeoutMillis: 4000,
  });
  nextPool.on('error', () => {});

  // Verify connectivity before swapping
  const client = await nextPool.connect();
  client.release();

  const previousPool = global._postgresPool;
  global._postgresPool = nextPool;
  global._postgresDb = drizzle(nextPool, { schema });
  const isSocket = config.host.startsWith('/');
  global._postgresMode = isSocket ? 'sandbox-postgres' : 'local-postgres';
  global._postgresHostLabel = isSocket ? 'Local PostgreSQL (Workspace Socket)' : `${config.host}:${config.port}`;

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
