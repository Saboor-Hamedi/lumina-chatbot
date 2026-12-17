import React, { memo, useEffect, useMemo, useState } from 'react';
import { Award, BarChart2, Bot, Check, Download, FileText, RefreshCw, User, X } from 'lucide-react';
import { apiJson } from '../../lib/apiClient';
import { useShortcuts } from '../../contexts/ShortcutsContext';
import { LuminaSelect } from '../LuminaSelect';
import type {
  AlgorithmAccuracySummary,
  AlgorithmComparisonReport,
  ChatCitation,
  JudgeMode,
  JudgeVerdict,
  SearchAlgorithm,
} from '../../types/lumina';

interface RightSidebarProps {
  query: string;
  algorithm: SearchAlgorithm;
  alpha: number;
  resultCount: number;
  latencyMs: number;
  citations: ChatCitation[];
  accuracySummary: AlgorithmAccuracySummary | null;
  judgeMode: JudgeMode;
  judgeVerdict: JudgeVerdict | null;
  loading: boolean;
  /** Multi-selected relevant docIds from Chat (used for live Precision@K, MRR, NDCG@K). */
  selectedDocIds?: number[];
  onToggleSelectDocId?: (docId: number) => void;
  width?: number;
  isDragging?: boolean;
  onChangeAlgorithm: (alg: SearchAlgorithm) => void;
  onChangeAlpha: (alpha: number) => void;
  onChangeResultCount: (count: number) => void;
  onHumanPickCitation?: (citation: ChatCitation) => void;
  onOpenPaperPdf: (arxivId: string) => void;
  onClose: () => void;
}

const FOUR_ALGORITHMS: { id: SearchAlgorithm; label: string; tag: string }[] = [
  { id: 'hybrid', label: 'Hybrid', tag: 'α·Lex + (1-α)·Sem' },
  { id: 'rrf', label: 'RRF', tag: '1/(60+r)' },
  { id: 'semantic', label: 'Semantic', tag: '384-d cosine' },
  { id: 'bm25', label: 'BM25', tag: 'Okapi + FTS' },
];

const RESULT_COUNT_OPTIONS = Array.from({ length: 10 }, (_, i) => ({
  value: String(i + 1),
  label: `${i + 1} ${i === 0 ? 'result' : 'results'}`,
}));

const MIN_INNER_WIDTH = 368;

/**
 * Right analytics island — thesis-grade IR evaluation panel with
 * live Precision@K, MRR, NDCG@K, Mean Cosine, SVG score charts,
 * 4-algorithm comparison graph, and 1-click CSV export.
 */
export const RightSidebar = memo(function RightSidebar({
  query,
  algorithm,
  alpha,
  resultCount,
  latencyMs,
  citations,
  accuracySummary,
  judgeMode,
  judgeVerdict,
  loading,
  selectedDocIds = [],
  onToggleSelectDocId,
  width = 388,
  isDragging = false,
  onChangeAlgorithm,
  onChangeAlpha,
  onChangeResultCount,
  onHumanPickCitation,
  onOpenPaperPdf,
  onClose,
}: RightSidebarProps) {
  const { getShortcutLabel } = useShortcuts();
  const innerWidth = Math.max(width, MIN_INNER_WIDTH);
  const selectedSet = useMemo(() => new Set(selectedDocIds), [selectedDocIds]);
  const [compareReport, setCompareReport] = useState<AlgorithmComparisonReport | null>(null);
  const [compareLoading, setCompareLoading] = useState(false);

  // Auto-run 4-Algorithm Comparison (Top/Avg Score, Latency, Coverage, Jaccard Coherency Matrix)
  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setCompareReport(null);
      return;
    }
    let cancelled = false;
    setCompareLoading(true);
    apiJson<AlgorithmComparisonReport>('/api/search/compare', {
      method: 'POST',
      body: JSON.stringify({ query: trimmed, topK: Math.max(3, resultCount), alpha }),
    })
      .then((rep) => {
        if (!cancelled) setCompareReport(rep);
      })
      .catch(() => {
        if (!cancelled) setCompareReport(null);
      })
      .finally(() => {
        if (!cancelled) setCompareLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [query, resultCount, alpha]);

  // Thesis IR Metrics computed live from retrieved Top-K + multi-selected relevant set
  const metrics = useMemo(() => {
    const k = citations.length;
    if (k === 0) {
      return { precisionAtK: 0, mrr: 0, ndcgAtK: 0, meanCosine: 0, relevantCount: 0 };
    }

    const relFlags = citations.map((c) => (selectedSet.has(c.docId) ? 1 : 0));
    const relevantCount = relFlags.reduce<number>((sum, r) => sum + r, 0);

    const precisionAtK = relevantCount / k;
    const firstRelIdx = relFlags.findIndex((r) => r === 1);
    const mrr = firstRelIdx >= 0 ? 1 / (firstRelIdx + 1) : 0;

    let dcg = 0;
    for (let i = 0; i < k; i++) {
      if (relFlags[i]) dcg += 1 / Math.log2(i + 2);
    }
    let idcg = 0;
    for (let i = 0; i < relevantCount; i++) {
      idcg += 1 / Math.log2(i + 2);
    }
    const ndcgAtK = idcg > 0 ? dcg / idcg : 0;

    const targetPool =
      relevantCount > 0 ? citations.filter((c) => selectedSet.has(c.docId)) : citations;
    const meanCosine =
      targetPool.reduce((sum, c) => sum + c.vectorSimilarity, 0) / Math.max(1, targetPool.length);

    return { precisionAtK, mrr, ndcgAtK, meanCosine, relevantCount };
  }, [citations, selectedSet]);

  const handleExportCsv = () => {
    if (citations.length === 0) return;
    const header = [
      'rank',
      'doc_id',
      'paper_title',
      'selected_relevant',
      'cosine_similarity',
      'lexical_weight',
      'rrf_score',
      'hybrid_score',
      'algorithm',
      'precision_at_k',
      'mrr',
      'ndcg_at_k',
      'query',
    ].join(',');
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const rows = citations.map((c) =>
      [
        c.index,
        c.docId,
        esc(c.paperTitle),
        selectedSet.has(c.docId) ? 1 : 0,
        c.vectorSimilarity.toFixed(4),
        c.lexicalWeight.toFixed(4),
        c.rrfScore.toFixed(4),
        c.score.toFixed(4),
        algorithm,
        metrics.precisionAtK.toFixed(4),
        metrics.mrr.toFixed(4),
        metrics.ndcgAtK.toFixed(4),
        esc(query),
      ].join(',')
    );
    const csv = `${header}\n${rows.join('\n')}\n`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lumina-ir-analytics-${algorithm}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <aside
      style={{ width: `${width}px` }}
      className={`lumina-island shrink-0 h-full overflow-hidden ${
        isDragging ? '' : 'transition-[width] duration-150 ease-out'
      }`}
      aria-label="Right sidebar"
    >
      <div style={{ width: `${innerWidth}px` }} className="h-full flex flex-col">
        {/* Header */}
        <header className="px-4 h-[48px] border-b border-black/[0.06] dark:border-white/[0.07] bg-[#F7F8FB] dark:bg-[#11131A] flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0 flex items-center gap-2">
            <BarChart2 className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA] shrink-0" />
            <h2 className="font-display font-semibold text-[12.5px] text-[#111318] dark:text-[#F1F3F8] truncate">
              Retrieval Analytics
            </h2>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {latencyMs > 0 && (
              <span className="text-[10.5px] font-mono tabular-nums text-[#6B7280] dark:text-[#8E95A5]">
                {latencyMs.toFixed(1)} ms
              </span>
            )}
            {citations.length > 0 && (
              <button
                type="button"
                onClick={handleExportCsv}
                title="Export thesis metrics & scores as CSV"
                className="h-[26px] px-2 rounded-[7px] bg-white dark:bg-[#1A1E29] border border-black/[0.09] dark:border-white/[0.1] text-[10.5px] font-medium text-[#374151] dark:text-[#C5CBD8] hover:border-[#2563EB]/60 dark:hover:border-[#60A5FA]/60 hover:text-[#111318] dark:hover:text-[#F1F3F8] inline-flex items-center gap-1 cursor-pointer transition-colors"
              >
                <Download className="w-3 h-3" />
                <span>CSV</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              data-lumina-tooltip="Close Retrieval Analytics"
              data-tooltip-shortcut={getShortcutLabel('toggleRightSidebar')}
              className="w-[26px] h-[26px] rounded-[7px] inline-flex items-center justify-center text-[#6B7280] hover:text-[#111318] dark:text-[#8E95A5] dark:hover:text-[#F1F3F8] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer transition-colors"
              aria-label="Close Retrieval Analytics"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </header>

        {/* Scrollable Analytics Body: Controls + Thesis IR Metrics + SVG Graphs + Per-Result Breakdown */}
        <div className="flex-1 overflow-y-auto island-scroll divide-y divide-black/[0.06] dark:divide-white/[0.06]">
          {/* Controls: 4-Algorithm Switcher + Top-K + Alpha */}
          <div className="px-4 py-3.5 bg-[#F7F8FB] dark:bg-[#11131A] space-y-3">
            <div className="grid grid-cols-2 gap-1.5">
              {FOUR_ALGORITHMS.map((alg) => {
                const active = algorithm === alg.id;
                const accRow = accuracySummary?.rankings.find((r) => r.algorithm === alg.id);
                const isBest =
                  accuracySummary?.bestAlgorithm === alg.id && (accRow?.accuracyScore ?? 0) > 0;
                return (
                  <button
                    key={alg.id}
                    type="button"
                    onClick={() => onChangeAlgorithm(alg.id)}
                    className={`px-2.5 py-2 rounded-[10px] border text-left transition-all duration-150 cursor-pointer ${
                      active
                        ? 'bg-white dark:bg-[#1D212D] border-[#2563EB]/45 dark:border-[#60A5FA]/45 text-[#111318] dark:text-[#F1F3F8] shadow-[0_1px_3px_rgba(37,99,235,0.08)] dark:shadow-[0_1px_3px_rgba(0,0,0,0.3)]'
                        : 'bg-white/50 dark:bg-[#161923]/60 border-black/[0.06] dark:border-white/[0.07] text-[#525A69] dark:text-[#9CA3B4] hover:bg-white dark:hover:bg-[#1B1F2A] hover:border-black/[0.11] dark:hover:border-white/[0.12]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <p className="text-[12px] font-medium leading-tight truncate">{alg.label}</p>
                      {accRow && accRow.accuracyScore > 0 && (
                        <span
                          className={`text-[10px] font-mono tabular-nums shrink-0 ${
                            isBest
                              ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                              : 'text-[#6B7280] dark:text-[#8E95A5]'
                          }`}
                        >
                          {Math.round(accRow.accuracyScore * 100)}%
                        </span>
                      )}
                    </div>
                    <p className="text-[10px] font-mono opacity-65 truncate mt-0.5">{alg.tag}</p>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-2">
              <LuminaSelect
                ariaLabel="Max results shown (1-10)"
                prefix="Top"
                size="sm"
                value={String(resultCount)}
                options={RESULT_COUNT_OPTIONS}
                onChange={(val) => onChangeResultCount(Number(val))}
                className="w-32"
              />

              {algorithm === 'hybrid' && (
                <label className="flex items-center gap-2 text-[11px] font-mono tabular-nums text-[#525A69] dark:text-[#9CA3B4]">
                  <span>α={alpha.toFixed(2)}</span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={alpha}
                    onChange={(e) => onChangeAlpha(Number(e.target.value))}
                    className="w-20 accent-[#2563EB] dark:accent-[#60A5FA]"
                  />
                </label>
              )}
            </div>

            {query && (
              <p className="text-[11px] text-[#6B7280] dark:text-[#8E95A5] truncate">
                Query: <span className="font-mono text-[#111318] dark:text-[#F1F3F8]">{query}</span>
              </p>
            )}
          </div>

          {/* Thesis IR Evaluation Metrics + SVG Graphs */}
          {citations.length > 0 && !loading && (
            <div className="p-4 space-y-4">
              {/* 4-Card Live IR Metrics Strip */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-[#111318] dark:text-[#F1F3F8]">
                    Evaluation Metrics (Top-{citations.length})
                  </span>
                  <span className="font-mono text-[10px] text-[#6B7280] dark:text-[#8E95A5]">
                    {metrics.relevantCount > 0
                      ? `${metrics.relevantCount} selected relevant`
                      : 'Select results to score'}
                  </span>
                </div>

                <div className="grid grid-cols-4 gap-1.5">
                  <div className="p-2 rounded-[10px] border border-black/[0.06] dark:border-white/[0.07] bg-[#F7F8FB] dark:bg-[#11131A] text-center">
                    <p className="text-[9.5px] uppercase tracking-wider text-[#6B7280] dark:text-[#8E95A5]">
                      P@{citations.length}
                    </p>
                    <p className="text-[12.5px] font-mono font-semibold tabular-nums text-[#2563EB] dark:text-[#60A5FA] mt-0.5">
                      {metrics.precisionAtK.toFixed(2)}
                    </p>
                  </div>
                  <div className="p-2 rounded-[10px] border border-black/[0.06] dark:border-white/[0.07] bg-[#F7F8FB] dark:bg-[#11131A] text-center">
                    <p className="text-[9.5px] uppercase tracking-wider text-[#6B7280] dark:text-[#8E95A5]">
                      MRR
                    </p>
                    <p className="text-[12.5px] font-mono font-semibold tabular-nums text-indigo-600 dark:text-indigo-400 mt-0.5">
                      {metrics.mrr.toFixed(2)}
                    </p>
                  </div>
                  <div className="p-2 rounded-[10px] border border-black/[0.06] dark:border-white/[0.07] bg-[#F7F8FB] dark:bg-[#11131A] text-center">
                    <p className="text-[9.5px] uppercase tracking-wider text-[#6B7280] dark:text-[#8E95A5]">
                      NDCG
                    </p>
                    <p className="text-[12.5px] font-mono font-semibold tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5">
                      {metrics.ndcgAtK.toFixed(2)}
                    </p>
                  </div>
                  <div className="p-2 rounded-[10px] border border-black/[0.06] dark:border-white/[0.07] bg-[#F7F8FB] dark:bg-[#11131A] text-center">
                    <p className="text-[9.5px] uppercase tracking-wider text-[#6B7280] dark:text-[#8E95A5]">
                      Cosine
                    </p>
                    <p className="text-[12.5px] font-mono font-semibold tabular-nums text-amber-600 dark:text-amber-400 mt-0.5">
                      {metrics.meanCosine.toFixed(2)}
                    </p>
                  </div>
                </div>
              </div>

              {/* SVG Chart 1: Grouped Score Profile (Cosine · Lexical · RRF) across Ranks 1..K */}
              <div className="p-3.5 rounded-[12px] bg-[#F7F8FB] dark:bg-[#11131A] border border-black/[0.06] dark:border-white/[0.07] space-y-2.5">
                <div className="flex items-center justify-between text-[10.5px]">
                  <span className="font-semibold text-[#111318] dark:text-[#F1F3F8]">
                    Score Distribution (Rank 1–{citations.length})
                  </span>
                  <div className="flex items-center gap-2 font-mono text-[#6B7280] dark:text-[#8E95A5]">
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2 h-2 rounded-xs bg-emerald-500" />
                      Cos
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2 h-2 rounded-xs bg-amber-500" />
                      Lex
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2 h-2 rounded-xs bg-[#2563EB]" />
                      RRF
                    </span>
                  </div>
                </div>

                <svg
                  viewBox={`0 0 ${Math.max(280, citations.length * 36)} 112`}
                  className="w-full h-28 overflow-visible"
                  role="img"
                  aria-label="Cosine, Lexical, and RRF scores per rank"
                >
                  {/* Grid lines */}
                  {[0.25, 0.5, 0.75, 1].map((g) => {
                    const y = 88 - g * 76;
                    return (
                      <line
                        key={g}
                        x1={0}
                        x2={Math.max(280, citations.length * 36)}
                        y1={y}
                        y2={y}
                        stroke="currentColor"
                        className="text-black/[0.06] dark:text-white/[0.07]"
                        strokeDasharray="2 2"
                      />
                    );
                  })}

                  {citations.map((c, idx) => {
                    const slotW = Math.max(280, citations.length * 36) / citations.length;
                    const baseX = idx * slotW + slotW * 0.14;
                    const barW = Math.max(4, Math.min(8, (slotW * 0.72) / 3 - 1));
                    const cosH = Math.max(2, Math.min(1, c.vectorSimilarity) * 76);
                    const lexH = Math.max(2, Math.min(1, c.lexicalWeight) * 76);
                    const rrfH = Math.max(2, Math.min(1, c.rrfScore) * 76);
                    const isSelected = selectedSet.has(c.docId);

                    return (
                      <g key={`${c.docId}-${c.index}`}>
                        {isSelected && (
                          <rect
                            x={idx * slotW + 2}
                            y={6}
                            width={slotW - 4}
                            height={84}
                            rx={4}
                            className="fill-[#2563EB]/[0.09] dark:fill-[#60A5FA]/[0.14]"
                          />
                        )}
                        <rect
                          x={baseX}
                          y={88 - cosH}
                          width={barW}
                          height={cosH}
                          rx={1.5}
                          className="fill-emerald-500"
                        >
                          <title>{`[${c.index}] #${c.docId} Cosine: ${c.vectorSimilarity.toFixed(3)}`}</title>
                        </rect>
                        <rect
                          x={baseX + barW + 1.5}
                          y={88 - lexH}
                          width={barW}
                          height={lexH}
                          rx={1.5}
                          className="fill-amber-500"
                        >
                          <title>{`[${c.index}] #${c.docId} Lexical: ${c.lexicalWeight.toFixed(3)}`}</title>
                        </rect>
                        <rect
                          x={baseX + (barW + 1.5) * 2}
                          y={88 - rrfH}
                          width={barW}
                          height={rrfH}
                          rx={1.5}
                          className="fill-[#2563EB] dark:fill-[#60A5FA]"
                        >
                          <title>{`[${c.index}] #${c.docId} RRF: ${c.rrfScore.toFixed(3)}`}</title>
                        </rect>
                        <text
                          x={idx * slotW + slotW / 2}
                          y={104}
                          textAnchor="middle"
                          className={`text-[9px] font-mono ${
                            isSelected
                              ? 'fill-[#2563EB] dark:fill-[#60A5FA] font-bold'
                              : 'fill-[#6B7280] dark:fill-[#8E95A5]'
                          }`}
                        >
                          [{c.index}]
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>

              {/* Live 4-Algorithm Comparison (Table + Latency + Quality-vs-Latency + 4x4 Jaccard Coherency Matrix) */}
              {(compareReport || compareLoading || (accuracySummary && accuracySummary.rankings.length > 0)) && (
                <div className="p-3.5 rounded-[12px] bg-[#F7F8FB] dark:bg-[#11131A] border border-black/[0.06] dark:border-white/[0.07] space-y-3">
                  <div className="flex items-center justify-between text-[10.5px]">
                    <span className="font-semibold text-[#111318] dark:text-[#F1F3F8] inline-flex items-center gap-1.5">
                      <Award className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>4-Algorithm Comparison</span>
                    </span>
                    {compareLoading ? (
                      <span className="font-mono text-[#6B7280] dark:text-[#8E95A5] inline-flex items-center gap-1">
                        <RefreshCw className="w-2.5 h-2.5 animate-spin" />
                        <span>Running…</span>
                      </span>
                    ) : compareReport && compareReport.entries.length > 0 ? (
                      <span className="font-mono text-emerald-600 dark:text-emerald-400">
                        Winner:{' '}
                        {[...compareReport.entries].sort((a, b) => b.topScore - a.topScore)[0]?.label}
                      </span>
                    ) : accuracySummary ? (
                      <span className="font-mono text-emerald-600 dark:text-emerald-400">
                        Best: {accuracySummary.bestLabel}
                      </span>
                    ) : null}
                  </div>

                  {compareReport && compareReport.entries.length > 0 ? (
                    <>
                      {/* Per-Algorithm Metrics Table */}
                      <div className="overflow-x-auto">
                        <table className="w-full text-[10px] font-mono tabular-nums border-collapse">
                          <thead>
                            <tr className="text-[#6B7280] dark:text-[#8E95A5] border-b border-black/[0.06] dark:border-white/[0.08]">
                              <th className="text-left py-1 font-medium">Alg</th>
                              <th className="text-right py-1 font-medium">Top</th>
                              <th className="text-right py-1 font-medium">Avg</th>
                              <th className="text-right py-1 font-medium">Lat</th>
                              <th className="text-right py-1 font-medium">Hits</th>
                            </tr>
                          </thead>
                          <tbody>
                            {(() => {
                              const bestAlg = [...compareReport.entries].sort(
                                (a, b) => b.topScore - a.topScore
                              )[0]?.algorithm;
                              return compareReport.entries.map((entry) => {
                                const isWin = entry.algorithm === bestAlg && entry.topScore > 0;
                                return (
                                  <tr
                                    key={entry.algorithm}
                                    className={`border-b border-black/[0.04] dark:border-white/[0.05] last:border-0 ${
                                      isWin
                                        ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                                        : 'text-[#374151] dark:text-[#C5CBD8]'
                                    }`}
                                  >
                                    <td className="py-1.5 truncate max-w-[92px]">{entry.label}</td>
                                    <td className="py-1.5 text-right">{entry.topScore.toFixed(3)}</td>
                                    <td className="py-1.5 text-right">{entry.avgScore.toFixed(3)}</td>
                                    <td className="py-1.5 text-right">{entry.latencyMs.toFixed(1)}ms</td>
                                    <td className="py-1.5 text-right">{entry.resultCount}</td>
                                  </tr>
                                );
                              });
                            })()}
                          </tbody>
                        </table>
                      </div>

                      {/* Quality vs. Latency Trade-Off Scatter (Clean, No Grid) */}
                      {(() => {
                        const maxLat = Math.max(1, ...compareReport.entries.map((e) => e.latencyMs));
                        const maxAvg = Math.max(0.01, ...compareReport.entries.map((e) => e.avgScore));
                        const palette: Record<string, string> = {
                          hybrid: '#2563EB',
                          rrf: '#6366F1',
                          semantic: '#10B981',
                          bm25: '#F59E0B',
                        };
                        return (
                          <div className="space-y-1">
                            <p className="text-[10px] font-medium text-[#6B7280] dark:text-[#8E95A5]">
                              Quality vs. Latency Trade-Off
                            </p>
                            <svg
                              viewBox="0 0 300 105"
                              className="w-full h-24 overflow-visible"
                              role="img"
                              aria-label="Quality vs Latency Trade-Off"
                            >
                              <line x1="28" y1="84" x2="290" y2="84" stroke="currentColor" className="text-black/15 dark:text-white/15" />
                              <line x1="28" y1="10" x2="28" y2="84" stroke="currentColor" className="text-black/15 dark:text-white/15" />
                              {compareReport.entries.map((e) => {
                                const cx = 36 + (e.latencyMs / maxLat) * 238;
                                const cy = 78 - (e.avgScore / maxAvg) * 62;
                                const fill = palette[e.algorithm] ?? '#2563EB';
                                return (
                                  <g key={e.algorithm}>
                                    <circle cx={cx} cy={cy} r={5.5} fill={fill} opacity={0.9}>
                                      <title>{`${e.label}: avg=${e.avgScore.toFixed(3)}, latency=${e.latencyMs.toFixed(1)}ms`}</title>
                                    </circle>
                                    <text
                                      x={cx}
                                      y={Math.max(11, cy - 8)}
                                      textAnchor="middle"
                                      className="text-[8.5px] font-mono fill-[#374151] dark:fill-[#C5CBD8]"
                                    >
                                      {e.label.split(' ')[0]}
                                    </text>
                                  </g>
                                );
                              })}
                              <text x="160" y="99" textAnchor="middle" className="text-[8px] font-mono fill-[#6B7280] dark:fill-[#8E95A5]">
                                Latency (ms) →
                              </text>
                              <text x="8" y="48" textAnchor="middle" transform="rotate(-90 8 48)" className="text-[8px] font-mono fill-[#6B7280] dark:fill-[#8E95A5]">
                                Score
                              </text>
                            </svg>
                          </div>
                        );
                      })()}

                      {/* 4x4 Algorithm Coherency Matrix (Jaccard Overlap) */}
                      {compareReport.jaccardMatrix && Object.keys(compareReport.jaccardMatrix).length > 0 && (
                        <div className="space-y-1">
                          <p className="text-[10px] font-medium text-[#6B7280] dark:text-[#8E95A5]">
                            Algorithm Coherency Matrix (Jaccard Overlap)
                          </p>
                          <table className="w-full text-[9.5px] font-mono tabular-nums text-center border-collapse">
                            <thead>
                              <tr className="text-[#6B7280] dark:text-[#8E95A5]">
                                <th className="py-0.5" />
                                {compareReport.entries.map((e) => (
                                  <th key={e.algorithm} className="py-0.5 font-medium uppercase">
                                    {e.algorithm.slice(0, 3)}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {compareReport.entries.map((r1) => (
                                <tr key={r1.algorithm}>
                                  <th className="text-left pr-1 py-0.5 font-medium uppercase text-[#6B7280] dark:text-[#8E95A5]">
                                    {r1.algorithm.slice(0, 3)}
                                  </th>
                                  {compareReport.entries.map((r2) => {
                                    const val = compareReport.jaccardMatrix[r1.algorithm]?.[r2.algorithm] ?? 0;
                                    const alphaBg = Math.max(0.06, Math.min(0.42, val * 0.42));
                                    return (
                                      <td
                                        key={r2.algorithm}
                                        className="py-1 rounded-[4px] text-[#111318] dark:text-[#F1F3F8]"
                                        style={{ backgroundColor: `rgba(37, 99, 235, ${alphaBg.toFixed(2)})` }}
                                      >
                                        {val.toFixed(2)}
                                      </td>
                                    );
                                  })}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </>
                  ) : accuracySummary && accuracySummary.rankings.length > 0 ? (
                    <div className="space-y-2">
                      {accuracySummary.rankings.map((row) => {
                        const pct = Math.min(100, Math.round(row.accuracyScore * 100));
                        const isBest = row.algorithm === accuracySummary.bestAlgorithm && pct > 0;
                        return (
                          <div key={row.algorithm} className="space-y-1">
                            <div className="flex items-center justify-between text-[10.5px] font-mono">
                              <span className="text-[#374151] dark:text-[#C5CBD8]">{row.label}</span>
                              <span
                                className={
                                  isBest
                                    ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                                    : 'text-[#6B7280] dark:text-[#8E95A5]'
                                }
                              >
                                {pct}%
                              </span>
                            </div>
                            <div className="h-1.5 w-full rounded-full bg-black/[0.06] dark:bg-white/[0.07] overflow-hidden">
                              <div
                                className={`h-full rounded-full ${
                                  isBest
                                    ? 'bg-emerald-500'
                                    : 'bg-[#2563EB]/75 dark:bg-[#60A5FA]/75'
                                }`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              )}
            </div>
          )}

          {/* Per-Result Score Matrix (Synced Checkboxes) */}
          {loading ? (
            <div className="p-8 flex items-center justify-center gap-2 text-[12px] text-[#6B7280] dark:text-[#8E95A5]">
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              <span>Re-ranking local PostgreSQL corpus…</span>
            </div>
          ) : citations.length === 0 ? (
            <div className="p-8 text-center space-y-1.5">
              <p className="text-[12.5px] font-medium text-[#111318] dark:text-[#F1F3F8]">
                No retrieved results yet
              </p>
              <p className="text-[11.5px] text-[#6B7280] dark:text-[#8E95A5] leading-relaxed">
                Run a search in Chat, select relevant results (e.g. [1], [2], [3]), and click{' '}
                <strong>Analyze</strong> to inspect Precision@K, MRR, NDCG, Cosine graphs, and CSV export.
              </p>
            </div>
          ) : (
            <div className="p-3.5 space-y-2.5">
              {citations.map((c) => {
                const rrfPct = Math.min(100, Math.round(c.rrfScore * 100));
                const lexPct = Math.min(100, Math.round(c.lexicalWeight * 100));
                const vecPct = Math.min(100, Math.round(c.vectorSimilarity * 100));
                const isSelected = selectedSet.has(c.docId);
                const isJudgeWinner = judgeVerdict?.winnerDocId === c.docId;

                return (
                  <div
                    key={`${c.docId}-${c.index}`}
                    className={`p-3 rounded-[12px] border space-y-2.5 transition-colors ${
                      isSelected
                        ? 'bg-[#2563EB]/[0.045] dark:bg-[#3B82F6]/[0.09] border-[#2563EB]/30 dark:border-[#60A5FA]/35'
                        : 'bg-[#FAFBFD] dark:bg-[#141720] border-black/[0.06] dark:border-white/[0.06]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex items-start gap-2">
                        {onToggleSelectDocId && (
                          <button
                            type="button"
                            onClick={() => onToggleSelectDocId(c.docId)}
                            aria-label={`Mark #${c.docId} relevant`}
                            className={`mt-0.5 w-4 h-4 rounded-[5px] border flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                              isSelected
                                ? 'bg-[#2563EB] border-[#2563EB] text-white'
                                : 'bg-white dark:bg-[#1A1E29] border-black/[0.18] dark:border-white/[0.2] hover:border-[#2563EB]'
                            }`}
                          >
                            {isSelected && <Check className="w-3 h-3" strokeWidth={2.5} />}
                          </button>
                        )}
                        <div className="min-w-0">
                          <p className="text-[12px] font-semibold text-[#111318] dark:text-[#F1F3F8] leading-snug line-clamp-2">
                            <span className="font-mono text-[#2563EB] dark:text-[#60A5FA] mr-1">
                              [{c.index}] #{c.docId}
                            </span>
                            {c.paperTitle}
                          </p>
                          <p className="text-[10.5px] font-mono tabular-nums text-[#6B7280] dark:text-[#8E95A5] mt-0.5">
                            {c.pageNumber ? `p.${c.pageNumber}` : 'chunk'}
                            {c.rankDense ? ` · sem #${c.rankDense}` : ''}
                            {c.rankLexical ? ` · lex #${c.rankLexical}` : ''}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {judgeMode === 'human' && onHumanPickCitation && (
                          <button
                            type="button"
                            onClick={() => onHumanPickCitation(c)}
                            className={`h-[24px] px-2 rounded-[7px] text-[10.5px] font-medium border transition-colors inline-flex items-center gap-1 cursor-pointer ${
                              isJudgeWinner
                                ? 'bg-emerald-600 text-white border-emerald-600'
                                : 'bg-white dark:bg-[#1B1F2A] border-black/[0.09] dark:border-white/[0.1] text-[#374151] dark:text-[#C5CBD8] hover:border-[#2563EB]'
                            }`}
                          >
                            <Check className="w-2.5 h-2.5" />
                            <span>{isJudgeWinner ? 'Closest' : 'Pick'}</span>
                          </button>
                        )}

                        {c.arxivId && !c.arxivId.startsWith('local-') && (
                          <button
                            type="button"
                            onClick={() => onOpenPaperPdf(c.arxivId!)}
                            className="h-[24px] px-2 rounded-[7px] bg-white dark:bg-[#1B1F2A] border border-black/[0.09] dark:border-white/[0.1] text-[10.5px] font-medium text-[#374151] dark:text-[#C5CBD8] hover:border-[#2563EB] inline-flex items-center gap-1 cursor-pointer transition-colors"
                          >
                            <FileText className="w-2.5 h-2.5" />
                            <span>PDF</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {isJudgeWinner && judgeVerdict && (
                      <p className="text-[11px] font-medium text-[#2563EB] dark:text-[#60A5FA] flex items-center gap-1.5">
                        {judgeVerdict.judgeType === 'ai' ? (
                          <Bot className="w-3 h-3" />
                        ) : (
                          <User className="w-3 h-3" />
                        )}
                        <span>
                          {judgeVerdict.judgeType === 'ai' ? 'AI Judge' : 'Human Judge'} closest match
                        </span>
                      </p>
                    )}

                    {/* 3-Column Score Matrix */}
                    <div className="grid grid-cols-3 gap-1.5">
                      <div className="p-2 rounded-[9px] bg-white dark:bg-[#11131A] border border-black/[0.05] dark:border-white/[0.06]">
                        <p className="text-[10px] text-[#6B7280] dark:text-[#8E95A5]">Cosine</p>
                        <p className="text-[12px] font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5">
                          {c.vectorSimilarity.toFixed(3)}
                        </p>
                        <div className="h-1 w-full bg-black/[0.07] dark:bg-white/[0.08] rounded-full mt-1.5 overflow-hidden">
                          <div className="h-full rounded-full bg-emerald-600 dark:bg-emerald-400" style={{ width: `${vecPct}%` }} />
                        </div>
                      </div>

                      <div className="p-2 rounded-[9px] bg-white dark:bg-[#11131A] border border-black/[0.05] dark:border-white/[0.06]">
                        <p className="text-[10px] text-[#6B7280] dark:text-[#8E95A5]">Lexical</p>
                        <p className="text-[12px] font-mono font-semibold tabular-nums text-amber-700 dark:text-amber-400 mt-0.5">
                          {c.lexicalWeight.toFixed(3)}
                        </p>
                        <div className="h-1 w-full bg-black/[0.07] dark:bg-white/[0.08] rounded-full mt-1.5 overflow-hidden">
                          <div className="h-full rounded-full bg-amber-600 dark:bg-amber-400" style={{ width: `${lexPct}%` }} />
                        </div>
                      </div>

                      <div className="p-2 rounded-[9px] bg-white dark:bg-[#11131A] border border-black/[0.05] dark:border-white/[0.06]">
                        <p className="text-[10px] text-[#6B7280] dark:text-[#8E95A5]">RRF</p>
                        <p className="text-[12px] font-mono font-semibold tabular-nums text-[#2563EB] dark:text-[#60A5FA] mt-0.5">
                          {c.rrfScore.toFixed(3)}
                        </p>
                        <div className="h-1 w-full bg-black/[0.07] dark:bg-white/[0.08] rounded-full mt-1.5 overflow-hidden">
                          <div className="h-full rounded-full bg-[#2563EB] dark:bg-[#60A5FA]" style={{ width: `${rrfPct}%` }} />
                        </div>
                      </div>
                    </div>

                    <p className="text-[11.5px] text-[#525A69] dark:text-[#9CA3B4] leading-relaxed line-clamp-3 text-justify">
                      “{c.snippet}”
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
});
