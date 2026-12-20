import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createDefaultScene, SCENE_3D_TEMPLATES } from '../data/sceneTemplates';
import { STYLE_LOOK_TEMPLATES, type StyleLookCategory } from '../data/styleLooks';
import { STUDIO3D_EMBLEMS } from '../emblems3d';
import type { Lumina3DCanvasEngine } from '../engine/canvas3dEngine';
import type { MarqueeRect, SceneStats } from '../engine/engineTypes';
import type {
  CameraViewId,
  ExportFormatId,
  ExportMotionMode,
  ExportResolutionId,
  KeyframeEasing,
  Scene3DDocument,
  SceneEnvConfig,
  SceneLightingMode,
  SceneObject3D,
  Studio3DMaterialPreset,
  TemplateCategory,
  TransformToolMode,
  ViewportShadingMode,
} from '../sceneTypes';
import { applyDirectorPlanToScene, type DirectorPlan } from '../utils/sceneAIDirector';
import {
  type ContextMenuState,
  getExportFrameMeta,
  type InlineTextEditState,
  type Lumina3DWorkspaceProps,
  MAX_HISTORY,
} from '../utils/workspaceHelpers';
import { useStudio3DCommands } from './useStudio3DCommands';
import { useStudio3DMediaIO } from './useStudio3DMediaIO';
import { useStudio3DSceneActions } from './useStudio3DSceneActions';
import { type Studio3DPrefsState, useStudio3DSettings } from './useStudio3DSettings';
import { useStudio3DViewport } from './useStudio3DViewport';

export const LIGHTING_ORDER: SceneLightingMode[] = [
  'studio',
  'product',
  'warm',
  'cool',
  'rim',
  'dramatic',
  'sunset',
];

export const SHADING_ORDER: ViewportShadingMode[] = [
  'rendered',
  'clay',
  'wireframe',
  'normals',
];

/**
 * Central state and action coordinator for Lumina3DWorkspace.
 * Keeps document history, OS app-data settings, material presets, viewport engine,
 * scene actions, media IO, and command palette cleanly orchestrated.
 */
export function useStudio3DWorkspaceState({
  isActive,
  activeVaultFile = null,
  loadedVaultScene = null,
  onMarkVaultDirty,
  onSaveToVault,
  flushVaultSaveRef,
  onCreateVault3DScene,
  onRenameActiveVaultFile,
  onSendToDraw,
  onSendToChat,
  onSendToSlide,
  onNotify,
}: Lumina3DWorkspaceProps) {
  const [doc, setDoc] = useState<Scene3DDocument>(() => createDefaultScene());
  const [history, setHistory] = useState<Scene3DDocument[]>([]);
  const [future, setFuture] = useState<Scene3DDocument[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>(() => {
    const init = createDefaultScene();
    return init.objects[0] ? [init.objects[0].id] : [];
  });
  const [toolMode, setToolMode] = useState<TransformToolMode>('select');
  const [boxSelectMode, setBoxSelectMode] = useState<boolean>(false);
  const [marqueeRect, setMarqueeRect] = useState<MarqueeRect | null>(null);
  const [aiDirectorOpen, setAiDirectorOpen] = useState<boolean>(false);
  const [reelPlaying, setReelPlaying] = useState<boolean>(false);
  const [gizmoSpace, setGizmoSpace] = useState<'world' | 'local'>('world');
  const [cameraView, setCameraView] = useState<CameraViewId>('hero');
  const [activeBookmarkId, setActiveBookmarkId] = useState<string | null>(null);
  const [leftDrawer, setLeftDrawer] = useState<'none' | 'templates' | 'layers'>('none');
  const [inspectorOpen, setInspectorOpen] = useState<boolean>(true);
  const [viewCubeOpen, setViewCubeOpen] = useState<boolean>(true);
  const [inspectorTab, setInspectorTab] = useState<'style' | 'edge' | 'move'>('style');
  const [showExactNumbers, setShowExactNumbers] = useState<boolean>(false);
  const [templateDrawerTab, setTemplateDrawerTab] = useState<'looks' | 'scenes'>('looks');
  const [styleLookCategory, setStyleLookCategory] = useState<StyleLookCategory>('All');
  const [styleLookScope, setStyleLookScope] = useState<'all' | 'selected'>('all');
  const [styleLookIncludeStage, setStyleLookIncludeStage] = useState<boolean>(true);
  const [styleLookKeepShape, setStyleLookKeepShape] = useState<boolean>(false);
  const [activeStyleLookId, setActiveStyleLookId] = useState<string | null>(null);
  const [templateCategory, setTemplateCategory] = useState<TemplateCategory>('All');
  const [templateInsertMode, setTemplateInsertMode] = useState<'add' | 'replace'>('add');
  const [openMenu, setOpenMenu] = useState<null | 'canvas' | 'export' | 'shapes' | 'emblems'>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [cleanView, setCleanView] = useState<boolean>(false);
  const [shortcutsOpen, setShortcutsOpen] = useState<boolean>(false);
  const [quickCreateOpen, setQuickCreateOpen] = useState<boolean>(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState<boolean>(false);
  const [showBeginnerTip, setShowBeginnerTip] = useState<boolean>(true);
  const [renamingScene, setRenamingScene] = useState<boolean>(false);
  const [sceneNameDraft, setSceneNameDraft] = useState<string>('');
  const [gizmoHud, setGizmoHud] = useState<string | null>(null);
  const [timelineOpen, setTimelineOpen] = useState<boolean>(false);
  const [timelineTime, setTimelineTime] = useState<number>(0);
  const [timelinePlaying, setTimelinePlaying] = useState<boolean>(false);
  const [timelineLoop, setTimelineLoop] = useState<boolean>(true);
  const [timelineEasing, setTimelineEasing] = useState<KeyframeEasing>('easeInOut');
  const [sceneStats, setSceneStats] = useState<SceneStats | null>(null);

  const [exportResolution, setExportResolution] = useState<ExportResolutionId>('4k');
  const [exportFormat, setExportFormat] = useState<ExportFormatId>('png');
  const [exportTransparent, setExportTransparent] = useState<boolean>(false);
  const [exportTrimAlpha, setExportTrimAlpha] = useState<boolean>(false);
  const [exportMotionMode, setExportMotionMode] = useState<ExportMotionMode>('turntable');
  const [showFrameGuide, setShowFrameGuide] = useState<boolean>(false);
  const [emblemCategory, setEmblemCategory] = useState<
    'all' | 'light' | 'brand' | 'media' | 'organic'
  >('all');
  const [blobIconMode, setBlobIconMode] = useState<'convert' | 'mount'>('convert');

  // Shared DOM & engine refs
  const stageRef = useRef<HTMLDivElement | null>(null);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<Lumina3DCanvasEngine | null>(null);
  const menuBtnRef = useRef<HTMLButtonElement | null>(null);
  const exportBtnRef = useRef<HTMLButtonElement | null>(null);
  const shapesBtnRef = useRef<HTMLButtonElement | null>(null);
  const emblemsBtnRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const contextMenuRef = useRef<HTMLDivElement | null>(null);
  const lastCoalesceRef = useRef<number>(0);

  const docRef = useRef<Scene3DDocument>(doc);
  docRef.current = doc;
  const historyRef = useRef<Scene3DDocument[]>(history);
  historyRef.current = history;
  const futureRef = useRef<Scene3DDocument[]>(future);
  futureRef.current = future;
  const selectedIdsRef = useRef<string[]>(selectedIds);
  selectedIdsRef.current = selectedIds;
  const gizmoSpaceRef = useRef<'world' | 'local'>(gizmoSpace);
  gizmoSpaceRef.current = gizmoSpace;
  const scheduleVaultAutoSaveRef = useRef<() => void>(() => {});
  const openInlineEditorBridgeRef = useRef<
    (objectId: string, screenPt?: { x: number; y: number }) => void
  >(() => {});
  const setInlineEditBridgeRef = useRef<
    React.Dispatch<React.SetStateAction<InlineTextEditState | null>>
  >(() => {});

  // Derived selection flags
  const primarySelectedId = selectedIds[0] ?? null;
  const selectedObjects = useMemo(
    () => doc.objects.filter((o) => selectedIds.includes(o.id)),
    [doc.objects, selectedIds]
  );
  const selectedObj = useMemo(
    () => doc.objects.find((o) => o.id === primarySelectedId) ?? null,
    [doc.objects, primarySelectedId]
  );
  const hasKeyframes = useMemo(
    () => doc.objects.some((o) => o.visible && o.keyframes && o.keyframes.length >= 2),
    [doc.objects]
  );
  const hasSceneMotion = useMemo(
    () =>
      doc.objects.some(
        (o) =>
          o.visible &&
          ((o.motion && o.motion !== 'none') || (o.keyframes && o.keyframes.length >= 2))
      ),
    [doc.objects]
  );
  const hasGroupedSelection = useMemo(
    () => selectedObjects.some((o) => Boolean(o.groupId)),
    [selectedObjects]
  );
  const canGroupSelection = useMemo(() => {
    if (selectedObjects.length < 2) return false;
    const gids = new Set(selectedObjects.map((o) => o.groupId).filter(Boolean));
    return !(gids.size === 1 && selectedObjects.every((o) => o.groupId));
  }, [selectedObjects]);

  // OS app-data settings & Brand Material Presets
  const fullPrefsState = useMemo<Studio3DPrefsState>(
    () => ({
      inspectorOpen,
      viewCubeOpen,
      gizmoSpace,
      showBeginnerTip,
      snapToGrid: doc.env.snapToGrid,
      exportResolution,
      exportFormat,
      exportTransparent,
      exportTrimAlpha,
      showFrameGuide,
      templateInsertMode,
    }),
    [
      inspectorOpen,
      viewCubeOpen,
      gizmoSpace,
      showBeginnerTip,
      doc.env.snapToGrid,
      exportResolution,
      exportFormat,
      exportTransparent,
      exportTrimAlpha,
      showFrameGuide,
      templateInsertMode,
    ]
  );

  const handleHydratePrefs = useCallback((p: Partial<Studio3DPrefsState>) => {
    if (typeof p.inspectorOpen === 'boolean') setInspectorOpen(p.inspectorOpen);
    if (typeof p.viewCubeOpen === 'boolean') setViewCubeOpen(p.viewCubeOpen);
    if (p.gizmoSpace === 'world' || p.gizmoSpace === 'local') setGizmoSpace(p.gizmoSpace);
    if (typeof p.showBeginnerTip === 'boolean') setShowBeginnerTip(p.showBeginnerTip);
    if (p.exportResolution) setExportResolution(p.exportResolution);
    if (p.exportFormat) setExportFormat(p.exportFormat);
    if (typeof p.exportTransparent === 'boolean') setExportTransparent(p.exportTransparent);
    if (typeof p.exportTrimAlpha === 'boolean') setExportTrimAlpha(p.exportTrimAlpha);
    if (typeof p.showFrameGuide === 'boolean') setShowFrameGuide(p.showFrameGuide);
    if (p.templateInsertMode === 'add' || p.templateInsertMode === 'replace') {
      setTemplateInsertMode(p.templateInsertMode);
    }
  }, []);

  const { materialPresets, saveMaterialPreset, deleteMaterialPreset } = useStudio3DSettings({
    prefs: fullPrefsState,
    onHydratePrefs: handleHydratePrefs,
    docRef,
    setDoc,
    onNotify,
  });

  // Document mutation + Undo/Redo (pure state updates — zero side effects inside updaters)
  const commitDoc = useCallback(
    (updater: (prev: Scene3DDocument) => Scene3DDocument, coalesce = false) => {
      const prev = docRef.current;
      const next = updater(prev);
      if (next === prev) return;
      docRef.current = next;
      setDoc(next);
      const now = Date.now();
      if (!coalesce || now - lastCoalesceRef.current > 420) {
        const nextHistory = [...historyRef.current.slice(-(MAX_HISTORY - 1)), prev];
        historyRef.current = nextHistory;
        futureRef.current = [];
        setHistory(nextHistory);
        setFuture([]);
        lastCoalesceRef.current = now;
      }
      scheduleVaultAutoSaveRef.current();
    },
    []
  );

  const updateObjectsByIds = useCallback(
    (ids: string[], patch: Partial<SceneObject3D>, coalesce = true) => {
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      commitDoc(
        (prev) => ({
          ...prev,
          objects: prev.objects.map((o) => (idSet.has(o.id) ? { ...o, ...patch } : o)),
        }),
        coalesce
      );
    },
    [commitDoc]
  );

  const updateSelected = useCallback(
    (patch: Partial<SceneObject3D>, coalesce = true) => {
      updateObjectsByIds(selectedIdsRef.current, patch, coalesce);
    },
    [updateObjectsByIds]
  );

  const updateEnv = useCallback(
    (patch: Partial<SceneEnvConfig>) => {
      commitDoc((prev) => ({ ...prev, env: { ...prev.env, ...patch } }), false);
    },
    [commitDoc]
  );

  const handleUndo = useCallback(() => {
    const h = historyRef.current;
    if (h.length === 0) return;
    const prev = h[h.length - 1];
    const nextHistory = h.slice(0, -1);
    const nextFuture = [docRef.current, ...futureRef.current.slice(0, MAX_HISTORY - 1)];
    historyRef.current = nextHistory;
    futureRef.current = nextFuture;
    docRef.current = prev;
    setHistory(nextHistory);
    setFuture(nextFuture);
    setDoc(prev);
    scheduleVaultAutoSaveRef.current();
  }, []);

  const handleRedo = useCallback(() => {
    const f = futureRef.current;
    if (f.length === 0) return;
    const next = f[0];
    const nextFuture = f.slice(1);
    const nextHistory = [...historyRef.current.slice(-(MAX_HISTORY - 1)), docRef.current];
    futureRef.current = nextFuture;
    historyRef.current = nextHistory;
    docRef.current = next;
    setFuture(nextFuture);
    setHistory(nextHistory);
    setDoc(next);
    scheduleVaultAutoSaveRef.current();
  }, []);

  const openInlineTextEditor = useCallback(
    (id: string, pt?: { x: number; y: number }) => openInlineEditorBridgeRef.current(id, pt),
    []
  );
  const setInlineTextEditBridge = useCallback(
    (v: React.SetStateAction<InlineTextEditState | null>) => setInlineEditBridgeRef.current(v),
    []
  );

  // Scene Actions + Media IO + Viewport Engine Hooks
  const actions = useStudio3DSceneActions({
    docRef,
    selectedIdsRef,
    engineRef,
    gizmoSpaceRef,
    isNarrowStage: false,
    templateInsertMode,
    styleLookScope,
    styleLookIncludeStage,
    styleLookKeepShape,
    commitDoc,
    updateObjectsByIds,
    updateSelected,
    setSelectedIds,
    setToolMode,
    setInspectorOpen,
    setInspectorTab,
    setLeftDrawer,
    setCameraView,
    setActiveBookmarkId,
    setActiveStyleLookId,
    setInlineTextEdit: setInlineTextEditBridge,
    setGizmoHud,
    openInlineTextEditorFor: openInlineTextEditor,
    onNotify,
  });

  const media = useStudio3DMediaIO({
    isActive,
    doc,
    docRef,
    selectedIdsRef,
    engineRef,
    activeVaultFile,
    loadedVaultScene,
    exportResolution,
    exportFormat,
    exportTransparent,
    exportTrimAlpha,
    exportMotionMode,
    hasSceneMotion,
    onMarkVaultDirty,
    onSaveToVault,
    flushVaultSaveRef,
    onSendToDraw,
    onSendToChat,
    onSendToSlide,
    onNotify,
    setDoc,
    setHistory,
    setFuture,
    setSelectedIds,
    setInlineTextEdit: setInlineTextEditBridge,
    setRenamingScene,
    setInspectorTab,
    setInspectorOpen,
    setOpenMenu,
    commitDoc,
    updateObjectsByIds,
    handleAddObject: actions.handleAddObject,
    scheduleVaultAutoSaveRef,
  });

  const vp = useStudio3DViewport({
    isActive,
    doc,
    docRef,
    selectedIds,
    selectedIdsRef,
    toolMode,
    boxSelectMode,
    gizmoSpace,
    gizmoSpaceRef,
    engineRef,
    mountRef,
    stageRef,
    popoverRef,
    contextMenuRef,
    menuBtnRef,
    exportBtnRef,
    shapesBtnRef,
    emblemsBtnRef,
    openMenu,
    contextMenu,
    setOpenMenu,
    setContextMenu,
    setSelectedIds,
    setGizmoHud,
    setMarqueeRect,
    setTimelineTime,
    setSceneStats,
    commitDoc,
    updateObjectsByIds,
    expandGroupIds: actions.expandGroupIds,
    handleAddObject: actions.handleAddObject,
    handleNudgeDepth: actions.handleNudgeDepth,
    importPhotoBlob: media.importPhotoBlob,
    importModelFile: media.importModelFile,
    loadProjectFromText: media.loadProjectFromText,
  });
  openInlineEditorBridgeRef.current = vp.openInlineTextEditorFor;
  setInlineEditBridgeRef.current = vp.setInlineTextEdit;

  useEffect(() => {
    engineRef.current?.setTimelinePlaying(timelinePlaying);
  }, [timelinePlaying]);

  useEffect(() => {
    engineRef.current?.setTimelineLoop(timelineLoop);
  }, [timelineLoop]);

  const handleScrubTimeline = useCallback((tSec: number) => {
    setTimelinePlaying(false);
    setTimelineTime(tSec);
    engineRef.current?.setTimelinePlaying(false);
    engineRef.current?.setTimelineTime(tSec);
  }, []);

  const handleToggleTimelinePlay = useCallback(() => {
    setTimelinePlaying((prev) => {
      const next = !prev;
      engineRef.current?.setTimelinePlaying(next);
      return next;
    });
  }, []);

  const handleToggleTimelineLoop = useCallback(() => {
    setTimelineLoop((prev) => {
      const next = !prev;
      engineRef.current?.setTimelineLoop(next);
      return next;
    });
  }, []);

  const handleCycleShadingMode = useCallback(() => {
    const cur = docRef.current.env.shadingMode ?? 'rendered';
    const next = SHADING_ORDER[(SHADING_ORDER.indexOf(cur) + 1) % SHADING_ORDER.length];
    updateEnv({ shadingMode: next });
  }, [updateEnv]);

  const timelineTimeRef = useRef<number>(timelineTime);
  timelineTimeRef.current = timelineTime;
  const timelineEasingRef = useRef<KeyframeEasing>(timelineEasing);
  timelineEasingRef.current = timelineEasing;

  const handleAddKeyframeNow = useCallback(() => {
    actions.handleAddKeyframe(timelineTimeRef.current, timelineEasingRef.current);
  }, [actions]);

  const isNarrowStage = vp.stageSize.width < 680;
  const isCompactStage = vp.stageSize.width < 920;
  const isTightStage = vp.stageSize.width < 520;

  const handleApplyMaterialPreset = useCallback(
    (p: Studio3DMaterialPreset) => {
      updateSelected(
        {
          color: p.color,
          gradientColor: p.gradientColor,
          gradientAngle: p.gradientAngle,
          sideColor: p.sideColor,
          sideFinish: p.sideFinish,
          finish: p.finish,
          metalness: p.metalness,
          roughness: p.roughness,
          clearcoat: p.clearcoat,
          iridescence: p.iridescence,
          emissiveIntensity: p.emissiveIntensity,
          brushed: p.brushed,
        },
        false
      );
    },
    [updateSelected]
  );

  const handleSaveMaterialPresetFromSelection = useCallback(() => {
    const obj = docRef.current.objects.find((o) => o.id === selectedIdsRef.current[0]);
    if (!obj) {
      onNotify?.('No object selected', 'Select an object first to save its material.', 'info');
      return;
    }
    saveMaterialPreset(obj);
  }, [onNotify, saveMaterialPreset]);

  const handleToggleCameraMode = useCallback(() => {
    const nextMode =
      (docRef.current.env.cameraMode ?? 'perspective') === 'perspective'
        ? 'orthographic'
        : 'perspective';
    updateEnv({ cameraMode: nextMode });
  }, [updateEnv]);

  const handleToggleReelPreview = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    if (reelPlaying) {
      engine.stopCameraReel();
      setReelPlaying(false);
      return;
    }
    const bookmarks = docRef.current.cameraBookmarks ?? [];
    if (bookmarks.length < 2) {
      onNotify?.('Need 2+ Camera Views', 'Save at least 2 camera bookmarks in the bottom dock first.', 'info');
      return;
    }
    setReelPlaying(true);
    engine.previewCameraReel(bookmarks, Math.max(4, bookmarks.length * 1.8), () => {
      setReelPlaying(false);
    });
  }, [onNotify, reelPlaying]);

  const handleApplyDirectorPlan = useCallback(
    (plan: DirectorPlan) => {
      commitDoc((prev) => applyDirectorPlanToScene(plan, prev, selectedIdsRef.current), false);
      if (plan.cameraPreset) {
        setActiveBookmarkId(null);
        setCameraView(plan.cameraPreset);
        engineRef.current?.setCameraView(plan.cameraPreset);
      }
    },
    [commitDoc]
  );

  const commandItems = useStudio3DCommands({
    isActive,
    isCompactStage,
    docRef,
    selectedIdsRef,
    engineRef,
    svgInputRef: media.svgInputRef,
    photoInputRef: media.photoInputRef,
    modelInputRef: media.modelInputRef,
    fontInputRef: media.fontInputRef,
    replacePhotoTargetIdRef: media.replacePhotoTargetIdRef,
    replaceModelTargetIdRef: media.replaceModelTargetIdRef,
    setSelectedIds,
    setToolMode,
    setBoxSelectMode,
    setAiDirectorOpen,
    setGizmoSpace,
    setInspectorOpen,
    setLeftDrawer,
    setTemplateDrawerTab,
    setCameraView,
    setActiveBookmarkId,
    setShowFrameGuide,
    setViewCubeOpen,
    setCleanView,
    setShortcutsOpen,
    setQuickCreateOpen,
    setCommandPaletteOpen,
    setOpenMenu,
    setContextMenu,
    setInlineTextEdit: vp.setInlineTextEdit,
    handleUndo,
    handleRedo,
    handleSaveToVaultNow: media.handleSaveToVaultNow,
    onCreateVault3DScene: onCreateVault3DScene ? () => onCreateVault3DScene() : undefined,
    handleAddObject: actions.handleAddObject,
    handleAddLabelBadge: actions.handleAddLabelBadge,
    handleAddLogoLockup: actions.handleAddLogoLockup,
    handleAutoLayout: actions.handleAutoLayout,
    handleCycleColorHarmony: actions.handleCycleColorHarmony,
    handleDuplicateSelected: actions.handleDuplicateSelected,
    handleDeleteSelected: actions.handleDeleteSelected,
    handleGroupSelection: actions.handleGroupSelection,
    handleUngroupSelection: actions.handleUngroupSelection,
    handleCopyStyle: actions.handleCopyStyle,
    handlePasteStyle: actions.handlePasteStyle,
    handleCameraNudge: actions.handleCameraNudge,
    handleDepthStack: actions.handleDepthStack,
    handleNudgeDepth: actions.handleNudgeDepth,
    handleRotateDelta: actions.handleRotateDelta,
    handleToggleLight: () => actions.handleToggleLight(),
    handleSaveCameraBookmark: actions.handleSaveCameraBookmark,
    handleSaveMaterialPresetFromSelection,
    handleSaveStudioImage: media.handleSaveStudioImage,
    handleExportBrandPack: media.handleExportBrandPack,
    handleExportVideo: media.handleExportVideo,
    handleExportGif: media.handleExportGif,
    handleExportGlb: media.handleExportGlb,
    handleSendToChat: onSendToChat ? media.handleSendToChat : undefined,
    handleToggleCameraMode,
    handleToggleReelPreview,
    openInlineTextEditorFor: vp.openInlineTextEditorFor,
    updateEnv,
    updateSelected,
    timelineOpen,
    setTimelineOpen,
    handleAddKeyframeNow,
    handleToggleTimelinePlay,
    handleCycleShadingMode,
  });

  const filteredStyleLooks = useMemo(
    () =>
      styleLookCategory === 'All'
        ? STYLE_LOOK_TEMPLATES
        : STYLE_LOOK_TEMPLATES.filter((l) => l.category === styleLookCategory),
    [styleLookCategory]
  );
  const filteredTemplates = useMemo(
    () =>
      templateCategory === 'All'
        ? SCENE_3D_TEMPLATES
        : SCENE_3D_TEMPLATES.filter((t) => t.category === templateCategory),
    [templateCategory]
  );
  const emblemMap = useMemo(() => new Map(STUDIO3D_EMBLEMS.map((e) => [e.id, e.svg])), []);

  const exportDimensions = useMemo(
    () => engineRef.current?.getExportDimensions(exportResolution) ?? { width: 3840, height: 2160 },
    [exportResolution, vp.stageSize.width, vp.stageSize.height]
  );

  const exportFrameMeta = useMemo(() => {
    const meta = getExportFrameMeta(exportResolution, vp.stageSize);
    const maxW = Math.max(180, vp.stageSize.width - 120);
    const maxH = Math.max(140, vp.stageSize.height - 130);
    const ratio = meta.width / Math.max(1, meta.height);
    let boxW = maxW;
    let boxH = boxW / ratio;
    if (boxH > maxH) {
      boxH = maxH;
      boxW = boxH * ratio;
    }
    return { ...meta, boxW: Math.round(boxW), boxH: Math.round(boxH) };
  }, [exportResolution, vp.stageSize]);

  const handleSelectCameraView = useCallback((view: CameraViewId) => {
    setActiveBookmarkId(null);
    setCameraView(view);
    engineRef.current?.setCameraView(view);
  }, []);

  const handleCommitSceneRename = useCallback(() => {
    const clean = sceneNameDraft.trim();
    if (clean && clean !== doc.name) {
      commitDoc((p) => ({ ...p, name: clean }), false);
      onRenameActiveVaultFile?.(clean);
    }
    setRenamingScene(false);
  }, [commitDoc, doc.name, onRenameActiveVaultFile, sceneNameDraft]);

  return {
    doc,
    history,
    future,
    selectedIds,
    setSelectedIds,
    selectedIdsRef,
    primarySelectedId,
    selectedObjects,
    selectedObj,
    hasKeyframes,
    hasSceneMotion,
    hasGroupedSelection,
    canGroupSelection,
    toolMode,
    setToolMode,
    boxSelectMode,
    setBoxSelectMode,
    marqueeRect,
    aiDirectorOpen,
    setAiDirectorOpen,
    reelPlaying,
    gizmoSpace,
    setGizmoSpace,
    cameraView,
    activeBookmarkId,
    leftDrawer,
    setLeftDrawer,
    inspectorOpen,
    setInspectorOpen,
    viewCubeOpen,
    setViewCubeOpen,
    inspectorTab,
    setInspectorTab,
    showExactNumbers,
    setShowExactNumbers,
    templateDrawerTab,
    setTemplateDrawerTab,
    styleLookCategory,
    setStyleLookCategory,
    styleLookScope,
    setStyleLookScope,
    styleLookIncludeStage,
    setStyleLookIncludeStage,
    styleLookKeepShape,
    setStyleLookKeepShape,
    activeStyleLookId,
    templateCategory,
    setTemplateCategory,
    templateInsertMode,
    setTemplateInsertMode,
    openMenu,
    setOpenMenu,
    contextMenu,
    setContextMenu,
    cleanView,
    setCleanView,
    shortcutsOpen,
    setShortcutsOpen,
    quickCreateOpen,
    setQuickCreateOpen,
    commandPaletteOpen,
    setCommandPaletteOpen,
    showBeginnerTip,
    setShowBeginnerTip,
    renamingScene,
    setRenamingScene,
    sceneNameDraft,
    setSceneNameDraft,
    gizmoHud,
    timelineOpen,
    setTimelineOpen,
    timelineTime,
    timelinePlaying,
    timelineLoop,
    timelineEasing,
    setTimelineEasing,
    sceneStats,
    exportResolution,
    setExportResolution,
    exportFormat,
    setExportFormat,
    exportTransparent,
    setExportTransparent,
    exportTrimAlpha,
    setExportTrimAlpha,
    exportMotionMode,
    setExportMotionMode,
    showFrameGuide,
    setShowFrameGuide,
    emblemCategory,
    setEmblemCategory,
    blobIconMode,
    setBlobIconMode,
    stageRef,
    mountRef,
    engineRef,
    menuBtnRef,
    exportBtnRef,
    shapesBtnRef,
    emblemsBtnRef,
    popoverRef,
    contextMenuRef,
    materialPresets,
    saveMaterialPreset,
    deleteMaterialPreset,
    handleApplyMaterialPreset,
    commitDoc,
    updateObjectsByIds,
    updateSelected,
    updateEnv,
    handleUndo,
    handleRedo,
    handleToggleCameraMode,
    handleToggleReelPreview,
    handleApplyDirectorPlan,
    handleScrubTimeline,
    handleToggleTimelinePlay,
    handleToggleTimelineLoop,
    handleCycleShadingMode,
    handleAddKeyframeNow,
    actions,
    media,
    vp,
    commandItems,
    filteredStyleLooks,
    filteredTemplates,
    emblemMap,
    exportDimensions,
    exportFrameMeta,
    isNarrowStage,
    isCompactStage,
    isTightStage,
    handleSelectCameraView,
    handleCommitSceneRename,
  };
}
