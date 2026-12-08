import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';

export type ToastVariant = 'info' | 'success' | 'warning' | 'error';

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  variant: ToastVariant;
}

interface ToastHostProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

/**
 * Notifications render in normal layout flow above the status bar —
 * they never pop up over the chat, float, or cast a shadow. When
 * there are no toasts this renders nothing (zero height).
 */
export function ToastHost({ toasts, onDismiss }: ToastHostProps) {
  if (toasts.length === 0) return null;

  return (
    <div className="shrink-0 flex flex-col" aria-live="polite">
      {toasts.map((toast) => {
        const icon =
          toast.variant === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
          ) : toast.variant === 'warning' ? (
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          ) : toast.variant === 'error' ? (
            <XCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
          ) : (
            <Info className="w-4 h-4 text-[#1D4ED8] dark:text-[#60A5FA] shrink-0 mt-0.5" />
          );

        return (
          <div
            key={toast.id}
            className="px-4 py-2 flex items-start gap-2.5 bg-[#F8F9FB] dark:bg-[#15171C] border-t border-black/[0.07] dark:border-white/[0.08]"
          >
            {icon}
            <div className="min-w-0 flex-1 flex items-baseline gap-2 flex-wrap">
              <p className="text-xs font-semibold text-[#111318] dark:text-[#ECEFF4] leading-snug">
                {toast.title}
              </p>
              {toast.description && (
                <p className="text-[11px] text-[#525A69] dark:text-[#8B94A7] leading-relaxed break-words">
                  {toast.description}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              className="p-1 rounded-[5px] text-[#8B94A7] hover:text-[#111318] dark:hover:text-[#ECEFF4] shrink-0 cursor-pointer"
              aria-label="Dismiss notification"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
