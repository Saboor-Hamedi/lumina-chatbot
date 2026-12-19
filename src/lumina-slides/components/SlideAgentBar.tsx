import { useState, type FormEvent } from 'react';
import { ArrowUp, Layers, Loader2, Sparkles, Square } from 'lucide-react';
import type { SlideAgentScope } from '../slideTypes';

interface SlideAgentBarProps {
  activeSlideNumber: number;
  totalSlides: number;
  isBusy: boolean;
  lastSummary: string | null;
  onSubmit: (instruction: string, scope: SlideAgentScope) => Promise<void>;
}

const SINGLE_SUGGESTIONS = [
  'Convert this slide to KPI metrics',
  'Make copy sharper and more executive',
  'Turn into a 4-step roadmap',
  'Split into a two-column comparison',
];

const ALL_SUGGESTIONS = [
  'Expand deck to 15 detailed slides',
  'Make the entire deck more concise',
  'Add concrete metrics and examples',
  'Rewrite for an investor audience',
];

/**
 * Docked AI Slide Agent prompt bar allowing the user to update either the
 * currently selected slide OR the entire presentation deck in one request.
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

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const clean = instruction.trim();
    if (!clean || isBusy) return;
    setInstruction('');
    await onSubmit(clean, scope);
  };

  const quickPrompts = scope === 'single' ? SINGLE_SUGGESTIONS : ALL_SUGGESTIONS;

  return (
    <div className="border-t border-black/[0.07] dark:border-white/[0.08] bg-white dark:bg-[#161A24] px-4 py-3">
      <div className="max-w-[920px] mx-auto space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center p-0.5 rounded-[8px] bg-black/[0.045] dark:bg-white/[0.06]">
            <button
              type="button"
              onClick={() => setScope('single')}
              disabled={isBusy}
              className={`px-2.5 py-1 rounded-[6px] text-[11.5px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                scope === 'single'
                  ? 'bg-white dark:bg-[#23293A] text-[#181B20] dark:text-[#F8FAFC] shadow-xs'
                  : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#181B20] dark:hover:text-white'
              }`}
            >
              <Square className="w-3 h-3" />
              <span>This Slide (#{activeSlideNumber})</span>
            </button>
            <button
              type="button"
              onClick={() => setScope('all')}
              disabled={isBusy}
              className={`px-2.5 py-1 rounded-[6px] text-[11.5px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                scope === 'all'
                  ? 'bg-white dark:bg-[#23293A] text-[#181B20] dark:text-[#F8FAFC] shadow-xs'
                  : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#181B20] dark:hover:text-white'
              }`}
            >
              <Layers className="w-3 h-3" />
              <span>All Slides ({totalSlides})</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto">
            {quickPrompts.map((chip) => (
              <button
                key={chip}
                type="button"
                disabled={isBusy}
                onClick={() => void onSubmit(chip, scope)}
                className="px-2 py-1 rounded-[6px] text-[11px] text-[#525A69] dark:text-[#9CA3B4] hover:text-[#181B20] dark:hover:text-white bg-black/[0.035] dark:bg-white/[0.05] hover:bg-black/[0.06] dark:hover:bg-white/[0.09] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                {chip}
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex items-center gap-2">
          <div className="flex-1 flex items-center gap-2 px-3 py-2 rounded-[10px] border border-black/[0.1] dark:border-white/[0.11] bg-[#F8FAFC] dark:bg-[#11151E] focus-within:border-[#2563EB] dark:focus-within:border-[#60A5FA] transition-colors">
            <Sparkles className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA] shrink-0" />
            <input
              type="text"
              value={instruction}
              disabled={isBusy}
              onChange={(e) => setInstruction(e.target.value)}
              placeholder={
                scope === 'single'
                  ? `Ask Lumina Agent to update Slide ${activeSlideNumber} (e.g., "add 3 revenue metrics" or "make this a comparison table")...`
                  : `Ask Lumina Agent to update all ${totalSlides} slides (e.g., "expand to 20 slides" or "tighten for an executive boardroom")...`
              }
              className="flex-1 bg-transparent text-[13px] text-[#181B20] dark:text-[#ECEFF4] placeholder:text-[#64748B] dark:placeholder:text-[#7E8696] focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={isBusy || !instruction.trim()}
            className="h-9 px-4 rounded-[10px] bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-45 text-white text-[12.5px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {isBusy ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Updating…</span>
              </>
            ) : (
              <>
                <ArrowUp className="w-3.5 h-3.5" />
                <span>Apply</span>
              </>
            )}
          </button>
        </form>

        {lastSummary && (
          <div className="text-[11.5px] text-[#525A69] dark:text-[#94A3B8] truncate">
            {lastSummary}
          </div>
        )}
      </div>
    </div>
  );
}
