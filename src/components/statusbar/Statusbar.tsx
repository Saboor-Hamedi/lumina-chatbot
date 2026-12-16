import { memo } from 'react';
import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';
import luminaLogo3d from '../../assets/lumina-logo-3d.png';
import { useShortcuts } from '../../contexts/ShortcutsContext';
import type { WorkspaceTab } from '../activitybar/Activitybar';
import type { GlobalErrorEntry } from '../GlobalErrorModal';
import type { AIProviderId, SearchAlgorithm } from '../../types/lumina';

const TAB_LABELS: Record<WorkspaceTab, string> = {
  chat: 'Chat',
  search: 'Search Lab',
  library: 'arXiv & PDFs',
  database: 'Database',
  draw: 'Whiteboard',
};

interface StatusbarProps {
  activeTab: WorkspaceTab;
  selectedProvider: AIProviderId;
  selectedModel: string;
  searchAlgorithm: SearchAlgorithm;
  developMode?: boolean;
  isStreaming: boolean;
  corpusPapersCount: number;
  corpusChunksCount: number;
  /** Active global error/warning log (only a single compact pill shows on the status bar). */
  errors: GlobalErrorEntry[];
  /** Optional brief info/success message shown inline on the status bar. */
  statusNotice?: string | null;
  onOpenErrorModal: () => void;
  onOpenSettings?: () => void;
  onOpenLibrary?: () => void;
}

/**
 * Bottom status bar — 28px transparent strip sitting directly over the
 * bottom gradient of the unified island shell (matching Titlebar and
 * Activity bars). Shows a single compact clickable error badge when
 * any error occurs (click to open GlobalErrorModal & copy error code).
 */
export const Statusbar = memo(function Statusbar({
  activeTab,
  selectedProvider,
  selectedModel,
  searchAlgorithm,
  developMode = false,
  isStreaming,
  corpusPapersCount,
  corpusChunksCount,
  errors,
  statusNotice,
  onOpenErrorModal,
  onOpenSettings,
  onOpenLibrary,
}: StatusbarProps) {
  const { getShortcutLabel } = useShortcuts();
  const latestError = errors[0] ?? null;

  return (
    <footer
      className="h-8 shrink-0 overflow-hidden flex items-center justify-between gap-3 px-3 select-none bg-transparent text-[11px] font-mono tabular-nums text-[#5B6474] dark:text-[#8E97AA]"
      aria-label="Status bar"
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <span
          className="inline-flex items-center shrink-0 px-1.5 py-0.5 rounded-[5px] bg-[#0B0E17]/90 dark:bg-white/[0.06] ring-1 ring-black/10 dark:ring-white/10 shadow-[0_2px_6px_rgba(15,23,42,0.22)]"
          title="Lumina Chatbot"
        >
          <img
            src={luminaLogo3d}
            alt="Lumina Chatbot"
            draggable={false}
            className="h-[20px] w-auto object-contain select-none"
            style={{
              filter: 'drop-shadow(0 1px 2px rgba(0,0,0,0.45)) contrast(1.06)',
            }}
          />
        </span>
        <span className="font-medium text-[#1F2937] dark:text-[#DCE2EE] whitespace-nowrap">
          {TAB_LABELS[activeTab]}
        </span>
        <button
          type="button"
          onClick={onOpenSettings}
          data-lumina-tooltip="Change AI provider & settings"
          data-tooltip-shortcut={getShortcutLabel('openSettings')}
          className="truncate hover:text-[#2563EB] dark:hover:text-[#60A5FA] transition-colors cursor-pointer"
        >
          {selectedProvider} · {selectedModel}
        </button>
        {developMode && (
          <span className="hidden md:inline whitespace-nowrap opacity-80">{searchAlgorithm}</span>
        )}
        {isStreaming && (
          <span className="inline-flex items-center gap-1.5 text-[#2563EB] dark:text-[#60A5FA] whitespace-nowrap">
            <span className="w-1.5 h-1.5 rounded-full bg-current animate-pulse" />
            streaming…
          </span>
        )}
      </div>

      <div className="flex items-center gap-3 shrink-0 min-w-0">
        {latestError ? (
          <button
            type="button"
            data-error-trigger="true"
            onClick={onOpenErrorModal}
            title={`${latestError.code}: ${latestError.title} — click to open notification menu`}
            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-mono font-medium transition-colors cursor-pointer max-w-[260px] ${
              latestError.variant === 'warning'
                ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 hover:bg-amber-500/25'
                : 'bg-rose-500/15 text-rose-700 dark:text-rose-300 hover:bg-rose-500/25'
            }`}
          >
            {latestError.variant === 'warning' ? (
              <AlertTriangle className="w-3 h-3 shrink-0" />
            ) : (
              <XCircle className="w-3 h-3 shrink-0" />
            )}
            <span className="shrink-0 font-semibold">{latestError.code}</span>
            <span className="truncate">{latestError.title}</span>
            {errors.length > 1 && (
              <span className="shrink-0 opacity-80">+{errors.length - 1}</span>
            )}
          </button>
        ) : statusNotice ? (
          <span className="inline-flex items-center gap-1 text-[10px] text-emerald-700 dark:text-emerald-400 truncate max-w-[240px]">
            <CheckCircle2 className="w-3 h-3 shrink-0" />
            <span className="truncate">{statusNotice}</span>
          </span>
        ) : null}

        <button
          type="button"
          onClick={onOpenLibrary}
          data-lumina-tooltip="Open arXiv & PDF Library"
          data-tooltip-shortcut={getShortcutLabel('switchTabLibrary')}
          className="flex items-center gap-2 shrink-0 hover:text-[#2563EB] dark:hover:text-[#60A5FA] transition-colors cursor-pointer"
        >
          <span>{corpusPapersCount} papers</span>
          <span className="opacity-50">·</span>
          <span>{corpusChunksCount} vectors</span>
        </button>
      </div>
    </footer>
  );
});
