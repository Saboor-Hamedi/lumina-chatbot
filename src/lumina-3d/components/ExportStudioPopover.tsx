import React, { useEffect, useState } from 'react';
import { Box, Check, Clipboard, Crop, Download, Film, MessageSquare, Package, Video } from 'lucide-react';
import type { ExportFormatId, ExportMotionMode, ExportResolutionId } from '../sceneTypes';

const STUDIO_SIZE_OPTIONS: { id: ExportResolutionId; label: string; hint: string }[] = [
  { id: 'hd', label: '1080p', hint: '1920 × 1080 · Full HD' },
  { id: '2k', label: '2K', hint: '2560 × 1440 · QHD' },
  { id: '4k', label: '4K UHD', hint: '3840 × 2160 · Ultra HD' },
  { id: '4k-square', label: '4K 1:1', hint: '4096 × 4096 · Square' },
  { id: '4k-portrait', label: '4K 9:16', hint: '2160 × 3840 · Vertical' },
  { id: 'viewport-3x', label: 'View 3×', hint: 'Match canvas at 3× DPI' },
];

const SOCIAL_SIZE_OPTIONS: { id: ExportResolutionId; label: string; hint: string }[] = [
  { id: 'social-avatar', label: '1:1 Avatar', hint: '1080 × 1080 · Profile' },
  { id: 'social-banner', label: '16:9 Cover', hint: '2560 × 1440 · Banner' },
  { id: 'social-reel', label: '9:16 Reel', hint: '1080 × 1920 · Story / Shorts' },
  { id: 'social-post', label: '4:5 Post', hint: '1440 × 1800 · Portrait Feed' },
  { id: 'app-icon', label: 'App Icon', hint: '1024 × 1024 · Rounded Icon' },
];

const FORMAT_OPTIONS: { id: ExportFormatId; label: string; note: string }[] = [
  { id: 'png', label: 'PNG', note: 'Lossless' },
  { id: 'jpeg', label: 'JPG', note: '98% quality' },
  { id: 'webp', label: 'WebP', note: '98% compact' },
];

const isSocialRes = (res: ExportResolutionId) =>
  res.startsWith('social-') || res === 'app-icon';

export interface ExportStudioPopoverProps {
  resolution: ExportResolutionId;
  format: ExportFormatId;
  transparent: boolean;
  trimAlpha: boolean;
  showFrameGuide?: boolean;
  pixelDimensions: { width: number; height: number };
  exportBusy: string | null;
  videoProgress?: number;
  brandPackLabel?: string | null;
  bookmarkCount?: number;
  copiedOk: boolean;
  motionMode?: ExportMotionMode;
  hasSceneMotion?: boolean;
  onChangeMotionMode?: (mode: ExportMotionMode) => void;
  onChangeResolution: (res: ExportResolutionId) => void;
  onChangeFormat: (fmt: ExportFormatId) => void;
  onChangeTransparent: (transparent: boolean) => void;
  onChangeTrimAlpha: (trim: boolean) => void;
  onToggleFrameGuide?: (show: boolean) => void;
  onSaveImage: () => void;
  onCopyImage: () => void;
  onExportBrandPack?: () => void;
  onExportVideo: () => void;
  onExportGif: () => void;
  onExportGlb: () => void;
  onSendToChat?: () => void;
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
  brandPackLabel = null,
  bookmarkCount = 0,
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
  onExportBrandPack,
  onExportVideo,
  onExportGif,
  onExportGlb,
  onSendToChat,
}) => {
  const [sizeTab, setSizeTab] = useState<'studio' | 'social'>(() =>
    isSocialRes(resolution) ? 'social' : 'studio'
  );

  useEffect(() => {
    setSizeTab(isSocialRes(resolution) ? 'social' : 'studio');
  }, [resolution]);

  const canAlpha = format !== 'jpeg';
  const effectiveAlpha = canAlpha && transparent;
  const formatMeta = FORMAT_OPTIONS.find((f) => f.id === format)?.note ?? 'Lossless';
  const megapixels = ((pixelDimensions.width * pixelDimensions.height) / 1_000_000).toFixed(1);
  const activeSizes = sizeTab === 'social' ? SOCIAL_SIZE_OPTIONS : STUDIO_SIZE_OPTIONS;

  const segCls = (active: boolean) =>
    `h-6 px-1.5 rounded-[6px] text-[10.5px] font-medium whitespace-nowrap transition-colors inline-flex items-center justify-center cursor-pointer ${
      active
        ? 'bg-[#2563EB] text-white dark:bg-[#3B82F6] shadow-2xs'
        : 'text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.06] dark:hover:bg-white/[0.08]'
    }`;

  return (
    <div className="p-2.5 space-y-2.5">
      {/* Header + clean pixel readout */}
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[#181B20] dark:text-[#ECEFF4]">
          Export
        </span>
        <span className="text-[10.5px] font-mono tabular-nums text-[#64748B] dark:text-[#94A3B8]">
          {pixelDimensions.width} × {pixelDimensions.height} · {megapixels} MP
        </span>
      </div>

      {/* Size Section: Calm Studio / Social Tab Switcher + Frame Guide toggle */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-1.5">
          <div className="inline-grid grid-cols-2 gap-0.5 p-0.5 rounded-[7px] bg-black/[0.045] dark:bg-white/[0.06]">
            <button
              type="button"
              onClick={() => setSizeTab('studio')}
              className={`h-5 px-2 rounded-[5px] text-[10px] font-semibold cursor-pointer transition-colors ${
                sizeTab === 'studio'
                  ? 'bg-white dark:bg-[#232836] text-[#181B20] dark:text-[#ECEFF4] shadow-2xs'
                  : 'text-[#64748B] hover:text-[#181B20] dark:hover:text-[#ECEFF4]'
              }`}
            >
              Studio
            </button>
            <button
              type="button"
              onClick={() => setSizeTab('social')}
              className={`h-5 px-2 rounded-[5px] text-[10px] font-semibold cursor-pointer transition-colors ${
                sizeTab === 'social'
                  ? 'bg-white dark:bg-[#232836] text-[#181B20] dark:text-[#ECEFF4] shadow-2xs'
                  : 'text-[#64748B] hover:text-[#181B20] dark:hover:text-[#ECEFF4]'
              }`}
            >
              Social
            </button>
          </div>
          {onToggleFrameGuide && (
            <button
              type="button"
              onClick={() => onToggleFrameGuide(!showFrameGuide)}
              title="Preview live crop frame overlay on the 3D stage"
              className={`h-6 px-2 rounded-[6px] text-[10px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors ${
                showFrameGuide
                  ? 'bg-[#2563EB]/12 text-[#2563EB] dark:text-[#60A5FA]'
                  : 'text-[#64748B] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] hover:text-[#181B20] dark:hover:text-[#ECEFF4]'
              }`}
            >
              <Crop className="w-3 h-3" />
              <span>Frame</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-3 gap-0.5 p-0.5 rounded-[8px] bg-black/[0.045] dark:bg-white/[0.06]">
          {activeSizes.map((opt) => (
            <button
              key={opt.id}
              type="button"
              title={opt.hint}
              onClick={() => {
                onChangeResolution(opt.id);
                if (isSocialRes(opt.id)) onToggleFrameGuide?.(true);
              }}
              className={segCls(resolution === opt.id)}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Format & Transparency */}
      <div className="space-y-1.5 pt-1 border-t border-black/[0.055] dark:border-white/[0.07]">
        <div className="flex items-center gap-1.5">
          <div className="flex-1 grid grid-cols-3 gap-0.5 p-0.5 rounded-[8px] bg-black/[0.045] dark:bg-white/[0.06]">
            {FORMAT_OPTIONS.map((f) => (
              <button
                key={f.id}
                type="button"
                title={f.note}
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
          <button
            type="button"
            onClick={() => {
              if (!effectiveAlpha && format === 'jpeg') onChangeFormat('png');
              onChangeTransparent(!effectiveAlpha);
            }}
            title="Toggle transparent background (no stage backdrop or floor)"
            className={`h-7 px-2 rounded-[8px] border text-[10.5px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
              effectiveAlpha
                ? 'border-[#2563EB]/60 bg-[#2563EB]/12 text-[#2563EB] dark:text-[#60A5FA]'
                : 'border-black/[0.08] dark:border-white/[0.1] text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
            }`}
          >
            <span
              aria-hidden="true"
              className="w-2.5 h-2.5 rounded-[3px] shrink-0 border border-black/20 dark:border-white/25"
              style={{
                background:
                  'repeating-conic-gradient(#94A3B8 0% 25%, #FFFFFF 0% 50%) 50% / 5px 5px',
              }}
            />
            <span>No BG</span>
          </button>
        </div>

        <div className="flex items-center justify-between gap-2 px-0.5 text-[10px] text-[#64748B] dark:text-[#94A3B8]">
          <span>
            {formatMeta}
            {effectiveAlpha ? (trimAlpha ? ' · Tight cutout' : ' · Full alpha') : ' · Stage backdrop'}
          </span>
          {effectiveAlpha && (
            <button
              type="button"
              onClick={() => onChangeTrimAlpha(!trimAlpha)}
              title="Trim empty transparent edges around your 3D subject"
              className={`font-semibold cursor-pointer transition-colors ${
                trimAlpha
                  ? 'text-[#2563EB] dark:text-[#60A5FA]'
                  : 'text-[#64748B] hover:text-[#181B20] dark:hover:text-[#ECEFF4]'
              }`}
            >
              {trimAlpha ? 'Tight Crop ON' : 'Tight Crop OFF'}
            </button>
          )}
        </div>
      </div>

      {/* Primary Action Row: Save Image + Copy */}
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={exportBusy !== null}
          onClick={onSaveImage}
          className="flex-1 h-8 px-3 rounded-[9px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-all active:scale-[0.98] disabled:opacity-50"
        >
          <Download className="w-3.5 h-3.5" />
          <span>
            {exportBusy === 'image'
              ? 'Rendering…'
              : effectiveAlpha
                ? `Save Clear ${format.toUpperCase()}`
                : `Save ${format.toUpperCase()}`}
          </span>
        </button>
        <button
          type="button"
          disabled={exportBusy !== null}
          onClick={onCopyImage}
          title="Copy image to clipboard"
          className="h-8 px-2.5 rounded-[9px] border border-black/[0.09] dark:border-white/[0.11] hover:bg-black/[0.045] dark:hover:bg-white/[0.06] text-xs font-medium text-[#181B20] dark:text-[#ECEFF4] inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
        >
          {copiedOk ? (
            <Check className="w-3.5 h-3.5 text-emerald-500" />
          ) : (
            <Clipboard className="w-3.5 h-3.5 text-[#64748B]" />
          )}
          <span>{copiedOk ? 'Copied' : 'Copy'}</span>
        </button>
      </div>

      {/* 1-Click Brand Pack (.ZIP) — 4 angles + transparent cutout */}
      {onExportBrandPack && (
        <button
          type="button"
          disabled={exportBusy !== null}
          onClick={onExportBrandPack}
          title={
            bookmarkCount > 0
              ? `Render ${Math.min(3, bookmarkCount)} saved views + transparent cutout into one .zip`
              : 'Render Hero, Front, Iso + transparent cutout PNGs into one .zip'
          }
          className="w-full h-8 px-2.5 rounded-[9px] border border-indigo-500/25 bg-indigo-500/[0.07] hover:bg-indigo-500/[0.13] text-[#1E3A8A] dark:text-[#BFDBFE] text-[11px] font-semibold inline-flex items-center justify-between gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
        >
          <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
            <Package className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-400 shrink-0" />
            <span className="truncate">
              {exportBusy === 'brand-pack'
                ? brandPackLabel || `Packing ${videoProgress}%`
                : 'Brand Pack (4 Shots .ZIP)'}
            </span>
          </span>
          <span className="text-[10px] font-mono tabular-nums opacity-75 shrink-0">
            {exportBusy === 'brand-pack'
              ? `${videoProgress}%`
              : bookmarkCount > 0
                ? `${Math.min(3, bookmarkCount)}+Cut`
                : '4 PNG'}
          </span>
        </button>
      )}

      {/* Send Render + Scene Context to Lumina Chat */}
      {onSendToChat && (
        <button
          type="button"
          disabled={exportBusy !== null}
          onClick={onSendToChat}
          title="Attach this 3D render and scene breakdown directly into Lumina Chat"
          className="w-full h-8 px-2.5 rounded-[9px] border border-emerald-500/25 bg-emerald-500/[0.07] hover:bg-emerald-500/[0.13] text-emerald-800 dark:text-emerald-200 text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
        >
          <MessageSquare className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>Send Render to Chat</span>
        </button>
      )}

      {/* Motion & 3D Model Export Strip */}
      <div className="space-y-1.5 pt-2 border-t border-black/[0.055] dark:border-white/[0.07]">
        {onChangeMotionMode && (
          <div
            className={`grid gap-0.5 p-0.5 rounded-[7px] bg-black/[0.045] dark:bg-white/[0.06] ${
              hasSceneMotion ? 'grid-cols-3' : 'grid-cols-2'
            }`}
          >
            <button
              type="button"
              onClick={() => onChangeMotionMode('turntable')}
              className={segCls(motionMode === 'turntable')}
            >
              360° Spin
            </button>
            {hasSceneMotion && (
              <button
                type="button"
                onClick={() => onChangeMotionMode('motion')}
                className={segCls(motionMode === 'motion')}
              >
                Motion
              </button>
            )}
            <button
              type="button"
              disabled={bookmarkCount < 2}
              title={
                bookmarkCount >= 2
                  ? `Smooth camera reel across ${bookmarkCount} saved camera views`
                  : 'Save at least 2 camera views in the bottom dock to record a Camera Reel'
              }
              onClick={() => onChangeMotionMode('reel')}
              className={`${segCls(motionMode === 'reel')} disabled:opacity-45 disabled:cursor-not-allowed`}
            >
              Cam Reel{bookmarkCount >= 2 ? ` (${bookmarkCount})` : ''}
            </button>
          </div>
        )}
        <div className="grid grid-cols-3 gap-1">
          <button
            type="button"
            disabled={exportBusy !== null}
            onClick={onExportVideo}
            title="Record 60fps looping showcase video (.webm)"
            className="h-7 px-1.5 rounded-[7px] border border-black/[0.08] dark:border-white/[0.1] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-[10.5px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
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
            className="h-7 px-1.5 rounded-[7px] border border-black/[0.08] dark:border-white/[0.1] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-[10.5px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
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
            className="h-7 px-1.5 rounded-[7px] border border-black/[0.08] dark:border-white/[0.1] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-[10.5px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
          >
            <Box className="w-3 h-3 text-[#64748B]" />
            <span>.GLB</span>
          </button>
        </div>
      </div>
    </div>
  );
};
