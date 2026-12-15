import * as duckdb from '@duckdb/duckdb-wasm';
import duckdbMvpWasm from '@duckdb/duckdb-wasm/dist/duckdb-mvp.wasm?url';
import duckdbMvpWorker from '@duckdb/duckdb-wasm/dist/duckdb-browser-mvp.worker.js?url';
import duckdbEhWasm from '@duckdb/duckdb-wasm/dist/duckdb-eh.wasm?url';
import duckdbEhWorker from '@duckdb/duckdb-wasm/dist/duckdb-browser-eh.worker.js?url';

export interface DuckDbQueryResult {
  columns: string[];
  rows: Record<string, unknown>[];
  rowCount: number;
  truncated: boolean;
  latencyMs: number;
  statementCount: number;
  message?: string;
}

const MAX_DISPLAY_ROWS = 120;

let dbPromise: Promise<duckdb.AsyncDuckDB> | null = null;
let execQueue: Promise<unknown> = Promise.resolve();

async function getDuckDb(): Promise<duckdb.AsyncDuckDB> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const bundle = await duckdb.selectBundle({
        mvp: {
          mainModule: duckdbMvpWasm,
          mainWorker: duckdbMvpWorker,
        },
        eh: {
          mainModule: duckdbEhWasm,
          mainWorker: duckdbEhWorker,
        },
      });

      if (!bundle.mainWorker) {
        throw new Error('DuckDB-Wasm worker bundle could not be resolved.');
      }

      const worker = new Worker(bundle.mainWorker, { type: 'module' });
      const logger = new duckdb.VoidLogger();
      const db = new duckdb.AsyncDuckDB(logger, worker);
      await db.instantiate(bundle.mainModule, bundle.pthreadWorker);
      return db;
    })().catch((err) => {
      dbPromise = null;
      throw err;
    });
  }
  return dbPromise;
}

/**
 * Splits a SQL script into individual statements while respecting single/double quotes and -- / /* *\/ comments.
 */
function splitSqlStatements(sql: string): string[] {
  const statements: string[] = [];
  let current = '';
  let inSingle = false;
  let inDouble = false;
  let inLineComment = false;
  let inBlockComment = false;

  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    const next = sql[i + 1] ?? '';

    if (inLineComment) {
      current += ch;
      if (ch === '\n') inLineComment = false;
      continue;
    }

    if (inBlockComment) {
      current += ch;
      if (ch === '*' && next === '/') {
        current += '/';
        i++;
        inBlockComment = false;
      }
      continue;
    }

    if (!inSingle && !inDouble) {
      if (ch === '-' && next === '-') {
        inLineComment = true;
        current += '--';
        i++;
        continue;
      }
      if (ch === '/' && next === '*') {
        inBlockComment = true;
        current += '/*';
        i++;
        continue;
      }
    }

    if (ch === "'" && !inDouble) {
      if (inSingle && next === "'") {
        current += "''";
        i++;
        continue;
      }
      inSingle = !inSingle;
      current += ch;
      continue;
    }

    if (ch === '"' && !inSingle) {
      inDouble = !inDouble;
      current += ch;
      continue;
    }

    if (ch === ';' && !inSingle && !inDouble) {
      const trimmed = current.trim();
      if (trimmed) statements.push(trimmed);
      current = '';
      continue;
    }

    current += ch;
  }

  const tail = current.trim();
  if (tail) statements.push(tail);
  return statements;
}

function normalizeCellValue(val: unknown): unknown {
  if (val === null || val === undefined) return null;
  if (typeof val === 'bigint') {
    const num = Number(val);
    return Number.isSafeInteger(num) ? num : val.toString();
  }
  if (val instanceof Date) {
    return val.toISOString();
  }
  if (ArrayBuffer.isView(val)) {
    return `[Binary ${val.byteLength}B]`;
  }
  if (typeof val === 'object') {
    try {
      return JSON.stringify(val);
    } catch {
      return String(val);
    }
  }
  return val;
}

export function formatDuckDbCell(val: unknown): string {
  if (val === null || val === undefined) return 'NULL';
  return String(val);
}

export function duckDbResultToCsv(result: DuckDbQueryResult): string {
  if (result.columns.length === 0) return '';
  const escapeCsv = (raw: string) => {
    if (/[",\n\r]/.test(raw)) {
      return `"${raw.replace(/"/g, '""')}"`;
    }
    return raw;
  };
  const header = result.columns.map(escapeCsv).join(',');
  const lines = result.rows.map((row) =>
    result.columns.map((col) => escapeCsv(row[col] == null ? '' : String(row[col]))).join(',')
  );
  return [header, ...lines].join('\n');
}

/**
 * Executes a DuckDB SQL script inside the local WebAssembly DuckDB engine.
 * Supports multi-statement scripts (`CREATE TEMP TABLE ...; SELECT ...;`) and returns the last result set.
 */
export function runDuckDbQuery(sql: string): Promise<DuckDbQueryResult> {
  const run = async (): Promise<DuckDbQueryResult> => {
    const started = performance.now();
    const statements = splitSqlStatements(sql);
    if (statements.length === 0) {
      throw new Error('SQL block is empty.');
    }

    const db = await getDuckDb();
    const conn = await db.connect();

    let lastColumns: string[] = [];
    let lastRows: Record<string, unknown>[] = [];
    let totalRowCount = 0;
    let truncated = false;

    try {
      for (const stmt of statements) {
        const table = await conn.query(stmt);
        const fields = table.schema.fields.map((f) => f.name);
        if (fields.length > 0) {
          lastColumns = fields;
          totalRowCount = table.numRows;
          truncated = table.numRows > MAX_DISPLAY_ROWS;

          const allProxies = table.toArray();
          const slice = allProxies.slice(0, MAX_DISPLAY_ROWS);
          lastRows = slice.map((proxy) => {
            const rawObj =
              typeof (proxy as { toJSON?: () => Record<string, unknown> }).toJSON === 'function'
                ? (proxy as { toJSON: () => Record<string, unknown> }).toJSON()
                : (proxy as Record<string, unknown>);
            const row: Record<string, unknown> = {};
            for (const col of fields) {
              row[col] = normalizeCellValue(rawObj[col]);
            }
            return row;
          });
        }
      }
    } finally {
      await conn.close();
    }

    const latencyMs = Number((performance.now() - started).toFixed(1));
    return {
      columns: lastColumns,
      rows: lastRows,
      rowCount: totalRowCount,
      truncated,
      latencyMs,
      statementCount: statements.length,
      message:
        lastColumns.length === 0
          ? `Executed ${statements.length} statement${statements.length === 1 ? '' : 's'} successfully.`
          : undefined,
    };
  };

  const next = execQueue.then(run, run);
  execQueue = next.catch(() => {});
  return next;
}
