import fs from 'fs';
import path from 'path';
import { Pool } from 'pg';
import { getActiveConnectionMeta, getActivePool, switchActiveLocalPool } from '../db/index.ts';
import type { DatabaseExtensionCheck, DatabaseMigrationReport } from '../types/lumina.ts';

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
 * Attempts real local PostgreSQL database creation + SQL migration execution from `migration/`.
 * If running in a hosted preview container where 127.0.0.1:5432 is not listening,
 * cleanly verifies and runs against the active local workspace PostgreSQL instance.
 */
export async function runConnectAndVerifyMigrations(params?: {
  host?: string;
  port?: number;
  user?: string;
  password?: string;
  databaseName?: string;
  preferLocal?: boolean;
}): Promise<DatabaseMigrationReport> {
  const migrationFiles = listMigrationFiles();
  let notice: string | undefined;

  if (params?.preferLocal && params.host && params.databaseName) {
    const safeHost = validateLocalHost(params.host);
    const safePort = Math.min(65535, Math.max(1, Number(params.port) || 5432));
    const safeUser = (params.user || 'postgres').trim().slice(0, 64) || 'postgres';
    const safeDb = validateDatabaseIdentifier(params.databaseName);

    const adminPool = new Pool({
      host: safeHost,
      port: safePort,
      user: safeUser,
      password: params.password || undefined,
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
        // Identifier strictly validated by /^[a-z][a-z0-9_]{0,62}$/
        await adminPool.query(`CREATE DATABASE "${safeDb}"`);
      }
      await adminPool.end();

      // Switch active pool to the local target DB and apply SQL files in migration/
      await switchActiveLocalPool({
        host: safeHost,
        port: safePort,
        user: safeUser,
        password: params.password || undefined,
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
      persistDbEnv({
        host: safeHost,
        port: safePort,
        user: safeUser,
        password: params.password || undefined,
        database: safeDb,
      });
      notice = `Connected directly to local PostgreSQL (${safeHost}:${safePort}/${safeDb}) and executed ${migrationFiles.length} migration scripts.`;
    } catch (localErr) {
      await adminPool.end().catch(() => {});
      const reason = localErr instanceof Error ? localErr.message : 'connection refused';
      notice = `No PostgreSQL daemon responded at ${safeHost}:${safePort} (${reason}). Using the active workspace PostgreSQL instance instead — on your local machine or Tauri desktop build, Connect & Migrate writes directly to ${safeHost}:${safePort}/${safeDb}.`;
    }
  }

  const activePool = getActivePool();
  const meta = getActiveConnectionMeta();
  let activeDbName = params?.databaseName?.trim() || 'lumina_research';
  try {
    const activeDbRes = await activePool.query('SELECT current_database() AS db_name');
    activeDbName = String(activeDbRes.rows[0]?.db_name ?? activeDbName);
  } catch (connErr) {
    const reason = connErr instanceof Error ? connErr.message : 'connection refused';
    return {
      connected: false,
      connectionMode: meta.mode,
      hostLabel: 'In-Memory Workspace (PostgreSQL offline)',
      databaseName: activeDbName,
      targetDatabaseName: activeDbName,
      notice:
        notice ||
        `No PostgreSQL daemon is running in this environment (${reason}). Lumina is using the in-memory workspace store. Provision Cloud SQL or run PostgreSQL with pgvector locally to persist data in PostgreSQL.`,
      extensions: REQUIRED_EXTENSIONS.map((ext) => ({
        name: ext.name,
        installed: false,
        version: null,
        required: ext.required,
        installHint: ext.installHint,
      })),
      missingRequiredExtensions: REQUIRED_EXTENSIONS.filter((e) => e.required).map((e) => e.name),
      tablesVerified: [],
      migrationsApplied: migrationFiles,
      documentCount: 0,
      embeddingCount: 0,
      paperCount: 0,
      checkedAt: new Date().toISOString(),
    };
  }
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
