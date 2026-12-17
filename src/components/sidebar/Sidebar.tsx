import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  Check,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Edit3,
  FileUp,
  Folder,
  FolderInput,
  FolderPlus,
  MessageSquare,
  PenTool,
  Pin,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { createPortal } from 'react-dom';
import { useShortcuts } from '../../contexts/ShortcutsContext';
import { apiJson } from '../../lib/apiClient';
import type { WorkspaceTab } from '../activitybar/Activitybar';
import type { ChatSessionRecord } from '../../types/lumina';
import type {
  VaultFileEntry,
  VaultFilesPagePayload,
  VaultFolderEntry,
  VaultTreePayload,
} from '../../types/vault';

export type SidebarSection = 'agent' | 'drawing';

interface SidebarProps {
  activeTab: WorkspaceTab;
  sessions: ChatSessionRecord[];
  activeSessionId: number | null;
  developMode?: boolean;
  width?: number;
  isDragging?: boolean;
  onSelectTab: (tab: WorkspaceTab) => void;
  onSelectSession: (session: ChatSessionRecord) => void;
  onCreateSession: () => void;
  onRenameSession: (sessionId: number, newTitle: string) => void;
  onTogglePinSession: (session: ChatSessionRecord) => void;
  onDeleteSession: (sessionId: number) => void;
  onBulkDeleteSessions?: (sessionIds: number[]) => Promise<number> | void;
  // Local Drawing Vault props
  vaultTree: VaultTreePayload | null;
  vaultLoading?: boolean;
  activeVaultFile: VaultFileEntry | null;
  onOpenVaultFile: (target: { relativePath?: string; absPath?: string }) => void;
  onCreateVaultDrawing: (folder?: string) => void;
  onCreateVaultFolder: (folderPath: string) => void;
  onRenameVaultEntry: (fromPath: string, newName: string) => void;
  onMoveVaultEntryDirect: (fromPath: string, targetFolder: string) => void;
  onRequestMoveVaultFile: (file: VaultFileEntry) => void;
  onDeleteVaultEntry: (relativePath: string) => void;
  onBulkDeleteVaultEntries?: (paths: string[]) => Promise<number> | void;
  onBulkMoveVaultEntries?: (paths: string[], targetFolder: string) => Promise<number> | void;
  onRefreshVault: () => void;
  onOpenChangeVaultDir?: () => void;
  onImportExcalidrawFile: (fileName: string, rawContent: string, folder?: string) => void;
}

const MIN_INNER_WIDTH = 244;

function formatRelativeTime(isoOrMs: string | number): string {
  const ts = typeof isoOrMs === 'number' ? isoOrMs : Date.parse(isoOrMs);
  if (!Number.isFinite(ts)) return '';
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

/**
 * Left workspace island — houses two dedicated sections:
 * 1) Agent (chat threads with virtualized list)
 * 2) Drawing (local filesystem Vault with folders, drag-to-move, Excalidraw import)
 */
export const Sidebar = memo(function Sidebar({
  activeTab,
  sessions,
  activeSessionId,
  developMode = false,
  width = 248,
  isDragging = false,
  onSelectTab,
  onSelectSession,
  onCreateSession,
  onRenameSession,
  onTogglePinSession,
  onDeleteSession,
  onBulkDeleteSessions,
  vaultTree,
  vaultLoading = false,
  activeVaultFile,
  onOpenVaultFile,
  onCreateVaultDrawing,
  onCreateVaultFolder,
  onRenameVaultEntry,
  onMoveVaultEntryDirect,
  onRequestMoveVaultFile,
  onDeleteVaultEntry,
  onBulkDeleteVaultEntries,
  onBulkMoveVaultEntries,
  onRefreshVault,
  onImportExcalidrawFile,
}: SidebarProps) {
  const { getShortcutLabel } = useShortcuts();
  const [section, setSection] = useState<SidebarSection>(activeTab === 'draw' ? 'drawing' : 'agent');
  const [filterText, setFilterText] = useState('');
  const [editingId, setEditingId] = useState<number | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [sessionSelectMode, setSessionSelectMode] = useState(false);
  const [selectedSessionIds, setSelectedSessionIds] = useState<Set<number>>(() => new Set());
  const [confirmSessionBulkDelete, setConfirmSessionBulkDelete] = useState(false);
  const [focusedSessionId, setFocusedSessionId] = useState<number | null>(null);
  const listParentRef = useRef<HTMLDivElement>(null);

  // Drawing Vault UI state
  const [vaultFilter, setVaultFilter] = useState('');
  const [collapsedFolders, setCollapsedFolders] = useState<Record<string, boolean>>({});
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [renamingVaultPath, setRenamingVaultPath] = useState<string | null>(null);
  const [vaultRenameDraft, setVaultRenameDraft] = useState('');
  const cancelVaultRenameRef = useRef(false);
  const [dragOverFolder, setDragOverFolder] = useState<string | null>(null);
  const [draggingVaultPath, setDraggingVaultPath] = useState<string | null>(null);
  const [vaultSelectMode, setVaultSelectMode] = useState(false);
  const [selectedVaultPaths, setSelectedVaultPaths] = useState<Set<string>>(() => new Set());
  const [confirmSidebarBulkDelete, setConfirmSidebarBulkDelete] = useState(false);
  const [sidebarBulkMoveOpen, setSidebarBulkMoveOpen] = useState(false);
  const sidebarBulkMoveBtnRef = useRef<HTMLButtonElement>(null);
  const sidebarBulkMoveMenuRef = useRef<HTMLDivElement>(null);
  const [sidebarBulkMovePos, setSidebarBulkMovePos] = useState<{ top: number; left: number } | null>(null);
  const excalidrawInputRef = useRef<HTMLInputElement>(null);

  const vaultListParentRef = useRef<HTMLDivElement>(null);

  // Per-folder paginated extras & server search state for million-drawing vaults
  const [extraFolderFiles, setExtraFolderFiles] = useState<Record<string, VaultFileEntry[]>>({});
  const [loadingFolderPage, setLoadingFolderPage] = useState<Record<string, boolean>>({});
  const [serverSearchState, setServerSearchState] = useState<{
    query: string;
    files: VaultFileEntry[];
    total: number;
    hasMore: boolean;
    loading: boolean;
  } | null>(null);

  // Reset paginated cache when vault root changes or vaultTree refreshes
  useEffect(() => {
    setExtraFolderFiles({});
    setLoadingFolderPage({});
  }, [vaultTree?.vaultRoot, vaultTree?.totalFiles]);

  const isTruncatedVault = Boolean(vaultTree?.truncated);

  // Server-side debounced search when vault has more files than the inline window
  useEffect(() => {
    const needle = vaultFilter.trim();
    if (!isTruncatedVault || !needle) {
      setServerSearchState(null);
      return;
    }
    let cancelled = false;
    setServerSearchState((prev) => ({
      query: needle,
      files: prev?.query === needle ? prev.files : [],
      total: prev?.query === needle ? prev.total : 0,
      hasMore: false,
      loading: true,
    }));
    const timer = window.setTimeout(() => {
      const qs = new URLSearchParams({
        folder: '__all__',
        q: needle,
        offset: '0',
        limit: '150',
        withPreviews: '0',
      });
      void apiJson<VaultFilesPagePayload>(`/api/vault/files?${qs.toString()}`)
        .then((page) => {
          if (cancelled) return;
          setServerSearchState({
            query: needle,
            files: page.files,
            total: page.total,
            hasMore: page.hasMore,
            loading: false,
          });
        })
        .catch(() => {
          if (cancelled) return;
          setServerSearchState({
            query: needle,
            files: [],
            total: 0,
            hasMore: false,
            loading: false,
          });
        });
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isTruncatedVault, vaultFilter]);

  const loadMoreFolderFiles = useCallback(
    async (folderPath: string, currentCount: number) => {
      if (loadingFolderPage[folderPath]) return;
      setLoadingFolderPage((prev) => ({ ...prev, [folderPath]: true }));
      try {
        const qs = new URLSearchParams({
          folder: folderPath,
          offset: String(currentCount),
          limit: '150',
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
        // Non-fatal pagination error
      } finally {
        setLoadingFolderPage((prev) => ({ ...prev, [folderPath]: false }));
      }
    },
    [loadingFolderPage]
  );

  const loadMoreSearchResults = useCallback(async () => {
    if (!serverSearchState || serverSearchState.loading || !serverSearchState.hasMore) return;
    const { query, files } = serverSearchState;
    setServerSearchState((prev) => (prev ? { ...prev, loading: true } : prev));
    try {
      const qs = new URLSearchParams({
        folder: '__all__',
        q: query,
        offset: String(files.length),
        limit: '150',
        withPreviews: '0',
      });
      const page = await apiJson<VaultFilesPagePayload>(`/api/vault/files?${qs.toString()}`);
      setServerSearchState((prev) => {
        if (!prev || prev.query !== query) return prev;
        const seen = new Set(prev.files.map((f) => f.relativePath));
        const merged = [...prev.files];
        for (const f of page.files) {
          if (!seen.has(f.relativePath)) {
            seen.add(f.relativePath);
            merged.push(f);
          }
        }
        return {
          query,
          files: merged,
          total: page.total,
          hasMore: page.hasMore,
          loading: false,
        };
      });
    } catch {
      setServerSearchState((prev) => (prev ? { ...prev, loading: false } : prev));
    }
  }, [serverSearchState]);

  // Follow workspace tab gently when entering Draw or Chat
  useEffect(() => {
    if (activeTab === 'draw') {
      setSection('drawing');
    } else if (activeTab === 'chat') {
      setSection('agent');
    }
  }, [activeTab]);

  const filteredSessions = useMemo(() => {
    const needle = filterText.trim().toLowerCase();
    if (!needle) return sessions;
    return sessions.filter(
      (s) =>
        s.title.toLowerCase().includes(needle) ||
        s.searchAlgorithm.toLowerCase().includes(needle) ||
        s.model.toLowerCase().includes(needle)
    );
  }, [sessions, filterText]);

  type AgentVirtualRow =
    | { kind: 'header'; key: string; label: string; count: number }
    | { kind: 'session'; key: string; session: ChatSessionRecord };

  const agentRows = useMemo<AgentVirtualRow[]>(() => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const startOfWeek = startOfToday - 6 * 24 * 60 * 60 * 1000;

    const pinned: ChatSessionRecord[] = [];
    const today: ChatSessionRecord[] = [];
    const thisWeek: ChatSessionRecord[] = [];
    const older: ChatSessionRecord[] = [];

    for (const s of filteredSessions) {
      if (s.pinned) {
        pinned.push(s);
        continue;
      }
      const ts = Date.parse(s.updatedAt);
      if (Number.isFinite(ts) && ts >= startOfToday) {
        today.push(s);
      } else if (Number.isFinite(ts) && ts >= startOfWeek) {
        thisWeek.push(s);
      } else {
        older.push(s);
      }
    }

    const groups: { id: string; label: string; items: ChatSessionRecord[] }[] = [
      { id: 'pinned', label: 'Pinned', items: pinned },
      { id: 'today', label: 'Today', items: today },
      { id: 'week', label: 'This Week', items: thisWeek },
      { id: 'older', label: 'Older', items: older },
    ];

    const rows: AgentVirtualRow[] = [];
    for (const g of groups) {
      if (g.items.length === 0) continue;
      rows.push({ kind: 'header', key: `hdr:${g.id}`, label: g.label, count: g.items.length });
      for (const session of g.items) {
        rows.push({ kind: 'session', key: `sess:${session.id}`, session });
      }
    }
    return rows;
  }, [filteredSessions]);

  const orderedVisibleSessions = useMemo(
    () =>
      agentRows
        .filter((r): r is { kind: 'session'; key: string; session: ChatSessionRecord } => r.kind === 'session')
        .map((r) => r.session),
    [agentRows]
  );

  const rowVirtualizer = useVirtualizer({
    count: agentRows.length,
    getScrollElement: () => listParentRef.current,
    estimateSize: (index) => (agentRows[index]?.kind === 'header' ? 24 : 52),
    overscan: 12,
  });

  const toggleSelectSessionId = (id: number) => {
    setSelectedSessionIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setConfirmSessionBulkDelete(false);
  };

  const handleSessionListKeyNav = (e: React.KeyboardEvent) => {
    if (orderedVisibleSessions.length === 0) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const currentId = focusedSessionId ?? activeSessionId;
      const curIdx = orderedVisibleSessions.findIndex((s) => s.id === currentId);
      const nextIdx =
        e.key === 'ArrowDown'
          ? curIdx < 0
            ? 0
            : Math.min(orderedVisibleSessions.length - 1, curIdx + 1)
          : curIdx <= 0
            ? 0
            : curIdx - 1;
      const target = orderedVisibleSessions[nextIdx];
      if (!target) return;
      setFocusedSessionId(target.id);
      const rowIndex = agentRows.findIndex((r) => r.kind === 'session' && r.session.id === target.id);
      if (rowIndex >= 0) rowVirtualizer.scrollToIndex(rowIndex, { align: 'auto' });
    } else if (e.key === 'Enter' && focusedSessionId !== null) {
      const target = orderedVisibleSessions.find((s) => s.id === focusedSessionId);
      if (target) {
        e.preventDefault();
        onSelectTab('chat');
        onSelectSession(target);
      }
    }
  };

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
    for (const file of vaultTree?.files ?? []) {
      addFile(file);
    }
    for (const extras of Object.values(extraFolderFiles)) {
      for (const file of extras) {
        addFile(file);
      }
    }
    // Stable natural alphanumeric sort — NEVER jumps on open or save!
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

  const filesByFolder = useMemo(() => {
    const needle = vaultFilter.trim().toLowerCase();
    if (!needle) return mergedFilesByFolder;
    const map = new Map<string, VaultFileEntry[]>();
    for (const [folderKey, list] of mergedFilesByFolder.entries()) {
      const matches = list.filter(
        (f) =>
          f.displayName.toLowerCase().includes(needle) ||
          f.relativePath.toLowerCase().includes(needle) ||
          f.format.toLowerCase().includes(needle)
      );
      if (matches.length > 0) map.set(folderKey, matches);
    }
    return map;
  }, [mergedFilesByFolder, vaultFilter]);

  const visibleFolders = useMemo(() => {
    const folders = vaultTree?.folders ?? [];
    const needle = vaultFilter.trim().toLowerCase();
    if (!needle) return folders;
    return folders.filter(
      (folder) =>
        folder.name.toLowerCase().includes(needle) ||
        folder.relativePath.toLowerCase().includes(needle) ||
        (filesByFolder.get(folder.relativePath)?.length ?? 0) > 0
    );
  }, [vaultTree?.folders, vaultFilter, filesByFolder]);

  type VaultVirtualRow =
    | { kind: 'folder'; key: string; folder: VaultFolderEntry; isCollapsed: boolean; loadedCount: number; totalCount: number }
    | { kind: 'empty-folder'; key: string; folderPath: string }
    | { kind: 'file'; key: string; file: VaultFileEntry; indented: boolean }
    | { kind: 'load-more-folder'; key: string; folderPath: string; loadedCount: number; totalCount: number }
    | { kind: 'load-more-search'; key: string; loadedCount: number; totalCount: number };

  const vaultRows = useMemo<VaultVirtualRow[]>(() => {
    const needle = vaultFilter.trim();
    if (isTruncatedVault && needle && serverSearchState) {
      const rows: VaultVirtualRow[] = serverSearchState.files.map((file) => ({
        kind: 'file',
        key: `sf:${file.relativePath}`,
        file,
        indented: false,
      }));
      if (serverSearchState.hasMore) {
        rows.push({
          kind: 'load-more-search',
          key: '__load_more_search__',
          loadedCount: serverSearchState.files.length,
          totalCount: serverSearchState.total,
        });
      }
      return rows;
    }

    const rows: VaultVirtualRow[] = [];
    for (const folder of visibleFolders) {
      const isCollapsed = Boolean(collapsedFolders[folder.relativePath]) && !needle;
      const folderFiles = filesByFolder.get(folder.relativePath) ?? [];
      const totalCount = needle ? folderFiles.length : Math.max(folder.fileCount, folderFiles.length);
      rows.push({
        kind: 'folder',
        key: `dir:${folder.relativePath}`,
        folder,
        isCollapsed,
        loadedCount: folderFiles.length,
        totalCount,
      });
      if (!isCollapsed) {
        if (folderFiles.length === 0 && totalCount === 0) {
          rows.push({ kind: 'empty-folder', key: `empty:${folder.relativePath}`, folderPath: folder.relativePath });
        } else {
          for (let i = 0; i < folderFiles.length; i += 1) {
            const file = folderFiles[i];
            rows.push({
              kind: 'file',
              key: `file:${file.relativePath}`,
              file,
              indented: true,
            });
          }
          if (!needle && totalCount > folderFiles.length) {
            rows.push({
              kind: 'load-more-folder',
              key: `more:${folder.relativePath}`,
              folderPath: folder.relativePath,
              loadedCount: folderFiles.length,
              totalCount,
            });
          }
        }
      }
    }

    const rootList = filesByFolder.get('') ?? [];
    for (let i = 0; i < rootList.length; i += 1) {
      const file = rootList[i];
      rows.push({
        kind: 'file',
        key: `file:${file.relativePath}`,
        file,
        indented: false,
      });
    }
    return rows;
  }, [collapsedFolders, filesByFolder, isTruncatedVault, serverSearchState, vaultFilter, visibleFolders]);

  const vaultVirtualizer = useVirtualizer({
    count: vaultRows.length,
    getScrollElement: () => vaultListParentRef.current,
    estimateSize: (index) => {
      const row = vaultRows[index];
      if (!row) return 44;
      if (row.kind === 'folder') return 34;
      if (row.kind === 'empty-folder') return 26;
      if (row.kind === 'load-more-folder' || row.kind === 'load-more-search') return 30;
      return 46;
    },
    overscan: 14,
  });

  const innerWidth = Math.max(width, MIN_INNER_WIDTH);

  const beginRename = (session: ChatSessionRecord) => {
    setEditingId(session.id);
    setDraftTitle(session.title);
  };

  const commitRename = (session: ChatSessionRecord) => {
    const trimmed = draftTitle.trim();
    setEditingId(null);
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
    if (trimmed) {
      onCreateVaultFolder(trimmed);
    }
  };

  const toggleFolder = (relPath: string, loadedCount: number, totalCount: number) => {
    const currentlyCollapsed = Boolean(collapsedFolders[relPath]);
    setCollapsedFolders((prev) => ({ ...prev, [relPath]: !prev[relPath] }));
    if (currentlyCollapsed && loadedCount === 0 && totalCount > 0) {
      void loadMoreFolderFiles(relPath, 0);
    }
  };

  const toggleSelectVaultPath = (relPath: string) => {
    setSelectedVaultPaths((prev) => {
      const next = new Set(prev);
      if (next.has(relPath)) next.delete(relPath);
      else next.add(relPath);
      return next;
    });
    setConfirmSidebarBulkDelete(false);
  };

  useEffect(() => {
    if (!sidebarBulkMoveOpen) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (
        sidebarBulkMoveBtnRef.current?.contains(t) ||
        sidebarBulkMoveMenuRef.current?.contains(t)
      ) {
        return;
      }
      setSidebarBulkMoveOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [sidebarBulkMoveOpen]);

  const handleDropOnFolder = (e: React.DragEvent, targetFolder: string) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOverFolder(null);
    setDraggingVaultPath(null);
    const bulkRaw = e.dataTransfer.getData('application/x-lumina-vault-bulk');
    if (bulkRaw && onBulkMoveVaultEntries) {
      try {
        const paths = JSON.parse(bulkRaw) as string[];
        if (Array.isArray(paths) && paths.length > 0) {
          void onBulkMoveVaultEntries(paths, targetFolder);
          setSelectedVaultPaths(new Set());
          setVaultSelectMode(false);
          return;
        }
      } catch {
        // fall through
      }
    }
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
    if (fromPath) {
      onMoveVaultEntryDirect(fromPath, targetFolder);
    }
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

  const renderVaultFileRow = (file: VaultFileEntry, indented = false) => {
    const isActive =
      activeTab === 'draw' &&
      activeVaultFile &&
      (activeVaultFile.absPath === file.absPath || activeVaultFile.relativePath === file.relativePath);
    const isRenaming = renamingVaultPath === file.relativePath;
    const isChecked = selectedVaultPaths.has(file.relativePath);
    const showCheckbox = vaultSelectMode || selectedVaultPaths.size > 0;
    const relTime = file.updatedAt > 0 ? formatRelativeTime(file.updatedAt) : '';

    return (
      <div
        draggable={!isRenaming}
        onDragStart={(e) => {
          setDraggingVaultPath(file.relativePath);
          if (isChecked && selectedVaultPaths.size > 1) {
            e.dataTransfer.setData(
              'application/x-lumina-vault-bulk',
              JSON.stringify(Array.from(selectedVaultPaths))
            );
          } else {
            e.dataTransfer.setData('application/x-lumina-vault-file', file.relativePath);
          }
          e.dataTransfer.effectAllowed = 'move';
        }}
        onDragEnd={() => {
          setDraggingVaultPath(null);
          setDragOverFolder(null);
        }}
        onClick={(e) => {
          if (isRenaming) return;
          if (showCheckbox || e.ctrlKey || e.metaKey) {
            e.preventDefault();
            toggleSelectVaultPath(file.relativePath);
            return;
          }
          onSelectTab('draw');
          onOpenVaultFile({ relativePath: file.relativePath, absPath: file.absPath });
        }}
        onDoubleClick={() => {
          if (!showCheckbox) beginVaultRename(file.relativePath, file.displayName);
        }}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (isRenaming) return;
          if (e.key === 'F2') {
            e.preventDefault();
            beginVaultRename(file.relativePath, file.displayName);
          } else if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            if (showCheckbox) {
              toggleSelectVaultPath(file.relativePath);
            } else {
              onSelectTab('draw');
              onOpenVaultFile({ relativePath: file.relativePath, absPath: file.absPath });
            }
          }
        }}
        className={`group relative h-[42px] rounded-lg flex items-center justify-between gap-1.5 cursor-pointer transition-colors ${
          indented ? 'pl-5 pr-2' : 'px-2.5'
        } ${draggingVaultPath === file.relativePath ? 'opacity-45' : ''} ${
          isChecked
            ? 'bg-[#2563EB]/[0.14] dark:bg-[#3B82F6]/[0.22] text-[#181B20] dark:text-[#ECEFF4]'
            : isActive
              ? 'bg-[#2563EB]/[0.1] dark:bg-[#3B82F6]/[0.18] text-[#181B20] dark:text-[#ECEFF4]'
              : 'hover:bg-black/[0.035] dark:hover:bg-white/[0.045] text-[#374151] dark:text-[#C5CBD8]'
        }`}
      >
        {isActive && !isChecked && (
          <span
            aria-hidden="true"
            className="absolute left-0 top-1.5 bottom-1.5 w-[2.5px] rounded-full bg-[#2563EB] dark:bg-[#60A5FA]"
          />
        )}

        {isRenaming ? (
          <div
            className="flex-1 min-w-0 flex items-center gap-1"
            onClick={(e) => e.stopPropagation()}
          >
            <input
              type="text"
              autoFocus
              value={vaultRenameDraft}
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
              className="flex-1 min-w-0 px-1.5 py-0.5 text-xs rounded bg-white dark:bg-[#101218] border border-[#2563EB]/60 text-[#181B20] dark:text-[#ECEFF4] focus:outline-none"
            />
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                commitVaultRename(file.relativePath, file.displayName);
              }}
              title="Save name"
              className="p-1 rounded text-emerald-600 dark:text-emerald-400 hover:bg-black/[0.05] dark:hover:bg-white/[0.07]"
            >
              <Check className="w-3 h-3" />
            </button>
          </div>
        ) : (
          <>
            {showCheckbox && (
              <span
                aria-hidden="true"
                className={`w-4 h-4 rounded-[4px] border flex items-center justify-center shrink-0 transition-colors ${
                  isChecked
                    ? 'bg-[#2563EB] border-[#2563EB] text-white'
                    : 'border-[#94A3B8]/60 dark:border-white/25 bg-white/80 dark:bg-[#101218]'
                }`}
              >
                {isChecked && <Check className="w-3 h-3" strokeWidth={2.6} />}
              </span>
            )}
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <PenTool
                  className={`w-3 h-3 shrink-0 ${
                    file.format === 'excalidraw'
                      ? 'text-violet-500 dark:text-violet-400'
                      : 'text-[#2563EB] dark:text-[#60A5FA]'
                  }`}
                />
                <p className="text-[12px] font-medium truncate leading-snug">{file.displayName}</p>
              </div>
              <p className="text-[10px] text-[#6B7280] dark:text-[#8E95A5] truncate tabular-nums mt-0.5 pl-[18px]">
                {file.format === 'excalidraw' ? 'Excalidraw · ' : ''}
                {typeof file.elementCount === 'number'
                  ? `${file.elementCount} ${file.elementCount === 1 ? 'item' : 'items'}`
                  : file.folder && !indented
                    ? file.folder
                    : 'Diagram'}
                {relTime ? ` · ${relTime}` : ''}
              </p>
            </div>

            {!showCheckbox && (
              <div className="hidden group-hover:flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRequestMoveVaultFile(file);
                  }}
                  title="Move or copy to another folder / disk path"
                  className="p-1 rounded-md text-[#8E95A5] hover:text-[#2563EB] dark:hover:text-[#60A5FA] cursor-pointer"
                >
                  <FolderInput className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    beginVaultRename(file.relativePath, file.displayName);
                  }}
                  title="Rename drawing"
                  className="p-1 rounded-md text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4] cursor-pointer"
                >
                  <Edit3 className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteVaultEntry(file.relativePath);
                  }}
                  title="Delete drawing"
                  className="p-1 rounded-md text-[#8E95A5] hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            )}
          </>
        )}
      </div>
    );
  };

  const renderFolderHeaderRow = (
    folder: VaultFolderEntry,
    isCollapsed: boolean,
    loadedCount: number,
    totalCount: number
  ) => {
    const isRenaming = renamingVaultPath === folder.relativePath;
    const isDropTarget = dragOverFolder === folder.relativePath;
    const isDraggingThis = draggingVaultPath === folder.relativePath;
    const depth = Math.max(0, folder.relativePath.split('/').length - 1);

    return (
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
          if (!isRenaming) toggleFolder(folder.relativePath, loadedCount, totalCount);
        }}
        onDoubleClick={(e) => {
          e.stopPropagation();
          beginVaultRename(folder.relativePath, folder.name);
        }}
        title={`${folder.relativePath} · Drag onto another folder to nest · Double-click to rename`}
        style={{ paddingLeft: `${8 + Math.min(3, depth) * 10}px` }}
        className={`group h-[30px] pr-2 rounded-lg flex items-center justify-between gap-1.5 cursor-pointer transition-colors ${
          isDraggingThis ? 'opacity-45' : ''
        } ${
          isDropTarget
            ? 'bg-[#2563EB]/15 dark:bg-[#3B82F6]/25 ring-1 ring-[#2563EB]/50'
            : 'hover:bg-black/[0.035] dark:hover:bg-white/[0.045]'
        }`}
      >
        {isRenaming ? (
          <div
            className="flex-1 min-w-0 flex items-center gap-1"
            onClick={(e) => e.stopPropagation()}
          >
            <input
              type="text"
              autoFocus
              value={vaultRenameDraft}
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
              className="flex-1 min-w-0 px-1.5 py-0.5 text-xs rounded bg-white dark:bg-[#101218] border border-[#2563EB]/60 text-[#181B20] dark:text-[#ECEFF4] focus:outline-none"
            />
          </div>
        ) : (
          <>
            <div className="flex items-center gap-1.5 min-w-0 flex-1 text-[#334155] dark:text-[#CBD5E1]">
              {isCollapsed ? (
                <ChevronRight className="w-3.5 h-3.5 text-[#8E95A5] shrink-0" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5 text-[#8E95A5] shrink-0" />
              )}
              <Folder className="w-3.5 h-3.5 text-[#64748B] dark:text-[#94A3B8] shrink-0" />
              <span className="text-[12px] font-medium truncate">{folder.name}</span>
            </div>

            <span className="text-[10px] font-mono tabular-nums text-[#8E95A5] group-hover:hidden">
              {totalCount.toLocaleString()}
            </span>

            <div className="hidden group-hover:flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectTab('draw');
                  onCreateVaultDrawing(folder.relativePath);
                }}
                title={`New drawing in ${folder.name}`}
                className="p-1 rounded-md text-[#8E95A5] hover:text-[#2563EB] dark:hover:text-[#60A5FA] cursor-pointer"
              >
                <Plus className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  beginVaultRename(folder.relativePath, folder.name);
                }}
                title="Rename folder"
                className="p-1 rounded-md text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4] cursor-pointer"
              >
                <Edit3 className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDeleteVaultEntry(folder.relativePath);
                }}
                title="Delete folder"
                className="p-1 rounded-md text-[#8E95A5] hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          </>
        )}
      </div>
    );
  };

  const totalDrawings = vaultTree?.totalFiles ?? vaultTree?.files.length ?? 0;
  const compactTotalDrawings =
    totalDrawings >= 1_000_000
      ? `${(totalDrawings / 1_000_000).toFixed(1)}M`
      : totalDrawings >= 10_000
        ? `${Math.round(totalDrawings / 1_000)}k`
        : totalDrawings >= 1_000
          ? `${(totalDrawings / 1_000).toFixed(1)}k`
          : String(totalDrawings);

  return (
    <aside
      style={{ width: `${width}px` }}
      className={`lumina-island shrink-0 h-full overflow-hidden select-none ${
        isDragging ? '' : 'transition-[width] duration-150 ease-out'
      }`}
      aria-label="Sidebar"
    >
      <div style={{ width: `${innerWidth}px` }} className="h-full flex flex-col">
        {/* Dual-Section Workspace Switcher: Agent | Drawing */}
        <div className="px-3 pt-2.5 pb-1.5">
          <div className="grid grid-cols-2 p-0.5 rounded-lg bg-[#F1F5F9] dark:bg-[#101218] border border-black/[0.06] dark:border-white/[0.07]">
            <button
              type="button"
              onClick={() => {
                setSection('agent');
                if (activeTab === 'draw') onSelectTab('chat');
              }}
              className={`py-1.5 px-2 rounded-md text-[11px] font-medium transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                section === 'agent'
                  ? 'bg-white dark:bg-[#1C202B] text-[#181B20] dark:text-[#ECEFF4] shadow-xs'
                  : 'text-[#64748B] dark:text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4]'
              }`}
            >
              <MessageSquare className="w-3 h-3 shrink-0" />
              <span>Agent</span>
              <span className="text-[10px] font-mono tabular-nums opacity-65">{sessions.length}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSection('drawing');
                onSelectTab('draw');
              }}
              title={`${totalDrawings.toLocaleString()} drawings in vault`}
              className={`py-1.5 px-2 rounded-md text-[11px] font-medium transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                section === 'drawing'
                  ? 'bg-white dark:bg-[#1C202B] text-[#181B20] dark:text-[#ECEFF4] shadow-xs'
                  : 'text-[#64748B] dark:text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4]'
              }`}
            >
              <PenTool className="w-3 h-3 shrink-0" />
              <span>Drawing</span>
              <span className="text-[10px] font-mono tabular-nums opacity-65">
                {compactTotalDrawings}
              </span>
            </button>
          </div>
        </div>

        {section === 'agent' ? (
          <>
            <div className="px-3 pt-1 pb-2">
              <button
                type="button"
                onClick={() => {
                  onSelectTab('chat');
                  onCreateSession();
                }}
                data-lumina-tooltip="New chat thread"
                data-tooltip-shortcut={getShortcutLabel('newThread')}
                data-tooltip-side="bottom"
                className="w-full py-2 px-3 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer shadow-xs"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" strokeWidth={2.2} />
                <span>New thread</span>
              </button>
            </div>

            <div className="flex-1 min-h-0 flex flex-col px-3 pt-0.5 pb-2">
              <div className="px-1 mb-1.5 flex items-center justify-between text-[11px] text-[#64748B] dark:text-[#8E95A5]">
                <span className="font-medium">Agent Threads</span>
                <div className="flex items-center gap-1.5">
                  <span className="font-mono tabular-nums">{filteredSessions.length}</span>
                  {onBulkDeleteSessions && sessions.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setSessionSelectMode((prev) => {
                          if (prev) {
                            setSelectedSessionIds(new Set());
                            setConfirmSessionBulkDelete(false);
                          }
                          return !prev;
                        });
                      }}
                      data-lumina-tooltip={sessionSelectMode ? 'Exit multi-select' : 'Select multiple threads'}
                      aria-label="Toggle thread multi-select"
                      aria-pressed={sessionSelectMode}
                      className={`p-1 rounded transition-colors cursor-pointer ${
                        sessionSelectMode
                          ? 'text-[#2563EB] dark:text-[#60A5FA] bg-[#2563EB]/[0.1] dark:bg-[#3B82F6]/[0.18]'
                          : 'text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4]'
                      }`}
                    >
                      <CheckSquare className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>

              {(sessionSelectMode || selectedSessionIds.size > 0) && (
                <div className="mb-2 px-2 py-1.5 rounded-lg bg-[#F4F6FA] dark:bg-[#101218] border border-black/[0.06] dark:border-white/[0.07] flex items-center justify-between gap-1.5 text-[10.5px]">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="font-mono tabular-nums font-medium text-[#181B20] dark:text-[#ECEFF4]">
                      {selectedSessionIds.size} selected
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        if (selectedSessionIds.size === filteredSessions.length) {
                          setSelectedSessionIds(new Set());
                        } else {
                          setSelectedSessionIds(new Set(filteredSessions.map((s) => s.id)));
                        }
                        setConfirmSessionBulkDelete(false);
                      }}
                      className="text-[#2563EB] dark:text-[#60A5FA] hover:underline cursor-pointer"
                    >
                      {selectedSessionIds.size === filteredSessions.length ? 'None' : 'All'}
                    </button>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {selectedSessionIds.size > 0 && onBulkDeleteSessions && (
                      <button
                        type="button"
                        onClick={() => {
                          if (!confirmSessionBulkDelete) {
                            setConfirmSessionBulkDelete(true);
                            return;
                          }
                          const ids = Array.from(selectedSessionIds);
                          setSelectedSessionIds(new Set());
                          setSessionSelectMode(false);
                          setConfirmSessionBulkDelete(false);
                          void onBulkDeleteSessions(ids);
                        }}
                        className={`px-1.5 py-0.5 rounded font-medium cursor-pointer transition-colors ${
                          confirmSessionBulkDelete
                            ? 'bg-rose-600 text-white hover:bg-rose-700'
                            : 'text-rose-600 dark:text-rose-400 hover:bg-rose-500/10'
                        }`}
                      >
                        {confirmSessionBulkDelete ? 'Confirm' : 'Delete'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setSessionSelectMode(false);
                        setSelectedSessionIds(new Set());
                        setConfirmSessionBulkDelete(false);
                      }}
                      className="px-1 py-0.5 rounded text-[#6B7280] dark:text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4] cursor-pointer"
                    >
                      Done
                    </button>
                  </div>
                </div>
              )}

              <div className="relative mb-2">
                <Search className="w-3.5 h-3.5 text-[#8E95A5] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={filterText}
                  onChange={(e) => {
                    setFilterText(e.target.value);
                    setFocusedSessionId(null);
                  }}
                  onKeyDown={handleSessionListKeyNav}
                  placeholder="Filter threads… (↑↓)"
                  aria-label="Filter threads"
                  className="w-full pl-8 pr-7 py-1.5 text-xs rounded-lg bg-[#F4F6FA] dark:bg-[#101218] text-[#181B20] dark:text-[#ECEFF4] placeholder:text-[#8E95A5] focus:outline-none focus:ring-1 focus:ring-[#2563EB]/40"
                />
                {filterText && (
                  <button
                    type="button"
                    onClick={() => setFilterText('')}
                    aria-label="Clear filter"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4] cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>

              <div
                ref={listParentRef}
                onKeyDown={handleSessionListKeyNav}
                className="flex-1 overflow-y-auto island-scroll"
              >
                {agentRows.length === 0 ? (
                  <div className="px-2 py-8 text-center text-[11px] text-[#6B7280] dark:text-[#8E95A5]">
                    {sessions.length === 0 ? 'No threads in this workspace yet.' : 'No matching threads.'}
                  </div>
                ) : (
                  <div
                    style={{
                      height: `${rowVirtualizer.getTotalSize()}px`,
                      width: '100%',
                      position: 'relative',
                    }}
                  >
                    {rowVirtualizer.getVirtualItems().map((virtualRow) => {
                      const row = agentRows[virtualRow.index];
                      if (!row) return null;

                      if (row.kind === 'header') {
                        return (
                          <div
                            key={row.key}
                            style={{
                              position: 'absolute',
                              top: 0,
                              left: 0,
                              width: '100%',
                              height: `${virtualRow.size}px`,
                              transform: `translateY(${virtualRow.start}px)`,
                            }}
                            className="px-2 flex items-center justify-between text-[10px] font-medium text-[#8E95A5] dark:text-[#6B7280] select-none"
                          >
                            <span>{row.label}</span>
                            <span className="font-mono tabular-nums opacity-75">{row.count}</span>
                          </div>
                        );
                      }

                      const session = row.session;
                      const isSelected = activeTab === 'chat' && activeSessionId === session.id;
                      const isKeyFocused = focusedSessionId === session.id;
                      const isEditing = editingId === session.id;
                      const isChecked = selectedSessionIds.has(session.id);
                      const showCheckbox = sessionSelectMode || selectedSessionIds.size > 0;
                      const relTime = formatRelativeTime(session.updatedAt);

                      return (
                        <div
                          key={row.key}
                          style={{
                            position: 'absolute',
                            top: 0,
                            left: 0,
                            width: '100%',
                            height: `${virtualRow.size}px`,
                            transform: `translateY(${virtualRow.start}px)`,
                          }}
                          className="py-0.5"
                        >
                          <div
                            onClick={() => {
                              if (isEditing) return;
                              if (showCheckbox) {
                                toggleSelectSessionId(session.id);
                                return;
                              }
                              setFocusedSessionId(session.id);
                              onSelectTab('chat');
                              onSelectSession(session);
                            }}
                            onDoubleClick={() => {
                              if (!showCheckbox) beginRename(session);
                            }}
                            role="button"
                            tabIndex={0}
                            onKeyDown={(e) => {
                              if (isEditing) return;
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                if (showCheckbox) {
                                  toggleSelectSessionId(session.id);
                                } else {
                                  onSelectTab('chat');
                                  onSelectSession(session);
                                }
                              }
                            }}
                            className={`group relative h-full px-2.5 rounded-lg flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                              isChecked
                                ? 'bg-[#2563EB]/[0.12] dark:bg-[#3B82F6]/[0.2] text-[#181B20] dark:text-[#ECEFF4]'
                                : isSelected
                                  ? 'bg-[#2563EB]/[0.1] dark:bg-[#3B82F6]/[0.18] text-[#181B20] dark:text-[#ECEFF4]'
                                  : isKeyFocused
                                    ? 'bg-black/[0.05] dark:bg-white/[0.07] text-[#181B20] dark:text-[#ECEFF4]'
                                    : 'hover:bg-black/[0.035] dark:hover:bg-white/[0.045] text-[#374151] dark:text-[#C5CBD8]'
                            }`}
                          >
                            {isSelected && !showCheckbox && (
                              <span
                                aria-hidden="true"
                                className="absolute left-0 top-2 bottom-2 w-[2.5px] rounded-full bg-[#2563EB] dark:bg-[#60A5FA]"
                              />
                            )}

                            {showCheckbox && (
                              <span
                                aria-hidden="true"
                                className={`w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 transition-colors ${
                                  isChecked
                                    ? 'bg-[#2563EB] border-[#2563EB] text-white'
                                    : 'border-black/20 dark:border-white/25 bg-transparent'
                                }`}
                              >
                                {isChecked && <Check className="w-2.5 h-2.5" strokeWidth={2.5} />}
                              </span>
                            )}

                            {isEditing ? (
                              <div
                                className="flex-1 min-w-0 flex items-center gap-1"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <input
                                  type="text"
                                  autoFocus
                                  value={draftTitle}
                                  onChange={(e) => setDraftTitle(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      commitRename(session);
                                    } else if (e.key === 'Escape') {
                                      e.preventDefault();
                                      setEditingId(null);
                                    }
                                  }}
                                  onBlur={() => commitRename(session)}
                                  className="flex-1 min-w-0 px-1.5 py-0.5 text-xs rounded bg-white dark:bg-[#101218] border border-[#2563EB]/60 text-[#181B20] dark:text-[#ECEFF4] focus:outline-none"
                                />
                                <button
                                  type="button"
                                  onMouseDown={(e) => {
                                    e.preventDefault();
                                    commitRename(session);
                                  }}
                                  title="Save title"
                                  className="p-1 rounded text-emerald-600 dark:text-emerald-400 hover:bg-black/[0.05] dark:hover:bg-white/[0.07]"
                                >
                                  <Check className="w-3 h-3" />
                                </button>
                              </div>
                            ) : (
                              <>
                                <div className="min-w-0 flex-1 pl-0.5">
                                  <div className="flex items-center gap-1.5">
                                    {session.pinned && (
                                      <Pin className="w-2.5 h-2.5 text-[#2563EB] dark:text-[#60A5FA] shrink-0" />
                                    )}
                                    <p className="text-[12px] font-medium truncate leading-snug">
                                      {session.title}
                                    </p>
                                  </div>
                                  <p className="text-[10px] text-[#6B7280] dark:text-[#8E95A5] truncate tabular-nums mt-0.5">
                                    {developMode ? (
                                      <span className="font-mono">
                                        {session.searchAlgorithm} · {session.messageCount}
                                        {relTime ? ` · ${relTime}` : ''}
                                      </span>
                                    ) : (
                                      <span>
                                        {session.messageCount}{' '}
                                        {session.messageCount === 1 ? 'msg' : 'msgs'}
                                        {relTime ? ` · ${relTime}` : ''}
                                      </span>
                                    )}
                                  </p>
                                </div>

                                {!showCheckbox && (
                                  <div className="hidden group-hover:flex items-center gap-0.5 shrink-0">
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        beginRename(session);
                                      }}
                                      title="Rename thread"
                                      className="p-1 rounded-md text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4] cursor-pointer"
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
                                      className="p-1 rounded-md text-[#8E95A5] hover:text-[#2563EB] dark:hover:text-[#60A5FA] cursor-pointer"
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
                                      className="p-1 rounded-md text-[#8E95A5] hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                    </button>
                                  </div>
                                )}
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </>
        ) : (
          /* Drawing Vault Section */
          <>
            <input
              ref={excalidrawInputRef}
              type="file"
              accept=".excalidraw,.json"
              onChange={handleExcalidrawUpload}
              className="hidden"
            />

            <div className="px-3 pt-1 pb-2 flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  onSelectTab('draw');
                  onCreateVaultDrawing('');
                }}
                className="flex-1 py-2 px-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer shadow-xs"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" strokeWidth={2.2} />
                <span>New</span>
              </button>
              <button
                type="button"
                onClick={() => setCreatingFolder((v) => !v)}
                title="New folder in vault"
                className="p-2 rounded-lg bg-[#F1F5F9] dark:bg-[#101218] hover:bg-[#E2E8F0] dark:hover:bg-[#1E2330] text-[#475569] dark:text-[#94A3B8] transition-colors cursor-pointer"
              >
                <FolderPlus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setVaultSelectMode((v) => {
                    if (v) {
                      setSelectedVaultPaths(new Set());
                      setConfirmSidebarBulkDelete(false);
                      setSidebarBulkMoveOpen(false);
                    }
                    return !v;
                  });
                }}
                title={vaultSelectMode ? 'Exit multi-select' : 'Select multiple drawings for bulk move / delete'}
                aria-pressed={vaultSelectMode}
                className={`p-2 rounded-lg transition-colors cursor-pointer ${
                  vaultSelectMode || selectedVaultPaths.size > 0
                    ? 'bg-[#2563EB]/15 text-[#2563EB] dark:text-[#60A5FA]'
                    : 'bg-[#F1F5F9] dark:bg-[#101218] hover:bg-[#E2E8F0] dark:hover:bg-[#1E2330] text-[#475569] dark:text-[#94A3B8]'
                }`}
              >
                <CheckSquare className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => excalidrawInputRef.current?.click()}
                title="Import .excalidraw into vault"
                className="p-2 rounded-lg bg-[#F1F5F9] dark:bg-[#101218] hover:bg-[#E2E8F0] dark:hover:bg-[#1E2330] text-[#475569] dark:text-[#94A3B8] transition-colors cursor-pointer"
              >
                <FileUp className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={onRefreshVault}
                title="Refresh vault"
                className="p-2 rounded-lg bg-[#F1F5F9] dark:bg-[#101218] hover:bg-[#E2E8F0] dark:hover:bg-[#1E2330] text-[#475569] dark:text-[#94A3B8] transition-colors cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${vaultLoading ? 'animate-spin' : ''}`} />
              </button>
            </div>

            <div className="flex-1 min-h-0 flex flex-col px-3 pt-0.5 pb-2">
              {selectedVaultPaths.size > 0 && (
                <div className="mb-2 px-2 py-1.5 rounded-lg bg-[#2563EB]/[0.09] dark:bg-[#3B82F6]/[0.16] border border-[#2563EB]/25 flex items-center justify-between gap-1.5">
                  <span className="text-[11px] font-mono tabular-nums font-semibold text-[#1D4ED8] dark:text-[#93C5FD] truncate">
                    {selectedVaultPaths.size} selected
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    {confirmSidebarBulkDelete ? (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            const paths = Array.from(selectedVaultPaths);
                            setConfirmSidebarBulkDelete(false);
                            setSelectedVaultPaths(new Set());
                            setVaultSelectMode(false);
                            if (onBulkDeleteVaultEntries) {
                              void onBulkDeleteVaultEntries(paths);
                            } else {
                              for (const p of paths) onDeleteVaultEntry(p);
                            }
                          }}
                          className="h-6 px-2 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-[10.5px] font-medium cursor-pointer"
                        >
                          Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmSidebarBulkDelete(false)}
                          className="h-6 px-1.5 rounded-md text-[10.5px] text-[#64748B] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] cursor-pointer"
                        >
                          Cancel
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          ref={sidebarBulkMoveBtnRef}
                          type="button"
                          onClick={() => {
                            const rect = sidebarBulkMoveBtnRef.current?.getBoundingClientRect();
                            if (rect) {
                              setSidebarBulkMovePos({
                                top: Math.round(rect.bottom + 5),
                                left: Math.max(8, Math.min(Math.round(rect.left), window.innerWidth - 216)),
                              });
                            }
                            setSidebarBulkMoveOpen((v) => !v);
                          }}
                          title="Move selected drawings"
                          className="h-6 px-1.5 rounded-md bg-white dark:bg-[#161a24] border border-black/[0.08] dark:border-white/[0.1] text-[10.5px] font-medium text-[#181B20] dark:text-[#ECEFF4] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <FolderInput className="w-3 h-3 text-[#2563EB] dark:text-[#60A5FA]" />
                          <span>Move</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmSidebarBulkDelete(true)}
                          title="Delete selected drawings"
                          className="h-6 px-1.5 rounded-md bg-rose-600/12 hover:bg-rose-600/20 text-rose-600 dark:text-rose-400 text-[10.5px] font-medium inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedVaultPaths(new Set());
                            setVaultSelectMode(false);
                          }}
                          title="Clear selection"
                          className="p-1 rounded-md text-[#64748B] hover:text-[#181B20] dark:hover:text-[#ECEFF4] cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </>
                    )}
                  </div>
                  {sidebarBulkMoveOpen &&
                    sidebarBulkMovePos &&
                    createPortal(
                      <div
                        ref={sidebarBulkMoveMenuRef}
                        style={{
                          position: 'fixed',
                          top: sidebarBulkMovePos.top,
                          left: sidebarBulkMovePos.left,
                          width: 208,
                          zIndex: 9999,
                        }}
                        onMouseDown={(e) => e.stopPropagation()}
                        className="lumina-select-menu rounded-xl bg-white/97 dark:bg-[#161923]/97 backdrop-blur-md border border-black/[0.09] dark:border-white/[0.11] shadow-[0_14px_34px_-8px_rgba(15,23,42,0.22)] dark:shadow-[0_18px_40px_-8px_rgba(0,0,0,0.72)] p-1 space-y-0.5 max-h-60 overflow-y-auto island-scroll"
                      >
                        <div className="px-2 py-1 text-[10px] font-medium text-[#64748B] dark:text-[#94A3B8]">
                          Move to folder
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const paths = Array.from(selectedVaultPaths);
                            setSidebarBulkMoveOpen(false);
                            setSelectedVaultPaths(new Set());
                            setVaultSelectMode(false);
                            if (onBulkMoveVaultEntries) {
                              void onBulkMoveVaultEntries(paths, '');
                            } else {
                              for (const p of paths) onMoveVaultEntryDirect(p, '');
                            }
                          }}
                          className="w-full px-2 py-1.5 rounded-lg flex items-center gap-2 text-left text-xs text-[#181B20] dark:text-[#ECEFF4] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer"
                        >
                          <Folder className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
                          <span className="truncate">Vault root (General)</span>
                        </button>
                        {(vaultTree?.folders ?? []).map((folder) => (
                          <button
                            key={folder.relativePath}
                            type="button"
                            onClick={() => {
                              const paths = Array.from(selectedVaultPaths);
                              setSidebarBulkMoveOpen(false);
                              setSelectedVaultPaths(new Set());
                              setVaultSelectMode(false);
                              if (onBulkMoveVaultEntries) {
                                void onBulkMoveVaultEntries(paths, folder.relativePath);
                              } else {
                                for (const p of paths)
                                  onMoveVaultEntryDirect(p, folder.relativePath);
                              }
                            }}
                            className="w-full px-2 py-1.5 rounded-lg flex items-center gap-2 text-left text-xs text-[#181B20] dark:text-[#ECEFF4] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer"
                          >
                            <Folder className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA] shrink-0" />
                            <span className="truncate flex-1">{folder.relativePath}</span>
                          </button>
                        ))}
                      </div>,
                      document.body
                    )}
                </div>
              )}

              {creatingFolder && (
                <div className="mb-2 flex items-center gap-1">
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
                    placeholder="Folder name (e.g. Architecture)"
                    className="flex-1 min-w-0 px-2.5 py-1.5 text-xs rounded-lg bg-[#F4F6FA] dark:bg-[#101218] border border-[#2563EB]/50 text-[#181B20] dark:text-[#ECEFF4] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={commitNewFolder}
                    title="Create folder"
                    className="p-1.5 rounded-lg bg-[#2563EB] text-white hover:bg-[#1D4ED8] cursor-pointer"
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
                    className="p-1.5 rounded-lg text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              <div className="relative mb-2">
                <Search className="w-3.5 h-3.5 text-[#8E95A5] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={vaultFilter}
                  onChange={(e) => setVaultFilter(e.target.value)}
                  placeholder="Filter drawings…"
                  aria-label="Filter drawings"
                  className="w-full pl-8 pr-7 py-1.5 text-xs rounded-lg bg-[#F4F6FA] dark:bg-[#101218] text-[#181B20] dark:text-[#ECEFF4] placeholder:text-[#8E95A5] focus:outline-none focus:ring-1 focus:ring-[#2563EB]/40"
                />
                {vaultFilter && (
                  <button
                    type="button"
                    onClick={() => setVaultFilter('')}
                    aria-label="Clear filter"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4] cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>

              <div
                ref={vaultListParentRef}
                className={`flex-1 overflow-y-auto island-scroll rounded-lg transition-colors ${
                  dragOverFolder === '' ? 'bg-[#2563EB]/[0.07] ring-1 ring-[#2563EB]/40' : ''
                }`}
                onDragOver={(e) => {
                  const hasVaultDrag =
                    e.dataTransfer.types.includes('application/x-lumina-vault-file') ||
                    e.dataTransfer.types.includes('application/x-lumina-vault-folder') ||
                    e.dataTransfer.types.includes('application/x-lumina-vault-bulk');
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
                  if (dragOverFolder === '') {
                    handleDropOnFolder(e, '');
                  }
                }}
              >
                {vaultRows.length === 0 ? (
                  <div className="px-3 py-8 text-center space-y-2">
                    <p className="text-[11px] text-[#6B7280] dark:text-[#8E95A5]">
                      {serverSearchState?.loading
                        ? 'Searching vault…'
                        : totalDrawings === 0
                          ? 'Your drawing vault is empty.'
                          : 'No matching drawings.'}
                    </p>
                    {totalDrawings === 0 && (
                      <p className="text-[10px] text-[#8E95A5]">
                        Drawings save locally to your Documents vault and can be moved anywhere.
                      </p>
                    )}
                  </div>
                ) : (
                  <div
                    style={{
                      height: `${vaultVirtualizer.getTotalSize()}px`,
                      width: '100%',
                      position: 'relative',
                    }}
                  >
                    {vaultVirtualizer.getVirtualItems().map((virtualRow) => {
                      const row = vaultRows[virtualRow.index];
                      if (!row) return null;
                      return (
                        <div
                          key={row.key}
                          style={{
                            position: 'absolute',
                            top: 0,
                            left: 0,
                            width: '100%',
                            height: `${virtualRow.size}px`,
                            transform: `translateY(${virtualRow.start}px)`,
                          }}
                          className="py-0.5"
                        >
                          {row.kind === 'folder' &&
                            renderFolderHeaderRow(
                              row.folder,
                              row.isCollapsed,
                              row.loadedCount,
                              row.totalCount
                            )}
                          {row.kind === 'empty-folder' && (
                            <div className="pl-7 pr-2 py-1 text-[10px] text-[#8E95A5]">
                              Empty folder
                            </div>
                          )}
                          {row.kind === 'file' && renderVaultFileRow(row.file, row.indented)}
                          {row.kind === 'load-more-folder' && (
                            <button
                              type="button"
                              disabled={Boolean(loadingFolderPage[row.folderPath])}
                              onClick={() =>
                                void loadMoreFolderFiles(row.folderPath, row.loadedCount)
                              }
                              className="w-full pl-6 pr-2 py-1 text-left text-[10.5px] font-medium text-[#2563EB] dark:text-[#60A5FA] hover:underline disabled:opacity-50 cursor-pointer"
                            >
                              {loadingFolderPage[row.folderPath]
                                ? 'Loading…'
                                : `Load more (${row.loadedCount.toLocaleString()} / ${row.totalCount.toLocaleString()})`}
                            </button>
                          )}
                          {row.kind === 'load-more-search' && (
                            <button
                              type="button"
                              disabled={Boolean(serverSearchState?.loading)}
                              onClick={() => void loadMoreSearchResults()}
                              className="w-full px-2.5 py-1 text-left text-[10.5px] font-medium text-[#2563EB] dark:text-[#60A5FA] hover:underline disabled:opacity-50 cursor-pointer"
                            >
                              {serverSearchState?.loading
                                ? 'Loading…'
                                : `Load more matches (${row.loadedCount.toLocaleString()} / ${row.totalCount.toLocaleString()})`}
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </aside>
  );
});
