import { memo, useEffect, useState } from 'react';
import {
  Copy,
  Download,
  Loader2,
  Minus,
  PanelLeft,
  RotateCw,
  Search,
  Square,
  X,
} from 'lucide-react';
import './css/titlebar.css';
import luminaLogo3d from '../../assets/lumina-logo-3d.png';
import { useShortcuts } from '../../contexts/ShortcutsContext';
import { useUpdater } from '../../contexts/UpdaterContext';
import { TitlebarVaultDropdown } from './TitlebarVaultDropdown';
import type { TitlebarProps } from './utils/types';
import {
  closeWindow,
  isTauriRuntime,
  isWindowMaximized,
  minimizeWindow,
  toggleMaximizeWindow,
} from './utils/windowControls';

/**
 * Custom 44px titlebar for the main window and close-only modal headers.
 * In `close-only` mode (Settings and modals), no app logo or workspace chrome
 * is rendered — only a clean modal title and close control.
 */
export const Titlebar = memo(function Titlebar({
  title,
  appName = 'lumina-chatbot',
  controls = 'window',
  onClose,
  sidebarOpen = true,
  onToggleSidebar,
  vaultTree,
  onSwitchVaultRoot,
  onOpenChangeVaultDir,
  onOpenVaultFile,
  onOpenCommandPalette,
}: TitlebarProps) {
  const [maximized, setMaximized] = useState(false);
  const desktop = isTauriRuntime();
  const updater = useUpdater();
  const { getShortcutLabel, getShortcutTokens } = useShortcuts();
  const commandPaletteShortcut = getShortcutLabel('openCommandPalette');
  const commandPaletteBadge = getShortcutTokens('openCommandPalette').join('+');
  const closeOnly = controls === 'close-only';

  useEffect(() => {
    if (desktop) {
      void isWindowMaximized().then(setMaximized);
    }
  }, [desktop]);

  const handleToggleMaximize = async () => {
    const next = await toggleMaximizeWindow();
    if (next !== null) setMaximized(next);
  };

  return (
    <header
      className="titlebar"
      onDoubleClick={() => {
        if (!closeOnly) void handleToggleMaximize();
      }}
      aria-label={title ? `${appName} — ${title}` : appName}
    >
      <div className="titlebar__brand gap-1.5 min-w-0">
        {closeOnly ? (
          title ? (
            <span className="text-[12.5px] font-semibold tracking-[-0.01em] text-[#181B20] dark:text-[#ECEFF4] truncate pl-1">
              {title}
            </span>
          ) : null
        ) : (
          <>
            <span className="titlebar__logo3d shrink-0 pr-0.5" title={appName}>
              <img
                src={luminaLogo3d}
                alt={appName}
                draggable={false}
                className="titlebar__logo3d-img"
              />
            </span>

            {onToggleSidebar && (
              <button
                type="button"
                onClick={onToggleSidebar}
                onDoubleClick={(e) => e.stopPropagation()}
                data-lumina-tooltip={sidebarOpen ? 'Hide sidebar' : 'Show sidebar'}
                data-tooltip-shortcut={getShortcutLabel('toggleLeftSidebar')}
                data-tooltip-side="bottom"
                aria-label="Toggle sidebar"
                aria-pressed={sidebarOpen}
                style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
                className={`w-[29px] h-[29px] rounded-[8px] flex items-center justify-center transition-all duration-150 cursor-pointer shrink-0 border ${
                  sidebarOpen
                    ? 'text-[#181B20] dark:text-[#ECEFF4] bg-white/80 dark:bg-white/[0.09] border-black/[0.07] dark:border-white/[0.09] shadow-[0_1px_2px_rgba(15,23,42,0.04)]'
                    : 'text-[#64748B] dark:text-[#8E95A5] border-transparent hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.05] dark:hover:bg-white/[0.07]'
                }`}
              >
                <PanelLeft className="w-[15px] h-[15px]" strokeWidth={1.8} />
              </button>
            )}

            {onSwitchVaultRoot && onOpenChangeVaultDir && onOpenVaultFile && (
              <>
                <span
                  aria-hidden="true"
                  className="h-3.5 w-[1px] mx-0.5 bg-black/[0.1] dark:bg-white/[0.12] shrink-0"
                />
                <TitlebarVaultDropdown
                  vaultTree={vaultTree ?? null}
                  onSwitchVaultRoot={onSwitchVaultRoot}
                  onOpenChangeVaultDir={onOpenChangeVaultDir}
                  onOpenVaultFile={onOpenVaultFile}
                />
              </>
            )}
          </>
        )}
      </div>

      <div
        className="titlebar__center min-w-0 px-2"
        aria-hidden={!closeOnly && onOpenCommandPalette ? undefined : true}
      >
        {!closeOnly && onOpenCommandPalette ? (
          <button
            type="button"
            onClick={onOpenCommandPalette}
            onDoubleClick={(e) => e.stopPropagation()}
            data-lumina-tooltip="Open Command Palette"
            data-tooltip-shortcut={commandPaletteShortcut}
            data-tooltip-side="bottom"
            aria-label="Open Command Palette"
            style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
            className="group h-[29px] w-8 sm:w-auto sm:px-2.5 rounded-[9px] border border-black/[0.08] dark:border-white/[0.09] bg-white/75 dark:bg-white/[0.045] hover:bg-white dark:hover:bg-white/[0.08] hover:border-black/[0.14] dark:hover:border-white/[0.15] text-[12px] text-[#5B6373] dark:text-[#969EAE] hover:text-[#181B20] dark:hover:text-[#ECEFF4] shadow-[0_1px_2px_rgba(15,23,42,0.03)] inline-flex items-center justify-center sm:justify-between gap-2.5 transition-all duration-150 cursor-pointer sm:min-w-[210px] md:min-w-[270px] max-w-[360px]"
          >
            <span className="inline-flex items-center gap-2 min-w-0">
              <Search className="w-3.5 h-3.5 shrink-0 text-[#7A8291] dark:text-[#7D8596] group-hover:text-[#2563EB] dark:group-hover:text-[#60A5FA] transition-colors" />
              <span className="hidden sm:inline truncate tracking-[-0.005em]">{title || 'Search workspace…'}</span>
            </span>
            {commandPaletteBadge && (
              <kbd className="hidden md:inline-block px-1.5 py-[2px] rounded-[5px] bg-black/[0.045] dark:bg-white/[0.08] border border-black/[0.06] dark:border-white/[0.08] font-mono text-[9.5px] leading-none text-[#64748B] dark:text-[#94A3B8] shrink-0">
                {commandPaletteBadge}
              </kbd>
            )}
          </button>
        ) : null}
      </div>

      <div className="titlebar__controls shrink-0">
        {!closeOnly && updater.isDesktop && updater.status === 'available' && (
          <button
            type="button"
            className="titlebar__updatebtn"
            title={`Update available (v${updater.availableVersion ?? ''}) — click to download`}
            onClick={() => void updater.downloadUpdate()}
          >
            <Download className="w-3.5 h-3.5" strokeWidth={2} />
            <span>Update{updater.availableVersion ? ` v${updater.availableVersion}` : ''}</span>
          </button>
        )}

        {!closeOnly && updater.isDesktop && updater.status === 'downloading' && (
          <button type="button" className="titlebar__updatebtn" disabled title="Downloading update…">
            <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={2} />
            <span>{updater.progress !== null ? `${updater.progress}%` : 'Updating…'}</span>
          </button>
        )}

        {!closeOnly && updater.isDesktop && updater.status === 'downloaded' && (
          <button
            type="button"
            className="titlebar__updatebtn"
            title="Update installed — restart to apply"
            onClick={() => void updater.restartApp()}
          >
            <RotateCw className="w-3.5 h-3.5" strokeWidth={2} />
            <span>Restart</span>
          </button>
        )}

        {!closeOnly && updater.isDesktop && updater.checkingManually && (
          <button type="button" className="titlebar__updatebtn titlebar__updatebtn--ghost" disabled title="Checking for updates…">
            <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={2} />
          </button>
        )}

        {closeOnly ? (
          <button
            type="button"
            className="titlebar__btn titlebar__btn--close"
            aria-label="Close"
            title="Close"
            onClick={onClose}
          >
            <X className="w-4 h-4" strokeWidth={1.5} />
          </button>
        ) : (
          <>
            <button
              type="button"
              className="titlebar__btn"
              aria-label="Minimize"
              title={desktop ? 'Minimize' : 'Minimize (desktop app)'}
              onClick={() => void minimizeWindow()}
            >
              <Minus className="w-4 h-4" strokeWidth={1.5} />
            </button>
            <button
              type="button"
              className="titlebar__btn"
              aria-label={maximized ? 'Restore' : 'Maximize'}
              title={desktop ? (maximized ? 'Restore' : 'Maximize') : 'Maximize (desktop app)'}
              onClick={() => void handleToggleMaximize()}
            >
              {maximized ? (
                <Copy className="w-3.5 h-3.5" strokeWidth={1.5} />
              ) : (
                <Square className="w-3.5 h-3.5" strokeWidth={1.5} />
              )}
            </button>
            <button
              type="button"
              className="titlebar__btn titlebar__btn--close"
              aria-label="Close"
              title={desktop ? 'Close' : 'Close (desktop app)'}
              onClick={() => void closeWindow()}
            >
              <X className="w-4 h-4" strokeWidth={1.5} />
            </button>
          </>
        )}
      </div>
    </header>
  );
});
