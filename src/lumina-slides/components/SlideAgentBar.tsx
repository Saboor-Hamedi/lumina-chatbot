/**
 * SlideAgentBar
 * Antigravity-inspired inline AI composer docked beneath the 16:9 slide canvas.
 * Shows live collapsible Thought Process (step timeline + elapsed timer + model reasoning),
 * live streaming prose replies with typing caret, live slide drafting count, and immediate Stop.
 *
 * Module guideline: Keep this file focused and strictly under 700 lines of code.
 */

import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  Loader2,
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

export function SlideAgentBar({
  activeSlideNumber,
  totalSlides,
  isBusy,
  streamStatus,
  streamSteps = [],
  streamThinking = '',
  streamReply = '',
  streamSlideCount = 0,
  streamStartedAt = null,
  onStopStream,
  onClearStream,
  canRevert = false,
  onRevert,
  densityNotice,
  onAutoSplit,
  onTightenWithAi,
  onSubmit,
}: SlideAgentBarProps) {
  const [scope, setScope] = useState<'single' | 'all'>('single');
  const [instruction, setInstruction] = useState('');
  const [traceOpen, setTraceOpen] = useState(true);
  const [elapsedSec, setElapsedSec] = useState(0);

  const traceScrollRef = useRef<HTMLDivElement | null>(null);
  const replyScrollRef = useRef<HTMLDivElement | null>(null);

  // Live elapsed timer while running
  useEffect(() => {
    if (!isBusy || !streamStartedAt) return;
    setElapsedSec(Math.max(0, (Date.now() - streamStartedAt) / 1000));
    const timer = setInterval(() => {
      setElapsedSec(Math.max(0, (Date.now() - streamStartedAt) / 1000));
    }, 200);
    return () => clearInterval(timer);
  }, [isBusy, streamStartedAt]);

  // Auto-open trace when a new run starts; gently collapse once final reply completes
  useEffect(() => {
    if (isBusy) {
      setTraceOpen(true);
    } else if (streamReply.trim()) {
      setTraceOpen(false);
    }
  }, [isBusy, streamReply]);

  // Keep trace and reply scrolled cleanly to bottom while streaming (no scrollIntoView viewport jump)
  useEffect(() => {
    const el = traceScrollRef.current;
    if (el && traceOpen) el.scrollTop = el.scrollHeight;
  }, [streamThinking, streamSteps, traceOpen]);

  useEffect(() => {
    const el = replyScrollRef.current;
    if (el && isBusy) el.scrollTop = el.scrollHeight;
  }, [streamReply, isBusy]);

  const hasTraceContent = streamSteps.length > 0 || Boolean(streamThinking.trim());
  const hasStreamTray = Boolean(
    isBusy || streamReply.trim() || hasTraceContent || streamStatus
  );

  const runningStep = streamSteps.find((s) => s.status === 'running');
  const headerHeadline = isBusy
    ? runningStep?.label || streamStatus || 'Working…'
    : streamSteps.some((s) => s.status === 'error')
      ? 'Finished with notice'
      : 'Thought process';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const clean = instruction.trim();
    if (!clean || isBusy) return;
    setInstruction('');
    setTraceOpen(true);
    await onSubmit(clean, scope);
  };

  return (
    <div className="w-full space-y-2">
      {/* Antigravity-style Live Activity & Response Tray */}
      {hasStreamTray && (
        <div className="w-full rounded-xl bg-white/95 dark:bg-[#151923]/95 border border-black/[0.08] dark:border-white/[0.09] shadow-[0_8px_24px_rgba(15,23,42,0.08)] dark:shadow-[0_12px_28px_rgba(0,0,0,0.42)] overflow-hidden text-[12px] backdrop-blur-md">
          {/* Header Row */}
          <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-black/[0.05] dark:border-white/[0.06]">
            <button
              type="button"
              onClick={() => setTraceOpen((v) => !v)}
              className="flex items-center gap-2 min-w-0 text-left cursor-pointer group"
            >
              {isBusy ? (
                <Loader2 className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA] animate-spin shrink-0" />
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
              {streamSlideCount > 0 && (
                <span className="text-[10.5px] font-medium text-emerald-700 dark:text-emerald-300 tabular-nums shrink-0">
                  · {streamSlideCount} slide{streamSlideCount === 1 ? '' : 's'}
                </span>
              )}
              {hasTraceContent && (
                <span className="inline-flex items-center gap-0.5 text-[10.5px] text-[#64748B] dark:text-[#94A3B8] group-hover:text-[#0F172A] dark:group-hover:text-white transition-colors shrink-0">
                  {traceOpen ? (
                    <ChevronDown className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5" />
                  )}
                </span>
              )}
            </button>

            <div className="flex items-center gap-1.5 shrink-0">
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
                  title="Dismiss"
                  className="p-1 rounded-md text-[#64748B] hover:text-[#0F172A] dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Collapsible Step Timeline & Reasoning Stream */}
          {traceOpen && hasTraceContent && (
            <div
              ref={traceScrollRef}
              className="px-3 py-2 bg-black/[0.018] dark:bg-white/[0.02] border-b border-black/[0.05] dark:border-white/[0.06] max-h-36 overflow-y-auto space-y-1.5"
            >
              {streamSteps.length > 0 && (
                <div className="space-y-1">
                  {streamSteps.map((step) => (
                    <div key={step.id} className="flex items-start gap-2 text-[11px] leading-snug">
                      <span className="mt-0.5 shrink-0">
                        {step.status === 'running' ? (
                          <Loader2 className="w-3 h-3 text-[#2563EB] dark:text-[#60A5FA] animate-spin" />
                        ) : step.status === 'error' ? (
                          <AlertCircle className="w-3 h-3 text-amber-500" />
                        ) : (
                          <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                        )}
                      </span>
                      <span className="font-medium text-[#1E293B] dark:text-[#E2E8F0]">
                        {step.label}
                      </span>
                      {step.detail && (
                        <span className="text-[#64748B] dark:text-[#94A3B8] truncate">
                          — {step.detail}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {streamThinking.trim() && (
                <div className="pl-2.5 border-l-2 border-[#2563EB]/30 dark:border-[#60A5FA]/30 text-[11px] leading-relaxed text-[#475569] dark:text-[#94A3B8] whitespace-pre-wrap font-mono">
                  {streamThinking.trim()}
                </div>
              )}
            </div>
          )}

          {/* Live Streaming Assistant Reply */}
          {streamReply.trim() && (
            <div
              ref={replyScrollRef}
              className="px-3 py-2.5 text-[12.5px] leading-relaxed text-[#0F172A] dark:text-[#E2E8F0] max-h-36 overflow-y-auto whitespace-pre-wrap"
            >
              {streamReply}
              {isBusy && (
                <span className="inline-block w-1.5 h-3.5 ml-1 align-middle rounded-xs bg-[#2563EB] dark:bg-[#60A5FA] animate-pulse" />
              )}
            </div>
          )}
        </div>
      )}

      {/* Quiet density guard only when a slide genuinely overflows */}
      {densityNotice && !isBusy && (
        <div className="px-3 py-1.5 rounded-lg bg-amber-500/10 dark:bg-amber-400/10 flex items-center justify-between gap-3 text-[11px] text-amber-800 dark:text-amber-200">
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

      <form
        onSubmit={handleSubmit}
        className="w-full h-11 flex items-center gap-2 pl-1.5 pr-1.5 rounded-full bg-white dark:bg-[#171B26] shadow-[0_8px_28px_rgba(15,23,42,0.09)] dark:shadow-[0_12px_32px_rgba(0,0,0,0.38)] ring-1 ring-black/[0.06] dark:ring-white/[0.08] focus-within:ring-[#2563EB]/50 dark:focus-within:ring-[#60A5FA]/50 transition-all"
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
          type="text"
          value={instruction}
          disabled={isBusy}
          onChange={(e) => setInstruction(e.target.value)}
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
            title="Stop generating"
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
  );
}
