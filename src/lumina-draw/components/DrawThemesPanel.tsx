import { memo, useState } from 'react';
import { Check, Palette, Plus, RotateCcw, Trash2, Undo2, X } from 'lucide-react';
import {
  DIAGRAM_THEMES,
  type DiagramThemeId,
  type DrawStylePreset,
} from '../engine/diagramThemes';

interface DrawThemesPanelProps {
  open: boolean;
  selectedCount: number;
  elementCount: number;
  activeThemeId?: DiagramThemeId | null;
  canRevertTheme?: boolean;
  presets: DrawStylePreset[];
  onClose: () => void;
  onApplyTheme: (themeId: DiagramThemeId, scope: 'selection' | 'board') => void;
  onRevertTheme?: () => void;
  onResetToDefault: (scope: 'selection' | 'board') => void;
  onSavePreset: (name: string) => void;
  onApplyPreset: (preset: DrawStylePreset) => void;
  onDeletePreset: (presetId: string) => void;
}

export const DrawThemesPanel = memo(function DrawThemesPanel({
  open,
  selectedCount,
  elementCount,
  activeThemeId = null,
  canRevertTheme = false,
  presets,
  onClose,
  onApplyTheme,
  onRevertTheme,
  onResetToDefault,
  onSavePreset,
  onApplyPreset,
  onDeletePreset,
}: DrawThemesPanelProps) {
  const [scope, setScope] = useState<'selection' | 'board'>(selectedCount > 0 ? 'selection' : 'board');
  const [presetName, setPresetName] = useState('');
  const [feedbackId, setFeedbackId] = useState<string | null>(null);

  if (!open) return null;

  const effectiveScope: 'selection' | 'board' = selectedCount > 0 ? scope : 'board';

  const flashFeedback = (id: string) => {
    setFeedbackId(id);
    window.setTimeout(() => setFeedbackId((cur) => (cur === id ? null : cur)), 1100);
  };

  const triggerTheme = (themeId: DiagramThemeId) => {
    onApplyTheme(themeId, effectiveScope);
    flashFeedback(themeId);
  };

  const triggerResetDefault = () => {
    onResetToDefault(effectiveScope);
    flashFeedback('reset-default');
  };

  const triggerRevert = () => {
    onRevertTheme?.();
    flashFeedback('revert-theme');
  };

  const handleCreatePreset = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = presetName.trim();
    if (!trimmed) return;
    onSavePreset(trimmed);
    setPresetName('');
  };

  return (
    <aside
      aria-label="Themes and presets"
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      className="pointer-events-auto lumina-popover w-[240px] max-h-full overflow-y-auto island-scroll rounded-[14px] p-3 space-y-3 select-none"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-1.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <Palette className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA] shrink-0" />
          <span className="text-[12px] font-semibold tracking-[-0.01em] text-[#181B20] dark:text-[#ECEFF4] truncate">
            Themes &amp; Presets
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          data-lumina-tooltip="Close panel"
          aria-label="Close themes panel"
          className="h-6 w-6 rounded-[7px] inline-flex items-center justify-center text-[#64748B] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] cursor-pointer transition-colors"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Scope toggle */}
      <div className="grid grid-cols-2 gap-1 p-0.5 rounded-[9px] bg-black/[0.045] dark:bg-white/[0.06]">
        <button
          type="button"
          disabled={selectedCount === 0}
          onClick={() => setScope('selection')}
          className={`h-[26px] rounded-[7px] text-[11px] font-medium transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
            effectiveScope === 'selection'
              ? 'bg-white dark:bg-[#232836] text-[#181B20] dark:text-[#F4F6FA] shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
              : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#181B20] dark:hover:text-[#ECEFF4]'
          }`}
        >
          Selection ({selectedCount})
        </button>
        <button
          type="button"
          onClick={() => setScope('board')}
          className={`h-[26px] rounded-[7px] text-[11px] font-medium transition-all cursor-pointer ${
            effectiveScope === 'board'
              ? 'bg-white dark:bg-[#232836] text-[#181B20] dark:text-[#F4F6FA] shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
              : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#181B20] dark:hover:text-[#ECEFF4]'
          }`}
        >
          {elementCount === 0 ? 'New shapes' : 'Whole board'}
        </button>
      </div>

      {/* Curated 1-click diagram themes */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8]">
          <span>Diagram Themes</span>
          {activeThemeId && (
            <span className="text-[10px] text-[#2563EB] dark:text-[#60A5FA]">Active</span>
          )}
        </div>

        <div className="space-y-1">
          {DIAGRAM_THEMES.map((theme) => {
            const isFlashing = feedbackId === theme.id;
            const isCurrent = activeThemeId === theme.id;
            return (
              <button
                key={theme.id}
                type="button"
                onClick={() => triggerTheme(theme.id)}
                className={`w-full px-2.5 py-2 rounded-[10px] border text-left transition-all duration-150 cursor-pointer active:scale-[0.99] ${
                  isCurrent
                    ? 'border-[#2563EB]/45 dark:border-[#60A5FA]/45 bg-[#2563EB]/[0.06] dark:bg-[#3B82F6]/[0.14]'
                    : 'border-black/[0.065] dark:border-white/[0.075] bg-black/[0.015] dark:bg-white/[0.025] hover:border-black/[0.14] dark:hover:border-white/[0.16] hover:bg-black/[0.03] dark:hover:bg-white/[0.05]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11.5px] font-semibold tracking-[-0.01em] text-[#181B20] dark:text-[#ECEFF4] truncate">
                    {theme.name}
                  </span>
                  {isFlashing ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  ) : (
                    <div className="flex items-center -space-x-1 shrink-0">
                      {theme.swatches.map((color, idx) => (
                        <span
                          key={`${theme.id}-${idx}`}
                          className="w-3 h-3 rounded-full ring-1 ring-white dark:ring-[#171B24] shadow-[0_0_0_0.5px_rgba(0,0,0,0.12)]"
                          style={{ backgroundColor: color }}
                        />
                      ))}
                    </div>
                  )}
                </div>
                <p className="text-[10.5px] text-[#64748B] dark:text-[#8E96A8] mt-0.5 truncate">
                  {theme.tagline}
                </p>
              </button>
            );
          })}
        </div>

        {/* Reset & Revert Actions */}
        <div className="pt-1 flex flex-col gap-1">
          {canRevertTheme && onRevertTheme && (
            <button
              type="button"
              onClick={triggerRevert}
              className="w-full h-7.5 px-2.5 rounded-[9px] border border-amber-500/30 bg-amber-500/[0.08] hover:bg-amber-500/[0.14] text-amber-800 dark:text-amber-300 text-[11px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors active:scale-[0.99]"
            >
              {feedbackId === 'revert-theme' ? (
                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <Undo2 className="w-3.5 h-3.5" />
              )}
              <span>Revert to original</span>
            </button>
          )}
          <button
            type="button"
            onClick={triggerResetDefault}
            data-lumina-tooltip={
              effectiveScope === 'selection'
                ? 'Reset selected shapes and tool style to default'
                : 'Reset board and tool style back to Lumina default'
            }
            className="w-full h-7.5 px-2.5 rounded-[9px] border border-black/[0.08] dark:border-white/[0.09] bg-white/80 dark:bg-white/[0.04] hover:bg-black/[0.045] dark:hover:bg-white/[0.08] hover:border-black/[0.14] dark:hover:border-white/[0.16] text-[#374151] dark:text-[#CBD5E1] hover:text-[#181B20] dark:hover:text-[#F4F6FA] text-[11px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors active:scale-[0.99]"
          >
            {feedbackId === 'reset-default' ? (
              <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <RotateCcw className="w-3 h-3" />
            )}
            <span>
              {feedbackId === 'reset-default'
                ? 'Reset to default'
                : effectiveScope === 'selection'
                  ? 'Reset selection to default'
                  : 'Reset to default'}
            </span>
          </button>
        </div>
      </div>

      {/* Saved Custom Style Presets (persisted in OS app-data settings.json) */}
      <div className="pt-2.5 border-t border-black/[0.065] dark:border-white/[0.075] space-y-2">
        <div className="flex items-center justify-between text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8]">
          <span>Saved Style Presets</span>
          <span className="font-mono tabular-nums text-[10.5px] opacity-80">{presets.length}</span>
        </div>

        <form onSubmit={handleCreatePreset} className="flex items-center gap-1">
          <input
            value={presetName}
            onChange={(e) => setPresetName(e.target.value)}
            placeholder="Preset name…"
            maxLength={36}
            className="flex-1 min-w-0 h-7 px-2 rounded-[8px] border border-black/[0.09] dark:border-white/[0.11] bg-white dark:bg-[#11151E] text-[11px] text-[#181B20] dark:text-[#ECEFF4] placeholder-[#8E95A5] outline-none focus:border-[#2563EB] dark:focus:border-[#60A5FA]"
          />
          <button
            type="submit"
            disabled={!presetName.trim()}
            data-lumina-tooltip="Save active style as reusable preset"
            aria-label="Save style preset"
            className="h-7 px-2.5 rounded-[8px] bg-[#181B20] dark:bg-[#ECEFF4] hover:bg-[#2563EB] dark:hover:bg-[#60A5FA] text-white dark:text-[#111318] dark:hover:text-[#0B0E14] text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed shrink-0 transition-colors"
          >
            <Plus className="w-3 h-3" />
            <span>Save</span>
          </button>
        </form>

        {presets.length === 0 ? (
          <p className="text-[10.5px] text-[#8E95A5] dark:text-[#7E8696] leading-snug py-0.5">
            Save any stroke, fill, font, and roughness combo to reuse across boards.
          </p>
        ) : (
          <div className="space-y-1">
            {presets.map((preset) => (
              <div
                key={preset.id}
                className="group flex items-center gap-1.5 px-2 py-1.5 rounded-[9px] border border-black/[0.06] dark:border-white/[0.07] bg-white/70 dark:bg-white/[0.03] hover:border-[#2563EB]/40 dark:hover:border-[#60A5FA]/40 transition-colors"
              >
                <button
                  type="button"
                  onClick={() => onApplyPreset(preset)}
                  className="flex-1 min-w-0 flex items-center gap-2 text-left cursor-pointer"
                >
                  <span
                    className="w-4 h-4 rounded-[5px] border shrink-0"
                    style={{
                      backgroundColor:
                        preset.style.backgroundColor && preset.style.backgroundColor !== 'transparent'
                          ? preset.style.backgroundColor
                          : '#FFFFFF',
                      borderColor: preset.style.strokeColor || '#1E293B',
                      borderWidth: 2,
                    }}
                  />
                  <span className="text-[11.5px] font-medium text-[#181B20] dark:text-[#ECEFF4] truncate">
                    {preset.name}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onDeletePreset(preset.id)}
                  data-lumina-tooltip="Delete preset"
                  aria-label={`Delete preset ${preset.name}`}
                  className="p-1 rounded-[6px] text-[#8E95A5] hover:text-rose-500 hover:bg-rose-500/10 opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
});
