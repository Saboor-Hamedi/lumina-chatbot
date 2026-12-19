import { FINISH_PRESETS, STUDIO3D_EMBLEMS } from '../emblems3d';
import {
  DEFAULT_PHOTO_ADJUSTMENTS,
  getMockupArtworkUrl,
} from '../photoProcessor';
import type {
  MaterialFinishId,
  PhotoFrameStyle,
  SceneEnvConfig,
  SceneObject3D,
  Shape3DPrimitive,
  StudioLightKind,
} from '../sceneTypes';

let _uid = 1;
export function next3DId(prefix = 'obj'): string {
  _uid += 1;
  return `${prefix}-${Date.now().toString(36)}-${_uid}`;
}

export const DEFAULT_SCENE_ENV: SceneEnvConfig = {
  backdrop: 'auto',
  lighting: 'studio',
  showGrid: true,
  showFloor: true,
  showWireframe: false,
  snapToGrid: false,
  autoSpin: false,
  bloomEnabled: true,
  bloomStrength: 0.32,
  bloomThreshold: 1.05,
  cameraMode: 'perspective',
  cameraFov: 38,
  fogEnabled: false,
  fogDensity: 0.045,
  envMapPreset: 'studio',
  shadingMode: 'rendered',
  timelineDuration: 5,
};

export function createObject3D(
  partial: Partial<SceneObject3D> & Pick<SceneObject3D, 'kind' | 'name'>
): SceneObject3D {
  const finish: MaterialFinishId = partial.finish ?? 'ceramic';
  const preset = FINISH_PRESETS[finish];
  return {
    id: partial.id ?? next3DId(partial.kind),
    name: partial.name,
    kind: partial.kind,
    visible: partial.visible ?? true,
    locked: partial.locked ?? false,
    position: partial.position ?? [0, 0.75, 0],
    rotation: partial.rotation ?? [0, 0, 0],
    scale: partial.scale ?? [1, 1, 1],
    color: partial.color ?? preset.defaultColor ?? '#2563EB',
    gradientColor: partial.gradientColor ?? preset.defaultGradientColor,
    gradientAngle: partial.gradientAngle ?? 45,
    sideColor: partial.sideColor,
    finish,
    metalness: partial.metalness ?? preset.metalness,
    roughness: partial.roughness ?? preset.roughness,
    clearcoat: partial.clearcoat ?? preset.clearcoat,
    iridescence: partial.iridescence ?? preset.iridescence,
    opacity: partial.opacity ?? 1,
    emissiveIntensity: partial.emissiveIntensity ?? preset.emissiveIntensity,
    brushed: partial.brushed ?? Boolean(preset.brushed),
    surfaceTexture: partial.surfaceTexture ?? (partial.brushed || preset.brushed ? 'brushed' : 'none'),
    customTextureSrc: partial.customTextureSrc,
    lightOn: partial.lightOn,
    lightIntensity: partial.lightIntensity,
    lightRadius: partial.lightRadius,
    studioLightType: partial.studioLightType,
    studioLightAngle: partial.studioLightAngle,
    studioLightPenumbra: partial.studioLightPenumbra,
    cloner: partial.cloner,
    keyframes: partial.keyframes,
    motion: partial.motion ?? 'none',
    motionSpeed: partial.motionSpeed ?? 1,
    text: partial.text,
    uppercase: partial.uppercase ?? false,
    fontId: partial.fontId ?? 'geometric',
    letterSpacing: partial.letterSpacing ?? 0.04,
    curveArc: partial.curveArc ?? 0,
    verticalArch: partial.verticalArch ?? 0,
    textOutline: partial.textOutline ?? false,
    emblemId: partial.emblemId,
    customSvg: partial.customSvg,
    shape: partial.shape,
    depth: partial.depth ?? 0.36,
    bevelThickness: partial.bevelThickness ?? 0.045,
    bevelSize: partial.bevelSize ?? 0.03,
    bevelSegments: partial.bevelSegments ?? 4,
    cornerRadius: partial.cornerRadius,
    rimWidth: partial.rimWidth,
    rimRaise: partial.rimRaise,
    tubeThickness: partial.tubeThickness,
    radialSegments: partial.radialSegments,
    starPoints: partial.starPoints,
    innerRadius: partial.innerRadius,
    blobMorph: partial.blobMorph,
    blobSeed: partial.blobSeed,
    photoSrc: partial.photoSrc,
    photoAspect: partial.photoAspect,
    photoFrame: partial.photoFrame,
    photoBorder: partial.photoBorder,
    photoGloss: partial.photoGloss,
    photoAdjust: partial.photoAdjust
      ? { ...DEFAULT_PHOTO_ADJUSTMENTS, ...partial.photoAdjust }
      : undefined,
    modelSrc: partial.modelSrc,
    modelOverrideMaterial: partial.modelOverrideMaterial ?? false,
  };
}

export function createModelObject(options: {
  src: string;
  name?: string;
  position?: [number, number, number];
}): SceneObject3D {
  return createObject3D({
    kind: 'model',
    name: options.name || '3D Model',
    modelSrc: options.src,
    modelOverrideMaterial: false,
    color: '#CBD5E1',
    finish: 'ceramic',
    position: options.position ?? [0, 0, 0],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
  });
}

export function createPhotoObject(options: {
  src: string;
  name?: string;
  aspect?: number;
  frame?: PhotoFrameStyle;
  position?: [number, number, number];
}): SceneObject3D {
  const aspect = Math.max(0.35, Math.min(3.2, options.aspect ?? 1.33));
  return createObject3D({
    kind: 'photo',
    name: options.name || '3D Photo',
    photoSrc: options.src,
    photoAspect: Number(aspect.toFixed(3)),
    photoFrame: options.frame ?? 'card',
    photoBorder: 0.14,
    photoGloss: 0.35,
    photoAdjust: { ...DEFAULT_PHOTO_ADJUSTMENTS },
    color: '#F8FAFC',
    sideColor: '#E2E8F0',
    finish: 'ceramic',
    position: options.position ?? [0, 1.35, 0],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
    depth: 0.12,
    cornerRadius: 0.12,
    curveArc: 0,
  });
}

export function createMockupObject(
  kind: 'laptop' | 'device' | 'tablet' | 'mug' | 'poster',
  options?: {
    title?: string;
    accent?: string;
    position?: [number, number, number];
    rotation?: [number, number, number];
  }
): SceneObject3D {
  const title = options?.title || 'LUMINA STUDIO';
  const accent = options?.accent || '#3B82F6';
  const aspectMap: Record<typeof kind, number> = {
    laptop: 16 / 10,
    device: 9 / 16,
    tablet: 4 / 3,
    mug: 1.9,
    poster: 3 / 4,
  };
  const labelMap: Record<typeof kind, string> = {
    laptop: '3D Laptop Mockup',
    device: '3D Phone Mockup',
    tablet: '3D Tablet Mockup',
    mug: '3D Brand Mug',
    poster: '3D Poster Stand',
  };
  const baseObj = createPhotoObject({
    src: getMockupArtworkUrl(kind, title, accent),
    name: labelMap[kind],
    aspect: aspectMap[kind],
    frame: kind,
    position: options?.position ?? [0, kind === 'laptop' ? 0.72 : 1.15, 0],
  });
  return {
    ...baseObj,
    rotation: options?.rotation ?? (kind === 'laptop' ? [8, -16, 0] : [0, -14, 0]),
    color: kind === 'mug' ? '#F8FAFC' : kind === 'poster' ? '#0F172A' : '#CBD5E1',
    sideColor: kind === 'mug' ? '#E2E8F0' : kind === 'poster' ? '#E5B84B' : '#475569',
    finish: kind === 'mug' ? 'ceramic' : kind === 'poster' ? 'matte' : 'metal',
    metalness: kind === 'mug' ? 0.05 : kind === 'poster' ? 0.12 : 0.88,
    roughness: kind === 'mug' ? 0.18 : kind === 'poster' ? 0.55 : 0.22,
    depth: kind === 'device' ? 0.14 : 0.1,
  };
}

export function createShapeObject(shape: Shape3DPrimitive, indexOffset = 0): SceneObject3D {
  const labels: Record<Shape3DPrimitive, string> = {
    box: 'Rounded Cube',
    sphere: 'Sphere',
    blob: 'Organic Blob',
    cylinder: 'Cylinder',
    cone: 'Cone',
    torus: 'Ring Torus',
    torusKnot: 'Sculpt Knot',
    octahedron: 'Crystal',
    prism: 'Hex Prism',
    capsule: 'Capsule',
    star3d: '3D Star',
    arch: 'Studio Arch',
    pedestal: 'Pedestal',
    'plate-square': 'Square Badge',
    'plate-circle': 'Coin Badge',
    'plate-hex': 'Hex Badge',
    'plate-shield': 'Shield Crest',
    'plate-octagon': 'Octagon Badge',
    'plate-pill': 'Capsule Bar',
  };
  const colors = ['#2563EB', '#7C3AED', '#10B981', '#E5B84B', '#EC4899', '#06B6D4'];
  const color = shape === 'blob' ? '#8B5CF6' : colors[indexOffset % colors.length];
  const spread = ((indexOffset % 5) - 2) * 0.4;
  return createObject3D({
    kind: 'shape',
    shape,
    name: labels[shape],
    color,
    sideColor: shape.startsWith('plate-') ? '#E5B84B' : undefined,
    finish: shape === 'blob' ? 'pearl' : shape.startsWith('plate-') ? 'gloss' : 'ceramic',
    position: [spread, shape === 'pedestal' ? 0.16 : 0.95, 0],
    depth: shape.startsWith('plate-') ? 0.24 : 0.4,
    blobMorph: shape === 'blob' ? 0.28 : undefined,
    blobSeed: shape === 'blob' ? (12 + indexOffset * 11) % 90 : undefined,
  });
}

export function createTextObject(
  text = 'LUMINA',
  offsetY = 0.9,
  position?: [number, number, number]
): SceneObject3D {
  return createObject3D({
    kind: 'text',
    name: `Text "${text.split('\n')[0]}"`,
    text,
    uppercase: false,
    fontId: 'geometric',
    color: '#2563EB',
    sideColor: '#1E293B',
    finish: 'gloss',
    position: position ?? [0, offsetY, 0],
    depth: 0.38,
    bevelThickness: 0.05,
    bevelSize: 0.03,
    bevelSegments: 4,
    letterSpacing: 0.05,
    curveArc: 0,
    verticalArch: 0,
  });
}

export function createLabelBadgeCombo(
  text = 'BRAND',
  origin: [number, number, number] = [0, 1.15, 0]
): SceneObject3D[] {
  const [ox, oy, oz] = origin;
  return [
    createObject3D({
      kind: 'text',
      name: `Label "${text}"`,
      text,
      uppercase: true,
      fontId: 'geometric',
      color: '#F8FAFC',
      sideColor: '#60A5FA',
      finish: 'ceramic',
      position: [ox, oy, Number((oz + 0.24).toFixed(2))],
      scale: [0.74, 0.74, 1],
      depth: 0.24,
      bevelThickness: 0.04,
      bevelSize: 0.025,
      bevelSegments: 4,
      letterSpacing: 0.08,
    }),
    createObject3D({
      kind: 'shape',
      shape: 'plate-pill',
      name: 'Label Plate',
      color: '#1E293B',
      sideColor: '#2563EB',
      finish: 'gloss',
      position: [ox, oy, Number((oz - 0.16).toFixed(2))],
      scale: [1.42, 1.12, 1],
      depth: 0.22,
    }),
  ];
}

export function offsetObjectsForInsert(
  objects: SceneObject3D[],
  offsetX: number,
  offsetZ = 0
): SceneObject3D[] {
  return objects.map((o) => ({
    ...o,
    id: next3DId(o.kind),
    position: [
      Number((o.position[0] + offsetX).toFixed(2)),
      o.position[1],
      Number((o.position[2] + offsetZ).toFixed(2)),
    ],
    rotation: [...o.rotation],
    scale: [...o.scale],
  }));
}

export function createEmblemObject(emblemId: string, label: string): SceneObject3D {
  const def = STUDIO3D_EMBLEMS.find((e) => e.id === emblemId);
  const isLight = Boolean(def?.defaultLight);
  return createObject3D({
    kind: 'emblem',
    name: label,
    emblemId,
    color: def?.defaultColor ?? '#2563EB',
    sideColor: isLight ? undefined : '#0F172A',
    finish: isLight ? 'gloss' : emblemId === 'blob' ? 'pearl' : 'metal',
    lightOn: isLight ? true : undefined,
    lightIntensity: isLight ? 3.4 : undefined,
    lightRadius: isLight ? 12 : undefined,
    position: [0, 1.05, 0],
    depth: 0.32,
    bevelThickness: 0.045,
    bevelSize: 0.028,
    bevelSegments: 4,
  });
}

export function createStudioLightObject(
  lightType: StudioLightKind = 'point',
  indexOffset = 0
): SceneObject3D {
  const labels: Record<StudioLightKind, string> = {
    point: 'Point Light',
    spot: 'Spot Light',
    area: 'Area Softbox',
  };
  const colors = ['#FFE4B5', '#38BDF8', '#F472B6', '#A78BFA', '#FDE047'];
  const color = colors[indexOffset % colors.length];
  const xPos = indexOffset % 2 === 0 ? 2.4 : -2.4;
  return createObject3D({
    kind: 'light',
    name: labels[lightType],
    studioLightType: lightType,
    color,
    finish: 'neon',
    lightOn: true,
    lightIntensity: lightType === 'area' ? 4.2 : lightType === 'spot' ? 6.5 : 4.8,
    lightRadius: 16,
    studioLightAngle: 38,
    studioLightPenumbra: 0.55,
    position: [xPos, 2.7, 2.1],
    rotation: lightType === 'spot' || lightType === 'area' ? [-32, xPos > 0 ? 35 : -35, 0] : [0, 0, 0],
    scale: [1, 1, 1],
    emissiveIntensity: 1.2,
  });
}
