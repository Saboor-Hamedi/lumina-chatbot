/**
 * Window controls for the custom (frameless) titlebar.
 *
 * In the Tauri desktop app these delegate to the native window via the
 * global `__TAURI__` bridge (enabled with `withGlobalTauri` in
 * `src-tauri/tauri.conf.json`, where the window also sets
 * `decorations: false`). In a plain browser there is no window to
 * control, so minimize/maximize are no-ops and close falls back to
 * `window.close()`.
 */

interface TauriWindowControls {
  minimize: () => Promise<void>;
  toggleMaximize: () => Promise<void>;
  close: () => Promise<void>;
  isMaximized: () => Promise<boolean>;
}

interface TauriGlobal {
  window?: {
    getCurrentWindow?: () => TauriWindowControls;
  };
}

function getTauriWindow(): TauriWindowControls | null {
  if (typeof window === 'undefined') return null;
  const tauri = (window as unknown as { __TAURI__?: TauriGlobal }).__TAURI__;
  return tauri?.window?.getCurrentWindow?.() ?? null;
}

/** True when running inside the Tauri desktop shell. */
export function isTauriRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  return '__TAURI__' in window || '__TAURI_INTERNALS__' in window;
}

export async function minimizeWindow(): Promise<void> {
  await getTauriWindow()?.minimize();
}

export async function toggleMaximizeWindow(): Promise<boolean | null> {
  const win = getTauriWindow();
  if (!win) return null;
  await win.toggleMaximize();
  return win.isMaximized().catch(() => null);
}

export async function isWindowMaximized(): Promise<boolean> {
  const win = getTauriWindow();
  if (!win) return false;
  return win.isMaximized().catch(() => false);
}

export async function closeWindow(): Promise<void> {
  const win = getTauriWindow();
  if (win) {
    await win.close();
    return;
  }
  window.close();
}
