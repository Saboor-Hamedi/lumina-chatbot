import React from 'react';
import {
  BookmarkPlus,
  ClipboardCopy,
  ClipboardPaste,
  ImagePlus,
  Lightbulb,
  Shuffle,
  SunMedium,
  X,
} from 'lucide-react';
import { DrawColorPicker } from '../../lumina-draw/components/DrawColorPicker';
import { FINISH_PRESETS, GRADIENT_PAIR_PRESETS } from '../emblems3d';
import type {
  CustomFontAsset,
  MaterialFinishId,
  SceneEnvConfig,
  SceneObject3D,
  Studio3DMaterialPreset,
  StudioLightKind,
  SurfaceTextureId,
} from '../sceneTypes';
import {
  type CopiedMaterialStyle,
  miniSegCls,
  MOTION_OPTIONS,
  STUDIO3D_SWATCHES,
  supportsDualEdge,
} from '../utils/workspaceHelpers';
import { InspectorObjectControls } from './InspectorObjectControls';

export interface InspectorStyleTabProps {
  selectedObj: SceneObject3D;
  selectedCount: number;
  primarySelectedId: string | null;
  customFonts: CustomFontAsset[];
  motionPlaying: boolean | undefined;
  isDark: boolean;
  blobIconMode: 'convert' | 'mount';
  copiedStyle: CopiedMaterialStyle | null;
  materialPresets: Studio3DMaterialPreset[];
  onSetBlobIconMode: (mode: 'convert' | 'mount') => void;
  onUpdateSelected: (patch: Partial<SceneObject3D>, coalesce?: boolean) => void;
  onUpdateEnv: (patch: Partial<SceneEnvConfig>) => void;
  onPreviewColor: (field: 'color' | 'sideColor', hex: string) => void;
  onTriggerFontUpload: () => void;
  onTriggerReplaceSvg: (targetId: string) => void;
  onTriggerReplaceModel?: (targetId: string) => void;
  onTriggerCustomTextureUpload?: () => void;
  onWrapIconInBlob: () => void;
  onTurnBlobIntoIcon: (emblemId: string, mode: 'convert' | 'mount') => void;
  onCopyStyle: () => void;
  onPasteStyle: () => void;
  onCycleColorHarmony: () => void;
  onToggleLight: () => void;
  onSaveMaterialPreset: (obj: SceneObject3D) => void;
  onApplyMaterialPreset: (preset: Studio3DMaterialPreset) => void;
  onDeleteMaterialPreset: (id: string) => void;
}

export const InspectorStyleTab: React.FC<InspectorStyleTabProps> = ({
  selectedObj,
  selectedCount,
  primarySelectedId,
  customFonts,
  motionPlaying,
  isDark,
  blobIconMode,
  copiedStyle,
  materialPresets,
  onSetBlobIconMode,
  onUpdateSelected,
  onUpdateEnv,
  onPreviewColor,
  onTriggerFontUpload,
  onTriggerReplaceSvg,
  onTriggerReplaceModel,
  onTriggerCustomTextureUpload,
  onWrapIconInBlob,
  onTurnBlobIntoIcon,
  onCopyStyle,
  onPasteStyle,
  onCycleColorHarmony,
  onToggleLight,
  onSaveMaterialPreset,
  onApplyMaterialPreset,
  onDeleteMaterialPreset,
}) => {
  if (selectedObj.kind === 'light') {
    const lightType: StudioLightKind = selectedObj.studioLightType ?? 'point';
    const isOn = selectedObj.lightOn !== false;
    return (
      <div className="space-y-2.5">
        <div className="space-y-1.5 pb-2 border-b border-black/[0.06] dark:border-white/[0.07]">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8] inline-flex items-center gap-1">
              <SunMedium className="w-3 h-3 text-amber-500" />
              <span>Studio Light</span>
            </span>
            <button
              type="button"
              onClick={() => onUpdateSelected({ lightOn: !isOn }, false)}
              className={miniSegCls(isOn)}
            >
              {isOn ? 'ON' : 'OFF'}
            </button>
          </div>
          <div className="grid grid-cols-3 gap-0.5 p-0.5 rounded-[7px] bg-black/[0.04] dark:bg-white/[0.05]">
            {(
              [
                { id: 'point', label: 'Point' },
                { id: 'spot', label: 'Spot' },
                { id: 'area', label: 'Softbox' },
              ] as { id: StudioLightKind; label: string }[]
            ).map((lt) => (
              <button
                key={lt.id}
                type="button"
                onClick={() =>
                  onUpdateSelected(
                    {
                      studioLightType: lt.id,
                      name:
                        lt.id === 'spot'
                          ? 'Spot Light'
                          : lt.id === 'area'
                            ? 'Area Softbox'
                            : 'Point Light',
                    },
                    false
                  )
                }
                className={miniSegCls(lightType === lt.id)}
              >
                {lt.label}
              </button>
            ))}
          </div>
          <DrawColorPicker
            mode="fill"
            variant="field"
            value={selectedObj.color}
            isDark={isDark}
            swatches={STUDIO3D_SWATCHES}
            label="Light Color"
            tooltip="Studio light gel / tint color"
            closeTriggerKey={primarySelectedId ?? 'none'}
            onChange={(hex, meta) => {
              if (hex && hex !== 'transparent') {
                if (meta?.kind === 'custom') onPreviewColor('color', hex);
                onUpdateSelected({ color: hex }, meta?.kind === 'custom');
              }
            }}
          />
        </div>

        <div className="space-y-2 pb-2 border-b border-black/[0.06] dark:border-white/[0.07]">
          <label className="block space-y-0.5">
            <div className="flex justify-between text-[10px] text-[#64748B]">
              <span>Intensity</span>
              <span className="font-mono tabular-nums">
                {(selectedObj.lightIntensity ?? 4.5).toFixed(1)}
              </span>
            </div>
            <input
              type="range"
              min={0.4}
              max={12}
              step={0.2}
              value={selectedObj.lightIntensity ?? 4.5}
              onChange={(e) => onUpdateSelected({ lightIntensity: parseFloat(e.target.value) })}
              className="w-full h-1.5 accent-amber-500 cursor-pointer"
            />
          </label>
          <label className="block space-y-0.5">
            <div className="flex justify-between text-[10px] text-[#64748B]">
              <span>Range</span>
              <span className="font-mono tabular-nums">
                {Math.round(selectedObj.lightRadius ?? 16)}m
              </span>
            </div>
            <input
              type="range"
              min={4}
              max={30}
              step={1}
              value={selectedObj.lightRadius ?? 16}
              onChange={(e) => onUpdateSelected({ lightRadius: parseFloat(e.target.value) })}
              className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
            />
          </label>
          {lightType === 'spot' && (
            <>
              <label className="block space-y-0.5">
                <div className="flex justify-between text-[10px] text-[#64748B]">
                  <span>Cone Angle</span>
                  <span className="font-mono tabular-nums">
                    {Math.round(selectedObj.studioLightAngle ?? 36)}°
                  </span>
                </div>
                <input
                  type="range"
                  min={12}
                  max={80}
                  step={2}
                  value={selectedObj.studioLightAngle ?? 36}
                  onChange={(e) =>
                    onUpdateSelected({ studioLightAngle: parseFloat(e.target.value) })
                  }
                  className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
                />
              </label>
              <label className="block space-y-0.5">
                <div className="flex justify-between text-[10px] text-[#64748B]">
                  <span>Edge Softness</span>
                  <span className="font-mono tabular-nums">
                    {Math.round((selectedObj.studioLightPenumbra ?? 0.55) * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={selectedObj.studioLightPenumbra ?? 0.55}
                  onChange={(e) =>
                    onUpdateSelected({ studioLightPenumbra: parseFloat(e.target.value) })
                  }
                  className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
                />
              </label>
            </>
          )}
          <p className="text-[10px] text-[#64748B] dark:text-[#94A3B8] leading-snug">
            Drag to position or rotate on stage. Fixture icon hides automatically in exports.
          </p>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
              3D Motion
            </span>
            {selectedObj.motion && selectedObj.motion !== 'none' && (
              <span className="text-[10px] font-mono tabular-nums text-[#2563EB] dark:text-[#60A5FA]">
                {(selectedObj.motionSpeed ?? 1).toFixed(1)}×
              </span>
            )}
          </div>
          <div className="grid grid-cols-4 gap-0.5 p-0.5 rounded-[7px] bg-black/[0.04] dark:bg-white/[0.05]">
            {MOTION_OPTIONS.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  onUpdateSelected({ motion: m.id }, false);
                  if (m.id !== 'none' && motionPlaying === false) {
                    onUpdateEnv({ motionPlaying: true });
                  }
                }}
                className={miniSegCls((selectedObj.motion ?? 'none') === m.id)}
              >
                {m.label}
              </button>
            ))}
          </div>
          {selectedObj.motion && selectedObj.motion !== 'none' && (
            <input
              type="range"
              min={0.3}
              max={2.5}
              step={0.1}
              value={selectedObj.motionSpeed ?? 1}
              onChange={(e) => onUpdateSelected({ motionSpeed: parseFloat(e.target.value) })}
              title="Motion speed"
              className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
            />
          )}
        </div>
      </div>
    );
  }

  return (
  <div className="space-y-2">
    <InspectorObjectControls
      selectedObj={selectedObj}
      selectedCount={selectedCount}
      customFonts={customFonts}
      blobIconMode={blobIconMode}
      onSetBlobIconMode={onSetBlobIconMode}
      onUpdateSelected={onUpdateSelected}
      onTriggerFontUpload={onTriggerFontUpload}
      onTriggerReplaceSvg={onTriggerReplaceSvg}
      onTriggerReplaceModel={onTriggerReplaceModel}
      onWrapIconInBlob={onWrapIconInBlob}
      onTurnBlobIntoIcon={onTurnBlobIntoIcon}
    />

    {/* Colors + 2-Color Gradient + Smart Harmony */}
    <div className="space-y-1.5 pb-2 border-b border-black/[0.06] dark:border-white/[0.07]">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
          Color
        </span>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={onCopyStyle}
            title="Copy Style (Alt+C)"
            className="h-5 w-5 rounded hover:bg-black/[0.06] dark:hover:bg-white/[0.08] text-[#64748B] inline-flex items-center justify-center cursor-pointer"
          >
            <ClipboardCopy className="w-3 h-3" />
          </button>
          {copiedStyle && (
            <button
              type="button"
              onClick={onPasteStyle}
              title="Paste Style (Alt+V)"
              className="h-5 w-5 rounded hover:bg-[#2563EB]/15 text-[#2563EB] inline-flex items-center justify-center cursor-pointer"
            >
              <ClipboardPaste className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      <div className={`grid gap-1.5 ${supportsDualEdge(selectedObj) ? 'grid-cols-2' : 'grid-cols-1'}`}>
        <DrawColorPicker
          mode="fill"
          variant="field"
          value={selectedObj.color}
          isDark={isDark}
          swatches={STUDIO3D_SWATCHES}
          label="Face"
          tooltip="Face color"
          closeTriggerKey={primarySelectedId ?? 'none'}
          onChange={(hex, meta) => {
            if (hex && hex !== 'transparent') {
              if (meta?.kind === 'custom') onPreviewColor('color', hex);
              onUpdateSelected({ color: hex }, meta?.kind === 'custom');
            }
          }}
        />
        {supportsDualEdge(selectedObj) && (
          <DrawColorPicker
            mode="stroke"
            variant="field"
            value={selectedObj.sideColor ?? selectedObj.color}
            isDark={isDark}
            swatches={STUDIO3D_SWATCHES}
            label={selectedObj.shape?.startsWith('plate-') ? 'Rim' : 'Edge'}
            tooltip="Edge / Rim color"
            closeTriggerKey={primarySelectedId ?? 'none'}
            onChange={(hex, meta) => {
              if (hex && hex !== 'transparent') {
                if (meta?.kind === 'custom') onPreviewColor('sideColor', hex);
                onUpdateSelected({ sideColor: hex }, meta?.kind === 'custom');
              }
            }}
          />
        )}
      </div>

      <div className="space-y-1.5 pt-1">
        <div className="flex items-center justify-between gap-1">
          <span className="text-[10px] font-medium text-[#64748B] dark:text-[#94A3B8]">
            2-Color Gradient
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onCycleColorHarmony}
              title="Cycle curated Face + Edge + Finish color harmony"
              className="inline-flex items-center gap-1 text-[10px] font-medium text-[#2563EB] dark:text-[#60A5FA] hover:underline cursor-pointer"
            >
              <Shuffle className="w-2.5 h-2.5" />
              <span>Harmony</span>
            </button>
            {selectedObj.gradientColor ? (
              <button
                type="button"
                onClick={() => onUpdateSelected({ gradientColor: undefined }, false)}
                className="text-[10px] font-medium text-rose-500 hover:underline cursor-pointer"
              >
                Clear
              </button>
            ) : (
              <button
                type="button"
                onClick={() =>
                  onUpdateSelected({ gradientColor: '#38BDF8', gradientAngle: 45 }, false)
                }
                className="text-[10px] font-medium text-[#2563EB] dark:text-[#60A5FA] hover:underline cursor-pointer"
              >
                + Enable
              </button>
            )}
          </div>
        </div>
        <div className="grid grid-cols-8 gap-1">
          {GRADIENT_PAIR_PRESETS.map((gp) => (
            <button
              key={gp.label}
              type="button"
              title={`Gradient: ${gp.label}`}
              onClick={() =>
                onUpdateSelected(
                  { color: gp.from, gradientColor: gp.to, gradientAngle: gp.angle },
                  false
                )
              }
              className="h-4 rounded-[4px] border border-black/15 dark:border-white/15 cursor-pointer transition-transform hover:scale-110"
              style={{ background: `linear-gradient(135deg, ${gp.from}, ${gp.to})` }}
            />
          ))}
        </div>
        {selectedObj.gradientColor && (
          <div className="grid grid-cols-2 gap-1.5 items-center pt-0.5">
            <DrawColorPicker
              mode="fill"
              variant="field"
              value={selectedObj.gradientColor}
              isDark={isDark}
              swatches={STUDIO3D_SWATCHES}
              label="To"
              tooltip="Gradient second color"
              closeTriggerKey={primarySelectedId ?? 'none'}
              onChange={(hex, meta) => {
                if (hex && hex !== 'transparent') {
                  onUpdateSelected({ gradientColor: hex }, meta?.kind === 'custom');
                }
              }}
            />
            <label className="block space-y-0.5">
              <div className="flex justify-between text-[9.5px] text-[#64748B]">
                <span>Angle</span>
                <span className="font-mono tabular-nums">
                  {Math.round(selectedObj.gradientAngle ?? 45)}°
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={360}
                step={5}
                value={selectedObj.gradientAngle ?? 45}
                onChange={(e) => onUpdateSelected({ gradientAngle: parseFloat(e.target.value) })}
                className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
              />
            </label>
          </div>
        )}
      </div>
    </div>

    {/* Reusable Brand Material Presets (Persisted in local OS App-Data) */}
    <div className="space-y-1.5 pb-2 border-b border-black/[0.06] dark:border-white/[0.07]">
      <div className="flex items-center justify-between gap-1">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
          Brand Materials
        </span>
        <button
          type="button"
          onClick={() => onSaveMaterialPreset(selectedObj)}
          title="Save current material recipe to reuse across all 3D projects"
          className="h-5 px-1.5 rounded-[5px] bg-[#2563EB]/10 hover:bg-[#2563EB]/20 text-[#2563EB] dark:text-[#60A5FA] text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer"
        >
          <BookmarkPlus className="w-2.5 h-2.5" />
          <span>Save</span>
        </button>
      </div>
      {materialPresets.length === 0 ? (
        <p className="text-[10px] text-[#64748B] dark:text-[#94A3B8]">
          Save your custom color + finish recipes for 1-click reuse.
        </p>
      ) : (
        <div className="flex flex-wrap gap-1">
          {materialPresets.map((preset) => (
            <div
              key={preset.id}
              className="group/mp relative h-6 pl-1 pr-1.5 rounded-[6px] border border-black/[0.08] dark:border-white/[0.1] bg-black/[0.02] dark:bg-white/[0.03] hover:border-[#2563EB]/55 inline-flex items-center gap-1 max-w-[106px]"
            >
              <button
                type="button"
                onClick={() => onApplyMaterialPreset(preset)}
                title={`Apply "${preset.name}" (${preset.finish})`}
                className="inline-flex items-center gap-1 min-w-0 cursor-pointer"
              >
                <span
                  className="w-3.5 h-3.5 rounded-[4px] shrink-0 border border-black/20 dark:border-white/25"
                  style={{
                    background: preset.gradientColor
                      ? `linear-gradient(135deg, ${preset.color}, ${preset.gradientColor})`
                      : preset.color,
                  }}
                />
                <span className="text-[10px] font-medium truncate text-[#181B20] dark:text-[#ECEFF4]">
                  {preset.name}
                </span>
              </button>
              <button
                type="button"
                onClick={() => onDeleteMaterialPreset(preset.id)}
                title={`Delete "${preset.name}"`}
                className="opacity-0 group-hover/mp:opacity-100 text-[#94A3B8] hover:text-rose-500 cursor-pointer shrink-0 transition-opacity"
              >
                <X className="w-2.5 h-2.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>

    {/* 12 Material Finish Presets + PBR Sliders */}
    <div className="space-y-2">
      <div className="grid grid-cols-4 gap-0.5 p-0.5 rounded-[7px] bg-black/[0.04] dark:bg-white/[0.05]">
        {(Object.keys(FINISH_PRESETS) as MaterialFinishId[]).map((fid) => {
          const fp = FINISH_PRESETS[fid];
          return (
            <button
              key={fid}
              type="button"
              onClick={() =>
                onUpdateSelected(
                  {
                    finish: fid,
                    metalness: fp.metalness,
                    roughness: fp.roughness,
                    clearcoat: fp.clearcoat,
                    iridescence: fp.iridescence,
                    emissiveIntensity: fp.emissiveIntensity,
                    brushed: Boolean(fp.brushed),
                    ...(fp.defaultColor ? { color: fp.defaultColor } : {}),
                    ...(fp.defaultGradientColor ? { gradientColor: fp.defaultGradientColor } : {}),
                  },
                  false
                )
              }
              className={miniSegCls(selectedObj.finish === fid)}
            >
              {fp.label}
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-2 gap-2">
        <label className="block space-y-0.5">
          <div className="flex justify-between text-[10px] text-[#64748B]">
            <span>Metal</span>
            <span className="font-mono tabular-nums">{Math.round(selectedObj.metalness * 100)}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={selectedObj.metalness}
            onChange={(e) => onUpdateSelected({ metalness: parseFloat(e.target.value) })}
            className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
          />
        </label>
        <label className="block space-y-0.5">
          <div className="flex justify-between text-[10px] text-[#64748B]">
            <span>Rough</span>
            <span className="font-mono tabular-nums">{Math.round(selectedObj.roughness * 100)}%</span>
          </div>
          <input
            type="range"
            min={0.04}
            max={0.95}
            step={0.02}
            value={selectedObj.roughness}
            onChange={(e) => onUpdateSelected({ roughness: parseFloat(e.target.value) })}
            className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
          />
        </label>
        <label className="block space-y-0.5">
          <div className="flex justify-between text-[10px] text-[#64748B]">
            <span>Coat</span>
            <span className="font-mono tabular-nums">{Math.round(selectedObj.clearcoat * 100)}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={selectedObj.clearcoat}
            onChange={(e) => onUpdateSelected({ clearcoat: parseFloat(e.target.value) })}
            className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
          />
        </label>
        <label className="block space-y-0.5">
          <div className="flex justify-between text-[10px] text-[#64748B]">
            <span>Glow</span>
            <span className="font-mono tabular-nums">{selectedObj.emissiveIntensity.toFixed(1)}</span>
          </div>
          <input
            type="range"
            min={0}
            max={2}
            step={0.1}
            value={selectedObj.emissiveIntensity}
            onChange={(e) => onUpdateSelected({ emissiveIntensity: parseFloat(e.target.value) })}
            className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
          />
        </label>
        <label className="block space-y-0.5">
          <div className="flex justify-between text-[10px] text-[#64748B]">
            <span>Opacity</span>
            <span className="font-mono tabular-nums">
              {Math.round((selectedObj.opacity ?? 1) * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={0.1}
            max={1}
            step={0.05}
            value={selectedObj.opacity ?? 1}
            onChange={(e) => onUpdateSelected({ opacity: parseFloat(e.target.value) })}
            onDoubleClick={() => onUpdateSelected({ opacity: 1 }, false)}
            title="Surface opacity (double-click to reset to 100%)"
            className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
          />
        </label>
        <label className="block space-y-0.5">
          <div className="flex justify-between text-[10px] text-[#64748B]">
            <span>Iridesce</span>
            <span className="font-mono tabular-nums">
              {Math.round((selectedObj.iridescence ?? 0) * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={selectedObj.iridescence ?? 0}
            onChange={(e) => onUpdateSelected({ iridescence: parseFloat(e.target.value) })}
            onDoubleClick={() => onUpdateSelected({ iridescence: 0 }, false)}
            title="Holographic sheen / iridescence (double-click to reset)"
            className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
          />
        </label>
      </div>

      {/* Procedural Surface Texture & Custom Decal Map */}
      <div className="space-y-1.5 pt-1.5 border-t border-black/[0.06] dark:border-white/[0.07]">
        <div className="flex items-center justify-between gap-1">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
            Surface Texture
          </span>
          {onTriggerCustomTextureUpload && (
            <button
              type="button"
              onClick={onTriggerCustomTextureUpload}
              title="Upload custom image texture map onto this 3D surface"
              className="h-5 px-1.5 rounded-[5px] bg-[#2563EB]/10 hover:bg-[#2563EB]/20 text-[#2563EB] dark:text-[#60A5FA] text-[10px] font-medium inline-flex items-center gap-1 cursor-pointer"
            >
              <ImagePlus className="w-2.5 h-2.5" />
              <span>Image…</span>
            </button>
          )}
        </div>
        <div className="grid grid-cols-3 gap-0.5 p-0.5 rounded-[7px] bg-black/[0.04] dark:bg-white/[0.05]">
          {(
            [
              { id: 'none', label: 'Smooth' },
              { id: 'brushed', label: 'Brushed' },
              { id: 'marble', label: 'Marble' },
              { id: 'carbon', label: 'Carbon' },
              { id: 'wood', label: 'Wood' },
              { id: 'frosted', label: 'Frost' },
            ] as { id: SurfaceTextureId; label: string }[]
          ).map((tex) => {
            const curTex = selectedObj.surfaceTexture ?? (selectedObj.brushed ? 'brushed' : 'none');
            return (
              <button
                key={tex.id}
                type="button"
                onClick={() =>
                  onUpdateSelected(
                    {
                      surfaceTexture: tex.id,
                      brushed: tex.id === 'brushed',
                      ...(selectedObj.kind === 'model' ? { modelOverrideMaterial: true } : {}),
                    },
                    false
                  )
                }
                className={miniSegCls(curTex === tex.id)}
              >
                {tex.label}
              </button>
            );
          })}
        </div>
        {selectedObj.surfaceTexture === 'custom' && selectedObj.customTextureSrc && (
          <div className="flex items-center justify-between text-[10px] text-[#2563EB] dark:text-[#60A5FA] px-0.5">
            <span>Custom image texture active</span>
            <button
              type="button"
              onClick={() =>
                onUpdateSelected({ surfaceTexture: 'none', customTextureSrc: undefined }, false)
              }
              className="text-rose-500 hover:underline cursor-pointer"
            >
              Remove
            </button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={onToggleLight}
          className={`h-6 rounded-[6px] border text-[10.5px] font-medium inline-flex items-center justify-center gap-1 transition-colors cursor-pointer ${
            selectedObj.lightOn
              ? 'border-amber-400/70 bg-amber-400/18 text-amber-600 dark:text-amber-300'
              : 'border-black/[0.08] dark:border-white/[0.1] text-[#64748B] hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
          }`}
        >
          <Lightbulb className="w-3 h-3" />
          <span>Light · {selectedObj.lightOn ? 'ON' : 'OFF'}</span>
        </button>
        <button
          type="button"
          onClick={() => {
            const next = !(selectedObj.brushed || selectedObj.surfaceTexture === 'brushed');
            onUpdateSelected(
              { brushed: next, surfaceTexture: next ? 'brushed' : 'none' },
              false
            );
          }}
          className={`h-6 rounded-[6px] border text-[10.5px] font-medium transition-colors cursor-pointer ${
            selectedObj.brushed || selectedObj.surfaceTexture === 'brushed'
              ? 'border-[#2563EB]/50 bg-[#2563EB]/10 text-[#2563EB] dark:text-[#60A5FA]'
              : 'border-black/[0.08] dark:border-white/[0.1] text-[#64748B] hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
          }`}
        >
          Brushed · {selectedObj.brushed || selectedObj.surfaceTexture === 'brushed' ? 'ON' : 'OFF'}
        </button>
      </div>

      {selectedObj.lightOn && (
        <label className="block space-y-0.5 pt-1 border-t border-black/[0.06] dark:border-white/[0.07]">
          <div className="flex justify-between text-[10px] text-amber-600 dark:text-amber-300 font-medium">
            <span>Light Brightness</span>
            <span className="font-mono tabular-nums">
              {(selectedObj.lightIntensity ?? 3.4).toFixed(1)}
            </span>
          </div>
          <input
            type="range"
            min={0.6}
            max={7.5}
            step={0.2}
            value={selectedObj.lightIntensity ?? 3.4}
            onChange={(e) => onUpdateSelected({ lightIntensity: parseFloat(e.target.value) })}
            className="w-full h-1.5 accent-amber-500 cursor-pointer"
          />
        </label>
      )}

      {/* 3D Motion Animation */}
      <div className="space-y-1.5 pt-2 border-t border-black/[0.06] dark:border-white/[0.07]">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
            3D Motion
          </span>
          {selectedObj.motion && selectedObj.motion !== 'none' && (
            <span className="text-[10px] font-mono tabular-nums text-[#2563EB] dark:text-[#60A5FA]">
              {(selectedObj.motionSpeed ?? 1).toFixed(1)}×
            </span>
          )}
        </div>
        <div className="grid grid-cols-4 gap-0.5 p-0.5 rounded-[7px] bg-black/[0.04] dark:bg-white/[0.05]">
          {MOTION_OPTIONS.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => {
                onUpdateSelected({ motion: m.id }, false);
                if (m.id !== 'none' && motionPlaying === false) {
                  onUpdateEnv({ motionPlaying: true });
                }
              }}
              className={miniSegCls((selectedObj.motion ?? 'none') === m.id)}
            >
              {m.label}
            </button>
          ))}
        </div>
        {selectedObj.motion && selectedObj.motion !== 'none' && (
          <input
            type="range"
            min={0.3}
            max={2.5}
            step={0.1}
            value={selectedObj.motionSpeed ?? 1}
            onChange={(e) => onUpdateSelected({ motionSpeed: parseFloat(e.target.value) })}
            title="Motion speed"
            className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
          />
        )}
      </div>
    </div>
  </div>
  );
};
