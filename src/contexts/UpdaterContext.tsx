import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { isTauriRuntime } from '../components/titlebar/utils/windowControls';
import packageJson from '../../package.json';
import type { Update } from '@tauri-apps/plugin-updater';

export type UpdaterStatus =
  | 'unsupported' // not running in the desktop (Tauri) app
  | 'idle'
  | 'checking'
  | 'available'
  | 'downloading'
  | 'downloaded'
  | 'error';

interface UpdaterContextValue {
  status: UpdaterStatus;
  /** True while a user-triggered check is running (background checks stay silent). */
  checkingManually: boolean;
  currentVersion: string;
  availableVersion: string | null;
  /** 0–100 while downloading, otherwise null. */
  progress: number | null;
  error: string | null;
  isDesktop: boolean;
  checkForUpdates: (manual?: boolean) => Promise<void>;
  downloadUpdate: () => Promise<void>;
  restartApp: () => Promise<void>;
}

const UpdaterContext = createContext<UpdaterContextValue | null>(null);

const SILENT_CHECK_DELAY_MS = 5_000;
const SILENT_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

export function UpdaterProvider({ children }: { children: ReactNode }) {
  const isDesktop = isTauriRuntime();
  const [status, setStatus] = useState<UpdaterStatus>(isDesktop ? 'idle' : 'unsupported');
  const [checkingManually, setCheckingManually] = useState(false);
  const [currentVersion, setCurrentVersion] = useState(packageJson.version);
  const [availableVersion, setAvailableVersion] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pendingUpdate = useRef<Update | null>(null);
  const busy = useRef(false);

  // Show the real installed version when running in Tauri.
  useEffect(() => {
    if (!isDesktop) return;
    let cancelled = false;
    (async () => {
      try {
        const app = await import('@tauri-apps/plugin-app');
        const version = await app.getVersion();
        if (!cancelled && version) setCurrentVersion(version);
      } catch {
        // Keep the package.json version as fallback.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isDesktop]);

  const checkForUpdates = useCallback(
    async (manual = false) => {
      if (!isDesktop || busy.current) return;
      busy.current = true;
      if (manual) setCheckingManually(true);
      setStatus('checking');
      setError(null);
      try {
        const { check } = await import('@tauri-apps/plugin-updater');
        const update = await check();
        if (update) {
          pendingUpdate.current = update;
          setAvailableVersion(update.version);
          // Silently download & stage the update in the background (VS Code style),
          // then prompt the user to restart the app once ready.
          setStatus('downloading');
          setProgress(0);
          let downloaded = 0;
          let total = 0;
          try {
            await update.downloadAndInstall((event) => {
              if (event.event === 'Started') {
                total = event.data.contentLength ?? 0;
                setProgress(total > 0 ? 0 : null);
              } else if (event.event === 'Progress') {
                downloaded += event.data.chunkLength;
                setProgress(
                  total > 0 ? Math.min(100, Math.round((downloaded / total) * 100)) : null
                );
              } else if (event.event === 'Finished') {
                setProgress(100);
              }
            });
            setStatus('downloaded');
          } catch (dlErr) {
            if (manual) {
              setError(dlErr instanceof Error ? dlErr.message : 'Update download failed.');
              setStatus('error');
            } else {
              // Fall back to 'available' so the user can retry manually when online
              setStatus('available');
            }
          }
        } else {
          pendingUpdate.current = null;
          setAvailableVersion(null);
          setStatus('idle');
        }
      } catch (err) {
        pendingUpdate.current = null;
        // Background (silent) failures never surface UI; manual checks report.
        if (manual) {
          setError(err instanceof Error ? err.message : 'Update check failed.');
          setStatus('error');
        } else {
          setStatus('idle');
        }
      } finally {
        busy.current = false;
        if (manual) setCheckingManually(false);
      }
    },
    [isDesktop]
  );

  // Silent background checks: once shortly after launch, then periodically.
  useEffect(() => {
    if (!isDesktop) return;
    const first = window.setTimeout(() => void checkForUpdates(false), SILENT_CHECK_DELAY_MS);
    const interval = window.setInterval(
      () => void checkForUpdates(false),
      SILENT_CHECK_INTERVAL_MS
    );
    return () => {
      window.clearTimeout(first);
      window.clearInterval(interval);
    };
  }, [isDesktop, checkForUpdates]);

  const downloadUpdate = useCallback(async () => {
    const update = pendingUpdate.current;
    if (!update || busy.current) return;
    busy.current = true;
    setStatus('downloading');
    setProgress(0);
    setError(null);
    let downloaded = 0;
    let total = 0;
    try {
      await update.downloadAndInstall((event) => {
        if (event.event === 'Started') {
          total = event.data.contentLength ?? 0;
          setProgress(total > 0 ? 0 : null);
        } else if (event.event === 'Progress') {
          downloaded += event.data.chunkLength;
          setProgress(total > 0 ? Math.min(100, Math.round((downloaded / total) * 100)) : null);
        } else if (event.event === 'Finished') {
          setProgress(100);
        }
      });
      setStatus('downloaded');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update download failed.');
      setStatus('error');
    } finally {
      busy.current = false;
    }
  }, []);

  const restartApp = useCallback(async () => {
    if (!isDesktop) return;
    const { relaunch } = await import('@tauri-apps/plugin-process');
    await relaunch();
  }, [isDesktop]);

  return (
    <UpdaterContext.Provider
      value={{
        status,
        checkingManually,
        currentVersion,
        availableVersion,
        progress,
        error,
        isDesktop,
        checkForUpdates,
        downloadUpdate,
        restartApp,
      }}
    >
      {children}
    </UpdaterContext.Provider>
  );
}

export function useUpdater(): UpdaterContextValue {
  const ctx = useContext(UpdaterContext);
  if (!ctx) {
    throw new Error('useUpdater must be used within <UpdaterProvider>');
  }
  return ctx;
}
