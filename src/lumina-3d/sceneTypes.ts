export type Studio3DFontId =
  | 'geometric'
  | 'display'
  | 'editorial'
  | 'condensed'
  | 'rounded'
  | 'tech-mono'
  | 'italic-sport'
  | 'architectural';

export type Object3DKind = 'text' | 'emblem' | 'svg' | 'shape';

export type Shape3DPrimitive =
  | 'box'
  | 'sphere'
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
  | 'pearl'
  | 'neon';

export type BevelProfileId = 'sharp' | 'chamfer' | 'round' | 'stepped';

export type TransformToolMode = 'select' | 'orbit' | 'translate' | 'rotate' | 'scale';

export type CameraViewId = 'hero' | 'front' | 'top' | 'side' | 'iso';

export type SceneBackdropMode = 'auto' | 'light' | 'dark' | 'midnight' | 'transparent';

export type SceneLightingMode = 'studio' | 'warm' | 'cool' | 'dramatic' | 'sunset';

export interface SceneObject3D {
  id: string;
  name: string;
  kind: Object3DKind;
  visible: boolean;
  locked: boolean;
  // Transform (world units; rotation in degrees)
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
  // Material (face + independent edge/rim finish)
  color: string;
  sideColor?: string;
  sideFinish?: MaterialFinishId;
  finish: MaterialFinishId;
  metalness: number;
  roughness: number;
  clearcoat: number;
  iridescence?: number;
  emissiveIntensity: number;
  brushed?: boolean;
  // Kind-specific payload & deep geometry controls
  text?: string;
  uppercase?: boolean;
  fontId?: Studio3DFontId;
  letterSpacing?: number;
  curveArc?: number;
  verticalArch?: number;
  emblemId?: string;
  customSvg?: string;
  shape?: Shape3DPrimitive;
  depth?: number;
  bevelProfile?: BevelProfileId;
  bevelThickness?: number;
  bevelSize?: number;
  bevelSegments?: number;
  // Parametric shape & badge rim controls
  cornerRadius?: number;
  rimWidth?: number;
  rimRaise?: number;
  tubeThickness?: number;
  radialSegments?: number;
  starPoints?: number;
  innerRadius?: number;
}

export interface SceneEnvConfig {
  backdrop: SceneBackdropMode;
  lighting: SceneLightingMode;
  showGrid: boolean;
  showFloor: boolean;
  showWireframe: boolean;
  snapToGrid: boolean;
  autoSpin: boolean;
}

export interface Scene3DDocument {
  name: string;
  objects: SceneObject3D[];
  env: SceneEnvConfig;
}

export type TemplateCategory = 'All' | 'Logos' | 'Tech' | 'Gaming' | 'Badges' | 'Abstract';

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
