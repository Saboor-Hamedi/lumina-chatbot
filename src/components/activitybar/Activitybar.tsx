import { memo, type ReactNode } from 'react';
import {
  BookOpen,
  Database,
  FlaskConical,
  MessageSquare,
  Monitor,
  Moon,
  PanelLeft,
  PenTool,
  Settings,
  Sun,
} from 'lucide-react';
import { useTheme } from '../../contexts/ThemeContext';
import { useShortcuts } from '../../contexts/ShortcutsContext';
import type { ShortcutCommandId } from '../../shortcuts/shortcutRegistry';

export type WorkspaceTab = 'chat' | 'search' | 'library' | 'database' | 'draw';

interface ActivitybarProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  /** Whether the left history island is currently open. */
  sidebarOpen?: boolean;
  onToggleSidebar?: () => void;
  /** Opens the Settings modal (settings is a modal, not a workspace tab). */
  onOpenSettings?: () => void;
  /** When false (clean ChatGPT mode), hides the developer Search Lab tab. */
  developMode?: boolean;
}

const NAV_ITEMS: { id: WorkspaceTab; label: string; shortcutId: ShortcutCommandId; icon: ReactNode }[] = [
  { id: 'chat', label: 'Chat', shortcutId: 'switchTabChat', icon: <MessageSquare className="w-[18px] h-[18px]" strokeWidth={1.7} /> },
  { id: 'search', label: 'Search Lab', shortcutId: 'switchTabSearch', icon: <FlaskConical className="w-[18px] h-[18px]" strokeWidth={1.7} /> },
  { id: 'library', label: 'arXiv & PDFs', shortcutId: 'switchTabLibrary', icon: <BookOpen className="w-[18px] h-[18px]" strokeWidth={1.7} /> },
  { id: 'database', label: 'Database Explorer', shortcutId: 'switchTabDatabase', icon: <Database className="w-[18px] h-[18px]" strokeWidth={1.7} /> },
  { id: 'draw', label: 'Whiteboard', shortcutId: 'switchTabDraw', icon: <PenTool className="w-[18px] h-[18px]" strokeWidth={1.7} /> },
];

/**
 * Left activity bar — 44px transparent icon rail sitting directly on
 * the unified gradient shell (matching Titlebar, RightActivitybar,
 * and Statusbar).
 */
export const Activitybar = memo(function Activitybar({
  activeTab,
  onSelectTab,
  sidebarOpen = true,
  onToggleSidebar,
  onOpenSettings,
  developMode = false,
}: ActivitybarProps) {
  const { theme, setTheme } = useTheme();
  const { getShortcutLabel } = useShortcuts();

  const cycleTheme = () => {
    if (theme === 'system') setTheme('light');
    else if (theme === 'light') setTheme('dark');
    else setTheme('system');
  };

  return (
    <div
      className="w-11 shrink-0 h-full flex flex-col items-center py-1 gap-1 select-none bg-transparent"
      role="toolbar"
      aria-label="Activity bar"
      aria-orientation="vertical"
    >
      {onToggleSidebar && (
        <button
          type="button"
          onClick={onToggleSidebar}
          data-lumina-tooltip={sidebarOpen ? 'Hide history sidebar' : 'Show history sidebar'}
          data-tooltip-shortcut={getShortcutLabel('toggleLeftSidebar')}
          data-tooltip-side="right"
          aria-label="Toggle history sidebar"
          aria-pressed={sidebarOpen}
          className={`w-9 h-9 rounded-lg flex items-center justify-center cursor-pointer transition-colors ${
            sidebarOpen
              ? 'text-[#181B20] dark:text-[#ECEFF4] bg-black/[0.05] dark:bg-white/[0.07]'
              : 'text-[#6B7280] dark:text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.04] dark:hover:bg-white/[0.05]'
          }`}
        >
          <PanelLeft className="w-[18px] h-[18px]" strokeWidth={1.7} />
        </button>
      )}

      <div className="w-5 h-px bg-black/[0.08] dark:bg-white/[0.08] my-0.5" />

      {NAV_ITEMS.filter((item) => developMode || item.id !== 'search').map((item) => {
        const isActive = activeTab === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelectTab(item.id)}
            data-lumina-tooltip={item.label}
            data-tooltip-shortcut={getShortcutLabel(item.shortcutId)}
            data-tooltip-side="right"
            aria-label={item.label}
            aria-current={isActive ? 'page' : undefined}
            className={`relative w-9 h-9 rounded-lg flex items-center justify-center cursor-pointer transition-colors ${
              isActive
                ? 'text-[#2563EB] dark:text-[#60A5FA] bg-white/80 dark:bg-white/[0.1] shadow-xs'
                : 'text-[#64748B] dark:text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.04] dark:hover:bg-white/[0.05]'
            }`}
          >
            {item.icon}
          </button>
        );
      })}

      <div className="flex-1" />

      <button
        type="button"
        onClick={onOpenSettings}
        data-lumina-tooltip="Settings"
        data-tooltip-shortcut={getShortcutLabel('openSettings')}
        data-tooltip-side="right"
        aria-label="Settings"
        className="w-9 h-9 rounded-lg flex items-center justify-center text-[#64748B] dark:text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.04] dark:hover:bg-white/[0.05] cursor-pointer transition-colors"
      >
        <Settings className="w-[18px] h-[18px]" strokeWidth={1.7} />
      </button>

      <button
        type="button"
        onClick={cycleTheme}
        data-lumina-tooltip={`Theme: ${theme}`}
        data-tooltip-shortcut={getShortcutLabel('cycleTheme')}
        data-tooltip-side="right"
        aria-label={`Switch theme (current: ${theme})`}
        className="w-9 h-9 rounded-lg flex items-center justify-center text-[#64748B] dark:text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.04] dark:hover:bg-white/[0.05] cursor-pointer transition-colors"
      >
        {theme === 'dark' ? (
          <Moon className="w-[18px] h-[18px]" strokeWidth={1.7} />
        ) : theme === 'light' ? (
          <Sun className="w-[18px] h-[18px]" strokeWidth={1.7} />
        ) : (
          <Monitor className="w-[18px] h-[18px]" strokeWidth={1.7} />
        )}
      </button>
    </div>
  );
});
