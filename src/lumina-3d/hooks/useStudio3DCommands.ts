import { useMemo } from 'react';
import type { Studio3DCommandItem } from '../components/Studio3DCommandPalette';
import {
  createEmblemObject,
  createMockupObject,
  createShapeObject,
  createStudioLightObject,
  createTextObject,
} from '../data/sceneTemplates';
import { FINISH_PRESETS } from '../emblems3d';
import type { Lumina3DCanvasEngine } from '../engine/canvas3dEngine';
import type {
  CameraViewId,
  MaterialFinishId,
  Scene3DDocument,
  SceneEnvConfig,
  SceneObject3D,
  TransformToolMode,
} from '../sceneTypes';
import type { ContextMenuState, InlineTextEditState } from '../utils/workspaceHelpers';
import { useStudio3DKeyboard } from './useStudio3DKeyboard';

export interface UseStudio3DCommandsArgs {
  isActive: boolean;
  isCompactStage: boolean;
  docRef: React.MutableRefObject<Scene3DDocument>;
  selectedIdsRef: React.MutableRefObject<string[]>;
  engineRef: React.MutableRefObject<Lumina3DCanvasEngine | null>;
  svgInputRef: React.RefObject<HTMLInputElement | null>;
  photoInputRef: React.RefObject<HTMLInputElement | null>;
  modelInputRef: React.RefObject<HTMLInputElement | null>;
  fontInputRef: React.RefObject<HTMLInputElement | null>;
  replacePhotoTargetIdRef: React.MutableRefObject<string | null>;
  replaceModelTargetIdRef: React.MutableRefObject<string | null>;
  setSelectedIds: React.Dispatch<React.SetStateAction<string[]>>;
  setToolMode: React.Dispatch<React.SetStateAction<TransformToolMode>>;
  setBoxSelectMode: React.Dispatch<React.SetStateAction<boolean>>;
  setAiDirectorOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setGizmoSpace: React.Dispatch<React.SetStateAction<'world' | 'local'>>;
  setInspectorOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setLeftDrawer: React.Dispatch<React.SetStateAction<'none' | 'templates' | 'layers'>>;
  setTemplateDrawerTab: React.Dispatch<React.SetStateAction<'looks' | 'scenes'>>;
  setCameraView: React.Dispatch<React.SetStateAction<CameraViewId>>;
  setActiveBookmarkId: React.Dispatch<React.SetStateAction<string | null>>;
  setShowFrameGuide: React.Dispatch<React.SetStateAction<boolean>>;
  setViewCubeOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setCleanView: React.Dispatch<React.SetStateAction<boolean>>;
  setShortcutsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setQuickCreateOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setCommandPaletteOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setOpenMenu: React.Dispatch<
    React.SetStateAction<null | 'canvas' | 'export' | 'shapes' | 'emblems'>
  >;
  setContextMenu: React.Dispatch<React.SetStateAction<ContextMenuState | null>>;
  setInlineTextEdit: React.Dispatch<React.SetStateAction<InlineTextEditState | null>>;
  handleUndo: () => void;
  handleRedo: () => void;
  handleSaveToVaultNow: () => Promise<void> | void;
  onCreateVault3DScene?: () => Promise<void> | void;
  handleAddObject: (obj: SceneObject3D, autoEditText?: boolean, keepExactPosition?: boolean) => void;
  handleAddLabelBadge: () => void;
  handleAddLogoLockup: () => void;
  handleAutoLayout: (mode: 'center' | 'stack' | 'row' | 'grid') => void;
  handleCycleColorHarmony: () => void;
  handleDuplicateSelected: () => void;
  handleDeleteSelected: () => void;
  handleGroupSelection: () => void;
  handleUngroupSelection: () => void;
  handleCopyStyle: () => void;
  handlePasteStyle: () => void;
  handleCameraNudge: (
    dir: 'left' | 'right' | 'up' | 'down' | 'front' | 'back',
    step?: number,
    coalesce?: boolean
  ) => void;
  handleDepthStack: (dir: 'front' | 'back') => void;
  handleNudgeDepth: (delta: number, coalesce?: boolean) => void;
  handleRotateDelta: (deltaDeg: [number, number, number]) => void;
  handleToggleLight: () => void;
  handleSaveCameraBookmark: () => void;
  handleSaveMaterialPresetFromSelection: () => void;
  handleSaveStudioImage: (override?: {
    transparent?: boolean;
    format?: 'png' | 'jpeg' | 'webp';
  }) => Promise<void>;
  handleExportBrandPack: () => Promise<void>;
  handleExportVideo: () => Promise<void>;
  handleExportGif: () => Promise<void>;
  handleExportGlb: () => Promise<void>;
  handleSendToChat?: () => Promise<void>;
  handleToggleCameraMode: () => void;
  handleToggleReelPreview: () => void;
  openInlineTextEditorFor: (objectId: string) => void;
  updateEnv: (patch: Partial<SceneEnvConfig>) => void;
  updateSelected: (patch: Partial<SceneObject3D>, coalesce?: boolean) => void;
  timelineOpen?: boolean;
  setTimelineOpen?: React.Dispatch<React.SetStateAction<boolean>>;
  handleAddKeyframeNow?: () => void;
  handleToggleTimelinePlay?: () => void;
  handleCycleShadingMode?: () => void;
}

export function useStudio3DCommands(args: UseStudio3DCommandsArgs): Studio3DCommandItem[] {
  useStudio3DKeyboard(args);

  const {
    isCompactStage,
    docRef,
    engineRef,
    svgInputRef,
    photoInputRef,
    modelInputRef,
    fontInputRef,
    replacePhotoTargetIdRef,
    replaceModelTargetIdRef,
    setAiDirectorOpen,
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
    handleSaveToVaultNow,
    onCreateVault3DScene,
    handleAddObject,
    handleAddLabelBadge,
    handleAddLogoLockup,
    handleAutoLayout,
    handleCycleColorHarmony,
    handleGroupSelection,
    handleUngroupSelection,
    handleToggleLight,
    handleSaveCameraBookmark,
    handleSaveMaterialPresetFromSelection,
    handleSaveStudioImage,
    handleExportBrandPack,
    handleExportVideo,
    handleExportGif,
    handleExportGlb,
    handleSendToChat,
    handleToggleCameraMode,
    handleToggleReelPreview,
    updateEnv,
    updateSelected,
    setTimelineOpen,
    handleAddKeyframeNow,
    handleCycleShadingMode,
  } = args;

  return useMemo<Studio3DCommandItem[]>(() => {
    const applyFinishPreset = (fid: MaterialFinishId) => {
      const fp = FINISH_PRESETS[fid];
      updateSelected(
        {
          finish: fid,
          metalness: fp.metalness,
          roughness: fp.roughness,
          clearcoat: fp.clearcoat,
          iridescence: fp.iridescence,
          emissiveIntensity: fp.emissiveIntensity,
          brushed: Boolean(fp.brushed),
        },
        false
      );
    };

    const goCamera = (view: CameraViewId) => {
      setActiveBookmarkId(null);
      setCameraView(view);
      engineRef.current?.setCameraView(view);
    };

    return [
      {
        id: 'save-vault',
        label: 'Save 3D Project to Vault',
        category: 'Scene',
        shortcut: 'Ctrl+S',
        keywords: 'vault save project persist local',
        run: () => void handleSaveToVaultNow(),
      },
      {
        id: 'new-vault-3d',
        label: 'New 3D Project in Vault',
        category: 'Scene',
        keywords: 'create fresh new file vault project',
        run: () => void onCreateVault3DScene?.(),
      },
      {
        id: 'ai-director',
        label: 'Open AI Scene & Lighting Director',
        category: 'Scene',
        keywords: 'ai director prompt lighting mood style material bloom',
        run: () => setAiDirectorOpen(true),
      },
      {
        id: 'import-glb-model',
        label: 'Import 3D Model (.GLB / .GLTF)',
        category: 'Create',
        keywords: 'import glb gltf 3d mesh model asset',
        run: () => {
          replaceModelTargetIdRef.current = null;
          modelInputRef.current?.click();
        },
      },
      {
        id: 'toggle-ortho-camera',
        label: 'Toggle Perspective / Orthographic Lens',
        category: 'Camera',
        shortcut: '5',
        keywords: 'orthographic perspective iso cad blueprint lens camera',
        run: handleToggleCameraMode,
      },
      {
        id: 'preview-camera-reel',
        label: 'Play / Stop Cinematic Camera Reel',
        category: 'Camera',
        keywords: 'reel flythrough bookmark camera animation preview',
        run: handleToggleReelPreview,
      },
      {
        id: 'toggle-hdr-bloom',
        label: 'Toggle HDR Bloom Post-Processing',
        category: 'Lighting',
        keywords: 'bloom glow neon hdr postprocessing',
        run: () => updateEnv({ bloomEnabled: !docRef.current.env.bloomEnabled }),
      },
      {
        id: 'add-point-light',
        label: 'Add 3D Studio Point Light',
        category: 'Lighting',
        keywords: 'light lamp bulb point studio movable 3d',
        run: () =>
          handleAddObject(createStudioLightObject('point', docRef.current.objects.length), false, true),
      },
      {
        id: 'add-spot-light',
        label: 'Add 3D Studio Spot Light',
        category: 'Lighting',
        keywords: 'spot beam cone drama stage light movable',
        run: () =>
          handleAddObject(createStudioLightObject('spot', docRef.current.objects.length), false, true),
      },
      {
        id: 'add-area-light',
        label: 'Add 3D Studio Area Softbox Light',
        category: 'Lighting',
        keywords: 'softbox area panel studio photography light',
        run: () =>
          handleAddObject(createStudioLightObject('area', docRef.current.objects.length), false, true),
      },
      {
        id: 'toggle-timeline',
        label: 'Toggle Keyframe Animation Timeline',
        category: 'Animation',
        keywords: 'timeline keyframe animate motion scrub playback',
        run: () => setTimelineOpen?.((v) => !v),
      },
      {
        id: 'insert-keyframe',
        label: 'Record Keyframe at Current Time',
        category: 'Animation',
        shortcut: 'K',
        keywords: 'keyframe record animate timeline',
        run: () => {
          setTimelineOpen?.(true);
          handleAddKeyframeNow?.();
        },
      },
      {
        id: 'cycle-shading-mode',
        label: 'Cycle Viewport Shading (Render / Clay / Wire / Normals)',
        category: 'View',
        shortcut: 'Z',
        keywords: 'clay wireframe normals shading viewport inspect topology',
        run: () => handleCycleShadingMode?.(),
      },
      {
        id: 'toggle-atmosphere-fog',
        label: 'Toggle Atmosphere Depth Fog',
        category: 'Stage',
        keywords: 'fog mist haze atmosphere depth cinema',
        run: () => updateEnv({ fogEnabled: !docRef.current.env.fogEnabled }),
      },
      {
        id: 'hdri-sunset',
        label: 'Reflection HDRI: Warm Sunset',
        category: 'Lighting',
        keywords: 'hdri reflection environment sunset gold warm',
        run: () => updateEnv({ envMapPreset: 'sunset' }),
      },
      {
        id: 'hdri-cyber',
        label: 'Reflection HDRI: Cyber Neon',
        category: 'Lighting',
        keywords: 'hdri reflection environment cyber neon magenta cyan',
        run: () => updateEnv({ envMapPreset: 'cyber' }),
      },
      {
        id: 'hdri-chrome',
        label: 'Reflection HDRI: Sharp Studio Chrome',
        category: 'Lighting',
        keywords: 'hdri reflection environment chrome sharp metallic contrast',
        run: () => updateEnv({ envMapPreset: 'chrome' }),
      },
      ...(handleSendToChat
        ? [
            {
              id: 'send-to-chat',
              label: 'Send 3D Render & Scene to Lumina Chat',
              category: 'Export',
              keywords: 'chat attach share review ai render',
              run: () => void handleSendToChat(),
            },
          ]
        : []),
      {
        id: 'save-camera-view',
        label: 'Save Current Camera Angle (Bookmark)',
        category: 'Camera',
        keywords: 'camera angle bookmark view save shot',
        run: handleSaveCameraBookmark,
      },
      {
        id: 'export-brand-pack',
        label: 'Export Brand Pack (4 Angles + Cutout .ZIP)',
        category: 'Export',
        keywords: 'zip pack bundle brand shots cutout batch',
        run: () => void handleExportBrandPack(),
      },
      {
        id: 'save-brand-material',
        label: 'Save Selected Material to Brand Library',
        category: 'Material',
        keywords: 'preset material save brand swatch recipe',
        run: handleSaveMaterialPresetFromSelection,
      },
      {
        id: 'quick-create',
        label: 'Quick Create 3D Wizard',
        category: 'Create',
        keywords: 'beginner logo mockup text badge easy wizard',
        run: () => setQuickCreateOpen(true),
      },
      {
        id: 'add-logo-lockup',
        label: 'Add Logo Lockup (Icon + 3D Text)',
        category: 'Create',
        keywords: 'brand icon wordmark combo emblem lockup',
        run: handleAddLogoLockup,
      },
      {
        id: 'layout-stack',
        label: 'Auto-Arrange: Stack Icon Above Text',
        category: 'Move',
        keywords: 'align layout logo lockup vertical center',
        run: () => handleAutoLayout('stack'),
      },
      {
        id: 'layout-row',
        label: 'Auto-Arrange: Icon Left of Text',
        category: 'Move',
        keywords: 'align layout logo lockup horizontal row',
        run: () => handleAutoLayout('row'),
      },
      {
        id: 'layout-center',
        label: 'Auto-Center Scene on Stage',
        category: 'Move',
        keywords: 'center stage origin floor balance',
        run: () => handleAutoLayout('center'),
      },
      {
        id: 'smart-harmony',
        label: 'Shuffle Pro Color Harmony',
        category: 'Style',
        keywords: 'color palette gradient dual tone shuffle harmony',
        run: handleCycleColorHarmony,
      },
      {
        id: 'add-text',
        label: 'Add 3D Text',
        category: 'Create',
        shortcut: 'T',
        keywords: 'typography title logo headline',
        run: () => handleAddObject(createTextObject('YOUR TEXT', 0.9), true),
      },
      {
        id: 'add-laptop',
        label: 'Add 3D Laptop Mockup',
        category: 'Create',
        keywords: 'macbook computer device screen saas product',
        run: () => handleAddObject(createMockupObject('laptop')),
      },
      {
        id: 'add-phone',
        label: 'Add 3D Phone Mockup',
        category: 'Create',
        keywords: 'iphone smartphone mobile screen app',
        run: () => handleAddObject(createMockupObject('device')),
      },
      {
        id: 'add-mug',
        label: 'Add 3D Ceramic Mug Mockup',
        category: 'Create',
        keywords: 'coffee cup merch product',
        run: () => handleAddObject(createMockupObject('mug')),
      },
      {
        id: 'add-photo',
        label: 'Add 3D Photo',
        category: 'Create',
        shortcut: 'P',
        keywords: 'image picture mockup polaroid card',
        run: () => {
          replacePhotoTargetIdRef.current = null;
          photoInputRef.current?.click();
        },
      },
      {
        id: 'add-label',
        label: 'Add 3D Label Badge',
        category: 'Create',
        keywords: 'plate tag text combo',
        run: handleAddLabelBadge,
      },
      {
        id: 'add-bulb',
        label: 'Add Light Bulb (Live Light)',
        category: 'Create',
        keywords: 'lamp glow emitter icon neon bulb',
        run: () => handleAddObject(createEmblemObject('bulb', 'Light Bulb')),
      },
      {
        id: 'add-blob',
        label: 'Add Organic 3D Blob',
        category: 'Create',
        keywords: 'liquid morph shape organic fluid',
        run: () => handleAddObject(createShapeObject('blob', docRef.current.objects.length)),
      },
      {
        id: 'toggle-obj-light',
        label: 'Toggle Selected Light ON / OFF',
        category: 'Lighting',
        keywords: 'lamp glow turn on off bulb sun',
        run: handleToggleLight,
      },
      {
        id: 'add-cube',
        label: 'Add 3D Cube',
        category: 'Create',
        shortcut: 'B',
        run: () => handleAddObject(createShapeObject('box', docRef.current.objects.length)),
      },
      {
        id: 'add-sphere',
        label: 'Add 3D Sphere',
        category: 'Create',
        shortcut: 'O',
        run: () => handleAddObject(createShapeObject('sphere', docRef.current.objects.length)),
      },
      {
        id: 'add-svg',
        label: 'Import Custom .SVG Logo',
        category: 'Create',
        run: () => svgInputRef.current?.click(),
      },
      {
        id: 'upload-font',
        label: 'Upload Custom Font (.ttf / .otf / .woff)',
        category: 'Create',
        keywords: 'typography font file custom ttf otf woff',
        run: () => fontInputRef.current?.click(),
      },
      {
        id: 'group-selection',
        label: 'Group Selected Objects',
        category: 'Arrange',
        shortcut: 'Ctrl+G',
        run: handleGroupSelection,
      },
      {
        id: 'ungroup-selection',
        label: 'Ungroup Selected Objects',
        category: 'Arrange',
        shortcut: 'Ctrl+Shift+G',
        run: handleUngroupSelection,
      },
      {
        id: 'toggle-export-frame',
        label: 'Toggle Social Export Crop Frame Guide',
        category: 'Export',
        run: () => setShowFrameGuide((v) => !v),
      },
      {
        id: 'stage-podium',
        label: 'Stage Floor: Studio Podium',
        category: 'Stage',
        run: () => updateEnv({ stageStyle: 'podium', showFloor: true }),
      },
      {
        id: 'stage-mirror',
        label: 'Stage Floor: Reflective Mirror',
        category: 'Stage',
        run: () => updateEnv({ stageStyle: 'mirror', showFloor: true }),
      },
      {
        id: 'light-studio',
        label: 'Lighting: Clean Studio',
        category: 'Lighting',
        run: () => updateEnv({ lighting: 'studio' }),
      },
      {
        id: 'light-rim',
        label: 'Lighting: Neon Rim Glow',
        category: 'Lighting',
        run: () => updateEnv({ lighting: 'rim' }),
      },
      {
        id: 'light-sunset',
        label: 'Lighting: Sunset Rim',
        category: 'Lighting',
        run: () => updateEnv({ lighting: 'sunset' }),
      },
      {
        id: 'mat-gold',
        label: 'Material: Brushed Gold',
        category: 'Material',
        run: () => applyFinishPreset('gold'),
      },
      {
        id: 'mat-chrome',
        label: 'Material: Mirror Chrome',
        category: 'Material',
        run: () => applyFinishPreset('chrome'),
      },
      {
        id: 'mat-glass',
        label: 'Material: Optical Glass',
        category: 'Material',
        run: () => applyFinishPreset('glass'),
      },
      {
        id: 'mat-neon',
        label: 'Material: Neon Glow',
        category: 'Material',
        run: () => applyFinishPreset('neon'),
      },
      {
        id: 'cam-hero',
        label: 'Camera: Hero 3/4 View',
        category: 'Camera',
        run: () => goCamera('hero'),
      },
      {
        id: 'cam-front',
        label: 'Camera: Front View',
        category: 'Camera',
        run: () => goCamera('front'),
      },
      {
        id: 'cam-iso',
        label: 'Camera: Isometric View',
        category: 'Camera',
        run: () => goCamera('iso'),
      },
      {
        id: 'open-style-looks',
        label: 'Apply Style Look to Current Design',
        category: 'Scene',
        run: () => {
          setTemplateDrawerTab('looks');
          setLeftDrawer('templates');
          if (isCompactStage) setInspectorOpen(false);
        },
      },
      {
        id: 'open-layers',
        label: 'Open Pro Layers Panel',
        category: 'Scene',
        keywords: 'layers solo rename reorder group',
        run: () => {
          setLeftDrawer('layers');
          if (isCompactStage) setInspectorOpen(false);
        },
      },
      {
        id: 'export-transparent-png',
        label: 'Save Transparent PNG (No Background)',
        category: 'Export',
        run: () => void handleSaveStudioImage({ transparent: true, format: 'png' }),
      },
      {
        id: 'export-4k',
        label: 'Save High-Res Image (4K)',
        category: 'Export',
        run: () => void handleSaveStudioImage(),
      },
      {
        id: 'export-video',
        label: 'Record 3D Showcase Video (.webm)',
        category: 'Export',
        run: () => void handleExportVideo(),
      },
      {
        id: 'export-gif',
        label: 'Export Looping Animated GIF (.gif)',
        category: 'Export',
        run: () => void handleExportGif(),
      },
      {
        id: 'export-glb',
        label: 'Export 3D Model (.GLB)',
        category: 'Export',
        run: () => void handleExportGlb(),
      },
      {
        id: 'toggle-viewcube',
        label: 'Toggle 3D ViewCube',
        category: 'View',
        shortcut: 'Shift + M',
        run: () => setViewCubeOpen((v) => !v),
      },
      {
        id: 'toggle-clean',
        label: 'Toggle Clean View (Hide UI)',
        category: 'View',
        shortcut: 'U',
        run: () => setCleanView((v) => !v),
      },
      {
        id: 'open-shortcuts',
        label: 'Show Keyboard Shortcuts',
        category: 'Help',
        shortcut: '?',
        run: () => setShortcutsOpen(true),
      },
    ];
  }, [
    docRef,
    engineRef,
    fontInputRef,
    handleAddLabelBadge,
    handleAddLogoLockup,
    handleAddObject,
    handleAutoLayout,
    handleCycleColorHarmony,
    handleExportBrandPack,
    handleExportGif,
    handleExportGlb,
    handleExportVideo,
    handleGroupSelection,
    handleSaveCameraBookmark,
    handleSaveMaterialPresetFromSelection,
    handleSaveStudioImage,
    handleSaveToVaultNow,
    handleSendToChat,
    handleToggleCameraMode,
    handleToggleLight,
    handleToggleReelPreview,
    handleUngroupSelection,
    isCompactStage,
    modelInputRef,
    onCreateVault3DScene,
    photoInputRef,
    replaceModelTargetIdRef,
    replacePhotoTargetIdRef,
    setActiveBookmarkId,
    setAiDirectorOpen,
    setCameraView,
    setCleanView,
    setInspectorOpen,
    setLeftDrawer,
    setQuickCreateOpen,
    setShortcutsOpen,
    setShowFrameGuide,
    setTemplateDrawerTab,
    setViewCubeOpen,
    setTimelineOpen,
    handleAddKeyframeNow,
    handleCycleShadingMode,
    svgInputRef,
    updateEnv,
    updateSelected,
  ]);
}
