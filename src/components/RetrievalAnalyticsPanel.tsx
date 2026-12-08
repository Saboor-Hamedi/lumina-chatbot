import React from 'react';
import { Award, BarChart2, Bot, Check, FileText, RefreshCw, User, X } from 'lucide-react';
import { LuminaSelect } from './LuminaSelect';
import type {
  AlgorithmAccuracySummary,
  ChatCitation,
  JudgeMode,
  JudgeVerdict,
  SearchAlgorithm,
} from '../types/lumina';

interface RetrievalAnalyticsPanelProps {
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
  onChangeAlgorithm: (alg: SearchAlgorithm) => void;
  onChangeAlpha: (alpha: number) => void;
  onChangeResultCount: (count: number) => void;
  onHumanPickCitation?: (citation: ChatCitation) => void;
  onOpenPaperPdf: (arxivId: string) => void;
  onClose: () => void;
}

const FOUR_ALGORITHMS: { id: SearchAlgorithm; label: string; tag: string }[] = [
  { id: 'hybrid', label: 'Weighted Hybrid', tag: 'α·Lex + (1-α)·Vec' },
  { id: 'rrf', label: 'RRF Fusion', tag: '1/(60+r)' },
  { id: 'semantic', label: 'Dense Vector', tag: '384-d cosine' },
  { id: 'bm25', label: 'BM25 Lexical', tag: 'Okapi + FTS' },
];

const RESULT_COUNT_OPTIONS = Array.from({ length: 10 }, (_, i) => ({
  value: String(i + 1),
  label: `${i + 1} ${i === 0 ? 'result' : 'results'}`,
}));

export function RetrievalAnalyticsPanel({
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
  onChangeAlgorithm,
  onChangeAlpha,
  onChangeResultCount,
  onHumanPickCitation,
  onOpenPaperPdf,
  onClose,
}: RetrievalAnalyticsPanelProps) {
  return (
    <aside className="w-[372px] shrink-0 h-full flex flex-col island-panel overflow-hidden">
      {/* Calm Header */}
      <header className="px-4 py-3 border-b border-black/[0.05] dark:border-white/[0.06] flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0 flex items-center gap-2">
          <BarChart2 className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA] shrink-0" />
          <h2 className="font-display font-semibold text-xs text-[#181B20] dark:text-[#ECEFF4] truncate">
            Retrieval Analytics
          </h2>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {latencyMs > 0 && (
            <span className="text-[11px] font-mono tabular-nums text-[#6B7280] dark:text-[#8E95A5]">
              {latencyMs.toFixed(1)} ms
            </span>
          )}
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-[5px] text-[#6B7280] hover:text-[#181B20] dark:text-[#8E95A5] dark:hover:text-[#ECEFF4] hover:bg-black/[0.04] dark:hover:bg-white/[0.05] cursor-pointer"
            aria-label="Close Retrieval Analytics"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {/* 4-Algorithm Switcher + Top-K (1–10) + Accuracy Winner */}
      <div className="px-4 py-3 border-b border-black/[0.05] dark:border-white/[0.06] bg-[#F8F9FB] dark:bg-[#16181D] space-y-3 shrink-0">
        <div className="grid grid-cols-2 gap-1.5">
          {FOUR_ALGORITHMS.map((alg) => {
            const active = algorithm === alg.id;
            const accRow = accuracySummary?.rankings.find((r) => r.algorithm === alg.id);
            const isBest = accuracySummary?.bestAlgorithm === alg.id && (accRow?.accuracyScore ?? 0) > 0;
            return (
              <button
                key={alg.id}
                type="button"
                onClick={() => onChangeAlgorithm(alg.id)}
                className={`px-2.5 py-2 rounded-[5px] border text-left transition-colors cursor-pointer ${
                  active
                    ? 'bg-white dark:bg-[#22252D] border-[#2563EB]/60 dark:border-[#60A5FA]/60 text-[#181B20] dark:text-[#ECEFF4]'
                    : 'bg-transparent border-black/[0.07] dark:border-white/[0.07] text-[#525A69] dark:text-[#9CA3B4] hover:bg-white/60 dark:hover:bg-[#1E2128]'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <p className="text-xs font-medium leading-tight whitespace-nowrap truncate">
                    {alg.label}
                  </p>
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
                <p className="text-[10px] font-mono opacity-70 mt-0.5 truncate">{alg.tag}</p>
              </button>
            );
          })}
        </div>

        {/* Accuracy Winner Summary */}
        {accuracySummary && accuracySummary.rankings[0]?.resultCount > 0 && (
          <div className="px-2.5 py-2 rounded-[5px] bg-white dark:bg-[#1D2027] border border-black/[0.06] dark:border-white/[0.06] flex items-start gap-2">
            <Award className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div className="min-w-0 text-[11px] leading-snug">
              <p className="font-medium text-[#181B20] dark:text-[#ECEFF4]">
                Most accurate: {accuracySummary.bestLabel}
              </p>
              <p className="text-[#6B7280] dark:text-[#8E95A5] mt-0.5">{accuracySummary.reason}</p>
            </div>
          </div>
        )}

        <div className="flex items-center justify-between gap-2">
          <LuminaSelect
            ariaLabel="Max results shown (1-10)"
            prefix="Show"
            size="sm"
            value={String(resultCount)}
            options={RESULT_COUNT_OPTIONS}
            onChange={(val) => onChangeResultCount(Number(val))}
            className="w-36"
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
            Query: <span className="font-mono text-[#181B20] dark:text-[#ECEFF4]">{query}</span>
          </p>
        )}
      </div>

      {/* Side-by-Side Decomposed Scores per Result */}
      <div className="flex-1 overflow-y-auto island-scroll divide-y divide-black/[0.05] dark:divide-white/[0.06]">
        {loading ? (
          <div className="p-6 flex items-center justify-center gap-2 text-xs text-[#6B7280] dark:text-[#8E95A5]">
            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            <span>Re-ranking local PostgreSQL corpus…</span>
          </div>
        ) : citations.length === 0 ? (
          <div className="p-6 text-center space-y-1.5">
            <p className="text-xs font-medium text-[#181B20] dark:text-[#ECEFF4]">
              No retrieved results yet
            </p>
            <p className="text-[11px] text-[#6B7280] dark:text-[#8E95A5] leading-relaxed">
              Ask a question like “what is rag” to compare 1–10 ranked results, side-by-side RRF,
              lexical, and vector scores, and AI or Human Judge verdicts.
            </p>
          </div>
        ) : (
          citations.map((c) => {
            const rrfPct = Math.min(100, Math.round(c.rrfScore * 100));
            const lexPct = Math.min(100, Math.round(c.lexicalWeight * 100));
            const vecPct = Math.min(100, Math.round(c.vectorSimilarity * 100));
            const isJudgeWinner = judgeVerdict?.winnerDocId === c.docId;

            return (
              <div
                key={`${c.docId}-${c.index}`}
                className={`p-3.5 space-y-2.5 transition-colors ${
                  isJudgeWinner ? 'bg-[#2563EB]/[0.04] dark:bg-[#3B82F6]/[0.08]' : ''
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#181B20] dark:text-[#ECEFF4] leading-snug line-clamp-2">
                      <span className="font-mono text-[#2563EB] dark:text-[#60A5FA] mr-1">
                        #{c.docId}
                      </span>
                      {c.paperTitle}
                    </p>
                    <p className="text-[10px] font-mono tabular-nums text-[#6B7280] dark:text-[#8E95A5] mt-0.5">
                      rank [{c.index}]
                      {c.pageNumber ? ` · p.${c.pageNumber}` : ''}
                      {c.rankDense ? ` · vec #${c.rankDense}` : ''}
                      {c.rankLexical ? ` · lex #${c.rankLexical}` : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {judgeMode === 'human' && onHumanPickCitation && (
                      <button
                        type="button"
                        onClick={() => onHumanPickCitation(c)}
                        className={`px-2 py-1 rounded-[5px] text-[10px] font-medium border transition-colors inline-flex items-center gap-1 cursor-pointer ${
                          isJudgeWinner
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'border-black/[0.09] dark:border-white/[0.1] text-[#374151] dark:text-[#C5CBD8] hover:border-[#2563EB]'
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
                        className="px-2 py-1 rounded-[5px] border border-black/[0.08] dark:border-white/[0.09] text-[10px] font-medium text-[#374151] dark:text-[#C5CBD8] hover:border-[#2563EB] inline-flex items-center gap-1 cursor-pointer"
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

                {/* Side-by-Side 3-Column Score Matrix */}
                <div className="grid grid-cols-3 gap-1.5">
                  <div className="p-2 rounded-[5px] bg-[#F6F7FA] dark:bg-[#15171C]">
                    <p className="text-[10px] text-[#6B7280] dark:text-[#8E95A5]">RRF Score</p>
                    <p className="text-xs font-mono font-semibold tabular-nums text-[#2563EB] dark:text-[#60A5FA] mt-0.5">
                      {c.rrfScore.toFixed(3)}
                    </p>
                    <div className="h-1 w-full bg-black/[0.07] dark:bg-white/[0.08] rounded-[5px] mt-1.5 overflow-hidden">
                      <div className="h-full bg-[#2563EB] dark:bg-[#60A5FA]" style={{ width: `${rrfPct}%` }} />
                    </div>
                  </div>

                  <div className="p-2 rounded-[5px] bg-[#F6F7FA] dark:bg-[#15171C]">
                    <p className="text-[10px] text-[#6B7280] dark:text-[#8E95A5]">Lexical Wt</p>
                    <p className="text-xs font-mono font-semibold tabular-nums text-amber-700 dark:text-amber-400 mt-0.5">
                      {c.lexicalWeight.toFixed(3)}
                    </p>
                    <div className="h-1 w-full bg-black/[0.07] dark:bg-white/[0.08] rounded-[5px] mt-1.5 overflow-hidden">
                      <div className="h-full bg-amber-600 dark:bg-amber-400" style={{ width: `${lexPct}%` }} />
                    </div>
                  </div>

                  <div className="p-2 rounded-[5px] bg-[#F6F7FA] dark:bg-[#15171C]">
                    <p className="text-[10px] text-[#6B7280] dark:text-[#8E95A5]">Vector Sim</p>
                    <p className="text-xs font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5">
                      {c.vectorSimilarity.toFixed(3)}
                    </p>
                    <div className="h-1 w-full bg-black/[0.07] dark:bg-white/[0.08] rounded-[5px] mt-1.5 overflow-hidden">
                      <div className="h-full bg-emerald-600 dark:bg-emerald-400" style={{ width: `${vecPct}%` }} />
                    </div>
                  </div>
                </div>

                <p className="text-[11px] text-[#525A69] dark:text-[#9CA3B4] leading-relaxed line-clamp-3">
                  “{c.snippet}”
                </p>

                {c.matchedTerms && c.matchedTerms.length > 0 && (
                  <p className="text-[10px] font-mono text-[#6B7280] dark:text-[#8E95A5] truncate">
                    Terms: {c.matchedTerms.join(' · ')}
                  </p>
                )}
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}
