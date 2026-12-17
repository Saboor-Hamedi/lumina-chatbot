import { memo, useMemo, useState } from 'react';
import { Boxes, Check, Layers, Plus, Search, Sparkles, Trash2, X } from 'lucide-react';
import { ARCH_ICON_PRESETS, type ArchIconPreset } from '../constants/archIcons';
import { getSelectionBounds, uid } from '../geometry/math';
import type { DrawElement } from '../types/draw';

const COMPONENTS_STORAGE_KEY = 'lumina-draw-reusable-components-v1';

export interface SavedComponentStamp {
  id: string;
  name: string;
  createdAt: number;
  elementCount: number;
  /** Elements normalized so their combined top-left starts at (0, 0). */
  elements: DrawElement[];
}

export function loadSavedComponents(): SavedComponentStamp[] {
  try {
    const raw = window.localStorage.getItem(COMPONENTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SavedComponentStamp =>
        Boolean(item && typeof item.id === 'string' && typeof item.name === 'string' && Array.isArray(item.elements))
    );
  } catch {
    return [];
  }
}

export function saveSavedComponents(list: SavedComponentStamp[]) {
  try {
    window.localStorage.setItem(COMPONENTS_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage quota errors
  }
}

export function normalizeSelectionToStamp(
  selected: DrawElement[],
  name: string
): SavedComponentStamp | null {
  if (selected.length === 0) return null;
  const bounds = getSelectionBounds(selected);
  const ox = bounds?.x ?? 0;
  const oy = bounds?.y ?? 0;
  const normalized = selected.map((el) => ({
    ...el,
    x: Math.round((el.x - ox) * 10) / 10,
    y: Math.round((el.y - oy) * 10) / 10,
    points: el.points ? el.points.map((p) => ({ ...p })) : undefined,
    waypoints: el.waypoints ? el.waypoints.map((p) => ({ ...p })) : undefined,
    curvePoint: el.curvePoint ? { ...el.curvePoint } : el.curvePoint,
    groupIds: el.groupIds ? [...el.groupIds] : undefined,
    isLocked: false,
  }));

  return {
    id: `cmp_${uid()}`,
    name: name.trim() || `Component (${selected.length})`,
    createdAt: Date.now(),
    elementCount: normalized.length,
    elements: normalized,
  };
}

interface DrawLibraryPanelProps {
  open: boolean;
  selectedCount: number;
  components: SavedComponentStamp[];
  onClose: () => void;
  onInsertArchIcon: (preset: ArchIconPreset) => void;
  onInsertComponent: (stamp: SavedComponentStamp) => void;
  onSaveSelectionAsComponent: (name: string) => void;
  onDeleteComponent: (id: string) => void;
}

export const DrawLibraryPanel = memo(function DrawLibraryPanel({
  open,
  selectedCount,
  components,
  onClose,
  onInsertArchIcon,
  onInsertComponent,
  onSaveSelectionAsComponent,
  onDeleteComponent,
}: DrawLibraryPanelProps) {
  const [tab, setTab] = useState<'icons' | 'components'>('icons');
  const [query, setQuery] = useState('');
  const [creatingName, setCreatingName] = useState(false);
  const [draftName, setDraftName] = useState('');

  const filteredIcons = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return ARCH_ICON_PRESETS;
    return ARCH_ICON_PRESETS.filter(
      (p) =>
        p.label.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.defaultText.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q)
    );
  }, [query]);

  const filteredComponents = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return components;
    return components.filter((c) => c.name.toLowerCase().includes(q));
  }, [components, query]);

  if (!open) return null;

  const commitSaveStamp = () => {
    const label = draftName.trim();
    if (!label) {
      setCreatingName(false);
      return;
    }
    onSaveSelectionAsComponent(label);
    setDraftName('');
    setCreatingName(false);
    setTab('components');
  };

  return (
    <aside
      aria-label="Architecture icons and reusable components"
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      className="pointer-events-auto lumina-popover w-[252px] max-h-full flex flex-col rounded-[14px] overflow-hidden select-none"
    >
      {/* Header */}
      <div className="px-3 py-2.5 border-b border-black/[0.06] dark:border-white/[0.07] flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Boxes className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA] shrink-0" />
          <span className="text-xs font-semibold text-[#181B20] dark:text-[#ECEFF4] truncate">
            Library
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close library"
          className="p-1 rounded-lg text-[#64748B] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Tabs + Search */}
      <div className="px-2.5 pt-2 pb-1.5 space-y-2 border-b border-black/[0.06] dark:border-white/[0.07]">
        <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-black/[0.04] dark:bg-white/[0.05]">
          <button
            type="button"
            onClick={() => setTab('icons')}
            className={`h-6 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
              tab === 'icons'
                ? 'bg-white dark:bg-[#222736] text-[#181B20] dark:text-[#ECEFF4] shadow-2xs'
                : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#181B20] dark:hover:text-[#ECEFF4]'
            }`}
          >
            Icons ({ARCH_ICON_PRESETS.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('components')}
            className={`h-6 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
              tab === 'components'
                ? 'bg-white dark:bg-[#222736] text-[#181B20] dark:text-[#ECEFF4] shadow-2xs'
                : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#181B20] dark:hover:text-[#ECEFF4]'
            }`}
          >
            Stamps ({components.length})
          </button>
        </div>

        <div className="relative flex items-center">
          <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={tab === 'icons' ? 'Filter icons…' : 'Filter saved stamps…'}
            className="w-full h-7 pl-7 pr-6 rounded-lg bg-black/[0.035] dark:bg-white/[0.05] border border-black/[0.06] dark:border-white/[0.07] text-[11.5px] text-[#181B20] dark:text-[#ECEFF4] placeholder:text-[#94A3B8] outline-none focus:border-[#2563EB]/50"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear filter"
              className="absolute right-1.5 p-0.5 text-[#94A3B8] hover:text-[#181B20] dark:hover:text-[#ECEFF4] cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 min-h-0 overflow-y-auto island-scroll p-2.5">
        {tab === 'icons' ? (
          filteredIcons.length === 0 ? (
            <div className="py-8 text-center text-[11.5px] text-[#64748B] dark:text-[#94A3B8]">
              No matching architecture icons.
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-1.5">
              {filteredIcons.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onInsertArchIcon(preset)}
                  title={`Drop ${preset.label} node onto canvas`}
                  className="group flex flex-col items-center justify-center gap-1.5 p-2.5 rounded-xl border border-black/[0.06] dark:border-white/[0.07] bg-[#F8FAFC]/80 dark:bg-white/[0.025] hover:border-[#2563EB]/45 dark:hover:border-[#60A5FA]/50 hover:bg-[#2563EB]/[0.05] dark:hover:bg-[#60A5FA]/[0.08] transition-all cursor-pointer"
                >
                  <div
                    className="w-8 h-8 rounded-lg flex items-center justify-center border border-black/[0.06] dark:border-white/[0.08] transition-transform group-hover:scale-105"
                    style={{
                      backgroundColor: `${preset.strokeColor}18`,
                      color: preset.strokeColor,
                    }}
                  >
                    <svg
                      viewBox="0 0 24 24"
                      className="w-4.5 h-4.5"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={1.85}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      {preset.paths.map((d, idx) => (
                        <path key={idx} d={d} />
                      ))}
                    </svg>
                  </div>
                  <span className="text-[11px] font-medium text-[#181B20] dark:text-[#ECEFF4] truncate max-w-full">
                    {preset.label}
                  </span>
                </button>
              ))}
            </div>
          )
        ) : (
          <div className="space-y-2">
            {/* Save current selection as reusable component */}
            {creatingName ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  commitSaveStamp();
                }}
                className="p-2 rounded-xl border border-[#2563EB]/45 bg-[#2563EB]/[0.06] space-y-1.5"
              >
                <input
                  autoFocus
                  type="text"
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      e.stopPropagation();
                      setCreatingName(false);
                    }
                  }}
                  placeholder="Component name…"
                  className="w-full h-7 px-2 rounded-lg bg-white dark:bg-[#10131a] border border-black/[0.1] dark:border-white/[0.12] text-xs text-[#181B20] dark:text-[#ECEFF4] outline-none"
                />
                <div className="flex items-center justify-end gap-1">
                  <button
                    type="button"
                    onClick={() => setCreatingName(false)}
                    className="h-6 px-2 rounded-md text-[11px] text-[#64748B] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="h-6 px-2.5 rounded-md bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Check className="w-3 h-3" />
                    <span>Save</span>
                  </button>
                </div>
              </form>
            ) : (
              <button
                type="button"
                disabled={selectedCount === 0}
                onClick={() => {
                  setDraftName(`Component ${components.length + 1}`);
                  setCreatingName(true);
                }}
                className="w-full h-8 px-2.5 rounded-xl border border-dashed border-[#2563EB]/45 dark:border-[#60A5FA]/45 bg-[#2563EB]/[0.05] hover:bg-[#2563EB]/[0.1] text-[#2563EB] dark:text-[#60A5FA] text-[11.5px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>
                  {selectedCount > 0
                    ? `Save selection (${selectedCount})`
                    : 'Select shapes to save stamp'}
                </span>
              </button>
            )}

            {filteredComponents.length === 0 ? (
              <div className="py-7 px-2 text-center space-y-1.5">
                <Sparkles className="w-4 h-4 text-[#94A3B8] mx-auto" />
                <p className="text-[11.5px] text-[#64748B] dark:text-[#94A3B8] leading-relaxed">
                  {components.length === 0
                    ? 'Select any group or node cluster and save it here to stamp across boards.'
                    : 'No saved stamps match your filter.'}
                </p>
              </div>
            ) : (
              <div className="space-y-1">
                {filteredComponents.map((stamp) => (
                  <div
                    key={stamp.id}
                    className="group flex items-center gap-1.5 px-2 py-1.5 rounded-xl border border-black/[0.06] dark:border-white/[0.07] bg-[#F8FAFC]/80 dark:bg-white/[0.025] hover:border-[#2563EB]/40 dark:hover:border-[#60A5FA]/45 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => onInsertComponent(stamp)}
                      className="flex-1 min-w-0 flex items-center gap-2 text-left cursor-pointer"
                      title={`Drop "${stamp.name}" onto canvas`}
                    >
                      <span className="w-6 h-6 rounded-md bg-[#2563EB]/10 dark:bg-[#60A5FA]/15 text-[#2563EB] dark:text-[#60A5FA] flex items-center justify-center shrink-0">
                        <Layers className="w-3.5 h-3.5" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[11.5px] font-medium text-[#181B20] dark:text-[#ECEFF4] truncate">
                          {stamp.name}
                        </span>
                        <span className="block text-[10px] font-mono text-[#64748B] dark:text-[#94A3B8]">
                          {stamp.elementCount} item{stamp.elementCount === 1 ? '' : 's'}
                        </span>
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteComponent(stamp.id)}
                      aria-label={`Delete ${stamp.name}`}
                      title="Delete saved stamp"
                      className="p-1 rounded-md opacity-0 group-hover:opacity-100 text-rose-500 hover:bg-rose-500/12 cursor-pointer transition-opacity"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
});
