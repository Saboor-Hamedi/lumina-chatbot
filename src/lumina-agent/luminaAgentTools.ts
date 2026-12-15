import {
  analyzeTokenization,
  detectTokenizationRequest,
  extractTextToTokenize,
  formatTokenizationPromptBlock,
} from './luminaAgentTokenizer.ts';
import type { SmartOnlineContext } from './luminaAgentWebTools.ts';

export interface AgentToolExecutionResult {
  usedTools: string[];
  promptBlock: string;
}

const DUCKDB_INTENT_RE =
  /\b(duckdb|duck\s*db|sql\s+(?:query|analysis|table|analytics)|run\s+sql|query\s+(?:this|the)\s+(?:csv|json|data|table)|group\s+by|window\s+function|parquet)\b/i;

const MATH_INTENT_RE =
  /\b(calculate|compute|evaluate|solve|what\s+is)\b[\s\S]*(?:[0-9)][\s]*[+\-*/%^][\s]*[0-9(a-zA-Z]|(?:sqrt|abs|round|floor|ceil|log|ln|sin|cos)\s*\()/i;

const PURE_MATH_EXPR_RE =
  /^\s*(?:calculate|compute|eval(?:uate)?|what\s+is)?\s*[:=]?\s*([0-9+\-*/%^().,\s]+|[\w\s().,+\-*/%^]*(?:sqrt|abs|round|floor|ceil|log|ln|sin|cos|pi)\s*\([\s\S]*\))\s*\??\s*$/i;

/**
 * Deterministic recursive-descent math evaluator (no eval / Function).
 */
function safeEvaluateMath(rawInput: string): { expression: string; value: number } | null {
  const expr = rawInput
    .replace(/^(?:calculate|compute|eval(?:uate)?|what\s+is)\s*[:=]?\s*/i, '')
    .replace(/\?+$/, '')
    .replace(/,/g, '')
    .trim();

  if (!expr || expr.length > 140 || !/[+\-*/%^()]/.test(expr)) return null;
  if (!/^[0-9a-zA-Z_+\-*/%^().\s]+$/.test(expr)) return null;

  let pos = 0;
  const skipWs = () => {
    while (pos < expr.length && /\s/.test(expr[pos])) pos++;
  };

  const parseExpr = (): number => {
    let val = parseTerm();
    while (true) {
      skipWs();
      if (expr[pos] === '+') {
        pos++;
        val += parseTerm();
      } else if (expr[pos] === '-') {
        pos++;
        val -= parseTerm();
      } else {
        break;
      }
    }
    return val;
  };

  const parseTerm = (): number => {
    let val = parsePower();
    while (true) {
      skipWs();
      if (expr[pos] === '*') {
        pos++;
        val *= parsePower();
      } else if (expr[pos] === '/') {
        pos++;
        const denom = parsePower();
        if (denom === 0) throw new Error('Division by zero');
        val /= denom;
      } else if (expr[pos] === '%') {
        pos++;
        const denom = parsePower();
        if (denom === 0) throw new Error('Modulo by zero');
        val %= denom;
      } else {
        break;
      }
    }
    return val;
  };

  const parsePower = (): number => {
    const base = parseUnary();
    skipWs();
    if (expr[pos] === '^') {
      pos++;
      return Math.pow(base, parsePower());
    }
    return base;
  };

  const parseUnary = (): number => {
    skipWs();
    if (expr[pos] === '+') {
      pos++;
      return parseUnary();
    }
    if (expr[pos] === '-') {
      pos++;
      return -parseUnary();
    }
    return parsePrimary();
  };

  const parsePrimary = (): number => {
    skipWs();
    if (expr[pos] === '(') {
      pos++;
      const inner = parseExpr();
      skipWs();
      if (expr[pos] !== ')') throw new Error('Missing closing parenthesis');
      pos++;
      return inner;
    }

    const numMatch = expr.slice(pos).match(/^(?:\d+(?:\.\d+)?|\.\d+)/);
    if (numMatch) {
      pos += numMatch[0].length;
      return Number(numMatch[0]);
    }

    const idMatch = expr.slice(pos).match(/^[a-zA-Z_]+/);
    if (idMatch) {
      const name = idMatch[0].toLowerCase();
      pos += idMatch[0].length;
      if (name === 'pi') return Math.PI;
      if (name === 'e') return Math.E;

      skipWs();
      if (expr[pos] !== '(') throw new Error(`Unknown symbol ${name}`);
      pos++;
      const arg = parseExpr();
      skipWs();
      if (expr[pos] !== ')') throw new Error(`Missing ) after ${name}`);
      pos++;

      if (name === 'sqrt') return Math.sqrt(arg);
      if (name === 'abs') return Math.abs(arg);
      if (name === 'round') return Math.round(arg);
      if (name === 'floor') return Math.floor(arg);
      if (name === 'ceil') return Math.ceil(arg);
      if (name === 'log' || name === 'log10') return Math.log10(arg);
      if (name === 'ln') return Math.log(arg);
      if (name === 'sin') return Math.sin(arg);
      if (name === 'cos') return Math.cos(arg);
      throw new Error(`Unsupported function ${name}`);
    }

    throw new Error('Unexpected token');
  };

  try {
    const value = parseExpr();
    skipWs();
    if (pos !== expr.length || !Number.isFinite(value)) return null;
    return { expression: expr, value: Number(value.toFixed(10)) };
  } catch {
    return null;
  }
}

/**
 * Inspect pasted JSON arrays or CSV blocks so the LLM gets exact row/column counts
 * and ready-to-run DuckDB SQL without hallucinating values.
 */
function inspectStructuredInput(prompt: string): string | null {
  const fenceMatches = [...prompt.matchAll(/```(?:json|csv)?\s*\n([\s\S]*?)```/gi)];
  const candidates = fenceMatches.map((m) => m[1].trim()).filter(Boolean);

  // Also detect raw inline CSV (3+ lines with consistent commas)
  if (candidates.length === 0) {
    const lines = prompt
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.includes(','));
    if (lines.length >= 3) {
      const colCount = lines[0].split(',').length;
      if (colCount >= 2 && lines.every((l) => l.split(',').length === colCount)) {
        candidates.push(lines.join('\n'));
      }
    }
  }

  for (const snippet of candidates) {
    // 1. Try JSON array of objects
    if (snippet.startsWith('[')) {
      try {
        const parsed = JSON.parse(snippet);
        if (Array.isArray(parsed) && parsed.length > 0 && typeof parsed[0] === 'object' && parsed[0] !== null) {
          const keys = [...new Set(parsed.slice(0, 20).flatMap((row) => Object.keys(row as Record<string, unknown>)))].slice(0, 12);
          if (keys.length > 0) {
            const sqlCols = keys.map((k) => k.toLowerCase().replace(/[^a-z0-9_]+/g, '_') || 'col');
            const rowsSql = parsed.slice(0, 25).map((row) => {
              const rec = row as Record<string, unknown>;
              const vals = keys.map((k) => {
                const v = rec[k];
                if (v === null || v === undefined) return 'NULL';
                if (typeof v === 'number' || typeof v === 'boolean') return String(v);
                return `'${String(v).replace(/'/g, "''").slice(0, 180)}'`;
              });
              return `  (${vals.join(', ')})`;
            });
            return [
              `DATA INSPECTOR TOOL (JSON Array): ${parsed.length} rows, ${keys.length} columns (${keys.join(', ')})`,
              'Starter DuckDB SQL for this JSON dataset:',
              '```duckdb',
              'CREATE OR REPLACE TEMP TABLE user_data AS',
              'SELECT * FROM (VALUES',
              rowsSql.join(',\n'),
              `) AS t(${sqlCols.join(', ')});`,
              'SELECT * FROM user_data LIMIT 25;',
              '```',
            ].join('\n');
          }
        }
      } catch {
        // Not valid JSON
      }
    }

    // 2. Try CSV lines
    const csvLines = snippet
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (csvLines.length >= 2 && csvLines[0].includes(',')) {
      const parseRow = (line: string) =>
        line.split(',').map((c) => c.trim().replace(/^"(.*)"$/, '$1'));
      const headers = parseRow(csvLines[0]);
      const dataRows = csvLines.slice(1, 26).map(parseRow);
      if (headers.length >= 2 && dataRows.every((r) => r.length === headers.length)) {
        const sqlCols = headers.map((h, i) => h.toLowerCase().replace(/[^a-z0-9_]+/g, '_') || `col_${i + 1}`);
        const rowsSql = dataRows.map((row) => {
          const vals = row.map((v) => {
            if (!v) return 'NULL';
            if (/^-?\d+(?:\.\d+)?$/.test(v)) return v;
            return `'${v.replace(/'/g, "''").slice(0, 180)}'`;
          });
          return `  (${vals.join(', ')})`;
        });
        return [
          `DATA INSPECTOR TOOL (CSV): ${csvLines.length - 1} data rows, ${headers.length} columns (${headers.join(', ')})`,
          'Starter DuckDB SQL for this CSV dataset:',
          '```duckdb',
          'CREATE OR REPLACE TEMP TABLE user_csv AS',
          'SELECT * FROM (VALUES',
          rowsSql.join(',\n'),
          `) AS t(${sqlCols.join(', ')});`,
          'SELECT * FROM user_csv LIMIT 25;',
          '```',
        ].join('\n');
      }
    }
  }

  return null;
}

export function runDeterministicAgentTools(params: {
  prompt: string;
  recentMessages: Array<{ role: string; content: string }>;
  onlineCtx?: SmartOnlineContext | null;
  onStatus?: (label: string) => void;
}): AgentToolExecutionResult {
  const { prompt, recentMessages, onlineCtx, onStatus } = params;
  const blocks: string[] = [];
  const usedTools: string[] = [];

  // 1. Exact BPE + Lexical Tokenization
  if (detectTokenizationRequest(prompt)) {
    onStatus?.('Tokenizing text (o200k_base & cl100k_base)…');
    const target = extractTextToTokenize(prompt, recentMessages);
    if (target) {
      const analysis = analyzeTokenization(target);
      blocks.push(formatTokenizationPromptBlock(analysis));
      usedTools.push('tokenizer');
    }
  }

  // 2. Safe Deterministic Math Calculator
  if (MATH_INTENT_RE.test(prompt) || PURE_MATH_EXPR_RE.test(prompt)) {
    const mathResult = safeEvaluateMath(prompt);
    if (mathResult) {
      blocks.push(
        `CALCULATOR TOOL RESULT (deterministic): ${mathResult.expression} = ${mathResult.value}`
      );
      usedTools.push('calculator');
    }
  }

  // 3. Inline CSV / JSON Dataset Inspector
  const structuredInspection = inspectStructuredInput(prompt);
  if (structuredInspection) {
    onStatus?.('Inspecting structured data for DuckDB…');
    blocks.push(structuredInspection);
    usedTools.push('data-inspector');
  }

  // 4. Scraped Webpage HTML Tables -> DuckDB SQL
  if (onlineCtx?.duckdbTableSql) {
    blocks.push(
      [
        'SCRAPED WEBPAGE TABLES FOR DUCKDB (ready to execute in a ```duckdb code block):',
        '```duckdb',
        onlineCtx.duckdbTableSql,
        '```',
      ].join('\n')
    );
    usedTools.push('web-table-sql');
  }

  // 5. Interactive DuckDB-Wasm Execution Guidance
  const wantsDuckDb =
    DUCKDB_INTENT_RE.test(prompt) || Boolean(onlineCtx?.duckdbTableSql) || Boolean(structuredInspection);
  if (wantsDuckDb) {
    blocks.push(
      'INTERACTIVE DUCKDB CODE RUNNER RULE:\n' +
        '- Lumina Chatbot embeds a live in-browser DuckDB-Wasm SQL engine that renders your SQL code AND automatically executes ```duckdb fenced code blocks into an interactive, editable result table.\n' +
        '- ALWAYS output a single self-contained, immediately runnable ```duckdb code block (define TEMP TABLEs with `CREATE OR REPLACE TEMP TABLE ...` or `VALUES` / `generate_series` / CTEs first, ending with a clear `SELECT ...` query so the final statement returns rows cleanly).\n' +
        '- Never rely on missing external local file paths; embed scraped/pasted/sample rows inline via `VALUES` or CTEs so the query executes with zero errors.'
    );
    usedTools.push('duckdb');
  }

  return {
    usedTools,
    promptBlock: blocks.join('\n\n'),
  };
}
