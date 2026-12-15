import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowUp,
  BarChart2,
  BookmarkCheck,
  Bot,
  Check,
  CornerDownRight,
  Quote,
  RefreshCw,
  Settings,
  Square,
  User,
  X,
} from 'lucide-react';
import { apiJson } from '../lib/apiClient';
import { useIslandResize } from '../hooks/useIslandResize';
import { LuminaSelect, type LuminaSelectOption } from './LuminaSelect';
import { useShortcuts } from '../contexts/ShortcutsContext';
import { RightSidebar } from './rightsidebar/RightSidebar';
import { RichMarkdown } from './RichMarkdown';
import { ScrapedPagesBar } from './ScrapedPagesBar';
import { VoiceInputButton } from './VoiceInputButton';
import type {
  AIProviderId,
  AlgorithmAccuracySummary,
  ChatCitation,
  ChatMessageRecord,
  ChatSessionRecord,
  JudgeMode,
  JudgeVerdict,
  ScrapedPageMeta,
  SearchAlgorithm,
} from '../types/lumina';

interface ChatWorkspaceProps {
  session: ChatSessionRecord | null;
  messages: ChatMessageRecord[];
  streamingStatus?: string | null;
  streamingText: string;
  streamingCitations: ChatCitation[];
  streamingAccuracy: AlgorithmAccuracySummary | null;
  streamingJudgeVerdict: JudgeVerdict | null;
  streamingScrapedPages?: ScrapedPageMeta[];
  memoryBadge?: { action: 'saved' | 'updated' | 'deleted'; summary: string } | null;
  isStreaming: boolean;
  selectedProvider: AIProviderId;
  selectedModel: string;
  searchAlgorithm: SearchAlgorithm;
  alpha: number;
  useRag: boolean;
  developMode?: boolean;
  resultCount: number;
  judgeMode: JudgeMode;
  onChangeAlgorithm: (alg: SearchAlgorithm) => void;
  onChangeAlpha: (alpha: number) => void;
  onToggleRag: (enabled: boolean) => void;
  onChangeResultCount: (count: number) => void;
  onChangeJudgeMode: (mode: JudgeMode) => void;
  onSaveMessageJudge: (messageId: number, verdict: JudgeVerdict) => Promise<void>;
  onOpenSettings: () => void;
  onSendPrompt: (prompt: string, quotedText?: string) => void;
  onStopStreaming: () => void;
  onOpenCitationPaper: (arxivId: string) => void;
  onScrapedPageSaved?: (messageId: number | undefined, url: string, paperId: number) => void;
  onNotify?: (
    title: string,
    description: string,
    variant?: 'info' | 'success' | 'warning' | 'error'
  ) => void;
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
  streamingStatus = null,
  streamingText,
  streamingCitations,
  streamingAccuracy,
  streamingJudgeVerdict,
  streamingScrapedPages = [],
  memoryBadge = null,
  isStreaming,
  selectedProvider,
  selectedModel,
  searchAlgorithm,
  alpha,
  useRag,
  developMode = false,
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
  onScrapedPageSaved,
  onNotify,
  showAnalytics: controlledShowAnalytics,
  onShowAnalyticsChange,
}: ChatWorkspaceProps) {
  const { getShortcutLabel } = useShortcuts();
  const [input, setInput] = useState('');
  const [quotedSelection, setQuotedSelection] = useState('');
  const [selectionReplyAnchor, setSelectionReplyAnchor] = useState<{
    text: string;
    top: number;
    left: number;
  } | null>(null);
  const focusShortcut = getShortcutLabel('focusComposer');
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
  const threadFeedRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const onFocusComposer = () => composerRef.current?.focus();
    window.addEventListener('lumina:focus-composer', onFocusComposer);
    return () => window.removeEventListener('lumina:focus-composer', onFocusComposer);
  }, []);

  // Detect highlighted words/paragraphs inside the conversation thread and offer floating Reply button
  useEffect(() => {
    const updateSelectionAnchor = () => {
      const feed = threadFeedRef.current;
      if (!feed) {
        setSelectionReplyAnchor(null);
        return;
      }
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
        setSelectionReplyAnchor(null);
        return;
      }
      const activeEl = document.activeElement;
      if (activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA')) {
        setSelectionReplyAnchor(null);
        return;
      }
      const range = sel.getRangeAt(0);
      if (!feed.contains(range.commonAncestorContainer)) {
        setSelectionReplyAnchor(null);
        return;
      }
      const rawText = sel.toString().replace(/\s+/g, ' ').trim();
      if (rawText.length < 2 || rawText.length > 2400) {
        setSelectionReplyAnchor(null);
        return;
      }
      const rect = range.getBoundingClientRect();
      const targetRect = rect.width === 0 && rect.height === 0 ? range.getClientRects()[0] : rect;
      if (!targetRect) {
        setSelectionReplyAnchor(null);
        return;
      }
      const top = Math.max(48, targetRect.top - 40);
      const left = Math.min(
        Math.max(16, targetRect.left + targetRect.width / 2 - 58),
        window.innerWidth - 140
      );
      setSelectionReplyAnchor({ text: rawText, top, left });
    };

    const handleClearOnScroll = () => setSelectionReplyAnchor(null);
    const scroller = scrollContainerRef.current;

    document.addEventListener('mouseup', updateSelectionAnchor);
    document.addEventListener('keyup', updateSelectionAnchor);
    document.addEventListener('selectionchange', updateSelectionAnchor);
    scroller?.addEventListener('scroll', handleClearOnScroll, { passive: true });
    return () => {
      document.removeEventListener('mouseup', updateSelectionAnchor);
      document.removeEventListener('keyup', updateSelectionAnchor);
      document.removeEventListener('selectionchange', updateSelectionAnchor);
      scroller?.removeEventListener('scroll', handleClearOnScroll);
    };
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
    const quoteToSend = quotedSelection.trim() || undefined;
    setInput('');
    setQuotedSelection('');
    setSelectionReplyAnchor(null);
    setAnalyticsQuery(trimmed);
    onSendPrompt(trimmed, quoteToSend);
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
        {/* Clean, airy header — session title, plus Judge switch only in Develop Mode */}
        <header className="px-5 py-3 border-b border-black/[0.05] dark:border-white/[0.06] flex items-center justify-between gap-4 shrink-0">
          <div className="min-w-0 flex items-center gap-2.5">
            <h1 className="font-display font-semibold text-sm text-[#181B20] dark:text-[#ECEFF4] truncate">
              {session ? session.title : 'Lumina Chatbot'}
            </h1>
          </div>

          {developMode && (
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
          )}
        </header>

        {/* Conversational Stream (Claude.ai calm editorial width) */}
        <div ref={scrollContainerRef} className="flex-1 overflow-y-auto island-scroll px-6 py-7">
          <div className="max-w-[740px] mx-auto">
            {messages.length === 0 && !isStreaming ? (
              <div className="py-12 space-y-8">
                <div className="space-y-2.5">
                  <h2 className="font-display text-2xl sm:text-[28px] font-semibold tracking-tight text-[#181B20] dark:text-[#ECEFF4]">
                    Lumina Chatbot
                  </h2>
                  <p className="text-sm text-[#525A69] dark:text-[#9CA3B4] max-w-lg leading-relaxed">
                    {developMode
                      ? 'Query your local PostgreSQL hybrid search index, inspect 1–10 ranked results with the most accurate search algorithm, and evaluate closeness with AI or Human Judge.'
                      : 'Ask anything, speak naturally with voice input, search the web or YouTube, or explore your local research library.'}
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
              <div ref={threadFeedRef} className="space-y-8 pb-6">
                {messages.map((msg, idx) => {
                  const isUser = msg.role === 'user';
                  if (isUser) {
                    return (
                      <div key={msg.id} className="flex flex-col items-end gap-1.5">
                        {msg.quotedText && (
                          <div className="max-w-[82%] px-3 py-1.5 rounded-[5px] border-l-2 border-[#2563EB] dark:border-[#60A5FA] bg-[#F8F9FB] dark:bg-[#161922] text-[12px] text-[#525A69] dark:text-[#9CA3B4] line-clamp-3">
                            <span className="inline-flex items-center gap-1 text-[10.5px] font-medium text-[#2563EB] dark:text-[#60A5FA] mr-1.5">
                              <CornerDownRight className="w-3 h-3" />
                              Quoted
                            </span>
                            “{msg.quotedText}”
                          </div>
                        )}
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
                      <RichMarkdown content={msg.content} />

                      {msg.scrapedPages && msg.scrapedPages.length > 0 && (
                        <ScrapedPagesBar
                          pages={msg.scrapedPages}
                          messageId={msg.id}
                          onSaved={(url, paperId) => onScrapedPageSaved?.(msg.id, url, paperId)}
                          onNotify={onNotify}
                        />
                      )}

                      {!isStreaming &&
                        memoryBadge &&
                        idx === messages.length - 1 && (
                          <div className="mt-1">
                            <span
                              data-lumina-tooltip={memoryBadge.summary}
                              className="inline-flex items-center gap-1 text-[12px] text-[#8E95A5] dark:text-[#7E8696] select-none cursor-default hover:text-[#525A69] dark:hover:text-[#B0B7C5] transition-colors"
                            >
                              <BookmarkCheck className="w-3 h-3 opacity-75 shrink-0" />
                              <span>
                                {memoryBadge.action === 'deleted' ? 'Forgotten' : 'Remembered'}
                              </span>
                            </span>
                          </div>
                        )}

                      {developMode &&
                        renderRetrievedResultsBlock({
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
                    {memoryBadge && (
                      <div>
                        <span
                          data-lumina-tooltip={memoryBadge.summary}
                          className="inline-flex items-center gap-1 text-[12px] text-[#8E95A5] dark:text-[#7E8696] select-none cursor-default hover:text-[#525A69] dark:hover:text-[#B0B7C5] transition-colors"
                        >
                          <BookmarkCheck className="w-3 h-3 opacity-75 shrink-0" />
                          <span>
                            {memoryBadge.action === 'deleted' ? 'Forgotten' : 'Remembered'}
                          </span>
                        </span>
                      </div>
                    )}

                    {streamingText ? (
                      <RichMarkdown content={streamingText} isStreaming />
                    ) : (
                      <div className="inline-flex items-center gap-2 py-1 text-[13.5px] text-[#6B7280] dark:text-[#9CA3B4] select-none">
                        <span className="relative flex h-2 w-2">
                          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#2563EB] dark:bg-[#60A5FA] opacity-60" />
                          <span className="relative inline-flex rounded-full h-2 w-2 bg-[#2563EB] dark:bg-[#60A5FA]" />
                        </span>
                        <span className="animate-pulse font-medium tracking-[-0.01em]">
                          {streamingStatus || 'Thinking…'}
                        </span>
                      </div>
                    )}

                    {streamingScrapedPages.length > 0 && (
                      <ScrapedPagesBar
                        pages={streamingScrapedPages}
                        onSaved={(url, paperId) => onScrapedPageSaved?.(undefined, url, paperId)}
                        onNotify={onNotify}
                      />
                    )}

                    {developMode &&
                      renderRetrievedResultsBlock({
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

        {/* Floating Reply pill when user highlights text in conversation */}
        {selectionReplyAnchor &&
          typeof document !== 'undefined' &&
          createPortal(
            <div
              style={{
                position: 'fixed',
                top: selectionReplyAnchor.top,
                left: selectionReplyAnchor.left,
                zIndex: 9998,
              }}
            >
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setQuotedSelection(selectionReplyAnchor.text);
                  setSelectionReplyAnchor(null);
                  window.getSelection()?.removeAllRanges();
                  window.requestAnimationFrame(() => composerRef.current?.focus());
                }}
                className="h-8 px-3 rounded-lg bg-[#181B20] dark:bg-white text-white dark:text-[#111318] text-xs font-medium shadow-lg border border-black/15 dark:border-black/10 inline-flex items-center gap-1.5 hover:bg-[#2563EB] dark:hover:bg-[#DBEAFE] transition-colors cursor-pointer"
              >
                <Quote className="w-3.5 h-3.5" />
                <span>Reply</span>
              </button>
            </div>,
            document.body
          )}

        {/* Clean Borderless Composer */}
        <div className="px-6 pb-4 pt-2 shrink-0">
          <form
            onSubmit={handleSubmit}
            className="max-w-[740px] mx-auto rounded-2xl bg-[#F3F5F9] dark:bg-[#1A1D26] shadow-[0_2px_12px_-4px_rgba(15,23,42,0.08)] dark:shadow-[0_4px_18px_-6px_rgba(0,0,0,0.45)] px-3.5 py-2.5 transition-colors"
          >
            {quotedSelection && (
              <div className="mb-2 px-3 py-2 rounded-xl border-l-2 border-[#2563EB] dark:border-[#60A5FA] bg-white/80 dark:bg-[#12151D] flex items-start justify-between gap-2.5">
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-center gap-1 text-[10.5px] font-semibold text-[#2563EB] dark:text-[#60A5FA]">
                    <CornerDownRight className="w-3 h-3 shrink-0" />
                    <span>Replying to selection</span>
                  </div>
                  <p className="text-xs text-[#374151] dark:text-[#C5CBD8] line-clamp-2 leading-snug">
                    “{quotedSelection}”
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setQuotedSelection('')}
                  aria-label="Clear quoted selection"
                  className="w-5 h-5 rounded-md text-[#6B7280] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <textarea
              ref={composerRef}
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={
                quotedSelection
                  ? 'Ask or reply based on the selected text…'
                  : focusShortcut
                    ? `Ask Lumina Chatbot anything… (${focusShortcut})`
                    : 'Ask Lumina Chatbot anything…'
              }
              className="w-full resize-none bg-transparent px-1 py-1 text-sm text-[#181B20] dark:text-[#ECEFF4] placeholder:text-[#8E95A5] focus:outline-none max-h-40 overflow-y-auto [&::-webkit-scrollbar]:hidden [scrollbar-width:none]"
            />

            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
              {/* Developer controls (only shown when Develop Mode is ON in Settings) */}
              <div className="flex flex-wrap items-center gap-2">
                {developMode && (
                  <>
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
                      data-lumina-tooltip={
                        useRag
                          ? 'RAG is ON: fetches DB results and evaluates them with AI'
                          : 'RAG is OFF: fetches matching results directly from PostgreSQL only'
                      }
                      data-tooltip-shortcut={getShortcutLabel('toggleRag')}
                      className={`h-8 px-2.5 rounded-full text-[11px] font-medium border transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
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
                  </>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                {!isStreaming && (
                  <VoiceInputButton
                    provider={selectedProvider}
                    disabled={isStreaming}
                    onTranscribed={(polished) => {
                      setInput((prev) => (prev.trim() ? `${prev.trim()} ${polished}` : polished));
                      window.requestAnimationFrame(() => {
                        const el = composerRef.current;
                        if (el) {
                          el.focus();
                          const len = el.value.length;
                          el.setSelectionRange(len, len);
                        }
                      });
                    }}
                  />
                )}
                {isStreaming ? (
                  <button
                    type="button"
                    onClick={onStopStreaming}
                    data-lumina-tooltip="Stop generating"
                    data-tooltip-shortcut={getShortcutLabel('stopGeneration')}
                    aria-label="Stop generating"
                    className="w-8 h-8 rounded-full bg-rose-600 hover:bg-rose-700 text-white inline-flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <Square className="w-3 h-3 fill-current" />
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={!input.trim()}
                    data-lumina-tooltip="Send message"
                    data-tooltip-shortcut="Enter"
                    aria-label="Send message"
                    className="w-8 h-8 rounded-full bg-[#181B20] dark:bg-white hover:bg-[#2563EB] dark:hover:bg-[#60A5FA] text-white dark:text-[#0F1218] disabled:opacity-25 disabled:cursor-not-allowed inline-flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <ArrowUp className="w-4 h-4" strokeWidth={2.2} />
                  </button>
                )}
              </div>
            </div>
          </form>
        </div>
      </section>

      {/* 8px interactive resize gap + Right Analytics island */}
      {showAnalytics && developMode && (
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
