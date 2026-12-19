export type Studio3DFontId =
  | 'geometric'
  | 'display'
  | 'editorial'
  | 'condensed'
  | 'rounded'
  | 'tech-mono'
  | 'italic-sport'
  | 'architectural'
  | 'script'
  | 'cyber'
  | 'luxury'
  | 'retro';

export type Object3DKind = 'text' | 'emblem' | 'svg' | 'shape' | 'photo' | 'model' | 'light';

export type StudioLightKind = 'point' | 'spot' | 'area';

export type ObjectClonerMode = 'none' | 'linear' | 'radial' | 'grid';

export interface ObjectClonerConfig {
  mode: ObjectClonerMode;
  count: number; // 2..24
  countY?: number; // 1..6 (grid rows)
  spacing: number; // 0.2..6
  radius?: number; // 0.5..8 (radial)
  twistDeg?: number; // -90..90 deg step
  scaleStep?: number; // -0.15..0.25 per step
}

export type KeyframeEasing = 'linear' | 'easeInOut' | 'spring';

export interface ObjectKeyframe {
  time: number; // seconds (0..15)
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
  easing?: KeyframeEasing;
}

export type ViewportShadingMode = 'rendered' | 'clay' | 'wireframe' | 'normals';

export type EnvMapPresetId = 'studio' | 'sunset' | 'cyber' | 'loft' | 'chrome';

export type SurfaceTextureId =
  | 'none'
  | 'brushed'
  | 'marble'
  | 'carbon'
  | 'wood'
  | 'frosted'
  | 'custom';

export type CameraProjectionMode = 'perspective' | 'orthographic';

export type ExportMotionMode = 'turntable' | 'motion' | 'reel';

export type ObjectMotionId = 'none' | 'spin' | 'float' | 'pulse' | 'orbit' | 'bounce' | 'sway';

export type PhotoFilterId =
  | 'none'
  | 'vivid'
  | 'studio'
  | 'warm'
  | 'bw'
  | 'noir'
  | 'cinema'
  | 'retro';

export type PhotoFrameStyle =
  | 'frameless'
  | 'card'
  | 'polaroid'
  | 'gallery'
  | 'device'
  | 'circle'
  | 'laptop'
  | 'tablet'
  | 'mug'
  | 'poster';

export type PhotoCropAspect = 'original' | '1:1' | '4:3' | '16:9' | '9:16';

export interface PhotoAdjustments {
  filter: PhotoFilterId;
  exposure: number; // -0.5 .. +0.5
  contrast: number; // -0.5 .. +0.5
  saturation: number; // -1 .. +1
  warmth: number; // -0.5 .. +0.5
  vignette: number; // 0 .. 1
  flipX: boolean;
  flipY: boolean;
  rotate90: number; // 0 | 90 | 180 | 270
  cropAspect?: PhotoCropAspect;
}

export type ExportResolutionId =
  | 'hd'
  | '2k'
  | '4k'
  | '4k-square'
  | '4k-portrait'
  | 'viewport-3x'
  | 'social-avatar'
  | 'social-banner'
  | 'social-reel'
  | 'social-post'
  | 'app-icon';

export interface CustomFontAsset {
  family: string;
  name: string;
  dataUrl: string;
}

export type ExportFormatId = 'png' | 'jpeg' | 'webp';

export type Shape3DPrimitive =
  | 'box'
  | 'sphere'
  | 'blob'
  | 'cylinder'
  | 'cone'
  | 'torus'
  | 'torusKnot'
  | 'octahedron'
  | 'prism'
  | 'capsule'
  | 'star3d'
  | 'arch'
  | 'pedestal'
  | 'plate-square'
  | 'plate-circle'
  | 'plate-hex'
  | 'plate-shield'
  | 'plate-octagon'
  | 'plate-pill';

export type MaterialFinishId =
  | 'matte'
  | 'ceramic'
  | 'gloss'
  | 'metal'
  | 'gold'
  | 'chrome'
  | 'copper'
  | 'glass'
  | 'frosted'
  | 'pearl'
  | 'hologram'
  | 'neon';

export type BevelProfileId = 'sharp' | 'chamfer' | 'round' | 'stepped';

export type TransformToolMode = 'select' | 'orbit' | 'translate' | 'rotate' | 'scale';

export type CameraViewId = 'hero' | 'front' | 'back' | 'top' | 'side' | 'left' | 'iso';

export type SceneBackdropMode = 'auto' | 'light' | 'dark' | 'midnight' | 'transparent' | 'custom';

export type SceneLightingMode =
  | 'studio'
  | 'product'
  | 'warm'
  | 'cool'
  | 'rim'
  | 'dramatic'
  | 'sunset';

export type StageFloorStyle = 'shadow' | 'mirror' | 'podium' | 'none';

export interface SceneObject3D {
  id: string;
  name: string;
  kind: Object3DKind;
  groupId?: string;
  visible: boolean;
  locked: boolean;
  // Transform (world units; rotation in degrees)
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
  // Material (face + optional 2-color gradient + independent edge/rim finish)
  color: string;
  gradientColor?: string;
  gradientAngle?: number; // 0..360 deg
  sideColor?: string;
  sideFinish?: MaterialFinishId;
  finish: MaterialFinishId;
  metalness: number;
  roughness: number;
  clearcoat: number;
  iridescence?: number;
  opacity?: number; // 0.1 .. 1.0
  emissiveIntensity: number;
  brushed?: boolean;
  surfaceTexture?: SurfaceTextureId;
  customTextureSrc?: string;
  // Interactive live light emitter & dedicated 3D Studio Light properties
  lightOn?: boolean;
  lightIntensity?: number; // 0.4 .. 12
  lightRadius?: number; // 4 .. 30
  studioLightType?: StudioLightKind;
  studioLightAngle?: number; // 12..80 deg (spot)
  studioLightPenumbra?: number; // 0..1 (spot)
  // Non-destructive Cloner / Array modifier
  cloner?: ObjectClonerConfig;
  // Keyframe animation track
  keyframes?: ObjectKeyframe[];
  // Live 3D motion preset (non-destructive runtime animation)
  motion?: ObjectMotionId;
  motionSpeed?: number; // 0.25 .. 3.0
  // Kind-specific payload & deep geometry controls
  text?: string;
  uppercase?: boolean;
  fontId?: Studio3DFontId;
  customFontFamily?: string;
  letterSpacing?: number;
  textOutline?: boolean; // Hollow neon outline tube style for 3D text
  curveArc?: number;
  verticalArch?: number;
  textWave?: number; // -1 .. +1 sinusoidal ribbon wave bend
  emblemId?: string;
  customSvg?: string;
  shape?: Shape3DPrimitive;
  depth?: number;
  bevelProfile?: BevelProfileId;
  bevelThickness?: number;
  bevelSize?: number;
  bevelSegments?: number;
  // Parametric shape, organic blob & badge rim controls
  cornerRadius?: number;
  rimWidth?: number;
  rimRaise?: number;
  tubeThickness?: number;
  radialSegments?: number;
  starPoints?: number;
  innerRadius?: number;
  blobMorph?: number; // 0.05 .. 0.65 organic wobble
  blobSeed?: number; // 0 .. 100 organic shape seed
  // 3D Photo & Device Mockup properties
  photoSrc?: string;
  photoAspect?: number;
  photoFrame?: PhotoFrameStyle;
  photoBorder?: number;
  photoGloss?: number;
  photoAdjust?: PhotoAdjustments;
  // Imported 3D Model (.glb / .gltf)
  modelSrc?: string;
  modelOverrideMaterial?: boolean;
}

export interface SceneEnvConfig {
  backdrop: SceneBackdropMode;
  customBackdropColor?: string;
  lighting: SceneLightingMode;
  exposure?: number;
  lightAngle?: number; // 0..360 deg orbit of key/rim studio lights
  shadowSoftness?: number; // 0.2 .. 2.0 directional shadow blur & opacity balance
  floorReflection?: number; // 0 .. 1 glossy mirror floor intensity
  stageStyle?: StageFloorStyle;
  showGrid: boolean;
  showFloor: boolean;
  showWireframe: boolean;
  snapToGrid: boolean;
  autoSpin: boolean;
  motionPlaying?: boolean;
  bloomEnabled?: boolean;
  bloomStrength?: number;
  bloomThreshold?: number;
  cameraMode?: CameraProjectionMode;
  cameraFov?: number; // 20..75 deg (default 38)
  fogEnabled?: boolean;
  fogDensity?: number; // 0.01..0.18
  fogColor?: string;
  envMapPreset?: EnvMapPresetId;
  shadingMode?: ViewportShadingMode;
  timelineDuration?: number; // 2..15 sec (default 5)
}

export interface SavedCameraBookmark {
  id: string;
  name: string;
  position: [number, number, number];
  target: [number, number, number];
}

export interface Studio3DMaterialPreset {
  id: string;
  name: string;
  color: string;
  gradientColor?: string;
  gradientAngle?: number;
  sideColor?: string;
  sideFinish?: MaterialFinishId;
  bevelProfile?: BevelProfileId;
  finish: MaterialFinishId;
  metalness: number;
  roughness: number;
  clearcoat: number;
  iridescence?: number;
  emissiveIntensity: number;
  brushed?: boolean;
  surfaceTexture?: SurfaceTextureId;
  customTextureSrc?: string;
}

export interface Scene3DDocument {
  name: string;
  objects: SceneObject3D[];
  env: SceneEnvConfig;
  customFonts?: CustomFontAsset[];
  cameraBookmarks?: SavedCameraBookmark[];
  thumbnail?: string;
}

export type TemplateCategory = 'All' | 'Logos' | 'Tech' | 'Gaming' | 'Badges' | 'Abstract' | 'Photo';

export interface Scene3DTemplate {
  id: string;
  name: string;
  category: Exclude<TemplateCategory, 'All'>;
  subtitle: string;
  accent: string;
  secondary: string;
  emblemId?: string;
  camera?: CameraViewId;
  build: () => Scene3DDocument;
}
