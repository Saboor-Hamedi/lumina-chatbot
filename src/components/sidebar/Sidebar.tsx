import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Edit3,
  FileText,
  FileUp,
  Folder,
  FolderInput,
  FolderPlus,
  PenTool,
  Pin,
  Plus,
  SquarePen,
  Trash2,
  X,
} from 'lucide-react';
import { useShortcuts } from '../../contexts/ShortcutsContext';
import { apiJson } from '../../lib/apiClient';
import type { WorkspaceTab } from '../activitybar/Activitybar';
import type { ChatSessionRecord, PaperRecord } from '../../types/lumina';
import type {
  VaultFileEntry,
  VaultFilesPagePayload,
  VaultFolderEntry,
  VaultTreePayload,
} from '../../types/vault';

interface SidebarProps {
  activeTab: WorkspaceTab;
  sessions: ChatSessionRecord[];
  activeSessionId: number | null;
  width?: number;
  isDragging?: boolean;
  onSelectTab: (tab: WorkspaceTab) => void;
  onSelectSession: (session: ChatSessionRecord) => void;
  onCreateSession: () => void;
  onRenameSession: (sessionId: number, newTitle: string) => void;
  onTogglePinSession: (session: ChatSessionRecord) => void;
  onDeleteSession: (sessionId: number) => void;
  // Saved PDFs
  libraryPapers: PaperRecord[];
  activeLibraryPaperId?: string | null;
  onOpenLibraryPdf: (arxivId: string) => void;
  onOpenLibraryBrowse: () => void;
  // Local Canvas Vault
  vaultTree: VaultTreePayload | null;
  activeVaultFile: VaultFileEntry | null;
  onOpenVaultFile: (target: { relativePath?: string; absPath?: string }) => void;
  onCreateVaultDrawing: (folder?: string) => void;
  onCreateVaultFolder: (folderPath: string) => void;
  onRenameVaultEntry: (fromPath: string, newName: string) => void;
  onMoveVaultEntryDirect: (fromPath: string, targetFolder: string) => void;
  onRequestMoveVaultFile: (file: VaultFileEntry) => void;
  onDeleteVaultEntry: (relativePath: string) => void;
  onImportExcalidrawFile: (fileName: string, rawContent: string, folder?: string) => void;
}

const MIN_INNER_WIDTH = 220;
const VISIBLE_LIMIT = 8;

function isPdfPaper(paper: PaperRecord): boolean {
  return !paper.arxivId.startsWith('local-') && !paper.arxivId.startsWith('localdoc-');
}

/**
 * Clean, Claude-inspired minimalist sidebar with exactly three sections:
 *   1. Chats (agent sessions)
 *   2. Canvas (.canvas / vault drawings & folders)
 *   3. PDFs (saved offline PDFs)
 */
export const Sidebar = memo(function Sidebar({
  activeTab,
  sessions,
  activeSessionId,
  width = 244,
  isDragging = false,
  onSelectTab,
  onSelectSession,
  onCreateSession,
  onRenameSession,
  onTogglePinSession,
  onDeleteSession,
  libraryPapers,
  activeLibraryPaperId = null,
  onOpenLibraryPdf,
  onOpenLibraryBrowse,
  vaultTree,
  activeVaultFile,
  onOpenVaultFile,
  onCreateVaultDrawing,
  onCreateVaultFolder,
  onRenameVaultEntry,
  onMoveVaultEntryDirect,
  onRequestMoveVaultFile,
  onDeleteVaultEntry,
  onImportExcalidrawFile,
}: SidebarProps) {
  const { getShortcutLabel } = useShortcuts();

  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  // Chat inline rename
  const [editingSessionId, setEditingSessionId] = useState<number | null>(null);
  const [draftTitle, setDraftTitle] = useState('');

  // Canvas vault state
  const [collapsedFolders, setCollapsedFolders] = useState<Record<string, boolean>>({});
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [renamingVaultPath, setRenamingVaultPath] = useState<string | null>(null);
  const [vaultRenameDraft, setVaultRenameDraft] = useState('');
  const cancelVaultRenameRef = useRef(false);
  const [dragOverFolder, setDragOverFolder] = useState<string | null>(null);
  const [draggingVaultPath, setDraggingVaultPath] = useState<string | null>(null);
  const excalidrawInputRef = useRef<HTMLInputElement>(null);

  const [extraFolderFiles, setExtraFolderFiles] = useState<Record<string, VaultFileEntry[]>>({});
  const [loadingFolderPage, setLoadingFolderPage] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setExtraFolderFiles({});
    setLoadingFolderPage({});
  }, [vaultTree?.vaultRoot, vaultTree?.totalFiles]);

  const toggleSection = (key: string) =>
    setCollapsed((prev) => ({ ...prev, [key]: !prev[key] }));

  const toggleExpanded = (key: string) =>
    setExpanded((prev) => ({ ...prev, [key]: !prev[key] }));

  const orderedSessions = useMemo(() => {
    const pinned: ChatSessionRecord[] = [];
    const rest: ChatSessionRecord[] = [];
    for (const s of sessions) {
      if (s.pinned) pinned.push(s);
      else rest.push(s);
    }
    return [...pinned, ...rest];
  }, [sessions]);

  const pdfPapers = useMemo(() => libraryPapers.filter(isPdfPaper), [libraryPapers]);

  const mergedFilesByFolder = useMemo(() => {
    const map = new Map<string, VaultFileEntry[]>();
    const seenByFolder = new Map<string, Set<string>>();
    const addFile = (f: VaultFileEntry) => {
      const key = f.folder || '';
      let seen = seenByFolder.get(key);
      if (!seen) {
        seen = new Set<string>();
        seenByFolder.set(key, seen);
      }
      if (seen.has(f.relativePath)) return;
      seen.add(f.relativePath);
      const arr = map.get(key) ?? [];
      arr.push(f);
      map.set(key, arr);
    };
    for (const file of vaultTree?.files ?? []) addFile(file);
    for (const extras of Object.values(extraFolderFiles)) {
      for (const file of extras) addFile(file);
    }
    for (const arr of map.values()) {
      if (arr.length > 1) {
        arr.sort((a, b) =>
          (a.displayName || a.name).localeCompare(b.displayName || b.name, undefined, {
            numeric: true,
            sensitivity: 'base',
          })
        );
      }
    }
    return map;
  }, [extraFolderFiles, vaultTree?.files]);

  const loadMoreFolderFiles = useCallback(
    async (folderPath: string, currentCount: number) => {
      if (loadingFolderPage[folderPath]) return;
      setLoadingFolderPage((prev) => ({ ...prev, [folderPath]: true }));
      try {
        const qs = new URLSearchParams({
          folder: folderPath,
          offset: String(currentCount),
          limit: '100',
          withPreviews: '0',
        });
        const page = await apiJson<VaultFilesPagePayload>(`/api/vault/files?${qs.toString()}`);
        setExtraFolderFiles((prev) => {
          const existing = prev[folderPath] ?? [];
          const seen = new Set(existing.map((f) => f.relativePath));
          const merged = [...existing];
          for (const f of page.files) {
            if (!seen.has(f.relativePath)) {
              seen.add(f.relativePath);
              merged.push(f);
            }
          }
          return { ...prev, [folderPath]: merged };
        });
      } catch {
        // Non-fatal
      } finally {
        setLoadingFolderPage((prev) => ({ ...prev, [folderPath]: false }));
      }
    },
    [loadingFolderPage]
  );

  const beginSessionRename = (session: ChatSessionRecord) => {
    setEditingSessionId(session.id);
    setDraftTitle(session.title);
  };

  const commitSessionRename = (session: ChatSessionRecord) => {
    const trimmed = draftTitle.trim();
    setEditingSessionId(null);
    if (trimmed && trimmed !== session.title) {
      onRenameSession(session.id, trimmed);
    }
  };

  const beginVaultRename = (relativePath: string, currentDisplayName: string) => {
    cancelVaultRenameRef.current = false;
    setRenamingVaultPath(relativePath);
    setVaultRenameDraft(currentDisplayName);
  };

  const commitVaultRename = (fromPath: string, originalDisplayName: string) => {
    if (cancelVaultRenameRef.current) {
      cancelVaultRenameRef.current = false;
      setRenamingVaultPath(null);
      return;
    }
    const trimmed = vaultRenameDraft.trim();
    setRenamingVaultPath(null);
    if (trimmed && trimmed !== originalDisplayName) {
      onRenameVaultEntry(fromPath, trimmed);
    }
  };

  const commitNewFolder = () => {
    const trimmed = newFolderName.trim();
    setCreatingFolder(false);
    setNewFolderName('');
    if (trimmed) onCreateVaultFolder(trimmed);
  };

  const toggleFolder = (relPath: string, loadedCount: number, totalCount: number) => {
    const currentlyCollapsed = Boolean(collapsedFolders[relPath]);
    setCollapsedFolders((prev) => ({ ...prev, [relPath]: !prev[relPath] }));
    if (currentlyCollapsed && loadedCount === 0 && totalCount > 0) {
      void loadMoreFolderFiles(relPath, 0);
    }
  };

  const handleDropOnFolder = (e: React.DragEvent, targetFolder: string) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOverFolder(null);
    setDraggingVaultPath(null);
    const fromFolder = e.dataTransfer.getData('application/x-lumina-vault-folder');
    if (fromFolder) {
      if (
        fromFolder === targetFolder ||
        (targetFolder && targetFolder.startsWith(`${fromFolder}/`))
      ) {
        return;
      }
      const parentOfFrom = fromFolder.includes('/')
        ? fromFolder.slice(0, fromFolder.lastIndexOf('/'))
        : '';
      if (parentOfFrom === targetFolder) return;
      onMoveVaultEntryDirect(fromFolder, targetFolder);
      return;
    }
    const fromPath = e.dataTransfer.getData('application/x-lumina-vault-file');
    if (fromPath) onMoveVaultEntryDirect(fromPath, targetFolder);
  };

  const handleExcalidrawUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onImportExcalidrawFile(file.name, reader.result);
      }
    };
    reader.readAsText(file);
  };

  const innerWidth = Math.max(width, MIN_INNER_WIDTH);
  const vaultFolders = vaultTree?.folders ?? [];
  const rootDrawings = mergedFilesByFolder.get('') ?? [];

  const visibleSessions = expanded.chats
    ? orderedSessions
    : orderedSessions.slice(0, VISIBLE_LIMIT);
  const visibleRootDrawings = expanded.canvas
    ? rootDrawings
    : rootDrawings.slice(0, VISIBLE_LIMIT);
  const visiblePdfs = expanded.pdfs ? pdfPapers : pdfPapers.slice(0, VISIBLE_LIMIT);

  const renderCanvasRow = (file: VaultFileEntry, indented = false) => {
    const isActive =
      activeTab === 'draw' &&
      activeVaultFile &&
      (activeVaultFile.absPath === file.absPath || activeVaultFile.relativePath === file.relativePath);
    const isRenaming = renamingVaultPath === file.relativePath;

    return (
      <div
        key={file.relativePath}
        draggable={!isRenaming}
        onDragStart={(e) => {
          setDraggingVaultPath(file.relativePath);
          e.dataTransfer.setData('application/x-lumina-vault-file', file.relativePath);
          e.dataTransfer.effectAllowed = 'move';
        }}
        onDragEnd={() => {
          setDraggingVaultPath(null);
          setDragOverFolder(null);
        }}
        onClick={() => {
          if (isRenaming) return;
          onSelectTab('draw');
          onOpenVaultFile({ relativePath: file.relativePath, absPath: file.absPath });
        }}
        onDoubleClick={() => beginVaultRename(file.relativePath, file.displayName)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (isRenaming) return;
          if (e.key === 'F2') {
            e.preventDefault();
            beginVaultRename(file.relativePath, file.displayName);
          } else if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelectTab('draw');
            onOpenVaultFile({ relativePath: file.relativePath, absPath: file.absPath });
          }
        }}
        className={`group h-[34px] rounded-lg flex items-center justify-between gap-1.5 cursor-pointer transition-colors ${
          indented ? 'pl-6 pr-2' : 'px-2.5'
        } ${draggingVaultPath === file.relativePath ? 'opacity-40' : ''} ${
          isActive
            ? 'bg-black/[0.065] dark:bg-white/[0.09] text-[#111318] dark:text-[#F4F6FA] font-medium'
            : 'text-[#3B4252] dark:text-[#C8CDD8] hover:bg-black/[0.035] dark:hover:bg-white/[0.05]'
        }`}
      >
        {isRenaming ? (
          <input
            type="text"
            autoFocus
            value={vaultRenameDraft}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => setVaultRenameDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commitVaultRename(file.relativePath, file.displayName);
              } else if (e.key === 'Escape') {
                e.preventDefault();
                cancelVaultRenameRef.current = true;
                setRenamingVaultPath(null);
              }
            }}
            onBlur={() => commitVaultRename(file.relativePath, file.displayName)}
            className="flex-1 min-w-0 px-2 py-0.5 text-[12.5px] rounded-md bg-white dark:bg-[#101218] border border-black/20 dark:border-white/20 text-[#181B20] dark:text-[#ECEFF4] focus:outline-none"
          />
        ) : (
          <>
            <div className="min-w-0 flex-1 flex items-center gap-2">
              <PenTool
                className={`w-3.5 h-3.5 shrink-0 ${
                  isActive
                    ? 'text-[#181B20] dark:text-[#F4F6FA]'
                    : 'text-[#9098A9] dark:text-[#6E7687]'
                }`}
                strokeWidth={1.65}
              />
              <span className="text-[13px] truncate">{file.displayName}</span>
            </div>

            <div className="hidden group-hover:flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onRequestMoveVaultFile(file);
                }}
                title="Move"
                className="p-1 rounded text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4] cursor-pointer"
              >
                <FolderInput className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  beginVaultRename(file.relativePath, file.displayName);
                }}
                title="Rename"
                className="p-1 rounded text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4] cursor-pointer"
              >
                <Edit3 className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDeleteVaultEntry(file.relativePath);
                }}
                title="Delete"
                className="p-1 rounded text-[#8E95A5] hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          </>
        )}
      </div>
    );
  };

  const renderFolderBlock = (folder: VaultFolderEntry) => {
    const isCollapsed = Boolean(collapsedFolders[folder.relativePath]);
    const folderFiles = mergedFilesByFolder.get(folder.relativePath) ?? [];
    const totalCount = Math.max(folder.fileCount, folderFiles.length);
    const isRenaming = renamingVaultPath === folder.relativePath;
    const isDropTarget = dragOverFolder === folder.relativePath;
    const depth = Math.max(0, folder.relativePath.split('/').length - 1);

    return (
      <div key={folder.relativePath} className="space-y-0.5">
        <div
          draggable={!isRenaming}
          onDragStart={(e) => {
            setDraggingVaultPath(folder.relativePath);
            e.dataTransfer.setData('application/x-lumina-vault-folder', folder.relativePath);
            e.dataTransfer.effectAllowed = 'move';
          }}
          onDragEnd={() => {
            setDraggingVaultPath(null);
            setDragOverFolder(null);
          }}
          onDragOver={(e) => {
            if (
              draggingVaultPath &&
              (draggingVaultPath === folder.relativePath ||
                folder.relativePath.startsWith(`${draggingVaultPath}/`))
            ) {
              return;
            }
            e.preventDefault();
            e.stopPropagation();
            e.dataTransfer.dropEffect = 'move';
            if (dragOverFolder !== folder.relativePath) setDragOverFolder(folder.relativePath);
          }}
          onDragLeave={() => {
            if (dragOverFolder === folder.relativePath) setDragOverFolder(null);
          }}
          onDrop={(e) => handleDropOnFolder(e, folder.relativePath)}
          onClick={() => {
            if (!isRenaming) toggleFolder(folder.relativePath, folderFiles.length, totalCount);
          }}
          onDoubleClick={(e) => {
            e.stopPropagation();
            beginVaultRename(folder.relativePath, folder.name);
          }}
          style={{ paddingLeft: `${8 + Math.min(3, depth) * 10}px` }}
          className={`group h-[32px] pr-2 rounded-lg flex items-center justify-between gap-1.5 cursor-pointer transition-colors ${
            isDropTarget
              ? 'bg-black/[0.07] dark:bg-white/[0.1] ring-1 ring-black/15 dark:ring-white/20'
              : 'hover:bg-black/[0.035] dark:hover:bg-white/[0.05]'
          }`}
        >
          {isRenaming ? (
            <input
              type="text"
              autoFocus
              value={vaultRenameDraft}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => setVaultRenameDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitVaultRename(folder.relativePath, folder.name);
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  cancelVaultRenameRef.current = true;
                  setRenamingVaultPath(null);
                }
              }}
              onBlur={() => commitVaultRename(folder.relativePath, folder.name)}
              className="flex-1 min-w-0 px-2 py-0.5 text-[12.5px] rounded-md bg-white dark:bg-[#101218] border border-black/20 dark:border-white/20 text-[#181B20] dark:text-[#ECEFF4] focus:outline-none"
            />
          ) : (
            <>
              <div className="flex items-center gap-1.5 min-w-0 flex-1 text-[#4B5563] dark:text-[#A4ACB9]">
                {isCollapsed ? (
                  <ChevronRight className="w-3 h-3 shrink-0 opacity-60" />
                ) : (
                  <ChevronDown className="w-3 h-3 shrink-0 opacity-60" />
                )}
                <Folder className="w-3.5 h-3.5 shrink-0 opacity-70" strokeWidth={1.65} />
                <span className="text-[12.5px] font-medium truncate">{folder.name}</span>
              </div>

              <div className="hidden group-hover:flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectTab('draw');
                    onCreateVaultDrawing(folder.relativePath);
                  }}
                  title={`New canvas in ${folder.name}`}
                  className="p-1 rounded text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4] cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteVaultEntry(folder.relativePath);
                  }}
                  title="Delete folder"
                  className="p-1 rounded text-[#8E95A5] hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            </>
          )}
        </div>

        {!isCollapsed && (
          <div className="space-y-0.5">
            {folderFiles.map((file) => renderCanvasRow(file, true))}
            {totalCount > folderFiles.length && (
              <button
                type="button"
                disabled={Boolean(loadingFolderPage[folder.relativePath])}
                onClick={() => void loadMoreFolderFiles(folder.relativePath, folderFiles.length)}
                className="w-full pl-7 pr-2 py-1 text-left text-[11.5px] text-[#7A8291] hover:text-[#181B20] dark:hover:text-[#ECEFF4] cursor-pointer"
              >
                {loadingFolderPage[folder.relativePath]
                  ? 'Loading…'
                  : `More (${folderFiles.length}/${totalCount})`}
              </button>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <aside
      style={{ width: `${width}px` }}
      className={`lumina-island shrink-0 h-full overflow-hidden select-none ${
        isDragging ? '' : 'transition-[width] duration-150 ease-out'
      }`}
      aria-label="Sidebar"
    >
      <input
        ref={excalidrawInputRef}
        type="file"
        accept=".excalidraw,.json"
        onChange={handleExcalidrawUpload}
        className="hidden"
      />

      <div style={{ width: `${innerWidth}px` }} className="h-full flex flex-col">
        {/* Claude-style minimal New Chat button */}
        <div className="px-3 pt-3 pb-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              onSelectTab('chat');
              onCreateSession();
            }}
            data-lumina-tooltip="New chat"
            data-tooltip-shortcut={getShortcutLabel('newThread')}
            data-tooltip-side="right"
            className="group w-full h-9 px-2.5 rounded-lg text-[13px] font-medium text-[#181B20] dark:text-[#ECEFF4] hover:bg-black/[0.045] dark:hover:bg-white/[0.06] transition-colors flex items-center gap-2.5 whitespace-nowrap cursor-pointer"
          >
            <SquarePen
              className="w-4 h-4 text-[#525A69] dark:text-[#9CA5B8] group-hover:text-[#181B20] dark:group-hover:text-[#ECEFF4] transition-colors shrink-0"
              strokeWidth={1.75}
            />
            <span>New chat</span>
          </button>
        </div>

        {/* Clean 3-section vertical flow */}
        <div className="flex-1 min-h-0 overflow-y-auto island-scroll px-3 pb-4 space-y-4">
          {/* 1. CHATS (Agent Sessions) */}
          <section aria-label="Chats">
            <div className="group/hdr flex items-center justify-between px-2 py-1">
              <button
                type="button"
                onClick={() => toggleSection('chats')}
                className="flex items-center gap-1 text-[11.5px] font-medium text-[#7A8291] dark:text-[#7D8596] hover:text-[#181B20] dark:hover:text-[#ECEFF4] transition-colors cursor-pointer"
              >
                <span>Chats</span>
                {collapsed.chats && <ChevronRight className="w-3 h-3 opacity-70" />}
              </button>

              <button
                type="button"
                onClick={() => {
                  onSelectTab('chat');
                  onCreateSession();
                }}
                title="New chat"
                className="p-1 rounded text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4] opacity-0 group-hover/hdr:opacity-100 focus:opacity-100 transition-opacity cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>

            {!collapsed.chats && (
              <div className="mt-0.5 space-y-0.5">
                {orderedSessions.length === 0 ? (
                  <button
                    type="button"
                    onClick={() => {
                      onSelectTab('chat');
                      onCreateSession();
                    }}
                    className="w-full h-[32px] px-2.5 rounded-lg text-left text-[12.5px] text-[#8E95A5] hover:text-[#3B4252] dark:hover:text-[#C8CDD8] hover:bg-black/[0.03] dark:hover:bg-white/[0.04] transition-colors cursor-pointer"
                  >
                    Start a conversation
                  </button>
                ) : (
                  <>
                    {visibleSessions.map((session) => {
                      const isSelected = activeTab === 'chat' && activeSessionId === session.id;
                      const isEditing = editingSessionId === session.id;

                      return (
                        <div
                          key={session.id}
                          onClick={() => {
                            if (isEditing) return;
                            onSelectTab('chat');
                            onSelectSession(session);
                          }}
                          onDoubleClick={() => beginSessionRename(session)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (isEditing) return;
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              onSelectTab('chat');
                              onSelectSession(session);
                            }
                          }}
                          className={`group h-[34px] px-2.5 rounded-lg flex items-center justify-between gap-1.5 cursor-pointer transition-colors ${
                            isSelected
                              ? 'bg-black/[0.065] dark:bg-white/[0.09] text-[#111318] dark:text-[#F4F6FA] font-medium'
                              : 'text-[#3B4252] dark:text-[#C8CDD8] hover:bg-black/[0.035] dark:hover:bg-white/[0.05]'
                          }`}
                        >
                          {isEditing ? (
                            <input
                              type="text"
                              autoFocus
                              value={draftTitle}
                              onClick={(e) => e.stopPropagation()}
                              onChange={(e) => setDraftTitle(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  commitSessionRename(session);
                                } else if (e.key === 'Escape') {
                                  e.preventDefault();
                                  setEditingSessionId(null);
                                }
                              }}
                              onBlur={() => commitSessionRename(session)}
                              className="flex-1 min-w-0 px-2 py-0.5 text-[12.5px] rounded-md bg-white dark:bg-[#101218] border border-black/20 dark:border-white/20 text-[#181B20] dark:text-[#ECEFF4] focus:outline-none"
                            />
                          ) : (
                            <>
                              <div className="min-w-0 flex-1 flex items-center gap-1.5">
                                {session.pinned && (
                                  <Pin className="w-3 h-3 text-[#2563EB] dark:text-[#60A5FA] shrink-0" />
                                )}
                                <span className="text-[13px] truncate">{session.title}</span>
                              </div>

                              <div className="hidden group-hover:flex items-center gap-0.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    beginSessionRename(session);
                                  }}
                                  title="Rename"
                                  className="p-1 rounded text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4] cursor-pointer"
                                >
                                  <Edit3 className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onTogglePinSession(session);
                                  }}
                                  title={session.pinned ? 'Unpin' : 'Pin'}
                                  className="p-1 rounded text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4] cursor-pointer"
                                >
                                  <Pin className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onDeleteSession(session.id);
                                  }}
                                  title="Delete"
                                  className="p-1 rounded text-[#8E95A5] hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      );
                    })}

                    {orderedSessions.length > VISIBLE_LIMIT && (
                      <button
                        type="button"
                        onClick={() => toggleExpanded('chats')}
                        className="w-full px-2.5 py-1 text-left text-[11.5px] text-[#7A8291] dark:text-[#7D8596] hover:text-[#181B20] dark:hover:text-[#ECEFF4] cursor-pointer"
                      >
                        {expanded.chats ? 'Show less' : `View all (${orderedSessions.length})`}
                      </button>
                    )}
                  </>
                )}
              </div>
            )}
          </section>

          {/* 2. CANVAS (.canvas / Vault Diagrams) */}
          <section
            aria-label="Canvas"
            onDragOver={(e) => {
              const hasVaultDrag =
                e.dataTransfer.types.includes('application/x-lumina-vault-file') ||
                e.dataTransfer.types.includes('application/x-lumina-vault-folder');
              if (hasVaultDrag) {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                if (dragOverFolder === null) setDragOverFolder('');
              }
            }}
            onDragLeave={(e) => {
              if (e.currentTarget === e.target && dragOverFolder === '') {
                setDragOverFolder(null);
              }
            }}
            onDrop={(e) => {
              if (dragOverFolder === '') handleDropOnFolder(e, '');
            }}
            className={`pt-3.5 border-t border-black/[0.05] dark:border-white/[0.06] transition-colors ${
              dragOverFolder === '' ? 'bg-black/[0.04] dark:bg-white/[0.05] rounded-lg' : ''
            }`}
          >
            <div className="group/hdr flex items-center justify-between px-2 py-1">
              <button
                type="button"
                onClick={() => toggleSection('canvas')}
                className="flex items-center gap-1 text-[11.5px] font-medium text-[#7A8291] dark:text-[#7D8596] hover:text-[#181B20] dark:hover:text-[#ECEFF4] transition-colors cursor-pointer"
              >
                <span>Canvas</span>
                {collapsed.canvas && <ChevronRight className="w-3 h-3 opacity-70" />}
              </button>

              <div className="flex items-center gap-0.5 opacity-0 group-hover/hdr:opacity-100 focus-within:opacity-100 transition-opacity">
                <button
                  type="button"
                  onClick={() => {
                    onSelectTab('draw');
                    onCreateVaultDrawing('');
                  }}
                  title="New canvas"
                  className="p-1 rounded text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4] cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCollapsed((prev) => ({ ...prev, canvas: false }));
                    setCreatingFolder((v) => !v);
                  }}
                  title="New folder"
                  className="p-1 rounded text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4] cursor-pointer"
                >
                  <FolderPlus className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => excalidrawInputRef.current?.click()}
                  title="Import .excalidraw"
                  className="p-1 rounded text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4] cursor-pointer"
                >
                  <FileUp className="w-3 h-3" />
                </button>
              </div>
            </div>

            {!collapsed.canvas && (
              <div className="mt-0.5 space-y-0.5">
                {creatingFolder && (
                  <div className="px-1 pb-1.5 flex items-center gap-1">
                    <input
                      type="text"
                      autoFocus
                      value={newFolderName}
                      onChange={(e) => setNewFolderName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          commitNewFolder();
                        } else if (e.key === 'Escape') {
                          e.preventDefault();
                          setCreatingFolder(false);
                          setNewFolderName('');
                        }
                      }}
                      placeholder="Folder name…"
                      className="flex-1 min-w-0 px-2 py-1 text-xs rounded-md bg-black/[0.04] dark:bg-white/[0.06] border border-black/15 dark:border-white/15 text-[#181B20] dark:text-[#ECEFF4] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={commitNewFolder}
                      title="Create"
                      className="p-1 rounded text-[#181B20] dark:text-[#ECEFF4] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCreatingFolder(false);
                        setNewFolderName('');
                      }}
                      title="Cancel"
                      className="p-1 rounded text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4] cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {vaultFolders.length === 0 && rootDrawings.length === 0 ? (
                  <button
                    type="button"
                    onClick={() => {
                      onSelectTab('draw');
                      onCreateVaultDrawing('');
                    }}
                    className="w-full h-[32px] px-2.5 rounded-lg flex items-center gap-2 text-left text-[12.5px] text-[#8E95A5] hover:text-[#3B4252] dark:hover:text-[#C8CDD8] hover:bg-black/[0.03] dark:hover:bg-white/[0.04] transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 shrink-0 opacity-75" />
                    <span>New canvas</span>
                  </button>
                ) : (
                  <>
                    {vaultFolders.map((folder) => renderFolderBlock(folder))}
                    {visibleRootDrawings.map((file) => renderCanvasRow(file, false))}
                    {rootDrawings.length > VISIBLE_LIMIT && (
                      <button
                        type="button"
                        onClick={() => toggleExpanded('canvas')}
                        className="w-full px-2.5 py-1 text-left text-[11.5px] text-[#7A8291] dark:text-[#7D8596] hover:text-[#181B20] dark:hover:text-[#ECEFF4] cursor-pointer"
                      >
                        {expanded.canvas ? 'Show less' : `View all (${rootDrawings.length})`}
                      </button>
                    )}
                  </>
                )}
              </div>
            )}
          </section>

          {/* 3. PDFs (Saved Offline PDFs) */}
          <section
            aria-label="PDFs"
            className="pt-3.5 border-t border-black/[0.05] dark:border-white/[0.06]"
          >
            <div className="group/hdr flex items-center justify-between px-2 py-1">
              <button
                type="button"
                onClick={() => toggleSection('pdfs')}
                className="flex items-center gap-1 text-[11.5px] font-medium text-[#7A8291] dark:text-[#7D8596] hover:text-[#181B20] dark:hover:text-[#ECEFF4] transition-colors cursor-pointer"
              >
                <span>PDFs</span>
                {collapsed.pdfs && <ChevronRight className="w-3 h-3 opacity-70" />}
              </button>

              <button
                type="button"
                onClick={onOpenLibraryBrowse}
                title="Browse or upload PDFs"
                className="p-1 rounded text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4] opacity-0 group-hover/hdr:opacity-100 focus:opacity-100 transition-opacity cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>

            {!collapsed.pdfs && (
              <div className="mt-0.5 space-y-0.5">
                {pdfPapers.length === 0 ? (
                  <button
                    type="button"
                    onClick={onOpenLibraryBrowse}
                    className="w-full h-[32px] px-2.5 rounded-lg flex items-center gap-2 text-left text-[12.5px] text-[#8E95A5] hover:text-[#3B4252] dark:hover:text-[#C8CDD8] hover:bg-black/[0.03] dark:hover:bg-white/[0.04] transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 shrink-0 opacity-75" />
                    <span>Add PDF</span>
                  </button>
                ) : (
                  <>
                    {visiblePdfs.map((paper) => {
                      const isActive =
                        activeTab === 'library' && activeLibraryPaperId === paper.arxivId;
                      return (
                        <button
                          key={paper.id}
                          type="button"
                          onClick={() => onOpenLibraryPdf(paper.arxivId)}
                          title={paper.title}
                          className={`w-full h-[34px] px-2.5 rounded-lg flex items-center gap-2 text-left transition-colors cursor-pointer ${
                            isActive
                              ? 'bg-black/[0.065] dark:bg-white/[0.09] text-[#111318] dark:text-[#F4F6FA] font-medium'
                              : 'text-[#3B4252] dark:text-[#C8CDD8] hover:bg-black/[0.035] dark:hover:bg-white/[0.05]'
                          }`}
                        >
                          <FileText
                            className={`w-3.5 h-3.5 shrink-0 ${
                              isActive
                                ? 'text-[#181B20] dark:text-[#F4F6FA]'
                                : 'text-[#9098A9] dark:text-[#6E7687]'
                            }`}
                            strokeWidth={1.65}
                          />
                          <span className="text-[13px] truncate flex-1">{paper.title}</span>
                        </button>
                      );
                    })}
                    {pdfPapers.length > VISIBLE_LIMIT && (
                      <button
                        type="button"
                        onClick={() => toggleExpanded('pdfs')}
                        className="w-full px-2.5 py-1 text-left text-[11.5px] text-[#7A8291] dark:text-[#7D8596] hover:text-[#181B20] dark:hover:text-[#ECEFF4] cursor-pointer"
                      >
                        {expanded.pdfs ? 'Show less' : `View all (${pdfPapers.length})`}
                      </button>
                    )}
                  </>
                )}
              </div>
            )}
          </section>
        </div>
      </div>
    </aside>
  );
});
