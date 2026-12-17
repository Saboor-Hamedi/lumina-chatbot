import { memo, useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Loader2,
  Minus,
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
 * Custom 38px titlebar for the main window.
 *
 * Rendered once at the top of the app shell (`App.tsx`). Minimize,
 * maximize/restore and close buttons are exactly as tall as the bar
 * (38px); see `./css/titlebar.css`. Double-clicking the drag area
 * toggles maximize, like a native titlebar.
 */
export const Titlebar = memo(function Titlebar({
  title,
  appName = 'lumina-chatbot',
  controls = 'window',
  onClose,
  canGoBack = false,
  canGoForward = false,
  onGoBack,
  onGoForward,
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
      <div className="titlebar__brand gap-2 min-w-0" title={appName}>
        <span className="titlebar__logo3d shrink-0">
          <img
            src={luminaLogo3d}
            alt={appName}
            draggable={false}
            className="titlebar__logo3d-img"
          />
        </span>

        {!closeOnly && (onGoBack || onGoForward) && (
          <div
            className="hidden sm:flex items-center gap-0.5 shrink-0"
            style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
            onDoubleClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              disabled={!canGoBack}
              onClick={onGoBack}
              data-lumina-tooltip="Back"
              data-tooltip-side="bottom"
              aria-label="Go back to previous workspace"
              className="w-6 h-6 rounded-md flex items-center justify-center text-[#525A69] dark:text-[#9CA3B4] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" strokeWidth={1.9} />
            </button>
            <button
              type="button"
              disabled={!canGoForward}
              onClick={onGoForward}
              data-lumina-tooltip="Forward"
              data-tooltip-side="bottom"
              aria-label="Go forward to next workspace"
              className="w-6 h-6 rounded-md flex items-center justify-center text-[#525A69] dark:text-[#9CA3B4] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
            >
              <ChevronRight className="w-3.5 h-3.5" strokeWidth={1.9} />
            </button>
          </div>
        )}

        {!closeOnly && onSwitchVaultRoot && onOpenChangeVaultDir && onOpenVaultFile && (
          <>
            <span
              aria-hidden="true"
              className="h-4 w-[1px] bg-black/[0.12] dark:bg-white/[0.14] shrink-0"
            />
            <TitlebarVaultDropdown
              vaultTree={vaultTree ?? null}
              onSwitchVaultRoot={onSwitchVaultRoot}
              onOpenChangeVaultDir={onOpenChangeVaultDir}
              onOpenVaultFile={onOpenVaultFile}
            />
          </>
        )}
      </div>

      <div className="titlebar__center min-w-0 px-2" aria-hidden={title || onOpenCommandPalette ? undefined : true}>
        {!closeOnly && onOpenCommandPalette ? (
          <button
            type="button"
            onClick={onOpenCommandPalette}
            onDoubleClick={(e) => e.stopPropagation()}
            data-lumina-tooltip="Open Global Command Palette"
            data-tooltip-shortcut={commandPaletteShortcut}
            data-tooltip-side="bottom"
            aria-label="Open Global Command Palette"
            style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
            className="h-7.5 w-8 sm:w-auto sm:px-3 rounded-lg border border-black/[0.08] dark:border-white/[0.1] bg-black/[0.03] dark:bg-white/[0.05] hover:bg-black/[0.06] dark:hover:bg-white/[0.09] text-[12px] text-[#525A69] dark:text-[#9CA3B4] inline-flex items-center justify-center sm:justify-between gap-2.5 transition-colors cursor-pointer sm:min-w-[190px] md:min-w-[260px] max-w-[360px]"
          >
            <span className="inline-flex items-center gap-2 min-w-0">
              <Search className="w-3.5 h-3.5 shrink-0 opacity-80" />
              <span className="hidden sm:inline truncate">{title || 'Search workspace…'}</span>
            </span>
            {commandPaletteBadge && (
              <kbd className="hidden md:inline-block px-1.5 py-0.5 rounded bg-black/[0.06] dark:bg-white/[0.1] font-mono text-[10px] opacity-85 shrink-0">
                {commandPaletteBadge}
              </kbd>
            )}
          </button>
        ) : (
          <span className="truncate">{title ?? ''}</span>
        )}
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
