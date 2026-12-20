import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowUp, BookmarkPlus, Loader2, RotateCcw, Scissors, Sparkles } from 'lucide-react';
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

const QUICK_REWRITE_ACTIONS = [
  { label: 'Tighten', prompt: 'Make this slide more concise and punchy without losing key meaning.' },
  { label: 'Expand', prompt: 'Add richer concrete detail and clarity to this slide.' },
  { label: 'Simplify', prompt: 'Rewrite this slide in simpler, beginner-friendly language.' },
  { label: 'Example', prompt: 'Add a clear, realistic everyday example to this slide.' },
  { label: 'Quiz', prompt: 'Convert this slide into an interactive quiz question with 4 options.' },
];

const SINGLE_IDEAS = [
  'Convert this slide into an interactive quiz',
  'Turn this slide into a two-speaker dialogue',
  'Visualize this slide as a flow diagram',
  'Add a clean syntax-highlighted code example',
  'Visualize this slide as a clean data chart',
  'Add a visual illustration to this slide',
  'Make the copy sharper and easier to teach',
];

const RANGE_IDEAS = [
  'Simplify these slides for beginners with clear examples',
  'Convert these slides into a step-by-step practice sequence',
  'Translate these slides to Spanish',
  'Make these slides more concise and visual',
];

const ALL_IDEAS = [
  'Translate the entire deck to Spanish',
  'Add an interactive quiz slide before the conclusion',
  'Make the entire presentation more concise',
  'Rewrite the whole deck as an engaging guided lesson',
];

/**
 * Sleek single-row AI command dock aligned cleanly directly beneath the 16:9 slide canvas.
 * Supports Single Slide, Slide Range (e.g. 2-5), and All Slides scopes, plus 1-click Revert.
 */
export function SlideAgentBar({
  activeSlideNumber,
  totalSlides,
  isBusy,
  lastSummary,
  canRevert = false,
  onRevert,
  onQuickSnapshot,
  densityNotice,
  onAutoSplit,
  onTightenWithAi,
  onSubmit,
}: SlideAgentBarProps) {
  const [scope, setScope] = useState<SlideAgentScope>('single');
  const [rangeStart, setRangeStart] = useState(1);
  const [rangeEnd, setRangeEnd] = useState(Math.min(3, Math.max(1, totalSlides)));
  const [instruction, setInstruction] = useState('');
  const [showIdeas, setShowIdeas] = useState(false);
  const ideasRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setRangeStart((s) => Math.max(1, Math.min(totalSlides, s)));
    setRangeEnd((e) => Math.max(1, Math.min(totalSlides, e)));
  }, [totalSlides]);

  useEffect(() => {
    if (!showIdeas) return;
    const onDown = (e: MouseEvent) => {
      if (ideasRef.current && !ideasRef.current.contains(e.target as Node)) {
        setShowIdeas(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [showIdeas]);

  const normalizedRange = () => {
    const a = Math.max(1, Math.min(totalSlides, rangeStart));
    const b = Math.max(1, Math.min(totalSlides, rangeEnd));
    return { start: Math.min(a, b), end: Math.max(a, b) };
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const clean = instruction.trim();
    if (!clean || isBusy) return;
    setInstruction('');
    setShowIdeas(false);
    await onSubmit(clean, scope, scope === 'range' ? normalizedRange() : undefined);
  };

  const ideas =
    scope === 'single' ? SINGLE_IDEAS : scope === 'range' ? RANGE_IDEAS : ALL_IDEAS;

  return (
    <div className="w-full space-y-1.5">
      {/* Quiet Smart Density Guard (appears only on genuinely dense slides) */}
      {densityNotice && !isBusy && (
        <div className="px-2.5 py-1.5 rounded-[9px] bg-amber-500/10 dark:bg-amber-400/10 border border-amber-500/20 flex items-center justify-between gap-2 text-[11.5px] text-amber-800 dark:text-amber-200">
          <span className="truncate">{densityNotice.reason}</span>
          <div className="flex items-center gap-2 shrink-0">
            {densityNotice.canSplit && onAutoSplit && (
              <button
                type="button"
                onClick={onAutoSplit}
                className="font-semibold hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <Scissors className="w-3 h-3" />
                <span>Split into 2</span>
              </button>
            )}
            {onTightenWithAi && (
              <button
                type="button"
                onClick={onTightenWithAi}
                className="font-semibold text-[#2563EB] dark:text-[#60A5FA] hover:underline cursor-pointer"
              >
                Tighten with AI
              </button>
            )}
          </div>
        </div>
      )}

      {/* Subtle 1-click contextual slide actions */}
      {!isBusy && scope === 'single' && (
        <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
          {QUICK_REWRITE_ACTIONS.map((action) => (
            <button
              key={action.label}
              type="button"
              onClick={() => void onSubmit(action.prompt, 'single')}
              className="h-6 px-2.5 rounded-full text-[10.5px] font-medium text-[#525A69] dark:text-[#9CA3B4] bg-black/[0.04] dark:bg-white/[0.05] hover:bg-[#2563EB]/12 hover:text-[#2563EB] dark:hover:bg-[#3B82F6]/20 dark:hover:text-[#93C5FD] transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {action.label}
            </button>
          ))}
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="w-full flex items-center gap-2 p-1.5 rounded-[12px] bg-white dark:bg-[#171B26] border border-black/[0.08] dark:border-white/[0.1] shadow-[0_8px_24px_rgba(15,23,42,0.07)] dark:shadow-[0_10px_28px_rgba(0,0,0,0.34)] focus-within:border-[#2563EB]/60 dark:focus-within:border-[#60A5FA]/60 transition-colors"
      >
        {/* Compact scope switcher: Single | Range | All */}
        <div className="inline-flex items-center p-0.5 rounded-[8px] bg-black/[0.045] dark:bg-white/[0.06] shrink-0">
          <button
            type="button"
            disabled={isBusy}
            onClick={() => setScope('single')}
            className={`h-7 px-2 rounded-[6px] text-[11.5px] font-medium transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
              scope === 'single'
                ? 'bg-white dark:bg-[#242B3D] text-[#181B20] dark:text-[#F8FAFC] shadow-xs'
                : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#181B20] dark:hover:text-white'
            }`}
          >
            Slide {activeSlideNumber}
          </button>
          {totalSlides > 2 && (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => {
                setScope('range');
                setRangeStart(activeSlideNumber);
                setRangeEnd(Math.min(totalSlides, activeSlideNumber + 2));
              }}
              className={`h-7 px-2 rounded-[6px] text-[11.5px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                scope === 'range'
                  ? 'bg-white dark:bg-[#242B3D] text-[#181B20] dark:text-[#F8FAFC] shadow-xs'
                  : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#181B20] dark:hover:text-white'
              }`}
            >
              Range
            </button>
          )}
          <button
            type="button"
            disabled={isBusy}
            onClick={() => setScope('all')}
            className={`h-7 px-2 rounded-[6px] text-[11.5px] font-medium transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
              scope === 'all'
                ? 'bg-white dark:bg-[#242B3D] text-[#181B20] dark:text-[#F8FAFC] shadow-xs'
                : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#181B20] dark:hover:text-white'
            }`}
          >
            All ({totalSlides})
          </button>
        </div>

        {/* Inline numeric range selector when Range scope is active */}
        {scope === 'range' && (
          <div className="inline-flex items-center gap-1 shrink-0 text-[11px] text-[#64748B] dark:text-[#94A3B8]">
            <input
              type="number"
              min={1}
              max={totalSlides}
              value={rangeStart}
              disabled={isBusy}
              aria-label="Range start slide"
              onChange={(e) => setRangeStart(Math.max(1, Math.min(totalSlides, Number(e.target.value) || 1)))}
              className="w-10 h-7 px-1 text-center rounded-[6px] bg-black/[0.045] dark:bg-white/[0.07] text-[#181B20] dark:text-[#F8FAFC] font-mono tabular-nums text-[11.5px] focus:outline-none focus:ring-1 focus:ring-[#2563EB]"
            />
            <span>–</span>
            <input
              type="number"
              min={1}
              max={totalSlides}
              value={rangeEnd}
              disabled={isBusy}
              aria-label="Range end slide"
              onChange={(e) => setRangeEnd(Math.max(1, Math.min(totalSlides, Number(e.target.value) || 1)))}
              className="w-10 h-7 px-1 text-center rounded-[6px] bg-black/[0.045] dark:bg-white/[0.07] text-[#181B20] dark:text-[#F8FAFC] font-mono tabular-nums text-[11.5px] focus:outline-none focus:ring-1 focus:ring-[#2563EB]"
            />
          </div>
        )}

        {/* Clean single-line prompt input */}
        <input
          type="text"
          value={instruction}
          disabled={isBusy}
          onChange={(e) => setInstruction(e.target.value)}
          placeholder={
            scope === 'single'
              ? `Edit Slide ${activeSlideNumber} (e.g. "turn into a quiz", "add a flow diagram", "insert slide after")…`
              : scope === 'range'
                ? `Edit Slides ${normalizedRange().start}–${normalizedRange().end}…`
                : `Update all ${totalSlides} slides (e.g. "translate to Spanish", "add a quiz at the end")…`
          }
          className="flex-1 min-w-0 bg-transparent px-1.5 text-[13px] text-[#181B20] dark:text-[#ECEFF4] placeholder:text-[#7A8291] dark:placeholder:text-[#7D8596] focus:outline-none"
        />

        {/* Quiet upward popover for quick ideas (zero clutter when closed) */}
        <div className="relative shrink-0" ref={ideasRef}>
          <button
            type="button"
            disabled={isBusy}
            onClick={() => setShowIdeas((v) => !v)}
            title="Quick AI actions"
            className={`w-8 h-8 rounded-[8px] flex items-center justify-center transition-colors cursor-pointer ${
              showIdeas
                ? 'bg-[#2563EB]/10 dark:bg-[#3B82F6]/20 text-[#2563EB] dark:text-[#60A5FA]'
                : 'text-[#64748B] dark:text-[#94A3B8] hover:bg-black/[0.05] dark:hover:bg-white/[0.07]'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
          </button>

          {showIdeas && (
            <div className="absolute right-0 bottom-10 z-40 w-72 p-1 rounded-[10px] bg-white dark:bg-[#1B202C] border border-black/[0.09] dark:border-white/[0.11] shadow-xl">
              {ideas.map((idea) => (
                <button
                  key={idea}
                  type="button"
                  onClick={() => {
                    setShowIdeas(false);
                    void onSubmit(idea, scope, scope === 'range' ? normalizedRange() : undefined);
                  }}
                  className="w-full text-left px-2.5 py-1.5 rounded-[7px] text-[12px] text-[#181B20] dark:text-[#ECEFF4] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] transition-colors cursor-pointer"
                >
                  {idea}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Clean submit button */}
        <button
          type="submit"
          disabled={isBusy || !instruction.trim()}
          title="Apply AI edit"
          className="w-8 h-8 rounded-[8px] bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-35 text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
        >
          {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ArrowUp className="w-3.5 h-3.5" />}
        </button>
      </form>

      {/* Instant AI Change Preview & 1-Click Revert bar */}
      {lastSummary && (
        <div className="px-2 flex items-center justify-between gap-3 text-[11.5px] text-[#64748B] dark:text-[#8E95A5]">
          <span className="truncate">{lastSummary}</span>
          {canRevert && !isBusy && (
            <div className="flex items-center gap-2.5 shrink-0">
              {onRevert && (
                <button
                  type="button"
                  onClick={onRevert}
                  className="inline-flex items-center gap-1 font-medium text-[#181B20] dark:text-[#ECEFF4] hover:text-[#2563EB] dark:hover:text-[#60A5FA] transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Revert</span>
                </button>
              )}
              {onQuickSnapshot && (
                <button
                  type="button"
                  onClick={onQuickSnapshot}
                  className="inline-flex items-center gap-1 font-medium hover:text-[#181B20] dark:hover:text-[#ECEFF4] transition-colors cursor-pointer"
                >
                  <BookmarkPlus className="w-3 h-3" />
                  <span>Snapshot</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
