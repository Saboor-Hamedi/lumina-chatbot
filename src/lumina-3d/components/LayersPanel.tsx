import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  Eye,
  EyeOff,
  GripVertical,
  Group,
  Lock,
  LockOpen,
  Search,
  Trash2,
  Ungroup,
  X,
} from 'lucide-react';
import type { SceneObject3D } from '../sceneTypes';

export interface LayersPanelProps {
  objects: SceneObject3D[];
  selectedIds: string[];
  soloId: string | null;
  canGroupSelection: boolean;
  hasGroupedSelection: boolean;
  selectedCount: number;
  onSelectLayer: (id: string, additive: boolean, bypassGroup: boolean) => void;
  onFocusLayer: (id: string) => void;
  onRenameLayer: (id: string, newName: string) => void;
  onToggleVisible: (id: string, visible: boolean) => void;
  onToggleLocked: (id: string, locked: boolean) => void;
  onToggleSolo: (id: string) => void;
  onDeleteLayer: (id: string) => void;
  onGroupSelection: () => void;
  onUngroupSelection: () => void;
  onReorderLayer: (sourceId: string, targetId: string, place: 'before' | 'after') => void;
  onDragGroupLayers: (sourceId: string, targetId: string) => void;
}

type DropPosition = 'before' | 'group' | 'after';

export const LayersPanel: React.FC<LayersPanelProps> = ({
  objects,
  selectedIds,
  soloId,
  canGroupSelection,
  hasGroupedSelection,
  selectedCount,
  onSelectLayer,
  onFocusLayer,
  onRenameLayer,
  onToggleVisible,
  onToggleLocked,
  onToggleSolo,
  onDeleteLayer,
  onGroupSelection,
  onUngroupSelection,
  onReorderLayer,
  onDragGroupLayers,
}) => {
  const [search, setSearch] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [nameDraft, setNameDraft] = useState('');
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{ id: string; pos: DropPosition } | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const filteredObjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return objects;
    return objects.filter(
      (o) =>
        o.name.toLowerCase().includes(q) ||
        o.kind.toLowerCase().includes(q) ||
        (o.text && o.text.toLowerCase().includes(q))
    );
  }, [objects, search]);

  const startRename = (obj: SceneObject3D) => {
    setEditingId(obj.id);
    setNameDraft(obj.name);
    window.setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 10);
  };

  const commitRename = () => {
    if (editingId) {
      const clean = nameDraft.trim();
      if (clean) onRenameLayer(editingId, clean);
    }
    setEditingId(null);
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      {/* Search + Group/Ungroup Header */}
      <div className="px-2 pt-2 pb-1.5 space-y-1.5 border-b border-black/[0.05] dark:border-white/[0.06] shrink-0">
        <div className="relative flex items-center">
          <Search className="w-3 h-3 text-[#64748B] absolute left-2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search layers…"
            className="w-full h-[26px] pl-6 pr-6 rounded-[7px] border border-black/[0.08] dark:border-white/[0.09] bg-black/[0.025] dark:bg-white/[0.04] text-[11px] text-[#181B20] dark:text-[#ECEFF4] placeholder:text-[#94A3B8] outline-none focus:border-[#2563EB] select-text"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Clear layer search"
              className="absolute right-1.5 text-[#64748B] hover:text-[#181B20] dark:hover:text-[#ECEFF4] cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        {(canGroupSelection || hasGroupedSelection || soloId) && (
          <div className="flex items-center gap-1">
            {canGroupSelection && (
              <button
                type="button"
                onClick={onGroupSelection}
                className="flex-1 h-6 px-2 rounded-[6px] bg-[#2563EB]/10 hover:bg-[#2563EB]/20 text-[#2563EB] dark:text-[#60A5FA] text-[10.5px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
              >
                <Group className="w-3 h-3" />
                <span>Group ({selectedCount})</span>
              </button>
            )}
            {hasGroupedSelection && (
              <button
                type="button"
                onClick={onUngroupSelection}
                className="flex-1 h-6 px-2 rounded-[6px] bg-black/[0.04] dark:bg-white/[0.06] hover:bg-black/[0.08] dark:hover:bg-white/[0.1] text-[#475569] dark:text-[#CBD5E1] text-[10.5px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer"
              >
                <Ungroup className="w-3 h-3" />
                <span>Ungroup</span>
              </button>
            )}
            {soloId && (
              <button
                type="button"
                onClick={() => onToggleSolo(soloId)}
                title="Exit Solo mode and restore all layers"
                className="h-6 px-2 rounded-[6px] bg-amber-500/15 hover:bg-amber-500/25 text-amber-700 dark:text-amber-300 text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <span>Exit Solo</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Scrollable Layer List with Drag-to-Reorder / Drag-to-Group */}
      <div className="flex-1 overflow-y-auto island-scroll p-2 space-y-1">
        {objects.length === 0 ? (
          <p className="text-[11px] text-[#64748B] text-center py-6">No objects on canvas</p>
        ) : filteredObjects.length === 0 ? (
          <p className="text-[11px] text-[#64748B] text-center py-6">No matching layers</p>
        ) : (
          filteredObjects.map((obj) => {
            const isSel = selectedIds.includes(obj.id);
            const isSolo = soloId === obj.id;
            const isEditing = editingId === obj.id;
            const isDragging = dragId === obj.id;
            const dropPos = dropTarget?.id === obj.id ? dropTarget.pos : null;

            return (
              <div
                key={obj.id}
                draggable={!isEditing}
                onDragStart={(e) => {
                  setDragId(obj.id);
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('text/plain', obj.id);
                }}
                onDragEnd={() => {
                  setDragId(null);
                  setDropTarget(null);
                }}
                onDragOver={(e) => {
                  if (!dragId || dragId === obj.id) return;
                  e.preventDefault();
                  const rect = e.currentTarget.getBoundingClientRect();
                  const ratio = (e.clientY - rect.top) / Math.max(1, rect.height);
                  const pos: DropPosition =
                    ratio < 0.28 ? 'before' : ratio > 0.72 ? 'after' : 'group';
                  setDropTarget((prev) =>
                    prev?.id === obj.id && prev.pos === pos ? prev : { id: obj.id, pos }
                  );
                }}
                onDragLeave={() => {
                  setDropTarget((prev) => (prev?.id === obj.id ? null : prev));
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const src = dragId || e.dataTransfer.getData('text/plain');
                  const pos = dropTarget?.id === obj.id ? dropTarget.pos : null;
                  setDragId(null);
                  setDropTarget(null);
                  if (!src || src === obj.id || !pos) return;
                  if (pos === 'group') {
                    onDragGroupLayers(src, obj.id);
                  } else {
                    onReorderLayer(src, obj.id, pos);
                  }
                }}
                className={`relative group px-1.5 py-1.5 rounded-[8px] flex items-center gap-1 text-xs transition-colors ${
                  isDragging ? 'opacity-40' : ''
                } ${
                  dropPos === 'group'
                    ? 'ring-2 ring-indigo-500 bg-indigo-500/12'
                    : isSel
                      ? 'bg-[#2563EB]/12 text-[#2563EB] dark:text-[#60A5FA]'
                      : 'hover:bg-black/[0.04] dark:hover:bg-white/[0.05]'
                }`}
              >
                {/* Drop Edge Indicators */}
                {dropPos === 'before' && (
                  <div className="pointer-events-none absolute -top-0.5 inset-x-1.5 h-0.5 rounded-full bg-[#2563EB]" />
                )}
                {dropPos === 'after' && (
                  <div className="pointer-events-none absolute -bottom-0.5 inset-x-1.5 h-0.5 rounded-full bg-[#2563EB]" />
                )}

                <span
                  title="Drag edge to reorder · Drag onto layer to group"
                  className="text-[#94A3B8] opacity-40 group-hover:opacity-90 cursor-grab active:cursor-grabbing shrink-0"
                >
                  <GripVertical className="w-3 h-3" />
                </span>

                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/15 dark:border-white/20"
                  style={{ backgroundColor: obj.color }}
                />

                {isEditing ? (
                  <form
                    className="flex-1 min-w-0 flex items-center gap-0.5"
                    onSubmit={(e) => {
                      e.preventDefault();
                      commitRename();
                    }}
                  >
                    <input
                      ref={inputRef}
                      value={nameDraft}
                      onChange={(e) => setNameDraft(e.target.value)}
                      onBlur={commitRename}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          e.stopPropagation();
                          setEditingId(null);
                        }
                      }}
                      className="flex-1 min-w-0 h-5 px-1 rounded-[4px] border border-[#2563EB] bg-white dark:bg-[#10131A] text-[11px] font-medium text-[#181B20] dark:text-[#ECEFF4] outline-none select-text"
                    />
                    <button
                      type="submit"
                      className="p-0.5 text-emerald-600 cursor-pointer shrink-0"
                      title="Save name"
                    >
                      <Check className="w-3 h-3" />
                    </button>
                  </form>
                ) : (
                  <button
                    type="button"
                    onClick={(e) => onSelectLayer(obj.id, e.shiftKey, e.altKey)}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      startRename(obj);
                    }}
                    title="Click to select · Double-click to rename · Alt+Click for single part"
                    className={`flex-1 min-w-0 text-left truncate font-medium text-[11.5px] cursor-pointer inline-flex items-center gap-1 ${
                      !obj.visible ? 'opacity-45 line-through' : ''
                    }`}
                  >
                    <span className="truncate">{obj.name}</span>
                    {dropPos === 'group' ? (
                      <span className="shrink-0 px-1 py-px rounded bg-indigo-500 text-white text-[8.5px] font-semibold">
                        Group
                      </span>
                    ) : (
                      obj.groupId && (
                        <span
                          title="Grouped object (Alt+Click to select individually)"
                          className="shrink-0 px-1 py-px rounded bg-[#2563EB]/12 text-[#2563EB] dark:text-[#60A5FA] text-[8.5px] font-semibold uppercase"
                        >
                          Grp
                        </span>
                      )
                    )}
                  </button>
                )}

                {/* Solo isolation toggle */}
                <button
                  type="button"
                  onClick={() => {
                    onToggleSolo(obj.id);
                    if (!isSolo) onFocusLayer(obj.id);
                  }}
                  title={isSolo ? 'Exit Solo mode' : 'Solo isolate this layer'}
                  className={`h-4 w-4 rounded-[4px] text-[9px] font-bold inline-flex items-center justify-center cursor-pointer transition-colors shrink-0 ${
                    isSolo
                      ? 'bg-amber-500 text-white'
                      : 'text-[#64748B] opacity-0 group-hover:opacity-90 hover:bg-amber-500/15 hover:text-amber-600 dark:hover:text-amber-300'
                  }`}
                >
                  S
                </button>

                <button
                  type="button"
                  onClick={() => onToggleVisible(obj.id, !obj.visible)}
                  className="p-0.5 opacity-70 hover:opacity-100 cursor-pointer shrink-0"
                  title={obj.visible ? 'Hide' : 'Show'}
                >
                  {obj.visible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                </button>
                <button
                  type="button"
                  onClick={() => onToggleLocked(obj.id, !obj.locked)}
                  className="p-0.5 opacity-70 hover:opacity-100 cursor-pointer shrink-0"
                  title={obj.locked ? 'Unlock' : 'Lock'}
                >
                  {obj.locked ? <Lock className="w-3 h-3" /> : <LockOpen className="w-3 h-3" />}
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteLayer(obj.id)}
                  className="p-0.5 text-rose-500 opacity-0 group-hover:opacity-100 cursor-pointer shrink-0"
                  title="Delete"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            );
          })
        )}
      </div>

      {/* Subtle footer tip */}
      {objects.length > 1 && (
        <div className="px-2.5 py-1.5 border-t border-black/[0.05] dark:border-white/[0.06] text-[9.5px] text-[#64748B] dark:text-[#94A3B8] shrink-0">
          Double-click to rename · Drag onto layer to group
        </div>
      )}
    </div>
  );
};
