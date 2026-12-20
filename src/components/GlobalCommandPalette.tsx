import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BookOpen,
  Box,
  Command,
  Database,
  FileText,
  FlaskConical,
  Keyboard,
  Layers,
  Maximize2,
  MessageSquare,
  PanelLeft,
  PenTool,
  Plus,
  Presentation,
  Search,
  Settings2,
  Sparkles,
  SunMoon,
  X,
} from 'lucide-react';
import { useShortcuts } from '../contexts/ShortcutsContext';
import { apiJson } from '../lib/apiClient';
import type { PaperCanvasCardPayload } from './ArxivLibrary';
import type { ChatSessionRecord, PaperRecord } from '../types/lumina';

export interface PaletteVaultFileItem {
  path: string;
  name: string;
  folder: string;
}

export interface PalettePresentationItem {
  id: string;
  title: string;
  slideCount: number;
  templateId?: string;
}

export type WorkspaceTabId = 'chat' | 'library' | 'database' | 'search' | 'draw' | 'studio3d' | 'slides';
export type PaletteSettingsSection =
  | 'ai'
  | 'apps'
  | 'shortcuts'
  | 'migration'
  | 'localModels'
  | 'account'
  | 'updates'
  | 'general'
  | 'database';

interface PaletteItem {
  id: string;
  group:
    | 'Quick Actions'
    | 'Settings'
    | 'Workspaces'
    | 'Presentations'
    | 'Chat Threads'
    | 'Drawing Vault'
    | 'Offline Papers';
  title: string;
  subtitle?: string;
  shortcut?: string;
  keywords?: string;
  icon: React.ReactNode;
  onSelect: () => void;
  secondaryAction?: {
    label: string;
    onClick: () => void;
  };
}

interface GlobalCommandPaletteProps {
  open: boolean;
  initialMode?: 'data' | 'commands';
  onClose: () => void;
  sessions: ChatSessionRecord[];
  activeSessionId: number | null;
  vaultFiles: PaletteVaultFileItem[];
  activeTab: WorkspaceTabId;
  developMode: boolean;
  zenMode: boolean;
  onSelectTab: (tab: WorkspaceTabId) => void;
  onSelectSession: (session: ChatSessionRecord) => void;
  onNewThread: () => void;
  onOpenVaultFile: (relativePath: string) => void;
  onOpenPresentation?: (deckId: string) => void;
  onNewVaultFile: () => void;
  onOpenPaperPdf: (arxivId: string) => void;
  onSendPaperToCanvas: (paper: PaperCanvasCardPayload) => void;
  onToggleZenMode: () => void;
  onCycleTheme: () => void;
  onToggleLeftSidebar: () => void;
  onToggleDevelopMode: () => void;
  onOpenSettings: (tab?: PaletteSettingsSection) => void;
}

export function GlobalCommandPalette({
  open,
  initialMode = 'data',
  onClose,
  sessions,
  activeSessionId,
  vaultFiles,
  activeTab,
  developMode,
  zenMode,
  onSelectTab,
  onSelectSession,
  onNewThread,
  onOpenVaultFile,
  onOpenPresentation,
  onNewVaultFile,
  onOpenPaperPdf,
  onSendPaperToCanvas,
  onToggleZenMode,
  onCycleTheme,
  onToggleLeftSidebar,
  onToggleDevelopMode,
  onOpenSettings,
}: GlobalCommandPaletteProps) {
  const { getShortcutLabel } = useShortcuts();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [papers, setPapers] = useState<PaperRecord[]>([]);
  const [presentations, setPresentations] = useState<PalettePresentationItem[]>([]);
  const [loadingPapers, setLoadingPapers] = useState(false);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<Array<HTMLDivElement | null>>([]);

  useEffect(() => {
    if (!open) return;
    const starter = initialMode === 'commands' ? '> ' : '';
    setQuery(starter);
    setActiveIndex(0);
    const timer = window.setTimeout(() => {
      const el = inputRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(starter.length, starter.length);
      }
    }, 10);

    let cancelled = false;
    setLoadingPapers(true);
    apiJson<{ papers: PaperRecord[] }>('/api/papers')
      .then((res) => {
        if (!cancelled) setPapers(res.papers || []);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingPapers(false);
      });

    apiJson<{ decks: PalettePresentationItem[] }>('/api/slides/vault')
      .then((res) => {
        if (!cancelled && Array.isArray(res.decks)) setPresentations(res.decks);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, initialMode]);

  const allItems = useMemo<PaletteItem[]>(() => {
    const run = (fn: () => void) => () => {
      onClose();
      fn();
    };

    const actions: PaletteItem[] = [
      {
        id: 'act-new-chat',
        group: 'Quick Actions',
        title: 'New Chat Thread',
        subtitle: 'Start a fresh research conversation',
        shortcut: getShortcutLabel('newThread'),
        keywords: 'new conversation thread chat',
        icon: <Plus className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA]" />,
        onSelect: run(onNewThread),
      },
      {
        id: 'act-new-drawing',
        group: 'Quick Actions',
        title: 'New Vault Drawing',
        subtitle: 'Create a blank canvas in Lumina Draw',
        keywords: 'whiteboard canvas diagram draw new file',
        icon: <PenTool className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA]" />,
        onSelect: run(onNewVaultFile),
      },
      {
        id: 'act-zen',
        group: 'Quick Actions',
        title: zenMode ? 'Exit Zen Mode' : 'Enter Zen Mode',
        subtitle: 'Edge-to-edge distraction-free workspace',
        shortcut: getShortcutLabel('toggleZenMode'),
        keywords: 'focus zen fullscreen hide sidebars',
        icon: <Maximize2 className="w-4 h-4 text-[#6B7280] dark:text-[#9CA3B4]" />,
        onSelect: run(onToggleZenMode),
      },
      {
        id: 'act-theme',
        group: 'Quick Actions',
        title: 'Cycle Appearance Theme',
        subtitle: 'Switch between System, Light, and Dark themes',
        shortcut: getShortcutLabel('cycleTheme'),
        keywords: 'dark light theme color mode',
        icon: <SunMoon className="w-4 h-4 text-[#6B7280] dark:text-[#9CA3B4]" />,
        onSelect: run(onCycleTheme),
      },
      {
        id: 'act-left-sidebar',
        group: 'Quick Actions',
        title: 'Toggle Left Sidebar',
        subtitle: 'Show or collapse history and vault panel',
        shortcut: getShortcutLabel('toggleLeftSidebar'),
        keywords: 'sidebar history vault panel',
        icon: <PanelLeft className="w-4 h-4 text-[#6B7280] dark:text-[#9CA3B4]" />,
        onSelect: run(onToggleLeftSidebar),
      },
      {
        id: 'act-dev-mode',
        group: 'Quick Actions',
        title: developMode ? 'Disable Develop Mode' : 'Enable Develop Mode',
        subtitle: 'Toggle thesis IR metrics, Search Lab, and Retrieval Analytics',
        shortcut: getShortcutLabel('toggleDevelopMode'),
        keywords: 'develop research ir analytics rag',
        icon: <Sparkles className="w-4 h-4 text-[#6B7280] dark:text-[#9CA3B4]" />,
        onSelect: run(onToggleDevelopMode),
      },
      {
        id: 'act-settings',
        group: 'Quick Actions',
        title: 'Open Settings',
        subtitle: 'AI providers, local models, and preferences',
        shortcut: getShortcutLabel('openSettings'),
        keywords: 'preferences config api key provider',
        icon: <Settings2 className="w-4 h-4 text-[#6B7280] dark:text-[#9CA3B4]" />,
        onSelect: run(() => onOpenSettings('general')),
      },
      {
        id: 'act-db-settings',
        group: 'Quick Actions',
        title: 'Open Database Settings',
        subtitle: 'Configure PostgreSQL connection and run One-Click Migrate',
        keywords: 'postgres database migrate pgvector',
        icon: <Database className="w-4 h-4 text-[#6B7280] dark:text-[#9CA3B4]" />,
        onSelect: run(() => onOpenSettings('database')),
      },
      {
        id: 'act-shortcuts',
        group: 'Quick Actions',
        title: 'Open Keyboard Shortcuts',
        subtitle: 'Customize desktop hotkeys and bindings',
        shortcut: getShortcutLabel('openShortcuts'),
        keywords: 'hotkeys keybindings keyboard',
        icon: <Keyboard className="w-4 h-4 text-[#6B7280] dark:text-[#9CA3B4]" />,
        onSelect: run(() => onOpenSettings('shortcuts')),
      },
    ];

    const tabs: PaletteItem[] = [
      {
        id: 'tab-chat',
        group: 'Workspaces',
        title: 'Chat Workspace',
        subtitle: activeTab === 'chat' ? 'Active tab' : 'Grounded RAG chat & citations',
        shortcut: getShortcutLabel('switchTabChat'),
        keywords: 'chat ai assistant rag',
        icon: <MessageSquare className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA]" />,
        onSelect: run(() => onSelectTab('chat')),
      },
      {
        id: 'tab-library',
        group: 'Workspaces',
        title: 'arXiv & Offline PDF Library',
        subtitle: activeTab === 'library' ? 'Active tab' : 'Search papers & upload local PDF/MD/TXT',
        shortcut: getShortcutLabel('switchTabLibrary'),
        keywords: 'arxiv papers pdf upload library',
        icon: <BookOpen className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA]" />,
        onSelect: run(() => onSelectTab('library')),
      },
      {
        id: 'tab-database',
        group: 'Workspaces',
        title: 'Database Explorer',
        subtitle: activeTab === 'database' ? 'Active tab' : 'Inspect PostgreSQL chunks & vectors',
        shortcut: getShortcutLabel('switchTabDatabase'),
        keywords: 'database sql postgres documents',
        icon: <Database className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA]" />,
        onSelect: run(() => onSelectTab('database')),
      },
      ...(developMode
        ? [
            {
              id: 'tab-search',
              group: 'Workspaces' as const,
              title: 'Hybrid Search Lab',
              subtitle: activeTab === 'search' ? 'Active tab' : 'Benchmark Semantic, BM25, FTS & RRF',
              shortcut: getShortcutLabel('switchTabSearch'),
              keywords: 'search lab bm25 rrf benchmark',
              icon: <FlaskConical className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA]" />,
              onSelect: run(() => onSelectTab('search')),
            },
          ]
        : []),
      {
        id: 'tab-draw',
        group: 'Workspaces',
        title: 'Lumina Draw Whiteboard',
        subtitle: activeTab === 'draw' ? 'Active tab' : 'Diagrams, architecture, and paper cards',
        shortcut: getShortcutLabel('switchTabDraw'),
        keywords: 'draw whiteboard diagram canvas mermaid',
        icon: <PenTool className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA]" />,
        onSelect: run(() => onSelectTab('draw')),
      },
      {
        id: 'tab-studio3d',
        group: 'Workspaces',
        title: '3D Logo Studio',
        subtitle: activeTab === 'studio3d' ? 'Active tab' : '3D logos, templates, PBR materials, and GLB export',
        shortcut: getShortcutLabel('switchTabStudio3d'),
        keywords: '3d logo text studio badge emblem glb templates render',
        icon: <Box className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA]" />,
        onSelect: run(() => onSelectTab('studio3d')),
      },
      {
        id: 'tab-slides',
        group: 'Workspaces',
        title: 'Slides & PDF Studio',
        subtitle: activeTab === 'slides' ? 'Active tab' : 'AI presentations, 20 templates, live slide editor, and PDF export',
        shortcut: getShortcutLabel('switchTabSlides'),
        keywords: 'slides pdf powerpoint presentation deck pitch templates export',
        icon: <Presentation className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA]" />,
        onSelect: run(() => onSelectTab('slides')),
      },
    ];

    const threadItems: PaletteItem[] = sessions.slice(0, 30).map((s) => ({
      id: `session-${s.id}`,
      group: 'Chat Threads',
      title: s.title || 'Untitled Thread',
      subtitle: `${s.id === activeSessionId ? 'Active · ' : ''}${s.messageCount} messages · ${s.model}`,
      keywords: `chat thread ${s.title} ${s.model}`,
      icon: <MessageSquare className="w-4 h-4 text-[#6B7280] dark:text-[#8E95A5]" />,
      onSelect: run(() => {
        onSelectSession(s);
        onSelectTab('chat');
      }),
    }));

    const vaultItems: PaletteItem[] = vaultFiles.slice(0, 30).map((vf) => ({
      id: `vault-${vf.path}`,
      group: 'Drawing Vault',
      title: vf.name.replace(/\.lumina\.json$/i, ''),
      subtitle: vf.folder ? `${vf.folder}/${vf.name}` : vf.name,
      keywords: `draw vault diagram canvas ${vf.name} ${vf.folder}`,
      icon: <PenTool className="w-4 h-4 text-[#6B7280] dark:text-[#8E95A5]" />,
      onSelect: run(() => {
        onOpenVaultFile(vf.path);
        onSelectTab('draw');
      }),
    }));

    const paperItems: PaletteItem[] = papers.slice(0, 35).map((p) => ({
      id: `paper-${p.id}`,
      group: 'Offline Papers',
      title: p.title,
      subtitle: `${p.arxivId} · ${p.faculty} · ${p.chunkCount} chunks`,
      keywords: `paper pdf research ${p.arxivId} ${p.faculty} ${p.authors}`,
      icon: <FileText className="w-4 h-4 text-[#6B7280] dark:text-[#8E95A5]" />,
      onSelect: run(() => {
        onOpenPaperPdf(p.arxivId);
      }),
      secondaryAction: {
        label: 'To Canvas',
        onClick: run(() => {
          onSendPaperToCanvas({
            paperId: p.id,
            arxivId: p.arxivId,
            title: p.title,
            authors: p.authors,
            faculty: p.faculty,
            abstract: p.abstract,
            publishedAt: p.publishedAt,
          });
        }),
      },
    }));

    return [...actions, ...tabs, ...threadItems, ...vaultItems, ...paperItems];
  }, [
    activeSessionId,
    activeTab,
    developMode,
    getShortcutLabel,
    onClose,
    onCycleTheme,
    onNewThread,
    onNewVaultFile,
    onOpenPaperPdf,
    onOpenSettings,
    onOpenVaultFile,
    onSelectSession,
    onSelectTab,
    onSendPaperToCanvas,
    onToggleDevelopMode,
    onToggleLeftSidebar,
    onToggleZenMode,
    papers,
    sessions,
    vaultFiles,
    zenMode,
  ]);

  const isCommandMode = query.trimStart().startsWith('>');

  const filteredItems = useMemo(() => {
    const commandItems: PaletteItem[] = [
      {
        id: 'setting-ai',
        group: 'Settings',
        title: 'Settings: AI & Retrieval',
        subtitle: 'Providers, models, API keys, RAG & judge',
        keywords: 'provider model api key gemini deepseek claude openrouter rag hybrid',
        icon: <Sparkles className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA]" />,
        onSelect: () => {
          onClose();
          onOpenSettings('ai');
        },
      },
      {
        id: 'setting-apps',
        group: 'Settings',
        title: 'Settings: Apps (MCP)',
        subtitle: 'Connect Codex, Claude, Antigravity · Read / Write',
        keywords: 'mcp apps codex claude antigravity server connect read write',
        icon: <Command className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />,
        onSelect: () => {
          onClose();
          onOpenSettings('apps');
        },
      },
      {
        id: 'setting-shortcuts',
        group: 'Settings',
        title: 'Settings: Keyboard Shortcuts',
        subtitle: 'Customize global hotkeys & bindings',
        keywords: 'keyboard shortcut keybind hotkey ctrl',
        icon: <Keyboard className="w-4 h-4 text-amber-600 dark:text-amber-400" />,
        onSelect: () => {
          onClose();
          onOpenSettings('shortcuts');
        },
      },
      {
        id: 'setting-database',
        group: 'Settings',
        title: 'Settings: Migration & Database',
        subtitle: 'PostgreSQL connection, pgvector & schema',
        keywords: 'postgres postgresql pgvector database migrate sql',
        icon: <Database className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />,
        onSelect: () => {
          onClose();
          onOpenSettings('migration');
        },
      },
      {
        id: 'setting-local',
        group: 'Settings',
        title: 'Settings: Local Models',
        subtitle: 'Offline GGUF models, Ollama & GPU',
        keywords: 'local offline gguf ollama huggingface gpu',
        icon: <Layers className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />,
        onSelect: () => {
          onClose();
          onOpenSettings('localModels');
        },
      },
      {
        id: 'setting-appearance',
        group: 'Settings',
        title: 'Settings: Appearance',
        subtitle: 'Theme, density, font scale & accent',
        keywords: 'theme light dark system font color accent density',
        icon: <SunMoon className="w-4 h-4 text-violet-600 dark:text-violet-400" />,
        onSelect: () => {
          onClose();
          onOpenSettings('account');
        },
      },
      {
        id: 'setting-updates',
        group: 'Settings',
        title: 'Settings: App Update',
        subtitle: 'Version info & desktop updates',
        keywords: 'update version release upgrade desktop',
        icon: <Settings2 className="w-4 h-4 text-slate-600 dark:text-slate-300" />,
        onSelect: () => {
          onClose();
          onOpenSettings('updates');
        },
      },
    ];

    const presentationItems: PaletteItem[] = presentations.map((deck) => ({
      id: `deck-${deck.id}`,
      group: 'Presentations',
      title: deck.title || 'Untitled Presentation',
      subtitle: `${deck.slideCount} slides`,
      keywords: 'presentation ppt pptx slides deck',
      icon: <Presentation className="w-4 h-4 text-orange-500" />,
      onSelect: () => {
        onClose();
        if (onOpenPresentation) onOpenPresentation(deck.id);
        else onSelectTab('slides');
      },
    }));

    const modePool = isCommandMode
      ? [...commandItems, ...allItems.filter((i) => i.group === 'Quick Actions' || i.group === 'Workspaces')]
      : [...presentationItems, ...allItems.filter((i) => i.group === 'Drawing Vault' || i.group === 'Chat Threads' || i.group === 'Offline Papers')];

    const rawQ = isCommandMode ? query.trimStart().slice(1).trim().toLowerCase() : query.trim().toLowerCase();
    if (!rawQ) {
      const limits: Partial<Record<PaletteItem['group'], number>> = isCommandMode
        ? { Settings: 8, 'Quick Actions': 6, Workspaces: 6 }
        : { Presentations: 8, 'Drawing Vault': 8, 'Chat Threads': 6, 'Offline Papers': 6 };
      const counts: Record<string, number> = {};
      return modePool.filter((item) => {
        counts[item.group] = (counts[item.group] ?? 0) + 1;
        return counts[item.group] <= (limits[item.group] ?? 6);
      });
    }

    const terms = rawQ.split(/\s+/).filter(Boolean);
    return modePool.filter((item) => {
      const hay = `${item.title} ${item.subtitle || ''} ${item.group} ${item.keywords || ''}`.toLowerCase();
      return terms.every((t) => hay.includes(t));
    });
  }, [allItems, isCommandMode, onClose, onOpenPresentation, onOpenSettings, onSelectTab, presentations, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, open]);

  useEffect(() => {
    const el = itemRefs.current[activeIndex];
    const container = listRef.current;
    if (!el || !container) return;
    const itemTop = el.offsetTop;
    const itemBottom = itemTop + el.offsetHeight;
    if (itemTop < container.scrollTop) {
      container.scrollTop = Math.max(0, itemTop - 8);
    } else if (itemBottom > container.scrollTop + container.clientHeight) {
      container.scrollTop = itemBottom - container.clientHeight + 8;
    }
  }, [activeIndex]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) =>
          filteredItems.length === 0 ? 0 : (prev + 1) % filteredItems.length
        );
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) =>
          filteredItems.length === 0 ? 0 : (prev - 1 + filteredItems.length) % filteredItems.length
        );
        return;
      }
      if (e.key === 'Enter') {
        const chosen = filteredItems[activeIndex];
        if (chosen) {
          e.preventDefault();
          chosen.onSelect();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [activeIndex, filteredItems, onClose, open]);

  if (!open) return null;

  const grouped = new Map<PaletteItem['group'], Array<{ item: PaletteItem; flatIndex: number }>>();
  filteredItems.forEach((item, flatIndex) => {
    const arr = grouped.get(item.group) ?? [];
    arr.push({ item, flatIndex });
    grouped.set(item.group, arr);
  });

  return createPortal(
    <div
      className="lumina-backdrop-enter fixed inset-0 z-[95] flex items-start justify-center pt-[10vh] px-4 bg-black/40 dark:bg-black/62 backdrop-blur-[4px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Global Command Palette"
        className="lumina-modal-enter lumina-popover w-full max-w-[600px] rounded-[16px] overflow-hidden flex flex-col max-h-[72vh]"
      >
        <div className="flex items-center gap-2.5 px-4 h-[50px] border-b border-black/[0.06] dark:border-white/[0.07] shrink-0">
          <Search className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA] shrink-0" strokeWidth={2} />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              isCommandMode
                ? 'Search settings & commands…'
                : 'Search presentations, canvas, chats, papers… (type > for settings)'
            }
            className="flex-1 bg-transparent text-[13.5px] text-[#181B20] dark:text-[#F3F5FA] placeholder:text-[#8E95A5] focus:outline-none"
          />
          <span className="px-1.5 py-0.5 rounded-md text-[10px] font-mono font-semibold bg-black/[0.05] dark:bg-white/[0.08] text-[#64748B] dark:text-[#94A3B8] shrink-0">
            {isCommandMode ? 'Ctrl+Shift+P' : 'Ctrl+P'}
          </span>
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              aria-label="Clear filter"
              className="p-1 rounded-md text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.045] dark:hover:bg-white/[0.06] cursor-pointer transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <kbd className="px-1.5 py-[2.5px] rounded-[5px] bg-black/[0.045] dark:bg-white/[0.08] border border-black/[0.07] dark:border-white/[0.09] font-mono text-[10px] leading-none text-[#64748B] dark:text-[#94A3B8]">
            Esc
          </kbd>
        </div>

        <div ref={listRef} className="flex-1 overflow-y-auto island-scroll py-2 relative">
          {filteredItems.length === 0 ? (
            <div className="px-6 py-12 text-center text-[12.5px] text-[#6B7280] dark:text-[#8E95A5]">
              {loadingPapers
                ? 'Searching workspace & offline library…'
                : `No matching commands, chats, canvases, or papers for "${query}".`}
            </div>
          ) : (
            Array.from(grouped.entries()).map(([groupName, entries]) => (
              <div key={groupName} className="mb-2.5 last:mb-0">
                <div className="px-4 py-1 text-[11px] font-medium text-[#7A8291] dark:text-[#6E778B]">
                  {groupName}
                </div>
                <div className="space-y-0.5">
                  {entries.map(({ item, flatIndex }) => {
                    const isActive = flatIndex === activeIndex;
                    return (
                      <div
                        key={item.id}
                        ref={(el) => {
                          itemRefs.current[flatIndex] = el;
                        }}
                        onMouseEnter={() => setActiveIndex(flatIndex)}
                        onClick={() => item.onSelect()}
                        className={`relative mx-2 px-2.5 py-2 rounded-[10px] flex items-center justify-between gap-3 cursor-pointer border transition-all duration-100 ${
                          isActive
                            ? 'bg-white dark:bg-[#222736] border-black/[0.07] dark:border-white/[0.09] text-[#111318] dark:text-[#F5F7FC] shadow-[0_1px_3px_rgba(15,23,42,0.06),inset_0_1px_0_rgba(255,255,255,0.85)] dark:shadow-[0_2px_8px_rgba(0,0,0,0.4),inset_0_1px_0_rgba(255,255,255,0.05)]'
                            : 'border-transparent text-[#333845] dark:text-[#D5DAE5] hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`w-7 h-7 rounded-[8px] flex items-center justify-center shrink-0 transition-colors ${
                              isActive
                                ? 'bg-[#2563EB]/[0.09] dark:bg-[#60A5FA]/[0.15]'
                                : 'bg-black/[0.04] dark:bg-white/[0.05]'
                            }`}
                          >
                            {item.icon}
                          </span>
                          <div className="min-w-0">
                            <div className="text-[12.5px] font-medium truncate leading-tight">
                              {item.title}
                            </div>
                            {item.subtitle && (
                              <div className="text-[11px] text-[#6B7280] dark:text-[#8E95A5] truncate mt-0.5">
                                {item.subtitle}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {item.secondaryAction && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                item.secondaryAction!.onClick();
                              }}
                              className="px-2 py-0.5 rounded-[6px] bg-[#2563EB]/12 hover:bg-[#2563EB]/22 text-[#1D4ED8] dark:text-[#93C5FD] text-[10.5px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors"
                            >
                              <Layers className="w-3 h-3" />
                              <span>{item.secondaryAction.label}</span>
                            </button>
                          )}
                          {item.shortcut && (
                            <kbd className="px-1.5 py-[2.5px] rounded-[5px] bg-black/[0.045] dark:bg-white/[0.08] border border-black/[0.07] dark:border-white/[0.09] font-mono text-[10px] leading-none text-[#64748B] dark:text-[#94A3B8]">
                              {item.shortcut}
                            </kbd>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>

        <div className="px-4 py-2 border-t border-black/[0.06] dark:border-white/[0.07] bg-[#F7F8FB]/85 dark:bg-white/[0.025] flex items-center justify-between text-[11px] text-[#6B7280] dark:text-[#8E95A5] shrink-0">
          <span className="inline-flex items-center gap-1.5 font-medium text-[#525A69] dark:text-[#9CA3B4]">
            <Command className="w-3 h-3" />
            <span>Command Palette</span>
          </span>
          <span className="inline-flex items-center gap-3 text-[10.5px]">
            <span className="inline-flex items-center gap-1">
              <kbd className="px-1 py-[1px] rounded-[4px] bg-black/[0.05] dark:bg-white/[0.08] border border-black/[0.06] dark:border-white/[0.08] font-mono text-[9.5px]">↑↓</kbd>
              <span>Navigate</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="px-1 py-[1px] rounded-[4px] bg-black/[0.05] dark:bg-white/[0.08] border border-black/[0.06] dark:border-white/[0.08] font-mono text-[9.5px]">↵</kbd>
              <span>Open</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="px-1 py-[1px] rounded-[4px] bg-black/[0.05] dark:bg-white/[0.08] border border-black/[0.06] dark:border-white/[0.08] font-mono text-[9.5px]">Esc</kbd>
              <span>Close</span>
            </span>
          </span>
        </div>
      </div>
    </div>,
    document.body
  );
}
