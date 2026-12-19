import { FINISH_PRESETS } from './emblems3d';
import type {
  BevelProfileId,
  MaterialFinishId,
  ObjectMotionId,
  Scene3DDocument,
  Scene3DTemplate,
  SceneBackdropMode,
  SceneLightingMode,
  SceneObject3D,
  StageFloorStyle,
  Studio3DFontId,
} from './sceneTypes';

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
  /** Short 2–3 word style tag shown under title (e.g. "Hollow · Mirror") */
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

export const STYLE_LOOK_TEMPLATES: StyleLookTemplate[] = [
  {
    id: 'neon-tube',
    name: 'Neon Tube',
    category: 'Neon',
    badge: 'Hollow · Mirror',
    subtitle: 'Hollow glowing cyber-neon tube outline with electric mirror reflection',
    thumbnail: 'neon-tube',
    form: {
      fontId: 'cyber',
      letterSpacing: 0.08,
      uppercase: true,
      textOutline: true,
      depth: 0.22,
      bevelThickness: 0.032,
      bevelSize: 0.02,
      bevelSegments: 2,
      bevelProfile: 'round',
      curveArc: 0,
      verticalArch: 0,
      motion: 'none',
    },
    primary: {
      color: '#22D3EE',
      gradientColor: '#A855F7',
      gradientAngle: 25,
      sideColor: '#EC4899',
      finish: 'neon',
      emissiveIntensity: 0.85,
      bevelProfile: 'round',
      lightOn: true,
      lightIntensity: 3.0,
    },
    accent: {
      color: '#F472B6',
      gradientColor: '#6366F1',
      gradientAngle: 45,
      sideColor: '#22D3EE',
      finish: 'neon',
      emissiveIntensity: 0.85,
      bevelProfile: 'round',
      lightOn: true,
      lightIntensity: 2.6,
    },
    plate: {
      color: '#0B1020',
      sideColor: '#22D3EE',
      sideFinish: 'neon',
      finish: 'matte',
      bevelProfile: 'chamfer',
      lightOn: false,
    },
    env: {
      backdrop: 'dark',
      lighting: 'cool',
      stageStyle: 'mirror',
      lightAngle: 25,
      exposure: 1.08,
      showFloor: true,
    },
  },
  {
    id: 'puffy-toy',
    name: 'Puffy 3D Toy',
    category: '3D Form',
    badge: 'Inflated · Clay',
    subtitle: 'Chunky inflated rounded 3D letters with pillowy soft bevels & studio daylight',
    thumbnail: 'puffy-toy',
    form: {
      fontId: 'rounded',
      letterSpacing: 0.05,
      uppercase: false,
      textOutline: false,
      depth: 0.56,
      bevelThickness: 0.095,
      bevelSize: 0.068,
      bevelSegments: 3,
      bevelProfile: 'round',
      curveArc: 0.08,
      verticalArch: 0.05,
      motion: 'none',
    },
    primary: {
      color: '#8B5CF6',
      gradientColor: '#FB7185',
      gradientAngle: 35,
      sideColor: '#DDD6FE',
      finish: 'matte',
      roughness: 0.42,
      clearcoat: 0.25,
      bevelProfile: 'round',
      lightOn: false,
    },
    accent: {
      color: '#FB7185',
      gradientColor: '#FBBF24',
      gradientAngle: 40,
      sideColor: '#FED7AA',
      finish: 'matte',
      roughness: 0.38,
      clearcoat: 0.28,
      bevelProfile: 'round',
      lightOn: false,
    },
    plate: {
      color: '#F5F3FF',
      sideColor: '#C4B5FD',
      finish: 'ceramic',
      bevelProfile: 'round',
      lightOn: false,
    },
    env: {
      backdrop: 'light',
      lighting: 'studio',
      stageStyle: 'shadow',
      lightAngle: 350,
      exposure: 1.08,
      showFloor: true,
    },
  },
  {
    id: 'retro-arch',
    name: 'Retro Arch',
    category: '3D Form',
    badge: 'Arched · Stepped',
    subtitle: 'Bold 80s arched chrome extrusion with stepped dual-tone bevel & mirror floor',
    thumbnail: 'retro-arch',
    form: {
      fontId: 'retro',
      letterSpacing: 0.06,
      uppercase: true,
      textOutline: false,
      depth: 0.44,
      bevelThickness: 0.055,
      bevelSize: 0.036,
      bevelSegments: 2,
      bevelProfile: 'stepped',
      curveArc: 0.24,
      verticalArch: 0.22,
      motion: 'none',
    },
    primary: {
      color: '#F8FAFC',
      gradientColor: '#CBD5E1',
      gradientAngle: 90,
      sideColor: '#EC4899',
      sideFinish: 'gloss',
      finish: 'chrome',
      bevelProfile: 'stepped',
      lightOn: false,
    },
    accent: {
      color: '#F59E0B',
      gradientColor: '#EC4899',
      gradientAngle: 35,
      sideColor: '#E2E8F0',
      sideFinish: 'chrome',
      finish: 'gloss',
      bevelProfile: 'stepped',
      lightOn: false,
    },
    plate: {
      color: '#17152B',
      sideColor: '#EC4899',
      finish: 'gloss',
      bevelProfile: 'chamfer',
      lightOn: false,
    },
    env: {
      backdrop: 'dark',
      lighting: 'sunset',
      stageStyle: 'mirror',
      lightAngle: 30,
      exposure: 1.12,
      showFloor: true,
    },
  },
  {
    id: 'luxury-crest',
    name: 'Luxury Crest',
    category: 'Luxury',
    badge: 'Serif · Podium',
    subtitle: 'Sculpted luxury serif in brushed 24K gold elevated on a dark studio podium',
    thumbnail: 'luxury-crest',
    form: {
      fontId: 'luxury',
      letterSpacing: 0.14,
      uppercase: true,
      textOutline: false,
      depth: 0.34,
      bevelThickness: 0.05,
      bevelSize: 0.032,
      bevelSegments: 1,
      bevelProfile: 'chamfer',
      curveArc: 0,
      verticalArch: 0,
      motion: 'none',
    },
    primary: {
      color: '#F5C451',
      gradientColor: '#D97706',
      gradientAngle: 35,
      sideColor: '#451A03',
      finish: 'gold',
      brushed: true,
      bevelProfile: 'chamfer',
      lightOn: false,
    },
    accent: {
      color: '#FDE68A',
      sideColor: '#92400E',
      finish: 'gold',
      brushed: false,
      bevelProfile: 'chamfer',
      lightOn: false,
    },
    plate: {
      color: '#11141C',
      sideColor: '#D97706',
      sideFinish: 'gold',
      finish: 'metal',
      bevelProfile: 'chamfer',
      lightOn: false,
    },
    env: {
      backdrop: 'dark',
      lighting: 'warm',
      stageStyle: 'podium',
      lightAngle: 40,
      exposure: 1.08,
      showFloor: true,
    },
  },
  {
    id: 'frosted-glass',
    name: 'Frosted Ice',
    category: 'Glass',
    badge: 'Glass · Mirror',
    subtitle: 'Sleek frosted architectural glass slab with icy rim bevels & clean reflection',
    thumbnail: 'frosted-glass',
    form: {
      fontId: 'geometric',
      letterSpacing: 0.07,
      uppercase: true,
      textOutline: false,
      depth: 0.28,
      bevelThickness: 0.04,
      bevelSize: 0.025,
      bevelSegments: 3,
      bevelProfile: 'round',
      curveArc: 0,
      verticalArch: 0,
      motion: 'none',
    },
    primary: {
      color: '#BAE6FD',
      gradientColor: '#60A5FA',
      gradientAngle: 45,
      sideColor: '#E0F2FE',
      finish: 'frosted',
      bevelProfile: 'round',
      lightOn: false,
    },
    accent: {
      color: '#38BDF8',
      sideColor: '#F0F9FF',
      finish: 'glass',
      bevelProfile: 'round',
      lightOn: false,
    },
    plate: {
      color: '#F8FAFC',
      sideColor: '#BAE6FD',
      finish: 'frosted',
      bevelProfile: 'round',
      lightOn: false,
    },
    env: {
      backdrop: 'light',
      lighting: 'cool',
      stageStyle: 'mirror',
      lightAngle: 335,
      exposure: 1.1,
      showFloor: true,
    },
  },
  {
    id: 'hologram-curve',
    name: 'Hologram Float',
    category: 'Glass',
    badge: 'Curved · Float',
    subtitle: 'Curved iridescent prism ribbon with subtle floating motion on dark glass',
    thumbnail: 'hologram-curve',
    form: {
      fontId: 'display',
      letterSpacing: 0.05,
      uppercase: true,
      textOutline: false,
      depth: 0.3,
      bevelThickness: 0.048,
      bevelSize: 0.032,
      bevelSegments: 3,
      bevelProfile: 'round',
      curveArc: 0.36,
      verticalArch: 0,
      motion: 'float',
    },
    primary: {
      color: '#E0E7FF',
      gradientColor: '#F5D0FE',
      gradientAngle: 40,
      sideColor: '#818CF8',
      finish: 'hologram',
      iridescence: 1,
      bevelProfile: 'round',
      lightOn: false,
    },
    accent: {
      color: '#A5F3FC',
      gradientColor: '#E879F9',
      gradientAngle: 60,
      sideColor: '#C4B5FD',
      finish: 'hologram',
      iridescence: 1,
      bevelProfile: 'round',
      lightOn: false,
    },
    plate: {
      color: '#1E1B4B',
      sideColor: '#A78BFA',
      finish: 'pearl',
      bevelProfile: 'round',
      lightOn: false,
    },
    env: {
      backdrop: 'dark',
      lighting: 'cool',
      stageStyle: 'mirror',
      lightAngle: 15,
      exposure: 1.12,
      showFloor: true,
    },
  },
  {
    id: 'monolith-slab',
    name: 'Monolith Slab',
    category: '3D Form',
    badge: 'Ultra-Deep · Sharp',
    subtitle: 'Dramatic extra-deep architectural block with razor-sharp edges & rim light',
    thumbnail: 'monolith-slab',
    form: {
      fontId: 'architectural',
      letterSpacing: 0.12,
      uppercase: true,
      textOutline: false,
      depth: 0.72,
      bevelThickness: 0.012,
      bevelSize: 0.008,
      bevelSegments: 1,
      bevelProfile: 'sharp',
      curveArc: 0,
      verticalArch: 0,
      motion: 'none',
    },
    primary: {
      color: '#F1F5F9',
      sideColor: '#1E293B',
      sideFinish: 'metal',
      finish: 'chrome',
      brushed: true,
      bevelProfile: 'sharp',
      lightOn: false,
    },
    accent: {
      color: '#38BDF8',
      sideColor: '#0F172A',
      finish: 'metal',
      bevelProfile: 'sharp',
      lightOn: false,
    },
    plate: {
      color: '#0F172A',
      sideColor: '#94A3B8',
      sideFinish: 'chrome',
      finish: 'matte',
      bevelProfile: 'sharp',
      lightOn: false,
    },
    env: {
      backdrop: 'dark',
      lighting: 'dramatic',
      stageStyle: 'mirror',
      lightAngle: 65,
      exposure: 1.12,
      showFloor: true,
    },
  },
  {
    id: 'script-ribbon',
    name: 'Script Ribbon',
    category: '3D Form',
    badge: 'Script · Curved',
    subtitle: 'Flowing curved calligraphic ribbon in satin rose-gold under sunset light',
    thumbnail: 'script-ribbon',
    form: {
      fontId: 'script',
      letterSpacing: 0.03,
      uppercase: false,
      textOutline: false,
      depth: 0.26,
      bevelThickness: 0.048,
      bevelSize: 0.034,
      bevelSegments: 3,
      bevelProfile: 'round',
      curveArc: 0.2,
      verticalArch: 0.08,
      motion: 'none',
    },
    primary: {
      color: '#F472B6',
      gradientColor: '#FDE68A',
      gradientAngle: 30,
      sideColor: '#831843',
      finish: 'pearl',
      bevelProfile: 'round',
      lightOn: false,
    },
    accent: {
      color: '#FDE68A',
      sideColor: '#9D174D',
      finish: 'gold',
      bevelProfile: 'round',
      lightOn: false,
    },
    plate: {
      color: '#2A1424',
      sideColor: '#F472B6',
      finish: 'pearl',
      bevelProfile: 'round',
      lightOn: false,
    },
    env: {
      backdrop: 'dark',
      lighting: 'sunset',
      stageStyle: 'shadow',
      lightAngle: 340,
      exposure: 1.08,
      showFloor: true,
    },
  },
  {
    id: 'sport-badge',
    name: 'Sport Emblem',
    category: 'Studio',
    badge: 'Italic · Stepped',
    subtitle: 'High-speed slanted sport typography with stepped chrome rim on bright studio',
    thumbnail: 'sport-badge',
    form: {
      fontId: 'italic-sport',
      letterSpacing: 0.04,
      uppercase: true,
      textOutline: false,
      depth: 0.4,
      bevelThickness: 0.05,
      bevelSize: 0.035,
      bevelSegments: 2,
      bevelProfile: 'stepped',
      curveArc: 0.14,
      verticalArch: 0,
      motion: 'none',
    },
    primary: {
      color: '#2563EB',
      gradientColor: '#0EA5E9',
      gradientAngle: 35,
      sideColor: '#E2E8F0',
      sideFinish: 'chrome',
      finish: 'gloss',
      bevelProfile: 'stepped',
      lightOn: false,
    },
    accent: {
      color: '#F97316',
      gradientColor: '#FACC15',
      gradientAngle: 40,
      sideColor: '#1E293B',
      finish: 'gloss',
      bevelProfile: 'chamfer',
      lightOn: false,
    },
    plate: {
      color: '#0F172A',
      sideColor: '#38BDF8',
      finish: 'metal',
      bevelProfile: 'chamfer',
      lightOn: false,
    },
    env: {
      backdrop: 'light',
      lighting: 'studio',
      stageStyle: 'shadow',
      lightAngle: 10,
      exposure: 1.06,
      showFloor: true,
    },
  },
  {
    id: 'emerald-vault',
    name: 'Emerald Vault',
    category: 'Luxury',
    badge: 'Editorial · Gold Edge',
    subtitle: 'Refined thin editorial lettering in deep emerald gloss with gold bevel edges',
    thumbnail: 'emerald-vault',
    form: {
      fontId: 'editorial',
      letterSpacing: 0.09,
      uppercase: true,
      textOutline: false,
      depth: 0.22,
      bevelThickness: 0.036,
      bevelSize: 0.024,
      bevelSegments: 1,
      bevelProfile: 'chamfer',
      curveArc: 0,
      verticalArch: 0,
      motion: 'none',
    },
    primary: {
      color: '#10B981',
      gradientColor: '#047857',
      gradientAngle: 40,
      sideColor: '#F5C451',
      sideFinish: 'gold',
      finish: 'gloss',
      bevelProfile: 'chamfer',
      lightOn: false,
    },
    accent: {
      color: '#F5C451',
      sideColor: '#78350F',
      finish: 'gold',
      brushed: true,
      bevelProfile: 'chamfer',
      lightOn: false,
    },
    plate: {
      color: '#071E17',
      sideColor: '#EAB308',
      sideFinish: 'gold',
      finish: 'metal',
      bevelProfile: 'chamfer',
      lightOn: false,
    },
    env: {
      backdrop: 'dark',
      lighting: 'warm',
      stageStyle: 'podium',
      lightAngle: 35,
      exposure: 1.08,
      showFloor: true,
    },
  },
  {
    id: 'acid-cyber',
    name: 'Acid Wire',
    category: 'Neon',
    badge: 'Mono · Hollow',
    subtitle: 'Hollow monospace neon-lime outline with stealth carbon trim & subtle sway',
    thumbnail: 'acid-cyber',
    form: {
      fontId: 'tech-mono',
      letterSpacing: 0.08,
      uppercase: true,
      textOutline: true,
      depth: 0.2,
      bevelThickness: 0.02,
      bevelSize: 0.014,
      bevelSegments: 1,
      bevelProfile: 'sharp',
      curveArc: 0,
      verticalArch: 0,
      motion: 'sway',
    },
    primary: {
      color: '#A3E635',
      gradientColor: '#22C55E',
      gradientAngle: 35,
      sideColor: '#14532D',
      finish: 'neon',
      emissiveIntensity: 0.78,
      bevelProfile: 'sharp',
      lightOn: true,
      lightIntensity: 2.4,
    },
    accent: {
      color: '#BEF264',
      sideColor: '#1E293B',
      finish: 'neon',
      emissiveIntensity: 0.6,
      bevelProfile: 'chamfer',
      lightOn: false,
    },
    plate: {
      color: '#0D110F',
      sideColor: '#84CC16',
      finish: 'matte',
      bevelProfile: 'sharp',
      lightOn: false,
    },
    env: {
      backdrop: 'dark',
      lighting: 'dramatic',
      stageStyle: 'mirror',
      lightAngle: 50,
      exposure: 1.06,
      showFloor: true,
    },
  },
  {
    id: 'ceramic-gallery',
    name: 'Gallery Podium',
    category: 'Studio',
    badge: 'Sculpted · Podium',
    subtitle: 'Architectural matte ceramic sculpture elevated on a crisp gallery pedestal',
    thumbnail: 'ceramic-gallery',
    form: {
      fontId: 'condensed',
      letterSpacing: 0.06,
      uppercase: true,
      textOutline: false,
      depth: 0.42,
      bevelThickness: 0.045,
      bevelSize: 0.028,
      bevelSegments: 3,
      bevelProfile: 'round',
      curveArc: 0,
      verticalArch: 0,
      motion: 'none',
    },
    primary: {
      color: '#1E293B',
      sideColor: '#94A3B8',
      finish: 'ceramic',
      bevelProfile: 'round',
      lightOn: false,
    },
    accent: {
      color: '#2563EB',
      sideColor: '#1E293B',
      finish: 'ceramic',
      bevelProfile: 'round',
      lightOn: false,
    },
    plate: {
      color: '#FFFFFF',
      sideColor: '#CBD5E1',
      finish: 'ceramic',
      bevelProfile: 'round',
      lightOn: false,
    },
    env: {
      backdrop: 'light',
      lighting: 'studio',
      stageStyle: 'podium',
      lightAngle: 355,
      exposure: 1.05,
      showFloor: true,
    },
  },
];

function buildMaterialPatch(role: RoleMaterialStyle): Partial<SceneObject3D> {
  const preset = FINISH_PRESETS[role.finish] ?? FINISH_PRESETS.ceramic;
  return {
    color: role.color,
    gradientColor: role.gradientColor,
    gradientAngle: role.gradientAngle ?? 40,
    sideColor: role.sideColor,
    sideFinish: role.sideFinish,
    finish: role.finish,
    metalness: role.metalness ?? preset.metalness,
    roughness: role.roughness ?? preset.roughness,
    clearcoat: role.clearcoat ?? preset.clearcoat,
    iridescence: role.iridescence ?? preset.iridescence,
    emissiveIntensity: role.emissiveIntensity ?? preset.emissiveIntensity,
    brushed: role.brushed ?? Boolean(preset.brushed),
    bevelProfile: role.bevelProfile,
    lightOn: role.lightOn ?? false,
    lightIntensity: role.lightOn ? role.lightIntensity ?? 2.4 : undefined,
  };
}

function isBackingOrStageObject(obj: SceneObject3D): boolean {
  return (
    obj.kind === 'shape' &&
    Boolean(obj.shape && (obj.shape.startsWith('plate-') || obj.shape === 'pedestal'))
  );
}

/**
 * Applies a full 3D StyleLookTemplate onto the user's existing design — transforming
 * typography, 3D depth/bevel/outline/arch sculpting, materials, and stage presentation
 * while preserving 100% of the user's exact text, icons, SVGs, photos, positions & scales!
 */
export function applyStyleLookToScene(
  doc: Scene3DDocument,
  look: StyleLookTemplate,
  options?: {
    scope?: 'all' | 'selected';
    selectedIds?: string[];
    includeStage?: boolean;
    /** When true, applies materials/colors only without changing font, depth, arch, or outline */
    keepShape?: boolean;
  }
): Scene3DDocument {
  const scope = options?.scope ?? 'all';
  const includeStage = options?.includeStage ?? true;
  const keepShape = options?.keepShape ?? false;
  const selectedSet = new Set(options?.selectedIds ?? []);

  const targets =
    scope === 'selected' && selectedSet.size > 0
      ? doc.objects.filter((o) => selectedSet.has(o.id))
      : doc.objects;

  const hasTextHero = targets.some((o) => o.kind === 'text');
  const form = look.form;

  const nextObjects = doc.objects.map((obj) => {
    if (scope === 'selected' && selectedSet.size > 0 && !selectedSet.has(obj.id)) {
      return obj;
    }

    // Photo & Device mockups: preserve user's photo untouched — restyle frame/chassis + curve!
    if (obj.kind === 'photo') {
      const framePreset = FINISH_PRESETS[look.plate.finish] ?? FINISH_PRESETS.ceramic;
      const isFixedMockup =
        obj.photoFrame === 'laptop' ||
        obj.photoFrame === 'tablet' ||
        obj.photoFrame === 'mug' ||
        obj.photoFrame === 'poster' ||
        obj.photoFrame === 'circle';
      return {
        ...obj,
        color: look.plate.color,
        sideColor: look.plate.sideColor ?? look.primary.color,
        finish: look.plate.finish,
        metalness: look.plate.metalness ?? framePreset.metalness,
        roughness: look.plate.roughness ?? framePreset.roughness,
        clearcoat: look.plate.clearcoat ?? framePreset.clearcoat,
        brushed: look.plate.brushed ?? Boolean(framePreset.brushed),
        ...(!keepShape && !isFixedMockup
          ? { curveArc: Math.min(0.28, form.curveArc) }
          : {}),
        ...(!keepShape && form.motion ? { motion: form.motion } : {}),
      };
    }

    // Backing plates & pedestals
    if (isBackingOrStageObject(obj)) {
      return {
        ...obj,
        ...buildMaterialPatch(look.plate),
        ...(!keepShape
          ? {
              bevelProfile: look.plate.bevelProfile ?? form.bevelProfile,
              bevelThickness: Math.min(0.06, form.bevelThickness),
              bevelSize: Math.min(0.045, form.bevelSize),
            }
          : {}),
      };
    }

    // Main 3D Text — transforms font, thickness, bevel sculpting, hollow outline, curve & arch!
    if (obj.kind === 'text') {
      return {
        ...obj,
        ...buildMaterialPatch(look.primary),
        ...(!keepShape
          ? {
              fontId: form.fontId,
              letterSpacing: form.letterSpacing,
              uppercase: form.uppercase ?? obj.uppercase,
              textOutline: form.textOutline,
              depth: form.depth,
              bevelThickness: form.bevelThickness,
              bevelSize: form.bevelSize,
              bevelSegments: form.bevelSegments,
              bevelProfile: form.bevelProfile,
              curveArc: form.curveArc,
              verticalArch: form.verticalArch,
              motion: form.motion ?? 'none',
            }
          : {}),
      };
    }

    // Icons, SVGs, blobs, and 3D shapes — transform extrusion depth, bevel sculpting & curve!
    const role = hasTextHero ? look.accent : look.primary;
    const isExtrudedLogo = obj.kind === 'emblem' || obj.kind === 'svg';
    return {
      ...obj,
      ...buildMaterialPatch(role),
      ...(!keepShape
        ? {
            depth: isExtrudedLogo ? Math.min(0.54, form.depth) : obj.depth,
            bevelThickness: form.bevelThickness,
            bevelSize: form.bevelSize,
            bevelSegments: form.bevelSegments,
            bevelProfile: role.bevelProfile ?? form.bevelProfile,
            ...(isExtrudedLogo ? { curveArc: form.curveArc * 0.65 } : {}),
            motion: form.motion ?? 'none',
          }
        : {}),
    };
  });

  // Preserve transparent stage backdrop if the user is actively designing with No Background
  const isTransparentBg = doc.env.backdrop === 'transparent';
  const nextEnv = includeStage
    ? {
        ...doc.env,
        backdrop: isTransparentBg ? 'transparent' : look.env.backdrop,
        lighting: look.env.lighting,
        stageStyle: isTransparentBg ? 'none' : look.env.stageStyle,
        lightAngle: look.env.lightAngle,
        exposure: look.env.exposure,
        showFloor: isTransparentBg ? false : look.env.showFloor,
        motionPlaying: form.motion && form.motion !== 'none' ? true : doc.env.motionPlaying,
      }
    : doc.env;

  return {
    ...doc,
    objects: nextObjects,
    env: nextEnv,
  };
}

/**
 * Extracts the complete 3D design style (font, depth, bevel, arch/curve, outline,
 * materials, stage floor & lighting) from ANY Scene3DTemplate and applies it onto
 * the user's current design without changing their text, icon, or layout!
 */
export function applySceneTemplateLookToScene(
  doc: Scene3DDocument,
  template: Scene3DTemplate,
  options?: {
    scope?: 'all' | 'selected';
    selectedIds?: string[];
    includeStage?: boolean;
    keepShape?: boolean;
  }
): Scene3DDocument {
  const sample = template.build();
  const sampleText = sample.objects.find((o) => o.kind === 'text');
  const sampleAccent = sample.objects.find(
    (o) => o.kind === 'emblem' || o.kind === 'svg' || (o.kind === 'shape' && !isBackingOrStageObject(o))
  );
  const samplePlate = sample.objects.find((o) => isBackingOrStageObject(o));
  const fallbackHero = sampleText ?? sampleAccent ?? sample.objects[0];

  const toRole = (src: SceneObject3D | undefined, fallbackColor: string): RoleMaterialStyle => ({
    color: src?.color ?? fallbackColor,
    gradientColor: src?.gradientColor,
    gradientAngle: src?.gradientAngle,
    sideColor: src?.sideColor,
    sideFinish: src?.sideFinish,
    finish: src?.finish ?? 'gloss',
    metalness: src?.metalness,
    roughness: src?.roughness,
    clearcoat: src?.clearcoat,
    iridescence: src?.iridescence,
    emissiveIntensity: src?.emissiveIntensity,
    brushed: src?.brushed,
    bevelProfile: src?.bevelProfile,
    lightOn: src?.lightOn,
    lightIntensity: src?.lightIntensity,
  });

  const derivedLook: StyleLookTemplate = {
    id: `tpl-look-${template.id}`,
    name: template.name,
    category: 'Studio',
    badge: template.category,
    subtitle: template.subtitle,
    thumbnail: 'ceramic-gallery',
    form: {
      fontId: sampleText?.fontId ?? 'geometric',
      letterSpacing: sampleText?.letterSpacing ?? 0.05,
      uppercase: sampleText?.uppercase,
      textOutline: Boolean(sampleText?.textOutline),
      depth: sampleText?.depth ?? fallbackHero?.depth ?? 0.36,
      bevelThickness: sampleText?.bevelThickness ?? fallbackHero?.bevelThickness ?? 0.045,
      bevelSize: sampleText?.bevelSize ?? fallbackHero?.bevelSize ?? 0.03,
      bevelSegments: Math.min(3, sampleText?.bevelSegments ?? 3),
      bevelProfile: sampleText?.bevelProfile ?? fallbackHero?.bevelProfile ?? 'round',
      curveArc: sampleText?.curveArc ?? 0,
      verticalArch: sampleText?.verticalArch ?? 0,
      motion: sampleText?.motion ?? fallbackHero?.motion ?? 'none',
    },
    primary: toRole(sampleText ?? fallbackHero, template.accent),
    accent: toRole(sampleAccent ?? fallbackHero, template.accent),
    plate: toRole(samplePlate ?? fallbackHero, template.secondary),
    env: {
      backdrop: sample.env.backdrop,
      lighting: sample.env.lighting,
      stageStyle: sample.env.stageStyle ?? (sample.env.showFloor ? 'shadow' : 'none'),
      lightAngle: sample.env.lightAngle ?? 0,
      exposure: sample.env.exposure ?? 1.06,
      showFloor: sample.env.showFloor,
    },
  };

  return applyStyleLookToScene(doc, derivedLook, options);
}
