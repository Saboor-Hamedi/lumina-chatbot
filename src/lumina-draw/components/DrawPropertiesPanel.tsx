import { memo } from 'react';
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignStartHorizontal,
  AlignStartVertical,
  ArrowDownToLine,
  ArrowUpToLine,
  ChevronDown,
  ChevronUp,
  Copy,
  Group,
  Lock,
  LockOpen,
  Trash2,
  Ungroup,
} from 'lucide-react';
import { FILL_SWATCHES, STROKE_SWATCHES } from '../constants/defaults';
import type {
  AlignMode,
  DrawElement,
  FillStyle,
  FontFamilyType,
  RoughnessLevel,
  RoundnessType,
  StrokeStyle,
  StyleConfig,
  TextAlignType,
} from '../types/draw';

interface DrawPropertiesPanelProps {
  styleConfig: StyleConfig;
  selectedElements: DrawElement[];
  onChangeStyle: (patch: Partial<StyleConfig> & { curved?: boolean }) => void;
  onAlign: (mode: AlignMode) => void;
  onGroup: () => void;
  onUngroup: () => void;
  onToggleLock: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onReorder: (direction: 'front' | 'forward' | 'backward' | 'back') => void;
}

function SegButton({ active, onClick, label, title }: { active: boolean; onClick: () => void; label: string; title?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title ?? label}
      className={`px-2 py-1 rounded-md text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
        active
          ? 'bg-[#2563EB] text-white dark:bg-[#3B82F6]'
          : 'bg-black/[0.045] dark:bg-white/[0.06] text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.08] dark:hover:bg-white/[0.11]'
      }`}
    >
      {label}
    </button>
  );
}

export const DrawPropertiesPanel = memo(function DrawPropertiesPanel({
  styleConfig,
  selectedElements,
  onChangeStyle,
  onAlign,
  onGroup,
  onUngroup,
  onToggleLock,
  onDuplicate,
  onDelete,
  onReorder,
}: DrawPropertiesPanelProps) {
  const first = selectedElements[0];
  const current: StyleConfig = first
    ? {
        strokeColor: first.strokeColor,
        backgroundColor: first.backgroundColor,
        fillStyle: first.fillStyle,
        strokeWidth: first.strokeWidth,
        strokeStyle: first.strokeStyle,
        roughness: first.roughness,
        roundness: first.roundness,
        opacity: first.opacity,
        fontFamily: first.fontFamily,
        fontSize: first.fontSize,
        textAlign: first.textAlign,
        startArrowhead: first.startArrowhead ?? 'none',
        endArrowhead: first.endArrowhead ?? 'arrow',
        elbowed: Boolean(first.elbowed),
      }
    : styleConfig;

  const isCurved = Boolean(first?.curvePoint && !first?.elbowed);
  const anyLocked = selectedElements.some((el) => el.isLocked);
  const anyGrouped = selectedElements.some((el) => (el.groupIds?.length ?? 0) > 0);
  const hasShapes =
    selectedElements.length === 0 ||
    selectedElements.some((e) => e.type === 'rectangle' || e.type === 'diamond' || e.type === 'ellipse');
  const hasConnectors = selectedElements.some((e) => e.type === 'arrow' || e.type === 'line');
  const hasTextOrShape =
    selectedElements.length === 0 ||
    selectedElements.some((e) => e.type === 'text' || e.type === 'rectangle' || e.type === 'diamond' || e.type === 'ellipse');

  const iconBtnCls =
    'p-1.5 rounded-md bg-black/[0.045] dark:bg-white/[0.06] hover:bg-black/[0.09] dark:hover:bg-white/[0.12] text-[#475569] dark:text-[#CBD5E1] cursor-pointer';

  return (
    <aside
      aria-label="Shape properties"
      className="pointer-events-auto w-[224px] max-h-[calc(100%-84px)] overflow-y-auto rounded-xl bg-white/95 dark:bg-[#191d26]/95 border border-black/[0.09] dark:border-white/[0.1] shadow-md backdrop-blur-sm p-3 space-y-3 select-none"
    >
      <div className="space-y-1.5">
        <div className="text-[10.5px] font-medium text-[#64748B] dark:text-[#94A3B8]">Stroke</div>
        <div className="flex items-center gap-1.5 flex-wrap">
          {STROKE_SWATCHES.map((s) => (
            <button
              key={s.value}
              type="button"
              onClick={() => onChangeStyle({ strokeColor: s.value })}
              title={s.label}
              aria-label={`Stroke ${s.label}`}
              className={`w-5 h-5 rounded-md border cursor-pointer transition-transform ${
                current.strokeColor.toLowerCase() === s.value.toLowerCase()
                  ? 'ring-2 ring-[#2563EB] dark:ring-[#60A5FA] ring-offset-1 dark:ring-offset-[#191d26] scale-105'
                  : 'border-black/15 dark:border-white/15 hover:scale-105'
              }`}
              style={{ backgroundColor: s.value }}
            />
          ))}
          <input
            type="color"
            aria-label="Custom stroke color"
            value={current.strokeColor.startsWith('#') ? current.strokeColor : '#1e1e1e'}
            onChange={(e) => onChangeStyle({ strokeColor: e.target.value })}
            className="w-5 h-5 rounded-md border border-black/15 dark:border-white/15 p-0 bg-transparent cursor-pointer"
          />
        </div>
      </div>

      {hasShapes && (
        <div className="space-y-1.5">
          <div className="text-[10.5px] font-medium text-[#64748B] dark:text-[#94A3B8]">Background</div>
          <div className="flex items-center gap-1.5 flex-wrap">
            {FILL_SWATCHES.map((s) => (
              <button
                key={s.value}
                type="button"
                onClick={() => onChangeStyle({ backgroundColor: s.value })}
                title={s.label}
                aria-label={`Background ${s.label}`}
                className={`w-5 h-5 rounded-md border cursor-pointer transition-transform ${
                  current.backgroundColor.toLowerCase() === s.value.toLowerCase()
                    ? 'ring-2 ring-[#2563EB] dark:ring-[#60A5FA] ring-offset-1 dark:ring-offset-[#191d26] scale-105'
                    : 'border-black/15 dark:border-white/15 hover:scale-105'
                }`}
                style={{
                  background:
                    s.value === 'transparent'
                      ? 'repeating-conic-gradient(#cbd5e1 0% 25%, transparent 0% 50%) 50% / 8px 8px'
                      : s.value,
                }}
              />
            ))}
          </div>

          {current.backgroundColor !== 'transparent' && (
            <div className="flex items-center gap-1 pt-0.5">
              {(['hachure', 'cross-hatch', 'solid'] as FillStyle[]).map((fill) => (
                <SegButton
                  key={fill}
                  active={current.fillStyle === fill}
                  onClick={() => onChangeStyle({ fillStyle: fill })}
                  label={fill === 'cross-hatch' ? 'Cross' : fill === 'hachure' ? 'Hatch' : 'Solid'}
                />
              ))}
            </div>
          )}
        </div>
      )}

      <div className="space-y-1.5">
        <div className="text-[10.5px] font-medium text-[#64748B] dark:text-[#94A3B8]">Stroke width & style</div>
        <div className="flex items-center gap-1">
          {[1.5, 2.5, 4.5].map((w, idx) => (
            <SegButton
              key={w}
              active={Math.abs(current.strokeWidth - w) < 0.6}
              onClick={() => onChangeStyle({ strokeWidth: w })}
              label={idx === 0 ? 'Thin' : idx === 1 ? 'Med' : 'Bold'}
            />
          ))}
        </div>
        <div className="flex items-center gap-1">
          {(['solid', 'dashed', 'dotted'] as StrokeStyle[]).map((st) => (
            <SegButton
              key={st}
              active={current.strokeStyle === st}
              onClick={() => onChangeStyle({ strokeStyle: st })}
              label={st[0].toUpperCase() + st.slice(1)}
            />
          ))}
        </div>
      </div>

      <div className="space-y-1.5">
        <div className="text-[10.5px] font-medium text-[#64748B] dark:text-[#94A3B8]">Sloppiness</div>
        <div className="flex items-center gap-1">
          {([0, 1, 2] as RoughnessLevel[]).map((r) => (
            <SegButton
              key={r}
              active={current.roughness === r}
              onClick={() => onChangeStyle({ roughness: r })}
              label={r === 0 ? 'Clean' : r === 1 ? 'Sketch' : 'Loose'}
            />
          ))}
        </div>
      </div>

      {hasShapes && (
        <div className="space-y-1.5">
          <div className="text-[10.5px] font-medium text-[#64748B] dark:text-[#94A3B8]">Edges</div>
          <div className="flex items-center gap-1">
            {(['sharp', 'round'] as RoundnessType[]).map((rnd) => (
              <SegButton
                key={rnd}
                active={current.roundness === rnd}
                onClick={() => onChangeStyle({ roundness: rnd })}
                label={rnd === 'sharp' ? 'Sharp' : 'Rounded'}
              />
            ))}
          </div>
        </div>
      )}

      {hasConnectors && (
        <div className="space-y-1.5">
          <div className="text-[10.5px] font-medium text-[#64748B] dark:text-[#94A3B8]">Arrow curve</div>
          <div className="flex items-center gap-1">
            <SegButton
              active={!current.elbowed && !isCurved}
              onClick={() => onChangeStyle({ elbowed: false, curved: false })}
              label="Direct"
            />
            <SegButton
              active={isCurved}
              onClick={() => onChangeStyle({ elbowed: false, curved: true })}
              label="Curved"
            />
            <SegButton
              active={current.elbowed}
              onClick={() => onChangeStyle({ elbowed: true, curved: false })}
              label="Elbow"
            />
          </div>
        </div>
      )}

      {hasTextOrShape && (
        <div className="space-y-1.5">
          <div className="text-[10.5px] font-medium text-[#64748B] dark:text-[#94A3B8]">Typography</div>
          <div className="flex items-center gap-1">
            {(['hand', 'sans', 'mono'] as FontFamilyType[]).map((ff) => (
              <SegButton
                key={ff}
                active={current.fontFamily === ff}
                onClick={() => onChangeStyle({ fontFamily: ff })}
                label={ff === 'hand' ? 'Hand' : ff === 'sans' ? 'Sans' : 'Mono'}
              />
            ))}
          </div>
          <div className="flex items-center gap-1">
            {[15, 20, 28, 36].map((sz, idx) => (
              <SegButton
                key={sz}
                active={Math.abs(current.fontSize - sz) <= 2}
                onClick={() => onChangeStyle({ fontSize: sz })}
                label={idx === 0 ? 'S' : idx === 1 ? 'M' : idx === 2 ? 'L' : 'XL'}
              />
            ))}
            {selectedElements.some((e) => e.type === 'text') && (
              <div className="ml-auto flex items-center gap-0.5">
                {(['left', 'center', 'right'] as TextAlignType[]).map((al) => (
                  <SegButton
                    key={al}
                    active={current.textAlign === al}
                    onClick={() => onChangeStyle({ textAlign: al })}
                    label={al[0].toUpperCase()}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <div className="space-y-1">
        <div className="flex items-center justify-between text-[10.5px] font-medium text-[#64748B] dark:text-[#94A3B8]">
          <span>Opacity</span>
          <span className="font-mono tabular-nums">{current.opacity}%</span>
        </div>
        <input
          type="range"
          min={10}
          max={100}
          step={5}
          value={current.opacity}
          onChange={(e) => onChangeStyle({ opacity: Number(e.target.value) })}
          aria-label="Opacity"
          className="w-full accent-[#2563EB] cursor-pointer h-1.5"
        />
      </div>

      {selectedElements.length >= 2 && (
        <div className="pt-2 border-t border-black/[0.07] dark:border-white/[0.08] space-y-1.5">
          <div className="text-[10.5px] font-medium text-[#64748B] dark:text-[#94A3B8]">Align</div>
          <div className="grid grid-cols-6 gap-1">
            <button type="button" onClick={() => onAlign('left')} title="Align left" className={iconBtnCls}>
              <AlignStartVertical className="w-3.5 h-3.5" />
            </button>
            <button type="button" onClick={() => onAlign('centerX')} title="Align center X" className={iconBtnCls}>
              <AlignCenterVertical className="w-3.5 h-3.5" />
            </button>
            <button type="button" onClick={() => onAlign('right')} title="Align right" className={iconBtnCls}>
              <AlignEndVertical className="w-3.5 h-3.5" />
            </button>
            <button type="button" onClick={() => onAlign('top')} title="Align top" className={iconBtnCls}>
              <AlignStartHorizontal className="w-3.5 h-3.5" />
            </button>
            <button type="button" onClick={() => onAlign('centerY')} title="Align middle Y" className={iconBtnCls}>
              <AlignCenterHorizontal className="w-3.5 h-3.5" />
            </button>
            <button type="button" onClick={() => onAlign('bottom')} title="Align bottom" className={iconBtnCls}>
              <AlignEndHorizontal className="w-3.5 h-3.5" />
            </button>
          </div>
          {selectedElements.length >= 3 && (
            <div className="flex items-center gap-1">
              <SegButton active={false} onClick={() => onAlign('distH')} label="Distribute H" />
              <SegButton active={false} onClick={() => onAlign('distV')} label="Distribute V" />
            </div>
          )}
        </div>
      )}

      {selectedElements.length > 0 && (
        <div className="pt-2 border-t border-black/[0.07] dark:border-white/[0.08] space-y-1.5">
          <div className="text-[10.5px] font-medium text-[#64748B] dark:text-[#94A3B8]">Layers, group & lock</div>
          <div className="flex items-center justify-between gap-1">
            <button type="button" onClick={() => onReorder('back')} title="Send to back" className={iconBtnCls}>
              <ArrowDownToLine className="w-3.5 h-3.5" />
            </button>
            <button type="button" onClick={() => onReorder('backward')} title="Send backward ([)" className={iconBtnCls}>
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
            <button type="button" onClick={() => onReorder('forward')} title="Bring forward (])" className={iconBtnCls}>
              <ChevronUp className="w-3.5 h-3.5" />
            </button>
            <button type="button" onClick={() => onReorder('front')} title="Bring to front" className={iconBtnCls}>
              <ArrowUpToLine className="w-3.5 h-3.5" />
            </button>
            <button type="button" onClick={onDuplicate} title="Duplicate (Ctrl+D)" className={iconBtnCls}>
              <Copy className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={anyLocked}
              onClick={onDelete}
              title="Delete (Del)"
              className="p-1.5 rounded-md bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 cursor-pointer disabled:opacity-35"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="flex items-center gap-1 pt-0.5">
            {selectedElements.length >= 2 && (
              <button type="button" onClick={onGroup} title="Group (Ctrl+G)" className={`${iconBtnCls} flex-1 inline-flex items-center justify-center gap-1 text-[11px]`}>
                <Group className="w-3 h-3" />
                <span>Group</span>
              </button>
            )}
            {anyGrouped && (
              <button type="button" onClick={onUngroup} title="Ungroup (Ctrl+Shift+G)" className={`${iconBtnCls} flex-1 inline-flex items-center justify-center gap-1 text-[11px]`}>
                <Ungroup className="w-3 h-3" />
                <span>Ungroup</span>
              </button>
            )}
            <button
              type="button"
              onClick={onToggleLock}
              title={anyLocked ? 'Unlock (Ctrl+Shift+L)' : 'Lock position (Ctrl+Shift+L)'}
              className={`${iconBtnCls} flex-1 inline-flex items-center justify-center gap-1 text-[11px] ${
                anyLocked ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300' : ''
              }`}
            >
              {anyLocked ? <LockOpen className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
              <span>{anyLocked ? 'Unlock' : 'Lock'}</span>
            </button>
          </div>
        </div>
      )}
    </aside>
  );
});
