import React from 'react';
import {
  Camera,
  Clapperboard,
  Compass,
  Eye,
  EyeOff,
  Film,
  HelpCircle,
  Layers3,
  Pause,
  Play,
  Plus,
  Redo2,
  RotateCcw,
  RotateCw,
  Search,
  Square,
  Sun,
  Undo2,
  X,
} from 'lucide-react';
import type {
  CameraProjectionMode,
  CameraViewId,
  SavedCameraBookmark,
  SceneLightingMode,
  ViewportShadingMode,
} from '../sceneTypes';
import { CAMERA_BUTTONS, FLOATING_CARD_CLS } from '../utils/workspaceHelpers';

export interface BottomDockProps {
  cleanView: boolean;
  isTightStage: boolean;
  isNarrowStage: boolean;
  canUndo: boolean;
  canRedo: boolean;
  cameraView: CameraViewId;
  cameraMode: CameraProjectionMode;
  activeBookmarkId: string | null;
  cameraBookmarks: SavedCameraBookmark[];
  reelPlaying: boolean;
  lighting: SceneLightingMode;
  shadingMode: ViewportShadingMode;
  hasSceneMotion: boolean;
  hasKeyframes: boolean;
  motionPlaying: boolean;
  autoSpin: boolean;
  timelineOpen: boolean;
  viewCubeOpen: boolean;
  shortcutsOpen: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onSelectCameraView: (view: CameraViewId) => void;
  onToggleCameraMode: () => void;
  onSaveCameraBookmark: () => void;
  onSelectCameraBookmark: (bm: SavedCameraBookmark) => void;
  onDeleteCameraBookmark: (id: string) => void;
  onTogglePreviewReel: () => void;
  onOpenCommandPalette: () => void;
  onCycleLighting: () => void;
  onCycleShadingMode: () => void;
  onToggleTimeline: () => void;
  onToggleMotionPlaying: () => void;
  onToggleAutoSpin: () => void;
  onToggleViewCube: () => void;
  onSetCleanView: (clean: boolean) => void;
  onToggleShortcuts: () => void;
}

export const BottomDock: React.FC<BottomDockProps> = ({
  cleanView,
  isTightStage,
  isNarrowStage,
  canUndo,
  canRedo,
  cameraView,
  cameraMode,
  activeBookmarkId,
  cameraBookmarks,
  reelPlaying,
  lighting,
  shadingMode,
  hasSceneMotion,
  hasKeyframes,
  motionPlaying,
  autoSpin,
  timelineOpen,
  viewCubeOpen,
  shortcutsOpen,
  onUndo,
  onRedo,
  onSelectCameraView,
  onToggleCameraMode,
  onSaveCameraBookmark,
  onSelectCameraBookmark,
  onDeleteCameraBookmark,
  onTogglePreviewReel,
  onOpenCommandPalette,
  onCycleLighting,
  onCycleShadingMode,
  onToggleTimeline,
  onToggleMotionPlaying,
  onToggleAutoSpin,
  onToggleViewCube,
  onSetCleanView,
  onToggleShortcuts,
}) => {
  if (cleanView) {
    return (
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="absolute bottom-3 right-3 z-20"
      >
        <button
          type="button"
          onClick={() => onSetCleanView(false)}
          className={`h-8 px-3 rounded-[10px] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${FLOATING_CARD_CLS}`}
        >
          <Eye className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
          <span>Show UI</span>
        </button>
      </div>
    );
  }

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      className="pointer-events-none absolute bottom-3 left-3 right-3 z-20 flex items-center justify-between gap-2"
    >
      {/* Left Dock: Undo/Redo + Camera Presets + Per-Project Saved Camera Angles */}
      <div
        className={`pointer-events-auto flex items-center gap-0.5 px-1.5 py-1 rounded-[12px] max-w-[calc(100%-220px)] overflow-x-auto [scrollbar-width:none] ${FLOATING_CARD_CLS}`}
      >
        <button
          type="button"
          disabled={!canUndo}
          onClick={onUndo}
          data-lumina-tooltip="Undo (Ctrl+Z)"
          className="w-7 h-7 shrink-0 rounded-[7px] flex items-center justify-center text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] disabled:opacity-35 cursor-pointer"
        >
          <Undo2 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          disabled={!canRedo}
          onClick={onRedo}
          data-lumina-tooltip="Redo (Ctrl+Y)"
          className="w-7 h-7 shrink-0 rounded-[7px] flex items-center justify-center text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] disabled:opacity-35 cursor-pointer"
        >
          <Redo2 className="w-3.5 h-3.5" />
        </button>

        <div className="w-px h-4 shrink-0 bg-black/[0.08] dark:bg-white/[0.08] mx-1" />

        {(isTightStage
          ? CAMERA_BUTTONS.filter((c) => c.id === 'hero' || c.id === 'front')
          : CAMERA_BUTTONS
        ).map((cam) => (
          <button
            key={cam.id}
            type="button"
            onClick={() => onSelectCameraView(cam.id)}
            className={`h-7 px-1.5 sm:px-2 shrink-0 rounded-[7px] text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
              !activeBookmarkId && cameraView === cam.id
                ? 'bg-[#2563EB] text-white'
                : 'text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.05] dark:hover:bg-white/[0.07]'
            }`}
          >
            {cam.label}
          </button>
        ))}

        {/* Saved Camera Angles (up to 6 per project) */}
        {!isTightStage && (
          <>
            <div className="w-px h-4 shrink-0 bg-black/[0.08] dark:bg-white/[0.08] mx-1" />
            {cameraBookmarks.map((bm) => {
              const active = activeBookmarkId === bm.id;
              return (
                <div
                  key={bm.id}
                  className={`group/bm relative h-7 shrink-0 rounded-[7px] inline-flex items-center transition-colors ${
                    active
                      ? 'bg-indigo-600 text-white'
                      : 'bg-black/[0.035] dark:bg-white/[0.05] text-[#334155] dark:text-[#CBD5E1] hover:bg-black/[0.07] dark:hover:bg-white/[0.09]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectCameraBookmark(bm)}
                    title={`Glide camera to "${bm.name}"`}
                    className="h-full pl-2 pr-1.5 text-[10.5px] font-medium whitespace-nowrap cursor-pointer inline-flex items-center gap-1"
                  >
                    <Camera className="w-2.5 h-2.5 opacity-75" />
                    <span>{bm.name}</span>
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteCameraBookmark(bm.id);
                    }}
                    title={`Remove "${bm.name}"`}
                    className={`h-full pr-1.5 pl-0.5 inline-flex items-center cursor-pointer transition-opacity ${
                      active
                        ? 'opacity-80 hover:opacity-100 text-white'
                        : 'opacity-45 group-hover/bm:opacity-100 hover:text-rose-500'
                    }`}
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                </div>
              );
            })}
            <button
              type="button"
              disabled={cameraBookmarks.length >= 6}
              onClick={onSaveCameraBookmark}
              data-lumina-tooltip={
                cameraBookmarks.length >= 6
                  ? 'Max 6 saved camera angles reached (delete one to add)'
                  : 'Save current camera angle for this project (also used by Brand Pack & Camera Reel)'
              }
              className="h-7 px-1.5 shrink-0 rounded-[7px] text-[10.5px] font-medium text-[#2563EB] dark:text-[#60A5FA] hover:bg-[#2563EB]/10 inline-flex items-center gap-0.5 cursor-pointer disabled:opacity-40 whitespace-nowrap"
            >
              <Plus className="w-3 h-3" />
              <span className="hidden md:inline">View</span>
            </button>
            {cameraBookmarks.length >= 2 && (
              <button
                type="button"
                onClick={onTogglePreviewReel}
                data-lumina-tooltip={
                  reelPlaying
                    ? 'Stop Camera Reel preview'
                    : 'Preview smooth cinematic Camera Reel across your saved views'
                }
                className={`h-7 px-1.5 shrink-0 rounded-[7px] text-[10.5px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors ${
                  reelPlaying
                    ? 'bg-violet-600 text-white'
                    : 'text-violet-600 dark:text-violet-400 hover:bg-violet-500/12'
                }`}
              >
                {reelPlaying ? (
                  <Square className="w-2.5 h-2.5 fill-current" />
                ) : (
                  <Clapperboard className="w-3 h-3" />
                )}
                <span className="hidden md:inline">{reelPlaying ? 'Stop' : 'Reel'}</span>
              </button>
            )}
          </>
        )}

        <div className="w-px h-4 shrink-0 bg-black/[0.08] dark:bg-white/[0.08] mx-0.5" />

        <button
          type="button"
          onClick={onToggleCameraMode}
          data-lumina-tooltip={
            cameraMode === 'orthographic'
              ? 'Orthographic Lens (flat isometric/technical projection · Click for Perspective)'
              : 'Perspective Lens (natural 3D depth · Click for Orthographic)'
          }
          data-tooltip-shortcut="5"
          className={`h-7 px-2 shrink-0 rounded-[7px] text-[10.5px] font-semibold font-mono transition-colors cursor-pointer whitespace-nowrap ${
            cameraMode === 'orthographic'
              ? 'bg-[#2563EB] text-white'
              : 'text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.05] dark:hover:bg-white/[0.07]'
          }`}
        >
          {cameraMode === 'orthographic' ? 'Ortho' : 'Persp'}
        </button>

        <button
          type="button"
          onClick={() => onSelectCameraView('hero')}
          data-lumina-tooltip="Reset camera view"
          className="w-7 h-7 shrink-0 rounded-[7px] flex items-center justify-center text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Right Dock: Quick Studio Utilities */}
      <div className={`pointer-events-auto flex items-center gap-0.5 px-1 py-1 rounded-[11px] shrink-0 ${FLOATING_CARD_CLS}`}>
        <button
          type="button"
          onClick={onOpenCommandPalette}
          data-lumina-tooltip="Command Palette"
          data-tooltip-shortcut="/"
          aria-label="Command Palette"
          className="w-7 h-7 rounded-[7px] flex items-center justify-center text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer"
        >
          <Search className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onCycleLighting}
          data-lumina-tooltip={`Lighting: ${lighting}`}
          aria-label="Cycle lighting"
          className="w-7 h-7 rounded-[7px] flex items-center justify-center text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer"
        >
          <Sun className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
        </button>
        <button
          type="button"
          onClick={onCycleShadingMode}
          data-lumina-tooltip={`Viewport Shading: ${shadingMode} (Click or press Z to cycle)`}
          data-tooltip-shortcut="Z"
          aria-label="Cycle Viewport Shading"
          className={`h-7 ${
            shadingMode !== 'rendered' ? 'px-1.5' : 'w-7'
          } rounded-[7px] flex items-center justify-center gap-1 cursor-pointer transition-colors ${
            shadingMode !== 'rendered'
              ? 'bg-indigo-600 text-white text-[10px] font-semibold font-mono'
              : 'text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.05] dark:hover:bg-white/[0.07]'
          }`}
        >
          {shadingMode === 'rendered' ? (
            <Layers3 className="w-3.5 h-3.5" />
          ) : (
            <span>
              {shadingMode === 'clay' ? 'Clay' : shadingMode === 'wireframe' ? 'Wire' : 'Norm'}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={onToggleTimeline}
          data-lumina-tooltip={
            timelineOpen ? 'Hide Keyframe Animation Timeline' : 'Open Keyframe Animation Timeline'
          }
          aria-label="Toggle Keyframe Animation Timeline"
          aria-pressed={timelineOpen}
          className={`w-7 h-7 rounded-[7px] flex items-center justify-center cursor-pointer transition-colors ${
            timelineOpen
              ? 'bg-[#2563EB] text-white'
              : hasKeyframes
                ? 'bg-[#2563EB]/14 text-[#2563EB] dark:bg-[#60A5FA]/18 dark:text-[#60A5FA]'
                : 'text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.05] dark:hover:bg-white/[0.07]'
          }`}
        >
          <Film className="w-3.5 h-3.5" />
        </button>
        {hasSceneMotion && (
          <button
            type="button"
            onClick={onToggleMotionPlaying}
            data-lumina-tooltip={motionPlaying ? 'Pause 3D Motion' : 'Play 3D Motion'}
            aria-label="Play or Pause 3D Motion"
            className={`w-7 h-7 rounded-[7px] flex items-center justify-center cursor-pointer transition-colors ${
              motionPlaying
                ? 'bg-[#2563EB] text-white'
                : 'text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.05] dark:hover:bg-white/[0.07]'
            }`}
          >
            {motionPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          </button>
        )}
        <button
          type="button"
          onClick={onToggleAutoSpin}
          data-lumina-tooltip={autoSpin ? 'Stop spin' : 'Turntable spin'}
          aria-label="Toggle spin"
          className={`w-7 h-7 rounded-[7px] flex items-center justify-center cursor-pointer transition-colors ${
            autoSpin
              ? 'bg-[#2563EB] text-white'
              : 'text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.05] dark:hover:bg-white/[0.07]'
          }`}
        >
          <RotateCw className="w-3.5 h-3.5" />
        </button>
        {!isNarrowStage && (
          <button
            type="button"
            onClick={onToggleViewCube}
            data-lumina-tooltip={viewCubeOpen ? 'Hide 3D ViewCube' : 'Show 3D ViewCube'}
            data-tooltip-shortcut="Shift + M"
            aria-label="Toggle 3D ViewCube"
            aria-pressed={viewCubeOpen}
            className={`w-7 h-7 rounded-[7px] flex items-center justify-center cursor-pointer transition-colors ${
              viewCubeOpen
                ? 'bg-[#2563EB]/14 text-[#2563EB] dark:bg-[#60A5FA]/18 dark:text-[#60A5FA]'
                : 'text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.05] dark:hover:bg-white/[0.07]'
            }`}
          >
            <Compass className="w-3.5 h-3.5" />
          </button>
        )}
        <button
          type="button"
          onClick={() => onSetCleanView(true)}
          data-lumina-tooltip="Clean View"
          data-tooltip-shortcut="U"
          aria-label="Clean View"
          className="w-7 h-7 rounded-[7px] flex items-center justify-center text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer"
        >
          <EyeOff className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onToggleShortcuts}
          data-lumina-tooltip="3D Studio shortcuts"
          data-tooltip-shortcut="?"
          aria-label="3D Studio keyboard shortcuts"
          aria-pressed={shortcutsOpen}
          className={`w-7 h-7 rounded-[7px] flex items-center justify-center cursor-pointer transition-colors ${
            shortcutsOpen
              ? 'bg-[#2563EB]/14 text-[#2563EB] dark:bg-[#60A5FA]/18 dark:text-[#60A5FA]'
              : 'text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.05] dark:hover:bg-white/[0.07]'
          }`}
        >
          <HelpCircle className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
