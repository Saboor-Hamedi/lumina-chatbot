import { FINISH_PRESETS } from './emblems3d';
import type {
  BevelProfileId,
  MaterialFinishId,
  Scene3DDocument,
  Scene3DTemplate,
  SceneBackdropMode,
  SceneLightingMode,
  SceneObject3D,
} from './sceneTypes';

export type StyleLookCategory = 'All' | 'Metal' | 'Neon' | 'Glass' | 'Studio' | 'Gradient';

export const STYLE_LOOK_CATEGORIES: StyleLookCategory[] = [
  'All',
  'Metal',
  'Gradient',
  'Neon',
  'Glass',
  'Studio',
];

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

export interface StyleLookTemplate {
  id: string;
  name: string;
  category: Exclude<StyleLookCategory, 'All'>;
  subtitle: string;
  /** Preview gradient / swatch colors for the style card */
  previewBg: string;
  previewOrb: string;
  previewRing: string;
  /** Primary hero material (main 3D text, or primary logo when single-object) */
  primary: RoleMaterialStyle;
  /** Coordinated accent material (icons, SVGs, emblems, secondary shapes, blobs) */
  accent: RoleMaterialStyle;
  /** Backing plate / pedestal / photo frame material */
  plate: RoleMaterialStyle;
  /** Matching studio environment vibe */
  env: {
    backdrop: SceneBackdropMode;
    lighting: SceneLightingMode;
    exposure: number;
    showFloor: boolean;
  };
}

export const STYLE_LOOK_TEMPLATES: StyleLookTemplate[] = [
  {
    id: 'obsidian-gold',
    name: 'Obsidian Gold',
    category: 'Metal',
    subtitle: 'Brushed 24K gold front with dark obsidian plates and warm rim light',
    previewBg: 'linear-gradient(135deg, #0E1118 0%, #1C2130 100%)',
    previewOrb: 'linear-gradient(135deg, #FDE68A 0%, #D97706 60%, #78350F 100%)',
    previewRing: '#F59E0B',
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
      bevelProfile: 'round',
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
    env: { backdrop: 'dark', lighting: 'warm', exposure: 1.08, showFloor: true },
  },
  {
    id: 'liquid-chrome',
    name: 'Liquid Chrome',
    category: 'Metal',
    subtitle: 'Mirror-polished chrome highlights with titanium edges on dark studio',
    previewBg: 'linear-gradient(135deg, #0D1017 0%, #1F2937 100%)',
    previewOrb: 'linear-gradient(135deg, #FFFFFF 0%, #CBD5E1 45%, #475569 100%)',
    previewRing: '#E2E8F0',
    primary: {
      color: '#F1F5F9',
      sideColor: '#64748B',
      finish: 'chrome',
      brushed: false,
      bevelProfile: 'round',
      lightOn: false,
    },
    accent: {
      color: '#38BDF8',
      gradientColor: '#818CF8',
      gradientAngle: 45,
      sideColor: '#E2E8F0',
      finish: 'chrome',
      bevelProfile: 'round',
      lightOn: false,
    },
    plate: {
      color: '#161B26',
      sideColor: '#CBD5E1',
      sideFinish: 'chrome',
      finish: 'gloss',
      bevelProfile: 'chamfer',
      lightOn: false,
    },
    env: { backdrop: 'dark', lighting: 'dramatic', exposure: 1.12, showFloor: true },
  },
  {
    id: 'cyber-neon',
    name: 'Cyber Neon',
    category: 'Neon',
    subtitle: 'Electric cyan-to-violet glow with vivid neon edge rim and dark stage',
    previewBg: 'linear-gradient(135deg, #090C16 0%, #1E1B4B 100%)',
    previewOrb: 'linear-gradient(135deg, #22D3EE 0%, #6366F1 55%, #EC4899 100%)',
    previewRing: '#22D3EE',
    primary: {
      color: '#22D3EE',
      gradientColor: '#8B5CF6',
      gradientAngle: 25,
      sideColor: '#EC4899',
      finish: 'neon',
      emissiveIntensity: 0.72,
      bevelProfile: 'sharp',
      lightOn: true,
      lightIntensity: 2.6,
    },
    accent: {
      color: '#F472B6',
      gradientColor: '#A855F7',
      gradientAngle: 45,
      sideColor: '#22D3EE',
      finish: 'neon',
      emissiveIntensity: 0.82,
      bevelProfile: 'round',
      lightOn: true,
      lightIntensity: 2.8,
    },
    plate: {
      color: '#0F172A',
      sideColor: '#22D3EE',
      sideFinish: 'neon',
      finish: 'matte',
      bevelProfile: 'chamfer',
      lightOn: false,
    },
    env: { backdrop: 'dark', lighting: 'cool', exposure: 1.06, showFloor: true },
  },
  {
    id: 'hologram-prism',
    name: 'Hologram Prism',
    category: 'Glass',
    subtitle: 'Iridescent pearl-prism chrome with shifting cyan & pink reflections',
    previewBg: 'linear-gradient(135deg, #0F172A 0%, #312E81 100%)',
    previewOrb: 'linear-gradient(135deg, #67E8F9 0%, #C084FC 50%, #F9A8D4 100%)',
    previewRing: '#C084FC',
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
    env: { backdrop: 'dark', lighting: 'cool', exposure: 1.12, showFloor: true },
  },
  {
    id: 'cobalt-saas',
    name: 'Cobalt SaaS',
    category: 'Gradient',
    subtitle: 'Clean electric blue-to-sky gloss built for crisp product heroes',
    previewBg: 'linear-gradient(135deg, #EFF6FF 0%, #DBEAFE 100%)',
    previewOrb: 'linear-gradient(135deg, #38BDF8 0%, #2563EB 60%, #1D4ED8 100%)',
    previewRing: '#2563EB',
    primary: {
      color: '#2563EB',
      gradientColor: '#38BDF8',
      gradientAngle: 35,
      sideColor: '#1E3A8A',
      finish: 'gloss',
      bevelProfile: 'round',
      lightOn: false,
    },
    accent: {
      color: '#0EA5E9',
      gradientColor: '#6366F1',
      gradientAngle: 45,
      sideColor: '#0F172A',
      finish: 'gloss',
      bevelProfile: 'round',
      lightOn: false,
    },
    plate: {
      color: '#F8FAFC',
      sideColor: '#CBD5E1',
      finish: 'ceramic',
      bevelProfile: 'round',
      lightOn: false,
    },
    env: { backdrop: 'light', lighting: 'studio', exposure: 1.06, showFloor: true },
  },
  {
    id: 'sunset-ember',
    name: 'Sunset Ember',
    category: 'Gradient',
    subtitle: 'Warm coral-to-amber glossy gradient bathed in golden sunset light',
    previewBg: 'linear-gradient(135deg, #1E1320 0%, #3B1D2E 100%)',
    previewOrb: 'linear-gradient(135deg, #FDE047 0%, #FB7185 55%, #E11D48 100%)',
    previewRing: '#FB7185',
    primary: {
      color: '#F97316',
      gradientColor: '#EC4899',
      gradientAngle: 30,
      sideColor: '#7C2D12',
      finish: 'gloss',
      bevelProfile: 'round',
      lightOn: false,
    },
    accent: {
      color: '#FACC15',
      gradientColor: '#F43F5E',
      gradientAngle: 50,
      sideColor: '#9F1239',
      finish: 'gloss',
      bevelProfile: 'round',
      lightOn: false,
    },
    plate: {
      color: '#1F1624',
      sideColor: '#FB923C',
      finish: 'pearl',
      bevelProfile: 'chamfer',
      lightOn: false,
    },
    env: { backdrop: 'dark', lighting: 'sunset', exposure: 1.1, showFloor: true },
  },
  {
    id: 'frosted-ice',
    name: 'Frosted Ice',
    category: 'Glass',
    subtitle: 'Frosted sapphire glass with crisp icy bevels on airy studio light',
    previewBg: 'linear-gradient(135deg, #F0F9FF 0%, #E0F2FE 100%)',
    previewOrb: 'linear-gradient(135deg, #FFFFFF 0%, #BAE6FD 55%, #38BDF8 100%)',
    previewRing: '#38BDF8',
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
    env: { backdrop: 'light', lighting: 'cool', exposure: 1.1, showFloor: true },
  },
  {
    id: 'emerald-luxe',
    name: 'Emerald Luxe',
    category: 'Metal',
    subtitle: 'Deep emerald gloss paired with champagne gold beveled edges',
    previewBg: 'linear-gradient(135deg, #071A14 0%, #0D2E23 100%)',
    previewOrb: 'linear-gradient(135deg, #34D399 0%, #059669 60%, #064E3B 100%)',
    previewRing: '#10B981',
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
      color: '#0B1F18',
      sideColor: '#EAB308',
      sideFinish: 'gold',
      finish: 'metal',
      bevelProfile: 'chamfer',
      lightOn: false,
    },
    env: { backdrop: 'dark', lighting: 'warm', exposure: 1.08, showFloor: true },
  },
  {
    id: 'clay-pastel',
    name: 'Clay Pastel',
    category: 'Studio',
    subtitle: 'Soft tactile lavender & coral matte clay in bright studio daylight',
    previewBg: 'linear-gradient(135deg, #FAF5FF 0%, #FDF2F8 100%)',
    previewOrb: 'linear-gradient(135deg, #C4B5FD 0%, #A78BFA 55%, #F9A8D4 100%)',
    previewRing: '#A78BFA',
    primary: {
      color: '#8B5CF6',
      gradientColor: '#EC4899',
      gradientAngle: 35,
      sideColor: '#DDD6FE',
      finish: 'matte',
      bevelProfile: 'round',
      lightOn: false,
    },
    accent: {
      color: '#FB7185',
      sideColor: '#FECDD3',
      finish: 'matte',
      bevelProfile: 'round',
      lightOn: false,
    },
    plate: {
      color: '#F5F3FF',
      sideColor: '#E9D5FF',
      finish: 'matte',
      bevelProfile: 'round',
      lightOn: false,
    },
    env: { backdrop: 'light', lighting: 'studio', exposure: 1.08, showFloor: true },
  },
  {
    id: 'copper-forge',
    name: 'Copper Forge',
    category: 'Metal',
    subtitle: 'Brushed rose-copper metal with charcoal iron edges and warm highlights',
    previewBg: 'linear-gradient(135deg, #181210 0%, #2C1E1A 100%)',
    previewOrb: 'linear-gradient(135deg, #FDBA74 0%, #D97757 55%, #7C2D12 100%)',
    previewRing: '#EA580C',
    primary: {
      color: '#E08E6D',
      gradientColor: '#B45309',
      gradientAngle: 45,
      sideColor: '#27272A',
      finish: 'copper',
      brushed: true,
      bevelProfile: 'chamfer',
      lightOn: false,
    },
    accent: {
      color: '#FDBA74',
      sideColor: '#431407',
      finish: 'copper',
      brushed: false,
      bevelProfile: 'round',
      lightOn: false,
    },
    plate: {
      color: '#18181B',
      sideColor: '#D97757',
      sideFinish: 'copper',
      finish: 'matte',
      bevelProfile: 'chamfer',
      lightOn: false,
    },
    env: { backdrop: 'dark', lighting: 'warm', exposure: 1.1, showFloor: true },
  },
  {
    id: 'carbon-lime',
    name: 'Carbon Lime',
    category: 'Neon',
    subtitle: 'Stealth matte carbon paired with electric acid-lime neon punch',
    previewBg: 'linear-gradient(135deg, #0B0F0C 0%, #17201A 100%)',
    previewOrb: 'linear-gradient(135deg, #D9F99D 0%, #84CC16 55%, #16A34A 100%)',
    previewRing: '#84CC16',
    primary: {
      color: '#A3E635',
      gradientColor: '#22C55E',
      gradientAngle: 35,
      sideColor: '#14532D',
      finish: 'neon',
      emissiveIntensity: 0.65,
      bevelProfile: 'sharp',
      lightOn: true,
      lightIntensity: 2.2,
    },
    accent: {
      color: '#BEF264',
      sideColor: '#1E293B',
      finish: 'gloss',
      bevelProfile: 'chamfer',
      lightOn: false,
    },
    plate: {
      color: '#111318',
      sideColor: '#84CC16',
      finish: 'matte',
      bevelProfile: 'chamfer',
      lightOn: false,
    },
    env: { backdrop: 'dark', lighting: 'dramatic', exposure: 1.06, showFloor: true },
  },
  {
    id: 'arctic-glass',
    name: 'Arctic Glass',
    category: 'Glass',
    subtitle: 'Crystal clear glass sculpture with sleek silver rims on bright white',
    previewBg: 'linear-gradient(135deg, #F8FAFC 0%, #E2E8F0 100%)',
    previewOrb: 'linear-gradient(135deg, #FFFFFF 0%, #E2E8F0 55%, #94A3B8 100%)',
    previewRing: '#94A3B8',
    primary: {
      color: '#F1F5F9',
      sideColor: '#94A3B8',
      sideFinish: 'chrome',
      finish: 'glass',
      bevelProfile: 'round',
      lightOn: false,
    },
    accent: {
      color: '#60A5FA',
      sideColor: '#E2E8F0',
      finish: 'glass',
      bevelProfile: 'round',
      lightOn: false,
    },
    plate: {
      color: '#FFFFFF',
      sideColor: '#CBD5E1',
      finish: 'frosted',
      bevelProfile: 'round',
      lightOn: false,
    },
    env: { backdrop: 'light', lighting: 'studio', exposure: 1.12, showFloor: true },
  },
  {
    id: 'rose-velvet',
    name: 'Rose Velvet',
    category: 'Gradient',
    subtitle: 'Satin rose-gold gradient with deep plum bevels and soft sunset glow',
    previewBg: 'linear-gradient(135deg, #1E131D 0%, #381B30 100%)',
    previewOrb: 'linear-gradient(135deg, #FBCFE8 0%, #F472B6 55%, #BE185D 100%)',
    previewRing: '#F472B6',
    primary: {
      color: '#F472B6',
      gradientColor: '#FDA4AF',
      gradientAngle: 40,
      sideColor: '#500724',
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
    env: { backdrop: 'dark', lighting: 'sunset', exposure: 1.08, showFloor: true },
  },
  {
    id: 'midnight-indigo',
    name: 'Midnight Indigo',
    category: 'Neon',
    subtitle: 'Anodized deep indigo metal with glowing electric-blue accents',
    previewBg: 'linear-gradient(135deg, #090D1D 0%, #172554 100%)',
    previewOrb: 'linear-gradient(135deg, #60A5FA 0%, #4F46E5 55%, #1E1B4B 100%)',
    previewRing: '#6366F1',
    primary: {
      color: '#6366F1',
      gradientColor: '#3B82F6',
      gradientAngle: 45,
      sideColor: '#1E1B4B',
      finish: 'metal',
      bevelProfile: 'chamfer',
      lightOn: false,
    },
    accent: {
      color: '#38BDF8',
      gradientColor: '#818CF8',
      gradientAngle: 30,
      sideColor: '#1D4ED8',
      finish: 'neon',
      emissiveIntensity: 0.68,
      bevelProfile: 'round',
      lightOn: true,
      lightIntensity: 2.2,
    },
    plate: {
      color: '#0F172A',
      sideColor: '#6366F1',
      finish: 'metal',
      bevelProfile: 'chamfer',
      lightOn: false,
    },
    env: { backdrop: 'dark', lighting: 'cool', exposure: 1.08, showFloor: true },
  },
  {
    id: 'minimal-ceramic',
    name: 'Minimal Ceramic',
    category: 'Studio',
    subtitle: 'Ultra-clean alabaster ceramic with architectural charcoal contrast',
    previewBg: 'linear-gradient(135deg, #F8FAFC 0%, #E2E8F0 100%)',
    previewOrb: 'linear-gradient(135deg, #FFFFFF 0%, #F1F5F9 60%, #CBD5E1 100%)',
    previewRing: '#64748B',
    primary: {
      color: '#1E293B',
      sideColor: '#64748B',
      finish: 'ceramic',
      bevelProfile: 'chamfer',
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
    env: { backdrop: 'light', lighting: 'studio', exposure: 1.04, showFloor: true },
  },
  {
    id: 'solar-amber',
    name: 'Solar Amber',
    category: 'Gradient',
    subtitle: 'Molten gold-to-tangerine metallic sheen with luminous energy',
    previewBg: 'linear-gradient(135deg, #1A120B 0%, #3A2210 100%)',
    previewOrb: 'linear-gradient(135deg, #FEF08A 0%, #F59E0B 50%, #EA580C 100%)',
    previewRing: '#F59E0B',
    primary: {
      color: '#F59E0B',
      gradientColor: '#EA580C',
      gradientAngle: 35,
      sideColor: '#7C2D12',
      finish: 'gloss',
      metalness: 0.55,
      roughness: 0.16,
      bevelProfile: 'round',
      lightOn: false,
    },
    accent: {
      color: '#FDE047',
      gradientColor: '#FB923C',
      gradientAngle: 45,
      sideColor: '#9A3412',
      finish: 'neon',
      emissiveIntensity: 0.45,
      bevelProfile: 'round',
      lightOn: true,
      lightIntensity: 1.8,
    },
    plate: {
      color: '#1C1917',
      sideColor: '#F59E0B',
      finish: 'metal',
      bevelProfile: 'chamfer',
      lightOn: false,
    },
    env: { backdrop: 'dark', lighting: 'warm', exposure: 1.1, showFloor: true },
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
 * Applies a StyleLookTemplate onto the user's existing 3D design WITHOUT changing any
 * text, icon, SVG, photo, shape, position, rotation, scale, depth, curve, or motion!
 */
export function applyStyleLookToScene(
  doc: Scene3DDocument,
  look: StyleLookTemplate,
  options?: {
    scope?: 'all' | 'selected';
    selectedIds?: string[];
    includeStage?: boolean;
  }
): Scene3DDocument {
  const scope = options?.scope ?? 'all';
  const includeStage = options?.includeStage ?? true;
  const selectedSet = new Set(options?.selectedIds ?? []);

  const targets =
    scope === 'selected' && selectedSet.size > 0
      ? doc.objects.filter((o) => selectedSet.has(o.id))
      : doc.objects;

  const hasTextHero = targets.some((o) => o.kind === 'text');

  const nextObjects = doc.objects.map((obj) => {
    if (scope === 'selected' && selectedSet.size > 0 && !selectedSet.has(obj.id)) {
      return obj;
    }

    // Photo & Device mockups: preserve the user's photo untouched — only style frame/chassis!
    if (obj.kind === 'photo') {
      const framePreset = FINISH_PRESETS[look.plate.finish] ?? FINISH_PRESETS.ceramic;
      return {
        ...obj,
        color: look.plate.color,
        sideColor: look.plate.sideColor ?? look.primary.color,
        finish: look.plate.finish,
        metalness: look.plate.metalness ?? framePreset.metalness,
        roughness: look.plate.roughness ?? framePreset.roughness,
        clearcoat: look.plate.clearcoat ?? framePreset.clearcoat,
        brushed: look.plate.brushed ?? Boolean(framePreset.brushed),
      };
    }

    // Backing plates & pedestals get the coordinated framing plate material
    if (isBackingOrStageObject(obj)) {
      return {
        ...obj,
        ...buildMaterialPatch(look.plate),
      };
    }

    // Main 3D text gets the primary hero signature material
    if (obj.kind === 'text') {
      return {
        ...obj,
        ...buildMaterialPatch(look.primary),
      };
    }

    // Icons, SVGs, blobs, and shapes: use accent when paired with text, or primary if standalone hero
    const role = hasTextHero ? look.accent : look.primary;
    return {
      ...obj,
      ...buildMaterialPatch(role),
    };
  });

  // Preserve transparent stage backdrop if the user is actively designing with No Background
  const nextEnv = includeStage
    ? {
        ...doc.env,
        backdrop: doc.env.backdrop === 'transparent' ? 'transparent' : look.env.backdrop,
        lighting: look.env.lighting,
        exposure: look.env.exposure,
        showFloor: doc.env.backdrop === 'transparent' ? false : look.env.showFloor,
      }
    : doc.env;

  return {
    ...doc,
    objects: nextObjects,
    env: nextEnv,
  };
}

/**
 * Extracts the visual look & vibe (colors, gradients, finishes, bevels, lighting, backdrop)
 * from ANY existing Scene3DTemplate and applies it onto the user's current design
 * without changing a single word, icon, shape, or position!
 */
export function applySceneTemplateLookToScene(
  doc: Scene3DDocument,
  template: Scene3DTemplate,
  options?: {
    scope?: 'all' | 'selected';
    selectedIds?: string[];
    includeStage?: boolean;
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
    subtitle: template.subtitle,
    previewBg: template.secondary,
    previewOrb: template.accent,
    previewRing: template.accent,
    primary: toRole(sampleText ?? fallbackHero, template.accent),
    accent: toRole(sampleAccent ?? fallbackHero, template.accent),
    plate: toRole(samplePlate ?? fallbackHero, template.secondary),
    env: {
      backdrop: sample.env.backdrop,
      lighting: sample.env.lighting,
      exposure: sample.env.exposure ?? 1.06,
      showFloor: sample.env.showFloor,
    },
  };

  return applyStyleLookToScene(doc, derivedLook, options);
}
