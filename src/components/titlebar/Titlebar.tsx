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
  const [logoReversed, setLogoReversed] = useState(false);
  const [logoPop, setLogoPop] = useState<'none' | 'a' | 'b'>('none');
  const desktop = isTauriRuntime();
  const updater = useUpdater();
  const { getShortcutLabel, getShortcutTokens } = useShortcuts();
  const commandPaletteShortcut = getShortcutLabel('openCommandPalette');
  const commandPaletteTokens = getShortcutTokens('openCommandPalette');
  const closeOnly = controls === 'close-only';

  const handleLogoClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    const nextReversed = !logoReversed;
    setLogoReversed(nextReversed);
    setLogoPop(nextReversed ? 'a' : 'b');
  };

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
            <span className="font-display text-[13px] font-semibold tracking-[-0.015em] text-[#181B20] dark:text-[#ECEFF4] truncate pl-1">
              {title}
            </span>
          ) : null
        ) : (
          <>
            <button
              type="button"
              className="titlebar__logo3d shrink-0"
              data-reversed={logoReversed ? 'true' : 'false'}
              data-pop={logoPop !== 'none' ? logoPop : undefined}
              onClick={handleLogoClick}
              onAnimationEnd={() => setLogoPop('none')}
              onDoubleClick={(e) => e.stopPropagation()}
              title={appName}
              aria-label={appName}
            >
              <span className="titlebar__logo3d-stage">
                <img
                  src={luminaLogo3d}
                  alt={appName}
                  draggable={false}
                  className="titlebar__logo3d-img"
                />
              </span>
            </button>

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
                className={`w-[32px] h-[32px] rounded-[8px] flex items-center justify-center transition-all duration-150 cursor-pointer shrink-0 bg-transparent hover:bg-black/[0.055] dark:hover:bg-white/[0.075] active:scale-[0.94] ${
                  sidebarOpen
                    ? 'text-[#181B20] dark:text-[#F4F6FA]'
                    : 'text-[#64748B] dark:text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4]'
                }`}
              >
                <PanelLeft className="w-[17px] h-[17px]" strokeWidth={1.85} />
              </button>
            )}

            {onSwitchVaultRoot && onOpenChangeVaultDir && onOpenVaultFile && (
              <>
                <span
                  aria-hidden="true"
                  className="h-4 w-[1px] mx-0.5 bg-black/[0.09] dark:bg-white/[0.11] shrink-0"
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
            className="group h-[28px] w-8 sm:w-auto sm:px-2.5 rounded-[8px] border border-black/[0.08] dark:border-white/[0.09] bg-white/80 dark:bg-white/[0.05] hover:bg-white dark:hover:bg-white/[0.085] hover:border-black/[0.15] dark:hover:border-white/[0.16] text-[12px] text-[#5B6373] dark:text-[#9AA3B5] hover:text-[#181B20] dark:hover:text-[#F4F6FA] shadow-[0_1px_2px_rgba(15,23,42,0.04),inset_0_1px_0_rgba(255,255,255,0.75)] dark:shadow-[0_1px_3px_rgba(0,0,0,0.3),inset_0_1px_0_rgba(255,255,255,0.05)] inline-flex items-center justify-center sm:justify-between gap-3 transition-all duration-150 cursor-pointer active:scale-[0.99] sm:min-w-[220px] md:min-w-[290px] max-w-[380px]"
          >
            <span className="inline-flex items-center gap-2 min-w-0">
              <Search className="w-[13px] h-[13px] shrink-0 text-[#7A8291] dark:text-[#7D8596] group-hover:text-[#2563EB] dark:group-hover:text-[#60A5FA] transition-colors" strokeWidth={2} />
              <span className="hidden sm:inline truncate font-medium tracking-[-0.01em]">{title || 'Search workspace…'}</span>
            </span>
            {commandPaletteTokens.length > 0 && (
              <span className="hidden md:inline-flex items-center gap-0.5 shrink-0">
                {commandPaletteTokens.map((tok, idx) => (
                  <kbd
                    key={`${tok}-${idx}`}
                    className="px-1.5 py-[2px] rounded-[5px] bg-black/[0.045] dark:bg-white/[0.08] border border-black/[0.07] dark:border-white/[0.09] font-mono text-[9.5px] leading-none text-[#64748B] dark:text-[#94A3B8]"
                  >
                    {tok}
                  </kbd>
                ))}
              </span>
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
