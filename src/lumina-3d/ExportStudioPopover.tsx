import React from 'react';
import { Box, Check, Clipboard, Download, Film, Video } from 'lucide-react';
import type { ExportFormatId, ExportResolutionId } from './sceneTypes';

const RESOLUTION_OPTIONS: { id: ExportResolutionId; label: string; hint: string }[] = [
  { id: 'hd', label: 'HD', hint: '1920 × 1080' },
  { id: '2k', label: '2K', hint: '2560 × 1440' },
  { id: '4k', label: '4K', hint: '3840 × 2160' },
  { id: '4k-square', label: '4K 1:1', hint: '4096 × 4096' },
  { id: '4k-portrait', label: '4K 9:16', hint: '2160 × 3840' },
  { id: 'viewport-3x', label: 'View 3×', hint: 'Match screen 3×' },
];

const SOCIAL_SIZE_OPTIONS: { id: ExportResolutionId; label: string; hint: string }[] = [
  { id: 'social-avatar', label: '1:1 Avatar', hint: '1080 × 1080 · Profile / Square' },
  { id: 'social-banner', label: '16:9 Banner', hint: '2560 × 1440 · YouTube / Cover' },
  { id: 'social-reel', label: '9:16 Reel', hint: '1080 × 1920 · Story / Shorts' },
  { id: 'social-post', label: '4:5 Post', hint: '1440 × 1800 · Portrait Feed' },
  { id: 'app-icon', label: 'App Icon', hint: '1024 × 1024 · Rounded iOS/macOS Icon' },
];

const FORMAT_OPTIONS: { id: ExportFormatId; label: string; note: string }[] = [
  { id: 'png', label: 'PNG', note: 'Lossless' },
  { id: 'jpeg', label: 'JPG', note: '98% quality' },
  { id: 'webp', label: 'WebP', note: '98% compact' },
];

export interface ExportStudioPopoverProps {
  resolution: ExportResolutionId;
  format: ExportFormatId;
  transparent: boolean;
  trimAlpha: boolean;
  showFrameGuide?: boolean;
  pixelDimensions: { width: number; height: number };
  exportBusy: string | null;
  videoProgress?: number;
  copiedOk: boolean;
  motionMode?: 'turntable' | 'motion';
  hasSceneMotion?: boolean;
  onChangeMotionMode?: (mode: 'turntable' | 'motion') => void;
  onChangeResolution: (res: ExportResolutionId) => void;
  onChangeFormat: (fmt: ExportFormatId) => void;
  onChangeTransparent: (transparent: boolean) => void;
  onChangeTrimAlpha: (trim: boolean) => void;
  onToggleFrameGuide?: (show: boolean) => void;
  onSaveImage: () => void;
  onCopyImage: () => void;
  onExportVideo: () => void;
  onExportGif: () => void;
  onExportGlb: () => void;
}

export const ExportStudioPopover: React.FC<ExportStudioPopoverProps> = ({
  resolution,
  format,
  transparent,
  trimAlpha,
  showFrameGuide = false,
  pixelDimensions,
  exportBusy,
  videoProgress = 0,
  copiedOk,
  motionMode = 'turntable',
  hasSceneMotion = false,
  onChangeMotionMode,
  onChangeResolution,
  onChangeFormat,
  onChangeTransparent,
  onChangeTrimAlpha,
  onToggleFrameGuide,
  onSaveImage,
  onCopyImage,
  onExportVideo,
  onExportGif,
  onExportGlb,
}) => {
  const canAlpha = format !== 'jpeg';
  const effectiveAlpha = canAlpha && transparent;
  const formatMeta = FORMAT_OPTIONS.find((f) => f.id === format)?.note ?? 'Lossless';
  const megapixels = ((pixelDimensions.width * pixelDimensions.height) / 1_000_000).toFixed(1);

  const segCls = (active: boolean) =>
    `h-6 px-1.5 rounded-[6px] text-[10.5px] font-medium whitespace-nowrap transition-colors inline-flex items-center justify-center cursor-pointer ${
      active
        ? 'bg-[#2563EB] text-white dark:bg-[#3B82F6] shadow-2xs'
        : 'text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.06] dark:hover:bg-white/[0.08]'
    }`;

  return (
    <div className="p-2 space-y-2.5 max-h-[calc(100vh-84px)] overflow-y-auto island-scroll">
      {/* Header + clean unboxed pixel readout */}
      <div className="flex items-baseline justify-between gap-2 px-0.5">
        <span className="text-xs font-semibold text-[#181B20] dark:text-[#ECEFF4]">
          Export Studio
        </span>
        <span className="text-[11px] font-mono tabular-nums text-[#2563EB] dark:text-[#60A5FA]">
          {pixelDimensions.width} × {pixelDimensions.height} px
        </span>
      </div>

      {/* Resolution Presets */}
      <div className="grid grid-cols-3 gap-0.5 p-0.5 rounded-[8px] bg-black/[0.045] dark:bg-white/[0.06]">
        {RESOLUTION_OPTIONS.map((opt) => (
          <button
            key={opt.id}
            type="button"
            title={opt.hint}
            onClick={() => onChangeResolution(opt.id)}
            className={segCls(resolution === opt.id)}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {/* 1-Click Social & App Icon Sizes + Live Crop Frame Guide */}
      <div className="space-y-1">
        <div className="flex items-center justify-between px-0.5">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
            Social &amp; Icon Sizes
          </span>
          {onToggleFrameGuide && (
            <button
              type="button"
              onClick={() => onToggleFrameGuide(!showFrameGuide)}
              title="Overlay live export crop frame on the 3D viewport"
              className={`text-[10px] font-medium cursor-pointer transition-colors ${
                showFrameGuide
                  ? 'text-[#2563EB] dark:text-[#60A5FA]'
                  : 'text-[#64748B] hover:text-[#181B20] dark:hover:text-[#ECEFF4]'
              }`}
            >
              {showFrameGuide ? 'Frame Guide ON' : 'Frame Guide'}
            </button>
          )}
        </div>
        <div className="grid grid-cols-3 gap-0.5 p-0.5 rounded-[8px] bg-black/[0.045] dark:bg-white/[0.06]">
          {SOCIAL_SIZE_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              title={opt.hint}
              onClick={() => {
                onChangeResolution(opt.id);
                onToggleFrameGuide?.(true);
              }}
              className={segCls(resolution === opt.id)}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Background Mode: Stage BG vs Transparent (No Background) */}
      <div className="grid grid-cols-2 gap-0.5 p-0.5 rounded-[8px] bg-black/[0.045] dark:bg-white/[0.06]">
        <button
          type="button"
          onClick={() => onChangeTransparent(false)}
          title="Include current studio backdrop and floor"
          className={segCls(!effectiveAlpha)}
        >
          Stage BG
        </button>
        <button
          type="button"
          onClick={() => {
            if (format === 'jpeg') onChangeFormat('png');
            onChangeTransparent(true);
          }}
          title="Export clean transparent image with zero background or stage floor"
          className={`${segCls(effectiveAlpha)} gap-1.5`}
        >
          <span
            aria-hidden="true"
            className="w-2.5 h-2.5 rounded-[3px] shrink-0 border border-black/20 dark:border-white/25"
            style={{
              background:
                'repeating-conic-gradient(#94A3B8 0% 25%, #FFFFFF 0% 50%) 50% / 5px 5px',
            }}
          />
          <span>No Background</span>
        </button>
      </div>

      {/* Format + Optional Tight Crop (for Transparent exports) */}
      <div className="flex items-center gap-1.5">
        <div className="flex-1 grid grid-cols-3 gap-0.5 p-0.5 rounded-[8px] bg-black/[0.045] dark:bg-white/[0.06]">
          {FORMAT_OPTIONS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => {
                onChangeFormat(f.id);
                if (f.id === 'jpeg' && transparent) onChangeTransparent(false);
              }}
              className={segCls(format === f.id)}
            >
              {f.label}
            </button>
          ))}
        </div>

        {effectiveAlpha && (
          <button
            type="button"
            onClick={() => onChangeTrimAlpha(!trimAlpha)}
            title={
              trimAlpha
                ? 'Tight Crop ON — trims empty transparent padding around the 3D subject'
                : 'Tight Crop OFF — keeps exact full-frame transparent dimensions'
            }
            className={`h-7 px-2 rounded-[8px] border text-[10.5px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
              trimAlpha
                ? 'border-[#2563EB]/60 bg-[#2563EB]/12 text-[#2563EB] dark:text-[#60A5FA]'
                : 'border-black/[0.08] dark:border-white/[0.1] text-[#64748B] dark:text-[#94A3B8] hover:bg-black/[0.04] dark:hover:bg-white/[0.05]'
            }`}
          >
            Trim
          </button>
        )}
      </div>

      {/* Quiet output spec line */}
      <div className="px-0.5 text-[10.5px] text-[#64748B] dark:text-[#94A3B8] flex items-center gap-1.5 tabular-nums">
        <span>{formatMeta}</span>
        <span aria-hidden="true">·</span>
        <span>{megapixels} MP</span>
        {effectiveAlpha && (
          <>
            <span aria-hidden="true">·</span>
            <span className="text-[#2563EB] dark:text-[#60A5FA]">
              {trimAlpha ? 'Transparent cutout' : 'Full transparent'}
            </span>
          </>
        )}
      </div>

      {/* Primary Save CTA */}
      <button
        type="button"
        disabled={exportBusy !== null}
        onClick={onSaveImage}
        className="w-full h-8 px-3 rounded-[9px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-all active:scale-[0.98] disabled:opacity-50"
      >
        <Download className="w-3.5 h-3.5" />
        <span>
          {exportBusy === 'image'
            ? 'Rendering…'
            : effectiveAlpha
              ? `Save Transparent ${format.toUpperCase()}`
              : `Save ${format.toUpperCase()}`}
        </span>
      </button>

      {/* Motion Loop Mode (when scene objects have motion) */}
      {hasSceneMotion && onChangeMotionMode && (
        <div className="grid grid-cols-2 gap-0.5 p-0.5 rounded-[8px] bg-black/[0.045] dark:bg-white/[0.06]">
          <button
            type="button"
            onClick={() => onChangeMotionMode('turntable')}
            className={segCls(motionMode === 'turntable')}
          >
            360° Turntable
          </button>
          <button
            type="button"
            onClick={() => onChangeMotionMode('motion')}
            className={segCls(motionMode === 'motion')}
          >
            Object Motion
          </button>
        </div>
      )}

      {/* Secondary Pro Export Row: Copy, Video, GIF, 3D GLB */}
      <div className="grid grid-cols-4 gap-1 pt-2 border-t border-black/[0.06] dark:border-white/[0.07]">
        <button
          type="button"
          disabled={exportBusy !== null}
          onClick={onCopyImage}
          title="Copy high-res PNG to clipboard"
          className="h-7 px-1 rounded-[7px] border border-black/[0.08] dark:border-white/[0.1] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-[10px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50 whitespace-nowrap"
        >
          {copiedOk ? (
            <Check className="w-3 h-3 text-emerald-500" />
          ) : (
            <Clipboard className="w-3 h-3 text-[#64748B]" />
          )}
          <span>{copiedOk ? 'Copied' : 'Copy'}</span>
        </button>
        <button
          type="button"
          disabled={exportBusy !== null}
          onClick={onExportVideo}
          title="Record 60fps looping showcase video (.webm)"
          className="h-7 px-1 rounded-[7px] border border-black/[0.08] dark:border-white/[0.1] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-[10px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50 whitespace-nowrap"
        >
          <Video className="w-3 h-3 text-[#2563EB] dark:text-[#60A5FA]" />
          <span className="tabular-nums">
            {exportBusy === 'video' ? `${videoProgress}%` : 'Video'}
          </span>
        </button>
        <button
          type="button"
          disabled={exportBusy !== null}
          onClick={onExportGif}
          title="Export infinite-loop animated GIF (.gif)"
          className="h-7 px-1 rounded-[7px] border border-black/[0.08] dark:border-white/[0.1] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-[10px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50 whitespace-nowrap"
        >
          <Film className="w-3 h-3 text-violet-500" />
          <span className="tabular-nums">
            {exportBusy === 'gif' ? `${videoProgress}%` : 'GIF'}
          </span>
        </button>
        <button
          type="button"
          disabled={exportBusy !== null}
          onClick={onExportGlb}
          title="Export 3D scene as .GLB model"
          className="h-7 px-1 rounded-[7px] border border-black/[0.08] dark:border-white/[0.1] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-[10px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50 whitespace-nowrap"
        >
          <Box className="w-3 h-3 text-[#64748B]" />
          <span>.GLB</span>
        </button>
      </div>
    </div>
  );
};

