import React from 'react';
import { Sun, X } from 'lucide-react';
import { DrawColorPicker } from '../../lumina-draw/components/DrawColorPicker';
import type {
  EnvMapPresetId,
  SceneBackdropMode,
  SceneEnvConfig,
  SceneLightingMode,
  StageFloorStyle,
  ViewportShadingMode,
} from '../sceneTypes';
import { miniSegCls, STUDIO3D_SWATCHES } from '../utils/workspaceHelpers';

export interface InspectorSceneTabProps {
  env: SceneEnvConfig;
  isDark: boolean;
  onUpdateEnv: (patch: Partial<SceneEnvConfig>) => void;
  onSelectTransparentBackdrop: () => void;
  onClose: () => void;
}

export const InspectorSceneTab: React.FC<InspectorSceneTabProps> = ({
  env,
  isDark,
  onUpdateEnv,
  onSelectTransparentBackdrop,
  onClose,
}) => (
  <>
    <div className="flex items-center justify-between gap-1 pb-1.5 border-b border-black/[0.06] dark:border-white/[0.07]">
      <div className="flex items-center gap-1.5">
        <Sun className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
        <span className="text-[11.5px] font-semibold">Stage</span>
      </div>
      <button
        type="button"
        onClick={onClose}
        className="h-6 w-6 rounded-md hover:bg-black/[0.06] dark:hover:bg-white/[0.09] text-[#64748B] inline-flex items-center justify-center cursor-pointer"
      >
        <X className="w-3 h-3" />
      </button>
    </div>

    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
          Backdrop
        </span>
        <DrawColorPicker
          mode="fill"
          variant="dot"
          value={env.customBackdropColor ?? '#1E293B'}
          isDark={isDark}
          swatches={STUDIO3D_SWATCHES}
          label="Backdrop"
          tooltip="Custom studio backdrop color"
          onChange={(hex) => {
            if (hex && hex !== 'transparent') {
              onUpdateEnv({ backdrop: 'custom', customBackdropColor: hex });
            }
          }}
        />
      </div>
      <div className="grid grid-cols-2 gap-0.5 p-0.5 rounded-[7px] bg-black/[0.04] dark:bg-white/[0.05]">
        {(
          [
            { id: 'auto', label: 'Theme' },
            { id: 'light', label: 'Light' },
            { id: 'dark', label: 'Dark' },
            { id: 'transparent', label: 'Clear' },
          ] as { id: SceneBackdropMode; label: string }[]
        ).map((b) => (
          <button
            key={b.id}
            type="button"
            onClick={() => {
              onUpdateEnv({
                backdrop: b.id,
                ...(b.id === 'transparent' ? { showFloor: false } : {}),
              });
              if (b.id === 'transparent') onSelectTransparentBackdrop();
            }}
            className={miniSegCls(env.backdrop === b.id)}
          >
            {b.label}
          </button>
        ))}
      </div>
    </div>

    <div className="space-y-1.5">
      <div className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
        Light
      </div>
      <div className="grid grid-cols-2 gap-0.5 p-0.5 rounded-[7px] bg-black/[0.04] dark:bg-white/[0.05]">
        {(
          [
            { id: 'studio', label: 'Studio' },
            { id: 'product', label: 'Product' },
            { id: 'warm', label: 'Gold' },
            { id: 'cool', label: 'Cool' },
            { id: 'rim', label: 'Neon Rim' },
            { id: 'dramatic', label: 'Drama' },
            { id: 'sunset', label: 'Sunset' },
          ] as { id: SceneLightingMode; label: string }[]
        ).map((l) => (
          <button
            key={l.id}
            type="button"
            onClick={() => onUpdateEnv({ lighting: l.id })}
            className={miniSegCls(env.lighting === l.id)}
          >
            {l.label}
          </button>
        ))}
      </div>
      <label className="block space-y-0.5 pt-0.5">
        <div className="flex justify-between text-[10px] text-[#64748B]">
          <span>Exposure</span>
          <span className="font-mono tabular-nums">{Math.round((env.exposure ?? 1) * 100)}%</span>
        </div>
        <input
          type="range"
          min={0.6}
          max={1.55}
          step={0.05}
          value={env.exposure ?? 1}
          onChange={(e) => onUpdateEnv({ exposure: parseFloat(e.target.value) })}
          onDoubleClick={() => onUpdateEnv({ exposure: 1 })}
          title="Studio exposure (double-click to reset)"
          className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
        />
      </label>
      <label className="block space-y-0.5 pt-0.5">
        <div className="flex justify-between text-[10px] text-[#64748B]">
          <span>Light Angle</span>
          <span className="font-mono tabular-nums">{Math.round(env.lightAngle ?? 0)}°</span>
        </div>
        <input
          type="range"
          min={0}
          max={360}
          step={5}
          value={env.lightAngle ?? 0}
          onChange={(e) => onUpdateEnv({ lightAngle: parseFloat(e.target.value) })}
          onDoubleClick={() => onUpdateEnv({ lightAngle: 0 })}
          title="Orbit studio lights 360° (double-click to reset)"
          className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
        />
      </label>
      <label className="block space-y-0.5 pt-0.5">
        <div className="flex justify-between text-[10px] text-[#64748B]">
          <span>Shadow Softness</span>
          <span className="font-mono tabular-nums">
            {Math.round((env.shadowSoftness ?? 1) * 100)}%
          </span>
        </div>
        <input
          type="range"
          min={0.2}
          max={2}
          step={0.1}
          value={env.shadowSoftness ?? 1}
          onChange={(e) => onUpdateEnv({ shadowSoftness: parseFloat(e.target.value) })}
          onDoubleClick={() => onUpdateEnv({ shadowSoftness: 1 })}
          title="Adjust key-light shadow blur (double-click to reset)"
          className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
        />
      </label>
    </div>

    <div className="space-y-1.5 pt-1.5 border-t border-black/[0.06] dark:border-white/[0.07]">
      <div className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
        Reflection HDRI
      </div>
      <div className="grid grid-cols-5 gap-0.5 p-0.5 rounded-[7px] bg-black/[0.04] dark:bg-white/[0.05]">
        {(
          [
            { id: 'studio', label: 'Soft' },
            { id: 'sunset', label: 'Warm' },
            { id: 'cyber', label: 'Cyber' },
            { id: 'loft', label: 'Loft' },
            { id: 'chrome', label: 'Sharp' },
          ] as { id: EnvMapPresetId; label: string }[]
        ).map((hdri) => (
          <button
            key={hdri.id}
            type="button"
            onClick={() => onUpdateEnv({ envMapPreset: hdri.id })}
            className={miniSegCls((env.envMapPreset ?? 'studio') === hdri.id)}
          >
            {hdri.label}
          </button>
        ))}
      </div>
    </div>

    <div className="space-y-1.5 pt-1.5 border-t border-black/[0.06] dark:border-white/[0.07]">
      <div className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
        Stage Floor
      </div>
      <div className="grid grid-cols-4 gap-0.5 p-0.5 rounded-[7px] bg-black/[0.04] dark:bg-white/[0.05]">
        {(
          [
            { id: 'shadow', label: 'Soft' },
            { id: 'mirror', label: 'Mirror' },
            { id: 'podium', label: 'Podium' },
            { id: 'none', label: 'None' },
          ] as { id: StageFloorStyle; label: string }[]
        ).map((st) => {
          const activeStage = env.stageStyle ?? (env.showFloor ? 'shadow' : 'none');
          return (
            <button
              key={st.id}
              type="button"
              onClick={() => onUpdateEnv({ stageStyle: st.id, showFloor: st.id !== 'none' })}
              className={miniSegCls(activeStage === st.id)}
            >
              {st.label}
            </button>
          );
        })}
      </div>
      <label className="block space-y-0.5 pt-0.5">
        <div className="flex justify-between text-[10px] text-[#64748B]">
          <span>Floor Reflection</span>
          <span className="font-mono tabular-nums">
            {Math.round((env.floorReflection ?? 0.45) * 100)}%
          </span>
        </div>
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={env.floorReflection ?? 0.45}
          onChange={(e) => {
            const val = parseFloat(e.target.value);
            const curStage = env.stageStyle ?? (env.showFloor ? 'shadow' : 'none');
            onUpdateEnv({
              floorReflection: val,
              ...(curStage !== 'mirror' && curStage !== 'podium' && val > 0.05
                ? { stageStyle: 'mirror', showFloor: true }
                : {}),
            });
          }}
          onDoubleClick={() => onUpdateEnv({ floorReflection: 0.45 })}
          title="Tune studio floor reflectivity (double-click to reset)"
          className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
        />
      </label>
    </div>

    <div className="space-y-1.5 pt-1.5 border-t border-black/[0.06] dark:border-white/[0.07]">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
          HDR Bloom
        </span>
        <button
          type="button"
          onClick={() => onUpdateEnv({ bloomEnabled: !(env.bloomEnabled !== false) })}
          className={miniSegCls(env.bloomEnabled !== false)}
        >
          {env.bloomEnabled !== false ? 'On' : 'Off'}
        </button>
      </div>
      {env.bloomEnabled !== false && (
        <label className="block space-y-0.5">
          <div className="flex justify-between text-[10px] text-[#64748B]">
            <span>Glow Intensity</span>
            <span className="font-mono tabular-nums">
              {Math.round((env.bloomStrength ?? 0.32) * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={0.05}
            max={1.4}
            step={0.05}
            value={env.bloomStrength ?? 0.32}
            onChange={(e) => onUpdateEnv({ bloomStrength: parseFloat(e.target.value) })}
            onDoubleClick={() => onUpdateEnv({ bloomStrength: 0.32 })}
            title="Selective HDR glow strength on neon & emissive highlights (double-click to reset)"
            className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
          />
        </label>
      )}
    </div>

    <div className="space-y-1.5 pt-1.5 border-t border-black/[0.06] dark:border-white/[0.07]">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
          Atmosphere Fog
        </span>
        <div className="flex items-center gap-1.5">
          {env.fogEnabled && (
            <DrawColorPicker
              mode="fill"
              variant="dot"
              value={env.fogColor ?? (isDark ? '#1C202B' : '#F4F6FA')}
              isDark={isDark}
              swatches={STUDIO3D_SWATCHES}
              label="Fog"
              tooltip="Custom atmosphere fog color"
              onChange={(hex) => {
                if (hex && hex !== 'transparent') {
                  onUpdateEnv({ fogColor: hex });
                }
              }}
            />
          )}
          <button
            type="button"
            onClick={() => onUpdateEnv({ fogEnabled: !env.fogEnabled })}
            className={miniSegCls(Boolean(env.fogEnabled))}
          >
            {env.fogEnabled ? 'On' : 'Off'}
          </button>
        </div>
      </div>
      {env.fogEnabled && (
        <label className="block space-y-0.5">
          <div className="flex justify-between text-[10px] text-[#64748B]">
            <span>Depth Density</span>
            <span className="font-mono tabular-nums">
              {Math.round(((env.fogDensity ?? 0.045) / 0.16) * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={0.01}
            max={0.16}
            step={0.005}
            value={env.fogDensity ?? 0.045}
            onChange={(e) => onUpdateEnv({ fogDensity: parseFloat(e.target.value) })}
            onDoubleClick={() => onUpdateEnv({ fogDensity: 0.045, fogColor: undefined })}
            title="Exponential depth fog density (double-click to reset)"
            className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
          />
        </label>
      )}
    </div>

    <div className="space-y-1.5 pt-1.5 border-t border-black/[0.06] dark:border-white/[0.07]">
      <div className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
        Lens
      </div>
      <div className="grid grid-cols-2 gap-0.5 p-0.5 rounded-[7px] bg-black/[0.04] dark:bg-white/[0.05]">
        <button
          type="button"
          onClick={() => onUpdateEnv({ cameraMode: 'perspective' })}
          className={miniSegCls((env.cameraMode ?? 'perspective') === 'perspective')}
        >
          Perspective
        </button>
        <button
          type="button"
          onClick={() => onUpdateEnv({ cameraMode: 'orthographic' })}
          className={miniSegCls(env.cameraMode === 'orthographic')}
        >
          Orthographic
        </button>
      </div>
      {(env.cameraMode ?? 'perspective') === 'perspective' && (
        <div className="space-y-1 pt-0.5">
          <label className="block space-y-0.5">
            <div className="flex justify-between text-[10px] text-[#64748B]">
              <span>Field of View</span>
              <span className="font-mono tabular-nums">{Math.round(env.cameraFov ?? 38)}°</span>
            </div>
            <input
              type="range"
              min={20}
              max={75}
              step={1}
              value={env.cameraFov ?? 38}
              onChange={(e) => onUpdateEnv({ cameraFov: parseFloat(e.target.value) })}
              onDoubleClick={() => onUpdateEnv({ cameraFov: 38 })}
              title="Camera lens FOV (double-click to reset to 50mm / 38°)"
              className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
            />
          </label>
          <div className="grid grid-cols-4 gap-0.5 p-0.5 rounded-[7px] bg-black/[0.04] dark:bg-white/[0.05]">
            {(
              [
                { label: '24mm', fov: 62 },
                { label: '35mm', fov: 48 },
                { label: '50mm', fov: 38 },
                { label: '85mm', fov: 24 },
              ] as const
            ).map((lens) => (
              <button
                key={lens.label}
                type="button"
                onClick={() => onUpdateEnv({ cameraFov: lens.fov })}
                className={miniSegCls(Math.abs((env.cameraFov ?? 38) - lens.fov) <= 2)}
              >
                {lens.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>

    <div className="space-y-1.5 pt-1.5 border-t border-black/[0.06] dark:border-white/[0.07]">
      <div className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
        Viewport Shading
      </div>
      <div className="grid grid-cols-4 gap-0.5 p-0.5 rounded-[7px] bg-black/[0.04] dark:bg-white/[0.05]">
        {(
          [
            { id: 'rendered', label: 'Render' },
            { id: 'clay', label: 'Clay' },
            { id: 'wireframe', label: 'Wire' },
            { id: 'normals', label: 'Normal' },
          ] as { id: ViewportShadingMode; label: string }[]
        ).map((sh) => (
          <button
            key={sh.id}
            type="button"
            onClick={() => onUpdateEnv({ shadingMode: sh.id })}
            className={miniSegCls((env.shadingMode ?? 'rendered') === sh.id)}
          >
            {sh.label}
          </button>
        ))}
      </div>
    </div>

    <div className="grid grid-cols-3 gap-1 pt-1.5 border-t border-black/[0.06] dark:border-white/[0.07]">
      <button
        type="button"
        onClick={() => onUpdateEnv({ showGrid: !env.showGrid })}
        className={miniSegCls(env.showGrid)}
      >
        Grid
      </button>
      <button
        type="button"
        onClick={() => onUpdateEnv({ showWireframe: !env.showWireframe })}
        className={miniSegCls(env.showWireframe)}
      >
        Overlay
      </button>
      <button
        type="button"
        onClick={() => onUpdateEnv({ autoSpin: !env.autoSpin })}
        className={miniSegCls(env.autoSpin)}
      >
        Spin
      </button>
    </div>
  </>
);
