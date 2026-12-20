import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDown,
  ArrowUpRight,
  BarChart2,
  BookmarkCheck,
  BookOpen,
  Bot,
  Check,
  Copy,
  CornerDownRight,
  Download,
  Layers,
  Loader2,
  Pencil,
  Presentation,
  Quote,
  RefreshCw,
  RotateCcw,
  Send,
  Sparkles,
  User,
  Workflow,
  X,
} from 'lucide-react';
import { apiJson } from '../lib/apiClient';
import { useIslandResize } from '../hooks/useIslandResize';
import type { LuminaSelectOption } from './LuminaSelect';
import { ChatComposer } from './ChatComposer';
import { GeneratedMediaGallery } from './GeneratedMediaGallery';
import { SlideDeckChatCard, type SlideDeckDocument } from '../lumina-slides';
import { RightSidebar } from './rightsidebar/RightSidebar';
import { RichMarkdown } from './RichMarkdown';
import { ScrapedPagesBar } from './ScrapedPagesBar';
import type {
  AIProviderId,
  AlgorithmAccuracySummary,
  AttachedImageInput,
  ChatCitation,
  ChatMessageRecord,
  ChatSessionRecord,
  GeneratedMediaItem,
  JudgeMode,
  JudgeVerdict,
  MediaGenerationRequest,
  PaperRecord,
  ScrapedPageMeta,
  SearchAlgorithm,
} from '../types/lumina';
import type { VaultFileEntry } from '../types/vault';

interface ChatWorkspaceProps {
  session: ChatSessionRecord | null;
  messages: ChatMessageRecord[];
  streamingStatus?: string | null;
  streamingText: string;
  streamingCitations: ChatCitation[];
  streamingAccuracy: AlgorithmAccuracySummary | null;
  streamingJudgeVerdict: JudgeVerdict | null;
  streamingScrapedPages?: ScrapedPageMeta[];
  streamingMedia?: GeneratedMediaItem[];
  streamingSlideDeck?: SlideDeckDocument | null;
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
  onSendPrompt: (
    prompt: string,
    quotedText?: string,
    mediaRequest?: MediaGenerationRequest,
    attachedImages?: AttachedImageInput[]
  ) => void;
  onEditMessage?: (messageId: number, newPrompt: string, quotedText?: string) => void;
  onRegenerateMessage?: (assistantMessageId: number, prompt: string, quotedText?: string) => void;
  onStopStreaming: () => void;
  onOpenCitationPaper: (arxivId: string) => void;
  onOpenSlideStudio?: (deck: SlideDeckDocument, messageId?: number) => void;
  onScrapedPageSaved?: (messageId: number | undefined, url: string, paperId: number) => void;
  onNotify?: (
    title: string,
    description: string,
    variant?: 'info' | 'success' | 'warning' | 'error'
  ) => void;
  /** Controlled right-sidebar (Retrieval Analytics) visibility; falls back to internal state when omitted. */
  showAnalytics?: boolean;
  onShowAnalyticsChange?: (show: boolean) => void;
  /** Workspace canvases and offline papers available for @ context mentions in the composer. */
  vaultFiles?: VaultFileEntry[];
  slideVaultDecks?: import('../lumina-slides/slideTypes').SlideVaultSummary[];
  onSelectMentionDeck?: (deckId: string) => void;
  libraryPapers?: PaperRecord[];
}

function buildThreadMarkdown(title: string, messages: ChatMessageRecord[]): string {
  const lines: string[] = [
    `# ${title || 'Lumina Research Conversation'}`,
    '',
    `> Exported from Lumina Chatbot on ${new Date().toLocaleString()}`,
    '',
  ];

  for (const msg of messages) {
    if (msg.role === 'user') {
      lines.push('---', '', '## You', '');
      if (msg.quotedText) {
        lines.push(`> ${msg.quotedText.replace(/\n/g, '\n> ')}`, '');
      }
      lines.push(msg.content.trim(), '');
    } else {
      lines.push('## Lumina', '');
      lines.push(msg.content.trim(), '');
      if (msg.citations && msg.citations.length > 0) {
        lines.push('### Citations', '');
        for (const c of msg.citations) {
          const refParts = [c.arxivId, c.pageNumber ? `p.${c.pageNumber}` : ''].filter(Boolean).join(', ');
          lines.push(`- **[${c.index}] ${c.paperTitle}**${refParts ? ` (${refParts})` : ''}`);
          if (c.snippet) {
            lines.push(`  > ${c.snippet.replace(/\s+/g, ' ').trim()}`);
          }
        }
        lines.push('');
      }
    }
  }

  return lines.join('\n').trim() + '\n';
}

const ALGORITHM_DROPDOWN_OPTIONS: LuminaSelectOption<SearchAlgorithm>[] = [
  { value: 'hybrid', label: 'Hybrid', description: 'Weighted lexical + semantic fusion', meta: 'α' },
  { value: 'rrf', label: 'RRF', description: 'Reciprocal Rank Fusion (k=60)', meta: 'k=60' },
  { value: 'semantic', label: 'Semantic', description: '384-d cosine embedding search', meta: '384-d' },
  { value: 'bm25', label: 'BM25', description: 'Okapi BM25 + PostgreSQL FTS', meta: 'Lexical' },
];

function deriveSlideSourceTitle(
  responseText: string,
  prevUser: string,
  sessionTitle?: string
): string {
  const heading = responseText.match(/^\s{0,3}#{1,3}\s+(.{3,120})$/m)?.[1]?.trim();
  if (heading) {
    const cleanedHeading = heading.replace(/[*_`#]/g, '').trim();
    if (
      cleanedHeading &&
      !/^(summary|overview|key points|conclusion|introduction|final answer|answer)$/i.test(cleanedHeading)
    ) {
      return cleanedHeading.slice(0, 90);
    }
  }

  const cleanedUser = prevUser
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\/(slides|slide|deck|pdf|ppt|pptx|docx|doc|xlsx|excel)\b\s*/i, '')
    .replace(
      /^(?:(?:please|pls|hey|hi|hello)\s+)?(?:can\s+you|could\s+you|would\s+you|will\s+you|go\s+ahead\s+and|let'?s)\s+/i,
      ''
    )
    .replace(
      /^(?:create|make|build|generate|design|draft|prepare|produce|write|put\s+together|craft|give\s+me|need|want|turn|convert|explain|teach\s+me|tell\s+me)\s+/i,
      ''
    )
    .replace(
      /^(?:a|an|the|some|one|me)?\s*(?:\d{1,2}\s*)?(?:slides?|presentation|deck|powerpoint|ppt|pptx|pdf|docx|xlsx)?\s*/i,
      ''
    )
    .replace(/^(?:about|on|of|for|regarding|covering)\s+/i, '')
    .replace(/\b(?:as|in|into|to)\s+(?:a\s+)?(?:slides?|presentation|deck|powerpoint|ppt|pptx)\b.*$/i, '')
    .replace(/[?.!]+$/g, '')
    .trim();

  if (cleanedUser && cleanedUser.length >= 3) return cleanedUser.slice(0, 90);
  if (sessionTitle && !/^(new chat|untitled|chat)$/i.test(sessionTitle.trim())) {
    return sessionTitle.trim().slice(0, 90);
  }
  return 'Chat Presentation';
}

const STARTER_PROMPTS = [
  {
    kicker: 'Motion GIF',
    icon: Sparkles,
    prompt: '/gif A glowing neon solar system with orbiting planets and drifting stardust particles',
  },
  {
    kicker: 'Whiteboard',
    icon: Workflow,
    prompt:
      'Draw a Mermaid architecture diagram comparing Reciprocal Rank Fusion (RRF) and Weighted Hybrid Search over pgvector and BM25.',
  },
  {
    kicker: 'Retrieval',
    icon: Layers,
    prompt:
      'How do HNSW proximity graphs scale approximate nearest neighbor retrieval in local PostgreSQL?',
  },
] as const;

export function ChatWorkspace({
  session,
  messages,
  streamingStatus = null,
  streamingText,
  streamingCitations,
  streamingAccuracy,
  streamingJudgeVerdict,
  streamingScrapedPages = [],
  streamingMedia = [],
  streamingSlideDeck = null,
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
  onSendPrompt,
  onEditMessage,
  onRegenerateMessage,
  onStopStreaming,
  onOpenCitationPaper,
  onOpenSlideStudio,
  onScrapedPageSaved,
  onNotify,
  showAnalytics: controlledShowAnalytics,
  onShowAnalyticsChange,
  vaultFiles = [],
  slideVaultDecks = [],
  onSelectMentionDeck,
  libraryPapers = [],
}: ChatWorkspaceProps) {
  const [quotedSelection, setQuotedSelection] = useState('');
  const [editingMsgId, setEditingMsgId] = useState<number | null>(null);
  const [editingDraft, setEditingDraft] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [convertingSlideMsgId, setConvertingSlideMsgId] = useState<number | null>(null);
  const [showScrollToLatest, setShowScrollToLatest] = useState(false);
  const [selectionReplyAnchor, setSelectionReplyAnchor] = useState<{
    text: string;
    top: number;
    left: number;
  } | null>(null);
  const sentHistory = useMemo(
    () => messages.filter((m) => m.role === 'user').map((m) => m.content),
    [messages]
  );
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

    const handleScroll = () => {
      setSelectionReplyAnchor(null);
      const el = scrollContainerRef.current;
      if (!el) return;
      const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
      setShowScrollToLatest(distFromBottom > 180);
    };
    const scroller = scrollContainerRef.current;

    document.addEventListener('mouseup', updateSelectionAnchor);
    document.addEventListener('keyup', updateSelectionAnchor);
    document.addEventListener('selectionchange', updateSelectionAnchor);
    scroller?.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      document.removeEventListener('mouseup', updateSelectionAnchor);
      document.removeEventListener('keyup', updateSelectionAnchor);
      document.removeEventListener('selectionchange', updateSelectionAnchor);
      scroller?.removeEventListener('scroll', handleScroll);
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
      setAnalyticsCitations((prev) => (prev.length === 0 ? prev : []));
      setAnalyticsAccuracy((prev) => (prev === null ? prev : null));
      setAnalyticsJudgeVerdict((prev) => (prev === null ? prev : null));
      setAnalyticsQuery((prev) => (prev === '' ? prev : ''));
      setAnalyticsLatency((prev) => (prev === 0 ? prev : 0));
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

  const handleComposerSend = (
    promptText: string,
    quoteText?: string,
    mediaRequest?: MediaGenerationRequest,
    attachedImages?: AttachedImageInput[]
  ) => {
    setSelectionReplyAnchor(null);
    setEditingMsgId(null);
    setAnalyticsQuery(promptText);
    onSendPrompt(promptText, quoteText, mediaRequest, attachedImages);
  };

  const markCopied = (key: string) => {
    setCopiedKey(key);
    window.setTimeout(() => {
      setCopiedKey((prev) => (prev === key ? null : prev));
    }, 1600);
  };

  const handleCopyText = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      markCopied(key);
    } catch {
      onNotify?.('Copy failed', 'Unable to access the system clipboard.', 'warning');
    }
  };

  const handleExportThreadMarkdown = () => {
    if (messages.length === 0) return;
    const title = session?.title || 'lumina-conversation';
    const md = buildThreadMarkdown(title, messages);
    const safeSlug =
      title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 60) || 'lumina-conversation';
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${safeSlug}.md`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    onNotify?.('Exported Markdown', `Saved "${safeSlug}.md" with full citations and diagrams.`, 'success');
  };

  const handleCopyThreadMarkdown = async () => {
    if (messages.length === 0) return;
    const md = buildThreadMarkdown(session?.title || 'Lumina Conversation', messages);
    await handleCopyText(md, 'thread-md');
    onNotify?.('Copied Markdown', 'Conversation and citations copied to clipboard.', 'success');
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
        <header className="h-11 px-5 border-b border-black/[0.05] dark:border-white/[0.06] flex items-center justify-between gap-4 shrink-0">
          <div className="min-w-0 flex items-center gap-2.5">
            <h1 className="font-display font-semibold text-[13.5px] tracking-[-0.015em] text-[#181B20] dark:text-[#F3F5FA] truncate">
              {session ? session.title : 'New conversation'}
            </h1>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {messages.length > 0 && !isStreaming && (
              <div className="inline-flex items-center gap-0.5">
                <button
                  type="button"
                  onClick={() => void handleCopyThreadMarkdown()}
                  title="Copy full thread as Markdown"
                  className="h-7 px-2 rounded-[7px] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] active:scale-[0.96] text-[11.5px] font-medium text-[#6B7280] dark:text-[#9CA3B4] hover:text-[#181B20] dark:hover:text-[#F3F5FA] inline-flex items-center gap-1.5 transition-all cursor-pointer"
                >
                  {copiedKey === 'thread-md' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span className="hidden sm:inline">{copiedKey === 'thread-md' ? 'Copied' : 'Copy'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportThreadMarkdown}
                  title="Download thread as Markdown (.md) with citations"
                  className="h-7 px-2 rounded-[7px] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] active:scale-[0.96] text-[11.5px] font-medium text-[#6B7280] dark:text-[#9CA3B4] hover:text-[#181B20] dark:hover:text-[#F3F5FA] inline-flex items-center gap-1.5 transition-all cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Export</span>
                </button>
              </div>
            )}

            {developMode && (
              <div
                role="group"
                aria-label="Retrieval Judge Mode"
                className="inline-flex items-center p-0.5 rounded-[9px] bg-black/[0.04] dark:bg-white/[0.05] border border-black/[0.06] dark:border-white/[0.07] shrink-0"
              >
                <button
                  type="button"
                  onClick={() => onChangeJudgeMode('ai')}
                  className={`h-6 px-2.5 rounded-[7px] text-[11.5px] font-medium inline-flex items-center gap-1.5 transition-all whitespace-nowrap cursor-pointer ${
                    judgeMode === 'ai'
                      ? 'bg-white dark:bg-[#232836] text-[#181B20] dark:text-[#F3F5FA] shadow-[0_1px_2px_rgba(15,23,42,0.08),inset_0_1px_0_rgba(255,255,255,0.85)] dark:shadow-[0_1px_3px_rgba(0,0,0,0.4),inset_0_1px_0_rgba(255,255,255,0.06)]'
                      : 'text-[#6B7280] dark:text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4]'
                  }`}
                >
                  <Bot className="w-3 h-3" />
                  <span>AI Judge</span>
                </button>
                <button
                  type="button"
                  onClick={() => onChangeJudgeMode('human')}
                  className={`h-6 px-2.5 rounded-[7px] text-[11.5px] font-medium inline-flex items-center gap-1.5 transition-all whitespace-nowrap cursor-pointer ${
                    judgeMode === 'human'
                      ? 'bg-white dark:bg-[#232836] text-[#181B20] dark:text-[#F3F5FA] shadow-[0_1px_2px_rgba(15,23,42,0.08),inset_0_1px_0_rgba(255,255,255,0.85)] dark:shadow-[0_1px_3px_rgba(0,0,0,0.4),inset_0_1px_0_rgba(255,255,255,0.06)]'
                      : 'text-[#6B7280] dark:text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4]'
                  }`}
                >
                  <User className="w-3 h-3" />
                  <span>Human</span>
                </button>
              </div>
            )}
          </div>
        </header>

        {/* Conversational Stream (calm editorial column) */}
        <div ref={scrollContainerRef} className="flex-1 overflow-y-auto island-scroll px-6 py-7">
          <div className="max-w-[740px] mx-auto min-h-full flex flex-col">
            {messages.length === 0 && !isStreaming ? (
              <div className="flex-1 flex flex-col justify-center py-8 space-y-9">
                <div className="space-y-3 max-w-[540px]">
                  <p className="text-[12.5px] font-medium tracking-[-0.005em] text-[#2563EB] dark:text-[#60A5FA]">
                    {developMode ? 'Local Research & Retrieval' : 'Lumina Workspace'}
                  </p>
                  <h2 className="font-display text-[28px] sm:text-[32px] font-semibold tracking-[-0.032em] text-[#111318] dark:text-[#F5F7FC] leading-[1.15]">
                    What would you like to explore?
                  </h2>
                  <p className="text-[14px] text-[#5B6373] dark:text-[#949DB0] leading-[1.6]">
                    {developMode
                      ? 'Search your local PostgreSQL index with hybrid retrieval, inspect ranked passages, and evaluate grounded answers.'
                      : 'Ask questions, dictate with voice, turn ideas into interactive canvases, or analyze papers from your local library.'}
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {STARTER_PROMPTS.map((item, idx) => {
                    const CardIcon = item.icon;
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => {
                          setAnalyticsQuery(item.prompt);
                          onSendPrompt(item.prompt);
                        }}
                        className="group text-left p-4 rounded-[15px] border border-black/[0.075] dark:border-white/[0.08] bg-white/80 dark:bg-[#191D28]/90 hover:bg-white dark:hover:bg-[#1F2433] hover:border-black/[0.15] dark:hover:border-white/[0.16] shadow-[0_1px_3px_rgba(15,23,42,0.035),inset_0_1px_0_rgba(255,255,255,0.85)] dark:shadow-[0_2px_8px_rgba(0,0,0,0.28),inset_0_1px_0_rgba(255,255,255,0.04)] hover:-translate-y-[1.5px] hover:shadow-[0_12px_28px_-12px_rgba(15,23,42,0.16),inset_0_1px_0_rgba(255,255,255,0.95)] dark:hover:shadow-[0_14px_30px_-12px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.06)] active:translate-y-0 transition-all duration-150 flex flex-col justify-between gap-3.5 cursor-pointer"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-2 text-[12px] font-medium text-[#374151] dark:text-[#C5CBD8] group-hover:text-[#111318] dark:group-hover:text-[#F5F7FC] transition-colors">
                            <span className="w-6 h-6 rounded-[7px] bg-black/[0.04] dark:bg-white/[0.06] group-hover:bg-[#2563EB]/[0.1] dark:group-hover:bg-[#60A5FA]/[0.16] text-[#525A69] dark:text-[#9CA3B4] group-hover:text-[#2563EB] dark:group-hover:text-[#60A5FA] flex items-center justify-center transition-colors">
                              <CardIcon className="w-3.5 h-3.5" strokeWidth={1.85} />
                            </span>
                            <span>{item.kicker}</span>
                          </span>
                          <ArrowUpRight className="w-3.5 h-3.5 text-[#9CA3AF] dark:text-[#5E6676] opacity-55 group-hover:opacity-100 group-hover:text-[#2563EB] dark:group-hover:text-[#60A5FA] group-hover:translate-x-[1.5px] group-hover:-translate-y-[1.5px] transition-all" />
                        </div>
                        <p className="text-[12.5px] text-[#333A48] dark:text-[#D5DBE8] leading-[1.55]">
                          {item.prompt}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div ref={threadFeedRef} className="space-y-7 pb-8">
                {messages.map((msg, idx) => {
                  const isUser = msg.role === 'user';
                  if (isUser) {
                    const isEditing = editingMsgId === msg.id;
                    return (
                      <div key={msg.id} className="group flex flex-col items-end gap-1.5">
                        {msg.quotedText && (
                          <div className="max-w-[82%] px-3 py-1.5 rounded-[11px] border border-black/[0.065] dark:border-white/[0.08] bg-[#F7F8FB] dark:bg-[#171A23] text-[12px] text-[#525A69] dark:text-[#9CA3B4] line-clamp-3">
                            <span className="inline-flex items-center gap-1 text-[10.5px] font-medium text-[#2563EB] dark:text-[#60A5FA] mr-1.5">
                              <CornerDownRight className="w-3 h-3" />
                              Quoted
                            </span>
                            “{msg.quotedText}”
                          </div>
                        )}

                        {isEditing ? (
                          <div className="w-full max-w-[86%] rounded-lg p-0 space-y-2">
                            <textarea
                              rows={3}
                              autoFocus
                              value={editingDraft}
                              onChange={(e) => setEditingDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Escape') {
                                  e.preventDefault();
                                  setEditingMsgId(null);
                                } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                                  e.preventDefault();
                                  const trimmed = editingDraft.trim();
                                  if (trimmed && onEditMessage) {
                                    setEditingMsgId(null);
                                    setAnalyticsQuery(trimmed);
                                    onEditMessage(msg.id, trimmed, msg.quotedText);
                                  }
                                }
                              }}
                              className="w-full bg-transparent border-0 ring-0 outline-none shadow-none px-0 py-1 text-sm text-[#181B20] dark:text-[#ECEFF4] focus:outline-none focus:ring-0 resize-none"
                            />
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] text-[#6B7280] dark:text-[#8E95A5]">
                                Re-runs from this message forward
                              </span>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setEditingMsgId(null)}
                                  className="h-7 px-2.5 rounded-md border border-black/[0.1] dark:border-white/[0.12] text-xs font-medium text-[#525A69] dark:text-[#9CA3B4] hover:text-[#181B20] dark:hover:text-[#ECEFF4] inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <X className="w-3 h-3" />
                                  <span>Cancel</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={!editingDraft.trim()}
                                  onClick={() => {
                                    const trimmed = editingDraft.trim();
                                    if (!trimmed || !onEditMessage) return;
                                    setEditingMsgId(null);
                                    setAnalyticsQuery(trimmed);
                                    onEditMessage(msg.id, trimmed, msg.quotedText);
                                  }}
                                  className="h-7 px-3 rounded-md bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium inline-flex items-center gap-1 disabled:opacity-40 cursor-pointer"
                                >
                                  <Send className="w-3 h-3" />
                                  <span>Save &amp; Resend</span>
                                </button>
                              </div>
                            </div>
                          </div>
                        ) : (
                          <>
                            <div className="max-w-[82%] rounded-[18px] rounded-br-[6px] bg-[#F2F4F9] dark:bg-[#212533] border border-black/[0.055] dark:border-white/[0.065] shadow-[inset_0_1px_0_rgba(255,255,255,0.75)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] px-4 py-2.5 text-[14px] text-[#181B20] dark:text-[#F0F3F8] leading-relaxed whitespace-pre-wrap break-words">
                              {msg.content}
                            </div>
                            {!isStreaming && (
                              <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                                <button
                                  type="button"
                                  onClick={() => void handleCopyText(msg.content, `msg-${msg.id}`)}
                                  title="Copy message"
                                  className="h-6 px-2 rounded-[6px] text-[11px] text-[#6B7280] dark:text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.045] dark:hover:bg-white/[0.06] inline-flex items-center gap-1 transition-colors cursor-pointer"
                                >
                                  {copiedKey === `msg-${msg.id}` ? (
                                    <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                                  ) : (
                                    <Copy className="w-3 h-3" />
                                  )}
                                  <span>Copy</span>
                                </button>
                                {onEditMessage && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingMsgId(msg.id);
                                      setEditingDraft(msg.content);
                                    }}
                                    title="Edit and resend from here"
                                    className="h-6 px-2 rounded-[6px] text-[11px] text-[#6B7280] dark:text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.045] dark:hover:bg-white/[0.06] inline-flex items-center gap-1 transition-colors cursor-pointer"
                                  >
                                    <Pencil className="w-3 h-3" />
                                    <span>Edit</span>
                                  </button>
                                )}
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    );
                  }

                  const prevUserMsg = idx > 0 && messages[idx - 1].role === 'user' ? messages[idx - 1] : null;
                  const prevUser = prevUserMsg?.content ?? '';

                  return (
                    <article key={msg.id} className="group space-y-2.5">
                      {msg.generatedMedia && msg.generatedMedia.length > 0 && (
                        <GeneratedMediaGallery
                          items={msg.generatedMedia}
                          activeProvider={selectedProvider}
                          activeModel={selectedModel}
                        />
                      )}

                      {msg.slideDeck && (
                        <SlideDeckChatCard
                          deck={msg.slideDeck}
                          onOpenStudio={(deck) => onOpenSlideStudio?.(deck, msg.id)}
                        />
                      )}

                      <RichMarkdown content={msg.content} />

                      {msg.scrapedPages && msg.scrapedPages.length > 0 && (
                        <ScrapedPagesBar
                          pages={msg.scrapedPages}
                          messageId={msg.id}
                          onSaved={(url, paperId) => onScrapedPageSaved?.(msg.id, url, paperId)}
                          onNotify={onNotify}
                        />
                      )}

                      {!isStreaming && (
                        <div className="flex items-center gap-1 pt-0.5 opacity-75 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                          <button
                            type="button"
                            onClick={() => void handleCopyText(msg.content, `msg-${msg.id}`)}
                            title="Copy response"
                            className="h-6 px-2 rounded-[6px] text-[11px] text-[#6B7280] dark:text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.045] dark:hover:bg-white/[0.06] inline-flex items-center gap-1 transition-colors cursor-pointer"
                          >
                            {copiedKey === `msg-${msg.id}` ? (
                              <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            <span>{copiedKey === `msg-${msg.id}` ? 'Copied' : 'Copy'}</span>
                          </button>

                          {onRegenerateMessage && prevUser && (
                            <button
                              type="button"
                              onClick={() => {
                                setAnalyticsQuery(prevUser);
                                onRegenerateMessage(msg.id, prevUser, prevUserMsg?.quotedText);
                              }}
                              title="Regenerate this response"
                              className="h-6 px-2 rounded-[6px] text-[11px] text-[#6B7280] dark:text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.045] dark:hover:bg-white/[0.06] inline-flex items-center gap-1 transition-colors cursor-pointer"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>Regenerate</span>
                            </button>
                          )}

                          {msg.content.trim().length > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                const mmdMatch = msg.content.match(/```mermaid\s*([\s\S]*?)```/i);
                                const payloadCode = mmdMatch?.[1]?.trim() || msg.content;
                                window.dispatchEvent(
                                  new CustomEvent('lumina:open-mermaid-in-canvas', {
                                    detail: { code: payloadCode },
                                  })
                                );
                              }}
                              title="Convert this response into an editable Lumina Whiteboard diagram"
                              className="h-6 px-2 rounded text-[11px] text-[#2563EB] dark:text-[#60A5FA] hover:bg-[#2563EB]/10 dark:hover:bg-[#60A5FA]/15 inline-flex items-center gap-1 transition-colors cursor-pointer"
                            >
                              <Workflow className="w-3 h-3" />
                              <span>
                                {/```mermaid/i.test(msg.content) ? 'Apply to Whiteboard' : 'To Whiteboard'}
                              </span>
                            </button>
                          )}

                          {onOpenSlideStudio && !msg.slideDeck && msg.content.trim().length >= 80 && (
                            <button
                              type="button"
                              disabled={convertingSlideMsgId === msg.id}
                              onClick={async () => {
                                if (convertingSlideMsgId != null) return;
                                setConvertingSlideMsgId(msg.id);
                                try {
                                  const resp = await apiJson<{ deck: SlideDeckDocument }>(
                                    '/api/slides/from-source',
                                    {
                                      method: 'POST',
                                      body: JSON.stringify({
                                        sourceTitle: deriveSlideSourceTitle(msg.content, prevUser, session?.title),
                                        sourceText: msg.content,
                                        slideCount: 8,
                                        provider: selectedProvider,
                                        model: selectedModel,
                                      }),
                                    }
                                  );
                                  if (resp?.deck) {
                                    onOpenSlideStudio(resp.deck, msg.id);
                                  }
                                } catch (err) {
                                  onNotify?.(
                                    'Slide conversion failed',
                                    err instanceof Error ? err.message : 'Unable to convert response into slides.',
                                    'error'
                                  );
                                } finally {
                                  setConvertingSlideMsgId(null);
                                }
                              }}
                              title="Turn this response into an editable presentation deck"
                              className="h-6 px-2 rounded text-[11px] text-[#6B7280] dark:text-[#8E95A5] hover:text-[#2563EB] dark:hover:text-[#60A5FA] hover:bg-[#2563EB]/10 dark:hover:bg-[#60A5FA]/15 inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                            >
                              {convertingSlideMsgId === msg.id ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <Presentation className="w-3 h-3" />
                              )}
                              <span>{convertingSlideMsgId === msg.id ? 'Building…' : 'To Slides'}</span>
                            </button>
                          )}

                          {memoryBadge && idx === messages.length - 1 && (
                            <span
                              data-lumina-tooltip={memoryBadge.summary}
                              className="ml-1 inline-flex items-center gap-1 text-[11.5px] text-[#8E95A5] dark:text-[#7E8696] select-none cursor-default hover:text-[#525A69] dark:hover:text-[#B0B7C5] transition-colors"
                            >
                              <BookmarkCheck className="w-3 h-3 opacity-75 shrink-0" />
                              <span>
                                {memoryBadge.action === 'deleted' ? 'Forgotten' : 'Remembered'}
                              </span>
                            </span>
                          )}
                        </div>
                      )}

                      {!developMode && msg.citations && msg.citations.length > 0 && (() => {
                        const seen = new Set<string>();
                        const uniqueSources = msg.citations.filter((c) => {
                          const key = c.arxivId || c.paperTitle;
                          if (seen.has(key)) return false;
                          seen.add(key);
                          return true;
                        });
                        if (uniqueSources.length === 0) return null;
                        return (
                          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                            {uniqueSources.slice(0, 6).map((c) => (
                              <button
                                key={`${msg.id}-src-${c.docId}-${c.index}`}
                                type="button"
                                onClick={() => {
                                  if (c.arxivId) onOpenCitationPaper(c.arxivId);
                                }}
                                disabled={!c.arxivId}
                                data-lumina-tooltip={
                                  c.arxivId
                                    ? `Open PDF: ${c.paperTitle}${c.pageNumber ? ` (p.${c.pageNumber})` : ''}`
                                    : c.paperTitle
                                }
                                className="h-[26px] max-w-[230px] px-2 rounded-[8px] border border-black/[0.075] dark:border-white/[0.085] bg-[#F7F8FB] dark:bg-[#191D28] hover:bg-white dark:hover:bg-[#222736] hover:border-[#2563EB]/40 dark:hover:border-[#60A5FA]/45 text-[11px] text-[#374151] dark:text-[#C5CBD8] hover:text-[#111318] dark:hover:text-[#F5F7FC] inline-flex items-center gap-1.5 transition-all cursor-pointer disabled:cursor-default"
                              >
                                <span className="font-mono text-[10px] font-semibold text-[#2563EB] dark:text-[#60A5FA] shrink-0">
                                  [{c.index}]
                                </span>
                                <BookOpen className="w-3 h-3 text-[#7A8291] dark:text-[#8E95A5] shrink-0" />
                                <span className="truncate">{c.paperTitle}</span>
                                {c.pageNumber && (
                                  <span className="font-mono text-[10px] text-[#7A8291] dark:text-[#7D8596] shrink-0">
                                    p.{c.pageNumber}
                                  </span>
                                )}
                              </button>
                            ))}
                          </div>
                        );
                      })()}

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

                    {streamingMedia.length > 0 && (
                      <GeneratedMediaGallery
                        items={streamingMedia}
                        activeProvider={selectedProvider}
                        activeModel={selectedModel}
                      />
                    )}

                    {streamingSlideDeck && (
                      <SlideDeckChatCard
                        deck={streamingSlideDeck}
                        onOpenStudio={(deck) => onOpenSlideStudio?.(deck)}
                      />
                    )}

                    {streamingText ? (
                      <RichMarkdown content={streamingText} isStreaming />
                    ) : (
                      <div className="inline-flex items-center gap-2.5 py-1.5 text-[13px] text-[#5B6373] dark:text-[#9CA3B4] select-none">
                        <span className="lumina-thinking-bars" aria-hidden="true">
                          <span />
                          <span />
                          <span />
                        </span>
                        <span className="font-medium tracking-[-0.01em]">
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

        <div className="relative shrink-0">
          {showScrollToLatest && messages.length > 0 && (
            <div className="pointer-events-none absolute -top-11 inset-x-0 flex justify-center z-20">
              <button
                type="button"
                onClick={() => {
                  const el = scrollContainerRef.current;
                  if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
                }}
                aria-label="Scroll to latest message"
                className="pointer-events-auto lumina-modal-enter h-8 px-3 rounded-full bg-white/95 dark:bg-[#1E2331]/95 backdrop-blur-md border border-black/[0.09] dark:border-white/[0.11] shadow-[0_6px_20px_-6px_rgba(15,23,42,0.22),inset_0_1px_0_rgba(255,255,255,0.9)] dark:shadow-[0_10px_28px_-6px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.08)] text-[11.5px] font-medium text-[#181B20] dark:text-[#F3F5FA] hover:border-[#2563EB]/45 dark:hover:border-[#60A5FA]/45 inline-flex items-center gap-1.5 transition-all active:scale-[0.95] cursor-pointer"
              >
                <ArrowDown className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                <span>Jump to latest</span>
              </button>
            </div>
          )}

          <ChatComposer
            threadKey={session ? String(session.id) : 'new'}
            sentHistory={sentHistory}
            isStreaming={isStreaming}
            selectedProvider={selectedProvider}
            searchAlgorithm={searchAlgorithm}
            algorithmOptions={ALGORITHM_DROPDOWN_OPTIONS}
            useRag={useRag}
            developMode={developMode}
            vaultFiles={vaultFiles}
            slideVaultDecks={slideVaultDecks}
            onSelectMentionDeck={onSelectMentionDeck}
            libraryPapers={libraryPapers}
            quotedSelection={quotedSelection}
            onClearQuotedSelection={() => setQuotedSelection('')}
            onChangeAlgorithm={handleAlgorithmSwitch}
            onToggleRag={onToggleRag}
            onSendPrompt={handleComposerSend}
            onStopStreaming={onStopStreaming}
            onNotify={onNotify}
            composerRef={composerRef}
          />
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
