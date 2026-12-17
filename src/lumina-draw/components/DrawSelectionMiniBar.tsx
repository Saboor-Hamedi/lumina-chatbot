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
  RotateCw,
  SlidersHorizontal,
  Spline,
  Square,
  Trash2,
  Unlock,
} from 'lucide-react';
import type { SwappableShapeType } from '../geometry/align';
import { getSelectionBounds } from '../geometry/math';
import type { DrawElement, Point, StyleConfig } from '../types/draw';
import { DrawColorPicker } from './DrawColorPicker';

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
  onRotateSelection?: (deltaDeg: number) => void;
  onUpdateTableStructure?: (elementId: string, action: 'addRow' | 'removeRow' | 'addCol' | 'removeCol' | 'toggleHeader') => void;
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
  onRotateSelection,
  onUpdateTableStructure,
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

  const selectionKey = selectedElements.map((e) => e.id).join(',');
  const primary = selectedElements[0];
  const anyLocked = selectedElements.some((el) => el.isLocked);
  const allConnectors = selectedElements.every((el) => el.type === 'arrow' || el.type === 'line');
  const allStickies = selectedElements.every((el) => el.type === 'sticky');
  const isGeometricType = (t: DrawElement['type']) =>
    t === 'rectangle' ||
    t === 'diamond' ||
    t === 'ellipse' ||
    t === 'triangle' ||
    t === 'cylinder' ||
    t === 'parallelogram' ||
    t === 'pill' ||
    t === 'cloud' ||
    t === 'callout';

  const hasFillableShape = selectedElements.some(
    (el) =>
      isGeometricType(el.type) ||
      el.type === 'sticky' ||
      el.type === 'frame' ||
      el.type === 'table'
  );
  const hasGeometricShape = selectedElements.some((el) => isGeometricType(el.type));
  const swappableShapes = selectedElements.filter((el) => !el.isLocked && isGeometricType(el.type));
  const hasSwappableShape = swappableShapes.length > 0 && Boolean(onSwapShapeType);
  const singleTable =
    selectedElements.length === 1 && primary.type === 'table' && !primary.isLocked ? primary : null;
  const hasRoundableShape = selectedElements.some(
    (el) =>
      el.type === 'rectangle' ||
      el.type === 'diamond' ||
      el.type === 'triangle' ||
      el.type === 'parallelogram' ||
      el.type === 'callout' ||
      el.type === 'table'
  );
  const isElbow = Boolean(primary.elbowed);
  const isCurved = !isElbow && Boolean(primary.curvePoint);
  const isStraight = !isElbow && !isCurved;
  const isRounded = primary.roundness !== 'sharp';
  const activeFill = primary.backgroundColor || 'transparent';
  const activeFillStyle = primary.fillStyle ?? 'tint';

  // Anchor centered cleanly ABOVE the top rotate handle (which sits at topLeft.y - 30);
  // flip below selection if too close to the top toolbar.
  const estimatedWidth =
    hasSwappableShape ? 386 : allConnectors ? 324 : hasFillableShape ? 306 : 260;
  const barHeight = 36;
  const minTop = 64;
  const maxTop = Math.max(minTop, viewportHeight - 92);

  let left = (topLeft.x + bottomRight.x) / 2;
  const halfW = Math.min(estimatedWidth, Math.max(200, viewportWidth - 24)) / 2;
  left = Math.max(halfW + 12, Math.min(viewportWidth - halfW - 12, left));

  let top = topLeft.y - barHeight - 48;
  if (top < minTop) {
    top = bottomRight.y + 20;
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
      className="pointer-events-auto absolute z-20 max-w-[calc(100%-24px)] flex items-center gap-0.5 px-1.5 py-1 rounded-xl bg-white/95 dark:bg-[#171b25]/95 border border-black/[0.08] dark:border-white/[0.1] shadow-[0_8px_24px_-4px_rgba(0,0,0,0.14),0_2px_6px_-1px_rgba(0,0,0,0.06)] dark:shadow-[0_12px_28px_-4px_rgba(0,0,0,0.55)] backdrop-blur-xl select-none"
    >
      {/* Unified Standalone Stroke & Fill Color Pickers */}
      {!allStickies && (
        <DrawColorPicker
          mode="stroke"
          variant="icon"
          value={primary.strokeColor}
          isDark={isDark}
          closeTriggerKey={selectionKey}
          onChange={(hex) => onChangeStyle({ strokeColor: hex })}
        />
      )}

      {hasFillableShape && (
        <DrawColorPicker
          mode="fill"
          variant="icon"
          label={allStickies ? 'Paper' : 'Fill'}
          value={activeFill}
          isDark={isDark}
          fillStyle={activeFillStyle}
          showFillStyles={hasGeometricShape}
          closeTriggerKey={selectionKey}
          onChangeFillStyle={(fill) => onChangeStyle({ fillStyle: fill })}
          onChange={(color, meta) => {
            const patch: Partial<StyleConfig> = { backgroundColor: color };
            if (
              (meta?.kind === 'solid' || meta?.kind === 'custom') &&
              activeFill === 'transparent' &&
              activeFillStyle === 'tint'
            ) {
              patch.fillStyle = 'solid';
            }
            onChangeStyle(patch);
          }}
        />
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

      {/* Quick Table Row / Column Controls */}
      {singleTable && onUpdateTableStructure && (
        <>
          <div className="w-px h-4 mx-0.5 bg-black/[0.08] dark:bg-white/[0.1]" />
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => onUpdateTableStructure(singleTable.id, 'addRow')}
              data-lumina-tooltip="Add Table Row"
              className="h-7 px-1.5 rounded-lg text-[10px] font-semibold text-[#4B5563] dark:text-[#CBD5E1] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] cursor-pointer"
            >
              +Row
            </button>
            <button
              type="button"
              onClick={() => onUpdateTableStructure(singleTable.id, 'addCol')}
              data-lumina-tooltip="Add Table Column"
              className="h-7 px-1.5 rounded-lg text-[10px] font-semibold text-[#4B5563] dark:text-[#CBD5E1] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] cursor-pointer"
            >
              +Col
            </button>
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

      {!allConnectors && !anyLocked && onRotateSelection && (
        <button
          type="button"
          onClick={() => onRotateSelection(90)}
          data-lumina-tooltip="Rotate 90° CW"
          aria-label="Rotate 90° clockwise"
          className="w-7 h-7 rounded-lg flex items-center justify-center text-[#4B5563] dark:text-[#CBD5E1] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] active:scale-[0.94] transition-all duration-100 cursor-pointer"
        >
          <RotateCw className="w-3.5 h-3.5" />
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
