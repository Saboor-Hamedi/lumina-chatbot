import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  Clock,
  Download,
  FileJson,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  GraduationCap,
  Image as ImageIcon,
  Layers,
  Loader2,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  Palette,
  PanelRight,
  Play,
  Plus,
  Presentation,
  Printer,
  Redo2,
  Save,
  SlidersHorizontal,
  Sparkles,
  StickyNote,
  Undo2,
  Upload,
} from 'lucide-react';
import { apiJson } from '../lib/apiClient';
import { syncDeckToWorkspace } from '../services/slideWorkspaceClient';
import type { AIProviderId } from '../types/lumina';
import {
  createSlideForLayout,
  createStarterSlideDeck,
  makeSlideId,
  sanitizeSlideDeck,
  SLIDE_LAYOUT_OPTIONS,
  type SlideAgentScope,
  type SlideBrandKit,
  type SlideDeckDocument,
  type SlideItem,
  type SlideLayoutId,
  type SlideMasterTheme,
  type SlideOutlineItem,
  type SlideTemplateId,
  type SlideTransitionId,
} from './slideTypes';
import { resolveSlideTemplate } from './data/slideTemplates';
import { DocumentStudioView } from './components/DocumentStudioView';
import { SlideAgentBar } from './components/SlideAgentBar';
import { SlideBrandModal } from './components/SlideBrandModal';
import { SlideCanvas } from './components/SlideCanvas';
import { SlideGenerateModal } from './components/SlideGenerateModal';
import { SlideMasterModal } from './components/SlideMasterModal';
import { SlideMediaPickerModal } from './components/SlideMediaPickerModal';
import { SlidePresentModal } from './components/SlidePresentModal';
import { SlideReviewModal } from './components/SlideReviewModal';
import { SlideStudyModal } from './components/SlideStudyModal';
import { SlideThumbnailsRail } from './components/SlideThumbnailsRail';
import { SlideVaultModal } from './components/SlideVaultModal';
import { TemplateGalleryPanel } from './components/TemplateGalleryPanel';
import { analyzeSlideDensity, splitDenseSlide } from './utils/slideDensityGuard';
import {
  exportSingleSlideToPng,
  exportSlideDeckToJson,
  exportSlideDeckToPdf,
} from './utils/slidePdfExporter';
import { exportSlideDeckToPptx } from './utils/slidePptxExporter';
import { exportSlideDeckToDocx } from './utils/slideDocxExporter';
import { exportSlideDeckToXlsx } from './utils/slideSpreadsheetUtils';
import { exportSlideHandoutPdf } from './utils/slideHandoutExporter';

interface LuminaSlidesWorkspaceProps {
  /** Initial or externally injected deck (e.g. opened from a Chat Agent PDF card). */
  deck: SlideDeckDocument | null;
  /** Called whenever the deck mutates so Chat cards / parent state stay synchronized. */
  onDeckChange?: (deck: SlideDeckDocument) => void;
  /** Called whenever the deck is persisted to the local Slides Vault so the Sidebar refreshes immediately. */
  onVaultSaved?: () => void;
  /** Reports the currently selected slide index to the parent shell (used for contextual chat edits). */
  onActiveSlideChange?: (index: number) => void;
  /** When provided, displays a "Back" button (full-screen overlay modal mode over Chat). */
  onClose?: () => void;
  /** Whether the study overlay is expanded to fullscreen. */
  isFullscreen?: boolean;
  /** Toggles fullscreen mode for the study overlay. */
  onToggleFullscreen?: () => void;
  activeProvider?: AIProviderId;
  activeModel?: string;
  onNotify?: (title: string, message: string, kind?: 'info' | 'success' | 'warning' | 'error') => void;
}

function compressImageFileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.onload = () => {
      const rawUrl = String(reader.result ?? '');
      if (file.type === 'image/svg+xml') {
        resolve(rawUrl);
        return;
      }
      const img = new Image();
      img.onerror = () => resolve(rawUrl);
      img.onload = () => {
        const maxSide = 1400;
        const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(rawUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const outType = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        resolve(canvas.toDataURL(outType, 0.88));
      };
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Lumina Slides Studio — calm, spacious PowerPoint-style 3-pane presentation studio.
 * Left: Slim slide rail with drag-reorder & chapters | Center: Floating 16:9 canvas + AI dock | Right: 20 templates.
 */
export function LuminaSlidesWorkspace({
  deck: externalDeck,
  onDeckChange,
  onVaultSaved,
  onActiveSlideChange,
  onClose,
  isFullscreen,
  onToggleFullscreen,
  activeProvider,
  activeModel,
  onNotify,
}: LuminaSlidesWorkspaceProps) {
  const [deck, setDeck] = useState<SlideDeckDocument>(() => externalDeck ?? createStarterSlideDeck());
  const [studioView, setStudioView] = useState<'slides' | 'document'>(() =>
    externalDeck?.outputFormat === 'docx' ? 'document' : 'slides'
  );
  const [activeIndex, setActiveIndex] = useState(0);
  const [historyPast, setHistoryPast] = useState<SlideDeckDocument[]>([]);
  const [historyFuture, setHistoryFuture] = useState<SlideDeckDocument[]>([]);
  const [showTemplates, setShowTemplates] = useState(true);
  const [showNotes, setShowNotes] = useState(false);
  const [isPresenting, setIsPresenting] = useState(false);
  const [generateModalState, setGenerateModalState] = useState<{
    open: boolean;
    mode: 'prompt' | 'import';
  }>({ open: false, mode: 'prompt' });
  const [showVaultModal, setShowVaultModal] = useState(false);
  const [showBrandModal, setShowBrandModal] = useState(false);
  const [showMasterModal, setShowMasterModal] = useState(false);
  const [showMediaModal, setShowMediaModal] = useState(false);
  const [showStudyModal, setShowStudyModal] = useState(false);
  const [showReviewModal, setShowReviewModal] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [isGeneratingImage, setIsGeneratingImage] = useState(false);
  const [isAgentBusy, setIsAgentBusy] = useState(false);
  const [lastAgentSummary, setLastAgentSummary] = useState<string | null>(null);
  const [canRevertAgentEdit, setCanRevertAgentEdit] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState('');
  const [vaultSaveState, setVaultSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const moreMenuRef = useRef<HTMLDivElement>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);
  const lastSavedKeyRef = useRef<string>('');
  const lastExternalDeckIdRef = useRef<string | null>(externalDeck?.id ?? null);
  const preAgentDeckRef = useRef<SlideDeckDocument | null>(null);

  // Sync whenever a different deck is opened from Chat or Sidebar.
  // Never reset activeIndex when externalDeck refreshes for the same deck ID
  // (e.g. after an inline AI edit triggers onVaultSaved).
  useEffect(() => {
    if (!externalDeck) return;
    const isDifferentDeck = externalDeck.id !== lastExternalDeckIdRef.current;
    lastExternalDeckIdRef.current = externalDeck.id;
    setDeck((prev) => {
      if (prev.id === externalDeck.id && prev.updatedAt === externalDeck.updatedAt) return prev;
      return externalDeck;
    });
    if (isDifferentDeck) {
      setStudioView(externalDeck.outputFormat === 'docx' ? 'document' : 'slides');
      setActiveIndex(0);
      setHistoryPast([]);
      setHistoryFuture([]);
      setLastAgentSummary(null);
      setCanRevertAgentEdit(false);
      preAgentDeckRef.current = null;
    } else {
      setActiveIndex((prev) => Math.max(0, Math.min(externalDeck.slides.length - 1, prev)));
    }
  }, [externalDeck]);

  // Debounced local desktop auto-save into OS app-data Slides Vault
  useEffect(() => {
    const saveKey = `${deck.id}::${deck.updatedAt}`;
    if (lastSavedKeyRef.current === saveKey) return;
    const timer = window.setTimeout(async () => {
      setVaultSaveState('saving');
      try {
        await apiJson(`/api/slides/vault/${encodeURIComponent(deck.id)}`, {
          method: 'PUT',
          body: JSON.stringify({ deck }),
        });
        lastSavedKeyRef.current = saveKey;
        setVaultSaveState('saved');
        onVaultSaved?.();
        void syncDeckToWorkspace(deck).catch(() => {
          // Non-fatal workspace mirror fallback
        });
      } catch {
        setVaultSaveState('idle');
      }
    }, 1400);
    return () => window.clearTimeout(timer);
  }, [deck, onVaultSaved]);

  const handleExplicitSaveToSidebar = useCallback(async () => {
    setVaultSaveState('saving');
    try {
      const stamp = new Date().toISOString();
      const deckToSave: SlideDeckDocument = { ...deck, updatedAt: stamp };
      await apiJson(`/api/slides/vault/${encodeURIComponent(deckToSave.id)}`, {
        method: 'PUT',
        body: JSON.stringify({ deck: deckToSave }),
      });
      lastSavedKeyRef.current = `${deckToSave.id}::${stamp}`;
      setDeck(deckToSave);
      onDeckChange?.(deckToSave);
      setVaultSaveState('saved');
      onVaultSaved?.();
      let workspacePath: string | null = null;
      try {
        workspacePath = await syncDeckToWorkspace(deckToSave);
      } catch {
        // Non-fatal workspace mirror fallback
      }
      onNotify?.(
        'Presentation saved',
        workspacePath
          ? `"${deckToSave.title}" saved to workspace ${workspacePath} and Presentations sidebar.`
          : `"${deckToSave.title}" saved in the Presentations sidebar and workspace folder.`,
        'success'
      );
    } catch (err) {
      setVaultSaveState('idle');
      onNotify?.(
        'Save failed',
        err instanceof Error ? err.message : 'Unable to save presentation.',
        'error'
      );
    }
  }, [deck, onDeckChange, onNotify, onVaultSaved]);

  // Close popovers on outside click
  useEffect(() => {
    if (!showMoreMenu && !showExportMenu) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (showMoreMenu && moreMenuRef.current && !moreMenuRef.current.contains(t)) {
        setShowMoreMenu(false);
      }
      if (showExportMenu && exportMenuRef.current && !exportMenuRef.current.contains(t)) {
        setShowExportMenu(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [showMoreMenu, showExportMenu]);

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

  useEffect(() => {
    onActiveSlideChange?.(safeIndex);
  }, [safeIndex, onActiveSlideChange]);

  const density = useMemo(() => analyzeSlideDensity(activeSlide), [activeSlide]);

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

  // Keyboard navigation & Undo/Redo
  useEffect(() => {
    const anyModalOpen =
      isPresenting ||
      generateModalState.open ||
      showVaultModal ||
      showBrandModal ||
      showMasterModal ||
      showMediaModal ||
      showStudyModal ||
      showReviewModal;
    const onKeyDown = (e: KeyboardEvent) => {
      if (anyModalOpen) return;
      const target = e.target as HTMLElement | null;
      const isEditing =
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !isEditing) {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if (!isEditing && studioView === 'slides') {
        if (e.key === 'ArrowDown' || e.key === 'PageDown') {
          e.preventDefault();
          setActiveIndex((i) => Math.min(deck.slides.length - 1, i + 1));
        } else if (e.key === 'ArrowUp' || e.key === 'PageUp') {
          e.preventDefault();
          setActiveIndex((i) => Math.max(0, i - 1));
        } else if (e.key === 'Escape' && onClose) {
          e.preventDefault();
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    deck.slides.length,
    generateModalState.open,
    handleRedo,
    handleUndo,
    isPresenting,
    onClose,
    showBrandModal,
    showMasterModal,
    showMediaModal,
    showReviewModal,
    showStudyModal,
    showVaultModal,
    studioView,
  ]);

  const handleUpdateActiveSlide = useCallback(
    (patch: Partial<SlideItem>, pushUndo = false) => {
      const nextSlides = deck.slides.map((s, idx) => (idx === safeIndex ? { ...s, ...patch } : s));
      const next: SlideDeckDocument = {
        ...deck,
        slides: nextSlides,
        updatedAt: new Date().toISOString(),
      };
      if (pushUndo) {
        commitDeck(next, true);
      } else {
        setDeck(next);
        onDeckChange?.(next);
      }
    },
    [deck, safeIndex, commitDeck, onDeckChange]
  );

  const handleSwitchLayout = (layout: SlideLayoutId) => {
    const templateSlide = createSlideForLayout(layout, safeIndex);
    const merged: SlideItem = {
      ...templateSlide,
      id: activeSlide.id,
      section: activeSlide.section,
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
      chart: activeSlide.chart ?? templateSlide.chart,
      quiz: activeSlide.quiz ?? templateSlide.quiz,
      dialogue: activeSlide.dialogue ?? templateSlide.dialogue,
      code: activeSlide.code ?? templateSlide.code,
      diagram: activeSlide.diagram ?? templateSlide.diagram,
      table: activeSlide.table ?? templateSlide.table,
      math: activeSlide.math ?? templateSlide.math,
      overlays: activeSlide.overlays,
      image: activeSlide.image,
      citation: activeSlide.citation,
      notes: activeSlide.notes ?? templateSlide.notes,
      layout,
    };
    const nextSlides = deck.slides.map((s, i) => (i === safeIndex ? merged : s));
    commitDeck({ ...deck, slides: nextSlides, updatedAt: new Date().toISOString() });
  };

  const handleSelectTemplate = (templateId: SlideTemplateId) => {
    commitDeck({ ...deck, templateId, updatedAt: new Date().toISOString() });
  };

  const handleChangeTransition = (transition: SlideTransitionId) => {
    commitDeck({ ...deck, transition, updatedAt: new Date().toISOString() }, false);
  };

  const handleSaveBrandKit = (brand: SlideBrandKit | undefined) => {
    commitDeck({ ...deck, brand, updatedAt: new Date().toISOString() });
    setLastAgentSummary(brand ? 'Applied Brand Kit across all slides.' : 'Reset Brand Kit to template defaults.');
  };

  const handleSaveMaster = (master: SlideMasterTheme | undefined) => {
    commitDeck({ ...deck, master, updatedAt: new Date().toISOString() });
    setLastAgentSummary(
      master ? 'Updated Slide Master typography, texture & numbering.' : 'Reset Slide Master to template defaults.'
    );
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

  const handleUpdateSlideSection = (idx: number, section: string | undefined) => {
    const nextSlides = deck.slides.map((s, i) => (i === idx ? { ...s, section } : s));
    commitDeck({ ...deck, slides: nextSlides, updatedAt: new Date().toISOString() });
  };

  const handleAutoSplitActiveSlide = () => {
    const [first, second] = splitDenseSlide(activeSlide);
    const nextSlides = [
      ...deck.slides.slice(0, safeIndex),
      first,
      second,
      ...deck.slides.slice(safeIndex + 1),
    ];
    commitDeck({ ...deck, slides: nextSlides, updatedAt: new Date().toISOString() });
    setLastAgentSummary(`Split Slide ${safeIndex + 1} cleanly into two balanced slides.`);
  };

  const handleSaveSnapshot = async (label: string) => {
    await apiJson(`/api/slides/vault/${encodeURIComponent(deck.id)}`, {
      method: 'PUT',
      body: JSON.stringify({ deck, snapshotLabel: label }),
    });
    onVaultSaved?.();
    setLastAgentSummary(`Saved version snapshot "${label}".`);
    onNotify?.('Snapshot saved', `Saved checkpoint "${label}" in local Slides Vault.`, 'success');
  };

  const handleUploadImageFile = useCallback(
    async (file: File) => {
      try {
        const dataUrl = await compressImageFileToDataUrl(file);
        const supportsSplit =
          activeSlide.layout === 'title' ||
          activeSlide.layout === 'visual' ||
          activeSlide.layout === 'bullets' ||
          activeSlide.layout === 'closing';
        const nextLayout: SlideLayoutId = supportsSplit ? activeSlide.layout : 'visual';
        handleUpdateActiveSlide(
          {
            layout: nextLayout,
            image: {
              url: dataUrl,
              alt: file.name.replace(/\.[^.]+$/, ''),
              position: activeSlide.image?.position ?? 'right',
              fit: activeSlide.image?.fit ?? 'cover',
              focalX: activeSlide.image?.focalX ?? 50,
              focalY: activeSlide.image?.focalY ?? 50,
              radius: activeSlide.image?.radius ?? 'md',
            },
          },
          true
        );
        setLastAgentSummary(`Added image to Slide ${safeIndex + 1}.`);
      } catch (err) {
        onNotify?.(
          'Image upload failed',
          err instanceof Error ? err.message : 'Unable to load image file.',
          'error'
        );
      }
    },
    [activeSlide, handleUpdateActiveSlide, onNotify, safeIndex]
  );

  const handleGenerateAiSlideImage = useCallback(
    async (customPrompt?: string) => {
      if (isGeneratingImage) return;
      const promptText =
        (customPrompt ?? '').trim() ||
        `${activeSlide.title}${activeSlide.subtitle ? ` — ${activeSlide.subtitle}` : ''}`;
      setIsGeneratingImage(true);
      setLastAgentSummary(`Creating visual for Slide ${safeIndex + 1}…`);
      try {
        const resp = await apiJson<{ url: string; alt?: string; engine: string }>(
          '/api/slides/generate-image',
          {
            method: 'POST',
            body: JSON.stringify({
              prompt: promptText,
              templateId: deck.templateId,
              provider: activeProvider,
              model: activeModel,
            }),
          }
        );
        if (resp?.url) {
          const supportsSplit =
            activeSlide.layout === 'title' ||
            activeSlide.layout === 'visual' ||
            activeSlide.layout === 'bullets' ||
            activeSlide.layout === 'closing';
          handleUpdateActiveSlide(
            {
              layout: supportsSplit ? activeSlide.layout : 'visual',
              image: {
                url: resp.url,
                alt: resp.alt || activeSlide.title,
                prompt: promptText,
                position: activeSlide.image?.position ?? 'right',
                fit: activeSlide.image?.fit ?? 'cover',
                focalX: activeSlide.image?.focalX ?? 50,
                focalY: activeSlide.image?.focalY ?? 50,
                radius: activeSlide.image?.radius ?? 'md',
              },
            },
            true
          );
          setLastAgentSummary(`Updated visual on Slide ${safeIndex + 1}.`);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to generate slide image.';
        setLastAgentSummary(msg);
        onNotify?.('Image generation failed', msg, 'error');
      } finally {
        setIsGeneratingImage(false);
      }
    },
    [
      activeModel,
      activeProvider,
      activeSlide,
      deck.templateId,
      handleUpdateActiveSlide,
      isGeneratingImage,
      onNotify,
      safeIndex,
    ]
  );

  const handleExportPdf = async () => {
    if (isExporting) return;
    setIsExporting(true);
    setShowExportMenu(false);
    setShowMoreMenu(false);
    try {
      await exportSlideDeckToPdf(deck, (cur, total) => setExportProgress(`PDF ${cur}/${total}`));
      onNotify?.('PDF exported', `${deck.title} (${deck.slides.length} slides) saved as 16:9 PDF.`, 'success');
    } catch (err) {
      onNotify?.(
        'PDF export failed',
        err instanceof Error ? err.message : 'Unable to export presentation PDF.',
        'error'
      );
    } finally {
      setIsExporting(false);
      setExportProgress('');
    }
  };

  const handleExportPptx = async () => {
    if (isExporting) return;
    setIsExporting(true);
    setShowExportMenu(false);
    setShowMoreMenu(false);
    try {
      await exportSlideDeckToPptx(deck, (cur, total) => setExportProgress(`PPTX ${cur}/${total}`));
      onNotify?.(
        'PowerPoint exported',
        `${deck.title} (${deck.slides.length} editable slides) saved as .pptx.`,
        'success'
      );
    } catch (err) {
      onNotify?.(
        'PowerPoint export failed',
        err instanceof Error ? err.message : 'Unable to export .pptx file.',
        'error'
      );
    } finally {
      setIsExporting(false);
      setExportProgress('');
    }
  };

  const handleExportDocx = async () => {
    if (isExporting) return;
    setIsExporting(true);
    setShowExportMenu(false);
    setShowMoreMenu(false);
    try {
      await exportSlideDeckToDocx(deck, (cur, total) => setExportProgress(`DOCX ${cur}/${total}`));
      onNotify?.(
        'Word document exported',
        `${deck.title} (${deck.slides.length} sections) saved as .docx.`,
        'success'
      );
    } catch (err) {
      onNotify?.(
        'Word export failed',
        err instanceof Error ? err.message : 'Unable to export .docx file.',
        'error'
      );
    } finally {
      setIsExporting(false);
      setExportProgress('');
    }
  };

  const handleExportXlsx = async () => {
    if (isExporting) return;
    setIsExporting(true);
    setShowExportMenu(false);
    setShowMoreMenu(false);
    setExportProgress('XLSX');
    try {
      await exportSlideDeckToXlsx(deck);
      onNotify?.(
        'Excel workbook exported',
        `${deck.title} saved as .xlsx with structured data sheets.`,
        'success'
      );
    } catch (err) {
      onNotify?.(
        'Excel export failed',
        err instanceof Error ? err.message : 'Unable to export .xlsx workbook.',
        'error'
      );
    } finally {
      setIsExporting(false);
      setExportProgress('');
    }
  };

  const handleExportHandout = async () => {
    if (isExporting) return;
    setIsExporting(true);
    setShowExportMenu(false);
    setShowMoreMenu(false);
    try {
      await exportSlideHandoutPdf(deck, (cur, total) => setExportProgress(`Handout ${cur}/${total}`));
      onNotify?.(
        'Study handout exported',
        `${deck.title} saved as printable 2-slides-per-page A4 handout PDF.`,
        'success'
      );
    } catch (err) {
      onNotify?.(
        'Handout export failed',
        err instanceof Error ? err.message : 'Unable to export study handout PDF.',
        'error'
      );
    } finally {
      setIsExporting(false);
      setExportProgress('');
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

  const handleRevertLastAiEdit = useCallback(() => {
    const previous = preAgentDeckRef.current;
    if (!previous) return;
    commitDeck(previous, true);
    setActiveIndex((i) => Math.min(previous.slides.length - 1, i));
    preAgentDeckRef.current = null;
    setCanRevertAgentEdit(false);
    setLastAgentSummary('Reverted the last AI edit.');
  }, [commitDeck]);

  const handleAgentUpdate = async (
    instruction: string,
    scope: SlideAgentScope,
    targetIndexOverride?: number,
    range?: { start: number; end: number }
  ) => {
    if (isAgentBusy) return;
    const targetIdx = targetIndexOverride ?? safeIndex;
    preAgentDeckRef.current = deck;
    setCanRevertAgentEdit(false);
    setIsAgentBusy(true);
    setLastAgentSummary(
      scope === 'range' && range
        ? `Updating Slides ${range.start}–${range.end}…`
        : scope === 'single'
          ? `Updating Slide ${targetIdx + 1}…`
          : `Updating all ${deck.slides.length} slides…`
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
          activeSlideIndex: targetIdx,
          rangeStart: range?.start,
          rangeEnd: range?.end,
          provider: activeProvider,
          model: activeModel,
        }),
      });
      if (resp?.deck) {
        const sanitized = sanitizeSlideDeck(resp.deck, deck.title);
        commitDeck(sanitized);
        if (targetIdx >= sanitized.slides.length) {
          setActiveIndex(Math.max(0, sanitized.slides.length - 1));
        }
        setCanRevertAgentEdit(true);
        setLastAgentSummary(resp.summary || 'Updated.');
        onVaultSaved?.();
        void syncDeckToWorkspace(sanitized).catch(() => {
          // Non-fatal workspace mirror fallback
        });
      }
    } catch (err) {
      preAgentDeckRef.current = null;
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
    outline?: SlideOutlineItem[];
  }) => {
    setIsAgentBusy(true);
    try {
      const resp = await apiJson<{ deck: SlideDeckDocument; engine: string }>('/api/slides/generate', {
        method: 'POST',
        body: JSON.stringify({
          prompt: params.prompt,
          slideCount: params.slideCount,
          templateId: params.templateId,
          outline: params.outline,
          provider: activeProvider,
          model: activeModel,
        }),
      });
      if (resp?.deck) {
        const sanitized = sanitizeSlideDeck(resp.deck, params.prompt);
        commitDeck(sanitized);
        setActiveIndex(0);
        setGenerateModalState({ open: false, mode: 'prompt' });
        setCanRevertAgentEdit(false);
        setLastAgentSummary(`Created "${sanitized.title}" (${sanitized.slides.length} slides).`);
        onVaultSaved?.();
        void syncDeckToWorkspace(sanitized).catch(() => {
          // Non-fatal workspace mirror fallback
        });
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

  const handleImportExternalPresentation = async (params: {
    fileName: string;
    contentBase64?: string;
    rawText?: string;
    templateId: SlideTemplateId;
    restyleWithAi: boolean;
  }) => {
    setIsAgentBusy(true);
    try {
      const resp = await apiJson<{ deck: SlideDeckDocument; importedSlidesCount: number }>(
        '/api/slides/import',
        {
          method: 'POST',
          body: JSON.stringify({
            fileName: params.fileName,
            contentBase64: params.contentBase64,
            rawText: params.rawText,
            templateId: params.templateId,
            restyleWithAi: params.restyleWithAi,
            provider: activeProvider,
            model: activeModel,
          }),
        }
      );
      if (resp?.deck) {
        const sanitized = sanitizeSlideDeck(resp.deck, params.fileName);
        commitDeck(sanitized);
        setActiveIndex(0);
        setGenerateModalState({ open: false, mode: 'prompt' });
        setCanRevertAgentEdit(false);
        onVaultSaved?.();
        void syncDeckToWorkspace(sanitized).catch(() => {
          // Non-fatal workspace mirror fallback
        });
        setLastAgentSummary(`Imported "${sanitized.title}" (${sanitized.slides.length} slides).`);
        onNotify?.(
          'Presentation imported',
          `Loaded "${sanitized.title}" with ${sanitized.slides.length} slides.`,
          'success'
        );
      }
    } catch (err) {
      onNotify?.(
        'Import failed',
        err instanceof Error ? err.message : 'Could not import presentation file.',
        'error'
      );
    } finally {
      setIsAgentBusy(false);
    }
  };

  return (
    <div className="flex flex-col w-full h-full min-h-0 min-w-0 bg-[#EAEEF5] dark:bg-[#0D1017] text-[#181B20] dark:text-[#ECEFF4] overflow-hidden">
      {/* Whisper-clean Top Studio Bar */}
      <header className="h-11 shrink-0 px-3 flex items-center justify-between gap-3 border-b border-black/[0.06] dark:border-white/[0.07] bg-white dark:bg-[#151923]">
        {/* Left: Back + Vault + Editable Title */}
        <div className="flex items-center gap-1.5 min-w-0">
          {onClose && (
            <>
              <button
                type="button"
                onClick={onClose}
                className="h-7 px-2 rounded-[7px] text-[12px] font-medium text-[#525A69] dark:text-[#94A3B8] hover:text-[#181B20] dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.07] inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Chat</span>
              </button>
              <span aria-hidden="true" className="w-px h-3.5 bg-black/[0.1] dark:bg-white/[0.1]" />
            </>
          )}

          <button
            type="button"
            onClick={() => setShowVaultModal(true)}
            title="Open Presentations Vault & Version Snapshots"
            className="w-7 h-7 rounded-[7px] flex items-center justify-center text-[#525A69] dark:text-[#94A3B8] hover:text-[#181B20] dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.07] transition-colors cursor-pointer shrink-0"
          >
            <FolderOpen className="w-3.5 h-3.5" />
          </button>

          <input
            type="text"
            value={deck.title}
            onChange={(e) => {
              const next = { ...deck, title: e.target.value, updatedAt: new Date().toISOString() };
              setDeck(next);
              onDeckChange?.(next);
            }}
            aria-label="Presentation title"
            className="min-w-[110px] max-w-[230px] text-[13px] font-semibold bg-transparent border border-transparent hover:border-black/[0.08] dark:hover:border-white/[0.1] focus:border-[#2563EB] dark:focus:border-[#60A5FA] focus:outline-none rounded-[6px] px-2 py-0.5 truncate"
          />

          <button
            type="button"
            disabled={vaultSaveState === 'saving'}
            onClick={() => void handleExplicitSaveToSidebar()}
            title="Save current presentation to Sidebar"
            className="h-7 px-2 rounded-[7px] text-[11.5px] font-medium text-[#525A69] dark:text-[#94A3B8] hover:text-[#181B20] dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.07] inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {vaultSaveState === 'saving' ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : vaultSaveState === 'saved' ? (
              <Check className="w-3 h-3 text-emerald-500" />
            ) : (
              <Save className="w-3 h-3" />
            )}
            <span>{vaultSaveState === 'saving' ? 'Saving…' : vaultSaveState === 'saved' ? 'Saved' : 'Save'}</span>
          </button>
        </div>

        {/* Center: Essential Studio View & Slide Editing Controls */}
        <div className="flex items-center gap-1 shrink-0">
          {/* Compact Slides | Doc mode switcher */}
          <div className="inline-flex items-center p-0.5 rounded-[7px] bg-black/[0.045] dark:bg-white/[0.06] mr-1">
            <button
              type="button"
              onClick={() => setStudioView('slides')}
              className={`h-6 px-2 rounded-[5px] text-[11px] font-medium transition-colors cursor-pointer ${
                studioView === 'slides'
                  ? 'bg-white dark:bg-[#242B3D] text-[#181B20] dark:text-white shadow-xs'
                  : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#181B20] dark:hover:text-white'
              }`}
            >
              Slides
            </button>
            <button
              type="button"
              onClick={() => setStudioView('document')}
              className={`h-6 px-2 rounded-[5px] text-[11px] font-medium transition-colors cursor-pointer ${
                studioView === 'document'
                  ? 'bg-white dark:bg-[#242B3D] text-[#181B20] dark:text-white shadow-xs'
                  : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#181B20] dark:hover:text-white'
              }`}
            >
              Doc
            </button>
          </div>

          <button
            type="button"
            disabled={historyPast.length === 0}
            onClick={handleUndo}
            title="Undo (Ctrl+Z)"
            className="w-7 h-7 rounded-[7px] flex items-center justify-center text-[#525A69] dark:text-[#94A3B8] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] disabled:opacity-30 cursor-pointer"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={historyFuture.length === 0}
            onClick={handleRedo}
            title="Redo (Ctrl+Shift+Z)"
            className="w-7 h-7 rounded-[7px] flex items-center justify-center text-[#525A69] dark:text-[#94A3B8] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] disabled:opacity-30 cursor-pointer"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>

          {studioView === 'slides' && (
            <>
              <span aria-hidden="true" className="w-px h-3.5 bg-black/[0.09] dark:bg-white/[0.1] mx-1" />

              <select
                aria-label="Slide layout"
                value={activeSlide.layout}
                onChange={(e) => handleSwitchLayout(e.target.value as SlideLayoutId)}
                className="h-7 px-2 rounded-[7px] text-[11.5px] font-medium bg-black/[0.035] dark:bg-white/[0.06] text-[#181B20] dark:text-[#ECEFF4] focus:outline-none focus:ring-1 focus:ring-[#2563EB] cursor-pointer"
              >
                {SLIDE_LAYOUT_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => setShowMediaModal(true)}
                title="Stock Photos, AI Visuals, Vector Icons, Draggable Layers & Crop"
                className={`h-7 px-2.5 rounded-[7px] text-[11.5px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  activeSlide.image || (activeSlide.overlays && activeSlide.overlays.length > 0)
                    ? 'bg-[#2563EB]/10 dark:bg-[#3B82F6]/18 text-[#2563EB] dark:text-[#60A5FA]'
                    : 'text-[#525A69] dark:text-[#94A3B8] hover:bg-black/[0.05] dark:hover:bg-white/[0.07]'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Media &amp; Layers</span>
              </button>
            </>
          )}
        </div>

        {/* Right: Templates Toggle, Present, More Menu, Clean Export Split */}
        <div className="flex items-center gap-1.5 shrink-0">
          {studioView === 'slides' && (
            <button
              type="button"
              onClick={() => setShowTemplates((v) => !v)}
              title={showTemplates ? 'Hide templates panel' : 'Show 20 templates'}
              className={`w-7 h-7 rounded-[7px] flex items-center justify-center transition-colors cursor-pointer ${
                showTemplates
                  ? 'bg-black/[0.06] dark:bg-white/[0.1] text-[#181B20] dark:text-white'
                  : 'text-[#525A69] dark:text-[#94A3B8] hover:bg-black/[0.05] dark:hover:bg-white/[0.07]'
              }`}
            >
              <PanelRight className="w-3.5 h-3.5" />
            </button>
          )}

          {onToggleFullscreen && (
            <button
              type="button"
              onClick={onToggleFullscreen}
              title={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
              className="w-7 h-7 rounded-[7px] flex items-center justify-center text-[#525A69] dark:text-[#94A3B8] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer"
            >
              {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsPresenting(true)}
            className="h-7 px-2.5 rounded-[7px] text-[11.5px] font-medium text-[#525A69] dark:text-[#94A3B8] hover:text-[#181B20] dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.07] inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Play className="w-3 h-3" />
            <span>Present</span>
          </button>

          {/* Compact More Menu (tucks Studio tools cleanly away to keep bar serene) */}
          <div className="relative" ref={moreMenuRef}>
            <button
              type="button"
              onClick={() => setShowMoreMenu((v) => !v)}
              title="Studio tools & options"
              className="w-7 h-7 rounded-[7px] flex items-center justify-center text-[#525A69] dark:text-[#94A3B8] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer"
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>

            {showMoreMenu && (
              <div className="absolute right-0 top-9 z-40 w-56 p-1 rounded-[10px] bg-white dark:bg-[#1B202C] border border-black/[0.09] dark:border-white/[0.11] shadow-xl">
                <button
                  type="button"
                  onClick={() => {
                    setShowMoreMenu(false);
                    setGenerateModalState({ open: true, mode: 'prompt' });
                  }}
                  className="w-full px-2.5 py-1.5 rounded-[7px] text-left text-[12px] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] flex items-center gap-2 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                  <span>New AI Deck…</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowMoreMenu(false);
                    setGenerateModalState({ open: true, mode: 'import' });
                  }}
                  className="w-full px-2.5 py-1.5 rounded-[7px] text-left text-[12px] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] flex items-center gap-2 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                  <span>Import .pptx / .csv / .xlsx…</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowMoreMenu(false);
                    setShowStudyModal(true);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-[7px] text-left text-[12px] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] flex items-center gap-2 cursor-pointer"
                >
                  <GraduationCap className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Study Mode (Flashcards)…</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowMoreMenu(false);
                    setShowReviewModal(true);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-[7px] text-left text-[12px] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] flex items-center gap-2 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 opacity-75" />
                  <span>AI Pitch Coach…</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowMoreMenu(false);
                    setShowMasterModal(true);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-[7px] text-left text-[12px] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] flex items-center gap-2 cursor-pointer"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 opacity-75" />
                  <span>Slide Master &amp; Fonts…</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowMoreMenu(false);
                    setShowBrandModal(true);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-[7px] text-left text-[12px] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] flex items-center gap-2 cursor-pointer"
                >
                  <Palette className="w-3.5 h-3.5 opacity-75" />
                  <span>Brand Kit &amp; Logo…</span>
                </button>

                <div className="my-1 border-t border-black/[0.06] dark:border-white/[0.07]" />

                <button
                  type="button"
                  onClick={() => {
                    setShowMoreMenu(false);
                    setShowNotes((v) => !v);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-[7px] text-left text-[12px] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] flex items-center gap-2 cursor-pointer"
                >
                  <StickyNote className="w-3.5 h-3.5 opacity-75" />
                  <span>{showNotes ? 'Hide Speaker Notes' : 'Speaker Notes'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowMoreMenu(false);
                    void handleSaveSnapshot(
                      `Checkpoint ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                    );
                  }}
                  className="w-full px-2.5 py-1.5 rounded-[7px] text-left text-[12px] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] flex items-center gap-2 cursor-pointer"
                >
                  <Clock className="w-3.5 h-3.5 opacity-75" />
                  <span>Save Version Snapshot</span>
                </button>
                {(activeSlide.layout === 'bullets' ||
                  activeSlide.layout === 'visual' ||
                  activeSlide.layout === 'closing') && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowMoreMenu(false);
                      if ((activeSlide.bullets?.length ?? 0) < 7) {
                        handleUpdateActiveSlide(
                          { bullets: [...(activeSlide.bullets ?? []), 'New key insight'] },
                          true
                        );
                      }
                    }}
                    className="w-full px-2.5 py-1.5 rounded-[7px] text-left text-[12px] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] flex items-center gap-2 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 opacity-75" />
                    <span>Add Bullet Point</span>
                  </button>
                )}

                <div className="my-1 border-t border-black/[0.06] dark:border-white/[0.07]" />

                <button
                  type="button"
                  onClick={() => {
                    setShowMoreMenu(false);
                    void exportSingleSlideToPng(deck, safeIndex);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-[7px] text-left text-[12px] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] flex items-center gap-2 cursor-pointer"
                >
                  <ImageIcon className="w-3.5 h-3.5 opacity-75" />
                  <span>Export Slide PNG</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowMoreMenu(false);
                    exportSlideDeckToJson(deck);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-[7px] text-left text-[12px] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] flex items-center gap-2 cursor-pointer"
                >
                  <FileJson className="w-3.5 h-3.5 opacity-75" />
                  <span>Export Deck JSON</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowMoreMenu(false);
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

          {/* Clean Split Export Button: 1-click Primary Format + Dropdown for .pptx, PDF, Word, Excel, Handout */}
          <div className="relative inline-flex items-center" ref={exportMenuRef}>
            <button
              type="button"
              disabled={isExporting}
              onClick={() => {
                if (deck.outputFormat === 'docx') void handleExportDocx();
                else if (deck.outputFormat === 'xlsx') void handleExportXlsx();
                else if (deck.outputFormat === 'pdf') void handleExportPdf();
                else void handleExportPptx();
              }}
              className="h-7 pl-3 pr-2 rounded-l-[7px] bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 text-white text-[11.5px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {isExporting ? (
                <>
                  <Loader2 className="w-3 h-3 animate-spin" />
                  <span className="tabular-nums">{exportProgress}</span>
                </>
              ) : (
                <>
                  <Download className="w-3 h-3" />
                  <span>
                    {deck.outputFormat === 'docx'
                      ? 'Export .docx'
                      : deck.outputFormat === 'xlsx'
                        ? 'Export .xlsx'
                        : deck.outputFormat === 'pdf'
                          ? 'Export PDF'
                          : 'Export .pptx'}
                  </span>
                </>
              )}
            </button>
            <button
              type="button"
              disabled={isExporting}
              onClick={() => setShowExportMenu((v) => !v)}
              title="Export formats (.pptx, PDF, Word .docx, Excel .xlsx, Study Handout)"
              className="h-7 w-6 rounded-r-[7px] bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 text-white border-l border-white/20 flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <ChevronDown className="w-3.5 h-3.5" />
            </button>

            {showExportMenu && (
              <div className="absolute right-0 top-9 z-40 w-60 p-1 rounded-[10px] bg-white dark:bg-[#1B202C] border border-black/[0.09] dark:border-white/[0.11] shadow-xl">
                <button
                  type="button"
                  onClick={() => void handleExportPptx()}
                  className="w-full px-2.5 py-2 rounded-[7px] text-left text-[12px] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] flex items-center gap-2 cursor-pointer"
                >
                  <Presentation className="w-3.5 h-3.5 text-amber-500" />
                  <div>
                    <div className="font-medium leading-tight">PowerPoint (.pptx)</div>
                    <div className="text-[10.5px] text-[#64748B]">Native charts, tables &amp; slides</div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => void handleExportPdf()}
                  className="w-full px-2.5 py-2 rounded-[7px] text-left text-[12px] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] flex items-center gap-2 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                  <div>
                    <div className="font-medium leading-tight">Export PDF (16:9)</div>
                    <div className="text-[10.5px] text-[#64748B]">Print &amp; share ready</div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => void handleExportDocx()}
                  className="w-full px-2.5 py-2 rounded-[7px] text-left text-[12px] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] flex items-center gap-2 cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5 text-sky-500" />
                  <div>
                    <div className="font-medium leading-tight">Word Document (.docx)</div>
                    <div className="text-[10.5px] text-[#64748B]">Editable A4 document &amp; tables</div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => void handleExportXlsx()}
                  className="w-full px-2.5 py-2 rounded-[7px] text-left text-[12px] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] flex items-center gap-2 cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-500" />
                  <div>
                    <div className="font-medium leading-tight">Excel Workbook (.xlsx)</div>
                    <div className="text-[10.5px] text-[#64748B]">Structured multi-sheet data</div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => void handleExportHandout()}
                  className="w-full px-2.5 py-2 rounded-[7px] text-left text-[12px] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] flex items-center gap-2 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5 text-violet-500" />
                  <div>
                    <div className="font-medium leading-tight">Study Handout PDF</div>
                    <div className="text-[10.5px] text-[#64748B]">A4 2-slides/page + ruled lines</div>
                  </div>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Main Workspace: Either Dedicated A4 Document Studio OR 3-Pane Slide Studio */}
      {studioView === 'document' ? (
        <div className="flex-1 min-h-0 flex overflow-hidden">
          <DocumentStudioView
            deck={deck}
            onChangeDeck={(updater) => commitDeck(updater(deck), false)}
            onExportDocx={() => void handleExportDocx()}
            onExportPdf={() => void handleExportPdf()}
            onAiRewriteSection={async (idx, instruction) => {
              await handleAgentUpdate(instruction, 'single', idx);
            }}
            onAddSection={(layout) => handleAddSlide(layout)}
            onDeleteSection={(idx) => handleDeleteSlide(idx)}
            isExporting={isExporting}
            isAiBusy={isAgentBusy}
          />
        </div>
      ) : (
        <div className="flex-1 min-h-0 flex overflow-hidden">
          {/* Left: Slim Numbered Slides Rail with Drag-Reorder & Chapters */}
          <SlideThumbnailsRail
            deck={deck}
            activeIndex={safeIndex}
            onSelectSlide={setActiveIndex}
            onAddSlide={handleAddSlide}
            onDuplicateSlide={handleDuplicateSlide}
            onDeleteSlide={handleDeleteSlide}
            onMoveSlide={handleMoveSlide}
            onUpdateSlideSection={handleUpdateSlideSection}
          />

          {/* Center: Spacious Floating Slide Stage + Aligned AI Dock Directly Underneath */}
          <section className="flex-1 min-w-0 h-full flex flex-col overflow-hidden">
            <div className="flex-1 min-h-0 overflow-y-auto flex flex-col items-center justify-center px-6 py-5 lg:px-10">
              <div className="w-full max-w-[860px] flex flex-col items-center gap-3.5">
                {/* Main 16:9 Slide Canvas */}
                <div className="w-full rounded-[12px] overflow-hidden shadow-[0_14px_40px_rgba(15,23,42,0.12)] dark:shadow-[0_18px_48px_rgba(0,0,0,0.45)] ring-1 ring-black/[0.07] dark:ring-white/[0.09]">
                  <SlideCanvas
                    slide={activeSlide}
                    deckTitle={deck.title}
                    deckAuthor={deck.author}
                    deckUpdatedAt={deck.updatedAt}
                    templateId={deck.templateId}
                    brand={deck.brand}
                    master={deck.master}
                    direction={deck.direction}
                    slideIndex={safeIndex}
                    totalSlides={deck.slides.length}
                    editable
                    isGeneratingImage={isGeneratingImage}
                    onChangeSlide={(patch) => handleUpdateActiveSlide(patch, false)}
                    onRequestAiImage={() => void handleGenerateAiSlideImage()}
                    onUploadImageFile={(file) => void handleUploadImageFile(file)}
                  />
                </div>

                {/* Optional collapsible Speaker Notes */}
                {showNotes && (
                  <div className="w-full">
                    <textarea
                      rows={2}
                      value={activeSlide.notes ?? ''}
                      onChange={(e) => handleUpdateActiveSlide({ notes: e.target.value })}
                      placeholder={`Speaker notes for Slide ${safeIndex + 1}…`}
                      className="w-full rounded-[10px] px-3 py-2 text-[12px] bg-white/85 dark:bg-[#161A24]/90 border border-black/[0.07] dark:border-white/[0.08] text-[#181B20] dark:text-[#ECEFF4] focus:outline-none focus:border-[#2563EB] resize-none"
                    />
                  </div>
                )}

                {/* Sleek Floating AI Dock + Quiet Density Guard Aligned Directly Under the Slide */}
                <SlideAgentBar
                  activeSlideNumber={safeIndex + 1}
                  totalSlides={deck.slides.length}
                  isBusy={isAgentBusy}
                  lastSummary={lastAgentSummary}
                  canRevert={canRevertAgentEdit}
                  onRevert={handleRevertLastAiEdit}
                  onQuickSnapshot={() =>
                    void handleSaveSnapshot(
                      `Before tweak ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                    )
                  }
                  densityNotice={
                    density.isDense && density.reason
                      ? { reason: density.reason, canSplit: density.canSplit }
                      : null
                  }
                  onAutoSplit={handleAutoSplitActiveSlide}
                  onTightenWithAi={() =>
                    void handleAgentUpdate(
                      'Tighten this slide into 3 concise, high-impact executive bullets under 14 words each.',
                      'single'
                    )
                  }
                  onSubmit={(instruction, scope, range) =>
                    handleAgentUpdate(instruction, scope, undefined, range)
                  }
                />
              </div>
            </div>
          </section>

          {/* Right: Collapsible 20 Templates Gallery */}
          {showTemplates && (
            <TemplateGalleryPanel
              activeTemplateId={deck.templateId}
              onSelectTemplate={handleSelectTemplate}
            />
          )}
        </div>
      )}

      {isPresenting && (
        <SlidePresentModal
          deck={deck}
          activeIndex={safeIndex}
          activeProvider={activeProvider}
          onChangeIndex={setActiveIndex}
          onChangeTransition={handleChangeTransition}
          onClose={() => setIsPresenting(false)}
        />
      )}

      {generateModalState.open && (
        <SlideGenerateModal
          initialTemplateId={deck.templateId}
          initialMode={generateModalState.mode}
          isBusy={isAgentBusy}
          activeProvider={activeProvider}
          activeModel={activeModel}
          onGenerate={handleGenerateNewDeck}
          onImportFile={handleImportExternalPresentation}
          onClose={() => setGenerateModalState((s) => ({ ...s, open: false }))}
        />
      )}

      {showVaultModal && (
        <SlideVaultModal
          currentDeck={deck}
          onSelectDeck={(loaded) => {
            commitDeck(sanitizeSlideDeck(loaded, loaded.title));
            setStudioView(loaded.outputFormat === 'docx' ? 'document' : 'slides');
            setActiveIndex(0);
            setLastAgentSummary(`Opened "${loaded.title}".`);
          }}
          onCreateBlankDeck={() => {
            const fresh = createStarterSlideDeck('Untitled Presentation', deck.templateId);
            commitDeck(fresh);
            setStudioView('slides');
            setActiveIndex(0);
            setLastAgentSummary('Started a fresh deck.');
          }}
          onSaveSnapshot={handleSaveSnapshot}
          onClose={() => setShowVaultModal(false)}
        />
      )}

      {showBrandModal && (
        <SlideBrandModal
          brand={deck.brand}
          onSave={handleSaveBrandKit}
          onClose={() => setShowBrandModal(false)}
        />
      )}

      {showMasterModal && (
        <SlideMasterModal
          master={deck.master}
          defaultAccent={resolveSlideTemplate(deck.templateId, deck.brand).accent}
          onSave={handleSaveMaster}
          onClose={() => setShowMasterModal(false)}
        />
      )}

      {showMediaModal && (
        <SlideMediaPickerModal
          slide={activeSlide}
          accentColor={resolveSlideTemplate(deck.templateId, deck.brand, deck.master).accent}
          onUpdateSlide={(patch) => handleUpdateActiveSlide(patch, true)}
          onGenerateAiVisual={handleGenerateAiSlideImage}
          onUploadLocalFile={(file) => void handleUploadImageFile(file)}
          isGeneratingImage={isGeneratingImage}
          onClose={() => setShowMediaModal(false)}
        />
      )}

      {showStudyModal && (
        <SlideStudyModal
          deck={deck}
          onClose={() => setShowStudyModal(false)}
        />
      )}

      {showReviewModal && (
        <SlideReviewModal
          deck={deck}
          activeProvider={activeProvider}
          activeModel={activeModel}
          isBusy={isAgentBusy}
          onFixSlide={async (slideIdx, fixInstruction) => {
            setActiveIndex(slideIdx);
            await handleAgentUpdate(fixInstruction, 'single', slideIdx);
          }}
          onGenerateAllNotes={async () => {
            await handleAgentUpdate(
              'Write concise, natural 2-sentence speaker notes for every slide while preserving all existing slide text and layouts.',
              'all'
            );
          }}
          onSelectSlide={(idx) => {
            setActiveIndex(idx);
            setShowReviewModal(false);
          }}
          onClose={() => setShowReviewModal(false)}
        />
      )}
    </div>
  );
}
