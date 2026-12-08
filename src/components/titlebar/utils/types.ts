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
}
