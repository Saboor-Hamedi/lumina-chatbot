/**
 * SlideAgentBar
 * Minimal, calm inline AI composer docked directly beneath the 16:9 slide canvas.
 * Keeps only essential controls: Slide/All scope toggle, clean input, Undo/Revert,
 * and a round submit button.
 *
 * Module guideline: Keep this file focused and strictly under 700 lines of code.
 */

import { useState, type FormEvent } from 'react';
import { ArrowUp, Loader2, RotateCcw, Scissors } from 'lucide-react';
import type { SlideAgentScope } from '../slideTypes';

interface SlideAgentBarProps {
  activeSlideNumber: number;
  totalSlides: number;
  isBusy: boolean;
  lastSummary: string | null;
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
  lastSummary,
  canRevert = false,
  onRevert,
  densityNotice,
  onAutoSplit,
  onTightenWithAi,
  onSubmit,
}: SlideAgentBarProps) {
  const [scope, setScope] = useState<'single' | 'all'>('single');
  const [instruction, setInstruction] = useState('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const clean = instruction.trim();
    if (!clean || isBusy) return;
    setInstruction('');
    await onSubmit(clean, scope);
  };

  return (
    <div className="w-full space-y-1.5">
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
              ? `Ask AI to edit Slide ${activeSlideNumber} or add a slide…`
              : `Ask AI to update all ${totalSlides} slides…`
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

        {/* Round send button */}
        <button
          type="submit"
          disabled={isBusy || !instruction.trim()}
          aria-label="Apply AI edit"
          className="w-8 h-8 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-30 text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
        >
          {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ArrowUp className="w-4 h-4" />}
        </button>
      </form>
    </div>
  );
}
