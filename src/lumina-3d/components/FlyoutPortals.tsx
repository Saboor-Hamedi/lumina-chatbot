import React from 'react';
import { createPortal } from 'react-dom';
import {
  Box,
  Download,
  FolderOpen,
  Grid,
  ImagePlus,
  Laptop,
  Lightbulb,
  Package,
  Plus,
  Save,
  Shapes,
  Smartphone,
  Tag,
  Trash2,
  Upload,
} from 'lucide-react';
import { STUDIO3D_EMBLEMS } from '../emblems3d';
import type {
  ExportFormatId,
  ExportMotionMode,
  ExportResolutionId,
  SceneEnvConfig,
  SceneObject3D,
  Shape3DPrimitive,
} from '../sceneTypes';
import {
  type ContextMenuState,
  type CopiedMaterialStyle,
  FLOATING_CARD_CLS,
  MENU_ITEM_CLS,
  miniSegCls,
  MOCKUP_FLYOUT_ITEMS,
  SHAPE_FLYOUT_ITEMS,
  shapeIcon,
} from '../utils/workspaceHelpers';
import { ExportStudioPopover } from './ExportStudioPopover';
import { StageContextMenu } from './StageContextMenu';

export interface FlyoutPortalsProps {
  contextMenu: ContextMenuState | null;
  openMenu: null | 'canvas' | 'export' | 'shapes' | 'emblems';
  menuPos: { top: number; left: number } | null;
  popoverRef: React.RefObject<HTMLDivElement | null>;
  contextMenuRef: React.RefObject<HTMLDivElement | null>;
  objects: SceneObject3D[];
  env: SceneEnvConfig;
  canGroupSelection: boolean;
  hasGroupedSelection: boolean;
  copiedStyle: CopiedMaterialStyle | null;
  hasCreateVault3DScene: boolean;
  hasSaveToVault: boolean;
  exportResolution: ExportResolutionId;
  exportFormat: ExportFormatId;
  exportTransparent: boolean;
  exportTrimAlpha: boolean;
  showFrameGuide: boolean;
  exportDimensions: { width: number; height: number };
  exportBusy: string | null;
  videoProgress: number;
  brandPackLabel: string | null;
  bookmarkCount: number;
  copiedExportOk: boolean;
  exportMotionMode: ExportMotionMode;
  hasSceneMotion: boolean;
  emblemCategory: 'all' | 'light' | 'brand' | 'media' | 'organic';
  onCloseContextMenu: () => void;
  onCloseMenu: () => void;
  onEditText: (id: string) => void;
  onReplacePhoto: (id: string) => void;
  onToggleLight: (ids?: string[]) => void;
  onFocusObject: (id: string | null) => void;
  onSetToolModeRotate: () => void;
  onDepthStack: (dir: 'front' | 'back') => void;
  onSitOnFloor: (ids: string[]) => void;
  onDuplicate: () => void;
  onGroupSelection: () => void;
  onUngroupSelection: () => void;
  onCopyStyle: () => void;
  onPasteStyle: () => void;
  onToggleLock: (id: string, locked: boolean) => void;
  onDeleteSelected: () => void;
  onAddText: () => void;
  onTriggerPhotoUpload: () => void;
  onAddLabelBadge: () => void;
  onAddShape: (shape: Shape3DPrimitive) => void;
  onAddMockup: (kind: 'laptop' | 'device' | 'tablet' | 'mug' | 'poster') => void;
  onAddEmblem: (id: string, label: string) => void;
  onAddLogoLockup: () => void;
  onTriggerSvgUpload: () => void;
  onTriggerModelUpload: () => void;
  onCreateVault3DScene: () => void;
  onSaveToVaultNow: () => void;
  onTriggerOpenProject: () => void;
  onSaveProjectBackup: () => void;
  onUpdateEnv: (patch: Partial<SceneEnvConfig>) => void;
  onClearCanvas: () => void;
  onChangeMotionMode: (mode: ExportMotionMode) => void;
  onChangeResolution: (res: ExportResolutionId) => void;
  onChangeFormat: (fmt: ExportFormatId) => void;
  onChangeTransparent: (transparent: boolean) => void;
  onChangeTrimAlpha: (trim: boolean) => void;
  onToggleFrameGuide: () => void;
  onSaveStudioImage: () => void;
  onCopyStudioImage: () => void;
  onExportBrandPack: () => void;
  onExportVideo: () => void;
  onExportGif: () => void;
  onExportGlb: () => void;
  onSendToChat?: () => void;
  onChangeEmblemCategory: (cat: 'all' | 'light' | 'brand' | 'media' | 'organic') => void;
}

export const FlyoutPortals: React.FC<FlyoutPortalsProps> = (props) => {
  const {
    openMenu,
    menuPos,
    popoverRef,
    env,
    hasCreateVault3DScene,
    hasSaveToVault,
    exportResolution,
    exportFormat,
    exportTransparent,
    exportTrimAlpha,
    showFrameGuide,
    exportDimensions,
    exportBusy,
    videoProgress,
    brandPackLabel,
    bookmarkCount,
    copiedExportOk,
    exportMotionMode,
    hasSceneMotion,
    emblemCategory,
    onCloseMenu,
    onAddLabelBadge,
    onAddShape,
    onAddMockup,
    onAddEmblem,
    onAddLogoLockup,
    onTriggerPhotoUpload,
    onTriggerSvgUpload,
    onTriggerModelUpload,
    onCreateVault3DScene,
    onSaveToVaultNow,
    onTriggerOpenProject,
    onSaveProjectBackup,
    onUpdateEnv,
    onClearCanvas,
    onChangeMotionMode,
    onChangeResolution,
    onChangeFormat,
    onChangeTransparent,
    onChangeTrimAlpha,
    onToggleFrameGuide,
    onSaveStudioImage,
    onCopyStudioImage,
    onExportBrandPack,
    onExportVideo,
    onExportGif,
    onExportGlb,
    onSendToChat,
    onChangeEmblemCategory,
  } = props;

  if (typeof document === 'undefined') return null;

  return (
    <>
      <StageContextMenu
        contextMenu={props.contextMenu}
        contextMenuRef={props.contextMenuRef}
        objects={props.objects}
        canGroupSelection={props.canGroupSelection}
        hasGroupedSelection={props.hasGroupedSelection}
        copiedStyle={props.copiedStyle}
        onCloseContextMenu={props.onCloseContextMenu}
        onEditText={props.onEditText}
        onReplacePhoto={props.onReplacePhoto}
        onToggleLight={props.onToggleLight}
        onFocusObject={props.onFocusObject}
        onSetToolModeRotate={props.onSetToolModeRotate}
        onDepthStack={props.onDepthStack}
        onSitOnFloor={props.onSitOnFloor}
        onDuplicate={props.onDuplicate}
        onGroupSelection={props.onGroupSelection}
        onUngroupSelection={props.onUngroupSelection}
        onCopyStyle={props.onCopyStyle}
        onPasteStyle={props.onPasteStyle}
        onToggleLock={props.onToggleLock}
        onDeleteSelected={props.onDeleteSelected}
        onAddText={props.onAddText}
        onTriggerPhotoUpload={onTriggerPhotoUpload}
        onAddLabelBadge={onAddLabelBadge}
        onAddShape={onAddShape}
        onTriggerSvgUpload={onTriggerSvgUpload}
      />

      {/* Toolbar & Header Portal Flyout Popovers */}
      {openMenu &&
        menuPos &&
        createPortal(
          <div
            key={openMenu}
            ref={popoverRef}
            onPointerDown={(e) => e.stopPropagation()}
            style={{
              position: 'fixed',
              top: menuPos.top,
              left: menuPos.left,
              zIndex: 9999,
              width: Math.min(
                typeof window !== 'undefined' ? window.innerWidth - 16 : 284,
                openMenu === 'emblems'
                  ? 284
                  : openMenu === 'shapes'
                    ? 262
                    : openMenu === 'export'
                      ? 268
                      : 228
              ),
              maxHeight: Math.max(
                220,
                (typeof window !== 'undefined' ? window.innerHeight : 760) - menuPos.top - 12
              ),
            }}
            className={`lumina-popover-enter rounded-[12px] p-1.5 overflow-y-auto island-scroll ${FLOATING_CARD_CLS}`}
          >
            {openMenu === 'canvas' && (
              <div className="space-y-0.5">
                {hasCreateVault3DScene && (
                  <button
                    type="button"
                    onClick={() => {
                      onCloseMenu();
                      onCreateVault3DScene();
                    }}
                    className={MENU_ITEM_CLS}
                  >
                    <Plus className="w-3.5 h-3.5 text-[#2563EB]" />
                    <span>New 3D Project (Vault)</span>
                  </button>
                )}
                {hasSaveToVault && (
                  <button
                    type="button"
                    onClick={() => {
                      onCloseMenu();
                      onSaveToVaultNow();
                    }}
                    className={MENU_ITEM_CLS}
                  >
                    <Save className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span className="flex-1">Save to Vault</span>
                    <span className="text-[10px] font-mono text-[#94A3B8]">Ctrl+S</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    onCloseMenu();
                    onTriggerOpenProject();
                  }}
                  className={MENU_ITEM_CLS}
                >
                  <FolderOpen className="w-3.5 h-3.5 text-[#64748B]" />
                  <span>Open (.lumina3d.json)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onCloseMenu();
                    onSaveProjectBackup();
                  }}
                  className={MENU_ITEM_CLS}
                >
                  <Download className="w-3.5 h-3.5 text-[#64748B]" />
                  <span>Download Backup File</span>
                </button>
                <div className="my-1 border-t border-black/[0.06] dark:border-white/[0.07]" />
                <button
                  type="button"
                  onClick={() => {
                    onCloseMenu();
                    onAddLogoLockup();
                  }}
                  className={MENU_ITEM_CLS}
                >
                  <Shapes className="w-3.5 h-3.5 text-[#2563EB]" />
                  <span>Add Logo Lockup (Icon + Text)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onCloseMenu();
                    onTriggerPhotoUpload();
                  }}
                  className={MENU_ITEM_CLS}
                >
                  <ImagePlus className="w-3.5 h-3.5 text-[#2563EB]" />
                  <span>Import Photo (PNG/JPG)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onCloseMenu();
                    onTriggerSvgUpload();
                  }}
                  className={MENU_ITEM_CLS}
                >
                  <Upload className="w-3.5 h-3.5 text-[#64748B]" />
                  <span>Import Custom .SVG</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onCloseMenu();
                    onTriggerModelUpload();
                  }}
                  className={MENU_ITEM_CLS}
                >
                  <Package className="w-3.5 h-3.5 text-violet-500" />
                  <span>Import 3D Model (.GLB/.GLTF)</span>
                </button>
                <div className="my-1 border-t border-black/[0.06] dark:border-white/[0.07]" />
                <button
                  type="button"
                  onClick={() => onUpdateEnv({ showGrid: !env.showGrid })}
                  className={MENU_ITEM_CLS}
                >
                  <Grid className="w-3.5 h-3.5 text-[#64748B]" />
                  <span className="flex-1">Show Grid</span>
                  <span className="text-[10.5px] font-mono text-[#2563EB]">
                    {env.showGrid ? 'ON' : 'OFF'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateEnv({ showWireframe: !env.showWireframe })}
                  className={MENU_ITEM_CLS}
                >
                  <Box className="w-3.5 h-3.5 text-[#64748B]" />
                  <span className="flex-1">Wireframe Overlay</span>
                  <span className="text-[10.5px] font-mono text-[#2563EB]">
                    {env.showWireframe ? 'ON' : 'OFF'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onCloseMenu();
                    onClearCanvas();
                  }}
                  className={`${MENU_ITEM_CLS} text-rose-600 dark:text-rose-400`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear 3D Canvas</span>
                </button>
              </div>
            )}

            {openMenu === 'export' && (
              <ExportStudioPopover
                resolution={exportResolution}
                format={exportFormat}
                transparent={exportTransparent}
                trimAlpha={exportTrimAlpha}
                showFrameGuide={showFrameGuide}
                pixelDimensions={exportDimensions}
                exportBusy={exportBusy}
                videoProgress={videoProgress}
                brandPackLabel={brandPackLabel}
                bookmarkCount={bookmarkCount}
                copiedOk={copiedExportOk}
                motionMode={exportMotionMode}
                hasSceneMotion={hasSceneMotion}
                onChangeMotionMode={onChangeMotionMode}
                onChangeResolution={onChangeResolution}
                onChangeFormat={onChangeFormat}
                onChangeTransparent={onChangeTransparent}
                onChangeTrimAlpha={onChangeTrimAlpha}
                onToggleFrameGuide={onToggleFrameGuide}
                onSaveImage={onSaveStudioImage}
                onCopyImage={onCopyStudioImage}
                onExportBrandPack={onExportBrandPack}
                onExportVideo={onExportVideo}
                onExportGif={onExportGif}
                onExportGlb={onExportGlb}
                onSendToChat={onSendToChat}
              />
            )}

            {openMenu === 'shapes' && (
              <div className="space-y-2 p-1 max-h-[380px] overflow-y-auto island-scroll">
                <button
                  type="button"
                  onClick={() => {
                    onCloseMenu();
                    onAddLabelBadge();
                  }}
                  className="w-full px-2 py-1.5 rounded-[7px] bg-[#2563EB]/10 hover:bg-[#2563EB]/18 text-[#2563EB] dark:text-[#60A5FA] flex items-center gap-1.5 text-[11px] font-semibold cursor-pointer"
                >
                  <Tag className="w-3.5 h-3.5" />
                  <span>3D Label Badge (Text + Plate)</span>
                </button>

                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] px-1 mb-1">
                    3D Device &amp; Product Mockups
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    {MOCKUP_FLYOUT_ITEMS.map((mk) => (
                      <button
                        key={mk.id}
                        type="button"
                        onClick={() => {
                          onCloseMenu();
                          onAddMockup(mk.id);
                        }}
                        className="px-2 py-1.5 rounded-[7px] flex items-center gap-1.5 text-[11px] font-medium hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer text-left"
                      >
                        <span className="text-[#2563EB] dark:text-[#60A5FA]">
                          {mk.id === 'device' ? (
                            <Smartphone className="w-3.5 h-3.5" />
                          ) : (
                            <Laptop className="w-3.5 h-3.5" />
                          )}
                        </span>
                        <span className="truncate">{mk.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {(['3D Solids', 'Logo Badges'] as const).map((group) => (
                  <div key={group}>
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] px-1 mb-1">
                      {group}
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      {SHAPE_FLYOUT_ITEMS.filter((i) => i.group === group).map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            onCloseMenu();
                            onAddShape(item.id);
                          }}
                          className="px-2 py-1.5 rounded-[7px] flex items-center gap-1.5 text-[11px] font-medium hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer text-left"
                        >
                          <span className="text-[#2563EB] dark:text-[#60A5FA]">
                            {shapeIcon(item.id)}
                          </span>
                          <span className="truncate">{item.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {openMenu === 'emblems' && (
              <div className="space-y-2 p-1">
                <div className="flex items-center justify-between px-1">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
                    {STUDIO3D_EMBLEMS.length} Vector Icons
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onCloseMenu();
                      onTriggerSvgUpload();
                    }}
                    className="text-[10.5px] font-medium text-[#2563EB] dark:text-[#60A5FA] hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Upload .SVG</span>
                  </button>
                </div>
                <div className="grid grid-cols-5 gap-0.5 p-0.5 rounded-[7px] bg-black/[0.04] dark:bg-white/[0.05]">
                  {(
                    [
                      { id: 'all', label: 'All' },
                      { id: 'light', label: 'Lights' },
                      { id: 'brand', label: 'Brand' },
                      { id: 'media', label: 'Media' },
                      { id: 'organic', label: 'Blob' },
                    ] as const
                  ).map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => onChangeEmblemCategory(c.id)}
                      className={miniSegCls(emblemCategory === c.id)}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-4 gap-1 max-h-[268px] overflow-y-auto island-scroll">
                  {STUDIO3D_EMBLEMS.filter(
                    (em) => emblemCategory === 'all' || em.category === emblemCategory
                  ).map((em) => (
                    <button
                      key={em.id}
                      type="button"
                      onClick={() => {
                        onCloseMenu();
                        onAddEmblem(em.id, em.label);
                      }}
                      title={
                        em.defaultLight
                          ? `${em.label} — live light icon (can turn ON/OFF)`
                          : em.label
                      }
                      className="relative h-12 rounded-[8px] border border-black/[0.06] dark:border-white/[0.08] hover:border-[#2563EB]/50 hover:bg-[#2563EB]/[0.06] flex flex-col items-center justify-center gap-1 cursor-pointer transition-colors"
                    >
                      {em.defaultLight && (
                        <Lightbulb className="w-2.5 h-2.5 text-amber-500 absolute top-1 right-1" />
                      )}
                      <span
                        className="w-4 h-4 text-[#181B20] dark:text-[#ECEFF4] [&>svg]:w-full [&>svg]:h-full [&>svg]:fill-current"
                        dangerouslySetInnerHTML={{ __html: em.svg }}
                      />
                      <span className="text-[9.5px] text-[#64748B] dark:text-[#94A3B8] truncate max-w-[90%]">
                        {em.label}
                      </span>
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
