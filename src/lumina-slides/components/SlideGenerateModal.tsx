import { useState, type FormEvent } from 'react';
import { Loader2, Sparkles, X } from 'lucide-react';
import type { SlideTemplateId } from '../slideTypes';
import { SLIDE_TEMPLATES } from '../data/slideTemplates';

interface SlideGenerateModalProps {
  initialTemplateId: SlideTemplateId;
  isBusy: boolean;
  onGenerate: (params: {
    prompt: string;
    slideCount: number;
    templateId: SlideTemplateId;
  }) => Promise<void>;
  onClose: () => void;
}

const SLIDE_COUNT_PRESETS = [6, 10, 15, 20];

export function SlideGenerateModal({
  initialTemplateId,
  isBusy,
  onGenerate,
  onClose,
}: SlideGenerateModalProps) {
  const [prompt, setPrompt] = useState('');
  const [slideCount, setSlideCount] = useState(10);
  const [templateId, setTemplateId] = useState<SlideTemplateId>(initialTemplateId);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const clean = prompt.trim();
    if (!clean || isBusy) return;
    await onGenerate({ prompt: clean, slideCount, templateId });
  };

  return (
    <div
      className="fixed inset-0 z-[130] bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Generate presentation deck"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[540px] rounded-[14px] bg-white dark:bg-[#171B26] border border-black/[0.09] dark:border-white/[0.1] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 flex items-center justify-between border-b border-black/[0.06] dark:border-white/[0.08]">
          <div>
            <h2 className="text-[15px] font-semibold text-[#181B20] dark:text-[#F8FAFC]">
              Create AI Presentation & PDF Deck
            </h2>
            <p className="text-[12px] text-[#64748B] dark:text-[#94A3B8] mt-0.5">
              Generate 3 to 25 structured slides ready for live editing and PDF export.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-[8px] flex items-center justify-center text-[#64748B] hover:text-[#181B20] dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <label className="block space-y-1.5">
            <span className="text-[12px] font-medium text-[#374151] dark:text-[#CBD5E1]">
              Topic & Audience
            </span>
            <textarea
              rows={3}
              required
              disabled={isBusy}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="e.g., Series A pitch deck for an offline-first AI research platform with market sizing, architecture, traction metrics, and 12-month roadmap"
              className="w-full rounded-[10px] px-3 py-2.5 text-[13px] bg-[#F8FAFC] dark:bg-[#11151E] border border-black/[0.1] dark:border-white/[0.11] text-[#181B20] dark:text-[#ECEFF4] placeholder:text-[#64748B] focus:outline-none focus:border-[#2563EB] dark:focus:border-[#60A5FA] resize-none"
            />
          </label>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-medium text-[#374151] dark:text-[#CBD5E1]">
                Slide Count
              </span>
              <span className="text-[12px] font-semibold tabular-nums text-[#2563EB] dark:text-[#60A5FA]">
                {slideCount} slides
              </span>
            </div>
            <div className="flex items-center gap-2">
              <div className="inline-flex items-center gap-1 p-0.5 rounded-[8px] bg-black/[0.045] dark:bg-white/[0.06]">
                {SLIDE_COUNT_PRESETS.map((n) => (
                  <button
                    key={n}
                    type="button"
                    disabled={isBusy}
                    onClick={() => setSlideCount(n)}
                    className={`px-2.5 py-1 rounded-[6px] text-[12px] font-medium tabular-nums cursor-pointer transition-colors ${
                      slideCount === n
                        ? 'bg-white dark:bg-[#242B3D] text-[#181B20] dark:text-white shadow-xs'
                        : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#181B20] dark:hover:text-white'
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
              <input
                type="range"
                min={3}
                max={25}
                value={slideCount}
                disabled={isBusy}
                onChange={(e) => setSlideCount(Number(e.target.value))}
                className="flex-1 h-1.5 accent-[#2563EB] cursor-pointer"
              />
            </div>
          </div>

          <label className="block space-y-1.5">
            <span className="text-[12px] font-medium text-[#374151] dark:text-[#CBD5E1]">
              Starting Template
            </span>
            <select
              value={templateId}
              disabled={isBusy}
              onChange={(e) => setTemplateId(e.target.value as SlideTemplateId)}
              className="w-full h-9 px-3 rounded-[9px] text-[13px] bg-[#F8FAFC] dark:bg-[#11151E] border border-black/[0.1] dark:border-white/[0.11] text-[#181B20] dark:text-[#ECEFF4] focus:outline-none focus:border-[#2563EB]"
            >
              {SLIDE_TEMPLATES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.category})
                </option>
              ))}
            </select>
          </label>

          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isBusy}
              className="h-9 px-4 rounded-[9px] text-[12.5px] font-medium text-[#525A69] dark:text-[#94A3B8] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isBusy || !prompt.trim()}
              className="h-9 px-4 rounded-[9px] bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 text-white text-[12.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              {isBusy ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Generating {slideCount} slides…</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Generate Deck</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
