export type Studio3DMode = 'logo-text' | 'text-only' | 'emblem-only' | 'canvas-extrude' | 'svg-extrude';

export type Studio3DLayout = 'emblem-top' | 'emblem-left' | 'emblem-behind';

export type Studio3DFontId =
  | 'geometric'
  | 'display'
  | 'editorial'
  | 'condensed'
  | 'rounded'
  | 'tech-mono';

export type Studio3DBackingPlate =
  | 'none'
  | 'rounded-square'
  | 'circle-coin'
  | 'hex-badge'
  | 'pill-bar';

export type Studio3DMaterialPresetId =
  | 'brushed-gold'
  | 'liquid-chrome'
  | 'obsidian-gloss'
  | 'anodized-cobalt'
  | 'emerald-glass'
  | 'rose-copper'
  | 'matte-ceramic'
  | 'neon-plasma'
  | 'iridescent-pearl'
  | 'carbon-slate'
  | 'custom';

export type Studio3DLightingPresetId =
  | 'studio-key'
  | 'warm-luxury'
  | 'cool-rim'
  | 'dramatic-noir'
  | 'daylight-clean';

export type Studio3DBackdropId =
  | 'obsidian'
  | 'slate'
  | 'midnight'
  | 'studio-light'
  | 'transparent';

export type Studio3DCameraPresetId = 'hero' | 'front' | 'bevel' | 'top-iso' | 'low-angle';

export interface MaterialSpec {
  id: Studio3DMaterialPresetId;
  label: string;
  color: string;
  metalness: number;
  roughness: number;
  clearcoat: number;
  clearcoatRoughness: number;
  anisotropy: number;
  iridescence: number;
  transmission: number;
  ior: number;
  emissive: string;
  emissiveIntensity: number;
  swatchGradient: string;
  learnNote: string;
}

export interface Studio3DConfig {
  mode: Studio3DMode;
  layout: Studio3DLayout;
  text: string;
  subtitle: string;
  fontId: Studio3DFontId;
  letterSpacing: number;
  emblemId: string;
  customSvg: string | null;
  backingPlate: Studio3DBackingPlate;
  // Geometry & CAD parameters
  depth: number;
  bevelEnabled: boolean;
  bevelThickness: number;
  bevelSize: number;
  bevelSegments: number;
  curveArc: number;
  explodedOffset: number;
  // Materials
  frontFinish: Studio3DMaterialPresetId;
  sideFinish: Studio3DMaterialPresetId;
  emblemFinish: Studio3DMaterialPresetId;
  plateFinish: Studio3DMaterialPresetId;
  frontColor: string;
  sideColor: string;
  emblemColor: string;
  metalness: number;
  roughness: number;
  clearcoat: number;
  emissiveIntensity: number;
  // Stage & Inspection
  lightingPreset: Studio3DLightingPresetId;
  backdrop: Studio3DBackdropId;
  showFloor: boolean;
  showWireframe: boolean;
  showLightRig: boolean;
  autoTurntable: boolean;
}

export interface Logo3DPreset {
  id: string;
  name: string;
  tagline: string;
  accentHex: string;
  patch: Partial<Studio3DConfig>;
}

export interface Learn3DLesson {
  id: string;
  number: string;
  title: string;
  concept: string;
  explanation: string;
  proTip: string;
  targetTab: 'design' | 'shape' | 'materials' | 'lighting';
  cameraPreset: Studio3DCameraPresetId;
  demoPatch: Partial<Studio3DConfig>;
}

export interface CanvasExtrudeSource {
  label: string;
  elementCount: number;
}
