/**
 * SlideAgentBar
 * Smart, calm inline AI composer docked directly beneath the 16:9 slide canvas.
 * Streams live Thinking trace, crisp prose answers, and live slide drafting progress
 * right above the pill composer, with 1-click Stop and Undo/Revert.
 *
 * Module guideline: Keep this file focused and strictly under 700 lines of code.
 */

import { useState, type FormEvent } from 'react';
import {
  ArrowUp,
  Brain,
  ChevronDown,
  ChevronRight,
  RotateCcw,
  Scissors,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import type { SlideAgentScope } from '../slideTypes';

interface SlideAgentBarProps {
  activeSlideNumber: number;
  totalSlides: number;
  isBusy: boolean;
  lastSummary: string | null;
  streamStatus?: string | null;
  streamThinking?: string;
  streamReply?: string;
  streamSlideCount?: number;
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
  streamThinking = '',
  streamReply = '',
  streamSlideCount = 0,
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
  const [showThinking, setShowThinking] = useState(false);

  const hasStreamTray = Boolean(
    isBusy || streamReply.trim() || streamThinking.trim() || streamStatus
  );

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const clean = instruction.trim();
    if (!clean || isBusy) return;
    setInstruction('');
    setShowThinking(false);
    await onSubmit(clean, scope);
  };

  return (
    <div className="w-full space-y-2">
      {/* Live Streaming Agent Tray (Thinking + Prose Reply + Live Slide Progress) */}
      {hasStreamTray && (
        <div className="w-full rounded-2xl bg-white/95 dark:bg-[#171B26]/95 border border-black/[0.07] dark:border-white/[0.09] shadow-[0_10px_30px_rgba(15,23,42,0.08)] dark:shadow-[0_14px_34px_rgba(0,0,0,0.42)] px-3.5 py-2.5 text-[12px] backdrop-blur-md">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={`inline-flex items-center gap-1.5 text-[11px] font-semibold ${
                  isBusy
                    ? 'text-[#2563EB] dark:text-[#60A5FA]'
                    : 'text-[#0F172A] dark:text-[#E2E8F0]'
                }`}
              >
                <Sparkles className={`w-3.5 h-3.5 shrink-0 ${isBusy ? 'animate-pulse' : ''}`} />
                <span className="truncate">
                  {streamStatus || (isBusy ? 'Thinking…' : 'Slide Agent')}
                </span>
              </span>

              {streamSlideCount > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 text-[10.5px] font-medium tabular-nums shrink-0">
                  {streamSlideCount} slide{streamSlideCount === 1 ? '' : 's'} drafted
                </span>
              )}

              {streamThinking.trim() && (
                <button
                  type="button"
                  onClick={() => setShowThinking((v) => !v)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/[0.045] dark:bg-white/[0.07] text-[10.5px] font-medium text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-white transition-colors cursor-pointer shrink-0"
                >
                  <Brain className="w-3 h-3" />
                  <span>Thinking</span>
                  {showThinking ? (
                    <ChevronDown className="w-3 h-3" />
                  ) : (
                    <ChevronRight className="w-3 h-3" />
                  )}
                </button>
              )}
            </div>

            {!isBusy && onClearStream && (
              <button
                type="button"
                onClick={onClearStream}
                title="Dismiss response"
                className="p-1 rounded-full text-[#64748B] hover:text-[#0F172A] dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {showThinking && streamThinking.trim() && (
            <div className="mt-2 px-2.5 py-2 rounded-xl bg-black/[0.03] dark:bg-white/[0.04] border border-black/[0.05] dark:border-white/[0.06] text-[11px] leading-relaxed text-[#475569] dark:text-[#94A3B8] max-h-28 overflow-y-auto whitespace-pre-wrap">
              {streamThinking}
            </div>
          )}

          {streamReply.trim() && (
            <div className="mt-1.5 text-[12.5px] leading-relaxed text-[#1E293B] dark:text-[#E2E8F0] max-h-36 overflow-y-auto whitespace-pre-wrap">
              {streamReply}
              {isBusy && (
                <span className="inline-block w-1.5 h-3.5 ml-1 align-middle rounded-sm bg-[#2563EB] dark:bg-[#60A5FA] animate-pulse" />
              )}
            </div>
          )}
        </div>
      )}

      {/* Quiet density guard only when a slide genuinely overflows */}
      {densityNotice && !isBusy && (
        <div className="px-3 py-1.5 rounded-full bg-amber-500/10 dark:bg-amber-400/10 flex items-center justify-between gap-3 text-[11px] text-amber-800 dark:text-amber-200">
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
              ? `Ask AI to edit Slide ${activeSlideNumber}, add slides, or critique…`
              : `Ask AI to update or refine all ${totalSlides} slides…`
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

        {/* Stop button while streaming OR round send button */}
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
