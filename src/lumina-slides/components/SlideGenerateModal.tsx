import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BookOpen,
  FileText,
  FileUp,
  ListTree,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { apiJson } from '../../lib/apiClient';
import type { AIProviderId } from '../../types/lumina';
import {
  makeSlideId,
  SLIDE_LAYOUT_OPTIONS,
  type SlideLayoutId,
  type SlideOutlineItem,
  type SlideTemplateId,
} from '../slideTypes';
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
  initialMode?: 'prompt' | 'source' | 'import';
  isBusy: boolean;
  activeProvider?: AIProviderId;
  activeModel?: string;
  onGenerate: (params: {
    prompt: string;
    slideCount: number;
    templateId: SlideTemplateId;
    outline?: SlideOutlineItem[];
  }) => Promise<void>;
  onGenerateFromSource?: (params: {
    sourceTitle: string;
    sourceText: string;
    slideCount: number;
    templateId: SlideTemplateId;
  }) => Promise<void>;
  onImportFile?: (params: {
    fileName: string;
    contentBase64?: string;
    rawText?: string;
    templateId: SlideTemplateId;
    restyleWithAi: boolean;
  }) => Promise<void>;
  onClose: () => void;
}

const SLIDE_COUNT_PRESETS = [6, 10, 15, 20];

export function SlideGenerateModal({
  initialTemplateId,
  initialMode = 'prompt',
  isBusy,
  activeProvider,
  activeModel,
  onGenerate,
  onGenerateFromSource,
  onImportFile,
  onClose,
}: SlideGenerateModalProps) {
  const [mode, setMode] = useState<'prompt' | 'source' | 'import'>(initialMode);
  const [prompt, setPrompt] = useState('');
  const [sourceTitle, setSourceTitle] = useState('');
  const [sourceText, setSourceText] = useState('');
  const [papers, setPapers] = useState<LocalPaperSummary[]>([]);
  const [slideCount, setSlideCount] = useState(10);
  const [templateId, setTemplateId] = useState<SlideTemplateId>(initialTemplateId);

  // Editable Outline Blueprint state
  const [isLoadingOutline, setIsLoadingOutline] = useState(false);
  const [outlineError, setOutlineError] = useState<string | null>(null);
  const [outlineItems, setOutlineItems] = useState<SlideOutlineItem[] | null>(null);
  const [outlineMeta, setOutlineMeta] = useState<{
    title: string;
    language?: string;
    audience?: string;
    direction?: 'ltr' | 'rtl';
  } | null>(null);

  // Import File (.pptx, .md, .txt) state
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importRestyleAi, setImportRestyleAi] = useState(true);
  const [importError, setImportError] = useState<string | null>(null);
  const importInputRef = useRef<HTMLInputElement>(null);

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

  const handlePreviewOutline = async () => {
    const clean = prompt.trim();
    if (!clean || isBusy || isLoadingOutline) return;
    setIsLoadingOutline(true);
    setOutlineError(null);
    try {
      const resp = await apiJson<{
        title: string;
        templateId: SlideTemplateId;
        direction?: 'ltr' | 'rtl';
        language?: string;
        audience?: string;
        outline: SlideOutlineItem[];
      }>('/api/slides/outline', {
        method: 'POST',
        body: JSON.stringify({
          prompt: clean,
          slideCount,
          templateId,
          provider: activeProvider,
          model: activeModel,
        }),
      });
      if (Array.isArray(resp?.outline) && resp.outline.length > 0) {
        setOutlineItems(resp.outline);
        setOutlineMeta({
          title: resp.title,
          language: resp.language,
          audience: resp.audience,
          direction: resp.direction,
        });
        if (resp.templateId) setTemplateId(resp.templateId);
      } else {
        setOutlineError('Could not draft an outline. You can generate the deck directly.');
      }
    } catch (err) {
      setOutlineError(err instanceof Error ? err.message : 'Unable to preview outline.');
    } finally {
      setIsLoadingOutline(false);
    }
  };

  const handleMoveOutline = (idx: number, delta: number) => {
    setOutlineItems((prev) => {
      if (!prev) return prev;
      const target = idx + delta;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    e.target.value = '';
    setImportError(null);
    if (!file) return;
    if (!/\.(pptx|xlsx|csv|tsv|md|markdown|txt)$/i.test(file.name)) {
      setImportError('Supported formats: .pptx, .xlsx, .csv, .tsv, .md, or .txt');
      return;
    }
    if (/\.(pptx|xlsx)$/i.test(file.name) && file.size > 12 * 1024 * 1024) {
      setImportError('PowerPoint (.pptx) and Excel (.xlsx) files must be 12 MB or smaller.');
      return;
    }
    setImportFile(file);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isBusy || isLoadingOutline) return;

    if (mode === 'import' && onImportFile) {
      if (!importFile) return;
      setImportError(null);
      try {
        if (/\.(pptx|xlsx)$/i.test(importFile.name)) {
          const buf = await importFile.arrayBuffer();
          const bytes = new Uint8Array(buf);
          let binary = '';
          const chunkSize = 0x8000;
          for (let i = 0; i < bytes.length; i += chunkSize) {
            binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
          }
          await onImportFile({
            fileName: importFile.name,
            contentBase64: btoa(binary),
            templateId,
            restyleWithAi: importRestyleAi,
          });
        } else {
          const rawText = await importFile.text();
          await onImportFile({
            fileName: importFile.name,
            rawText,
            templateId,
            restyleWithAi: importRestyleAi,
          });
        }
      } catch (err) {
        setImportError(err instanceof Error ? err.message : 'Unable to read file.');
      }
      return;
    }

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
    await onGenerate({
      prompt: clean,
      slideCount: outlineItems ? outlineItems.length : slideCount,
      templateId,
      outline: outlineItems ?? undefined,
    });
  };

  const canSubmit =
    mode === 'import'
      ? Boolean(importFile)
      : mode === 'source'
        ? Boolean(sourceText.trim())
        : Boolean(prompt.trim());

  const busyNow = isBusy || isLoadingOutline;

  return (
    <div
      className="fixed inset-0 z-[130] bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Create or import presentation deck"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[600px] max-h-[88vh] flex flex-col rounded-[14px] bg-white dark:bg-[#171B26] border border-black/[0.09] dark:border-white/[0.1] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 flex items-center justify-between border-b border-black/[0.06] dark:border-white/[0.08] shrink-0">
          <div>
            <h2 className="text-[15px] font-semibold text-[#181B20] dark:text-[#F8FAFC]">
              {outlineItems ? 'Edit Slide Outline Blueprint' : 'Create AI Presentation Deck'}
            </h2>
            <p className="text-[12px] text-[#64748B] dark:text-[#94A3B8] mt-0.5">
              {outlineItems
                ? 'Reorder slides, rename titles, or switch layouts before generating the full deck.'
                : 'Build 3 to 25 slides from a topic, research notes, or import a .pptx / .csv / .xlsx / .md file.'}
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

        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto flex-1 min-h-0">
          {/* 3-Tab Mode Switcher (hidden while editing outline blueprint) */}
          {!outlineItems && (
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
              {onGenerateFromSource && (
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
                  <span>From Notes</span>
                </button>
              )}
              {onImportFile && (
                <button
                  type="button"
                  onClick={() => setMode('import')}
                  className={`flex-1 h-8 rounded-[7px] text-[12px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                    mode === 'import'
                      ? 'bg-white dark:bg-[#242B3D] text-[#181B20] dark:text-white shadow-xs'
                      : 'text-[#64748B] dark:text-[#94A3B8]'
                  }`}
                >
                  <FileUp className="w-3.5 h-3.5" />
                  <span>Import File</span>
                </button>
              )}
            </div>
          )}

          {/* Mode 1: Editable Outline Blueprint OR Prompt Input */}
          {mode === 'prompt' && outlineItems ? (
            <div className="space-y-3">
              {outlineMeta && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-[#64748B] dark:text-[#94A3B8]">
                  <span className="font-medium text-[#181B20] dark:text-[#F8FAFC] truncate">
                    {outlineMeta.title}
                  </span>
                  <span className="tabular-nums">
                    {[
                      `${outlineItems.length} slides`,
                      outlineMeta.audience,
                      outlineMeta.language,
                      outlineMeta.direction === 'rtl' ? 'RTL' : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </div>
              )}

              <div className="space-y-1.5 max-h-[280px] overflow-y-auto pr-1">
                {outlineItems.map((item, idx) => (
                  <div
                    key={item.id}
                    className="flex items-center gap-1.5 p-1.5 rounded-[9px] bg-[#F8FAFC] dark:bg-[#11151E] border border-black/[0.07] dark:border-white/[0.08]"
                  >
                    <span className="w-5 text-center text-[11px] font-mono tabular-nums text-[#64748B] shrink-0">
                      {idx + 1}
                    </span>
                    <input
                      type="text"
                      value={item.title}
                      disabled={busyNow}
                      onChange={(e) => {
                        const val = e.target.value;
                        setOutlineItems((prev) =>
                          prev ? prev.map((o, i) => (i === idx ? { ...o, title: val } : o)) : prev
                        );
                      }}
                      className="flex-1 min-w-0 h-7 px-2 rounded-[6px] text-[12px] bg-white dark:bg-[#181D2A] border border-black/[0.07] dark:border-white/[0.09] text-[#181B20] dark:text-[#ECEFF4] focus:outline-none focus:border-[#2563EB]"
                    />
                    <select
                      aria-label={`Slide ${idx + 1} layout`}
                      value={item.layout}
                      disabled={busyNow}
                      onChange={(e) => {
                        const nextLayout = e.target.value as SlideLayoutId;
                        setOutlineItems((prev) =>
                          prev ? prev.map((o, i) => (i === idx ? { ...o, layout: nextLayout } : o)) : prev
                        );
                      }}
                      className="h-7 px-1.5 rounded-[6px] text-[11px] bg-white dark:bg-[#181D2A] border border-black/[0.07] dark:border-white/[0.09] text-[#374151] dark:text-[#CBD5E1] focus:outline-none cursor-pointer"
                    >
                      {SLIDE_LAYOUT_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <div className="flex items-center shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0 || busyNow}
                        onClick={() => handleMoveOutline(idx, -1)}
                        title="Move up"
                        className="w-6 h-6 rounded-[5px] flex items-center justify-center text-[#64748B] hover:text-[#181B20] dark:hover:text-white disabled:opacity-25 cursor-pointer"
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === outlineItems.length - 1 || busyNow}
                        onClick={() => handleMoveOutline(idx, 1)}
                        title="Move down"
                        className="w-6 h-6 rounded-[5px] flex items-center justify-center text-[#64748B] hover:text-[#181B20] dark:hover:text-white disabled:opacity-25 cursor-pointer"
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        disabled={outlineItems.length <= 3 || busyNow}
                        onClick={() =>
                          setOutlineItems((prev) =>
                            prev && prev.length > 3 ? prev.filter((_, i) => i !== idx) : prev
                          )
                        }
                        title="Remove slide"
                        className="w-6 h-6 rounded-[5px] flex items-center justify-center text-[#64748B] hover:text-rose-500 disabled:opacity-25 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {outlineItems.length < 25 && (
                <button
                  type="button"
                  disabled={busyNow}
                  onClick={() =>
                    setOutlineItems((prev) =>
                      prev
                        ? [
                            ...prev,
                            {
                              id: makeSlideId('out'),
                              title: `Slide ${prev.length + 1}`,
                              layout: 'bullets',
                              summary: 'Key concept and example.',
                            },
                          ]
                        : prev
                    )
                  }
                  className="h-7 px-2.5 rounded-[7px] border border-dashed border-black/[0.15] dark:border-white/[0.16] text-[11.5px] font-medium text-[#525A69] dark:text-[#94A3B8] hover:text-[#181B20] dark:hover:text-white inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add slide to outline</span>
                </button>
              )}
            </div>
          ) : mode === 'prompt' ? (
            <div className="space-y-2">
              <label className="block space-y-1.5">
                <span className="text-[12px] font-medium text-[#374151] dark:text-[#CBD5E1]">
                  Topic, Audience & Language
                </span>
                <textarea
                  rows={3}
                  required
                  disabled={busyNow}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder="e.g., Beginner English lesson on everyday introductions with dialogue & quiz, or Series A pitch deck in Arabic with KPI metrics"
                  className="w-full rounded-[10px] px-3 py-2.5 text-[13px] bg-[#F8FAFC] dark:bg-[#11151E] border border-black/[0.1] dark:border-white/[0.11] text-[#181B20] dark:text-[#ECEFF4] placeholder:text-[#64748B] focus:outline-none focus:border-[#2563EB] dark:focus:border-[#60A5FA] resize-none"
                />
              </label>
              {outlineError && (
                <p className="text-[11.5px] text-rose-500">{outlineError}</p>
              )}
            </div>
          ) : mode === 'source' ? (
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
                  disabled={busyNow}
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
                  disabled={busyNow}
                  value={sourceText}
                  onChange={(e) => setSourceText(e.target.value)}
                  placeholder="Paste research excerpts, meeting notes, or a long document to convert into a structured, cited presentation…"
                  className="w-full rounded-[10px] px-3 py-2.5 text-[12.5px] bg-[#F8FAFC] dark:bg-[#11151E] border border-black/[0.1] dark:border-white/[0.11] text-[#181B20] dark:text-[#ECEFF4] placeholder:text-[#64748B] focus:outline-none focus:border-[#2563EB] resize-none"
                />
              </label>
            </div>
          ) : (
            <div className="space-y-3">
              <input
                ref={importInputRef}
                type="file"
                accept=".pptx,.xlsx,.csv,.tsv,.md,.markdown,.txt"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                disabled={busyNow}
                onClick={() => importInputRef.current?.click()}
                className="w-full py-7 px-4 rounded-[11px] border border-dashed border-black/[0.18] dark:border-white/[0.18] hover:border-[#2563EB] dark:hover:border-[#60A5FA] bg-[#F8FAFC] dark:bg-[#11151E] flex flex-col items-center justify-center gap-1.5 text-center transition-colors cursor-pointer"
              >
                <FileUp className="w-5 h-5 text-[#2563EB] dark:text-[#60A5FA]" />
                <div className="text-[13px] font-medium text-[#181B20] dark:text-[#F8FAFC]">
                  {importFile ? importFile.name : 'Choose a .pptx, .xlsx, .csv, .md, or .txt file'}
                </div>
                <div className="text-[11.5px] text-[#64748B] dark:text-[#94A3B8]">
                  {importFile
                    ? `${(importFile.size / 1024).toFixed(1)} KB · Click to replace`
                    : 'Turns PowerPoint decks, CSV/Excel spreadsheets (into KPIs, charts & tables), or Markdown into slides'}
                </div>
              </button>

              <label className="flex items-center gap-2 text-[12px] text-[#374151] dark:text-[#CBD5E1] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={importRestyleAi}
                  disabled={busyNow}
                  onChange={(e) => setImportRestyleAi(e.target.checked)}
                  className="rounded accent-[#2563EB] cursor-pointer"
                />
                <span>Redesign layouts & polish copy with AI (uncheck for exact 1:1 text import)</span>
              </label>

              {importError && <p className="text-[11.5px] text-rose-500">{importError}</p>}
            </div>
          )}

          {/* Slide Count slider (for Prompt without outline & Notes modes) */}
          {!outlineItems && mode !== 'import' && (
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
                      disabled={busyNow}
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
                  disabled={busyNow}
                  onChange={(e) => setSlideCount(Number(e.target.value))}
                  className="flex-1 h-1.5 accent-[#2563EB] cursor-pointer"
                />
              </div>
            </div>
          )}

          {/* Template picker */}
          <label className="block space-y-1.5">
            <span className="text-[12px] font-medium text-[#374151] dark:text-[#CBD5E1]">
              Starting Template
            </span>
            <select
              value={templateId}
              disabled={busyNow}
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

          {/* Footer actions */}
          <div className="pt-2 flex items-center justify-between gap-2">
            <div>
              {outlineItems && (
                <button
                  type="button"
                  disabled={busyNow}
                  onClick={() => setOutlineItems(null)}
                  className="h-9 px-3 rounded-[9px] text-[12px] font-medium text-[#525A69] dark:text-[#94A3B8] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] inline-flex items-center gap-1 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Edit Prompt</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={busyNow}
                className="h-9 px-3.5 rounded-[9px] text-[12.5px] font-medium text-[#525A69] dark:text-[#94A3B8] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer"
              >
                Cancel
              </button>

              {mode === 'prompt' && !outlineItems && (
                <button
                  type="button"
                  disabled={busyNow || !prompt.trim()}
                  onClick={() => void handlePreviewOutline()}
                  className="h-9 px-3.5 rounded-[9px] border border-black/[0.11] dark:border-white/[0.12] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] disabled:opacity-45 text-[12.5px] font-medium text-[#181B20] dark:text-[#ECEFF4] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  {isLoadingOutline ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Drafting…</span>
                    </>
                  ) : (
                    <>
                      <ListTree className="w-3.5 h-3.5" />
                      <span>Preview Outline</span>
                    </>
                  )}
                </button>
              )}

              <button
                type="submit"
                disabled={busyNow || !canSubmit}
                className="h-9 px-4 rounded-[9px] bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 text-white text-[12.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                {isBusy ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>
                      {mode === 'import'
                        ? 'Importing…'
                        : `Generating ${outlineItems ? outlineItems.length : slideCount} slides…`}
                    </span>
                  </>
                ) : (
                  <>
                    {mode === 'import' ? (
                      <FileUp className="w-3.5 h-3.5" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {mode === 'import'
                        ? importRestyleAi
                          ? 'Import & Redesign'
                          : 'Import Slides'
                        : mode === 'source'
                          ? 'Turn into Slides'
                          : outlineItems
                            ? `Generate ${outlineItems.length} Slides`
                            : 'Generate Deck'}
                    </span>
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
