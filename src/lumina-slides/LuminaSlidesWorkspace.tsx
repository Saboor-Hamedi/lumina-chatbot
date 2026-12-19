import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  ArrowLeft,
  Download,
  FileDown,
  FileJson,
  Image as ImageIcon,
  Loader2,
  Play,
  Plus,
  Redo2,
  Sparkles,
  StickyNote,
  Undo2,
  Upload,
} from 'lucide-react';
import { apiJson } from '../lib/apiClient';
import type { AIProviderId } from '../types/lumina';
import {
  createSlideForLayout,
  createStarterSlideDeck,
  makeSlideId,
  sanitizeSlideDeck,
  SLIDE_LAYOUT_OPTIONS,
  type SlideAgentScope,
  type SlideDeckDocument,
  type SlideItem,
  type SlideLayoutId,
  type SlideTemplateId,
} from './slideTypes';
import { SlideAgentBar } from './components/SlideAgentBar';
import { SlideCanvas } from './components/SlideCanvas';
import { SlideGenerateModal } from './components/SlideGenerateModal';
import { SlidePresentModal } from './components/SlidePresentModal';
import { SlideThumbnailsRail } from './components/SlideThumbnailsRail';
import { TemplateGalleryPanel } from './components/TemplateGalleryPanel';
import {
  exportSingleSlideToPng,
  exportSlideDeckToJson,
  exportSlideDeckToPdf,
} from './utils/slidePdfExporter';

interface LuminaSlidesWorkspaceProps {
  /** Initial or externally injected deck (e.g. opened from a Chat Agent response). */
  deck: SlideDeckDocument | null;
  /** Called whenever the deck mutates so Chat cards / parent state stay synchronized. */
  onDeckChange?: (deck: SlideDeckDocument) => void;
  /** When provided, displays a "Back to Chat" button (full-screen overlay modal mode). */
  onClose?: () => void;
  activeProvider?: AIProviderId;
  activeModel?: string;
  onNotify?: (title: string, message: string, kind?: 'info' | 'success' | 'warning' | 'error') => void;
}

/**
 * Lumina Slides Studio — PowerPoint-style 3-pane presentation & PDF editor.
 * Left: Live numbered slide strip | Center: Editable 16:9 slide stage + Notes + AI Agent bar
 * Right: 20 curated visual templates with instant live restyling.
 */
export function LuminaSlidesWorkspace({
  deck: externalDeck,
  onDeckChange,
  onClose,
  activeProvider,
  activeModel,
  onNotify,
}: LuminaSlidesWorkspaceProps) {
  const [deck, setDeck] = useState<SlideDeckDocument>(() => externalDeck ?? createStarterSlideDeck());
  const [activeIndex, setActiveIndex] = useState(0);
  const [historyPast, setHistoryPast] = useState<SlideDeckDocument[]>([]);
  const [historyFuture, setHistoryFuture] = useState<SlideDeckDocument[]>([]);
  const [showNotes, setShowNotes] = useState(false);
  const [isPresenting, setIsPresenting] = useState(false);
  const [showGenerateModal, setShowGenerateModal] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [isAgentBusy, setIsAgentBusy] = useState(false);
  const [lastAgentSummary, setLastAgentSummary] = useState<string | null>(null);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [pdfProgress, setPdfProgress] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Sync whenever a different deck is opened from Chat
  useEffect(() => {
    if (!externalDeck) return;
    setDeck((prev) => {
      if (prev.id === externalDeck.id && prev.updatedAt === externalDeck.updatedAt) return prev;
      return externalDeck;
    });
    setActiveIndex(0);
    setHistoryPast([]);
    setHistoryFuture([]);
    setLastAgentSummary(null);
  }, [externalDeck]);

  const commitDeck = useCallback(
    (next: SlideDeckDocument, pushUndo = true) => {
      setDeck((prev) => {
        if (pushUndo) {
          setHistoryPast((past) => [...past.slice(-24), prev]);
          setHistoryFuture([]);
        }
        return next;
      });
      onDeckChange?.(next);
    },
    [onDeckChange]
  );

  const safeIndex = Math.max(0, Math.min(deck.slides.length - 1, activeIndex));
  const activeSlide = deck.slides[safeIndex] ?? deck.slides[0];

  const handleUndo = useCallback(() => {
    setHistoryPast((past) => {
      if (past.length === 0) return past;
      const previous = past[past.length - 1];
      setDeck((cur) => {
        setHistoryFuture((f) => [cur, ...f.slice(0, 24)]);
        onDeckChange?.(previous);
        return previous;
      });
      setActiveIndex((i) => Math.min(previous.slides.length - 1, i));
      return past.slice(0, -1);
    });
  }, [onDeckChange]);

  const handleRedo = useCallback(() => {
    setHistoryFuture((future) => {
      if (future.length === 0) return future;
      const next = future[0];
      setDeck((cur) => {
        setHistoryPast((p) => [...p.slice(-24), cur]);
        onDeckChange?.(next);
        return next;
      });
      setActiveIndex((i) => Math.min(next.slides.length - 1, i));
      return future.slice(1);
    });
  }, [onDeckChange]);

  // Keyboard shortcuts for slide navigation & undo/redo when not typing in an input
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isPresenting) return;
      const target = e.target as HTMLElement | null;
      const isEditing =
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !isEditing) {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if (!isEditing) {
        if (e.key === 'ArrowDown' || e.key === 'PageDown') {
          e.preventDefault();
          setActiveIndex((i) => Math.min(deck.slides.length - 1, i + 1));
        } else if (e.key === 'ArrowUp' || e.key === 'PageUp') {
          e.preventDefault();
          setActiveIndex((i) => Math.max(0, i - 1));
        } else if (e.key === 'Escape' && onClose && !showGenerateModal) {
          e.preventDefault();
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [deck.slides.length, handleUndo, handleRedo, isPresenting, onClose, showGenerateModal]);

  const handleUpdateActiveSlide = useCallback(
    (patch: Partial<SlideItem>) => {
      const nextSlides = deck.slides.map((s, idx) => (idx === safeIndex ? { ...s, ...patch } : s));
      const next: SlideDeckDocument = {
        ...deck,
        slides: nextSlides,
        updatedAt: new Date().toISOString(),
      };
      setDeck(next);
      onDeckChange?.(next);
    },
    [deck, safeIndex, onDeckChange]
  );

  const handleSwitchLayout = (layout: SlideLayoutId) => {
    const templateSlide = createSlideForLayout(layout, safeIndex);
    const merged: SlideItem = {
      ...templateSlide,
      id: activeSlide.id,
      kicker: activeSlide.kicker ?? templateSlide.kicker,
      title: activeSlide.title || templateSlide.title,
      subtitle: activeSlide.subtitle ?? templateSlide.subtitle,
      bullets: activeSlide.bullets ?? templateSlide.bullets,
      callout: activeSlide.callout ?? templateSlide.callout,
      metrics: activeSlide.metrics ?? templateSlide.metrics,
      columns: activeSlide.columns ?? templateSlide.columns,
      timeline: activeSlide.timeline ?? templateSlide.timeline,
      comparison: activeSlide.comparison ?? templateSlide.comparison,
      quote: activeSlide.quote ?? templateSlide.quote,
      notes: activeSlide.notes ?? templateSlide.notes,
      layout,
    };
    const nextSlides = deck.slides.map((s, i) => (i === safeIndex ? merged : s));
    commitDeck({ ...deck, slides: nextSlides, updatedAt: new Date().toISOString() });
  };

  const handleSelectTemplate = (templateId: SlideTemplateId) => {
    commitDeck({ ...deck, templateId, updatedAt: new Date().toISOString() });
  };

  const handleAddSlide = (layout: SlideLayoutId) => {
    const insertAt = safeIndex + 1;
    const created = createSlideForLayout(layout, insertAt);
    const nextSlides = [
      ...deck.slides.slice(0, insertAt),
      created,
      ...deck.slides.slice(insertAt),
    ];
    commitDeck({ ...deck, slides: nextSlides, updatedAt: new Date().toISOString() });
    setActiveIndex(insertAt);
  };

  const handleDuplicateSlide = (idx: number) => {
    const src = deck.slides[idx];
    if (!src) return;
    const copy: SlideItem = {
      ...JSON.parse(JSON.stringify(src)),
      id: makeSlideId('slide'),
    };
    const nextSlides = [...deck.slides.slice(0, idx + 1), copy, ...deck.slides.slice(idx + 1)];
    commitDeck({ ...deck, slides: nextSlides, updatedAt: new Date().toISOString() });
    setActiveIndex(idx + 1);
  };

  const handleDeleteSlide = (idx: number) => {
    if (deck.slides.length <= 1) return;
    const nextSlides = deck.slides.filter((_, i) => i !== idx);
    commitDeck({ ...deck, slides: nextSlides, updatedAt: new Date().toISOString() });
    setActiveIndex(Math.max(0, Math.min(nextSlides.length - 1, idx)));
  };

  const handleMoveSlide = (from: number, to: number) => {
    if (to < 0 || to >= deck.slides.length || from === to) return;
    const nextSlides = [...deck.slides];
    const [moved] = nextSlides.splice(from, 1);
    nextSlides.splice(to, 0, moved);
    commitDeck({ ...deck, slides: nextSlides, updatedAt: new Date().toISOString() });
    setActiveIndex(to);
  };

  const handleExportPdf = async () => {
    if (isExportingPdf) return;
    setIsExportingPdf(true);
    setShowExportMenu(false);
    try {
      await exportSlideDeckToPdf(deck, (cur, total) => setPdfProgress(`${cur}/${total}`));
      onNotify?.('PDF exported', `${deck.title} (${deck.slides.length} slides) saved as 16:9 PDF.`, 'success');
    } catch (err) {
      onNotify?.(
        'PDF export failed',
        err instanceof Error ? err.message : 'Unable to export presentation PDF.',
        'error'
      );
    } finally {
      setIsExportingPdf(false);
      setPdfProgress('');
    }
  };

  const handleImportJson = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result ?? '{}'));
        const loaded = sanitizeSlideDeck(parsed, file.name.replace(/\.json$/i, ''));
        commitDeck(loaded);
        setActiveIndex(0);
        onNotify?.('Deck imported', `Loaded "${loaded.title}" (${loaded.slides.length} slides).`, 'success');
      } catch {
        onNotify?.('Invalid deck file', 'Select a valid .lumina-slides.json presentation file.', 'error');
      }
    };
    reader.readAsText(file);
  };

  const handleAgentUpdate = async (instruction: string, scope: SlideAgentScope) => {
    if (isAgentBusy) return;
    setIsAgentBusy(true);
    setLastAgentSummary(
      scope === 'single'
        ? `Updating Slide ${safeIndex + 1} with Lumina Agent…`
        : `Updating all ${deck.slides.length} slides with Lumina Agent…`
    );
    try {
      const resp = await apiJson<{
        deck: SlideDeckDocument;
        summary: string;
        engine: string;
      }>('/api/slides/update', {
        method: 'POST',
        body: JSON.stringify({
          deck,
          instruction,
          scope,
          activeSlideIndex: safeIndex,
          provider: activeProvider,
          model: activeModel,
        }),
      });
      if (resp?.deck) {
        const sanitized = sanitizeSlideDeck(resp.deck, deck.title);
        commitDeck(sanitized);
        if (safeIndex >= sanitized.slides.length) {
          setActiveIndex(Math.max(0, sanitized.slides.length - 1));
        }
        setLastAgentSummary(resp.summary || 'Slide update applied.');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to update slides right now.';
      setLastAgentSummary(msg);
      onNotify?.('Slide Agent error', msg, 'error');
    } finally {
      setIsAgentBusy(false);
    }
  };

  const handleGenerateNewDeck = async (params: {
    prompt: string;
    slideCount: number;
    templateId: SlideTemplateId;
  }) => {
    setIsAgentBusy(true);
    try {
      const resp = await apiJson<{ deck: SlideDeckDocument; engine: string }>('/api/slides/generate', {
        method: 'POST',
        body: JSON.stringify({
          prompt: params.prompt,
          slideCount: params.slideCount,
          templateId: params.templateId,
          provider: activeProvider,
          model: activeModel,
        }),
      });
      if (resp?.deck) {
        const sanitized = sanitizeSlideDeck(resp.deck, params.prompt);
        commitDeck(sanitized);
        setActiveIndex(0);
        setShowGenerateModal(false);
        setLastAgentSummary(`Created "${sanitized.title}" (${sanitized.slides.length} slides).`);
      }
    } catch (err) {
      onNotify?.(
        'Deck generation failed',
        err instanceof Error ? err.message : 'Could not generate presentation.',
        'error'
      );
    } finally {
      setIsAgentBusy(false);
    }
  };

  return (
    <div className="flex flex-col w-full h-full min-h-0 min-w-0 bg-[#F1F5F9] dark:bg-[#0F131B] text-[#181B20] dark:text-[#ECEFF4] overflow-hidden">
      {/* Top Studio Bar */}
      <header className="h-12 shrink-0 px-3.5 flex items-center justify-between gap-4 border-b border-black/[0.07] dark:border-white/[0.08] bg-white dark:bg-[#161A24]">
        {/* Left: Back + Editable Deck Title */}
        <div className="flex items-center gap-2.5 min-w-0">
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="h-8 px-2.5 rounded-[8px] text-[12px] font-medium text-[#525A69] dark:text-[#94A3B8] hover:text-[#181B20] dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.07] inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Chat</span>
            </button>
          )}

          {onClose && (
            <span aria-hidden="true" className="w-px h-4 bg-black/[0.1] dark:bg-white/[0.1]" />
          )}

          <input
            type="text"
            value={deck.title}
            onChange={(e) => {
              const next = { ...deck, title: e.target.value, updatedAt: new Date().toISOString() };
              setDeck(next);
              onDeckChange?.(next);
            }}
            aria-label="Presentation title"
            className="min-w-[140px] max-w-[260px] text-[13.5px] font-semibold bg-transparent border border-transparent hover:border-black/[0.08] dark:hover:border-white/[0.1] focus:border-[#2563EB] dark:focus:border-[#60A5FA] focus:outline-none rounded-[6px] px-2 py-1 truncate"
          />

          <span className="hidden xl:inline text-[11.5px] text-[#64748B] dark:text-[#8E95A5] tabular-nums whitespace-nowrap shrink-0">
            Slide {safeIndex + 1} of {deck.slides.length} · 16:9
          </span>
        </div>

        {/* Center: Undo/Redo + Active Slide Layout + AI New Deck */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={historyPast.length === 0}
            onClick={handleUndo}
            title="Undo (Ctrl+Z)"
            className="w-8 h-8 rounded-[8px] flex items-center justify-center text-[#525A69] dark:text-[#94A3B8] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] disabled:opacity-35 cursor-pointer"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={historyFuture.length === 0}
            onClick={handleRedo}
            title="Redo (Ctrl+Shift+Z)"
            className="w-8 h-8 rounded-[8px] flex items-center justify-center text-[#525A69] dark:text-[#94A3B8] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] disabled:opacity-35 cursor-pointer"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>

          <span aria-hidden="true" className="w-px h-4 bg-black/[0.09] dark:bg-white/[0.1] mx-1" />

          <select
            aria-label="Active slide layout"
            value={activeSlide.layout}
            onChange={(e) => handleSwitchLayout(e.target.value as SlideLayoutId)}
            className="h-8 px-2.5 rounded-[8px] text-[12px] font-medium bg-[#F8FAFC] dark:bg-[#1F2433] border border-black/[0.09] dark:border-white/[0.1] text-[#181B20] dark:text-[#ECEFF4] focus:outline-none focus:border-[#2563EB] cursor-pointer"
          >
            {SLIDE_LAYOUT_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                Layout: {opt.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setShowGenerateModal(true)}
            className="h-8 px-3 rounded-[8px] border border-black/[0.09] dark:border-white/[0.11] text-[12px] font-medium text-[#181B20] dark:text-[#ECEFF4] hover:bg-black/[0.045] dark:hover:bg-white/[0.06] inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
            <span>New AI Deck</span>
          </button>
        </div>

        {/* Right: Notes, Present, Export PDF */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowNotes((v) => !v)}
            title="Toggle speaker notes"
            className={`h-8 px-2.5 rounded-[8px] text-[12px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              showNotes
                ? 'bg-[#2563EB]/10 dark:bg-[#3B82F6]/20 text-[#2563EB] dark:text-[#60A5FA]'
                : 'text-[#525A69] dark:text-[#94A3B8] hover:bg-black/[0.05] dark:hover:bg-white/[0.07]'
            }`}
          >
            <StickyNote className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">Notes</span>
          </button>

          <button
            type="button"
            onClick={() => setIsPresenting(true)}
            className="h-8 px-2.5 rounded-[8px] text-[12px] font-medium text-[#525A69] dark:text-[#94A3B8] hover:text-[#181B20] dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.07] inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Play className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Present</span>
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setShowExportMenu((v) => !v)}
              title="More export & import options"
              className="w-8 h-8 rounded-[8px] flex items-center justify-center text-[#525A69] dark:text-[#94A3B8] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer"
            >
              <FileDown className="w-4 h-4" />
            </button>

            {showExportMenu && (
              <div className="absolute right-0 top-9 z-40 w-48 p-1 rounded-[10px] bg-white dark:bg-[#1B202C] border border-black/[0.09] dark:border-white/[0.11] shadow-xl">
                <button
                  type="button"
                  onClick={() => {
                    setShowExportMenu(false);
                    exportSingleSlideToPng(deck, safeIndex);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-[7px] text-left text-[12px] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] flex items-center gap-2 cursor-pointer"
                >
                  <ImageIcon className="w-3.5 h-3.5 opacity-75" />
                  <span>Export Slide PNG</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowExportMenu(false);
                    exportSlideDeckToJson(deck);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-[7px] text-left text-[12px] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] flex items-center gap-2 cursor-pointer"
                >
                  <FileJson className="w-3.5 h-3.5 opacity-75" />
                  <span>Save Deck JSON</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowExportMenu(false);
                    fileInputRef.current?.click();
                  }}
                  className="w-full px-2.5 py-1.5 rounded-[7px] text-left text-[12px] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] flex items-center gap-2 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5 opacity-75" />
                  <span>Import Deck JSON</span>
                </button>
              </div>
            )}
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportJson}
            className="hidden"
          />

          <button
            type="button"
            disabled={isExportingPdf}
            onClick={() => void handleExportPdf()}
            className="h-8 px-3.5 rounded-[8px] bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 text-white text-[12px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {isExportingPdf ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span className="tabular-nums">Exporting {pdfProgress}</span>
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5" />
                <span>Export PDF</span>
              </>
            )}
          </button>
        </div>
      </header>

      {/* Main PowerPoint-style 3-Pane Workspace */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Left Pane: Numbered Slide Cards */}
        <SlideThumbnailsRail
          deck={deck}
          activeIndex={safeIndex}
          onSelectSlide={setActiveIndex}
          onAddSlide={handleAddSlide}
          onDuplicateSlide={handleDuplicateSlide}
          onDeleteSlide={handleDeleteSlide}
          onMoveSlide={handleMoveSlide}
        />

        {/* Center Pane: Full Editable 16:9 Slide Stage + Notes + AI Agent Bar */}
        <section className="flex-1 min-w-0 h-full flex flex-col overflow-hidden">
          <div className="flex-1 min-h-0 overflow-y-auto flex flex-col items-center justify-center p-6 lg:p-8">
            <div className="w-full max-w-[920px] space-y-2.5">
              <div className="rounded-[12px] overflow-hidden shadow-[0_14px_44px_rgba(15,23,42,0.14)] dark:shadow-[0_18px_54px_rgba(0,0,0,0.48)] ring-1 ring-black/[0.08] dark:ring-white/[0.1]">
                <SlideCanvas
                  slide={activeSlide}
                  deckTitle={deck.title}
                  deckAuthor={deck.author}
                  deckUpdatedAt={deck.updatedAt}
                  templateId={deck.templateId}
                  slideIndex={safeIndex}
                  totalSlides={deck.slides.length}
                  editable
                  onChangeSlide={handleUpdateActiveSlide}
                />
              </div>

              {/* Subtle inline quick-add bullet action for bullets/closing slides */}
              {(activeSlide.layout === 'bullets' || activeSlide.layout === 'closing') && (
                <div className="flex items-center justify-between text-[11.5px] text-[#64748B] dark:text-[#8E95A5] px-1">
                  <span>Click any headline, bullet, or takeaway directly on the slide to edit</span>
                  {(activeSlide.bullets?.length ?? 0) < 6 && (
                    <button
                      type="button"
                      onClick={() =>
                        handleUpdateActiveSlide({
                          bullets: [...(activeSlide.bullets ?? []), 'New key point to highlight'],
                        })
                      }
                      className="inline-flex items-center gap-1 text-[#2563EB] dark:text-[#60A5FA] hover:underline font-medium cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Add point</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {showNotes && (
            <div className="shrink-0 px-6 py-2.5 border-t border-black/[0.06] dark:border-white/[0.07] bg-[#F8FAFC] dark:bg-[#131722]">
              <div className="max-w-[920px] mx-auto">
                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-[#64748B] dark:text-[#94A3B8]">
                    Speaker Notes — Slide {safeIndex + 1}
                  </span>
                  <textarea
                    rows={2}
                    value={activeSlide.notes ?? ''}
                    onChange={(e) => handleUpdateActiveSlide({ notes: e.target.value })}
                    placeholder="Add presenter talking points for this slide..."
                    className="w-full rounded-[8px] px-2.5 py-1.5 text-[12.5px] bg-white dark:bg-[#181D2B] border border-black/[0.08] dark:border-white/[0.09] text-[#181B20] dark:text-[#ECEFF4] focus:outline-none focus:border-[#2563EB] resize-none"
                  />
                </label>
              </div>
            </div>
          )}

          {/* Bottom Docked AI Slide Agent Bar (Single Slide vs Whole Deck) */}
          <SlideAgentBar
            activeSlideNumber={safeIndex + 1}
            totalSlides={deck.slides.length}
            isBusy={isAgentBusy}
            lastSummary={lastAgentSummary}
            onSubmit={handleAgentUpdate}
          />
        </section>

        {/* Right Pane: 20 Beautiful Presentation Templates */}
        <TemplateGalleryPanel
          activeTemplateId={deck.templateId}
          onSelectTemplate={handleSelectTemplate}
        />
      </div>

      {isPresenting && (
        <SlidePresentModal
          deck={deck}
          activeIndex={safeIndex}
          onChangeIndex={setActiveIndex}
          onClose={() => setIsPresenting(false)}
        />
      )}

      {showGenerateModal && (
        <SlideGenerateModal
          initialTemplateId={deck.templateId}
          isBusy={isAgentBusy}
          onGenerate={handleGenerateNewDeck}
          onClose={() => setShowGenerateModal(false)}
        />
      )}
    </div>
  );
}
