import type {
  BevelProfileId,
  MaterialFinishId,
  ObjectMotionId,
  SceneBackdropMode,
  SceneLightingMode,
  StageFloorStyle,
  Studio3DFontId,
} from '../sceneTypes';

export type StyleLookCategory = 'All' | 'Neon' | '3D Form' | 'Luxury' | 'Glass' | 'Studio';

export const STYLE_LOOK_CATEGORIES: StyleLookCategory[] = [
  'All',
  '3D Form',
  'Neon',
  'Luxury',
  'Glass',
  'Studio',
];

export type StyleThumbnailVariant =
  | 'neon-tube'
  | 'puffy-toy'
  | 'retro-arch'
  | 'luxury-crest'
  | 'frosted-glass'
  | 'hologram-curve'
  | 'monolith-slab'
  | 'script-ribbon'
  | 'sport-badge'
  | 'emerald-vault'
  | 'acid-cyber'
  | 'ceramic-gallery';

export interface RoleMaterialStyle {
  color: string;
  gradientColor?: string;
  gradientAngle?: number;
  sideColor?: string;
  sideFinish?: MaterialFinishId;
  finish: MaterialFinishId;
  metalness?: number;
  roughness?: number;
  clearcoat?: number;
  iridescence?: number;
  emissiveIntensity?: number;
  brushed?: boolean;
  bevelProfile?: BevelProfileId;
  lightOn?: boolean;
  lightIntensity?: number;
}

export interface StyleFormSpec {
  /** Font applied to text objects (preserves exact user text!) */
  fontId: Studio3DFontId;
  letterSpacing: number;
  uppercase?: boolean;
  /** Hollow neon-tube extrusion mode for text */
  textOutline: boolean;
  /** 3D thickness & bevel sculpting */
  depth: number;
  bevelThickness: number;
  bevelSize: number;
  bevelSegments: number;
  bevelProfile: BevelProfileId;
  /** Sculpted 3D bend & arch */
  curveArc: number;
  verticalArch: number;
  /** Optional subtle 3D motion preset */
  motion?: ObjectMotionId;
}

export interface StyleLookTemplate {
  id: string;
  name: string;
  category: Exclude<StyleLookCategory, 'All'>;
  /** Short 2-3 word style tag shown under title (e.g. "Hollow · Mirror") */
  badge: string;
  subtitle: string;
  thumbnail: StyleThumbnailVariant;
  /** Real 3D sculptural style (font, depth, bevel, arch/curve, hollow outline, motion) */
  form: StyleFormSpec;
  /** Primary hero material (main 3D text, or primary logo when single-object) */
  primary: RoleMaterialStyle;
  /** Coordinated accent material (icons, SVGs, emblems, secondary shapes, blobs) */
  accent: RoleMaterialStyle;
  /** Backing plate / pedestal / photo frame material */
  plate: RoleMaterialStyle;
  /** Matching studio stage & lighting vibe */
  env: {
    backdrop: SceneBackdropMode;
    lighting: SceneLightingMode;
    stageStyle: StageFloorStyle;
    lightAngle: number;
    exposure: number;
    showFloor: boolean;
  };
}
