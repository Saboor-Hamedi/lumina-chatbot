import React from 'react';
import { Copy, Focus, Trash2, X } from 'lucide-react';
import type {
  CustomFontAsset,
  SceneEnvConfig,
  SceneObject3D,
  Studio3DMaterialPreset,
  TransformToolMode,
} from '../sceneTypes';
import {
  type CopiedMaterialStyle,
  FLOATING_CARD_CLS,
  miniSegCls,
  MOTION_OPTIONS,
  STUDIO3D_SWATCHES,
} from '../utils/workspaceHelpers';
import { InspectorEdgeTab } from './InspectorEdgeTab';
import { InspectorMoveTab } from './InspectorMoveTab';
import { InspectorSceneTab } from './InspectorSceneTab';
import { InspectorStyleTab } from './InspectorStyleTab';
import { PhotoInspectorPanel } from './PhotoInspectorPanel';

export interface RightInspectorProps {
  viewCubeOpen: boolean;
  isNarrowStage: boolean;
  selectedObj: SceneObject3D | null;
  selectedObjects: SceneObject3D[];
  primarySelectedId: string | null;
  inspectorTab: 'style' | 'edge' | 'move';
  env: SceneEnvConfig;
  customFonts: CustomFontAsset[];
  isDark: boolean;
  toolMode: TransformToolMode;
  gizmoSpace: 'world' | 'local';
  showExactNumbers: boolean;
  blobIconMode: 'convert' | 'mount';
  copiedStyle: CopiedMaterialStyle | null;
  materialPresets: Studio3DMaterialPreset[];
  onClose: () => void;
  onSelectSingleId: (id: string) => void;
  onSetInspectorTab: (tab: 'style' | 'edge' | 'move') => void;
  onFocusSelection: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onUpdateSelected: (patch: Partial<SceneObject3D>, coalesce?: boolean) => void;
  onUpdateEnv: (patch: Partial<SceneEnvConfig>) => void;
  onSelectTransparentBackdrop: () => void;
  onReplacePhoto: (id: string) => void;
  onComparePhotoOriginal: (active: boolean) => void;
  onSetBlobIconMode: (mode: 'convert' | 'mount') => void;
  onPreviewColor: (field: 'color' | 'sideColor', hex: string) => void;
  onTriggerFontUpload: () => void;
  onTriggerReplaceSvg: (targetId: string) => void;
  onTriggerReplaceModel?: (targetId: string) => void;
  onTriggerCustomTextureUpload?: () => void;
  onWrapIconInBlob: () => void;
  onTurnBlobIntoIcon: (emblemId: string, mode: 'convert' | 'mount') => void;
  onCopyStyle: () => void;
  onPasteStyle: () => void;
  onCycleColorHarmony: () => void;
  onToggleLight: () => void;
  onSaveMaterialPreset: (obj: SceneObject3D) => void;
  onApplyMaterialPreset: (preset: Studio3DMaterialPreset) => void;
  onDeleteMaterialPreset: (id: string) => void;
  onSetToolMode: (mode: TransformToolMode) => void;
  onToggleGizmoSpace: () => void;
  onToggleExactNumbers: () => void;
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

export const RightInspector: React.FC<RightInspectorProps> = (props) => {
  const {
    viewCubeOpen,
    isNarrowStage,
    selectedObj,
    selectedObjects,
    primarySelectedId,
    inspectorTab,
    env,
    customFonts,
    isDark,
    onClose,
    onSelectSingleId,
    onSetInspectorTab,
    onFocusSelection,
    onDuplicate,
    onDelete,
    onUpdateSelected,
    onUpdateEnv,
    onSelectTransparentBackdrop,
    onReplacePhoto,
    onComparePhotoOriginal,
  } = props;

  const isSinglePhoto = Boolean(selectedObjects.length === 1 && selectedObj?.kind === 'photo');
  const isSingleLight = Boolean(selectedObjects.length === 1 && selectedObj?.kind === 'light');
  const effectiveTab = isSingleLight && inspectorTab === 'edge' ? 'style' : inspectorTab;

  return (
    <aside
      aria-label="3D Properties"
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      className={`absolute right-3 top-[58px] ${
        viewCubeOpen && !isNarrowStage ? 'max-h-[calc(100%-194px)]' : 'max-h-[calc(100%-74px)]'
      } z-20 w-[238px] sm:w-[248px] max-w-[calc(100vw-24px)] overflow-y-auto island-scroll rounded-[14px] p-3 space-y-2.5 ${FLOATING_CARD_CLS}`}
    >
      {selectedObj ? (
        <>
          <div className="flex items-center justify-between gap-1 pb-1.5 border-b border-black/[0.06] dark:border-white/[0.07]">
            {selectedObjects.length > 1 ? (
              <span className="flex-1 min-w-0 text-[11.5px] font-semibold text-[#2563EB] dark:text-[#60A5FA] truncate">
                {selectedObjects.length} parts
              </span>
            ) : (
              <input
                value={selectedObj.name}
                onChange={(e) => onUpdateSelected({ name: e.target.value })}
                className="flex-1 min-w-0 bg-transparent text-[11.5px] font-semibold tracking-[-0.01em] outline-none truncate select-text"
              />
            )}
            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={onFocusSelection}
                title="Focus (F)"
                className="h-6 w-6 rounded-md hover:bg-black/[0.06] dark:hover:bg-white/[0.09] text-[#475569] dark:text-[#CBD5E1] inline-flex items-center justify-center cursor-pointer"
              >
                <Focus className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={onDuplicate}
                title="Duplicate (Ctrl+D)"
                className="h-6 w-6 rounded-md hover:bg-black/[0.06] dark:hover:bg-white/[0.09] text-[#475569] dark:text-[#CBD5E1] inline-flex items-center justify-center cursor-pointer"
              >
                <Copy className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={onDelete}
                title="Delete (Del)"
                className="h-6 w-6 rounded-md hover:bg-rose-500/15 text-rose-500 inline-flex items-center justify-center cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={onClose}
                title="Close (I)"
                className="h-6 w-6 rounded-md hover:bg-black/[0.06] dark:hover:bg-white/[0.09] text-[#64748B] inline-flex items-center justify-center cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          </div>

          {selectedObjects.length > 1 && (
            <div className="flex flex-wrap gap-1 pb-1.5 border-b border-black/[0.06] dark:border-white/[0.07]">
              {selectedObjects.map((part) => (
                <button
                  key={part.id}
                  type="button"
                  onClick={() => onSelectSingleId(part.id)}
                  title={`Edit ${part.name}`}
                  className="h-5 px-1.5 rounded-[5px] border border-black/[0.08] dark:border-white/[0.1] hover:border-[#2563EB]/60 hover:bg-[#2563EB]/10 inline-flex items-center gap-1 max-w-[96px] cursor-pointer transition-colors"
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0 border border-black/15"
                    style={{ backgroundColor: part.color }}
                  />
                  <span className="text-[10px] font-medium truncate">{part.name}</span>
                </button>
              ))}
            </div>
          )}

          <div
            className={`grid ${isSingleLight ? 'grid-cols-2' : 'grid-cols-3'} gap-0.5 p-0.5 rounded-[8px] bg-black/[0.045] dark:bg-white/[0.06]`}
          >
            {(isSingleLight
              ? ([
                  { id: 'style', label: 'Light' },
                  { id: 'move', label: 'Move' },
                ] as const)
              : ([
                  { id: 'style', label: isSinglePhoto ? 'Photo' : 'Style' },
                  { id: 'edge', label: isSinglePhoto ? 'Frame' : 'Edge' },
                  { id: 'move', label: 'Move' },
                ] as const)
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => onSetInspectorTab(tab.id)}
                className={miniSegCls(effectiveTab === tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {isSinglePhoto && (inspectorTab === 'style' || inspectorTab === 'edge') && (
            <div className="space-y-3">
              <PhotoInspectorPanel
                tab={inspectorTab}
                obj={selectedObj}
                isDark={isDark}
                swatches={STUDIO3D_SWATCHES}
                onUpdate={onUpdateSelected}
                onReplacePhoto={() => onReplacePhoto(selectedObj.id)}
                onCompareOriginal={onComparePhotoOriginal}
              />
              {inspectorTab === 'style' && (
                <div className="space-y-1.5 pt-2 border-t border-black/[0.06] dark:border-white/[0.07]">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
                      3D Motion
                    </span>
                    {selectedObj.motion && selectedObj.motion !== 'none' && (
                      <span className="text-[10px] font-mono tabular-nums text-[#2563EB] dark:text-[#60A5FA]">
                        {(selectedObj.motionSpeed ?? 1).toFixed(1)}×
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-4 gap-0.5 p-0.5 rounded-[7px] bg-black/[0.04] dark:bg-white/[0.05]">
                    {MOTION_OPTIONS.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          onUpdateSelected({ motion: m.id }, false);
                          if (m.id !== 'none' && env.motionPlaying === false) {
                            onUpdateEnv({ motionPlaying: true });
                          }
                        }}
                        className={miniSegCls((selectedObj.motion ?? 'none') === m.id)}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                  {selectedObj.motion && selectedObj.motion !== 'none' && (
                    <input
                      type="range"
                      min={0.3}
                      max={2.5}
                      step={0.1}
                      value={selectedObj.motionSpeed ?? 1}
                      onChange={(e) =>
                        onUpdateSelected({ motionSpeed: parseFloat(e.target.value) })
                      }
                      title="Motion speed"
                      className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
                    />
                  )}
                </div>
              )}
            </div>
          )}

          {effectiveTab === 'style' && !isSinglePhoto && (
            <InspectorStyleTab
              selectedObj={selectedObj}
              selectedCount={selectedObjects.length}
              primarySelectedId={primarySelectedId}
              customFonts={customFonts}
              motionPlaying={env.motionPlaying}
              isDark={isDark}
              blobIconMode={props.blobIconMode}
              copiedStyle={props.copiedStyle}
              materialPresets={props.materialPresets}
              onSetBlobIconMode={props.onSetBlobIconMode}
              onUpdateSelected={onUpdateSelected}
              onUpdateEnv={onUpdateEnv}
              onPreviewColor={props.onPreviewColor}
              onTriggerFontUpload={props.onTriggerFontUpload}
              onTriggerReplaceSvg={props.onTriggerReplaceSvg}
              onTriggerReplaceModel={props.onTriggerReplaceModel}
              onTriggerCustomTextureUpload={props.onTriggerCustomTextureUpload}
              onWrapIconInBlob={props.onWrapIconInBlob}
              onTurnBlobIntoIcon={props.onTurnBlobIntoIcon}
              onCopyStyle={props.onCopyStyle}
              onPasteStyle={props.onPasteStyle}
              onCycleColorHarmony={props.onCycleColorHarmony}
              onToggleLight={props.onToggleLight}
              onSaveMaterialPreset={props.onSaveMaterialPreset}
              onApplyMaterialPreset={props.onApplyMaterialPreset}
              onDeleteMaterialPreset={props.onDeleteMaterialPreset}
            />
          )}

          {effectiveTab === 'edge' && !isSinglePhoto && !isSingleLight && (
            <InspectorEdgeTab selectedObj={selectedObj} onUpdateSelected={onUpdateSelected} />
          )}

          {effectiveTab === 'move' && (
            <InspectorMoveTab
              selectedObj={selectedObj}
              selectedCount={selectedObjects.length}
              toolMode={props.toolMode}
              gizmoSpace={props.gizmoSpace}
              showExactNumbers={props.showExactNumbers}
              onSetToolMode={props.onSetToolMode}
              onToggleGizmoSpace={props.onToggleGizmoSpace}
              onToggleExactNumbers={props.onToggleExactNumbers}
              onUpdateSelected={onUpdateSelected}
              onCameraNudge={props.onCameraNudge}
              onDepthStack={props.onDepthStack}
              onRotateDelta={props.onRotateDelta}
              onScaleDelta={props.onScaleDelta}
              onSitOnFloor={props.onSitOnFloor}
              onAlignX={props.onAlignX}
              onDistributeX={props.onDistributeX}
              onMirrorX={props.onMirrorX}
              onAutoLayout={props.onAutoLayout}
              onSpreadZ={props.onSpreadZ}
              onBakeCloner={props.onBakeCloner}
            />
          )}
        </>
      ) : (
        <InspectorSceneTab
          env={env}
          isDark={isDark}
          onUpdateEnv={onUpdateEnv}
          onSelectTransparentBackdrop={onSelectTransparentBackdrop}
          onClose={onClose}
        />
      )}
    </aside>
  );
};
