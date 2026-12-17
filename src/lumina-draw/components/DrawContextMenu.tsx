import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowUpToLine,
  Boxes,
  ChevronRight,
  Circle,
  ClipboardCopy,
  Cloud,
  Copy,
  Database,
  Diamond,
  EyeOff,
  FileCode2,
  FileText,
  FlipHorizontal2,
  FlipVertical2,
  FolderInput,
  FolderOutput,
  GitBranch,
  Group,
  Image as ImageIcon,
  Layers,
  Lock,
  LockOpen,
  Maximize2,
  MessageSquare,
  MessageSquareShare,
  Minimize2,
  MousePointerClick,
  PaintBucket,
  Pencil,
  Pipette,
  Play,
  Plus,
  RectangleHorizontal,
  RotateCcw,
  RotateCw,
  Scan,
  Search,
  Sparkles,
  Square,
  Table2,
  Trash2,
  Triangle,
  Type,
  Ungroup,
} from 'lucide-react';
import { useShortcuts } from '../../contexts/ShortcutsContext';
import type { TableStructureAction } from '../engine/dragTransforms';
import type { SwappableShapeType } from '../geometry/align';
import type { AskLuminaMode } from '../types/draw';

export interface ContextMenuTableTarget {
  elementId: string;
  row: number;
  col: number;
  rows: number;
  cols: number;
  hasHeader: boolean;
}

export interface CanvasContextMenuState {
  x: number;
  y: number;
  hasSelection: boolean;
  selectionCount: number;
  canEditText: boolean;
  canSwapShape?: boolean;
  canReverseConnector?: boolean;
  canGroup: boolean;
  canUngroup: boolean;
  canEnterGroup: boolean;
  isInGroup: boolean;
  anyLocked: boolean;
  canResetLayout: boolean;
  paperRefId?: string | null;
  paperPageNumber?: number | null;
  tableTarget?: ContextMenuTableTarget | null;
}

interface DrawContextMenuProps {
  menu: CanvasContextMenuState | null;
  zenMode?: boolean;
  hasCopiedStyle?: boolean;
  onClose: () => void;
  onRename: () => void;
  onEditText: () => void;
  onEditTableCell?: (elementId: string, cell: { row: number; col: number }) => void;
  onUpdateTableStructure?: (elementId: string, action: TableStructureAction, index?: number) => void;
  onDuplicate: () => void;
  onCopyStyle?: () => void;
  onPasteStyle?: () => void;
  onFlipSelection?: (axis: 'h' | 'v') => void;
  onRotateSelection?: (deltaDeg: number) => void;
  onSelectSameType?: () => void;
  onGroup: () => void;
  onUngroup: () => void;
  onEnterGroup: () => void;
  onExitGroup: () => void;
  onReorder: (dir: 'front' | 'forward' | 'backward' | 'back') => void;
  onToggleLock: () => void;
  onHideSelection: () => void;
  onResetLayout: () => void;
  onDelete: () => void;
  onSelectAll: () => void;
  onZoomToFit: () => void;
  onToggleLayers: () => void;
  onToggleLibrary?: () => void;
  onSaveAsComponent?: () => void;
  onSwapShapeType?: (type: SwappableShapeType) => void;
  onReverseConnectors?: () => void;
  onExportSelectionPng?: () => void;
  onCopySelectionPng?: () => void;
  onExportSelectionSvg?: () => void;
  onCopySelectionMermaid?: () => void;
  onStartPresent?: () => void;
  onSendSelectionToChat?: (mode: AskLuminaMode) => void;
  onToggleZenMode?: () => void;
  onOpenCommandPalette?: () => void;
  onOpenPaperPdf?: (arxivId: string, pageNumber?: number) => void;
}

type SubMenuId = 'table' | 'transform' | 'arrange' | 'style' | 'lumina' | 'view';

const SHAPE_MORPH_ITEMS: Array<{ type: SwappableShapeType; label: string; icon: React.ReactNode }> = [
  { type: 'rectangle', label: 'Rectangle', icon: <Square className="w-3.5 h-3.5" /> },
  { type: 'diamond', label: 'Diamond', icon: <Diamond className="w-3.5 h-3.5" /> },
  { type: 'ellipse', label: 'Ellipse', icon: <Circle className="w-3.5 h-3.5" /> },
  { type: 'triangle', label: 'Triangle', icon: <Triangle className="w-3.5 h-3.5" /> },
  { type: 'cylinder', label: 'Database', icon: <Database className="w-3.5 h-3.5" /> },
  {
    type: 'parallelogram',
    label: 'Data I/O',
    icon: <Square className="w-3.5 h-3.5 -skew-x-12" />,
  },
  { type: 'pill', label: 'Terminator', icon: <RectangleHorizontal className="w-3.5 h-3.5" /> },
  { type: 'cloud', label: 'Cloud', icon: <Cloud className="w-3.5 h-3.5" /> },
  { type: 'callout', label: 'Callout', icon: <MessageSquare className="w-3.5 h-3.5" /> },
];

const MENU_PANEL_CLS =
  'lumina-select-menu fixed rounded-xl bg-white/97 dark:bg-[#161923]/97 border border-black/[0.09] dark:border-white/[0.11] shadow-[0_12px_32px_-8px_rgba(15,23,42,0.2),0_2px_6px_-1px_rgba(15,23,42,0.06)] dark:shadow-[0_16px_38px_-8px_rgba(0,0,0,0.7)] backdrop-blur-md p-1 space-y-0.5 select-none';

const ITEM_CLS =
  'w-full px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-3 text-xs text-[#181B20] dark:text-[#ECEFF4] hover:bg-black/[0.055] dark:hover:bg-white/[0.08] cursor-pointer transition-colors disabled:opacity-35 disabled:cursor-not-allowed';

const DIVIDER = <div className="my-1 border-t border-black/[0.06] dark:border-white/[0.08]" />;

export function DrawContextMenu({
  menu,
  zenMode = false,
  hasCopiedStyle = false,
  onClose,
  onRename,
  onEditText,
  onEditTableCell,
  onUpdateTableStructure,
  onDuplicate,
  onCopyStyle,
  onPasteStyle,
  onFlipSelection,
  onRotateSelection,
  onSelectSameType,
  onGroup,
  onUngroup,
  onEnterGroup,
  onExitGroup,
  onReorder,
  onToggleLock,
  onHideSelection,
  onResetLayout,
  onDelete,
  onSelectAll,
  onZoomToFit,
  onToggleLayers,
  onToggleLibrary,
  onSaveAsComponent,
  onSwapShapeType,
  onReverseConnectors,
  onExportSelectionPng,
  onCopySelectionPng,
  onExportSelectionSvg,
  onCopySelectionMermaid,
  onStartPresent,
  onSendSelectionToChat,
  onToggleZenMode,
  onOpenCommandPalette,
  onOpenPaperPdf,
}: DrawContextMenuProps) {
  const { getShortcutTokens } = useShortcuts();
  const zenShortcutBadge = getShortcutTokens('toggleZenMode').join('+');
  const rootRef = useRef<HTMLDivElement>(null);
  const subRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const [activeSub, setActiveSub] = useState<{
    id: SubMenuId;
    anchorRect: { left: number; right: number; top: number; bottom: number };
  } | null>(null);
  const [subPos, setSubPos] = useState<{ left: number; top: number } | null>(null);
  const closeSubTimerRef = useRef<number | null>(null);

  const clearSubTimer = () => {
    if (closeSubTimerRef.current !== null) {
      window.clearTimeout(closeSubTimerRef.current);
      closeSubTimerRef.current = null;
    }
  };

  useEffect(() => {
    setActiveSub(null);
    setSubPos(null);
    clearSubTimer();
  }, [menu]);

  useLayoutEffect(() => {
    if (!menu) {
      setPos(null);
      return;
    }
    const el = rootRef.current;
    const w = el?.offsetWidth ?? 208;
    const h = el?.offsetHeight ?? 240;
    const left = Math.max(8, Math.min(menu.x, window.innerWidth - w - 8));
    const top = Math.max(8, Math.min(menu.y, window.innerHeight - h - 8));
    setPos({ left, top });
  }, [menu]);

  useLayoutEffect(() => {
    if (!activeSub) {
      setSubPos(null);
      return;
    }
    const subEl = subRef.current;
    const w = subEl?.offsetWidth ?? 204;
    const h = subEl?.offsetHeight ?? 200;
    const gap = 4;
    const rightSpace = window.innerWidth - activeSub.anchorRect.right;
    const left =
      rightSpace >= w + gap + 8
        ? activeSub.anchorRect.right + gap
        : Math.max(8, activeSub.anchorRect.left - w - gap);
    const top = Math.max(8, Math.min(activeSub.anchorRect.top - 4, window.innerHeight - h - 8));
    setSubPos({ left, top });
  }, [activeSub]);

  useEffect(() => {
    if (!menu) return;
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (rootRef.current?.contains(target) || subRef.current?.contains(target)) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey, true);
      clearSubTimer();
    };
  }, [menu, onClose]);

  if (!menu || typeof document === 'undefined') return null;

  const run = (fn: () => void) => {
    onClose();
    fn();
  };

  const openSubMenu = (id: SubMenuId, btn: HTMLElement) => {
    clearSubTimer();
    const r = btn.getBoundingClientRect();
    setActiveSub({
      id,
      anchorRect: { left: r.left, right: r.right, top: r.top, bottom: r.bottom },
    });
  };

  const scheduleCloseSub = () => {
    clearSubTimer();
    closeSubTimerRef.current = window.setTimeout(() => {
      setActiveSub(null);
    }, 140);
  };

  const renderSubTrigger = (id: SubMenuId, icon: React.ReactNode, label: string, badge?: string) => {
    const isOpen = activeSub?.id === id;
    return (
      <button
        type="button"
        onPointerEnter={(e) => {
          if (e.pointerType === 'mouse') openSubMenu(id, e.currentTarget);
        }}
        onPointerLeave={(e) => {
          if (e.pointerType === 'mouse') scheduleCloseSub();
        }}
        onClick={(e) => {
          e.stopPropagation();
          if (isOpen) {
            clearSubTimer();
            setActiveSub(null);
          } else {
            openSubMenu(id, e.currentTarget);
          }
        }}
        className={`${ITEM_CLS} ${isOpen ? 'bg-black/[0.06] dark:bg-white/[0.09]' : ''}`}
      >
        <span className="inline-flex items-center gap-2 min-w-0">
          {icon}
          <span className="truncate">{label}</span>
        </span>
        <span className="inline-flex items-center gap-1 shrink-0">
          {badge && <span className="text-[10px] font-mono text-[#64748B]">{badge}</span>}
          <ChevronRight className="w-3.5 h-3.5 text-[#8E95A5]" />
        </span>
      </button>
    );
  };

  const tt = menu.tableTarget;
  const hasTransformItems = Boolean(
    (menu.canSwapShape && onSwapShapeType) ||
      (menu.canReverseConnector && onReverseConnectors) ||
      onFlipSelection ||
      (onRotateSelection && !menu.anyLocked) ||
      menu.canResetLayout
  );
  const hasStyleExportItems = Boolean(
    onCopyStyle ||
      (onPasteStyle && hasCopiedStyle) ||
      onExportSelectionPng ||
      onCopySelectionPng ||
      onExportSelectionSvg ||
      onCopySelectionMermaid ||
      onSaveAsComponent
  );

  const renderSubMenuBody = (id: SubMenuId): React.ReactNode => {
    if (id === 'table' && tt && onUpdateTableStructure) {
      const rowNum = tt.row + 1;
      const colNum = tt.col + 1;
      return (
        <>
          {onEditTableCell && (
            <>
              <button
                type="button"
                onClick={() => run(() => onEditTableCell(tt.elementId, { row: tt.row, col: tt.col }))}
                className={ITEM_CLS}
              >
                <span className="inline-flex items-center gap-2">
                  <Type className="w-3.5 h-3.5 text-[#64748B]" />
                  <span>Edit cell (R{rowNum}, C{colNum})</span>
                </span>
              </button>
              {DIVIDER}
            </>
          )}
          <button
            type="button"
            disabled={tt.rows >= 20}
            onClick={() => run(() => onUpdateTableStructure(tt.elementId, 'insertRowAbove', tt.row))}
            className={ITEM_CLS}
          >
            <span className="inline-flex items-center gap-2">
              <Plus className="w-3.5 h-3.5 text-[#64748B]" />
              <span>Insert row above</span>
            </span>
          </button>
          <button
            type="button"
            disabled={tt.rows >= 20}
            onClick={() => run(() => onUpdateTableStructure(tt.elementId, 'insertRowBelow', tt.row))}
            className={ITEM_CLS}
          >
            <span className="inline-flex items-center gap-2">
              <Plus className="w-3.5 h-3.5 text-[#64748B]" />
              <span>Insert row below</span>
            </span>
          </button>
          <button
            type="button"
            disabled={tt.cols >= 12}
            onClick={() => run(() => onUpdateTableStructure(tt.elementId, 'insertColLeft', tt.col))}
            className={ITEM_CLS}
          >
            <span className="inline-flex items-center gap-2">
              <Plus className="w-3.5 h-3.5 text-[#64748B]" />
              <span>Insert column left</span>
            </span>
          </button>
          <button
            type="button"
            disabled={tt.cols >= 12}
            onClick={() => run(() => onUpdateTableStructure(tt.elementId, 'insertColRight', tt.col))}
            className={ITEM_CLS}
          >
            <span className="inline-flex items-center gap-2">
              <Plus className="w-3.5 h-3.5 text-[#64748B]" />
              <span>Insert column right</span>
            </span>
          </button>
          {DIVIDER}
          <button
            type="button"
            disabled={tt.rows <= 1}
            onClick={() => run(() => onUpdateTableStructure(tt.elementId, 'deleteRowAt', tt.row))}
            className={`${ITEM_CLS} text-rose-600 dark:text-rose-400 hover:bg-rose-500/12`}
          >
            <span className="inline-flex items-center gap-2">
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete row {rowNum}</span>
            </span>
          </button>
          <button
            type="button"
            disabled={tt.cols <= 1}
            onClick={() => run(() => onUpdateTableStructure(tt.elementId, 'deleteColAt', tt.col))}
            className={`${ITEM_CLS} text-rose-600 dark:text-rose-400 hover:bg-rose-500/12`}
          >
            <span className="inline-flex items-center gap-2">
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete column {colNum}</span>
            </span>
          </button>
          {DIVIDER}
          <button
            type="button"
            onClick={() => run(() => onUpdateTableStructure(tt.elementId, 'toggleHeader'))}
            className={ITEM_CLS}
          >
            <span className="inline-flex items-center gap-2">
              <Table2 className="w-3.5 h-3.5 text-[#64748B]" />
              <span>{tt.hasHeader ? 'Hide header tint' : 'Show header tint'}</span>
            </span>
          </button>
        </>
      );
    }

    if (id === 'transform') {
      return (
        <>
          {menu.canSwapShape && onSwapShapeType && (
            <>
              <div className="px-2 pt-1 pb-1.5 space-y-1">
                <div className="text-[10px] font-medium uppercase tracking-wider text-[#64748B]">
                  Morph shape
                </div>
                <div className="grid grid-cols-5 gap-1">
                  {SHAPE_MORPH_ITEMS.map((item) => (
                    <button
                      key={item.type}
                      type="button"
                      onClick={() => run(() => onSwapShapeType(item.type))}
                      title={item.label}
                      aria-label={`Morph to ${item.label}`}
                      className="h-7 rounded-md flex items-center justify-center text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.06] dark:hover:bg-white/[0.1] hover:text-[#2563EB] dark:hover:text-[#60A5FA] cursor-pointer"
                    >
                      {item.icon}
                    </button>
                  ))}
                </div>
              </div>
              {DIVIDER}
            </>
          )}
          {menu.canReverseConnector && onReverseConnectors && (
            <button type="button" onClick={() => run(onReverseConnectors)} className={ITEM_CLS}>
              <span className="inline-flex items-center gap-2">
                <ArrowLeftRight className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                <span>Flip arrow direction</span>
              </span>
            </button>
          )}
          {onRotateSelection && !menu.anyLocked && (
            <>
              <button
                type="button"
                onClick={() => run(() => onRotateSelection(90))}
                className={ITEM_CLS}
              >
                <span className="inline-flex items-center gap-2">
                  <RotateCw className="w-3.5 h-3.5 text-[#64748B]" />
                  <span>Rotate +90°</span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => run(() => onRotateSelection(-90))}
                className={ITEM_CLS}
              >
                <span className="inline-flex items-center gap-2">
                  <RotateCcw className="w-3.5 h-3.5 text-[#64748B]" />
                  <span>Rotate -90°</span>
                </span>
              </button>
            </>
          )}
          {onFlipSelection && (
            <>
              <button
                type="button"
                onClick={() => run(() => onFlipSelection('h'))}
                className={ITEM_CLS}
              >
                <span className="inline-flex items-center gap-2">
                  <FlipHorizontal2 className="w-3.5 h-3.5 text-[#64748B]" />
                  <span>Flip horizontal</span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => run(() => onFlipSelection('v'))}
                className={ITEM_CLS}
              >
                <span className="inline-flex items-center gap-2">
                  <FlipVertical2 className="w-3.5 h-3.5 text-[#64748B]" />
                  <span>Flip vertical</span>
                </span>
              </button>
            </>
          )}
          {menu.canResetLayout && (
            <>
              {DIVIDER}
              <button
                type="button"
                onClick={() => run(onResetLayout)}
                className={`${ITEM_CLS} text-[#2563EB] dark:text-[#60A5FA] font-medium`}
              >
                <span className="inline-flex items-center gap-2">
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset align &amp; tidy</span>
                </span>
              </button>
            </>
          )}
        </>
      );
    }

    if (id === 'arrange') {
      return (
        <>
          <button type="button" onClick={() => run(() => onReorder('front'))} className={ITEM_CLS}>
            <span className="inline-flex items-center gap-2">
              <ArrowUpToLine className="w-3.5 h-3.5 text-[#64748B]" />
              <span>Bring to front</span>
            </span>
            <kbd className="text-[10px] font-mono text-[#64748B]">Ctrl+]</kbd>
          </button>
          <button type="button" onClick={() => run(() => onReorder('back'))} className={ITEM_CLS}>
            <span className="inline-flex items-center gap-2">
              <ArrowDownToLine className="w-3.5 h-3.5 text-[#64748B]" />
              <span>Send to back</span>
            </span>
            <kbd className="text-[10px] font-mono text-[#64748B]">Ctrl+[</kbd>
          </button>
          {(menu.canGroup || menu.canUngroup || menu.canEnterGroup || menu.isInGroup) && (
            <>
              {DIVIDER}
              {menu.canGroup && (
                <button type="button" onClick={() => run(onGroup)} className={ITEM_CLS}>
                  <span className="inline-flex items-center gap-2">
                    <Group className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
                    <span>Group</span>
                  </span>
                  <kbd className="text-[10px] font-mono text-[#64748B]">Ctrl+G</kbd>
                </button>
              )}
              {menu.canUngroup && (
                <button type="button" onClick={() => run(onUngroup)} className={ITEM_CLS}>
                  <span className="inline-flex items-center gap-2">
                    <Ungroup className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
                    <span>Ungroup</span>
                  </span>
                  <kbd className="text-[10px] font-mono text-[#64748B]">Ctrl+⇧+G</kbd>
                </button>
              )}
              {menu.canEnterGroup && (
                <button type="button" onClick={() => run(onEnterGroup)} className={ITEM_CLS}>
                  <span className="inline-flex items-center gap-2">
                    <FolderInput className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
                    <span>Edit inside group</span>
                  </span>
                </button>
              )}
              {menu.isInGroup && (
                <button type="button" onClick={() => run(onExitGroup)} className={ITEM_CLS}>
                  <span className="inline-flex items-center gap-2">
                    <FolderOutput className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
                    <span>Exit group</span>
                  </span>
                  <kbd className="text-[10px] font-mono text-[#64748B]">Esc</kbd>
                </button>
              )}
            </>
          )}
          {DIVIDER}
          <button type="button" onClick={() => run(onRename)} className={ITEM_CLS}>
            <span className="inline-flex items-center gap-2">
              <Pencil className="w-3.5 h-3.5 text-[#64748B]" />
              <span>Rename</span>
            </span>
            <kbd className="text-[10px] font-mono text-[#64748B]">F2</kbd>
          </button>
          {onSelectSameType && (
            <button type="button" onClick={() => run(onSelectSameType)} className={ITEM_CLS}>
              <span className="inline-flex items-center gap-2">
                <MousePointerClick className="w-3.5 h-3.5 text-[#64748B]" />
                <span>Select same type</span>
              </span>
            </button>
          )}
        </>
      );
    }

    if (id === 'style') {
      return (
        <>
          {onCopyStyle && (
            <button type="button" onClick={() => run(onCopyStyle)} className={ITEM_CLS}>
              <span className="inline-flex items-center gap-2">
                <Pipette className="w-3.5 h-3.5 text-[#64748B]" />
                <span>Copy style</span>
              </span>
              <kbd className="text-[10px] font-mono text-[#64748B]">Alt+C</kbd>
            </button>
          )}
          {onPasteStyle && hasCopiedStyle && (
            <button type="button" onClick={() => run(onPasteStyle)} className={ITEM_CLS}>
              <span className="inline-flex items-center gap-2">
                <PaintBucket className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                <span>Paste style</span>
              </span>
              <kbd className="text-[10px] font-mono text-[#64748B]">Alt+V</kbd>
            </button>
          )}
          {(onCopyStyle || (onPasteStyle && hasCopiedStyle)) &&
            (onExportSelectionPng || onCopySelectionPng || onExportSelectionSvg || onCopySelectionMermaid || onSaveAsComponent) &&
            DIVIDER}
          {onExportSelectionPng && (
            <button type="button" onClick={() => run(onExportSelectionPng)} className={ITEM_CLS}>
              <span className="inline-flex items-center gap-2">
                <ImageIcon className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                <span>Export PNG</span>
              </span>
            </button>
          )}
          {onCopySelectionPng && (
            <button type="button" onClick={() => run(onCopySelectionPng)} className={ITEM_CLS}>
              <span className="inline-flex items-center gap-2">
                <ClipboardCopy className="w-3.5 h-3.5 text-[#64748B]" />
                <span>Copy PNG</span>
              </span>
            </button>
          )}
          {onExportSelectionSvg && (
            <button type="button" onClick={() => run(onExportSelectionSvg)} className={ITEM_CLS}>
              <span className="inline-flex items-center gap-2">
                <FileCode2 className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                <span>Export SVG</span>
              </span>
            </button>
          )}
          {onCopySelectionMermaid && (
            <button type="button" onClick={() => run(onCopySelectionMermaid)} className={ITEM_CLS}>
              <span className="inline-flex items-center gap-2">
                <GitBranch className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Copy as Mermaid</span>
              </span>
            </button>
          )}
          {onSaveAsComponent && (
            <>
              {DIVIDER}
              <button type="button" onClick={() => run(onSaveAsComponent)} className={ITEM_CLS}>
                <span className="inline-flex items-center gap-2">
                  <Boxes className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                  <span>Save as stamp</span>
                </span>
              </button>
            </>
          )}
        </>
      );
    }

    if (id === 'lumina' && onSendSelectionToChat) {
      return (
        <>
          <button
            type="button"
            onClick={() => run(() => onSendSelectionToChat('expand'))}
            className={ITEM_CLS}
          >
            <span className="inline-flex items-center gap-2">
              <Sparkles className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
              <span>Expand branch</span>
            </span>
          </button>
          <button
            type="button"
            onClick={() => run(() => onSendSelectionToChat('analyze'))}
            className={ITEM_CLS}
          >
            <span className="inline-flex items-center gap-2">
              <MessageSquareShare className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
              <span>Critique selection</span>
            </span>
          </button>
        </>
      );
    }

    if (id === 'view') {
      return (
        <>
          <button type="button" onClick={() => run(onToggleLayers)} className={ITEM_CLS}>
            <span className="inline-flex items-center gap-2">
              <Layers className="w-3.5 h-3.5 text-[#64748B]" />
              <span>Layers panel</span>
            </span>
            <kbd className="text-[10px] font-mono text-[#64748B]">Ctrl+⇧+O</kbd>
          </button>
          {onToggleLibrary && (
            <button type="button" onClick={() => run(onToggleLibrary)} className={ITEM_CLS}>
              <span className="inline-flex items-center gap-2">
                <Boxes className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                <span>Icons &amp; stamps</span>
              </span>
              <kbd className="text-[10px] font-mono text-[#64748B]">⇧+L</kbd>
            </button>
          )}
          {onStartPresent && (
            <button type="button" onClick={() => run(onStartPresent)} className={ITEM_CLS}>
              <span className="inline-flex items-center gap-2">
                <Play className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                <span>Present frames</span>
              </span>
              <kbd className="text-[10px] font-mono text-[#64748B]">⇧+P</kbd>
            </button>
          )}
          {onToggleZenMode && (
            <button type="button" onClick={() => run(onToggleZenMode)} className={ITEM_CLS}>
              <span className="inline-flex items-center gap-2">
                {zenMode ? (
                  <Minimize2 className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                ) : (
                  <Maximize2 className="w-3.5 h-3.5 text-[#64748B]" />
                )}
                <span>{zenMode ? 'Exit Zen Mode' : 'Zen Mode'}</span>
              </span>
              {zenShortcutBadge && (
                <kbd className="text-[10px] font-mono text-[#64748B]">{zenShortcutBadge}</kbd>
              )}
            </button>
          )}
          {menu.canResetLayout && (
            <>
              {DIVIDER}
              <button
                type="button"
                onClick={() => run(onResetLayout)}
                className={`${ITEM_CLS} text-[#2563EB] dark:text-[#60A5FA] font-medium`}
              >
                <span className="inline-flex items-center gap-2">
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset align &amp; tidy</span>
                </span>
              </button>
            </>
          )}
        </>
      );
    }

    return null;
  };

  return createPortal(
    <>
      <div
        ref={rootRef}
        role="menu"
        style={{
          left: `${pos?.left ?? menu.x}px`,
          top: `${pos?.top ?? menu.y}px`,
        }}
        onContextMenu={(e) => e.preventDefault()}
        className={`${MENU_PANEL_CLS} z-[90] w-52`}
      >
        {menu.hasSelection ? (
          <>
            {menu.paperRefId && onOpenPaperPdf && (
              <>
                <button
                  type="button"
                  onMouseEnter={scheduleCloseSub}
                  onClick={() => run(() => onOpenPaperPdf(menu.paperRefId!, menu.paperPageNumber ?? undefined))}
                  className={`${ITEM_CLS} text-[#1D4ED8] dark:text-[#93C5FD] font-medium`}
                >
                  <span className="inline-flex items-center gap-2">
                    <FileText className="w-3.5 h-3.5" />
                    <span>
                      {menu.paperPageNumber && menu.paperPageNumber > 0
                        ? `Open linked PDF (p.${menu.paperPageNumber})`
                        : 'Open linked PDF'}
                    </span>
                  </span>
                </button>
                {DIVIDER}
              </>
            )}

            {tt && !menu.anyLocked && onUpdateTableStructure && (
              <>
                {renderSubTrigger(
                  'table',
                  <Table2 className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />,
                  'Table',
                  `R${tt.row + 1}·C${tt.col + 1}`
                )}
                {DIVIDER}
              </>
            )}

            {menu.canEditText && !tt && (
              <button
                type="button"
                onMouseEnter={scheduleCloseSub}
                onClick={() => run(onEditText)}
                className={ITEM_CLS}
              >
                <span className="inline-flex items-center gap-2">
                  <Type className="w-3.5 h-3.5 text-[#64748B]" />
                  <span>Edit text</span>
                </span>
                <kbd className="text-[10px] font-mono text-[#64748B]">Enter</kbd>
              </button>
            )}

            <button
              type="button"
              onMouseEnter={scheduleCloseSub}
              onClick={() => run(onDuplicate)}
              className={ITEM_CLS}
            >
              <span className="inline-flex items-center gap-2">
                <Copy className="w-3.5 h-3.5 text-[#64748B]" />
                <span>Duplicate</span>
              </span>
              <kbd className="text-[10px] font-mono text-[#64748B]">Ctrl+D</kbd>
            </button>

            {DIVIDER}

            {hasTransformItems &&
              renderSubTrigger(
                'transform',
                <RotateCw className="w-3.5 h-3.5 text-[#64748B]" />,
                'Transform'
              )}

            {renderSubTrigger(
              'arrange',
              <Layers className="w-3.5 h-3.5 text-[#64748B]" />,
              'Arrange & Group'
            )}

            {hasStyleExportItems &&
              renderSubTrigger(
                'style',
                <PaintBucket className="w-3.5 h-3.5 text-[#64748B]" />,
                'Style & Export'
              )}

            {onSendSelectionToChat &&
              renderSubTrigger(
                'lumina',
                <Sparkles className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />,
                'Ask Lumina'
              )}

            {DIVIDER}

            <button
              type="button"
              onMouseEnter={scheduleCloseSub}
              onClick={() => run(onToggleLock)}
              className={ITEM_CLS}
            >
              <span className="inline-flex items-center gap-2">
                {menu.anyLocked ? (
                  <LockOpen className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                ) : (
                  <Lock className="w-3.5 h-3.5 text-[#64748B]" />
                )}
                <span>{menu.anyLocked ? 'Unlock' : 'Lock'}</span>
              </span>
              <kbd className="text-[10px] font-mono text-[#64748B]">Ctrl+⇧+L</kbd>
            </button>

            <button
              type="button"
              onMouseEnter={scheduleCloseSub}
              onClick={() => run(onHideSelection)}
              className={ITEM_CLS}
            >
              <span className="inline-flex items-center gap-2">
                <EyeOff className="w-3.5 h-3.5 text-[#64748B]" />
                <span>Hide</span>
              </span>
            </button>

            <button
              type="button"
              disabled={menu.anyLocked}
              onMouseEnter={scheduleCloseSub}
              onClick={() => run(onDelete)}
              className={`${ITEM_CLS} text-rose-600 dark:text-rose-400 hover:bg-rose-500/12`}
            >
              <span className="inline-flex items-center gap-2">
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete</span>
              </span>
              <kbd className="text-[10px] font-mono">Del</kbd>
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onMouseEnter={scheduleCloseSub}
              onClick={() => run(onSelectAll)}
              className={ITEM_CLS}
            >
              <span className="inline-flex items-center gap-2">
                <Scan className="w-3.5 h-3.5 text-[#64748B]" />
                <span>Select all</span>
              </span>
              <kbd className="text-[10px] font-mono text-[#64748B]">Ctrl+A</kbd>
            </button>
            <button
              type="button"
              onMouseEnter={scheduleCloseSub}
              onClick={() => run(onZoomToFit)}
              className={ITEM_CLS}
            >
              <span className="inline-flex items-center gap-2">
                <Maximize2 className="w-3.5 h-3.5 text-[#64748B]" />
                <span>Zoom to fit</span>
              </span>
              <kbd className="text-[10px] font-mono text-[#64748B]">Shift+1</kbd>
            </button>
            {renderSubTrigger(
              'view',
              <Layers className="w-3.5 h-3.5 text-[#64748B]" />,
              'View & Panels'
            )}
            {onOpenCommandPalette && (
              <button
                type="button"
                onMouseEnter={scheduleCloseSub}
                onClick={() => run(onOpenCommandPalette)}
                className={ITEM_CLS}
              >
                <span className="inline-flex items-center gap-2">
                  <Search className="w-3.5 h-3.5 text-[#64748B]" />
                  <span>Command palette</span>
                </span>
                <kbd className="text-[10px] font-mono text-[#64748B]">/</kbd>
              </button>
            )}
          </>
        )}
      </div>

      {activeSub && (
        <div
          ref={subRef}
          role="menu"
          onPointerEnter={(e) => {
            if (e.pointerType === 'mouse') clearSubTimer();
          }}
          onPointerLeave={(e) => {
            if (e.pointerType === 'mouse') scheduleCloseSub();
          }}
          onContextMenu={(e) => e.preventDefault()}
          style={{
            left: `${subPos?.left ?? activeSub.anchorRect.right + 4}px`,
            top: `${subPos?.top ?? activeSub.anchorRect.top}px`,
          }}
          className={`${MENU_PANEL_CLS} z-[95] w-52`}
        >
          {renderSubMenuBody(activeSub.id)}
        </div>
      )}
    </>,
    document.body
  );
}
