import React from 'react';
import { Box, Droplet, Upload } from 'lucide-react';
import { STUDIO3D_EMBLEMS, STUDIO3D_FONTS } from '../emblems3d';
import type { CustomFontAsset, SceneObject3D } from '../sceneTypes';
import {
  BADGE_SHAPE_OPTIONS,
  BLOB_QUICK_ICON_IDS,
  miniSegCls,
  SOLID_SHAPE_OPTIONS,
} from '../utils/workspaceHelpers';

export interface InspectorObjectControlsProps {
  selectedObj: SceneObject3D;
  selectedCount: number;
  customFonts: CustomFontAsset[];
  blobIconMode: 'convert' | 'mount';
  onSetBlobIconMode: (mode: 'convert' | 'mount') => void;
  onUpdateSelected: (patch: Partial<SceneObject3D>, coalesce?: boolean) => void;
  onTriggerFontUpload: () => void;
  onTriggerReplaceSvg: (targetId: string) => void;
  onTriggerReplaceModel?: (targetId: string) => void;
  onWrapIconInBlob: () => void;
  onTurnBlobIntoIcon: (emblemId: string, mode: 'convert' | 'mount') => void;
}

export const InspectorObjectControls: React.FC<InspectorObjectControlsProps> = ({
  selectedObj,
  selectedCount,
  customFonts,
  blobIconMode,
  onSetBlobIconMode,
  onUpdateSelected,
  onTriggerFontUpload,
  onTriggerReplaceSvg,
  onTriggerReplaceModel,
  onWrapIconInBlob,
  onTurnBlobIntoIcon,
}) => {
  if (selectedCount !== 1) return null;

  return (
    <>
      {/* Imported 3D Model (.GLB / .GLTF) Controls */}
      {selectedObj.kind === 'model' && (
        <div className="space-y-1.5 pb-2 border-b border-black/[0.06] dark:border-white/[0.07]">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8] inline-flex items-center gap-1">
              <Box className="w-3 h-3 text-[#2563EB] dark:text-[#60A5FA]" />
              <span>3D Model</span>
            </span>
            {onTriggerReplaceModel && (
              <button
                type="button"
                onClick={() => onTriggerReplaceModel(selectedObj.id)}
                className="h-5 px-1.5 rounded-[5px] bg-[#2563EB]/10 hover:bg-[#2563EB]/20 text-[#2563EB] dark:text-[#60A5FA] text-[10px] font-medium inline-flex items-center gap-1 cursor-pointer"
              >
                <Upload className="w-2.5 h-2.5" />
                <span>Replace .GLB</span>
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-0.5 p-0.5 rounded-[7px] bg-black/[0.04] dark:bg-white/[0.05]">
            <button
              type="button"
              onClick={() => onUpdateSelected({ modelOverrideMaterial: false }, false)}
              className={miniSegCls(!selectedObj.modelOverrideMaterial)}
            >
              Original PBR
            </button>
            <button
              type="button"
              onClick={() => onUpdateSelected({ modelOverrideMaterial: true }, false)}
              className={miniSegCls(Boolean(selectedObj.modelOverrideMaterial))}
            >
              Studio Finish
            </button>
          </div>
          {!selectedObj.modelOverrideMaterial && (
            <p className="text-[10px] text-[#64748B] dark:text-[#94A3B8]">
              Preserving native GLTF textures. Switch to Studio Finish to recolor or apply Marble/Carbon.
            </p>
          )}
        </div>
      )}
      {/* 3D Text content + 12 Fonts + Custom Fonts + Curve/Arch/Wave */}
      {selectedObj.kind === 'text' && (
        <div className="space-y-1.5 pb-2 border-b border-black/[0.06] dark:border-white/[0.07]">
          <div className="flex items-center gap-1">
            <textarea
              rows={2}
              value={selectedObj.text ?? ''}
              maxLength={60}
              onChange={(e) => {
                const val = e.target.value;
                const first = val.split('\n')[0]?.trim() || '3D';
                onUpdateSelected({ text: val, name: `Text "${first.slice(0, 18)}"` }, true);
              }}
              placeholder="Text…"
              className="flex-1 min-w-0 px-2 py-1 rounded-[7px] border border-black/[0.1] dark:border-white/[0.12] bg-black/[0.02] dark:bg-white/[0.04] text-xs font-medium text-[#181B20] dark:text-[#ECEFF4] outline-none focus:border-[#2563EB] resize-none select-text leading-snug"
            />
            <div className="flex flex-col gap-1 self-stretch">
              <button
                type="button"
                onClick={() => onUpdateSelected({ uppercase: !selectedObj.uppercase }, false)}
                title="ALL CAPS"
                className={`flex-1 px-1.5 rounded-[6px] text-[10px] font-semibold cursor-pointer transition-colors ${
                  selectedObj.uppercase
                    ? 'bg-[#2563EB] text-white'
                    : 'bg-black/[0.04] dark:bg-white/[0.06] text-[#64748B] hover:text-[#181B20] dark:hover:text-[#ECEFF4]'
                }`}
              >
                AA
              </button>
              <button
                type="button"
                onClick={() => onUpdateSelected({ textOutline: !selectedObj.textOutline }, false)}
                title="Hollow Neon Tube Outline"
                className={`flex-1 px-1.5 rounded-[6px] text-[9.5px] font-semibold cursor-pointer transition-colors ${
                  selectedObj.textOutline
                    ? 'bg-[#2563EB] text-white'
                    : 'bg-black/[0.04] dark:bg-white/[0.06] text-[#64748B] hover:text-[#181B20] dark:hover:text-[#ECEFF4]'
                }`}
              >
                Line
              </button>
            </div>
          </div>
          <div className="grid grid-cols-4 gap-0.5 p-0.5 rounded-[7px] bg-black/[0.04] dark:bg-white/[0.05]">
            {STUDIO3D_FONTS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() =>
                  onUpdateSelected({ fontId: f.id, customFontFamily: undefined }, false)
                }
                className={miniSegCls(!selectedObj.customFontFamily && selectedObj.fontId === f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-1 pt-0.5">
            <button
              type="button"
              onClick={onTriggerFontUpload}
              title="Upload local .ttf, .otf, .woff, or .woff2 font"
              className="h-[22px] px-1.5 rounded-[5px] bg-[#2563EB]/10 hover:bg-[#2563EB]/20 text-[#2563EB] dark:text-[#60A5FA] text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <Upload className="w-2.5 h-2.5" />
              <span>+ Font</span>
            </button>
            {customFonts.map((cf) => {
              const activeCustom = selectedObj.customFontFamily === cf.family;
              return (
                <button
                  key={cf.family}
                  type="button"
                  onClick={() => onUpdateSelected({ customFontFamily: cf.family }, false)}
                  title={`Use custom font "${cf.name}"`}
                  className={`h-[22px] px-1.5 rounded-[5px] text-[10px] font-medium max-w-[96px] truncate cursor-pointer transition-colors ${
                    activeCustom
                      ? 'bg-[#2563EB] text-white'
                      : 'bg-black/[0.05] dark:bg-white/[0.07] text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.09] dark:hover:bg-white/[0.12]'
                  }`}
                >
                  {cf.name}
                </button>
              );
            })}
          </div>
          <div className="grid grid-cols-3 gap-1.5 pt-0.5">
            <label className="block space-y-0.5">
              <div className="flex justify-between text-[9.5px] text-[#64748B]">
                <span>Curve</span>
                <span className="font-mono tabular-nums">
                  {(selectedObj.curveArc ?? 0).toFixed(2)}
                </span>
              </div>
              <input
                type="range"
                min={-0.55}
                max={0.55}
                step={0.02}
                value={selectedObj.curveArc ?? 0}
                onChange={(e) => onUpdateSelected({ curveArc: parseFloat(e.target.value) })}
                onDoubleClick={() => onUpdateSelected({ curveArc: 0 }, false)}
                title="Curved 3D arc (double-click to flatten)"
                className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
              />
            </label>
            <label className="block space-y-0.5">
              <div className="flex justify-between text-[9.5px] text-[#64748B]">
                <span>Arch</span>
                <span className="font-mono tabular-nums">
                  {(selectedObj.verticalArch ?? 0).toFixed(2)}
                </span>
              </div>
              <input
                type="range"
                min={-0.35}
                max={0.35}
                step={0.02}
                value={selectedObj.verticalArch ?? 0}
                onChange={(e) => onUpdateSelected({ verticalArch: parseFloat(e.target.value) })}
                onDoubleClick={() => onUpdateSelected({ verticalArch: 0 }, false)}
                title="Vertical bridge arch (double-click to flatten)"
                className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
              />
            </label>
            <label className="block space-y-0.5">
              <div className="flex justify-between text-[9.5px] text-[#64748B]">
                <span>Wave</span>
                <span className="font-mono tabular-nums">
                  {(selectedObj.textWave ?? 0).toFixed(2)}
                </span>
              </div>
              <input
                type="range"
                min={-1}
                max={1}
                step={0.05}
                value={selectedObj.textWave ?? 0}
                onChange={(e) => onUpdateSelected({ textWave: parseFloat(e.target.value) })}
                onDoubleClick={() => onUpdateSelected({ textWave: 0 }, false)}
                title="Sinusoidal wave bend (double-click to flatten)"
                className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
              />
            </label>
          </div>
        </div>
      )}

      {/* Emblems Swapper + Blob Backing + Replace .SVG */}
      {(selectedObj.kind === 'emblem' || selectedObj.kind === 'svg') && (
        <div className="space-y-1.5 pb-2 border-b border-black/[0.06] dark:border-white/[0.07]">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
              Icon
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={onWrapIconInBlob}
                title="Place a sculpted 3D Organic Blob behind this icon"
                className="h-5 px-1.5 rounded-[5px] bg-black/[0.05] dark:bg-white/[0.07] hover:bg-[#2563EB]/15 hover:text-[#2563EB] text-[10px] font-medium inline-flex items-center gap-0.5 cursor-pointer"
              >
                <Droplet className="w-2.5 h-2.5" />
                <span>+ Blob</span>
              </button>
              <button
                type="button"
                onClick={() => onTriggerReplaceSvg(selectedObj.id)}
                className="h-5 px-1.5 rounded-[5px] bg-[#2563EB]/10 hover:bg-[#2563EB]/20 text-[#2563EB] dark:text-[#60A5FA] text-[10px] font-medium inline-flex items-center gap-1 cursor-pointer"
              >
                <Upload className="w-2.5 h-2.5" />
                <span>.SVG</span>
              </button>
            </div>
          </div>
          <div className="grid grid-cols-6 gap-1 max-h-[126px] overflow-y-auto island-scroll pr-0.5">
            {STUDIO3D_EMBLEMS.map((em) => (
              <button
                key={em.id}
                type="button"
                onClick={() =>
                  onUpdateSelected(
                    { kind: 'emblem', emblemId: em.id, customSvg: undefined, name: em.label },
                    false
                  )
                }
                title={em.defaultLight ? `${em.label} (Light ready)` : em.label}
                className={`h-7 rounded-[6px] border flex items-center justify-center cursor-pointer transition-colors ${
                  selectedObj.kind === 'emblem' && selectedObj.emblemId === em.id
                    ? 'border-[#2563EB] bg-[#2563EB]/12 text-[#2563EB]'
                    : 'border-black/[0.07] dark:border-white/[0.08] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                }`}
              >
                <span
                  className="w-3.5 h-3.5 block [&>svg]:w-full [&>svg]:h-full [&>svg]:fill-current"
                  dangerouslySetInnerHTML={{ __html: em.svg }}
                />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Shape / Badge Swapper */}
      {selectedObj.kind === 'shape' && (
        <div className="space-y-1.5 pb-2 border-b border-black/[0.06] dark:border-white/[0.07]">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
              {selectedObj.shape?.startsWith('plate-') ? 'Badge' : 'Solid'}
            </span>
            <button
              type="button"
              onClick={() =>
                onUpdateSelected(
                  { shape: selectedObj.shape?.startsWith('plate-') ? 'box' : 'plate-hex' },
                  false
                )
              }
              className="text-[10px] font-medium text-[#2563EB] dark:text-[#60A5FA] hover:underline cursor-pointer"
            >
              {selectedObj.shape?.startsWith('plate-') ? 'Solids →' : 'Badges →'}
            </button>
          </div>
          <div className="grid grid-cols-3 gap-0.5 p-0.5 rounded-[7px] bg-black/[0.04] dark:bg-white/[0.05]">
            {(selectedObj.shape?.startsWith('plate-')
              ? BADGE_SHAPE_OPTIONS
              : SOLID_SHAPE_OPTIONS
            ).map((sh) => (
              <button
                key={sh.id}
                type="button"
                onClick={() =>
                  onUpdateSelected(
                    {
                      shape: sh.id,
                      ...(sh.id === 'blob'
                        ? {
                            blobMorph: selectedObj.blobMorph ?? 0.28,
                            blobSeed: selectedObj.blobSeed ?? 12,
                          }
                        : {}),
                    },
                    false
                  )
                }
                className={miniSegCls(selectedObj.shape === sh.id)}
              >
                {sh.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Blob -> Icon */}
      {(selectedObj.shape === 'blob' ||
        (selectedObj.kind === 'emblem' && selectedObj.emblemId === 'blob')) && (
        <div className="space-y-1.5 pb-2 border-b border-black/[0.06] dark:border-white/[0.07]">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
              Blob → Icon
            </span>
            <div className="grid grid-cols-2 gap-0.5 p-0.5 rounded-[6px] bg-black/[0.04] dark:bg-white/[0.05]">
              <button
                type="button"
                onClick={() => onSetBlobIconMode('convert')}
                className={`h-4 px-1.5 rounded-[4px] text-[9.5px] font-medium cursor-pointer transition-colors ${
                  blobIconMode === 'convert'
                    ? 'bg-[#2563EB] text-white'
                    : 'text-[#64748B] dark:text-[#94A3B8]'
                }`}
              >
                Convert
              </button>
              <button
                type="button"
                onClick={() => onSetBlobIconMode('mount')}
                className={`h-4 px-1.5 rounded-[4px] text-[9.5px] font-medium cursor-pointer transition-colors ${
                  blobIconMode === 'mount'
                    ? 'bg-[#2563EB] text-white'
                    : 'text-[#64748B] dark:text-[#94A3B8]'
                }`}
              >
                + Mount
              </button>
            </div>
          </div>
          <div className="grid grid-cols-6 gap-1">
            {BLOB_QUICK_ICON_IDS.map((id) => {
              const em = STUDIO3D_EMBLEMS.find((e) => e.id === id);
              if (!em) return null;
              return (
                <button
                  key={em.id}
                  type="button"
                  onClick={() => onTurnBlobIntoIcon(em.id, blobIconMode)}
                  title={
                    blobIconMode === 'convert'
                      ? `Turn blob into ${em.label} icon`
                      : `Mount ${em.label} icon onto blob`
                  }
                  className="h-7 rounded-[6px] border border-black/[0.07] dark:border-white/[0.08] hover:border-[#2563EB] hover:bg-[#2563EB]/10 hover:text-[#2563EB] flex items-center justify-center cursor-pointer transition-colors"
                >
                  <span
                    className="w-3.5 h-3.5 block [&>svg]:w-full [&>svg]:h-full [&>svg]:fill-current"
                    dangerouslySetInnerHTML={{ __html: em.svg }}
                  />
                </button>
              );
            })}
          </div>
        </div>
      )}
    </>
  );
};
