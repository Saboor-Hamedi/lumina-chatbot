import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Code2,
  Copy,
  Database,
  Loader2,
  Pencil,
  Play,
  Table2,
} from 'lucide-react';
import {
  duckDbResultToCsv,
  formatDuckDbCell,
  runDuckDbQuery,
  type DuckDbQueryResult,
} from '../lib/duckdbRunner';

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
  const [isRunning, setIsRunning] = useState(false);
  const [result, setResult] = useState<DuckDbQueryResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedCsv, setCopiedCsv] = useState(false);
  const autoRanCodeRef = useRef<string | null>(null);

  useEffect(() => {
    if (!dirty) {
      setSql(code);
    }
  }, [code, dirty]);

  const executeSql = useCallback(async (queryText: string) => {
    const trimmed = queryText.trim();
    if (!trimmed) return;
    setIsRunning(true);
    setError(null);
    try {
      const res = await runDuckDbQuery(trimmed);
      setResult(res);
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
      <div className="px-3.5 py-2 border-b border-black/[0.06] dark:border-white/[0.07] bg-[#F1F5F9] dark:bg-[#161B26] flex items-center justify-between gap-2 text-[11px] font-mono text-[#475569] dark:text-[#94A3B8]">
        <div className="flex items-center gap-2 min-w-0">
          <Database className="w-3.5 h-3.5 text-[#D97706] dark:text-[#FBBF24] shrink-0" />
          <span className="font-semibold lowercase tracking-tight text-[#1E293B] dark:text-[#E2E8F0]">
            {language === 'duckdb' ? 'duckdb sql' : `${language || 'sql'} · duckdb`}
          </span>
          {result && (
            <span className="hidden sm:inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-[10px] font-medium">
              {result.rowCount.toLocaleString()} row{result.rowCount === 1 ? '' : 's'} · {result.latencyMs} ms
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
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

          <button
            type="button"
            onClick={() => setIsEditing((prev) => !prev)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md hover:bg-black/[0.06] dark:hover:bg-white/[0.08] text-[#334155] dark:text-[#CBD5E1] transition-colors cursor-pointer"
            title={isEditing ? 'Switch to highlighted view' : 'Edit SQL & run'}
          >
            {isEditing ? <Code2 className="w-3 h-3" /> : <Pencil className="w-3 h-3" />}
            <span>{isEditing ? 'View' : 'Edit'}</span>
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

      {/* SQL Code Viewer / Live Editor */}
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
            <span>Press Ctrl+Enter (Cmd+Enter) to execute in DuckDB-Wasm</span>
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
        <pre className="p-4 text-[13px] font-mono text-[#0F172A] dark:text-[#E2E8F0] overflow-x-auto leading-relaxed m-0 bg-transparent">
          <code>{sql}</code>
        </pre>
      )}

      {/* DuckDB Error State */}
      {error && (
        <div className="px-3.5 py-2.5 border-t border-rose-500/20 bg-rose-500/[0.07] text-rose-700 dark:text-rose-300 text-xs flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span className="font-mono break-words whitespace-pre-wrap">{error}</span>
        </div>
      )}

      {/* DuckDB Result Table */}
      {result && (
        <div className="border-t border-black/[0.07] dark:border-white/[0.08] bg-white dark:bg-[#121621]">
          <div className="px-3.5 py-2 border-b border-black/[0.05] dark:border-white/[0.06] flex items-center justify-between gap-2 text-[11px] text-[#475569] dark:text-[#94A3B8]">
            <div className="inline-flex items-center gap-1.5">
              <Table2 className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
              <span className="font-medium text-[#1E293B] dark:text-[#E2E8F0]">
                {result.columns.length > 0
                  ? `${result.rowCount.toLocaleString()} row${result.rowCount === 1 ? '' : 's'} · ${result.columns.length} column${result.columns.length === 1 ? '' : 's'}${result.truncated ? ' (showing first 120)' : ''}`
                  : result.message}
              </span>
            </div>
            {result.columns.length > 0 && (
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
                <span>{copiedCsv ? 'Copied CSV' : 'Copy CSV'}</span>
              </button>
            )}
          </div>

          {result.columns.length > 0 && (
            <div className="max-h-72 overflow-auto">
              <table className="w-full border-collapse text-left text-[12px] font-mono">
                <thead className="sticky top-0 bg-[#F8FAFC] dark:bg-[#181D2B] border-b border-black/[0.07] dark:border-white/[0.08] text-[#334155] dark:text-[#CBD5E1]">
                  <tr>
                    {result.columns.map((col) => (
                      <th key={col} className="px-3 py-1.5 font-semibold whitespace-nowrap">
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.04] dark:divide-white/[0.05]">
                  {result.rows.map((row, rIdx) => (
                    <tr
                      key={rIdx}
                      className="hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors"
                    >
                      {result.columns.map((col) => {
                        const raw = row[col];
                        const isNull = raw === null || raw === undefined;
                        return (
                          <td
                            key={col}
                            className={`px-3 py-1.5 whitespace-nowrap max-w-[260px] truncate ${
                              isNull
                                ? 'italic text-[#94A3B8] dark:text-[#64748B]'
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
