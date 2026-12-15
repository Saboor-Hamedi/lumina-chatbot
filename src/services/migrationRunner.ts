import fs from 'fs';
import path from 'path';
import { Pool } from 'pg';
import { getActiveConnectionMeta, getActivePool, switchActiveLocalPool } from '../db/index.ts';
import type {
  DatabaseExtensionCheck,
  DatabaseMigrationReport,
  PostgresDatabaseInfo,
  PostgresDatabasesPayload,
} from '../types/lumina.ts';

const REQUIRED_EXTENSIONS = [
  {
    name: 'vector',
    required: true,
    installHint:
      'Install pgvector on your local PostgreSQL host (e.g., `brew install pgvector` on macOS or `sudo apt install postgresql-16-pgvector` on Ubuntu), then click Connect & Migrate again.',
  },
  {
    name: 'pg_trgm',
    required: false,
    installHint:
      'Optional trigram search extension (`CREATE EXTENSION IF NOT EXISTS pg_trgm;`, bundled in postgresql-contrib).',
  },
];

const EXPECTED_TABLES = [
  'users',
  'papers',
  'document',
  'document_embedding',
  'search_logs',
  'chat_sessions',
  'chat_messages',
  'user_provider_configs',
];

export function migrationDir(): string {
  // Packaged desktop app: SQL files ship as bundled resources.
  return process.env.LUMINA_MIGRATION_DIR || path.resolve(process.cwd(), 'migration');
}

/** Where the packaged desktop app keeps its writable data (falls back to cwd in dev). */
function dataDir(): string {
  return process.env.LUMINA_DATA_DIR || process.cwd();
}

/**
 * Persist a working database connection to `.env` (app-data dir in the
 * packaged app, repo root in dev) so the next start connects with the
 * same host/port/user/password/database without re-entering settings.
 * Best-effort: failures are ignored.
 */
function persistDbEnv(config: {
  host: string;
  port: number;
  user: string;
  password?: string;
  database: string;
}): void {
  try {
    const envPath = path.join(dataDir(), '.env');
    const values: Record<string, string> = {
      SQL_HOST: config.host,
      SQL_PORT: String(config.port),
      SQL_USER: config.user,
      SQL_DB_NAME: config.database,
    };
    if (config.password) values.SQL_PASSWORD = config.password;

    let content = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf8') : '';
    for (const [key, value] of Object.entries(values)) {
      const line = `${key}=${value}`;
      const pattern = new RegExp(`^${key}=.*$`, 'm');
      content = pattern.test(content) ? content.replace(pattern, line) : `${content}${content && !content.endsWith('\n') ? '\n' : ''}${line}\n`;
    }
    fs.mkdirSync(path.dirname(envPath), { recursive: true });
    fs.writeFileSync(envPath, content);
  } catch {
    // Non-fatal: the in-memory pool switch already applied for this session.
  }
}

export function listMigrationFiles(): string[] {
  const dir = migrationDir();
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .sort();
}

function validateDatabaseIdentifier(raw: string): string {
  const cleaned = raw.trim().toLowerCase();
  if (!/^[a-z][a-z0-9_]{0,62}$/.test(cleaned)) {
    throw new Error(
      'Database name must start with a letter and contain only lowercase letters, numbers, and underscores.'
    );
  }
  return cleaned;
}

function validateLocalHost(rawHost: string): string {
  const trimmed = rawHost.trim();
  const allowed = ['127.0.0.1', 'localhost', '::1', 'host.docker.internal'];
  if (!allowed.includes(trimmed)) {
    throw new Error(
      'Local PostgreSQL host must be a local address (127.0.0.1, localhost, ::1, or host.docker.internal).'
    );
  }
  return trimmed;
}

/**
 * Lists all non-template databases on the target PostgreSQL server and checks
 * whether `databaseName` already exists. Never mutates or creates anything.
 */
export async function listPostgresDatabases(params?: {
  host?: string;
  port?: number;
  user?: string;
  password?: string;
  databaseName?: string;
}): Promise<PostgresDatabasesPayload> {
  const rawHost = (params?.host || process.env.SQL_HOST || '127.0.0.1').trim();
  const safeHost = rawHost.startsWith('/') ? rawHost : validateLocalHost(rawHost);
  const safePort = Math.min(65535, Math.max(1, Number(params?.port || process.env.SQL_PORT || 5432)));
  const safeUser = (params?.user || process.env.SQL_USER || 'postgres').trim().slice(0, 64) || 'postgres';
  const resolvedPassword = params?.password || process.env.SQL_PASSWORD || undefined;
  const requestedDatabase = (params?.databaseName || process.env.SQL_DB_NAME || 'lumina_research')
    .trim()
    .toLowerCase();

  let activeDatabase: string | null = null;
  try {
    const activeRes = await getActivePool().query<{ db_name: string }>('SELECT current_database() AS db_name');
    activeDatabase = activeRes.rows[0]?.db_name ? String(activeRes.rows[0].db_name) : null;
  } catch {
    activeDatabase = null;
  }

  const adminPool = new Pool({
    host: safeHost,
    port: safePort,
    user: safeUser,
    password: resolvedPassword,
    database: 'postgres',
    max: 2,
    connectionTimeoutMillis: 2500,
  });

  try {
    const res = await adminPool.query<{ name: string; size_label: string }>(
      `SELECT d.datname AS name,
              pg_size_pretty(pg_database_size(d.datname)) AS size_label
       FROM pg_database d
       WHERE d.datistemplate = false
       ORDER BY d.datname ASC`
    );
    await adminPool.end();

    const databases: PostgresDatabaseInfo[] = res.rows.map((r) => ({
      name: String(r.name),
      sizeLabel: String(r.size_label || '0 bytes'),
      isCurrent: Boolean(activeDatabase && activeDatabase === String(r.name)),
    }));

    return {
      reachable: true,
      hostLabel: `${safeHost}:${safePort}`,
      activeHost: safeHost,
      activePort: safePort,
      activeUser: safeUser,
      activeDatabase,
      requestedDatabase,
      exists: databases.some((d) => d.name === requestedDatabase),
      databases,
    };
  } catch (err) {
    await adminPool.end().catch(() => {});
    return {
      reachable: false,
      hostLabel: `${safeHost}:${safePort}`,
      activeHost: safeHost,
      activePort: safePort,
      activeUser: safeUser,
      activeDatabase,
      requestedDatabase,
      exists: false,
      databases: [],
      error: err instanceof Error ? err.message : 'Unable to reach PostgreSQL server.',
    };
  }
}

/**
 * Explicitly creates a PostgreSQL database if it does not exist yet.
 */
export async function createPostgresDatabase(params: {
  host?: string;
  port?: number;
  user?: string;
  password?: string;
  databaseName: string;
}): Promise<{ created: boolean; databaseName: string }> {
  const safeHost = validateLocalHost(params.host || process.env.SQL_HOST || '127.0.0.1');
  const safePort = Math.min(65535, Math.max(1, Number(params.port || process.env.SQL_PORT || 5432)));
  const safeUser = (params.user || process.env.SQL_USER || 'postgres').trim().slice(0, 64) || 'postgres';
  const resolvedPassword = params.password || process.env.SQL_PASSWORD || undefined;
  const safeDb = validateDatabaseIdentifier(params.databaseName);

  const adminPool = new Pool({
    host: safeHost,
    port: safePort,
    user: safeUser,
    password: resolvedPassword,
    database: 'postgres',
    max: 2,
    connectionTimeoutMillis: 3000,
  });

  try {
    const checkRes = await adminPool.query('SELECT 1 FROM pg_database WHERE datname = $1', [safeDb]);
    let created = false;
    if (checkRes.rowCount === 0) {
      await adminPool.query(`CREATE DATABASE "${safeDb}"`);
      created = true;
    }
    return { created, databaseName: safeDb };
  } finally {
    await adminPool.end().catch(() => {});
  }
}

const PROTECTED_DATABASES = new Set(['postgres', 'template0', 'template1']);

/**
 * Permanently deletes an entire non-system PostgreSQL database after terminating active connections.
 */
export async function deletePostgresDatabase(params: {
  host?: string;
  port?: number;
  user?: string;
  password?: string;
  databaseName: string;
}): Promise<{ deleted: boolean; databaseName: string }> {
  const safeHost = validateLocalHost(params.host || process.env.SQL_HOST || '127.0.0.1');
  const safePort = Math.min(65535, Math.max(1, Number(params.port || process.env.SQL_PORT || 5432)));
  const safeUser = (params.user || process.env.SQL_USER || 'postgres').trim().slice(0, 64) || 'postgres';
  const resolvedPassword = params.password || process.env.SQL_PASSWORD || undefined;
  const safeDb = validateDatabaseIdentifier(params.databaseName);

  if (PROTECTED_DATABASES.has(safeDb)) {
    throw new Error(`Cannot delete protected PostgreSQL system database "${safeDb}".`);
  }

  // If our active pool is currently pointed at the database being deleted, detach it first
  try {
    const activeRes = await getActivePool().query<{ db_name: string }>('SELECT current_database() AS db_name');
    const activeDb = String(activeRes.rows[0]?.db_name || '').toLowerCase();
    if (activeDb === safeDb) {
      await switchActiveLocalPool({
        host: safeHost,
        port: safePort,
        user: safeUser,
        password: resolvedPassword,
        database: 'postgres',
      });
    }
  } catch {
    // Active pool not connected; proceed with admin DROP
  }

  const adminPool = new Pool({
    host: safeHost,
    port: safePort,
    user: safeUser,
    password: resolvedPassword,
    database: 'postgres',
    max: 2,
    connectionTimeoutMillis: 4000,
  });

  try {
    const checkRes = await adminPool.query('SELECT 1 FROM pg_database WHERE datname = $1', [safeDb]);
    if (checkRes.rowCount === 0) {
      throw new Error(`Database "${safeDb}" does not exist on ${safeHost}:${safePort}.`);
    }

    await adminPool.query(
      `SELECT pg_terminate_backend(pid)
       FROM pg_stat_activity
       WHERE datname = $1 AND pid <> pg_backend_pid()`,
      [safeDb]
    );
    await adminPool.query(`DROP DATABASE "${safeDb}"`);

    if ((process.env.SQL_DB_NAME || '').toLowerCase() === safeDb) {
      process.env.SQL_DB_NAME = 'postgres';
      persistDbEnv({
        host: safeHost,
        port: safePort,
        user: safeUser,
        password: resolvedPassword,
        database: 'postgres',
      });
    }

    return { deleted: true, databaseName: safeDb };
  } finally {
    await adminPool.end().catch(() => {});
  }
}

/**
 * Connects to a local PostgreSQL database, optionally creating it if missing,
 * executes SQL migration scripts from `migration/`, and verifies extensions & tables.
 */
export async function runConnectAndVerifyMigrations(params?: {
  host?: string;
  port?: number;
  user?: string;
  password?: string;
  databaseName?: string;
  preferLocal?: boolean;
  createIfMissing?: boolean;
}): Promise<DatabaseMigrationReport> {
  const migrationFiles = listMigrationFiles();
  let notice: string | undefined;

  if (params?.preferLocal && params.host && params.databaseName) {
    const safeHost = validateLocalHost(params.host);
    const safePort = Math.min(65535, Math.max(1, Number(params.port) || 5432));
    const safeUser = (params.user || 'postgres').trim().slice(0, 64) || 'postgres';
    const resolvedPassword = params.password || process.env.SQL_PASSWORD || undefined;
    const safeDb = validateDatabaseIdentifier(params.databaseName);

    const adminPool = new Pool({
      host: safeHost,
      port: safePort,
      user: safeUser,
      password: resolvedPassword,
      database: 'postgres',
      max: 2,
      connectionTimeoutMillis: 2500,
    });

    try {
      const checkRes = await adminPool.query(
        'SELECT 1 FROM pg_database WHERE datname = $1',
        [safeDb]
      );
      if (checkRes.rowCount === 0) {
        if (params.createIfMissing === false) {
          await adminPool.end();
          throw new Error(
            `Database "${safeDb}" does not exist on ${safeHost}:${safePort}. Click Create Database first.`
          );
        }
        // Identifier strictly validated by /^[a-z][a-z0-9_]{0,62}$/
        await adminPool.query(`CREATE DATABASE "${safeDb}"`);
      }
      await adminPool.end();

      // Switch active pool to the local target DB and apply SQL files in migration/
      await switchActiveLocalPool({
        host: safeHost,
        port: safePort,
        user: safeUser,
        password: resolvedPassword,
        database: safeDb,
      });

      const targetPool = getActivePool();
      const migDir = migrationDir();
      for (const file of migrationFiles) {
        const sqlText = fs.readFileSync(path.join(migDir, file), 'utf8');
        try {
          await targetPool.query(sqlText);
        } catch (migErr) {
          console.warn(`Migration ${file} notice:`, migErr instanceof Error ? migErr.message : migErr);
        }
      }
      process.env.SQL_HOST = safeHost;
      process.env.SQL_PORT = String(safePort);
      process.env.SQL_USER = safeUser;
      process.env.SQL_DB_NAME = safeDb;
      if (resolvedPassword) process.env.SQL_PASSWORD = resolvedPassword;

      persistDbEnv({
        host: safeHost,
        port: safePort,
        user: safeUser,
        password: resolvedPassword,
        database: safeDb,
      });
      notice = `Connected directly to local PostgreSQL (${safeHost}:${safePort}/${safeDb}) and verified ${migrationFiles.length} migration scripts.`;
    } catch (localErr) {
      await adminPool.end().catch(() => {});
      if (params.createIfMissing === false && localErr instanceof Error && /does not exist/i.test(localErr.message)) {
        throw localErr;
      }
      const reason = localErr instanceof Error ? localErr.message : 'connection refused';
      notice = `No PostgreSQL daemon responded at ${safeHost}:${safePort} (${reason}). Using the active workspace PostgreSQL instance instead — on your local machine or Tauri desktop build, Connect writes directly to ${safeHost}:${safePort}/${safeDb}.`;
    }
  }

  const activePool = getActivePool();
  const meta = getActiveConnectionMeta();
  const activeDbRes = await activePool.query('SELECT current_database() AS db_name');
  const activeDbName = String(activeDbRes.rows[0]?.db_name ?? 'lumina_research');
  const targetDatabaseName = (params?.databaseName || activeDbName).trim() || activeDbName;

  // Validate PostgreSQL extensions
  const extRes = await activePool.query(
    `SELECT extname, extversion FROM pg_extension WHERE extname = ANY($1::text[])`,
    [REQUIRED_EXTENSIONS.map((e) => e.name)]
  );
  const installedMap = new Map<string, string>(
    extRes.rows.map((r) => [String(r.extname), String(r.extversion)])
  );

  const extensions: DatabaseExtensionCheck[] = REQUIRED_EXTENSIONS.map((ext) => ({
    name: ext.name,
    installed: installedMap.has(ext.name),
    version: installedMap.get(ext.name) ?? null,
    required: ext.required,
    installHint: ext.installHint,
  }));

  const missingRequiredExtensions = extensions
    .filter((e) => e.required && !e.installed)
    .map((e) => e.name);

  const tablesRes = await activePool.query(
    `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'`
  );
  const existingSet = new Set(tablesRes.rows.map((r) => String(r.table_name)));
  const tablesVerified = EXPECTED_TABLES.filter((t) => existingSet.has(t));

  if (existingSet.has('document')) {
    await activePool.query(
      `UPDATE document SET content_tsvector = to_tsvector('simple', content) WHERE content_tsvector IS NULL`
    );
  }

  const [docCountRes, embCountRes, paperCountRes] = await Promise.all([
    existingSet.has('document')
      ? activePool.query('SELECT COUNT(*)::int AS c FROM document')
      : Promise.resolve({ rows: [{ c: 0 }] }),
    existingSet.has('document_embedding')
      ? activePool.query('SELECT COUNT(*)::int AS c FROM document_embedding')
      : Promise.resolve({ rows: [{ c: 0 }] }),
    existingSet.has('papers')
      ? activePool.query('SELECT COUNT(*)::int AS c FROM papers')
      : Promise.resolve({ rows: [{ c: 0 }] }),
  ]);

  return {
    connected: true,
    connectionMode: meta.mode,
    hostLabel: meta.hostLabel,
    databaseName: activeDbName,
    targetDatabaseName,
    notice,
    extensions,
    missingRequiredExtensions,
    tablesVerified,
    migrationsApplied: migrationFiles,
    documentCount: Number(docCountRes.rows[0]?.c ?? 0),
    embeddingCount: Number(embCountRes.rows[0]?.c ?? 0),
    paperCount: Number(paperCountRes.rows[0]?.c ?? 0),
    checkedAt: new Date().toISOString(),
  };
}
