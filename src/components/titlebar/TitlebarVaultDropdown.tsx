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
  PenTool,
} from 'lucide-react';
import type { VaultTreePayload } from '../../types/vault';

interface TitlebarVaultDropdownProps {
  vaultTree: VaultTreePayload | null;
  onSwitchVaultRoot: (vaultPath: string) => void;
  onOpenChangeVaultDir: () => void;
  onOpenVaultFile: (target: { relativePath?: string; absPath?: string }) => void;
  onSelectProjectFolder?: (folderPath: string) => void;
}

function getFolderName(dirPath: string): string {
  const norm = dirPath.replace(/[\\/]+$/, '');
  const parts = norm.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] || 'lumina-chatbot';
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
  const [highlightIndex, setHighlightIndex] = useState(0);
  const [menuStyle, setMenuStyle] = useState<React.CSSProperties>({});
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  const activeRoot = vaultTree?.vaultRoot || '';
  const displayRoot = vaultTree?.displayRoot || '~/Documents/lumina-chatbot';
  const defaultRoot = vaultTree?.defaultVaultRoot || '';
  const folderName = useMemo(() => getFolderName(displayRoot), [displayRoot]);
  const totalFiles = vaultTree?.totalFiles ?? vaultTree?.files.length ?? 0;
  const totalFolders = vaultTree?.folders.length ?? 0;

  const syncPosition = useCallback(() => {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const width = Math.min(324, Math.max(260, window.innerWidth - 16));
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
      setHighlightIndex(0);
      return;
    }
    const rafId = requestAnimationFrame(() => menuRef.current?.focus());

    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      cancelAnimationFrame(rafId);
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const projectFolders = useMemo(() => {
    return (vaultTree?.folders ?? []).slice(0, 6);
  }, [vaultTree?.folders]);

  const directories = useMemo(() => {
    const list = vaultTree?.recentVaults ?? [];
    const merged = activeRoot && !list.includes(activeRoot) ? [activeRoot, ...list] : list;
    return merged.slice(0, 5);
  }, [vaultTree?.recentVaults, activeRoot]);

  // Show only the single most recently opened canvas file
  const latestRecentFile = useMemo(() => {
    const list = vaultTree?.recentFiles ?? [];
    return list.length > 0 ? list[0] : null;
  }, [vaultTree?.recentFiles]);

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
    if (latestRecentFile) {
      items.push({
        kind: 'recent',
        absPath: latestRecentFile.absPath,
        relativePath: latestRecentFile.relativePath,
        inActiveVault: latestRecentFile.inActiveVault,
        displayName: latestRecentFile.displayName,
        folderLabel: latestRecentFile.folderLabel,
      });
    }
    return items;
  }, [directories, projectFolders, latestRecentFile]);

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
        data-lumina-tooltip={`Vault: ${displayRoot} (${totalFiles.toLocaleString()} canvases)`}
        data-tooltip-side="bottom"
        className={`h-[28px] pl-1.5 pr-2 rounded-[8px] border transition-all duration-150 flex items-center gap-1.5 cursor-pointer min-w-[96px] max-w-[165px] sm:max-w-[230px] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/25 ${
          open
            ? 'border-[#2563EB]/50 dark:border-[#60A5FA]/50 bg-white dark:bg-[#1E222D] ring-2 ring-[#2563EB]/10 dark:ring-[#60A5FA]/15 text-[#181B20] dark:text-[#ECEFF4]'
            : 'border-black/[0.08] dark:border-white/[0.09] bg-white/80 dark:bg-white/[0.05] hover:bg-white dark:hover:bg-white/[0.085] hover:border-black/[0.15] dark:hover:border-white/[0.16] text-[#181B20] dark:text-[#ECEFF4] shadow-[0_1px_2px_rgba(15,23,42,0.04),inset_0_1px_0_rgba(255,255,255,0.75)] dark:shadow-[0_1px_3px_rgba(0,0,0,0.3),inset_0_1px_0_rgba(255,255,255,0.05)]'
        }`}
      >
        <span
          aria-hidden="true"
          className="w-[19px] h-[19px] rounded-[5px] bg-[#2563EB]/[0.09] dark:bg-[#60A5FA]/[0.14] text-[#2563EB] dark:text-[#60A5FA] flex items-center justify-center shrink-0"
        >
          <FolderOpen className="w-3 h-3" strokeWidth={1.9} />
        </span>
        <span className="text-[12px] font-medium tracking-[-0.01em] truncate leading-none flex-1 text-left">
          {folderName}
        </span>
        {totalFiles > 0 && (
          <span className="hidden sm:inline text-[10px] font-mono tabular-nums text-[#7A8291] dark:text-[#7D8596] shrink-0">
            {formatCompactCount(totalFiles)}
          </span>
        )}
        <ChevronDown
          className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${
            open
              ? 'rotate-180 text-[#2563EB] dark:text-[#60A5FA]'
              : 'text-[#7A8291] dark:text-[#7D8596]'
          }`}
        />
      </button>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            id={menuId}
            role="listbox"
            tabIndex={-1}
            data-placement="bottom"
            style={menuStyle}
            onMouseDown={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
            onKeyDown={handleMenuKeyDown}
            className="lumina-select-menu lumina-popover rounded-[13px] overflow-hidden flex flex-col select-none text-[#181B20] dark:text-[#ECEFF4] focus:outline-none"
          >
            {/* Active Vault Header */}
            <div className="px-3 py-2.5 border-b border-black/[0.06] dark:border-white/[0.07] flex items-center gap-2.5 bg-[#F7F8FB]/80 dark:bg-white/[0.025] shrink-0">
              <span
                aria-hidden="true"
                className="w-7 h-7 rounded-[8px] bg-[#2563EB]/[0.1] dark:bg-[#3B82F6]/[0.16] text-[#2563EB] dark:text-[#60A5FA] flex items-center justify-center shrink-0"
              >
                <FolderOpen className="w-3.5 h-3.5" strokeWidth={1.9} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12.5px] font-semibold tracking-[-0.01em] truncate">
                    {folderName}
                  </span>
                  <span className="text-[10.5px] font-mono tabular-nums text-[#7A8291] dark:text-[#7D8596] shrink-0">
                    {totalFiles.toLocaleString()} {totalFiles === 1 ? 'canvas' : 'canvases'}
                  </span>
                </div>
                <p
                  title={activeRoot}
                  className="text-[10.5px] font-mono text-[#7A8291] dark:text-[#7D8596] truncate mt-0.5"
                >
                  {displayRoot}
                </p>
              </div>
            </div>

            {/* Scrollable Sections */}
            <div className="flex-1 min-h-0 overflow-y-auto island-scroll p-1.5 space-y-2">
              {projectFolders.length > 0 && (
                <div>
                  <div className="px-2 py-0.5 flex items-center justify-between text-[11px] font-medium text-[#7A8291] dark:text-[#7D8596]">
                    <span>Folders</span>
                    <span className="font-mono tabular-nums">{totalFolders}</span>
                  </div>
                  <div className="space-y-0.5 mt-1">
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
                          className={`w-full px-2 py-1.5 rounded-[8px] flex items-center gap-2 text-left transition-colors cursor-pointer ${
                            isHighlighted
                              ? 'bg-black/[0.045] dark:bg-white/[0.065] text-[#181B20] dark:text-[#ECEFF4]'
                              : 'text-[#374151] dark:text-[#CBD5E1]'
                          }`}
                        >
                          <Folder className="w-3.5 h-3.5 text-[#7A8291] dark:text-[#7D8596] shrink-0" strokeWidth={1.75} />
                          <span className="text-[12px] font-medium truncate flex-1">
                            {folder.relativePath}
                          </span>
                          <span className="text-[10.5px] font-mono tabular-nums text-[#7A8291] dark:text-[#7D8596] shrink-0">
                            {folder.fileCount.toLocaleString()}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Vault Directories */}
              <div className={projectFolders.length > 0 ? 'pt-1.5 border-t border-black/[0.055] dark:border-white/[0.065]' : ''}>
                <div className="px-2 py-0.5 text-[11px] font-medium text-[#7A8291] dark:text-[#7D8596]">
                  Vault Directories
                </div>
                <div className="space-y-0.5 mt-1">
                  {directories.length === 0 ? (
                    <div className="px-2.5 py-2 text-[11.5px] text-[#8E95A5]">
                      No saved directories yet.
                    </div>
                  ) : (
                    directories.map((dir, idx) => {
                      const flatIdx = dirOffset + idx;
                      const dirName = getFolderName(dir);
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
                          className={`relative w-full px-2 py-1.5 rounded-[8px] flex items-center gap-2 text-left transition-colors cursor-pointer ${
                            isCurrent
                              ? 'bg-[#2563EB]/[0.08] dark:bg-[#3B82F6]/[0.16] text-[#1D4ED8] dark:text-[#93C5FD]'
                              : isHighlighted
                                ? 'bg-black/[0.045] dark:bg-white/[0.065] text-[#181B20] dark:text-[#ECEFF4]'
                                : 'text-[#374151] dark:text-[#CBD5E1]'
                          }`}
                        >
                          <FolderOpen
                            className={`w-3.5 h-3.5 shrink-0 ${
                              isCurrent
                                ? 'text-[#2563EB] dark:text-[#60A5FA]'
                                : 'text-[#7A8291] dark:text-[#7D8596]'
                            }`}
                            strokeWidth={1.75}
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-[12px] font-medium truncate leading-tight">{dirName}</p>
                            <p className="text-[10px] font-mono text-[#7A8291] dark:text-[#7D8596] truncate mt-0.5">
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

              {/* Single Most Recent File */}
              {latestRecentFile && (
                <div className="pt-1.5 border-t border-black/[0.055] dark:border-white/[0.065]">
                  <div className="px-2 py-0.5 flex items-center gap-1 text-[11px] font-medium text-[#7A8291] dark:text-[#7D8596]">
                    <Clock className="w-3 h-3 opacity-80" />
                    <span>Recent</span>
                  </div>
                  <div className="mt-1">
                    <button
                      type="button"
                      role="option"
                      aria-selected={false}
                      onMouseEnter={() => setHighlightIndex(recentOffset)}
                      onClick={() => activateItem(navigableItems[recentOffset])}
                      className={`w-full px-2 py-1.5 rounded-[8px] flex items-center gap-2 text-left transition-colors cursor-pointer ${
                        highlightIndex === recentOffset
                          ? 'bg-black/[0.045] dark:bg-white/[0.065] text-[#181B20] dark:text-[#ECEFF4]'
                          : 'text-[#374151] dark:text-[#CBD5E1]'
                      }`}
                    >
                      <span className="w-6 h-6 rounded-[6px] bg-black/[0.045] dark:bg-white/[0.07] text-[#525A69] dark:text-[#9CA3B4] flex items-center justify-center shrink-0">
                        <PenTool className="w-3 h-3" strokeWidth={1.8} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-[12px] font-medium truncate leading-tight">
                          {latestRecentFile.displayName}
                        </p>
                        <p className="text-[10px] font-mono text-[#7A8291] dark:text-[#7D8596] truncate mt-0.5">
                          {latestRecentFile.folderLabel}
                        </p>
                      </div>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="p-1.5 border-t border-black/[0.06] dark:border-white/[0.07] flex items-center gap-1 shrink-0 bg-[#F7F8FB]/80 dark:bg-white/[0.025]">
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onOpenChangeVaultDir();
                }}
                className="flex-1 h-8 px-2.5 rounded-[8px] text-[11.5px] font-medium text-[#181B20] dark:text-[#ECEFF4] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
              >
                <FolderSearch className="w-3.5 h-3.5 text-[#525A69] dark:text-[#9CA3B4]" />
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
                  className="h-8 px-2.5 rounded-[8px] text-[11px] font-medium text-[#525A69] dark:text-[#9CA3B4] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] inline-flex items-center gap-1 cursor-pointer transition-colors shrink-0"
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
