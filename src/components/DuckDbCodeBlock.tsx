import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  Code2,
  Copy,
  Database,
  Download,
  Hash,
  Loader2,
  Pencil,
  Play,
  Search,
  Table2,
} from 'lucide-react';
import {
  duckDbResultToCsv,
  formatDuckDbCell,
  runDuckDbQuery,
  type DuckDbQueryResult,
} from '../lib/duckdbRunner';
import { renderOfflineHighlightedLines } from '../lib/offlineSyntaxHighlighter';

interface DuckDbCodeBlockProps {
  code: string;
  language: string;
  isStreaming?: boolean;
  autoRun?: boolean;
}

export const DuckDbCodeBlock = memo(function DuckDbCodeBlock({
  code,
  language,
  isStreaming = false,
  autoRun = false,
}: DuckDbCodeBlockProps) {
  const [sql, setSql] = useState(code);
  const [dirty, setDirty] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [showLineNumbers, setShowLineNumbers] = useState(() => code.split('\n').length >= 3);
  const [isRunning, setIsRunning] = useState(false);
  const [result, setResult] = useState<DuckDbQueryResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedCsv, setCopiedCsv] = useState(false);
  const [filterText, setFilterText] = useState('');
  const [sortCol, setSortCol] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const autoRanCodeRef = useRef<string | null>(null);

  useEffect(() => {
    if (!dirty) {
      setSql(code);
    }
  }, [code, dirty]);

  const highlightedLines = useMemo(() => renderOfflineHighlightedLines(sql, 'sql'), [sql]);

  const executeSql = useCallback(async (queryText: string) => {
    const trimmed = queryText.trim();
    if (!trimmed) return;
    setIsRunning(true);
    setError(null);
    try {
      const res = await runDuckDbQuery(trimmed);
      setResult(res);
      setSortCol(null);
      setFilterText('');
    } catch (err) {
      setResult(null);
      setError(err instanceof Error ? err.message : 'DuckDB execution failed.');
    } finally {
      setIsRunning(false);
    }
  }, []);

  useEffect(() => {
    if (!autoRun || isStreaming) return;
    if (autoRanCodeRef.current === code) return;
    autoRanCodeRef.current = code;
    void executeSql(code);
  }, [autoRun, code, executeSql, isStreaming]);

  const displayedRows = useMemo(() => {
    if (!result) return [];
    const q = filterText.trim().toLowerCase();
    let rows = result.rows;
    if (q) {
      rows = rows.filter((row) =>
        result.columns.some((col) => formatDuckDbCell(row[col]).toLowerCase().includes(q))
      );
    }
    if (sortCol) {
      rows = [...rows].sort((a, b) => {
        const av = a[sortCol];
        const bv = b[sortCol];
        if (av == null && bv == null) return 0;
        if (av == null) return 1;
        if (bv == null) return -1;
        if (typeof av === 'number' && typeof bv === 'number') {
          return sortDir === 'asc' ? av - bv : bv - av;
        }
        const cmp = String(av).localeCompare(String(bv), undefined, { numeric: true });
        return sortDir === 'asc' ? cmp : -cmp;
      });
    }
    return rows;
  }, [result, filterText, sortCol, sortDir]);

  const handleToggleSort = (col: string) => {
    if (sortCol === col) {
      if (sortDir === 'asc') setSortDir('desc');
      else setSortCol(null);
    } else {
      setSortCol(col);
      setSortDir('asc');
    }
  };

  const handleCopyCode = () => {
    navigator.clipboard?.writeText(sql).catch(() => {});
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 1600);
  };

  const handleCopyCsv = () => {
    if (!result) return;
    const csv = duckDbResultToCsv(result);
    if (!csv) return;
    navigator.clipboard?.writeText(csv).catch(() => {});
    setCopiedCsv(true);
    window.setTimeout(() => setCopiedCsv(false), 1600);
  };

  const handleDownloadBlob = (content: string, filename: string, mime: string) => {
    try {
      const blob = new Blob([content], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {
      // Ignore
    }
  };

  const handleEditorKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      void executeSql(sql);
    }
  };

  const editorLineCount = Math.min(18, Math.max(4, sql.split('\n').length + 1));

  return (
    <div className="my-3.5 rounded-xl border border-black/[0.09] dark:border-white/[0.09] bg-[#F8FAFC] dark:bg-[#0F131C] overflow-hidden shadow-xs">
      {/* Header Toolbar */}
      <div className="px-3.5 py-2 border-b border-black/[0.06] dark:border-white/[0.07] bg-[#F1F5F9] dark:bg-[#161B26] flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[#475569] dark:text-[#94A3B8]">
        <div className="flex items-center gap-2 min-w-0">
          <Database className="w-3.5 h-3.5 text-[#D97706] dark:text-[#FBBF24] shrink-0" />
          <span className="font-semibold lowercase tracking-tight text-[#1E293B] dark:text-[#E2E8F0]">
            {language === 'duckdb' ? 'duckdb sql (offline)' : `${language || 'sql'} · duckdb`}
          </span>
          {result && (
            <span className="hidden sm:inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-[10px] font-medium">
              {result.rowCount.toLocaleString()} row{result.rowCount === 1 ? '' : 's'} · {result.latencyMs} ms
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            disabled={isRunning || isStreaming}
            onClick={() => void executeSql(sql)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 text-white font-sans text-[11px] font-medium transition-colors cursor-pointer"
          >
            {isRunning ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <Play className="w-3 h-3 fill-current" />
            )}
            <span>{isRunning ? 'Running…' : result ? 'Re-run' : 'Run DuckDB'}</span>
          </button>

          {!isEditing && (
            <button
              type="button"
              onClick={() => setShowLineNumbers((v) => !v)}
              data-lumina-tooltip={showLineNumbers ? 'Hide line numbers' : 'Show line numbers'}
              className={`p-1 rounded-md transition-colors cursor-pointer ${
                showLineNumbers
                  ? 'bg-black/[0.06] dark:bg-white/[0.09] text-[#1E293B] dark:text-[#E2E8F0]'
                  : 'hover:bg-black/[0.05] dark:hover:bg-white/[0.07]'
              }`}
              aria-label="Toggle line numbers"
            >
              <Hash className="w-3 h-3" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsEditing((prev) => !prev)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md hover:bg-black/[0.06] dark:hover:bg-white/[0.08] text-[#334155] dark:text-[#CBD5E1] transition-colors cursor-pointer"
            data-lumina-tooltip={isEditing ? 'Switch to highlighted SQL view' : 'Edit SQL & run'}
          >
            {isEditing ? <Code2 className="w-3 h-3" /> : <Pencil className="w-3 h-3" />}
            <span>{isEditing ? 'View' : 'Edit'}</span>
          </button>

          <button
            type="button"
            onClick={() => handleDownloadBlob(sql, 'lumina-query.sql', 'application/sql;charset=utf-8')}
            data-lumina-tooltip="Save .sql locally"
            className="p-1 rounded-md hover:bg-black/[0.06] dark:hover:bg-white/[0.08] text-[#334155] dark:text-[#CBD5E1] transition-colors cursor-pointer"
            aria-label="Download SQL file"
          >
            <Download className="w-3 h-3" />
          </button>

          <button
            type="button"
            onClick={handleCopyCode}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md hover:bg-black/[0.06] dark:hover:bg-white/[0.08] text-[#334155] dark:text-[#CBD5E1] transition-colors cursor-pointer"
          >
            {copiedCode ? (
              <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <Copy className="w-3 h-3" />
            )}
            <span>{copiedCode ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
      </div>

      {/* SQL Offline Highlighted Viewer / Live Editor */}
      {isEditing ? (
        <div className="bg-white dark:bg-[#0B0E15] border-b border-black/[0.06] dark:border-white/[0.07]">
          <textarea
            value={sql}
            rows={editorLineCount}
            spellCheck={false}
            onKeyDown={handleEditorKeyDown}
            onChange={(e) => {
              setDirty(true);
              setSql(e.target.value);
            }}
            className="w-full p-3.5 text-[12.5px] font-mono leading-relaxed text-[#0F172A] dark:text-[#E2E8F0] bg-transparent outline-none resize-y"
          />
          <div className="px-3.5 py-1.5 border-t border-black/[0.05] dark:border-white/[0.05] flex items-center justify-between text-[10.5px] text-[#64748B] dark:text-[#94A3B8]">
            <span>Press Ctrl+Enter (Cmd+Enter) to execute in offline DuckDB-Wasm</span>
            {dirty && (
              <button
                type="button"
                onClick={() => {
                  setDirty(false);
                  setSql(code);
                }}
                className="text-[#2563EB] dark:text-[#60A5FA] hover:underline cursor-pointer"
              >
                Reset SQL
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <pre className="py-3.5 px-3 text-[12.5px] font-mono leading-[1.6] text-[#0F172A] dark:text-[#E2E8F0] m-0 bg-transparent whitespace-pre">
            <code className="block">
              {highlightedLines.map((lineNode, idx) => (
                <div key={idx} className="flex items-start gap-3 px-1 hover:bg-black/[0.025] dark:hover:bg-white/[0.025] rounded-xs">
                  {showLineNumbers && (
                    <span className="select-none text-right w-7 shrink-0 text-[11px] text-[#94A3B8] dark:text-[#4B5563] tabular-nums">
                      {idx + 1}
                    </span>
                  )}
                  <span className="min-w-0 flex-1">{lineNode}</span>
                </div>
              ))}
            </code>
          </pre>
        </div>
      )}

      {/* DuckDB Error State */}
      {error && (
        <div className="px-3.5 py-2.5 border-t border-rose-500/20 bg-rose-500/[0.07] text-rose-700 dark:text-rose-300 text-xs flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span className="font-mono break-words whitespace-pre-wrap">{error}</span>
        </div>
      )}

      {/* DuckDB Interactive Result Table */}
      {result && (
        <div className="border-t border-black/[0.07] dark:border-white/[0.08] bg-white dark:bg-[#121621]">
          <div className="px-3.5 py-2 border-b border-black/[0.05] dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#475569] dark:text-[#94A3B8]">
            <div className="inline-flex items-center gap-1.5">
              <Table2 className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
              <span className="font-medium text-[#1E293B] dark:text-[#E2E8F0]">
                {result.columns.length > 0
                  ? `${result.statementCount > 1 ? `${result.statementCount} statements · ` : ''}${displayedRows.length.toLocaleString()}${filterText ? ` of ${result.rowCount.toLocaleString()}` : ''} row${result.rowCount === 1 ? '' : 's'} · ${result.columns.length} col${result.columns.length === 1 ? '' : 's'}${result.truncated ? ' (capped at 120)' : ''}`
                  : result.message}
              </span>
            </div>

            {result.columns.length > 0 && (
              <div className="flex items-center gap-1.5">
                {result.rows.length > 4 && (
                  <div className="relative">
                    <Search className="w-3 h-3 text-[#8E95A5] absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={filterText}
                      onChange={(e) => setFilterText(e.target.value)}
                      placeholder="Filter rows…"
                      className="w-28 focus:w-40 transition-all pl-6 pr-2 py-0.5 text-[11px] rounded border border-black/[0.08] dark:border-white/[0.08] bg-[#F8FAFC] dark:bg-[#0F131C] text-[#181B20] dark:text-[#ECEFF4] focus:outline-none"
                    />
                  </div>
                )}

                <button
                  type="button"
                  onClick={() =>
                    handleDownloadBlob(
                      duckDbResultToCsv(result),
                      'duckdb-result.csv',
                      'text/csv;charset=utf-8'
                    )
                  }
                  data-lumina-tooltip="Download CSV"
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded hover:bg-black/[0.05] dark:hover:bg-white/[0.08] text-[#334155] dark:text-[#CBD5E1] transition-colors cursor-pointer"
                >
                  <Download className="w-3 h-3" />
                  <span>CSV</span>
                </button>

                <button
                  type="button"
                  onClick={handleCopyCsv}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded hover:bg-black/[0.05] dark:hover:bg-white/[0.08] text-[#334155] dark:text-[#CBD5E1] transition-colors cursor-pointer"
                >
                  {copiedCsv ? (
                    <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                  <span>{copiedCsv ? 'Copied' : 'Copy CSV'}</span>
                </button>
              </div>
            )}
          </div>

          {result.columns.length > 0 && (
            <div className="max-h-72 overflow-auto">
              <table className="w-full border-collapse text-left text-[12px] font-mono">
                <thead className="sticky top-0 bg-[#F8FAFC] dark:bg-[#181D2B] border-b border-black/[0.07] dark:border-white/[0.08] text-[#334155] dark:text-[#CBD5E1]">
                  <tr>
                    {result.columns.map((col) => {
                      const activeSort = sortCol === col;
                      return (
                        <th key={col} className="px-3 py-1.5 font-semibold whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handleToggleSort(col)}
                            className="inline-flex items-center gap-1 hover:text-[#2563EB] dark:hover:text-[#60A5FA] cursor-pointer"
                          >
                            <span>{col}</span>
                            {activeSort ? (
                              sortDir === 'asc' ? (
                                <ArrowUp className="w-3 h-3 text-[#2563EB] dark:text-[#60A5FA]" />
                              ) : (
                                <ArrowDown className="w-3 h-3 text-[#2563EB] dark:text-[#60A5FA]" />
                              )
                            ) : (
                              <ArrowUpDown className="w-2.5 h-2.5 opacity-40" />
                            )}
                          </button>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.04] dark:divide-white/[0.05]">
                  {displayedRows.map((row, rIdx) => (
                    <tr
                      key={rIdx}
                      className="hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors"
                    >
                      {result.columns.map((col) => {
                        const raw = row[col];
                        const isNull = raw === null || raw === undefined;
                        const isNum = typeof raw === 'number';
                        const isBool = typeof raw === 'boolean';
                        return (
                          <td
                            key={col}
                            className={`px-3 py-1.5 whitespace-nowrap max-w-[260px] truncate ${
                              isNull
                                ? 'italic text-[#94A3B8] dark:text-[#64748B]'
                                : isNum
                                  ? 'text-right tabular-nums text-[#D97706] dark:text-[#FBBF24]'
                                  : isBool
                                    ? 'text-[#7C3AED] dark:text-[#C084FC]'
                                    : 'text-[#0F172A] dark:text-[#E2E8F0]'
                            }`}
                            title={isNull ? 'NULL' : formatDuckDbCell(raw)}
                          >
                            {formatDuckDbCell(raw)}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
});
