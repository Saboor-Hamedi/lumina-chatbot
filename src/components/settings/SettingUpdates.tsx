import { ArrowDownToLine, CheckCircle2, Loader2, MonitorDown, RotateCw } from 'lucide-react';
import { useUpdater } from '../../contexts/UpdaterContext';

const STATUS_TEXT: Record<string, string> = {
  unsupported: 'Automatic updates are available in the desktop app.',
  idle: 'You are on the latest version.',
  checking: 'Checking for updates…',
  available: 'A new version is available.',
  downloading: 'Downloading update…',
  downloaded: 'Update installed. Restart the app to finish updating.',
  error: 'Something went wrong while checking for updates.',
};

/** Settings → App Update: current version, silent-check status, manual check/download/restart. */
export function SettingUpdates() {
  const updater = useUpdater();
  const { status } = updater;

  return (
    <div className="space-y-8">
      <div className="space-y-4">
        <div>
          <h2 className="font-display font-semibold text-sm text-[#181B20] dark:text-[#ECEFF4] flex items-center gap-2">
            <MonitorDown className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA]" />
            <span>App Update</span>
          </h2>
          <p className="text-xs text-[#6B7280] dark:text-[#8E95A5] mt-0.5">
            Lumina Chatbot checks for updates silently in the background. When a new
            version is ready, an <strong>Update</strong> button appears in the titlebar.
          </p>
        </div>

        <div className="p-4 rounded-[5px] bg-[#F8F9FB] dark:bg-[#15171C] border border-black/[0.06] dark:border-white/[0.06] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-[#6B7280] dark:text-[#8E95A5]">Current version</span>
            <span className="font-mono font-semibold tabular-nums text-[#181B20] dark:text-[#ECEFF4]">
              v{updater.currentVersion}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-[#6B7280] dark:text-[#8E95A5]">Status</span>
            <span className="inline-flex items-center gap-1.5 font-medium text-[#181B20] dark:text-[#ECEFF4]">
              {status === 'checking' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {status === 'downloaded' && (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              )}
              <span>
                {STATUS_TEXT[status]}
                {status === 'available' && updater.availableVersion
                  ? ` (v${updater.availableVersion})`
                  : ''}
              </span>
            </span>
          </div>

          {status === 'downloading' && (
            <div className="h-1.5 w-full rounded-full bg-black/[0.07] dark:bg-white/[0.08] overflow-hidden">
              <div
                className="h-full bg-[#2563EB] dark:bg-[#60A5FA] transition-[width] duration-200"
                style={{ width: `${updater.progress ?? 0}%` }}
              />
            </div>
          )}

          {status === 'error' && updater.error && (
            <p className="text-[11px] text-rose-600 dark:text-rose-400 break-words">{updater.error}</p>
          )}

          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              disabled={!updater.isDesktop || status === 'checking' || status === 'downloading'}
              onClick={() => void updater.checkForUpdates(true)}
              className="px-3.5 py-2 rounded-[5px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium disabled:opacity-40 inline-flex items-center gap-1.5 cursor-pointer"
            >
              {status === 'checking' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RotateCw className="w-3.5 h-3.5" />
              )}
              <span>Check for updates</span>
            </button>

            {status === 'available' && (
              <button
                type="button"
                onClick={() => void updater.downloadUpdate()}
                className="px-3.5 py-2 rounded-[5px] bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowDownToLine className="w-3.5 h-3.5" />
                <span>Download &amp; install v{updater.availableVersion ?? ''}</span>
              </button>
            )}

            {status === 'downloaded' && (
              <button
                type="button"
                onClick={() => void updater.restartApp()}
                className="px-3.5 py-2 rounded-[5px] bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCw className="w-3.5 h-3.5" />
                <span>Restart to update</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
