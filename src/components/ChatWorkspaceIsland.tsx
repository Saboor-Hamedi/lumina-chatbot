import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  Award,
  BarChart2,
  Bot,
  Check,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  Settings,
  Square,
  User,
} from 'lucide-react';
import { apiJson } from '../lib/apiClient';
import { LuminaSelect } from './LuminaSelect';
import { RetrievalAnalyticsPanel } from './RetrievalAnalyticsPanel';
import { RichMarkdown } from './RichMarkdown';
import type {
  AIProviderId,
  AlgorithmAccuracySummary,
  ChatCitation,
  ChatMessageRecord,
  ChatSessionRecord,
  JudgeMode,
  JudgeVerdict,
  SearchAlgorithm,
} from '../types/lumina';

interface ChatWorkspaceIslandProps {
  session: ChatSessionRecord | null;
  messages: ChatMessageRecord[];
  streamingText: string;
  streamingCitations: ChatCitation[];
  streamingAccuracy: AlgorithmAccuracySummary | null;
  streamingJudgeVerdict: JudgeVerdict | null;
  isStreaming: boolean;
  selectedProvider: AIProviderId;
  selectedModel: string;
  searchAlgorithm: SearchAlgorithm;
  alpha: number;
  useRag: boolean;
  resultCount: number;
  judgeMode: JudgeMode;
  onChangeAlgorithm: (alg: SearchAlgorithm) => void;
  onChangeAlpha: (alpha: number) => void;
  onChangeResultCount: (count: number) => void;
  onChangeJudgeMode: (mode: JudgeMode) => void;
  onSaveMessageJudge: (messageId: number, verdict: JudgeVerdict) => Promise<void>;
  onOpenSettings: () => void;
  onSendPrompt: (prompt: string) => void;
  onStopStreaming: () => void;
  onOpenCitationPaper: (arxivId: string) => void;
}

const FOUR_ALGORITHMS: { id: SearchAlgorithm; short: string; label: string }[] = [
  { id: 'hybrid', short: 'Weighted Hybrid', label: 'Weighted Hybrid (α·Lexical + (1-α)·Dense)' },
  { id: 'rrf', short: 'RRF', label: 'Reciprocal Rank Fusion (k=60)' },
  { id: 'semantic', short: 'Dense Vector', label: 'Dense Vector (384-d cosine)' },
  { id: 'bm25', short: 'BM25 Lexical', label: 'BM25 Okapi + PG FTS' },
];

const RESULT_COUNT_OPTIONS = Array.from({ length: 10 }, (_, i) => ({
  value: String(i + 1),
  label: `${i + 1} ${i === 0 ? 'result' : 'results'}`,
}));

const STARTER_PROMPTS = [
  'What is RAG and how does it combine parametric and non-parametric memory?',
  'Draw a Mermaid architecture diagram comparing Reciprocal Rank Fusion (RRF) and Weighted Hybrid Search over pgvector and BM25.',
  'How do HNSW proximity graphs scale approximate nearest neighbor retrieval in local PostgreSQL?',
];

export function ChatWorkspaceIsland({
  session,
  messages,
  streamingText,
  streamingCitations,
  streamingAccuracy,
  streamingJudgeVerdict,
  isStreaming,
  selectedProvider,
  selectedModel,
  searchAlgorithm,
  alpha,
  useRag,
  resultCount,
  judgeMode,
  onChangeAlgorithm,
  onChangeAlpha,
  onChangeResultCount,
  onChangeJudgeMode,
  onSaveMessageJudge,
  onOpenSettings,
  onSendPrompt,
  onStopStreaming,
  onOpenCitationPaper,
}: ChatWorkspaceIslandProps) {
  const [input, setInput] = useState('');
  const [showAnalytics, setShowAnalytics] = useState(false);
  const [analyticsQuery, setAnalyticsQuery] = useState('');
  const [analyticsCitations, setAnalyticsCitations] = useState<ChatCitation[]>([]);
  const [analyticsAccuracy, setAnalyticsAccuracy] = useState<AlgorithmAccuracySummary | null>(null);
  const [analyticsJudgeVerdict, setAnalyticsJudgeVerdict] = useState<JudgeVerdict | null>(null);
  const [analyticsLatency, setAnalyticsLatency] = useState(0);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);

  const [collapsedResults, setCollapsedResults] = useState<Record<number, boolean>>({});
  const [judgingMsgId, setJudgingMsgId] = useState<number | null>(null);
  const [humanNotes, setHumanNotes] = useState<Record<number, string>>({});

  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (streamingCitations.length > 0) {
      setAnalyticsCitations(streamingCitations);
      setAnalyticsAccuracy(streamingAccuracy);
      setAnalyticsJudgeVerdict(streamingJudgeVerdict);
      const lastUser = [...messages].reverse().find((m) => m.role === 'user');
      if (lastUser) setAnalyticsQuery(lastUser.content);
      return;
    }
    const lastAssistantWithCits = [...messages]
      .reverse()
      .find((m) => m.role === 'assistant' && m.citations.length > 0);
    if (lastAssistantWithCits) {
      setAnalyticsCitations(lastAssistantWithCits.citations);
      setAnalyticsAccuracy(lastAssistantWithCits.accuracySummary ?? null);
      setAnalyticsJudgeVerdict(lastAssistantWithCits.judgeVerdict ?? null);
      setAnalyticsLatency(lastAssistantWithCits.latencyMs || 0);
      const idx = messages.findIndex((m) => m.id === lastAssistantWithCits.id);
      const precedingUser = idx > 0 ? messages[idx - 1] : null;
      if (precedingUser?.role === 'user') {
        setAnalyticsQuery(precedingUser.content);
      }
    } else if (messages.length === 0) {
      setAnalyticsCitations([]);
      setAnalyticsAccuracy(null);
      setAnalyticsJudgeVerdict(null);
      setAnalyticsQuery('');
      setAnalyticsLatency(0);
    }
  }, [messages, streamingCitations, streamingAccuracy, streamingJudgeVerdict]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, streamingText]);

  const runLiveReRetrieval = async (
    nextAlg: SearchAlgorithm,
    nextAlpha: number,
    nextCount: number
  ) => {
    const targetQuery =
      analyticsQuery.trim() ||
      [...messages].reverse().find((m) => m.role === 'user')?.content?.trim() ||
      '';
    if (!targetQuery) return;
    setAnalyticsLoading(true);
    try {
      const resp = await apiJson<{
        citations: ChatCitation[];
        latencyMs: number;
        accuracySummary?: AlgorithmAccuracySummary | null;
      }>('/api/chat/retrieve', {
        method: 'POST',
        body: JSON.stringify({
          query: targetQuery,
          algorithm: nextAlg,
          alpha: nextAlpha,
          topK: nextCount,
        }),
      });
      setAnalyticsQuery(targetQuery);
      setAnalyticsCitations(resp.citations);
      setAnalyticsAccuracy(resp.accuracySummary ?? null);
      setAnalyticsLatency(resp.latencyMs);
    } catch {
      // Keep previous analytics on transient error
    } finally {
      setAnalyticsLoading(false);
    }
  };

  const handleAlgorithmSwitch = (nextAlg: SearchAlgorithm) => {
    onChangeAlgorithm(nextAlg);
    void runLiveReRetrieval(nextAlg, alpha, resultCount);
  };

  const handleAlphaSwitch = (nextAlpha: number) => {
    onChangeAlpha(nextAlpha);
    if (searchAlgorithm === 'hybrid') {
      void runLiveReRetrieval('hybrid', nextAlpha, resultCount);
    }
  };

  const handleResultCountSwitch = (nextCount: number) => {
    const clamped = Math.min(10, Math.max(1, nextCount));
    onChangeResultCount(clamped);
    void runLiveReRetrieval(searchAlgorithm, alpha, clamped);
  };

  const handleRunAiJudgeOnMessage = async (msg: ChatMessageRecord, promptText: string) => {
    if (!promptText || msg.citations.length === 0) return;
    setJudgingMsgId(msg.id);
    try {
      const resp = await apiJson<{ verdict: JudgeVerdict | null }>('/api/chat/judge', {
        method: 'POST',
        body: JSON.stringify({
          query: promptText,
          citations: msg.citations.slice(0, resultCount),
          accuracySummary: msg.accuracySummary ?? null,
        }),
      });
      if (resp.verdict) {
        await onSaveMessageJudge(msg.id, resp.verdict);
        setAnalyticsJudgeVerdict(resp.verdict);
      }
    } catch {
      // Handled quietly
    } finally {
      setJudgingMsgId(null);
    }
  };

  const handleHumanPickResult = async (
    msg: ChatMessageRecord,
    citation: ChatCitation,
    customReason?: string
  ) => {
    const bestAlg: SearchAlgorithm =
      citation.rrfScore >= citation.vectorSimilarity && citation.rrfScore >= citation.lexicalWeight
        ? 'rrf'
        : citation.vectorSimilarity >= citation.lexicalWeight
          ? 'semantic'
          : 'bm25';

    const verdict: JudgeVerdict = {
      judgeType: 'human',
      winnerDocId: citation.docId,
      winnerIndex: citation.index,
      paperTitle: citation.paperTitle,
      quotedResult: citation.snippet.replace(/^["“]+|["”]+$/g, '').trim().slice(0, 340),
      rationale:
        customReason?.trim() ||
        `Human evaluator selected ID #${citation.docId} as the closest answer (RRF ${citation.rrfScore.toFixed(3)}, Vector ${citation.vectorSimilarity.toFixed(3)}, Lexical ${citation.lexicalWeight.toFixed(3)}).`,
      bestAlgorithmForWinner: msg.accuracySummary?.bestAlgorithm ?? bestAlg,
      judgedAt: new Date().toISOString(),
    };
    await onSaveMessageJudge(msg.id, verdict);
    setAnalyticsJudgeVerdict(verdict);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isStreaming) return;
    setInput('');
    setAnalyticsQuery(trimmed);
    onSendPrompt(trimmed);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit(e);
    }
  };

  const inspectMessageCitations = (msg: ChatMessageRecord, precedingPrompt: string) => {
    setAnalyticsCitations(msg.citations);
    setAnalyticsAccuracy(msg.accuracySummary ?? null);
    setAnalyticsJudgeVerdict(msg.judgeVerdict ?? null);
    setAnalyticsQuery(precedingPrompt);
    setAnalyticsLatency(msg.latencyMs);
    setShowAnalytics(true);
  };

  const renderRetrievedResultsBlock = (opts: {
    msg?: ChatMessageRecord;
    promptText: string;
    citations: ChatCitation[];
    accuracySummary: AlgorithmAccuracySummary | null;
    judgeVerdict: JudgeVerdict | null;
    isLiveStream?: boolean;
  }) => {
    if (opts.citations.length === 0) return null;
    const msgKey = opts.msg?.id ?? -1;
    const isCollapsed = Boolean(collapsedResults[msgKey]);
    const visibleCitations = opts.citations.slice(0, resultCount);

    return (
      <div className="mt-4 rounded-[5px] border border-black/[0.07] dark:border-white/[0.07] bg-[#F8F9FB] dark:bg-[#15171C] overflow-hidden">
        {/* Header Bar: Result Count + Most Accurate Algorithm */}
        <div className="px-3.5 py-2.5 border-b border-black/[0.06] dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() =>
                setCollapsedResults((prev) => ({ ...prev, [msgKey]: !prev[msgKey] }))
              }
              className="font-medium text-[#181B20] dark:text-[#ECEFF4] inline-flex items-center gap-1.5 cursor-pointer"
            >
              {isCollapsed ? (
                <ChevronDown className="w-3.5 h-3.5 text-[#6B7280]" />
              ) : (
                <ChevronUp className="w-3.5 h-3.5 text-[#6B7280]" />
              )}
              <span>
                Retrieved Results ({visibleCitations.length}/{resultCount} max)
              </span>
            </button>

            {opts.accuracySummary && opts.accuracySummary.rankings[0]?.resultCount > 0 && (
              <>
                <span className="text-[#9CA3AF]">·</span>
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                  <Award className="w-3 h-3 shrink-0" />
                  <span>
                    Most accurate: {opts.accuracySummary.bestLabel} (
                    {Math.round((opts.accuracySummary.rankings[0]?.accuracyScore ?? 0) * 100)}%)
                  </span>
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-2">
            {opts.msg && judgeMode === 'ai' && (
              <button
                type="button"
                disabled={judgingMsgId === opts.msg.id}
                onClick={() => void handleRunAiJudgeOnMessage(opts.msg!, opts.promptText)}
                className="text-[11px] font-medium text-[#2563EB] dark:text-[#60A5FA] hover:underline inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
              >
                {judgingMsgId === opts.msg.id ? (
                  <RefreshCw className="w-3 h-3 animate-spin" />
                ) : (
                  <Bot className="w-3 h-3" />
                )}
                <span>{opts.judgeVerdict?.judgeType === 'ai' ? 'Re-judge with AI' : 'Run AI Judge'}</span>
              </button>
            )}

            {opts.msg && (
              <button
                type="button"
                onClick={() => inspectMessageCitations(opts.msg!, opts.promptText)}
                className="text-[11px] text-[#525A69] dark:text-[#9CA3B4] hover:text-[#181B20] dark:hover:text-[#ECEFF4] inline-flex items-center gap-1 cursor-pointer"
              >
                <BarChart2 className="w-3 h-3" />
                <span>Analytics</span>
              </button>
            )}
          </div>
        </div>

        {!isCollapsed && (
          <>
            {/* Compact 4-Algorithm Accuracy Comparison Strip */}
            {opts.accuracySummary && opts.accuracySummary.rankings.length > 0 && (
              <div className="px-3.5 py-2 border-b border-black/[0.05] dark:border-white/[0.05] bg-white/60 dark:bg-[#191C22]/60 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono tabular-nums">
                {opts.accuracySummary.rankings.map((row) => {
                  const isWinner = row.algorithm === opts.accuracySummary?.bestAlgorithm && row.accuracyScore > 0;
                  return (
                    <span
                      key={row.algorithm}
                      className={
                        isWinner
                          ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                          : 'text-[#6B7280] dark:text-[#8E95A5]'
                      }
                    >
                      {row.label}: {Math.round(row.accuracyScore * 100)}%
                      {row.topDocId ? ` (#${row.topDocId})` : ''}
                    </span>
                  );
                })}
              </div>
            )}

            {/* Retrieved Passages List (1..10) */}
            <div className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
              {visibleCitations.map((c) => {
                const isWinner = opts.judgeVerdict?.winnerDocId === c.docId;
                return (
                  <div
                    key={`${c.docId}-${c.index}`}
                    className={`px-3.5 py-2.5 space-y-1.5 ${
                      isWinner ? 'bg-[#2563EB]/[0.045] dark:bg-[#3B82F6]/[0.09]' : ''
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0 flex items-center gap-2 text-xs">
                        <span className="font-mono font-semibold text-[#2563EB] dark:text-[#60A5FA] shrink-0">
                          ID #{c.docId}
                        </span>
                        <span className="font-medium text-[#181B20] dark:text-[#ECEFF4] truncate">
                          {c.paperTitle}
                        </span>
                        {c.pageNumber && (
                          <span className="text-[11px] font-mono text-[#6B7280] dark:text-[#8E95A5] shrink-0">
                            p.{c.pageNumber}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0 text-[11px] font-mono tabular-nums">
                        <span className="text-[#2563EB] dark:text-[#60A5FA]">
                          RRF {c.rrfScore.toFixed(3)}
                        </span>
                        <span className="text-amber-700 dark:text-amber-400">
                          Lex {c.lexicalWeight.toFixed(3)}
                        </span>
                        <span className="text-emerald-700 dark:text-emerald-400">
                          Vec {c.vectorSimilarity.toFixed(3)}
                        </span>

                        {judgeMode === 'human' && opts.msg && (
                          <button
                            type="button"
                            onClick={() =>
                              void handleHumanPickResult(opts.msg!, c, humanNotes[opts.msg!.id])
                            }
                            className={`ml-1 px-2 py-0.5 rounded-[5px] font-sans text-[11px] font-medium border transition-colors inline-flex items-center gap-1 cursor-pointer ${
                              isWinner
                                ? 'bg-emerald-600 text-white border-emerald-600'
                                : 'bg-white dark:bg-[#1E2128] border-black/[0.09] dark:border-white/[0.1] text-[#374151] dark:text-[#C5CBD8] hover:border-[#2563EB]'
                            }`}
                          >
                            <Check className="w-3 h-3" />
                            <span>{isWinner ? 'Closest (Human)' : 'Judge Closest'}</span>
                          </button>
                        )}
                      </div>
                    </div>

                    <p className="text-xs text-[#4B5563] dark:text-[#A3AAB9] leading-relaxed">
                      “{c.snippet}”
                    </p>
                  </div>
                );
              })}
            </div>

            {/* Optional Human Judge Rationale Input */}
            {judgeMode === 'human' && opts.msg && (
              <div className="px-3.5 py-2.5 border-t border-black/[0.05] dark:border-white/[0.06] bg-white/70 dark:bg-[#191C22] flex flex-wrap items-center gap-2">
                <User className="w-3.5 h-3.5 text-[#525A69] dark:text-[#9CA3B4] shrink-0" />
                <input
                  type="text"
                  value={humanNotes[opts.msg.id] ?? ''}
                  onChange={(e) =>
                    setHumanNotes((prev) => ({ ...prev, [opts.msg!.id]: e.target.value }))
                  }
                  placeholder="Optional human judge note (why your chosen ID is closest) — then click Judge Closest above…"
                  className="flex-1 min-w-[200px] text-xs bg-transparent text-[#181B20] dark:text-[#ECEFF4] placeholder:text-[#8E95A5] focus:outline-none"
                />
              </div>
            )}

            {/* Concluding Judge Verdict (at the end of the results: ID + "double-quoted result" + why closest) */}
            {opts.judgeVerdict && (
              <div className="px-4 py-3 border-t border-black/[0.07] dark:border-white/[0.08] bg-white dark:bg-[#1D2027] space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#181B20] dark:text-[#ECEFF4]">
                    {opts.judgeVerdict.judgeType === 'ai' ? (
                      <Bot className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                    ) : (
                      <User className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    )}
                    <span>
                      {opts.judgeVerdict.judgeType === 'ai'
                        ? 'AI Judge Conclusion'
                        : 'Human Judge Conclusion'}
                    </span>
                    <span className="font-mono text-[#2563EB] dark:text-[#60A5FA]">
                      ID #{opts.judgeVerdict.winnerDocId}
                    </span>
                  </div>
                  <span className="text-[11px] font-mono text-[#6B7280] dark:text-[#8E95A5]">
                    {opts.judgeVerdict.paperTitle} · best search: {opts.judgeVerdict.bestAlgorithmForWinner}
                  </span>
                </div>

                <p className="text-xs italic text-[#181B20] dark:text-[#ECEFF4] leading-relaxed">
                  "{opts.judgeVerdict.quotedResult}"
                </p>

                <p className="text-xs text-[#4B5563] dark:text-[#A3AAB9] leading-relaxed">
                  <span className="font-medium text-[#181B20] dark:text-[#ECEFF4]">Why it is closest: </span>
                  {opts.judgeVerdict.rationale}
                </p>
              </div>
            )}
          </>
        )}
      </div>
    );
  };

  return (
    <div className="flex-1 min-w-0 h-full flex gap-3 overflow-hidden">
      {/* Main Serene Conversational Island */}
      <section className="flex-1 min-w-0 h-full flex flex-col island-panel overflow-hidden">
        {/* Minimal Calm Header — NO option selects for provider/model here (moved to Settings) */}
        <header className="px-5 py-3 border-b border-black/[0.05] dark:border-white/[0.06] flex items-center justify-between gap-4 shrink-0">
          <div className="min-w-0 flex items-center gap-3">
            <h1 className="font-display font-semibold text-sm text-[#181B20] dark:text-[#ECEFF4] truncate">
              {session ? session.title : 'lumina-chatbot'}
            </h1>
            <button
              type="button"
              onClick={onOpenSettings}
              title="Change AI provider & model in Settings"
              className="hidden md:inline-flex items-center gap-1.5 text-[11px] font-mono text-[#6B7280] dark:text-[#8E95A5] hover:text-[#2563EB] dark:hover:text-[#60A5FA] transition-colors cursor-pointer whitespace-nowrap"
            >
              <span>{selectedModel}</span>
              <Settings className="w-3 h-3 opacity-70" />
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Judge Mode Toggle: AI vs Human */}
            <div
              role="group"
              aria-label="Retrieval Judge Mode"
              className="inline-flex items-center p-0.5 rounded-[5px] bg-[#F1F3F7] dark:bg-[#14161B] border border-black/[0.05] dark:border-white/[0.06]"
            >
              <button
                type="button"
                onClick={() => onChangeJudgeMode('ai')}
                className={`px-2.5 py-1 rounded-[4px] text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                  judgeMode === 'ai'
                    ? 'bg-white dark:bg-[#23262F] text-[#181B20] dark:text-[#ECEFF4] shadow-[0_1px_2px_rgba(15,23,42,0.06)]'
                    : 'text-[#6B7280] dark:text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4]'
                }`}
              >
                <Bot className="w-3 h-3" />
                <span>AI Judge</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeJudgeMode('human')}
                className={`px-2.5 py-1 rounded-[4px] text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                  judgeMode === 'human'
                    ? 'bg-white dark:bg-[#23262F] text-[#181B20] dark:text-[#ECEFF4] shadow-[0_1px_2px_rgba(15,23,42,0.06)]'
                    : 'text-[#6B7280] dark:text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4]'
                }`}
              >
                <User className="w-3 h-3" />
                <span>Human Judge</span>
              </button>
            </div>

            {/* Unique 1-10 Result Count Selector */}
            <LuminaSelect
              ariaLabel="Max results per search (1-10)"
              prefix="Top"
              size="sm"
              align="right"
              value={String(resultCount)}
              options={RESULT_COUNT_OPTIONS}
              onChange={(v) => handleResultCountSwitch(Number(v))}
              className="w-[126px]"
            />

            {/* Retrieval Analytics Island Toggle */}
            <button
              type="button"
              onClick={() => setShowAnalytics((v) => !v)}
              className={`h-8 px-2.5 rounded-[5px] text-xs font-medium border transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                showAnalytics
                  ? 'bg-[#2563EB]/[0.09] dark:bg-[#3B82F6]/[0.18] border-[#2563EB]/40 dark:border-[#60A5FA]/40 text-[#1D4ED8] dark:text-[#93C5FD]'
                  : 'border-black/[0.08] dark:border-white/[0.09] text-[#525A69] dark:text-[#9CA3B4] hover:text-[#181B20] dark:hover:text-[#ECEFF4]'
              }`}
            >
              <BarChart2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Analytics</span>
            </button>
          </div>
        </header>

        {/* Conversational Stream (Claude.ai calm editorial width) */}
        <div className="flex-1 overflow-y-auto island-scroll px-6 py-7">
          <div className="max-w-[740px] mx-auto">
            {messages.length === 0 && !isStreaming ? (
              <div className="py-12 space-y-8">
                <div className="space-y-2.5">
                  <h2 className="font-display text-2xl sm:text-[28px] font-semibold tracking-tight text-[#181B20] dark:text-[#ECEFF4]">
                    lumina-chatbot
                  </h2>
                  <p className="text-sm text-[#525A69] dark:text-[#9CA3B4] max-w-lg leading-relaxed">
                    Query your local PostgreSQL hybrid search index, inspect 1–10 ranked results
                    with the most accurate search algorithm, and evaluate closeness with AI or Human Judge.
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                  {STARTER_PROMPTS.map((promptText, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        setAnalyticsQuery(promptText);
                        onSendPrompt(promptText);
                      }}
                      className="text-left p-3.5 rounded-[5px] border border-black/[0.07] dark:border-white/[0.07] hover:border-[#2563EB]/50 dark:hover:border-[#60A5FA]/50 bg-[#F8F9FB] dark:bg-[#16181D] transition-colors cursor-pointer"
                    >
                      <p className="text-[11px] font-mono text-[#6B7280] dark:text-[#8E95A5] mb-1.5 tabular-nums">
                        0{idx + 1}
                      </p>
                      <p className="text-xs text-[#181B20] dark:text-[#ECEFF4] leading-relaxed">
                        {promptText}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-8 pb-6">
                {messages.map((msg, idx) => {
                  const isUser = msg.role === 'user';
                  if (isUser) {
                    return (
                      <div key={msg.id} className="flex justify-end">
                        <div className="max-w-[82%] rounded-[5px] bg-[#F3F4F7] dark:bg-[#23262F] px-4 py-2.5 text-sm text-[#181B20] dark:text-[#ECEFF4] leading-relaxed">
                          {msg.content}
                        </div>
                      </div>
                    );
                  }

                  const prevUser =
                    idx > 0 && messages[idx - 1].role === 'user' ? messages[idx - 1].content : '';

                  return (
                    <article key={msg.id} className="space-y-2.5">
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#6B7280] dark:text-[#8E95A5] font-mono tabular-nums">
                        <span className="font-semibold text-xs text-[#181B20] dark:text-[#ECEFF4]">
                          lumina-chatbot
                        </span>
                        <span>·</span>
                        <span>{msg.model || selectedModel}</span>
                        {msg.searchAlgorithm && (
                          <>
                            <span>·</span>
                            <span>{msg.searchAlgorithm}</span>
                          </>
                        )}
                        {msg.latencyMs > 0 && (
                          <>
                            <span>·</span>
                            <span>{(msg.latencyMs / 1000).toFixed(2)}s</span>
                          </>
                        )}
                      </div>

                      <RichMarkdown content={msg.content} />

                      {renderRetrievedResultsBlock({
                        msg,
                        promptText: prevUser,
                        citations: msg.citations,
                        accuracySummary: msg.accuracySummary ?? null,
                        judgeVerdict: msg.judgeVerdict ?? null,
                      })}
                    </article>
                  );
                })}

                {isStreaming && (
                  <article className="space-y-2.5">
                    <div className="flex items-center gap-2 text-[11px] text-[#6B7280] dark:text-[#8E95A5] font-mono">
                      <span className="font-semibold text-xs text-[#181B20] dark:text-[#ECEFF4]">
                        lumina-chatbot
                      </span>
                      <span>·</span>
                      <span>{selectedModel}</span>
                      <span>·</span>
                      <span>Streaming…</span>
                    </div>

                    {streamingText ? (
                      <RichMarkdown content={streamingText} isStreaming />
                    ) : (
                      <div className="space-y-2 py-2">
                        <div className="h-3 w-3/4 rounded-[5px] bg-black/[0.06] dark:bg-white/[0.07] animate-pulse" />
                        <div className="h-3 w-1/2 rounded-[5px] bg-black/[0.06] dark:bg-white/[0.07] animate-pulse" />
                      </div>
                    )}

                    {renderRetrievedResultsBlock({
                      promptText:
                        [...messages].reverse().find((m) => m.role === 'user')?.content ?? '',
                      citations: streamingCitations,
                      accuracySummary: streamingAccuracy,
                      judgeVerdict: streamingJudgeVerdict,
                      isLiveStream: true,
                    })}
                  </article>
                )}

                <div ref={bottomRef} />
              </div>
            )}
          </div>
        </div>

        {/* Calm Composer with Inline 4-Algorithm Switcher */}
        <div className="px-6 pb-4 pt-2 shrink-0">
          <form
            onSubmit={handleSubmit}
            className="max-w-[740px] mx-auto rounded-[5px] border border-black/[0.09] dark:border-white/[0.09] bg-[#F8F9FB] dark:bg-[#15171C] focus-within:border-[#2563EB]/60 dark:focus-within:border-[#60A5FA]/60 transition-colors p-2.5"
          >
            <textarea
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Ask lumina-chatbot (e.g., “what is rag”)…"
              className="w-full resize-none bg-transparent px-1.5 py-1 text-sm text-[#181B20] dark:text-[#ECEFF4] placeholder:text-[#8E95A5] focus:outline-none max-h-40"
            />

            <div className="mt-2 pt-2 border-t border-black/[0.05] dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-2 px-1">
              {/* Quiet 4-Algorithm Switcher inside Composer Footer */}
              <div className="flex flex-wrap items-center gap-1">
                {FOUR_ALGORITHMS.map((alg) => {
                  const isActive = searchAlgorithm === alg.id;
                  return (
                    <button
                      key={alg.id}
                      type="button"
                      title={alg.label}
                      onClick={() => handleAlgorithmSwitch(alg.id)}
                      className={`px-2 py-1 rounded-[5px] text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                        isActive
                          ? 'bg-white dark:bg-[#23262F] text-[#181B20] dark:text-[#ECEFF4] border border-black/[0.08] dark:border-white/[0.1]'
                          : 'text-[#6B7280] dark:text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4] border border-transparent'
                      }`}
                    >
                      {alg.short}
                    </button>
                  );
                })}
                {!useRag && (
                  <span className="ml-1 text-[10px] font-mono text-amber-600 dark:text-amber-400">
                    (RAG off)
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <span className="hidden sm:inline text-[11px] font-mono text-[#6B7280] dark:text-[#8E95A5]">
                  {selectedProvider}
                </span>

                {isStreaming ? (
                  <button
                    type="button"
                    onClick={onStopStreaming}
                    className="px-3 py-1.5 rounded-[5px] bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <Square className="w-3 h-3 fill-current" />
                    <span>Stop</span>
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={!input.trim()}
                    className="px-3 py-1.5 rounded-[5px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium disabled:opacity-35 disabled:cursor-not-allowed inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <span>Send</span>
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </form>
        </div>
      </section>

      {/* Side-by-Side Retrieval Analytics Island */}
      {showAnalytics && (
        <RetrievalAnalyticsPanel
          query={analyticsQuery}
          algorithm={searchAlgorithm}
          alpha={alpha}
          resultCount={resultCount}
          latencyMs={analyticsLatency}
          citations={analyticsCitations}
          accuracySummary={analyticsAccuracy}
          judgeMode={judgeMode}
          judgeVerdict={analyticsJudgeVerdict}
          loading={analyticsLoading}
          onChangeAlgorithm={handleAlgorithmSwitch}
          onChangeAlpha={handleAlphaSwitch}
          onChangeResultCount={handleResultCountSwitch}
          onHumanPickCitation={(c) => {
            const lastAssistant = [...messages]
              .reverse()
              .find((m) => m.role === 'assistant' && m.citations.length > 0);
            if (lastAssistant) {
              void handleHumanPickResult(lastAssistant, c, humanNotes[lastAssistant.id]);
            }
          }}
          onOpenPaperPdf={onOpenCitationPaper}
          onClose={() => setShowAnalytics(false)}
        />
      )}
    </div>
  );
}
