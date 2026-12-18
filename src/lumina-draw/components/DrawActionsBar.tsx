import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import {
  BookOpen,
  Box,
  Boxes,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCopy,
  Code2,
  CopyPlus,
  Download,
  Edit3,
  FileCode2,
  FileJson,
  FileUp,
  FolderOpen,
  GitBranch,
  Grid,
  HelpCircle,
  History,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  Magnet,
  Map as MapIcon,
  Maximize2,
  Menu,
  MessageSquareShare,
  Minimize2,
  Minus,
  Monitor,
  MoreHorizontal,
  Palette,
  Play,
  Plus,
  Presentation,
  Redo2,
  Scan,
  SlidersHorizontal,
  Sparkles,
  Terminal,
  Trash2,
  Undo2,
  Workflow,
} from 'lucide-react';
import { useShortcuts } from '../../contexts/ShortcutsContext';
import { STARTER_TEMPLATES, type DiagramTemplate } from '../templates/starterDiagrams';
import type { AskLuminaMode, DrawBoard, GridStyleMode } from '../types/draw';
import type { VaultFileEntry, VaultSaveStatus, VaultTreePayload } from '../../types/vault';
import { DrawVaultDropdown } from './DrawVaultDropdown';

interface HeaderPortalPopoverProps {
  open: boolean;
  anchorRef: RefObject<HTMLElement | null>;
  align?: 'left' | 'right';
  width?: number;
  onClose: () => void;
  children: ReactNode;
}

function HeaderPortalPopover({
  open,
  anchorRef,
  align = 'left',
  width = 256,
  onClose,
  children,
}: HeaderPortalPopoverProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [style, setStyle] = useState<React.CSSProperties>({});

  const syncPosition = useCallback(() => {
    const rect = anchorRef.current?.getBoundingClientRect();
    if (!rect) return;
    const clampedW = Math.min(width, Math.max(210, window.innerWidth - 16));
    const preferredLeft = align === 'right' ? rect.right - clampedW : rect.left;
    const left = Math.max(8, Math.min(Math.round(preferredLeft), window.innerWidth - clampedW - 8));
    const maxHeight = Math.max(200, window.innerHeight - rect.bottom - 16);
    setStyle({
      position: 'fixed',
      top: Math.round(rect.bottom + 6),
      left,
      width: clampedW,
      maxHeight,
      zIndex: 9999,
    });
  }, [align, anchorRef, width]);

  useLayoutEffect(() => {
    if (!open) return;
    syncPosition();
    window.addEventListener('resize', syncPosition);
    window.addEventListener('scroll', syncPosition, true);
    return () => {
      window.removeEventListener('resize', syncPosition);
      window.removeEventListener('scroll', syncPosition, true);
    };
  }, [open, syncPosition]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (anchorRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, anchorRef, onClose]);

  if (!open) return null;

  return createPortal(
    <div
      ref={menuRef}
      data-placement="bottom"
      style={style}
      onPointerDown={(e) => e.stopPropagation()}
      className="lumina-select-menu lumina-popover rounded-[13px] p-1 space-y-0.5 overflow-y-auto island-scroll select-none"
    >
      {children}
    </div>,
    document.body
  );
}

interface DrawStudioHeaderProps {
  boards: DrawBoard[];
  activeBoard: DrawBoard;
  containerWidth: number;
  gridEnabled: boolean;
  gridStyle: GridStyleMode;
  snapToGrid: boolean;
  elementCount: number;
  selectedCount?: number;
  frameCount?: number;
  activeStrokeColor: string;
  showStyleToggle: boolean;
  propertiesOpen: boolean;
  libraryOpen?: boolean;
  themesOpen?: boolean;
  historyOpen?: boolean;
  zenMode?: boolean;
  onToggleProperties: () => void;
  onToggleLibrary?: () => void;
  onToggleThemes?: () => void;
  onToggleHistory?: () => void;
  onOpenBoardHub?: () => void;
  onStartPresent?: () => void;
  activeProjectName?: string | null;
  activeProjectCount?: number;
  onDisplayActiveProject?: () => void;
  onAddDisplayFrame?: (preset: '16:9' | '4:3' | 'board') => void;
  onToggleZenMode?: () => void;
  onOpenCommandPalette?: () => void;
  onSelectBoard: (id: string) => void;
  onCreateBoard: () => void;
  onRenameBoard: (id: string, name: string) => void;
  onDuplicateBoard: (id: string) => void;
  onDeleteBoard: (id: string) => void;
  onCycleGridMode: () => void;
  onToggleSnap: () => void;
  onOpenFile: () => void;
  onImportExcalidraw: () => void;
  onSaveJson: () => void;
  onExportExcalidraw: () => void;
  onExportPng: () => void;
  onCopyPng: () => void;
  onExportSvg: () => void;
  onCopyMermaid?: () => void;
  onExportSelectionPng?: () => void;
  onCopySelectionPng?: () => void;
  onExportSelectionSvg?: () => void;
  onCopySelectionMermaid?: () => void;
  exportWithBackground?: boolean;
  onToggleExportBackground?: () => void;
  onOpenImportModal: (tab: 'mermaid' | 'papers') => void;
  onOpen3DStudio?: () => void;
  onAutoLayoutBoard: (dir: 'LR' | 'TB') => void;
  canResetLayout?: boolean;
  onResetLayout?: () => void;
  onSendToChat?: (mode: AskLuminaMode) => void;
  onInsertTemplate: (tpl: DiagramTemplate) => void;
  onRequestClear: () => void;
  // Local Drawing Vault integration
  vaultTree?: VaultTreePayload | null;
  activeVaultFile?: VaultFileEntry | null;
  vaultSaveStatus?: VaultSaveStatus;
  onOpenVaultFile?: (target: { relativePath?: string; absPath?: string }) => void;
  onSaveToVault?: () => void;
  onCreateVaultDrawing?: () => void;
  onCreateVaultFolder?: (folderPath: string) => void;
  onRenameActiveVaultFile?: (newName: string) => void;
  onRequestMoveVaultFile?: (file: VaultFileEntry) => void;
  onSwitchVaultRoot?: (vaultPath: string) => void;
  onOpenChangeVaultDir?: () => void;
}

type OpenPopover = null | 'menu' | 'boards' | 'display' | 'export' | 'ask' | 'more';

export const DrawStudioHeader = memo(function DrawStudioHeader({
  boards,
  activeBoard,
  containerWidth,
  gridEnabled,
  gridStyle,
  snapToGrid,
  elementCount,
  selectedCount = 0,
  frameCount = 0,
  activeStrokeColor,
  showStyleToggle,
  propertiesOpen,
  libraryOpen = false,
  themesOpen = false,
  historyOpen = false,
  zenMode = false,
  onToggleProperties,
  onToggleLibrary,
  onToggleThemes,
  onToggleHistory,
  onOpenBoardHub,
  onStartPresent,
  activeProjectName,
  activeProjectCount = 0,
  onDisplayActiveProject,
  onAddDisplayFrame,
  onToggleZenMode,
  onOpenCommandPalette,
  onSelectBoard,
  onCreateBoard,
  onRenameBoard,
  onDuplicateBoard,
  onDeleteBoard,
  onCycleGridMode,
  onToggleSnap,
  onOpenFile,
  onImportExcalidraw,
  onSaveJson,
  onExportExcalidraw,
  onExportPng,
  onCopyPng,
  onExportSvg,
  onCopyMermaid,
  onExportSelectionPng,
  onCopySelectionPng,
  onExportSelectionSvg,
  onCopySelectionMermaid,
  exportWithBackground = true,
  onToggleExportBackground,
  onOpenImportModal,
  onOpen3DStudio,
  onAutoLayoutBoard,
  canResetLayout = false,
  onResetLayout,
  onSendToChat,
  onInsertTemplate,
  onRequestClear,
  vaultTree,
  activeVaultFile,
  vaultSaveStatus = 'unsaved',
  onOpenVaultFile,
  onSaveToVault,
  onCreateVaultDrawing,
  onCreateVaultFolder,
  onRenameActiveVaultFile,
  onRequestMoveVaultFile,
  onSwitchVaultRoot,
  onOpenChangeVaultDir,
}: DrawStudioHeaderProps) {
  const { getShortcutLabel, getShortcutTokens } = useShortcuts();
  const zenShortcutLabel = getShortcutLabel('toggleZenMode');
  const zenShortcutBadge = getShortcutTokens('toggleZenMode').join('+');

  const [openPopover, setOpenPopover] = useState<OpenPopover>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [inlineHeaderRename, setInlineHeaderRename] = useState(false);
  const [renameDraft, setRenameDraft] = useState('');

  const menuBtnRef = useRef<HTMLButtonElement>(null);
  const boardsBtnRef = useRef<HTMLButtonElement>(null);
  const displayAnchorRef = useRef<HTMLDivElement>(null);
  const exportBtnRef = useRef<HTMLButtonElement>(null);
  const askAnchorRef = useRef<HTMLDivElement>(null);
  const moreBtnRef = useRef<HTMLButtonElement>(null);

  const closeAll = useCallback(() => {
    setOpenPopover(null);
    setRenamingId(null);
  }, []);

  const togglePopover = useCallback((next: Exclude<OpenPopover, null>) => {
    setOpenPopover((prev) => (prev === next ? null : next));
  }, []);

  // Responsive layout breakpoints based on actual workspace container width
  const isSmall = containerWidth > 0 && containerWidth < 560;
  const isMedium = containerWidth >= 560 && containerWidth < 860;
  const isCompactLabels = containerWidth > 0 && containerWidth < 740;

  const menuItemCls =
    'w-full px-2.5 py-1.5 rounded-[8px] flex items-center gap-2 text-xs text-[#181B20] dark:text-[#ECEFF4] hover:bg-black/[0.045] dark:hover:bg-white/[0.065] cursor-pointer text-left transition-colors';

  const headerBtnCls =
    'h-[30px] px-2.5 rounded-[8px] border border-black/[0.08] dark:border-white/[0.09] bg-white dark:bg-[#1B1F2A] hover:border-black/[0.15] dark:hover:border-white/[0.16] text-xs font-medium text-[#181B20] dark:text-[#ECEFF4] shadow-[0_1px_2px_rgba(15,23,42,0.035),inset_0_1px_0_rgba(255,255,255,0.65)] dark:shadow-[0_1px_2px_rgba(0,0,0,0.28),inset_0_1px_0_rgba(255,255,255,0.04)] inline-flex items-center gap-1.5 cursor-pointer transition-all duration-150 active:scale-[0.97] whitespace-nowrap shrink-0';

  const iconOnlyBtnCls =
    'h-[30px] w-[30px] rounded-[8px] border border-black/[0.08] dark:border-white/[0.09] bg-white dark:bg-[#1B1F2A] hover:border-black/[0.15] dark:hover:border-white/[0.16] text-[#475569] dark:text-[#CBD5E1] hover:text-[#181B20] dark:hover:text-[#ECEFF4] shadow-[0_1px_2px_rgba(15,23,42,0.035),inset_0_1px_0_rgba(255,255,255,0.65)] dark:shadow-[0_1px_2px_rgba(0,0,0,0.28),inset_0_1px_0_rgba(255,255,255,0.04)] inline-flex items-center justify-center cursor-pointer transition-all duration-150 active:scale-[0.95] shrink-0';

  const gridLabel = !gridEnabled ? 'Clean' : gridStyle === 'dots' ? 'Dots' : 'Lines';

  const hasVaultDropdown = Boolean(
    onOpenVaultFile &&
      onSaveToVault &&
      onCreateVaultDrawing &&
      onCreateVaultFolder &&
      onRenameActiveVaultFile &&
      onRequestMoveVaultFile &&
      onSwitchVaultRoot &&
      onOpenChangeVaultDir
  );

  const canDisplay = Boolean(onStartPresent || onDisplayActiveProject);
  const displayDisabled = elementCount === 0 && activeProjectCount === 0;

  const triggerPrimaryDisplay = () => {
    closeAll();
    if (activeProjectName && activeProjectCount > 1 && onDisplayActiveProject) {
      onDisplayActiveProject();
    } else {
      onStartPresent?.();
    }
  };

  return (
    <header className="relative z-30 shrink-0 h-11 px-2.5 sm:px-3 flex items-center justify-between gap-2 border-b border-black/[0.055] dark:border-white/[0.065] bg-[#F9FAFC]/90 dark:bg-[#151821]/92 backdrop-blur-md select-none">
      {/* Left: Canvas Menu + (Board on >=560px) + Flexible Vault/Board Switcher */}
      <div className="flex items-center gap-1.5 min-w-0 flex-1">
        <button
          ref={menuBtnRef}
          type="button"
          onClick={() => togglePopover('menu')}
          data-lumina-tooltip="Canvas menu (import, Mermaid, surface, templates)"
          aria-label="Canvas menu"
          aria-expanded={openPopover === 'menu'}
          className={`${iconOnlyBtnCls} ${
            openPopover === 'menu'
              ? 'border-[#2563EB]/60 dark:border-[#60A5FA]/60 text-[#2563EB] dark:text-[#60A5FA]'
              : ''
          }`}
        >
          <Menu className="w-3.5 h-3.5" />
        </button>

        <HeaderPortalPopover
          open={openPopover === 'menu'}
          anchorRef={menuBtnRef}
          align="left"
          width={260}
          onClose={closeAll}
        >
          <button
            type="button"
            onClick={() => {
              closeAll();
              onOpenFile();
            }}
            className={menuItemCls}
          >
            <FolderOpen className="w-3.5 h-3.5 text-[#64748B]" />
            <span>Open (.json / .excalidraw)</span>
          </button>
          <button
            type="button"
            onClick={() => {
              closeAll();
              onImportExcalidraw();
            }}
            className={menuItemCls}
          >
            <FileUp className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
            <span>Import from Excalidraw</span>
          </button>
          <button
            type="button"
            onClick={() => {
              closeAll();
              onOpenImportModal('mermaid');
            }}
            className={menuItemCls}
          >
            <GitBranch className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
            <span>Build from Mermaid / arXiv</span>
          </button>
          {onOpen3DStudio && (
            <button
              type="button"
              onClick={() => {
                closeAll();
                onOpen3DStudio();
              }}
              className={menuItemCls}
            >
              <Box className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
              <span>3D Logo &amp; Text Studio</span>
            </button>
          )}
          <div className="my-1 border-t border-black/[0.06] dark:border-white/[0.07]" />
          <button type="button" onClick={onCycleGridMode} className={menuItemCls}>
            <Grid className="w-3.5 h-3.5 text-[#64748B]" />
            <span className="flex-1">Canvas surface</span>
            <span className="text-[11px] font-mono tabular-nums text-[#2563EB] dark:text-[#60A5FA]">
              {gridLabel}
            </span>
          </button>
          <button type="button" onClick={onToggleSnap} className={menuItemCls}>
            <Magnet className="w-3.5 h-3.5 text-[#64748B]" />
            <span className="flex-1">Snap to grid</span>
            <span className="text-[11px] font-mono tabular-nums text-[#64748B]">
              {snapToGrid ? 'On' : 'Off'}
            </span>
          </button>
          <button
            type="button"
            disabled={elementCount < 2}
            onClick={() => {
              closeAll();
              onAutoLayoutBoard('LR');
            }}
            className={`${menuItemCls} disabled:opacity-40 disabled:cursor-not-allowed`}
          >
            <Workflow className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
            <span>Auto-tidy board layout</span>
          </button>
          {canResetLayout && onResetLayout && (
            <button
              type="button"
              onClick={() => {
                closeAll();
                onResetLayout();
              }}
              className={`${menuItemCls} text-amber-700 dark:text-amber-300 font-medium`}
            >
              <Undo2 className="w-3.5 h-3.5" />
              <span>Reset align &amp; tidy</span>
            </button>
          )}
          {onToggleZenMode && (
            <button
              type="button"
              onClick={() => {
                closeAll();
                onToggleZenMode();
              }}
              className={menuItemCls}
            >
              {zenMode ? (
                <Minimize2 className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5 text-[#64748B]" />
              )}
              <span className="flex-1">{zenMode ? 'Exit Zen Mode' : 'Zen Mode'}</span>
              {zenShortcutBadge && (
                <kbd className="text-[10px] font-mono text-[#8E95A5]">{zenShortcutBadge}</kbd>
              )}
            </button>
          )}
          <div className="my-1 border-t border-black/[0.06] dark:border-white/[0.07]" />
          <div className="px-2.5 pt-1 pb-0.5 text-[10px] font-medium text-[#64748B] dark:text-[#94A3B8]">
            Templates
          </div>
          {STARTER_TEMPLATES.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              onClick={() => {
                closeAll();
                onInsertTemplate(tpl);
              }}
              className={menuItemCls}
            >
              <Layers className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
              <span className="truncate">{tpl.label}</span>
            </button>
          ))}
          <div className="my-1 border-t border-black/[0.06] dark:border-white/[0.07]" />
          <button
            type="button"
            disabled={elementCount === 0}
            onClick={() => {
              closeAll();
              onRequestClear();
            }}
            className={`${menuItemCls} text-rose-600 dark:text-rose-400 disabled:opacity-40 disabled:cursor-not-allowed`}
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear canvas</span>
          </button>
        </HeaderPortalPopover>

        {!isSmall && onOpenBoardHub && (
          <button
            type="button"
            onClick={() => {
              closeAll();
              onOpenBoardHub();
            }}
            data-lumina-tooltip="Project Board — group drawings under projects & display them"
            aria-label="Open Project Board"
            className={isCompactLabels ? iconOnlyBtnCls : headerBtnCls}
          >
            <LayoutGrid className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
            {!isCompactLabels && <span>Board</span>}
          </button>
        )}

        {/* Vault / Project Switcher */}
        {hasVaultDropdown ? (
          <DrawVaultDropdown
            vaultTree={vaultTree ?? null}
            activeFile={activeVaultFile ?? null}
            fallbackTitle={activeBoard.name}
            saveStatus={vaultSaveStatus}
            compact={isSmall || isMedium}
            onOpenFile={onOpenVaultFile!}
            onSaveNow={onSaveToVault!}
            onCreateNewDrawing={onCreateVaultDrawing!}
            onCreateFolder={onCreateVaultFolder!}
            onRenameActiveFile={onRenameActiveVaultFile!}
            onRequestMoveFile={onRequestMoveVaultFile!}
            onSwitchVaultRoot={onSwitchVaultRoot!}
            onOpenChangeVaultDir={onOpenChangeVaultDir!}
            onImportExcalidraw={onImportExcalidraw}
          />
        ) : (
          <div className="relative min-w-0 flex-1 max-w-[220px]">
            {inlineHeaderRename ? (
              <form
                className="flex items-center gap-1 h-[30px] px-2 rounded-[8px] border border-[#2563EB] bg-white dark:bg-[#10131a]"
                onSubmit={(e) => {
                  e.preventDefault();
                  onRenameBoard(activeBoard.id, renameDraft);
                  setInlineHeaderRename(false);
                }}
              >
                <input
                  autoFocus
                  value={renameDraft}
                  onChange={(e) => setRenameDraft(e.target.value)}
                  onBlur={() => {
                    onRenameBoard(activeBoard.id, renameDraft);
                    setInlineHeaderRename(false);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      e.preventDefault();
                      setInlineHeaderRename(false);
                    }
                  }}
                  className="flex-1 min-w-0 bg-transparent text-xs font-medium text-[#181B20] dark:text-[#ECEFF4] outline-none"
                />
                <button type="submit" aria-label="Save board name" className="p-0.5 text-emerald-600 cursor-pointer">
                  <Check className="w-3.5 h-3.5" />
                </button>
              </form>
            ) : (
              <button
                ref={boardsBtnRef}
                type="button"
                onClick={() => togglePopover('boards')}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  closeAll();
                  setRenameDraft(activeBoard.name);
                  setInlineHeaderRename(true);
                }}
                data-lumina-tooltip="Click to switch boards · Double-click to rename"
                aria-label="Switch board"
                aria-expanded={openPopover === 'boards'}
                className="h-[30px] w-full px-2.5 rounded-[8px] border border-black/[0.08] dark:border-white/[0.09] bg-white dark:bg-[#1B1F2A] hover:border-black/[0.15] dark:hover:border-white/[0.16] shadow-[0_1px_2px_rgba(15,23,42,0.035),inset_0_1px_0_rgba(255,255,255,0.65)] dark:shadow-[0_1px_2px_rgba(0,0,0,0.28),inset_0_1px_0_rgba(255,255,255,0.04)] flex items-center gap-1.5 text-xs font-medium text-[#181B20] dark:text-[#ECEFF4] cursor-pointer transition-all duration-150"
              >
                <span className="truncate flex-1 text-left">{activeBoard.name}</span>
                <ChevronDown className="w-3.5 h-3.5 shrink-0 text-[#64748B]" />
              </button>
            )}

            <HeaderPortalPopover
              open={openPopover === 'boards'}
              anchorRef={boardsBtnRef}
              align="left"
              width={260}
              onClose={closeAll}
            >
              <div className="px-2 py-1 flex items-center justify-between">
                <span className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8]">
                  Boards ({boards.length})
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onCreateBoard();
                    closeAll();
                  }}
                  className="px-2 py-0.5 rounded-md bg-[#2563EB]/12 text-[#2563EB] dark:text-[#60A5FA] text-[11px] font-medium hover:bg-[#2563EB]/20 inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>New</span>
                </button>
              </div>
              <div className="max-h-56 overflow-y-auto space-y-0.5">
                {boards.map((b) => {
                  const isCurrent = b.id === activeBoard.id;
                  return (
                    <div
                      key={b.id}
                      className={`group rounded-lg px-2 py-1.5 flex items-center gap-1.5 text-xs ${
                        isCurrent
                          ? 'bg-[#2563EB]/10 text-[#2563EB] dark:text-[#60A5FA]'
                          : 'text-[#181B20] dark:text-[#ECEFF4] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                      }`}
                    >
                      {renamingId === b.id ? (
                        <form
                          className="flex-1 flex items-center gap-1"
                          onSubmit={(e) => {
                            e.preventDefault();
                            onRenameBoard(b.id, renameDraft);
                            setRenamingId(null);
                          }}
                        >
                          <input
                            autoFocus
                            value={renameDraft}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            onBlur={() => {
                              onRenameBoard(b.id, renameDraft);
                              setRenamingId(null);
                            }}
                            className="flex-1 min-w-0 px-1.5 py-0.5 rounded border border-[#2563EB]/50 bg-white dark:bg-[#10131a] text-xs outline-none"
                          />
                          <button type="submit" className="p-0.5 text-emerald-600 cursor-pointer">
                            <Check className="w-3.5 h-3.5" />
                          </button>
                        </form>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              onSelectBoard(b.id);
                              closeAll();
                            }}
                            className="flex-1 min-w-0 text-left truncate cursor-pointer font-medium"
                          >
                            {b.name}
                          </button>
                          <span className="text-[10px] font-mono tabular-nums text-[#64748B] shrink-0">
                            {b.elements.length}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingId(b.id);
                              setRenameDraft(b.name);
                            }}
                            title="Rename board"
                            className="p-1 rounded opacity-0 group-hover:opacity-100 hover:bg-black/[0.06] dark:hover:bg-white/[0.1] text-[#64748B] cursor-pointer"
                          >
                            <Edit3 className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDuplicateBoard(b.id)}
                            title="Duplicate board"
                            className="p-1 rounded opacity-0 group-hover:opacity-100 hover:bg-black/[0.06] dark:hover:bg-white/[0.1] text-[#64748B] cursor-pointer"
                          >
                            <CopyPlus className="w-3 h-3" />
                          </button>
                          {boards.length > 1 && (
                            <button
                              type="button"
                              onClick={() => onDeleteBoard(b.id)}
                              title="Delete board"
                              className="p-1 rounded opacity-0 group-hover:opacity-100 hover:bg-rose-500/15 text-rose-500 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </HeaderPortalPopover>
          </div>
        )}
      </div>

      {/* Right: Responsive Action Group */}
      <div className="flex items-center gap-1.5 shrink-0">
        {!isSmall && onOpen3DStudio && (
          <button
            type="button"
            onClick={() => {
              closeAll();
              onOpen3DStudio();
            }}
            data-lumina-tooltip="3D Logo & Text Studio — extrude text, emblems, SVG & canvas drawings into 3D"
            aria-label="Open 3D Logo and Text Studio"
            className={isCompactLabels ? iconOnlyBtnCls : headerBtnCls}
          >
            <Box className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
            {!isCompactLabels && <span>3D Studio</span>}
          </button>
        )}

        {!isSmall && showStyleToggle && (
          <button
            type="button"
            onClick={onToggleProperties}
            data-lumina-tooltip={propertiesOpen ? 'Hide style inspector (I)' : 'Show style inspector (I)'}
            aria-label="Toggle style inspector"
            aria-expanded={propertiesOpen}
            className={`${headerBtnCls} px-2 ${
              propertiesOpen ? 'border-[#2563EB]/45 bg-[#2563EB]/10 text-[#2563EB] dark:text-[#60A5FA]' : ''
            }`}
          >
            <span
              className="w-2.5 h-2.5 rounded-sm border border-black/20 dark:border-white/25 shrink-0"
              style={{ backgroundColor: activeStrokeColor }}
            />
            <SlidersHorizontal className="w-3.5 h-3.5" />
          </button>
        )}

        {!isSmall && !isMedium && onToggleLibrary && (
          <button
            type="button"
            onClick={onToggleLibrary}
            data-lumina-tooltip={libraryOpen ? 'Hide icons & stamps library (Shift+L)' : 'Architecture icons & reusable stamps (Shift+L)'}
            aria-label="Toggle icons and stamps library"
            aria-pressed={libraryOpen}
            className={`${iconOnlyBtnCls} ${
              libraryOpen ? 'border-[#2563EB]/55 bg-[#2563EB]/10 text-[#2563EB] dark:text-[#60A5FA]' : ''
            }`}
          >
            <Boxes className="w-3.5 h-3.5" />
          </button>
        )}

        {!isSmall && !isMedium && onToggleThemes && (
          <button
            type="button"
            onClick={onToggleThemes}
            data-lumina-tooltip={themesOpen ? 'Hide themes & style presets' : 'One-click diagram themes & style presets'}
            aria-label="Toggle diagram themes and presets"
            aria-pressed={themesOpen}
            className={`${iconOnlyBtnCls} ${
              themesOpen ? 'border-[#2563EB]/55 bg-[#2563EB]/10 text-[#2563EB] dark:text-[#60A5FA]' : ''
            }`}
          >
            <Palette className="w-3.5 h-3.5" />
          </button>
        )}

        {!isSmall && !isMedium && onToggleHistory && (
          <button
            type="button"
            onClick={onToggleHistory}
            data-lumina-tooltip={historyOpen ? 'Hide version history' : 'Canvas version history & checkpoints'}
            aria-label="Toggle canvas version history"
            aria-pressed={historyOpen}
            className={`${iconOnlyBtnCls} ${
              historyOpen ? 'border-[#2563EB]/55 bg-[#2563EB]/10 text-[#2563EB] dark:text-[#60A5FA]' : ''
            }`}
          >
            <History className="w-3.5 h-3.5" />
          </button>
        )}

        {/* Display Split Button (collapses to compact icon on small screens) */}
        {canDisplay && (
          <div ref={displayAnchorRef} className="relative flex items-center shrink-0">
            {isSmall ? (
              <button
                type="button"
                disabled={displayDisabled}
                onClick={() => togglePopover('display')}
                data-lumina-tooltip="Display / Slideshow options"
                aria-label="Display options"
                aria-expanded={openPopover === 'display'}
                className={`${iconOnlyBtnCls} disabled:opacity-40 disabled:cursor-not-allowed ${
                  openPopover === 'display' ? 'border-[#2563EB]/60 text-[#2563EB] dark:text-[#60A5FA]' : ''
                }`}
              >
                <Play className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={displayDisabled}
                  onClick={triggerPrimaryDisplay}
                  data-lumina-tooltip={
                    activeProjectName && activeProjectCount > 1
                      ? `Display "${activeProjectName}" (${activeProjectCount} drawings)`
                      : frameCount > 0
                        ? `Display ${frameCount} slide${frameCount === 1 ? '' : 's'} (Shift+P)`
                        : 'Display board fullscreen (Shift+P)'
                  }
                  aria-label="Display"
                  className="h-[30px] pl-2.5 pr-2 rounded-l-[8px] border border-black/[0.08] dark:border-white/[0.09] bg-white dark:bg-[#1B1F2A] hover:border-black/[0.15] dark:hover:border-white/[0.16] shadow-[0_1px_2px_rgba(15,23,42,0.035),inset_0_1px_0_rgba(255,255,255,0.65)] dark:shadow-[0_1px_2px_rgba(0,0,0,0.28),inset_0_1px_0_rgba(255,255,255,0.04)] text-xs font-medium text-[#181B20] dark:text-[#ECEFF4] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap transition-all duration-150"
                >
                  <Play className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                  {!isCompactLabels && <span>Display</span>}
                </button>
                <button
                  type="button"
                  onClick={() => togglePopover('display')}
                  data-lumina-tooltip="Display options"
                  aria-label="Display options"
                  aria-expanded={openPopover === 'display'}
                  className="h-[30px] px-1.5 rounded-r-[8px] border-y border-r border-black/[0.08] dark:border-white/[0.09] bg-white dark:bg-[#1B1F2A] hover:border-black/[0.15] dark:hover:border-white/[0.16] shadow-[0_1px_2px_rgba(15,23,42,0.035),inset_0_1px_0_rgba(255,255,255,0.65)] dark:shadow-[0_1px_2px_rgba(0,0,0,0.28),inset_0_1px_0_rgba(255,255,255,0.04)] text-[#64748B] dark:text-[#94A3B8] hover:text-[#181B20] dark:hover:text-[#ECEFF4] inline-flex items-center justify-center cursor-pointer transition-all duration-150"
                >
                  <ChevronDown
                    className={`w-3 h-3 transition-transform duration-150 ${
                      openPopover === 'display' ? 'rotate-180 text-[#2563EB] dark:text-[#60A5FA]' : ''
                    }`}
                  />
                </button>
              </>
            )}

            <HeaderPortalPopover
              open={openPopover === 'display'}
              anchorRef={displayAnchorRef}
              align="right"
              width={256}
              onClose={closeAll}
            >
              {activeProjectName && activeProjectCount > 0 && onDisplayActiveProject && (
                <button
                  type="button"
                  onClick={() => {
                    closeAll();
                    onDisplayActiveProject();
                  }}
                  className={menuItemCls}
                >
                  <Presentation className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                  <span className="flex-1 truncate">
                    Display &ldquo;{activeProjectName}&rdquo; ({activeProjectCount})
                  </span>
                </button>
              )}

              {onStartPresent && (
                <button
                  type="button"
                  disabled={elementCount === 0}
                  onClick={() => {
                    closeAll();
                    onStartPresent();
                  }}
                  className={`${menuItemCls} disabled:opacity-40 disabled:cursor-not-allowed`}
                >
                  <Play className="w-3.5 h-3.5 text-[#64748B]" />
                  <span className="flex-1">
                    {frameCount > 0
                      ? `Present ${frameCount} frame${frameCount === 1 ? '' : 's'}`
                      : 'Display this drawing'}
                  </span>
                  <kbd className="text-[10px] font-mono text-[#8E95A5]">Shift+P</kbd>
                </button>
              )}

              {onAddDisplayFrame && (
                <>
                  <div className="my-1 border-t border-black/[0.06] dark:border-white/[0.07]" />
                  <button
                    type="button"
                    onClick={() => {
                      closeAll();
                      onAddDisplayFrame('16:9');
                    }}
                    className={menuItemCls}
                  >
                    <Monitor className="w-3.5 h-3.5 text-[#64748B]" />
                    <span className="flex-1">Add 16:9 Slide Frame</span>
                  </button>
                </>
              )}

              {onOpenBoardHub && (
                <>
                  <div className="my-1 border-t border-black/[0.06] dark:border-white/[0.07]" />
                  <button
                    type="button"
                    onClick={() => {
                      closeAll();
                      onOpenBoardHub();
                    }}
                    className={menuItemCls}
                  >
                    <LayoutGrid className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                    <span>Open Project Board</span>
                  </button>
                </>
              )}
            </HeaderPortalPopover>
          </div>
        )}

        {!isSmall && !isMedium && onOpenCommandPalette && (
          <button
            type="button"
            onClick={onOpenCommandPalette}
            data-lumina-tooltip="Command Palette — tools, icons, templates, actions (/)"
            aria-label="Open canvas command palette"
            className={iconOnlyBtnCls}
          >
            <Terminal className="w-3.5 h-3.5" />
          </button>
        )}

        {!isSmall && (
          <>
            <button
              ref={exportBtnRef}
              type="button"
              onClick={() => togglePopover('export')}
              data-lumina-tooltip="Export PNG, SVG, or scene file"
              aria-label="Export options"
              aria-expanded={openPopover === 'export'}
              className={isCompactLabels ? iconOnlyBtnCls : headerBtnCls}
            >
              <Download className="w-3.5 h-3.5 text-[#64748B] dark:text-[#94A3B8]" />
              {!isCompactLabels && <span>Export</span>}
              {!isCompactLabels && (
                <ChevronDown
                  className={`w-3 h-3 text-[#64748B] transition-transform duration-150 ${
                    openPopover === 'export' ? 'rotate-180 text-[#2563EB] dark:text-[#60A5FA]' : ''
                  }`}
                />
              )}
            </button>

            <HeaderPortalPopover
              open={openPopover === 'export'}
              anchorRef={exportBtnRef}
              align="right"
              width={244}
              onClose={closeAll}
            >
              {onToggleExportBackground && (
                <>
                  <button
                    type="button"
                    onClick={onToggleExportBackground}
                    className={`${menuItemCls} justify-between`}
                  >
                    <span className="inline-flex items-center gap-2">
                      <span
                        className="w-3.5 h-3.5 rounded-[4px] border border-black/20 dark:border-white/25 inline-block shrink-0"
                        style={{
                          backgroundImage: !exportWithBackground
                            ? 'linear-gradient(45deg, #cbd5e1 25%, transparent 25%), linear-gradient(-45deg, #cbd5e1 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #cbd5e1 75%), linear-gradient(-45deg, transparent 75%, #cbd5e1 75%)'
                            : undefined,
                          backgroundSize: !exportWithBackground ? '6px 6px' : undefined,
                          backgroundPosition: !exportWithBackground
                            ? '0 0, 0 3px, 3px -3px, -3px 0'
                            : undefined,
                          backgroundColor: exportWithBackground ? '#2563EB' : '#ffffff',
                        }}
                      />
                      <span>Transparent background</span>
                    </span>
                    <span
                      className={`text-[10.5px] font-mono tabular-nums ${
                        !exportWithBackground
                          ? 'text-[#2563EB] dark:text-[#60A5FA] font-semibold'
                          : 'text-[#64748B]'
                      }`}
                    >
                      {!exportWithBackground ? 'On' : 'Off'}
                    </span>
                  </button>
                  <div className="my-1 border-t border-black/[0.06] dark:border-white/[0.07]" />
                </>
              )}
              {selectedCount > 0 &&
                (onExportSelectionPng ||
                  onCopySelectionPng ||
                  onExportSelectionSvg ||
                  onCopySelectionMermaid) && (
                <>
                  <div className="px-2.5 py-1 text-[10.5px] font-medium text-[#2563EB] dark:text-[#60A5FA]">
                    Selection ({selectedCount})
                  </div>
                  {onExportSelectionPng && (
                    <button
                      type="button"
                      onClick={() => {
                        closeAll();
                        onExportSelectionPng();
                      }}
                      className={menuItemCls}
                    >
                      <ImageIcon className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                      <span>Export selection PNG (2x)</span>
                    </button>
                  )}
                  {onCopySelectionPng && (
                    <button
                      type="button"
                      onClick={() => {
                        closeAll();
                        onCopySelectionPng();
                      }}
                      className={menuItemCls}
                    >
                      <ClipboardCopy className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                      <span>Copy selection PNG</span>
                    </button>
                  )}
                  {onExportSelectionSvg && (
                    <button
                      type="button"
                      onClick={() => {
                        closeAll();
                        onExportSelectionSvg();
                      }}
                      className={menuItemCls}
                    >
                      <FileCode2 className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                      <span>Export selection SVG</span>
                    </button>
                  )}
                  {onCopySelectionMermaid && (
                    <button
                      type="button"
                      onClick={() => {
                        closeAll();
                        onCopySelectionMermaid();
                      }}
                      className={menuItemCls}
                    >
                      <GitBranch className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>Copy selection Mermaid</span>
                    </button>
                  )}
                  <div className="my-1 border-t border-black/[0.06] dark:border-white/[0.07]" />
                  <div className="px-2.5 py-0.5 text-[10px] font-medium text-[#64748B] dark:text-[#94A3B8]">
                    Full board
                  </div>
                </>
              )}
              <button
                type="button"
                disabled={elementCount === 0}
                onClick={() => {
                  closeAll();
                  onExportPng();
                }}
                className={`${menuItemCls} disabled:opacity-40 disabled:cursor-not-allowed`}
              >
                <ImageIcon className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                <span>Export PNG (2x)</span>
              </button>
              <button
                type="button"
                disabled={elementCount === 0}
                onClick={() => {
                  closeAll();
                  onCopyPng();
                }}
                className={`${menuItemCls} disabled:opacity-40 disabled:cursor-not-allowed`}
              >
                <ClipboardCopy className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                <span>Copy PNG to clipboard</span>
              </button>
              <button
                type="button"
                disabled={elementCount === 0}
                onClick={() => {
                  closeAll();
                  onExportSvg();
                }}
                className={`${menuItemCls} disabled:opacity-40 disabled:cursor-not-allowed`}
              >
                <FileCode2 className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                <span>Export vector SVG</span>
              </button>
              {onCopyMermaid && (
                <button
                  type="button"
                  disabled={elementCount === 0}
                  onClick={() => {
                    closeAll();
                    onCopyMermaid();
                  }}
                  className={`${menuItemCls} disabled:opacity-40 disabled:cursor-not-allowed`}
                >
                  <GitBranch className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>Copy Mermaid code</span>
                </button>
              )}
              <div className="my-1 border-t border-black/[0.06] dark:border-white/[0.07]" />
              <button
                type="button"
                onClick={() => {
                  closeAll();
                  onSaveJson();
                }}
                className={menuItemCls}
              >
                <FileJson className="w-3.5 h-3.5 text-[#64748B]" />
                <span>Download .lumina.json</span>
              </button>
              <button
                type="button"
                disabled={elementCount === 0}
                onClick={() => {
                  closeAll();
                  onExportExcalidraw();
                }}
                className={`${menuItemCls} disabled:opacity-40 disabled:cursor-not-allowed`}
              >
                <FileJson className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
                <span>Export .excalidraw</span>
              </button>
            </HeaderPortalPopover>
          </>
        )}

        {!isSmall && !isMedium && onToggleZenMode && (
          <button
            type="button"
            onClick={onToggleZenMode}
            data-lumina-tooltip={zenMode ? 'Exit Zen Mode' : 'Zen Mode — distraction-free canvas'}
            data-tooltip-shortcut={zenShortcutLabel}
            aria-label="Toggle Zen Mode"
            aria-pressed={zenMode}
            className={iconOnlyBtnCls}
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        )}

        {!isSmall && onSendToChat && (
          <div ref={askAnchorRef} className="relative flex items-center shrink-0">
            <button
              type="button"
              disabled={elementCount === 0}
              onClick={() => onSendToChat('analyze')}
              data-lumina-tooltip={
                selectedCount > 0
                  ? `Send ${selectedCount} selected element${selectedCount === 1 ? '' : 's'} to Lumina Chat`
                  : 'Send this diagram to Lumina Chat'
              }
              className="h-[30px] pl-2.5 pr-2 rounded-l-[8px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white shadow-[0_1px_2px_rgba(37,99,235,0.28),inset_0_1px_0_rgba(255,255,255,0.18)] inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap transition-all duration-150 active:scale-[0.98]"
            >
              <MessageSquareShare className="w-3.5 h-3.5" />
              {!isCompactLabels && (
                <span>{selectedCount > 0 ? `Ask (${selectedCount})` : 'Ask'}</span>
              )}
            </button>
            <button
              type="button"
              disabled={elementCount === 0}
              onClick={() => togglePopover('ask')}
              aria-label="More Ask Lumina actions"
              aria-expanded={openPopover === 'ask'}
              className="h-[30px] px-1.5 rounded-r-[8px] border-l border-white/20 bg-[#2563EB] hover:bg-[#1D4ED8] text-white shadow-[0_1px_2px_rgba(37,99,235,0.28),inset_0_1px_0_rgba(255,255,255,0.18)] inline-flex items-center justify-center cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed transition-all duration-150"
            >
              <ChevronDown
                className={`w-3 h-3 transition-transform duration-150 ${
                  openPopover === 'ask' ? 'rotate-180' : ''
                }`}
              />
            </button>

            <HeaderPortalPopover
              open={openPopover === 'ask'}
              anchorRef={askAnchorRef}
              align="right"
              width={256}
              onClose={closeAll}
            >
              {selectedCount > 0 && (
                <div className="px-2.5 py-1 text-[10.5px] font-medium text-[#2563EB] dark:text-[#60A5FA] border-b border-black/[0.06] dark:border-white/[0.07]">
                  Scoped to {selectedCount} selected node{selectedCount === 1 ? '' : 's'}
                </div>
              )}
              <button
                type="button"
                onClick={() => {
                  closeAll();
                  onSendToChat('analyze');
                }}
                className={menuItemCls}
              >
                <MessageSquareShare className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                <span>{selectedCount > 0 ? 'Critique selected branch' : 'Explain & critique board'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  closeAll();
                  onSendToChat('expand');
                }}
                className={menuItemCls}
              >
                <Sparkles className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
                <span>
                  {selectedCount > 0 ? 'Expand selection → Mermaid' : 'Expand board → Mermaid'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  closeAll();
                  onSendToChat('implement');
                }}
                className={menuItemCls}
              >
                <Code2 className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                <span>{selectedCount > 0 ? 'Generate code for selection' : 'Generate implementation code'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  closeAll();
                  onSendToChat('papers');
                }}
                className={menuItemCls}
              >
                <BookOpen className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                <span>Find related research papers</span>
              </button>
            </HeaderPortalPopover>
          </div>
        )}

        {/* Responsive Overflow Menu (Medium & Small viewports) */}
        {(isSmall || isMedium) && (
          <>
            <button
              ref={moreBtnRef}
              type="button"
              onClick={() => togglePopover('more')}
              data-lumina-tooltip="More canvas actions"
              aria-label="More canvas actions"
              aria-expanded={openPopover === 'more'}
              className={`${iconOnlyBtnCls} ${
                openPopover === 'more'
                  ? 'border-[#2563EB]/60 dark:border-[#60A5FA]/60 text-[#2563EB] dark:text-[#60A5FA]'
                  : ''
              }`}
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>

            <HeaderPortalPopover
              open={openPopover === 'more'}
              anchorRef={moreBtnRef}
              align="right"
              width={252}
              onClose={closeAll}
            >
              {isSmall && onOpenBoardHub && (
                <button
                  type="button"
                  onClick={() => {
                    closeAll();
                    onOpenBoardHub();
                  }}
                  className={menuItemCls}
                >
                  <LayoutGrid className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                  <span>Project Board</span>
                </button>
              )}

              {isSmall && showStyleToggle && (
                <button
                  type="button"
                  onClick={() => {
                    closeAll();
                    onToggleProperties();
                  }}
                  className={menuItemCls}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 text-[#64748B]" />
                  <span className="flex-1">Style inspector</span>
                  <span className="text-[10.5px] font-mono text-[#64748B]">
                    {propertiesOpen ? 'On' : 'Off'}
                  </span>
                </button>
              )}

              {onToggleLibrary && (
                <button
                  type="button"
                  onClick={() => {
                    closeAll();
                    onToggleLibrary();
                  }}
                  className={menuItemCls}
                >
                  <Boxes className="w-3.5 h-3.5 text-[#64748B]" />
                  <span className="flex-1">Icons &amp; stamps library</span>
                  <span className="text-[10.5px] font-mono text-[#64748B]">
                    {libraryOpen ? 'On' : 'Off'}
                  </span>
                </button>
              )}

              {onToggleThemes && (
                <button
                  type="button"
                  onClick={() => {
                    closeAll();
                    onToggleThemes();
                  }}
                  className={menuItemCls}
                >
                  <Palette className="w-3.5 h-3.5 text-[#64748B]" />
                  <span className="flex-1">Diagram themes &amp; presets</span>
                  <span className="text-[10.5px] font-mono text-[#64748B]">
                    {themesOpen ? 'On' : 'Off'}
                  </span>
                </button>
              )}

              {onToggleHistory && (
                <button
                  type="button"
                  onClick={() => {
                    closeAll();
                    onToggleHistory();
                  }}
                  className={menuItemCls}
                >
                  <History className="w-3.5 h-3.5 text-[#64748B]" />
                  <span className="flex-1">Version history</span>
                  <span className="text-[10.5px] font-mono text-[#64748B]">
                    {historyOpen ? 'On' : 'Off'}
                  </span>
                </button>
              )}

              {onOpenCommandPalette && (
                <button
                  type="button"
                  onClick={() => {
                    closeAll();
                    onOpenCommandPalette();
                  }}
                  className={menuItemCls}
                >
                  <Terminal className="w-3.5 h-3.5 text-[#64748B]" />
                  <span className="flex-1">Command palette</span>
                  <kbd className="text-[10px] font-mono text-[#8E95A5]">/</kbd>
                </button>
              )}

              {onToggleZenMode && (
                <button
                  type="button"
                  onClick={() => {
                    closeAll();
                    onToggleZenMode();
                  }}
                  className={menuItemCls}
                >
                  <Maximize2 className="w-3.5 h-3.5 text-[#64748B]" />
                  <span className="flex-1">{zenMode ? 'Exit Zen Mode' : 'Zen Mode'}</span>
                  {zenShortcutBadge && (
                    <kbd className="text-[10px] font-mono text-[#8E95A5]">{zenShortcutBadge}</kbd>
                  )}
                </button>
              )}

              {isSmall && (
                <>
                  <div className="my-1 border-t border-black/[0.06] dark:border-white/[0.07]" />
                  <div className="px-2.5 py-0.5 text-[10px] font-medium text-[#64748B] dark:text-[#94A3B8]">
                    Export
                  </div>
                  <button
                    type="button"
                    disabled={elementCount === 0}
                    onClick={() => {
                      closeAll();
                      onExportPng();
                    }}
                    className={`${menuItemCls} disabled:opacity-40 disabled:cursor-not-allowed`}
                  >
                    <ImageIcon className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                    <span>Export PNG (2x)</span>
                  </button>
                  <button
                    type="button"
                    disabled={elementCount === 0}
                    onClick={() => {
                      closeAll();
                      onExportSvg();
                    }}
                    className={`${menuItemCls} disabled:opacity-40 disabled:cursor-not-allowed`}
                  >
                    <FileCode2 className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                    <span>Export SVG</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      closeAll();
                      onSaveJson();
                    }}
                    className={menuItemCls}
                  >
                    <FileJson className="w-3.5 h-3.5 text-[#64748B]" />
                    <span>Download .lumina.json</span>
                  </button>
                </>
              )}

              {isSmall && onSendToChat && (
                <>
                  <div className="my-1 border-t border-black/[0.06] dark:border-white/[0.07]" />
                  <button
                    type="button"
                    disabled={elementCount === 0}
                    onClick={() => {
                      closeAll();
                      onSendToChat('analyze');
                    }}
                    className={`${menuItemCls} text-[#2563EB] dark:text-[#60A5FA] font-medium disabled:opacity-40 disabled:cursor-not-allowed`}
                  >
                    <MessageSquareShare className="w-3.5 h-3.5" />
                    <span>Ask Lumina about board</span>
                  </button>
                </>
              )}
            </HeaderPortalPopover>
          </>
        )}
      </div>
    </header>
  );
});

interface DrawBottomBarProjectNav {
  projectName: string;
  currentIndex: number;
  totalCount: number;
  onPrev: () => void;
  onNext: () => void;
  onAddDrawing: () => void;
  onOpenBoard: () => void;
}

interface DrawBottomBarProps {
  zoom: number;
  canUndo: boolean;
  canRedo: boolean;
  elementCount: number;
  containerWidth: number;
  gridEnabled: boolean;
  gridStyle: GridStyleMode;
  minimapOpen: boolean;
  layersOpen: boolean;
  zenMode?: boolean;
  projectNav?: DrawBottomBarProjectNav | null;
  onCycleGridMode: () => void;
  onToggleLayers: () => void;
  onToggleMinimap: () => void;
  onToggleZenMode?: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetZoom: () => void;
  onZoomToFit: () => void;
  onToggleShortcuts: () => void;
}

export const DrawBottomBar = memo(function DrawBottomBar({
  zoom,
  canUndo,
  canRedo,
  elementCount,
  containerWidth,
  gridEnabled,
  gridStyle,
  minimapOpen,
  layersOpen,
  zenMode = false,
  projectNav = null,
  onCycleGridMode,
  onToggleLayers,
  onToggleMinimap,
  onToggleZenMode,
  onUndo,
  onRedo,
  onZoomIn,
  onZoomOut,
  onResetZoom,
  onZoomToFit,
  onToggleShortcuts,
}: DrawBottomBarProps) {
  const { getShortcutLabel } = useShortcuts();
  const zenShortcutLabel = getShortcutLabel('toggleZenMode');
  const surfaceModeLabel = !gridEnabled ? 'Clean' : gridStyle === 'dots' ? 'Dots' : 'Grid';
  const ultraNarrow = containerWidth < 460;
  const showProjectNav = Boolean(projectNav) && containerWidth >= 660;
  const dockCls =
    'lumina-popover flex items-center gap-0.5 p-1 rounded-[12px]';
  const btnCls =
    'w-7 h-7 rounded-[8px] flex items-center justify-center text-[#475569] dark:text-[#CBD5E1] hover:text-[#181B20] dark:hover:text-[#F3F5FA] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed transition-[background-color,color,transform] duration-150 active:scale-[0.94]';

  return (
    <div className="pointer-events-none absolute bottom-3 inset-x-3 z-20 flex items-center justify-between gap-2 select-none">
      {/* Unified Bottom-Left Dock: Undo/Redo + Zoom */}
      <div className={`pointer-events-auto ${dockCls}`}>
        <button
          type="button"
          disabled={!canUndo}
          onClick={onUndo}
          data-lumina-tooltip="Undo"
          data-tooltip-shortcut="Ctrl + Z"
          aria-label="Undo"
          className={btnCls}
        >
          <Undo2 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          disabled={!canRedo}
          onClick={onRedo}
          data-lumina-tooltip="Redo"
          data-tooltip-shortcut="Ctrl + Y"
          aria-label="Redo"
          className={btnCls}
        >
          <Redo2 className="w-3.5 h-3.5" />
        </button>
        <div className="w-px h-4 bg-black/[0.08] dark:bg-white/[0.08] mx-0.5" />
        <button type="button" onClick={onZoomOut} data-lumina-tooltip="Zoom out (-10%)" data-tooltip-shortcut="-" aria-label="Zoom out" className={btnCls}>
          <Minus className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onResetZoom}
          onDoubleClick={(e) => {
            e.stopPropagation();
            if (elementCount > 0) onZoomToFit();
          }}
          data-lumina-tooltip="Click: 100% · Double-click: Fit all"
          data-tooltip-shortcut="Ctrl + 0"
          className="min-w-[44px] h-7 px-1 rounded-lg text-[11px] font-mono tabular-nums text-[#181B20] dark:text-[#ECEFF4] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer transition-colors"
        >
          {Math.round(zoom * 100)}%
        </button>
        <button type="button" onClick={onZoomIn} data-lumina-tooltip="Zoom in (+10%)" data-tooltip-shortcut="+" aria-label="Zoom in" className={btnCls}>
          <Plus className="w-3.5 h-3.5" />
        </button>
        {!ultraNarrow && (
          <button
            type="button"
            onClick={onZoomToFit}
            disabled={elementCount === 0}
            data-lumina-tooltip="Zoom to fit"
            data-tooltip-shortcut="Shift + 1"
            aria-label="Zoom to fit"
            className={btnCls}
          >
            <Scan className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Centered Project Drawing Switcher (only visible when inside a project folder) */}
      {showProjectNav && projectNav && (
        <div className={`pointer-events-auto ${dockCls}`}>
          <button
            type="button"
            disabled={projectNav.currentIndex <= 0}
            onClick={projectNav.onPrev}
            data-lumina-tooltip="Previous drawing in project"
            aria-label="Previous drawing in project"
            className={btnCls}
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={projectNav.onOpenBoard}
            data-lumina-tooltip={`Open "${projectNav.projectName}" in Project Board`}
            className="h-7 px-2 rounded-lg flex items-center gap-1.5 max-w-[190px] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer transition-colors"
          >
            <span className="text-[11.5px] font-medium text-[#181B20] dark:text-[#ECEFF4] truncate">
              {projectNav.projectName}
            </span>
            <span className="text-[11px] font-mono tabular-nums text-[#64748B] dark:text-[#94A3B8] shrink-0">
              {projectNav.currentIndex + 1}/{projectNav.totalCount}
            </span>
          </button>
          <button
            type="button"
            disabled={projectNav.currentIndex >= projectNav.totalCount - 1}
            onClick={projectNav.onNext}
            data-lumina-tooltip="Next drawing in project"
            aria-label="Next drawing in project"
            className={btnCls}
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
          <div className="w-px h-4 bg-black/[0.08] dark:bg-white/[0.08] mx-0.5" />
          <button
            type="button"
            onClick={projectNav.onAddDrawing}
            data-lumina-tooltip={`New drawing in "${projectNav.projectName}"`}
            aria-label="Add drawing to project"
            className={`${btnCls} text-[#2563EB] dark:text-[#60A5FA]`}
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Unified Bottom-Right Dock: Canvas Surface, Layers, Minimap, Zen, Shortcuts */}
      <div className={`pointer-events-auto ${dockCls}`}>
        <button
          type="button"
          onClick={onCycleGridMode}
          data-lumina-tooltip={`Canvas surface: ${surfaceModeLabel} (click to switch)`}
          data-tooltip-shortcut="'"
          aria-label={`Canvas surface: ${surfaceModeLabel}`}
          className={`${btnCls} ${
            gridEnabled
              ? 'bg-[#2563EB]/12 text-[#2563EB] dark:bg-[#60A5FA]/16 dark:text-[#60A5FA]'
              : ''
          }`}
        >
          {!gridEnabled ? (
            <span className="w-3.5 h-3.5 rounded-[3px] border-[1.5px] border-current block" />
          ) : gridStyle === 'dots' ? (
            <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor" aria-hidden="true">
              <circle cx="3" cy="3" r="1.25" />
              <circle cx="7" cy="3" r="1.25" />
              <circle cx="11" cy="3" r="1.25" />
              <circle cx="3" cy="7" r="1.25" />
              <circle cx="7" cy="7" r="1.25" />
              <circle cx="11" cy="7" r="1.25" />
              <circle cx="3" cy="11" r="1.25" />
              <circle cx="7" cy="11" r="1.25" />
              <circle cx="11" cy="11" r="1.25" />
            </svg>
          ) : (
            <Grid className="w-3.5 h-3.5" />
          )}
        </button>
        {!ultraNarrow && (
          <>
            <button
              type="button"
              onClick={onToggleLayers}
              data-lumina-tooltip={layersOpen ? 'Hide layers' : 'Layers & groups'}
              data-tooltip-shortcut="Ctrl + Shift + O"
              aria-label="Toggle layers panel"
              aria-pressed={layersOpen}
              className={`${btnCls} ${
                layersOpen ? 'bg-[#2563EB]/14 text-[#2563EB] dark:bg-[#60A5FA]/18 dark:text-[#60A5FA]' : ''
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onToggleMinimap}
              data-lumina-tooltip={minimapOpen ? 'Hide minimap' : 'Show minimap'}
              data-tooltip-shortcut="Shift + M"
              aria-label="Toggle canvas minimap"
              aria-pressed={minimapOpen}
              className={`${btnCls} ${
                minimapOpen ? 'bg-[#2563EB]/14 text-[#2563EB] dark:bg-[#60A5FA]/18 dark:text-[#60A5FA]' : ''
              }`}
            >
              <MapIcon className="w-3.5 h-3.5" />
            </button>
          </>
        )}
        {onToggleZenMode && (
          <button
            type="button"
            onClick={onToggleZenMode}
            data-lumina-tooltip={zenMode ? 'Exit Zen Mode' : 'Zen Mode'}
            data-tooltip-shortcut={zenShortcutLabel}
            aria-label={zenMode ? 'Exit Zen Mode' : 'Enter Zen Mode'}
            aria-pressed={zenMode}
            className={`${btnCls} ${
              zenMode ? 'bg-[#2563EB]/14 text-[#2563EB] dark:bg-[#60A5FA]/18 dark:text-[#60A5FA]' : ''
            }`}
          >
            {zenMode ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        )}
        <button
          type="button"
          onClick={onToggleShortcuts}
          data-lumina-tooltip="Canvas shortcuts"
          data-tooltip-shortcut="?"
          aria-label="Canvas keyboard shortcuts"
          className={btnCls}
        >
          <HelpCircle className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
});
