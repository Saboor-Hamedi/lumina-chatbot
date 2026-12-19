import React from 'react';
import {
  AlignCenterHorizontal,
  AlignHorizontalSpaceAround,
  ArrowDown,
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  BringToFront,
  ChevronDown,
  Compass,
  CopyPlus,
  FlipHorizontal2,
  Globe,
  RotateCcw,
  SendToBack,
} from 'lucide-react';
import type { ObjectClonerMode, SceneObject3D, TransformToolMode } from '../sceneTypes';
import { miniSegCls, NUM_INPUT_CLS } from '../utils/workspaceHelpers';

export interface InspectorMoveTabProps {
  selectedObj: SceneObject3D;
  selectedCount: number;
  toolMode: TransformToolMode;
  gizmoSpace: 'world' | 'local';
  showExactNumbers: boolean;
  onSetToolMode: (mode: TransformToolMode) => void;
  onToggleGizmoSpace: () => void;
  onToggleExactNumbers: () => void;
  onUpdateSelected: (patch: Partial<SceneObject3D>, coalesce?: boolean) => void;
  onCameraNudge: (dir: 'left' | 'right' | 'up' | 'down' | 'front' | 'back') => void;
  onDepthStack: (dir: 'front' | 'back') => void;
  onRotateDelta: (deltaDeg: [number, number, number]) => void;
  onScaleDelta: (factor: number) => void;
  onSitOnFloor: () => void;
  onAlignX: () => void;
  onDistributeX: () => void;
  onMirrorX: () => void;
  onAutoLayout: (mode: 'center' | 'stack' | 'row' | 'grid') => void;
  onSpreadZ: (factor: number) => void;
  onBakeCloner?: () => void;
}

export const InspectorMoveTab: React.FC<InspectorMoveTabProps> = ({
  selectedObj,
  selectedCount,
  toolMode,
  gizmoSpace,
  showExactNumbers,
  onSetToolMode,
  onToggleGizmoSpace,
  onToggleExactNumbers,
  onUpdateSelected,
  onCameraNudge,
  onDepthStack,
  onRotateDelta,
  onScaleDelta,
  onSitOnFloor,
  onAlignX,
  onDistributeX,
  onMirrorX,
  onAutoLayout,
  onSpreadZ,
  onBakeCloner,
}) => (
  <div className="space-y-2.5">
    {/* Gizmo Mode + World/Local Space */}
    <div className="flex items-center gap-1">
      <div className="flex-1 grid grid-cols-3 gap-0.5 p-0.5 rounded-[7px] bg-black/[0.04] dark:bg-white/[0.05]">
        <button
          type="button"
          onClick={() => onSetToolMode('translate')}
          className={miniSegCls(toolMode === 'translate' || toolMode === 'select')}
        >
          Move
        </button>
        <button
          type="button"
          onClick={() => onSetToolMode('rotate')}
          className={miniSegCls(toolMode === 'rotate')}
        >
          Rotate
        </button>
        <button
          type="button"
          onClick={() => onSetToolMode('scale')}
          className={miniSegCls(toolMode === 'scale')}
        >
          Scale
        </button>
      </div>
      <button
        type="button"
        onClick={onToggleGizmoSpace}
        title={
          gizmoSpace === 'world'
            ? 'World Axes (L · switch to Local)'
            : 'Local Axes (L · follows rotated object)'
        }
        className={`h-6 w-6 shrink-0 rounded-[6px] border inline-flex items-center justify-center cursor-pointer transition-colors ${
          gizmoSpace === 'local'
            ? 'border-[#2563EB]/60 bg-[#2563EB]/12 text-[#2563EB] dark:text-[#60A5FA]'
            : 'border-black/[0.08] dark:border-white/[0.1] text-[#64748B] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
        }`}
      >
        {gizmoSpace === 'local' ? (
          <Compass className="w-3 h-3" />
        ) : (
          <Globe className="w-3 h-3" />
        )}
      </button>
    </div>

    {/* Camera-Relative 6-Way Move Pad */}
    <div className="space-y-1.5 pb-2 border-b border-black/[0.06] dark:border-white/[0.07]">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
          Move &amp; Push
        </span>
        {selectedCount === 1 && (
          <span className="text-[10px] font-mono tabular-nums text-[#64748B]">
            Z {selectedObj.position[2] >= 0 ? '+' : ''}
            {selectedObj.position[2].toFixed(2)}
          </span>
        )}
      </div>

      <div className="grid grid-cols-3 gap-1">
        <button
          type="button"
          onClick={() => onCameraNudge('back')}
          title="Push Back deeper into scene (Shift+↑ or [)"
          className="h-7 rounded-[6px] border border-black/[0.08] dark:border-white/[0.1] hover:border-[#2563EB]/50 hover:bg-[#2563EB]/[0.06] inline-flex items-center justify-center gap-0.5 text-[10px] font-medium cursor-pointer"
        >
          <SendToBack className="w-3 h-3 text-[#2563EB]" />
          <span>Back</span>
        </button>
        <button
          type="button"
          onClick={() => onCameraNudge('up')}
          title="Move Up (↑)"
          className="h-7 rounded-[6px] border border-black/[0.08] dark:border-white/[0.1] hover:border-[#2563EB]/50 hover:bg-[#2563EB]/[0.06] inline-flex items-center justify-center gap-0.5 text-[10px] font-medium cursor-pointer"
        >
          <ArrowUp className="w-3 h-3" />
          <span>Up</span>
        </button>
        <button
          type="button"
          onClick={() => onCameraNudge('front')}
          title="Push Front closer to you (Shift+↓ or ])"
          className="h-7 rounded-[6px] border border-black/[0.08] dark:border-white/[0.1] hover:border-[#2563EB]/50 hover:bg-[#2563EB]/[0.06] inline-flex items-center justify-center gap-0.5 text-[10px] font-medium cursor-pointer"
        >
          <BringToFront className="w-3 h-3 text-[#2563EB]" />
          <span>Front</span>
        </button>
        <button
          type="button"
          onClick={() => onCameraNudge('left')}
          title="Move Left (←)"
          className="h-7 rounded-[6px] border border-black/[0.08] dark:border-white/[0.1] hover:border-[#2563EB]/50 hover:bg-[#2563EB]/[0.06] inline-flex items-center justify-center gap-0.5 text-[10px] font-medium cursor-pointer"
        >
          <ArrowLeft className="w-3 h-3" />
          <span>Left</span>
        </button>
        <button
          type="button"
          onClick={() => onCameraNudge('down')}
          title="Move Down (↓)"
          className="h-7 rounded-[6px] border border-black/[0.08] dark:border-white/[0.1] hover:border-[#2563EB]/50 hover:bg-[#2563EB]/[0.06] inline-flex items-center justify-center gap-0.5 text-[10px] font-medium cursor-pointer"
        >
          <ArrowDown className="w-3 h-3" />
          <span>Down</span>
        </button>
        <button
          type="button"
          onClick={() => onCameraNudge('right')}
          title="Move Right (→)"
          className="h-7 rounded-[6px] border border-black/[0.08] dark:border-white/[0.1] hover:border-[#2563EB]/50 hover:bg-[#2563EB]/[0.06] inline-flex items-center justify-center gap-0.5 text-[10px] font-medium cursor-pointer"
        >
          <span>Right</span>
          <ArrowRight className="w-3 h-3" />
        </button>
      </div>

      <div className="grid grid-cols-2 gap-1">
        <button
          type="button"
          onClick={() => onDepthStack('back')}
          title="Send Behind other objects (Shift+[)"
          className="h-6 rounded-[6px] bg-black/[0.035] dark:bg-white/[0.05] hover:bg-[#2563EB]/12 text-[10px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer"
        >
          <SendToBack className="w-3 h-3 text-[#2563EB]" />
          <span>Send Behind</span>
        </button>
        <button
          type="button"
          onClick={() => onDepthStack('front')}
          title="Bring in Front of other objects (Shift+])"
          className="h-6 rounded-[6px] bg-black/[0.035] dark:bg-white/[0.05] hover:bg-[#2563EB]/12 text-[10px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer"
        >
          <BringToFront className="w-3 h-3 text-[#2563EB]" />
          <span>Bring Front</span>
        </button>
      </div>
      {selectedCount === 1 && (
        <input
          type="range"
          min={-3.5}
          max={3.5}
          step={0.05}
          value={Math.max(-3.5, Math.min(3.5, selectedObj.position[2]))}
          onChange={(e) => {
            const z = Number(parseFloat(e.target.value).toFixed(2));
            onUpdateSelected({
              position: [selectedObj.position[0], selectedObj.position[1], z],
            });
          }}
          onDoubleClick={() =>
            onUpdateSelected(
              { position: [selectedObj.position[0], selectedObj.position[1], 0] },
              false
            )
          }
          title="Slide Forward / Back (double-click to reset Z)"
          className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
        />
      )}
    </div>

    {/* Rotation Controls */}
    <div className="space-y-1.5 pb-2 border-b border-black/[0.06] dark:border-white/[0.07]">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
          Rotate
        </span>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => onRotateDelta([0, -15, 0])}
            title="Turn Left 15° (Q)"
            className="h-5 px-1.5 rounded-[5px] bg-black/[0.04] dark:bg-white/[0.06] hover:bg-[#2563EB]/15 text-[10px] font-mono cursor-pointer"
          >
            -15°
          </button>
          <button
            type="button"
            onClick={() => onRotateDelta([0, 15, 0])}
            title="Turn Right 15° (E)"
            className="h-5 px-1.5 rounded-[5px] bg-black/[0.04] dark:bg-white/[0.06] hover:bg-[#2563EB]/15 text-[10px] font-mono cursor-pointer"
          >
            +15°
          </button>
          <button
            type="button"
            onClick={() => {
              if (selectedCount === 1) {
                const isFlat = Math.abs(selectedObj.rotation[0] + 90) < 10;
                onUpdateSelected(
                  {
                    rotation: [
                      isFlat ? 0 : -90,
                      selectedObj.rotation[1],
                      selectedObj.rotation[2],
                    ],
                  },
                  false
                );
              } else {
                onRotateDelta([-90, 0, 0]);
              }
            }}
            title="Toggle Lay Flat / Upright"
            className="h-5 px-1.5 rounded-[5px] bg-black/[0.04] dark:bg-white/[0.06] hover:bg-[#2563EB]/15 text-[10px] font-medium cursor-pointer"
          >
            Flat
          </button>
          <button
            type="button"
            onClick={() => onUpdateSelected({ rotation: [0, 0, 0] }, false)}
            title="Reset Rotation"
            className="h-5 px-1 rounded-[5px] text-[10px] text-[#2563EB] dark:text-[#60A5FA] hover:underline cursor-pointer"
          >
            0°
          </button>
        </div>
      </div>

      {selectedCount === 1 ? (
        <div className="space-y-1.5">
          {(
            [
              { label: 'Turn', idx: 1 as const },
              { label: 'Tilt', idx: 0 as const },
              { label: 'Roll', idx: 2 as const },
            ] as const
          ).map(({ label, idx }) => {
            const deg = Math.round(selectedObj.rotation[idx]);
            return (
              <label key={label} className="block space-y-0.5">
                <div className="flex justify-between text-[10px] text-[#64748B]">
                  <span>{label}</span>
                  <span className="font-mono tabular-nums">{deg}°</span>
                </div>
                <input
                  type="range"
                  min={-180}
                  max={180}
                  step={1}
                  value={Math.max(-180, Math.min(180, deg))}
                  onChange={(e) => {
                    const next: [number, number, number] = [...selectedObj.rotation];
                    next[idx] = Math.round(parseFloat(e.target.value));
                    onUpdateSelected({ rotation: next });
                  }}
                  onDoubleClick={() => {
                    const next: [number, number, number] = [...selectedObj.rotation];
                    next[idx] = 0;
                    onUpdateSelected({ rotation: next }, false);
                  }}
                  title={`${label} (double-click to reset)`}
                  className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
                />
              </label>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-4 gap-1">
          <button
            type="button"
            onClick={() => onRotateDelta([0, -45, 0])}
            className="h-6 rounded-[6px] border border-black/[0.08] dark:border-white/[0.1] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-[10px] font-mono cursor-pointer"
          >
            -45°
          </button>
          <button
            type="button"
            onClick={() => onRotateDelta([0, 45, 0])}
            className="h-6 rounded-[6px] border border-black/[0.08] dark:border-white/[0.1] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-[10px] font-mono cursor-pointer"
          >
            +45°
          </button>
          <button
            type="button"
            onClick={() => onRotateDelta([-15, 0, 0])}
            className="h-6 rounded-[6px] border border-black/[0.08] dark:border-white/[0.1] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-[10px] cursor-pointer"
          >
            Tilt -
          </button>
          <button
            type="button"
            onClick={() => onRotateDelta([15, 0, 0])}
            className="h-6 rounded-[6px] border border-black/[0.08] dark:border-white/[0.1] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-[10px] cursor-pointer"
          >
            Tilt +
          </button>
        </div>
      )}
    </div>

    {/* Uniform Size + Quick Arrange + Exact XYZ */}
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
          Size
        </span>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => onScaleDelta(0.9)}
            title="Scale down 10%"
            className="h-5 px-1.5 rounded-[5px] bg-black/[0.04] dark:bg-white/[0.06] hover:bg-[#2563EB]/15 text-[10px] font-mono cursor-pointer"
          >
            -10%
          </button>
          <button
            type="button"
            onClick={() => onScaleDelta(1.1)}
            title="Scale up 10%"
            className="h-5 px-1.5 rounded-[5px] bg-black/[0.04] dark:bg-white/[0.06] hover:bg-[#2563EB]/15 text-[10px] font-mono cursor-pointer"
          >
            +10%
          </button>
          <button
            type="button"
            onClick={() => onUpdateSelected({ scale: [1, 1, 1] }, false)}
            title="Reset Size to 100%"
            className="h-5 px-1 rounded-[5px] text-[10px] text-[#2563EB] dark:text-[#60A5FA] hover:underline cursor-pointer"
          >
            100%
          </button>
        </div>
      </div>

      {selectedCount === 1 && (
        <label className="block space-y-0.5">
          <div className="flex justify-between text-[10px] text-[#64748B]">
            <span>Uniform Scale</span>
            <span className="font-mono tabular-nums">{Math.round(selectedObj.scale[0] * 100)}%</span>
          </div>
          <input
            type="range"
            min={0.2}
            max={3.0}
            step={0.05}
            value={Math.max(0.2, Math.min(3.0, selectedObj.scale[0]))}
            onChange={(e) => {
              const nextVal = Number(parseFloat(e.target.value).toFixed(2));
              const base = Math.max(0.05, selectedObj.scale[0]);
              const ratio = nextVal / base;
              onUpdateSelected({
                scale: [
                  nextVal,
                  Number(Math.max(0.1, selectedObj.scale[1] * ratio).toFixed(2)),
                  Number(Math.max(0.1, selectedObj.scale[2] * ratio).toFixed(2)),
                ],
              });
            }}
            onDoubleClick={() => onUpdateSelected({ scale: [1, 1, 1] }, false)}
            title="Size (double-click to reset)"
            className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
          />
        </label>
      )}

      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={onSitOnFloor}
          title="Sit on Floor"
          className="flex-1 h-7 rounded-[7px] border border-black/[0.08] dark:border-white/[0.1] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] inline-flex items-center justify-center text-[#475569] dark:text-[#CBD5E1] cursor-pointer"
        >
          <ArrowDownToLine className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onAlignX}
          title={selectedCount > 1 ? 'Align X' : 'Center X'}
          className="flex-1 h-7 rounded-[7px] border border-black/[0.08] dark:border-white/[0.1] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] inline-flex items-center justify-center text-[#475569] dark:text-[#CBD5E1] cursor-pointer"
        >
          <AlignCenterHorizontal className="w-3.5 h-3.5" />
        </button>
        {selectedCount >= 3 && (
          <button
            type="button"
            onClick={onDistributeX}
            title="Distribute X"
            className="flex-1 h-7 rounded-[7px] border border-black/[0.08] dark:border-white/[0.1] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] inline-flex items-center justify-center text-[#475569] dark:text-[#CBD5E1] cursor-pointer"
          >
            <AlignHorizontalSpaceAround className="w-3.5 h-3.5" />
          </button>
        )}
        <button
          type="button"
          onClick={onMirrorX}
          title="Mirror X"
          className="flex-1 h-7 rounded-[7px] border border-black/[0.08] dark:border-white/[0.1] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] inline-flex items-center justify-center text-[#475569] dark:text-[#CBD5E1] cursor-pointer"
        >
          <FlipHorizontal2 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() =>
            onUpdateSelected(
              { position: [0, 1.0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
              false
            )
          }
          title="Reset Transform"
          className="flex-1 h-7 rounded-[7px] border border-black/[0.08] dark:border-white/[0.1] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] inline-flex items-center justify-center text-[#475569] dark:text-[#CBD5E1] cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="space-y-1 pt-0.5">
        <span className="text-[9.5px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
          Quick Arrange
        </span>
        <div className="grid grid-cols-4 gap-1">
          {(
            [
              { id: 'center', label: 'Center', title: 'Center scene cleanly on stage' },
              { id: 'stack', label: 'Stack', title: 'Stack icon neatly above 3D text' },
              { id: 'row', label: 'Row', title: 'Place icon neatly left of 3D text' },
              { id: 'grid', label: 'Grid', title: 'Arrange objects into a clean showcase grid' },
            ] as const
          ).map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => onAutoLayout(a.id)}
              title={a.title}
              className="h-6 rounded-[6px] border border-black/[0.08] dark:border-white/[0.1] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-[10px] font-medium text-[#334155] dark:text-[#CBD5E1] cursor-pointer"
            >
              {a.label}
            </button>
          ))}
        </div>
      </div>

      {selectedCount > 1 && (
        <div className="grid grid-cols-2 gap-1">
          <button
            type="button"
            onClick={() => onSpreadZ(0.75)}
            className="h-6 rounded-[6px] border border-black/[0.08] dark:border-white/[0.1] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-[10px] font-medium cursor-pointer"
          >
            Z Tighter
          </button>
          <button
            type="button"
            onClick={() => onSpreadZ(1.35)}
            className="h-6 rounded-[6px] border border-black/[0.08] dark:border-white/[0.1] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-[10px] font-medium cursor-pointer"
          >
            Z Wider
          </button>
        </div>
      )}

      {selectedCount === 1 && selectedObj.kind !== 'light' && (
        <div className="space-y-1.5 pt-2 border-t border-black/[0.06] dark:border-white/[0.07]">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8] inline-flex items-center gap-1">
              <CopyPlus className="w-3 h-3 text-[#2563EB] dark:text-[#60A5FA]" />
              <span>Cloner / Array</span>
            </span>
            {selectedObj.cloner && selectedObj.cloner.mode !== 'none' && onBakeCloner && (
              <button
                type="button"
                onClick={onBakeCloner}
                title="Convert live cloner instances into individual editable 3D objects"
                className="h-5 px-1.5 rounded-[5px] bg-[#2563EB]/12 hover:bg-[#2563EB]/22 text-[#2563EB] dark:text-[#60A5FA] text-[9.5px] font-semibold cursor-pointer"
              >
                Bake
              </button>
            )}
          </div>
          <div className="grid grid-cols-4 gap-0.5 p-0.5 rounded-[7px] bg-black/[0.04] dark:bg-white/[0.05]">
            {(
              [
                { id: 'none', label: 'Off' },
                { id: 'linear', label: 'Line' },
                { id: 'radial', label: 'Ring' },
                { id: 'grid', label: 'Grid' },
              ] as { id: ObjectClonerMode; label: string }[]
            ).map((cm) => {
              const activeMode: ObjectClonerMode = selectedObj.cloner?.mode ?? 'none';
              return (
                <button
                  key={cm.id}
                  type="button"
                  onClick={() => {
                    if (cm.id === 'none') {
                      onUpdateSelected({ cloner: undefined }, false);
                    } else {
                      const prev = selectedObj.cloner;
                      onUpdateSelected(
                        {
                          cloner: {
                            mode: cm.id,
                            count: prev?.count ?? (cm.id === 'radial' ? 6 : 3),
                            countY: prev?.countY ?? 3,
                            spacing: prev?.spacing ?? 1.45,
                            radius: prev?.radius ?? 2.1,
                            twistDeg: prev?.twistDeg ?? 0,
                            scaleStep: prev?.scaleStep ?? 0,
                          },
                        },
                        false
                      );
                    }
                  }}
                  className={miniSegCls(activeMode === cm.id)}
                >
                  {cm.label}
                </button>
              );
            })}
          </div>
          {selectedObj.cloner && selectedObj.cloner.mode !== 'none' && (
            <div className="grid grid-cols-2 gap-x-2 gap-y-1.5 pt-0.5">
              <label className="block space-y-0.5">
                <div className="flex justify-between text-[10px] text-[#64748B]">
                  <span>{selectedObj.cloner.mode === 'grid' ? 'Cols' : 'Count'}</span>
                  <span className="font-mono tabular-nums">{selectedObj.cloner.count}</span>
                </div>
                <input
                  type="range"
                  min={2}
                  max={16}
                  step={1}
                  value={selectedObj.cloner.count}
                  onChange={(e) =>
                    onUpdateSelected({
                      cloner: { ...selectedObj.cloner!, count: parseInt(e.target.value, 10) },
                    })
                  }
                  className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
                />
              </label>
              {selectedObj.cloner.mode === 'grid' ? (
                <label className="block space-y-0.5">
                  <div className="flex justify-between text-[10px] text-[#64748B]">
                    <span>Rows</span>
                    <span className="font-mono tabular-nums">{selectedObj.cloner.countY ?? 3}</span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={5}
                    step={1}
                    value={selectedObj.cloner.countY ?? 3}
                    onChange={(e) =>
                      onUpdateSelected({
                        cloner: { ...selectedObj.cloner!, countY: parseInt(e.target.value, 10) },
                      })
                    }
                    className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
                  />
                </label>
              ) : selectedObj.cloner.mode === 'radial' ? (
                <label className="block space-y-0.5">
                  <div className="flex justify-between text-[10px] text-[#64748B]">
                    <span>Radius</span>
                    <span className="font-mono tabular-nums">
                      {(selectedObj.cloner.radius ?? 2.1).toFixed(1)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={5.5}
                    step={0.1}
                    value={selectedObj.cloner.radius ?? 2.1}
                    onChange={(e) =>
                      onUpdateSelected({
                        cloner: { ...selectedObj.cloner!, radius: parseFloat(e.target.value) },
                      })
                    }
                    className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
                  />
                </label>
              ) : (
                <label className="block space-y-0.5">
                  <div className="flex justify-between text-[10px] text-[#64748B]">
                    <span>Spacing</span>
                    <span className="font-mono tabular-nums">
                      {selectedObj.cloner.spacing.toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.4}
                    max={4.5}
                    step={0.05}
                    value={selectedObj.cloner.spacing}
                    onChange={(e) =>
                      onUpdateSelected({
                        cloner: { ...selectedObj.cloner!, spacing: parseFloat(e.target.value) },
                      })
                    }
                    className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
                  />
                </label>
              )}
              {selectedObj.cloner.mode === 'grid' && (
                <label className="col-span-2 block space-y-0.5">
                  <div className="flex justify-between text-[10px] text-[#64748B]">
                    <span>Grid Spacing</span>
                    <span className="font-mono tabular-nums">
                      {selectedObj.cloner.spacing.toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.4}
                    max={4.5}
                    step={0.05}
                    value={selectedObj.cloner.spacing}
                    onChange={(e) =>
                      onUpdateSelected({
                        cloner: { ...selectedObj.cloner!, spacing: parseFloat(e.target.value) },
                      })
                    }
                    className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
                  />
                </label>
              )}
              <label className="block space-y-0.5">
                <div className="flex justify-between text-[10px] text-[#64748B]">
                  <span>Twist</span>
                  <span className="font-mono tabular-nums">
                    {Math.round(selectedObj.cloner.twistDeg ?? 0)}°
                  </span>
                </div>
                <input
                  type="range"
                  min={-60}
                  max={60}
                  step={2}
                  value={selectedObj.cloner.twistDeg ?? 0}
                  onChange={(e) =>
                    onUpdateSelected({
                      cloner: { ...selectedObj.cloner!, twistDeg: parseFloat(e.target.value) },
                    })
                  }
                  onDoubleClick={() =>
                    onUpdateSelected({ cloner: { ...selectedObj.cloner!, twistDeg: 0 } }, false)
                  }
                  className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
                />
              </label>
              <label className="block space-y-0.5">
                <div className="flex justify-between text-[10px] text-[#64748B]">
                  <span>Scale Step</span>
                  <span className="font-mono tabular-nums">
                    {Math.round((selectedObj.cloner.scaleStep ?? 0) * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={-0.25}
                  max={0.25}
                  step={0.02}
                  value={selectedObj.cloner.scaleStep ?? 0}
                  onChange={(e) =>
                    onUpdateSelected({
                      cloner: { ...selectedObj.cloner!, scaleStep: parseFloat(e.target.value) },
                    })
                  }
                  onDoubleClick={() =>
                    onUpdateSelected({ cloner: { ...selectedObj.cloner!, scaleStep: 0 } }, false)
                  }
                  className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
                />
              </label>
            </div>
          )}
        </div>
      )}

      {selectedCount === 1 && (
        <div className="pt-1 border-t border-black/[0.06] dark:border-white/[0.07]">
          <button
            type="button"
            onClick={onToggleExactNumbers}
            className="w-full flex items-center justify-between text-[10px] font-medium text-[#64748B] hover:text-[#181B20] dark:hover:text-[#ECEFF4] py-0.5 cursor-pointer"
          >
            <span>Exact X / Y / Z</span>
            <ChevronDown
              className={`w-3 h-3 transition-transform ${showExactNumbers ? 'rotate-180' : ''}`}
            />
          </button>
          {showExactNumbers && (
            <div className="mt-1.5 space-y-1.5">
              {(['position', 'rotation', 'scale'] as const).map((field) => {
                const label = field === 'position' ? 'Pos' : field === 'rotation' ? 'Rot°' : 'Scale';
                const step = field === 'rotation' ? 5 : 0.1;
                const vec = selectedObj[field];
                return (
                  <div key={field} className="space-y-0.5">
                    <div className="text-[10px] text-[#64748B] dark:text-[#94A3B8]">{label}</div>
                    <div className="grid grid-cols-3 gap-1">
                      {(['X', 'Y', 'Z'] as const).map((axis, idx) => (
                        <div key={axis} className="relative">
                          <span className="pointer-events-none absolute left-1.5 top-1/2 -translate-y-1/2 text-[9px] font-mono text-[#64748B]">
                            {axis}
                          </span>
                          <input
                            type="number"
                            step={step}
                            value={vec[idx]}
                            onChange={(e) => {
                              const val = parseFloat(e.target.value);
                              if (Number.isNaN(val)) return;
                              const next: [number, number, number] = [...vec];
                              next[idx] = val;
                              onUpdateSelected({ [field]: next });
                            }}
                            className={NUM_INPUT_CLS}
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  </div>
);
