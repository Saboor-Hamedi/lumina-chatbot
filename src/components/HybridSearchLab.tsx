import React, { useCallback, useEffect, useState } from 'react';
import { BarChart3, Clock, Database, FileText, Loader2, Play, RefreshCw, Search, Settings2, Wrench } from 'lucide-react';
import { apiJson } from '../lib/apiClient';
import { LuminaSelect } from './LuminaSelect';
import type {
  AlgorithmComparisonReport,
  DatabaseMigrationReport,
  SearchAlgorithm,
  SearchLogRecord,
  SearchResponsePayload,
} from '../types/lumina';

type SearchDbStatus = 'ready' | 'unconnected' | 'unmigrated' | 'auth_required';

interface HybridSearchLabProps {
  activeDatabaseName?: string | null;
  refreshToken?: number;
  onOpenPaperPdf: (arxivId: string) => void;
  onCorpusChanged?: () => void;
  onOpenSettings?: () => void;
  onNotify: (
    title: string,
    description: string,
    variant: 'info' | 'success' | 'warning' | 'error',
    action?: { label: string; onClick: () => void; autoOpen?: boolean }
  ) => void;
}

const ALGORITHMS: { id: SearchAlgorithm; label: string }[] = [
  { id: 'hybrid', label: 'Weighted Hybrid' },
  { id: 'rrf', label: 'RRF Fusion' },
  { id: 'semantic', label: 'Dense Vector' },
  { id: 'bm25', label: 'BM25 Okapi' },
  { id: 'keyword', label: 'PostgreSQL FTS' },
];

export function HybridSearchLab({
  activeDatabaseName,
  refreshToken = 0,
  onOpenPaperPdf,
  onCorpusChanged,
  onOpenSettings,
  onNotify,
}: HybridSearchLabProps) {
  const [query, setQuery] = useState('reciprocal rank fusion bm25 dense vector hnsw');
  const [viewMode, setViewMode] = useState<'compare' | 'single'>('compare');
  const [algorithm, setAlgorithm] = useState<SearchAlgorithm>('hybrid');
  const [alpha, setAlpha] = useState(0.5);
  const [topK, setTopK] = useState(8);
  const [loading, setLoading] = useState(false);

  const [dbStatus, setDbStatus] = useState<SearchDbStatus>('ready');
  const [dbReason, setDbReason] = useState<string | null>(null);
  const [migratingNow, setMigratingNow] = useState(false);

  const [singleResult, setSingleResult] = useState<SearchResponsePayload | null>(null);
  const [comparison, setComparison] = useState<AlgorithmComparisonReport | null>(null);
  const [logs, setLogs] = useState<SearchLogRecord[]>([]);

  const loadLogs = useCallback(async () => {
    try {
      const data = await apiJson<{
        logs: SearchLogRecord[];
        dbStatus?: SearchDbStatus;
        dbReason?: string;
      }>('/api/search/logs');
      setLogs(data.logs);
      const nextStatus: SearchDbStatus = data.dbStatus ?? 'ready';
      setDbStatus(nextStatus);
      setDbReason(nextStatus === 'ready' ? null : (data.dbReason ?? null));
    } catch {
      // Non-critical
    }
  }, []);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs, refreshToken, activeDatabaseName]);

  const handleQuickMigrate = async () => {
    setMigratingNow(true);
    try {
      const res = await apiJson<{ report: DatabaseMigrationReport }>('/api/db/migrate', {
        method: 'POST',
        body: JSON.stringify({
          databaseName: activeDatabaseName || 'lumina_research',
          preferLocal: true,
          createIfMissing: true,
        }),
      });
      setDbStatus('ready');
      setDbReason(null);
      onCorpusChanged?.();
      onNotify(
        'PostgreSQL Ready',
        res.report.notice || `Connected & migrated "${res.report.databaseName}".`,
        'success'
      );
      await loadLogs();
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Unable to connect to local PostgreSQL. Verify credentials in Database Settings.';
      setDbReason(message);
      onNotify(
        'One-Click Setup Failed',
        message,
        'error',
        onOpenSettings ? { label: 'Open Settings', onClick: onOpenSettings } : undefined
      );
    } finally {
      setMigratingNow(false);
    }
  };

  const runEvaluation = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;
    setLoading(true);
    try {
      if (viewMode === 'compare') {
        const report = await apiJson<
          AlgorithmComparisonReport & { dbStatus?: SearchDbStatus; dbReason?: string }
        >('/api/search/compare', {
          method: 'POST',
          body: JSON.stringify({ query: trimmed, topK, alpha }),
        });
        const status: SearchDbStatus = report.dbStatus ?? 'ready';
        setDbStatus(status);
        setDbReason(status === 'ready' ? null : (report.dbReason ?? null));
        setComparison(status === 'ready' ? report : null);
      } else {
        const resp = await apiJson<
          SearchResponsePayload & { dbStatus?: SearchDbStatus; dbReason?: string }
        >('/api/search', {
          method: 'POST',
          body: JSON.stringify({ query: trimmed, algorithm, topK, alpha }),
        });
        const status: SearchDbStatus = resp.dbStatus ?? 'ready';
        setDbStatus(status);
        setDbReason(status === 'ready' ? null : (resp.dbReason ?? null));
        setSingleResult(status === 'ready' ? resp : null);
      }
      await loadLogs();
    } catch (err) {
      onNotify(
        'Search evaluation failed',
        err instanceof Error ? err.message : 'Unable to execute query.',
        'error',
        onOpenSettings ? { label: 'Open Settings', onClick: onOpenSettings } : undefined
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="flex-1 min-w-0 h-full flex flex-col island-panel overflow-hidden">
      <header className="px-6 py-3.5 border-b border-black/[0.05] dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-4 shrink-0">
        <div>
          <h1 className="font-display font-semibold text-base text-[#111318] dark:text-[#ECEFF4]">
            Hybrid Search Evaluation Lab
          </h1>
          <p className="text-xs text-[#525A69] dark:text-[#8B94A7] mt-0.5">
            Benchmark Dense Vector (HNSW), PostgreSQL FTS (GIN), BM25 Okapi, Weighted Hybrid, and RRF over local PostgreSQL.
          </p>
        </div>

        <div className="inline-flex items-center p-0.5 rounded-[5px] bg-[#EAECEF] dark:bg-[#11141A]">
          <button
            type="button"
            onClick={() => setViewMode('compare')}
            className={`px-3 py-1.5 rounded-[5px] text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              viewMode === 'compare'
                ? 'bg-white dark:bg-[#161920] text-[#111318] dark:text-[#ECEFF4] border border-[#D9DEE6] dark:border-[#2E3442]'
                : 'text-[#525A69] dark:text-[#8B94A7] hover:text-[#111318] dark:hover:text-[#ECEFF4] border border-transparent'
            }`}
          >
            Compare All Algorithms
          </button>
          <button
            type="button"
            onClick={() => setViewMode('single')}
            className={`px-3 py-1.5 rounded-[5px] text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              viewMode === 'single'
                ? 'bg-white dark:bg-[#161920] text-[#111318] dark:text-[#ECEFF4] border border-[#D9DEE6] dark:border-[#2E3442]'
                : 'text-[#525A69] dark:text-[#8B94A7] hover:text-[#111318] dark:hover:text-[#ECEFF4] border border-transparent'
            }`}
          >
            Single Algorithm
          </button>
        </div>
      </header>

      <form
        onSubmit={runEvaluation}
        className="px-6 py-3.5 border-b border-[#E6EAF0] dark:border-[#222732] bg-[#F8F9FB] dark:bg-[#11141A] space-y-3 shrink-0"
      >
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#8B94A7] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Enter thesis evaluation query..."
              className="w-full pl-9 pr-3.5 py-2 text-sm rounded-[5px] bg-white dark:bg-[#161920] border border-[#D9DEE6] dark:border-[#262B36] text-[#111318] dark:text-[#ECEFF4] placeholder:text-[#8B94A7] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/30"
            />
          </div>

          <button
            type="submit"
            disabled={loading || !query.trim()}
            className="px-4 py-2 rounded-[5px] bg-[#111318] dark:bg-[#1D4ED8] text-white text-xs font-medium hover:opacity-90 disabled:opacity-40 inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            {loading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
            <span>{viewMode === 'compare' ? 'Run Benchmark' : 'Run Query'}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 text-xs">
          {viewMode === 'single' ? (
            <div className="inline-flex flex-wrap items-center p-0.5 rounded-[5px] bg-[#EAECEF] dark:bg-[#1A1E28]">
              {ALGORITHMS.map((alg) => (
                <button
                  key={alg.id}
                  type="button"
                  onClick={() => setAlgorithm(alg.id)}
                  className={`px-2.5 py-1 rounded-[5px] text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    algorithm === alg.id
                      ? 'bg-white dark:bg-[#161920] text-[#111318] dark:text-[#ECEFF4] border border-[#D9DEE6] dark:border-[#2E3442]'
                      : 'text-[#525A69] dark:text-[#8B94A7] hover:text-[#111318] dark:hover:text-[#ECEFF4] border border-transparent'
                  }`}
                >
                  {alg.label}
                </button>
              ))}
            </div>
          ) : (
            <span className="text-[#525A69] dark:text-[#8B94A7]">
              Runs Weighted Hybrid, RRF, Dense Vector, BM25 Okapi, and PostgreSQL FTS in parallel.
            </span>
          )}

          <div className="flex items-center gap-4">
            <label className="flex items-center gap-2 text-[#525A69] dark:text-[#8B94A7] font-mono tabular-nums">
              <span>α={alpha.toFixed(2)}</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={alpha}
                onChange={(e) => setAlpha(Number(e.target.value))}
                className="w-24 accent-[#1D4ED8] dark:accent-[#3B82F6]"
              />
            </label>

            <LuminaSelect
              ariaLabel="Top-K results"
              prefix="Top-K"
              size="sm"
              align="right"
              value={String(topK)}
              options={[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((k) => ({
                value: String(k),
                label: `${k} results`,
              }))}
              onChange={(v) => setTopK(Number(v))}
              className="w-36"
            />
          </div>
        </div>
      </form>

      <div className="flex-1 overflow-y-auto island-scroll p-6 space-y-8">
        {dbStatus !== 'ready' && (
          <div className="rounded-xl border border-black/[0.08] dark:border-white/[0.09] bg-[#F8F9FB] dark:bg-[#13161E] p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3 min-w-0 flex-1">
              <div className="w-8 h-8 rounded-lg bg-amber-500/12 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                <Database className="w-4 h-4" />
              </div>
              <div className="min-w-0 space-y-0.5">
                <h2 className="text-xs font-semibold text-[#181B20] dark:text-[#ECEFF4]">
                  {dbStatus === 'unmigrated'
                    ? 'PostgreSQL schema needs migration'
                    : dbStatus === 'auth_required'
                      ? 'PostgreSQL credentials required'
                      : 'Local PostgreSQL is not connected'}
                </h2>
                <p className="text-xs text-[#525A69] dark:text-[#9CA3B4] leading-relaxed">
                  {dbReason || 'Connect and migrate local PostgreSQL to run hybrid search benchmarks.'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {dbStatus !== 'auth_required' && (
                <button
                  type="button"
                  disabled={migratingNow}
                  onClick={() => void handleQuickMigrate()}
                  className="h-8 px-3 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {migratingNow ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Wrench className="w-3.5 h-3.5" />
                  )}
                  <span>{migratingNow ? 'Migrating…' : 'One-Click Setup & Migrate'}</span>
                </button>
              )}
              {onOpenSettings && (
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="h-8 px-3 rounded-lg border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#1B1F29] text-xs font-medium text-[#181B20] dark:text-[#ECEFF4] hover:border-[#2563EB] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Settings2 className="w-3.5 h-3.5" />
                  <span>Database Settings</span>
                </button>
              )}
            </div>
          </div>
        )}

        {viewMode === 'compare' && comparison && (
          <>
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display font-semibold text-sm text-[#111318] dark:text-[#ECEFF4] flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-[#1D4ED8] dark:text-[#3B82F6]" />
                  <span>Algorithm Telemetry &amp; Score Summary</span>
                </h2>
                <span className="text-xs text-[#525A69] dark:text-[#8B94A7] font-mono tabular-nums">
                  α={comparison.alpha.toFixed(2)} · “{comparison.query}”
                </span>
              </div>

              <div className="overflow-x-auto border border-[#D9DEE6] dark:border-[#262B36] rounded-[5px]">
                <table className="w-full text-xs">
                  <thead className="bg-[#F5F6F8] dark:bg-[#11141A] text-[#525A69] dark:text-[#8B94A7] border-b border-[#D9DEE6] dark:border-[#262B36]">
                    <tr>
                      <th className="py-2.5 px-4 text-left font-medium">Algorithm</th>
                      <th className="py-2.5 px-4 text-right font-medium">Latency</th>
                      <th className="py-2.5 px-4 text-right font-medium">Hits</th>
                      <th className="py-2.5 px-4 text-right font-medium">Top Score</th>
                      <th className="py-2.5 px-4 text-right font-medium">Mean Score</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6EAF0] dark:divide-[#222732] font-mono tabular-nums">
                    {comparison.entries.map((entry) => (
                      <tr key={entry.algorithm} className="hover:bg-[#F8F9FB] dark:hover:bg-[#11141A]/50">
                        <td className="py-2.5 px-4 font-sans font-medium text-[#111318] dark:text-[#ECEFF4]">
                          {entry.label}
                        </td>
                        <td className="py-2.5 px-4 text-right text-[#525A69] dark:text-[#9CA5B8]">
                          {entry.latencyMs.toFixed(2)} ms
                        </td>
                        <td className="py-2.5 px-4 text-right text-[#525A69] dark:text-[#9CA5B8]">
                          {entry.resultCount}
                        </td>
                        <td className="py-2.5 px-4 text-right text-[#1D4ED8] dark:text-[#60A5FA] font-semibold">
                          {entry.topScore.toFixed(4)}
                        </td>
                        <td className="py-2.5 px-4 text-right text-[#525A69] dark:text-[#9CA5B8]">
                          {entry.avgScore.toFixed(4)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="space-y-3">
              <h2 className="font-display font-semibold text-sm text-[#111318] dark:text-[#ECEFF4]">
                Pairwise Retrieval Overlap (Jaccard Index)
              </h2>
              <div className="overflow-x-auto border border-[#D9DEE6] dark:border-[#262B36] rounded-[5px]">
                <table className="w-full text-xs font-mono tabular-nums">
                  <thead className="bg-[#F5F6F8] dark:bg-[#11141A] text-[#525A69] dark:text-[#8B94A7] border-b border-[#D9DEE6] dark:border-[#262B36]">
                    <tr>
                      <th className="py-2 px-3 text-left font-sans font-medium">Algorithm</th>
                      {comparison.entries.map((e) => (
                        <th key={e.algorithm} className="py-2 px-3 text-right font-medium">
                          {e.algorithm}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6EAF0] dark:divide-[#222732]">
                    {comparison.entries.map((row) => (
                      <tr key={row.algorithm}>
                        <td className="py-2 px-3 font-medium text-[#111318] dark:text-[#ECEFF4]">
                          {row.algorithm}
                        </td>
                        {comparison.entries.map((col) => {
                          const val = comparison.jaccardMatrix[row.algorithm]?.[col.algorithm] ?? 0;
                          return (
                            <td
                              key={col.algorithm}
                              className={`py-2 px-3 text-right ${
                                row.algorithm === col.algorithm
                                  ? 'text-[#8B94A7]'
                                  : val >= 0.5
                                    ? 'text-[#1D4ED8] dark:text-[#60A5FA] font-semibold'
                                    : 'text-[#525A69] dark:text-[#8B94A7]'
                              }`}
                            >
                              {val.toFixed(3)}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="space-y-3">
              <h2 className="font-display font-semibold text-sm text-[#111318] dark:text-[#ECEFF4]">
                Decomposed Results per Algorithm (RRF · Lexical · Vector)
              </h2>
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
                {comparison.entries.map((entry) => (
                  <div
                    key={entry.algorithm}
                    className="border border-[#D9DEE6] dark:border-[#262B36] rounded-[5px] overflow-hidden"
                  >
                    <div className="px-4 py-2.5 bg-[#F5F6F8] dark:bg-[#11141A] border-b border-[#D9DEE6] dark:border-[#262B36] flex items-center justify-between text-xs">
                      <span className="font-semibold text-[#111318] dark:text-[#ECEFF4]">
                        {entry.label}
                      </span>
                      <span className="font-mono text-[#525A69] dark:text-[#8B94A7] tabular-nums">
                        {entry.latencyMs.toFixed(1)} ms · {entry.resultCount} hits
                      </span>
                    </div>

                    <div className="divide-y divide-[#E6EAF0] dark:divide-[#222732]">
                      {entry.results.length === 0 ? (
                        <p className="p-4 text-xs text-[#525A69] dark:text-[#8B94A7]">
                          No passages matched this algorithm.
                        </p>
                      ) : (
                        entry.results.slice(0, 4).map((item, idx) => (
                          <div key={`${entry.algorithm}-${item.docId}`} className="p-3.5 space-y-1.5">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="font-medium text-[#111318] dark:text-[#ECEFF4] truncate">
                                {idx + 1}. {item.paperTitle || `Chunk #${item.docId}`}
                              </span>
                              <span className="font-mono text-[#1D4ED8] dark:text-[#60A5FA] font-semibold shrink-0 tabular-nums">
                                {item.score.toFixed(4)}
                              </span>
                            </div>
                            <p className="text-xs text-[#525A69] dark:text-[#9CA5B8] leading-relaxed line-clamp-2">
                              {item.rawContent}
                            </p>
                            <div className="flex items-center justify-between text-[11px] text-[#525A69] dark:text-[#8B94A7] font-mono tabular-nums">
                              <span>
                                RRF {item.rrfScore.toFixed(3)} · Lex {item.lexicalWeight.toFixed(3)} · Vec{' '}
                                {item.vectorSimilarity.toFixed(3)}
                              </span>
                              {item.arxivId && !item.arxivId.startsWith('local-') && (
                                <button
                                  type="button"
                                  onClick={() => onOpenPaperPdf(item.arxivId!)}
                                  className="font-sans text-[#1D4ED8] dark:text-[#60A5FA] hover:underline inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <FileText className="w-3 h-3" />
                                  <span>PDF</span>
                                </button>
                              )}
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}

        {viewMode === 'single' && singleResult && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#525A69] dark:text-[#8B94A7] font-mono tabular-nums">
              <span>
                {singleResult.stats.algorithm} · {singleResult.stats.returned} results ·{' '}
                {singleResult.stats.latencyMs.toFixed(2)} ms
              </span>
              <span>embedding: {singleResult.stats.embeddingEngine}</span>
            </div>

            <div className="divide-y divide-[#E6EAF0] dark:divide-[#222732] border border-[#D9DEE6] dark:border-[#262B36] rounded-[5px] overflow-hidden">
              {singleResult.results.length === 0 ? (
                <div className="p-8 text-center text-sm text-[#525A69] dark:text-[#8B94A7]">
                  No matching chunks found.
                </div>
              ) : (
                singleResult.results.map((item, idx) => (
                  <div key={item.docId} className="p-4 space-y-2 hover:bg-[#F8F9FB] dark:hover:bg-[#11141A]/50">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="text-sm font-medium text-[#111318] dark:text-[#ECEFF4] truncate">
                          {idx + 1}. {item.paperTitle || `Document #${item.docId}`}
                        </h3>
                        <p className="text-[11px] text-[#525A69] dark:text-[#8B94A7] font-mono tabular-nums mt-0.5">
                          RRF {item.rrfScore.toFixed(3)} · Lexical {item.lexicalWeight.toFixed(3)} · Vector{' '}
                          {item.vectorSimilarity.toFixed(3)}
                        </p>
                      </div>
                      <p className="text-sm font-mono font-semibold tabular-nums text-[#1D4ED8] dark:text-[#60A5FA] shrink-0">
                        {item.score.toFixed(4)}
                      </p>
                    </div>
                    <p className="text-xs text-[#1E2430] dark:text-[#C8D0DF] leading-relaxed">
                      {item.rawContent}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {!comparison && !singleResult && (
          <div className="py-10 text-center space-y-3">
            <p className="text-sm text-[#525A69] dark:text-[#8B94A7]">
              Run a query to inspect per-algorithm scores, latencies, and Jaccard retrieval overlap.
            </p>
            <button
              type="button"
              onClick={() => void runEvaluation()}
              className="px-4 py-2 rounded-[5px] bg-[#111318] dark:bg-[#1D4ED8] text-white text-xs font-medium hover:opacity-90 cursor-pointer"
            >
              Run Sample Thesis Benchmark
            </button>
          </div>
        )}

        {logs.length > 0 && (
          <div className="space-y-3 pt-4 border-t border-[#E6EAF0] dark:border-[#222732]">
            <h2 className="font-display font-semibold text-sm text-[#111318] dark:text-[#ECEFF4] flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#8B94A7]" />
              <span>Recent Evaluation Log</span>
            </h2>
            <div className="overflow-x-auto border border-[#D9DEE6] dark:border-[#262B36] rounded-[5px]">
              <table className="w-full text-xs">
                <thead className="bg-[#F5F6F8] dark:bg-[#11141A] text-[#525A69] dark:text-[#8B94A7] border-b border-[#D9DEE6] dark:border-[#262B36]">
                  <tr>
                    <th className="py-2 px-3 text-left font-medium">Query</th>
                    <th className="py-2 px-3 text-left font-medium">Algorithm</th>
                    <th className="py-2 px-3 text-right font-medium">Results</th>
                    <th className="py-2 px-3 text-right font-medium">Latency</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6EAF0] dark:divide-[#222732]">
                  {logs.slice(0, 10).map((log) => (
                    <tr
                      key={log.id}
                      onClick={() => setQuery(log.query)}
                      className="hover:bg-[#F8F9FB] dark:hover:bg-[#11141A]/50 cursor-pointer"
                    >
                      <td className="py-2 px-3 text-[#111318] dark:text-[#ECEFF4] max-w-md truncate">
                        {log.query}
                      </td>
                      <td className="py-2 px-3 font-mono text-[#525A69] dark:text-[#8B94A7]">
                        {log.searchType}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-[#525A69] dark:text-[#9CA5B8]">
                        {log.resultsCount}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-[#525A69] dark:text-[#9CA5B8]">
                        {log.latencyMs.toFixed(1)} ms
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
