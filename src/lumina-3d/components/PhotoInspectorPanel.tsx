import React from 'react';
import {
  Eye,
  FlipHorizontal2,
  FlipVertical2,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Upload,
} from 'lucide-react';
import {
  DrawColorPicker,
  type DrawColorSwatch,
} from '../../lumina-draw/components/DrawColorPicker';
import { FINISH_PRESETS } from '../emblems3d';
import {
  DEFAULT_PHOTO_ADJUSTMENTS,
  PHOTO_CROP_OPTIONS,
  PHOTO_FILTER_PRESETS,
  PHOTO_FRAME_OPTIONS,
} from '../photoProcessor';
import type {
  MaterialFinishId,
  PhotoAdjustments,
  PhotoFilterId,
  SceneObject3D,
} from '../sceneTypes';

const FRAME_FINISH_IDS: MaterialFinishId[] = [
  'matte',
  'ceramic',
  'gloss',
  'metal',
  'gold',
  'chrome',
  'glass',
  'frosted',
  'hologram',
];

export interface PhotoInspectorPanelProps {
  tab: 'style' | 'edge';
  obj: SceneObject3D;
  isDark: boolean;
  swatches: DrawColorSwatch[];
  onUpdate: (patch: Partial<SceneObject3D>, coalesce?: boolean) => void;
  onReplacePhoto: () => void;
  onCompareOriginal?: (active: boolean) => void;
}

export const PhotoInspectorPanel: React.FC<PhotoInspectorPanelProps> = ({
  tab,
  obj,
  isDark,
  swatches,
  onUpdate,
  onReplacePhoto,
  onCompareOriginal,
}) => {
  const adj: PhotoAdjustments = {
    ...DEFAULT_PHOTO_ADJUSTMENTS,
    ...(obj.photoAdjust ?? {}),
  };

  const patchAdj = (next: Partial<PhotoAdjustments>, coalesce = true) => {
    onUpdate({ photoAdjust: { ...adj, ...next } }, coalesce);
  };

  const hasPhotoEdits =
    adj.filter !== 'none' ||
    adj.exposure !== 0 ||
    adj.contrast !== 0 ||
    adj.saturation !== 0 ||
    adj.warmth !== 0 ||
    adj.vignette !== 0 ||
    adj.flipX ||
    adj.flipY ||
    adj.rotate90 !== 0 ||
    (adj.cropAspect ?? 'original') !== 'original';

  const segCls = (active: boolean) =>
    `h-6 px-1 rounded-[5px] text-[10.5px] font-medium whitespace-nowrap transition-colors inline-flex items-center justify-center gap-1 cursor-pointer ${
      active
        ? 'bg-[#2563EB] text-white dark:bg-[#3B82F6] shadow-2xs'
        : 'text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.06] dark:hover:bg-white/[0.08]'
    }`;

  const actionIconCls = (active = false) =>
    `h-7 w-7 rounded-[7px] border inline-flex items-center justify-center cursor-pointer transition-colors shrink-0 ${
      active
        ? 'border-[#2563EB]/60 bg-[#2563EB]/12 text-[#2563EB] dark:text-[#60A5FA]'
        : 'border-black/[0.08] dark:border-white/[0.1] text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
    }`;

  if (tab === 'style') {
    return (
      <div className="space-y-3">
        {/* Quick Actions: Replace, Compare Original, Flip, Rotate */}
        <div className="flex items-center gap-1 pb-2.5 border-b border-black/[0.06] dark:border-white/[0.07]">
          <button
            type="button"
            onClick={onReplacePhoto}
            title="Replace photo"
            className="flex-1 min-w-0 h-7 px-2 rounded-[7px] bg-[#2563EB]/10 hover:bg-[#2563EB]/18 text-[#2563EB] dark:text-[#60A5FA] text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
          >
            <Upload className="w-3 h-3 shrink-0" />
            <span className="truncate">Replace</span>
          </button>
          {onCompareOriginal && (
            <button
              type="button"
              onPointerDown={() => onCompareOriginal(true)}
              onPointerUp={() => onCompareOriginal(false)}
              onPointerLeave={() => onCompareOriginal(false)}
              onPointerCancel={() => onCompareOriginal(false)}
              title="Hold to compare original photo"
              aria-label="Compare original"
              className={actionIconCls(false)}
            >
              <Eye className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => patchAdj({ flipX: !adj.flipX }, false)}
            title="Flip horizontal"
            aria-label="Flip horizontal"
            className={actionIconCls(adj.flipX)}
          >
            <FlipHorizontal2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => patchAdj({ flipY: !adj.flipY }, false)}
            title="Flip vertical"
            aria-label="Flip vertical"
            className={actionIconCls(adj.flipY)}
          >
            <FlipVertical2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => patchAdj({ rotate90: (adj.rotate90 + 90) % 360 }, false)}
            title="Rotate photo 90°"
            aria-label="Rotate photo 90 degrees"
            className={actionIconCls(adj.rotate90 !== 0)}
          >
            <RotateCw className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Clean Aspect Crop */}
        <div className="space-y-1">
          <div className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8]">
            Crop ratio
          </div>
          <div className="grid grid-cols-5 gap-0.5 p-0.5 rounded-[7px] bg-black/[0.04] dark:bg-white/[0.05]">
            {PHOTO_CROP_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => patchAdj({ cropAspect: opt.id }, false)}
                className={segCls((adj.cropAspect ?? 'original') === opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* 1-Click Creative Filters */}
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8]">
              Filter
            </span>
            {hasPhotoEdits && (
              <button
                type="button"
                onClick={() => onUpdate({ photoAdjust: { ...DEFAULT_PHOTO_ADJUSTMENTS } }, false)}
                title="Reset all photo edits"
                className="text-[10.5px] font-medium text-[#2563EB] dark:text-[#60A5FA] hover:underline inline-flex items-center gap-0.5 cursor-pointer"
              >
                <RotateCcw className="w-2.5 h-2.5" />
                <span>Reset</span>
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-1">
            {(Object.keys(PHOTO_FILTER_PRESETS) as PhotoFilterId[]).map((fid) => {
              const preset = PHOTO_FILTER_PRESETS[fid];
              const active = adj.filter === fid;
              return (
                <button
                  key={fid}
                  type="button"
                  onClick={() => patchAdj({ filter: fid }, false)}
                  className={`h-7 px-2 rounded-[7px] border text-[11px] font-medium flex items-center gap-1.5 cursor-pointer transition-colors ${
                    active
                      ? 'border-[#2563EB] bg-[#2563EB]/10 text-[#2563EB] dark:text-[#60A5FA]'
                      : 'border-black/[0.07] dark:border-white/[0.08] text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/15"
                    style={{ backgroundColor: preset.swatch }}
                  />
                  <span className="truncate">{preset.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Live Color & Light Grading Sliders (double-click any slider to reset) */}
        <div className="space-y-2 pt-2 border-t border-black/[0.06] dark:border-white/[0.07]">
          {(
            [
              {
                key: 'exposure',
                label: 'Light',
                min: -0.5,
                max: 0.5,
                step: 0.02,
                fmt: (v: number) => `${v >= 0 ? '+' : ''}${Math.round(v * 100)}`,
              },
              {
                key: 'contrast',
                label: 'Contrast',
                min: -0.5,
                max: 0.5,
                step: 0.02,
                fmt: (v: number) => `${v >= 0 ? '+' : ''}${Math.round(v * 100)}`,
              },
              {
                key: 'saturation',
                label: 'Color',
                min: -1,
                max: 1,
                step: 0.04,
                fmt: (v: number) => `${v >= 0 ? '+' : ''}${Math.round(v * 100)}`,
              },
              {
                key: 'warmth',
                label: 'Warmth',
                min: -0.5,
                max: 0.5,
                step: 0.02,
                fmt: (v: number) => `${v >= 0 ? '+' : ''}${Math.round(v * 100)}`,
              },
              {
                key: 'vignette',
                label: 'Vignette',
                min: 0,
                max: 1,
                step: 0.04,
                fmt: (v: number) => `${Math.round(v * 100)}%`,
              },
            ] as const
          ).map((item) => {
            const val = adj[item.key];
            return (
              <label key={item.key} className="block space-y-1">
                <div className="flex justify-between text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                  <span>{item.label}</span>
                  <span className="font-mono tabular-nums text-[#181B20] dark:text-[#ECEFF4]">
                    {item.fmt(val)}
                  </span>
                </div>
                <input
                  type="range"
                  min={item.min}
                  max={item.max}
                  step={item.step}
                  value={val}
                  onChange={(e) => patchAdj({ [item.key]: parseFloat(e.target.value) }, true)}
                  onDoubleClick={() => patchAdj({ [item.key]: 0 }, false)}
                  title={`${item.label} (double-click to reset)`}
                  className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
                />
              </label>
            );
          })}
        </div>
      </div>
    );
  }

  // TAB 2: FRAME (3D Frame Style, Frame/Trim Color, Finish, Depth, Border, Radius, Glaze, 3D Curve)
  const frameStyle = obj.photoFrame ?? 'card';
  return (
    <div className="space-y-3">
      {/* 10 3D Photo Frames & Device/Product Mockups */}
      <div className="space-y-1">
        <div className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8]">
          3D frame &amp; mockup
        </div>
        <div className="grid grid-cols-5 gap-0.5 p-0.5 rounded-[7px] bg-black/[0.04] dark:bg-white/[0.05]">
          {PHOTO_FRAME_OPTIONS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => onUpdate({ photoFrame: f.id }, false)}
              className={segCls(frameStyle === f.id)}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Frame & Trim Colors (shared DrawColorPicker) */}
      <div className="grid grid-cols-2 gap-1.5 pt-2 border-t border-black/[0.06] dark:border-white/[0.07]">
        <DrawColorPicker
          mode="fill"
          variant="field"
          value={obj.color}
          isDark={isDark}
          swatches={swatches}
          label="Frame"
          tooltip="Frame color"
          closeTriggerKey={obj.id}
          onChange={(hex, meta) => {
            if (hex && hex !== 'transparent') {
              onUpdate({ color: hex }, meta?.kind === 'custom');
            }
          }}
        />
        <DrawColorPicker
          mode="stroke"
          variant="field"
          value={obj.sideColor ?? obj.color}
          isDark={isDark}
          swatches={swatches}
          label="Trim"
          tooltip="Edge / Trim color"
          closeTriggerKey={obj.id}
          onChange={(hex, meta) => {
            if (hex && hex !== 'transparent') {
              onUpdate({ sideColor: hex }, meta?.kind === 'custom');
            }
          }}
        />
      </div>

      {/* Frame Finish Presets */}
      <div className="grid grid-cols-3 gap-0.5 p-0.5 rounded-[7px] bg-black/[0.04] dark:bg-white/[0.05]">
        {FRAME_FINISH_IDS.map((fid) => {
          const fp = FINISH_PRESETS[fid];
          return (
            <button
              key={fid}
              type="button"
              onClick={() =>
                onUpdate(
                  {
                    finish: fid,
                    metalness: fp.metalness,
                    roughness: fp.roughness,
                    clearcoat: fp.clearcoat,
                    iridescence: fp.iridescence,
                    emissiveIntensity: fp.emissiveIntensity,
                    brushed: Boolean(fp.brushed),
                  },
                  false
                )
              }
              className={segCls(obj.finish === fid)}
            >
              {fp.label}
            </button>
          );
        })}
      </div>

      {/* Geometry & Glaze Sliders */}
      <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-black/[0.06] dark:border-white/[0.07]">
        <label className="block space-y-1">
          <div className="flex justify-between text-[11px] text-[#64748B] dark:text-[#94A3B8]">
            <span>Depth</span>
            <span className="font-mono tabular-nums">{(obj.depth ?? 0.12).toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={0.04}
            max={0.45}
            step={0.01}
            value={obj.depth ?? 0.12}
            onChange={(e) => onUpdate({ depth: parseFloat(e.target.value) })}
            className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
          />
        </label>
        <label className="block space-y-1">
          <div className="flex justify-between text-[11px] text-[#64748B] dark:text-[#94A3B8]">
            <span>Border</span>
            <span className="font-mono tabular-nums">{(obj.photoBorder ?? 0.14).toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={0.04}
            max={0.38}
            step={0.01}
            value={obj.photoBorder ?? 0.14}
            onChange={(e) => onUpdate({ photoBorder: parseFloat(e.target.value) })}
            className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
          />
        </label>
        <label className="block space-y-1">
          <div className="flex justify-between text-[11px] text-[#64748B] dark:text-[#94A3B8]">
            <span>Radius</span>
            <span className="font-mono tabular-nums">{(obj.cornerRadius ?? 0.12).toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={0}
            max={0.36}
            step={0.01}
            value={obj.cornerRadius ?? 0.12}
            onChange={(e) => onUpdate({ cornerRadius: parseFloat(e.target.value) })}
            className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
          />
        </label>
        <label className="block space-y-1">
          <div className="flex justify-between text-[11px] text-[#64748B] dark:text-[#94A3B8]">
            <span>Glaze</span>
            <span className="font-mono tabular-nums">{Math.round((obj.photoGloss ?? 0.35) * 100)}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={obj.photoGloss ?? 0.35}
            onChange={(e) => onUpdate({ photoGloss: parseFloat(e.target.value) })}
            className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
          />
        </label>
        {!['circle', 'laptop', 'tablet', 'mug', 'poster'].includes(frameStyle) && (
          <label className="block space-y-1 col-span-2">
            <div className="flex justify-between text-[11px] text-[#64748B] dark:text-[#94A3B8]">
              <span>3D curve</span>
              <span className="font-mono tabular-nums">{(obj.curveArc ?? 0).toFixed(2)}</span>
            </div>
            <input
              type="range"
              min={-0.55}
              max={0.55}
              step={0.02}
              value={obj.curveArc ?? 0}
              onChange={(e) => onUpdate({ curveArc: parseFloat(e.target.value) })}
              onDoubleClick={() => onUpdate({ curveArc: 0 }, false)}
              title="3D cinema curve (double-click to flatten)"
              className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
            />
          </label>
        )}
      </div>

      {/* Reset Frame */}
      <button
        type="button"
        onClick={() =>
          onUpdate(
            {
              photoFrame: 'card',
              photoBorder: 0.14,
              depth: 0.12,
              cornerRadius: 0.12,
              curveArc: 0,
              photoGloss: 0.35,
            },
            false
          )
        }
        className="w-full h-7 rounded-[7px] border border-black/[0.08] dark:border-white/[0.1] hover:bg-black/[0.04] dark:hover:bg-white/[0.05] text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8] inline-flex items-center justify-center gap-1 cursor-pointer transition-colors"
      >
        <RefreshCw className="w-3 h-3" />
        <span>Reset frame</span>
      </button>
    </div>
  );
};
