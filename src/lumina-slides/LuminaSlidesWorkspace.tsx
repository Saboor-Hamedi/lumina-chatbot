/**
 * LuminaSlidesWorkspace
 * Calm, spacious PowerPoint-style 3-pane presentation studio coordinator.
 *
 * Module guideline: Keep this file focused and strictly under 700 lines of code
 * (comments excluded). Split UI panels/hooks into sibling modules if it grows.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Image as ImageIcon,
  Loader2,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react';
import { apiJson } from '../lib/apiClient';
import { syncDeckToWorkspace } from '../services/slideWorkspaceClient';
import type { AIProviderId } from '../types/lumina';
import {
  createSlideForLayout,
  createStarterSlideDeck,
  makeSlideId,
  sanitizeSlideDeck,
  type ActiveSlideSelection,
  type SlideAgentScope,
  type SlideBrandKit,
  type SlideDeckDocument,
  type SlideItem,
  type SlideLayoutId,
  type SlideMasterTheme,
  type SlideOutlineItem,
  type SlideOverlayElement,
  type SlideTemplateId,
  type SlideTransitionId,
} from './slideTypes';
import { DocumentStudioView } from './components/DocumentStudioView';
import { SlideAgentBar } from './components/SlideAgentBar';
import { SlideCanvas } from './components/SlideCanvas';
import { SlideThumbnailsRail } from './components/SlideThumbnailsRail';
import { SlideWorkspaceHeader } from './components/SlideWorkspaceHeader';
import { SlideWorkspaceModals } from './components/SlideWorkspaceModals';
import { useSlideAgentActions } from './hooks/useSlideAgentActions';
import { useSlideDeckExports } from './hooks/useSlideDeckExports';
import { analyzeSlideDensity, splitDenseSlide } from './utils/slideDensityGuard';
import {
  applyDesignTemplateToSlide,
  convertSlideLayoutPreservingContent,
  resetSlideDesignOverride,
} from './utils/slideLayoutConverter';
import { exportSlideDeckToJson } from './utils/slidePdfExporter';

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
  onOpen3DScene?: (vaultPath: string) => void;
  onOpenCanvasScene?: (vaultPath: string) => void;
  onNotify?: (title: string, message: string, kind?: 'info' | 'success' | 'warning' | 'error') => void;
}

/**
 * Lumina Slides Studio — calm, spacious PowerPoint-style 3-pane presentation studio.
 * Left: Slim slide rail with drag-reorder & chapters | Center: Floating 16:9 canvas + AI dock | Right: Templates.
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
  onOpen3DScene,
  onOpenCanvasScene,
  onNotify,
}: LuminaSlidesWorkspaceProps) {
  const [deck, setDeck] = useState<SlideDeckDocument>(() => externalDeck ?? createStarterSlideDeck());
  const [studioView, setStudioView] = useState<'slides' | 'document'>(() =>
    externalDeck?.outputFormat === 'docx' ? 'document' : 'slides'
  );
  const [activeIndex, setActiveIndex] = useState(0);
  const [historyPast, setHistoryPast] = useState<SlideDeckDocument[]>([]);
  const [historyFuture, setHistoryFuture] = useState<SlideDeckDocument[]>([]);
  const [showLeftRail, setShowLeftRail] = useState(true);
  const [ribbonPinned, setRibbonPinned] = useState(true);
  const [showNotes, setShowNotes] = useState(false);
  const [drawMode, setDrawMode] = useState(false);
  const [drawColor, setDrawColor] = useState<string>(
    () => externalDeck?.brand?.accentOverride || '#2563EB'
  );
  const [drawStrokeWidth, setDrawStrokeWidth] = useState<number>(3);
  const [activeSelection, setActiveSelection] = useState<ActiveSlideSelection>(null);

  // Load persisted ribbon pin preference from OS app-data settings.json
  useEffect(() => {
    let active = true;
    apiJson<{ slidesRibbonPinned?: boolean }>('/api/settings')
      .then((s) => {
        if (active && typeof s?.slidesRibbonPinned === 'boolean') {
          setRibbonPinned(s.slidesRibbonPinned);
        }
      })
      .catch(() => {
        // Default pinned if settings unavailable
      });
    return () => {
      active = false;
    };
  }, []);

  const handleToggleRibbonPin = useCallback(() => {
    setRibbonPinned((prev) => {
      const next = !prev;
      void apiJson('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({ slidesRibbonPinned: next }),
      }).catch(() => {
        // Non-fatal persistence failure
      });
      return next;
    });
  }, []);
  const [isPresenting, setIsPresenting] = useState(false);
  const [showBeforeDiff, setShowBeforeDiff] = useState(false);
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
  const [vaultSaveState, setVaultSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const moreMenuRef = useRef<HTMLDivElement>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);
  const lastSavedKeyRef = useRef<string>(
    externalDeck ? `${externalDeck.id}::${externalDeck.updatedAt}` : ''
  );
  const lastExternalDeckIdRef = useRef<string | null>(externalDeck?.id ?? null);
  const preAgentDeckRef = useRef<SlideDeckDocument | null>(null);

  // Sync whenever a different deck is opened from Chat or Sidebar.
  // Never reset activeIndex when externalDeck refreshes for the same deck ID
  // (e.g. after an inline AI edit triggers onVaultSaved).
  useEffect(() => {
    if (!externalDeck) return;
    const isDifferentDeck = externalDeck.id !== lastExternalDeckIdRef.current;
    lastExternalDeckIdRef.current = externalDeck.id;
    // Mark this externally loaded deck as already persisted so merely opening it never triggers an auto-save
    lastSavedKeyRef.current = `${externalDeck.id}::${externalDeck.updatedAt}`;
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

  useEffect(() => {
    setActiveSelection(null);
  }, [activeSlide?.id]);

  const selectedFontTarget = useMemo<{ label: string; displayValue: string } | null>(() => {
    if (!activeSelection || !activeSlide) return null;
    if (activeSelection.kind === 'overlay') {
      const ov = (activeSlide.overlays ?? []).find((o) => o.id === activeSelection.id);
      if (!ov) return null;
      const fallback = ov.kind === '3d-text' ? 36 : ov.kind === 'label' || ov.kind === 'badge' ? 12 : 14;
      const fs = ov.fontSize ?? fallback;
      return { label: activeSelection.label, displayValue: `${Math.round(fs)}px` };
    }
    if (activeSelection.kind === 'ooxml') {
      const el = activeSlide.ooxmlScene?.elements[activeSelection.index];
      if (!el || el.kind !== 'shape') return null;
      const firstPt =
        el.paragraphs?.flatMap((p) => p.runs).find((r) => typeof r.fontSizePt === 'number')?.fontSizePt ?? 16;
      return { label: activeSelection.label, displayValue: `${Math.round(firstPt)}pt` };
    }
    if (activeSelection.kind === 'native') {
      const fs = activeSlide.elementStyles?.[activeSelection.blockKey]?.fontSize ?? activeSelection.defaultFontSize;
      return { label: activeSelection.label, displayValue: `${Math.round(fs)}px` };
    }
    return null;
  }, [activeSelection, activeSlide]);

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
      const isEditing = Boolean(
        target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.tagName === 'SELECT' ||
            target.closest('[role="listbox"], [role="menu"]'))
      );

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
        } else if (e.key === 'Escape') {
          if (drawMode) {
            e.preventDefault();
            setDrawMode(false);
          } else if (onClose) {
            e.preventDefault();
            onClose();
          }
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    deck.slides.length,
    drawMode,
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
    const merged = convertSlideLayoutPreservingContent(activeSlide, layout);
    const nextSlides = deck.slides.map((s, i) => (i === safeIndex ? merged : s));
    commitDeck({ ...deck, slides: nextSlides, updatedAt: new Date().toISOString() });
  };

  const handleSelectTemplate = (templateId: SlideTemplateId, applyTo: 'slide' | 'deck' = 'deck') => {
    const baseDefaultTemplateId = deck.originalTemplateId ?? deck.templateId;
    if (applyTo === 'slide') {
      const nextSlides = deck.slides.map((s, i) =>
        i === safeIndex ? applyDesignTemplateToSlide(s, templateId, false) : s
      );
      commitDeck({
        ...deck,
        originalTemplateId: baseDefaultTemplateId,
        slides: nextSlides,
        updatedAt: new Date().toISOString(),
      });
    } else {
      const nextSlides = deck.slides.map((s) => applyDesignTemplateToSlide(s, templateId, true));
      commitDeck({
        ...deck,
        templateId,
        originalTemplateId: baseDefaultTemplateId,
        slides: nextSlides,
        updatedAt: new Date().toISOString(),
      });
    }
  };

  const handleApplyDefaultTemplate = (applyTo: 'slide' | 'deck' = 'slide') => {
    const defaultTemplateId = deck.originalTemplateId ?? deck.templateId;
    if (applyTo === 'slide') {
      const restored = resetSlideDesignOverride(activeSlide);
      const isImportedSlide = Boolean(restored.ooxmlScene);
      const nextSlide: SlideItem = {
        ...restored,
        templateId:
          isImportedSlide || deck.templateId === defaultTemplateId
            ? undefined
            : defaultTemplateId,
      };
      const nextSlides = deck.slides.map((s, i) => (i === safeIndex ? nextSlide : s));
      commitDeck({
        ...deck,
        slides: nextSlides,
        updatedAt: new Date().toISOString(),
      });
      onNotify?.(
        'Default template restored',
        `Restored Slide ${safeIndex + 1} to your default template.`,
        'info'
      );
    } else {
      const nextSlides = deck.slides.map((s) => resetSlideDesignOverride(s));
      commitDeck({
        ...deck,
        templateId: defaultTemplateId,
        slides: nextSlides,
        updatedAt: new Date().toISOString(),
      });
      onNotify?.(
        'Default template restored',
        `Restored all ${deck.slides.length} slides to your default template.`,
        'info'
      );
    }
  };

  const handleInsertOverlay = useCallback(
    (ov: SlideOverlayElement) => {
      setDrawMode(false);
      handleUpdateActiveSlide(
        { overlays: [...(activeSlide.overlays ?? []), ov] },
        true
      );
      const label =
        ov.kind === 'label' || ov.kind === 'badge'
          ? 'Label'
          : ov.kind === 'text' || ov.kind === 'textbox'
            ? 'Text Box'
            : ov.kind === '3d-text'
              ? '3D Text'
              : ov.kind === 'shape'
                ? 'Shape'
                : 'Element';
      const fallback = ov.kind === '3d-text' ? 36 : ov.kind === 'label' || ov.kind === 'badge' ? 12 : 14;
      setActiveSelection({ kind: 'overlay', id: ov.id, label, fontSize: ov.fontSize ?? fallback });
    },
    [activeSlide.overlays, handleUpdateActiveSlide]
  );

  const handleChangeTransition = (transition: SlideTransitionId) => {
    commitDeck({ ...deck, transition, updatedAt: new Date().toISOString() }, false);
  };

  const handleSaveBrandKit = (brand: SlideBrandKit | undefined, pushUndo = true) => {
    const next: SlideDeckDocument = { ...deck, brand, updatedAt: new Date().toISOString() };
    if (pushUndo) {
      commitDeck(next, true);
      setLastAgentSummary(brand ? 'Updated footer settings.' : 'Reset footer to deck default.');
    } else {
      setDeck(next);
      onDeckChange?.(next);
    }
  };

  const handleSaveMaster = (master: SlideMasterTheme | undefined, pushUndo = true) => {
    const next: SlideDeckDocument = { ...deck, master, updatedAt: new Date().toISOString() };
    if (pushUndo) {
      commitDeck(next, true);
      setLastAgentSummary(
        master ? 'Updated Slide Master typography, texture & numbering.' : 'Reset Slide Master to template defaults.'
      );
    } else {
      setDeck(next);
      onDeckChange?.(next);
    }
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
    try {
      await apiJson(`/api/slides/vault/${encodeURIComponent(deck.id)}`, {
        method: 'PUT',
        body: JSON.stringify({ deck, createSnapshot: true, snapshotLabel: label }),
      });
      onVaultSaved?.();
      setLastAgentSummary(`Saved version snapshot "${label}".`);
      onNotify?.('Snapshot saved', `Saved checkpoint "${label}" in local Slides Vault.`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to save snapshot right now.';
      setLastAgentSummary(msg);
      onNotify?.('Snapshot failed', msg, 'error');
    }
  };

  const {
    streamStatus,
    streamSteps,
    streamThinking,
    streamReply,
    streamSlideCount,
    streamStartedAt,
    handleStopAgentStream,
    handleClearAgentStream,
    handleUploadImageFile,
    handleGenerateAiSlideImage,
    handleRevertLastAiEdit,
    handleAgentUpdate,
    handleGenerateNewDeck,
    handleImportExternalPresentation,
  } = useSlideAgentActions({
    deck,
    activeSlide,
    safeIndex,
    activeProvider,
    activeModel,
    isAgentBusy,
    isGeneratingImage,
    preAgentDeckRef,
    commitDeck,
    setActiveIndex,
    setIsAgentBusy,
    setIsGeneratingImage,
    setCanRevertAgentEdit,
    setLastAgentSummary,
    setGenerateModalState,
    setStudioView,
    handleUpdateActiveSlide,
    onVaultSaved,
    onNotify,
  });

  const {
    isExporting,
    exportProgress,
    handleExportPdf,
    handleExportPptx,
    handleExportDocx,
    handleExportXlsx,
    handleExportHandout,
    handleImportJson,
  } = useSlideDeckExports({
    deck,
    commitDeck,
    setActiveIndex,
    setLastAgentSummary,
    setShowExportMenu,
    setShowMoreMenu,
    onNotify,
  });


  return (
    <div className="flex flex-col w-full h-full min-h-0 min-w-0 bg-[#EAEEF5] dark:bg-[#0D1017] text-[#181B20] dark:text-[#ECEFF4] overflow-hidden">
      <SlideWorkspaceHeader
        deck={deck}
        activeSlide={activeSlide}
        safeIndex={safeIndex}
        studioView={studioView}
        vaultSaveState={vaultSaveState}
        canUndo={historyPast.length > 0}
        canRedo={historyFuture.length > 0}
        showLeftRail={showLeftRail}
        ribbonPinned={ribbonPinned}
        showNotes={showNotes}
        drawMode={drawMode}
        isExporting={isExporting}
        exportProgress={exportProgress}
        isAgentBusy={isAgentBusy}
        isFullscreen={isFullscreen}
        fileInputRef={fileInputRef}
        onClose={onClose}
        onToggleFullscreen={onToggleFullscreen}
        onToggleLeftRail={() => setShowLeftRail((v) => !v)}
        onToggleRibbonPin={handleToggleRibbonPin}
        onSetStudioView={setStudioView}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onAddSlide={handleAddSlide}
        onSwitchLayout={handleSwitchLayout}
        selectedFontTarget={selectedFontTarget}
        onChangeFontScale={(delta) => {
          // 1. Selected freeform overlay (Label, Text Box, Shape, 3D Text) -> resize ONLY that overlay
          if (activeSelection?.kind === 'overlay') {
            const target = (activeSlide.overlays ?? []).find((o) => o.id === activeSelection.id);
            if (target) {
              const fallback =
                target.kind === '3d-text' ? 36 : target.kind === 'label' || target.kind === 'badge' ? 12 : 14;
              const curFs = target.fontSize ?? fallback;
              const nextFs =
                delta === 'reset'
                  ? fallback
                  : Math.max(8, Math.min(96, Math.round(curFs + (delta > 0 ? 2 : -2))));
              handleUpdateActiveSlide(
                {
                  overlays: (activeSlide.overlays ?? []).map((o) =>
                    o.id === target.id ? { ...o, fontSize: nextFs } : o
                  ),
                },
                true
              );
              return;
            }
          }

          // 2. Selected imported PPTX / OOXML shape -> resize ONLY that single OOXML label
          if (activeSelection?.kind === 'ooxml' && activeSlide.ooxmlScene) {
            const el = activeSlide.ooxmlScene.elements[activeSelection.index];
            if (el && el.kind === 'shape' && el.paragraphs) {
              const stepPt = delta === 'reset' ? 0 : delta > 0 ? 2 : -2;
              const nextScene = {
                ...activeSlide.ooxmlScene,
                elements: activeSlide.ooxmlScene.elements.map((item, idx) =>
                  idx === activeSelection.index && item.kind === 'shape' && item.paragraphs
                    ? {
                        ...item,
                        paragraphs: item.paragraphs.map((p) => ({
                          ...p,
                          runs: p.runs.map((r) => ({
                            ...r,
                            fontSizePt:
                              delta === 'reset'
                                ? 16
                                : Math.max(8, Math.min(96, Math.round(((r.fontSizePt ?? 16) + stepPt) * 10) / 10)),
                          })),
                        })),
                      }
                    : item
                ),
              };
              handleUpdateActiveSlide({ ooxmlScene: nextScene }, true);
              return;
            }
          }

          // 3. Selected native template label (Title, Subtitle, Bullet, Callout, Metric, Column, Quote, Footer) -> resize ONLY that label
          if (activeSelection?.kind === 'native') {
            const prevAll = { ...(activeSlide.elementStyles ?? {}) };
            const prevEntry = { ...(prevAll[activeSelection.blockKey] ?? {}) };
            if (delta === 'reset') {
              delete prevEntry.fontSize;
              if (Object.keys(prevEntry).length === 0) {
                delete prevAll[activeSelection.blockKey];
              } else {
                prevAll[activeSelection.blockKey] = prevEntry;
              }
            } else {
              const curFs = prevEntry.fontSize ?? activeSelection.defaultFontSize;
              const nextFs = Math.max(8, Math.min(96, Math.round((curFs + (delta > 0 ? 2 : -2)) * 10) / 10));
              prevAll[activeSelection.blockKey] = { ...prevEntry, fontSize: nextFs };
            }
            handleUpdateActiveSlide(
              { elementStyles: Object.keys(prevAll).length > 0 ? prevAll : undefined },
              true
            );
            return;
          }

          // 4. No individual label selected -> scale the entire slide intentionally
          const cur = activeSlide.fontScale ?? 1;
          const nextScale =
            delta === 'reset'
              ? 1
              : Math.max(0.7, Math.min(1.5, Math.round((cur + delta) * 100) / 100));
          const ratio = cur > 0 ? nextScale / cur : 1;
          const nextOoxml = activeSlide.ooxmlScene
            ? {
                ...activeSlide.ooxmlScene,
                elements: activeSlide.ooxmlScene.elements.map((el) =>
                  el.kind === 'shape' && el.paragraphs
                    ? {
                        ...el,
                        paragraphs: el.paragraphs.map((p) => ({
                          ...p,
                          runs: p.runs.map((r) => ({
                            ...r,
                            fontSizePt: r.fontSizePt
                              ? Math.max(8, Math.min(96, Math.round(r.fontSizePt * ratio * 10) / 10))
                              : r.fontSizePt,
                          })),
                        })),
                      }
                    : el
                ),
              }
            : undefined;
          handleUpdateActiveSlide(
            {
              fontScale: nextScale === 1 ? undefined : nextScale,
              ...(nextOoxml ? { ooxmlScene: nextOoxml } : {}),
            },
            true
          );
        }}
        onSelectTemplate={handleSelectTemplate}
        onApplyDefaultTemplate={handleApplyDefaultTemplate}
        onApplyStyleToAll={() => {
          const targetTemplate = activeSlide.templateId ?? deck.templateId;
          commitDeck(
            {
              ...deck,
              templateId: targetTemplate,
              slides: deck.slides.map((s) => ({
                ...s,
                templateId: targetTemplate,
                is3D: activeSlide.is3D,
                title3D: activeSlide.title3D,
                footer3D: activeSlide.footer3D,
                hideMotif: activeSlide.hideMotif,
                hideFooter: activeSlide.hideFooter,
                hideMeta: activeSlide.hideMeta,
              })),
            },
            true
          );
          onNotify?.('Style synced', `Applied Slide ${safeIndex + 1}'s style to all ${deck.slides.length} slides.`, 'info');
        }}
        onResetSlideTemplate={() => {
          const restored = resetSlideDesignOverride(activeSlide);
          handleUpdateActiveSlide(
            {
              templateId: restored.templateId,
              ooxmlScene: restored.ooxmlScene,
              originalOoxmlScene: restored.originalOoxmlScene,
            },
            true
          );
          onNotify?.('Theme reset', `Restored Slide ${safeIndex + 1} to the deck theme.`, 'info');
        }}
        onInsertOverlay={handleInsertOverlay}
        onToggleDrawMode={() => setDrawMode((v) => !v)}
        onSaveBrandKit={handleSaveBrandKit}
        onSaveMaster={handleSaveMaster}
        onToggleNotes={() => setShowNotes((v) => !v)}
        onOpenGenerateModal={(mode) => setGenerateModalState({ open: true, mode })}
        onOpenMediaModal={() => setShowMediaModal(true)}
        onOpenStudyModal={() => setShowStudyModal(true)}
        onOpenReviewModal={() => setShowReviewModal(true)}
        onFixOverflowAndPolish={() =>
          void handleAgentUpdate(
            'Check all slides for empty or overflowing text, fill any empty slides on topic, and tighten overflowing slides so zero text is hidden.',
            'all'
          )
        }
        onToggleSlide3D={() => handleUpdateActiveSlide({ is3D: !activeSlide.is3D }, true)}
        onStartPresenting={() => setIsPresenting(true)}
        onExportPptx={() => void handleExportPptx()}
        onExportPdf={() => void handleExportPdf()}
        onExportDocx={() => void handleExportDocx()}
        onExportXlsx={() => void handleExportXlsx()}
        onExportHandout={() => void handleExportHandout()}
        onExportJson={exportSlideDeckToJson}
        onImportJson={handleImportJson}
      />

      {/* Main Workspace: Shared Collapsible Left Rail + Either A4 Document Studio OR Slide Studio */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {showLeftRail && (
          <SlideThumbnailsRail
            deck={deck}
            activeIndex={safeIndex}
            onSelectSlide={(idx) => {
              setActiveIndex(idx);
              if (studioView === 'document') {
                const el = document.getElementById(`doc-section-${idx}`);
                if (el && el.parentElement) {
                  el.parentElement.scrollTo({ top: Math.max(0, el.offsetTop - 24), behavior: 'smooth' });
                }
              }
            }}
            onAddSlide={handleAddSlide}
            onDuplicateSlide={handleDuplicateSlide}
            onDeleteSlide={handleDeleteSlide}
            onMoveSlide={handleMoveSlide}
            onUpdateSlideSection={handleUpdateSlideSection}
          />
        )}

        {studioView === 'document' ? (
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
        ) : (
          <section className="flex-1 min-w-0 h-full flex flex-col overflow-hidden">
            <div className="flex-1 min-h-0 overflow-y-auto flex flex-col items-center justify-center px-6 py-4 lg:px-10">
              <div className="w-full max-w-[900px] flex flex-col items-center gap-3">
                {/* Main 16:9 Slide Canvas (supports Before/After diff preview & file drop) */}
                <div
                  onDragOver={(e) => {
                    if (e.dataTransfer.types.includes('Files')) e.preventDefault();
                  }}
                  onDrop={(e) => {
                    const file = e.dataTransfer.files?.[0];
                    if (!file) return;
                    if (/\.(pdf|pptx|md|markdown|txt|csv|tsv|xlsx)$/i.test(file.name)) {
                      e.preventDefault();
                      e.stopPropagation();
                      const reader = new FileReader();
                      reader.onload = () => {
                        const raw = typeof reader.result === 'string' ? reader.result : '';
                        const base64 = raw.includes(',') ? raw.split(',')[1] : raw;
                        void handleImportExternalPresentation({
                          fileName: file.name,
                          contentBase64: base64,
                          templateId: deck.templateId,
                          restyleWithAi: false,
                        });
                      };
                      reader.readAsDataURL(file);
                    }
                  }}
                  className={`relative w-full overflow-hidden shadow-[0_14px_40px_rgba(15,23,42,0.12)] dark:shadow-[0_18px_48px_rgba(0,0,0,0.45)] ring-1 ring-black/[0.07] dark:ring-white/[0.09] ${
                    deck.master?.cornerRadius === 'lg'
                      ? 'rounded-[16px]'
                      : deck.master?.cornerRadius === 'md'
                        ? 'rounded-[10px]'
                        : deck.master?.cornerRadius === 'sm'
                          ? 'rounded-[4px]'
                          : 'rounded-none'
                  }`}
                >
                  {showBeforeDiff && canRevertAgentEdit && preAgentDeckRef.current && (
                    <div className="absolute top-3 left-1/2 -translate-x-1/2 z-40 px-3 py-1 rounded-full bg-amber-500 text-white text-[11px] font-semibold shadow-md pointer-events-none">
                      Previewing Before — click Show After to return
                    </div>
                  )}
                  <SlideCanvas
                    slide={
                      showBeforeDiff && canRevertAgentEdit && preAgentDeckRef.current?.slides[safeIndex]
                        ? preAgentDeckRef.current.slides[safeIndex]
                        : activeSlide
                    }
                    deckTitle={deck.title}
                    deckAuthor={deck.author}
                    deckUpdatedAt={deck.updatedAt}
                    templateId={activeSlide.templateId ?? deck.templateId}
                    brand={deck.brand}
                    master={deck.master}
                    direction={deck.direction}
                    slideIndex={safeIndex}
                    totalSlides={deck.slides.length}
                    editable
                    drawMode={drawMode}
                    drawColor={drawColor}
                    drawStrokeWidth={drawStrokeWidth}
                    onChangeDrawColor={setDrawColor}
                    onChangeDrawStrokeWidth={setDrawStrokeWidth}
                    onExitDrawMode={() => setDrawMode(false)}
                    onUndoLastStroke={() => {
                      const list = activeSlide.overlays ?? [];
                      for (let i = list.length - 1; i >= 0; i -= 1) {
                        if (list[i].kind === 'freehand') {
                          handleUpdateActiveSlide(
                            { overlays: [...list.slice(0, i), ...list.slice(i + 1)] },
                            true
                          );
                          return;
                        }
                      }
                    }}
                    onOpen3DScene={onOpen3DScene}
                    onOpenCanvasScene={onOpenCanvasScene}
                    activeSelection={activeSelection}
                    onSelectionChange={setActiveSelection}
                    isGeneratingImage={isGeneratingImage}
                    onChangeSlide={(patch, pushUndo) => handleUpdateActiveSlide(patch, pushUndo ?? false)}
                    onRequestAiImage={() => void handleGenerateAiSlideImage()}
                    onUploadImageFile={(file) => void handleUploadImageFile(file)}
                  />
                </div>

                {/* Optional collapsible Speaker Notes with 1-click Delete/Clear & Hide */}
                {showNotes && (
                  <div className="w-full rounded-[11px] bg-white/90 dark:bg-[#161A24]/92 border border-black/[0.07] dark:border-white/[0.08] overflow-hidden shadow-sm">
                    <div className="px-3 py-1.5 border-b border-black/[0.05] dark:border-white/[0.06] flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8]">
                        <StickyNote className="w-3 h-3 text-amber-500" />
                        <span>Speaker notes · Slide {safeIndex + 1}</span>
                      </span>
                      <div className="flex items-center gap-1">
                        {Boolean(activeSlide.notes?.trim()) && (
                          <button
                            type="button"
                            onClick={() => {
                              handleUpdateActiveSlide({ notes: '' }, true);
                              onNotify?.('Speaker note deleted', `Removed note from Slide ${safeIndex + 1}.`, 'info');
                            }}
                            title="Delete speaker note"
                            className="h-6 px-2 rounded-md text-[10.5px] font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 inline-flex items-center gap-1 cursor-pointer transition-colors"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Delete</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setShowNotes(false)}
                          title="Hide notes"
                          className="p-1 rounded-md text-[#64748B] hover:text-[#0F172A] dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                    <textarea
                      rows={2}
                      value={activeSlide.notes ?? ''}
                      onChange={(e) => handleUpdateActiveSlide({ notes: e.target.value })}
                      placeholder={`Write speaker notes for Slide ${safeIndex + 1}…`}
                      className="w-full px-3 py-2 text-[12px] bg-transparent text-[#181B20] dark:text-[#ECEFF4] focus:outline-none resize-none"
                    />
                  </div>
                )}
              </div>
            </div>

            {/* Anchored Bottom Inline AI Composer Dock (z-50 keeps floating tray strictly above all 3D slide shapes) */}
            <div className="relative z-50 shrink-0 px-6 pb-4 pt-2 lg:px-10 flex justify-center">
              <div className="w-full max-w-[780px]">
                <SlideAgentBar
                  activeSlideNumber={safeIndex + 1}
                  totalSlides={deck.slides.length}
                  isBusy={isAgentBusy}
                  lastSummary={lastAgentSummary}
                  streamStatus={streamStatus}
                  streamSteps={streamSteps}
                  streamThinking={streamThinking}
                  streamReply={streamReply}
                  streamSlideCount={streamSlideCount}
                  streamStartedAt={streamStartedAt}
                  onStopStream={handleStopAgentStream}
                  onClearStream={handleClearAgentStream}
                  canRevert={canRevertAgentEdit}
                  onRevert={() => {
                    setShowBeforeDiff(false);
                    handleRevertLastAiEdit();
                  }}
                  showBeforeDiff={showBeforeDiff}
                  onToggleBeforeDiff={() => setShowBeforeDiff((v) => !v)}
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
        )}
      </div>

      <SlideWorkspaceModals
        deck={deck}
        activeSlide={activeSlide}
        safeIndex={safeIndex}
        activeProvider={activeProvider}
        activeModel={activeModel}
        isAgentBusy={isAgentBusy}
        isGeneratingImage={isGeneratingImage}
        isPresenting={isPresenting}
        generateModalState={generateModalState}
        showVaultModal={showVaultModal}
        showBrandModal={showBrandModal}
        showMasterModal={showMasterModal}
        showMediaModal={showMediaModal}
        showStudyModal={showStudyModal}
        showReviewModal={showReviewModal}
        setActiveIndex={setActiveIndex}
        setStudioView={setStudioView}
        setIsPresenting={setIsPresenting}
        setGenerateModalState={setGenerateModalState}
        setShowVaultModal={setShowVaultModal}
        setShowBrandModal={setShowBrandModal}
        setShowMasterModal={setShowMasterModal}
        setShowMediaModal={setShowMediaModal}
        setShowStudyModal={setShowStudyModal}
        setShowReviewModal={setShowReviewModal}
        setLastAgentSummary={setLastAgentSummary}
        commitDeck={commitDeck}
        handleChangeTransition={handleChangeTransition}
        handleGenerateNewDeck={handleGenerateNewDeck}
        handleImportExternalPresentation={handleImportExternalPresentation}
        handleSaveSnapshot={handleSaveSnapshot}
        handleSaveBrandKit={handleSaveBrandKit}
        handleSaveMaster={handleSaveMaster}
        handleUpdateActiveSlide={handleUpdateActiveSlide}
        handleGenerateAiSlideImage={handleGenerateAiSlideImage}
        handleUploadImageFile={handleUploadImageFile}
        handleAgentUpdate={handleAgentUpdate}
      />
    </div>
  );
}
