export type Studio3DFontId =
  | 'geometric'
  | 'display'
  | 'editorial'
  | 'condensed'
  | 'rounded'
  | 'tech-mono';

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
  | 'plate-square'
  | 'plate-circle'
  | 'plate-hex'
  | 'plate-shield';

export type MaterialFinishId =
  | 'matte'
  | 'gloss'
  | 'metal'
  | 'gold'
  | 'chrome'
  | 'glass'
  | 'neon'
  | 'ceramic';

export type TransformToolMode = 'select' | 'orbit' | 'translate' | 'rotate' | 'scale';

export type CameraViewId = 'hero' | 'front' | 'top' | 'side' | 'iso';

export type SceneBackdropMode = 'auto' | 'light' | 'dark' | 'midnight' | 'transparent';

export type SceneLightingMode = 'studio' | 'warm' | 'cool' | 'dramatic';

export interface SceneObject3D {
  id: string;
  name: string;
  kind: Object3DKind;
  visible: boolean;
  locked: boolean;
  // Transform (world units; rotation in degrees for clean inspector editing)
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
  // Material
  color: string;
  sideColor?: string;
  finish: MaterialFinishId;
  metalness: number;
  roughness: number;
  clearcoat: number;
  emissiveIntensity: number;
  // Kind-specific payload
  text?: string;
  fontId?: Studio3DFontId;
  letterSpacing?: number;
  curveArc?: number;
  emblemId?: string;
  customSvg?: string;
  shape?: Shape3DPrimitive;
  depth?: number;
  bevelThickness?: number;
  bevelSize?: number;
  bevelSegments?: number;
}

export interface SceneEnvConfig {
  backdrop: SceneBackdropMode;
  lighting: SceneLightingMode;
  showGrid: boolean;
  showFloor: boolean;
  autoSpin: boolean;
}

export interface Scene3DDocument {
  name: string;
  objects: SceneObject3D[];
  env: SceneEnvConfig;
}

export type TemplateCategory = 'All' | 'Logos' | 'Tech' | 'Badges' | 'Abstract';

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
