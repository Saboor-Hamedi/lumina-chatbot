import { memo, useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ClipboardCopy,
  CopyPlus,
  Download,
  Edit3,
  FileCode2,
  FileJson,
  FolderOpen,
  Grid,
  HelpCircle,
  Image as ImageIcon,
  Layers,
  Magnet,
  Maximize2,
  Menu,
  MessageSquareShare,
  Minus,
  Plus,
  Redo2,
  Trash2,
  Undo2,
} from 'lucide-react';
import { STARTER_TEMPLATES, type DiagramTemplate } from '../templates/starterDiagrams';
import type { DrawBoard } from '../types/draw';

interface DrawActionsBarProps {
  boards: DrawBoard[];
  activeBoard: DrawBoard;
  zoom: number;
  canUndo: boolean;
  canRedo: boolean;
  gridEnabled: boolean;
  snapToGrid: boolean;
  elementCount: number;
  onSelectBoard: (id: string) => void;
  onCreateBoard: () => void;
  onRenameBoard: (id: string, name: string) => void;
  onDuplicateBoard: (id: string) => void;
  onDeleteBoard: (id: string) => void;
  onUndo: () => void;
  onRedo: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetZoom: () => void;
  onZoomToFit: () => void;
  onToggleGrid: () => void;
  onToggleSnap: () => void;
  onOpenFile: () => void;
  onSaveJson: () => void;
  onExportPng: () => void;
  onCopyPng: () => void;
  onExportSvg: () => void;
  onSendToChat?: () => void;
  onInsertTemplate: (tpl: DiagramTemplate) => void;
  onRequestClear: () => void;
  onToggleShortcuts: () => void;
}

export const DrawActionsBar = memo(function DrawActionsBar({
  boards,
  activeBoard,
  zoom,
  canUndo,
  canRedo,
  gridEnabled,
  snapToGrid,
  elementCount,
  onSelectBoard,
  onCreateBoard,
  onRenameBoard,
  onDuplicateBoard,
  onDeleteBoard,
  onUndo,
  onRedo,
  onZoomIn,
  onZoomOut,
  onResetZoom,
  onZoomToFit,
  onToggleGrid,
  onToggleSnap,
  onOpenFile,
  onSaveJson,
  onExportPng,
  onCopyPng,
  onExportSvg,
  onSendToChat,
  onInsertTemplate,
  onRequestClear,
  onToggleShortcuts,
}: DrawActionsBarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [boardsOpen, setBoardsOpen] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const menuRef = useRef<HTMLDivElement>(null);
  const boardsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen && !boardsOpen) return;
    const onDown = (e: MouseEvent) => {
      if (menuOpen && menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
      if (boardsOpen && boardsRef.current && !boardsRef.current.contains(e.target as Node)) {
        setBoardsOpen(false);
        setRenamingId(null);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [boardsOpen, menuOpen]);

  const menuItemCls =
    'w-full px-2.5 py-1.5 rounded-lg flex items-center gap-2 text-xs text-[#181B20] dark:text-[#ECEFF4] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer text-left transition-colors';

  return (
    <>
      <div className="pointer-events-auto absolute top-3 left-3 z-20 flex items-center gap-1.5">
        <div ref={menuRef} className="relative">
          <button
            type="button"
            onClick={() => {
              setBoardsOpen(false);
              setMenuOpen((v) => !v);
            }}
            data-lumina-tooltip="Canvas menu & export"
            aria-label="Canvas menu"
            aria-expanded={menuOpen}
            className="h-9 px-2.5 rounded-xl bg-white/95 dark:bg-[#191d26]/95 border border-black/[0.09] dark:border-white/[0.1] shadow-md backdrop-blur-sm flex items-center gap-1.5 text-xs font-medium text-[#181B20] dark:text-[#ECEFF4] hover:bg-white dark:hover:bg-[#1e232e] cursor-pointer"
          >
            <Menu className="w-4 h-4" />
            <span className="hidden md:inline">Menu</span>
          </button>

          {menuOpen && (
            <div className="absolute left-0 top-10.5 w-60 rounded-xl bg-white dark:bg-[#191d26] border border-black/[0.1] dark:border-white/[0.1] shadow-xl p-1.5 space-y-0.5">
              <button type="button" onClick={() => { setMenuOpen(false); onOpenFile(); }} className={menuItemCls}>
                <FolderOpen className="w-3.5 h-3.5 text-[#64748B]" />
                <span>Open (.json / .excalidraw)</span>
              </button>
              <button type="button" onClick={() => { setMenuOpen(false); onSaveJson(); }} className={menuItemCls}>
                <FileJson className="w-3.5 h-3.5 text-[#64748B]" />
                <span>Save scene JSON</span>
              </button>
              <div className="my-1 border-t border-black/[0.06] dark:border-white/[0.07]" />
              <button type="button" onClick={() => { setMenuOpen(false); onExportPng(); }} className={menuItemCls}>
                <ImageIcon className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                <span>Export PNG (2x)</span>
              </button>
              <button type="button" onClick={() => { setMenuOpen(false); onCopyPng(); }} className={menuItemCls}>
                <ClipboardCopy className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                <span>Copy PNG to clipboard</span>
              </button>
              <button type="button" onClick={() => { setMenuOpen(false); onExportSvg(); }} className={menuItemCls}>
                <FileCode2 className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                <span>Export vector SVG</span>
              </button>
              <div className="my-1 border-t border-black/[0.06] dark:border-white/[0.07]" />
              <button type="button" onClick={onToggleGrid} className={menuItemCls}>
                <Grid className="w-3.5 h-3.5 text-[#64748B]" />
                <span className="flex-1">Show grid</span>
                <span className="text-[10px] font-mono text-[#64748B]">{gridEnabled ? 'ON' : 'OFF'}</span>
              </button>
              <button type="button" onClick={onToggleSnap} className={menuItemCls}>
                <Magnet className="w-3.5 h-3.5 text-[#64748B]" />
                <span className="flex-1">Snap to grid</span>
                <span className="text-[10px] font-mono text-[#64748B]">{snapToGrid ? 'ON' : 'OFF'}</span>
              </button>
              <div className="my-1 border-t border-black/[0.06] dark:border-white/[0.07]" />
              <div className="px-2.5 pt-1 pb-0.5 text-[10px] font-medium uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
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
                  <Layers className="w-3.5 h-3.5 text-[#64748B]" />
                  <span>{tpl.label}</span>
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

        {/* Multi-Board Switcher */}
        <div ref={boardsRef} className="relative hidden sm:block">
          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              setBoardsOpen((v) => !v);
            }}
            data-lumina-tooltip="Switch or manage whiteboard boards"
            className="h-9 px-2.5 max-w-[168px] rounded-xl bg-white/95 dark:bg-[#191d26]/95 border border-black/[0.09] dark:border-white/[0.1] shadow-md backdrop-blur-sm flex items-center gap-1.5 text-xs font-medium text-[#181B20] dark:text-[#ECEFF4] hover:bg-white dark:hover:bg-[#1e232e] cursor-pointer"
          >
            <span className="truncate">{activeBoard.name}</span>
            <ChevronDown className="w-3.5 h-3.5 shrink-0 text-[#64748B]" />
          </button>

          {boardsOpen && (
            <div className="absolute left-0 top-10.5 w-64 rounded-xl bg-white dark:bg-[#191d26] border border-black/[0.1] dark:border-white/[0.1] shadow-xl p-1.5 space-y-1">
              <div className="px-2 py-1 flex items-center justify-between">
                <span className="text-[10.5px] font-medium uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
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
                        isCurrent ? 'bg-[#2563EB]/10 text-[#2563EB] dark:text-[#60A5FA]' : 'text-[#181B20] dark:text-[#ECEFF4] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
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
                            className="flex-1 min-w-0 px-1.5 py-0.5 rounded border border-[#2563EB]/50 bg-white dark:bg-[#12151c] text-xs outline-none"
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
                          <span className="text-[10px] font-mono text-[#64748B] shrink-0">{b.elements.length}</span>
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
      </div>

      {/* Top-Right Quick Actions */}
      <div className="pointer-events-auto absolute top-3 right-3 z-20 flex items-center gap-1.5">
        {onSendToChat && (
          <button
            type="button"
            disabled={elementCount === 0}
            onClick={onSendToChat}
            data-lumina-tooltip="Send diagram structure to Chat so Lumina can explain or analyze it"
            className="h-9 px-3 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white shadow-md inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
          >
            <MessageSquareShare className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Ask Lumina</span>
          </button>
        )}
        <button
          type="button"
          onClick={onExportPng}
          disabled={elementCount === 0}
          data-lumina-tooltip="Export high-resolution PNG"
          className="h-9 px-3 rounded-xl bg-white/95 dark:bg-[#191d26]/95 border border-black/[0.09] dark:border-white/[0.1] shadow-md backdrop-blur-sm inline-flex items-center gap-1.5 text-xs font-medium text-[#181B20] dark:text-[#ECEFF4] hover:bg-white dark:hover:bg-[#1e232e] cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          <span className="hidden md:inline">Export PNG</span>
        </button>
      </div>

      {/* Bottom-Left Zoom + Undo/Redo */}
      <div className="pointer-events-auto absolute bottom-3 left-3 z-20 flex items-center gap-2 select-none">
        <div className="flex items-center gap-0.5 p-1 rounded-xl bg-white/95 dark:bg-[#191d26]/95 border border-black/[0.09] dark:border-white/[0.1] shadow-md backdrop-blur-sm">
          <button type="button" onClick={onZoomOut} data-lumina-tooltip="Zoom out" aria-label="Zoom out" className="w-7 h-7 rounded-lg flex items-center justify-center text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer">
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button type="button" onClick={onResetZoom} data-lumina-tooltip="Reset zoom to 100% (Ctrl+0)" className="min-w-[50px] h-7 px-1.5 rounded-lg text-[11px] font-mono tabular-nums text-[#181B20] dark:text-[#ECEFF4] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer">
            {Math.round(zoom * 100)}%
          </button>
          <button type="button" onClick={onZoomIn} data-lumina-tooltip="Zoom in" aria-label="Zoom in" className="w-7 h-7 rounded-lg flex items-center justify-center text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer">
            <Plus className="w-3.5 h-3.5" />
          </button>
          <button type="button" onClick={onZoomToFit} disabled={elementCount === 0} data-lumina-tooltip="Zoom to fit content (Shift+1)" aria-label="Zoom to fit" className="w-7 h-7 rounded-lg flex items-center justify-center text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer disabled:opacity-35">
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-0.5 p-1 rounded-xl bg-white/95 dark:bg-[#191d26]/95 border border-black/[0.09] dark:border-white/[0.1] shadow-md backdrop-blur-sm">
          <button type="button" disabled={!canUndo} onClick={onUndo} data-lumina-tooltip="Undo (Ctrl+Z)" aria-label="Undo" className="w-7 h-7 rounded-lg flex items-center justify-center text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed">
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button type="button" disabled={!canRedo} onClick={onRedo} data-lumina-tooltip="Redo (Ctrl+Y)" aria-label="Redo" className="w-7 h-7 rounded-lg flex items-center justify-center text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed">
            <Redo2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Bottom-Right Help */}
      <div className="pointer-events-auto absolute bottom-3 right-3 z-20">
        <button
          type="button"
          onClick={onToggleShortcuts}
          data-lumina-tooltip="Whiteboard keyboard & touch shortcuts (?)"
          aria-label="Whiteboard keyboard shortcuts"
          className="w-9 h-9 rounded-xl bg-white/95 dark:bg-[#191d26]/95 border border-black/[0.09] dark:border-white/[0.1] shadow-md backdrop-blur-sm flex items-center justify-center text-[#475569] dark:text-[#CBD5E1] hover:bg-white dark:hover:bg-[#1e232e] cursor-pointer"
        >
          <HelpCircle className="w-4 h-4" />
        </button>
      </div>
    </>
  );
});
