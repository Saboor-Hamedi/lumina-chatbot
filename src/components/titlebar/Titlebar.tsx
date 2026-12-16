import { memo, useEffect, useState } from 'react';
import { Copy, Download, Loader2, Minus, RotateCw, Square, X } from 'lucide-react';
import './css/titlebar.css';
import luminaLogo3d from '../../assets/lumina-logo-3d.png';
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
  vaultTree,
  onSwitchVaultRoot,
  onOpenChangeVaultDir,
  onOpenVaultFile,
}: TitlebarProps) {
  const [maximized, setMaximized] = useState(false);
  const desktop = isTauriRuntime();
  const updater = useUpdater();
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
      <div className="titlebar__brand gap-2" title={appName}>
        <span className="titlebar__logo3d">
          <img
            src={luminaLogo3d}
            alt={appName}
            draggable={false}
            className="titlebar__logo3d-img"
          />
        </span>

        {!closeOnly && onSwitchVaultRoot && onOpenChangeVaultDir && onOpenVaultFile && (
          <>
            <span
              aria-hidden="true"
              className="h-3.5 w-[1px] bg-black/[0.12] dark:bg-white/[0.14] shrink-0"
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

      <div className="titlebar__center" aria-hidden={title ? undefined : true}>
        {title ?? ''}
      </div>

      <div className="titlebar__controls">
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
