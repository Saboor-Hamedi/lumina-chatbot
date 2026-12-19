import { useEffect, useState, type FormEvent } from 'react';
import { BookOpen, FileText, Loader2, Sparkles, X } from 'lucide-react';
import { apiJson } from '../../lib/apiClient';
import type { SlideTemplateId } from '../slideTypes';
import { SLIDE_TEMPLATES } from '../data/slideTemplates';

interface LocalPaperSummary {
  id: string;
  title: string;
  abstract?: string;
  authors?: string;
  year?: number | string;
}

interface SlideGenerateModalProps {
  initialTemplateId: SlideTemplateId;
  initialMode?: 'prompt' | 'source';
  isBusy: boolean;
  onGenerate: (params: {
    prompt: string;
    slideCount: number;
    templateId: SlideTemplateId;
  }) => Promise<void>;
  onGenerateFromSource?: (params: {
    sourceTitle: string;
    sourceText: string;
    slideCount: number;
    templateId: SlideTemplateId;
  }) => Promise<void>;
  onClose: () => void;
}

const SLIDE_COUNT_PRESETS = [6, 10, 15, 20];

export function SlideGenerateModal({
  initialTemplateId,
  initialMode = 'prompt',
  isBusy,
  onGenerate,
  onGenerateFromSource,
  onClose,
}: SlideGenerateModalProps) {
  const [mode, setMode] = useState<'prompt' | 'source'>(initialMode);
  const [prompt, setPrompt] = useState('');
  const [sourceTitle, setSourceTitle] = useState('');
  const [sourceText, setSourceText] = useState('');
  const [papers, setPapers] = useState<LocalPaperSummary[]>([]);
  const [slideCount, setSlideCount] = useState(10);
  const [templateId, setTemplateId] = useState<SlideTemplateId>(initialTemplateId);

  // Opportunistically fetch ingested local papers if DB is connected (gracefully optional)
  useEffect(() => {
    if (mode !== 'source') return;
    let active = true;
    apiJson<{ papers?: LocalPaperSummary[] } | LocalPaperSummary[]>('/api/papers')
      .then((res) => {
        if (!active) return;
        const list = Array.isArray(res) ? res : Array.isArray(res?.papers) ? res.papers : [];
        setPapers(list.slice(0, 20));
      })
      .catch(() => {
        if (active) setPapers([]);
      });
    return () => {
      active = false;
    };
  }, [mode]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isBusy) return;
    if (mode === 'source' && onGenerateFromSource) {
      const cleanText = sourceText.trim();
      if (!cleanText) return;
      await onGenerateFromSource({
        sourceTitle: sourceTitle.trim() || 'Research Summary',
        sourceText: cleanText,
        slideCount,
        templateId,
      });
      return;
    }
    const clean = prompt.trim();
    if (!clean) return;
    await onGenerate({ prompt: clean, slideCount, templateId });
  };

  const canSubmit =
    mode === 'source' ? Boolean(sourceText.trim()) : Boolean(prompt.trim());

  return (
    <div
      className="fixed inset-0 z-[130] bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Generate presentation deck"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[560px] rounded-[14px] bg-white dark:bg-[#171B26] border border-black/[0.09] dark:border-white/[0.1] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 flex items-center justify-between border-b border-black/[0.06] dark:border-white/[0.08]">
          <div>
            <h2 className="text-[15px] font-semibold text-[#181B20] dark:text-[#F8FAFC]">
              Create AI Presentation Deck
            </h2>
            <p className="text-[12px] text-[#64748B] dark:text-[#94A3B8] mt-0.5">
              Build 3 to 25 slides from a topic or turn research notes into a cited deck.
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
          {onGenerateFromSource && (
            <div className="inline-flex items-center p-0.5 rounded-[9px] bg-black/[0.045] dark:bg-white/[0.06] w-full">
              <button
                type="button"
                onClick={() => setMode('prompt')}
                className={`flex-1 h-8 rounded-[7px] text-[12px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                  mode === 'prompt'
                    ? 'bg-white dark:bg-[#242B3D] text-[#181B20] dark:text-white shadow-xs'
                    : 'text-[#64748B] dark:text-[#94A3B8]'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>From Prompt</span>
              </button>
              <button
                type="button"
                onClick={() => setMode('source')}
                className={`flex-1 h-8 rounded-[7px] text-[12px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                  mode === 'source'
                    ? 'bg-white dark:bg-[#242B3D] text-[#181B20] dark:text-white shadow-xs'
                    : 'text-[#64748B] dark:text-[#94A3B8]'
                }`}
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>From Research & Notes</span>
              </button>
            </div>
          )}

          {mode === 'prompt' ? (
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
                placeholder="e.g., Series A pitch deck for an offline-first AI research platform with market sizing, chart slide, traction metrics, and 12-month roadmap"
                className="w-full rounded-[10px] px-3 py-2.5 text-[13px] bg-[#F8FAFC] dark:bg-[#11151E] border border-black/[0.1] dark:border-white/[0.11] text-[#181B20] dark:text-[#ECEFF4] placeholder:text-[#64748B] focus:outline-none focus:border-[#2563EB] dark:focus:border-[#60A5FA] resize-none"
              />
            </label>
          ) : (
            <div className="space-y-3">
              {papers.length > 0 && (
                <label className="block space-y-1">
                  <span className="text-[11.5px] font-medium text-[#374151] dark:text-[#CBD5E1] inline-flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-[#2563EB]" />
                    <span>Pick from Ingested Research Papers (optional)</span>
                  </span>
                  <select
                    defaultValue=""
                    onChange={(e) => {
                      const picked = papers.find((p) => p.id === e.target.value);
                      if (picked) {
                        setSourceTitle(picked.title);
                        setSourceText(
                          [
                            `Title: ${picked.title}`,
                            picked.authors ? `Authors: ${picked.authors}` : '',
                            picked.year ? `Year: ${picked.year}` : '',
                            picked.abstract ? `\nAbstract / Content:\n${picked.abstract}` : '',
                          ]
                            .filter(Boolean)
                            .join('\n')
                        );
                      }
                    }}
                    className="w-full h-9 px-3 rounded-[9px] text-[12.5px] bg-[#F8FAFC] dark:bg-[#11151E] border border-black/[0.1] dark:border-white/[0.11] focus:outline-none focus:border-[#2563EB]"
                  >
                    <option value="">Select a local paper…</option>
                    {papers.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title.slice(0, 76)}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <label className="block space-y-1">
                <span className="text-[12px] font-medium text-[#374151] dark:text-[#CBD5E1]">
                  Source Title / Citation
                </span>
                <input
                  type="text"
                  disabled={isBusy}
                  value={sourceTitle}
                  onChange={(e) => setSourceTitle(e.target.value)}
                  placeholder="e.g., Q4 Architecture RFC or Paper Title"
                  className="w-full h-9 px-3 rounded-[9px] text-[12.5px] bg-[#F8FAFC] dark:bg-[#11151E] border border-black/[0.1] dark:border-white/[0.11] focus:outline-none focus:border-[#2563EB]"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[12px] font-medium text-[#374151] dark:text-[#CBD5E1]">
                  Research Paper Abstract, Report, or Notes
                </span>
                <textarea
                  rows={4}
                  required
                  disabled={isBusy}
                  value={sourceText}
                  onChange={(e) => setSourceText(e.target.value)}
                  placeholder="Paste research excerpts, meeting notes, or a long document to convert into a structured, cited presentation…"
                  className="w-full rounded-[10px] px-3 py-2.5 text-[12.5px] bg-[#F8FAFC] dark:bg-[#11151E] border border-black/[0.1] dark:border-white/[0.11] text-[#181B20] dark:text-[#ECEFF4] placeholder:text-[#64748B] focus:outline-none focus:border-[#2563EB] resize-none"
                />
              </label>
            </div>
          )}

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
              disabled={isBusy || !canSubmit}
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
                  <span>{mode === 'source' ? 'Turn into Slides' : 'Generate Deck'}</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
