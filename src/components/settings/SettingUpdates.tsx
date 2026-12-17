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
    <div className="space-y-7">
      <div className="space-y-4">
        <div>
          <h2 className="font-display font-semibold text-[14px] text-[#111318] dark:text-[#F1F3F8] flex items-center gap-2">
            <MonitorDown className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA]" />
            <span>App Update</span>
          </h2>
          <p className="text-[12px] text-[#6B7280] dark:text-[#8E95A5] mt-0.5 leading-relaxed">
            Lumina Chatbot checks for updates silently in the background. When a new
            version is ready, an <strong>Update</strong> button appears in the titlebar.
          </p>
        </div>

        <div className="p-4.5 rounded-[12px] bg-[#F7F8FB] dark:bg-[#11131A] border border-black/[0.07] dark:border-white/[0.08] space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
            <span className="text-[#6B7280] dark:text-[#8E95A5]">Current version</span>
            <span className="font-mono font-semibold tabular-nums text-[#111318] dark:text-[#F1F3F8]">
              v{updater.currentVersion}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
            <span className="text-[#6B7280] dark:text-[#8E95A5]">Status</span>
            <span className="inline-flex items-center gap-1.5 font-medium text-[#111318] dark:text-[#F1F3F8]">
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
                className="h-full rounded-full bg-[#2563EB] dark:bg-[#60A5FA] transition-[width] duration-200"
                style={{ width: `${updater.progress ?? 0}%` }}
              />
            </div>
          )}

          {status === 'error' && updater.error && (
            <p className="text-[11.5px] text-rose-600 dark:text-rose-400 break-words">{updater.error}</p>
          )}

          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              disabled={!updater.isDesktop || status === 'checking' || status === 'downloading'}
              onClick={() => void updater.checkForUpdates(true)}
              className="h-[34px] px-3.5 rounded-[9px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[12px] font-medium disabled:opacity-40 inline-flex items-center gap-1.5 cursor-pointer shadow-[0_1px_2px_rgba(37,99,235,0.22)] transition-colors"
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
                className="h-[34px] px-3.5 rounded-[9px] bg-emerald-600 hover:bg-emerald-700 text-white text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <ArrowDownToLine className="w-3.5 h-3.5" />
                <span>Download &amp; install v{updater.availableVersion ?? ''}</span>
              </button>
            )}

            {status === 'downloaded' && (
              <button
                type="button"
                onClick={() => void updater.restartApp()}
                className="h-[34px] px-3.5 rounded-[9px] bg-emerald-600 hover:bg-emerald-700 text-white text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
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
