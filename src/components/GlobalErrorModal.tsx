import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, Copy, Plug2, Trash2, X, XCircle } from 'lucide-react';
import { McpAppsPanel } from './McpAppsPanel';

export interface GlobalErrorEntry {
  id: string;
  code: string;
  title: string;
  message: string;
  variant: 'error' | 'warning';
  timestamp: string;
  actionLabel?: string;
  onAction?: () => void;
}

interface GlobalErrorModalProps {
  open: boolean;
  errors: GlobalErrorEntry[];
  onClose: () => void;
  onClearAll: () => void;
  onDismissOne: (id: string) => void;
}

/**
 * Lightweight floating menu anchored parallel to the bottom status bar.
 * Never shifts layout or blocks the workspace with a heavy modal backdrop.
 */
export function GlobalErrorModal({
  open,
  errors,
  onClose,
  onClearAll,
  onDismissOne,
}: GlobalErrorModalProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [panelTab, setPanelTab] = useState<'alerts' | 'apps'>('alerts');
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const onPointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        const target = e.target as HTMLElement | null;
        if (target?.closest('[data-error-trigger="true"]')) return;
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      window.setTimeout(() => setCopiedId((prev) => (prev === key ? null : prev)), 1600);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label="Global error notifications"
      data-placement="top"
      className="lumina-popover lumina-select-menu rounded-[14px] fixed bottom-8 right-3 z-50 w-[390px] max-w-[calc(100vw-24px)] max-h-[340px] flex flex-col overflow-hidden"
    >
      <header className="px-3 py-2 border-b border-black/[0.06] dark:border-white/[0.07] flex items-center justify-between gap-2 shrink-0">
        <div className="inline-flex items-center p-0.5 rounded-[8px] bg-black/[0.045] dark:bg-white/[0.06] gap-0.5">
          <button
            type="button"
            onClick={() => setPanelTab('alerts')}
            className={`h-6 px-2.5 rounded-[6px] text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
              panelTab === 'alerts'
                ? 'bg-white dark:bg-[#232A3B] text-[#0F172A] dark:text-white shadow-xs'
                : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-white'
            }`}
          >
            <XCircle className="w-3 h-3 text-rose-500" />
            <span>Notifications</span>
            {errors.length > 0 && (
              <span className="px-1 rounded bg-rose-500/15 text-rose-600 dark:text-rose-400 text-[9.5px] font-mono tabular-nums">
                {errors.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setPanelTab('apps')}
            className={`h-6 px-2.5 rounded-[6px] text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
              panelTab === 'apps'
                ? 'bg-white dark:bg-[#232A3B] text-[#0F172A] dark:text-white shadow-xs'
                : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-white'
            }`}
          >
            <Plug2 className="w-3 h-3 text-[#2563EB] dark:text-[#60A5FA]" />
            <span>Apps</span>
          </button>
        </div>

        <div className="flex items-center gap-1">
          {panelTab === 'alerts' && errors.length > 0 && (
            <button
              type="button"
              onClick={onClearAll}
              className="px-2 py-0.5 rounded-md text-[11px] font-medium text-[#6B7280] dark:text-[#8E95A5] hover:text-rose-600 dark:hover:text-rose-400 hover:bg-black/[0.04] dark:hover:bg-white/[0.05] inline-flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
              <span>Clear</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close notifications"
            className="p-1 rounded-md text-[#6B7280] dark:text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.04] dark:hover:bg-white/[0.05] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto island-scroll divide-y divide-black/[0.05] dark:divide-white/[0.06]">
        {panelTab === 'apps' ? (
          <McpAppsPanel />
        ) : errors.length === 0 ? (
          <div className="p-5 text-center text-xs text-[#6B7280] dark:text-[#8E95A5]">
            No active errors.
          </div>
        ) : (
          errors.map((err) => {
            const codeCopyKey = `${err.id}:code`;
            const fullCopyKey = `${err.id}:full`;
            return (
              <div key={err.id} className="px-3.5 py-2.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    {err.variant === 'warning' ? (
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                    ) : (
                      <XCircle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
                    )}
                    <button
                      type="button"
                      onClick={() => void copyText(codeCopyKey, err.code)}
                      title={`Click to copy ${err.code}`}
                      className="font-mono text-[11px] font-semibold px-1.5 py-0.5 rounded bg-black/[0.05] dark:bg-white/[0.08] hover:bg-[#2563EB]/15 text-[#181B20] dark:text-[#ECEFF4] inline-flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      <span>{err.code}</span>
                      {copiedId === codeCopyKey ? (
                        <Check className="w-2.5 h-2.5 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <Copy className="w-2.5 h-2.5 opacity-60" />
                      )}
                    </button>
                    <p className="text-xs font-medium text-[#181B20] dark:text-[#ECEFF4] truncate">
                      {err.title}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => onDismissOne(err.id)}
                    aria-label={`Dismiss ${err.code}`}
                    className="p-0.5 rounded text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4] shrink-0 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>

                <p className="text-[11px] text-[#4B5563] dark:text-[#A3AAB9] leading-relaxed break-words">
                  {err.message}
                </p>

                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <span className="text-[10px] font-mono tabular-nums text-[#8E95A5]">
                    {err.timestamp}
                  </span>

                  <div className="flex items-center gap-2.5">
                    {err.actionLabel && err.onAction && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          err.onAction?.();
                        }}
                        className="px-2 py-0.5 rounded-md bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[10px] font-medium cursor-pointer"
                      >
                        {err.actionLabel}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() =>
                        void copyText(
                          fullCopyKey,
                          `[${err.code}] ${err.title}: ${err.message} (${err.timestamp})`
                        )
                      }
                      className="text-[10px] font-medium text-[#2563EB] dark:text-[#60A5FA] hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      {copiedId === fullCopyKey ? (
                        <>
                          <Check className="w-2.5 h-2.5" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <span>Copy details</span>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
