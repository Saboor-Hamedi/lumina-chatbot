/**
 * SlideWorkspaceHeader
 * Polished PowerPoint-style tabbed Ribbon header for Lumina Slides Studio.
 * Uses smooth Left/Right paging buttons instead of horizontal scrollbars,
 * refined icon-over-label Insert tiles, clean underline tab indicators,
 * and an inline Design gallery showing all 26 templates with thumbnails.
 *
 * Module guideline: Keep this file focused and strictly under 700 lines of code.
 */

import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import {
  ArrowLeft,
  BarChart3,
  Box,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Code2,
  Columns2,
  Download,
  FileJson,
  FileSpreadsheet,
  FileText,
  GitBranch,
  GitCompareArrows,
  GraduationCap,
  HelpCircle,
  Image as ImageIcon,
  LayoutGrid,
  List,
  Loader2,
  Maximize2,
  MessageSquare,
  Minimize2,
  PanelLeft,
  Pencil,
  Pin,
  PinOff,
  Play,
  Plus,
  Presentation,
  Printer,
  Quote,
  Redo2,
  RotateCcw,
  Shapes,
  Sigma,
  Sparkles,
  StickyNote,
  Table2,
  Tag,
  Type,
  Undo2,
  Upload,
} from 'lucide-react';
import {
  makeSlideId,
  SLIDE_LAYOUT_OPTIONS,
  type SlideBrandKit,
  type SlideDeckDocument,
  type SlideItem,
  type SlideLayoutId,
  type SlideMasterTheme,
  type SlideOverlayElement,
  type SlideTemplateId,
} from '../slideTypes';
import { getSlideTemplate, SLIDE_TEMPLATES } from '../data/slideTemplates';
import { exportSingleSlideToPng } from '../utils/slidePdfExporter';
import { TemplateThumbnailPreview } from './TemplateThumbnailPreview';
import {
  TemplateGalleryDropdown,
  type UserDefaultTemplateInfo,
} from './TemplateGalleryDropdown';
import { Slide3DModelsPopover, SlideShapesPopover } from './SlideInsertPopovers';
import { DrawColorPicker, type DrawColorSwatch } from '../../lumina-draw/components/DrawColorPicker';
import { LuminaSelect } from '../../components/LuminaSelect';
import { uploadSlideMediaFile } from '../utils/slideMediaUpload';

type RibbonTab = 'home' | 'insert' | 'media' | 'design' | 'brand' | 'master' | 'export';

const DISPLAY_FONTS = [
  'Inter, system-ui, sans-serif',
  'Plus Jakarta Sans, system-ui, sans-serif',
  'Playfair Display, Georgia, serif',
  'Merriweather, Georgia, serif',
  'Space Grotesk, system-ui, sans-serif',
  'DM Sans, system-ui, sans-serif',
  'Sora, system-ui, sans-serif',
  'JetBrains Mono, monospace',
];

const BODY_FONTS = [
  'Inter, system-ui, sans-serif',
  'DM Sans, system-ui, sans-serif',
  'Plus Jakarta Sans, system-ui, sans-serif',
  'Source Sans 3, system-ui, sans-serif',
  'Georgia, serif',
  'JetBrains Mono, monospace',
];

const ACCENT_SWATCHES: DrawColorSwatch[] = [
  { value: '#2563EB', label: 'Royal Blue', kind: 'solid' },
  { value: '#0EA5E9', label: 'Sky Blue', kind: 'solid' },
  { value: '#10B981', label: 'Emerald', kind: 'solid' },
  { value: '#F59E0B', label: 'Amber', kind: 'solid' },
  { value: '#EF4444', label: 'Crimson', kind: 'solid' },
  { value: '#8B5CF6', label: 'Violet', kind: 'solid' },
  { value: '#EC4899', label: 'Rose', kind: 'solid' },
  { value: '#14B8A6', label: 'Teal', kind: 'solid' },
  { value: '#D97706', label: 'Gold', kind: 'solid' },
  { value: '#4F46E5', label: 'Indigo', kind: 'solid' },
  { value: '#0F172A', label: 'Obsidian', kind: 'solid' },
  { value: '#64748B', label: 'Slate', kind: 'solid' },
  { value: '#C2410C', label: 'Terracotta', kind: 'solid' },
  { value: '#0E7A56', label: 'Forest', kind: 'solid' },
];

export interface SlideWorkspaceHeaderProps {
  deck: SlideDeckDocument;
  activeSlide: SlideItem;
  safeIndex: number;
  studioView: 'slides' | 'document';
  vaultSaveState: 'idle' | 'saving' | 'saved';
  canUndo: boolean;
  canRedo: boolean;
  showLeftRail: boolean;
  ribbonPinned: boolean;
  showNotes: boolean;
  drawMode?: boolean;
  isExporting: boolean;
  exportProgress: string;
  isAgentBusy: boolean;
  isFullscreen?: boolean;
  fileInputRef: RefObject<HTMLInputElement | null>;
  onClose?: () => void;
  onToggleFullscreen?: () => void;
  onToggleLeftRail: () => void;
  onToggleRibbonPin: () => void;
  onSetStudioView: (view: 'slides' | 'document') => void;
  onUndo: () => void;
  onRedo: () => void;
  onAddSlide: (layout: SlideLayoutId) => void;
  onSwitchLayout: (layout: SlideLayoutId) => void;
  onChangeFontScale?: (delta: number | 'reset') => void;
  /** When a single label/text block is selected on the slide, ribbon A-/A+ targets ONLY that element. */
  selectedFontTarget?: { label: string; displayValue: string } | null;
  onSelectTemplate: (templateId: SlideTemplateId, applyTo: 'slide' | 'deck') => void;
  onApplyDefaultTemplate?: (applyTo: 'slide' | 'deck') => void;
  onResetSlideTemplate?: () => void;
  onApplyStyleToAll?: () => void;
  onInsertOverlay?: (ov: SlideOverlayElement) => void;
  onToggleDrawMode?: () => void;
  onSaveBrandKit: (brand: SlideBrandKit | undefined, pushUndo?: boolean) => void;
  onSaveMaster: (master: SlideMasterTheme | undefined, pushUndo?: boolean) => void;
  onToggleNotes: () => void;
  onOpenGenerateModal: (mode: 'prompt' | 'import') => void;
  onOpenMediaModal: () => void;
  onOpenStudyModal: () => void;
  onOpenReviewModal: () => void;
  onFixOverflowAndPolish?: () => void;
  onToggleSlide3D?: () => void;
  onStartPresenting: () => void;
  onExportPptx: () => void;
  onExportPdf: () => void;
  onExportDocx: () => void;
  onExportXlsx: () => void;
  onExportHandout: () => void;
  onExportJson: (deck: SlideDeckDocument) => void;
  onImportJson: (e: ChangeEvent<HTMLInputElement>) => void;
}


/**
 * Horizontal ribbon carousel with centered non-overflowing content and
 * symmetric `< >` paging arrows that stay vertically and horizontally balanced.
 */
function RibbonCarousel({ children, resetKey }: { children: ReactNode; resetKey: string }) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const railRef = useRef<HTMLDivElement>(null);
  const [canLeft, setCanLeft] = useState(false);
  const [canRight, setCanRight] = useState(false);
  const [hasOverflow, setHasOverflow] = useState(false);

  const syncEdges = () => {
    const el = scrollerRef.current;
    if (!el) return;
    const overflow = el.scrollWidth > el.clientWidth + 4;
    setHasOverflow(overflow);
    setCanLeft(overflow && el.scrollLeft > 4);
    setCanRight(overflow && el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  };

  useEffect(() => {
    const el = scrollerRef.current;
    const rail = railRef.current;
    if (el) el.scrollLeft = 0;
    const raf = window.requestAnimationFrame(syncEdges);
    const t = window.setTimeout(syncEdges, 80);
    window.addEventListener('resize', syncEdges);

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(syncEdges);
      if (el) ro.observe(el);
      if (rail) ro.observe(rail);
    }

    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(t);
      window.removeEventListener('resize', syncEdges);
      ro?.disconnect();
    };
  }, [resetKey]);

  const shift = (dir: -1 | 1) => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * Math.max(220, Math.round(el.clientWidth * 0.65)), behavior: 'smooth' });
  };

  return (
    <div className="relative flex items-center w-full min-w-0 gap-1.5">
      <button
        type="button"
        onClick={() => shift(-1)}
        disabled={!canLeft}
        tabIndex={hasOverflow ? 0 : -1}
        aria-hidden={!hasOverflow}
        aria-label="Scroll ribbon left"
        className={`h-7 w-6 rounded-full shrink-0 flex items-center justify-center transition-all cursor-pointer ${
          !hasOverflow
            ? 'invisible pointer-events-none'
            : canLeft
              ? 'text-[#334155] dark:text-[#CBD5E1] bg-black/[0.045] dark:bg-white/[0.07] hover:bg-black/[0.09] dark:hover:bg-white/[0.13]'
              : 'opacity-25 pointer-events-none text-[#64748B]'
        }`}
      >
        <ChevronLeft className="w-3.5 h-3.5" />
      </button>

      <div
        ref={scrollerRef}
        onScroll={syncEdges}
        className="flex-1 min-w-0 flex items-center overflow-x-hidden scroll-smooth"
      >
        <div
          ref={railRef}
          className="mx-auto w-max flex flex-nowrap items-center justify-center gap-1.5 py-1"
        >
          {children}
        </div>
      </div>

      <button
        type="button"
        onClick={() => shift(1)}
        disabled={!canRight}
        tabIndex={hasOverflow ? 0 : -1}
        aria-hidden={!hasOverflow}
        aria-label="Scroll ribbon right"
        className={`h-7 w-6 rounded-full shrink-0 flex items-center justify-center transition-all cursor-pointer ${
          !hasOverflow
            ? 'invisible pointer-events-none'
            : canRight
              ? 'text-[#334155] dark:text-[#CBD5E1] bg-black/[0.045] dark:bg-white/[0.07] hover:bg-black/[0.09] dark:hover:bg-white/[0.13]'
              : 'opacity-25 pointer-events-none text-[#64748B]'
        }`}
      >
        <ChevronRight className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}

function RibbonTile({
  icon,
  label,
  tint,
  active,
  disabled,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  tint: string;
  active?: boolean;
  disabled?: boolean;
  onClick: (e: ReactMouseEvent<HTMLButtonElement>) => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`group shrink-0 h-[54px] min-w-[56px] px-2 rounded-[9px] flex flex-col items-center justify-center gap-1 transition-all cursor-pointer disabled:opacity-40 ${
        active
          ? 'bg-black/[0.06] dark:bg-white/[0.1]'
          : 'hover:bg-black/[0.045] dark:hover:bg-white/[0.065]'
      }`}
    >
      <span className={`w-7 h-7 rounded-[7px] flex items-center justify-center transition-transform group-hover:scale-105 ${tint}`}>
        {icon}
      </span>
      <span className="text-[10px] font-medium leading-none text-[#334155] dark:text-[#CBD5E1] whitespace-nowrap">
        {label}
      </span>
    </button>
  );
}

/** Shared labeled control column ensuring uniform 54px height & typography across Home, Design, Brand, and Master tabs. */
function RibbonFieldGroup({
  label,
  children,
  className = '',
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`shrink-0 h-[54px] flex flex-col justify-center gap-1 ${className}`}>
      <span className="text-[10px] font-medium leading-none text-[#64748B] dark:text-[#94A3B8] whitespace-nowrap">
        {label}
      </span>
      {children}
    </div>
  );
}

function RibbonDivider() {
  return <span aria-hidden="true" className="w-px h-8 bg-black/[0.08] dark:bg-white/[0.09] mx-1 shrink-0" />;
}

export function SlideWorkspaceHeader({
  deck,
  activeSlide,
  safeIndex,
  studioView,
  vaultSaveState,
  canUndo,
  canRedo,
  showLeftRail,
  ribbonPinned,
  showNotes,
  drawMode = false,
  isExporting,
  exportProgress,
  isAgentBusy,
  isFullscreen,
  fileInputRef,
  onClose,
  onToggleFullscreen,
  onToggleLeftRail,
  onToggleRibbonPin,
  onSetStudioView,
  onUndo,
  onRedo,
  onAddSlide,
  onSwitchLayout,
  onChangeFontScale,
  selectedFontTarget,
  onSelectTemplate,
  onApplyDefaultTemplate,
  onResetSlideTemplate,
  onInsertOverlay,
  onToggleDrawMode,
  onSaveBrandKit,
  onSaveMaster,
  onToggleNotes,
  onOpenGenerateModal,
  onOpenMediaModal,
  onOpenStudyModal,
  onOpenReviewModal,
  onFixOverflowAndPolish,
  onToggleSlide3D,
  onStartPresenting,
  onExportPptx,
  onExportPdf,
  onExportDocx,
  onExportXlsx,
  onExportHandout,
  onExportJson,
  onImportJson,
}: SlideWorkspaceHeaderProps) {
  const [activeTab, setActiveTab] = useState<RibbonTab>('home');
  const [designScope, setDesignScope] = useState<'slide' | 'deck'>('slide');
  const [shapesAnchor, setShapesAnchor] = useState<HTMLElement | null>(null);
  const [models3dAnchor, setModels3dAnchor] = useState<HTMLElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const imageOverlayInputRef = useRef<HTMLInputElement | null>(null);
  const [headerDraft, setHeaderDraft] = useState<string>(deck.master?.headerText ?? '');
  const [footerDraft, setFooterDraft] = useState<string>(deck.brand?.footerText ?? '');
  const lastDeckIdForHfRef = useRef<string>(deck.id);

  // Sync local Header/Footer drafts only when switching decks so live typing never jumps or drops chars
  useEffect(() => {
    if (deck.id !== lastDeckIdForHfRef.current) {
      lastDeckIdForHfRef.current = deck.id;
      setHeaderDraft(deck.master?.headerText ?? '');
      setFooterDraft(deck.brand?.footerText ?? '');
    }
  }, [deck.id, deck.master?.headerText, deck.brand?.footerText]);
  const [isDark, setIsDark] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.documentElement.classList.contains('dark') : false
  );

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    const sync = () => setIsDark(root.classList.contains('dark'));
    sync();
    const obs = new MutationObserver(sync);
    obs.observe(root, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, []);

  const handleTabClick = (tab: RibbonTab) => {
    // Never fold on click/double-click — use the Pin toggle to pin/unpin the ribbon.
    setActiveTab(tab);
  };

  // User's own default template resolution (slot 0 in Design tab & dropdown)
  const defaultTemplateId: SlideTemplateId = deck.originalTemplateId ?? deck.templateId;
  const defaultSpec = getSlideTemplate(defaultTemplateId);
  const isImportedDeck = Boolean(
    activeSlide?.originalOoxmlScene ||
      activeSlide?.ooxmlScene ||
      deck.slides.some((s) => Boolean(s.originalOoxmlScene || s.ooxmlScene))
  );

  const isUsingDefault =
    designScope === 'slide'
      ? activeSlide?.originalOoxmlScene
        ? false
        : activeSlide?.ooxmlScene
          ? !activeSlide.templateId
          : (activeSlide?.templateId ?? deck.templateId) === defaultTemplateId
      : deck.templateId === defaultTemplateId &&
        deck.slides.every((s) => !s.templateId && !s.originalOoxmlScene);

  const effectiveTemplateId: SlideTemplateId | 'user-default' = isUsingDefault
    ? 'user-default'
    : designScope === 'slide'
      ? activeSlide?.templateId ?? deck.templateId
      : deck.templateId;

  const userDefaultInfo: UserDefaultTemplateInfo = {
    label: 'My Default',
    subtitle: isImportedDeck
      ? 'Restores your imported presentation design'
      : `${defaultSpec.name} — Your deck default`,
    spec: defaultSpec,
    isImportedOriginal: isImportedDeck,
  };

  const handleSelectDefault = () => {
    if (onApplyDefaultTemplate) {
      onApplyDefaultTemplate(designScope);
    } else if (designScope === 'slide' && onResetSlideTemplate) {
      onResetSlideTemplate();
    } else {
      onSelectTemplate(defaultTemplateId, designScope);
    }
  };

  const ribbonCatalogTemplates = isImportedDeck
    ? SLIDE_TEMPLATES
    : SLIDE_TEMPLATES.filter((t) => t.id !== defaultTemplateId);

  return (
    <header className="shrink-0 bg-white dark:bg-[#141822] border-b border-black/[0.07] dark:border-white/[0.08] select-none">
      {/* Row 1: Crisp Office 365-style underline tab bar */}
      <div className="h-10 px-3 flex items-center justify-between gap-2 border-b border-black/[0.05] dark:border-white/[0.06]">
        <div className="flex items-center gap-1 min-w-0 h-full">
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              title="Back to Chat"
              className="h-7 px-2.5 rounded-[7px] text-[12px] font-medium text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.07] inline-flex items-center gap-1 cursor-pointer shrink-0 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Chat</span>
            </button>
          )}

          {/* Always keep left rail toggle visible across both Slides and Doc modes */}
          <button
            type="button"
            onClick={onToggleLeftRail}
            title={showLeftRail ? 'Hide left panel' : 'Show left panel'}
            className={`h-7 w-7 rounded-[7px] inline-flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
              showLeftRail
                ? 'bg-black/[0.06] dark:bg-white/[0.09] text-[#0F172A] dark:text-white'
                : 'text-[#64748B] dark:text-[#94A3B8] hover:bg-black/[0.05] dark:hover:bg-white/[0.07]'
            }`}
          >
            <PanelLeft className="w-3.5 h-3.5" />
          </button>

          <span aria-hidden="true" className="w-px h-4 bg-black/[0.1] dark:bg-white/[0.1] mx-1.5" />

          <nav className="flex items-center gap-1 h-full" aria-label="Presentation ribbon tabs">
            {(
              [
                { id: 'home', label: 'Home' },
                { id: 'insert', label: 'Insert' },
                { id: 'media', label: 'Media' },
                { id: 'design', label: 'Design' },
                { id: 'brand', label: 'Header & Footer' },
                { id: 'master', label: 'Master' },
                { id: 'export', label: 'Export' },
              ] as Array<{ id: RibbonTab; label: string }>
            ).map(({ id: tab, label }) => {
              const isActive = activeTab === tab && ribbonPinned;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => handleTabClick(tab)}
                  className={`relative h-full px-3 text-[12.5px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    isActive
                      ? 'text-[#0F172A] dark:text-white font-semibold'
                      : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-white'
                  }`}
                >
                  {label}
                  {isActive && (
                    <span className="absolute left-2.5 right-2.5 bottom-0 h-[2.5px] rounded-full bg-[#2563EB] dark:bg-[#60A5FA]" />
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Right: Quiet auto-save + Slides/Doc switch + Present */}
        <div className="flex items-center gap-1.5 shrink-0">
          {vaultSaveState !== 'idle' && (
            <span className="text-[10.5px] font-medium text-[#64748B] dark:text-[#94A3B8] inline-flex items-center gap-1 px-1">
              {vaultSaveState === 'saving' ? (
                <Loader2 className="w-2.5 h-2.5 animate-spin" />
              ) : (
                <Check className="w-2.5 h-2.5 text-emerald-500" />
              )}
              <span>{vaultSaveState === 'saving' ? 'Saving' : 'Saved'}</span>
            </span>
          )}

          <div className="inline-flex items-center p-0.5 rounded-full bg-black/[0.045] dark:bg-white/[0.06]">
            <button
              type="button"
              onClick={() => onSetStudioView('slides')}
              className={`h-6 px-2.5 rounded-full text-[11px] font-medium cursor-pointer transition-colors ${
                studioView === 'slides'
                  ? 'bg-white dark:bg-[#242B3D] text-[#0F172A] dark:text-white shadow-xs'
                  : 'text-[#64748B] dark:text-[#94A3B8]'
              }`}
            >
              Slides
            </button>
            <button
              type="button"
              onClick={() => onSetStudioView('document')}
              className={`h-6 px-2.5 rounded-full text-[11px] font-medium cursor-pointer transition-colors ${
                studioView === 'document'
                  ? 'bg-white dark:bg-[#242B3D] text-[#0F172A] dark:text-white shadow-xs'
                  : 'text-[#64748B] dark:text-[#94A3B8]'
              }`}
            >
              Doc
            </button>
          </div>

          <button
            type="button"
            onClick={onStartPresenting}
            className="h-7 px-3 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[11.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Play className="w-3 h-3 fill-current" />
            <span>Present</span>
          </button>

          {onToggleFullscreen && (
            <button
              type="button"
              onClick={onToggleFullscreen}
              title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen studio'}
              className="h-7 w-7 rounded-full inline-flex items-center justify-center text-[#64748B] dark:text-[#94A3B8] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer"
            >
              {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>
          )}

          <button
            type="button"
            onClick={onToggleRibbonPin}
            title={ribbonPinned ? 'Unpin ribbon (hide tools row)' : 'Pin ribbon (keep tools row open)'}
            className={`h-7 w-7 rounded-full inline-flex items-center justify-center transition-colors cursor-pointer ${
              ribbonPinned
                ? 'bg-black/[0.06] dark:bg-white/[0.1] text-[#2563EB] dark:text-[#60A5FA]'
                : 'text-[#64748B] dark:text-[#94A3B8] hover:bg-black/[0.05] dark:hover:bg-white/[0.07]'
            }`}
          >
            {ribbonPinned ? <Pin className="w-3.5 h-3.5" /> : <PinOff className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Row 2: Uniform 78px Ribbon Strip with centered content across every tab */}
      {ribbonPinned && (
        <div className="h-[78px] px-3 flex items-center bg-[#F8FAFC] dark:bg-[#10131C]">
          {activeTab === 'design' ? (
            <div className="flex items-center w-full min-w-0 gap-1.5">
              {/* Pinned Left: Clean compact scope switcher */}
              <div className="shrink-0 flex items-center gap-1">
                <RibbonFieldGroup label="Apply to">
                  <div className="inline-flex items-center p-0.5 rounded-[7px] bg-black/[0.045] dark:bg-white/[0.06] h-7">
                    <button
                      type="button"
                      onClick={() => setDesignScope('slide')}
                      className={`h-6 px-2 rounded-[5px] text-[10.5px] font-medium transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                        designScope === 'slide'
                          ? 'bg-white dark:bg-[#242B3D] text-[#0F172A] dark:text-white shadow-xs'
                          : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-white'
                      }`}
                    >
                      Slide {safeIndex + 1}
                    </button>
                    <button
                      type="button"
                      onClick={() => setDesignScope('deck')}
                      className={`h-6 px-2 rounded-[5px] text-[10.5px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        designScope === 'deck'
                          ? 'bg-white dark:bg-[#242B3D] text-[#0F172A] dark:text-white shadow-xs'
                          : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-white'
                      }`}
                    >
                      All
                    </button>
                  </div>
                </RibbonFieldGroup>
                <RibbonDivider />
              </div>

              {/* Center: Scrollable horizontal template strip (Default always slot 0) */}
              <div className="flex-1 min-w-0">
                <RibbonCarousel resetKey="design">
                  <button
                    type="button"
                    onClick={handleSelectDefault}
                    title={`${userDefaultInfo.label} — ${userDefaultInfo.subtitle}`}
                    className={`shrink-0 h-[54px] flex flex-col items-center justify-center gap-0.5 p-1 rounded-[8px] border transition-colors cursor-pointer ${
                      isUsingDefault
                        ? 'border-[#2563EB] dark:border-[#60A5FA] bg-white dark:bg-[#1B2233]'
                        : 'border-dashed border-black/[0.16] dark:border-white/[0.18] bg-white/75 dark:bg-[#151A26] hover:border-[#2563EB]/60'
                    }`}
                  >
                    <TemplateThumbnailPreview tpl={defaultSpec} size="ribbon" active={isUsingDefault} />
                    <span
                      className={`text-[9.5px] leading-none max-w-[68px] truncate ${
                        isUsingDefault
                          ? 'font-semibold text-[#181B20] dark:text-[#F8FAFC]'
                          : 'font-medium text-[#475569] dark:text-[#94A3B8]'
                      }`}
                    >
                      Default
                    </span>
                  </button>

                  {ribbonCatalogTemplates.map((tpl) => {
                    const active = !isUsingDefault && tpl.id === effectiveTemplateId;
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => onSelectTemplate(tpl.id, designScope)}
                        title={`${tpl.name} — ${tpl.tagline}`}
                        className={`shrink-0 h-[54px] flex flex-col items-center justify-center gap-0.5 p-1 rounded-[8px] border transition-colors cursor-pointer ${
                          active
                            ? 'border-[#2563EB] dark:border-[#60A5FA] bg-white dark:bg-[#1B2233]'
                            : 'border-black/[0.06] dark:border-white/[0.08] bg-white/75 dark:bg-[#151A26] hover:border-[#2563EB]/50'
                        }`}
                      >
                        <TemplateThumbnailPreview tpl={tpl} size="ribbon" active={active} />
                        <span
                          className={`text-[9.5px] leading-none max-w-[68px] truncate ${
                            active
                              ? 'font-semibold text-[#181B20] dark:text-[#F8FAFC]'
                              : 'font-medium text-[#475569] dark:text-[#94A3B8]'
                          }`}
                        >
                          {tpl.name}
                        </span>
                      </button>
                    );
                  })}
                </RibbonCarousel>
              </div>

              {/* Pinned Right: Single compact icon dropdown button for full template gallery */}
              <div className="shrink-0 pl-0.5">
                <TemplateGalleryDropdown
                  defaultTemplate={userDefaultInfo}
                  templates={SLIDE_TEMPLATES}
                  activeTemplateId={effectiveTemplateId}
                  isUsingDefault={isUsingDefault}
                  applyScope={designScope}
                  slideNumber={safeIndex + 1}
                  onSelectDefault={handleSelectDefault}
                  onSelectTemplate={(tplId) => onSelectTemplate(tplId, designScope)}
                />
              </div>
            </div>
          ) : (
          <RibbonCarousel resetKey={activeTab}>
            {activeTab === 'home' && (
              <>
                <RibbonTile icon={<Undo2 className="w-3.5 h-3.5" />} label="Undo" tint="bg-black/[0.05] dark:bg-white/[0.08] text-[#334155] dark:text-[#CBD5E1]" disabled={!canUndo} onClick={onUndo} />
                <RibbonTile icon={<Redo2 className="w-3.5 h-3.5" />} label="Redo" tint="bg-black/[0.05] dark:bg-white/[0.08] text-[#334155] dark:text-[#CBD5E1]" disabled={!canRedo} onClick={onRedo} />
                <RibbonDivider />
                <RibbonTile icon={<Plus className="w-4 h-4" />} label="New Slide" tint="bg-[#2563EB]/12 text-[#2563EB] dark:text-[#60A5FA]" onClick={() => onAddSlide?.('bullets')} />
                <RibbonTile icon={<LayoutGrid className="w-3.5 h-3.5" />} label="Blank" tint="bg-slate-500/12 text-slate-600 dark:text-slate-300" onClick={() => onAddSlide?.('blank')} />
                <RibbonFieldGroup label="Layout" className="px-1 w-[138px]">
                  <LuminaSelect
                    size="sm"
                    ariaLabel="Slide layout"
                    value={activeSlide?.layout ?? 'bullets'}
                    onChange={(val) => onSwitchLayout(val as SlideLayoutId)}
                    minMenuWidth={184}
                    options={SLIDE_LAYOUT_OPTIONS.map((opt) => ({
                      value: opt.id,
                      label: opt.label,
                    }))}
                  />
                </RibbonFieldGroup>
                {onChangeFontScale && (
                  <RibbonFieldGroup
                    label={selectedFontTarget ? `Font · ${selectedFontTarget.label}` : 'Slide Font'}
                    className="px-1"
                  >
                    <div
                      className={`inline-flex items-center h-7 rounded-[7px] bg-white dark:bg-[#1A2030] border overflow-hidden transition-colors ${
                        selectedFontTarget
                          ? 'border-[#2563EB]/50 dark:border-[#60A5FA]/50'
                          : 'border-black/[0.08] dark:border-white/[0.1]'
                      }`}
                    >
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        title={
                          selectedFontTarget
                            ? `Decrease ${selectedFontTarget.label} font size`
                            : 'Decrease whole slide font size'
                        }
                        onClick={() => onChangeFontScale(-0.1)}
                        className="h-full px-2 text-[11px] font-semibold text-[#334155] dark:text-[#CBD5E1] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] cursor-pointer"
                      >
                        A-
                      </button>
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        title={
                          selectedFontTarget
                            ? `Reset ${selectedFontTarget.label} font size`
                            : 'Reset slide font size to 100%'
                        }
                        onClick={() => onChangeFontScale('reset')}
                        className={`h-full px-1.5 text-[10.5px] font-mono tabular-nums hover:bg-black/[0.05] dark:hover:bg-white/[0.08] border-x border-black/[0.06] dark:border-white/[0.08] cursor-pointer ${
                          selectedFontTarget
                            ? 'text-[#2563EB] dark:text-[#60A5FA] font-semibold'
                            : 'text-[#64748B] dark:text-[#94A3B8]'
                        }`}
                      >
                        {selectedFontTarget
                          ? selectedFontTarget.displayValue
                          : `${Math.round((activeSlide?.fontScale ?? 1) * 100)}%`}
                      </button>
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        title={
                          selectedFontTarget
                            ? `Increase ${selectedFontTarget.label} font size`
                            : 'Increase whole slide font size'
                        }
                        onClick={() => onChangeFontScale(0.1)}
                        className="h-full px-2 text-[11px] font-semibold text-[#334155] dark:text-[#CBD5E1] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] cursor-pointer"
                      >
                        A+
                      </button>
                    </div>
                  </RibbonFieldGroup>
                )}
                <RibbonDivider />
                <RibbonTile icon={<StickyNote className="w-3.5 h-3.5" />} label="Notes" tint="bg-amber-500/10 text-amber-600 dark:text-amber-400" active={showNotes} onClick={onToggleNotes} />
                <RibbonTile icon={<Box className="w-3.5 h-3.5" />} label={activeSlide?.is3D ? '3D On' : '3D Slide'} tint="bg-indigo-500/12 text-indigo-600 dark:text-indigo-400" active={Boolean(activeSlide?.is3D)} onClick={() => onToggleSlide3D?.()} />
                <RibbonTile icon={<Sparkles className="w-3.5 h-3.5" />} label="Fix & Polish" tint="bg-violet-500/12 text-violet-600 dark:text-violet-400" disabled={isAgentBusy} onClick={() => onFixOverflowAndPolish?.()} />
                <RibbonTile icon={<GraduationCap className="w-3.5 h-3.5" />} label="Study" tint="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" onClick={onOpenStudyModal} />
                <RibbonTile icon={<Sparkles className="w-3.5 h-3.5" />} label="AI Coach" tint="bg-sky-500/10 text-sky-600 dark:text-sky-400" onClick={onOpenReviewModal} />
              </>
            )}

            {activeTab === 'insert' && (
              <div className="flex items-center justify-center gap-2.5 px-1 shrink-0">
                <RibbonFieldGroup label="Slides">
                  <LuminaSelect
                    size="sm"
                    ariaLabel="Insert new slide"
                    value=""
                    placeholder="Add Slide"
                    triggerIcon={<Plus className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />}
                    menuColumns={2}
                    minMenuWidth={286}
                    className="w-[126px]"
                    onChange={(val) => {
                      if (val) onAddSlide?.(val as SlideLayoutId);
                    }}
                    options={[
                      { value: 'bullets', label: 'Bullets', icon: <List className="w-3.5 h-3.5 text-blue-500" /> },
                      { value: 'two-column', label: 'Columns', icon: <Columns2 className="w-3.5 h-3.5 text-indigo-500" /> },
                      { value: 'metrics', label: 'Metrics', icon: <LayoutGrid className="w-3.5 h-3.5 text-cyan-500" /> },
                      { value: 'table', label: 'Table', icon: <Table2 className="w-3.5 h-3.5 text-emerald-500" /> },
                      { value: 'chart', label: 'Chart', icon: <BarChart3 className="w-3.5 h-3.5 text-amber-500" /> },
                      { value: 'diagram', label: 'Diagram', icon: <GitBranch className="w-3.5 h-3.5 text-teal-500" /> },
                      { value: 'timeline', label: 'Timeline', icon: <Clock className="w-3.5 h-3.5 text-sky-500" /> },
                      { value: 'comparison', label: 'Compare', icon: <GitCompareArrows className="w-3.5 h-3.5 text-orange-500" /> },
                      { value: 'quote', label: 'Quote', icon: <Quote className="w-3.5 h-3.5 text-purple-500" /> },
                      { value: 'quiz', label: 'Quiz', icon: <HelpCircle className="w-3.5 h-3.5 text-violet-500" /> },
                      { value: 'dialogue', label: 'Dialogue', icon: <MessageSquare className="w-3.5 h-3.5 text-rose-500" /> },
                      { value: 'code', label: 'Code', icon: <Code2 className="w-3.5 h-3.5 text-slate-500" /> },
                      { value: 'math', label: 'Math', icon: <Sigma className="w-3.5 h-3.5 text-pink-500" /> },
                      { value: 'blank', label: 'Blank', icon: <LayoutGrid className="w-3.5 h-3.5 text-slate-400" /> },
                    ]}
                  />
                </RibbonFieldGroup>

                <RibbonFieldGroup label="Annotations">
                  <LuminaSelect
                    size="sm"
                    ariaLabel="Insert annotation or draw"
                    value={drawMode ? 'draw' : ''}
                    placeholder="Elements"
                    triggerIcon={<Tag className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />}
                    minMenuWidth={196}
                    className="w-[126px]"
                    onChange={(val) => {
                      const accent = deck.brand?.accentOverride || '#2563EB';
                      if (val === 'label') {
                        onInsertOverlay?.({
                          id: makeSlideId('lbl'),
                          kind: 'label',
                          x: 64,
                          y: 12,
                          w: 22,
                          h: 8,
                          text: 'KEY POINT',
                          bgColor: accent,
                          color: '#FFFFFF',
                          fontSize: 12,
                          fontWeight: 'bold',
                        });
                      } else if (val === 'textbox') {
                        onInsertOverlay?.({
                          id: makeSlideId('txt'),
                          kind: 'textbox',
                          x: 16,
                          y: 66,
                          w: 36,
                          h: 14,
                          text: 'Type note…',
                          bgColor: '#FFFFFF',
                          color: '#0F172A',
                          borderColor: accent,
                          fontSize: 14,
                        });
                      } else if (val === 'badge') {
                        onInsertOverlay?.({
                          id: makeSlideId('bdg'),
                          kind: 'badge',
                          x: 64,
                          y: 12,
                          w: 18,
                          h: 7,
                          text: 'NEW',
                          bgColor: accent,
                          color: '#FFFFFF',
                          fontSize: 11,
                          fontWeight: 'bold',
                        });
                      } else if (val === 'callout') {
                        onInsertOverlay?.({
                          id: makeSlideId('shp'),
                          kind: 'shape',
                          shape: 'callout',
                          x: 52,
                          y: 20,
                          w: 28,
                          h: 22,
                          text: 'Callout note',
                          bgColor: accent,
                          color: '#FFFFFF',
                          fontSize: 13,
                        });
                      } else if (val === 'draw') {
                        onToggleDrawMode?.();
                      }
                    }}
                    options={[
                      { value: 'label', label: 'Label', icon: <Tag className="w-3.5 h-3.5 text-blue-500" /> },
                      { value: 'textbox', label: 'Text Box', icon: <Type className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300" /> },
                      { value: 'badge', label: 'Pill Badge', icon: <Tag className="w-3.5 h-3.5 text-indigo-500" /> },
                      { value: 'callout', label: 'Callout', icon: <MessageSquare className="w-3.5 h-3.5 text-emerald-500" /> },
                      {
                        value: 'draw',
                        label: drawMode ? 'Stop Draw' : 'Freehand Draw',
                        icon: <Pencil className={`w-3.5 h-3.5 ${drawMode ? 'text-rose-500' : 'text-amber-500'}`} />,
                      },
                    ]}
                  />
                </RibbonFieldGroup>

                <RibbonFieldGroup label="Graphics">
                  <button
                    type="button"
                    aria-haspopup="dialog"
                    aria-expanded={Boolean(shapesAnchor)}
                    onClick={(e) => {
                      setModels3dAnchor(null);
                      const anchor = e.currentTarget;
                      setShapesAnchor((prev) => (prev ? null : anchor));
                    }}
                    className={`h-[30px] w-[114px] px-2.5 text-[11.5px] gap-1.5 rounded-[8px] border transition-all duration-150 flex items-center justify-between text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/25 ${
                      shapesAnchor
                        ? 'border-[#2563EB]/55 dark:border-[#60A5FA]/55 bg-white dark:bg-[#1E222D] ring-2 ring-[#2563EB]/10 dark:ring-[#60A5FA]/15 shadow-[0_1px_2px_rgba(15,23,42,0.05)]'
                        : 'border-black/[0.09] dark:border-white/[0.09] bg-white/85 dark:bg-[#1B1E27] hover:bg-white dark:hover:bg-[#222632] hover:border-black/[0.14] dark:hover:border-white/[0.15] shadow-[0_1px_2px_rgba(15,23,42,0.03)]'
                    }`}
                  >
                    <span className="min-w-0 flex items-center gap-1.5 truncate text-[#181B20] dark:text-[#ECEFF4]">
                      <Shapes className="w-3.5 h-3.5 shrink-0 text-violet-500 dark:text-violet-400" />
                      <span className="font-medium truncate">Shapes</span>
                    </span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${
                        shapesAnchor
                          ? 'rotate-180 text-[#2563EB] dark:text-[#60A5FA]'
                          : 'text-[#7A8291] dark:text-[#7D8596]'
                      }`}
                    />
                  </button>
                </RibbonFieldGroup>

                <RibbonFieldGroup label="3D Assets">
                  <button
                    type="button"
                    aria-haspopup="dialog"
                    aria-expanded={Boolean(models3dAnchor)}
                    onClick={(e) => {
                      setShapesAnchor(null);
                      const anchor = e.currentTarget;
                      setModels3dAnchor((prev) => (prev ? null : anchor));
                    }}
                    className={`h-[30px] w-[122px] px-2.5 text-[11.5px] gap-1.5 rounded-[8px] border transition-all duration-150 flex items-center justify-between text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/25 ${
                      models3dAnchor
                        ? 'border-[#2563EB]/55 dark:border-[#60A5FA]/55 bg-white dark:bg-[#1E222D] ring-2 ring-[#2563EB]/10 dark:ring-[#60A5FA]/15 shadow-[0_1px_2px_rgba(15,23,42,0.05)]'
                        : 'border-black/[0.09] dark:border-white/[0.09] bg-white/85 dark:bg-[#1B1E27] hover:bg-white dark:hover:bg-[#222632] hover:border-black/[0.14] dark:hover:border-white/[0.15] shadow-[0_1px_2px_rgba(15,23,42,0.03)]'
                    }`}
                  >
                    <span className="min-w-0 flex items-center gap-1.5 truncate text-[#181B20] dark:text-[#ECEFF4]">
                      <Box className="w-3.5 h-3.5 shrink-0 text-indigo-500 dark:text-indigo-400" />
                      <span className="font-medium truncate">3D Model</span>
                    </span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${
                        models3dAnchor
                          ? 'rotate-180 text-[#2563EB] dark:text-[#60A5FA]'
                          : 'text-[#7A8291] dark:text-[#7D8596]'
                      }`}
                    />
                  </button>
                </RibbonFieldGroup>

                <RibbonDivider />

                <RibbonFieldGroup label="Deck">
                  <LuminaSelect
                    size="sm"
                    ariaLabel="Generate or import deck"
                    value=""
                    placeholder="AI & Import"
                    triggerIcon={<Sparkles className="w-3.5 h-3.5 text-violet-500 dark:text-violet-400" />}
                    minMenuWidth={196}
                    className="w-[128px]"
                    onChange={(val) => {
                      if (val === 'ai') onOpenGenerateModal('prompt');
                      else if (val === 'import') onOpenGenerateModal('import');
                    }}
                    options={[
                      {
                        value: 'ai',
                        label: 'AI Deck',
                        icon: <Sparkles className="w-3.5 h-3.5 text-violet-500" />,
                        disabled: isAgentBusy,
                      },
                      {
                        value: 'import',
                        label: 'Import File',
                        icon: <Upload className="w-3.5 h-3.5 text-sky-500" />,
                        disabled: isAgentBusy,
                      },
                    ]}
                  />
                </RibbonFieldGroup>
              </div>
            )}

            {activeTab === 'media' && (
              <>
                <RibbonTile
                  icon={<ImageIcon className="w-3.5 h-3.5" />}
                  label="AI Image"
                  tint="bg-emerald-500/12 text-emerald-600 dark:text-emerald-400"
                  onClick={onOpenMediaModal}
                />
                <RibbonTile
                  icon={<Upload className="w-3.5 h-3.5" />}
                  label="Photo / GIF"
                  tint="bg-sky-500/12 text-sky-600 dark:text-sky-400"
                  onClick={() => imageOverlayInputRef.current?.click()}
                />
                <input
                  ref={imageOverlayInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml,.png,.jpg,.jpeg,.webp,.gif"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    const persisted = await uploadSlideMediaFile(file);
                    const mediaUrl = persisted || URL.createObjectURL(file);
                    onInsertOverlay?.({
                      id: makeSlideId('img'),
                      kind: 'image',
                      x: 28,
                      y: 22,
                      w: 44,
                      h: 48,
                      text: file.name.replace(/\.[^.]+$/, ''),
                      imageUrl: mediaUrl,
                      opacity: 1,
                    });
                  }}
                />
                <RibbonTile
                  icon={<Play className="w-3.5 h-3.5" />}
                  label="Video"
                  tint="bg-rose-500/12 text-rose-600 dark:text-rose-400"
                  onClick={() => videoInputRef.current?.click()}
                />
                <input
                  ref={videoInputRef}
                  type="file"
                  accept="video/mp4,video/webm,video/quicktime,video/ogg,.mp4,.webm,.mov,.ogg,.m4v,.mkv"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    const persisted = await uploadSlideMediaFile(file);
                    const mediaUrl = persisted || URL.createObjectURL(file);
                    onInsertOverlay?.({
                      id: makeSlideId('vid'),
                      kind: 'video',
                      x: 24,
                      y: 22,
                      w: 52,
                      h: 52,
                      text: file.name.replace(/\.[^.]+$/, ''),
                      imageUrl: mediaUrl,
                      opacity: 1,
                    });
                  }}
                />
                <RibbonDivider />
                <RibbonTile
                  icon={<Box className="w-3.5 h-3.5" />}
                  label="3D Studio"
                  tint="bg-indigo-500/14 text-indigo-600 dark:text-indigo-400"
                  active={Boolean(models3dAnchor)}
                  onClick={(e) => {
                    setShapesAnchor(null);
                    const anchor = e.currentTarget;
                    setModels3dAnchor((prev) => (prev ? null : anchor));
                  }}
                />
                <span className="text-[11px] text-[#64748B] dark:text-[#94A3B8] px-2 whitespace-nowrap">
                  Or drag &amp; drop any image, GIF, or video onto the slide
                </span>
              </>
            )}


            {activeTab === 'brand' && (
              <div className="flex items-center justify-center gap-4 px-1 shrink-0">
                <RibbonFieldGroup label="Header Text">
                  <input
                    type="text"
                    aria-label="Header text"
                    value={headerDraft}
                    placeholder="Optional top header (shown on all slides)"
                    onChange={(e) => {
                      const val = e.target.value;
                      setHeaderDraft(val);
                      onSaveMaster({ ...deck.master, headerText: val.trim() ? val : undefined }, false);
                    }}
                    className="h-8 w-60 px-3 rounded-[8px] text-[12px] bg-white dark:bg-[#1A2030] border border-black/[0.1] dark:border-white/[0.12] text-[#0F172A] dark:text-[#F1F5F9] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30 focus:border-[#2563EB]"
                  />
                </RibbonFieldGroup>

                <RibbonFieldGroup label="Footer Text">
                  <input
                    type="text"
                    aria-label="Footer text"
                    value={footerDraft}
                    placeholder={deck.title || 'Footer text shown on slides'}
                    onChange={(e) => {
                      const val = e.target.value;
                      setFooterDraft(val);
                      const cleaned = val.trim() ? val : undefined;
                      onSaveBrandKit(cleaned ? { footerText: cleaned } : undefined, false);
                    }}
                    className="h-8 w-64 px-3 rounded-[8px] text-[12px] bg-white dark:bg-[#1A2030] border border-black/[0.1] dark:border-white/[0.12] text-[#0F172A] dark:text-[#F1F5F9] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30 focus:border-[#2563EB]"
                  />
                </RibbonFieldGroup>

                <RibbonDivider />

                <RibbonFieldGroup label="Slide Number">
                  <div className="inline-flex items-center p-0.5 rounded-[8px] bg-black/[0.045] dark:bg-white/[0.06] h-8">
                    {(
                      [
                        { id: 'fraction', label: '1 / N' },
                        { id: 'number', label: '1' },
                        { id: 'hidden', label: 'Off' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onSaveMaster({ ...deck.master, slideNumberStyle: opt.id }, true)}
                        className={`h-7 px-2.5 rounded-[6px] text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                          (deck.master?.slideNumberStyle ?? 'fraction') === opt.id
                            ? 'bg-white dark:bg-[#242B3D] text-[#0F172A] dark:text-white shadow-xs'
                            : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </RibbonFieldGroup>

                {(headerDraft || footerDraft) && (
                  <>
                    <RibbonDivider />
                    <RibbonTile
                      icon={<RotateCcw className="w-3.5 h-3.5" />}
                      label="Clear"
                      tint="bg-rose-500/12 text-rose-600 dark:text-rose-400"
                      onClick={() => {
                        setHeaderDraft('');
                        setFooterDraft('');
                        onSaveBrandKit(undefined, true);
                        onSaveMaster({ ...deck.master, headerText: undefined }, true);
                      }}
                    />
                  </>
                )}
              </div>
            )}

            {activeTab === 'master' && (
              <div className="flex items-center justify-center gap-3 px-1 shrink-0">
                <RibbonFieldGroup label="Heading Font" className="w-[140px]">
                  <LuminaSelect
                    size="sm"
                    value={deck.master?.displayFont ?? ''}
                    onChange={(val) => onSaveMaster({ ...deck.master, displayFont: val || undefined })}
                    options={[
                      { value: '', label: 'Template Default' },
                      ...DISPLAY_FONTS.map((f) => ({ value: f, label: f.split(',')[0] })),
                    ]}
                  />
                </RibbonFieldGroup>
                <RibbonFieldGroup label="Body Font" className="w-[140px]">
                  <LuminaSelect
                    size="sm"
                    value={deck.master?.bodyFont ?? ''}
                    onChange={(val) => onSaveMaster({ ...deck.master, bodyFont: val || undefined })}
                    options={[
                      { value: '', label: 'Template Default' },
                      ...BODY_FONTS.map((f) => ({ value: f, label: f.split(',')[0] })),
                    ]}
                  />
                </RibbonFieldGroup>

                <RibbonDivider />

                <RibbonFieldGroup label="Slide Corners">
                  <div className="inline-flex items-center p-0.5 rounded-[7px] bg-black/[0.045] dark:bg-white/[0.06] h-7">
                    {(
                      [
                        { id: 'none', label: 'Square' },
                        { id: 'sm', label: 'Subtle' },
                        { id: 'md', label: 'Soft' },
                        { id: 'lg', label: 'Round' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onSaveMaster({ ...deck.master, cornerRadius: opt.id })}
                        className={`h-6 px-2 rounded-[5px] text-[10.5px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          (deck.master?.cornerRadius ?? 'none') === opt.id
                            ? 'bg-white dark:bg-[#242B3D] text-[#0F172A] dark:text-white shadow-xs'
                            : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </RibbonFieldGroup>

                <RibbonFieldGroup label="Surface">
                  <div className="inline-flex items-center p-0.5 rounded-[7px] bg-black/[0.045] dark:bg-white/[0.06] h-7">
                    {(
                      [
                        { id: 'none', label: 'Clean' },
                        { id: 'mesh', label: 'Mesh' },
                        { id: 'dots', label: 'Dots' },
                        { id: 'grid', label: 'Grid' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onSaveMaster({ ...deck.master, texture: opt.id })}
                        className={`h-6 px-2 rounded-[5px] text-[10.5px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          (deck.master?.texture ?? 'none') === opt.id
                            ? 'bg-white dark:bg-[#242B3D] text-[#0F172A] dark:text-white shadow-xs'
                            : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </RibbonFieldGroup>

                <RibbonFieldGroup label="Slide #">
                  <div className="inline-flex items-center p-0.5 rounded-[7px] bg-black/[0.045] dark:bg-white/[0.06] h-7">
                    {(
                      [
                        { id: 'fraction', label: '1/N' },
                        { id: 'number', label: '1' },
                        { id: 'hidden', label: 'Off' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onSaveMaster({ ...deck.master, slideNumberStyle: opt.id })}
                        className={`h-6 px-2 rounded-[5px] text-[10.5px] font-medium transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                          (deck.master?.slideNumberStyle ?? 'fraction') === opt.id
                            ? 'bg-white dark:bg-[#242B3D] text-[#0F172A] dark:text-white shadow-xs'
                            : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </RibbonFieldGroup>

                <RibbonDivider />

                <RibbonFieldGroup label="Accent">
                  <DrawColorPicker
                    mode="fill"
                    variant="field"
                    value={deck.master?.accentColor || '#2563EB'}
                    onChange={(hex) => onSaveMaster({ ...deck.master, accentColor: hex })}
                    isDark={isDark}
                    label={deck.master?.accentColor ? deck.master.accentColor.toUpperCase() : 'Default'}
                    tooltip="Pick master accent color"
                    swatches={ACCENT_SWATCHES}
                    closeTriggerKey={activeTab}
                    className="!h-7 !w-[104px] !flex-none bg-white dark:bg-[#1A2030]"
                  />
                </RibbonFieldGroup>

                {deck.master && (
                  <>
                    <RibbonDivider />
                    <RibbonTile
                      icon={<RotateCcw className="w-3.5 h-3.5" />}
                      label="Reset"
                      tint="bg-rose-500/12 text-rose-600 dark:text-rose-400"
                      onClick={() => onSaveMaster(undefined)}
                    />
                  </>
                )}
              </div>
            )}

            {activeTab === 'export' && (
              <>
                <RibbonTile
                  icon={isExporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Presentation className="w-3.5 h-3.5" />}
                  label={isExporting && exportProgress ? exportProgress : 'PowerPoint'}
                  tint="bg-orange-500/12 text-orange-600 dark:text-orange-400"
                  disabled={isExporting}
                  onClick={onExportPptx}
                />
                <RibbonTile icon={<Download className="w-3.5 h-3.5" />} label="PDF" tint="bg-rose-500/10 text-rose-600 dark:text-rose-400" disabled={isExporting} onClick={onExportPdf} />
                <RibbonTile icon={<FileText className="w-3.5 h-3.5" />} label="Word" tint="bg-blue-500/10 text-blue-600 dark:text-blue-400" disabled={isExporting} onClick={onExportDocx} />
                <RibbonTile icon={<FileSpreadsheet className="w-3.5 h-3.5" />} label="Excel" tint="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" disabled={isExporting} onClick={onExportXlsx} />
                <RibbonTile icon={<Printer className="w-3.5 h-3.5" />} label="Handout" tint="bg-violet-500/10 text-violet-600 dark:text-violet-400" disabled={isExporting} onClick={onExportHandout} />
                <RibbonDivider />
                <RibbonTile icon={<ImageIcon className="w-3.5 h-3.5" />} label="Slide PNG" tint="bg-cyan-500/10 text-cyan-600 dark:text-cyan-400" onClick={() => void exportSingleSlideToPng(deck, safeIndex)} />
                <RibbonTile icon={<FileJson className="w-3.5 h-3.5" />} label="JSON" tint="bg-slate-500/12 text-slate-700 dark:text-slate-300" onClick={() => onExportJson(deck)} />
                <RibbonTile icon={<Upload className="w-3.5 h-3.5" />} label="Open JSON" tint="bg-sky-500/10 text-sky-600 dark:text-sky-400" onClick={() => fileInputRef.current?.click()} />
              </>
            )}
          </RibbonCarousel>
          )}
        </div>
      )}

      <SlideShapesPopover
        open={Boolean(shapesAnchor)}
        anchorEl={shapesAnchor}
        onClose={() => setShapesAnchor(null)}
        accentHex={deck.brand?.accentOverride || '#2563EB'}
        onInsertOverlay={(ov) => onInsertOverlay?.(ov)}
      />

      <Slide3DModelsPopover
        open={Boolean(models3dAnchor)}
        anchorEl={models3dAnchor}
        onClose={() => setModels3dAnchor(null)}
        onInsert3DModel={(ov) => onInsertOverlay?.(ov)}
      />

      <input ref={fileInputRef} type="file" accept=".json" className="hidden" onChange={onImportJson} />
    </header>
  );
}
