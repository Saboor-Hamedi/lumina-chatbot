import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowUp,
  Check,
  Copy,
  Folder,
  FolderInput,
  FolderOpen,
  HardDrive,
  Home,
  X,
} from 'lucide-react';
import type { BrowseDirPayload, VaultFileEntry, VaultFolderEntry } from '../types/vault';

export type VaultDialogState =
  | { open: false }
  | { open: true; mode: 'move'; file: VaultFileEntry }
  | { open: true; mode: 'vaultRoot' };

interface VaultMoveDialogProps {
  dialog: VaultDialogState;
  vaultRoot: string;
  vaultDisplayRoot: string;
  folders: VaultFolderEntry[];
  onClose: () => void;
  onBrowseDirs: (dirPath?: string) => Promise<BrowseDirPayload | null>;
  onMoveFile: (params: {
    fromPath?: string;
    fromAbsPath?: string;
    targetFolder?: string;
    destinationDir?: string;
    mode: 'move' | 'copy';
  }) => Promise<boolean>;
  onSwitchVaultRoot: (vaultPath: string) => Promise<boolean>;
}

export function VaultMoveDialog({
  dialog,
  vaultRoot,
  vaultDisplayRoot,
  folders,
  onClose,
  onBrowseDirs,
  onMoveFile,
  onSwitchVaultRoot,
}: VaultMoveDialogProps) {
  const [targetScope, setTargetScope] = useState<'vault' | 'disk'>('vault');
  const [selectedVaultFolder, setSelectedVaultFolder] = useState<string>('');
  const [transferMode, setTransferMode] = useState<'move' | 'copy'>('move');
  const [customPath, setCustomPath] = useState<string>('');
  const [browseData, setBrowseData] = useState<BrowseDirPayload | null>(null);
  const [browsing, setBrowsing] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const loadDirectory = useCallback(
    async (dirPath?: string) => {
      setBrowsing(true);
      const data = await onBrowseDirs(dirPath);
      if (data) {
        setBrowseData(data);
        setCustomPath(data.currentPath);
      }
      setBrowsing(false);
    },
    [onBrowseDirs]
  );

  useEffect(() => {
    if (!dialog.open) return;
    if (dialog.mode === 'move') {
      setTargetScope('vault');
      setSelectedVaultFolder(dialog.file.folder || '');
      setTransferMode('move');
      setCustomPath(vaultRoot);
      void loadDirectory(vaultRoot);
    } else {
      setTargetScope('disk');
      setCustomPath(vaultRoot);
      void loadDirectory(vaultRoot);
    }
  }, [dialog, vaultRoot, loadDirectory]);

  useEffect(() => {
    if (!dialog.open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dialog.open, onClose]);

  if (!dialog.open) return null;

  const isMoveMode = dialog.mode === 'move';

  const handleConfirm = async () => {
    setSubmitting(true);
    try {
      if (isMoveMode) {
        const ok = await onMoveFile({
          fromPath: dialog.file.relativePath,
          fromAbsPath: dialog.file.absPath,
          targetFolder: targetScope === 'vault' ? selectedVaultFolder : undefined,
          destinationDir: targetScope === 'disk' ? customPath.trim() : undefined,
          mode: transferMode,
        });
        if (ok) onClose();
      } else {
        const target = customPath.trim();
        if (!target) return;
        const ok = await onSwitchVaultRoot(target);
        if (ok) onClose();
      }
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[110] bg-black/40 backdrop-blur-[2px] flex items-center justify-center p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={isMoveMode ? `Move ${dialog.file.displayName}` : 'Change Vault Directory'}
        className="w-full max-w-[520px] rounded-xl bg-white dark:bg-[#161922] border border-black/10 dark:border-white/10 shadow-2xl overflow-hidden flex flex-col max-h-[82vh]"
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-black/[0.07] dark:border-white/[0.08] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-[#2563EB]/10 dark:bg-[#3B82F6]/15 text-[#2563EB] dark:text-[#60A5FA] flex items-center justify-center shrink-0">
              {isMoveMode ? <FolderInput className="w-4 h-4" /> : <FolderOpen className="w-4 h-4" />}
            </div>
            <div className="min-w-0">
              <h2 className="text-[13px] font-semibold text-[#181B20] dark:text-[#ECEFF4] truncate">
                {isMoveMode ? `Move "${dialog.file.displayName}"` : 'Change Vault Directory'}
              </h2>
              <p className="text-[11px] text-[#64748B] dark:text-[#8E95A5] truncate">
                {isMoveMode
                  ? 'Place in another vault folder or anywhere on your computer'
                  : `Current vault: ${vaultDisplayRoot}`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="p-1.5 rounded-lg text-[#64748B] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 flex-1 min-h-0 overflow-y-auto space-y-3.5">
          {isMoveMode && (
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex rounded-lg bg-[#F1F5F9] dark:bg-[#101218] p-0.5 border border-black/[0.06] dark:border-white/[0.07]">
                <button
                  type="button"
                  onClick={() => setTargetScope('vault')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                    targetScope === 'vault'
                      ? 'bg-white dark:bg-[#1E2330] text-[#181B20] dark:text-[#ECEFF4] shadow-xs'
                      : 'text-[#64748B] dark:text-[#8E95A5]'
                  }`}
                >
                  Inside Vault
                </button>
                <button
                  type="button"
                  onClick={() => setTargetScope('disk')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                    targetScope === 'disk'
                      ? 'bg-white dark:bg-[#1E2330] text-[#181B20] dark:text-[#ECEFF4] shadow-xs'
                      : 'text-[#64748B] dark:text-[#8E95A5]'
                  }`}
                >
                  Anywhere on Disk
                </button>
              </div>

              <div className="inline-flex rounded-lg bg-[#F1F5F9] dark:bg-[#101218] p-0.5 border border-black/[0.06] dark:border-white/[0.07]">
                <button
                  type="button"
                  onClick={() => setTransferMode('move')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                    transferMode === 'move'
                      ? 'bg-white dark:bg-[#1E2330] text-[#181B20] dark:text-[#ECEFF4] shadow-xs'
                      : 'text-[#64748B] dark:text-[#8E95A5]'
                  }`}
                >
                  Move
                </button>
                <button
                  type="button"
                  onClick={() => setTransferMode('copy')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors flex items-center gap-1 cursor-pointer ${
                    transferMode === 'copy'
                      ? 'bg-white dark:bg-[#1E2330] text-[#181B20] dark:text-[#ECEFF4] shadow-xs'
                      : 'text-[#64748B] dark:text-[#8E95A5]'
                  }`}
                >
                  <Copy className="w-3 h-3" />
                  Copy
                </button>
              </div>
            </div>
          )}

          {isMoveMode && targetScope === 'vault' ? (
            <div className="rounded-lg border border-black/[0.08] dark:border-white/[0.08] bg-[#F8FAFC] dark:bg-[#101218] overflow-hidden">
              <div className="px-3 py-2 border-b border-black/[0.06] dark:border-white/[0.06] text-[11px] text-[#64748B] dark:text-[#8E95A5]">
                Vault folders
              </div>
              <div className="max-h-60 overflow-y-auto divide-y divide-black/[0.04] dark:divide-white/[0.04]">
                <button
                  type="button"
                  onClick={() => setSelectedVaultFolder('')}
                  className={`w-full px-3 py-2 flex items-center justify-between text-left text-xs transition-colors cursor-pointer ${
                    selectedVaultFolder === ''
                      ? 'bg-[#2563EB]/10 dark:bg-[#3B82F6]/18 text-[#181B20] dark:text-[#ECEFF4] font-medium'
                      : 'hover:bg-black/[0.03] dark:hover:bg-white/[0.04] text-[#334155] dark:text-[#CBD5E1]'
                  }`}
                >
                  <span className="flex items-center gap-2 truncate">
                    <Home className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA] shrink-0" />
                    <span className="truncate">Vault Root ({vaultDisplayRoot})</span>
                  </span>
                  {selectedVaultFolder === '' && (
                    <Check className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA] shrink-0" />
                  )}
                </button>

                {folders.map((folder) => {
                  const selected = selectedVaultFolder === folder.relativePath;
                  return (
                    <button
                      key={folder.relativePath}
                      type="button"
                      onClick={() => setSelectedVaultFolder(folder.relativePath)}
                      className={`w-full px-3 py-2 flex items-center justify-between text-left text-xs transition-colors cursor-pointer ${
                        selected
                          ? 'bg-[#2563EB]/10 dark:bg-[#3B82F6]/18 text-[#181B20] dark:text-[#ECEFF4] font-medium'
                          : 'hover:bg-black/[0.03] dark:hover:bg-white/[0.04] text-[#334155] dark:text-[#CBD5E1]'
                      }`}
                    >
                      <span className="flex items-center gap-2 truncate">
                        <Folder className="w-3.5 h-3.5 text-[#64748B] dark:text-[#94A3B8] shrink-0" />
                        <span className="truncate">{folder.relativePath}</span>
                      </span>
                      <span className="flex items-center gap-2 shrink-0">
                        <span className="text-[10px] font-mono tabular-nums text-[#94A3B8]">
                          {folder.fileCount}
                        </span>
                        {selected && (
                          <Check className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {/* Quick shortcuts */}
              {browseData && browseData.shortcuts.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {browseData.shortcuts.map((sc) => (
                    <button
                      key={sc.path}
                      type="button"
                      onClick={() => void loadDirectory(sc.path)}
                      className="px-2.5 py-1 rounded-md text-[11px] font-medium bg-[#F1F5F9] dark:bg-[#1E2330] hover:bg-[#E2E8F0] dark:hover:bg-[#272D3D] text-[#334155] dark:text-[#CBD5E1] transition-colors flex items-center gap-1.5 cursor-pointer"
                    >
                      <HardDrive className="w-3 h-3 text-[#64748B]" />
                      {sc.label}
                    </button>
                  ))}
                </div>
              )}

              {/* Path input */}
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={customPath}
                  onChange={(e) => setCustomPath(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void loadDirectory(customPath);
                    }
                  }}
                  placeholder="~/Documents/lumina-chatbot"
                  className="flex-1 min-w-0 px-3 py-1.5 rounded-lg text-xs font-mono bg-[#F4F6FA] dark:bg-[#101218] border border-black/[0.08] dark:border-white/[0.1] text-[#181B20] dark:text-[#ECEFF4] focus:outline-none focus:ring-1 focus:ring-[#2563EB]/50"
                />
                <button
                  type="button"
                  onClick={() => void loadDirectory(customPath)}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[#F1F5F9] dark:bg-[#1E2330] hover:bg-[#E2E8F0] dark:hover:bg-[#272D3D] text-[#334155] dark:text-[#CBD5E1] cursor-pointer"
                >
                  Open
                </button>
              </div>

              {/* Folder browser */}
              <div className="rounded-lg border border-black/[0.08] dark:border-white/[0.08] bg-[#F8FAFC] dark:bg-[#101218] overflow-hidden">
                <div className="px-3 py-1.5 border-b border-black/[0.06] dark:border-white/[0.06] flex items-center justify-between gap-2 text-[11px] text-[#64748B] dark:text-[#8E95A5]">
                  <span className="truncate font-mono">{browseData?.currentPath || customPath}</span>
                  {browseData?.parentPath && (
                    <button
                      type="button"
                      onClick={() => void loadDirectory(browseData.parentPath!)}
                      className="flex items-center gap-1 text-[#2563EB] dark:text-[#60A5FA] hover:underline shrink-0 cursor-pointer"
                    >
                      <ArrowUp className="w-3 h-3" />
                      Up
                    </button>
                  )}
                </div>

                <div className="max-h-52 overflow-y-auto divide-y divide-black/[0.04] dark:divide-white/[0.04]">
                  {browsing ? (
                    <div className="px-3 py-6 text-center text-xs text-[#64748B]">Loading folders…</div>
                  ) : browseData && browseData.directories.length > 0 ? (
                    browseData.directories.map((dir) => (
                      <button
                        key={dir.path}
                        type="button"
                        onClick={() => void loadDirectory(dir.path)}
                        className="w-full px-3 py-2 flex items-center gap-2 text-left text-xs text-[#334155] dark:text-[#CBD5E1] hover:bg-black/[0.03] dark:hover:bg-white/[0.04] transition-colors cursor-pointer"
                      >
                        <Folder className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
                        <span className="truncate">{dir.name}</span>
                      </button>
                    ))
                  ) : (
                    <div className="px-3 py-6 text-center text-xs text-[#64748B]">
                      No subfolders here. You can still select this folder or type a new folder path above.
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-3 border-t border-black/[0.07] dark:border-white/[0.08] flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-lg text-xs font-medium text-[#64748B] dark:text-[#94A3B8] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={submitting || (targetScope === 'disk' && !customPath.trim())}
            onClick={() => void handleConfirm()}
            className="px-3.5 py-1.5 rounded-lg text-xs font-medium bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 text-white transition-colors cursor-pointer"
          >
            {submitting
              ? 'Working…'
              : isMoveMode
                ? transferMode === 'copy'
                  ? 'Copy Here'
                  : 'Move Here'
                : 'Use This Folder'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
