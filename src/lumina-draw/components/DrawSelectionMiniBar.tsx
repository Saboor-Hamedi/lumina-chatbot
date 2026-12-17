import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeftRight,
  BringToFront,
  Circle,
  Copy,
  CornerDownRight,
  Diamond,
  Lock,
  Minus,
  PaintBucket,
  SlidersHorizontal,
  Spline,
  Square,
  Trash2,
  Unlock,
} from 'lucide-react';
import { FILL_SWATCHES, resolveBgForTheme, resolveStrokeForTheme } from '../constants/defaults';
import type { SwappableShapeType } from '../geometry/align';
import { getSelectionBounds } from '../geometry/math';
import type { DrawElement, FillStyle, Point, StyleConfig } from '../types/draw';
import { DrawColorPad, DrawColorPopoverButton } from './DrawColorPicker';

const QUICK_STROKES = [
  { color: '#181b20', label: 'Ink' },
  { color: '#2563eb', label: 'Blue' },
  { color: '#059669', label: 'Emerald' },
  { color: '#d97706', label: 'Amber' },
  { color: '#e11d48', label: 'Rose' },
];

const SWAP_SHAPES: Array<{ type: SwappableShapeType; label: string; icon: React.ReactNode }> = [
  { type: 'rectangle', label: 'Rectangle', icon: <Square className="w-3.5 h-3.5" /> },
  { type: 'diamond', label: 'Diamond', icon: <Diamond className="w-3.5 h-3.5" /> },
  { type: 'ellipse', label: 'Ellipse', icon: <Circle className="w-3.5 h-3.5" /> },
];

const FILL_STYLE_OPTIONS: Array<{ value: FillStyle; label: string }> = [
  { value: 'solid', label: 'Solid' },
  { value: 'tint', label: 'Glass' },
  { value: 'hachure', label: 'Hatch' },
  { value: 'cross-hatch', label: 'Cross' },
];

const RAINBOW_CONIC =
  'conic-gradient(from 0deg, #ef4444, #f59e0b, #22c55e, #06b6d4, #3b82f6, #8b5cf6, #ec4899, #ef4444)';

interface DrawSelectionMiniBarProps {
  selectedElements: DrawElement[];
  viewportWidth: number;
  viewportHeight: number;
  isDark: boolean;
  inspectorOpen: boolean;
  sceneToScreen: (px: number, py: number) => Point;
  onChangeStyle: (patch: Partial<StyleConfig> & { curved?: boolean }) => void;
  onSwapShapeType?: (targetType: SwappableShapeType) => void;
  onReverseConnectors?: () => void;
  onDuplicate: () => void;
  onBringToFront: () => void;
  onToggleLock: () => void;
  onDelete: () => void;
  onToggleInspector: () => void;
}

export const DrawSelectionMiniBar: React.FC<DrawSelectionMiniBarProps> = ({
  selectedElements,
  viewportWidth,
  viewportHeight,
  isDark,
  inspectorOpen,
  sceneToScreen,
  onChangeStyle,
  onSwapShapeType,
  onReverseConnectors,
  onDuplicate,
  onBringToFront,
  onToggleLock,
  onDelete,
  onToggleInspector,
}) => {
  const [fillPickerOpen, setFillPickerOpen] = useState(false);
  const [showCustomFillPad, setShowCustomFillPad] = useState(false);
  const fillBtnRef = useRef<HTMLButtonElement>(null);
  const fillPopoverRef = useRef<HTMLDivElement>(null);
  const [popoverPos, setPopoverPos] = useState<{ left: number; top: number; flipUp: boolean } | null>(null);

  const selectionKey = selectedElements.map((e) => e.id).join(',');
  useEffect(() => {
    setFillPickerOpen(false);
    setShowCustomFillPad(false);
  }, [selectionKey]);

  useLayoutEffect(() => {
    if (!fillPickerOpen || !fillBtnRef.current) {
      setPopoverPos(null);
      return;
    }
    const update = () => {
      const btn = fillBtnRef.current;
      if (!btn) return;
      const rect = btn.getBoundingClientRect();
      const popW = 208;
      const popH = showCustomFillPad ? 276 : 138;
      const margin = 10;
      const left = Math.max(
        margin,
        Math.min(window.innerWidth - popW - margin, rect.left + rect.width / 2 - popW / 2)
      );
      const spaceBelow = window.innerHeight - rect.bottom;
      const flipUp = spaceBelow < popH + 14 && rect.top > popH + 14;
      const top = flipUp ? Math.max(margin, rect.top - 8) : rect.bottom + 8;
      setPopoverPos({ left, top, flipUp });
    };
    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [fillPickerOpen, showCustomFillPad]);

  useEffect(() => {
    if (!fillPickerOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (fillBtnRef.current?.contains(target) || fillPopoverRef.current?.contains(target)) {
        return;
      }
      setFillPickerOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFillPickerOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [fillPickerOpen]);

  if (selectedElements.length === 0) return null;

  const bounds = getSelectionBounds(selectedElements);
  if (!bounds) return null;

  const topLeft = sceneToScreen(bounds.x, bounds.y);
  const bottomRight = sceneToScreen(bounds.x + bounds.width, bounds.y + bounds.height);

  // Hide if the selection is completely scrolled off-screen
  if (
    bottomRight.x < 0 ||
    topLeft.x > viewportWidth ||
    bottomRight.y < 0 ||
    topLeft.y > viewportHeight
  ) {
    return null;
  }

  const primary = selectedElements[0];
  const anyLocked = selectedElements.some((el) => el.isLocked);
  const allConnectors = selectedElements.every((el) => el.type === 'arrow' || el.type === 'line');
  const hasFillableShape = selectedElements.some(
    (el) =>
      el.type === 'rectangle' ||
      el.type === 'diamond' ||
      el.type === 'ellipse' ||
      el.type === 'sticky' ||
      el.type === 'frame'
  );
  const hasGeometricShape = selectedElements.some(
    (el) => el.type === 'rectangle' || el.type === 'diamond' || el.type === 'ellipse'
  );
  const swappableShapes = selectedElements.filter(
    (el) =>
      !el.isLocked &&
      (el.type === 'rectangle' || el.type === 'diamond' || el.type === 'ellipse')
  );
  const hasSwappableShape = swappableShapes.length > 0 && Boolean(onSwapShapeType);
  const hasRoundableShape = selectedElements.some(
    (el) => el.type === 'rectangle' || el.type === 'diamond'
  );
  const isElbow = Boolean(primary.elbowed);
  const isCurved = !isElbow && Boolean(primary.curvePoint);
  const isStraight = !isElbow && !isCurved;
  const isRounded = primary.roundness !== 'sharp';
  const activeStroke = primary.strokeColor.toLowerCase();
  const isCustomStroke = !QUICK_STROKES.some((s) => s.color === activeStroke);
  const activeFill = primary.backgroundColor || 'transparent';
  const activeFillDisplay =
    activeFill === 'transparent' ? 'transparent' : resolveBgForTheme(activeFill, isDark);
  const activeFillStyle = primary.fillStyle ?? 'tint';
  const isCustomFill =
    activeFill !== 'transparent' &&
    !FILL_SWATCHES.some((s) => s.value.toLowerCase() === activeFill.toLowerCase());

  // Anchor centered above selection; flip below if too close to top toolbar
  const estimatedWidth =
    hasSwappableShape ? 448 : allConnectors ? 416 : hasFillableShape ? 356 : 284;
  const barHeight = 36;
  const minTop = 64;
  const maxTop = Math.max(minTop, viewportHeight - 92);

  let left = (topLeft.x + bottomRight.x) / 2;
  const halfW = Math.min(estimatedWidth, Math.max(220, viewportWidth - 24)) / 2;
  left = Math.max(halfW + 12, Math.min(viewportWidth - halfW - 12, left));

  let top = topLeft.y - barHeight - 16;
  if (top < minTop) {
    top = bottomRight.y + 18;
  }
  top = Math.max(minTop, Math.min(maxTop, top));

  return (
    <>
      <div
        style={{
          left: `${Math.round(left)}px`,
          top: `${Math.round(top)}px`,
          transform: 'translateX(-50%)',
        }}
        onPointerDown={(e) => e.stopPropagation()}
        className="pointer-events-auto absolute z-20 max-w-[calc(100%-24px)] flex items-center gap-0.5 px-1.5 py-1 rounded-xl bg-white/95 dark:bg-[#171b25]/95 border border-black/[0.08] dark:border-white/[0.1] shadow-[0_8px_24px_-4px_rgba(0,0,0,0.14),0_2px_6px_-1px_rgba(0,0,0,0.06)] dark:shadow-[0_12px_28px_-4px_rgba(0,0,0,0.55)] backdrop-blur-xl select-none"
      >
        {/* Quick Stroke Swatches + Lightweight Visual Custom Picker */}
        <div className="flex items-center gap-1 px-1">
          {QUICK_STROKES.map((swatch) => {
            const display = resolveStrokeForTheme(swatch.color, isDark);
            const selected = activeStroke === swatch.color;
            return (
              <button
                key={swatch.color}
                type="button"
                onClick={() => onChangeStyle({ strokeColor: swatch.color })}
                data-lumina-tooltip={`Stroke: ${swatch.label}`}
                className={`w-4 h-4 rounded-full transition-transform duration-100 active:scale-[0.88] cursor-pointer ${
                  selected
                    ? 'ring-2 ring-offset-1 ring-[#2563EB] dark:ring-[#60A5FA] ring-offset-white dark:ring-offset-[#171b25] scale-110'
                    : 'hover:scale-110 ring-1 ring-black/15 dark:ring-white/20'
                }`}
                style={{ backgroundColor: display }}
                aria-label={`Stroke ${swatch.label}`}
              />
            );
          })}
          <DrawColorPopoverButton
            value={primary.strokeColor.startsWith('#') ? primary.strokeColor : '#181b20'}
            onChange={(hex) => onChangeStyle({ strokeColor: hex })}
            title="Custom stroke color"
            ariaLabel="Custom stroke color"
            isCustomActive={isCustomStroke}
            size="sm"
            shape="circle"
          />
        </div>

        {/* Shape Fill Color Picker Trigger */}
        {hasFillableShape && (
          <>
            <div className="w-px h-4 mx-0.5 bg-black/[0.08] dark:bg-white/[0.1]" />
            <button
              ref={fillBtnRef}
              type="button"
              onClick={() => setFillPickerOpen((v) => !v)}
              data-lumina-tooltip="Fill color"
              aria-label="Fill color"
              aria-expanded={fillPickerOpen}
              className={`h-7 px-1.5 rounded-lg flex items-center gap-1 transition-all duration-100 active:scale-[0.94] cursor-pointer ${
                fillPickerOpen
                  ? 'bg-[#2563EB]/14 dark:bg-[#3B82F6]/22 text-[#2563EB] dark:text-[#60A5FA]'
                  : 'text-[#4B5563] dark:text-[#CBD5E1] hover:bg-black/[0.06] dark:hover:bg-white/[0.08]'
              }`}
            >
              <PaintBucket className="w-3.5 h-3.5 shrink-0" />
              <span
                className="w-3.5 h-3.5 rounded-[4px] border border-black/20 dark:border-white/25 shrink-0"
                style={{
                  background:
                    activeFillDisplay === 'transparent'
                      ? 'repeating-conic-gradient(#cbd5e1 0% 25%, transparent 0% 50%) 50% / 6px 6px'
                      : activeFillDisplay,
                }}
              />
            </button>
          </>
        )}

        {/* Smart Shape Swapping (Rectangle / Diamond / Ellipse) */}
        {hasSwappableShape && onSwapShapeType && (
          <>
            <div className="w-px h-4 mx-0.5 bg-black/[0.08] dark:bg-white/[0.1]" />
            <div className="flex items-center gap-0.5">
              {SWAP_SHAPES.map((item) => {
                const active = swappableShapes.every((el) => el.type === item.type);
                return (
                  <button
                    key={item.type}
                    type="button"
                    onClick={() => onSwapShapeType(item.type)}
                    data-lumina-tooltip={`Morph to ${item.label}`}
                    aria-label={`Morph to ${item.label}`}
                    aria-pressed={active}
                    className={`w-7 h-7 rounded-lg flex items-center justify-center transition-all duration-100 active:scale-[0.94] cursor-pointer ${
                      active
                        ? 'bg-[#2563EB]/14 dark:bg-[#3B82F6]/22 text-[#2563EB] dark:text-[#60A5FA]'
                        : 'text-[#4B5563] dark:text-[#CBD5E1] hover:bg-black/[0.06] dark:hover:bg-white/[0.08]'
                    }`}
                  >
                    {item.icon}
                  </button>
                );
              })}
            </div>
          </>
        )}

        <div className="w-px h-4 mx-0.5 bg-black/[0.08] dark:bg-white/[0.1]" />

        {/* Inline Connector Quick-Controls: Straight / Curved / Elbow + Flip Direction */}
        {allConnectors && !anyLocked && (
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => onChangeStyle({ elbowed: false, curved: false })}
              data-lumina-tooltip="Straight Connector"
              aria-label="Straight Connector"
              aria-pressed={isStraight}
              className={`w-7 h-7 rounded-lg flex items-center justify-center transition-all duration-100 active:scale-[0.94] cursor-pointer ${
                isStraight
                  ? 'bg-[#2563EB]/14 dark:bg-[#3B82F6]/22 text-[#2563EB] dark:text-[#60A5FA]'
                  : 'text-[#4B5563] dark:text-[#CBD5E1] hover:bg-black/[0.06] dark:hover:bg-white/[0.08]'
              }`}
            >
              <Minus className="w-3.5 h-3.5 -rotate-45" />
            </button>
            <button
              type="button"
              onClick={() => onChangeStyle({ elbowed: false, curved: true })}
              data-lumina-tooltip="Curved Connector"
              aria-label="Curved Connector"
              aria-pressed={isCurved}
              className={`w-7 h-7 rounded-lg flex items-center justify-center transition-all duration-100 active:scale-[0.94] cursor-pointer ${
                isCurved
                  ? 'bg-[#2563EB]/14 dark:bg-[#3B82F6]/22 text-[#2563EB] dark:text-[#60A5FA]'
                  : 'text-[#4B5563] dark:text-[#CBD5E1] hover:bg-black/[0.06] dark:hover:bg-white/[0.08]'
              }`}
            >
              <Spline className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onChangeStyle({ elbowed: true, curved: false })}
              data-lumina-tooltip="Elbow Connector"
              aria-label="Elbow Connector"
              aria-pressed={isElbow}
              className={`w-7 h-7 rounded-lg flex items-center justify-center transition-all duration-100 active:scale-[0.94] cursor-pointer ${
                isElbow
                  ? 'bg-[#2563EB]/14 dark:bg-[#3B82F6]/22 text-[#2563EB] dark:text-[#60A5FA]'
                  : 'text-[#4B5563] dark:text-[#CBD5E1] hover:bg-black/[0.06] dark:hover:bg-white/[0.08]'
              }`}
            >
              <CornerDownRight className="w-3.5 h-3.5" />
            </button>
            {onReverseConnectors && (
              <button
                type="button"
                onClick={onReverseConnectors}
                data-lumina-tooltip="Flip Arrow Direction"
                aria-label="Flip Arrow Direction"
                className="w-7 h-7 rounded-lg flex items-center justify-center text-[#4B5563] dark:text-[#CBD5E1] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] active:scale-[0.94] transition-all duration-100 cursor-pointer"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}

        {!allConnectors && hasRoundableShape && (
          <button
            type="button"
            onClick={() => onChangeStyle({ roundness: isRounded ? 'sharp' : 'round' })}
            data-lumina-tooltip={isRounded ? 'Switch to Sharp Corners' : 'Switch to Rounded Corners'}
            className={`w-7 h-7 rounded-lg flex items-center justify-center transition-all duration-100 active:scale-[0.94] cursor-pointer ${
              isRounded
                ? 'bg-[#2563EB]/12 dark:bg-[#3B82F6]/20 text-[#2563EB] dark:text-[#60A5FA]'
                : 'text-[#4B5563] dark:text-[#CBD5E1] hover:bg-black/[0.06] dark:hover:bg-white/[0.08]'
            }`}
          >
            <span
              className={`w-3.5 h-3.5 border-[1.75px] border-current block ${
                isRounded ? 'rounded-[4px]' : 'rounded-[1px]'
              }`}
            />
          </button>
        )}

        <button
          type="button"
          onClick={onDuplicate}
          data-lumina-tooltip="Duplicate"
          data-tooltip-shortcut="Ctrl+D"
          className="w-7 h-7 rounded-lg flex items-center justify-center text-[#4B5563] dark:text-[#CBD5E1] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] active:scale-[0.94] transition-all duration-100 cursor-pointer"
        >
          <Copy className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={onBringToFront}
          data-lumina-tooltip="Bring to Front"
          data-tooltip-shortcut="Ctrl+]"
          className="w-7 h-7 rounded-lg flex items-center justify-center text-[#4B5563] dark:text-[#CBD5E1] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] active:scale-[0.94] transition-all duration-100 cursor-pointer"
        >
          <BringToFront className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={onToggleLock}
          data-lumina-tooltip={anyLocked ? 'Unlock Selection' : 'Lock Selection'}
          data-tooltip-shortcut="Ctrl+Shift+L"
          className={`w-7 h-7 rounded-lg flex items-center justify-center active:scale-[0.94] transition-all duration-100 cursor-pointer ${
            anyLocked
              ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
              : 'text-[#4B5563] dark:text-[#CBD5E1] hover:bg-black/[0.06] dark:hover:bg-white/[0.08]'
          }`}
        >
          {anyLocked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
        </button>

        <button
          type="button"
          onClick={onToggleInspector}
          data-lumina-tooltip={inspectorOpen ? 'Hide Inspector' : 'Open Inspector'}
          data-tooltip-shortcut="I"
          className={`w-7 h-7 rounded-lg flex items-center justify-center active:scale-[0.94] transition-all duration-100 cursor-pointer ${
            inspectorOpen
              ? 'bg-[#2563EB]/12 dark:bg-[#3B82F6]/20 text-[#2563EB] dark:text-[#60A5FA]'
              : 'text-[#4B5563] dark:text-[#CBD5E1] hover:bg-black/[0.06] dark:hover:bg-white/[0.08]'
          }`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
        </button>

        <div className="w-px h-4 mx-0.5 bg-black/[0.08] dark:bg-white/[0.1]" />

        <button
          type="button"
          onClick={onDelete}
          disabled={anyLocked}
          data-lumina-tooltip="Delete"
          data-tooltip-shortcut="Del"
          className="w-7 h-7 rounded-lg flex items-center justify-center text-rose-600 dark:text-rose-400 hover:bg-rose-500/12 active:scale-[0.94] disabled:opacity-35 disabled:pointer-events-none transition-all duration-100 cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>

      {fillPickerOpen &&
        hasFillableShape &&
        popoverPos &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={fillPopoverRef}
            onPointerDown={(e) => e.stopPropagation()}
            style={{
              position: 'fixed',
              left: `${Math.round(popoverPos.left)}px`,
              top: `${Math.round(popoverPos.top)}px`,
              transform: popoverPos.flipUp ? 'translateY(-100%)' : undefined,
              width: 208,
            }}
            className="z-[9999] rounded-xl bg-white/98 dark:bg-[#171b25]/98 border border-black/[0.09] dark:border-white/[0.11] shadow-[0_12px_30px_-6px_rgba(15,23,42,0.2)] dark:shadow-[0_14px_34px_-6px_rgba(0,0,0,0.65)] backdrop-blur-xl p-2.5 space-y-2 select-none"
          >
            <div className="grid grid-cols-7 gap-1.5">
              {FILL_SWATCHES.map((swatch) => {
                const isSelected = activeFill.toLowerCase() === swatch.value.toLowerCase();
                return (
                  <button
                    key={swatch.value}
                    type="button"
                    onClick={() => {
                      const patch: Partial<StyleConfig> = { backgroundColor: swatch.value };
                      if (
                        swatch.kind === 'solid' &&
                        activeFill === 'transparent' &&
                        activeFillStyle === 'tint'
                      ) {
                        patch.fillStyle = 'solid';
                      }
                      onChangeStyle(patch);
                    }}
                    title={swatch.label}
                    aria-label={`Fill ${swatch.label}`}
                    className={`w-[22px] h-[22px] rounded-md border cursor-pointer transition-transform ${
                      isSelected
                        ? 'ring-2 ring-[#2563EB] dark:ring-[#60A5FA] ring-offset-1 dark:ring-offset-[#171b25] scale-105'
                        : 'border-black/15 dark:border-white/15 hover:scale-105'
                    }`}
                    style={{
                      background:
                        swatch.value === 'transparent'
                          ? 'repeating-conic-gradient(#cbd5e1 0% 25%, transparent 0% 50%) 50% / 7px 7px'
                          : swatch.value,
                    }}
                  />
                );
              })}
              <button
                type="button"
                onClick={() => setShowCustomFillPad((v) => !v)}
                title="Custom fill color"
                aria-label="Custom fill color"
                aria-expanded={showCustomFillPad}
                style={{ background: RAINBOW_CONIC }}
                className={`w-[22px] h-[22px] rounded-md border relative inline-flex items-center justify-center cursor-pointer transition-transform ${
                  showCustomFillPad || isCustomFill
                    ? 'ring-2 ring-[#2563EB] dark:ring-[#60A5FA] ring-offset-1 dark:ring-offset-[#171b25] scale-105 border-white/60'
                    : 'border-black/15 dark:border-white/20 hover:scale-105'
                }`}
              >
                {isCustomFill && activeFill.startsWith('#') && (
                  <span
                    style={{ backgroundColor: activeFill }}
                    className="w-2.5 h-2.5 rounded-[2px] ring-1 ring-white"
                  />
                )}
              </button>
            </div>

            {showCustomFillPad && (
              <div className="pt-1 border-t border-black/[0.06] dark:border-white/[0.07]">
                <DrawColorPad
                  value={activeFill.startsWith('#') ? activeFill : '#2563eb'}
                  onChange={(hex) => {
                    const patch: Partial<StyleConfig> = { backgroundColor: hex };
                    if (activeFill === 'transparent' && activeFillStyle === 'tint') {
                      patch.fillStyle = 'solid';
                    }
                    onChangeStyle(patch);
                  }}
                />
              </div>
            )}

            {hasGeometricShape && activeFill !== 'transparent' && (
              <div className="pt-1 border-t border-black/[0.06] dark:border-white/[0.07]">
                <div className="p-0.5 rounded-[7px] bg-black/[0.04] dark:bg-white/[0.06] grid grid-cols-4 gap-0.5">
                  {FILL_STYLE_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => onChangeStyle({ fillStyle: opt.value })}
                      className={`h-[22px] rounded-[5px] text-[10px] font-medium transition-colors cursor-pointer ${
                        activeFillStyle === opt.value
                          ? 'bg-[#2563EB] text-white dark:bg-[#3B82F6] shadow-2xs'
                          : 'text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.06] dark:hover:bg-white/[0.08]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>,
          document.body
        )}
    </>
  );
};
