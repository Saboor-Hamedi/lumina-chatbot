import React from 'react';
import { Check, ImagePlus, Loader2, RotateCcw, X } from 'lucide-react';
import type { MarqueeRect, SceneStats } from '../engine/engineTypes';
import { FLOATING_CARD_CLS, type InlineTextEditState } from '../utils/workspaceHelpers';

function formatTriCount(tris: number): string {
  if (tris >= 1_000_000) return `${(tris / 1_000_000).toFixed(1)}M`;
  if (tris >= 1_000) return `${(tris / 1_000).toFixed(1)}k`;
  return String(tris);
}

export interface StageOverlaysProps {
  dragOverCanvas: boolean;
  contextLost: boolean;
  cleanView: boolean;
  marqueeRect?: MarqueeRect | null;
  inlineTextEdit: InlineTextEditState | null;
  inlineDraft: string;
  inlineMultiline: boolean;
  inlineInputRef: React.RefObject<HTMLInputElement | HTMLTextAreaElement | null>;
  stageSize: { width: number; height: number };
  gizmoHud: string | null;
  showFrameGuide: boolean;
  exportFrameMeta: {
    label: string;
    width: number;
    height: number;
    boxW: number;
    boxH: number;
    rounded: boolean;
  };
  exportBusy: string | null;
  videoProgress: number;
  brandPackLabel: string | null;
  showBeginnerTip: boolean;
  isNarrowStage: boolean;
  sceneStats?: SceneStats | null;
  timelineOpen?: boolean;
  onReloadViewport: () => void;
  onChangeInlineDraft: (val: string) => void;
  onToggleInlineMultiline: () => void;
  onCloseInlineEditor: () => void;
  onDismissBeginnerTip: () => void;
}

export const StageOverlays: React.FC<StageOverlaysProps> = ({
  dragOverCanvas,
  contextLost,
  cleanView,
  marqueeRect = null,
  inlineTextEdit,
  inlineDraft,
  inlineMultiline,
  inlineInputRef,
  stageSize,
  gizmoHud,
  showFrameGuide,
  exportFrameMeta,
  exportBusy,
  videoProgress,
  brandPackLabel,
  showBeginnerTip,
  isNarrowStage,
  sceneStats = null,
  timelineOpen = false,
  onReloadViewport,
  onChangeInlineDraft,
  onToggleInlineMultiline,
  onCloseInlineEditor,
  onDismissBeginnerTip,
}) => (
  <>
    {/* Marquee Box Multi-Select Overlay */}
    {marqueeRect && (marqueeRect.width > 2 || marqueeRect.height > 2) && (
      <div
        className="pointer-events-none absolute z-30 rounded-[3px] border-[1.5px] border-[#2563EB] bg-[#2563EB]/12 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.2)]"
        style={{
          left: marqueeRect.x,
          top: marqueeRect.y,
          width: marqueeRect.width,
          height: marqueeRect.height,
        }}
      />
    )}

    {/* Drag & Drop Photo / 3D Model / SVG / Scene Overlay */}
    {dragOverCanvas && (
      <div className="pointer-events-none absolute inset-4 z-40 rounded-[16px] border-2 border-dashed border-[#2563EB] bg-[#2563EB]/10 flex items-center justify-center">
        <div className={`px-4 py-3 rounded-[12px] flex items-center gap-2.5 ${FLOATING_CARD_CLS}`}>
          <ImagePlus className="w-5 h-5 text-[#2563EB] dark:text-[#60A5FA]" />
          <div>
            <div className="text-xs font-semibold text-[#181B20] dark:text-[#ECEFF4]">
              Drop Photo, .GLB Model, .SVG, or 3D Scene
            </div>
            <div className="text-[10.5px] text-[#64748B] dark:text-[#94A3B8]">
              PNG, JPG, WebP · .GLB / .GLTF · SVG · .lumina3d.json
            </div>
          </div>
        </div>
      </div>
    )}

    {/* WebGL Context Lost Banner */}
    {contextLost && (
      <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/35 p-4">
        <div className={`max-w-xs w-full rounded-[14px] p-4 text-center ${FLOATING_CARD_CLS}`}>
          <div className="text-xs font-semibold">3D Graphics Context Paused</div>
          <p className="mt-1 text-[11px] text-[#64748B] dark:text-[#94A3B8]">
            Your scene is safe. Click below to restore the 3D viewport.
          </p>
          <button
            type="button"
            onClick={onReloadViewport}
            className="mt-3 h-7 px-3 rounded-[7px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Restore 3D View</span>
          </button>
        </div>
      </div>
    )}

    {/* Live Export Crop Frame Guide */}
    {showFrameGuide && !cleanView && (
      <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
        <div
          style={{ width: exportFrameMeta.boxW, height: exportFrameMeta.boxH }}
          className={`relative border-2 border-dashed border-[#2563EB]/80 shadow-[0_0_0_9999px_rgba(15,23,42,0.18)] ${
            exportFrameMeta.rounded ? 'rounded-[22%]' : 'rounded-[6px]'
          }`}
        >
          <div className="absolute -top-6 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-[6px] bg-[#2563EB] text-white text-[10px] font-semibold whitespace-nowrap shadow-sm tabular-nums">
            {exportFrameMeta.label} · {exportFrameMeta.width}×{exportFrameMeta.height}
          </div>
        </div>
      </div>
    )}

    {/* Inline 3D Text Editor Floating Pill */}
    {inlineTextEdit && (
      <div
        onPointerDown={(e) => e.stopPropagation()}
        style={{
          left: Math.max(130, Math.min(stageSize.width - 130, inlineTextEdit.x)),
          top: Math.max(76, Math.min(stageSize.height - 90, inlineTextEdit.y)),
          transform: 'translate(-50%, -100%)',
        }}
        className={`absolute z-30 p-1.5 rounded-[11px] flex items-center gap-1.5 min-w-[230px] max-w-[320px] ${FLOATING_CARD_CLS}`}
      >
        {inlineMultiline ? (
          <textarea
            ref={inlineInputRef as React.RefObject<HTMLTextAreaElement>}
            rows={2}
            value={inlineDraft}
            maxLength={60}
            onChange={(e) => onChangeInlineDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape' || ((e.metaKey || e.ctrlKey) && e.key === 'Enter')) {
                e.preventDefault();
                onCloseInlineEditor();
              }
            }}
            placeholder="Type 3D text…"
            className="flex-1 min-w-0 px-2 py-1 rounded-[7px] border border-[#2563EB]/60 bg-black/[0.02] dark:bg-white/[0.04] text-xs font-semibold outline-none resize-none select-text"
          />
        ) : (
          <input
            ref={inlineInputRef as React.RefObject<HTMLInputElement>}
            value={inlineDraft}
            maxLength={60}
            onChange={(e) => onChangeInlineDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && e.shiftKey) {
                e.preventDefault();
                onToggleInlineMultiline();
                return;
              }
              if (e.key === 'Enter' || e.key === 'Escape') {
                e.preventDefault();
                onCloseInlineEditor();
              }
            }}
            placeholder="Type 3D text…"
            className="flex-1 min-w-0 h-7 px-2 rounded-[7px] border border-[#2563EB]/60 bg-black/[0.02] dark:bg-white/[0.04] text-xs font-semibold outline-none select-text"
          />
        )}
        <button
          type="button"
          onClick={onCloseInlineEditor}
          title="Done (Enter)"
          className="h-7 w-7 rounded-[7px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white inline-flex items-center justify-center shrink-0 cursor-pointer"
        >
          <Check className="w-3.5 h-3.5" />
        </button>
      </div>
    )}

    {/* Gizmo Transform & Smart Snap HUD */}
    {gizmoHud && !cleanView && (
      <div className="pointer-events-none absolute top-[58px] left-1/2 -translate-x-1/2 z-30">
        <div className="px-2.5 py-1 rounded-[8px] bg-[#181B20]/90 dark:bg-[#0B0E14]/92 text-white text-[11px] font-mono tabular-nums shadow-md border border-white/10 whitespace-nowrap">
          {gizmoHud}
        </div>
      </div>
    )}

    {/* Live Video / GIF / Brand Pack Export Progress Pill */}
    {(exportBusy === 'video' || exportBusy === 'gif' || exportBusy === 'brand-pack') && (
      <div className="pointer-events-none absolute top-[62px] left-1/2 -translate-x-1/2 z-30">
        <div className={`px-3 py-1.5 rounded-[10px] flex items-center gap-2 ${FLOATING_CARD_CLS}`}>
          <Loader2 className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA] animate-spin shrink-0" />
          <span className="text-[11px] font-medium whitespace-nowrap">
            {exportBusy === 'brand-pack'
              ? `Brand Pack · ${brandPackLabel ?? 'Packing…'}`
              : exportBusy === 'gif'
                ? 'Encoding Animated GIF…'
                : 'Recording 3D Video…'}
          </span>
          <span className="text-[11px] font-mono font-semibold text-[#2563EB] dark:text-[#60A5FA] tabular-nums">
            {videoProgress}%
          </span>
        </div>
      </div>
    )}

    {/* Static Scene Geometry Stats Readout */}
    {sceneStats && !cleanView && !isNarrowStage && (
      <div
        className={`pointer-events-none absolute left-3 ${
          timelineOpen ? 'bottom-[266px]' : 'bottom-[56px]'
        } z-10 px-2 py-0.5 rounded-[7px] bg-white/85 dark:bg-[#171B26]/85 border border-black/[0.08] dark:border-white/[0.09] text-[10px] font-mono tabular-nums text-[#64748B] dark:text-[#94A3B8]`}
      >
        {sceneStats.objects} obj · {formatTriCount(sceneStats.triangles)} tris
      </div>
    )}

    {/* Dismissible Beginner Tip */}
    {showBeginnerTip &&
      !cleanView &&
      !isNarrowStage &&
      !gizmoHud &&
      !inlineTextEdit &&
      !timelineOpen && (
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="absolute bottom-[56px] left-1/2 -translate-x-1/2 z-20"
      >
        <div
          className={`h-7 px-2.5 rounded-[9px] flex items-center gap-2 text-[10.5px] text-[#475569] dark:text-[#CBD5E1] whitespace-nowrap ${FLOATING_CARD_CLS}`}
        >
          <span>
            Drag objects to move (Smart Snap active) · Right-drag to orbit · Press{' '}
            <kbd className="px-1 py-0.2 rounded bg-black/[0.06] dark:bg-white/[0.1] font-mono text-[10px]">
              /
            </kbd>{' '}
            for commands
          </span>
          <button
            type="button"
            onClick={onDismissBeginnerTip}
            title="Dismiss tip"
            className="text-[#94A3B8] hover:text-[#181B20] dark:hover:text-white cursor-pointer"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      </div>
    )}
  </>
);
