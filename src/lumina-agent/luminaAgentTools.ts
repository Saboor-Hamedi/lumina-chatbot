import {
  analyzeTokenization,
  detectTokenizationRequest,
  extractTextToTokenize,
  formatTokenizationPromptBlock,
} from './luminaAgentTokenizer.ts';
import type { SmartOnlineContext } from './luminaAgentWebTools.ts';
import { maybeBuildVaultAssetFromPrompt } from './luminaAgentCanvasBuilder.ts';
import { runWorkspaceAgentTools } from './luminaAgentWorkspaceTools.ts';
import type { SlideDeckDocument } from '../lumina-slides/slideTypes.ts';
import type { ChatCitation } from '../types/lumina.ts';

export interface AgentToolExecutionResult {
  usedTools: string[];
  promptBlock: string;
}

const DUCKDB_INTENT_RE =
  /\b(duckdb|duck\s*db|sql\s+(?:query|analysis|table|analytics)|run\s+sql|query\s+(?:this|the)\s+(?:csv|json|data|table)|group\s+by|window\s+function|parquet|sql\s+table)\b/i;

const DATA_SCIENCE_INTENT_RE =
  /\b(data\s*science|eda|exploratory|statistic(?:s|al)?|descriptive\s+stats?|mean|median|std(?:dev)?|variance|correlation|regress(?:ion)?|outlier|anomal(?:y|ies)|distribution|histogram|profile\s+(?:the\s+)?data|clean\s+(?:the\s+)?data|data\s+quality|missing\s+values?|kpis?|metrics?|visuali[sz]e|chart|plot|forecast|trend|insight|analy[sz]e\s+(?:this|the|that)?\s*(?:url|site|website|page|data|table|dataset|csv|json))\b/i;

const MATH_INTENT_RE =
  /\b(calculate|compute|evaluate|solve|what\s+is)\b[\s\S]*(?:[0-9)][\s]*[+\-*/%^][\s]*[0-9(a-zA-Z]|(?:sqrt|abs|round|floor|ceil|log|ln|sin|cos|pow|sum|avg|mean|median|min|max)\s*\()/i;

const PURE_MATH_EXPR_RE =
  /^\s*(?:calculate|compute|eval(?:uate)?|what\s+is)?\s*[:=]?\s*([0-9+\-*/%^().,\s]+|[\w\s().,+\-*/%^]*(?:sqrt|abs|round|floor|ceil|log|ln|sin|cos|pow|sum|avg|mean|median|min|max|pi)\s*\([\s\S]*\))\s*\??\s*$/i;

/**
 * Deterministic recursive-descent math & statistics evaluator (no eval / Function).
 */
function safeEvaluateMath(rawInput: string): { expression: string; value: number } | null {
  const expr = rawInput
    .replace(/^(?:calculate|compute|eval(?:uate)?|what\s+is)\s*[:=]?\s*/i, '')
    .replace(/\?+$/, '')
    .trim();

  if (!expr || expr.length > 180 || (!/[+\-*/%^()]/.test(expr) && !/\b(?:sum|avg|mean|median|min|max|pow|sqrt)\b/i.test(expr))) {
    return null;
  }
  if (!/^[0-9a-zA-Z_+\-*/%^(),.\s]+$/.test(expr)) return null;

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

  const parseArgList = (): number[] => {
    const args: number[] = [];
    skipWs();
    if (expr[pos] === ')') {
      pos++;
      return args;
    }
    while (true) {
      args.push(parseExpr());
      skipWs();
      if (expr[pos] === ',') {
        pos++;
        continue;
      }
      if (expr[pos] !== ')') throw new Error('Missing closing parenthesis');
      pos++;
      return args;
    }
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
      const args = parseArgList();
      if (args.length === 0) throw new Error(`No arguments for ${name}`);

      const first = args[0];
      if (name === 'sqrt') return Math.sqrt(first);
      if (name === 'abs') return Math.abs(first);
      if (name === 'round') return Math.round(first);
      if (name === 'floor') return Math.floor(first);
      if (name === 'ceil') return Math.ceil(first);
      if (name === 'log' || name === 'log10') return Math.log10(first);
      if (name === 'ln') return Math.log(first);
      if (name === 'sin') return Math.sin(first);
      if (name === 'cos') return Math.cos(first);
      if (name === 'pow' && args.length >= 2) return Math.pow(args[0], args[1]);
      if (name === 'sum') return args.reduce((a, b) => a + b, 0);
      if (name === 'avg' || name === 'mean') return args.reduce((a, b) => a + b, 0) / args.length;
      if (name === 'min') return Math.min(...args);
      if (name === 'max') return Math.max(...args);
      if (name === 'median') {
        const sorted = [...args].sort((a, b) => a - b);
        const mid = Math.floor(sorted.length / 2);
        return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
      }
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
 * Inspect pasted JSON arrays/objects or CSV blocks so the LLM gets exact row/column counts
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

    // 2. Try JSON object summary
    if (snippet.startsWith('{')) {
      try {
        const parsed = JSON.parse(snippet) as Record<string, unknown>;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          const entries = Object.entries(parsed).slice(0, 20);
          const schemaSummary = entries
            .map(([k, v]) => `${k}: ${Array.isArray(v) ? `array(${v.length})` : v === null ? 'null' : typeof v}`)
            .join(', ');
          return `DATA INSPECTOR TOOL (JSON Object): ${entries.length} top-level keys (${schemaSummary})`;
        }
      } catch {
        // Not valid JSON object
      }
    }

    // 3. Try CSV lines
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

/**
 * Deterministic encoding/timestamp/regex developer helpers when explicitly requested.
 */
function runDevUtilityTool(prompt: string): { label: string; output: string } | null {
  // Unix timestamp -> ISO conversion
  const tsMatch = prompt.match(/\b(?:unix|epoch|timestamp)\b[^0-9]*(\d{10,13})\b/i);
  if (tsMatch?.[1]) {
    const rawNum = Number(tsMatch[1]);
    const ms = tsMatch[1].length <= 10 ? rawNum * 1000 : rawNum;
    const d = new Date(ms);
    if (!Number.isNaN(d.getTime())) {
      return {
        label: 'timestamp-converter',
        output: `TIMESTAMP TOOL: ${tsMatch[1]} -> UTC ISO-8601: ${d.toISOString()}`,
      };
    }
  }

  // Base64 decode/encode
  const b64Decode = prompt.match(/\bdecode\s+base64\b[:\s]+"?([A-Za-z0-9+/=]{4,240})"?/i);
  if (b64Decode?.[1]) {
    try {
      const decoded = Buffer.from(b64Decode[1], 'base64').toString('utf8');
      return {
        label: 'base64-decoder',
        output: `BASE64 DECODER TOOL: "${b64Decode[1]}" -> "${decoded.slice(0, 300)}"`,
      };
    } catch {
      // Ignore invalid base64
    }
  }

  const b64Encode = prompt.match(/\bencode\s+(?:to\s+)?base64\b[:\s]+"([^"]{1,240})"/i);
  if (b64Encode?.[1]) {
    const encoded = Buffer.from(b64Encode[1], 'utf8').toString('base64');
    return {
      label: 'base64-encoder',
      output: `BASE64 ENCODER TOOL: "${b64Encode[1]}" -> "${encoded}"`,
    };
  }

  return null;
}

export function runDeterministicAgentTools(params: {
  prompt: string;
  recentMessages: Array<{ role: string; content: string }>;
  onlineCtx?: SmartOnlineContext | null;
  citations?: ChatCitation[];
  activeSlideDeck?: SlideDeckDocument | null;
  onStatus?: (label: string) => void;
}): AgentToolExecutionResult {
  const { prompt, recentMessages, onlineCtx, citations, activeSlideDeck, onStatus } = params;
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

  // 2. Safe Deterministic Math & Statistics Calculator
  if (MATH_INTENT_RE.test(prompt) || PURE_MATH_EXPR_RE.test(prompt)) {
    const mathResult = safeEvaluateMath(prompt);
    if (mathResult) {
      blocks.push(
        `CALCULATOR TOOL RESULT (deterministic): ${mathResult.expression} = ${mathResult.value}`
      );
      usedTools.push('calculator');
    }
  }

  // 3. Developer Utility Tools (Timestamps, Base64)
  const devUtil = runDevUtilityTool(prompt);
  if (devUtil) {
    blocks.push(devUtil.output);
    usedTools.push(devUtil.label);
  }

  // 4. Inline CSV / JSON Dataset Inspector
  const structuredInspection = inspectStructuredInput(prompt);
  if (structuredInspection) {
    onStatus?.('Inspecting structured data for DuckDB…');
    blocks.push(structuredInspection);
    usedTools.push('data-inspector');
  }

  // 5. Scraped Webpage Data Science Engine + HTML/CSV/JSON Tables -> DuckDB SQL
  const scrapedDsSummaries = (onlineCtx?.scrapedPages ?? [])
    .map((p) => p.dataScience?.markdownSummary)
    .filter((s): s is string => Boolean(s && s.trim()));
  const hasScrapedDataScience = scrapedDsSummaries.length > 0;
  const wantsDataScience = DATA_SCIENCE_INTENT_RE.test(prompt) && (hasScrapedDataScience || Boolean(onlineCtx?.scrapedPages?.length));

  if (hasScrapedDataScience || wantsDataScience) {
    onStatus?.('Running data science profiling & statistics…');
    blocks.push(
      [
        'DATA SCIENCE ANALYTICS ENGINE (exact deterministic statistics computed directly from the scraped URL — NEVER fabricate numbers):',
        ...scrapedDsSummaries,
        'DATA SCIENCE DELIVERABLE RULES:',
        '- Present a crisp executive Data Science analysis using the exact verified metrics above: (1) Dataset & Data Quality Audit (rows, columns, types, completeness %, duplicates), (2) Descriptive Statistics (mean, median, min, max, std dev, IQR, skewness) & Outlier Callouts, (3) Correlations / Trends / Key Prose Metrics, (4) Actionable Insights & Modeling/Next-Step Recommendations.',
        '- Include a self-contained runnable ```duckdb SQL block for interactive exploration AND a ```mermaid architecture/pipeline diagram whenever helpful.',
      ].join('\n\n')
    );
    usedTools.push('data-science-profiler');
  }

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

  // 6. Direct Canvas (.lumina.json) & 3D Scene (.lumina3d.json) builder into <vault>/.luminachatbot/
  const builtAsset = maybeBuildVaultAssetFromPrompt(prompt);
  if (builtAsset) {
    onStatus?.(
      builtAsset.tool === 'studio-3d-builder'
        ? 'Saving 3D scene to .luminachatbot…'
        : 'Saving canvas diagram to .luminachatbot…'
    );
    blocks.push(builtAsset.promptBlock);
    usedTools.push(builtAsset.tool);
  }

  // 7. Workspace & Domain Tools (Canvas Vault, 3D Studio, PPT Presentations, PDFs, Search Score Analyzer)
  const workspaceRes = runWorkspaceAgentTools({
    prompt,
    citations,
    activeSlideDeck,
    onStatus,
  });
  if (workspaceRes.blocks.length > 0) {
    blocks.push(...workspaceRes.blocks);
    usedTools.push(...workspaceRes.usedTools);
  }

  // 8. Interactive DuckDB-Wasm Execution Guidance
  const wantsDuckDb =
    DUCKDB_INTENT_RE.test(prompt) ||
    wantsDataScience ||
    Boolean(onlineCtx?.duckdbTableSql) ||
    Boolean(structuredInspection);
  if (wantsDuckDb) {
    blocks.push(
      'INTERACTIVE DUCKDB CODE RUNNER RULE:\n' +
        '- Lumina Chatbot embeds a live offline DuckDB-Wasm SQL engine that renders your SQL code with syntax highlighting AND automatically executes ```duckdb fenced code blocks into an interactive, sortable, filterable table.\n' +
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
