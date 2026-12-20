import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Edit3,
  FileText,
  FileUp,
  Folder,
  FolderInput,
  FolderPlus,
  PenTool,
  Pin,
  Plus,
  Presentation,
  Search,
  SquarePen,
  Trash2,
  X,
} from 'lucide-react';
import { useShortcuts } from '../../contexts/ShortcutsContext';
import { apiJson } from '../../lib/apiClient';
import type { WorkspaceTab } from '../activitybar/Activitybar';
import type { ChatSessionRecord, PaperRecord } from '../../types/lumina';
import type { SlideVaultSummary } from '../../lumina-slides/slideTypes';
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
  // Local 3D Studio Vault
  active3DVaultFile?: VaultFileEntry | null;
  onOpenVault3DFile?: (target: { relativePath?: string; absPath?: string }) => void;
  onCreateVault3DScene?: () => void;
  onDuplicateVault3DFile?: (file: VaultFileEntry) => void;
  onImport3DFile?: (fileName: string, rawContent: string) => void;
  // Saved Presentations (PPT) Vault
  slideVaultDecks?: SlideVaultSummary[];
  activeSlideDeckId?: string | null;
  onOpenSlideDeckFromSidebar?: (deckId: string) => void;
  onCreateNewSlideDeck?: () => void;
  onRenameSlideDeck?: (deckId: string, newTitle: string) => void;
  onDuplicateSlideDeck?: (deckId: string) => void;
  onDeleteSlideDeck?: (deckId: string) => void;
  onImportSlideFile?: (file: File) => void;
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
  active3DVaultFile = null,
  onOpenVault3DFile,
  onCreateVault3DScene,
  onDuplicateVault3DFile,
  onImport3DFile,
  slideVaultDecks = [],
  activeSlideDeckId = null,
  onOpenSlideDeckFromSidebar,
  onCreateNewSlideDeck,
  onRenameSlideDeck,
  onDuplicateSlideDeck,
  onDeleteSlideDeck,
  onImportSlideFile,
}: SidebarProps) {
  const { getShortcutLabel, getShortcutTokens } = useShortcuts();
  const newChatTokens = getShortcutTokens('newThread');

  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [filterQuery, setFilterQuery] = useState('');
  const normalizedFilter = filterQuery.trim().toLowerCase();
  const isFiltering = normalizedFilter.length > 0;

  // Chat inline rename
  const [editingSessionId, setEditingSessionId] = useState<number | null>(null);
  const [draftTitle, setDraftTitle] = useState('');

  // Slide deck inline rename
  const [renamingSlideId, setRenamingSlideId] = useState<string | null>(null);
  const [slideRenameDraft, setSlideRenameDraft] = useState('');
  const cancelSlideRenameRef = useRef(false);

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
  const studio3DInputRef = useRef<HTMLInputElement>(null);
  const slideImportInputRef = useRef<HTMLInputElement>(null);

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
      if (f.format === 'lumina3d') return;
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

  const studio3DProjects = useMemo(() => {
    const list: VaultFileEntry[] = [];
    const seen = new Set<string>();
    const push3D = (f: VaultFileEntry) => {
      if (f.format !== 'lumina3d') return;
      if (seen.has(f.relativePath)) return;
      seen.add(f.relativePath);
      list.push(f);
    };
    for (const file of vaultTree?.files ?? []) push3D(file);
    for (const extras of Object.values(extraFolderFiles)) {
      for (const file of extras) push3D(file);
    }
    list.sort((a, b) =>
      (a.displayName || a.name).localeCompare(b.displayName || b.name, undefined, {
        numeric: true,
        sensitivity: 'base',
      })
    );
    return list;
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

  const beginSlideRename = (deckId: string, currentTitle: string) => {
    cancelSlideRenameRef.current = false;
    setRenamingSlideId(deckId);
    setSlideRenameDraft(currentTitle);
  };

  const commitSlideRename = (deckId: string, originalTitle: string) => {
    if (cancelSlideRenameRef.current) {
      cancelSlideRenameRef.current = false;
      setRenamingSlideId(null);
      return;
    }
    const trimmed = slideRenameDraft.trim();
    setRenamingSlideId(null);
    if (trimmed && trimmed !== originalTitle) {
      onRenameSlideDeck?.(deckId, trimmed);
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

  const handle3DUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onImport3DFile) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onImport3DFile(file.name, reader.result);
      }
    };
    reader.readAsText(file);
  };

  const innerWidth = Math.max(width, MIN_INNER_WIDTH);
  const vaultFolders = useMemo(
    () =>
      (vaultTree?.folders ?? []).filter((folder) => {
        const rel = folder.relativePath.toLowerCase();
        return (
          rel !== 'lumina-3d' &&
          !rel.startsWith('lumina-3d/') &&
          rel !== '3d studio' &&
          !rel.startsWith('3d studio/') &&
          rel !== 'lumina-ppt' &&
          !rel.startsWith('lumina-ppt/') &&
          rel !== 'presentations' &&
          !rel.startsWith('presentations/')
        );
      }),
    [vaultTree?.folders]
  );
  const rootDrawings = mergedFilesByFolder.get('') ?? [];

  const filteredSessions = useMemo(() => {
    if (!isFiltering) return orderedSessions;
    return orderedSessions.filter((s) => s.title.toLowerCase().includes(normalizedFilter));
  }, [isFiltering, normalizedFilter, orderedSessions]);

  const filteredRootDrawings = useMemo(() => {
    if (!isFiltering) return rootDrawings;
    return rootDrawings.filter((f) =>
      `${f.displayName} ${f.name} ${f.folder}`.toLowerCase().includes(normalizedFilter)
    );
  }, [isFiltering, normalizedFilter, rootDrawings]);

  const filteredVaultFolders = useMemo(() => {
    if (!isFiltering) return vaultFolders;
    return vaultFolders.filter((folder) => {
      if (folder.name.toLowerCase().includes(normalizedFilter)) return true;
      const files = mergedFilesByFolder.get(folder.relativePath) ?? [];
      return files.some((f) =>
        `${f.displayName} ${f.name}`.toLowerCase().includes(normalizedFilter)
      );
    });
  }, [isFiltering, mergedFilesByFolder, normalizedFilter, vaultFolders]);

  const filtered3DProjects = useMemo(() => {
    if (!isFiltering) return studio3DProjects;
    return studio3DProjects.filter((f) =>
      `${f.displayName} ${f.name}`.toLowerCase().includes(normalizedFilter)
    );
  }, [isFiltering, normalizedFilter, studio3DProjects]);

  const filteredSlideDecks = useMemo(() => {
    if (!isFiltering) return slideVaultDecks;
    return slideVaultDecks.filter((d) => d.title.toLowerCase().includes(normalizedFilter));
  }, [isFiltering, normalizedFilter, slideVaultDecks]);

  const filteredPdfs = useMemo(() => {
    if (!isFiltering) return pdfPapers;
    return pdfPapers.filter((p) =>
      `${p.title} ${p.arxivId}`.toLowerCase().includes(normalizedFilter)
    );
  }, [isFiltering, normalizedFilter, pdfPapers]);

  const visibleSessions =
    isFiltering || expanded.chats
      ? filteredSessions
      : filteredSessions.slice(0, VISIBLE_LIMIT);
  const visibleRootDrawings =
    isFiltering || expanded.canvas
      ? filteredRootDrawings
      : filteredRootDrawings.slice(0, VISIBLE_LIMIT);
  const visible3DProjects =
    isFiltering || expanded.studio3d
      ? filtered3DProjects
      : filtered3DProjects.slice(0, VISIBLE_LIMIT);
  const visibleSlideDecks =
    isFiltering || expanded.slides
      ? filteredSlideDecks
      : filteredSlideDecks.slice(0, VISIBLE_LIMIT);
  const visiblePdfs =
    isFiltering || expanded.pdfs ? filteredPdfs : filteredPdfs.slice(0, VISIBLE_LIMIT);

  const totalFilteredMatches =
    filteredSessions.length +
    filteredRootDrawings.length +
    filteredVaultFolders.length +
    filtered3DProjects.length +
    filteredSlideDecks.length +
    filteredPdfs.length;

  const renderSlideDeckRow = (item: SlideVaultSummary) => {
    const isActive = activeTab === 'slides' && activeSlideDeckId === item.id;
    const isRenaming = renamingSlideId === item.id;

    return (
      <div
        key={item.id}
        onClick={() => {
          if (isRenaming) return;
          onSelectTab('slides');
          onOpenSlideDeckFromSidebar?.(item.id);
        }}
        onDoubleClick={() => beginSlideRename(item.id, item.title)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (isRenaming) return;
          if (e.key === 'F2') {
            e.preventDefault();
            beginSlideRename(item.id, item.title);
          } else if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelectTab('slides');
            onOpenSlideDeckFromSidebar?.(item.id);
          }
        }}
        title={`${item.title} (${item.slideCount} slides)`}
        className={`group relative h-[32px] px-2.5 rounded-[8px] flex items-center gap-2 cursor-pointer transition-colors duration-150 ${
          isActive
            ? 'bg-black/[0.065] dark:bg-white/[0.085] text-[#111318] dark:text-[#F4F6FA] font-medium'
            : 'text-[#3F4756] dark:text-[#B9C0CE] hover:bg-black/[0.04] dark:hover:bg-white/[0.05] hover:text-[#111318] dark:hover:text-[#F4F6FA]'
        }`}
      >
        {isRenaming ? (
          <input
            type="text"
            autoFocus
            value={slideRenameDraft}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => setSlideRenameDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commitSlideRename(item.id, item.title);
              } else if (e.key === 'Escape') {
                e.preventDefault();
                cancelSlideRenameRef.current = true;
                setRenamingSlideId(null);
              }
            }}
            onBlur={() => commitSlideRename(item.id, item.title)}
            className="flex-1 min-w-0 h-[24px] px-2 text-[12px] rounded-[6px] bg-white dark:bg-[#0F1117] border border-[#2563EB]/50 dark:border-[#60A5FA]/50 ring-2 ring-[#2563EB]/15 text-[#181B20] dark:text-[#ECEFF4] focus:outline-none"
          />
        ) : (
          <>
            <Presentation
              className={`w-3.5 h-3.5 shrink-0 transition-colors ${
                isActive
                  ? 'text-[#2563EB] dark:text-[#60A5FA]'
                  : 'text-[#8D95A5] dark:text-[#636C7E] group-hover:text-[#525A69] dark:group-hover:text-[#9CA3B4]'
              }`}
              strokeWidth={1.75}
            />
            <span className="text-[12.5px] leading-none truncate flex-1">{item.title}</span>
            <span className="text-[10px] font-mono tabular-nums text-[#949CAE] dark:text-[#646D80] group-hover:opacity-0 transition-opacity shrink-0">
              {item.slideCount}
            </span>

            <div
              className={`absolute right-1 top-1/2 -translate-y-1/2 hidden group-hover:flex items-center gap-0.5 pl-4 rounded-r-[7px] ${
                isActive
                  ? 'bg-gradient-to-l from-[#E4E8F0] via-[#E4E8F0]/95 to-transparent dark:from-[#222735] dark:via-[#222735]/95'
                  : 'bg-gradient-to-l from-[#EAEFF6] via-[#EAEFF6]/95 to-transparent dark:from-[#1B1F2B] dark:via-[#1B1F2B]/95'
              }`}
            >
              {onDuplicateSlideDeck && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDuplicateSlideDeck(item.id);
                  }}
                  title="Duplicate presentation"
                  className="w-6 h-6 rounded-[6px] flex items-center justify-center text-[#7A8291] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.06] dark:hover:bg-white/[0.1] transition-colors cursor-pointer"
                >
                  <Copy className="w-3 h-3" />
                </button>
              )}
              {onRenameSlideDeck && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    beginSlideRename(item.id, item.title);
                  }}
                  title="Rename"
                  className="w-6 h-6 rounded-[6px] flex items-center justify-center text-[#7A8291] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.06] dark:hover:bg-white/[0.1] transition-colors cursor-pointer"
                >
                  <Edit3 className="w-3 h-3" />
                </button>
              )}
              {onDeleteSlideDeck && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteSlideDeck(item.id);
                  }}
                  title="Delete"
                  className="w-6 h-6 rounded-[6px] flex items-center justify-center text-[#7A8291] hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              )}
            </div>
          </>
        )}
      </div>
    );
  };

  const render3DProjectRow = (file: VaultFileEntry) => {
    const isActive =
      activeTab === 'studio3d' &&
      active3DVaultFile &&
      (active3DVaultFile.absPath === file.absPath ||
        active3DVaultFile.relativePath === file.relativePath);
    const isRenaming = renamingVaultPath === file.relativePath;

    return (
      <div
        key={file.relativePath}
        onClick={() => {
          if (isRenaming) return;
          onSelectTab('studio3d');
          onOpenVault3DFile?.({ relativePath: file.relativePath, absPath: file.absPath });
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
            onSelectTab('studio3d');
            onOpenVault3DFile?.({ relativePath: file.relativePath, absPath: file.absPath });
          }
        }}
        className={`group relative h-[32px] px-2.5 rounded-[8px] flex items-center gap-2 cursor-pointer transition-colors duration-150 ${
          isActive
            ? 'bg-black/[0.065] dark:bg-white/[0.085] text-[#111318] dark:text-[#F4F6FA] font-medium'
            : 'text-[#3F4756] dark:text-[#B9C0CE] hover:bg-black/[0.04] dark:hover:bg-white/[0.05] hover:text-[#111318] dark:hover:text-[#F4F6FA]'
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
            className="flex-1 min-w-0 h-[24px] px-2 text-[12px] rounded-[6px] bg-white dark:bg-[#0F1117] border border-[#2563EB]/50 dark:border-[#60A5FA]/50 ring-2 ring-[#2563EB]/15 text-[#181B20] dark:text-[#ECEFF4] focus:outline-none"
          />
        ) : (
          <>
            {file.thumbnail ? (
              <img
                src={file.thumbnail}
                alt=""
                loading="lazy"
                className="w-[24px] h-[17px] rounded-[4px] object-cover shrink-0 border border-black/[0.1] dark:border-white/[0.12] bg-black/[0.04] dark:bg-white/[0.06]"
              />
            ) : (
              <Box
                className={`w-3.5 h-3.5 shrink-0 transition-colors ${
                  isActive
                    ? 'text-[#2563EB] dark:text-[#60A5FA]'
                    : 'text-[#8D95A5] dark:text-[#636C7E] group-hover:text-[#525A69] dark:group-hover:text-[#9CA3B4]'
                }`}
                strokeWidth={1.75}
              />
            )}
            <span className="text-[12.5px] leading-none truncate flex-1">{file.displayName}</span>
            {typeof file.elementCount === 'number' && file.elementCount > 0 && (
              <span className="text-[10px] font-mono tabular-nums text-[#949CAE] dark:text-[#646D80] group-hover:opacity-0 transition-opacity shrink-0">
                {file.elementCount}
              </span>
            )}

            <div
              className={`absolute right-1 top-1/2 -translate-y-1/2 hidden group-hover:flex items-center gap-0.5 pl-4 rounded-r-[7px] ${
                isActive
                  ? 'bg-gradient-to-l from-[#E4E8F0] via-[#E4E8F0]/95 to-transparent dark:from-[#222735] dark:via-[#222735]/95'
                  : 'bg-gradient-to-l from-[#EAEFF6] via-[#EAEFF6]/95 to-transparent dark:from-[#1B1F2B] dark:via-[#1B1F2B]/95'
              }`}
            >
              {onDuplicateVault3DFile && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDuplicateVault3DFile(file);
                  }}
                  title="Duplicate 3D project"
                  className="w-6 h-6 rounded-[6px] flex items-center justify-center text-[#7A8291] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.06] dark:hover:bg-white/[0.1] transition-colors cursor-pointer"
                >
                  <Copy className="w-3 h-3" />
                </button>
              )}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  beginVaultRename(file.relativePath, file.displayName);
                }}
                title="Rename"
                className="w-6 h-6 rounded-[6px] flex items-center justify-center text-[#7A8291] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.06] dark:hover:bg-white/[0.1] transition-colors cursor-pointer"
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
                className="w-6 h-6 rounded-[6px] flex items-center justify-center text-[#7A8291] hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          </>
        )}
      </div>
    );
  };

  const renderCanvasRow = (file: VaultFileEntry) => {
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
        className={`group relative h-[32px] px-2.5 rounded-[8px] flex items-center gap-2 cursor-pointer transition-colors duration-150 ${
          draggingVaultPath === file.relativePath ? 'opacity-40' : ''
        } ${
          isActive
            ? 'bg-black/[0.065] dark:bg-white/[0.085] text-[#111318] dark:text-[#F4F6FA] font-medium'
            : 'text-[#3F4756] dark:text-[#B9C0CE] hover:bg-black/[0.04] dark:hover:bg-white/[0.05] hover:text-[#111318] dark:hover:text-[#F4F6FA]'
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
            className="flex-1 min-w-0 h-[24px] px-2 text-[12px] rounded-[6px] bg-white dark:bg-[#0F1117] border border-[#2563EB]/50 dark:border-[#60A5FA]/50 ring-2 ring-[#2563EB]/15 text-[#181B20] dark:text-[#ECEFF4] focus:outline-none"
          />
        ) : (
          <>
            <PenTool
              className={`w-3.5 h-3.5 shrink-0 transition-colors ${
                isActive
                  ? 'text-[#2563EB] dark:text-[#60A5FA]'
                  : 'text-[#8D95A5] dark:text-[#636C7E] group-hover:text-[#525A69] dark:group-hover:text-[#9CA3B4]'
              }`}
              strokeWidth={1.7}
            />
            <span className="text-[12.5px] leading-none truncate flex-1">{file.displayName}</span>

            <div
              className={`absolute right-1 top-1/2 -translate-y-1/2 hidden group-hover:flex items-center gap-0.5 pl-4 rounded-r-[7px] ${
                isActive
                  ? 'bg-gradient-to-l from-[#E4E8F0] via-[#E4E8F0]/95 to-transparent dark:from-[#222735] dark:via-[#222735]/95'
                  : 'bg-gradient-to-l from-[#EAEFF6] via-[#EAEFF6]/95 to-transparent dark:from-[#1B1F2B] dark:via-[#1B1F2B]/95'
              }`}
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onRequestMoveVaultFile(file);
                }}
                title="Move"
                className="w-6 h-6 rounded-[6px] flex items-center justify-center text-[#7A8291] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.06] dark:hover:bg-white/[0.1] transition-colors cursor-pointer"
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
                className="w-6 h-6 rounded-[6px] flex items-center justify-center text-[#7A8291] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.06] dark:hover:bg-white/[0.1] transition-colors cursor-pointer"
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
                className="w-6 h-6 rounded-[6px] flex items-center justify-center text-[#7A8291] hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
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
    const isCollapsed = isFiltering ? false : Boolean(collapsedFolders[folder.relativePath]);
    const rawFolderFiles = mergedFilesByFolder.get(folder.relativePath) ?? [];
    const folderFiles = isFiltering
      ? rawFolderFiles.filter((f) =>
          `${f.displayName} ${f.name} ${folder.name}`.toLowerCase().includes(normalizedFilter)
        )
      : rawFolderFiles;
    const totalCount = Math.max(folder.fileCount, rawFolderFiles.length);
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
          className={`group h-[30px] pr-1.5 rounded-[8px] flex items-center justify-between gap-1.5 cursor-pointer transition-colors ${
            isDropTarget
              ? 'bg-[#2563EB]/[0.08] dark:bg-[#3B82F6]/[0.16] ring-1 ring-[#2563EB]/30'
              : 'hover:bg-black/[0.04] dark:hover:bg-white/[0.05]'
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
              className="flex-1 min-w-0 h-[24px] px-2 text-[12px] rounded-[6px] bg-white dark:bg-[#0F1117] border border-[#2563EB]/50 dark:border-[#60A5FA]/50 ring-2 ring-[#2563EB]/15 text-[#181B20] dark:text-[#ECEFF4] focus:outline-none"
            />
          ) : (
            <>
              <div className="flex items-center gap-1.5 min-w-0 flex-1 text-[#4B5563] dark:text-[#9CA3B4] group-hover:text-[#181B20] dark:group-hover:text-[#ECEFF4] transition-colors">
                {isCollapsed ? (
                  <ChevronRight className="w-3 h-3 shrink-0 opacity-60" />
                ) : (
                  <ChevronDown className="w-3 h-3 shrink-0 opacity-60" />
                )}
                <Folder className="w-3.5 h-3.5 shrink-0 opacity-75" strokeWidth={1.7} />
                <span className="text-[12.5px] font-medium leading-none truncate">{folder.name}</span>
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
                  className="w-6 h-6 rounded-[6px] flex items-center justify-center text-[#7A8291] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.06] dark:hover:bg-white/[0.1] transition-colors cursor-pointer"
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
                  className="w-6 h-6 rounded-[6px] flex items-center justify-center text-[#7A8291] hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            </>
          )}
        </div>

        {!isCollapsed && (
          <div className="ml-3.5 pl-2 border-l border-black/[0.07] dark:border-white/[0.08] space-y-0.5">
            {folderFiles.map((file) => renderCanvasRow(file))}
            {totalCount > folderFiles.length && (
              <button
                type="button"
                disabled={Boolean(loadingFolderPage[folder.relativePath])}
                onClick={() => void loadMoreFolderFiles(folder.relativePath, folderFiles.length)}
                className="w-full px-2 py-1 text-left text-[11.5px] text-[#7A8291] hover:text-[#181B20] dark:hover:text-[#ECEFF4] cursor-pointer"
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
      className={`lumina-sidebar-island shrink-0 h-full overflow-hidden select-none ${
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
      <input
        ref={studio3DInputRef}
        type="file"
        accept=".lumina3d.json,.json"
        onChange={handle3DUpload}
        className="hidden"
      />
      <input
        ref={slideImportInputRef}
        type="file"
        accept=".pptx,.ppt,.md,.markdown,.txt,.json"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file && onImportSlideFile) onImportSlideFile(file);
        }}
        className="hidden"
      />

      <div style={{ width: `${innerWidth}px` }} className="h-full flex flex-col">
        {/* Flat New Chat action + Quick Filter */}
        <div className="px-2.5 pt-2.5 pb-2 space-y-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              onSelectTab('chat');
              onCreateSession();
            }}
            data-lumina-tooltip="Start a new chat"
            data-tooltip-shortcut={getShortcutLabel('newThread')}
            data-tooltip-side="right"
            className="group w-full h-[34px] px-2.5 rounded-[8px] bg-transparent hover:bg-black/[0.05] dark:hover:bg-white/[0.065] text-[12.5px] font-medium text-[#181B20] dark:text-[#ECEFF4] transition-colors duration-150 flex items-center justify-between gap-2 whitespace-nowrap cursor-pointer"
          >
            <span className="inline-flex items-center gap-2 min-w-0">
              <SquarePen
                className="w-4 h-4 text-[#525A69] dark:text-[#94A3B8] group-hover:text-[#2563EB] dark:group-hover:text-[#60A5FA] shrink-0 transition-colors"
                strokeWidth={1.8}
              />
              <span className="tracking-[-0.01em]">New chat</span>
            </span>
            {newChatTokens.length > 0 && (
              <span className="inline-flex items-center gap-0.5 shrink-0 opacity-65 group-hover:opacity-100 transition-opacity">
                {newChatTokens.map((tok, idx) => (
                  <kbd
                    key={`${tok}-${idx}`}
                    className="px-1 py-[1px] rounded-[4px] bg-black/[0.045] dark:bg-white/[0.07] font-mono text-[9.5px] leading-none text-[#7A8291] dark:text-[#868FA2]"
                  >
                    {tok}
                  </kbd>
                ))}
              </span>
            )}
          </button>

          {/* Subtle sidebar filter across Chats, Canvas, 3D, Slides & PDFs */}
          <div className="relative flex items-center">
            <Search className="w-3.5 h-3.5 text-[#8D95A5] dark:text-[#6B7487] pointer-events-none absolute left-2.5" />
            <input
              type="text"
              value={filterQuery}
              onChange={(e) => setFilterQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && filterQuery) {
                  e.preventDefault();
                  setFilterQuery('');
                }
              }}
              placeholder="Filter workspace…"
              aria-label="Filter sidebar items"
              className="w-full h-[30px] pl-7 pr-6 rounded-[8px] bg-black/[0.035] dark:bg-white/[0.045] focus:bg-black/[0.05] dark:focus:bg-white/[0.07] text-[12px] text-[#181B20] dark:text-[#ECEFF4] placeholder:text-[#8D95A5] dark:placeholder:text-[#646D80] focus:outline-none transition-colors"
            />
            {filterQuery && (
              <button
                type="button"
                onClick={() => setFilterQuery('')}
                title="Clear filter"
                className="w-5 h-5 rounded-[5px] flex items-center justify-center text-[#8D95A5] hover:text-[#181B20] dark:hover:text-white absolute right-1 cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>

        {/* Clean vertical workspace flow */}
        <div className="flex-1 min-h-0 overflow-y-auto island-scroll px-2.5 pb-4 space-y-3.5">
          {isFiltering && totalFilteredMatches === 0 && (
            <div className="px-2.5 py-6 text-center space-y-1.5">
              <p className="text-[12px] font-medium text-[#525A69] dark:text-[#94A3B8]">
                No matches for “{filterQuery.trim()}”
              </p>
              <button
                type="button"
                onClick={() => setFilterQuery('')}
                className="text-[11.5px] font-medium text-[#2563EB] dark:text-[#60A5FA] hover:underline cursor-pointer"
              >
                Clear filter
              </button>
            </div>
          )}

          {/* 1. Chats */}
          {(!isFiltering || filteredSessions.length > 0) && (
          <section aria-label="Chats">
            <div className="group/hdr flex items-center justify-between px-2 py-1">
              <button
                type="button"
                onClick={() => toggleSection('chats')}
                className="flex items-center gap-1.5 text-[11px] font-medium tracking-[0.01em] text-[#7A8291] dark:text-[#7A8396] hover:text-[#181B20] dark:hover:text-[#ECEFF4] transition-colors cursor-pointer"
              >
                <span>Chats</span>
                {filteredSessions.length > 0 && (
                  <span className="text-[10.5px] font-mono tabular-nums text-[#9AA2B4] dark:text-[#5E677A]">
                    {filteredSessions.length}
                  </span>
                )}
                <ChevronRight
                  className={`w-3 h-3 transition-transform duration-150 ${
                    collapsed.chats && !isFiltering
                      ? 'opacity-70'
                      : 'rotate-90 opacity-0 group-hover/hdr:opacity-70'
                  }`}
                />
              </button>
            </div>

            {(!collapsed.chats || isFiltering) && (
              <div className="mt-0.5 space-y-0.5">
                {filteredSessions.length === 0 ? (
                  <p className="px-2.5 py-2 text-[12px] text-[#8E95A5] dark:text-[#666F80]">
                    No conversations yet
                  </p>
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
                          className={`group relative h-[32px] px-2.5 rounded-[8px] flex items-center gap-1.5 cursor-pointer transition-colors duration-150 ${
                            isSelected
                              ? 'bg-black/[0.065] dark:bg-white/[0.085] text-[#111318] dark:text-[#F4F6FA] font-medium'
                              : 'text-[#3F4756] dark:text-[#B9C0CE] hover:bg-black/[0.04] dark:hover:bg-white/[0.05] hover:text-[#111318] dark:hover:text-[#F4F6FA]'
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
                              className="flex-1 min-w-0 h-[24px] px-2 text-[12px] rounded-[6px] bg-white dark:bg-[#0F1117] border border-[#2563EB]/50 dark:border-[#60A5FA]/50 ring-2 ring-[#2563EB]/15 text-[#181B20] dark:text-[#ECEFF4] focus:outline-none"
                            />
                          ) : (
                            <>
                              <div className="min-w-0 flex-1 flex items-center gap-1.5">
                                {session.pinned && (
                                  <Pin className="w-3 h-3 text-[#2563EB] dark:text-[#60A5FA] shrink-0" />
                                )}
                                <span className="text-[12.5px] leading-none truncate">
                                  {session.title}
                                </span>
                              </div>

                              <div
                                className={`absolute right-1 top-1/2 -translate-y-1/2 hidden group-hover:flex items-center gap-0.5 pl-4 rounded-r-[7px] ${
                                  isSelected
                                    ? 'bg-gradient-to-l from-[#E4E8F0] via-[#E4E8F0]/95 to-transparent dark:from-[#222735] dark:via-[#222735]/95'
                                    : 'bg-gradient-to-l from-[#EAEFF6] via-[#EAEFF6]/95 to-transparent dark:from-[#1B1F2B] dark:via-[#1B1F2B]/95'
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    beginSessionRename(session);
                                  }}
                                  title="Rename"
                                  className="w-6 h-6 rounded-[6px] flex items-center justify-center text-[#7A8291] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.06] dark:hover:bg-white/[0.1] transition-colors cursor-pointer"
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
                                  className={`w-6 h-6 rounded-[6px] flex items-center justify-center hover:bg-black/[0.06] dark:hover:bg-white/[0.1] transition-colors cursor-pointer ${
                                    session.pinned
                                      ? 'text-[#2563EB] dark:text-[#60A5FA]'
                                      : 'text-[#7A8291] hover:text-[#181B20] dark:hover:text-[#ECEFF4]'
                                  }`}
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
                                  className="w-6 h-6 rounded-[6px] flex items-center justify-center text-[#7A8291] hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      );
                    })}

                    {!isFiltering && filteredSessions.length > VISIBLE_LIMIT && (
                      <button
                        type="button"
                        onClick={() => toggleExpanded('chats')}
                        className="w-full px-2.5 py-1 text-left text-[11.5px] font-medium text-[#7D8596] dark:text-[#747D8E] hover:text-[#181B20] dark:hover:text-[#ECEFF4] transition-colors cursor-pointer"
                      >
                        {expanded.chats ? 'Show less' : `View all (${filteredSessions.length})`}
                      </button>
                    )}
                  </>
                )}
              </div>
            )}
          </section>
          )}

          {/* 2. CANVAS (.canvas / Vault Diagrams) */}
          {(!isFiltering || filteredVaultFolders.length > 0 || filteredRootDrawings.length > 0) && (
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
            className={`pt-3 border-t border-black/[0.06] dark:border-white/[0.065] transition-colors ${
              dragOverFolder === '' ? 'bg-[#2563EB]/[0.06] dark:bg-[#3B82F6]/[0.1] rounded-[8px]' : ''
            }`}
          >
            <div className="group/hdr flex items-center justify-between px-2 py-1">
              <button
                type="button"
                onClick={() => toggleSection('canvas')}
                className="flex items-center gap-1.5 text-[11px] font-medium tracking-[0.01em] text-[#7A8291] dark:text-[#7A8396] hover:text-[#181B20] dark:hover:text-[#ECEFF4] transition-colors cursor-pointer"
              >
                <span>Canvas</span>
                {filteredRootDrawings.length + filteredVaultFolders.length > 0 && (
                  <span className="text-[10.5px] font-mono tabular-nums text-[#9AA2B4] dark:text-[#5E677A]">
                    {filteredRootDrawings.length + filteredVaultFolders.length}
                  </span>
                )}
                <ChevronRight
                  className={`w-3 h-3 transition-transform duration-150 ${
                    collapsed.canvas && !isFiltering
                      ? 'opacity-70'
                      : 'rotate-90 opacity-0 group-hover/hdr:opacity-70'
                  }`}
                />
              </button>

              <div className="flex items-center gap-0.5 opacity-0 group-hover/hdr:opacity-100 focus-within:opacity-100 transition-opacity">
                <button
                  type="button"
                  onClick={() => {
                    onSelectTab('draw');
                    onCreateVaultDrawing('');
                  }}
                  title="New canvas"
                  className="w-5.5 h-5.5 rounded-[6px] flex items-center justify-center text-[#7D8596] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.06] dark:hover:bg-white/[0.09] transition-colors cursor-pointer"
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
                  className="w-5.5 h-5.5 rounded-[6px] flex items-center justify-center text-[#7D8596] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.06] dark:hover:bg-white/[0.09] transition-colors cursor-pointer"
                >
                  <FolderPlus className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => excalidrawInputRef.current?.click()}
                  title="Import .excalidraw"
                  className="w-5.5 h-5.5 rounded-[6px] flex items-center justify-center text-[#7D8596] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.06] dark:hover:bg-white/[0.09] transition-colors cursor-pointer"
                >
                  <FileUp className="w-3 h-3" />
                </button>
              </div>
            </div>

            {(!collapsed.canvas || isFiltering) && (
              <div className="mt-0.5 space-y-0.5">
                {creatingFolder && (
                  <div className="px-0.5 pb-1.5 flex items-center gap-1">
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
                      className="flex-1 min-w-0 h-[28px] px-2 text-[12px] rounded-[7px] bg-white dark:bg-[#0F1117] border border-[#2563EB]/50 dark:border-[#60A5FA]/50 ring-2 ring-[#2563EB]/15 text-[#181B20] dark:text-[#ECEFF4] placeholder:text-[#8E95A5] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={commitNewFolder}
                      title="Create"
                      className="w-6 h-6 rounded-[6px] flex items-center justify-center text-[#181B20] dark:text-[#ECEFF4] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] cursor-pointer"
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
                      className="w-6 h-6 rounded-[6px] flex items-center justify-center text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {filteredVaultFolders.length === 0 && filteredRootDrawings.length === 0 ? (
                  <button
                    type="button"
                    onClick={() => {
                      onSelectTab('draw');
                      onCreateVaultDrawing('');
                    }}
                    className="w-full h-[30px] px-2.5 rounded-[8px] flex items-center gap-2 text-left text-[12px] text-[#8E95A5] hover:text-[#3B4252] dark:hover:text-[#C8CDD8] hover:bg-black/[0.035] dark:hover:bg-white/[0.04] transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 shrink-0 opacity-75" />
                    <span>New canvas</span>
                  </button>
                ) : (
                  <>
                    {filteredVaultFolders.map((folder) => renderFolderBlock(folder))}
                    {visibleRootDrawings.map((file) => renderCanvasRow(file))}
                    {!isFiltering && filteredRootDrawings.length > VISIBLE_LIMIT && (
                      <button
                        type="button"
                        onClick={() => toggleExpanded('canvas')}
                        className="w-full px-2.5 py-1 text-left text-[11.5px] font-medium text-[#7D8596] dark:text-[#747D8E] hover:text-[#181B20] dark:hover:text-[#ECEFF4] transition-colors cursor-pointer"
                      >
                        {expanded.canvas ? 'Show less' : `View all (${filteredRootDrawings.length})`}
                      </button>
                    )}
                  </>
                )}
              </div>
            )}
          </section>
          )}

          {/* 3. 3D STUDIO (Vault .lumina3d.json Projects) */}
          {(!isFiltering || filtered3DProjects.length > 0) && (
          <section
            aria-label="3D Studio"
            className="pt-3 border-t border-black/[0.06] dark:border-white/[0.065]"
          >
            <div className="group/hdr flex items-center justify-between px-2 py-1">
              <button
                type="button"
                onClick={() => toggleSection('studio3d')}
                className="flex items-center gap-1.5 text-[11px] font-medium tracking-[0.01em] text-[#7A8291] dark:text-[#7A8396] hover:text-[#181B20] dark:hover:text-[#ECEFF4] transition-colors cursor-pointer"
              >
                <span>3D Studio</span>
                {filtered3DProjects.length > 0 && (
                  <span className="text-[10.5px] font-mono tabular-nums text-[#9AA2B4] dark:text-[#5E677A]">
                    {filtered3DProjects.length}
                  </span>
                )}
                <ChevronRight
                  className={`w-3 h-3 transition-transform duration-150 ${
                    collapsed.studio3d && !isFiltering
                      ? 'opacity-70'
                      : 'rotate-90 opacity-0 group-hover/hdr:opacity-70'
                  }`}
                />
              </button>

              <div className="flex items-center gap-0.5 opacity-0 group-hover/hdr:opacity-100 focus-within:opacity-100 transition-opacity">
                <button
                  type="button"
                  onClick={() => {
                    setCollapsed((prev) => ({ ...prev, studio3d: false }));
                    onSelectTab('studio3d');
                    onCreateVault3DScene?.();
                  }}
                  title="New 3D project in vault"
                  className="w-5.5 h-5.5 rounded-[6px] flex items-center justify-center text-[#7D8596] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.06] dark:hover:bg-white/[0.09] transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => studio3DInputRef.current?.click()}
                  title="Import .lumina3d.json"
                  className="w-5.5 h-5.5 rounded-[6px] flex items-center justify-center text-[#7D8596] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.06] dark:hover:bg-white/[0.09] transition-colors cursor-pointer"
                >
                  <FileUp className="w-3 h-3" />
                </button>
              </div>
            </div>

            {(!collapsed.studio3d || isFiltering) && (
              <div className="mt-0.5 space-y-0.5">
                {filtered3DProjects.length === 0 ? (
                  <button
                    type="button"
                    onClick={() => {
                      onSelectTab('studio3d');
                      onCreateVault3DScene?.();
                    }}
                    className="w-full h-[30px] px-2.5 rounded-[8px] flex items-center gap-2 text-left text-[12px] text-[#8E95A5] hover:text-[#3B4252] dark:hover:text-[#C8CDD8] hover:bg-black/[0.035] dark:hover:bg-white/[0.04] transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 shrink-0 opacity-75" />
                    <span>New 3D project</span>
                  </button>
                ) : (
                  <>
                    {visible3DProjects.map((file) => render3DProjectRow(file))}
                    {!isFiltering && filtered3DProjects.length > VISIBLE_LIMIT && (
                      <button
                        type="button"
                        onClick={() => toggleExpanded('studio3d')}
                        className="w-full px-2.5 py-1 text-left text-[11.5px] font-medium text-[#7D8596] dark:text-[#747D8E] hover:text-[#181B20] dark:hover:text-[#ECEFF4] transition-colors cursor-pointer"
                      >
                        {expanded.studio3d
                          ? 'Show less'
                          : `View all (${filtered3DProjects.length})`}
                      </button>
                    )}
                  </>
                )}
              </div>
            )}
          </section>
          )}

          {/* 4. PRESENTATIONS (Saved PPT & Slide Decks) */}
          {(!isFiltering || filteredSlideDecks.length > 0) && (
          <section
            aria-label="Presentations"
            className="pt-3 border-t border-black/[0.06] dark:border-white/[0.065]"
          >
            <div className="group/hdr flex items-center justify-between px-2 py-1">
              <button
                type="button"
                onClick={() => toggleSection('slides')}
                className="flex items-center gap-1.5 text-[11px] font-medium tracking-[0.01em] text-[#7A8291] dark:text-[#7A8396] hover:text-[#181B20] dark:hover:text-[#ECEFF4] transition-colors cursor-pointer"
              >
                <span>Presentations</span>
                {filteredSlideDecks.length > 0 && (
                  <span className="text-[10.5px] font-mono tabular-nums text-[#9AA2B4] dark:text-[#5E677A]">
                    {filteredSlideDecks.length}
                  </span>
                )}
                <ChevronRight
                  className={`w-3 h-3 transition-transform duration-150 ${
                    collapsed.slides && !isFiltering
                      ? 'opacity-70'
                      : 'rotate-90 opacity-0 group-hover/hdr:opacity-70'
                  }`}
                />
              </button>

              <div className="flex items-center gap-0.5 opacity-0 group-hover/hdr:opacity-100 focus-within:opacity-100 transition-opacity">
                <button
                  type="button"
                  onClick={() => {
                    setCollapsed((prev) => ({ ...prev, slides: false }));
                    onSelectTab('slides');
                    onCreateNewSlideDeck?.();
                  }}
                  title="New presentation"
                  className="w-5.5 h-5.5 rounded-[6px] flex items-center justify-center text-[#7D8596] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.06] dark:hover:bg-white/[0.09] transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
                {onImportSlideFile && (
                  <button
                    type="button"
                    onClick={() => slideImportInputRef.current?.click()}
                    title="Import .pptx, .md, .txt, or .json"
                    className="w-5.5 h-5.5 rounded-[6px] flex items-center justify-center text-[#7D8596] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.06] dark:hover:bg-white/[0.09] transition-colors cursor-pointer"
                  >
                    <FileUp className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>

            {(!collapsed.slides || isFiltering) && (
              <div className="mt-0.5 space-y-0.5">
                {filteredSlideDecks.length === 0 ? (
                  <button
                    type="button"
                    onClick={() => {
                      onSelectTab('slides');
                      onCreateNewSlideDeck?.();
                    }}
                    className="w-full h-[30px] px-2.5 rounded-[8px] flex items-center gap-2 text-left text-[12px] text-[#8E95A5] hover:text-[#3B4252] dark:hover:text-[#C8CDD8] hover:bg-black/[0.035] dark:hover:bg-white/[0.04] transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 shrink-0 opacity-75" />
                    <span>New presentation</span>
                  </button>
                ) : (
                  <>
                    {visibleSlideDecks.map((item) => renderSlideDeckRow(item))}
                    {!isFiltering && filteredSlideDecks.length > VISIBLE_LIMIT && (
                      <button
                        type="button"
                        onClick={() => toggleExpanded('slides')}
                        className="w-full px-2.5 py-1 text-left text-[11.5px] font-medium text-[#7D8596] dark:text-[#747D8E] hover:text-[#181B20] dark:hover:text-[#ECEFF4] transition-colors cursor-pointer"
                      >
                        {expanded.slides
                          ? 'Show less'
                          : `View all (${filteredSlideDecks.length})`}
                      </button>
                    )}
                  </>
                )}
              </div>
            )}
          </section>
          )}

          {/* 5. PDFs (Saved Offline PDFs) */}
          {(!isFiltering || filteredPdfs.length > 0) && (
          <section
            aria-label="PDFs"
            className="pt-3 border-t border-black/[0.06] dark:border-white/[0.065]"
          >
            <div className="group/hdr flex items-center justify-between px-2 py-1">
              <button
                type="button"
                onClick={() => toggleSection('pdfs')}
                className="flex items-center gap-1.5 text-[11px] font-medium tracking-[0.01em] text-[#7A8291] dark:text-[#7A8396] hover:text-[#181B20] dark:hover:text-[#ECEFF4] transition-colors cursor-pointer"
              >
                <span>PDFs</span>
                {filteredPdfs.length > 0 && (
                  <span className="text-[10.5px] font-mono tabular-nums text-[#9AA2B4] dark:text-[#5E677A]">
                    {filteredPdfs.length}
                  </span>
                )}
                <ChevronRight
                  className={`w-3 h-3 transition-transform duration-150 ${
                    collapsed.pdfs && !isFiltering
                      ? 'opacity-70'
                      : 'rotate-90 opacity-0 group-hover/hdr:opacity-70'
                  }`}
                />
              </button>

              <button
                type="button"
                onClick={onOpenLibraryBrowse}
                title="Browse or upload PDFs"
                className="w-5.5 h-5.5 rounded-[6px] flex items-center justify-center text-[#7D8596] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.06] dark:hover:bg-white/[0.09] opacity-0 group-hover/hdr:opacity-100 focus:opacity-100 transition-all cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>

            {(!collapsed.pdfs || isFiltering) && (
              <div className="mt-0.5 space-y-0.5">
                {filteredPdfs.length === 0 ? (
                  <button
                    type="button"
                    onClick={onOpenLibraryBrowse}
                    className="w-full h-[30px] px-2.5 rounded-[8px] flex items-center gap-2 text-left text-[12px] text-[#8E95A5] hover:text-[#3B4252] dark:hover:text-[#C8CDD8] hover:bg-black/[0.035] dark:hover:bg-white/[0.04] transition-colors cursor-pointer"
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
                          className={`group relative w-full h-[32px] px-2.5 rounded-[8px] flex items-center gap-2 text-left transition-colors duration-150 cursor-pointer ${
                            isActive
                              ? 'bg-black/[0.065] dark:bg-white/[0.085] text-[#111318] dark:text-[#F4F6FA] font-medium'
                              : 'text-[#3F4756] dark:text-[#B9C0CE] hover:bg-black/[0.04] dark:hover:bg-white/[0.05] hover:text-[#111318] dark:hover:text-[#F4F6FA]'
                          }`}
                        >
                          <FileText
                            className={`w-3.5 h-3.5 shrink-0 transition-colors ${
                              isActive
                                ? 'text-[#2563EB] dark:text-[#60A5FA]'
                                : 'text-[#8D95A5] dark:text-[#636C7E] group-hover:text-[#525A69] dark:group-hover:text-[#9CA3B4]'
                            }`}
                            strokeWidth={1.7}
                          />
                          <span className="text-[12.5px] leading-none truncate flex-1">
                            {paper.title}
                          </span>
                        </button>
                      );
                    })}
                    {!isFiltering && filteredPdfs.length > VISIBLE_LIMIT && (
                      <button
                        type="button"
                        onClick={() => toggleExpanded('pdfs')}
                        className="w-full px-2.5 py-1 text-left text-[11.5px] font-medium text-[#7D8596] dark:text-[#747D8E] hover:text-[#181B20] dark:hover:text-[#ECEFF4] transition-colors cursor-pointer"
                      >
                        {expanded.pdfs ? 'Show less' : `View all (${filteredPdfs.length})`}
                      </button>
                    )}
                  </>
                )}
              </div>
            )}
          </section>
          )}
        </div>
      </div>
    </aside>
  );
});
