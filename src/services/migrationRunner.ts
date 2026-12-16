import fs from 'fs';
import path from 'path';
import { Pool } from 'pg';
import {
  getActiveConnectionMeta,
  getActivePool,
  lookupPgpassPassword,
  switchActiveLocalPool,
} from '../db/index.ts';
import { bm25Engine } from './bm25Engine.ts';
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
      'Install pgvector on your local PostgreSQL host (e.g., `brew install pgvector` on macOS or `sudo apt install postgresql-16-pgvector` on Ubuntu), then click Connect again.',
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
      content = pattern.test(content)
        ? content.replace(pattern, line)
        : `${content}${content && !content.endsWith('\n') ? '\n' : ''}${line}\n`;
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

/**
 * Splits a SQL migration file into individual statements while respecting
 * single-quoted strings, line comments (--), block comments, and $$ dollar-quoted
 * PL/pgSQL function bodies. Running statements individually prevents a single
 * optional failure (e.g. missing pgvector or older pgvector without HNSW) from
 * rolling back every preceding CREATE TABLE in the file.
 */
function splitSqlStatements(sql: string): string[] {
  const statements: string[] = [];
  let current = '';
  let i = 0;
  let inSingleQuote = false;
  let inLineComment = false;
  let inBlockComment = false;
  let dollarTag: string | null = null;

  while (i < sql.length) {
    const ch = sql[i];
    const next = sql[i + 1];

    if (inLineComment) {
      if (ch === '\n') {
        inLineComment = false;
        current += ch;
      }
      i += 1;
      continue;
    }

    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        i += 2;
      } else {
        i += 1;
      }
      continue;
    }

    if (dollarTag !== null) {
      if (sql.startsWith(dollarTag, i)) {
        current += dollarTag;
        i += dollarTag.length;
        dollarTag = null;
      } else {
        current += ch;
        i += 1;
      }
      continue;
    }

    if (inSingleQuote) {
      current += ch;
      if (ch === "'" && next === "'") {
        current += next;
        i += 2;
      } else {
        if (ch === "'") inSingleQuote = false;
        i += 1;
      }
      continue;
    }

    if (ch === '-' && next === '-') {
      inLineComment = true;
      i += 2;
      continue;
    }

    if (ch === '/' && next === '*') {
      inBlockComment = true;
      i += 2;
      continue;
    }

    if (ch === "'") {
      inSingleQuote = true;
      current += ch;
      i += 1;
      continue;
    }

    if (ch === '$') {
      const rest = sql.slice(i);
      const tagMatch = rest.match(/^\$[a-zA-Z0-9_]*\$/);
      if (tagMatch) {
        dollarTag = tagMatch[0];
        current += dollarTag;
        i += dollarTag.length;
        continue;
      }
    }

    if (ch === ';') {
      const trimmed = current.trim();
      if (trimmed) statements.push(trimmed);
      current = '';
      i += 1;
      continue;
    }

    current += ch;
    i += 1;
  }

  const tail = current.trim();
  if (tail) statements.push(tail);
  return statements;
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

const ALLOWED_SOCKET_PREFIXES = ['/var/run/postgresql', '/run/postgresql', '/tmp'];

function validateLocalHost(rawHost: string): string {
  const trimmed = rawHost.trim();
  if (trimmed.startsWith('/')) {
    if (
      trimmed === process.env.SQL_HOST ||
      ALLOWED_SOCKET_PREFIXES.some((prefix) => trimmed === prefix || trimmed.startsWith(`${prefix}/`))
    ) {
      return trimmed;
    }
    throw new Error('Unix socket PostgreSQL host must point to a standard local PostgreSQL socket directory.');
  }
  const allowed = ['127.0.0.1', 'localhost', '::1', 'host.docker.internal'];
  if (!allowed.includes(trimmed)) {
    throw new Error(
      'Local PostgreSQL host must be a local address (127.0.0.1, localhost, ::1, or host.docker.internal).'
    );
  }
  return trimmed;
}

function resolveConnectionPassword(
  explicitPassword: string | undefined,
  host: string,
  port: number,
  database: string,
  user: string
): string | undefined {
  return (
    explicitPassword ||
    process.env.SQL_PASSWORD ||
    lookupPgpassPassword(host, port, database, user) ||
    undefined
  );
}

function resolveRequestedHost(rawHost?: string): string {
  const candidate = (rawHost || process.env.SQL_HOST || '127.0.0.1').trim();
  return validateLocalHost(candidate);
}

async function getFastTableCounts(targetPool: Pool, existingSet: Set<string>): Promise<{
  documentCount: number;
  embeddingCount: number;
  paperCount: number;
}> {
  const hasDoc = existingSet.has('document');
  const hasEmb = existingSet.has('document_embedding');
  const hasPapers = existingSet.has('papers');
  if (!hasDoc && !hasEmb && !hasPapers) {
    return { documentCount: 0, embeddingCount: 0, paperCount: 0 };
  }

  const approxRes = await targetPool.query<{ relname: string; est: string }>(
    `SELECT relname, GREATEST(reltuples, 0)::bigint::text AS est
     FROM pg_class
     WHERE relname IN ('document', 'document_embedding', 'papers')`
  );
  const estMap = new Map(approxRes.rows.map((r) => [r.relname, Number(r.est) || 0]));
  const estDocs = estMap.get('document') ?? 0;

  if (estDocs >= 10_000) {
    return {
      documentCount: estDocs,
      embeddingCount: estMap.get('document_embedding') ?? 0,
      paperCount: estMap.get('papers') ?? 0,
    };
  }

  const exactRes = await targetPool.query<{ docs: number; embeds: number; papers: number }>(
    `SELECT
       ${hasDoc ? '(SELECT count(*)::int FROM document)' : '0'} AS docs,
       ${hasEmb ? '(SELECT count(*)::int FROM document_embedding)' : '0'} AS embeds,
       ${hasPapers ? '(SELECT count(*)::int FROM papers)' : '0'} AS papers`
  );
  const row = exactRes.rows[0];
  return {
    documentCount: Number(row?.docs ?? 0),
    embeddingCount: Number(row?.embeds ?? 0),
    paperCount: Number(row?.papers ?? 0),
  };
}

/**
 * Fast read-only snapshot of the currently active PostgreSQL database.
 * Runs zero DDL, zero migrations, and uses pg_class estimates for large tables.
 */
export async function getDatabaseStatusFast(): Promise<DatabaseMigrationReport> {
  const activePool = getActivePool();
  const meta = getActiveConnectionMeta();
  const migrationFiles = listMigrationFiles();

  const [activeDbRes, extRes, tablesRes] = await Promise.all([
    activePool.query<{ db_name: string }>('SELECT current_database() AS db_name'),
    activePool.query<{ extname: string; extversion: string }>(
      `SELECT extname, extversion FROM pg_extension WHERE extname = ANY($1::text[])`,
      [REQUIRED_EXTENSIONS.map((e) => e.name)]
    ),
    activePool.query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'`
    ),
  ]);

  const activeDbName = String(activeDbRes.rows[0]?.db_name ?? 'lumina_research');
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

  const existingSet = new Set(tablesRes.rows.map((r) => String(r.table_name)));
  const tablesVerified = EXPECTED_TABLES.filter((t) => existingSet.has(t));
  const counts = await getFastTableCounts(activePool, existingSet);

  return {
    connected: true,
    connectionMode: meta.mode,
    hostLabel: meta.hostLabel,
    databaseName: activeDbName,
    targetDatabaseName: activeDbName,
    extensions,
    missingRequiredExtensions,
    tablesVerified,
    migrationsApplied: migrationFiles,
    documentCount: counts.documentCount,
    embeddingCount: counts.embeddingCount,
    paperCount: counts.paperCount,
    checkedAt: new Date().toISOString(),
  };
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
  let safeHost = resolveRequestedHost(params?.host);
  const safePort = Math.min(65535, Math.max(1, Number(params?.port || process.env.SQL_PORT || 5432)));
  const safeUser = (params?.user || process.env.SQL_USER || 'postgres').trim().slice(0, 64) || 'postgres';
  const requestedDatabase = (params?.databaseName || process.env.SQL_DB_NAME || 'lumina_research')
    .trim()
    .toLowerCase();

  const queryActiveDb = getActivePool()
    .query<{ db_name: string }>('SELECT current_database() AS db_name')
    .then((r) => (r.rows[0]?.db_name ? String(r.rows[0].db_name) : null))
    .catch(() => null);

  const queryListWithHost = async (hostToUse: string) => {
    const adminPool = new Pool({
      host: hostToUse,
      port: safePort,
      user: safeUser,
      password: resolveConnectionPassword(params?.password, hostToUse, safePort, 'postgres', safeUser),
      database: 'postgres',
      max: 2,
      connectionTimeoutMillis: 2000,
      statement_timeout: 2500,
    });
    try {
      try {
        const res = await adminPool.query<{ name: string; size_label: string }>(
          `SELECT d.datname AS name,
                  pg_size_pretty(pg_database_size(d.datname)) AS size_label
           FROM pg_database d
           WHERE d.datistemplate = false
           ORDER BY d.datname ASC`
        );
        return res.rows.map((r) => ({
          name: String(r.name),
          sizeLabel: String(r.size_label || '0 bytes'),
        }));
      } catch {
        // Fallback without pg_database_size if restricted or slow
        const res = await adminPool.query<{ name: string }>(
          `SELECT d.datname AS name
           FROM pg_database d
           WHERE d.datistemplate = false
           ORDER BY d.datname ASC`
        );
        return res.rows.map((r) => ({ name: String(r.name), sizeLabel: '' }));
      }
    } finally {
      await adminPool.end().catch(() => {});
    }
  };

  try {
    let rows: { name: string; sizeLabel: string }[];
    const [activeDatabase, initialRows] = await Promise.all([
      queryActiveDb,
      queryListWithHost(safeHost).catch(async (err) => {
        if (
          safeHost === '127.0.0.1' &&
          process.env.SQL_HOST &&
          process.env.SQL_HOST !== '127.0.0.1'
        ) {
          const fallbackHost = resolveRequestedHost(process.env.SQL_HOST);
          safeHost = fallbackHost;
          return queryListWithHost(fallbackHost);
        }
        throw err;
      }),
    ]);
    rows = initialRows;

    const databases: PostgresDatabaseInfo[] = rows.map((r) => ({
      name: r.name,
      sizeLabel: r.sizeLabel,
      isCurrent: Boolean(activeDatabase && activeDatabase === r.name),
    }));

    return {
      reachable: true,
      hostLabel: safeHost.startsWith('/') ? 'Local PostgreSQL (Workspace Socket)' : `${safeHost}:${safePort}`,
      activeHost: safeHost,
      activePort: safePort,
      activeUser: safeUser,
      activeDatabase,
      requestedDatabase,
      exists: databases.some((d) => d.name === requestedDatabase),
      databases,
    };
  } catch (err) {
    const activeDatabase = await queryActiveDb;
    return {
      reachable: false,
      hostLabel: safeHost.startsWith('/') ? 'Local PostgreSQL (Workspace Socket)' : `${safeHost}:${safePort}`,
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

async function openAdminPoolWithFallback(params: {
  host?: string;
  port?: number;
  user?: string;
  password?: string;
}): Promise<{ adminPool: Pool; host: string; port: number; user: string }> {
  const safeHost = resolveRequestedHost(params.host);
  const safePort = Math.min(65535, Math.max(1, Number(params.port || process.env.SQL_PORT || 5432)));
  const safeUser = (params.user || process.env.SQL_USER || 'postgres').trim().slice(0, 64) || 'postgres';

  const makePool = (h: string) => {
    const p = new Pool({
      host: h,
      port: safePort,
      user: safeUser,
      password: resolveConnectionPassword(params.password, h, safePort, 'postgres', safeUser),
      database: 'postgres',
      max: 2,
      connectionTimeoutMillis: 2500,
    });
    p.on('error', () => {});
    return p;
  };

  const primaryPool = makePool(safeHost);
  try {
    const client = await primaryPool.connect();
    client.release();
    return { adminPool: primaryPool, host: safeHost, port: safePort, user: safeUser };
  } catch (err) {
    await primaryPool.end().catch(() => {});
    if (safeHost === '127.0.0.1' && process.env.SQL_HOST && process.env.SQL_HOST !== '127.0.0.1') {
      const fallbackHost = resolveRequestedHost(process.env.SQL_HOST);
      const fallbackPool = makePool(fallbackHost);
      try {
        const client = await fallbackPool.connect();
        client.release();
        return { adminPool: fallbackPool, host: fallbackHost, port: safePort, user: safeUser };
      } catch {
        await fallbackPool.end().catch(() => {});
      }
    }
    throw err;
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
  const safeDb = validateDatabaseIdentifier(params.databaseName);
  const { adminPool } = await openAdminPoolWithFallback(params);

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
  const safeDb = validateDatabaseIdentifier(params.databaseName);
  if (PROTECTED_DATABASES.has(safeDb)) {
    throw new Error(`Cannot delete protected PostgreSQL system database "${safeDb}".`);
  }

  const { adminPool, host: safeHost, port: safePort, user: safeUser } = await openAdminPoolWithFallback(params);

  try {
    const checkRes = await adminPool.query('SELECT 1 FROM pg_database WHERE datname = $1', [safeDb]);
    if (checkRes.rowCount === 0) {
      throw new Error(`Database "${safeDb}" does not exist on ${safeHost}:${safePort}.`);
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
          password: resolveConnectionPassword(params.password, safeHost, safePort, 'postgres', safeUser),
          database: 'postgres',
        });
        bm25Engine.markDirty();
      }
    } catch {
      // Active pool not connected; proceed with admin DROP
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
        password: params.password || process.env.SQL_PASSWORD || undefined,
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
 * executes SQL migration scripts from `migration/` when needed, and verifies extensions & tables.
 */
export async function runConnectAndVerifyMigrations(params?: {
  host?: string;
  port?: number;
  user?: string;
  password?: string;
  databaseName?: string;
  preferLocal?: boolean;
  createIfMissing?: boolean;
  forceMigrate?: boolean;
}): Promise<DatabaseMigrationReport> {
  const migrationFiles = listMigrationFiles();
  let notice: string | undefined;

  if (params?.preferLocal && params.databaseName) {
    const safeDb = validateDatabaseIdentifier(params.databaseName);
    const { adminPool, host: resolvedHost, port: safePort, user: safeUser } = await openAdminPoolWithFallback({
      host: params.host || process.env.SQL_HOST || '127.0.0.1',
      port: params.port,
      user: params.user,
      password: params.password,
    });

    try {
      const checkRes = await adminPool.query('SELECT 1 FROM pg_database WHERE datname = $1', [safeDb]);
      if (checkRes.rowCount === 0) {
        if (params.createIfMissing === false) {
          throw new Error(
            `Database "${safeDb}" does not exist on ${resolvedHost}:${safePort}. Click Create & Connect first.`
          );
        }
        // Identifier strictly validated by /^[a-z][a-z0-9_]{0,62}$/
        await adminPool.query(`CREATE DATABASE "${safeDb}"`);
      }
    } finally {
      await adminPool.end().catch(() => {});
    }

    const resolvedDbPassword = resolveConnectionPassword(
      params.password,
      resolvedHost,
      safePort,
      safeDb,
      safeUser
    );

    // Switch active pool to the target database and invalidate BM25 cache
    await switchActiveLocalPool({
      host: resolvedHost,
      port: safePort,
      user: safeUser,
      password: resolvedDbPassword,
      database: safeDb,
    });
    bm25Engine.markDirty();

    const targetPool = getActivePool();
    // Fast-path: check if schema & pgvector already exist before running migration SQL files
    const [preTablesRes, preExtRes] = await Promise.all([
      targetPool.query<{ table_name: string }>(
        `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'`
      ),
      targetPool.query<{ extname: string }>(
        `SELECT extname FROM pg_extension WHERE extname = 'vector'`
      ),
    ]);
    const preTableSet = new Set(preTablesRes.rows.map((r) => String(r.table_name)));
    const needsMigration =
      Boolean(params.forceMigrate) ||
      preExtRes.rowCount === 0 ||
      EXPECTED_TABLES.some((t) => !preTableSet.has(t));

    if (needsMigration) {
      const migDir = migrationDir();
      let failedStatements = 0;
      for (const file of migrationFiles) {
        const sqlText = fs.readFileSync(path.join(migDir, file), 'utf8');
        const statements = splitSqlStatements(sqlText);
        for (const stmt of statements) {
          try {
            await targetPool.query(stmt);
          } catch (migErr) {
            failedStatements += 1;
            console.warn(`Migration ${file} notice:`, migErr instanceof Error ? migErr.message : migErr);
          }
        }
      }
      notice =
        failedStatements > 0
          ? `Connected to "${safeDb}" and applied ${migrationFiles.length} migration scripts (${failedStatements} optional statement skipped, e.g. missing pgvector extension).`
          : `Connected to "${safeDb}" and applied ${migrationFiles.length} migration scripts.`;
    } else {
      notice = `Switched to "${safeDb}" (${resolvedHost.startsWith('/') ? 'local socket' : `${resolvedHost}:${safePort}`}).`;
    }

    process.env.SQL_HOST = resolvedHost;
    process.env.SQL_PORT = String(safePort);
    process.env.SQL_USER = safeUser;
    process.env.SQL_DB_NAME = safeDb;
    if (resolvedDbPassword) process.env.SQL_PASSWORD = resolvedDbPassword;

    persistDbEnv({
      host: resolvedHost,
      port: safePort,
      user: safeUser,
      password: params.password || process.env.SQL_PASSWORD || undefined,
      database: safeDb,
    });
  }

  const activePool = getActivePool();
  const meta = getActiveConnectionMeta();

  const [activeDbRes, extRes, tablesRes] = await Promise.all([
    activePool.query<{ db_name: string }>('SELECT current_database() AS db_name'),
    activePool.query<{ extname: string; extversion: string }>(
      `SELECT extname, extversion FROM pg_extension WHERE extname = ANY($1::text[])`,
      [REQUIRED_EXTENSIONS.map((e) => e.name)]
    ),
    activePool.query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'`
    ),
  ]);

  const activeDbName = String(activeDbRes.rows[0]?.db_name ?? 'lumina_research');
  const targetDatabaseName = (params?.databaseName || activeDbName).trim() || activeDbName;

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

  const existingSet = new Set(tablesRes.rows.map((r) => String(r.table_name)));
  const tablesVerified = EXPECTED_TABLES.filter((t) => existingSet.has(t));

  if (existingSet.has('document')) {
    const nullCheck = await activePool.query(
      `SELECT 1 FROM document WHERE content_tsvector IS NULL LIMIT 1`
    );
    if ((nullCheck.rowCount ?? 0) > 0) {
      await activePool.query(
        `UPDATE document SET content_tsvector = to_tsvector('simple', content) WHERE content_tsvector IS NULL`
      );
    }
  }

  const counts = await getFastTableCounts(activePool, existingSet);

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
    documentCount: counts.documentCount,
    embeddingCount: counts.embeddingCount,
    paperCount: counts.paperCount,
    checkedAt: new Date().toISOString(),
  };
}
