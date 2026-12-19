import React from 'react';
import { Box, Check, Clipboard, Download } from 'lucide-react';
import type { ExportFormatId, ExportResolutionId } from './sceneTypes';

const RESOLUTION_OPTIONS: { id: ExportResolutionId; label: string; hint: string }[] = [
  { id: 'hd', label: 'HD', hint: '1920 × 1080' },
  { id: '2k', label: '2K', hint: '2560 × 1440' },
  { id: '4k', label: '4K', hint: '3840 × 2160' },
  { id: '4k-square', label: '4K 1:1', hint: '4096 × 4096' },
  { id: '4k-portrait', label: '4K 9:16', hint: '2160 × 3840' },
  { id: 'viewport-3x', label: 'View 3×', hint: 'Match screen 3×' },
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
  pixelDimensions: { width: number; height: number };
  exportBusy: string | null;
  copiedOk: boolean;
  onChangeResolution: (res: ExportResolutionId) => void;
  onChangeFormat: (fmt: ExportFormatId) => void;
  onChangeTransparent: (transparent: boolean) => void;
  onSaveImage: () => void;
  onCopyImage: () => void;
  onExportGlb: () => void;
}

export const ExportStudioPopover: React.FC<ExportStudioPopoverProps> = ({
  resolution,
  format,
  transparent,
  pixelDimensions,
  exportBusy,
  copiedOk,
  onChangeResolution,
  onChangeFormat,
  onChangeTransparent,
  onSaveImage,
  onCopyImage,
  onExportGlb,
}) => {
  const canAlpha = format !== 'jpeg';
  const formatMeta = FORMAT_OPTIONS.find((f) => f.id === format)?.note ?? 'Lossless';
  const megapixels = ((pixelDimensions.width * pixelDimensions.height) / 1_000_000).toFixed(1);

  const segCls = (active: boolean) =>
    `h-6 px-1.5 rounded-[6px] text-[10.5px] font-medium whitespace-nowrap transition-colors inline-flex items-center justify-center cursor-pointer ${
      active
        ? 'bg-[#2563EB] text-white dark:bg-[#3B82F6] shadow-2xs'
        : 'text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.06] dark:hover:bg-white/[0.08]'
    }`;

  return (
    <div className="p-2 space-y-2.5">
      {/* Header + clean unboxed pixel readout */}
      <div className="flex items-baseline justify-between gap-2 px-0.5">
        <span className="text-xs font-semibold text-[#181B20] dark:text-[#ECEFF4]">
          Save Image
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

      {/* Format + Transparent toggle */}
      <div className="flex items-center gap-1.5">
        <div className="flex-1 grid grid-cols-3 gap-0.5 p-0.5 rounded-[8px] bg-black/[0.045] dark:bg-white/[0.06]">
          {FORMAT_OPTIONS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => onChangeFormat(f.id)}
              className={segCls(format === f.id)}
            >
              {f.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          disabled={!canAlpha}
          onClick={() => onChangeTransparent(!transparent)}
          title={canAlpha ? 'Transparent background (auto-trimmed)' : 'JPG uses solid background'}
          className={`h-7 px-2 rounded-[8px] border text-[10.5px] font-medium whitespace-nowrap transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
            canAlpha && transparent
              ? 'border-[#2563EB]/60 bg-[#2563EB]/12 text-[#2563EB] dark:text-[#60A5FA]'
              : 'border-black/[0.08] dark:border-white/[0.1] text-[#64748B] dark:text-[#94A3B8] hover:bg-black/[0.04] dark:hover:bg-white/[0.05]'
          }`}
        >
          Alpha
        </button>
      </div>

      {/* Quiet output spec line */}
      <div className="px-0.5 text-[10.5px] text-[#64748B] dark:text-[#94A3B8] flex items-center gap-1.5 tabular-nums">
        <span>{formatMeta}</span>
        <span aria-hidden="true">·</span>
        <span>{megapixels} MP</span>
        {canAlpha && transparent && (
          <>
            <span aria-hidden="true">·</span>
            <span>Auto-trim</span>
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
          {exportBusy === 'image' ? 'Rendering…' : `Save ${format.toUpperCase()}`}
        </span>
      </button>

      {/* Secondary compact row: Copy + 3D GLB */}
      <div className="grid grid-cols-2 gap-1.5 pt-2 border-t border-black/[0.06] dark:border-white/[0.07]">
        <button
          type="button"
          disabled={exportBusy !== null}
          onClick={onCopyImage}
          className="h-7 px-2 rounded-[7px] border border-black/[0.08] dark:border-white/[0.1] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-[11px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          {copiedOk ? (
            <Check className="w-3.5 h-3.5 text-emerald-500" />
          ) : (
            <Clipboard className="w-3.5 h-3.5 text-[#64748B]" />
          )}
          <span>{copiedOk ? 'Copied' : 'Copy'}</span>
        </button>
        <button
          type="button"
          disabled={exportBusy !== null}
          onClick={onExportGlb}
          className="h-7 px-2 rounded-[7px] border border-black/[0.08] dark:border-white/[0.1] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-[11px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <Box className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
          <span>3D .GLB</span>
        </button>
      </div>
    </div>
  );
};
