import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowUp, Loader2, Sparkles } from 'lucide-react';
import type { SlideAgentScope } from '../slideTypes';

interface SlideAgentBarProps {
  activeSlideNumber: number;
  totalSlides: number;
  isBusy: boolean;
  lastSummary: string | null;
  onSubmit: (instruction: string, scope: SlideAgentScope) => Promise<void>;
}

const SINGLE_IDEAS = [
  'Add a visual illustration to this slide',
  'Convert this slide into 3 KPI metrics',
  'Make the copy sharper and more executive',
  'Turn this into a 4-step roadmap',
];

const ALL_IDEAS = [
  'Add visuals across key slides in this deck',
  'Make the entire presentation more concise',
  'Expand this deck to 15 detailed slides',
  'Rewrite the whole deck for investors',
];

/**
 * Sleek single-row AI command dock aligned cleanly directly beneath the 16:9 slide canvas.
 * Lets the user update either the active slide or the entire deck without visual clutter.
 */
export function SlideAgentBar({
  activeSlideNumber,
  totalSlides,
  isBusy,
  lastSummary,
  onSubmit,
}: SlideAgentBarProps) {
  const [scope, setScope] = useState<SlideAgentScope>('single');
  const [instruction, setInstruction] = useState('');
  const [showIdeas, setShowIdeas] = useState(false);
  const ideasRef = useRef<HTMLDivElement>(null);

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

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const clean = instruction.trim();
    if (!clean || isBusy) return;
    setInstruction('');
    setShowIdeas(false);
    await onSubmit(clean, scope);
  };

  const ideas = scope === 'single' ? SINGLE_IDEAS : ALL_IDEAS;

  return (
    <div className="w-full space-y-1.5">
      <form
        onSubmit={handleSubmit}
        className="w-full flex items-center gap-2 p-1.5 rounded-[12px] bg-white dark:bg-[#171B26] border border-black/[0.08] dark:border-white/[0.1] shadow-[0_8px_24px_rgba(15,23,42,0.07)] dark:shadow-[0_10px_28px_rgba(0,0,0,0.34)] focus-within:border-[#2563EB]/60 dark:focus-within:border-[#60A5FA]/60 transition-colors"
      >
        {/* Compact scope switcher */}
        <div className="inline-flex items-center p-0.5 rounded-[8px] bg-black/[0.045] dark:bg-white/[0.06] shrink-0">
          <button
            type="button"
            disabled={isBusy}
            onClick={() => setScope('single')}
            className={`h-7 px-2.5 rounded-[6px] text-[11.5px] font-medium transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
              scope === 'single'
                ? 'bg-white dark:bg-[#242B3D] text-[#181B20] dark:text-[#F8FAFC] shadow-xs'
                : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#181B20] dark:hover:text-white'
            }`}
          >
            Slide {activeSlideNumber}
          </button>
          <button
            type="button"
            disabled={isBusy}
            onClick={() => setScope('all')}
            className={`h-7 px-2.5 rounded-[6px] text-[11.5px] font-medium transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
              scope === 'all'
                ? 'bg-white dark:bg-[#242B3D] text-[#181B20] dark:text-[#F8FAFC] shadow-xs'
                : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#181B20] dark:hover:text-white'
            }`}
          >
            All ({totalSlides})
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
              ? `Ask AI to edit Slide ${activeSlideNumber} or add an image…`
              : `Ask AI to update all ${totalSlides} slides…`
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
            <div className="absolute right-0 bottom-10 z-40 w-64 p-1 rounded-[10px] bg-white dark:bg-[#1B202C] border border-black/[0.09] dark:border-white/[0.11] shadow-xl">
              {ideas.map((idea) => (
                <button
                  key={idea}
                  type="button"
                  onClick={() => {
                    setShowIdeas(false);
                    void onSubmit(idea, scope);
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

      {lastSummary && (
        <div className="px-2 text-[11px] text-[#64748B] dark:text-[#8E95A5] truncate">
          {lastSummary}
        </div>
      )}
    </div>
  );
}
