import { memo, useEffect, useRef, useState } from 'react';
import {
  BookOpen,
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
  zenMode?: boolean;
  onToggleProperties: () => void;
  onToggleLibrary?: () => void;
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
  onAutoLayoutBoard: (dir: 'LR' | 'TB') => void;
  canResetLayout?: boolean;
  onResetLayout?: () => void;
  onSendToChat?: (mode: AskLuminaMode) => void;
  onInsertTemplate: (tpl: DiagramTemplate) => void;
  onRequestClear: () => void;
  // Local Drawing Vault integration (IntelliJ-style top switcher)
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
  zenMode = false,
  onToggleProperties,
  onToggleLibrary,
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
  const [menuOpen, setMenuOpen] = useState(false);
  const [boardsOpen, setBoardsOpen] = useState(false);
  const [displayOpen, setDisplayOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [askMenuOpen, setAskMenuOpen] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [inlineHeaderRename, setInlineHeaderRename] = useState(false);
  const [renameDraft, setRenameDraft] = useState('');
  const menuRef = useRef<HTMLDivElement>(null);
  const boardsRef = useRef<HTMLDivElement>(null);
  const displayRef = useRef<HTMLDivElement>(null);
  const exportRef = useRef<HTMLDivElement>(null);
  const askRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen && !boardsOpen && !displayOpen && !exportOpen && !askMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (menuOpen && menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
      if (boardsOpen && boardsRef.current && !boardsRef.current.contains(e.target as Node)) {
        setBoardsOpen(false);
        setRenamingId(null);
      }
      if (displayOpen && displayRef.current && !displayRef.current.contains(e.target as Node)) {
        setDisplayOpen(false);
      }
      if (exportOpen && exportRef.current && !exportRef.current.contains(e.target as Node)) {
        setExportOpen(false);
      }
      if (askMenuOpen && askRef.current && !askRef.current.contains(e.target as Node)) {
        setAskMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [askMenuOpen, boardsOpen, displayOpen, exportOpen, menuOpen]);

  const isNarrow = containerWidth < 580;
  const isCompact = containerWidth < 740;

  const menuItemCls =
    'w-full px-2.5 py-1.5 rounded-lg flex items-center gap-2 text-xs text-[#181B20] dark:text-[#ECEFF4] hover:bg-black/[0.045] dark:hover:bg-white/[0.06] cursor-pointer text-left transition-colors';

  const headerBtnCls =
    'h-8 px-2.5 rounded-lg border border-black/[0.08] dark:border-white/[0.09] bg-[#F7F8FA] dark:bg-[#202329] hover:bg-[#EFF1F5] dark:hover:bg-[#262A32] text-xs font-medium text-[#181B20] dark:text-[#ECEFF4] inline-flex items-center gap-1.5 cursor-pointer transition-[background-color,color,transform] duration-150 active:scale-[0.97] whitespace-nowrap shrink-0';

  const iconOnlyBtnCls =
    'h-8 w-8 rounded-lg border border-black/[0.08] dark:border-white/[0.09] bg-[#F7F8FA] dark:bg-[#202329] hover:bg-[#EFF1F5] dark:hover:bg-[#262A32] text-[#475569] dark:text-[#CBD5E1] hover:text-[#181B20] dark:hover:text-[#ECEFF4] inline-flex items-center justify-center cursor-pointer transition-[background-color,color,transform] duration-150 active:scale-[0.95] shrink-0';

  const popoverCls =
    'lumina-select-menu rounded-xl bg-white/96 dark:bg-[#161923]/96 backdrop-blur-md border border-black/[0.09] dark:border-white/[0.11] shadow-[0_12px_32px_-8px_rgba(15,23,42,0.18),0_2px_6px_-1px_rgba(15,23,42,0.06)] dark:shadow-[0_16px_38px_-8px_rgba(0,0,0,0.65)] p-1 space-y-0.5 z-50';

  const gridLabel = !gridEnabled
    ? 'Clean'
    : gridStyle === 'dots'
      ? 'Dots'
      : 'Lines';

  return (
    <header className="relative z-30 shrink-0 h-11 px-3 flex items-center justify-between gap-2 border-b border-black/[0.06] dark:border-white/[0.07] bg-white/86 dark:bg-[#151923]/88 backdrop-blur-md select-none">
      {/* Left: Compact Canvas Menu + Vault/Board Switcher */}
      <div className="flex items-center gap-1.5 min-w-0">
        <div ref={menuRef} className="relative shrink-0">
          <button
            type="button"
            onClick={() => {
              setBoardsOpen(false);
              setDisplayOpen(false);
              setExportOpen(false);
              setAskMenuOpen(false);
              setMenuOpen((v) => !v);
            }}
            data-lumina-tooltip="Canvas menu (import, Mermaid, surface, templates)"
            aria-label="Canvas menu"
            aria-expanded={menuOpen}
            className={`${iconOnlyBtnCls} ${
              menuOpen ? 'border-[#2563EB]/60 dark:border-[#60A5FA]/60 text-[#2563EB] dark:text-[#60A5FA]' : ''
            }`}
          >
            <Menu className="w-3.5 h-3.5" />
          </button>

          {menuOpen && (
            <div className={`absolute left-0 top-9.5 w-64 ${popoverCls}`}>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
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
                  setMenuOpen(false);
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
                  setMenuOpen(false);
                  onOpenImportModal('mermaid');
                }}
                className={menuItemCls}
              >
                <GitBranch className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                <span>Build from Mermaid / arXiv</span>
              </button>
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
                  setMenuOpen(false);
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
                    setMenuOpen(false);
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
                    setMenuOpen(false);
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
                    setMenuOpen(false);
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
                  setMenuOpen(false);
                  onRequestClear();
                }}
                className={`${menuItemCls} text-rose-600 dark:text-rose-400 disabled:opacity-40 disabled:cursor-not-allowed`}
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear canvas</span>
              </button>
            </div>
          )}
        </div>

        {onOpenBoardHub && (
          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              setBoardsOpen(false);
              setDisplayOpen(false);
              setExportOpen(false);
              setAskMenuOpen(false);
              onOpenBoardHub();
            }}
            data-lumina-tooltip="Project Board — group drawings under projects & display them"
            aria-label="Open Project Board"
            className={isCompact ? iconOnlyBtnCls : headerBtnCls}
          >
            <LayoutGrid className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
            {!isCompact && <span>Board</span>}
          </button>
        )}

        {/* IntelliJ-style Vault Switcher (or Board Switcher fallback) */}
        {onOpenVaultFile &&
        onSaveToVault &&
        onCreateVaultDrawing &&
        onCreateVaultFolder &&
        onRenameActiveVaultFile &&
        onRequestMoveVaultFile &&
        onSwitchVaultRoot &&
        onOpenChangeVaultDir ? (
          <DrawVaultDropdown
            vaultTree={vaultTree ?? null}
            activeFile={activeVaultFile ?? null}
            fallbackTitle={activeBoard.name}
            saveStatus={vaultSaveStatus}
            compact={isNarrow}
            onOpenFile={onOpenVaultFile}
            onSaveNow={onSaveToVault}
            onCreateNewDrawing={onCreateVaultDrawing}
            onCreateFolder={onCreateVaultFolder}
            onRenameActiveFile={onRenameActiveVaultFile}
            onRequestMoveFile={onRequestMoveVaultFile}
            onSwitchVaultRoot={onSwitchVaultRoot}
            onOpenChangeVaultDir={onOpenChangeVaultDir}
            onImportExcalidraw={onImportExcalidraw}
          />
        ) : (
          <div ref={boardsRef} className="relative min-w-0">
            {inlineHeaderRename ? (
              <form
                className="flex items-center gap-1 h-7 px-1.5 rounded-lg border border-[#2563EB] bg-white dark:bg-[#10131a]"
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
                  className="w-[140px] sm:w-[180px] bg-transparent text-xs font-medium text-[#181B20] dark:text-[#ECEFF4] outline-none"
                />
                <button type="submit" aria-label="Save board name" className="p-0.5 text-emerald-600 cursor-pointer">
                  <Check className="w-3.5 h-3.5" />
                </button>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  setExportOpen(false);
                  setAskMenuOpen(false);
                  setBoardsOpen((v) => !v);
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  setBoardsOpen(false);
                  setRenameDraft(activeBoard.name);
                  setInlineHeaderRename(true);
                }}
                data-lumina-tooltip="Click to switch boards · Double-click to rename"
                aria-label="Switch board"
                aria-expanded={boardsOpen}
                className="h-7 px-2.5 max-w-[140px] sm:max-w-[210px] rounded-lg border border-black/[0.08] dark:border-white/[0.09] bg-[#F7F8FA] dark:bg-[#202329] hover:bg-[#EFF1F5] dark:hover:bg-[#262A32] flex items-center gap-1.5 text-xs font-medium text-[#181B20] dark:text-[#ECEFF4] cursor-pointer transition-colors"
              >
                <span className="truncate">{activeBoard.name}</span>
                <ChevronDown className="w-3.5 h-3.5 shrink-0 text-[#64748B]" />
              </button>
            )}

            {boardsOpen && (
              <div className={`absolute left-0 top-9.5 w-64 ${popoverCls} space-y-1`}>
                <div className="px-2 py-1 flex items-center justify-between">
                  <span className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8]">
                    Boards ({boards.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onCreateBoard();
                      setBoardsOpen(false);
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
                                setBoardsOpen(false);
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
              </div>
            )}
          </div>
        )}
      </div>

      {/* Right: Streamlined Pro Actions — Style Toggle, Command Palette, Export, Zen, Ask Lumina */}
      <div className="flex items-center gap-1.5 shrink-0">
        {showStyleToggle && (
          <button
            type="button"
            onClick={onToggleProperties}
            data-lumina-tooltip={propertiesOpen ? 'Hide style inspector (I)' : 'Show style inspector (I)'}
            aria-label="Toggle style inspector"
            aria-expanded={propertiesOpen}
            className={`${headerBtnCls} ${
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

        {onToggleLibrary && (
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

        {(onStartPresent || onDisplayActiveProject) && (
          <div ref={displayRef} className="relative flex items-center shrink-0">
            <button
              type="button"
              disabled={elementCount === 0 && activeProjectCount === 0}
              onClick={() => {
                setDisplayOpen(false);
                if (activeProjectName && activeProjectCount > 1 && onDisplayActiveProject) {
                  onDisplayActiveProject();
                } else {
                  onStartPresent?.();
                }
              }}
              data-lumina-tooltip={
                activeProjectName && activeProjectCount > 1
                  ? `Display "${activeProjectName}" (${activeProjectCount} drawings)`
                  : frameCount > 0
                    ? `Display ${frameCount} slide${frameCount === 1 ? '' : 's'} (Shift+P)`
                    : 'Display board fullscreen (Shift+P)'
              }
              aria-label="Display"
              className="h-8 pl-2.5 pr-2 rounded-l-lg border border-black/[0.08] dark:border-white/[0.09] bg-[#F7F8FA] dark:bg-[#202329] hover:bg-[#EFF1F5] dark:hover:bg-[#262A32] text-xs font-medium text-[#181B20] dark:text-[#ECEFF4] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap transition-colors"
            >
              <Play className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
              {!isCompact && <span>Display</span>}
            </button>
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                setBoardsOpen(false);
                setExportOpen(false);
                setAskMenuOpen(false);
                setDisplayOpen((v) => !v);
              }}
              data-lumina-tooltip="Display options"
              aria-label="Display options"
              aria-expanded={displayOpen}
              className="h-8 px-1.5 rounded-r-lg border-y border-r border-black/[0.08] dark:border-white/[0.09] bg-[#F7F8FA] dark:bg-[#202329] hover:bg-[#EFF1F5] dark:hover:bg-[#262A32] text-[#64748B] dark:text-[#94A3B8] inline-flex items-center justify-center cursor-pointer transition-colors"
            >
              <ChevronDown
                className={`w-3 h-3 transition-transform duration-150 ${
                  displayOpen ? 'rotate-180 text-[#2563EB] dark:text-[#60A5FA]' : ''
                }`}
              />
            </button>

            {displayOpen && (
              <div className={`absolute right-0 top-9.5 w-64 ${popoverCls}`}>
                {activeProjectName && activeProjectCount > 0 && onDisplayActiveProject && (
                  <button
                    type="button"
                    onClick={() => {
                      setDisplayOpen(false);
                      onDisplayActiveProject();
                    }}
                    className={menuItemCls}
                  >
                    <Presentation className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                    <span className="flex-1 truncate">
                      Display "{activeProjectName}" ({activeProjectCount})
                    </span>
                  </button>
                )}

                {onStartPresent && (
                  <button
                    type="button"
                    disabled={elementCount === 0}
                    onClick={() => {
                      setDisplayOpen(false);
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
                        setDisplayOpen(false);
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
                        setDisplayOpen(false);
                        onOpenBoardHub();
                      }}
                      className={menuItemCls}
                    >
                      <LayoutGrid className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                      <span>Open Project Board</span>
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        )}

        {onOpenCommandPalette && (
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

        <div ref={exportRef} className="relative">
          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              setBoardsOpen(false);
              setDisplayOpen(false);
              setAskMenuOpen(false);
              setExportOpen((v) => !v);
            }}
            data-lumina-tooltip="Export PNG, SVG, or scene file"
            aria-label="Export options"
            aria-expanded={exportOpen}
            className={isCompact ? iconOnlyBtnCls : headerBtnCls}
          >
            <Download className="w-3.5 h-3.5 text-[#64748B] dark:text-[#94A3B8]" />
            {!isCompact && <span>Export</span>}
            {!isCompact && (
              <ChevronDown
                className={`w-3 h-3 text-[#64748B] transition-transform duration-150 ${
                  exportOpen ? 'rotate-180 text-[#2563EB] dark:text-[#60A5FA]' : ''
                }`}
              />
            )}
          </button>

          {exportOpen && (
            <div className={`absolute right-0 top-9.5 w-60 ${popoverCls}`}>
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
                        setExportOpen(false);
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
                        setExportOpen(false);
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
                        setExportOpen(false);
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
                        setExportOpen(false);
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
                  setExportOpen(false);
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
                  setExportOpen(false);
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
                  setExportOpen(false);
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
                    setExportOpen(false);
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
                  setExportOpen(false);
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
                  setExportOpen(false);
                  onExportExcalidraw();
                }}
                className={`${menuItemCls} disabled:opacity-40 disabled:cursor-not-allowed`}
              >
                <FileJson className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
                <span>Export .excalidraw</span>
              </button>
            </div>
          )}
        </div>

        {onToggleZenMode && (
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

        {onSendToChat && (
          <div ref={askRef} className="relative flex items-center shrink-0">
            <button
              type="button"
              disabled={elementCount === 0}
              onClick={() => onSendToChat('analyze')}
              data-lumina-tooltip={
                selectedCount > 0
                  ? `Send ${selectedCount} selected element${selectedCount === 1 ? '' : 's'} to Lumina Chat`
                  : 'Send this diagram to Lumina Chat'
              }
              className="h-8 pl-2.5 pr-2 rounded-l-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap transition-colors"
            >
              <MessageSquareShare className="w-3.5 h-3.5" />
              {!isNarrow && <span>{selectedCount > 0 ? `Ask (${selectedCount})` : 'Ask'}</span>}
            </button>
            <button
              type="button"
              disabled={elementCount === 0}
              onClick={() => {
                setMenuOpen(false);
                setBoardsOpen(false);
                setDisplayOpen(false);
                setExportOpen(false);
                setAskMenuOpen((v) => !v);
              }}
              aria-label="More Ask Lumina actions"
              aria-expanded={askMenuOpen}
              className="h-8 px-1.5 rounded-r-lg border-l border-white/20 bg-[#2563EB] hover:bg-[#1D4ED8] text-white inline-flex items-center justify-center cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
            >
              <ChevronDown className="w-3 h-3" />
            </button>

            {askMenuOpen && (
              <div className={`absolute right-0 top-9.5 w-64 ${popoverCls}`}>
                {selectedCount > 0 && (
                  <div className="px-2.5 py-1 text-[10.5px] font-medium text-[#2563EB] dark:text-[#60A5FA] border-b border-black/[0.06] dark:border-white/[0.07]">
                    Scoped to {selectedCount} selected node{selectedCount === 1 ? '' : 's'}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setAskMenuOpen(false);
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
                    setAskMenuOpen(false);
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
                    setAskMenuOpen(false);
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
                    setAskMenuOpen(false);
                    onSendToChat('papers');
                  }}
                  className={menuItemCls}
                >
                  <BookOpen className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                  <span>Find related research papers</span>
                </button>
              </div>
            )}
          </div>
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
  minimapOpen: boolean;
  layersOpen: boolean;
  zenMode?: boolean;
  projectNav?: DrawBottomBarProjectNav | null;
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
  minimapOpen,
  layersOpen,
  zenMode = false,
  projectNav = null,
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
  const ultraNarrow = containerWidth < 460;
  const showProjectNav = Boolean(projectNav) && containerWidth >= 660;
  const dockCls =
    'flex items-center gap-0.5 p-1 rounded-xl bg-white/94 dark:bg-[#161a23]/94 border border-black/[0.08] dark:border-white/[0.1] shadow-[0_8px_22px_-6px_rgba(15,23,42,0.13)] dark:shadow-[0_10px_26px_-6px_rgba(0,0,0,0.52)] backdrop-blur-md';
  const btnCls =
    'w-7 h-7 rounded-lg flex items-center justify-center text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed transition-[background-color,color,transform] duration-150 active:scale-[0.94]';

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
        <button type="button" onClick={onZoomOut} data-lumina-tooltip="Zoom out" data-tooltip-shortcut="-" aria-label="Zoom out" className={btnCls}>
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
        <button type="button" onClick={onZoomIn} data-lumina-tooltip="Zoom in" data-tooltip-shortcut="+" aria-label="Zoom in" className={btnCls}>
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

      {/* Unified Bottom-Right Dock: Layers, Minimap, Zen, Shortcuts */}
      <div className={`pointer-events-auto ${dockCls}`}>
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
            aria-label="Toggle Zen Mode"
            aria-pressed={zenMode}
            className={btnCls}
          >
            <Maximize2 className="w-3.5 h-3.5" />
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
