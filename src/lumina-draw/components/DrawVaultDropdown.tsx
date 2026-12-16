import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  ChevronDown,
  Clock,
  FileUp,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  Plus,
  Save,
  Search,
  X,
} from 'lucide-react';
import type { VaultFileEntry, VaultSaveStatus, VaultTreePayload } from '../../types/vault';

interface DrawVaultDropdownProps {
  vaultTree: VaultTreePayload | null;
  activeFile: VaultFileEntry | null;
  fallbackTitle: string;
  saveStatus: VaultSaveStatus;
  compact?: boolean;
  onOpenFile: (target: { relativePath?: string; absPath?: string }) => void;
  onSaveNow: () => void;
  onCreateNewDrawing: () => void;
  onCreateFolder: (folderPath: string) => void;
  onRenameActiveFile: (newName: string) => void;
  onRequestMoveFile: (file: VaultFileEntry) => void;
  onSwitchVaultRoot: (vaultPath: string) => void;
  onOpenChangeVaultDir: () => void;
  onImportExcalidraw: () => void;
}

const MONOGRAM_PALETTE = [
  'bg-blue-600/15 text-blue-700 dark:bg-blue-500/22 dark:text-blue-300',
  'bg-indigo-600/15 text-indigo-700 dark:bg-indigo-500/22 dark:text-indigo-300',
  'bg-violet-600/15 text-violet-700 dark:bg-violet-500/22 dark:text-violet-300',
  'bg-emerald-600/15 text-emerald-700 dark:bg-emerald-500/22 dark:text-emerald-300',
  'bg-amber-600/15 text-amber-700 dark:bg-amber-500/22 dark:text-amber-300',
  'bg-cyan-600/15 text-cyan-700 dark:bg-cyan-500/22 dark:text-cyan-300',
];

function getMonogram(label: string): { letters: string; tone: string } {
  const words = label
    .replace(/[^a-zA-Z0-9\s_-]/g, ' ')
    .split(/[\s_-]+/)
    .filter(Boolean);
  const letters =
    words.length >= 2
      ? `${words[0][0]}${words[1][0]}`.toUpperCase()
      : (words[0] || 'LD').slice(0, 2).toUpperCase();
  let hash = 0;
  for (let i = 0; i < label.length; i += 1) {
    hash = (hash * 31 + label.charCodeAt(i)) >>> 0;
  }
  return {
    letters,
    tone: MONOGRAM_PALETTE[hash % MONOGRAM_PALETTE.length],
  };
}

function formatShortTime(ts: number): string {
  if (!Number.isFinite(ts) || ts <= 0) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d`;
  try {
    return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  } catch {
    return '';
  }
}

function shortenDir(absDir: string): string {
  const norm = absDir.replace(/\\/g, '/');
  const parts = norm.split('/').filter(Boolean);
  if (parts.length <= 2) return norm;
  return `…/${parts.slice(-2).join('/')}`;
}

export const DrawVaultDropdown = memo(function DrawVaultDropdown({
  vaultTree,
  activeFile,
  fallbackTitle,
  saveStatus,
  compact = false,
  onOpenFile,
  onSaveNow,
  onCreateNewDrawing,
  onCreateFolder,
  onRenameActiveFile,
  onRequestMoveFile,
  onSwitchVaultRoot,
  onOpenChangeVaultDir,
  onImportExcalidraw,
}: DrawVaultDropdownProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [renaming, setRenaming] = useState(false);
  const [renameDraft, setRenameDraft] = useState('');
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [folderDraft, setFolderDraft] = useState('');
  const [menuStyle, setMenuStyle] = useState<React.CSSProperties>({});
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const syncMenuPosition = useCallback(() => {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const width = Math.min(368, window.innerWidth - 16);
    const left = Math.max(8, Math.min(Math.round(rect.left), window.innerWidth - width - 8));
    const next: React.CSSProperties = {
      position: 'fixed',
      top: Math.round(rect.bottom + 5),
      left,
      width,
      zIndex: 9999,
    };
    setMenuStyle((prev) =>
      prev.top === next.top && prev.left === next.left && prev.width === next.width ? prev : next
    );
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    syncMenuPosition();
    const onResize = () => syncMenuPosition();
    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', onResize, true);
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && triggerRef.current) {
      ro = new ResizeObserver(onResize);
      ro.observe(triggerRef.current);
    }
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onResize, true);
      ro?.disconnect();
    };
  }, [open, syncMenuPosition]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        containerRef.current &&
        !containerRef.current.contains(target) &&
        (!menuRef.current || !menuRef.current.contains(target))
      ) {
        setOpen(false);
        setCreatingFolder(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        setCreatingFolder(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    const id = requestAnimationFrame(() => searchInputRef.current?.focus());
    return () => {
      cancelAnimationFrame(id);
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const title = activeFile?.displayName || fallbackTitle;
  const activeMonogram = useMemo(() => getMonogram(title), [title]);

  const activeDirSubtitle = useMemo(() => {
    const base = vaultTree?.displayRoot || '~/Documents/lumina-chatbot';
    const rootName = base.split(/[\\/]/).filter(Boolean).pop() || 'lumina-chatbot';
    if (activeFile?.folder) {
      return `${rootName}/${activeFile.folder}`;
    }
    return rootName;
  }, [vaultTree?.displayRoot, activeFile?.folder]);

  const needle = query.trim().toLowerCase();

  const currentDirFiles = useMemo(() => {
    const files = vaultTree?.files ?? [];
    if (!needle) return files;
    return files.filter(
      (f) =>
        f.displayName.toLowerCase().includes(needle) ||
        f.relativePath.toLowerCase().includes(needle) ||
        f.format.toLowerCase().includes(needle)
    );
  }, [vaultTree?.files, needle]);

  const recentFiles = useMemo(() => {
    const recents = vaultTree?.recentFiles ?? [];
    if (!needle) return recents.slice(0, 8);
    return recents
      .filter(
        (r) =>
          r.displayName.toLowerCase().includes(needle) ||
          r.folderLabel.toLowerCase().includes(needle) ||
          r.absPath.toLowerCase().includes(needle)
      )
      .slice(0, 8);
  }, [vaultTree?.recentFiles, needle]);

  const recentVaults = useMemo(() => {
    const list = vaultTree?.recentVaults ?? [];
    if (!needle) return list.slice(0, 5);
    return list.filter((p) => p.toLowerCase().includes(needle)).slice(0, 5);
  }, [vaultTree?.recentVaults, needle]);

  const saveLabel =
    saveStatus === 'saving'
      ? 'Saving…'
      : saveStatus === 'dirty'
        ? 'Unsaved'
        : activeFile
          ? 'Saved'
          : 'Not saved';

  return (
    <div ref={containerRef} className="relative min-w-0">
      {renaming && activeFile ? (
        <form
          className="flex items-center gap-1.5 h-8 px-2 rounded-lg border border-[#2563EB] bg-white dark:bg-[#10131a]"
          onSubmit={(e) => {
            e.preventDefault();
            const trimmed = renameDraft.trim();
            setRenaming(false);
            if (trimmed && trimmed !== activeFile.displayName) {
              onRenameActiveFile(trimmed);
            }
          }}
        >
          <input
            autoFocus
            value={renameDraft}
            onChange={(e) => setRenameDraft(e.target.value)}
            onBlur={() => {
              const trimmed = renameDraft.trim();
              setRenaming(false);
              if (trimmed && trimmed !== activeFile.displayName) {
                onRenameActiveFile(trimmed);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                setRenaming(false);
              }
            }}
            className="w-[160px] sm:w-[210px] bg-transparent text-xs font-medium text-[#181B20] dark:text-[#ECEFF4] outline-none"
          />
          <button type="submit" aria-label="Save name" className="p-0.5 text-emerald-600 cursor-pointer">
            <Check className="w-3.5 h-3.5" />
          </button>
        </form>
      ) : (
        <button
          ref={triggerRef}
          type="button"
          onClick={() => setOpen((v) => !v)}
          onDoubleClick={(e) => {
            if (!activeFile) return;
            e.stopPropagation();
            setOpen(false);
            setRenameDraft(activeFile.displayName);
            setRenaming(true);
          }}
          data-lumina-tooltip="Open Vault switcher (current directory, recent diagrams & folders) · Double-click to rename"
          aria-label="Switch vault diagram or directory"
          aria-expanded={open}
          className={`h-8 pl-1.5 pr-2 max-w-[210px] sm:max-w-[320px] rounded-lg border transition-colors flex items-center gap-2 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/30 ${
            open
              ? 'border-[#2563EB]/60 dark:border-[#60A5FA]/60 bg-white dark:bg-[#23272F]'
              : 'border-black/[0.08] dark:border-white/[0.09] bg-[#F7F8FA] dark:bg-[#202329] hover:bg-[#EFF1F5] dark:hover:bg-[#262A32]'
          }`}
        >
          <span
            className={`w-5 h-5 rounded-md text-[10px] font-semibold tracking-tight flex items-center justify-center shrink-0 ${activeMonogram.tone}`}
          >
            {activeMonogram.letters}
          </span>

          <div className="min-w-0 flex-1 flex items-center gap-1.5">
            <span className="text-xs font-medium text-[#181B20] dark:text-[#ECEFF4] truncate">
              {title}
            </span>
            {!compact && (
              <span className="text-[11px] text-[#64748B] dark:text-[#8E95A5] truncate hidden sm:inline">
                {activeDirSubtitle}
              </span>
            )}
          </div>

          {!compact && (
            <span
              className={`text-[10px] font-mono tabular-nums shrink-0 ${
                saveStatus === 'dirty'
                  ? 'text-amber-600 dark:text-amber-400'
                  : saveStatus === 'saving'
                    ? 'text-[#2563EB] dark:text-[#60A5FA]'
                    : 'text-[#8E95A5]'
              }`}
            >
              {saveLabel}
            </span>
          )}

          <ChevronDown
            className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${
              open
                ? 'rotate-180 text-[#2563EB] dark:text-[#60A5FA]'
                : 'text-[#6B7280] dark:text-[#8E95A5]'
            }`}
          />
        </button>
      )}

      {open &&
        createPortal(
          <div
            ref={menuRef}
            data-placement="bottom"
            style={menuStyle}
            onMouseDown={(e) => e.stopPropagation()}
            className="lumina-select-menu rounded-xl bg-white/96 dark:bg-[#161923]/96 backdrop-blur-md border border-black/[0.09] dark:border-white/[0.11] shadow-[0_12px_32px_-8px_rgba(15,23,42,0.18),0_2px_6px_-1px_rgba(15,23,42,0.06)] dark:shadow-[0_16px_38px_-8px_rgba(0,0,0,0.65)] overflow-hidden flex flex-col"
          >
            {/* Search bar */}
            <div className="p-1.5 border-b border-black/[0.06] dark:border-white/[0.07]">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#8E95A5] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search current directory, recent diagrams, or folders…"
                  className="w-full pl-8 pr-7 py-1.5 text-xs rounded-lg bg-[#F4F5F8] dark:bg-[#12141A] text-[#181B20] dark:text-[#ECEFF4] placeholder:text-[#8E95A5] focus:outline-none"
                />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4] cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>

          {/* Current Directory Header Strip */}
          <div className="px-3 py-2 bg-[#F8FAFC] dark:bg-[#12151e] border-b border-black/[0.06] dark:border-white/[0.07] flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <FolderOpen className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA] shrink-0" />
              <span
                title={vaultTree?.vaultRoot}
                className="text-[11px] font-mono text-[#334155] dark:text-[#CBD5E1] truncate"
              >
                {vaultTree?.displayRoot || '~/Documents/lumina-chatbot'}
              </span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => {
                  onSaveNow();
                  setOpen(false);
                }}
                title="Save current diagram to vault (Ctrl+S)"
                className="px-2 py-1 rounded-md text-[11px] font-medium text-[#2563EB] dark:text-[#60A5FA] hover:bg-[#2563EB]/10 inline-flex items-center gap-1 cursor-pointer"
              >
                <Save className="w-3 h-3" />
                <span>Save</span>
              </button>
              {activeFile && (
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onRequestMoveFile(activeFile);
                  }}
                  title="Move or copy current diagram anywhere"
                  className="p-1 rounded-md text-[#64748B] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer"
                >
                  <FolderInput className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onOpenChangeVaultDir();
                }}
                title="Change vault directory"
                className="px-2 py-1 rounded-md text-[11px] font-medium text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer"
              >
                Change…
              </button>
            </div>
          </div>

          {creatingFolder && (
            <div className="px-3 py-2 border-b border-black/[0.06] dark:border-white/[0.07] flex items-center gap-1.5 bg-white dark:bg-[#161a24]">
              <input
                type="text"
                autoFocus
                value={folderDraft}
                onChange={(e) => setFolderDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    const trimmed = folderDraft.trim();
                    setCreatingFolder(false);
                    setFolderDraft('');
                    if (trimmed) onCreateFolder(trimmed);
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    setCreatingFolder(false);
                    setFolderDraft('');
                  }
                }}
                placeholder="New folder path (e.g. System Design)"
                className="flex-1 min-w-0 px-2.5 py-1 text-xs rounded-md bg-[#F4F6FA] dark:bg-[#101218] border border-[#2563EB]/50 text-[#181B20] dark:text-[#ECEFF4] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  const trimmed = folderDraft.trim();
                  setCreatingFolder(false);
                  setFolderDraft('');
                  if (trimmed) onCreateFolder(trimmed);
                }}
                className="px-2.5 py-1 rounded-md bg-[#2563EB] text-white text-xs font-medium cursor-pointer"
              >
                Create
              </button>
            </div>
          )}

          {/* Scrollable Sections */}
          <div className="max-h-[380px] overflow-y-auto island-scroll p-1.5 space-y-2.5">
            {/* In This Directory */}
            <div>
              <div className="px-2 py-1 flex items-center justify-between text-[10.5px] font-medium text-[#64748B] dark:text-[#8E95A5]">
                <span>In Current Directory</span>
                <span className="font-mono tabular-nums">{currentDirFiles.length}</span>
              </div>

              {currentDirFiles.length === 0 ? (
                <div className="px-2.5 py-3 text-[11px] text-[#8E95A5]">
                  {needle
                    ? 'No diagrams match your filter in this directory.'
                    : 'No saved diagrams in this folder yet. Click Save or New Drawing.'}
                </div>
              ) : (
                <div className="space-y-0.5">
                  {currentDirFiles.map((file) => {
                    const isActive =
                      activeFile &&
                      (activeFile.absPath === file.absPath ||
                        activeFile.relativePath === file.relativePath);
                    const mono = getMonogram(file.displayName);
                    const relTime = formatShortTime(file.updatedAt);

                    return (
                      <div
                        key={file.relativePath}
                        onClick={() => {
                          setOpen(false);
                          onOpenFile({ relativePath: file.relativePath, absPath: file.absPath });
                        }}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setOpen(false);
                            onOpenFile({ relativePath: file.relativePath, absPath: file.absPath });
                          }
                        }}
                        className={`group px-2 py-1.5 rounded-lg flex items-center gap-2.5 cursor-pointer transition-colors ${
                          isActive
                            ? 'bg-[#2563EB]/10 dark:bg-[#3B82F6]/18 text-[#181B20] dark:text-[#ECEFF4]'
                            : 'hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-[#181B20] dark:text-[#ECEFF4]'
                        }`}
                      >
                        <span
                          className={`w-6 h-6 rounded-md text-[10px] font-semibold flex items-center justify-center shrink-0 ${mono.tone}`}
                        >
                          {mono.letters}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-medium truncate">{file.displayName}</span>
                            {isActive && (
                              <Check className="w-3 h-3 text-[#2563EB] dark:text-[#60A5FA] shrink-0" />
                            )}
                          </div>
                          <p className="text-[10.5px] text-[#64748B] dark:text-[#8E95A5] truncate tabular-nums">
                            {file.folder ? `${file.folder} · ` : ''}
                            {file.format === 'excalidraw' ? 'Excalidraw · ' : ''}
                            {typeof file.elementCount === 'number' ? `${file.elementCount} items` : 'Diagram'}
                            {relTime ? ` · ${relTime}` : ''}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpen(false);
                            onRequestMoveFile(file);
                          }}
                          title="Move or copy to another folder / disk path"
                          className="p-1 rounded-md opacity-0 group-hover:opacity-100 text-[#64748B] hover:text-[#2563EB] dark:hover:text-[#60A5FA] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] cursor-pointer shrink-0"
                        >
                          <FolderInput className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Recent Diagrams */}
            {recentFiles.length > 0 && (
              <div className="pt-1.5 border-t border-black/[0.06] dark:border-white/[0.07]">
                <div className="px-2 py-1 flex items-center gap-1.5 text-[10.5px] font-medium text-[#64748B] dark:text-[#8E95A5]">
                  <Clock className="w-3 h-3" />
                  <span>Recent Diagrams</span>
                </div>
                <div className="space-y-0.5">
                  {recentFiles.map((rec) => {
                    const isActive = activeFile?.absPath === rec.absPath;
                    const mono = getMonogram(rec.displayName);
                    const relTime = formatShortTime(rec.openedAt);
                    return (
                      <button
                        key={rec.absPath}
                        type="button"
                        onClick={() => {
                          setOpen(false);
                          onOpenFile(
                            rec.inActiveVault && rec.relativePath
                              ? { relativePath: rec.relativePath, absPath: rec.absPath }
                              : { absPath: rec.absPath }
                          );
                        }}
                        className={`w-full px-2 py-1.5 rounded-lg flex items-center gap-2.5 text-left cursor-pointer transition-colors ${
                          isActive
                            ? 'bg-[#2563EB]/10 dark:bg-[#3B82F6]/18 text-[#181B20] dark:text-[#ECEFF4]'
                            : 'hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-[#181B20] dark:text-[#ECEFF4]'
                        }`}
                      >
                        <span
                          className={`w-6 h-6 rounded-md text-[10px] font-semibold flex items-center justify-center shrink-0 ${mono.tone}`}
                        >
                          {mono.letters}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-medium truncate">{rec.displayName}</span>
                            {relTime && (
                              <span className="text-[10px] font-mono tabular-nums text-[#8E95A5] shrink-0">
                                {relTime}
                              </span>
                            )}
                          </div>
                          <p className="text-[10.5px] text-[#64748B] dark:text-[#8E95A5] truncate font-mono">
                            {rec.folderLabel}
                            {rec.format === 'excalidraw' ? ' · Excalidraw' : ''}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Recent Directories */}
            {recentVaults.length > 0 && (
              <div className="pt-1.5 border-t border-black/[0.06] dark:border-white/[0.07]">
                <div className="px-2 py-1 flex items-center gap-1.5 text-[10.5px] font-medium text-[#64748B] dark:text-[#8E95A5]">
                  <Folder className="w-3 h-3" />
                  <span>Recent Directories</span>
                </div>
                <div className="space-y-0.5">
                  {recentVaults.map((dir) => {
                    const isCurrentDir = vaultTree?.vaultRoot === dir;
                    return (
                      <button
                        key={dir}
                        type="button"
                        onClick={() => {
                          setOpen(false);
                          if (!isCurrentDir) onSwitchVaultRoot(dir);
                        }}
                        title={dir}
                        className={`w-full px-2 py-1.5 rounded-lg flex items-center justify-between gap-2 text-left text-xs transition-colors cursor-pointer ${
                          isCurrentDir
                            ? 'bg-[#2563EB]/10 text-[#2563EB] dark:text-[#60A5FA] font-medium'
                            : 'text-[#334155] dark:text-[#CBD5E1] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <Folder className="w-3.5 h-3.5 shrink-0 opacity-75" />
                          <span className="truncate font-mono text-[11px]">{shortenDir(dir)}</span>
                        </span>
                        {isCurrentDir && <Check className="w-3.5 h-3.5 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Footer Quick Actions */}
          <div className="p-1.5 border-t border-black/[0.06] dark:border-white/[0.07] flex items-center justify-between gap-1.5">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onCreateNewDrawing();
                }}
                className="h-7 px-2.5 rounded-lg bg-[#2563EB]/[0.1] hover:bg-[#2563EB]/[0.16] dark:bg-[#3B82F6]/[0.18] dark:hover:bg-[#3B82F6]/[0.26] text-[#1D4ED8] dark:text-[#93C5FD] text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors"
              >
                <Plus className="w-3 h-3" />
                <span>New Drawing</span>
              </button>
              <button
                type="button"
                onClick={() => setCreatingFolder((v) => !v)}
                className="h-7 px-2 rounded-lg text-[11px] font-medium text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] inline-flex items-center gap-1 cursor-pointer transition-colors"
              >
                <FolderPlus className="w-3 h-3" />
                <span>Folder</span>
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onImportExcalidraw();
              }}
              className="h-7 px-2 rounded-lg text-[11px] font-medium text-violet-700 dark:text-violet-300 hover:bg-violet-500/10 inline-flex items-center gap-1 cursor-pointer transition-colors"
            >
              <FileUp className="w-3 h-3" />
              <span>Excalidraw</span>
            </button>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
});
