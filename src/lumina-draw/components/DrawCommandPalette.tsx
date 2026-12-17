import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import {
  Boxes,
  ClipboardCopy,
  Download,
  FileCode2,
  FileUp,
  FlipHorizontal2,
  FlipVertical2,
  Focus,
  GitBranch,
  Grid,
  History,
  Image as ImageIcon,
  Layers,
  Magnet,
  Map as MapIcon,
  Maximize2,
  MessageSquareShare,
  Minimize2,
  MousePointerClick,
  PaintBucket,
  Palette,
  Pipette,
  Play,
  RotateCcw,
  Scan,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Workflow,
  X,
} from 'lucide-react';
import { useShortcuts } from '../../contexts/ShortcutsContext';
import { ARCH_ICON_PRESETS, type ArchIconPreset } from '../constants/archIcons';
import { TOOL_LIST } from '../constants/defaults';
import { getElementDisplayName } from '../geometry/align';
import { STARTER_TEMPLATES, type DiagramTemplate } from '../templates/starterDiagrams';
import type { AskLuminaMode, DrawElement, GridStyleMode, ToolId } from '../types/draw';

export interface CommandPaletteItem {
  id: string;
  label: string;
  category: 'View' | 'Selection' | 'Style' | 'Layout' | 'Tools' | 'Insert' | 'Export' | 'Canvas';
  shortcut?: string;
  keywords?: string;
  icon: ReactNode;
  disabled?: boolean;
  onRun: () => void;
}

interface DrawCommandPaletteProps {
  open: boolean;
  elements: DrawElement[];
  selectedCount: number;
  hasCopiedStyle: boolean;
  zenMode: boolean;
  gridEnabled: boolean;
  gridStyle: GridStyleMode;
  snapToGrid: boolean;
  minimapOpen: boolean;
  layersOpen: boolean;
  libraryOpen?: boolean;
  themesOpen?: boolean;
  historyOpen?: boolean;
  canResetLayout: boolean;
  onClose: () => void;
  onSelectTool: (tool: ToolId) => void;
  onFocusElement: (el: DrawElement) => void;
  onToggleZenMode: () => void;
  onStartPresent?: () => void;
  onToggleLibrary?: () => void;
  onToggleThemes?: () => void;
  onToggleHistory?: () => void;
  onInsertArchIcon?: (preset: ArchIconPreset) => void;
  onSaveSelectionAsComponent?: () => void;
  onSendToChat?: (mode: AskLuminaMode) => void;
  onToggleInspector: () => void;
  onCycleGridMode: () => void;
  onToggleSnap: () => void;
  onToggleLayers: () => void;
  onToggleMinimap: () => void;
  onZoomToFit: () => void;
  onZoomToSelection: () => void;
  onResetZoom: () => void;
  onCopyStyle: () => void;
  onPasteStyle: () => void;
  onFlipSelection: (axis: 'h' | 'v') => void;
  onSelectSameType: () => void;
  onSelectSameColor: () => void;
  onInvertSelection: () => void;
  onAutoLayout: (dir: 'LR' | 'TB') => void;
  onResetLayout: () => void;
  onInsertTemplate: (tpl: DiagramTemplate) => void;
  onOpenImportModal: (tab: 'mermaid' | 'papers') => void;
  onImportExcalidraw: () => void;
  onExportPng: () => void;
  onCopyPng: () => void;
  onExportSvg: () => void;
  onCopyMermaid?: () => void;
  onCopySelectionMermaid?: () => void;
  exportWithBackground?: boolean;
  onToggleExportBackground?: () => void;
  onRequestClear: () => void;
}

export const DrawCommandPalette = memo(function DrawCommandPalette({
  open,
  elements,
  selectedCount,
  hasCopiedStyle,
  zenMode,
  gridEnabled,
  gridStyle,
  snapToGrid,
  minimapOpen,
  layersOpen,
  libraryOpen = false,
  themesOpen = false,
  historyOpen = false,
  canResetLayout,
  onClose,
  onSelectTool,
  onFocusElement,
  onToggleZenMode,
  onStartPresent,
  onToggleLibrary,
  onToggleThemes,
  onToggleHistory,
  onInsertArchIcon,
  onSaveSelectionAsComponent,
  onSendToChat,
  onToggleInspector,
  onCycleGridMode,
  onToggleSnap,
  onToggleLayers,
  onToggleMinimap,
  onZoomToFit,
  onZoomToSelection,
  onResetZoom,
  onCopyStyle,
  onPasteStyle,
  onFlipSelection,
  onSelectSameType,
  onSelectSameColor,
  onInvertSelection,
  onAutoLayout,
  onResetLayout,
  onInsertTemplate,
  onOpenImportModal,
  onImportExcalidraw,
  onExportPng,
  onCopyPng,
  onExportSvg,
  onCopyMermaid,
  onCopySelectionMermaid,
  exportWithBackground = true,
  onToggleExportBackground,
  onRequestClear,
}: DrawCommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setActiveIndex(0);
      return;
    }
    const raf = requestAnimationFrame(() => inputRef.current?.focus());
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [open, onClose]);

  const { getShortcutTokens } = useShortcuts();
  const zenShortcutBadge = getShortcutTokens('toggleZenMode').join('+') || undefined;

  const commands = useMemo<CommandPaletteItem[]>(() => {
    const surfaceLabel = !gridEnabled
      ? 'Clean'
      : gridStyle === 'dots'
        ? 'Dots'
        : 'Lines';

    const list: CommandPaletteItem[] = [
      {
        id: 'zen',
        label: zenMode ? 'Exit Zen Mode' : 'Enter Zen Mode',
        category: 'View',
        shortcut: zenShortcutBadge,
        keywords: 'focus distraction free fullscreen minimal',
        icon: zenMode ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />,
        onRun: onToggleZenMode,
      },
      ...(onStartPresent
        ? [
            {
              id: 'present',
              label: 'Present Frames (Slideshow Mode)',
              category: 'View' as const,
              shortcut: '⇧+P',
              disabled: elements.length === 0,
              keywords: 'present slides deck keynote frames walkthrough',
              icon: <Play className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />,
              onRun: onStartPresent,
            },
          ]
        : []),
      ...(onToggleLibrary
        ? [
            {
              id: 'library',
              label: libraryOpen ? 'Hide Architecture Icons & Stamps' : 'Open Architecture Icons & Stamps',
              category: 'Insert' as const,
              shortcut: '⇧+L',
              keywords: 'icons library components stamps database api llm gpu cloud',
              icon: <Boxes className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />,
              onRun: onToggleLibrary,
            },
          ]
        : []),
      ...(onToggleThemes
        ? [
            {
              id: 'themes',
              label: themesOpen ? 'Hide Diagram Themes & Presets' : 'Open Diagram Themes & Style Presets',
              category: 'Style' as const,
              keywords: 'theme preset academic ieee blueprint neon mono sketch style palette',
              icon: <Palette className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />,
              onRun: onToggleThemes,
            },
          ]
        : []),
      ...(onToggleHistory
        ? [
            {
              id: 'history',
              label: historyOpen ? 'Hide Canvas Version History' : 'Open Canvas Version History & Snapshots',
              category: 'Canvas' as const,
              keywords: 'history version snapshot checkpoint timeline restore backup',
              icon: <History className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />,
              onRun: onToggleHistory,
            },
          ]
        : []),
      ...(onSaveSelectionAsComponent
        ? [
            {
              id: 'save-stamp',
              label: 'Save Selection as Reusable Stamp',
              category: 'Selection' as const,
              disabled: selectedCount === 0,
              keywords: 'component reusable library save stamp',
              icon: <Boxes className="w-3.5 h-3.5 text-violet-500" />,
              onRun: onSaveSelectionAsComponent,
            },
          ]
        : []),
      ...(onSendToChat
        ? [
            {
              id: 'ask-expand',
              label: selectedCount > 0 ? 'Ask Lumina: Expand Selection → Mermaid' : 'Ask Lumina: Expand Board → Mermaid',
              category: 'Canvas' as const,
              disabled: elements.length === 0,
              keywords: 'ai lumina chat expand mermaid branch sync',
              icon: <Sparkles className="w-3.5 h-3.5 text-violet-500" />,
              onRun: () => onSendToChat('expand'),
            },
            {
              id: 'ask-analyze',
              label: selectedCount > 0 ? 'Ask Lumina: Critique Selection' : 'Ask Lumina: Critique Board',
              category: 'Canvas' as const,
              disabled: elements.length === 0,
              keywords: 'ai lumina chat critique review analyze',
              icon: <MessageSquareShare className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />,
              onRun: () => onSendToChat('analyze'),
            },
          ]
        : []),
      {
        id: 'inspector',
        label: 'Toggle Style Inspector',
        category: 'View',
        shortcut: 'I',
        keywords: 'properties color stroke fill panel',
        icon: <SlidersHorizontal className="w-3.5 h-3.5" />,
        onRun: onToggleInspector,
      },
      {
        id: 'grid',
        label: `Cycle Canvas Surface (${surfaceLabel})`,
        category: 'View',
        shortcut: "'",
        keywords: 'dots lines clean blank background grid',
        icon: <Grid className="w-3.5 h-3.5" />,
        onRun: onCycleGridMode,
      },
      {
        id: 'snap',
        label: snapToGrid ? 'Disable Snap to Grid' : 'Enable Snap to Grid',
        category: 'View',
        keywords: 'magnet align grid snap',
        icon: <Magnet className="w-3.5 h-3.5" />,
        onRun: onToggleSnap,
      },
      {
        id: 'layers',
        label: layersOpen ? 'Hide Layers & Groups' : 'Show Layers & Groups',
        category: 'View',
        shortcut: 'Ctrl+⇧+O',
        keywords: 'outline hierarchy tree',
        icon: <Layers className="w-3.5 h-3.5" />,
        onRun: onToggleLayers,
      },
      {
        id: 'minimap',
        label: minimapOpen ? 'Hide Minimap' : 'Show Minimap',
        category: 'View',
        shortcut: '⇧+M',
        keywords: 'overview navigator map',
        icon: <MapIcon className="w-3.5 h-3.5" />,
        onRun: onToggleMinimap,
      },
      {
        id: 'zoom-fit',
        label: 'Zoom to Fit All',
        category: 'View',
        shortcut: '⇧+1',
        disabled: elements.length === 0,
        icon: <Scan className="w-3.5 h-3.5" />,
        onRun: onZoomToFit,
      },
      {
        id: 'zoom-sel',
        label: 'Zoom to Selection',
        category: 'View',
        shortcut: '⇧+2',
        disabled: selectedCount === 0,
        icon: <Focus className="w-3.5 h-3.5" />,
        onRun: onZoomToSelection,
      },
      {
        id: 'zoom-100',
        label: 'Reset Zoom (100%)',
        category: 'View',
        shortcut: 'Ctrl+0',
        icon: <Scan className="w-3.5 h-3.5" />,
        onRun: onResetZoom,
      },
      {
        id: 'copy-style',
        label: 'Copy Style from Selection',
        category: 'Style',
        shortcut: 'Ctrl+Alt+C',
        disabled: selectedCount === 0,
        keywords: 'eyedropper format painter stroke fill',
        icon: <Pipette className="w-3.5 h-3.5" />,
        onRun: onCopyStyle,
      },
      {
        id: 'paste-style',
        label: 'Paste Style to Selection',
        category: 'Style',
        shortcut: 'Ctrl+Alt+V',
        disabled: selectedCount === 0 || !hasCopiedStyle,
        keywords: 'apply format painter stroke fill',
        icon: <PaintBucket className="w-3.5 h-3.5" />,
        onRun: onPasteStyle,
      },
      {
        id: 'flip-h',
        label: 'Flip Selection Horizontally',
        category: 'Layout',
        shortcut: '⇧+H',
        disabled: selectedCount === 0,
        keywords: 'mirror horizontal reverse',
        icon: <FlipHorizontal2 className="w-3.5 h-3.5" />,
        onRun: () => onFlipSelection('h'),
      },
      {
        id: 'flip-v',
        label: 'Flip Selection Vertically',
        category: 'Layout',
        shortcut: '⇧+V',
        disabled: selectedCount === 0,
        keywords: 'mirror vertical invert',
        icon: <FlipVertical2 className="w-3.5 h-3.5" />,
        onRun: () => onFlipSelection('v'),
      },
      {
        id: 'sel-type',
        label: 'Select Same Shape Type',
        category: 'Selection',
        disabled: selectedCount === 0,
        keywords: 'matching kind nodes rectangles arrows',
        icon: <MousePointerClick className="w-3.5 h-3.5" />,
        onRun: onSelectSameType,
      },
      {
        id: 'sel-color',
        label: 'Select Same Stroke Color',
        category: 'Selection',
        disabled: selectedCount === 0,
        keywords: 'matching color group',
        icon: <MousePointerClick className="w-3.5 h-3.5" />,
        onRun: onSelectSameColor,
      },
      {
        id: 'sel-invert',
        label: 'Invert Selection',
        category: 'Selection',
        disabled: elements.length === 0,
        icon: <Scan className="w-3.5 h-3.5" />,
        onRun: onInvertSelection,
      },
      {
        id: 'flow-lr',
        label: 'Auto-Tidy Flow (Left → Right)',
        category: 'Layout',
        disabled: elements.length < 2,
        keywords: 'arrange graph dagrey layout',
        icon: <Workflow className="w-3.5 h-3.5" />,
        onRun: () => onAutoLayout('LR'),
      },
      {
        id: 'flow-tb',
        label: 'Auto-Tidy Flow (Top → Bottom)',
        category: 'Layout',
        disabled: elements.length < 2,
        keywords: 'arrange graph vertical layout',
        icon: <Workflow className="w-3.5 h-3.5 rotate-90" />,
        onRun: () => onAutoLayout('TB'),
      },
      ...(canResetLayout
        ? [
            {
              id: 'reset-layout',
              label: 'Reset Align & Tidy to Original Positions',
              category: 'Layout' as const,
              keywords: 'restore undo layout',
              icon: <RotateCcw className="w-3.5 h-3.5 text-amber-500" />,
              onRun: onResetLayout,
            },
          ]
        : []),
      {
        id: 'mermaid',
        label: 'Build Diagram from Mermaid / Quick Flow',
        category: 'Insert',
        keywords: 'flowchart diagram code generate',
        icon: <GitBranch className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />,
        onRun: () => onOpenImportModal('mermaid'),
      },
      {
        id: 'papers',
        label: 'Insert arXiv / Lumina Paper Card',
        category: 'Insert',
        keywords: 'research citation literature',
        icon: <Sparkles className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />,
        onRun: () => onOpenImportModal('papers'),
      },
      {
        id: 'import-excalidraw',
        label: 'Import Excalidraw Diagram (.excalidraw)',
        category: 'Insert',
        keywords: 'open file json import',
        icon: <FileUp className="w-3.5 h-3.5 text-violet-500" />,
        onRun: onImportExcalidraw,
      },
      ...STARTER_TEMPLATES.map((tpl) => ({
        id: `tpl-${tpl.id}`,
        label: `Template: ${tpl.label}`,
        category: 'Insert' as const,
        keywords: `${tpl.category} ${tpl.description}`,
        icon: <Layers className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />,
        onRun: () => onInsertTemplate(tpl),
      })),
      ...(onInsertArchIcon
        ? ARCH_ICON_PRESETS.map((preset) => ({
            id: `icon-${preset.id}`,
            label: `Drop Node: ${preset.label}`,
            category: 'Insert' as const,
            keywords: `icon architecture ${preset.category} ${preset.defaultText} ${preset.id}`,
            icon: <Boxes className="w-3.5 h-3.5" style={{ color: preset.strokeColor }} />,
            onRun: () => onInsertArchIcon(preset),
          }))
        : []),
      {
        id: 'copy-png',
        label: 'Copy High-Res PNG to Clipboard',
        category: 'Export',
        disabled: elements.length === 0,
        icon: <ClipboardCopy className="w-3.5 h-3.5" />,
        onRun: onCopyPng,
      },
      {
        id: 'export-png',
        label: 'Export PNG (2x)',
        category: 'Export',
        disabled: elements.length === 0,
        icon: <ImageIcon className="w-3.5 h-3.5" />,
        onRun: onExportPng,
      },
      {
        id: 'export-svg',
        label: 'Export Vector SVG',
        category: 'Export',
        disabled: elements.length === 0,
        icon: <FileCode2 className="w-3.5 h-3.5" />,
        onRun: onExportSvg,
      },
      ...(onCopyMermaid
        ? [
            {
              id: 'copy-mermaid',
              label: 'Copy Board as Mermaid Code',
              category: 'Export' as const,
              disabled: elements.length === 0,
              keywords: 'mermaid markdown code flowchart copy',
              icon: <GitBranch className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />,
              onRun: onCopyMermaid,
            },
          ]
        : []),
      ...(onCopySelectionMermaid
        ? [
            {
              id: 'copy-selection-mermaid',
              label: 'Copy Selection as Mermaid Code',
              category: 'Export' as const,
              disabled: selectedCount === 0,
              keywords: 'mermaid markdown code selection subgraph copy',
              icon: <GitBranch className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />,
              onRun: onCopySelectionMermaid,
            },
          ]
        : []),
      ...(onToggleExportBackground
        ? [
            {
              id: 'toggle-export-bg',
              label: exportWithBackground
                ? 'Enable Transparent Background for PNG/SVG Export'
                : 'Disable Transparent Background for PNG/SVG Export',
              category: 'Export' as const,
              keywords: 'transparent background alpha png svg export',
              icon: <ImageIcon className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />,
              onRun: onToggleExportBackground,
            },
          ]
        : []),
      ...TOOL_LIST.map((t) => ({
        id: `tool-${t.id}`,
        label: `Tool: ${t.label}`,
        category: 'Tools' as const,
        shortcut: t.numericKey ? `${t.numericKey} / ${t.shortcut}` : t.shortcut,
        icon: <Download className="w-3.5 h-3.5 opacity-60" />,
        onRun: () => onSelectTool(t.id),
      })),
      {
        id: 'clear',
        label: 'Clear Entire Canvas',
        category: 'Canvas',
        disabled: elements.length === 0,
        icon: <Trash2 className="w-3.5 h-3.5 text-rose-500" />,
        onRun: onRequestClear,
      },
    ];

    return list;
  }, [
    canResetLayout,
    elements.length,
    exportWithBackground,
    gridEnabled,
    gridStyle,
    hasCopiedStyle,
    layersOpen,
    libraryOpen,
    minimapOpen,
    onAutoLayout,
    onCopyMermaid,
    onCopyPng,
    onCopySelectionMermaid,
    onCopyStyle,
    onCycleGridMode,
    onExportPng,
    onExportSvg,
    onFlipSelection,
    onImportExcalidraw,
    onInsertArchIcon,
    onInsertTemplate,
    onInvertSelection,
    onOpenImportModal,
    onPasteStyle,
    onRequestClear,
    onResetLayout,
    onResetZoom,
    onSaveSelectionAsComponent,
    onSelectSameColor,
    onSelectSameType,
    onSelectTool,
    onSendToChat,
    onStartPresent,
    onToggleExportBackground,
    onToggleInspector,
    onToggleLayers,
    onToggleLibrary,
    onToggleMinimap,
    onToggleSnap,
    onToggleZenMode,
    onZoomToFit,
    onZoomToSelection,
    selectedCount,
    snapToGrid,
    zenMode,
    zenShortcutBadge,
  ]);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    const enabledCommands = commands.filter((c) => !c.disabled);
    const matchingCommands = q
      ? enabledCommands.filter(
          (c) =>
            c.label.toLowerCase().includes(q) ||
            c.category.toLowerCase().includes(q) ||
            (c.keywords && c.keywords.toLowerCase().includes(q))
        )
      : enabledCommands.slice(0, 14);

    if (!q) return matchingCommands;

    const matchingEls: CommandPaletteItem[] = elements
      .filter((el) => {
        const hay = `${getElementDisplayName(el)} ${el.text ?? ''} ${el.cardSource ?? ''} ${el.type}`.toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 8)
      .map((el) => ({
        id: `el-${el.id}`,
        label: `Jump to: ${getElementDisplayName(el)}`,
        category: 'Canvas',
        shortcut: el.type,
        icon: <Focus className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />,
        onRun: () => onFocusElement(el),
      }));

    return [...matchingCommands, ...matchingEls];
  }, [commands, elements, onFocusElement, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, open]);

  if (!open || typeof document === 'undefined') return null;

  const execute = (item: CommandPaletteItem | undefined) => {
    if (!item || item.disabled) return;
    onClose();
    item.onRun();
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[95] flex items-start justify-center pt-[12vh] px-4 bg-black/25 dark:bg-black/45 backdrop-blur-[2px]"
      onMouseDown={onClose}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Canvas Command Palette"
        onMouseDown={(e) => e.stopPropagation()}
        className="lumina-select-menu w-full max-w-[460px] rounded-2xl bg-white/96 dark:bg-[#161923]/96 backdrop-blur-md border border-black/[0.1] dark:border-white/[0.12] shadow-[0_24px_56px_-12px_rgba(15,23,42,0.28)] dark:shadow-[0_28px_64px_-12px_rgba(0,0,0,0.75)] overflow-hidden select-none"
      >
        <div className="px-3 py-2.5 border-b border-black/[0.06] dark:border-white/[0.08] flex items-center gap-2.5">
          <Search className="w-4 h-4 text-[#64748B] dark:text-[#94A3B8] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIndex((i) => Math.min(filteredItems.length - 1, i + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIndex((i) => Math.max(0, i - 1));
              } else if (e.key === 'Enter') {
                e.preventDefault();
                execute(filteredItems[activeIndex]);
              }
            }}
            placeholder="Run a canvas command, switch tool, or jump to node…"
            className="flex-1 min-w-0 bg-transparent text-[13px] text-[#181B20] dark:text-[#ECEFF4] placeholder:text-[#94A3B8] outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear query"
              className="p-0.5 text-[#94A3B8] hover:text-[#181B20] dark:hover:text-[#ECEFF4] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <kbd className="px-1.5 py-0.5 rounded bg-black/[0.05] dark:bg-white/[0.08] font-mono text-[10px] text-[#64748B] dark:text-[#94A3B8]">
            Esc
          </kbd>
        </div>

        <div className="max-h-[340px] overflow-y-auto island-scroll p-1.5 space-y-0.5">
          {filteredItems.length === 0 ? (
            <div className="px-3 py-6 text-center text-xs text-[#64748B] dark:text-[#94A3B8]">
              No matching commands or canvas elements.
            </div>
          ) : (
            filteredItems.map((item, idx) => {
              const active = idx === activeIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => execute(item)}
                  className={`w-full px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2.5 text-left transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#2563EB]/[0.11] dark:bg-[#3B82F6]/[0.2] text-[#1D4ED8] dark:text-[#93C5FD]'
                      : 'text-[#181B20] dark:text-[#ECEFF4] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                  }`}
                >
                  <span className="min-w-0 flex items-center gap-2.5">
                    <span className={active ? 'text-[#2563EB] dark:text-[#60A5FA]' : 'text-[#64748B] dark:text-[#94A3B8]'}>
                      {item.icon}
                    </span>
                    <span className="text-xs font-medium truncate">{item.label}</span>
                  </span>
                  <span className="flex items-center gap-2 shrink-0">
                    <span className="text-[10px] text-[#8E95A5]">{item.category}</span>
                    {item.shortcut && (
                      <kbd className="px-1.5 py-0.5 rounded bg-black/[0.05] dark:bg-white/[0.08] font-mono text-[10px] text-[#64748B] dark:text-[#CBD5E1]">
                        {item.shortcut}
                      </kbd>
                    )}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>,
    document.body
  );
});
