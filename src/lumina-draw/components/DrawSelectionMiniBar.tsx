import React from 'react';
import {
  ArrowLeftRight,
  BringToFront,
  Circle,
  Copy,
  CornerDownRight,
  Diamond,
  Lock,
  Minus,
  SlidersHorizontal,
  Spline,
  Square,
  Trash2,
  Unlock,
} from 'lucide-react';
import { resolveStrokeForTheme } from '../constants/defaults';
import type { SwappableShapeType } from '../geometry/align';
import { getSelectionBounds } from '../geometry/math';
import type { DrawElement, Point, StyleConfig } from '../types/draw';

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

  // Anchor centered above selection; flip below if too close to top toolbar
  const estimatedWidth =
    hasSwappableShape ? 388 : allConnectors ? 396 : hasRoundableShape ? 296 : 264;
  const barHeight = 36;
  const minTop = 64;
  const maxTop = Math.max(minTop, viewportHeight - 92);

  let left = (topLeft.x + bottomRight.x) / 2;
  const halfW = estimatedWidth / 2;
  left = Math.max(halfW + 12, Math.min(viewportWidth - halfW - 12, left));

  let top = topLeft.y - barHeight - 16;
  if (top < minTop) {
    top = bottomRight.y + 18;
  }
  top = Math.max(minTop, Math.min(maxTop, top));

  return (
    <div
      style={{
        left: `${Math.round(left)}px`,
        top: `${Math.round(top)}px`,
        transform: 'translateX(-50%)',
      }}
      onPointerDown={(e) => e.stopPropagation()}
      className="pointer-events-auto absolute z-20 flex items-center gap-0.5 px-1.5 py-1 rounded-xl bg-white/95 dark:bg-[#171b25]/95 border border-black/[0.08] dark:border-white/[0.1] shadow-[0_8px_24px_-4px_rgba(0,0,0,0.14),0_2px_6px_-1px_rgba(0,0,0,0.06)] dark:shadow-[0_12px_28px_-4px_rgba(0,0,0,0.55)] backdrop-blur-xl select-none"
    >
      {/* Quick Stroke Swatches */}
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
      </div>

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
  );
};
