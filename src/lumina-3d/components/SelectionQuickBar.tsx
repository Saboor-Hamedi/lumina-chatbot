import React from 'react';
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  BringToFront,
  Copy,
  Edit3,
  Group,
  Hexagon,
  Lightbulb,
  Move,
  RotateCw,
  Scale3d,
  SendToBack,
  Trash2,
  Ungroup,
  Upload,
} from 'lucide-react';
import { DrawColorPicker } from '../../lumina-draw/components/DrawColorPicker';
import type { SceneObject3D, TransformToolMode } from '../sceneTypes';
import { FLOATING_CARD_CLS, STUDIO3D_SWATCHES } from '../utils/workspaceHelpers';

export interface SelectionQuickBarProps {
  selectedObj: SceneObject3D | null;
  selectedObjects: SceneObject3D[];
  primarySelectedId: string | null;
  canGroupSelection: boolean;
  hasGroupedSelection: boolean;
  selectionAnchor: { x: number; y: number; visible: boolean };
  stageSize: { width: number; height: number };
  toolMode: TransformToolMode;
  isDark: boolean;
  onEditText: (id: string) => void;
  onReplacePhoto: (id: string) => void;
  onGroupSelection: () => void;
  onUngroupSelection: () => void;
  onSetToolMode: (mode: TransformToolMode) => void;
  onCameraNudge: (dir: 'left' | 'right' | 'front' | 'back') => void;
  onDepthStack: (dir: 'front' | 'back') => void;
  onPreviewColor: (hex: string) => void;
  onChangeColor: (hex: string, coalesce: boolean) => void;
  onToggleLight: () => void;
  onOpenBlobIconStyle: () => void;
  onSitOnFloor: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}

export const SelectionQuickBar: React.FC<SelectionQuickBarProps> = ({
  selectedObj,
  selectedObjects,
  primarySelectedId,
  canGroupSelection,
  hasGroupedSelection,
  selectionAnchor,
  stageSize,
  toolMode,
  isDark,
  onEditText,
  onReplacePhoto,
  onGroupSelection,
  onUngroupSelection,
  onSetToolMode,
  onCameraNudge,
  onDepthStack,
  onPreviewColor,
  onChangeColor,
  onToggleLight,
  onOpenBlobIconStyle,
  onSitOnFloor,
  onDuplicate,
  onDelete,
}) => (
  <div
    onPointerDown={(e) => e.stopPropagation()}
    style={{
      left: Math.max(
        Math.min(185, stageSize.width * 0.48),
        Math.min(stageSize.width - Math.min(185, stageSize.width * 0.48), selectionAnchor.x)
      ),
      top: Math.max(88, Math.min(stageSize.height - 66, selectionAnchor.y)),
      transform: 'translate(-50%, calc(-100% - 10px))',
    }}
    className={`absolute z-20 h-7 px-1 rounded-[9px] max-w-[calc(100%-16px)] overflow-x-auto [scrollbar-width:none] flex items-center gap-0.5 ${FLOATING_CARD_CLS}`}
  >
    {selectedObjects.length === 1 && selectedObj?.kind === 'text' && (
      <>
        <button
          type="button"
          onClick={() => onEditText(selectedObj.id)}
          className="h-5 px-1.5 rounded-[5px] bg-[#2563EB]/10 hover:bg-[#2563EB]/20 text-[#2563EB] dark:text-[#60A5FA] text-[10.5px] font-semibold inline-flex items-center gap-1 cursor-pointer"
        >
          <Edit3 className="w-3 h-3" />
          <span>Edit</span>
        </button>
        <div className="w-px h-3.5 bg-black/[0.08] dark:bg-white/[0.1] mx-0.5" />
      </>
    )}
    {selectedObjects.length === 1 && selectedObj?.kind === 'photo' && (
      <>
        <button
          type="button"
          onClick={() => onReplacePhoto(selectedObj.id)}
          className="h-5 px-1.5 rounded-[5px] bg-[#2563EB]/10 hover:bg-[#2563EB]/20 text-[#2563EB] dark:text-[#60A5FA] text-[10.5px] font-semibold inline-flex items-center gap-1 cursor-pointer"
        >
          <Upload className="w-3 h-3" />
          <span>Photo</span>
        </button>
        <div className="w-px h-3.5 bg-black/[0.08] dark:bg-white/[0.1] mx-0.5" />
      </>
    )}
    {selectedObjects.length > 1 && (
      <>
        <span className="px-1 text-[10px] font-semibold text-[#2563EB] dark:text-[#60A5FA] tabular-nums whitespace-nowrap">
          {selectedObjects.length}
        </span>
        {canGroupSelection && (
          <button
            type="button"
            onClick={onGroupSelection}
            title="Group selected objects (Ctrl+G)"
            className="h-5 px-1.5 rounded-[5px] bg-[#2563EB]/10 hover:bg-[#2563EB]/20 text-[#2563EB] dark:text-[#60A5FA] text-[10px] font-semibold inline-flex items-center gap-0.5 cursor-pointer"
          >
            <Group className="w-3 h-3" />
            <span>Group</span>
          </button>
        )}
        {hasGroupedSelection && (
          <button
            type="button"
            onClick={onUngroupSelection}
            title="Ungroup objects (Ctrl+Shift+G)"
            className="h-5 px-1.5 rounded-[5px] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] text-[#475569] dark:text-[#CBD5E1] text-[10px] font-medium inline-flex items-center gap-0.5 cursor-pointer"
          >
            <Ungroup className="w-3 h-3" />
            <span>Ungroup</span>
          </button>
        )}
        <div className="w-px h-3.5 bg-black/[0.08] dark:bg-white/[0.1] mx-0.5" />
      </>
    )}

    <button
      type="button"
      onClick={() => onSetToolMode('translate')}
      title="Move (G · Drag object, Alt+Drag = Front/Back)"
      className={`h-5 w-5 rounded-[5px] inline-flex items-center justify-center cursor-pointer transition-colors ${
        toolMode === 'translate' || toolMode === 'select'
          ? 'bg-[#2563EB] text-white'
          : 'hover:bg-black/[0.06] dark:hover:bg-white/[0.08] text-[#475569] dark:text-[#CBD5E1]'
      }`}
    >
      <Move className="w-3 h-3" />
    </button>
    <button
      type="button"
      onClick={() => onSetToolMode('rotate')}
      title="Rotate (R · Drag object to turn & tilt)"
      className={`h-5 w-5 rounded-[5px] inline-flex items-center justify-center cursor-pointer transition-colors ${
        toolMode === 'rotate'
          ? 'bg-[#2563EB] text-white'
          : 'hover:bg-black/[0.06] dark:hover:bg-white/[0.08] text-[#475569] dark:text-[#CBD5E1]'
      }`}
    >
      <RotateCw className="w-3 h-3" />
    </button>
    <button
      type="button"
      onClick={() => onSetToolMode('scale')}
      title="Scale (S · Drag object to resize)"
      className={`h-5 w-5 rounded-[5px] inline-flex items-center justify-center cursor-pointer transition-colors ${
        toolMode === 'scale'
          ? 'bg-[#2563EB] text-white'
          : 'hover:bg-black/[0.06] dark:hover:bg-white/[0.08] text-[#475569] dark:text-[#CBD5E1]'
      }`}
    >
      <Scale3d className="w-3 h-3" />
    </button>

    <div className="w-px h-3.5 bg-black/[0.08] dark:bg-white/[0.1] mx-0.5" />

    <button
      type="button"
      onClick={() => onCameraNudge('left')}
      title="Move Left (←)"
      className="h-5 w-5 rounded-[5px] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] text-[#475569] dark:text-[#CBD5E1] inline-flex items-center justify-center cursor-pointer"
    >
      <ArrowLeft className="w-3 h-3" />
    </button>
    <button
      type="button"
      onClick={() => onCameraNudge('right')}
      title="Move Right (→)"
      className="h-5 w-5 rounded-[5px] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] text-[#475569] dark:text-[#CBD5E1] inline-flex items-center justify-center cursor-pointer"
    >
      <ArrowRight className="w-3 h-3" />
    </button>
    <button
      type="button"
      onClick={(e) => {
        if (e.shiftKey) onDepthStack('back');
        else onCameraNudge('back');
      }}
      title="Push Back ([ · Shift+Click = Send Behind)"
      className="h-5 w-5 rounded-[5px] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] text-[#475569] dark:text-[#CBD5E1] inline-flex items-center justify-center cursor-pointer"
    >
      <SendToBack className="w-3 h-3" />
    </button>
    <button
      type="button"
      onClick={(e) => {
        if (e.shiftKey) onDepthStack('front');
        else onCameraNudge('front');
      }}
      title="Push Front (] · Shift+Click = Bring in Front)"
      className="h-5 w-5 rounded-[5px] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] text-[#475569] dark:text-[#CBD5E1] inline-flex items-center justify-center cursor-pointer"
    >
      <BringToFront className="w-3 h-3" />
    </button>

    <div className="w-px h-3.5 bg-black/[0.08] dark:bg-white/[0.1] mx-0.5" />

    {selectedObj && (
      <DrawColorPicker
        mode="fill"
        variant="dot"
        value={selectedObj.color}
        isDark={isDark}
        swatches={STUDIO3D_SWATCHES}
        label="Face"
        tooltip="Color"
        closeTriggerKey={primarySelectedId ?? 'none'}
        onChange={(hex, meta) => {
          if (hex && hex !== 'transparent') {
            if (meta?.kind === 'custom') onPreviewColor(hex);
            onChangeColor(hex, meta?.kind === 'custom');
          }
        }}
      />
    )}
    {selectedObj && selectedObj.kind !== 'photo' && (
      <button
        type="button"
        onClick={onToggleLight}
        title={
          selectedObj.lightOn
            ? 'Turn Light OFF'
            : 'Turn Light ON (illuminates nearby 3D objects)'
        }
        className={`h-5 w-5 rounded-[5px] inline-flex items-center justify-center cursor-pointer transition-colors ${
          selectedObj.lightOn
            ? 'bg-amber-400/25 text-amber-500 dark:text-amber-300'
            : 'hover:bg-black/[0.06] dark:hover:bg-white/[0.08] text-[#475569] dark:text-[#CBD5E1]'
        }`}
      >
        <Lightbulb className="w-3 h-3" />
      </button>
    )}
    {selectedObjects.length === 1 &&
      selectedObj &&
      (selectedObj.shape === 'blob' ||
        (selectedObj.kind === 'emblem' && selectedObj.emblemId === 'blob')) && (
        <button
          type="button"
          onClick={onOpenBlobIconStyle}
          title="Turn Blob into 3D Icon or mount icon on Blob"
          className="h-5 px-1.5 rounded-[5px] bg-[#2563EB]/10 hover:bg-[#2563EB]/20 text-[#2563EB] dark:text-[#60A5FA] text-[10px] font-semibold inline-flex items-center gap-0.5 cursor-pointer whitespace-nowrap"
        >
          <Hexagon className="w-2.5 h-2.5" />
          <span>Icon</span>
        </button>
      )}
    <button
      type="button"
      onClick={onSitOnFloor}
      title="Sit on Floor"
      className="h-5 w-5 rounded-[5px] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] text-[#475569] dark:text-[#CBD5E1] inline-flex items-center justify-center cursor-pointer"
    >
      <ArrowDownToLine className="w-3 h-3" />
    </button>
    <button
      type="button"
      onClick={onDuplicate}
      title="Duplicate (Ctrl+D)"
      className="h-5 w-5 rounded-[5px] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] text-[#475569] dark:text-[#CBD5E1] inline-flex items-center justify-center cursor-pointer"
    >
      <Copy className="w-3 h-3" />
    </button>
    <button
      type="button"
      onClick={onDelete}
      title="Delete (Del)"
      className="h-5 w-5 rounded-[5px] hover:bg-rose-500/15 text-rose-500 inline-flex items-center justify-center cursor-pointer"
    >
      <Trash2 className="w-3 h-3" />
    </button>
  </div>
);
