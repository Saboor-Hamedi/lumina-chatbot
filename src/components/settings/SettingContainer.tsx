import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Bot, Cpu, Database, Keyboard, MonitorDown, Palette, Plug2, Search, X } from 'lucide-react';
import { McpAppsPanel } from '../McpAppsPanel';
import { useShortcuts } from '../../contexts/ShortcutsContext';
import { Titlebar } from '../titlebar/Titlebar';
import { useUpdater } from '../../contexts/UpdaterContext';
import { SettingAccount } from './SettingAccount';
import { SettingAi, type SettingAiProps } from './SettingAi';
import { SettingLocalModels, type SettingLocalModelsProps } from './SettingLocalModels';
import { SettingMigration, type SettingMigrationProps } from './SettingMigration';
import { SettingShortcuts } from './SettingShortcuts';
import { SettingUpdates } from './SettingUpdates';

export type SettingsSectionId = 'ai' | 'apps' | 'shortcuts' | 'migration' | 'localModels' | 'account' | 'updates';

export interface SettingContainerProps extends SettingAiProps, SettingMigrationProps, SettingLocalModelsProps {
  open: boolean;
  initialSection?: SettingsSectionId;
  onClose: () => void;
}

interface SettingsSectionMeta {
  id: SettingsSectionId;
  label: string;
  shortLabel: string;
  icon: ReactNode;
  keywords: string[];
}

const SECTIONS: SettingsSectionMeta[] = [
  {
    id: 'ai',
    label: 'AI & Retrieval',
    shortLabel: 'AI',
    icon: <Bot className="w-4 h-4" strokeWidth={1.7} />,
    keywords: ['provider', 'model', 'api key', 'gemini', 'deepseek', 'claude', 'anthropic', 'openrouter', 'rag', 'hybrid', 'bm25', 'rrf', 'semantic', 'judge', 'develop', 'test'],
  },
  {
    id: 'apps',
    label: 'Apps (MCP)',
    shortLabel: 'Apps',
    icon: <Plug2 className="w-4 h-4" strokeWidth={1.7} />,
    keywords: ['mcp', 'apps', 'codex', 'claude', 'antigravity', 'protocol', 'connect', 'canvas', '3d', 'ppt', 'read', 'write'],
  },
  {
    id: 'shortcuts',
    label: 'Keyboard Shortcuts',
    shortLabel: 'Shortcuts',
    icon: <Keyboard className="w-4 h-4" strokeWidth={1.7} />,
    keywords: ['keybind', 'hotkey', 'command', 'zen', 'sidebar', 'shortcut', 'ctrl'],
  },
  {
    id: 'migration',
    label: 'Migration & Database',
    shortLabel: 'Database',
    icon: <Database className="w-4 h-4" strokeWidth={1.7} />,
    keywords: ['postgres', 'postgresql', 'pgvector', 'sql', 'migrate', 'database', 'connection', 'port', 'schema'],
  },
  {
    id: 'localModels',
    label: 'Local Models',
    shortLabel: 'Local',
    icon: <Cpu className="w-4 h-4" strokeWidth={1.7} />,
    keywords: ['offline', 'gguf', 'llama', 'ollama', 'huggingface', 'download', 'gpu', 'threads'],
  },
  {
    id: 'account',
    label: 'Appearance',
    shortLabel: 'Appearance',
    icon: <Palette className="w-4 h-4" strokeWidth={1.7} />,
    keywords: ['theme', 'light', 'dark', 'system', 'density', 'compact', 'comfortable', 'font', 'size', 'text', 'accent', 'gradient', 'color'],
  },
  {
    id: 'updates',
    label: 'App Update',
    shortLabel: 'Updates',
    icon: <MonitorDown className="w-4 h-4" strokeWidth={1.7} />,
    keywords: ['version', 'release', 'upgrade', 'desktop', 'check', 'install'],
  },
];

/**
 * Settings modal shell. The modal header is the main app Titlebar
 * (38px, close button the full height of the bar) — the same titlebar
 * as the main window, in `close-only` mode.
 */
export function SettingContainer(props: SettingContainerProps) {
  const { open, initialSection, onClose } = props;
  const [section, setSection] = useState<SettingsSectionId>(initialSection ?? 'ai');
  const [searchQuery, setSearchQuery] = useState('');
  const updater = useUpdater();
  const { isRecording } = useShortcuts();
  const hasUpdate = updater.status === 'available' || updater.status === 'downloaded';

  useEffect(() => {
    if (open) {
      setSearchQuery('');
      if (initialSection) setSection(initialSection);
    }
  }, [open, initialSection]);

  const filteredSections = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return SECTIONS;
    return SECTIONS.filter(
      (s) =>
        s.label.toLowerCase().includes(q) ||
        s.keywords.some((kw) => kw.includes(q))
    );
  }, [searchQuery]);

  // Jump automatically to the first matching section while searching
  useEffect(() => {
    if (!searchQuery.trim() || filteredSections.length === 0) return;
    if (!filteredSections.some((s) => s.id === section)) {
      setSection(filteredSections[0].id);
    }
  }, [filteredSections, searchQuery, section]);

  useEffect(() => {
    if (!open || isRecording) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, isRecording, onClose]);

  if (!open) return null;

  const activeLabel = SECTIONS.find((s) => s.id === section)?.label ?? 'Settings';

  return createPortal(
    <div
      className="lumina-backdrop-enter fixed inset-0 z-[110] flex items-center justify-center bg-black/42 dark:bg-black/62 backdrop-blur-[4px] p-3 sm:p-4"
      onClick={onClose}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Settings"
        className="lumina-modal-enter lumina-shell w-full max-w-5xl h-[min(760px,92vh)] rounded-[18px] flex flex-col border border-black/[0.11] dark:border-white/[0.11] shadow-[0_28px_72px_-14px_rgba(15,23,42,0.38),inset_0_1px_0_rgba(255,255,255,0.65)] dark:shadow-[0_32px_84px_-14px_rgba(0,0,0,0.8),inset_0_1px_0_rgba(255,255,255,0.06)] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Clean close-only modal titlebar (no app logo) */}
        <Titlebar title={`Settings — ${activeLabel}`} controls="close-only" onClose={onClose} />

        {/* Narrow-viewport horizontal tab bar + search */}
        <div className="md:hidden px-2 pb-1.5 space-y-1.5 shrink-0">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#8E95A5] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search settings…"
              aria-label="Search settings"
              className="w-full h-8 pl-8 pr-7 rounded-[9px] text-xs bg-white/90 dark:bg-[#16181F]/90 border border-black/[0.08] dark:border-white/[0.08] text-[#181B20] dark:text-[#ECEFF4] placeholder:text-[#8E95A5] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear settings search"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
            {filteredSections.map((item) => {
              const isActive = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSection(item.id)}
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-[8px] text-xs font-medium whitespace-nowrap shrink-0 transition-all cursor-pointer border ${
                    isActive
                      ? 'bg-white dark:bg-[#1E2330] text-[#111318] dark:text-[#F4F6FA] border-black/[0.075] dark:border-white/[0.09] shadow-[0_1px_2px_rgba(15,23,42,0.06)]'
                      : 'border-transparent text-[#525A69] dark:text-[#9CA3B4] hover:bg-black/[0.04] dark:hover:bg-white/[0.05]'
                  }`}
                >
                  <span className={isActive ? 'text-[#2563EB] dark:text-[#60A5FA]' : 'opacity-80'}>
                    {item.icon}
                  </span>
                  <span>{item.shortLabel}</span>
                  {item.id === 'updates' && hasUpdate && (
                    <span className="px-1 py-0.5 rounded bg-[#2563EB]/12 text-[#2563EB] dark:text-[#60A5FA] text-[9.5px] font-semibold leading-none">
                      New
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex-1 min-h-0 flex gap-2 px-2 pb-2">
          <nav
            className="hidden md:flex lumina-sidebar-island w-56 shrink-0 flex-col gap-0.5 p-2 select-none"
            aria-label="Settings sections"
          >
            <div className="relative mb-2">
              <Search className="w-3.5 h-3.5 text-[#8E95A5] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search settings…"
                aria-label="Search settings"
                className="w-full h-[32px] pl-8 pr-6 rounded-[9px] text-[12px] bg-black/[0.03] dark:bg-white/[0.04] focus:bg-white dark:focus:bg-[#181C26] border border-black/[0.06] dark:border-white/[0.07] focus:border-[#2563EB]/45 dark:focus:border-[#60A5FA]/45 text-[#181B20] dark:text-[#F3F5FA] placeholder:text-[#8E95A5] focus:outline-none transition-all"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear settings search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4] cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            {filteredSections.length === 0 ? (
              <p className="px-2.5 py-3 text-[11.5px] text-[#7A8291] dark:text-[#7D8596]">
                No settings match “{searchQuery}”.
              </p>
            ) : (
              filteredSections.map((item) => {
                const isActive = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSection(item.id)}
                    aria-current={isActive ? 'page' : undefined}
                    className={`flex items-center gap-2.5 h-[34px] px-2.5 rounded-[9px] text-[12.5px] text-left transition-all whitespace-nowrap cursor-pointer border ${
                      isActive
                        ? 'bg-white dark:bg-[#1E2330] border-black/[0.075] dark:border-white/[0.09] text-[#111318] dark:text-[#F4F6FA] font-medium shadow-[0_1px_3px_rgba(15,23,42,0.06),inset_0_1px_0_rgba(255,255,255,0.85)] dark:shadow-[0_2px_6px_rgba(0,0,0,0.38),inset_0_1px_0_rgba(255,255,255,0.05)]'
                        : 'border-transparent text-[#525A69] dark:text-[#9CA3B4] font-normal hover:bg-black/[0.04] dark:hover:bg-white/[0.05] hover:text-[#181B20] dark:hover:text-[#ECEFF4]'
                    }`}
                  >
                    <span className={`shrink-0 ${isActive ? 'text-[#2563EB] dark:text-[#60A5FA]' : 'opacity-75'}`}>
                      {item.icon}
                    </span>
                    <span className="truncate flex-1">{item.label}</span>
                    {item.id === 'updates' && hasUpdate && (
                      <span
                        className="px-1.5 py-[2px] rounded-[5px] bg-[#2563EB]/12 dark:bg-[#60A5FA]/18 text-[#2563EB] dark:text-[#93C5FD] text-[10px] font-medium leading-none shrink-0"
                        aria-label="Update available"
                      >
                        New
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </nav>

          <div className="lumina-island flex-1 min-w-0 overflow-y-auto island-scroll p-5 sm:p-6">
            {section === 'ai' && <SettingAi {...props} />}
            {section === 'apps' && (
              <div className="max-w-2xl space-y-4">
                <div>
                  <h2 className="font-display text-lg font-semibold text-[#111318] dark:text-[#F4F6FA]">
                    Apps & Model Context Protocol (MCP)
                  </h2>
                  <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-1 leading-relaxed">
                    Connect Codex, Claude, or Antigravity to Lumina Chatbot over local loopback HTTP JSON-RPC 2.0.
                    Use Read only for inspection or switch to Read &amp; Write to let connected agents create Canvas diagrams, 3D scenes, and PowerPoint presentations.
                  </p>
                </div>
                <div className="rounded-[14px] border border-black/[0.07] dark:border-white/[0.08] bg-white/70 dark:bg-[#171B26]/70 overflow-hidden">
                  <McpAppsPanel />
                </div>
              </div>
            )}
            {section === 'shortcuts' && <SettingShortcuts onNotify={props.onNotify} />}
            {section === 'migration' && <SettingMigration {...props} />}
            {section === 'localModels' && <SettingLocalModels {...props} />}
            {section === 'account' && <SettingAccount />}
            {section === 'updates' && <SettingUpdates />}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
