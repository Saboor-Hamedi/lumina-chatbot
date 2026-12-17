import { memo, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import {
  BookOpen,
  Check,
  Database,
  FlaskConical,
  Maximize2,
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
import { useUpdater } from '../../contexts/UpdaterContext';
import type { ShortcutCommandId } from '../../shortcuts/shortcutRegistry';
import type { ThemeMode } from '../../types/lumina';

export type WorkspaceTab = 'chat' | 'search' | 'library' | 'database' | 'draw';

interface ActivitybarProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  /** Whether the left history island is currently open. */
  sidebarOpen?: boolean;
  onToggleSidebar?: () => void;
  /** Opens the Settings modal (settings is a modal, not a workspace tab). */
  onOpenSettings?: () => void;
  /** Toggles distraction-free Zen Mode. */
  onToggleZenMode?: () => void;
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

const THEME_CHOICES: { id: ThemeMode; label: string; icon: ReactNode }[] = [
  { id: 'system', label: 'System', icon: <Monitor className="w-3.5 h-3.5" /> },
  { id: 'light', label: 'Light', icon: <Sun className="w-3.5 h-3.5" /> },
  { id: 'dark', label: 'Dark', icon: <Moon className="w-3.5 h-3.5" /> },
];

/**
 * Left activity bar — 44px transparent icon rail sitting directly on
 * the unified gradient shell (matching Titlebar, RightActivitybar,
 * and Statusbar). Clicking the already-active workspace tab toggles the
 * left sidebar; Theme opens a crisp 3-way portal popover.
 */
export const Activitybar = memo(function Activitybar({
  activeTab,
  onSelectTab,
  sidebarOpen = true,
  onToggleSidebar,
  onOpenSettings,
  onToggleZenMode,
  developMode = false,
}: ActivitybarProps) {
  const { theme, setTheme } = useTheme();
  const { getShortcutLabel } = useShortcuts();
  const updater = useUpdater();
  const hasUpdate = updater.status === 'available' || updater.status === 'downloaded';

  const [themeOpen, setThemeOpen] = useState(false);
  const [themePos, setThemePos] = useState<{ left: number; bottom: number } | null>(null);
  const themeBtnRef = useRef<HTMLButtonElement>(null);
  const themeMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!themeOpen) return;
    const updatePos = () => {
      const rect = themeBtnRef.current?.getBoundingClientRect();
      if (!rect) return;
      setThemePos({
        left: rect.right + 8,
        bottom: Math.max(12, window.innerHeight - rect.bottom),
      });
    };
    updatePos();
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (themeBtnRef.current?.contains(t) || themeMenuRef.current?.contains(t)) return;
      setThemeOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setThemeOpen(false);
    };
    window.addEventListener('resize', updatePos);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('resize', updatePos);
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [themeOpen]);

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
          data-lumina-tooltip={sidebarOpen ? 'Hide sidebar' : 'Show sidebar'}
          data-tooltip-shortcut={getShortcutLabel('toggleLeftSidebar')}
          data-tooltip-side="right"
          aria-label="Toggle sidebar"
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
            onClick={() => {
              if (isActive && onToggleSidebar) {
                onToggleSidebar();
              } else {
                onSelectTab(item.id);
              }
            }}
            data-lumina-tooltip={isActive && onToggleSidebar ? `${item.label} (click again to toggle sidebar)` : item.label}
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

      {onToggleZenMode && (
        <button
          type="button"
          onClick={onToggleZenMode}
          data-lumina-tooltip="Zen Mode (focus workspace)"
          data-tooltip-shortcut={getShortcutLabel('toggleZenMode')}
          data-tooltip-side="right"
          aria-label="Enter Zen Mode"
          className="w-9 h-9 rounded-lg flex items-center justify-center text-[#64748B] dark:text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.04] dark:hover:bg-white/[0.05] cursor-pointer transition-colors"
        >
          <Maximize2 className="w-[17px] h-[17px]" strokeWidth={1.7} />
        </button>
      )}

      <button
        type="button"
        onClick={onOpenSettings}
        data-lumina-tooltip={hasUpdate ? 'Settings (Update ready)' : 'Settings'}
        data-tooltip-shortcut={getShortcutLabel('openSettings')}
        data-tooltip-side="right"
        aria-label="Settings"
        className="relative w-9 h-9 rounded-lg flex items-center justify-center text-[#64748B] dark:text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.04] dark:hover:bg-white/[0.05] cursor-pointer transition-colors"
      >
        <Settings className="w-[18px] h-[18px]" strokeWidth={1.7} />
        {hasUpdate && (
          <span
            className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#2563EB] dark:bg-[#60A5FA] ring-2 ring-[#eff2f7] dark:ring-[#0c0e13]"
            aria-label="Update available"
          />
        )}
      </button>

      <button
        ref={themeBtnRef}
        type="button"
        onClick={() => setThemeOpen((v) => !v)}
        data-lumina-tooltip={`Theme: ${theme}`}
        data-tooltip-shortcut={getShortcutLabel('cycleTheme')}
        data-tooltip-side="right"
        aria-haspopup="menu"
        aria-expanded={themeOpen}
        aria-label={`Choose theme (current: ${theme})`}
        className={`w-9 h-9 rounded-lg flex items-center justify-center cursor-pointer transition-colors ${
          themeOpen
            ? 'text-[#2563EB] dark:text-[#60A5FA] bg-white/80 dark:bg-white/[0.1] shadow-xs'
            : 'text-[#64748B] dark:text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.04] dark:hover:bg-white/[0.05]'
        }`}
      >
        {theme === 'dark' ? (
          <Moon className="w-[18px] h-[18px]" strokeWidth={1.7} />
        ) : theme === 'light' ? (
          <Sun className="w-[18px] h-[18px]" strokeWidth={1.7} />
        ) : (
          <Monitor className="w-[18px] h-[18px]" strokeWidth={1.7} />
        )}
      </button>

      {themeOpen &&
        themePos &&
        createPortal(
          <div
            ref={themeMenuRef}
            role="menu"
            aria-label="Theme mode"
            data-placement="top"
            style={{
              position: 'fixed',
              left: themePos.left,
              bottom: themePos.bottom,
            }}
            className="lumina-select-menu z-[80] w-36 p-1 rounded-xl bg-white dark:bg-[#16181F] border border-black/[0.1] dark:border-white/[0.1] shadow-xl text-[#181B20] dark:text-[#ECEFF4]"
          >
            {THEME_CHOICES.map((opt) => {
              const active = theme === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={active}
                  onClick={() => {
                    setTheme(opt.id);
                    setThemeOpen(false);
                  }}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#2563EB]/[0.1] dark:bg-[#3B82F6]/[0.18] text-[#1D4ED8] dark:text-[#93C5FD] font-medium'
                      : 'text-[#374151] dark:text-[#CBD5E1] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    {opt.icon}
                    <span>{opt.label}</span>
                  </span>
                  {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                </button>
              );
            })}
          </div>,
          document.body
        )}
    </div>
  );
});
