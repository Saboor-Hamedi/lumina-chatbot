import { DEFAULT_PHOTO_ADJUSTMENTS } from './photoProcessor';
import { DEFAULT_SCENE_ENV } from './data/sceneTemplates';
import { FINISH_PRESETS } from './emblems3d';
import type {
  BevelProfileId,
  CameraProjectionMode,
  EnvMapPresetId,
  KeyframeEasing,
  MaterialFinishId,
  Object3DKind,
  ObjectClonerConfig,
  ObjectClonerMode,
  ObjectKeyframe,
  ObjectMotionId,
  PhotoAdjustments,
  PhotoCropAspect,
  PhotoFilterId,
  PhotoFrameStyle,
  Scene3DDocument,
  SceneBackdropMode,
  SceneEnvConfig,
  SceneLightingMode,
  SceneObject3D,
  Shape3DPrimitive,
  StageFloorStyle,
  Studio3DFontId,
  StudioLightKind,
  SurfaceTextureId,
  ViewportShadingMode,
} from './sceneTypes';

const VALID_KINDS = new Set<Object3DKind>(['text', 'emblem', 'svg', 'shape', 'photo', 'model', 'light']);
const VALID_LIGHT_KINDS = new Set<StudioLightKind>(['point', 'spot', 'area']);
const VALID_CLONER_MODES = new Set<ObjectClonerMode>(['none', 'linear', 'radial', 'grid']);
const VALID_EASINGS = new Set<KeyframeEasing>(['linear', 'easeInOut', 'spring']);
const VALID_ENV_MAP_PRESETS = new Set<EnvMapPresetId>(['studio', 'sunset', 'cyber', 'loft', 'chrome']);
const VALID_SHADING_MODES = new Set<ViewportShadingMode>(['rendered', 'clay', 'wireframe', 'normals']);
const VALID_SURFACE_TEXTURES = new Set<SurfaceTextureId>([
  'none',
  'brushed',
  'marble',
  'carbon',
  'wood',
  'frosted',
  'custom',
]);
const VALID_CAMERA_MODES = new Set<CameraProjectionMode>(['perspective', 'orthographic']);
const VALID_FINISHES = new Set<MaterialFinishId>([
  'matte',
  'ceramic',
  'gloss',
  'metal',
  'gold',
  'chrome',
  'copper',
  'glass',
  'frosted',
  'pearl',
  'hologram',
  'neon',
]);
const VALID_MOTIONS = new Set<ObjectMotionId>([
  'none',
  'spin',
  'float',
  'pulse',
  'orbit',
  'bounce',
  'sway',
]);
const VALID_BEVELS = new Set<BevelProfileId>(['sharp', 'chamfer', 'round', 'stepped']);
const VALID_FONTS = new Set<Studio3DFontId>([
  'geometric',
  'display',
  'editorial',
  'condensed',
  'rounded',
  'tech-mono',
  'italic-sport',
  'architectural',
  'script',
  'cyber',
  'luxury',
  'retro',
]);
const VALID_SHAPES = new Set<Shape3DPrimitive>([
  'box',
  'sphere',
  'blob',
  'cylinder',
  'cone',
  'torus',
  'torusKnot',
  'octahedron',
  'prism',
  'capsule',
  'star3d',
  'arch',
  'pedestal',
  'plate-square',
  'plate-circle',
  'plate-hex',
  'plate-shield',
  'plate-octagon',
  'plate-pill',
]);
const VALID_FILTERS = new Set<PhotoFilterId>([
  'none',
  'vivid',
  'studio',
  'warm',
  'bw',
  'noir',
  'cinema',
  'retro',
]);
const VALID_FRAMES = new Set<PhotoFrameStyle>([
  'frameless',
  'card',
  'polaroid',
  'gallery',
  'device',
  'circle',
  'laptop',
  'tablet',
  'mug',
  'poster',
]);
const VALID_CROPS = new Set<PhotoCropAspect>(['original', '1:1', '4:3', '16:9', '9:16']);
const VALID_BACKDROPS = new Set<SceneBackdropMode>([
  'auto',
  'light',
  'dark',
  'midnight',
  'transparent',
  'custom',
]);
const VALID_LIGHTING = new Set<SceneLightingMode>([
  'studio',
  'product',
  'warm',
  'cool',
  'rim',
  'dramatic',
  'sunset',
]);
const VALID_STAGE_STYLES = new Set<StageFloorStyle>(['shadow', 'mirror', 'podium', 'none']);

function finiteNum(val: unknown, fallback: number, min: number, max: number): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function sanitizeVec3(
  val: unknown,
  fallback: [number, number, number],
  min: number,
  max: number
): [number, number, number] {
  if (!Array.isArray(val) || val.length < 3) return fallback;
  return [
    finiteNum(val[0], fallback[0], min, max),
    finiteNum(val[1], fallback[1], min, max),
    finiteNum(val[2], fallback[2], min, max),
  ];
}

function sanitizeHexColor(val: unknown, fallback: string): string {
  if (typeof val !== 'string') return fallback;
  const trimmed = val.trim();
  if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(trimmed)) return trimmed;
  return fallback;
}

function sanitizePhotoAdjust(raw: unknown): PhotoAdjustments {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Partial<PhotoAdjustments>;
  const rotRaw = finiteNum(src.rotate90, 0, -360, 720);
  const rotNorm = (Math.round(rotRaw / 90) * 90 + 360) % 360;
  return {
    filter: VALID_FILTERS.has(src.filter as PhotoFilterId)
      ? (src.filter as PhotoFilterId)
      : DEFAULT_PHOTO_ADJUSTMENTS.filter,
    exposure: finiteNum(src.exposure, 0, -0.5, 0.5),
    contrast: finiteNum(src.contrast, 0, -0.5, 0.5),
    saturation: finiteNum(src.saturation, 0, -1, 1),
    warmth: finiteNum(src.warmth, 0, -0.5, 0.5),
    vignette: finiteNum(src.vignette, 0, 0, 1),
    flipX: Boolean(src.flipX),
    flipY: Boolean(src.flipY),
    rotate90: rotNorm,
    cropAspect: VALID_CROPS.has(src.cropAspect as PhotoCropAspect)
      ? (src.cropAspect as PhotoCropAspect)
      : 'original',
  };
}

function sanitizeCloner(raw: unknown): ObjectClonerConfig | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const c = raw as Partial<ObjectClonerConfig>;
  const mode: ObjectClonerMode = VALID_CLONER_MODES.has(c.mode as ObjectClonerMode)
    ? (c.mode as ObjectClonerMode)
    : 'none';
  if (mode === 'none') return undefined;
  return {
    mode,
    count: Math.round(finiteNum(c.count, 4, 2, 24)),
    countY: c.countY !== undefined ? Math.round(finiteNum(c.countY, 2, 1, 6)) : undefined,
    spacing: finiteNum(c.spacing, 1.5, 0.2, 6),
    radius: c.radius !== undefined ? finiteNum(c.radius, 2.2, 0.5, 8) : undefined,
    twistDeg: c.twistDeg !== undefined ? finiteNum(c.twistDeg, 0, -90, 90) : undefined,
    scaleStep: c.scaleStep !== undefined ? finiteNum(c.scaleStep, 0, -0.15, 0.25) : undefined,
  };
}

function sanitizeKeyframes(raw: unknown): ObjectKeyframe[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const out: ObjectKeyframe[] = [];
  for (const item of raw.slice(0, 24)) {
    if (!item || typeof item !== 'object') continue;
    const kf = item as Partial<ObjectKeyframe>;
    out.push({
      time: Number(finiteNum(kf.time, 0, 0, 15).toFixed(2)),
      position: sanitizeVec3(kf.position, [0, 1, 0], -60, 60),
      rotation: sanitizeVec3(kf.rotation, [0, 0, 0], -360, 360),
      scale: sanitizeVec3(kf.scale, [1, 1, 1], 0.08, 12),
      easing: VALID_EASINGS.has(kf.easing as KeyframeEasing)
        ? (kf.easing as KeyframeEasing)
        : 'easeInOut',
    });
  }
  if (out.length === 0) return undefined;
  out.sort((a, b) => a.time - b.time);
  return out;
}

/**
 * Validates and sanitizes an untrusted or legacy .lumina3d.json payload so malformed
 * numbers, missing fields, or duplicate IDs can never crash the 3D engine.
 */
export function sanitizeSceneDocument(raw: unknown, fallbackName = 'Untitled 3D Scene'): Scene3DDocument {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid 3D project file.');
  }
  const container = raw as { scene?: unknown; objects?: unknown; name?: unknown; env?: unknown };
  const candidate = (container.scene && typeof container.scene === 'object'
    ? container.scene
    : container) as Partial<Scene3DDocument>;

  if (!Array.isArray(candidate.objects)) {
    throw new Error('Project file does not contain a valid objects list.');
  }

  const seenIds = new Set<string>();
  const objects: SceneObject3D[] = [];

  for (let i = 0; i < Math.min(candidate.objects.length, 200); i++) {
    const rawObj = candidate.objects[i];
    if (!rawObj || typeof rawObj !== 'object') continue;
    const o = rawObj as Partial<SceneObject3D>;
    const kind: Object3DKind = VALID_KINDS.has(o.kind as Object3DKind)
      ? (o.kind as Object3DKind)
      : 'shape';

    let id = typeof o.id === 'string' && o.id.trim() ? o.id.trim().slice(0, 64) : `obj-${i + 1}`;
    while (seenIds.has(id)) {
      id = `${id}-${Math.random().toString(36).slice(2, 5)}`;
    }
    seenIds.add(id);

    const finish: MaterialFinishId = VALID_FINISHES.has(o.finish as MaterialFinishId)
      ? (o.finish as MaterialFinishId)
      : 'gloss';
    const finishPreset = FINISH_PRESETS[finish];

    const clean: SceneObject3D = {
      id,
      name: typeof o.name === 'string' && o.name.trim() ? o.name.trim().slice(0, 48) : `Object ${i + 1}`,
      kind,
      groupId:
        typeof o.groupId === 'string' && o.groupId.trim()
          ? o.groupId.trim().slice(0, 48)
          : undefined,
      visible: o.visible !== false,
      locked: Boolean(o.locked),
      position: sanitizeVec3(o.position, [0, 1, 0], -60, 60),
      rotation: sanitizeVec3(o.rotation, [0, 0, 0], -360, 360),
      scale: sanitizeVec3(o.scale, [1, 1, 1], 0.08, 12),
      color: sanitizeHexColor(o.color, '#2563EB'),
      gradientColor: o.gradientColor ? sanitizeHexColor(o.gradientColor, '#7C3AED') : undefined,
      gradientAngle:
        o.gradientAngle !== undefined ? finiteNum(o.gradientAngle, 135, 0, 360) : undefined,
      sideColor: o.sideColor ? sanitizeHexColor(o.sideColor, '#1E293B') : undefined,
      sideFinish: VALID_FINISHES.has(o.sideFinish as MaterialFinishId)
        ? (o.sideFinish as MaterialFinishId)
        : undefined,
      finish,
      metalness: finiteNum(o.metalness, finishPreset.metalness, 0, 1),
      roughness: finiteNum(o.roughness, finishPreset.roughness, 0.02, 1),
      clearcoat: finiteNum(o.clearcoat, finishPreset.clearcoat, 0, 1),
      iridescence:
        o.iridescence !== undefined
          ? finiteNum(o.iridescence, finishPreset.iridescence, 0, 1)
          : finishPreset.iridescence > 0
            ? finishPreset.iridescence
            : undefined,
      opacity: o.opacity !== undefined ? finiteNum(o.opacity, 1, 0.1, 1) : undefined,
      emissiveIntensity: finiteNum(o.emissiveIntensity, finishPreset.emissiveIntensity, 0, 2),
      brushed: Boolean(o.brushed),
      surfaceTexture: VALID_SURFACE_TEXTURES.has(o.surfaceTexture as SurfaceTextureId)
        ? (o.surfaceTexture as SurfaceTextureId)
        : o.brushed
          ? 'brushed'
          : undefined,
      customTextureSrc:
        typeof o.customTextureSrc === 'string' &&
        o.customTextureSrc.startsWith('data:image/') &&
        o.customTextureSrc.length < 8_000_000
          ? o.customTextureSrc
          : undefined,
      lightOn: o.lightOn !== undefined ? Boolean(o.lightOn) : undefined,
      lightIntensity: o.lightIntensity !== undefined ? finiteNum(o.lightIntensity, 3.2, 0.4, 12) : undefined,
      lightRadius: o.lightRadius !== undefined ? finiteNum(o.lightRadius, 12, 4, 30) : undefined,
      studioLightType: VALID_LIGHT_KINDS.has(o.studioLightType as StudioLightKind)
        ? (o.studioLightType as StudioLightKind)
        : undefined,
      studioLightAngle:
        o.studioLightAngle !== undefined ? finiteNum(o.studioLightAngle, 38, 12, 80) : undefined,
      studioLightPenumbra:
        o.studioLightPenumbra !== undefined ? finiteNum(o.studioLightPenumbra, 0.45, 0, 1) : undefined,
      cloner: sanitizeCloner(o.cloner),
      keyframes: sanitizeKeyframes(o.keyframes),
      motion: VALID_MOTIONS.has(o.motion as ObjectMotionId)
        ? (o.motion as ObjectMotionId)
        : undefined,
      motionSpeed:
        o.motionSpeed !== undefined ? finiteNum(o.motionSpeed, 1, 0.25, 3) : undefined,
      text: typeof o.text === 'string' ? o.text.slice(0, 80) : undefined,
      uppercase: o.uppercase !== undefined ? Boolean(o.uppercase) : undefined,
      fontId: VALID_FONTS.has(o.fontId as Studio3DFontId) ? (o.fontId as Studio3DFontId) : undefined,
      customFontFamily:
        typeof o.customFontFamily === 'string' && o.customFontFamily.trim()
          ? o.customFontFamily.trim().slice(0, 64)
          : undefined,
      letterSpacing: o.letterSpacing !== undefined ? finiteNum(o.letterSpacing, 0, -0.05, 0.4) : undefined,
      textOutline: o.textOutline !== undefined ? Boolean(o.textOutline) : undefined,
      curveArc: o.curveArc !== undefined ? finiteNum(o.curveArc, 0, -0.8, 0.8) : undefined,
      verticalArch: o.verticalArch !== undefined ? finiteNum(o.verticalArch, 0, -0.6, 0.6) : undefined,
      textWave: o.textWave !== undefined ? finiteNum(o.textWave, 0, -1, 1) : undefined,
      emblemId: typeof o.emblemId === 'string' ? o.emblemId.slice(0, 40) : undefined,
      customSvg:
        typeof o.customSvg === 'string' && o.customSvg.includes('<svg') && o.customSvg.length <= 500_000
          ? o.customSvg
          : undefined,
      shape: VALID_SHAPES.has(o.shape as Shape3DPrimitive) ? (o.shape as Shape3DPrimitive) : undefined,
      depth: o.depth !== undefined ? finiteNum(o.depth, 0.35, 0.03, 1.8) : undefined,
      bevelProfile: VALID_BEVELS.has(o.bevelProfile as BevelProfileId)
        ? (o.bevelProfile as BevelProfileId)
        : undefined,
      bevelThickness: o.bevelThickness !== undefined ? finiteNum(o.bevelThickness, 0.05, 0, 0.3) : undefined,
      bevelSize: o.bevelSize !== undefined ? finiteNum(o.bevelSize, 0.03, 0, 0.22) : undefined,
      bevelSegments: o.bevelSegments !== undefined ? Math.round(finiteNum(o.bevelSegments, 4, 1, 10)) : undefined,
      cornerRadius: o.cornerRadius !== undefined ? finiteNum(o.cornerRadius, 0.12, 0, 0.45) : undefined,
      rimWidth: o.rimWidth !== undefined ? finiteNum(o.rimWidth, 0.14, 0.04, 0.45) : undefined,
      rimRaise: o.rimRaise !== undefined ? finiteNum(o.rimRaise, 0.07, 0.01, 0.35) : undefined,
      tubeThickness: o.tubeThickness !== undefined ? finiteNum(o.tubeThickness, 0.24, 0.05, 0.6) : undefined,
      radialSegments: o.radialSegments !== undefined ? Math.round(finiteNum(o.radialSegments, 32, 3, 64)) : undefined,
      starPoints: o.starPoints !== undefined ? Math.round(finiteNum(o.starPoints, 5, 3, 12)) : undefined,
      innerRadius: o.innerRadius !== undefined ? finiteNum(o.innerRadius, 0.48, 0.15, 0.9) : undefined,
      blobMorph: o.blobMorph !== undefined ? finiteNum(o.blobMorph, 0.28, 0.05, 0.65) : undefined,
      blobSeed: o.blobSeed !== undefined ? finiteNum(o.blobSeed, 12, 0, 100) : undefined,
      photoSrc:
        typeof o.photoSrc === 'string' &&
        (o.photoSrc.startsWith('data:image/') || o.photoSrc.startsWith('blob:'))
          ? o.photoSrc
          : undefined,
      photoAspect: o.photoAspect !== undefined ? finiteNum(o.photoAspect, 1.33, 0.35, 3.2) : undefined,
      photoFrame: VALID_FRAMES.has(o.photoFrame as PhotoFrameStyle)
        ? (o.photoFrame as PhotoFrameStyle)
        : undefined,
      photoBorder: o.photoBorder !== undefined ? finiteNum(o.photoBorder, 0.14, 0.04, 0.42) : undefined,
      photoGloss: o.photoGloss !== undefined ? finiteNum(o.photoGloss, 0.35, 0, 1) : undefined,
      photoAdjust: kind === 'photo' ? sanitizePhotoAdjust(o.photoAdjust) : undefined,
      modelSrc:
        typeof o.modelSrc === 'string' &&
        (o.modelSrc.startsWith('data:model/') ||
          o.modelSrc.startsWith('data:application/octet-stream') ||
          o.modelSrc.startsWith('data:application/json') ||
          o.modelSrc.startsWith('blob:')) &&
        o.modelSrc.length < 28_000_000
          ? o.modelSrc
          : undefined,
      modelOverrideMaterial:
        o.modelOverrideMaterial !== undefined ? Boolean(o.modelOverrideMaterial) : undefined,
    };

    objects.push(clean);
  }

  const rawEnv = (candidate.env && typeof candidate.env === 'object'
    ? candidate.env
    : {}) as Partial<SceneEnvConfig> & { floorStyle?: unknown; turntable?: unknown };

  const env: SceneEnvConfig = {
    backdrop: VALID_BACKDROPS.has(rawEnv.backdrop as SceneBackdropMode)
      ? (rawEnv.backdrop as SceneBackdropMode)
      : DEFAULT_SCENE_ENV.backdrop,
    customBackdropColor: rawEnv.customBackdropColor
      ? sanitizeHexColor(rawEnv.customBackdropColor, '#1E293B')
      : DEFAULT_SCENE_ENV.customBackdropColor,
    lighting: VALID_LIGHTING.has(rawEnv.lighting as SceneLightingMode)
      ? (rawEnv.lighting as SceneLightingMode)
      : DEFAULT_SCENE_ENV.lighting,
    exposure: finiteNum(rawEnv.exposure, 1.0, 0.6, 1.55),
    lightAngle: finiteNum(rawEnv.lightAngle, 0, 0, 360),
    shadowSoftness:
      rawEnv.shadowSoftness !== undefined
        ? finiteNum(rawEnv.shadowSoftness, 1.0, 0.2, 2.0)
        : undefined,
    floorReflection:
      rawEnv.floorReflection !== undefined
        ? finiteNum(rawEnv.floorReflection, 0.65, 0, 1)
        : undefined,
    stageStyle: VALID_STAGE_STYLES.has((rawEnv.stageStyle ?? rawEnv.floorStyle) as StageFloorStyle)
      ? ((rawEnv.stageStyle ?? rawEnv.floorStyle) as StageFloorStyle)
      : undefined,
    showGrid: rawEnv.showGrid !== undefined ? Boolean(rawEnv.showGrid) : DEFAULT_SCENE_ENV.showGrid,
    showFloor: rawEnv.showFloor !== undefined ? Boolean(rawEnv.showFloor) : DEFAULT_SCENE_ENV.showFloor,
    showWireframe: Boolean(rawEnv.showWireframe),
    snapToGrid: Boolean(rawEnv.snapToGrid),
    autoSpin: Boolean(rawEnv.autoSpin ?? rawEnv.turntable),
    motionPlaying: rawEnv.motionPlaying !== undefined ? Boolean(rawEnv.motionPlaying) : true,
    bloomEnabled: rawEnv.bloomEnabled !== undefined ? Boolean(rawEnv.bloomEnabled) : true,
    bloomStrength:
      rawEnv.bloomStrength !== undefined
        ? finiteNum(rawEnv.bloomStrength, 0.32, 0, 1.8)
        : 0.32,
    bloomThreshold:
      rawEnv.bloomThreshold !== undefined
        ? finiteNum(rawEnv.bloomThreshold, 1.05, 0.1, 1.4)
        : 1.05,
    cameraMode: VALID_CAMERA_MODES.has(rawEnv.cameraMode as CameraProjectionMode)
      ? (rawEnv.cameraMode as CameraProjectionMode)
      : 'perspective',
    cameraFov: rawEnv.cameraFov !== undefined ? finiteNum(rawEnv.cameraFov, 38, 20, 75) : 38,
    fogEnabled: Boolean(rawEnv.fogEnabled),
    fogDensity: rawEnv.fogDensity !== undefined ? finiteNum(rawEnv.fogDensity, 0.045, 0.01, 0.18) : 0.045,
    fogColor: rawEnv.fogColor ? sanitizeHexColor(rawEnv.fogColor, '#1C202B') : undefined,
    envMapPreset: VALID_ENV_MAP_PRESETS.has(rawEnv.envMapPreset as EnvMapPresetId)
      ? (rawEnv.envMapPreset as EnvMapPresetId)
      : 'studio',
    shadingMode: VALID_SHADING_MODES.has(rawEnv.shadingMode as ViewportShadingMode)
      ? (rawEnv.shadingMode as ViewportShadingMode)
      : 'rendered',
    timelineDuration:
      rawEnv.timelineDuration !== undefined ? finiteNum(rawEnv.timelineDuration, 5, 2, 15) : 5,
  };

  const rawFonts = Array.isArray(candidate.customFonts) ? candidate.customFonts : [];
  const customFonts = rawFonts
    .filter(
      (f): f is { family: string; name: string; dataUrl: string } =>
        Boolean(
          f &&
            typeof f === 'object' &&
            typeof f.family === 'string' &&
            f.family.trim().length > 0 &&
            typeof f.name === 'string' &&
            f.name.trim().length > 0 &&
            typeof f.dataUrl === 'string' &&
            f.dataUrl.startsWith('data:') &&
            f.dataUrl.length <= 3_500_000
        )
    )
    .slice(0, 6)
    .map((f) => ({
      family: f.family.trim().slice(0, 64),
      name: f.name.trim().slice(0, 48),
      dataUrl: f.dataUrl,
    }));

  const rawBookmarks: unknown[] = Array.isArray(candidate.cameraBookmarks)
    ? candidate.cameraBookmarks
    : [];
  const cameraBookmarks = rawBookmarks
    .filter(
      (b): b is { id: string; name: string; position: unknown[]; target: unknown[] } => {
        if (!b || typeof b !== 'object') return false;
        const rec = b as Record<string, unknown>;
        return (
          typeof rec.id === 'string' &&
          typeof rec.name === 'string' &&
          rec.name.trim().length > 0 &&
          Array.isArray(rec.position) &&
          Array.isArray(rec.target)
        );
      }
    )
    .slice(0, 6)
    .map((b) => ({
      id: b.id.trim().slice(0, 48),
      name: b.name.trim().slice(0, 28),
      position: sanitizeVec3(b.position, [2.5, 2.3, 6.8], -40, 40),
      target: sanitizeVec3(b.target, [0, 1.0, 0], -20, 20),
    }));

  const thumbnail =
    typeof candidate.thumbnail === 'string' &&
    candidate.thumbnail.startsWith('data:image/') &&
    candidate.thumbnail.length <= 120_000
      ? candidate.thumbnail
      : undefined;

  return {
    name:
      typeof candidate.name === 'string' && candidate.name.trim()
        ? candidate.name.trim().slice(0, 60)
        : fallbackName,
    objects,
    env,
    customFonts: customFonts.length > 0 ? customFonts : undefined,
    cameraBookmarks: cameraBookmarks.length > 0 ? cameraBookmarks : undefined,
    thumbnail,
  };
}
