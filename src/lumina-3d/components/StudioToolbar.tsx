import React from 'react';
import {
  Box,
  ChevronDown,
  Circle,
  Hand,
  Hexagon,
  ImagePlus,
  Magnet,
  MousePointer,
  Move,
  Package,
  RotateCw,
  Scale3d,
  Scan,
  Shapes,
  SunMedium,
  Type,
} from 'lucide-react';
import { DrawColorPicker } from '../../lumina-draw/components/DrawColorPicker';
import type { SceneObject3D, TransformToolMode } from '../sceneTypes';
import { FLOATING_CARD_CLS, STUDIO3D_SWATCHES, toolBtnCls } from '../utils/workspaceHelpers';

export interface StudioToolbarProps {
  toolMode: TransformToolMode;
  boxSelectMode: boolean;
  snapToGrid: boolean;
  openMenu: null | 'canvas' | 'export' | 'shapes' | 'emblems';
  selectedObj: SceneObject3D | null;
  primarySelectedId: string | null;
  isDark: boolean;
  shapesBtnRef: React.RefObject<HTMLButtonElement | null>;
  emblemsBtnRef: React.RefObject<HTMLButtonElement | null>;
  onSetToolMode: (mode: TransformToolMode) => void;
  onToggleBoxSelectMode: () => void;
  onAddBox: () => void;
  onAddSphere: () => void;
  onAddText: () => void;
  onAddLight: () => void;
  onTriggerPhotoUpload: () => void;
  onTriggerModelUpload: () => void;
  onToggleMenu: (menu: 'shapes' | 'emblems') => void;
  onToggleSnapToGrid: () => void;
  onPreviewFaceColor: (hex: string) => void;
  onChangeFaceColor: (hex: string, coalesce: boolean) => void;
}

export const StudioToolbar: React.FC<StudioToolbarProps> = ({
  toolMode,
  boxSelectMode,
  snapToGrid,
  openMenu,
  selectedObj,
  primarySelectedId,
  isDark,
  shapesBtnRef,
  emblemsBtnRef,
  onSetToolMode,
  onToggleBoxSelectMode,
  onAddBox,
  onAddSphere,
  onAddText,
  onAddLight,
  onTriggerPhotoUpload,
  onTriggerModelUpload,
  onToggleMenu,
  onToggleSnapToGrid,
  onPreviewFaceColor,
  onChangeFaceColor,
}) => (
  <div className="pointer-events-none absolute top-3 inset-x-3 z-20 flex justify-center">
    <div
      onPointerDown={(e) => e.stopPropagation()}
      className={`pointer-events-auto flex items-center gap-0.5 px-1.5 py-1 rounded-[14px] overflow-x-auto max-w-full [scrollbar-width:none] ${FLOATING_CARD_CLS}`}
      role="toolbar"
      aria-label="3D Canvas tools"
    >
      <button
        type="button"
        onClick={() => onSetToolMode('select')}
        data-lumina-tooltip="Select (Shift+Click multi-select · Shift+Drag box select)"
        data-tooltip-shortcut="V"
        aria-label="Select"
        className={toolBtnCls(toolMode === 'select' && !boxSelectMode)}
      >
        <MousePointer className="w-4 h-4" strokeWidth={1.8} />
      </button>
      <button
        type="button"
        onClick={onToggleBoxSelectMode}
        data-lumina-tooltip="Box Multi-Select (Drag marquee across objects · or hold Shift+Drag anytime)"
        aria-label="Box Multi-Select"
        className={toolBtnCls(boxSelectMode)}
      >
        <Scan className="w-4 h-4" strokeWidth={1.8} />
      </button>
      <button
        type="button"
        onClick={() => onSetToolMode('orbit')}
        data-lumina-tooltip="Orbit Camera Hand"
        data-tooltip-shortcut="H"
        aria-label="Orbit Hand"
        className={toolBtnCls(toolMode === 'orbit')}
      >
        <Hand className="w-4 h-4" strokeWidth={1.8} />
      </button>

      <div className="w-px h-5 shrink-0 bg-black/[0.08] dark:bg-white/[0.08] mx-0.5" />

      <button
        type="button"
        onClick={() => onSetToolMode('translate')}
        data-lumina-tooltip="Move (Drag object · Smart Snap Guides active when Grid Snap is OFF)"
        data-tooltip-shortcut="G"
        aria-label="Move"
        className={toolBtnCls(toolMode === 'translate')}
      >
        <Move className="w-4 h-4" strokeWidth={1.8} />
      </button>
      <button
        type="button"
        onClick={() => onSetToolMode('rotate')}
        data-lumina-tooltip="Rotate (Drag object to Turn & Tilt · Alt+Drag = Roll)"
        data-tooltip-shortcut="R"
        aria-label="Rotate"
        className={toolBtnCls(toolMode === 'rotate')}
      >
        <RotateCw className="w-4 h-4" strokeWidth={1.8} />
      </button>
      <button
        type="button"
        onClick={() => onSetToolMode('scale')}
        data-lumina-tooltip="Scale (Drag object to Resize)"
        data-tooltip-shortcut="S"
        aria-label="Scale"
        className={toolBtnCls(toolMode === 'scale')}
      >
        <Scale3d className="w-4 h-4" strokeWidth={1.8} />
      </button>

      <div className="w-px h-5 shrink-0 bg-black/[0.08] dark:bg-white/[0.08] mx-0.5" />

      <button
        type="button"
        onClick={onAddBox}
        data-lumina-tooltip="Add 3D Cube"
        data-tooltip-shortcut="B"
        aria-label="Add 3D Cube"
        className={toolBtnCls(false)}
      >
        <Box className="w-4 h-4" strokeWidth={1.8} />
      </button>
      <button
        type="button"
        onClick={onAddSphere}
        data-lumina-tooltip="Add 3D Sphere"
        data-tooltip-shortcut="O"
        aria-label="Add 3D Sphere"
        className={toolBtnCls(false)}
      >
        <Circle className="w-4 h-4" strokeWidth={1.8} />
      </button>

      <button
        ref={shapesBtnRef}
        type="button"
        onClick={() => onToggleMenu('shapes')}
        data-lumina-tooltip="More 3D Shapes, Organic Blob & Badges"
        aria-label="More 3D shapes"
        className={`h-8 px-1.5 shrink-0 rounded-lg flex items-center justify-center gap-0.5 transition-colors cursor-pointer ${
          openMenu === 'shapes'
            ? 'bg-black/[0.07] dark:bg-white/[0.1] text-[#181B20] dark:text-[#ECEFF4]'
            : 'text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.05] dark:hover:bg-white/[0.07]'
        }`}
      >
        <Shapes className="w-4 h-4" strokeWidth={1.8} />
        <ChevronDown className="w-2.5 h-2.5 opacity-75" />
      </button>

      <div className="w-px h-5 shrink-0 bg-black/[0.08] dark:bg-white/[0.08] mx-0.5" />

      <button
        type="button"
        onClick={onAddText}
        data-lumina-tooltip="Add 3D Text (opens slim inline editor)"
        data-tooltip-shortcut="T"
        aria-label="Add 3D Text"
        className={toolBtnCls(false)}
      >
        <Type className="w-4 h-4" strokeWidth={1.8} />
      </button>

      <button
        type="button"
        onClick={onTriggerPhotoUpload}
        data-lumina-tooltip="Add 3D Photo (or Drop / Ctrl+V any image)"
        data-tooltip-shortcut="P"
        aria-label="Add 3D Photo"
        className={toolBtnCls(false)}
      >
        <ImagePlus className="w-4 h-4" strokeWidth={1.8} />
      </button>

      <button
        type="button"
        onClick={onTriggerModelUpload}
        data-lumina-tooltip="Import 3D Model (.GLB / .GLTF · or drag & drop onto stage)"
        aria-label="Import 3D Model"
        className={toolBtnCls(false)}
      >
        <Package className="w-4 h-4" strokeWidth={1.8} />
      </button>

      <button
        type="button"
        onClick={onAddLight}
        data-lumina-tooltip="Add Movable 3D Studio Light (Point · Spot · Softbox)"
        aria-label="Add 3D Studio Light"
        className={toolBtnCls(false)}
      >
        <SunMedium className="w-4 h-4 text-amber-500" strokeWidth={1.8} />
      </button>

      <button
        ref={emblemsBtnRef}
        type="button"
        onClick={() => onToggleMenu('emblems')}
        data-lumina-tooltip="3D Icons, Lights, Blobs & Upload SVG"
        aria-label="3D Icons, Lights, Blobs & SVG"
        className={`h-8 px-2 shrink-0 rounded-lg flex items-center justify-center gap-1 transition-colors cursor-pointer ${
          openMenu === 'emblems'
            ? 'bg-black/[0.07] dark:bg-white/[0.1] text-[#181B20] dark:text-[#ECEFF4]'
            : 'text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.05] dark:hover:bg-white/[0.07]'
        }`}
      >
        <Hexagon className="w-4 h-4 shrink-0" strokeWidth={1.8} />
        <span className="text-[11px] font-medium hidden sm:inline">Icons</span>
        <ChevronDown className="w-2.5 h-2.5 opacity-75 shrink-0" />
      </button>

      <div className="w-px h-5 shrink-0 bg-black/[0.08] dark:bg-white/[0.08] mx-0.5" />

      <button
        type="button"
        onClick={onToggleSnapToGrid}
        data-lumina-tooltip={
          snapToGrid
            ? 'Grid Snap ON (0.25 / 15° · Turn OFF for Smart Object Snap Guides)'
            : 'Smart Object Snap Guides Active (Click for Grid Snap)'
        }
        data-tooltip-shortcut="M"
        aria-label="Snap to Grid"
        className={toolBtnCls(snapToGrid)}
      >
        <Magnet className="w-4 h-4" strokeWidth={1.8} />
      </button>

      <DrawColorPicker
        mode="fill"
        variant="icon"
        value={selectedObj?.color ?? '#2563EB'}
        isDark={isDark}
        swatches={STUDIO3D_SWATCHES}
        disabled={!selectedObj}
        label="Face"
        tooltip={selectedObj ? 'Color' : 'Select object'}
        closeTriggerKey={primarySelectedId ?? 'none'}
        onChange={(hex, meta) => {
          if (hex && hex !== 'transparent') {
            if (meta?.kind === 'custom') onPreviewFaceColor(hex);
            onChangeFaceColor(hex, meta?.kind === 'custom');
          }
        }}
      />
    </div>
  </div>
);
