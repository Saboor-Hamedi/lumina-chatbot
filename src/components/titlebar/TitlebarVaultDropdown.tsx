import { memo, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  ChevronDown,
  Clock,
  Folder,
  FolderOpen,
  FolderSearch,
  Home,
  Search,
  X,
} from 'lucide-react';
import type { VaultTreePayload } from '../../types/vault';

interface TitlebarVaultDropdownProps {
  vaultTree: VaultTreePayload | null;
  onSwitchVaultRoot: (vaultPath: string) => void;
  onOpenChangeVaultDir: () => void;
  onOpenVaultFile: (target: { relativePath?: string; absPath?: string }) => void;
  onSelectProjectFolder?: (folderPath: string) => void;
}

const AVATAR_GRADIENTS = [
  'from-[#2563EB] to-[#4F46E5]',
  'from-[#0EA5E9] to-[#2563EB]',
  'from-[#7C3AED] to-[#4F46E5]',
  'from-[#059669] to-[#0D9488]',
  'from-[#D97706] to-[#EA580C]',
  'from-[#0891B2] to-[#2563EB]',
];

function getFolderName(dirPath: string): string {
  const norm = dirPath.replace(/[\\/]+$/, '');
  const parts = norm.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] || 'lumina-chatbot';
}

function getAvatarSpec(name: string): { initials: string; gradient: string } {
  const words = name
    .replace(/[^a-zA-Z0-9\s_-]/g, ' ')
    .split(/[\s_-]+/)
    .filter(Boolean);
  const initials =
    words.length >= 2
      ? `${words[0][0]}${words[1][0]}`.toUpperCase()
      : (words[0] || 'LC').slice(0, 2).toUpperCase();
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return {
    initials,
    gradient: AVATAR_GRADIENTS[hash % AVATAR_GRADIENTS.length],
  };
}

function shortenDisplayPath(raw: string): string {
  const norm = raw.replace(/\\/g, '/');
  const parts = norm.split('/').filter(Boolean);
  if (parts.length <= 3) return norm;
  return `…/${parts.slice(-3).join('/')}`;
}

function formatCompactCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (n >= 10_000) return `${Math.round(n / 1_000)}k`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}k`;
  return String(n);
}

type NavigableItem =
  | { kind: 'project'; folderPath: string; name: string; fileCount: number }
  | { kind: 'vault'; dir: string }
  | {
      kind: 'recent';
      absPath: string;
      relativePath: string | null;
      inActiveVault: boolean;
      displayName: string;
      folderLabel: string;
    };

export const TitlebarVaultDropdown = memo(function TitlebarVaultDropdown({
  vaultTree,
  onSwitchVaultRoot,
  onOpenChangeVaultDir,
  onOpenVaultFile,
  onSelectProjectFolder,
}: TitlebarVaultDropdownProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlightIndex, setHighlightIndex] = useState(0);
  const [menuStyle, setMenuStyle] = useState<React.CSSProperties>({});
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const menuId = useId();

  const activeRoot = vaultTree?.vaultRoot || '';
  const displayRoot = vaultTree?.displayRoot || '~/Documents/lumina-chatbot';
  const defaultRoot = vaultTree?.defaultVaultRoot || '';
  const folderName = useMemo(() => getFolderName(displayRoot), [displayRoot]);
  const avatar = useMemo(() => getAvatarSpec(folderName), [folderName]);
  const totalFiles = vaultTree?.totalFiles ?? vaultTree?.files.length ?? 0;
  const totalFolders = vaultTree?.folders.length ?? 0;

  const syncPosition = useCallback(() => {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const width = Math.min(368, Math.max(260, window.innerWidth - 16));
    const left = Math.max(8, Math.min(Math.round(rect.left), window.innerWidth - width - 8));
    const maxHeight = Math.max(240, window.innerHeight - rect.bottom - 20);
    const next: React.CSSProperties = {
      position: 'fixed',
      top: Math.round(rect.bottom + 6),
      left,
      width,
      maxHeight,
      zIndex: 9999,
    };
    setMenuStyle((prev) =>
      prev.top === next.top &&
      prev.left === next.left &&
      prev.width === next.width &&
      prev.maxHeight === next.maxHeight
        ? prev
        : next
    );
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    syncPosition();
    const onResize = () => syncPosition();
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
  }, [open, syncPosition]);

  useEffect(() => {
    if (!open) {
      setQuery((prev) => (prev === '' ? prev : ''));
      setHighlightIndex(0);
      return;
    }
    const rafId = requestAnimationFrame(() => searchRef.current?.focus());

    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };

    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      cancelAnimationFrame(rafId);
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const needle = query.trim().toLowerCase();

  const projectFolders = useMemo(() => {
    const folders = vaultTree?.folders ?? [];
    if (!needle) return folders.slice(0, 6);
    return folders
      .filter(
        (f) =>
          f.name.toLowerCase().includes(needle) ||
          f.relativePath.toLowerCase().includes(needle)
      )
      .slice(0, 8);
  }, [vaultTree?.folders, needle]);

  const directories = useMemo(() => {
    const list = vaultTree?.recentVaults ?? [];
    const merged = activeRoot && !list.includes(activeRoot) ? [activeRoot, ...list] : list;
    if (!needle) return merged.slice(0, 5);
    return merged.filter((dir) => dir.toLowerCase().includes(needle)).slice(0, 5);
  }, [vaultTree?.recentVaults, activeRoot, needle]);

  const recentFiles = useMemo(() => {
    const list = vaultTree?.recentFiles ?? [];
    if (!needle) return list.slice(0, 5);
    return list
      .filter(
        (f) =>
          f.displayName.toLowerCase().includes(needle) ||
          f.folderLabel.toLowerCase().includes(needle)
      )
      .slice(0, 5);
  }, [vaultTree?.recentFiles, needle]);

  const navigableItems = useMemo<NavigableItem[]>(() => {
    const items: NavigableItem[] = [];
    for (const f of projectFolders) {
      items.push({
        kind: 'project',
        folderPath: f.relativePath,
        name: f.name,
        fileCount: f.fileCount,
      });
    }
    for (const dir of directories) {
      items.push({ kind: 'vault', dir });
    }
    for (const rec of recentFiles) {
      items.push({
        kind: 'recent',
        absPath: rec.absPath,
        relativePath: rec.relativePath,
        inActiveVault: rec.inActiveVault,
        displayName: rec.displayName,
        folderLabel: rec.folderLabel,
      });
    }
    return items;
  }, [directories, projectFolders, recentFiles]);

  useEffect(() => {
    setHighlightIndex((prev) =>
      navigableItems.length === 0 ? 0 : Math.min(prev, navigableItems.length - 1)
    );
  }, [navigableItems.length]);

  const activateItem = useCallback(
    (item: NavigableItem | undefined) => {
      if (!item) return;
      setOpen(false);
      if (item.kind === 'project') {
        if (onSelectProjectFolder) {
          onSelectProjectFolder(item.folderPath);
        } else {
          const firstInFolder = vaultTree?.files.find((f) => f.folder === item.folderPath);
          if (firstInFolder) {
            onOpenVaultFile({
              relativePath: firstInFolder.relativePath,
              absPath: firstInFolder.absPath,
            });
          }
        }
        return;
      }
      if (item.kind === 'vault') {
        if (item.dir !== activeRoot) onSwitchVaultRoot(item.dir);
        return;
      }
      onOpenVaultFile(
        item.inActiveVault && item.relativePath
          ? { relativePath: item.relativePath, absPath: item.absPath }
          : { absPath: item.absPath }
      );
    },
    [activeRoot, onOpenVaultFile, onSelectProjectFolder, onSwitchVaultRoot, vaultTree?.files]
  );

  const handleMenuKeyDown = (e: React.KeyboardEvent) => {
    if (!open || navigableItems.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightIndex((i) => Math.min(navigableItems.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightIndex((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      activateItem(navigableItems[highlightIndex]);
    }
  };

  const isDefaultVault = !defaultRoot || activeRoot === defaultRoot;
  const projectOffset = 0;
  const dirOffset = projectFolders.length;
  const recentOffset = dirOffset + directories.length;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        onDoubleClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (!open && (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            setOpen(true);
          }
        }}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={menuId}
        data-lumina-tooltip={`Vault directory: ${displayRoot} (${totalFiles.toLocaleString()} drawings)`}
        data-tooltip-side="bottom"
        className={`h-8 pl-1.5 pr-2 rounded-lg border transition-colors flex items-center gap-2 cursor-pointer min-w-[104px] max-w-[175px] sm:max-w-[260px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/30 ${
          open
            ? 'border-[#2563EB]/60 dark:border-[#60A5FA]/60 bg-white dark:bg-[#23272F] text-[#181B20] dark:text-[#ECEFF4]'
            : 'border-black/[0.09] dark:border-white/[0.1] bg-[#F7F8FA]/85 dark:bg-[#202329]/85 hover:bg-[#EFF1F5] dark:hover:bg-[#262A32] text-[#181B20] dark:text-[#ECEFF4]'
        }`}
      >
        <span
          aria-hidden="true"
          className={`w-[22px] h-[22px] rounded-[6px] bg-gradient-to-br ${avatar.gradient} text-white text-[10px] font-semibold tracking-tight flex items-center justify-center shrink-0 shadow-2xs`}
        >
          {avatar.initials}
        </span>
        <span className="text-[12.5px] font-semibold tracking-[-0.01em] truncate leading-none flex-1 text-left">
          {folderName}
        </span>
        {totalFiles > 0 && (
          <span className="hidden sm:inline text-[10.5px] font-mono tabular-nums text-[#6B7280] dark:text-[#8E95A5] shrink-0">
            {formatCompactCount(totalFiles)}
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

      {open &&
        createPortal(
          <div
            ref={menuRef}
            id={menuId}
            role="listbox"
            data-placement="bottom"
            style={menuStyle}
            onMouseDown={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
            onKeyDown={handleMenuKeyDown}
            className="lumina-select-menu rounded-xl bg-white/97 dark:bg-[#161923]/97 backdrop-blur-md border border-black/[0.09] dark:border-white/[0.11] shadow-[0_14px_36px_-8px_rgba(15,23,42,0.2),0_2px_6px_-1px_rgba(15,23,42,0.06)] dark:shadow-[0_18px_42px_-8px_rgba(0,0,0,0.7)] overflow-hidden flex flex-col select-none text-[#181B20] dark:text-[#ECEFF4]"
          >
            {/* Active Vault Summary Strip */}
            <div className="px-3 py-2.5 border-b border-black/[0.06] dark:border-white/[0.07] flex items-center gap-2.5 bg-[#F8FAFC]/80 dark:bg-[#12151E]/80 shrink-0">
              <span
                aria-hidden="true"
                className={`w-7 h-7 rounded-lg bg-gradient-to-br ${avatar.gradient} text-white text-[11px] font-semibold tracking-tight flex items-center justify-center shrink-0 shadow-2xs`}
              >
                {avatar.initials}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold truncate">{folderName}</span>
                  <span className="text-[10.5px] font-mono tabular-nums text-[#64748B] dark:text-[#8E95A5] shrink-0">
                    {totalFiles.toLocaleString()} {totalFiles === 1 ? 'drawing' : 'drawings'}
                    {totalFolders > 0 ? ` · ${totalFolders} ${totalFolders === 1 ? 'project' : 'projects'}` : ''}
                  </span>
                </div>
                <p
                  title={activeRoot}
                  className="text-[10.5px] font-mono text-[#6B7280] dark:text-[#8E95A5] truncate mt-0.5"
                >
                  {displayRoot}
                </p>
              </div>
            </div>

            {/* Filter Input */}
            <div className="p-2 border-b border-black/[0.06] dark:border-white/[0.07] shrink-0">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#8E95A5] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={searchRef}
                  type="text"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setHighlightIndex(0);
                  }}
                  placeholder="Filter projects, vaults, or recent…"
                  className="w-full pl-8 pr-7 py-1.5 text-xs rounded-lg bg-[#F4F5F8] dark:bg-[#111319] text-[#181B20] dark:text-[#ECEFF4] placeholder:text-[#8E95A5] focus:outline-none focus:ring-1 focus:ring-[#2563EB]/45"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    aria-label="Clear filter"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4] cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>

            {/* Scrollable Sections */}
            <div className="flex-1 min-h-0 overflow-y-auto island-scroll p-1.5 space-y-2">
              {/* Projects inside Active Vault */}
              {projectFolders.length > 0 && (
                <div>
                  <div className="px-2 py-0.5 flex items-center justify-between text-[10px] font-medium text-[#6B7280] dark:text-[#8E95A5]">
                    <span className="inline-flex items-center gap-1.5">
                      <Folder className="w-3 h-3 text-[#2563EB] dark:text-[#60A5FA]" />
                      <span>Projects</span>
                    </span>
                    <span className="font-mono tabular-nums">{totalFolders}</span>
                  </div>
                  <div className="space-y-0.5 mt-0.5">
                    {projectFolders.map((folder, idx) => {
                      const flatIdx = projectOffset + idx;
                      const isHighlighted = highlightIndex === flatIdx;
                      return (
                        <button
                          key={folder.relativePath}
                          type="button"
                          role="option"
                          aria-selected={false}
                          onMouseEnter={() => setHighlightIndex(flatIdx)}
                          onClick={() => activateItem(navigableItems[flatIdx])}
                          title={folder.relativePath}
                          className={`w-full px-2 py-1.5 rounded-lg flex items-center gap-2 text-left transition-colors cursor-pointer ${
                            isHighlighted
                              ? 'bg-black/[0.045] dark:bg-white/[0.07] text-[#181B20] dark:text-[#ECEFF4]'
                              : 'text-[#374151] dark:text-[#D1D5DB]'
                          }`}
                        >
                          <Folder className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA] shrink-0" />
                          <span className="text-xs font-medium truncate flex-1">
                            {folder.relativePath}
                          </span>
                          <span className="text-[10.5px] font-mono tabular-nums text-[#6B7280] dark:text-[#8E95A5] shrink-0">
                            {folder.fileCount.toLocaleString()}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Vault Directories */}
              <div className={projectFolders.length > 0 ? 'pt-1.5 border-t border-black/[0.06] dark:border-white/[0.07]' : ''}>
                <div className="px-2 py-0.5 flex items-center gap-1.5 text-[10px] font-medium text-[#6B7280] dark:text-[#8E95A5]">
                  <FolderOpen className="w-3 h-3" />
                  <span>Vault Directories</span>
                </div>
                <div className="space-y-0.5 mt-0.5">
                  {directories.length === 0 ? (
                    <div className="px-2.5 py-2 text-[11px] text-[#8E95A5]">
                      No matching directories.
                    </div>
                  ) : (
                    directories.map((dir, idx) => {
                      const flatIdx = dirOffset + idx;
                      const dirName = getFolderName(dir);
                      const dirAvatar = getAvatarSpec(dirName);
                      const isCurrent = dir === activeRoot;
                      const isHighlighted = highlightIndex === flatIdx;
                      return (
                        <button
                          key={dir}
                          type="button"
                          role="option"
                          aria-selected={isCurrent}
                          onMouseEnter={() => setHighlightIndex(flatIdx)}
                          onClick={() => activateItem(navigableItems[flatIdx])}
                          title={dir}
                          className={`w-full px-2 py-1.5 rounded-lg flex items-center gap-2 text-left transition-colors cursor-pointer ${
                            isCurrent
                              ? 'bg-[#2563EB]/[0.1] dark:bg-[#3B82F6]/[0.18] text-[#1D4ED8] dark:text-[#93C5FD]'
                              : isHighlighted
                                ? 'bg-black/[0.045] dark:bg-white/[0.07] text-[#181B20] dark:text-[#ECEFF4]'
                                : 'text-[#374151] dark:text-[#D1D5DB]'
                          }`}
                        >
                          <span
                            aria-hidden="true"
                            className={`w-5 h-5 rounded-[5px] bg-gradient-to-br ${dirAvatar.gradient} text-white text-[9.5px] font-semibold flex items-center justify-center shrink-0`}
                          >
                            {dirAvatar.initials}
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-medium truncate leading-tight">{dirName}</p>
                            <p className="text-[10px] font-mono text-[#6B7280] dark:text-[#8E95A5] truncate">
                              {shortenDisplayPath(dir)}
                            </p>
                          </div>
                          {isCurrent && (
                            <Check className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA] shrink-0" />
                          )}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Recent Diagrams */}
              {recentFiles.length > 0 && (
                <div className="pt-1.5 border-t border-black/[0.06] dark:border-white/[0.07]">
                  <div className="px-2 py-0.5 flex items-center gap-1.5 text-[10px] font-medium text-[#6B7280] dark:text-[#8E95A5]">
                    <Clock className="w-3 h-3" />
                    <span>Recent Drawings</span>
                  </div>
                  <div className="space-y-0.5 mt-0.5">
                    {recentFiles.map((rec, idx) => {
                      const flatIdx = recentOffset + idx;
                      const recAvatar = getAvatarSpec(rec.displayName);
                      const isHighlighted = highlightIndex === flatIdx;
                      return (
                        <button
                          key={rec.absPath}
                          type="button"
                          role="option"
                          aria-selected={false}
                          onMouseEnter={() => setHighlightIndex(flatIdx)}
                          onClick={() => activateItem(navigableItems[flatIdx])}
                          className={`w-full px-2 py-1.5 rounded-lg flex items-center gap-2 text-left transition-colors cursor-pointer ${
                            isHighlighted
                              ? 'bg-black/[0.045] dark:bg-white/[0.07] text-[#181B20] dark:text-[#ECEFF4]'
                              : 'text-[#374151] dark:text-[#D1D5DB]'
                          }`}
                        >
                          <span
                            aria-hidden="true"
                            className={`w-5 h-5 rounded-[5px] bg-gradient-to-br ${recAvatar.gradient} text-white text-[9px] font-semibold flex items-center justify-center shrink-0 opacity-90`}
                          >
                            {recAvatar.initials}
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-medium truncate leading-tight">
                              {rec.displayName}
                            </p>
                            <p className="text-[10px] font-mono text-[#6B7280] dark:text-[#8E95A5] truncate">
                              {rec.folderLabel}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="p-1.5 border-t border-black/[0.06] dark:border-white/[0.07] flex items-center gap-1 shrink-0 bg-[#F8FAFC]/60 dark:bg-[#12151E]/60">
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onOpenChangeVaultDir();
                }}
                className="flex-1 h-7 px-2.5 rounded-lg bg-[#2563EB]/[0.1] hover:bg-[#2563EB]/[0.16] dark:bg-[#3B82F6]/[0.18] dark:hover:bg-[#3B82F6]/[0.26] text-[#1D4ED8] dark:text-[#93C5FD] text-[11.5px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
              >
                <FolderSearch className="w-3.5 h-3.5" />
                <span>Change Vault Directory…</span>
              </button>
              {!isDefaultVault && defaultRoot && (
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onSwitchVaultRoot(defaultRoot);
                  }}
                  title={`Reset to default (${defaultRoot})`}
                  className="h-7 px-2 rounded-lg text-[11px] font-medium text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] inline-flex items-center gap-1 cursor-pointer transition-colors shrink-0"
                >
                  <Home className="w-3.5 h-3.5" />
                  <span>Default</span>
                </button>
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
});
