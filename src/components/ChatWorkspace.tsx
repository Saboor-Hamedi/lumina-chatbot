import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  BarChart2,
  Bot,
  Check,
  RefreshCw,
  Settings,
  Square,
  User,
} from 'lucide-react';
import { apiJson } from '../lib/apiClient';
import { useIslandResize } from '../hooks/useIslandResize';
import { LuminaSelect, type LuminaSelectOption } from './LuminaSelect';
import { RightSidebar } from './rightsidebar/RightSidebar';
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

interface ChatWorkspaceProps {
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
  onToggleRag: (enabled: boolean) => void;
  onChangeResultCount: (count: number) => void;
  onChangeJudgeMode: (mode: JudgeMode) => void;
  onSaveMessageJudge: (messageId: number, verdict: JudgeVerdict) => Promise<void>;
  onOpenSettings: () => void;
  onSendPrompt: (prompt: string) => void;
  onStopStreaming: () => void;
  onOpenCitationPaper: (arxivId: string) => void;
  /** Controlled right-sidebar (Retrieval Analytics) visibility; falls back to internal state when omitted. */
  showAnalytics?: boolean;
  onShowAnalyticsChange?: (show: boolean) => void;
}

const ALGORITHM_DROPDOWN_OPTIONS: LuminaSelectOption<SearchAlgorithm>[] = [
  { value: 'hybrid', label: 'Hybrid', description: 'Weighted lexical + semantic fusion', meta: 'α' },
  { value: 'rrf', label: 'RRF', description: 'Reciprocal Rank Fusion (k=60)', meta: 'k=60' },
  { value: 'semantic', label: 'Semantic', description: '384-d cosine embedding search', meta: '384-d' },
  { value: 'bm25', label: 'BM25', description: 'Okapi BM25 + PostgreSQL FTS', meta: 'Lexical' },
];

const STARTER_PROMPTS = [
  'What is RAG and how does it combine parametric and non-parametric memory?',
  'Draw a Mermaid architecture diagram comparing Reciprocal Rank Fusion (RRF) and Weighted Hybrid Search over pgvector and BM25.',
  'How do HNSW proximity graphs scale approximate nearest neighbor retrieval in local PostgreSQL?',
];

export function ChatWorkspace({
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
  onToggleRag,
  onChangeResultCount,
  onChangeJudgeMode,
  onSaveMessageJudge,
  onOpenSettings,
  onSendPrompt,
  onStopStreaming,
  onOpenCitationPaper,
  showAnalytics: controlledShowAnalytics,
  onShowAnalyticsChange,
}: ChatWorkspaceProps) {
  const [input, setInput] = useState('');
  const [internalShowAnalytics, setInternalShowAnalytics] = useState(false);
  const showAnalytics = controlledShowAnalytics ?? internalShowAnalytics;
  const setShowAnalytics = (updater: boolean | ((prev: boolean) => boolean)) => {
    const next = typeof updater === 'function' ? updater(showAnalytics) : updater;
    if (onShowAnalyticsChange) {
      onShowAnalyticsChange(next);
    } else {
      setInternalShowAnalytics(next);
    }
  };
  const [analyticsQuery, setAnalyticsQuery] = useState('');
  const [analyticsCitations, setAnalyticsCitations] = useState<ChatCitation[]>([]);
  const [analyticsAccuracy, setAnalyticsAccuracy] = useState<AlgorithmAccuracySummary | null>(null);
  const [analyticsJudgeVerdict, setAnalyticsJudgeVerdict] = useState<JudgeVerdict | null>(null);
  const [analyticsLatency, setAnalyticsLatency] = useState(0);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);

  const [selectedDocIdsByMsg, setSelectedDocIdsByMsg] = useState<Record<number, number[]>>({});
  const [analyticsSelectedDocIds, setAnalyticsSelectedDocIds] = useState<number[]>([]);
  const [judgingMsgId, setJudgingMsgId] = useState<number | null>(null);

  const rightResize = useIslandResize({
    storageKey: 'lumina:right-island-width',
    defaultWidth: 368,
    minWidth: 260,
    maxWidth: 560,
    side: 'right',
    collapseThreshold: 190,
    onCollapse: () => setShowAnalytics(false),
  });

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const onFocusComposer = () => composerRef.current?.focus();
    window.addEventListener('lumina:focus-composer', onFocusComposer);
    return () => window.removeEventListener('lumina:focus-composer', onFocusComposer);
  }, []);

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
    const el = scrollContainerRef.current;
    if (!el) return;
    // Scroll only the inner chat container directly — never call scrollIntoView(),
    // which shifts outer viewport ancestors in WebView2 and makes the shell jump.
    el.scrollTop = el.scrollHeight;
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

  const toggleSelectDocForMsg = (msgKey: number, docId: number) => {
    setSelectedDocIdsByMsg((prev) => {
      const current = prev[msgKey] ?? [];
      const next = current.includes(docId)
        ? current.filter((id) => id !== docId)
        : [...current, docId];
      return { ...prev, [msgKey]: next };
    });
  };

  const inspectMessageCitations = (
    msg: ChatMessageRecord | undefined,
    precedingPrompt: string,
    citations: ChatCitation[],
    accuracySummary: AlgorithmAccuracySummary | null,
    judgeVerdict: JudgeVerdict | null,
    selectedIds: number[]
  ) => {
    setAnalyticsCitations(citations);
    setAnalyticsAccuracy(accuracySummary);
    setAnalyticsJudgeVerdict(judgeVerdict);
    setAnalyticsQuery(precedingPrompt);
    setAnalyticsLatency(msg?.latencyMs ?? 0);
    setAnalyticsSelectedDocIds(selectedIds);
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
    const visibleCitations = opts.citations.slice(0, resultCount);
    const selectedIds = selectedDocIdsByMsg[msgKey] ?? [];

    return (
      <div className="mt-3 space-y-2">
        {/* Clean selectable result cards directly in the chat stream (no dropdown wrapper) */}
        <div className="space-y-2">
          {visibleCitations.map((c) => {
            const isSelected = selectedIds.includes(c.docId);
            const isWinner = opts.judgeVerdict?.winnerDocId === c.docId;
            return (
              <div
                key={`${c.docId}-${c.index}`}
                onClick={() => toggleSelectDocForMsg(msgKey, c.docId)}
                role="checkbox"
                aria-checked={isSelected}
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    toggleSelectDocForMsg(msgKey, c.docId);
                  }
                }}
                className={`p-3 rounded-xl border transition-colors cursor-pointer space-y-1.5 ${
                  isSelected
                    ? 'bg-[#2563EB]/[0.06] dark:bg-[#3B82F6]/[0.13] border-[#2563EB]/50 dark:border-[#60A5FA]/50'
                    : isWinner
                      ? 'bg-emerald-500/[0.04] dark:bg-emerald-500/[0.08] border-emerald-500/35'
                      : 'bg-[#F8F9FB] dark:bg-[#101218] border-black/[0.06] dark:border-white/[0.07] hover:border-black/[0.15] dark:hover:border-white/[0.16]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 flex items-center gap-2 text-xs">
                    <span
                      className={`w-4 h-4 rounded-[4px] border flex items-center justify-center shrink-0 transition-colors ${
                        isSelected
                          ? 'bg-[#2563EB] border-[#2563EB] text-white'
                          : 'border-black/[0.2] dark:border-white/[0.22] bg-white dark:bg-[#16181F]'
                      }`}
                    >
                      {isSelected && <Check className="w-3 h-3" strokeWidth={2.5} />}
                    </span>
                    <span className="font-mono font-semibold text-[#2563EB] dark:text-[#60A5FA] shrink-0">
                      [{c.index}] #{c.docId}
                    </span>
                    <span className="font-medium text-[#181B20] dark:text-[#ECEFF4] truncate">
                      {c.paperTitle}
                    </span>
                    {c.pageNumber && (
                      <span className="text-[10px] font-mono text-[#6B7280] dark:text-[#8E95A5] shrink-0">
                        p.{c.pageNumber}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0 text-[10px] font-mono tabular-nums text-[#6B7280] dark:text-[#8E95A5]">
                    <span>Cos {c.vectorSimilarity.toFixed(3)}</span>
                    {isWinner && (
                      <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 font-sans font-medium">
                        Closest
                      </span>
                    )}
                  </div>
                </div>

                <p className="text-xs text-[#374151] dark:text-[#B8C0CF] leading-relaxed text-justify pl-6">
                  {c.snippet}
                </p>
              </div>
            );
          })}
        </div>

        {/* Multi-select Analyze Action Bar */}
        <div className="pt-1 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 text-[11px] text-[#6B7280] dark:text-[#8E95A5]">
            <span className="font-mono tabular-nums">
              {selectedIds.length} of {visibleCitations.length} selected
            </span>
            {selectedIds.length < visibleCitations.length ? (
              <button
                type="button"
                onClick={() =>
                  setSelectedDocIdsByMsg((prev) => ({
                    ...prev,
                    [msgKey]: visibleCitations.map((c) => c.docId),
                  }))
                }
                className="hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:underline cursor-pointer"
              >
                Select all
              </button>
            ) : (
              <button
                type="button"
                onClick={() =>
                  setSelectedDocIdsByMsg((prev) => ({ ...prev, [msgKey]: [] }))
                }
                className="hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:underline cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            {opts.msg && judgeMode === 'ai' && useRag && (
              <button
                type="button"
                disabled={judgingMsgId === opts.msg.id}
                onClick={() => void handleRunAiJudgeOnMessage(opts.msg!, opts.promptText)}
                className="h-7 px-2.5 rounded-lg border border-black/[0.09] dark:border-white/[0.1] text-[11px] font-medium text-[#374151] dark:text-[#C5CBD8] hover:border-[#2563EB] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                {judgingMsgId === opts.msg.id ? (
                  <RefreshCw className="w-3 h-3 animate-spin" />
                ) : (
                  <Bot className="w-3 h-3" />
                )}
                <span>AI Judge</span>
              </button>
            )}

            <button
              type="button"
              onClick={() =>
                inspectMessageCitations(
                  opts.msg,
                  opts.promptText,
                  visibleCitations,
                  opts.accuracySummary,
                  opts.judgeVerdict,
                  selectedIds
                )
              }
              className="h-7 px-3 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
            >
              <BarChart2 className="w-3.5 h-3.5" />
              <span>
                {selectedIds.length > 0 ? `Analyze (${selectedIds.length} selected)` : 'Analyze'}
              </span>
            </button>
          </div>
        </div>

        {/* Concluding Judge Verdict (when AI/Human judge verdict exists) */}
        {opts.judgeVerdict && (
          <div className="px-3.5 py-2.5 rounded-xl border border-black/[0.07] dark:border-white/[0.08] bg-white dark:bg-[#1D2027] space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1.5 font-semibold text-[#181B20] dark:text-[#ECEFF4]">
                {opts.judgeVerdict.judgeType === 'ai' ? (
                  <Bot className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                ) : (
                  <User className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                )}
                <span>
                  {opts.judgeVerdict.judgeType === 'ai' ? 'AI Judge' : 'Human Judge'} · Closest #
                  {opts.judgeVerdict.winnerDocId}
                </span>
              </div>
              <span className="text-[10px] font-mono text-[#6B7280] dark:text-[#8E95A5]">
                {opts.judgeVerdict.bestAlgorithmForWinner}
              </span>
            </div>
            <p className="text-xs text-[#4B5563] dark:text-[#A3AAB9] leading-relaxed text-justify">
              {opts.judgeVerdict.rationale}
            </p>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="flex-1 min-w-0 h-full flex overflow-hidden">
      {/* Main chat island — identical elevated surface to the sidebars */}
      <section className="lumina-island flex-1 min-w-0 h-full flex flex-col overflow-hidden">
        {/* Clean, airy header — only title, clickable model pill, and compact Judge switch */}
        <header className="px-5 py-3 border-b border-black/[0.05] dark:border-white/[0.06] flex items-center justify-between gap-4 shrink-0">
          <div className="min-w-0 flex items-center gap-2.5">
            <h1 className="font-display font-semibold text-sm text-[#181B20] dark:text-[#ECEFF4] truncate">
              {session ? session.title : 'Lumina'}
            </h1>
            <button
              type="button"
              onClick={onOpenSettings}
              title="Change AI provider & model in Settings"
              className="hidden sm:inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-black/[0.04] dark:bg-white/[0.06] text-[11px] font-mono text-[#525A69] dark:text-[#9CA3B4] hover:text-[#2563EB] dark:hover:text-[#60A5FA] transition-colors cursor-pointer whitespace-nowrap"
            >
              <span>{selectedModel}</span>
              <Settings className="w-3 h-3 opacity-70" />
            </button>
          </div>

          <div
            role="group"
            aria-label="Retrieval Judge Mode"
            className="inline-flex items-center p-0.5 rounded-lg bg-[#F1F3F7] dark:bg-[#101218] border border-black/[0.05] dark:border-white/[0.06] shrink-0"
          >
            <button
              type="button"
              onClick={() => onChangeJudgeMode('ai')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                judgeMode === 'ai'
                  ? 'bg-white dark:bg-[#23262F] text-[#181B20] dark:text-[#ECEFF4] shadow-2xs'
                  : 'text-[#6B7280] dark:text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4]'
              }`}
            >
              <Bot className="w-3 h-3" />
              <span>AI Judge</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeJudgeMode('human')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                judgeMode === 'human'
                  ? 'bg-white dark:bg-[#23262F] text-[#181B20] dark:text-[#ECEFF4] shadow-2xs'
                  : 'text-[#6B7280] dark:text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4]'
              }`}
            >
              <User className="w-3 h-3" />
              <span>Human</span>
            </button>
          </div>
        </header>

        {/* Conversational Stream (Claude.ai calm editorial width) */}
        <div ref={scrollContainerRef} className="flex-1 overflow-y-auto island-scroll px-6 py-7">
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
              ref={composerRef}
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Search your database or ask Lumina… (Ctrl+L)"
              className="w-full resize-none bg-transparent px-1.5 py-1 text-sm text-[#181B20] dark:text-[#ECEFF4] placeholder:text-[#8E95A5] focus:outline-none max-h-40"
            />

            <div className="mt-2 pt-2 border-t border-black/[0.05] dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-2 px-1">
              {/* Algorithm Dropdown (Hybrid, RRF, Semantic, BM25) + 1-Click RAG Toggle */}
              <div className="flex flex-wrap items-center gap-2">
                <LuminaSelect
                  ariaLabel="Search Algorithm"
                  size="sm"
                  direction="up"
                  value={searchAlgorithm}
                  options={ALGORITHM_DROPDOWN_OPTIONS}
                  onChange={handleAlgorithmSwitch}
                  className="w-[144px]"
                  menuClassName="w-64"
                />

                <button
                  type="button"
                  onClick={() => onToggleRag(!useRag)}
                  aria-pressed={useRag}
                  title={
                    useRag
                      ? 'RAG is ON: fetches DB results and evaluates them with AI'
                      : 'RAG is OFF: fetches matching results directly from PostgreSQL only'
                  }
                  className={`h-8 px-2.5 rounded-[5px] text-[11px] font-medium border transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                    useRag
                      ? 'bg-[#2563EB]/[0.1] dark:bg-[#3B82F6]/[0.18] border-[#2563EB]/45 dark:border-[#60A5FA]/45 text-[#1D4ED8] dark:text-[#93C5FD]'
                      : 'bg-white dark:bg-[#1D2027] border-black/[0.09] dark:border-white/[0.1] text-[#6B7280] dark:text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4]'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      useRag ? 'bg-[#2563EB] dark:bg-[#60A5FA]' : 'bg-[#9CA3AF] dark:bg-[#6B7280]'
                    }`}
                  />
                  <span>RAG {useRag ? 'ON' : 'OFF'}</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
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

      {/* 8px interactive resize gap + Right Analytics island */}
      {showAnalytics && (
        <>
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize Retrieval Analytics"
            title="Drag to resize · Double-click to reset"
            className="island-resizer"
            {...rightResize.handleProps}
          />
          <RightSidebar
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
            selectedDocIds={analyticsSelectedDocIds}
            onToggleSelectDocId={(docId) =>
              setAnalyticsSelectedDocIds((prev) =>
                prev.includes(docId) ? prev.filter((id) => id !== docId) : [...prev, docId]
              )
            }
            width={rightResize.width}
            isDragging={rightResize.isDragging}
            onChangeAlgorithm={handleAlgorithmSwitch}
            onChangeAlpha={handleAlphaSwitch}
            onChangeResultCount={handleResultCountSwitch}
            onHumanPickCitation={(c) => {
              const lastAssistant = [...messages]
                .reverse()
                .find((m) => m.role === 'assistant' && m.citations.length > 0);
              if (lastAssistant) {
                void handleHumanPickResult(lastAssistant, c);
              }
            }}
            onOpenPaperPdf={onOpenCitationPaper}
            onClose={() => setShowAnalytics(false)}
          />
        </>
      )}
    </div>
  );
}
