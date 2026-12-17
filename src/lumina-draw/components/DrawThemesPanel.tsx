import { memo, useState } from 'react';
import { Check, Palette, Plus, Sparkles, Trash2, X } from 'lucide-react';
import {
  DIAGRAM_THEMES,
  type DiagramThemeId,
  type DrawStylePreset,
} from '../engine/diagramThemes';

interface DrawThemesPanelProps {
  open: boolean;
  selectedCount: number;
  elementCount: number;
  presets: DrawStylePreset[];
  onClose: () => void;
  onApplyTheme: (themeId: DiagramThemeId, scope: 'selection' | 'board') => void;
  onSavePreset: (name: string) => void;
  onApplyPreset: (preset: DrawStylePreset) => void;
  onDeletePreset: (presetId: string) => void;
}

export const DrawThemesPanel = memo(function DrawThemesPanel({
  open,
  selectedCount,
  elementCount,
  presets,
  onClose,
  onApplyTheme,
  onSavePreset,
  onApplyPreset,
  onDeletePreset,
}: DrawThemesPanelProps) {
  const [scope, setScope] = useState<'selection' | 'board'>(selectedCount > 0 ? 'selection' : 'board');
  const [presetName, setPresetName] = useState('');
  const [appliedId, setAppliedId] = useState<string | null>(null);

  if (!open) return null;

  const effectiveScope: 'selection' | 'board' = selectedCount > 0 ? scope : 'board';

  const triggerTheme = (themeId: DiagramThemeId) => {
    onApplyTheme(themeId, effectiveScope);
    setAppliedId(themeId);
    window.setTimeout(() => setAppliedId((cur) => (cur === themeId ? null : cur)), 1100);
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
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      className="w-[228px] max-h-full overflow-y-auto island-scroll rounded-2xl bg-white/95 dark:bg-[#171B24]/95 backdrop-blur-md border border-black/[0.08] dark:border-white/[0.1] shadow-[0_10px_30px_-8px_rgba(15,23,42,0.18)] dark:shadow-[0_14px_34px_-8px_rgba(0,0,0,0.6)] p-2.5 space-y-2.5 select-none"
    >
      <div className="flex items-center justify-between gap-1.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <Palette className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA] shrink-0" />
          <span className="text-[11.5px] font-semibold text-[#181B20] dark:text-[#ECEFF4] truncate">
            Themes &amp; Presets
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          title="Close themes panel"
          aria-label="Close themes panel"
          className="h-6 w-6 rounded-md inline-flex items-center justify-center text-[#64748B] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Scope toggle */}
      <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-black/[0.04] dark:bg-white/[0.06]">
        <button
          type="button"
          disabled={selectedCount === 0}
          onClick={() => setScope('selection')}
          className={`h-6 rounded-md text-[10.5px] font-medium transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
            effectiveScope === 'selection'
              ? 'bg-white dark:bg-[#242936] text-[#2563EB] dark:text-[#60A5FA] shadow-xs'
              : 'text-[#64748B] dark:text-[#94A3B8]'
          }`}
        >
          Selection ({selectedCount})
        </button>
        <button
          type="button"
          onClick={() => setScope('board')}
          className={`h-6 rounded-md text-[10.5px] font-medium transition-colors cursor-pointer ${
            effectiveScope === 'board'
              ? 'bg-white dark:bg-[#242936] text-[#2563EB] dark:text-[#60A5FA] shadow-xs'
              : 'text-[#64748B] dark:text-[#94A3B8]'
          }`}
        >
          Whole board
        </button>
      </div>

      {/* Curated 1-click diagram themes */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-[10px] font-medium text-[#64748B] dark:text-[#94A3B8]">
          <span>One-Click Diagram Themes</span>
          <Sparkles className="w-3 h-3 text-[#2563EB] dark:text-[#60A5FA]" />
        </div>

        <div className="space-y-1">
          {DIAGRAM_THEMES.map((theme) => {
            const isApplied = appliedId === theme.id;
            return (
              <button
                key={theme.id}
                type="button"
                disabled={elementCount === 0}
                onClick={() => triggerTheme(theme.id)}
                className="w-full p-2 rounded-xl border border-black/[0.07] dark:border-white/[0.08] bg-[#F8FAFC]/80 dark:bg-[#1E232E]/80 hover:border-[#2563EB]/50 dark:hover:border-[#60A5FA]/50 hover:bg-[#EFF6FF]/60 dark:hover:bg-[#2563EB]/10 text-left transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-[11.5px] font-semibold text-[#181B20] dark:text-[#ECEFF4] truncate">
                    {theme.name}
                  </span>
                  {isApplied ? (
                    <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  ) : (
                    <div className="flex items-center gap-0.5 shrink-0">
                      {theme.swatches.map((color, idx) => (
                        <span
                          key={`${theme.id}-${idx}`}
                          className="w-2.5 h-2.5 rounded-full border border-black/15 dark:border-white/20"
                          style={{ backgroundColor: color }}
                        />
                      ))}
                    </div>
                  )}
                </div>
                <p className="text-[10px] text-[#64748B] dark:text-[#94A3B8] mt-0.5 truncate">
                  {theme.tagline}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Saved Custom Style Presets (persisted in OS app-data settings.json) */}
      <div className="pt-2 border-t border-black/[0.07] dark:border-white/[0.08] space-y-1.5">
        <div className="text-[10px] font-medium text-[#64748B] dark:text-[#94A3B8]">
          Saved Style Presets ({presets.length})
        </div>

        <form onSubmit={handleCreatePreset} className="flex items-center gap-1">
          <input
            value={presetName}
            onChange={(e) => setPresetName(e.target.value)}
            placeholder="Save current style…"
            maxLength={36}
            className="flex-1 min-w-0 h-7 px-2 rounded-lg border border-black/[0.09] dark:border-white/[0.11] bg-white dark:bg-[#11151E] text-[11px] text-[#181B20] dark:text-[#ECEFF4] placeholder-[#8E95A5] outline-none focus:border-[#2563EB]"
          />
          <button
            type="submit"
            disabled={!presetName.trim()}
            title="Save active style as reusable preset"
            aria-label="Save style preset"
            className="h-7 px-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[11px] font-medium inline-flex items-center gap-0.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
          >
            <Plus className="w-3 h-3" />
            <span>Save</span>
          </button>
        </form>

        {presets.length === 0 ? (
          <p className="text-[10.5px] text-[#8E95A5] dark:text-[#7E8696] leading-snug py-1">
            Save any stroke, fill, font, and roughness combo to reuse across boards.
          </p>
        ) : (
          <div className="space-y-1">
            {presets.map((preset) => (
              <div
                key={preset.id}
                className="group flex items-center gap-1.5 px-2 py-1.5 rounded-lg border border-black/[0.06] dark:border-white/[0.07] bg-white/70 dark:bg-[#1E232E]/70 hover:border-[#2563EB]/45 transition-colors"
              >
                <button
                  type="button"
                  onClick={() => onApplyPreset(preset)}
                  className="flex-1 min-w-0 flex items-center gap-2 text-left cursor-pointer"
                >
                  <span
                    className="w-4 h-4 rounded-md border shrink-0"
                    style={{
                      backgroundColor:
                        preset.style.backgroundColor && preset.style.backgroundColor !== 'transparent'
                          ? preset.style.backgroundColor
                          : '#FFFFFF',
                      borderColor: preset.style.strokeColor || '#1E293B',
                      borderWidth: 2,
                    }}
                  />
                  <span className="text-[11px] font-medium text-[#181B20] dark:text-[#ECEFF4] truncate">
                    {preset.name}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onDeletePreset(preset.id)}
                  title="Delete preset"
                  aria-label={`Delete preset ${preset.name}`}
                  className="p-1 rounded text-[#8E95A5] hover:text-rose-500 hover:bg-rose-500/10 opacity-75 group-hover:opacity-100 cursor-pointer shrink-0"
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
