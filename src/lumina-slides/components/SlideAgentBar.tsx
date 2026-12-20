/**
 * SlideAgentBar
 * Anchored bottom inline AI composer for Slide Studio.
 * Renders all live feedback (thought process, step timeline with per-step timing,
 * live token/stream output, reply, and density notice) in a floating overlay stack
 * positioned strictly above the composer pill so the 16:9 slide canvas never shifts.
 *
 * Module guideline: Keep this file focused and strictly under 700 lines of code.
 */

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Loader2,
  Maximize2,
  Minimize2,
  RotateCcw,
  Scissors,
  Square,
  X,
} from 'lucide-react';
import type { SlideAgentScope } from '../slideTypes';
import type { SlideAgentStep } from '../hooks/useSlideAgentActions';

interface SlideAgentBarProps {
  activeSlideNumber: number;
  totalSlides: number;
  isBusy: boolean;
  lastSummary: string | null;
  streamStatus?: string | null;
  streamSteps?: SlideAgentStep[];
  streamThinking?: string;
  streamReply?: string;
  streamSlideCount?: number;
  streamStartedAt?: number | null;
  onStopStream?: () => void;
  onClearStream?: () => void;
  canRevert?: boolean;
  onRevert?: () => void;
  showBeforeDiff?: boolean;
  onToggleBeforeDiff?: () => void;
  onQuickSnapshot?: () => void;
  densityNotice?: { reason: string; canSplit: boolean } | null;
  onAutoSplit?: () => void;
  onTightenWithAi?: () => void;
  onSubmit: (
    instruction: string,
    scope: SlideAgentScope,
    range?: { start: number; end: number }
  ) => Promise<void>;
}

type TraceViewMode = 'live' | 'steps' | 'output';

const EMPTY_STEPS: SlideAgentStep[] = [];

export function SlideAgentBar({
  activeSlideNumber,
  totalSlides,
  isBusy,
  streamStatus,
  streamSteps = EMPTY_STEPS,
  streamThinking = '',
  streamReply = '',
  streamSlideCount = 0,
  streamStartedAt = null,
  onStopStream,
  onClearStream,
  canRevert = false,
  onRevert,
  showBeforeDiff = false,
  onToggleBeforeDiff,
  densityNotice,
  onAutoSplit,
  onTightenWithAi,
  onSubmit,
}: SlideAgentBarProps) {
  const [scope, setScope] = useState<'single' | 'all'>('single');
  const [instruction, setInstruction] = useState('');
  const [traceOpen, setTraceOpen] = useState(true);
  const [trayMinimized, setTrayMinimized] = useState(false);
  const [viewMode, setViewMode] = useState<TraceViewMode>('live');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [copied, setCopied] = useState(false);
  const [stepDurations, setStepDurations] = useState<Record<string, number>>({});

  const stepStartRef = useRef<Record<string, number>>({});
  const traceScrollRef = useRef<HTMLDivElement | null>(null);
  const replyScrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  // Live elapsed timer while running (updates smoothly every 100ms and settles final time on finish)
  useEffect(() => {
    if (!streamStartedAt) {
      setElapsedSec(0);
      return;
    }
    const updateElapsed = () => {
      setElapsedSec(Math.max(0, (Date.now() - streamStartedAt) / 1000));
    };
    updateElapsed();
    if (!isBusy) return;
    const timer = setInterval(updateElapsed, 100);
    return () => clearInterval(timer);
  }, [isBusy, streamStartedAt]);

  // Track per-step start and completion durations for live timeline feedback (no state-loop deps)
  useEffect(() => {
    if (!streamStartedAt && streamSteps.length === 0) {
      stepStartRef.current = {};
      setStepDurations((prev) => (Object.keys(prev).length === 0 ? prev : {}));
      return;
    }
    const now = Date.now();
    setStepDurations((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const step of streamSteps) {
        if (stepStartRef.current[step.id] == null) {
          stepStartRef.current[step.id] = now;
        }
        if (step.status !== 'running' && next[step.id] == null) {
          next[step.id] = Math.max(0.05, (now - stepStartRef.current[step.id]) / 1000);
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [streamSteps, streamStartedAt]);

  // Auto-open trace when a new run starts; gently collapse trace once final reply completes
  useEffect(() => {
    if (isBusy) {
      setTraceOpen(true);
      setTrayMinimized(false);
    } else if (streamReply.trim()) {
      setTraceOpen(false);
    }
  }, [isBusy, streamReply]);

  // Keep trace and reply scrolled cleanly to bottom while streaming (never calls scrollIntoView)
  useEffect(() => {
    const el = traceScrollRef.current;
    if (el && traceOpen && !trayMinimized) el.scrollTop = el.scrollHeight;
  }, [streamThinking, streamSteps, traceOpen, trayMinimized, viewMode]);

  useEffect(() => {
    const el = replyScrollRef.current;
    if (el && isBusy && !trayMinimized) el.scrollTop = el.scrollHeight;
  }, [streamReply, isBusy, trayMinimized]);

  const hasTraceContent = streamSteps.length > 0 || Boolean(streamThinking.trim());
  const hasStreamTray = Boolean(
    isBusy || streamReply.trim() || hasTraceContent || streamStatus
  );
  const hasError = streamSteps.some((s) => s.status === 'error');
  const completedSteps = streamSteps.filter((s) => s.status === 'done').length;

  const runningStep = streamSteps.find((s) => s.status === 'running');
  const headerHeadline = isBusy
    ? runningStep?.label || streamStatus || 'Working…'
    : hasError
      ? 'Finished with notice'
      : 'Thought process';

  // Approximate token count & throughput purely from streamed content length (no model names)
  const streamMetrics = useMemo(() => {
    const totalChars = streamThinking.length + streamReply.length;
    if (totalChars === 0) return null;
    const estTokens = Math.max(1, Math.round(totalChars / 4));
    const tps = elapsedSec > 0.4 ? Math.round(estTokens / elapsedSec) : null;
    return { estTokens, tps };
  }, [streamThinking.length, streamReply.length, elapsedSec]);

  // Cleanly parse live thinking text so raw JSON streams display as readable progress instead of curly-brace noise
  const parsedThought = useMemo(() => {
    const raw = streamThinking.trim();
    if (!raw) return null;
    const jsonStart = raw.indexOf('{');
    const proseLines = (jsonStart > 0 ? raw.slice(0, jsonStart) : jsonStart === -1 ? raw : '')
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    const jsonChunk = jsonStart >= 0 ? raw.slice(jsonStart) : '';
    const summaryMatch = jsonChunk.match(/"summary"\s*:\s*"([^"]{2,220})"/);
    const titleMatches = Array.from(jsonChunk.matchAll(/"title"\s*:\s*"([^"]{2,100})"/g))
      .map((m) => m[1])
      .filter((t, i, arr) => arr.indexOf(t) === i)
      .slice(0, 12);
    return {
      proseLines,
      hasJson: jsonChunk.length > 0,
      liveSummary: summaryMatch?.[1] ?? null,
      draftedTitles: titleMatches,
      raw,
    };
  }, [streamThinking]);

  const handleCopy = async () => {
    const text = (streamReply.trim() || streamThinking.trim());
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard blocked — ignore silently
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const clean = instruction.trim();
    if (!clean || isBusy) return;
    setInstruction('');
    setTraceOpen(true);
    setTrayMinimized(false);
    setViewMode('live');
    stepStartRef.current = {};
    setStepDurations({});
    await onSubmit(clean, scope);
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      if (isBusy && onStopStream) {
        e.preventDefault();
        onStopStream();
      } else if (hasStreamTray && onClearStream) {
        e.preventDefault();
        onClearStream();
      }
    }
  };

  const isMergedOpen = Boolean(hasStreamTray || (densityNotice && !isBusy));

  return (
    /* Fixed h-11 placeholder keeps the 16:9 slide canvas locked with ZERO layout shift;
       the unified card grows upward inside absolute bottom-0 so tray + input are ONE seamless piece. */
    <div className="relative w-full h-11">
      <div
        className={`absolute left-0 right-0 bottom-0 z-50 overflow-hidden bg-white dark:bg-[#171B26] transition-all duration-150 ${
          isMergedOpen
            ? 'rounded-2xl border border-black/[0.08] dark:border-white/[0.09] shadow-[0_14px_40px_rgba(15,23,42,0.14)] dark:shadow-[0_18px_48px_rgba(0,0,0,0.52)] focus-within:border-[#2563EB]/45 dark:focus-within:border-[#60A5FA]/45'
            : 'rounded-full ring-1 ring-black/[0.06] dark:ring-white/[0.08] shadow-[0_8px_28px_rgba(15,23,42,0.09)] dark:shadow-[0_12px_32px_rgba(0,0,0,0.38)] focus-within:ring-[#2563EB]/50 dark:focus-within:ring-[#60A5FA]/50'
        }`}
      >
        {/* Quiet density guard only when a slide genuinely overflows */}
        {densityNotice && !isBusy && !hasStreamTray && (
          <div className="px-3.5 py-2 bg-amber-50/90 dark:bg-[#231D12]/90 border-b border-amber-500/20 flex items-center justify-between gap-3 text-[11.5px] text-amber-900 dark:text-amber-200">
            <span className="truncate">{densityNotice.reason}</span>
            <div className="flex items-center gap-2.5 shrink-0">
              {densityNotice.canSplit && onAutoSplit && (
                <button
                  type="button"
                  onClick={onAutoSplit}
                  className="font-semibold hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <Scissors className="w-3 h-3" />
                  <span>Split</span>
                </button>
              )}
              {onTightenWithAi && (
                <button
                  type="button"
                  onClick={onTightenWithAi}
                  className="font-semibold text-[#2563EB] dark:text-[#60A5FA] hover:underline cursor-pointer"
                >
                  Tighten
                </button>
              )}
            </div>
          </div>
        )}

        {/* Seamlessly Blended Live Activity, Thinking & Reply Panel */}
        {hasStreamTray && (
          <div className="w-full text-[12px]">
              {/* Hairline progress accent */}
              <div className="h-[2px] w-full bg-black/[0.04] dark:bg-white/[0.06] overflow-hidden">
                <div
                  className={`h-full transition-all duration-300 ${
                    isBusy
                      ? 'w-1/2 bg-gradient-to-r from-[#2563EB]/20 via-[#2563EB] to-[#60A5FA] animate-pulse rounded-full'
                      : hasError
                        ? 'w-full bg-amber-500/80'
                        : 'w-full bg-emerald-500/75'
                  }`}
                />
              </div>

              {/* Compact Header Row */}
              <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-black/[0.05] dark:border-white/[0.06]">
                <button
                  type="button"
                  onClick={() => {
                    if (trayMinimized) {
                      setTrayMinimized(false);
                    } else {
                      setTraceOpen((v) => !v);
                    }
                  }}
                  className="flex items-center gap-2 min-w-0 text-left cursor-pointer group"
                >
                  {isBusy ? (
                    <Loader2 className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA] animate-spin shrink-0" />
                  ) : hasError ? (
                    <AlertCircle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                  ) : (
                    <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  )}
                  <span className="text-[11.5px] font-semibold text-[#0F172A] dark:text-[#F1F5F9] truncate">
                    {headerHeadline}
                  </span>
                  {elapsedSec > 0 && (
                    <span className="text-[10.5px] text-[#64748B] dark:text-[#94A3B8] tabular-nums shrink-0">
                      {elapsedSec.toFixed(1)}s
                    </span>
                  )}
                  {streamSteps.length > 0 && (
                    <span className="text-[10px] text-[#64748B] dark:text-[#94A3B8] tabular-nums shrink-0">
                      · {completedSteps}/{streamSteps.length}
                    </span>
                  )}
                  {streamSlideCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-emerald-500/12 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums shrink-0">
                      {streamSlideCount} slide{streamSlideCount === 1 ? '' : 's'}
                    </span>
                  )}
                  {streamMetrics && !trayMinimized && (
                    <span className="hidden sm:inline text-[10px] text-[#8A94A6] dark:text-[#747E92] tabular-nums shrink-0">
                      ~{streamMetrics.estTokens} tok{streamMetrics.tps ? ` · ${streamMetrics.tps}/s` : ''}
                    </span>
                  )}
                  {hasTraceContent && !trayMinimized && (
                    <span className="inline-flex items-center text-[#64748B] dark:text-[#94A3B8] group-hover:text-[#0F172A] dark:group-hover:text-white transition-colors shrink-0">
                      {traceOpen ? (
                        <ChevronDown className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5" />
                      )}
                    </span>
                  )}
                </button>

                {/* Header Controls */}
                <div className="flex items-center gap-1 shrink-0">
                  {/* Compact view mode filter when expanded and trace has content */}
                  {!trayMinimized && traceOpen && streamSteps.length > 0 && streamThinking.trim() && (
                    <div className="hidden sm:inline-flex items-center p-0.5 mr-1 rounded-md bg-black/[0.045] dark:bg-white/[0.06] text-[10px]">
                      {(['live', 'steps', 'output'] as TraceViewMode[]).map((mode) => (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => setViewMode(mode)}
                          className={`px-1.5 py-0.5 rounded-[4px] font-medium capitalize transition-colors cursor-pointer ${
                            viewMode === mode
                              ? 'bg-white dark:bg-[#242B3D] text-[#0F172A] dark:text-white shadow-xs'
                              : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-white'
                          }`}
                        >
                          {mode}
                        </button>
                      ))}
                    </div>
                  )}

                  {(streamReply.trim() || streamThinking.trim()) && (
                    <button
                      type="button"
                      onClick={() => void handleCopy()}
                      title={copied ? 'Copied' : 'Copy output'}
                      className="p-1 rounded-md text-[#64748B] hover:text-[#0F172A] dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
                    >
                      {copied ? (
                        <Check className="w-3.5 h-3.5 text-emerald-500" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setTrayMinimized((v) => !v)}
                    title={trayMinimized ? 'Expand panel' : 'Minimize to bar'}
                    className="p-1 rounded-md text-[#64748B] hover:text-[#0F172A] dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
                  >
                    {trayMinimized ? (
                      <Maximize2 className="w-3 h-3" />
                    ) : (
                      <Minimize2 className="w-3 h-3" />
                    )}
                  </button>

                  {isBusy && onStopStream && (
                    <button
                      type="button"
                      onClick={onStopStream}
                      className="inline-flex items-center gap-1 h-6 px-2.5 rounded-md bg-rose-500/12 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 text-[11px] font-semibold transition-colors cursor-pointer"
                    >
                      <Square className="w-2.5 h-2.5 fill-current" />
                      <span>Stop</span>
                    </button>
                  )}

                  {!isBusy && onClearStream && (
                    <button
                      type="button"
                      onClick={onClearStream}
                      title="Dismiss (Esc)"
                      className="p-1 rounded-md text-[#64748B] hover:text-[#0F172A] dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Expanded Body — capped height with internal scrolling so it never crowds the viewport */}
              {!trayMinimized && (
                <div className="max-h-[38vh] flex flex-col overflow-hidden">
                  {/* Collapsible Step Timeline & Live Reasoning Stream */}
                  {traceOpen && hasTraceContent && (
                    <div
                      ref={traceScrollRef}
                      className="px-3 py-2.5 bg-black/[0.018] dark:bg-white/[0.02] border-b border-black/[0.05] dark:border-white/[0.06] max-h-44 overflow-y-auto space-y-2"
                    >
                      {streamSteps.length > 0 && viewMode !== 'output' && (
                        <div className="space-y-1">
                          {streamSteps.map((step) => {
                            const dur = stepDurations[step.id];
                            return (
                              <div
                                key={step.id}
                                className="flex items-start justify-between gap-2 text-[11px] leading-snug"
                              >
                                <div className="flex items-start gap-2 min-w-0">
                                  <span className="mt-0.5 shrink-0">
                                    {step.status === 'running' ? (
                                      <Loader2 className="w-3 h-3 text-[#2563EB] dark:text-[#60A5FA] animate-spin" />
                                    ) : step.status === 'error' ? (
                                      <AlertCircle className="w-3 h-3 text-amber-500" />
                                    ) : (
                                      <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                                    )}
                                  </span>
                                  <span className="font-medium text-[#1E293B] dark:text-[#E2E8F0] shrink-0">
                                    {step.label}
                                  </span>
                                  {step.detail && (
                                    <span className="text-[#64748B] dark:text-[#94A3B8] truncate">
                                      — {step.detail}
                                    </span>
                                  )}
                                </div>
                                {dur != null && (
                                  <span className="text-[10px] text-[#94A3B8] dark:text-[#64748B] tabular-nums shrink-0">
                                    {dur.toFixed(1)}s
                                  </span>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {parsedThought && viewMode !== 'steps' && (
                        <div className="pl-2.5 border-l-2 border-[#2563EB]/30 dark:border-[#60A5FA]/35 space-y-1.5 text-[11px] leading-relaxed text-[#475569] dark:text-[#94A3B8]">
                          {parsedThought.proseLines.length > 0 && (
                            <div className="space-y-0.5">
                              {parsedThought.proseLines.map((line, i) => (
                                <p key={i} className="break-words">
                                  {line}
                                </p>
                              ))}
                            </div>
                          )}
                          {parsedThought.hasJson && viewMode === 'live' && (
                            <div className="space-y-1.5">
                              {parsedThought.liveSummary && (
                                <p className="font-medium text-[#1E293B] dark:text-[#E2E8F0]">
                                  {parsedThought.liveSummary}
                                </p>
                              )}
                              {parsedThought.draftedTitles.length > 0 && (
                                <div className="flex flex-wrap gap-1">
                                  {parsedThought.draftedTitles.map((t, ti) => (
                                    <span
                                      key={ti}
                                      className="inline-flex items-center px-2 py-0.5 rounded-md bg-black/[0.045] dark:bg-white/[0.07] text-[10.5px] text-[#334155] dark:text-[#CBD5E1] max-w-[240px] truncate"
                                    >
                                      {t}
                                    </span>
                                  ))}
                                </div>
                              )}
                              {!parsedThought.liveSummary && parsedThought.draftedTitles.length === 0 && (
                                <span className="italic text-[#64748B] dark:text-[#94A3B8]">
                                  Structuring slide layout…
                                </span>
                              )}
                              {isBusy && (
                                <span className="inline-block w-1.5 h-3 ml-1 align-middle rounded-xs bg-[#2563EB]/80 dark:bg-[#60A5FA]/80 animate-pulse" />
                              )}
                            </div>
                          )}
                          {viewMode === 'output' && (
                            <pre className="text-[10.5px] leading-relaxed whitespace-pre-wrap break-words font-mono opacity-85">
                              {parsedThought.raw}
                            </pre>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Live Streaming Assistant Reply */}
                  {streamReply.trim() && (
                    <div
                      ref={replyScrollRef}
                      className="px-3.5 py-2.5 text-[12.5px] leading-relaxed text-[#0F172A] dark:text-[#E2E8F0] max-h-40 overflow-y-auto whitespace-pre-wrap break-words"
                    >
                      {streamReply}
                      {isBusy && (
                        <span className="inline-block w-1.5 h-3.5 ml-1 align-middle rounded-xs bg-[#2563EB] dark:bg-[#60A5FA] animate-pulse" />
                      )}
                    </div>
                  )}

                  {/* Compact Footer Actions after completion */}
                  {!isBusy && canRevert && onRevert && (
                    <div className="px-3 py-1.5 border-t border-black/[0.05] dark:border-white/[0.06] bg-black/[0.012] dark:bg-white/[0.015] flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-[#64748B] dark:text-[#94A3B8] truncate">
                        {showBeforeDiff ? 'Previewing previous version' : 'Applied to deck'}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {onToggleBeforeDiff && (
                          <button
                            type="button"
                            onClick={onToggleBeforeDiff}
                            className={`inline-flex items-center h-6 px-2.5 rounded-md font-medium transition-colors cursor-pointer ${
                              showBeforeDiff
                                ? 'bg-[#2563EB] text-white'
                                : 'text-[#0F172A] dark:text-[#E2E8F0] hover:bg-black/[0.06] dark:hover:bg-white/[0.08]'
                            }`}
                          >
                            {showBeforeDiff ? 'Show After' : 'Before / After'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={onRevert}
                          className="inline-flex items-center gap-1 h-6 px-2.5 rounded-md font-medium text-[#0F172A] dark:text-[#E2E8F0] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Undo</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
          </div>
        )}

        {/* Inline Composer Row — blended directly inside the same unified shell (zero gap, zero seam) */}
        <form
          onSubmit={handleSubmit}
          className={`w-full h-11 flex items-center gap-2 pl-1.5 pr-1.5 bg-transparent ${
            isMergedOpen ? 'border-t border-black/[0.05] dark:border-white/[0.06]' : ''
          }`}
        >
        {/* Minimal Slide / All toggle */}
        <div className="inline-flex items-center p-0.5 rounded-full bg-black/[0.045] dark:bg-white/[0.06] shrink-0">
          <button
            type="button"
            disabled={isBusy}
            onClick={() => setScope('single')}
            className={`h-7 px-2.5 rounded-full text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
              scope === 'single'
                ? 'bg-white dark:bg-[#242B3D] text-[#0F172A] dark:text-white shadow-xs'
                : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-white'
            }`}
          >
            Slide {activeSlideNumber}
          </button>
          <button
            type="button"
            disabled={isBusy}
            onClick={() => setScope('all')}
            className={`h-7 px-2.5 rounded-full text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
              scope === 'all'
                ? 'bg-white dark:bg-[#242B3D] text-[#0F172A] dark:text-white shadow-xs'
                : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-white'
            }`}
          >
            All
          </button>
        </div>

        {/* Clean single-line prompt input */}
        <input
          ref={inputRef}
          type="text"
          value={instruction}
          disabled={isBusy}
          onChange={(e) => setInstruction(e.target.value)}
          onKeyDown={handleInputKeyDown}
          placeholder={
            scope === 'single'
              ? `Edit Slide ${activeSlideNumber}, add slides, bring a 3D model, or ask…`
              : `Refine all ${totalSlides} slides, add slides, or ask a question…`
          }
          className="flex-1 min-w-0 bg-transparent px-1.5 text-[13px] text-[#0F172A] dark:text-[#F1F5F9] placeholder:text-[#8A94A6] dark:placeholder:text-[#747E92] focus:outline-none"
        />

        {/* Subtle 1-click revert when an edit just ran */}
        {canRevert && !isBusy && onRevert && (
          <button
            type="button"
            onClick={onRevert}
            title="Undo last AI edit"
            className="w-8 h-8 rounded-full flex items-center justify-center text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-white hover:bg-black/[0.06] dark:hover:bg-white/[0.08] transition-colors cursor-pointer shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        )}

        {/* Prominent Stop button while streaming OR round send button */}
        {isBusy && onStopStream ? (
          <button
            type="button"
            onClick={onStopStream}
            title="Stop generating (Esc)"
            aria-label="Stop generating"
            className="w-8 h-8 rounded-full bg-rose-500 hover:bg-rose-600 text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <Square className="w-3 h-3 fill-current" />
          </button>
        ) : (
          <button
            type="submit"
            disabled={isBusy || !instruction.trim()}
            aria-label="Apply AI edit"
            className="w-8 h-8 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-30 text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <ArrowUp className="w-4 h-4" />
          </button>
        )}
      </form>
      </div>
    </div>
  );
}
