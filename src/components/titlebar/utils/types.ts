import type { VaultTreePayload } from '../../../types/vault';

export interface TitlebarProps {
  /** Center title — usually the active chat/thread or workspace tab. */
  title?: string;
  /** Brand name shown on the left of the titlebar. */
  appName?: string;
  /**
   * `window` (default): minimize / maximize / close window controls.
   * `close-only`: single close button — used for the Settings modal,
   * whose header is this same main titlebar.
   */
  controls?: 'window' | 'close-only';
  /** Close handler for `controls="close-only"`. */
  onClose?: () => void;
  /** Left sidebar visibility toggle displayed beside the app logo. */
  sidebarOpen?: boolean;
  onToggleSidebar?: () => void;
  /** Local Drawing Vault switcher displayed on the main titlebar. */
  vaultTree?: VaultTreePayload | null;
  onSwitchVaultRoot?: (vaultPath: string) => void;
  onOpenChangeVaultDir?: () => void;
  onOpenVaultFile?: (target: { relativePath?: string; absPath?: string }) => void;
  onOpenCommandPalette?: () => void;
}
