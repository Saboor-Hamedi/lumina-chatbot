/**
 * SlideOverlayInspector & SlideDrawToolbar
 * Floating contextual inspector bars for SlideOverlayLayer:
 * - Single-selection inspector (Edit in 3D, Full Slide, Font A-/A+, Style w/ auto-contrast & DrawColorPicker, 3D, Layer Order)
 * - Multi-selection alignment & batch delete bar
 * - Floating Pen Toolbar during Draw mode (color swatches, custom picker, stroke widths, Undo, Done)
 *
 * Module guideline: Keep this file focused and strictly under 700 lines of code.
 */

import {
  ArrowDown,
  ArrowUp,
  Box,
  Check,
  Copy,
  Minus,
  PenTool,
  Plus,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { DrawColorPicker, type DrawColorSwatch } from '../../lumina-draw/components/DrawColorPicker';
import type { SlideOverlayElement, SlideTemplateSpec } from '../slideTypes';

export const OVERLAY_QUICK_COLORS = [
  '#2563EB',
  '#10B981',
  '#F59E0B',
  '#EF4444',
  '#8B5CF6',
  '#0F172A',
  '#FFFFFF',
];

const OVERLAY_PICKER_SWATCHES: DrawColorSwatch[] = [
  { value: '#2563EB', label: 'Royal Blue', kind: 'solid' },
  { value: '#0EA5E9', label: 'Sky Blue', kind: 'solid' },
  { value: '#10B981', label: 'Emerald', kind: 'solid' },
  { value: '#F59E0B', label: 'Amber', kind: 'solid' },
  { value: '#EF4444', label: 'Crimson', kind: 'solid' },
  { value: '#8B5CF6', label: 'Violet', kind: 'solid' },
  { value: '#EC4899', label: 'Rose', kind: 'solid' },
  { value: '#14B8A6', label: 'Teal', kind: 'solid' },
  { value: '#F97316', label: 'Orange', kind: 'solid' },
  { value: '#0F172A', label: 'Obsidian', kind: 'solid' },
  { value: '#334155', label: 'Slate', kind: 'solid' },
  { value: '#94A3B8', label: 'Silver', kind: 'solid' },
  { value: '#F8FAFC', label: 'Snow', kind: 'solid' },
  { value: '#FFFFFF', label: 'White', kind: 'solid' },
];

const DRAW_STROKE_WIDTHS = [
  { px: 2, label: 'Fine (2px)', dotClass: 'w-1.5 h-1.5' },
  { px: 4, label: 'Medium (4px)', dotClass: 'w-2.5 h-2.5' },
  { px: 7, label: 'Bold (7px)', dotClass: 'w-3.5 h-3.5' },
] as const;

/**
 * Computes WCAG-friendly foreground ink (`#0F172A` on light fills, `#FFFFFF` on dark fills)
 * so picking a light/white fill on a label, badge, textbox, or shape never yields invisible text.
 */
export function pickContrastingTextHex(bgHex: string): '#0F172A' | '#FFFFFF' {
  const clean = bgHex.trim().replace(/^#/, '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return '#FFFFFF';
  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.65 ? '#0F172A' : '#FFFFFF';
}

export interface SlideOverlayInspectorProps {
  selectedOverlay: SlideOverlayElement | null;
  multiIds: string[];
  editable: boolean;
  tpl: SlideTemplateSpec;
  openSubpanel: 'style' | '3d' | 'order' | null;
  onToggleSubpanel: (panel: 'style' | '3d' | 'order') => void;
  onUpdateOverlay: (id: string, patch: Partial<SlideOverlayElement>) => void;
  onDeleteOverlay: (id: string) => void;
  onDuplicateOverlay: (ov: SlideOverlayElement) => void;
  onReorderOverlay: (id: string, direction: 'forward' | 'back') => void;
  onCopyOverlay: (ov: SlideOverlayElement) => void;
  onSelectOverlay: (id: string | null) => void;
  onAlignSelected: (mode: 'left' | 'center' | 'right' | 'top' | 'distribute') => void;
  onDeleteMulti: () => void;
  onOpen3DScene?: (vaultPath: string) => void;
  onOpenCanvasScene?: (vaultPath: string) => void;
}

export function SlideOverlayInspector({
  selectedOverlay,
  multiIds,
  editable,
  tpl,
  openSubpanel,
  onToggleSubpanel,
  onUpdateOverlay,
  onDeleteOverlay,
  onDuplicateOverlay,
  onReorderOverlay,
  onCopyOverlay,
  onSelectOverlay,
  onAlignSelected,
  onDeleteMulti,
  onOpen3DScene,
  onOpenCanvasScene,
}: SlideOverlayInspectorProps) {
  const applyColorChoice = (ov: SlideOverlayElement, hex: string) => {
    const isStrokeOrInkKind =
      ov.kind === 'line' ||
      ov.kind === 'arrow' ||
      ov.kind === 'freehand' ||
      ov.kind === 'icon' ||
      ov.kind === '3d-text' ||
      ov.kind === '3d-shape';

    if (isStrokeOrInkKind) {
      onUpdateOverlay(ov.id, { color: hex });
      return;
    }

    // Automatically adjust foreground text color so text never disappears on light/white fills
    if (
      ov.kind === 'label' ||
      ov.kind === 'badge' ||
      ov.kind === 'shape' ||
      ov.kind === 'textbox'
    ) {
      onUpdateOverlay(ov.id, {
        bgColor: hex,
        color: pickContrastingTextHex(hex),
      });
      return;
    }

    onUpdateOverlay(ov.id, { bgColor: hex });
  };

  return (
    <>
      {selectedOverlay && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => e.stopPropagation()}
          className="absolute top-2 left-1/2 -translate-x-1/2 z-50 flex flex-col items-center gap-1.5 pointer-events-auto"
        >
          {/* Spacious, Robust Primary Pill Bar */}
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#0F172A]/96 text-white shadow-2xl border border-white/15 whitespace-nowrap backdrop-blur-md">
            {/* Direct 1-click jump back to Lumina 3D Studio for saved 3D models */}
            {selectedOverlay.kind === '3d-model' && selectedOverlay.vaultPath && onOpen3DScene && (
              <button
                type="button"
                title="Open and edit this 3D scene in Lumina 3D Studio"
                onClick={() => onOpen3DScene(selectedOverlay.vaultPath!)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-500/25 text-indigo-200 hover:bg-indigo-500/40 text-[11.5px] font-semibold cursor-pointer transition-colors"
              >
                <Box className="w-3.5 h-3.5" />
                <span>Edit in 3D</span>
              </button>
            )}

            {/* Direct 1-click jump back to Lumina Canvas for agent-created Canvas diagrams */}
            {selectedOverlay.kind === 'image' &&
              selectedOverlay.vaultPath?.endsWith('.lumina.json') &&
              onOpenCanvasScene && (
                <button
                  type="button"
                  title="Open and edit this diagram in Lumina Canvas"
                  onClick={() => onOpenCanvasScene(selectedOverlay.vaultPath!)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-sky-500/25 text-sky-200 hover:bg-sky-500/40 text-[11.5px] font-semibold cursor-pointer transition-colors"
                >
                  <PenTool className="w-3.5 h-3.5" />
                  <span>Edit in Canvas</span>
                </button>
              )}

            {/* Video / Image Full-Slide toggle */}
            {(selectedOverlay.kind === 'video' || selectedOverlay.kind === 'image') && (
              <button
                type="button"
                title={
                  selectedOverlay.w >= 98 && selectedOverlay.h >= 98
                    ? 'Exit full slide'
                    : 'Fit media to full slide'
                }
                onClick={() => {
                  const isFull = selectedOverlay.w >= 98 && selectedOverlay.h >= 98;
                  onUpdateOverlay(
                    selectedOverlay.id,
                    isFull
                      ? { x: 24, y: 22, w: 52, h: 52 }
                      : { x: 0, y: 0, w: 100, h: 100 }
                  );
                }}
                className="px-2.5 py-1 rounded-full bg-sky-500/20 text-sky-300 hover:bg-sky-500/30 text-[11.5px] font-semibold cursor-pointer"
              >
                {selectedOverlay.w >= 98 && selectedOverlay.h >= 98 ? 'Windowed' : 'Full Slide'}
              </button>
            )}

            {/* Robust Font Size A- / px / A+ + Bold toggle */}
            {(selectedOverlay.kind === 'text' ||
              selectedOverlay.kind === 'textbox' ||
              selectedOverlay.kind === 'label' ||
              selectedOverlay.kind === 'badge' ||
              selectedOverlay.kind === 'shape' ||
              selectedOverlay.kind === '3d-text' ||
              selectedOverlay.kind === 'icon') && (
              <div className="inline-flex items-center gap-0.5 p-0.5 rounded-full bg-white/10 border border-white/10">
                <button
                  type="button"
                  title="Decrease font size for this element only"
                  onClick={() =>
                    onUpdateOverlay(selectedOverlay.id, {
                      fontSize: Math.max(
                        8,
                        (selectedOverlay.fontSize ??
                          (selectedOverlay.kind === '3d-text'
                            ? 36
                            : selectedOverlay.kind === 'label' || selectedOverlay.kind === 'badge'
                              ? 12
                              : 14)) - 2
                      ),
                    })
                  }
                  className="px-2 py-1 rounded-full text-[11.5px] font-bold hover:bg-white/15 cursor-pointer transition-colors"
                >
                  A-
                </button>
                <span className="text-[11.5px] font-semibold tabular-nums text-white/95 min-w-[36px] text-center px-1 border-x border-white/12">
                  {selectedOverlay.fontSize ??
                    (selectedOverlay.kind === '3d-text'
                      ? 36
                      : selectedOverlay.kind === 'label' || selectedOverlay.kind === 'badge'
                        ? 12
                        : 14)}
                  <span className="text-[9.5px] text-white/55 font-normal ml-0.5">px</span>
                </span>
                <button
                  type="button"
                  title="Increase font size for this element only"
                  onClick={() =>
                    onUpdateOverlay(selectedOverlay.id, {
                      fontSize: Math.min(
                        96,
                        (selectedOverlay.fontSize ??
                          (selectedOverlay.kind === '3d-text'
                            ? 36
                            : selectedOverlay.kind === 'label' || selectedOverlay.kind === 'badge'
                              ? 12
                              : 14)) + 2
                      ),
                    })
                  }
                  className="px-2 py-1 rounded-full text-[11.5px] font-bold hover:bg-white/15 cursor-pointer transition-colors"
                >
                  A+
                </button>
                {selectedOverlay.kind !== 'icon' && (
                  <button
                    type="button"
                    title="Toggle bold text"
                    onClick={() =>
                      onUpdateOverlay(selectedOverlay.id, {
                        fontWeight: selectedOverlay.fontWeight === 'bold' ? 'normal' : 'bold',
                      })
                    }
                    className={`ml-0.5 w-6 h-6 rounded-full text-[11.5px] font-extrabold cursor-pointer transition-colors flex items-center justify-center ${
                      selectedOverlay.fontWeight === 'bold'
                        ? 'bg-sky-500 text-white'
                        : 'text-white/80 hover:bg-white/15'
                    }`}
                  >
                    B
                  </button>
                )}
              </div>
            )}

            {/* Color / Style subpanel trigger */}
            {selectedOverlay.kind !== '3d-model' &&
              selectedOverlay.kind !== 'video' &&
              selectedOverlay.kind !== 'image' && (
                <button
                  type="button"
                  title="Color, size & opacity"
                  onClick={() => onToggleSubpanel('style')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11.5px] font-medium cursor-pointer transition-colors ${
                    openSubpanel === 'style' ? 'bg-white/20 text-white' : 'hover:bg-white/12 text-white/90'
                  }`}
                >
                  <span
                    className="w-3.5 h-3.5 rounded-full border border-white/40 shrink-0"
                    style={{
                      backgroundColor:
                        selectedOverlay.kind === 'line' ||
                        selectedOverlay.kind === 'arrow' ||
                        selectedOverlay.kind === 'freehand' ||
                        selectedOverlay.kind === 'icon' ||
                        selectedOverlay.kind === '3d-text' ||
                        selectedOverlay.kind === '3d-shape'
                          ? selectedOverlay.color || tpl.accent
                          : selectedOverlay.bgColor || tpl.accent,
                    }}
                  />
                  <span>Style</span>
                </button>
              )}

            {/* 3D subpanel trigger */}
            {(selectedOverlay.kind === '3d-text' || selectedOverlay.kind === '3d-shape') && (
              <button
                type="button"
                title="3D Finish, Tilt & Depth"
                onClick={() => onToggleSubpanel('3d')}
                className={`px-2.5 py-1 rounded-full text-[11.5px] font-semibold cursor-pointer transition-colors ${
                  openSubpanel === '3d'
                    ? 'bg-sky-500 text-white'
                    : 'bg-sky-500/20 text-sky-300 hover:bg-sky-500/30'
                }`}
              >
                3D
              </button>
            )}

            {/* Behind / Front + Layer Order subpanel */}
            <button
              type="button"
              title="Layer order & Behind Text"
              onClick={() => onToggleSubpanel('order')}
              className={`px-2.5 py-1 rounded-full text-[11.5px] font-medium cursor-pointer transition-colors ${
                openSubpanel === 'order'
                  ? 'bg-white/20 text-white'
                  : selectedOverlay.behindText
                    ? 'bg-sky-500/20 text-sky-300'
                    : 'hover:bg-white/12 text-white/85'
              }`}
            >
              {selectedOverlay.behindText ? 'Behind' : 'Layer'}
            </button>

            <span className="w-px h-4 bg-white/15 mx-0.5" />

            <button
              type="button"
              title="Copy (Ctrl+C / Ctrl+V to paste at same position on another slide)"
              onClick={() => onCopyOverlay(selectedOverlay)}
              className="px-2 py-1 rounded-full text-[11.5px] font-medium hover:bg-white/15 text-white/85 cursor-pointer"
            >
              Copy
            </button>

            <button
              type="button"
              title="Duplicate"
              onClick={() => onDuplicateOverlay(selectedOverlay)}
              className="p-1.5 rounded-full hover:bg-white/15 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              title="Delete (Del)"
              onClick={() => onDeleteOverlay(selectedOverlay.id)}
              className="p-1.5 rounded-full text-rose-400 hover:bg-rose-500/20 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              title="Close (Esc)"
              onClick={() => onSelectOverlay(null)}
              className="p-1.5 rounded-full text-white/70 hover:text-white hover:bg-white/15 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Subpanel: Style (Spacious fill swatches, Radius, Shadow, Rotation, Size, Border, Opacity) */}
          {openSubpanel === 'style' &&
            selectedOverlay.kind !== '3d-model' &&
            selectedOverlay.kind !== 'video' && (
              <div className="px-3.5 py-3 rounded-2xl bg-[#0F172A]/96 text-white shadow-2xl border border-white/15 backdrop-blur-md flex flex-col gap-2.5 min-w-[292px]">
                <div className="flex items-center justify-between gap-2">
                  {(selectedOverlay.kind === 'label' ||
                    selectedOverlay.kind === 'badge' ||
                    selectedOverlay.kind === 'textbox' ||
                    selectedOverlay.kind === 'shape') && (
                    <button
                      type="button"
                      title="Transparent background (No fill)"
                      onClick={() =>
                        onUpdateOverlay(selectedOverlay.id, {
                          bgColor: 'transparent',
                          color:
                            selectedOverlay.color === '#FFFFFF' ? tpl.titleColor : selectedOverlay.color,
                        })
                      }
                      className={`w-5 h-5 rounded-full border cursor-pointer transition-transform hover:scale-110 relative overflow-hidden shrink-0 ${
                        selectedOverlay.bgColor === 'transparent'
                          ? 'ring-2 ring-sky-400 border-white'
                          : 'border-white/40'
                      }`}
                      style={{
                        background:
                          'repeating-conic-gradient(#94A3B8 0% 25%, #FFFFFF 0% 50%) 50% / 6px 6px',
                      }}
                    />
                  )}
                  {OVERLAY_QUICK_COLORS.map((hex) => {
                    const isStrokeKind =
                      selectedOverlay.kind === 'line' ||
                      selectedOverlay.kind === 'arrow' ||
                      selectedOverlay.kind === 'freehand' ||
                      selectedOverlay.kind === 'icon' ||
                      selectedOverlay.kind === '3d-text' ||
                      selectedOverlay.kind === '3d-shape';
                    const currentVal = isStrokeKind ? selectedOverlay.color : selectedOverlay.bgColor;
                    return (
                      <button
                        key={hex}
                        type="button"
                        title={`Set color ${hex}`}
                        onClick={() => applyColorChoice(selectedOverlay, hex)}
                        className={`w-5 h-5 rounded-full border cursor-pointer transition-transform hover:scale-110 shrink-0 ${
                          currentVal === hex ? 'ring-2 ring-sky-400 border-white' : 'border-white/30'
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    );
                  })}
                  <DrawColorPicker
                    mode={
                      selectedOverlay.kind === 'line' ||
                      selectedOverlay.kind === 'arrow' ||
                      selectedOverlay.kind === 'freehand' ||
                      selectedOverlay.kind === 'icon' ||
                      selectedOverlay.kind === '3d-text' ||
                      selectedOverlay.kind === '3d-shape'
                        ? 'stroke'
                        : 'fill'
                    }
                    variant="dot"
                    isDark
                    tooltip="Custom color"
                    swatches={OVERLAY_PICKER_SWATCHES}
                    value={
                      selectedOverlay.kind === 'line' ||
                      selectedOverlay.kind === 'arrow' ||
                      selectedOverlay.kind === 'freehand' ||
                      selectedOverlay.kind === 'icon' ||
                      selectedOverlay.kind === '3d-text' ||
                      selectedOverlay.kind === '3d-shape'
                        ? selectedOverlay.color || tpl.accent
                        : selectedOverlay.bgColor && selectedOverlay.bgColor !== 'transparent'
                          ? selectedOverlay.bgColor
                          : tpl.accent
                    }
                    onChange={(hex) => {
                      if (hex && hex !== 'transparent') {
                        applyColorChoice(selectedOverlay, hex);
                      }
                    }}
                  />
                </div>
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10 text-[11px]">
                  <button
                    type="button"
                    title="Cycle corner radius (Sharp / Soft / Round / Pill)"
                    onClick={() => {
                      const steps = [0, 8, 16, 999];
                      const cur = selectedOverlay.borderRadius ?? 8;
                      const idx = steps.indexOf(cur);
                      onUpdateOverlay(selectedOverlay.id, { borderRadius: steps[(idx + 1) % steps.length] });
                    }}
                    className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 cursor-pointer font-medium"
                  >
                    Radius:{' '}
                    {selectedOverlay.borderRadius === 0
                      ? '0'
                      : selectedOverlay.borderRadius === 999
                        ? 'Pill'
                        : `${selectedOverlay.borderRadius ?? 8}px`}
                  </button>
                  <button
                    type="button"
                    title="Cycle shadow (Flat / Soft / Lifted)"
                    onClick={() => {
                      const order = ['none', 'soft', 'lifted'] as const;
                      const cur = selectedOverlay.shadow ?? 'soft';
                      onUpdateOverlay(selectedOverlay.id, {
                        shadow: order[(order.indexOf(cur) + 1) % order.length],
                      });
                    }}
                    className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 capitalize cursor-pointer font-medium"
                  >
                    {selectedOverlay.shadow ?? 'soft'}
                  </button>
                  <button
                    type="button"
                    title="Rotate -15° / 0° / +15°"
                    onClick={() => {
                      const cur = selectedOverlay.rotation ?? 0;
                      const next = cur === 0 ? 15 : cur > 0 ? -15 : 0;
                      onUpdateOverlay(selectedOverlay.id, { rotation: next });
                    }}
                    className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 tabular-nums cursor-pointer font-medium"
                  >
                    {selectedOverlay.rotation ? `${selectedOverlay.rotation}°` : '0°'}
                  </button>
                </div>
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10 text-[11px]">
                  <div className="flex items-center gap-1.5">
                    <span className="text-white/60 font-medium">Size</span>
                    <button
                      type="button"
                      onClick={() => {
                        if (
                          selectedOverlay.kind === 'line' ||
                          selectedOverlay.kind === 'arrow' ||
                          selectedOverlay.kind === 'freehand'
                        ) {
                          onUpdateOverlay(selectedOverlay.id, {
                            borderWidth: Math.max(1, (selectedOverlay.borderWidth ?? 3) - 1),
                          });
                        } else {
                          onUpdateOverlay(selectedOverlay.id, {
                            fontSize: Math.max(8, (selectedOverlay.fontSize ?? 14) - 2),
                          });
                        }
                      }}
                      className="p-1 rounded-md bg-white/10 hover:bg-white/20 cursor-pointer"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="tabular-nums min-w-[28px] text-center font-semibold">
                      {selectedOverlay.kind === 'line' ||
                      selectedOverlay.kind === 'arrow' ||
                      selectedOverlay.kind === 'freehand'
                        ? `${selectedOverlay.borderWidth ?? 3}px`
                        : `${selectedOverlay.fontSize ?? 14}`}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        if (
                          selectedOverlay.kind === 'line' ||
                          selectedOverlay.kind === 'arrow' ||
                          selectedOverlay.kind === 'freehand'
                        ) {
                          onUpdateOverlay(selectedOverlay.id, {
                            borderWidth: Math.min(10, (selectedOverlay.borderWidth ?? 3) + 1),
                          });
                        } else {
                          onUpdateOverlay(selectedOverlay.id, {
                            fontSize: Math.min(96, (selectedOverlay.fontSize ?? 14) + 2),
                          });
                        }
                      }}
                      className="p-1 rounded-md bg-white/10 hover:bg-white/20 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <button
                    type="button"
                    title="Toggle border"
                    onClick={() =>
                      onUpdateOverlay(selectedOverlay.id, {
                        borderWidth: (selectedOverlay.borderWidth ?? 1) === 0 ? 1 : 0,
                      })
                    }
                    className={`px-2.5 py-1 rounded-lg cursor-pointer font-medium ${
                      (selectedOverlay.borderWidth ?? 1) === 0
                        ? 'bg-sky-500/25 text-sky-300'
                        : 'bg-white/10 hover:bg-white/20'
                    }`}
                  >
                    {(selectedOverlay.borderWidth ?? 1) === 0 ? 'No Border' : 'Border'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const cur = selectedOverlay.opacity ?? 1;
                      const next = cur > 0.85 ? 0.7 : cur > 0.45 ? 0.35 : 1;
                      onUpdateOverlay(selectedOverlay.id, { opacity: next });
                    }}
                    className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 tabular-nums cursor-pointer font-medium"
                  >
                    {Math.round((selectedOverlay.opacity ?? 1) * 100)}%
                  </button>
                </div>
              </div>
            )}

          {/* Subpanel: 3D Finish, Tilt & Depth */}
          {openSubpanel === '3d' &&
            (selectedOverlay.kind === '3d-text' || selectedOverlay.kind === '3d-shape') && (
              <div className="px-3.5 py-2.5 rounded-2xl bg-[#0F172A]/96 text-white shadow-2xl border border-white/15 backdrop-blur-md flex flex-col gap-2.5 min-w-[268px] text-[11px]">
                <div className="flex items-center gap-1.5 flex-wrap">
                  {(['metallic', 'glossy', 'neon', 'glass', 'matte'] as const).map((fin) => (
                    <button
                      key={fin}
                      type="button"
                      onClick={() =>
                        onUpdateOverlay(selectedOverlay.id, {
                          style3d: { ...(selectedOverlay.style3d ?? {}), finish: fin },
                        })
                      }
                      className={`px-2.5 py-1 rounded-lg capitalize cursor-pointer transition-colors ${
                        (selectedOverlay.style3d?.finish ?? 'metallic') === fin
                          ? 'bg-sky-500 text-white font-semibold'
                          : 'bg-white/10 text-white/80 hover:bg-white/20'
                      }`}
                    >
                      {fin}
                    </button>
                  ))}
                </div>
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10">
                  <div className="flex items-center gap-1.5">
                    <span className="text-white/60 font-medium">Tilt</span>
                    {(
                      [
                        { label: 'L', rx: 12, ry: -14 },
                        { label: '0°', rx: 0, ry: 0 },
                        { label: 'R', rx: 12, ry: 14 },
                      ] as const
                    ).map((t) => (
                      <button
                        key={t.label}
                        type="button"
                        onClick={() =>
                          onUpdateOverlay(selectedOverlay.id, {
                            style3d: { ...(selectedOverlay.style3d ?? {}), rotateX: t.rx, rotateY: t.ry },
                          })
                        }
                        className="px-2 py-1 rounded-md bg-white/10 hover:bg-white/20 cursor-pointer font-medium"
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-white/60 font-medium">Depth</span>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateOverlay(selectedOverlay.id, {
                          style3d: {
                            ...(selectedOverlay.style3d ?? {}),
                            depth: Math.max(2, (selectedOverlay.style3d?.depth ?? 8) - 2),
                          },
                        })
                      }
                      className="p-1 rounded-md bg-white/10 hover:bg-white/20 cursor-pointer"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="tabular-nums w-5 text-center font-semibold">
                      {selectedOverlay.style3d?.depth ?? 8}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateOverlay(selectedOverlay.id, {
                          style3d: {
                            ...(selectedOverlay.style3d ?? {}),
                            depth: Math.min(20, (selectedOverlay.style3d?.depth ?? 8) + 2),
                          },
                        })
                      }
                      className="p-1 rounded-md bg-white/10 hover:bg-white/20 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            )}

          {/* Subpanel: Layer Z-Order & Behind Text */}
          {openSubpanel === 'order' && (
            <div className="px-3 py-2 rounded-2xl bg-[#0F172A]/96 text-white shadow-2xl border border-white/15 backdrop-blur-md flex items-center gap-2 text-[11.5px]">
              <button
                type="button"
                onClick={() =>
                  onUpdateOverlay(selectedOverlay.id, { behindText: !selectedOverlay.behindText })
                }
                className={`px-3 py-1 rounded-lg font-medium cursor-pointer ${
                  selectedOverlay.behindText
                    ? 'bg-sky-500 text-white'
                    : 'bg-white/10 hover:bg-white/20 text-white/90'
                }`}
              >
                {selectedOverlay.behindText ? 'Bring In Front of Text' : 'Send Behind Text'}
              </button>
              <button
                type="button"
                title="Bring forward"
                onClick={() => onReorderOverlay(selectedOverlay.id, 'forward')}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 cursor-pointer"
              >
                <ArrowUp className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title="Send backward"
                onClick={() => onReorderOverlay(selectedOverlay.id, 'back')}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 cursor-pointer"
              >
                <ArrowDown className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Multi-Select Alignment & Batch Delete Bar (Shift+Click 2+ layers) */}
      {editable && multiIds.length >= 2 && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="absolute top-2 left-1/2 -translate-x-1/2 z-40 flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#0F172A]/95 text-white text-[10.5px] font-medium shadow-xl border border-white/15 pointer-events-auto"
        >
          <span className="text-sky-300 font-semibold pr-1.5 border-r border-white/15 tabular-nums">
            {multiIds.length} selected
          </span>
          {(
            [
              { id: 'left', label: 'Left' },
              { id: 'center', label: 'Center' },
              { id: 'right', label: 'Right' },
              { id: 'top', label: 'Top' },
              { id: 'distribute', label: 'Distribute' },
            ] as const
          ).map((btn) => (
            <button
              key={btn.id}
              type="button"
              onClick={() => onAlignSelected(btn.id)}
              className="px-1.5 py-0.5 rounded hover:bg-white/15 cursor-pointer"
            >
              {btn.label}
            </button>
          ))}
          <button
            type="button"
            title="Delete all selected"
            onClick={onDeleteMulti}
            className="ml-0.5 px-1.5 py-0.5 rounded text-rose-400 hover:bg-rose-500/20 cursor-pointer inline-flex items-center gap-0.5"
          >
            <Trash2 className="w-3 h-3" />
            <span>Delete</span>
          </button>
        </div>
      )}
    </>
  );
}

export interface SlideDrawToolbarProps {
  drawColor: string;
  drawStrokeWidth: number;
  canUndoStroke: boolean;
  onChangeDrawColor?: (color: string) => void;
  onChangeDrawStrokeWidth?: (width: number) => void;
  onUndoLastStroke?: () => void;
  onExitDrawMode?: () => void;
}

export function SlideDrawToolbar({
  drawColor,
  drawStrokeWidth,
  canUndoStroke,
  onChangeDrawColor,
  onChangeDrawStrokeWidth,
  onUndoLastStroke,
  onExitDrawMode,
}: SlideDrawToolbarProps) {
  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      className="absolute top-2.5 left-1/2 -translate-x-1/2 z-50 flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-[#0F172A]/95 text-white shadow-xl border border-white/15 backdrop-blur-md pointer-events-auto whitespace-nowrap"
    >
      <div className="flex items-center gap-1">
        {OVERLAY_QUICK_COLORS.map((hex) => (
          <button
            key={hex}
            type="button"
            title={`Pen color ${hex}`}
            onClick={() => onChangeDrawColor?.(hex)}
            className={`w-4 h-4 rounded-full border cursor-pointer transition-transform hover:scale-110 shrink-0 ${
              drawColor.toLowerCase() === hex.toLowerCase()
                ? 'ring-2 ring-sky-400 border-white'
                : 'border-white/30'
            }`}
            style={{ backgroundColor: hex }}
          />
        ))}
        <DrawColorPicker
          mode="stroke"
          variant="dot"
          isDark
          tooltip="Custom pen color"
          swatches={OVERLAY_PICKER_SWATCHES}
          value={drawColor}
          onChange={(hex) => {
            if (hex && hex !== 'transparent') onChangeDrawColor?.(hex);
          }}
        />
      </div>

      <span className="w-px h-4 bg-white/15" />

      <div className="flex items-center gap-0.5">
        {DRAW_STROKE_WIDTHS.map((preset) => (
          <button
            key={preset.px}
            type="button"
            title={preset.label}
            onClick={() => onChangeDrawStrokeWidth?.(preset.px)}
            className={`w-6 h-6 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
              drawStrokeWidth === preset.px ? 'bg-white/20 ring-1 ring-sky-400' : 'hover:bg-white/12'
            }`}
          >
            <span className={`rounded-full bg-white ${preset.dotClass}`} />
          </button>
        ))}
      </div>

      <span className="w-px h-4 bg-white/15" />

      {onUndoLastStroke && (
        <button
          type="button"
          disabled={!canUndoStroke}
          title="Undo last stroke"
          onClick={onUndoLastStroke}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-medium hover:bg-white/15 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
        >
          <Undo2 className="w-3 h-3" />
          <span>Undo</span>
        </button>
      )}

      {onExitDrawMode && (
        <button
          type="button"
          title="Exit drawing mode (Esc)"
          onClick={onExitDrawMode}
          className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-sky-500 hover:bg-sky-400 text-white text-[10.5px] font-semibold cursor-pointer transition-colors"
        >
          <Check className="w-3 h-3" />
          <span>Done</span>
        </button>
      )}
    </div>
  );
}
