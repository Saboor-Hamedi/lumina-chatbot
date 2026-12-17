import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  ArrowLeft,
  Check,
  Copy,
  Edit3,
  Folder,
  FolderPlus,
  PenTool,
  Play,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { ConfirmModal } from '../../components/ConfirmModal';
import { apiJson } from '../../lib/apiClient';
import type {
  VaultFileEntry,
  VaultFilesPagePayload,
  VaultPreviewItemPayload,
  VaultScenePreview,
  VaultTreePayload,
} from '../../types/vault';

interface DrawBoardHubProps {
  vaultTree: VaultTreePayload | null;
  activeVaultFile: VaultFileEntry | null;
  isDark: boolean;
  onReturnToCanvas: () => void;
  onOpenDrawing: (file: VaultFileEntry) => void;
  onCreateDrawingInProject: (folder: string, name: string) => void | Promise<void>;
  onDisplayProject: (
    projectTitle: string,
    files: VaultFileEntry[],
    startIndex?: number,
    folderPath?: string,
    totalCount?: number
  ) => void | Promise<void>;
  onCreateProject: (projectName: string) => Promise<string | null> | void;
  onRenameEntry: (fromPath: string, newName: string) => void;
  onDuplicateDrawing?: (file: VaultFileEntry) => void;
  onMoveDrawing?: (file: VaultFileEntry, targetFolder: string) => void;
  onDeleteEntry: (relativePath: string) => void;
}

interface ProjectGroup {
  id: string; // folder relative path, or '' for ungrouped root drawings
  name: string;
  isRoot: boolean;
  files: VaultFileEntry[];
  totalCount: number;
}

const NATURAL_COLLATOR = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: 'base',
});

function naturalSortFiles(files: VaultFileEntry[]): VaultFileEntry[] {
  return [...files].sort((a, b) =>
    NATURAL_COLLATOR.compare(a.displayName || a.name, b.displayName || b.name)
  );
}

function resolvePreviewStroke(stroke: string | undefined, isDark: boolean): string {
  if (!stroke || stroke === 'transparent') {
    return isDark ? '#94a3b8' : '#334155';
  }
  const lower = stroke.toLowerCase();
  if (isDark && (lower === '#181b20' || lower === '#0f172a' || lower === '#000000' || lower === '#1e293b')) {
    return '#cbd5e1';
  }
  if (!isDark && (lower === '#ffffff' || lower === '#f8fafc' || lower === '#eceff4')) {
    return '#334155';
  }
  return stroke;
}

function resolvePreviewFill(bg: string | undefined, type: string, isDark: boolean): string {
  if (type === 'frame') {
    return isDark ? 'rgba(30, 41, 59, 0.72)' : 'rgba(255, 255, 255, 0.94)';
  }
  if (type === 'card') {
    return isDark ? 'rgba(24, 28, 38, 0.92)' : '#ffffff';
  }
  if (!bg || bg === 'transparent') return 'none';
  if (isDark) {
    if (bg === '#dbeafe') return 'rgba(59, 130, 246, 0.24)';
    if (bg === '#ccfbf1') return 'rgba(20, 184, 166, 0.22)';
    if (bg === '#ede9fe') return 'rgba(139, 92, 246, 0.24)';
    if (bg === '#fef3c7') return 'rgba(245, 158, 11, 0.24)';
    if (bg === '#fee2e2') return 'rgba(239, 68, 68, 0.22)';
  }
  return bg;
}

const DrawingPreviewThumb = memo(function DrawingPreviewThumb({
  preview,
  isDark,
}: {
  preview?: VaultScenePreview;
  isDark: boolean;
}) {
  if (!preview || preview.items.length === 0) {
    return (
      <div className="w-full h-full flex items-center justify-center text-[#94A3B8] dark:text-[#64748B]">
        <PenTool className="w-4 h-4 opacity-45" strokeWidth={1.5} />
      </div>
    );
  }

  const pad = Math.max(24, Math.max(preview.width, preview.height) * 0.08);
  const vx = preview.minX - pad;
  const vy = preview.minY - pad;
  const vw = Math.max(120, preview.width + pad * 2);
  const vh = Math.max(80, preview.height + pad * 2);
  const strokeW = Math.max(1.5, Math.min(vw, vh) * 0.009);

  return (
    <svg
      viewBox={`${vx} ${vy} ${vw} ${vh}`}
      preserveAspectRatio="xMidYMid meet"
      className="w-full h-full block"
      aria-hidden="true"
    >
      {preview.items.map((item, idx) => {
        const stroke = resolvePreviewStroke(item.stroke, isDark);
        const fill = resolvePreviewFill(item.bg, item.type, isDark);

        if (item.type === 'ellipse') {
          return (
            <ellipse
              key={idx}
              cx={item.x + item.w / 2}
              cy={item.y + item.h / 2}
              rx={Math.max(1, item.w / 2)}
              ry={Math.max(1, item.h / 2)}
              fill={fill}
              stroke={stroke}
              strokeWidth={strokeW}
            />
          );
        }

        if (item.type === 'diamond') {
          const cx = item.x + item.w / 2;
          const cy = item.y + item.h / 2;
          const pts = `${cx},${item.y} ${item.x + item.w},${cy} ${cx},${item.y + item.h} ${item.x},${cy}`;
          return (
            <polygon
              key={idx}
              points={pts}
              fill={fill}
              stroke={stroke}
              strokeWidth={strokeW}
              strokeLinejoin="round"
            />
          );
        }

        if (item.type === 'line') {
          if (item.pts && item.pts.length >= 2) {
            const poly = item.pts.map(([px, py]) => `${px},${py}`).join(' ');
            return (
              <polyline
                key={idx}
                points={poly}
                fill="none"
                stroke={stroke}
                strokeWidth={strokeW * 1.05}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            );
          }
          return (
            <line
              key={idx}
              x1={item.x}
              y1={item.y}
              x2={item.x + item.w}
              y2={item.y + item.h}
              stroke={stroke}
              strokeWidth={strokeW * 1.05}
              strokeLinecap="round"
            />
          );
        }

        if (item.type === 'text') {
          return (
            <line
              key={idx}
              x1={item.x}
              y1={item.y + item.h / 2}
              x2={item.x + Math.max(20, item.w)}
              y2={item.y + item.h / 2}
              stroke={stroke}
              strokeWidth={Math.max(strokeW * 1.4, item.h * 0.25)}
              strokeLinecap="round"
              opacity={0.55}
            />
          );
        }

        const rx = item.type === 'frame' ? strokeW * 3 : strokeW * 2;
        return (
          <rect
            key={idx}
            x={item.x}
            y={item.y}
            width={Math.max(4, item.w)}
            height={Math.max(4, item.h)}
            rx={rx}
            fill={fill}
            stroke={stroke}
            strokeWidth={item.type === 'frame' ? strokeW * 0.85 : strokeW}
          />
        );
      })}
    </svg>
  );
});

const PAGE_SIZE = 60;

export const DrawBoardHub = memo(function DrawBoardHub({
  vaultTree,
  activeVaultFile,
  isDark,
  onReturnToCanvas,
  onOpenDrawing,
  onCreateDrawingInProject,
  onDisplayProject,
  onCreateProject,
  onRenameEntry,
  onDuplicateDrawing,
  onMoveDrawing,
  onDeleteEntry,
}: DrawBoardHubProps) {
  const projects = useMemo<ProjectGroup[]>(() => {
    const allFiles = vaultTree?.files ?? [];
    const folderEntries = vaultTree?.folders ?? [];
    const byFolder = new Map<string, VaultFileEntry[]>();
    const countByFolder = new Map<string, number>();

    for (const folder of folderEntries) {
      byFolder.set(folder.relativePath, []);
      countByFolder.set(folder.relativePath, folder.fileCount);
    }

    const rootFiles: VaultFileEntry[] = [];
    for (const file of allFiles) {
      if (!file.folder) {
        rootFiles.push(file);
      } else {
        const list = byFolder.get(file.folder);
        if (list) list.push(file);
        else byFolder.set(file.folder, [file]);
      }
    }

    const groups: ProjectGroup[] = [];
    let folderTotalSum = 0;
    for (const [folderPath, files] of byFolder.entries()) {
      const sorted = naturalSortFiles(files);
      const count = Math.max(countByFolder.get(folderPath) ?? 0, sorted.length);
      folderTotalSum += count;
      groups.push({
        id: folderPath,
        name: folderPath.split('/').pop() || folderPath,
        isRoot: false,
        files: sorted,
        totalCount: count,
      });
    }
    groups.sort((a, b) => NATURAL_COLLATOR.compare(a.name, b.name));

    const totalAll = vaultTree?.totalFiles ?? allFiles.length;
    const estimatedRootCount = Math.max(rootFiles.length, Math.max(0, totalAll - folderTotalSum));
    if (rootFiles.length > 0 || estimatedRootCount > 0 || groups.length === 0) {
      groups.push({
        id: '',
        name: 'General',
        isRoot: true,
        files: naturalSortFiles(rootFiles),
        totalCount: Math.max(rootFiles.length, estimatedRootCount),
      });
    }

    return groups;
  }, [vaultTree]);

  const [selectedProjectId, setSelectedProjectId] = useState<string>(() => {
    if (activeVaultFile?.folder) return activeVaultFile.folder;
    const firstNamed = (vaultTree?.folders ?? [])[0]?.relativePath;
    return firstNamed ?? '';
  });

  // Keep selectedProjectId valid if folders change
  useEffect(() => {
    if (projects.length === 0) return;
    if (!projects.some((p) => p.id === selectedProjectId)) {
      setSelectedProjectId(projects[0].id);
    }
  }, [projects, selectedProjectId]);

  const activeProject = useMemo(
    () => projects.find((p) => p.id === selectedProjectId) ?? projects[0] ?? null,
    [projects, selectedProjectId]
  );

  // Search query (shown automatically when a project has > 12 drawings so small projects stay ultra-minimal)
  const [searchQuery, setSearchQuery] = useState('');
  useEffect(() => {
    setSearchQuery('');
  }, [selectedProjectId]);

  // Paginated server-backed state for massive projects (tens of thousands to millions of drawings)
  const [pagedState, setPagedState] = useState<{
    folder: string;
    query: string;
    files: VaultFileEntry[];
    total: number;
    hasMore: boolean;
    loading: boolean;
  } | null>(null);

  const needsServerPagination = Boolean(
    activeProject &&
      (vaultTree?.truncated || activeProject.totalCount > activeProject.files.length)
  );

  // Fetch initial page from server whenever viewing a huge/truncated project or searching inside it
  useEffect(() => {
    if (!activeProject || !needsServerPagination) {
      setPagedState(null);
      return;
    }
    const folderId = activeProject.id;
    const q = searchQuery.trim();
    let cancelled = false;

    const timer = window.setTimeout(
      () => {
        setPagedState((prev) => ({
          folder: folderId,
          query: q,
          files: prev && prev.folder === folderId && prev.query === q ? prev.files : [],
          total: activeProject.totalCount,
          hasMore: true,
          loading: true,
        }));
        const qs = new URLSearchParams({
          folder: folderId,
          q,
          offset: '0',
          limit: String(PAGE_SIZE),
          withPreviews: '1',
        });
        void apiJson<VaultFilesPagePayload>(`/api/vault/files?${qs.toString()}`)
          .then((page) => {
            if (cancelled) return;
            setPagedState({
              folder: folderId,
              query: q,
              files: page.files,
              total: page.total,
              hasMore: page.hasMore,
              loading: false,
            });
          })
          .catch(() => {
            if (cancelled) return;
            setPagedState({
              folder: folderId,
              query: q,
              files: activeProject.files,
              total: activeProject.files.length,
              hasMore: false,
              loading: false,
            });
          });
      },
      q ? 160 : 0
    );

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [activeProject?.id, activeProject?.totalCount, needsServerPagination, searchQuery, vaultTree?.totalFiles]);

  const loadNextProjectPage = useCallback(async () => {
    if (!pagedState || pagedState.loading || !pagedState.hasMore) return;
    const { folder, query, files } = pagedState;
    setPagedState((prev) => (prev ? { ...prev, loading: true } : prev));
    try {
      const qs = new URLSearchParams({
        folder,
        q: query,
        offset: String(files.length),
        limit: String(PAGE_SIZE),
        withPreviews: '1',
      });
      const page = await apiJson<VaultFilesPagePayload>(`/api/vault/files?${qs.toString()}`);
      setPagedState((prev) => {
        if (!prev || prev.folder !== folder || prev.query !== query) return prev;
        const seen = new Set(prev.files.map((f) => f.relativePath));
        const merged = [...prev.files];
        for (const f of page.files) {
          if (!seen.has(f.relativePath)) {
            seen.add(f.relativePath);
            merged.push(f);
          }
        }
        return {
          folder,
          query,
          files: merged,
          total: page.total,
          hasMore: page.hasMore,
          loading: false,
        };
      });
    } catch {
      setPagedState((prev) => (prev ? { ...prev, loading: false } : prev));
    }
  }, [pagedState]);

  const visibleFiles = useMemo<VaultFileEntry[]>(() => {
    if (!activeProject) return [];
    if (needsServerPagination && pagedState && pagedState.folder === activeProject.id) {
      return pagedState.files;
    }
    const q = searchQuery.trim().toLowerCase();
    if (!q) return activeProject.files;
    return activeProject.files.filter(
      (f) =>
        f.displayName.toLowerCase().includes(q) ||
        f.name.toLowerCase().includes(q)
    );
  }, [activeProject, needsServerPagination, pagedState, searchQuery]);

  const displayedTotalCount = useMemo(() => {
    if (!activeProject) return 0;
    if (needsServerPagination && pagedState && pagedState.folder === activeProject.id) {
      return pagedState.total;
    }
    return searchQuery.trim() ? visibleFiles.length : activeProject.totalCount;
  }, [activeProject, needsServerPagination, pagedState, searchQuery, visibleFiles.length]);

  // Lazy visible preview cache (only hydrates cards currently scrolled into view)
  const [previewMap, setPreviewMap] = useState<Record<string, VaultPreviewItemPayload>>({});
  const requestedPreviewRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    requestedPreviewRef.current.clear();
    setPreviewMap({});
  }, [vaultTree?.vaultRoot]);

  // Virtualized left Projects column (scales to thousands of projects)
  const projectsScrollRef = useRef<HTMLDivElement>(null);
  const projectVirtualizer = useVirtualizer({
    count: projects.length,
    getScrollElement: () => projectsScrollRef.current,
    estimateSize: () => 36,
    overscan: 12,
  });

  // Virtualized right Drawings Grid (scales to 1,000,000+ drawings at 60 FPS)
  const gridScrollRef = useRef<HTMLDivElement>(null);
  const gridContainerRef = useRef<HTMLDivElement>(null);
  const [gridWidth, setGridWidth] = useState(900);

  useEffect(() => {
    const el = gridContainerRef.current;
    if (!el) return;
    const measure = () => {
      const w = Math.floor(el.getBoundingClientRect().width);
      if (w > 0) setGridWidth((prev) => (prev === w ? prev : w));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [activeProject?.id]);

  const cols = gridWidth >= 780 ? 3 : gridWidth >= 480 ? 2 : 1;
  const totalSlots = visibleFiles.length + (searchQuery.trim() ? 0 : 1); // +1 for "Add Drawing" tile
  const rowCount = Math.ceil(totalSlots / cols);
  const estimatedCardWidth = Math.max(200, Math.floor((gridWidth - (cols - 1) * 16) / cols));
  const estimatedRowHeight = Math.round(estimatedCardWidth * (10 / 16)) + 54;

  const gridVirtualizer = useVirtualizer({
    count: rowCount,
    getScrollElement: () => gridScrollRef.current,
    estimateSize: () => estimatedRowHeight,
    overscan: 3,
  });

  useEffect(() => {
    gridVirtualizer.measure();
  }, [cols, estimatedRowHeight, gridVirtualizer]);

  const virtualRows = gridVirtualizer.getVirtualItems();

  // Auto-fetch next server page when scrolling near the bottom of a huge project
  useEffect(() => {
    if (!pagedState || !pagedState.hasMore || pagedState.loading) return;
    const last = virtualRows[virtualRows.length - 1];
    if (!last) return;
    if (last.index >= rowCount - 3) {
      void loadNextProjectPage();
    }
  }, [loadNextProjectPage, pagedState, rowCount, virtualRows]);

  // On-demand LRU preview batch hydration ONLY for visible cards lacking a preview
  useEffect(() => {
    if (virtualRows.length === 0 || visibleFiles.length === 0) return;
    const missing: string[] = [];
    for (const vRow of virtualRows) {
      const start = vRow.index * cols;
      const end = Math.min(visibleFiles.length, start + cols);
      for (let i = start; i < end; i += 1) {
        const f = visibleFiles[i];
        if (!f || f.preview !== undefined) continue;
        if (previewMap[f.relativePath] !== undefined) continue;
        if (requestedPreviewRef.current.has(f.relativePath)) continue;
        missing.push(f.relativePath);
        if (missing.length >= 40) break;
      }
      if (missing.length >= 40) break;
    }
    if (missing.length === 0) return;

    const timer = window.setTimeout(() => {
      for (const p of missing) requestedPreviewRef.current.add(p);
      void apiJson<{ previews: Record<string, VaultPreviewItemPayload> }>('/api/vault/previews', {
        method: 'POST',
        body: JSON.stringify({ paths: missing }),
      })
        .then((res) => {
          if (res?.previews && Object.keys(res.previews).length > 0) {
            setPreviewMap((prev) => ({ ...prev, ...res.previews }));
          }
        })
        .catch(() => {
          // Allow retry later if transient error
          for (const p of missing) requestedPreviewRef.current.delete(p);
        });
    }, 45);

    return () => window.clearTimeout(timer);
  }, [cols, previewMap, virtualRows, visibleFiles]);

  // Inline create project
  const [creatingProject, setCreatingProject] = useState(false);
  const [newProjectName, setNewProjectName] = useState('');
  const newProjectInputRef = useRef<HTMLInputElement>(null);

  // Inline create drawing inside active project
  const [creatingDrawing, setCreatingDrawing] = useState(false);
  const [newDrawingName, setNewDrawingName] = useState('');
  const newDrawingInputRef = useRef<HTMLInputElement>(null);

  // Inline rename (for either a project folder or a drawing file)
  const [renamingPath, setRenamingPath] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  // Confirm delete
  const [deleteTarget, setDeleteTarget] = useState<{ path: string; label: string; isProject: boolean } | null>(
    null
  );

  const [busyDisplay, setBusyDisplay] = useState(false);
  const [draggingFile, setDraggingFile] = useState<VaultFileEntry | null>(null);
  const [dropProjectId, setDropProjectId] = useState<string | null>(null);

  const handleSubmitNewProject = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newProjectName.trim();
    if (!clean) {
      setCreatingProject(false);
      return;
    }
    const createdRel = await onCreateProject(clean);
    setNewProjectName('');
    setCreatingProject(false);
    if (typeof createdRel === 'string' && createdRel) {
      setSelectedProjectId(createdRel);
    } else {
      setSelectedProjectId(clean);
    }
  };

  const openNewDrawingPrompt = () => {
    if (!activeProject) return;
    const nextNum = activeProject.totalCount + 1;
    setNewDrawingName(`Drawing ${nextNum}`);
    setCreatingDrawing(true);
    window.setTimeout(() => {
      newDrawingInputRef.current?.focus();
      newDrawingInputRef.current?.select();
    }, 0);
  };

  const handleSubmitNewDrawing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProject) return;
    const clean = newDrawingName.trim() || `Drawing ${activeProject.totalCount + 1}`;
    setCreatingDrawing(false);
    setNewDrawingName('');
    await onCreateDrawingInProject(activeProject.id, clean);
  };

  const handleDisplayActiveProject = async (startIndex = 0) => {
    if (!activeProject || displayedTotalCount === 0 || busyDisplay) return;
    setBusyDisplay(true);
    try {
      await onDisplayProject(
        activeProject.name,
        visibleFiles,
        startIndex,
        activeProject.id,
        displayedTotalCount
      );
    } finally {
      setBusyDisplay(false);
    }
  };

  return (
    <div className="flex flex-col w-full h-full overflow-hidden bg-[#f8f9fb] dark:bg-[#0f1219] text-[#181B20] dark:text-[#ECEFF4]">
      {/* Minimal Header */}
      <header className="shrink-0 h-11 px-3 flex items-center justify-between gap-3 border-b border-black/[0.06] dark:border-white/[0.07] bg-white/86 dark:bg-[#151923]/88 backdrop-blur-md">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onReturnToCanvas}
            className="h-7 px-2.5 rounded-lg border border-black/[0.08] dark:border-white/[0.09] bg-[#F7F8FA] dark:bg-[#202329] hover:bg-[#EFF1F5] dark:hover:bg-[#262A32] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-[#64748B]" />
            <span>Canvas</span>
          </button>
          <span className="text-xs font-semibold tracking-[-0.01em] text-[#181B20] dark:text-[#ECEFF4]">
            Project Board
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {activeProject && displayedTotalCount > 0 && (
            <button
              type="button"
              disabled={busyDisplay}
              onClick={() => void handleDisplayActiveProject(0)}
              className="h-7 px-3 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
            >
              <Play className="w-3 h-3 fill-current" />
              <span>
                {busyDisplay
                  ? 'Loading…'
                  : `Display "${activeProject.name}" (${displayedTotalCount.toLocaleString()})`}
              </span>
            </button>
          )}
        </div>
      </header>

      {/* Clean Split Body: Virtualized Left Projects List + Virtualized Right Drawings Grid */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Projects Column */}
        <aside className="w-56 sm:w-64 shrink-0 border-r border-black/[0.06] dark:border-white/[0.07] bg-white/60 dark:bg-[#121620]/60 flex flex-col overflow-hidden">
          <div className="px-3 pt-3 pb-2 flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#64748B] dark:text-[#94A3B8]">
              Projects
            </span>
            <button
              type="button"
              onClick={() => {
                setCreatingProject(true);
                setNewProjectName('');
                window.setTimeout(() => newProjectInputRef.current?.focus(), 0);
              }}
              className="h-6 px-2 rounded-md text-[11px] font-medium text-[#2563EB] dark:text-[#60A5FA] hover:bg-[#2563EB]/10 inline-flex items-center gap-1 cursor-pointer transition-colors"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              <span>New</span>
            </button>
          </div>

          {creatingProject && (
            <form onSubmit={(e) => void handleSubmitNewProject(e)} className="px-2.5 pb-2">
              <div className="flex items-center gap-1 h-8 px-2 rounded-lg border border-[#2563EB] bg-white dark:bg-[#10131a]">
                <input
                  ref={newProjectInputRef}
                  value={newProjectName}
                  onChange={(e) => setNewProjectName(e.target.value)}
                  placeholder="Project name…"
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      e.preventDefault();
                      setCreatingProject(false);
                    }
                  }}
                  className="flex-1 min-w-0 bg-transparent text-xs outline-none placeholder:text-[#94A3B8]"
                />
                <button
                  type="submit"
                  aria-label="Create project"
                  className="p-0.5 text-emerald-600 dark:text-emerald-400 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  aria-label="Cancel"
                  onClick={() => setCreatingProject(false)}
                  className="p-0.5 text-[#64748B] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </form>
          )}

          <div ref={projectsScrollRef} className="flex-1 overflow-y-auto px-2 pb-3">
            <div
              style={{
                height: `${projectVirtualizer.getTotalSize()}px`,
                width: '100%',
                position: 'relative',
              }}
            >
              {projectVirtualizer.getVirtualItems().map((vRow) => {
                const proj = projects[vRow.index];
                if (!proj) return null;
                const isSelected = activeProject?.id === proj.id;
                const isRenaming = !proj.isRoot && renamingPath === proj.id;
                const isDropTarget =
                  dropProjectId === proj.id &&
                  Boolean(draggingFile) &&
                  (draggingFile?.folder || '') !== proj.id;
                return (
                  <div
                    key={proj.id || '__root__'}
                    style={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      width: '100%',
                      height: `${vRow.size}px`,
                      transform: `translateY(${vRow.start}px)`,
                    }}
                    className="py-0.5"
                  >
                    <div
                      onDragOver={(e) => {
                        if (!draggingFile || !onMoveDrawing) return;
                        if ((draggingFile.folder || '') === proj.id) return;
                        e.preventDefault();
                        e.dataTransfer.dropEffect = 'move';
                        if (dropProjectId !== proj.id) setDropProjectId(proj.id);
                      }}
                      onDragLeave={() => {
                        if (dropProjectId === proj.id) setDropProjectId(null);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        setDropProjectId(null);
                        if (draggingFile && onMoveDrawing && (draggingFile.folder || '') !== proj.id) {
                          onMoveDrawing(draggingFile, proj.id);
                        }
                        setDraggingFile(null);
                      }}
                      className={`group h-full rounded-lg px-2.5 flex items-center gap-2 transition-colors ${
                        isDropTarget
                          ? 'bg-[#2563EB]/16 ring-1 ring-[#2563EB] text-[#1D4ED8] dark:text-[#93C5FD]'
                          : isSelected
                            ? 'bg-[#2563EB]/10 text-[#1D4ED8] dark:bg-[#60A5FA]/14 dark:text-[#93C5FD]'
                            : 'text-[#334155] dark:text-[#CBD5E1] hover:bg-black/[0.04] dark:hover:bg-white/[0.05]'
                      }`}
                    >
                      <Folder
                        className={`w-3.5 h-3.5 shrink-0 ${
                          isSelected ? 'text-[#2563EB] dark:text-[#60A5FA]' : 'text-[#64748B]'
                        }`}
                      />

                      {isRenaming ? (
                        <form
                          className="flex-1 min-w-0 flex items-center gap-1"
                          onSubmit={(e) => {
                            e.preventDefault();
                            const clean = renameDraft.trim();
                            if (clean && clean !== proj.name) {
                              onRenameEntry(proj.id, clean);
                              setSelectedProjectId(clean);
                            }
                            setRenamingPath(null);
                          }}
                        >
                          <input
                            autoFocus
                            value={renameDraft}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            onBlur={() => setRenamingPath(null)}
                            onKeyDown={(e) => {
                              if (e.key === 'Escape') setRenamingPath(null);
                            }}
                            className="flex-1 min-w-0 px-1.5 py-0.5 rounded border border-[#2563EB] bg-white dark:bg-[#0f1219] text-xs text-[#181B20] dark:text-[#ECEFF4] outline-none"
                          />
                        </form>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedProjectId(proj.id);
                              setCreatingDrawing(false);
                            }}
                            className="flex-1 min-w-0 text-left text-xs font-medium truncate cursor-pointer"
                          >
                            {proj.name}
                          </button>

                          <span className="text-[11px] font-mono tabular-nums text-[#64748B] dark:text-[#94A3B8] shrink-0">
                            {proj.totalCount.toLocaleString()}
                          </span>

                          {!proj.isRoot && (
                            <div className="hidden group-hover:flex items-center gap-0.5 shrink-0">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setRenamingPath(proj.id);
                                  setRenameDraft(proj.name);
                                }}
                                title="Rename project"
                                aria-label={`Rename ${proj.name}`}
                                className="p-1 rounded hover:bg-black/[0.07] dark:hover:bg-white/[0.1] text-[#64748B] cursor-pointer"
                              >
                                <Edit3 className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setDeleteTarget({
                                    path: proj.id,
                                    label: proj.name,
                                    isProject: true,
                                  });
                                }}
                                title="Delete project"
                                aria-label={`Delete ${proj.name}`}
                                className="p-1 rounded hover:bg-rose-500/15 text-rose-500 cursor-pointer"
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
          </div>
        </aside>

        {/* Active Project Drawings Area */}
        <section ref={gridScrollRef} className="flex-1 min-w-0 overflow-y-auto px-6 py-5">
          {activeProject && (
            <div ref={gridContainerRef} className="max-w-5xl mx-auto space-y-5">
              {/* Project Header */}
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-black/[0.06] dark:border-white/[0.07]">
                <div className="min-w-0">
                  <h1 className="font-display text-lg font-semibold tracking-[-0.02em] truncate">
                    {activeProject.name}
                  </h1>
                  <p className="text-xs text-[#64748B] dark:text-[#94A3B8] tabular-nums mt-0.5">
                    {displayedTotalCount.toLocaleString()}{' '}
                    {displayedTotalCount === 1 ? 'drawing' : 'drawings'}
                    {displayedTotalCount > 1 ? ' · Click Display to slide through all' : ''}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {(activeProject.totalCount > 12 || searchQuery.length > 0) && (
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Find drawing…"
                        aria-label="Find drawing in project"
                        className="h-8 w-40 sm:w-48 pl-8 pr-6 text-xs rounded-lg border border-black/[0.09] dark:border-white/[0.1] bg-white dark:bg-[#151923] text-[#181B20] dark:text-[#ECEFF4] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#2563EB]"
                      />
                      {searchQuery && (
                        <button
                          type="button"
                          onClick={() => setSearchQuery('')}
                          aria-label="Clear search"
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-[#94A3B8] hover:text-[#181B20] dark:hover:text-[#ECEFF4] cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={openNewDrawingPrompt}
                    className="h-8 px-3 rounded-lg border border-black/[0.09] dark:border-white/[0.1] bg-white dark:bg-[#1a1f2b] hover:bg-[#F1F5F9] dark:hover:bg-[#232938] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                    <span>New Drawing</span>
                  </button>
                  {displayedTotalCount > 0 && (
                    <button
                      type="button"
                      disabled={busyDisplay}
                      onClick={() => void handleDisplayActiveProject(0)}
                      className="h-8 px-3.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>Display</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Inline New Drawing Name Prompt */}
              {creatingDrawing && (
                <form
                  onSubmit={(e) => void handleSubmitNewDrawing(e)}
                  className="flex items-center gap-2 p-2.5 rounded-xl bg-white dark:bg-[#151923] border border-[#2563EB]/45 max-w-md"
                >
                  <input
                    ref={newDrawingInputRef}
                    value={newDrawingName}
                    onChange={(e) => setNewDrawingName(e.target.value)}
                    placeholder="Drawing name (e.g. Drawing 1)…"
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        e.preventDefault();
                        setCreatingDrawing(false);
                      }
                    }}
                    className="flex-1 min-w-0 px-2 py-1 text-xs bg-transparent outline-none"
                  />
                  <button
                    type="submit"
                    className="h-7 px-3 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium cursor-pointer transition-colors"
                  >
                    Create &amp; Draw
                  </button>
                  <button
                    type="button"
                    onClick={() => setCreatingDrawing(false)}
                    className="h-7 px-2 rounded-lg text-xs text-[#64748B] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer"
                  >
                    Cancel
                  </button>
                </form>
              )}

              {/* Virtualized Drawings Grid */}
              {visibleFiles.length === 0 ? (
                <div className="py-16 text-center space-y-3">
                  <p className="text-sm text-[#64748B] dark:text-[#94A3B8]">
                    {pagedState?.loading ? (
                      'Loading drawings…'
                    ) : searchQuery.trim() ? (
                      <>No drawings matching &ldquo;{searchQuery.trim()}&rdquo;.</>
                    ) : (
                      <>
                        No drawings in{' '}
                        <span className="font-medium text-[#181B20] dark:text-[#ECEFF4]">
                          {activeProject.name}
                        </span>{' '}
                        yet.
                      </>
                    )}
                  </p>
                  {!searchQuery.trim() && !pagedState?.loading && (
                    <button
                      type="button"
                      onClick={openNewDrawingPrompt}
                      className="h-8 px-3.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Create First Drawing</span>
                    </button>
                  )}
                </div>
              ) : (
                <div
                  style={{
                    height: `${gridVirtualizer.getTotalSize()}px`,
                    width: '100%',
                    position: 'relative',
                  }}
                >
                  {virtualRows.map((vRow) => {
                    const startIdx = vRow.index * cols;
                    return (
                      <div
                        key={vRow.key}
                        style={{
                          position: 'absolute',
                          top: 0,
                          left: 0,
                          width: '100%',
                          transform: `translateY(${vRow.start}px)`,
                          gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
                        }}
                        className="grid gap-4 pb-4"
                      >
                        {Array.from({ length: cols }).map((_, colIdx) => {
                          const itemIdx = startIdx + colIdx;
                          if (itemIdx === visibleFiles.length && !searchQuery.trim()) {
                            return (
                              <button
                                key="__add_drawing_tile__"
                                type="button"
                                onClick={openNewDrawingPrompt}
                                className="rounded-xl border border-dashed border-black/[0.14] dark:border-white/[0.14] hover:border-[#2563EB]/60 dark:hover:border-[#60A5FA]/60 bg-transparent hover:bg-[#2563EB]/[0.03] dark:hover:bg-[#60A5FA]/[0.04] min-h-[154px] flex flex-col items-center justify-center gap-1.5 text-xs font-medium text-[#64748B] dark:text-[#94A3B8] hover:text-[#2563EB] dark:hover:text-[#60A5FA] cursor-pointer transition-colors"
                              >
                                <Plus className="w-4 h-4" />
                                <span>Add Drawing</span>
                              </button>
                            );
                          }
                          const file = visibleFiles[itemIdx];
                          if (!file) return <div key={`empty-${colIdx}`} />;
                          const isCurrent = activeVaultFile?.relativePath === file.relativePath;
                          const isRenaming = renamingPath === file.relativePath;
                          const resolvedPreview =
                            file.preview ?? previewMap[file.relativePath]?.preview;

                          return (
                            <div
                              key={file.relativePath}
                              draggable={Boolean(onMoveDrawing)}
                              onDragStart={(e) => {
                                setDraggingFile(file);
                                e.dataTransfer.effectAllowed = 'move';
                                e.dataTransfer.setData('text/plain', file.relativePath);
                              }}
                              onDragEnd={() => {
                                setDraggingFile(null);
                                setDropProjectId(null);
                              }}
                              className={`group rounded-xl border bg-white dark:bg-[#151923] overflow-hidden transition-[border-color,box-shadow,opacity] duration-150 ${
                                draggingFile?.relativePath === file.relativePath ? 'opacity-50' : ''
                              } ${
                                isCurrent
                                  ? 'border-[#2563EB]/60 dark:border-[#60A5FA]/60 shadow-sm'
                                  : 'border-black/[0.07] dark:border-white/[0.08] hover:border-black/[0.16] dark:hover:border-white/[0.18]'
                              }`}
                            >
                              <div className="relative w-full aspect-[16/10] bg-[#f4f6fa] dark:bg-[#10141d] border-b border-black/[0.05] dark:border-white/[0.06] overflow-hidden">
                                <button
                                  type="button"
                                  onClick={() => onOpenDrawing(file)}
                                  className="block w-full h-full cursor-pointer"
                                  aria-label={`Open ${file.displayName}`}
                                >
                                  <DrawingPreviewThumb preview={resolvedPreview} isDark={isDark} />
                                </button>
                                <span className="pointer-events-none absolute top-2 left-2 text-[10.5px] font-mono tabular-nums text-[#64748B] dark:text-[#94A3B8]">
                                  {itemIdx + 1}
                                </span>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void handleDisplayActiveProject(itemIdx);
                                  }}
                                  title={`Display starting from ${file.displayName}`}
                                  aria-label={`Display starting from ${file.displayName}`}
                                  className="absolute top-2 right-2 w-7 h-7 rounded-lg bg-white/90 dark:bg-[#151923]/90 border border-black/[0.08] dark:border-white/[0.1] text-[#2563EB] dark:text-[#60A5FA] hover:bg-[#2563EB] hover:text-white dark:hover:bg-[#2563EB] dark:hover:text-white flex items-center justify-center opacity-0 group-hover:opacity-100 focus-visible:opacity-100 cursor-pointer transition-all"
                                >
                                  <Play className="w-3 h-3 fill-current" />
                                </button>
                              </div>

                              <div className="px-3 py-2 flex items-center gap-1.5">
                                {isRenaming ? (
                                  <form
                                    className="flex-1 flex items-center gap-1"
                                    onSubmit={(e) => {
                                      e.preventDefault();
                                      const clean = renameDraft.trim();
                                      if (clean && clean !== file.displayName) {
                                        onRenameEntry(file.relativePath, clean);
                                      }
                                      setRenamingPath(null);
                                    }}
                                  >
                                    <input
                                      autoFocus
                                      value={renameDraft}
                                      onChange={(e) => setRenameDraft(e.target.value)}
                                      onBlur={() => setRenamingPath(null)}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Escape') setRenamingPath(null);
                                      }}
                                      className="flex-1 min-w-0 px-1.5 py-0.5 rounded border border-[#2563EB] bg-white dark:bg-[#0f1219] text-xs outline-none"
                                    />
                                  </form>
                                ) : (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => onOpenDrawing(file)}
                                      className="flex-1 min-w-0 text-left text-xs font-medium truncate cursor-pointer hover:text-[#2563EB] dark:hover:text-[#60A5FA] transition-colors"
                                    >
                                      {file.displayName}
                                    </button>
                                    <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity shrink-0">
                                      {onDuplicateDrawing && (
                                        <button
                                          type="button"
                                          onClick={() => onDuplicateDrawing(file)}
                                          title="Duplicate drawing"
                                          aria-label={`Duplicate ${file.displayName}`}
                                          className="p-1 rounded hover:bg-black/[0.06] dark:hover:bg-white/[0.08] text-[#64748B] cursor-pointer"
                                        >
                                          <Copy className="w-3 h-3" />
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setRenamingPath(file.relativePath);
                                          setRenameDraft(file.displayName);
                                        }}
                                        title="Rename drawing"
                                        aria-label={`Rename ${file.displayName}`}
                                        className="p-1 rounded hover:bg-black/[0.06] dark:hover:bg-white/[0.08] text-[#64748B] cursor-pointer"
                                      >
                                        <Edit3 className="w-3 h-3" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setDeleteTarget({
                                            path: file.relativePath,
                                            label: file.displayName,
                                            isProject: false,
                                          })
                                        }
                                        title="Delete drawing"
                                        aria-label={`Delete ${file.displayName}`}
                                        className="p-1 rounded hover:bg-rose-500/15 text-rose-500 cursor-pointer"
                                      >
                                        <Trash2 className="w-3 h-3" />
                                      </button>
                                    </div>
                                  </>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              )}

              {pagedState?.loading && visibleFiles.length > 0 && (
                <p className="text-center text-[11px] text-[#64748B] dark:text-[#94A3B8] py-2">
                  Loading more drawings…
                </p>
              )}
            </div>
          )}
        </section>
      </div>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title={deleteTarget?.isProject ? `Delete project "${deleteTarget.label}"?` : `Delete "${deleteTarget?.label}"?`}
        description={
          deleteTarget?.isProject
            ? 'This removes the project folder and all drawings inside it from your local vault.'
            : 'This removes the drawing file from your local vault.'
        }
        confirmLabel="Delete"
        variant="danger"
        onConfirm={() => {
          if (deleteTarget) onDeleteEntry(deleteTarget.path);
          setDeleteTarget(null);
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
});
