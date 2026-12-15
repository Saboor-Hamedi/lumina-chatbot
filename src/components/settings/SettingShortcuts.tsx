import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Download,
  Eraser,
  Keyboard,
  Pencil,
  RotateCcw,
  Search,
  Upload,
  X,
} from 'lucide-react';
import { useShortcuts } from '../../contexts/ShortcutsContext';
import {
  bindingFromKeyboardEvent,
  formatShortcutForDisplay,
  SHORTCUT_DEFINITION_MAP,
  SHORTCUT_DEFINITIONS,
  type ShortcutCategory,
  type ShortcutCommandId,
} from '../../shortcuts/shortcutRegistry';
import { ShortcutKeycaps } from './ShortcutKeycaps';
import { ShortcutRecorderModal } from './ShortcutRecorderModal';

export interface SettingShortcutsProps {
  onNotify?: (
    title: string,
    description: string,
    variant: 'info' | 'success' | 'warning' | 'error'
  ) => void;
  onRecordingChange?: (recording: boolean) => void;
}

type FilterScope = 'all' | 'customized' | 'conflicts';

const CATEGORY_TABS: ('All' | ShortcutCategory)[] = [
  'All',
  'Navigation',
  'Panels',
  'Chat & Voice',
  'Research & Modes',
];

/**
 * Settings → Keyboard Shortcuts: VS Code-style customizable keybindings table
 * with live key capture, key-filter recording, conflict detection, reset,
 * and JSON import/export. Changes take effect immediately across all commands
 * and dynamic tooltips.
 */
export function SettingShortcuts({ onNotify, onRecordingChange }: SettingShortcutsProps) {
  const {
    shortcuts,
    overrides,
    conflicts,
    isCustomized,
    setShortcut,
    resetShortcut,
    resetAllShortcuts,
    importShortcuts,
    setIsRecording,
  } = useShortcuts();

  const [query, setQuery] = useState('');
  const [recordFilterMode, setRecordFilterMode] = useState(false);
  const [recordedFilterBinding, setRecordedFilterBinding] = useState<string | null>(null);
  const [scope, setScope] = useState<FilterScope>('all');
  const [category, setCategory] = useState<'All' | ShortcutCategory>('All');
  const [editingCommandId, setEditingCommandId] = useState<ShortcutCommandId | null>(null);
  const [confirmResetAll, setConfirmResetAll] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const active = editingCommandId !== null || recordFilterMode;
    setIsRecording(active);
    onRecordingChange?.(active);
  }, [editingCommandId, recordFilterMode, setIsRecording, onRecordingChange]);

  // Capture keystrokes when "Record Keys to Filter" mode is active
  useEffect(() => {
    if (!recordFilterMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
        setRecordFilterMode(false);
        setRecordedFilterBinding(null);
        return;
      }
      const parsed = bindingFromKeyboardEvent(e);
      if (!parsed || parsed.isModifierOnly) return;
      setRecordedFilterBinding(parsed.binding);
      setQuery(formatShortcutForDisplay(parsed.binding) ?? parsed.binding);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [recordFilterMode]);

  const customizedCount = useMemo(
    () => SHORTCUT_DEFINITIONS.filter((d) => isCustomized(d.id)).length,
    [isCustomized]
  );

  const conflictCount = useMemo(
    () => SHORTCUT_DEFINITIONS.filter((d) => (conflicts[d.id]?.length ?? 0) > 0).length,
    [conflicts]
  );

  const filteredDefinitions = useMemo(() => {
    const q = query.trim().toLowerCase();
    return SHORTCUT_DEFINITIONS.filter((def) => {
      if (category !== 'All' && def.category !== category) return false;
      if (scope === 'customized' && !isCustomized(def.id)) return false;
      if (scope === 'conflicts' && (conflicts[def.id]?.length ?? 0) === 0) return false;

      if (recordedFilterBinding) {
        return shortcuts[def.id] === recordedFilterBinding;
      }

      if (!q) return true;
      const displayBinding = (formatShortcutForDisplay(shortcuts[def.id]) ?? 'unbound').toLowerCase();
      return (
        def.label.toLowerCase().includes(q) ||
        def.description.toLowerCase().includes(q) ||
        def.category.toLowerCase().includes(q) ||
        def.id.toLowerCase().includes(q) ||
        displayBinding.includes(q) ||
        shortcuts[def.id].toLowerCase().includes(q)
      );
    });
  }, [category, scope, query, recordedFilterBinding, shortcuts, conflicts, isCustomized]);

  const handleExportJson = () => {
    const payload = {
      version: 1,
      exportedAt: new Date().toISOString(),
      overrides,
      resolved: shortcuts,
    };
    const blob = new Blob([`${JSON.stringify(payload, null, 2)}\n`], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'lumina-keybindings.json';
    link.click();
    URL.revokeObjectURL(url);
    onNotify?.('Keybindings exported', 'Saved lumina-keybindings.json', 'success');
  };

  const handleImportFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as { overrides?: unknown } | Record<string, unknown>;
      const rawMap =
        parsed && typeof parsed === 'object' && 'overrides' in parsed && parsed.overrides
          ? parsed.overrides
          : parsed;
      const count = importShortcuts(rawMap);
      onNotify?.(
        'Keybindings imported',
        count > 0
          ? `Applied ${count} custom shortcut${count === 1 ? '' : 's'} immediately.`
          : 'Restored default shortcuts from imported file.',
        'success'
      );
    } catch {
      onNotify?.('Invalid keybindings file', 'Could not parse JSON shortcut map.', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display font-semibold text-sm text-[#181B20] dark:text-[#ECEFF4]">
            Keyboard Shortcuts
          </h2>
          <p className="text-xs text-[#6B7280] dark:text-[#8E95A5] mt-0.5">
            Click any row to rebind. Changes apply immediately to every command and hover tooltip.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              void handleImportFile(e.target.files?.[0]);
              e.target.value = '';
            }}
          />

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            data-lumina-tooltip="Import keybindings JSON"
            className="px-2.5 py-1.5 rounded-lg text-[11.5px] font-medium inline-flex items-center gap-1.5 border border-black/[0.08] dark:border-white/[0.1] text-[#374151] dark:text-[#C5CBD8] hover:bg-black/[0.04] dark:hover:bg-white/[0.05] cursor-pointer transition-colors"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Import</span>
          </button>

          <button
            type="button"
            onClick={handleExportJson}
            data-lumina-tooltip="Export keybindings JSON"
            className="px-2.5 py-1.5 rounded-lg text-[11.5px] font-medium inline-flex items-center gap-1.5 border border-black/[0.08] dark:border-white/[0.1] text-[#374151] dark:text-[#C5CBD8] hover:bg-black/[0.04] dark:hover:bg-white/[0.05] cursor-pointer transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export</span>
          </button>

          {customizedCount > 0 && (
            confirmResetAll ? (
              <div className="inline-flex items-center gap-1 pl-2 pr-1 py-0.5 rounded-lg bg-rose-500/10 border border-rose-500/30">
                <span className="text-[11px] font-medium text-rose-700 dark:text-rose-300">
                  Reset {customizedCount}?
                </span>
                <button
                  type="button"
                  onClick={() => {
                    resetAllShortcuts();
                    setConfirmResetAll(false);
                    onNotify?.('Shortcuts reset', 'All keybindings restored to defaults.', 'info');
                  }}
                  className="px-2 py-0.5 rounded text-[11px] font-medium bg-rose-600 text-white hover:bg-rose-700 cursor-pointer"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmResetAll(false)}
                  className="px-1.5 py-0.5 rounded text-[11px] text-[#525A69] dark:text-[#9CA3B4] hover:bg-black/[0.06] cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmResetAll(true)}
                className="px-2.5 py-1.5 rounded-lg text-[11.5px] font-medium inline-flex items-center gap-1.5 border border-black/[0.08] dark:border-white/[0.1] text-[#525A69] dark:text-[#9CA3B4] hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/[0.06] cursor-pointer transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset All</span>
              </button>
            )
          )}
        </div>
      </div>

      {/* Search + Record Keys Filter */}
      <div className="space-y-2.5">
        <div className="relative flex items-center">
          <Search className="w-3.5 h-3.5 text-[#8E95A5] absolute left-3 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => {
              setRecordedFilterBinding(null);
              setQuery(e.target.value);
            }}
            readOnly={recordFilterMode}
            placeholder={
              recordFilterMode
                ? 'Press any key combination to filter… (Esc to exit)'
                : 'Search commands, categories, or keybindings (e.g. "settings", "Ctrl + ,")…'
            }
            aria-label="Search keyboard shortcuts"
            className={`w-full pl-9 pr-24 py-2 text-xs rounded-xl bg-[#F4F6FA] dark:bg-[#101218] text-[#181B20] dark:text-[#ECEFF4] placeholder:text-[#8E95A5] border transition-colors focus:outline-none ${
              recordFilterMode
                ? 'border-[#2563EB] dark:border-[#60A5FA] ring-2 ring-[#2563EB]/20'
                : 'border-black/[0.07] dark:border-white/[0.08] focus:border-[#2563EB]/60 dark:focus:border-[#60A5FA]/60'
            }`}
          />

          <div className="absolute right-2 flex items-center gap-1">
            {(query || recordedFilterBinding) && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setRecordedFilterBinding(null);
                  setRecordFilterMode(false);
                }}
                data-lumina-tooltip="Clear filter"
                aria-label="Clear search filter"
                className="p-1 rounded-md text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setRecordFilterMode((v) => {
                  const next = !v;
                  if (!next) setRecordedFilterBinding(null);
                  return next;
                });
              }}
              aria-pressed={recordFilterMode}
              data-lumina-tooltip={
                recordFilterMode ? 'Stop recording key filter' : 'Record keys to filter'
              }
              className={`px-2 py-1 rounded-lg text-[11px] font-medium inline-flex items-center gap-1 transition-colors cursor-pointer ${
                recordFilterMode
                  ? 'bg-[#2563EB] text-white'
                  : 'text-[#525A69] dark:text-[#9CA3B4] hover:bg-black/[0.06] dark:hover:bg-white/[0.08]'
              }`}
            >
              <Keyboard className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Keys</span>
            </button>
          </div>
        </div>

        {/* Scope & Category Filters */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1">
            {CATEGORY_TABS.map((cat) => {
              const active = category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#2563EB]/[0.1] dark:bg-[#3B82F6]/[0.18] text-[#1D4ED8] dark:text-[#93C5FD]'
                      : 'text-[#6B7280] dark:text-[#8E95A5] hover:bg-black/[0.04] dark:hover:bg-white/[0.05] hover:text-[#181B20] dark:hover:text-[#ECEFF4]'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>

          <div className="inline-flex items-center p-0.5 rounded-lg bg-[#F1F3F7] dark:bg-[#101218] border border-black/[0.05] dark:border-white/[0.06]">
            <button
              type="button"
              onClick={() => setScope('all')}
              className={`px-2 py-0.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                scope === 'all'
                  ? 'bg-white dark:bg-[#23262F] text-[#181B20] dark:text-[#ECEFF4] shadow-2xs'
                  : 'text-[#6B7280] dark:text-[#8E95A5]'
              }`}
            >
              All ({SHORTCUT_DEFINITIONS.length})
            </button>
            <button
              type="button"
              onClick={() => setScope('customized')}
              className={`px-2 py-0.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                scope === 'customized'
                  ? 'bg-white dark:bg-[#23262F] text-[#181B20] dark:text-[#ECEFF4] shadow-2xs'
                  : 'text-[#6B7280] dark:text-[#8E95A5]'
              }`}
            >
              User ({customizedCount})
            </button>
            {conflictCount > 0 && (
              <button
                type="button"
                onClick={() => setScope('conflicts')}
                className={`px-2 py-0.5 rounded-md text-[11px] font-medium inline-flex items-center gap-1 transition-colors cursor-pointer ${
                  scope === 'conflicts'
                    ? 'bg-amber-500/20 text-amber-800 dark:text-amber-200'
                    : 'text-amber-700 dark:text-amber-400'
                }`}
              >
                <AlertTriangle className="w-3 h-3" />
                <span>Conflicts ({conflictCount})</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* VS Code-style Keybindings Table */}
      <div className="rounded-xl border border-black/[0.07] dark:border-white/[0.08] overflow-hidden bg-white dark:bg-[#14171F]">
        <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 px-3.5 py-2 text-[10.5px] font-mono uppercase tracking-wider text-[#6B7280] dark:text-[#8E95A5] bg-[#F8F9FB] dark:bg-[#101218] border-b border-black/[0.06] dark:border-white/[0.07]">
          <span>Command</span>
          <span className="text-right pr-2">Keybinding</span>
          <span className="w-[82px] text-right">Actions</span>
        </div>

        {filteredDefinitions.length === 0 ? (
          <div className="px-4 py-10 text-center text-xs text-[#6B7280] dark:text-[#8E95A5]">
            No commands match your filter.
          </div>
        ) : (
          <div className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
            {filteredDefinitions.map((def) => {
              const binding = shortcuts[def.id];
              const customized = isCustomized(def.id);
              const conflictIds = conflicts[def.id] ?? [];
              const hasConflict = conflictIds.length > 0;

              return (
                <div
                  key={def.id}
                  onClick={() => setEditingCommandId(def.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setEditingCommandId(def.id);
                    }
                  }}
                  className="group grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 px-3.5 py-2.5 text-left hover:bg-[#F5F7FB] dark:hover:bg-[#1B1F2A] transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-medium text-[#181B20] dark:text-[#ECEFF4]">
                        {def.label}
                      </span>
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-black/[0.04] dark:bg-white/[0.06] text-[#64748B] dark:text-[#94A3B8]">
                        {def.category}
                      </span>
                      {customized && (
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-[#2563EB]/10 dark:bg-[#3B82F6]/20 text-[#1D4ED8] dark:text-[#93C5FD]">
                          User
                        </span>
                      )}
                      {hasConflict && (
                        <span
                          data-lumina-tooltip={`Conflicts with: ${conflictIds
                            .map((id) => SHORTCUT_DEFINITION_MAP[id]?.label ?? id)
                            .join(', ')}`}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono bg-amber-500/15 text-amber-700 dark:text-amber-300"
                        >
                          <AlertTriangle className="w-2.5 h-2.5" />
                          <span>Conflict</span>
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-[#6B7280] dark:text-[#8E95A5] truncate mt-0.5">
                      {def.description}
                    </p>
                  </div>

                  <div className="shrink-0 pr-2">
                    <ShortcutKeycaps binding={binding} />
                  </div>

                  <div
                    className="w-[82px] flex items-center justify-end gap-0.5 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => setEditingCommandId(def.id)}
                      data-lumina-tooltip="Edit shortcut"
                      aria-label={`Edit shortcut for ${def.label}`}
                      className="p-1.5 rounded-md text-[#64748B] dark:text-[#8E95A5] hover:text-[#2563EB] dark:hover:text-[#60A5FA] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] cursor-pointer transition-colors"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>

                    {customized ? (
                      <button
                        type="button"
                        onClick={() => resetShortcut(def.id)}
                        data-lumina-tooltip={`Reset to ${formatShortcutForDisplay(def.defaultBinding) ?? 'default'}`}
                        aria-label={`Reset shortcut for ${def.label}`}
                        className="p-1.5 rounded-md text-[#64748B] dark:text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] cursor-pointer transition-colors"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={!binding}
                        onClick={() => setShortcut(def.id, '')}
                        data-lumina-tooltip="Unbind shortcut"
                        aria-label={`Unbind shortcut for ${def.label}`}
                        className="p-1.5 rounded-md text-[#64748B] dark:text-[#8E95A5] hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/[0.08] disabled:opacity-25 disabled:cursor-not-allowed cursor-pointer transition-colors"
                      >
                        <Eraser className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <ShortcutRecorderModal
        commandId={editingCommandId}
        onClose={() => setEditingCommandId(null)}
      />
    </div>
  );
}
