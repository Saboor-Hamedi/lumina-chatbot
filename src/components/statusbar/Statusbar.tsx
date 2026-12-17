import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronUp,
  Cpu,
  Database,
  Settings,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { useShortcuts } from '../../contexts/ShortcutsContext';
import type { WorkspaceTab } from '../activitybar/Activitybar';
import type { GlobalErrorEntry } from '../GlobalErrorModal';
import type { AIProviderId, ProviderStatusInfo, SearchAlgorithm } from '../../types/lumina';
import type { VaultSaveStatus } from '../../types/vault';

const TAB_LABELS: Record<WorkspaceTab, string> = {
  chat: 'Chat',
  search: 'Search Lab',
  library: 'arXiv & PDFs',
  database: 'Database',
  draw: 'Whiteboard',
};

interface StatusbarProps {
  activeTab: WorkspaceTab;
  searchAlgorithm: SearchAlgorithm;
  developMode?: boolean;
  isStreaming: boolean;
  corpusPapersCount: number;
  corpusChunksCount: number;
  /** Active AI provider & model for 1-click quick switching. */
  providers?: ProviderStatusInfo[];
  selectedProvider?: AIProviderId;
  selectedModel?: string;
  useRag?: boolean;
  onChangeProvider?: (provider: AIProviderId, model: string) => void;
  onChangeModel?: (model: string) => void;
  onToggleRag?: (enabled: boolean) => void;
  onOpenSettings?: () => void;
  /** Optional whiteboard context when on the Draw tab. */
  activeDrawingName?: string | null;
  vaultSaveStatus?: VaultSaveStatus;
  /** Active global error/warning log (only a single compact pill shows on the status bar). */
  errors: GlobalErrorEntry[];
  /** Optional brief info/success message shown inline on the status bar. */
  statusNotice?: string | null;
  onOpenErrorModal: () => void;
  onOpenLibrary?: () => void;
}

/**
 * Bottom status bar — 28px transparent strip sitting directly over the
 * bottom gradient of the unified island shell (matching Titlebar and
 * Activity bars). Provides 1-click Model Switcher, 1-click RAG ON/OFF
 * toggle, workspace-aware info, and the single compact error menu trigger.
 */
export const Statusbar = memo(function Statusbar({
  activeTab,
  searchAlgorithm,
  developMode = false,
  isStreaming,
  corpusPapersCount,
  corpusChunksCount,
  providers = [],
  selectedProvider = 'deepseek',
  selectedModel = 'deepseek-flash',
  useRag = true,
  onChangeProvider,
  onChangeModel,
  onToggleRag,
  onOpenSettings,
  activeDrawingName,
  vaultSaveStatus,
  errors,
  statusNotice,
  onOpenErrorModal,
  onOpenLibrary,
}: StatusbarProps) {
  const { getShortcutLabel } = useShortcuts();
  const latestError = errors[0] ?? null;
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<{ left: number; bottom: number } | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const activeProviderObj = useMemo(
    () => providers.find((p) => p.id === selectedProvider) ?? providers[0],
    [providers, selectedProvider]
  );
  const activeModelObj = useMemo(
    () => activeProviderObj?.models.find((m) => m.id === selectedModel),
    [activeProviderObj, selectedModel]
  );
  const modelShortLabel = activeModelObj?.label ?? selectedModel;

  useEffect(() => {
    if (!modelMenuOpen) return;
    const updatePos = () => {
      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect) return;
      setMenuPos({
        left: Math.max(8, Math.min(rect.left, window.innerWidth - 296)),
        bottom: window.innerHeight - rect.top + 6,
      });
    };
    updatePos();
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (triggerRef.current?.contains(t) || menuRef.current?.contains(t)) return;
      setModelMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setModelMenuOpen(false);
    };
    window.addEventListener('resize', updatePos);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('resize', updatePos);
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [modelMenuOpen]);

  const showAiControls = activeTab !== 'draw' && providers.length > 0 && onChangeProvider && onChangeModel;

  return (
    <footer
      className="h-7 shrink-0 overflow-hidden flex items-center justify-between gap-2.5 px-3 select-none bg-transparent text-[11px] font-mono tabular-nums text-[#5B6474] dark:text-[#8E97AA]"
      aria-label="Status bar"
    >
      <div className="flex items-center gap-2 min-w-0">
        <span className="font-medium text-[#1F2937] dark:text-[#DCE2EE] whitespace-nowrap shrink-0">
          {TAB_LABELS[activeTab]}
        </span>

        {showAiControls && (
          <>
            <span aria-hidden="true" className="opacity-35 shrink-0">·</span>
            <button
              ref={triggerRef}
              type="button"
              onClick={() => setModelMenuOpen((v) => !v)}
              aria-haspopup="menu"
              aria-expanded={modelMenuOpen}
              data-lumina-tooltip="Quick-switch AI provider & model"
              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md transition-colors cursor-pointer min-w-0 max-w-[200px] ${
                modelMenuOpen
                  ? 'bg-black/[0.08] dark:bg-white/[0.12] text-[#181B20] dark:text-[#ECEFF4]'
                  : 'hover:bg-black/[0.05] dark:hover:bg-white/[0.07] hover:text-[#181B20] dark:hover:text-[#ECEFF4]'
              }`}
            >
              <Cpu className="w-3 h-3 shrink-0 opacity-75" />
              <span className="truncate font-sans text-[11px] font-medium">{modelShortLabel}</span>
              <ChevronUp className={`w-3 h-3 shrink-0 opacity-60 transition-transform ${modelMenuOpen ? 'rotate-180' : ''}`} />
            </button>
          </>
        )}

        {activeTab === 'chat' && onToggleRag && (
          <button
            type="button"
            onClick={() => onToggleRag(!useRag)}
            data-lumina-tooltip={
              useRag
                ? 'RAG ON — AI synthesizes grounded answers from PostgreSQL. Click for pure local DB search.'
                : 'RAG OFF — Pure local PostgreSQL search (0 tokens, no API key). Click to enable AI.'
            }
            data-tooltip-shortcut={developMode ? getShortcutLabel('toggleRag') : undefined}
            className={`hidden sm:inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10.5px] font-sans font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              useRag
                ? 'text-[#2563EB] dark:text-[#60A5FA] hover:bg-[#2563EB]/[0.09] dark:hover:bg-[#60A5FA]/[0.14]'
                : 'text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/10'
            }`}
          >
            {useRag ? <Sparkles className="w-3 h-3 shrink-0" /> : <Database className="w-3 h-3 shrink-0" />}
            <span>{useRag ? 'RAG ON' : 'Local DB'}</span>
          </button>
        )}

        {activeTab === 'draw' && activeDrawingName && (
          <>
            <span aria-hidden="true" className="opacity-35 shrink-0">·</span>
            <span className="font-sans text-[11px] truncate max-w-[180px] text-[#374151] dark:text-[#CBD5E1]">
              {activeDrawingName}
            </span>
            {vaultSaveStatus && (
              <span className="hidden sm:inline text-[10.5px] opacity-75 whitespace-nowrap shrink-0">
                {vaultSaveStatus === 'saving'
                  ? 'Saving…'
                  : vaultSaveStatus === 'dirty' || vaultSaveStatus === 'unsaved'
                    ? 'Unsaved'
                    : 'Saved'}
              </span>
            )}
          </>
        )}

        {developMode && activeTab !== 'draw' && (
          <span className="hidden lg:inline whitespace-nowrap opacity-70">{searchAlgorithm}</span>
        )}

        {isStreaming && (
          <span className="inline-flex items-center gap-1.5 text-[#2563EB] dark:text-[#60A5FA] whitespace-nowrap shrink-0">
            <span className="w-1.5 h-1.5 rounded-full bg-current animate-pulse" />
            streaming…
          </span>
        )}
      </div>

      <div className="flex items-center gap-2.5 shrink-0 min-w-0">
        {latestError ? (
          <button
            type="button"
            data-error-trigger="true"
            onClick={onOpenErrorModal}
            title={`${latestError.code}: ${latestError.title} — click to open notification menu`}
            className={`inline-flex items-center gap-1.5 px-2 py-[2px] rounded-[6px] border text-[10px] font-mono font-medium transition-colors cursor-pointer max-w-[240px] ${
              latestError.variant === 'warning'
                ? 'bg-amber-500/12 border-amber-500/25 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20'
                : 'bg-rose-500/12 border-rose-500/25 text-rose-700 dark:text-rose-300 hover:bg-rose-500/20'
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
          <span className="hidden md:inline-flex items-center gap-1 text-[10px] text-emerald-700 dark:text-emerald-400 truncate max-w-[220px]">
            <CheckCircle2 className="w-3 h-3 shrink-0" />
            <span className="truncate">{statusNotice}</span>
          </span>
        ) : null}

        <button
          type="button"
          onClick={onOpenLibrary}
          data-lumina-tooltip="Open arXiv & PDF Library"
          data-tooltip-shortcut={getShortcutLabel('switchTabLibrary')}
          className="flex items-center gap-1.5 shrink-0 hover:text-[#2563EB] dark:hover:text-[#60A5FA] transition-colors cursor-pointer whitespace-nowrap"
        >
          <span>{corpusPapersCount} papers</span>
          <span className="hidden sm:inline opacity-50">·</span>
          <span className="hidden sm:inline">{corpusChunksCount} vectors</span>
        </button>
      </div>

      {modelMenuOpen &&
        menuPos &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            aria-label="Quick switch AI model"
            data-placement="top"
            style={{
              position: 'fixed',
              left: menuPos.left,
              bottom: menuPos.bottom,
            }}
            className="lumina-select-menu lumina-popover z-[80] w-72 max-h-[360px] flex flex-col rounded-[12px] overflow-hidden text-[#181B20] dark:text-[#ECEFF4]"
          >
            <div className="px-3 py-2 border-b border-black/[0.06] dark:border-white/[0.07] flex items-center justify-between bg-black/[0.015] dark:bg-white/[0.02]">
              <span className="text-[11.5px] font-semibold tracking-tight">Switch AI Model</span>
              <span className="text-[10.5px] font-mono text-[#7A8291] dark:text-[#7D8596]">
                {activeProviderObj?.name}
              </span>
            </div>

            <div className="flex-1 overflow-y-auto island-scroll p-1.5 space-y-2.5">
              {providers.map((prov) => (
                <div key={prov.id}>
                  <div className="px-2 py-0.5 flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.05em] text-[#8E95A5] dark:text-[#6F7889]">
                    <span>{prov.name}</span>
                    <span className="inline-flex items-center gap-1 normal-case tracking-normal font-medium">
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          prov.isOfflineCapable
                            ? 'bg-[#2563EB] dark:bg-[#60A5FA]'
                            : prov.configured
                              ? 'bg-emerald-500'
                              : 'bg-black/20 dark:bg-white/20'
                        }`}
                      />
                      <span>
                        {prov.isOfflineCapable
                          ? 'Offline'
                          : prov.configured
                            ? 'Ready'
                            : 'No key'}
                      </span>
                    </span>
                  </div>
                  <div className="space-y-0.5 mt-0.5">
                    {prov.models.slice(0, 6).map((model) => {
                      const isSelected = selectedProvider === prov.id && selectedModel === model.id;
                      return (
                        <button
                          key={`${prov.id}:${model.id}`}
                          type="button"
                          role="menuitemradio"
                          aria-checked={isSelected}
                          onClick={() => {
                            if (prov.id === selectedProvider) {
                              onChangeModel?.(model.id);
                            } else {
                              onChangeProvider?.(prov.id, model.id);
                            }
                            setModelMenuOpen(false);
                          }}
                          className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[8px] text-left text-[12px] transition-colors cursor-pointer ${
                            isSelected
                              ? 'bg-[#2563EB]/[0.09] dark:bg-[#3B82F6]/[0.18] text-[#1D4ED8] dark:text-[#93C5FD] font-medium'
                              : 'text-[#374151] dark:text-[#CBD5E1] hover:bg-black/[0.045] dark:hover:bg-white/[0.06]'
                          }`}
                        >
                          <span className="truncate flex-1">{model.label}</span>
                          {isSelected ? (
                            <Check className="w-3.5 h-3.5 shrink-0 text-[#2563EB] dark:text-[#60A5FA]" />
                          ) : (
                            <span className="text-[10px] font-mono tabular-nums text-[#7A8291] dark:text-[#7D8596] shrink-0">
                              {model.contextWindow}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            {onOpenSettings && (
              <div className="p-1.5 border-t border-black/[0.06] dark:border-white/[0.07] bg-black/[0.015] dark:bg-white/[0.02]">
                <button
                  type="button"
                  onClick={() => {
                    setModelMenuOpen(false);
                    onOpenSettings();
                  }}
                  className="w-full flex items-center justify-center gap-1.5 h-7.5 px-2.5 rounded-[8px] text-[11.5px] font-medium text-[#525A69] dark:text-[#9CA3B4] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] transition-colors cursor-pointer"
                >
                  <Settings className="w-3.5 h-3.5" />
                  <span>Manage API Keys &amp; Models…</span>
                </button>
              </div>
            )}
          </div>,
          document.body
        )}
    </footer>
  );
});
