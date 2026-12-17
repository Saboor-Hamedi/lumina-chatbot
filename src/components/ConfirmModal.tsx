import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Loader2, X } from 'lucide-react';

interface ConfirmModalProps {
  open: boolean;
  title: string;
  description: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'danger' | 'warning' | 'primary';
  /** When set, the user must type this exact string to enable the confirm button. */
  requireMatchText?: string;
  requireMatchLabel?: string;
  busy?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}

/**
 * Reusable portal confirmation modal matching Lumina's Settings & Shortcut modal chrome.
 */
export function ConfirmModal({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'danger',
  requireMatchText,
  requireMatchLabel,
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  const [typedText, setTypedText] = useState('');
  const onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;

  useEffect(() => {
    if (!open) {
      setTypedText((prev) => (prev === '' ? prev : ''));
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        e.preventDefault();
        e.stopPropagation();
        onCancelRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, busy]);

  if (!open) return null;

  const matchSatisfied =
    !requireMatchText || typedText.trim().toLowerCase() === requireMatchText.trim().toLowerCase();

  const confirmBtnStyle =
    variant === 'danger'
      ? 'bg-rose-600 hover:bg-rose-700 text-white'
      : variant === 'warning'
        ? 'bg-amber-600 hover:bg-amber-700 text-white'
        : 'bg-[#2563EB] hover:bg-[#1D4ED8] text-white';

  const iconWrapStyle =
    variant === 'danger'
      ? 'bg-rose-500/12 text-rose-600 dark:text-rose-400'
      : variant === 'warning'
        ? 'bg-amber-500/12 text-amber-600 dark:text-amber-400'
        : 'bg-[#2563EB]/12 text-[#2563EB] dark:text-[#60A5FA]';

  return createPortal(
    <div
      className="lumina-backdrop-enter fixed inset-0 z-[80] flex items-center justify-center bg-black/45 dark:bg-black/62 p-4 backdrop-blur-[4px]"
      onClick={() => {
        if (!busy) onCancel();
      }}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className="lumina-modal-enter lumina-popover w-full max-w-md rounded-[16px] p-5 space-y-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <span
              className={`w-9 h-9 rounded-[11px] flex items-center justify-center shrink-0 ${iconWrapStyle}`}
            >
              <AlertTriangle className="w-4.5 h-4.5" />
            </span>
            <div className="min-w-0 space-y-1">
              <h3 className="font-display font-semibold text-sm tracking-[-0.015em] text-[#111318] dark:text-[#F3F5FA]">
                {title}
              </h3>
              <div className="text-xs text-[#525A69] dark:text-[#9CA3B4] leading-relaxed">
                {description}
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            aria-label="Close confirmation dialog"
            className="p-1 rounded-lg text-[#6B7280] hover:text-[#181B20] dark:text-[#8E95A5] dark:hover:text-[#ECEFF4] hover:bg-black/[0.05] dark:hover:bg-white/[0.06] transition-colors cursor-pointer disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {requireMatchText && (
          <label className="block space-y-1.5 pt-1">
            <span className="block text-[11.5px] text-[#525A69] dark:text-[#9CA3B4]">
              {requireMatchLabel || (
                <>
                  Type <code className="font-mono font-semibold text-[#181B20] dark:text-[#ECEFF4]">{requireMatchText}</code> to confirm
                </>
              )}
            </span>
            <input
              type="text"
              autoFocus
              disabled={busy}
              value={typedText}
              onChange={(e) => setTypedText(e.target.value)}
              placeholder={requireMatchText}
              className="w-full h-[34px] px-3 text-xs font-mono rounded-[9px] bg-[#F7F8FB] dark:bg-[#11131A] border border-black/[0.1] dark:border-white/[0.1] text-[#181B20] dark:text-[#ECEFF4] focus:outline-none focus:ring-2 focus:ring-rose-500/35"
            />
          </label>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="h-[34px] px-3.5 rounded-[9px] border border-black/[0.1] dark:border-white/[0.1] bg-white dark:bg-[#1A1E28] text-xs font-medium text-[#374151] dark:text-[#D1D5DB] hover:bg-black/[0.03] dark:hover:bg-white/[0.05] active:scale-[0.97] transition-all cursor-pointer disabled:opacity-40"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy || !matchSatisfied}
            onClick={() => void onConfirm()}
            className={`h-[34px] px-3.5 rounded-[9px] text-xs font-medium shadow-[0_1px_3px_rgba(15,23,42,0.16),inset_0_1px_0_rgba(255,255,255,0.18)] active:scale-[0.97] inline-flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${confirmBtnStyle}`}
          >
            {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>{confirmLabel}</span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
