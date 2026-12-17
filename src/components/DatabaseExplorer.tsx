import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  AlertTriangle,
  Check,
  Database,
  Edit3,
  Loader2,
  RefreshCw,
  Search,
  Settings2,
  Sparkles,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import { apiJson } from '../lib/apiClient';
import { LuminaSelect, type LuminaSelectOption } from './LuminaSelect';
import type { DatabaseMigrationReport, SearchAlgorithm } from '../types/lumina';

interface DbChunkRow {
  id: number;
  paperId: number | null;
  paperTitle: string;
  arxivId: string | null;
  faculty: string | null;
  content: string;
  cleanedContent: string;
  language: string;
  chunkIndex: number;
  pageNumber: number | null;
  hasEmbedding: boolean;
  createdAt: string | null;
  score: number | null;
  cosine: number | null;
  rrfScore: number | null;
  bm25Score: number | null;
  ftsScore: number | null;
}

interface DbStats {
  totalChunks: number;
  totalEmbeddings: number;
  totalPapers: number;
  approx: boolean;
}

type DbExplorerStatus = 'ready' | 'unconnected' | 'unmigrated' | 'auth_required';

interface DbDocumentsResponse {
  items: DbChunkRow[];
  nextCursor: number | null;
  hasMore: boolean;
  stats: DbStats | null;
  latencyMs?: number;
  mode: 'browse' | 'search' | 'id';
  dbStatus?: DbExplorerStatus;
  dbReason?: string;
  activeDatabase?: string | null;
}

interface DatabaseExplorerProps {
  activeDatabaseName?: string | null;
  refreshToken?: number;
  onCorpusChanged: () => void;
  onOpenSettings?: () => void;
  onNotify: (
    title: string,
    description: string,
    variant: 'info' | 'success' | 'warning' | 'error',
    action?: { label: string; onClick: () => void; autoOpen?: boolean }
  ) => void;
}

const SEARCH_ALGORITHMS: LuminaSelectOption<SearchAlgorithm>[] = [
  { value: 'hybrid', label: 'Hybrid', meta: 'α' },
  { value: 'rrf', label: 'RRF', meta: 'k=60' },
  { value: 'semantic', label: 'Semantic', meta: '384-d' },
  { value: 'bm25', label: 'BM25', meta: 'Lexical' },
];

function formatNumber(n: number): string {
  return n.toLocaleString();
}

function formatTimestamp(iso: string | null): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function DatabaseExplorer({
  activeDatabaseName,
  refreshToken = 0,
  onCorpusChanged,
  onOpenSettings,
  onNotify,
}: DatabaseExplorerProps) {
  const [items, setItems] = useState<DbChunkRow[]>([]);
  const [stats, setStats] = useState<DbStats>({
    totalChunks: 0,
    totalEmbeddings: 0,
    totalPapers: 0,
    approx: false,
  });
  const [dbStatus, setDbStatus] = useState<DbExplorerStatus>('ready');
  const [dbReason, setDbReason] = useState<string | null>(null);
  const [migratingNow, setMigratingNow] = useState(false);

  const [query, setQuery] = useState('');
  const [activeQuery, setActiveQuery] = useState('');
  const [algorithm, setAlgorithm] = useState<SearchAlgorithm>('hybrid');
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [nextCursor, setNextCursor] = useState<number | null>(null);
  const [hasMore, setHasMore] = useState(false);

  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [reindexingAll, setReindexingAll] = useState(false);
  const [busyRowId, setBusyRowId] = useState<number | null>(null);

  // Two-step safe truncate confirmation
  const [confirmTruncate, setConfirmTruncate] = useState(false);
  const [truncating, setTruncating] = useState(false);

  // Inline edit drawer state
  const [editingRow, setEditingRow] = useState<DbChunkRow | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);

  const fetchPage = useCallback(
    async (opts: { q: string; alg: SearchAlgorithm; cursor?: number | null; append?: boolean }) => {
      if (opts.append) setLoadingMore(true);
      else setLoading(true);

      try {
        const params = new URLSearchParams({ limit: '50', algorithm: opts.alg });
        if (opts.q.trim()) params.set('q', opts.q.trim());
        if (opts.cursor) params.set('cursor', String(opts.cursor));

        const data = await apiJson<DbDocumentsResponse>(`/api/db/documents?${params.toString()}`);
        const status: DbExplorerStatus = data.dbStatus ?? 'ready';
        setDbStatus(status);
        setDbReason(status === 'ready' ? null : (data.dbReason ?? null));

        if (data.stats) setStats(data.stats);
        setNextCursor(data.nextCursor);
        setHasMore(data.hasMore);
        setLatencyMs(typeof data.latencyMs === 'number' ? data.latencyMs : null);
        setItems((prev) => (opts.append ? [...prev, ...data.items] : data.items));
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unable to fetch PostgreSQL documents.';
        setDbStatus('unconnected');
        setDbReason(message);
        onNotify(
          'Database query failed',
          message,
          'error',
          onOpenSettings ? { label: 'Open Settings', onClick: onOpenSettings } : undefined
        );
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [onNotify, onOpenSettings]
  );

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
      onCorpusChanged();
      onNotify(
        'PostgreSQL Ready',
        res.report.notice || `Connected & migrated "${res.report.databaseName}".`,
        'success'
      );
      await fetchPage({ q: '', alg: algorithm });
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

  const prevRefreshRef = useRef(refreshToken);
  const prevDbNameRef = useRef(activeDatabaseName);

  useEffect(() => {
    void fetchPage({ q: '', alg: algorithm });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const dbSwitched = prevDbNameRef.current !== activeDatabaseName;
    const corpusBumped = prevRefreshRef.current !== refreshToken;
    prevDbNameRef.current = activeDatabaseName;
    prevRefreshRef.current = refreshToken;
    if (!dbSwitched && !corpusBumped) return;

    if (dbSwitched) {
      setQuery('');
      setActiveQuery('');
      setNextCursor(null);
      setHasMore(false);
      void fetchPage({ q: '', alg: algorithm });
    } else {
      void fetchPage({ q: activeQuery, alg: algorithm });
    }
  }, [activeDatabaseName, refreshToken, activeQuery, algorithm, fetchPage]);

  const rowVirtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 118,
    overscan: 10,
  });

  // Infinite scroll trigger when approaching bottom of loaded chunks
  const virtualItems = rowVirtualizer.getVirtualItems();
  const lastVirtualIndex = virtualItems.length > 0 ? virtualItems[virtualItems.length - 1].index : -1;
  useEffect(() => {
    if (lastVirtualIndex < 0 || !hasMore || loadingMore || loading || !nextCursor) return;
    if (lastVirtualIndex >= items.length - 8) {
      void fetchPage({ q: activeQuery, alg: algorithm, cursor: nextCursor, append: true });
    }
  }, [lastVirtualIndex, hasMore, loadingMore, loading, nextCursor, items.length, activeQuery, algorithm, fetchPage]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    setActiveQuery(trimmed);
    void fetchPage({ q: trimmed, alg: algorithm });
  };

  const handleClearSearch = () => {
    setQuery('');
    setActiveQuery('');
    void fetchPage({ q: '', alg: algorithm });
  };

  const handleReembedRow = async (row: DbChunkRow) => {
    setBusyRowId(row.id);
    try {
      await apiJson(`/api/db/documents/${row.id}/reembed`, { method: 'POST' });
      setItems((prev) => prev.map((it) => (it.id === row.id ? { ...it, hasEmbedding: true } : it)));
      onNotify('Chunk re-embedded', `Updated 384-d vector for chunk #${row.id}.`, 'success');
    } catch (err) {
      onNotify('Re-embed failed', err instanceof Error ? err.message : 'Unable to re-embed chunk.', 'error');
    } finally {
      setBusyRowId(null);
    }
  };

  const handleDeleteRow = async (row: DbChunkRow) => {
    setBusyRowId(row.id);
    try {
      await apiJson(`/api/db/documents/${row.id}`, { method: 'DELETE' });
      setItems((prev) => prev.filter((it) => it.id !== row.id));
      setStats((s) => ({
        ...s,
        totalChunks: Math.max(0, s.totalChunks - 1),
        totalEmbeddings: row.hasEmbedding ? Math.max(0, s.totalEmbeddings - 1) : s.totalEmbeddings,
      }));
      onCorpusChanged();
      onNotify('Chunk deleted', `Removed chunk #${row.id} from PostgreSQL.`, 'success');
    } catch (err) {
      onNotify('Delete failed', err instanceof Error ? err.message : 'Unable to delete chunk.', 'error');
    } finally {
      setBusyRowId(null);
    }
  };

  const handleSaveEdit = async () => {
    if (!editingRow || !editDraft.trim()) return;
    setSavingEdit(true);
    try {
      const res = await apiJson<{ content: string; cleanedContent: string; hasEmbedding: boolean }>(
        `/api/db/documents/${editingRow.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ content: editDraft.trim() }),
        }
      );
      setItems((prev) =>
        prev.map((it) =>
          it.id === editingRow.id
            ? { ...it, content: res.content, cleanedContent: res.cleanedContent, hasEmbedding: res.hasEmbedding }
            : it
        )
      );
      setEditingRow(null);
      onNotify('Chunk updated & re-embedded', `Saved chunk #${editingRow.id} and refreshed its 384-d vector.`, 'success');
    } catch (err) {
      onNotify('Update failed', err instanceof Error ? err.message : 'Unable to save chunk.', 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleReembedAll = async () => {
    setReindexingAll(true);
    try {
      const res = await apiJson<{ reembedded: number; elapsedMs: number }>('/api/db/reindex', {
        method: 'POST',
      });
      onNotify(
        'Corpus re-embedded',
        `Re-embedded ${formatNumber(res.reembedded)} chunks in ${res.elapsedMs} ms.`,
        'success'
      );
      onCorpusChanged();
      void fetchPage({ q: activeQuery, alg: algorithm });
    } catch (err) {
      onNotify('Re-embed all failed', err instanceof Error ? err.message : 'Unable to re-embed corpus.', 'error');
    } finally {
      setReindexingAll(false);
    }
  };

  const handleTruncateData = async () => {
    if (!confirmTruncate) {
      setConfirmTruncate(true);
      window.setTimeout(() => setConfirmTruncate(false), 5000);
      return;
    }
    setTruncating(true);
    try {
      await apiJson('/api/db/truncate', { method: 'POST' });
      setConfirmTruncate(false);
      setItems([]);
      setNextCursor(null);
      setHasMore(false);
      setStats({ totalChunks: 0, totalEmbeddings: 0, totalPapers: 0, approx: false });
      onCorpusChanged();
      onNotify(
        'Data tables truncated',
        'Cleared all chunks, vectors, papers, and search logs (user profile & chat threads preserved).',
        'success'
      );
    } catch (err) {
      onNotify('Truncate failed', err instanceof Error ? err.message : 'Unable to truncate tables.', 'error');
    } finally {
      setTruncating(false);
    }
  };

  return (
    <div className="flex-1 min-w-0 h-full flex flex-col overflow-hidden">
      {/* Header + Stats */}
      <header className="px-5 py-3 border-b border-black/[0.06] dark:border-white/[0.07] flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <Database className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA] shrink-0" />
            <h1 className="font-display font-semibold text-[14px] tracking-[-0.01em] text-[#181B20] dark:text-[#ECEFF4] whitespace-nowrap">
              Database Explorer
            </h1>
            {activeDatabaseName && (
              <span className="px-2 py-0.5 rounded-[6px] bg-[#2563EB]/[0.08] dark:bg-[#3B82F6]/[0.15] text-[#2563EB] dark:text-[#60A5FA] font-mono text-[11px] font-medium truncate max-w-[160px]">
                {activeDatabaseName}
              </span>
            )}
          </div>

          <div className="hidden sm:flex items-center gap-2 text-[11.5px] font-mono tabular-nums text-[#6B7280] dark:text-[#8E95A5]">
            <span className="text-black/[0.15] dark:text-white/[0.15]">|</span>
            <span>
              {stats.approx ? '~' : ''}
              {formatNumber(stats.totalChunks)} chunks
            </span>
            <span className="opacity-45">·</span>
            <span>
              {stats.approx ? '~' : ''}
              {formatNumber(stats.totalEmbeddings)} vectors
            </span>
            <span className="opacity-45">·</span>
            <span>{formatNumber(stats.totalPapers)} papers</span>
            {latencyMs !== null && (
              <>
                <span className="opacity-45">·</span>
                <span className="text-emerald-600 dark:text-emerald-400">
                  {latencyMs.toFixed(1)} ms
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={reindexingAll || dbStatus !== 'ready'}
            onClick={() => void handleReembedAll()}
            className="h-[32px] px-3 rounded-[9px] border border-black/[0.09] dark:border-white/[0.1] bg-white dark:bg-[#1A1E28] hover:border-black/[0.18] dark:hover:border-white/[0.2] text-xs font-medium text-[#181B20] dark:text-[#ECEFF4] inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40"
          >
            {reindexingAll ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
            )}
            <span>Re-Embed All</span>
          </button>

          <button
            type="button"
            disabled={truncating || dbStatus !== 'ready'}
            onClick={() => void handleTruncateData()}
            title="Truncates chunks, embeddings, papers, and search logs while keeping user profile & chat threads"
            className={`h-[32px] px-3 rounded-[9px] text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40 ${
              confirmTruncate
                ? 'bg-rose-600 hover:bg-rose-700 text-white'
                : 'border border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10'
            }`}
          >
            {truncating ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <AlertTriangle className="w-3.5 h-3.5" />
            )}
            <span>{confirmTruncate ? 'Click Again to Truncate' : 'Truncate Data'}</span>
          </button>

          <button
            type="button"
            onClick={() => void fetchPage({ q: activeQuery, alg: algorithm })}
            title="Refresh"
            aria-label="Refresh database table"
            className="h-[32px] w-[32px] rounded-[9px] border border-black/[0.09] dark:border-white/[0.1] bg-white dark:bg-[#1A1E28] hover:border-black/[0.18] dark:hover:border-white/[0.2] flex items-center justify-center text-[#525A69] dark:text-[#9CA3B4] hover:text-[#181B20] dark:hover:text-[#ECEFF4] transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </header>

      {/* Search Bar */}
      <form
        onSubmit={handleSearchSubmit}
        className="px-5 py-2.5 border-b border-black/[0.05] dark:border-white/[0.06] bg-[#F7F8FB] dark:bg-[#11131A] flex flex-wrap items-center gap-2 shrink-0"
      >
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-3.5 h-3.5 text-[#8E95A5] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            disabled={dbStatus !== 'ready'}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by text, semantic query, or #id (scored with Cosine, RRF, BM25)…"
            className="w-full h-[34px] pl-8 pr-8 text-[12.5px] rounded-[9px] bg-white dark:bg-[#181C26] border border-black/[0.09] dark:border-white/[0.1] text-[#181B20] dark:text-[#ECEFF4] placeholder:text-[#8E95A5] focus:outline-none focus:border-[#2563EB]/50 dark:focus:border-[#60A5FA]/50 focus:ring-2 focus:ring-[#2563EB]/15 disabled:opacity-50 transition-all"
          />
          {query && (
            <button
              type="button"
              onClick={handleClearSearch}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <LuminaSelect
          ariaLabel="Search ranking algorithm"
          value={algorithm}
          options={SEARCH_ALGORITHMS}
          onChange={(nextAlg) => {
            setAlgorithm(nextAlg);
            if (activeQuery && dbStatus === 'ready') void fetchPage({ q: activeQuery, alg: nextAlg });
          }}
          className="w-[144px]"
          menuClassName="w-48"
        />

        <button
          type="submit"
          disabled={loading || dbStatus !== 'ready'}
          className="h-[34px] px-4 rounded-[9px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium inline-flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer disabled:opacity-40"
        >
          <Search className="w-3.5 h-3.5" />
          <span>Search</span>
        </button>
      </form>

      {/* Virtualized Chunk Table (Keyset Paginated for 1M–2M+ Rows) */}
      <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto">
        {loading && items.length === 0 ? (
          <div className="p-12 flex items-center justify-center gap-2 text-xs text-[#6B7280] dark:text-[#8E95A5]">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Loading PostgreSQL chunks…</span>
          </div>
        ) : dbStatus !== 'ready' ? (
          <div className="p-8 sm:p-12 flex items-center justify-center">
            <div className="w-full max-w-lg rounded-xl border border-black/[0.08] dark:border-white/[0.09] bg-[#F8F9FB] dark:bg-[#13161E] p-6 space-y-4">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-lg bg-amber-500/12 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                  <Database className="w-4.5 h-4.5" />
                </div>
                <div className="min-w-0 space-y-1">
                  <h2 className="text-sm font-semibold text-[#181B20] dark:text-[#ECEFF4]">
                    {dbStatus === 'unmigrated'
                      ? 'PostgreSQL schema needs migration'
                      : dbStatus === 'auth_required'
                        ? 'PostgreSQL credentials required'
                        : 'Local PostgreSQL is not connected'}
                  </h2>
                  <p className="text-xs leading-relaxed text-[#525A69] dark:text-[#9CA3B4]">
                    {dbReason ||
                      'Connect to your local PostgreSQL server and run migrations to browse and search chunks.'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                {dbStatus !== 'auth_required' && (
                  <button
                    type="button"
                    disabled={migratingNow}
                    onClick={() => void handleQuickMigrate()}
                    className="h-8 px-3.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {migratingNow ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Wrench className="w-3.5 h-3.5" />
                    )}
                    <span>{migratingNow ? 'Setting up & migrating…' : 'One-Click Setup & Migrate'}</span>
                  </button>
                )}

                {onOpenSettings && (
                  <button
                    type="button"
                    onClick={onOpenSettings}
                    className="h-8 px-3.5 rounded-lg border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#1B1F29] text-xs font-medium text-[#181B20] dark:text-[#ECEFF4] hover:border-[#2563EB] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Settings2 className="w-3.5 h-3.5" />
                    <span>Open Database Settings</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void fetchPage({ q: '', alg: algorithm })}
                  className="h-8 px-3 rounded-lg text-xs font-medium text-[#525A69] dark:text-[#9CA3B4] hover:text-[#181B20] dark:hover:text-[#ECEFF4] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                  <span>Retry</span>
                </button>
              </div>
            </div>
          </div>
        ) : items.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <p className="text-sm font-medium text-[#181B20] dark:text-[#ECEFF4]">
              {activeQuery ? `No chunks matched "${activeQuery}"` : 'Your database is empty'}
            </p>
            <p className="text-xs text-[#6B7280] dark:text-[#8E95A5] max-w-md mx-auto">
              {activeQuery
                ? 'Try another search term or switch between Hybrid, RRF, Semantic, and BM25.'
                : 'Ingest arXiv PDFs or add your own notes in the arXiv & PDFs tab — chunks and 384-d embeddings will appear here.'}
            </p>
          </div>
        ) : (
          <div
            style={{
              height: `${rowVirtualizer.getTotalSize()}px`,
              width: '100%',
              position: 'relative',
            }}
          >
            {virtualItems.map((vRow) => {
              const row = items[vRow.index];
              const isBusy = busyRowId === row.id;
              return (
                <div
                  key={row.id}
                  data-index={vRow.index}
                  ref={rowVirtualizer.measureElement}
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    width: '100%',
                    transform: `translateY(${vRow.start}px)`,
                  }}
                  className="px-5 py-3 border-b border-black/[0.05] dark:border-white/[0.06] hover:bg-black/[0.018] dark:hover:bg-white/[0.02] transition-colors"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2 mb-1.5">
                    <div className="min-w-0 flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono font-semibold text-[#2563EB] dark:text-[#60A5FA]">
                        #{row.id}
                      </span>
                      <span className="font-medium text-[#181B20] dark:text-[#ECEFF4] truncate max-w-[360px]">
                        {row.paperTitle}
                      </span>
                      <span className="text-[10px] font-mono tabular-nums text-[#6B7280] dark:text-[#8E95A5]">
                        chunk {row.chunkIndex}
                        {row.pageNumber ? ` · p.${row.pageNumber}` : ''}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${
                          row.hasEmbedding
                            ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400'
                            : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                        }`}
                      >
                        {row.hasEmbedding ? '384-d vector' : 'no vector'}
                      </span>
                      <span className="text-[10px] font-mono tabular-nums text-[#8E95A5]">
                        {formatTimestamp(row.createdAt)}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {row.score !== null && (
                        <div className="flex items-center gap-1.5 mr-2 text-[10px] font-mono tabular-nums">
                          <span className="px-1.5 py-0.5 rounded bg-[#2563EB]/10 text-[#2563EB] dark:text-[#60A5FA] font-semibold">
                            Score {row.score.toFixed(3)}
                          </span>
                          {row.cosine !== null && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-700 dark:text-emerald-400">
                              Cos {row.cosine.toFixed(3)}
                            </span>
                          )}
                          {row.rrfScore !== null && (
                            <span className="hidden md:inline px-1.5 py-0.5 rounded bg-indigo-500/10 text-indigo-700 dark:text-indigo-300">
                              RRF {row.rrfScore.toFixed(3)}
                            </span>
                          )}
                          {row.bm25Score !== null && (
                            <span className="hidden lg:inline px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-700 dark:text-amber-400">
                              BM25 {row.bm25Score.toFixed(2)}
                            </span>
                          )}
                        </div>
                      )}

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setEditingRow(row);
                          setEditDraft(row.content);
                        }}
                        title="Edit chunk content"
                        className="p-1.5 rounded-md text-[#6B7280] hover:text-[#181B20] dark:text-[#8E95A5] dark:hover:text-[#ECEFF4] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleReembedRow(row)}
                        title="Re-embed this chunk (384-d)"
                        className="p-1.5 rounded-md text-[#6B7280] hover:text-[#2563EB] dark:text-[#8E95A5] dark:hover:text-[#60A5FA] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer"
                      >
                        {isBusy ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="w-3.5 h-3.5" />
                        )}
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleDeleteRow(row)}
                        title="Delete this chunk"
                        className="p-1.5 rounded-md text-[#6B7280] hover:text-rose-600 dark:text-[#8E95A5] dark:hover:text-rose-400 hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <p className="text-xs text-[#4B5563] dark:text-[#A3AAB9] leading-relaxed line-clamp-2">
                    {row.content}
                  </p>
                </div>
              );
            })}
          </div>
        )}

        {hasMore && (
          <div className="py-4 flex justify-center">
            <button
              type="button"
              disabled={loadingMore}
              onClick={() => void fetchPage({ q: activeQuery, alg: algorithm, cursor: nextCursor, append: true })}
              className="px-4 py-1.5 rounded-lg border border-black/[0.09] dark:border-white/[0.1] text-xs font-medium text-[#374151] dark:text-[#C5CBD8] hover:border-[#2563EB] inline-flex items-center gap-1.5 cursor-pointer"
            >
              {loadingMore && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{loadingMore ? 'Loading next 50 chunks…' : 'Load more chunks'}</span>
            </button>
          </div>
        )}
      </div>

      {/* Inline Chunk Edit Modal */}
      {editingRow &&
        createPortal(
          <div
            className="fixed inset-0 z-[110] flex items-center justify-center bg-black/45 backdrop-blur-[2px] p-4"
            onClick={() => setEditingRow(null)}
            role="presentation"
          >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Edit chunk #${editingRow.id}`}
            className="lumina-island w-full max-w-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <header className="px-4 py-3 border-b border-black/[0.06] dark:border-white/[0.07] flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs">
                <span className="font-mono font-semibold text-[#2563EB] dark:text-[#60A5FA]">
                  Edit Chunk #{editingRow.id}
                </span>
                <span className="text-[#6B7280] dark:text-[#8E95A5] truncate max-w-[380px]">
                  {editingRow.paperTitle}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setEditingRow(null)}
                className="p-1 rounded-md text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </header>

            <div className="p-4 space-y-3">
              <textarea
                rows={8}
                value={editDraft}
                onChange={(e) => setEditDraft(e.target.value)}
                className="w-full p-3 text-xs leading-relaxed rounded-lg bg-[#F8F9FB] dark:bg-[#101218] border border-black/[0.09] dark:border-white/[0.09] text-[#181B20] dark:text-[#ECEFF4] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/35"
              />
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-[#6B7280] dark:text-[#8E95A5]">
                  Saving automatically updates full-text index and re-embeds the 384-d vector.
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingRow(null)}
                    className="px-3 py-1.5 rounded-lg border border-black/[0.09] dark:border-white/[0.1] text-xs font-medium text-[#525A69] dark:text-[#9CA3B4] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={savingEdit || !editDraft.trim()}
                    onClick={() => void handleSaveEdit()}
                    className="px-4 py-1.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    {savingEdit ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                    <span>Save &amp; Re-Embed</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>,
          document.body
        )}
    </div>
  );
}
