import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowUpToLine,
  Boxes,
  Circle,
  ClipboardCopy,
  Copy,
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
  MessageSquareShare,
  Minimize2,
  MousePointerClick,
  PaintBucket,
  Pencil,
  Pipette,
  Play,
  RotateCcw,
  RotateCw,
  Scan,
  Search,
  Sparkles,
  Square,
  Trash2,
  Type,
  Ungroup,
} from 'lucide-react';
import { useShortcuts } from '../../contexts/ShortcutsContext';
import type { SwappableShapeType } from '../geometry/align';
import type { AskLuminaMode } from '../types/draw';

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
}

interface DrawContextMenuProps {
  menu: CanvasContextMenuState | null;
  zenMode?: boolean;
  hasCopiedStyle?: boolean;
  onClose: () => void;
  onRename: () => void;
  onEditText: () => void;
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
  onOpenPaperPdf?: (arxivId: string) => void;
}

export function DrawContextMenu({
  menu,
  zenMode = false,
  hasCopiedStyle = false,
  onClose,
  onRename,
  onEditText,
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
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    if (!menu) {
      setPos(null);
      return;
    }
    const el = ref.current;
    const w = el?.offsetWidth ?? 210;
    const h = el?.offsetHeight ?? 280;
    const left = Math.max(8, Math.min(menu.x, window.innerWidth - w - 8));
    const top = Math.max(8, Math.min(menu.y, window.innerHeight - h - 8));
    setPos({ left, top });
  }, [menu]);

  useEffect(() => {
    if (!menu) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('mousedown', onDown, true);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('mousedown', onDown, true);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [menu, onClose]);

  if (!menu || typeof document === 'undefined') return null;

  const itemCls =
    'w-full px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-3 text-xs text-[#181B20] dark:text-[#ECEFF4] hover:bg-black/[0.055] dark:hover:bg-white/[0.08] cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed';

  const run = (fn: () => void) => {
    onClose();
    fn();
  };

  return createPortal(
    <div
      ref={ref}
      role="menu"
      style={{
        left: `${pos?.left ?? menu.x}px`,
        top: `${pos?.top ?? menu.y}px`,
      }}
      onContextMenu={(e) => e.preventDefault()}
      className="lumina-select-menu fixed z-[90] w-56 rounded-xl bg-white/96 dark:bg-[#161923]/96 border border-black/[0.09] dark:border-white/[0.11] shadow-[0_12px_32px_-8px_rgba(15,23,42,0.18),0_2px_6px_-1px_rgba(15,23,42,0.06)] dark:shadow-[0_16px_38px_-8px_rgba(0,0,0,0.65)] backdrop-blur-md p-1 space-y-0.5 select-none"
    >
      {menu.hasSelection ? (
        <>
          {menu.paperRefId && onOpenPaperPdf && (
            <>
              <button
                type="button"
                onClick={() => run(() => onOpenPaperPdf(menu.paperRefId!))}
                className={`${itemCls} text-[#1D4ED8] dark:text-[#93C5FD] font-medium`}
              >
                <span className="inline-flex items-center gap-2">
                  <FileText className="w-3.5 h-3.5" />
                  <span>Open linked PDF</span>
                </span>
              </button>
              <div className="my-1 border-t border-black/[0.06] dark:border-white/[0.08]" />
            </>
          )}

          <button type="button" onClick={() => run(onRename)} className={itemCls}>
            <span className="inline-flex items-center gap-2">
              <Pencil className="w-3.5 h-3.5 text-[#64748B]" />
              <span>Rename</span>
            </span>
            <kbd className="text-[10px] font-mono text-[#64748B]">F2</kbd>
          </button>

          {menu.canEditText && (
            <button type="button" onClick={() => run(onEditText)} className={itemCls}>
              <span className="inline-flex items-center gap-2">
                <Type className="w-3.5 h-3.5 text-[#64748B]" />
                <span>Edit label</span>
              </span>
              <kbd className="text-[10px] font-mono text-[#64748B]">Enter</kbd>
            </button>
          )}

          <button type="button" onClick={() => run(onDuplicate)} className={itemCls}>
            <span className="inline-flex items-center gap-2">
              <Copy className="w-3.5 h-3.5 text-[#64748B]" />
              <span>Duplicate</span>
            </span>
            <kbd className="text-[10px] font-mono text-[#64748B]">Ctrl+D</kbd>
          </button>

          {onCopyStyle && (
            <button type="button" onClick={() => run(onCopyStyle)} className={itemCls}>
              <span className="inline-flex items-center gap-2">
                <Pipette className="w-3.5 h-3.5 text-[#64748B]" />
                <span>Copy style</span>
              </span>
              <kbd className="text-[10px] font-mono text-[#64748B]">Ctrl+Alt+C</kbd>
            </button>
          )}

          {onPasteStyle && hasCopiedStyle && (
            <button type="button" onClick={() => run(onPasteStyle)} className={itemCls}>
              <span className="inline-flex items-center gap-2">
                <PaintBucket className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                <span>Paste style</span>
              </span>
              <kbd className="text-[10px] font-mono text-[#64748B]">Ctrl+Alt+V</kbd>
            </button>
          )}

          {onFlipSelection && (
            <div className="grid grid-cols-2 gap-0.5">
              <button type="button" onClick={() => run(() => onFlipSelection('h'))} className={itemCls}>
                <span className="inline-flex items-center gap-1.5">
                  <FlipHorizontal2 className="w-3.5 h-3.5 text-[#64748B]" />
                  <span>Flip H</span>
                </span>
              </button>
              <button type="button" onClick={() => run(() => onFlipSelection('v'))} className={itemCls}>
                <span className="inline-flex items-center gap-1.5">
                  <FlipVertical2 className="w-3.5 h-3.5 text-[#64748B]" />
                  <span>Flip V</span>
                </span>
              </button>
            </div>
          )}

          {onRotateSelection && !menu.anyLocked && (
            <div className="grid grid-cols-2 gap-0.5">
              <button type="button" onClick={() => run(() => onRotateSelection(-90))} className={itemCls}>
                <span className="inline-flex items-center gap-1.5">
                  <RotateCcw className="w-3.5 h-3.5 text-[#64748B]" />
                  <span>Rotate -90°</span>
                </span>
              </button>
              <button type="button" onClick={() => run(() => onRotateSelection(90))} className={itemCls}>
                <span className="inline-flex items-center gap-1.5">
                  <RotateCw className="w-3.5 h-3.5 text-[#64748B]" />
                  <span>Rotate +90°</span>
                </span>
              </button>
            </div>
          )}

          {onSelectSameType && (
            <button type="button" onClick={() => run(onSelectSameType)} className={itemCls}>
              <span className="inline-flex items-center gap-2">
                <MousePointerClick className="w-3.5 h-3.5 text-[#64748B]" />
                <span>Select same type</span>
              </span>
            </button>
          )}

          {menu.canReverseConnector && onReverseConnectors && (
            <button type="button" onClick={() => run(onReverseConnectors)} className={itemCls}>
              <span className="inline-flex items-center gap-2">
                <ArrowLeftRight className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                <span>Flip arrow direction</span>
              </span>
            </button>
          )}

          {menu.canSwapShape && onSwapShapeType && (
            <div className="px-1.5 py-1 flex items-center justify-between gap-1">
              <span className="text-[11px] text-[#64748B] pl-1">Shape</span>
              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  onClick={() => run(() => onSwapShapeType('rectangle'))}
                  title="Morph to Rectangle"
                  className="w-6 h-6 rounded-md flex items-center justify-center text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.06] dark:hover:bg-white/[0.1] cursor-pointer"
                >
                  <Square className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => run(() => onSwapShapeType('diamond'))}
                  title="Morph to Diamond"
                  className="w-6 h-6 rounded-md flex items-center justify-center text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.06] dark:hover:bg-white/[0.1] cursor-pointer"
                >
                  <Diamond className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => run(() => onSwapShapeType('ellipse'))}
                  title="Morph to Ellipse"
                  className="w-6 h-6 rounded-md flex items-center justify-center text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.06] dark:hover:bg-white/[0.1] cursor-pointer"
                >
                  <Circle className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {onSaveAsComponent && (
            <button type="button" onClick={() => run(onSaveAsComponent)} className={itemCls}>
              <span className="inline-flex items-center gap-2">
                <Boxes className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                <span>Save as reusable stamp</span>
              </span>
            </button>
          )}

          {(onExportSelectionPng || onCopySelectionPng || onExportSelectionSvg) && (
            <div className="px-1.5 py-1 flex items-center justify-between gap-1">
              <span className="text-[11px] text-[#64748B] pl-1">Export</span>
              <div className="flex items-center gap-1">
                {onExportSelectionPng && (
                  <button
                    type="button"
                    onClick={() => run(onExportSelectionPng)}
                    className="px-1.5 py-0.5 rounded-md text-[11px] font-medium text-[#2563EB] dark:text-[#60A5FA] hover:bg-[#2563EB]/10 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <ImageIcon className="w-3 h-3" />
                    <span>PNG</span>
                  </button>
                )}
                {onCopySelectionPng && (
                  <button
                    type="button"
                    onClick={() => run(onCopySelectionPng)}
                    className="px-1.5 py-0.5 rounded-md text-[11px] font-medium text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.06] dark:hover:bg-white/[0.1] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <ClipboardCopy className="w-3 h-3" />
                    <span>Copy</span>
                  </button>
                )}
                {onExportSelectionSvg && (
                  <button
                    type="button"
                    onClick={() => run(onExportSelectionSvg)}
                    className="px-1.5 py-0.5 rounded-md text-[11px] font-medium text-[#2563EB] dark:text-[#60A5FA] hover:bg-[#2563EB]/10 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <FileCode2 className="w-3 h-3" />
                    <span>SVG</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {onCopySelectionMermaid && (
            <button type="button" onClick={() => run(onCopySelectionMermaid)} className={itemCls}>
              <span className="inline-flex items-center gap-2">
                <GitBranch className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Copy selection as Mermaid</span>
              </span>
            </button>
          )}

          {onSendSelectionToChat && (
            <>
              <div className="my-1 border-t border-black/[0.06] dark:border-white/[0.08]" />
              <button
                type="button"
                onClick={() => run(() => onSendSelectionToChat('expand'))}
                className={itemCls}
              >
                <span className="inline-flex items-center gap-2">
                  <Sparkles className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
                  <span>Expand branch with Lumina</span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => run(() => onSendSelectionToChat('analyze'))}
                className={itemCls}
              >
                <span className="inline-flex items-center gap-2">
                  <MessageSquareShare className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                  <span>Critique selection</span>
                </span>
              </button>
            </>
          )}

          <div className="my-1 border-t border-black/[0.06] dark:border-white/[0.08]" />

          {menu.canGroup && (
            <button type="button" onClick={() => run(onGroup)} className={itemCls}>
              <span className="inline-flex items-center gap-2">
                <Group className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
                <span>Group</span>
              </span>
              <kbd className="text-[10px] font-mono text-[#64748B]">Ctrl+G</kbd>
            </button>
          )}

          {menu.canUngroup && (
            <button type="button" onClick={() => run(onUngroup)} className={itemCls}>
              <span className="inline-flex items-center gap-2">
                <Ungroup className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
                <span>Ungroup</span>
              </span>
              <kbd className="text-[10px] font-mono text-[#64748B]">Ctrl+⇧+G</kbd>
            </button>
          )}

          {menu.canEnterGroup && (
            <button type="button" onClick={() => run(onEnterGroup)} className={itemCls}>
              <span className="inline-flex items-center gap-2">
                <FolderInput className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
                <span>Edit inside group</span>
              </span>
              <kbd className="text-[10px] font-mono text-[#64748B]">2×Click</kbd>
            </button>
          )}

          {menu.isInGroup && (
            <button type="button" onClick={() => run(onExitGroup)} className={itemCls}>
              <span className="inline-flex items-center gap-2">
                <FolderOutput className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
                <span>Exit group</span>
              </span>
              <kbd className="text-[10px] font-mono text-[#64748B]">Esc</kbd>
            </button>
          )}

          <div className="my-1 border-t border-black/[0.06] dark:border-white/[0.08]" />

          <button type="button" onClick={() => run(() => onReorder('front'))} className={itemCls}>
            <span className="inline-flex items-center gap-2">
              <ArrowUpToLine className="w-3.5 h-3.5 text-[#64748B]" />
              <span>Bring to front</span>
            </span>
            <kbd className="text-[10px] font-mono text-[#64748B]">Ctrl+]</kbd>
          </button>

          <button type="button" onClick={() => run(() => onReorder('back'))} className={itemCls}>
            <span className="inline-flex items-center gap-2">
              <ArrowDownToLine className="w-3.5 h-3.5 text-[#64748B]" />
              <span>Send to back</span>
            </span>
            <kbd className="text-[10px] font-mono text-[#64748B]">Ctrl+[</kbd>
          </button>

          {menu.canResetLayout && (
            <>
              <div className="my-1 border-t border-black/[0.06] dark:border-white/[0.08]" />
              <button
                type="button"
                onClick={() => run(onResetLayout)}
                className={`${itemCls} text-[#2563EB] dark:text-[#60A5FA] font-medium`}
              >
                <span className="inline-flex items-center gap-2">
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset align &amp; tidy</span>
                </span>
              </button>
            </>
          )}

          <div className="my-1 border-t border-black/[0.06] dark:border-white/[0.08]" />

          <button type="button" onClick={() => run(onToggleLock)} className={itemCls}>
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

          <button type="button" onClick={() => run(onHideSelection)} className={itemCls}>
            <span className="inline-flex items-center gap-2">
              <EyeOff className="w-3.5 h-3.5 text-[#64748B]" />
              <span>Hide in layers</span>
            </span>
          </button>

          <button
            type="button"
            disabled={menu.anyLocked}
            onClick={() => run(onDelete)}
            className={`${itemCls} text-rose-600 dark:text-rose-400 hover:bg-rose-500/12`}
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
          <button type="button" onClick={() => run(onSelectAll)} className={itemCls}>
            <span className="inline-flex items-center gap-2">
              <Scan className="w-3.5 h-3.5 text-[#64748B]" />
              <span>Select all</span>
            </span>
            <kbd className="text-[10px] font-mono text-[#64748B]">Ctrl+A</kbd>
          </button>
          <button type="button" onClick={() => run(onZoomToFit)} className={itemCls}>
            <span className="inline-flex items-center gap-2">
              <Maximize2 className="w-3.5 h-3.5 text-[#64748B]" />
              <span>Zoom to fit</span>
            </span>
            <kbd className="text-[10px] font-mono text-[#64748B]">Shift+1</kbd>
          </button>
          <button type="button" onClick={() => run(onToggleLayers)} className={itemCls}>
            <span className="inline-flex items-center gap-2">
              <Layers className="w-3.5 h-3.5 text-[#64748B]" />
              <span>Toggle layers panel</span>
            </span>
            <kbd className="text-[10px] font-mono text-[#64748B]">Ctrl+⇧+O</kbd>
          </button>
          {onToggleLibrary && (
            <button type="button" onClick={() => run(onToggleLibrary)} className={itemCls}>
              <span className="inline-flex items-center gap-2">
                <Boxes className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                <span>Icons &amp; stamps library</span>
              </span>
              <kbd className="text-[10px] font-mono text-[#64748B]">⇧+L</kbd>
            </button>
          )}
          {onStartPresent && (
            <button type="button" onClick={() => run(onStartPresent)} className={itemCls}>
              <span className="inline-flex items-center gap-2">
                <Play className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                <span>Present frames</span>
              </span>
              <kbd className="text-[10px] font-mono text-[#64748B]">⇧+P</kbd>
            </button>
          )}
          {onOpenCommandPalette && (
            <button type="button" onClick={() => run(onOpenCommandPalette)} className={itemCls}>
              <span className="inline-flex items-center gap-2">
                <Search className="w-3.5 h-3.5 text-[#64748B]" />
                <span>Command palette</span>
              </span>
              <kbd className="text-[10px] font-mono text-[#64748B]">/</kbd>
            </button>
          )}
          {onToggleZenMode && (
            <button type="button" onClick={() => run(onToggleZenMode)} className={itemCls}>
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
              <div className="my-1 border-t border-black/[0.06] dark:border-white/[0.08]" />
              <button
                type="button"
                onClick={() => run(onResetLayout)}
                className={`${itemCls} text-[#2563EB] dark:text-[#60A5FA] font-medium`}
              >
                <span className="inline-flex items-center gap-2">
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset align &amp; tidy</span>
                </span>
              </button>
            </>
          )}
        </>
      )}
    </div>,
    document.body
  );
}
