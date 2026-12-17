import React, { memo, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Edit3,
  FileUp,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  GitBranch,
  LayoutGrid,
  List,
  PenTool,
  Play,
  Plus,
  Presentation,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { ConfirmModal } from '../../components/ConfirmModal';
import { STARTER_TEMPLATES, type DiagramTemplate } from '../templates/starterDiagrams';
import type { VaultFileEntry, VaultScenePreview, VaultTreePayload } from '../../types/vault';

export interface CreateProjectRequest {
  name: string;
  folder: string;
  templateId: string | 'blank';
  launchDisplay?: boolean;
}

interface DrawBoardHubProps {
  vaultTree: VaultTreePayload | null;
  activeVaultFile: VaultFileEntry | null;
  activeCanvasName: string;
  activeCanvasElementCount: number;
  isDark: boolean;
  onReturnToCanvas: () => void;
  onOpenProject: (target: { relativePath?: string; absPath?: string }, launchDisplay?: boolean) => void;
  onCreateProject: (req: CreateProjectRequest) => void | Promise<void>;
  onCreateFolder: (folderPath: string) => void;
  onRenameProject: (fromPath: string, newName: string) => void;
  onDuplicateProject: (file: VaultFileEntry) => void;
  onMoveProject: (file: VaultFileEntry) => void;
  onDeleteProject: (relativePath: string) => void;
  onImportExcalidraw: () => void;
  onOpenMermaidBuilder: () => void;
  onOpenChangeVaultDir: () => void;
}

type SortKey = 'updated' | 'name' | 'elements';
type ViewLayout = 'grid' | 'list';

function formatRelativeTime(ts: number): string {
  if (!Number.isFinite(ts) || ts <= 0) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  try {
    return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  } catch {
    return '';
  }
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

const ScenePreviewSvg = memo(function ScenePreviewSvg({
  preview,
  isDark,
  compact = false,
}: {
  preview?: VaultScenePreview;
  isDark: boolean;
  compact?: boolean;
}) {
  if (!preview || preview.items.length === 0) {
    return (
      <div className="w-full h-full flex items-center justify-center">
        <div className="flex flex-col items-center gap-1.5 text-[#94A3B8] dark:text-[#64748B]">
          <PenTool className={compact ? 'w-3.5 h-3.5 opacity-60' : 'w-5 h-5 opacity-50'} strokeWidth={1.5} />
          {!compact && <span className="text-[11px] font-normal">Blank canvas</span>}
        </div>
      </div>
    );
  }

  const pad = Math.max(preview.width, preview.height) * 0.09 + 24;
  const vbX = preview.minX - pad;
  const vbY = preview.minY - pad;
  const vbW = preview.width + pad * 2;
  const vbH = preview.height + pad * 2;
  const sw = Math.max(1.4, Math.max(vbW, vbH) / 140);

  return (
    <svg
      viewBox={`${vbX} ${vbY} ${vbW} ${vbH}`}
      className="w-full h-full block"
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
    >
      {preview.items.map((item, idx) => {
        const stroke = resolvePreviewStroke(item.stroke, isDark);
        const fill = resolvePreviewFill(item.bg, item.type, isDark);

        if (item.type === 'line' && item.pts && item.pts.length >= 2) {
          const d = item.pts.map(([px, py], i) => `${i === 0 ? 'M' : 'L'}${px} ${py}`).join(' ');
          return (
            <path
              key={idx}
              d={d}
              fill="none"
              stroke={stroke}
              strokeWidth={sw}
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity={0.78}
            />
          );
        }

        if (item.type === 'ellipse') {
          return (
            <ellipse
              key={idx}
              cx={item.x + item.w / 2}
              cy={item.y + item.h / 2}
              rx={item.w / 2}
              ry={item.h / 2}
              fill={fill}
              stroke={stroke}
              strokeWidth={sw}
            />
          );
        }

        if (item.type === 'diamond') {
          const cx = item.x + item.w / 2;
          const cy = item.y + item.h / 2;
          const points = `${cx},${item.y} ${item.x + item.w},${cy} ${cx},${item.y + item.h} ${item.x},${cy}`;
          return (
            <polygon
              key={idx}
              points={points}
              fill={fill}
              stroke={stroke}
              strokeWidth={sw}
              strokeLinejoin="round"
            />
          );
        }

        if (item.type === 'text') {
          return (
            <rect
              key={idx}
              x={item.x}
              y={item.y + item.h * 0.25}
              width={item.w}
              height={Math.max(sw * 2.2, item.h * 0.42)}
              rx={sw}
              fill={stroke}
              opacity={0.45}
            />
          );
        }

        if (item.type === 'frame') {
          return (
            <g key={idx}>
              <rect
                x={item.x}
                y={item.y}
                width={item.w}
                height={item.h}
                rx={sw * 3.5}
                fill={fill}
                stroke={stroke}
                strokeWidth={sw * 0.85}
                opacity={0.85}
              />
              <line
                x1={item.x}
                y1={item.y + Math.min(item.h * 0.14, sw * 10)}
                x2={item.x + item.w}
                y2={item.y + Math.min(item.h * 0.14, sw * 10)}
                stroke={stroke}
                strokeWidth={sw * 0.5}
                opacity={0.28}
              />
            </g>
          );
        }

        if (item.type === 'card') {
          const headerH = Math.min(item.h * 0.26, sw * 7.5);
          return (
            <g key={idx}>
              <rect
                x={item.x}
                y={item.y}
                width={item.w}
                height={item.h}
                rx={sw * 2.8}
                fill={fill}
                stroke={stroke}
                strokeWidth={sw * 0.8}
              />
              <rect
                x={item.x}
                y={item.y}
                width={item.w}
                height={headerH}
                rx={sw * 2.5}
                fill={stroke}
                opacity={0.18}
              />
            </g>
          );
        }

        return (
          <rect
            key={idx}
            x={item.x}
            y={item.y}
            width={item.w}
            height={item.h}
            rx={item.type === 'sticky' ? sw : sw * 2.5}
            fill={fill}
            stroke={item.type === 'sticky' ? 'none' : stroke}
            strokeWidth={sw}
          />
        );
      })}
    </svg>
  );
});

const TemplateMiniPreview = memo(function TemplateMiniPreview({
  templateId,
  isDark,
}: {
  templateId: string;
  isDark: boolean;
}) {
  const preview = useMemo<VaultScenePreview | undefined>(() => {
    if (templateId === 'blank') return undefined;
    const tpl = STARTER_TEMPLATES.find((t) => t.id === templateId);
    if (!tpl) return undefined;
    const els = tpl.createElements();
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    const items: VaultScenePreview['items'] = [];

    for (const el of els) {
      if (el.type === 'arrow' || el.type === 'line') {
        const pts: [number, number][] = (el.points ?? []).map((p) => [
          Math.round(el.x + p.x),
          Math.round(el.y + p.y),
        ]);
        for (const [px, py] of pts) {
          if (px < minX) minX = px;
          if (py < minY) minY = py;
          if (px > maxX) maxX = px;
          if (py > maxY) maxY = py;
        }
        if (pts.length >= 2) {
          items.push({ type: 'line', x: el.x, y: el.y, w: el.width, h: el.height, stroke: el.strokeColor, pts });
        }
        continue;
      }
      if (el.x < minX) minX = el.x;
      if (el.y < minY) minY = el.y;
      if (el.x + el.width > maxX) maxX = el.x + el.width;
      if (el.y + el.height > maxY) maxY = el.y + el.height;
      const mapped =
        el.type === 'ellipse' || el.type === 'diamond' || el.type === 'frame' || el.type === 'sticky' || el.type === 'card' || el.type === 'text'
          ? el.type
          : 'rect';
      items.push({
        type: mapped,
        x: el.x,
        y: el.y,
        w: el.width,
        h: el.height,
        stroke: el.strokeColor,
        bg: el.backgroundColor,
      });
    }

    if (!Number.isFinite(minX)) return undefined;
    return {
      minX,
      minY,
      width: Math.max(40, maxX - minX),
      height: Math.max(40, maxY - minY),
      items,
    };
  }, [templateId]);

  if (templateId === 'blank') {
    return (
      <div className="w-full h-full flex items-center justify-center">
        <div className="w-9 h-9 rounded-lg border border-dashed border-[#94A3B8]/55 dark:border-[#64748B]/55 flex items-center justify-center text-[#64748B] dark:text-[#94A3B8]">
          <Plus className="w-4 h-4" />
        </div>
      </div>
    );
  }

  return <ScenePreviewSvg preview={preview} isDark={isDark} />;
});

export const DrawBoardHub = memo(function DrawBoardHub({
  vaultTree,
  activeVaultFile,
  activeCanvasName,
  activeCanvasElementCount,
  isDark,
  onReturnToCanvas,
  onOpenProject,
  onCreateProject,
  onCreateFolder,
  onRenameProject,
  onDuplicateProject,
  onMoveProject,
  onDeleteProject,
  onImportExcalidraw,
  onOpenMermaidBuilder,
  onOpenChangeVaultDir,
}: DrawBoardHubProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedFolder, setSelectedFolder] = useState<string>('__all__');
  const [sortKey, setSortKey] = useState<SortKey>('updated');
  const [layout, setLayout] = useState<ViewLayout>('grid');

  // Create Project modal state
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [projectName, setProjectName] = useState('');
  const [projectFolder, setProjectFolder] = useState('');
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('blank');
  const [creatingProject, setCreatingProject] = useState(false);

  // Inline folder creation
  const [addingFolder, setAddingFolder] = useState(false);
  const [newFolderDraft, setNewFolderDraft] = useState('');

  // Inline project rename
  const [renamingPath, setRenamingPath] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  // Delete confirmation
  const [deleteTarget, setDeleteTarget] = useState<VaultFileEntry | null>(null);

  const folders = vaultTree?.folders ?? [];
  const allFiles = vaultTree?.files ?? [];

  const filteredFiles = useMemo(() => {
    const needle = searchQuery.trim().toLowerCase();
    const list = allFiles.filter((file) => {
      if (selectedFolder !== '__all__') {
        if (selectedFolder === '__root__') {
          if (file.folder !== '') return false;
        } else if (file.folder !== selectedFolder && !file.folder.startsWith(`${selectedFolder}/`)) {
          return false;
        }
      }
      if (!needle) return true;
      return (
        file.displayName.toLowerCase().includes(needle) ||
        file.folder.toLowerCase().includes(needle) ||
        file.relativePath.toLowerCase().includes(needle)
      );
    });

    const sorted = [...list];
    if (sortKey === 'name') {
      sorted.sort((a, b) => a.displayName.localeCompare(b.displayName));
    } else if (sortKey === 'elements') {
      sorted.sort((a, b) => (b.elementCount ?? 0) - (a.elementCount ?? 0));
    } else {
      sorted.sort((a, b) => b.updatedAt - a.updatedAt);
    }
    return sorted;
  }, [allFiles, searchQuery, selectedFolder, sortKey]);

  const openCreateModalWithTemplate = (templateId: string | 'blank', defaultName?: string) => {
    setSelectedTemplateId(templateId);
    setProjectName(defaultName ?? '');
    setProjectFolder(
      selectedFolder !== '__all__' && selectedFolder !== '__root__' ? selectedFolder : ''
    );
    setCreateModalOpen(true);
  };

  const handleSubmitCreate = async (launchDisplay = false) => {
    if (creatingProject) return;
    setCreatingProject(true);
    try {
      const tpl = STARTER_TEMPLATES.find((t) => t.id === selectedTemplateId);
      const finalName = projectName.trim() || (tpl ? tpl.label : 'Untitled Project');
      await onCreateProject({
        name: finalName,
        folder: projectFolder.trim(),
        templateId: selectedTemplateId,
        launchDisplay,
      });
      setCreateModalOpen(false);
      setProjectName('');
    } finally {
      setCreatingProject(false);
    }
  };

  const commitInlineRename = (file: VaultFileEntry) => {
    const clean = renameDraft.trim();
    setRenamingPath(null);
    if (clean && clean !== file.displayName) {
      onRenameProject(file.relativePath, clean);
    }
  };

  const commitNewFolder = () => {
    const clean = newFolderDraft.trim();
    setAddingFolder(false);
    setNewFolderDraft('');
    if (clean) {
      onCreateFolder(clean);
    }
  };

  const totalSlides = useMemo(
    () => allFiles.reduce((acc, f) => acc + (f.frameCount ?? 0), 0),
    [allFiles]
  );

  const quickTemplates: Array<{ id: string; label: string; subtitle: string; tpl?: DiagramTemplate }> = [
    { id: 'blank', label: 'Blank Canvas', subtitle: 'Freeform infinite board' },
    ...STARTER_TEMPLATES.slice(0, 3).map((tpl) => ({
      id: tpl.id,
      label: tpl.label,
      subtitle: tpl.description,
      tpl,
    })),
  ];

  return (
    <div className="flex flex-col w-full h-full overflow-hidden bg-[#f9fafc] dark:bg-[#0f1219] text-[#181B20] dark:text-[#ECEFF4]">
      {/* Clean 3-Zone Top Header Bar */}
      <header className="shrink-0 h-12 px-5 flex items-center justify-between gap-6 border-b border-black/[0.06] dark:border-white/[0.07] bg-white/90 dark:bg-[#151923]/92 backdrop-blur-md select-none">
        <div className="flex items-center gap-3 min-w-0">
          <h1 className="font-display text-[15px] font-semibold tracking-[-0.015em] whitespace-nowrap shrink-0">
            Project Board
          </h1>
          <span aria-hidden="true" className="text-black/15 dark:text-white/15 shrink-0">
            /
          </span>
          <button
            type="button"
            onClick={onOpenChangeVaultDir}
            title={vaultTree?.vaultRoot}
            className="text-xs font-mono text-[#64748B] dark:text-[#94A3B8] hover:text-[#181B20] dark:hover:text-[#ECEFF4] inline-flex items-center gap-1.5 truncate cursor-pointer transition-colors"
          >
            <FolderOpen className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{vaultTree?.displayRoot || '~/Documents/lumina-chatbot'}</span>
          </button>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onReturnToCanvas}
            className="h-8 px-3 rounded-lg border border-black/[0.08] dark:border-white/[0.1] bg-[#F7F8FA] dark:bg-[#1E222B] hover:bg-[#EFF1F5] dark:hover:bg-[#252A36] text-xs font-medium text-[#181B20] dark:text-[#ECEFF4] inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-[#64748B]" />
            <span>
              {activeVaultFile
                ? `Canvas: ${activeVaultFile.displayName.slice(0, 22)}${activeVaultFile.displayName.length > 22 ? '…' : ''}`
                : activeCanvasElementCount > 0
                  ? `Canvas: ${activeCanvasName.slice(0, 18)}`
                  : 'Open Canvas'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => openCreateModalWithTemplate('blank')}
            className="h-8 px-3.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0 shadow-xs"
          >
            <Plus className="w-3.5 h-3.5" strokeWidth={2.2} />
            <span>New Project</span>
          </button>
        </div>
      </header>

      {/* Main Scrollable Board Content */}
      <div className="flex-1 min-h-0 overflow-y-auto island-scroll">
        <div className="max-w-[1280px] mx-auto px-6 py-6 space-y-8">
          {/* Section 1: Create & Start a New Project */}
          <section aria-label="Start a new project" className="space-y-3.5">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <div>
                <h2 className="font-display text-sm font-semibold text-[#181B20] dark:text-[#ECEFF4]">
                  Create a New Project
                </h2>
                <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5">
                  Start from a blank canvas, a presentation storyboard, or import an existing diagram.
                </p>
              </div>

              <div className="flex items-center gap-4 text-xs text-[#64748B] dark:text-[#94A3B8]">
                <button
                  type="button"
                  onClick={onOpenMermaidBuilder}
                  className="inline-flex items-center gap-1.5 hover:text-[#2563EB] dark:hover:text-[#60A5FA] font-medium cursor-pointer transition-colors whitespace-nowrap shrink-0"
                >
                  <GitBranch className="w-3.5 h-3.5" />
                  <span>From Mermaid</span>
                </button>
                <span aria-hidden="true" className="text-black/15 dark:text-white/15">
                  ·
                </span>
                <button
                  type="button"
                  onClick={onImportExcalidraw}
                  className="inline-flex items-center gap-1.5 hover:text-[#2563EB] dark:hover:text-[#60A5FA] font-medium cursor-pointer transition-colors whitespace-nowrap shrink-0"
                >
                  <FileUp className="w-3.5 h-3.5" />
                  <span>Import Excalidraw</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              {quickTemplates.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() =>
                    openCreateModalWithTemplate(
                      item.id,
                      item.id === 'blank' ? '' : item.label
                    )
                  }
                  className="group text-left rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-white dark:bg-[#161923] hover:border-[#2563EB]/45 dark:hover:border-[#60A5FA]/45 transition-all duration-150 overflow-hidden cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/35"
                >
                  <div className="h-[112px] w-full bg-[#F4F6FA] dark:bg-[#10131C] border-b border-black/[0.05] dark:border-white/[0.06] p-3 overflow-hidden">
                    <TemplateMiniPreview templateId={item.id} isDark={isDark} />
                  </div>
                  <div className="px-3.5 py-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px] font-semibold text-[#181B20] dark:text-[#ECEFF4] group-hover:text-[#2563EB] dark:group-hover:text-[#60A5FA] transition-colors truncate">
                        {item.label}
                      </span>
                      <Plus className="w-3.5 h-3.5 text-[#94A3B8] group-hover:text-[#2563EB] dark:group-hover:text-[#60A5FA] shrink-0 transition-colors" />
                    </div>
                    <p className="text-[11.5px] text-[#64748B] dark:text-[#94A3B8] truncate mt-0.5">
                      {item.subtitle}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </section>

          <div className="border-t border-black/[0.06] dark:border-white/[0.07]" />

          {/* Section 2: Project Gallery & Display Launcher */}
          <section aria-label="Saved projects" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-baseline gap-3 min-w-0">
                <h2 className="font-display text-sm font-semibold text-[#181B20] dark:text-[#ECEFF4] whitespace-nowrap">
                  Your Projects
                </h2>
                <div className="flex items-center gap-2 text-xs text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                  <span>
                    {allFiles.length} {allFiles.length === 1 ? 'project' : 'projects'}
                  </span>
                  {totalSlides > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>
                        {totalSlides} display {totalSlides === 1 ? 'frame' : 'frames'}
                      </span>
                    </>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {/* Search input */}
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#8E95A5] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search projects…"
                    aria-label="Search projects"
                    className="h-8 w-48 sm:w-56 pl-8 pr-7 text-xs rounded-lg bg-white dark:bg-[#161923] border border-black/[0.08] dark:border-white/[0.09] text-[#181B20] dark:text-[#ECEFF4] placeholder:text-[#8E95A5] focus:outline-none focus:border-[#2563EB]/60"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Clear search"
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4] cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>

                {/* Sort segmented control */}
                <div
                  role="group"
                  aria-label="Sort projects"
                  className="h-8 p-0.5 rounded-lg bg-[#EFF2F7] dark:bg-[#161923] border border-black/[0.06] dark:border-white/[0.08] inline-flex items-center"
                >
                  {(
                    [
                      { id: 'updated', label: 'Recent' },
                      { id: 'name', label: 'Name' },
                      { id: 'elements', label: 'Size' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setSortKey(opt.id)}
                      className={`h-7 px-2.5 rounded-md text-[11.5px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        sortKey === opt.id
                          ? 'bg-white dark:bg-[#222736] text-[#181B20] dark:text-[#ECEFF4] shadow-2xs'
                          : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#181B20] dark:hover:text-[#ECEFF4]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {/* Grid / List layout toggle */}
                <div
                  role="group"
                  aria-label="View layout"
                  className="h-8 p-0.5 rounded-lg bg-[#EFF2F7] dark:bg-[#161923] border border-black/[0.06] dark:border-white/[0.08] inline-flex items-center"
                >
                  <button
                    type="button"
                    onClick={() => setLayout('grid')}
                    aria-label="Grid view"
                    aria-pressed={layout === 'grid'}
                    className={`w-7 h-7 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
                      layout === 'grid'
                        ? 'bg-white dark:bg-[#222736] text-[#2563EB] dark:text-[#60A5FA] shadow-2xs'
                        : 'text-[#64748B] dark:text-[#94A3B8]'
                    }`}
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setLayout('list')}
                    aria-label="List view"
                    aria-pressed={layout === 'list'}
                    className={`w-7 h-7 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
                      layout === 'list'
                        ? 'bg-white dark:bg-[#222736] text-[#2563EB] dark:text-[#60A5FA] shadow-2xs'
                        : 'text-[#64748B] dark:text-[#94A3B8]'
                    }`}
                  >
                    <List className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>

            {/* Folder filter bar */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedFolder('__all__')}
                className={`h-7 px-2.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  selectedFolder === '__all__'
                    ? 'bg-[#181B20] text-white dark:bg-[#ECEFF4] dark:text-[#111319]'
                    : 'text-[#475569] dark:text-[#94A3B8] hover:bg-black/[0.045] dark:hover:bg-white/[0.06]'
                }`}
              >
                All Projects
              </button>

              {folders.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedFolder('__root__')}
                  className={`h-7 px-2.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    selectedFolder === '__root__'
                      ? 'bg-[#181B20] text-white dark:bg-[#ECEFF4] dark:text-[#111319]'
                      : 'text-[#475569] dark:text-[#94A3B8] hover:bg-black/[0.045] dark:hover:bg-white/[0.06]'
                  }`}
                >
                  Root
                </button>
              )}

              {folders.map((folder) => (
                <button
                  key={folder.relativePath}
                  type="button"
                  onClick={() => setSelectedFolder(folder.relativePath)}
                  className={`h-7 px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    selectedFolder === folder.relativePath
                      ? 'bg-[#181B20] text-white dark:bg-[#ECEFF4] dark:text-[#111319]'
                      : 'text-[#475569] dark:text-[#94A3B8] hover:bg-black/[0.045] dark:hover:bg-white/[0.06]'
                  }`}
                >
                  <Folder className="w-3 h-3 opacity-75" />
                  <span>{folder.relativePath}</span>
                  <span className="text-[10.5px] font-mono tabular-nums opacity-65">
                    {folder.fileCount}
                  </span>
                </button>
              ))}

              {addingFolder ? (
                <form
                  className="inline-flex items-center gap-1"
                  onSubmit={(e) => {
                    e.preventDefault();
                    commitNewFolder();
                  }}
                >
                  <input
                    type="text"
                    autoFocus
                    value={newFolderDraft}
                    onChange={(e) => setNewFolderDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        setAddingFolder(false);
                        setNewFolderDraft('');
                      }
                    }}
                    placeholder="Folder name…"
                    className="h-7 w-36 px-2 text-xs rounded-lg bg-white dark:bg-[#161923] border border-[#2563EB]/60 text-[#181B20] dark:text-[#ECEFF4] focus:outline-none"
                  />
                  <button
                    type="submit"
                    aria-label="Create folder"
                    className="h-7 w-7 rounded-lg bg-[#2563EB] text-white inline-flex items-center justify-center cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAddingFolder(false);
                      setNewFolderDraft('');
                    }}
                    aria-label="Cancel folder creation"
                    className="h-7 w-7 rounded-lg text-[#64748B] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] inline-flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => setAddingFolder(true)}
                  className="h-7 px-2.5 rounded-lg text-xs font-medium text-[#64748B] dark:text-[#94A3B8] hover:text-[#2563EB] dark:hover:text-[#60A5FA] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] inline-flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap shrink-0"
                >
                  <FolderPlus className="w-3.5 h-3.5" />
                  <span>New Folder</span>
                </button>
              )}
            </div>

            {/* Populated / Empty States */}
            {filteredFiles.length === 0 ? (
              <div className="rounded-xl border border-dashed border-black/[0.12] dark:border-white/[0.12] bg-white/60 dark:bg-[#141822]/60 py-14 px-6 text-center space-y-3">
                <p className="font-display text-sm font-semibold text-[#181B20] dark:text-[#ECEFF4]">
                  {allFiles.length === 0 ? 'No projects in this vault yet' : 'No projects match your filter'}
                </p>
                <p className="text-xs text-[#64748B] dark:text-[#94A3B8] max-w-md mx-auto">
                  {allFiles.length === 0
                    ? 'Create your first project to sketch diagrams, organize slides, and present your work in Display Mode.'
                    : 'Try clearing your search query or switching to All Projects.'}
                </p>
                <div className="pt-1 flex items-center justify-center gap-2">
                  {allFiles.length === 0 ? (
                    <>
                      <button
                        type="button"
                        onClick={() => openCreateModalWithTemplate('presentation-deck', 'Project Presentation')}
                        className="h-8 px-3.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <Presentation className="w-3.5 h-3.5" />
                        <span>Create Presentation Project</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openCreateModalWithTemplate('blank')}
                        className="h-8 px-3.5 rounded-lg border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#1C202B] text-xs font-medium cursor-pointer hover:bg-black/[0.03] dark:hover:bg-white/[0.05] transition-colors"
                      >
                        Blank Canvas
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        setSelectedFolder('__all__');
                      }}
                      className="h-8 px-3.5 rounded-lg border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#1C202B] text-xs font-medium cursor-pointer transition-colors"
                    >
                      Reset Filters
                    </button>
                  )}
                </div>
              </div>
            ) : layout === 'grid' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 pb-6">
                {filteredFiles.map((file) => {
                  const isActive =
                    activeVaultFile &&
                    (activeVaultFile.absPath === file.absPath ||
                      activeVaultFile.relativePath === file.relativePath);
                  const isRenaming = renamingPath === file.relativePath;
                  const relTime = formatRelativeTime(file.updatedAt);
                  const canDisplay = (file.elementCount ?? 0) > 0;

                  return (
                    <article
                      key={file.relativePath}
                      className={`group rounded-xl border bg-white dark:bg-[#161923] transition-all duration-150 overflow-hidden flex flex-col ${
                        isActive
                          ? 'border-[#2563EB]/65 dark:border-[#60A5FA]/65 ring-1 ring-[#2563EB]/20'
                          : 'border-black/[0.08] dark:border-white/[0.08] hover:border-black/[0.18] dark:hover:border-white/[0.18]'
                      }`}
                    >
                      {/* Live Vector Preview Surface */}
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() =>
                          onOpenProject({ relativePath: file.relativePath, absPath: file.absPath }, false)
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onOpenProject({ relativePath: file.relativePath, absPath: file.absPath }, false);
                          }
                        }}
                        aria-label={`Open ${file.displayName}`}
                        className="relative h-[156px] w-full bg-[#F4F6FA] dark:bg-[#10131C] border-b border-black/[0.05] dark:border-white/[0.06] p-3 cursor-pointer overflow-hidden"
                      >
                        <ScenePreviewSvg preview={file.preview} isDark={isDark} />

                        {/* Hover Display & Open overlay actions */}
                        <div className="absolute inset-x-2.5 bottom-2.5 flex items-center justify-between gap-1.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity duration-150">
                          <span className="h-7 px-2.5 rounded-lg bg-white/95 dark:bg-[#161923]/95 border border-black/[0.08] dark:border-white/[0.1] text-[11px] font-medium text-[#181B20] dark:text-[#ECEFF4] inline-flex items-center shadow-xs">
                            Edit Canvas
                          </span>
                          {canDisplay && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenProject(
                                  { relativePath: file.relativePath, absPath: file.absPath },
                                  true
                                );
                              }}
                              className="h-7 px-2.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer shadow-xs transition-colors"
                            >
                              <Play className="w-3 h-3" />
                              <span>Display</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Card Body: Title + Unboxed Metadata + Actions */}
                      <div className="px-3.5 py-3 flex-1 flex flex-col justify-between gap-2">
                        <div className="min-w-0">
                          {isRenaming ? (
                            <form
                              className="flex items-center gap-1"
                              onSubmit={(e) => {
                                e.preventDefault();
                                commitInlineRename(file);
                              }}
                            >
                              <input
                                type="text"
                                autoFocus
                                value={renameDraft}
                                onChange={(e) => setRenameDraft(e.target.value)}
                                onBlur={() => commitInlineRename(file)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Escape') setRenamingPath(null);
                                }}
                                className="flex-1 min-w-0 px-1.5 py-0.5 text-xs font-medium rounded bg-[#F4F6FA] dark:bg-[#10131C] border border-[#2563EB]/60 focus:outline-none"
                              />
                              <button
                                type="submit"
                                aria-label="Save name"
                                className="p-1 text-emerald-600 cursor-pointer"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                            </form>
                          ) : (
                            <div className="flex items-center justify-between gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  onOpenProject(
                                    { relativePath: file.relativePath, absPath: file.absPath },
                                    false
                                  )
                                }
                                className="text-[13px] font-semibold text-left text-[#181B20] dark:text-[#ECEFF4] hover:text-[#2563EB] dark:hover:text-[#60A5FA] truncate cursor-pointer transition-colors"
                              >
                                {file.displayName}
                              </button>
                              {isActive && (
                                <span className="text-[10.5px] font-medium text-[#2563EB] dark:text-[#60A5FA] shrink-0">
                                  Active
                                </span>
                              )}
                            </div>
                          )}

                          {/* Zero-pill unboxed metadata line */}
                          <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8] truncate tabular-nums mt-0.5">
                            {file.folder ? `${file.folder} · ` : ''}
                            {typeof file.elementCount === 'number'
                              ? `${file.elementCount} ${file.elementCount === 1 ? 'item' : 'items'}`
                              : 'Canvas'}
                            {(file.frameCount ?? 0) > 0
                              ? ` · ${file.frameCount} ${file.frameCount === 1 ? 'slide' : 'slides'}`
                              : ''}
                            {relTime ? ` · ${relTime}` : ''}
                          </p>
                        </div>

                        <div className="pt-2 border-t border-black/[0.05] dark:border-white/[0.06] flex items-center justify-between gap-1">
                          <button
                            type="button"
                            disabled={!canDisplay}
                            onClick={() =>
                              onOpenProject(
                                { relativePath: file.relativePath, absPath: file.absPath },
                                true
                              )
                            }
                            className="h-7 px-2 rounded-md text-[11.5px] font-medium text-[#2563EB] dark:text-[#60A5FA] hover:bg-[#2563EB]/10 disabled:opacity-35 disabled:cursor-not-allowed inline-flex items-center gap-1 cursor-pointer transition-colors"
                          >
                            <Presentation className="w-3.5 h-3.5" />
                            <span>Display</span>
                          </button>

                          <div className="flex items-center gap-0.5">
                            <button
                              type="button"
                              onClick={() => {
                                setRenamingPath(file.relativePath);
                                setRenameDraft(file.displayName);
                              }}
                              title="Rename project"
                              aria-label={`Rename ${file.displayName}`}
                              className="w-7 h-7 rounded-md flex items-center justify-center text-[#64748B] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer transition-colors"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDuplicateProject(file)}
                              title="Duplicate project"
                              aria-label={`Duplicate ${file.displayName}`}
                              className="w-7 h-7 rounded-md flex items-center justify-center text-[#64748B] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer transition-colors"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onMoveProject(file)}
                              title="Move project"
                              aria-label={`Move ${file.displayName}`}
                              className="w-7 h-7 rounded-md flex items-center justify-center text-[#64748B] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer transition-colors"
                            >
                              <FolderInput className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(file)}
                              title="Delete project"
                              aria-label={`Delete ${file.displayName}`}
                              className="w-7 h-7 rounded-md flex items-center justify-center text-[#64748B] hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              /* Clean High-Density List View */
              <div className="rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-white dark:bg-[#161923] divide-y divide-black/[0.05] dark:divide-white/[0.06] overflow-hidden mb-6">
                {filteredFiles.map((file) => {
                  const isActive =
                    activeVaultFile &&
                    (activeVaultFile.absPath === file.absPath ||
                      activeVaultFile.relativePath === file.relativePath);
                  const relTime = formatRelativeTime(file.updatedAt);
                  const canDisplay = (file.elementCount ?? 0) > 0;

                  return (
                    <div
                      key={file.relativePath}
                      onClick={() =>
                        onOpenProject({ relativePath: file.relativePath, absPath: file.absPath }, false)
                      }
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onOpenProject({ relativePath: file.relativePath, absPath: file.absPath }, false);
                        }
                      }}
                      className={`px-3.5 py-2.5 flex items-center gap-3.5 cursor-pointer transition-colors ${
                        isActive
                          ? 'bg-[#2563EB]/[0.07] dark:bg-[#3B82F6]/[0.14]'
                          : 'hover:bg-black/[0.025] dark:hover:bg-white/[0.03]'
                      }`}
                    >
                      <div className="w-16 h-10 rounded-md bg-[#F4F6FA] dark:bg-[#10131C] border border-black/[0.06] dark:border-white/[0.07] p-1 shrink-0 overflow-hidden">
                        <ScenePreviewSvg preview={file.preview} isDark={isDark} compact />
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-[13px] font-semibold truncate">{file.displayName}</span>
                          {isActive && (
                            <span className="text-[10.5px] font-medium text-[#2563EB] dark:text-[#60A5FA] shrink-0">
                              Active
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8] truncate tabular-nums">
                          {file.folder || 'Root'} · {file.elementCount ?? 0} items
                          {(file.frameCount ?? 0) > 0 ? ` · ${file.frameCount} slides` : ''}
                          {relTime ? ` · ${relTime}` : ''}
                        </p>
                      </div>

                      <div
                        className="flex items-center gap-1 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          disabled={!canDisplay}
                          onClick={() =>
                            onOpenProject(
                              { relativePath: file.relativePath, absPath: file.absPath },
                              true
                            )
                          }
                          className="h-7 px-2.5 rounded-lg text-xs font-medium text-[#2563EB] dark:text-[#60A5FA] hover:bg-[#2563EB]/10 disabled:opacity-35 inline-flex items-center gap-1 cursor-pointer transition-colors"
                        >
                          <Play className="w-3 h-3" />
                          <span>Display</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onDuplicateProject(file)}
                          title="Duplicate"
                          className="w-7 h-7 rounded-lg flex items-center justify-center text-[#64748B] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onMoveProject(file)}
                          title="Move"
                          className="w-7 h-7 rounded-lg flex items-center justify-center text-[#64748B] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer"
                        >
                          <FolderInput className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(file)}
                          title="Delete"
                          className="w-7 h-7 rounded-lg flex items-center justify-center text-[#64748B] hover:text-rose-600 hover:bg-rose-500/10 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Create New Project Modal */}
      {createModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-[2px] p-4"
          onMouseDown={() => setCreateModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-project-title"
            onMouseDown={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-2xl bg-white dark:bg-[#161923] border border-black/[0.1] dark:border-white/[0.1] shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
          >
            <div className="px-5 py-4 border-b border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between">
              <div>
                <h2 id="create-project-title" className="font-display text-base font-semibold">
                  Create New Project
                </h2>
                <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5">
                  Configure your board name, folder location, and starter layout.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreateModalOpen(false)}
                aria-label="Close"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[#64748B] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSubmitCreate(false);
              }}
              className="flex-1 min-h-0 overflow-y-auto island-scroll p-5 space-y-5"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[#334155] dark:text-[#CBD5E1]">
                    Project Name
                  </span>
                  <input
                    type="text"
                    autoFocus
                    value={projectName}
                    onChange={(e) => setProjectName(e.target.value)}
                    placeholder="e.g. Architecture Review Deck"
                    className="w-full h-9 px-3 text-xs rounded-lg bg-[#F4F6FA] dark:bg-[#10131C] border border-black/[0.09] dark:border-white/[0.1] text-[#181B20] dark:text-[#ECEFF4] focus:outline-none focus:border-[#2563EB]"
                  />
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[#334155] dark:text-[#CBD5E1]">
                    Folder (optional)
                  </span>
                  <input
                    type="text"
                    list="lumina-vault-folders"
                    value={projectFolder}
                    onChange={(e) => setProjectFolder(e.target.value)}
                    placeholder="Vault root or folder name"
                    className="w-full h-9 px-3 text-xs rounded-lg bg-[#F4F6FA] dark:bg-[#10131C] border border-black/[0.09] dark:border-white/[0.1] text-[#181B20] dark:text-[#ECEFF4] focus:outline-none focus:border-[#2563EB]"
                  />
                  <datalist id="lumina-vault-folders">
                    {folders.map((f) => (
                      <option key={f.relativePath} value={f.relativePath} />
                    ))}
                  </datalist>
                </label>
              </div>

              <div className="space-y-2">
                <span className="text-xs font-medium text-[#334155] dark:text-[#CBD5E1]">
                  Choose Starter Layout
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {[
                    { id: 'blank', label: 'Blank Canvas', category: 'Empty' },
                    ...STARTER_TEMPLATES.map((t) => ({
                      id: t.id,
                      label: t.label,
                      category: t.category,
                    })),
                  ].map((opt) => {
                    const selected = selectedTemplateId === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setSelectedTemplateId(opt.id)}
                        className={`text-left rounded-xl border overflow-hidden transition-all cursor-pointer ${
                          selected
                            ? 'border-[#2563EB] dark:border-[#60A5FA] ring-2 ring-[#2563EB]/20 bg-[#2563EB]/[0.04]'
                            : 'border-black/[0.08] dark:border-white/[0.09] hover:border-black/[0.2] dark:hover:border-white/[0.2]'
                        }`}
                      >
                        <div className="h-[74px] bg-[#F4F6FA] dark:bg-[#10131C] border-b border-black/[0.05] dark:border-white/[0.06] p-2">
                          <TemplateMiniPreview templateId={opt.id} isDark={isDark} />
                        </div>
                        <div className="px-2.5 py-2">
                          <p className="text-[11.5px] font-semibold truncate">{opt.label}</p>
                          <p className="text-[10px] text-[#64748B] dark:text-[#94A3B8] truncate">
                            {opt.category}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="pt-2 border-t border-black/[0.06] dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setCreateModalOpen(false)}
                  className="h-9 px-3.5 rounded-lg text-xs font-medium text-[#64748B] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer transition-colors"
                >
                  Cancel
                </button>
                <div className="flex items-center gap-2">
                  {selectedTemplateId !== 'blank' && (
                    <button
                      type="button"
                      disabled={creatingProject}
                      onClick={() => void handleSubmitCreate(true)}
                      className="h-9 px-3.5 rounded-lg border border-[#2563EB]/35 text-[#2563EB] dark:text-[#60A5FA] hover:bg-[#2563EB]/10 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
                    >
                      <Presentation className="w-3.5 h-3.5" />
                      <span>Create &amp; Display</span>
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={creatingProject}
                    className="h-9 px-4 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{creatingProject ? 'Creating…' : 'Create Project'}</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title={`Delete "${deleteTarget?.displayName ?? ''}"?`}
        description="This permanently removes the project file from your local drawing vault."
        confirmLabel="Delete project"
        variant="danger"
        onConfirm={() => {
          if (deleteTarget) onDeleteProject(deleteTarget.relativePath);
          setDeleteTarget(null);
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
});
