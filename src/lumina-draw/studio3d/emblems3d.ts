import type {
  Learn3DLesson,
  Logo3DPreset,
  MaterialSpec,
  Studio3DConfig,
  Studio3DFontId,
  Studio3DLightingPresetId,
  Studio3DMaterialPresetId,
} from './types3d';

export interface EmblemDef {
  id: string;
  label: string;
  svg: string;
}

export const STUDIO3D_EMBLEMS: EmblemDef[] = [
  {
    id: 'prism',
    label: 'Prism',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <path d="M50 8 L92 84 L8 84 Z M50 30 L72 72 L28 72 Z" fill-rule="evenodd"/>
      <polygon points="50,42 62,64 38,64"/>
    </svg>`,
  },
  {
    id: 'crown',
    label: 'Crown',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <path d="M12 76 L18 28 L38 50 L50 18 L62 50 L82 28 L88 76 Z"/>
      <rect x="14" y="81" width="72" height="9" rx="4"/>
    </svg>`,
  },
  {
    id: 'bolt',
    label: 'Bolt',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <polygon points="58,6 18,54 46,54 38,94 82,44 54,44"/>
    </svg>`,
  },
  {
    id: 'diamond',
    label: 'Diamond',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <path d="M26 14 L74 14 L92 38 L50 90 L8 38 Z M34 24 L22 39 L50 74 L78 39 L66 24 Z" fill-rule="evenodd"/>
      <polygon points="50,31 64,43 50,60 36,43"/>
    </svg>`,
  },
  {
    id: 'shield',
    label: 'Shield',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <path d="M50 8 L86 22 L82 56 C79 74 66 86 50 93 C34 86 21 74 18 56 L14 22 Z M50 22 L28 30 L31 54 C33 66 41 75 50 80 C59 75 67 66 69 54 L72 30 Z" fill-rule="evenodd"/>
      <polygon points="50,32 58,48 50,66 42,48"/>
    </svg>`,
  },
  {
    id: 'hexagon',
    label: 'Hex Core',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <path d="M50 6 L88 28 L88 72 L50 94 L12 72 L12 28 Z M50 22 L74 36 L74 64 L50 78 L26 64 L26 36 Z" fill-rule="evenodd"/>
      <polygon points="50,34 64,42 64,58 50,66 36,58 36,42"/>
    </svg>`,
  },
  {
    id: 'starburst',
    label: 'Nova Star',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <path d="M50 4 L60 38 L96 50 L60 62 L50 96 L40 62 L4 50 L40 38 Z"/>
    </svg>`,
  },
  {
    id: 'orbit',
    label: 'Orbit',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <path d="M50 10 A40 40 0 1 0 50 90 A40 40 0 1 0 50 10 Z M50 24 A26 26 0 1 1 50 76 A26 26 0 1 1 50 24 Z" fill-rule="evenodd"/>
      <circle cx="50" cy="50" r="14"/>
    </svg>`,
  },
  {
    id: 'cube',
    label: 'Iso Cube',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <polygon points="50,8 88,28 50,48 12,28"/>
      <polygon points="10,34 47,53 47,92 10,72"/>
      <polygon points="90,34 90,72 53,92 53,53"/>
    </svg>`,
  },
  {
    id: 'flame',
    label: 'Flame',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <path d="M52 6 C68 24 84 40 82 62 C80 82 66 94 50 94 C32 94 18 81 18 62 C18 46 29 34 36 22 C36 33 41 39 45 41 C43 28 46 16 52 6 Z M50 50 C42 58 38 66 40 74 C42 80 46 83 50 83 C56 83 62 78 62 69 C62 60 56 55 50 50 Z" fill-rule="evenodd"/>
    </svg>`,
  },
  {
    id: 'compass',
    label: 'Compass',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <path d="M50 8 A42 42 0 1 0 50 92 A42 42 0 1 0 50 8 Z M50 18 A32 32 0 1 1 50 82 A32 32 0 1 1 50 18 Z" fill-rule="evenodd"/>
      <polygon points="68,32 56,56 32,68 44,44"/>
    </svg>`,
  },
  {
    id: 'wings',
    label: 'Apex Wing',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <polygon points="6,26 44,46 44,62 18,48"/>
      <polygon points="14,52 44,68 44,82 26,70"/>
      <polygon points="94,26 56,46 56,62 82,48"/>
      <polygon points="86,52 56,68 56,82 74,70"/>
      <polygon points="50,16 58,42 50,86 42,42"/>
    </svg>`,
  },
  {
    id: 'leaf',
    label: 'Botanical',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <path d="M84 14 C46 14 16 38 16 80 L28 84 C32 62 46 46 68 34 C50 50 38 66 35 84 C68 84 86 58 84 14 Z"/>
    </svg>`,
  },
  {
    id: 'voxa',
    label: 'Voxel V',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <polygon points="10,16 32,16 50,62 68,16 90,16 58,88 42,88"/>
      <polygon points="44,16 56,16 50,36"/>
    </svg>`,
  },
];

export interface FontOption {
  id: Studio3DFontId;
  label: string;
  cssFont: string;
  weight: string;
  trackingFactor: number;
}

export const STUDIO3D_FONTS: FontOption[] = [
  {
    id: 'geometric',
    label: 'Geometric Bold',
    cssFont: '"Plus Jakarta Sans", "Outfit", "DM Sans", "Segoe UI", system-ui, sans-serif',
    weight: '800',
    trackingFactor: 0.04,
  },
  {
    id: 'display',
    label: 'Heavy Display',
    cssFont: '"Archivo Black", "Impact", "Arial Black", "Helvetica Neue", sans-serif',
    weight: '900',
    trackingFactor: 0.03,
  },
  {
    id: 'editorial',
    label: 'Luxury Serif',
    cssFont: '"Playfair Display", "Georgia", "Times New Roman", serif',
    weight: '700',
    trackingFactor: 0.05,
  },
  {
    id: 'condensed',
    label: 'Athletic Tall',
    cssFont: '"Oswald", "Barlow Condensed", "Arial Narrow", sans-serif',
    weight: '700',
    trackingFactor: 0.06,
  },
  {
    id: 'rounded',
    label: 'Soft Modern',
    cssFont: '"Outfit", "Nunito", "Trebuchet MS", "Verdana", sans-serif',
    weight: '800',
    trackingFactor: 0.03,
  },
  {
    id: 'tech-mono',
    label: 'Studio Mono',
    cssFont: '"JetBrains Mono", "Consolas", "Courier New", monospace',
    weight: '800',
    trackingFactor: 0.04,
  },
];

export const MATERIAL_PRESETS: Record<Studio3DMaterialPresetId, MaterialSpec> = {
  'brushed-gold': {
    id: 'brushed-gold',
    label: 'Brushed Gold',
    color: '#E6B84C',
    metalness: 0.96,
    roughness: 0.2,
    clearcoat: 0.35,
    clearcoatRoughness: 0.14,
    anisotropy: 0.85,
    iridescence: 0,
    transmission: 0,
    ior: 1.5,
    emissive: '#000000',
    emissiveIntensity: 0,
    swatchGradient: 'linear-gradient(135deg, #FFF3C4 0%, #E6B84C 50%, #9A6B16 100%)',
    learnNote: 'High metalness (0.96) + brushed anisotropy catches elongated studio reflections.',
  },
  'liquid-chrome': {
    id: 'liquid-chrome',
    label: 'Liquid Chrome',
    color: '#EEF2F7',
    metalness: 1.0,
    roughness: 0.06,
    clearcoat: 0.8,
    clearcoatRoughness: 0.04,
    anisotropy: 0.35,
    iridescence: 0.12,
    transmission: 0,
    ior: 1.6,
    emissive: '#000000',
    emissiveIntensity: 0,
    swatchGradient: 'linear-gradient(135deg, #FFFFFF 0%, #CBD5E1 48%, #475569 100%)',
    learnNote: 'Near-zero roughness (0.06) turns the surface into a crisp studio mirror.',
  },
  'obsidian-gloss': {
    id: 'obsidian-gloss',
    label: 'Obsidian Gloss',
    color: '#151923',
    metalness: 0.25,
    roughness: 0.14,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    anisotropy: 0,
    iridescence: 0,
    transmission: 0,
    ior: 1.52,
    emissive: '#000000',
    emissiveIntensity: 0,
    swatchGradient: 'linear-gradient(135deg, #475569 0%, #151923 55%, #07090E 100%)',
    learnNote: 'Dark dielectric base with 100% clearcoat mimics piano lacquer and luxury hardware.',
  },
  'anodized-cobalt': {
    id: 'anodized-cobalt',
    label: 'Anodized Cobalt',
    color: '#2563EB',
    metalness: 0.86,
    roughness: 0.24,
    clearcoat: 0.55,
    clearcoatRoughness: 0.12,
    anisotropy: 0.65,
    iridescence: 0,
    transmission: 0,
    ior: 1.5,
    emissive: '#1D4ED8',
    emissiveIntensity: 0.08,
    swatchGradient: 'linear-gradient(135deg, #93C5FD 0%, #2563EB 52%, #1E3A8A 100%)',
    learnNote: 'Satin metalness + clearcoat creates the signature anodized aluminum sheen.',
  },
  'emerald-glass': {
    id: 'emerald-glass',
    label: 'Crystal Glass',
    color: '#38BDF8',
    metalness: 0.05,
    roughness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    anisotropy: 0,
    iridescence: 0.3,
    transmission: 0.88,
    ior: 1.65,
    emissive: '#0284C7',
    emissiveIntensity: 0.06,
    swatchGradient: 'linear-gradient(135deg, #E0F2FE 0%, #38BDF8 45%, #0369A1 100%)',
    learnNote: 'Optical transmission + high IOR (1.65) refracts studio light through bevel edges.',
  },
  'rose-copper': {
    id: 'rose-copper',
    label: 'Rose Copper',
    color: '#DF8B72',
    metalness: 0.94,
    roughness: 0.22,
    clearcoat: 0.3,
    clearcoatRoughness: 0.15,
    anisotropy: 0.75,
    iridescence: 0,
    transmission: 0,
    ior: 1.5,
    emissive: '#000000',
    emissiveIntensity: 0,
    swatchGradient: 'linear-gradient(135deg, #FED7C3 0%, #DF8B72 50%, #8C3E2A 100%)',
    learnNote: 'Warm copper metallic tint pairs beautifully with dark obsidian or matte ceramic.',
  },
  'matte-ceramic': {
    id: 'matte-ceramic',
    label: 'Matte Ceramic',
    color: '#F1F5F9',
    metalness: 0.02,
    roughness: 0.58,
    clearcoat: 0.18,
    clearcoatRoughness: 0.38,
    anisotropy: 0,
    iridescence: 0,
    transmission: 0,
    ior: 1.48,
    emissive: '#000000',
    emissiveIntensity: 0,
    swatchGradient: 'linear-gradient(135deg, #FFFFFF 0%, #E2E8F0 60%, #94A3B8 100%)',
    learnNote: 'Zero metalness and higher roughness diffuse light evenly like sculpted porcelain.',
  },
  'neon-plasma': {
    id: 'neon-plasma',
    label: 'Neon Glow',
    color: '#38BDF8',
    metalness: 0.2,
    roughness: 0.18,
    clearcoat: 0.9,
    clearcoatRoughness: 0.08,
    anisotropy: 0,
    iridescence: 0.4,
    transmission: 0,
    ior: 1.5,
    emissive: '#0EA5E9',
    emissiveIntensity: 1.35,
    swatchGradient: 'linear-gradient(135deg, #A5F3FC 0%, #0EA5E9 50%, #1D4ED8 100%)',
    learnNote: 'Self-lit emissive glow pops best on side bevels paired with a dark face.',
  },
  'iridescent-pearl': {
    id: 'iridescent-pearl',
    label: 'Iridescent Pearl',
    color: '#E2E8F0',
    metalness: 0.55,
    roughness: 0.14,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    anisotropy: 0.25,
    iridescence: 1.0,
    transmission: 0,
    ior: 1.7,
    emissive: '#000000',
    emissiveIntensity: 0,
    swatchGradient: 'linear-gradient(135deg, #FDE68A 0%, #C4B5FD 48%, #67E8F9 100%)',
    learnNote: 'Thin-film iridescence shifts hue naturally as you orbit the camera.',
  },
  'carbon-slate': {
    id: 'carbon-slate',
    label: 'Satin Titanium',
    color: '#525C6E',
    metalness: 0.84,
    roughness: 0.36,
    clearcoat: 0.2,
    clearcoatRoughness: 0.25,
    anisotropy: 0.7,
    iridescence: 0,
    transmission: 0,
    ior: 1.5,
    emissive: '#000000',
    emissiveIntensity: 0,
    swatchGradient: 'linear-gradient(135deg, #94A3B8 0%, #525C6E 50%, #1E293B 100%)',
    learnNote: 'Mid roughness (0.36) gives an industrial bead-blasted titanium finish.',
  },
  custom: {
    id: 'custom',
    label: 'Custom PBR',
    color: '#3B82F6',
    metalness: 0.7,
    roughness: 0.22,
    clearcoat: 0.4,
    clearcoatRoughness: 0.15,
    anisotropy: 0.2,
    iridescence: 0,
    transmission: 0,
    ior: 1.5,
    emissive: '#000000',
    emissiveIntensity: 0,
    swatchGradient: 'conic-gradient(from 90deg, #3B82F6, #EC4899, #F59E0B, #10B981, #3B82F6)',
    learnNote: 'Dial in your own Metalness, Roughness, Clearcoat, and Glow values.',
  },
};

export interface LightingPresetDef {
  id: Studio3DLightingPresetId;
  label: string;
  description: string;
  keyColor: string;
  keyIntensity: number;
  keyPos: [number, number, number];
  fillSky: string;
  fillGround: string;
  fillIntensity: number;
  rimColor: string;
  rimIntensity: number;
  rimPos: [number, number, number];
  softboxColorA: string;
  softboxColorB: string;
  exposure: number;
}

export const LIGHTING_PRESETS: Record<Studio3DLightingPresetId, LightingPresetDef> = {
  'studio-key': {
    id: 'studio-key',
    label: 'Studio Softbox',
    description: 'Warm key + cool fill + crisp rim separation',
    keyColor: '#FFF4E4',
    keyIntensity: 2.3,
    keyPos: [5.5, 6.5, 6.0],
    fillSky: '#B8D4FF',
    fillGround: '#242938',
    fillIntensity: 0.95,
    rimColor: '#7CC4FA',
    rimIntensity: 1.8,
    rimPos: [-5.5, 4.2, -5.5],
    softboxColorA: '#FFFFFF',
    softboxColorB: '#CFE4FF',
    exposure: 1.12,
  },
  'warm-luxury': {
    id: 'warm-luxury',
    label: 'Golden Atelier',
    description: 'Champagne highlights ideal for gold & obsidian',
    keyColor: '#FFE5B4',
    keyIntensity: 2.5,
    keyPos: [6.0, 5.8, 5.5],
    fillSky: '#FCD9B6',
    fillGround: '#1E1A18',
    fillIntensity: 0.85,
    rimColor: '#F59E0B',
    rimIntensity: 2.0,
    rimPos: [-5.2, 3.8, -5.2],
    softboxColorA: '#FFF3D6',
    softboxColorB: '#FDE68A',
    exposure: 1.15,
  },
  'cool-rim': {
    id: 'cool-rim',
    label: 'Arctic Edge',
    description: 'High-contrast cyan rim light for futuristic tech marks',
    keyColor: '#E8F2FF',
    keyIntensity: 2.1,
    keyPos: [4.5, 6.5, 5.8],
    fillSky: '#93C5FD',
    fillGround: '#111827',
    fillIntensity: 0.85,
    rimColor: '#38BDF8',
    rimIntensity: 2.6,
    rimPos: [-5.8, 4.5, -5.0],
    softboxColorA: '#E0F2FE',
    softboxColorB: '#38BDF8',
    exposure: 1.15,
  },
  'dramatic-noir': {
    id: 'dramatic-noir',
    label: 'Cinema Noir',
    description: 'Sculpted raking light with deep shadows',
    keyColor: '#FFF7ED',
    keyIntensity: 2.8,
    keyPos: [7.2, 4.2, 3.8],
    fillSky: '#475569',
    fillGround: '#090B10',
    fillIntensity: 0.42,
    rimColor: '#E2E8F0',
    rimIntensity: 2.4,
    rimPos: [-6.0, 5.0, -4.5],
    softboxColorA: '#F8FAFC',
    softboxColorB: '#94A3B8',
    exposure: 1.08,
  },
  'daylight-clean': {
    id: 'daylight-clean',
    label: 'Clean Daylight',
    description: 'Even gallery illumination for bright presentation',
    keyColor: '#FFFFFF',
    keyIntensity: 2.15,
    keyPos: [4.5, 7.5, 6.5],
    fillSky: '#EEF4FF',
    fillGround: '#CBD5E1',
    fillIntensity: 1.35,
    rimColor: '#FFFFFF',
    rimIntensity: 1.2,
    rimPos: [-4.5, 5.0, -5.5],
    softboxColorA: '#FFFFFF',
    softboxColorB: '#F1F5F9',
    exposure: 1.16,
  },
};

export const DEFAULT_STUDIO3D_CONFIG: Studio3DConfig = {
  mode: 'logo-text',
  layout: 'emblem-top',
  text: 'LUMINA',
  subtitle: 'DESIGN STUDIO',
  fontId: 'geometric',
  letterSpacing: 0.04,
  emblemId: 'prism',
  customSvg: null,
  backingPlate: 'none',
  depth: 0.42,
  bevelEnabled: true,
  bevelThickness: 0.055,
  bevelSize: 0.036,
  bevelSegments: 5,
  curveArc: 0,
  explodedOffset: 0,
  frontFinish: 'obsidian-gloss',
  sideFinish: 'brushed-gold',
  emblemFinish: 'brushed-gold',
  plateFinish: 'carbon-slate',
  frontColor: MATERIAL_PRESETS['obsidian-gloss'].color,
  sideColor: MATERIAL_PRESETS['brushed-gold'].color,
  emblemColor: MATERIAL_PRESETS['brushed-gold'].color,
  metalness: MATERIAL_PRESETS['obsidian-gloss'].metalness,
  roughness: MATERIAL_PRESETS['obsidian-gloss'].roughness,
  clearcoat: MATERIAL_PRESETS['obsidian-gloss'].clearcoat,
  emissiveIntensity: 0,
  lightingPreset: 'warm-luxury',
  backdrop: 'obsidian',
  showFloor: true,
  showWireframe: false,
  showLightRig: false,
  autoTurntable: false,
};

export const LOGO_3D_PRESETS: Logo3DPreset[] = [
  {
    id: 'atelier-gold',
    name: 'Obsidian & Gold',
    tagline: 'Lacquer face with brushed gold bevels',
    accentHex: '#E6B84C',
    patch: {
      mode: 'logo-text',
      layout: 'emblem-top',
      emblemId: 'prism',
      fontId: 'geometric',
      backingPlate: 'none',
      depth: 0.42,
      bevelEnabled: true,
      bevelThickness: 0.055,
      bevelSize: 0.036,
      bevelSegments: 5,
      frontFinish: 'obsidian-gloss',
      sideFinish: 'brushed-gold',
      emblemFinish: 'brushed-gold',
      frontColor: '#151923',
      sideColor: '#E6B84C',
      emblemColor: '#E6B84C',
      metalness: 0.25,
      roughness: 0.14,
      clearcoat: 1.0,
      emissiveIntensity: 0,
      lightingPreset: 'warm-luxury',
      backdrop: 'obsidian',
    },
  },
  {
    id: 'voxa-chrome',
    name: 'Liquid Chrome',
    tagline: 'Mirror metallic emblem & bold display',
    accentHex: '#CBD5E1',
    patch: {
      mode: 'logo-text',
      layout: 'emblem-left',
      emblemId: 'voxa',
      fontId: 'display',
      backingPlate: 'none',
      depth: 0.48,
      bevelEnabled: true,
      bevelThickness: 0.07,
      bevelSize: 0.045,
      bevelSegments: 6,
      frontFinish: 'liquid-chrome',
      sideFinish: 'anodized-cobalt',
      emblemFinish: 'liquid-chrome',
      frontColor: '#EEF2F7',
      sideColor: '#2563EB',
      emblemColor: '#EEF2F7',
      metalness: 1.0,
      roughness: 0.06,
      clearcoat: 0.8,
      emissiveIntensity: 0,
      lightingPreset: 'cool-rim',
      backdrop: 'midnight',
    },
  },
  {
    id: 'cobalt-badge',
    name: 'Cobalt Emblem',
    tagline: 'Shield crest mounted on a titanium hex coin',
    accentHex: '#3B82F6',
    patch: {
      mode: 'logo-text',
      layout: 'emblem-top',
      emblemId: 'shield',
      fontId: 'condensed',
      backingPlate: 'hex-badge',
      depth: 0.36,
      bevelEnabled: true,
      bevelThickness: 0.05,
      bevelSize: 0.032,
      bevelSegments: 4,
      frontFinish: 'anodized-cobalt',
      sideFinish: 'liquid-chrome',
      emblemFinish: 'liquid-chrome',
      plateFinish: 'obsidian-gloss',
      frontColor: '#2563EB',
      sideColor: '#EEF2F7',
      emblemColor: '#EEF2F7',
      metalness: 0.86,
      roughness: 0.24,
      clearcoat: 0.55,
      emissiveIntensity: 0.08,
      lightingPreset: 'studio-key',
      backdrop: 'slate',
    },
  },
  {
    id: 'neon-forge',
    name: 'Neon Forge',
    tagline: 'Obsidian front with glowing edge trim',
    accentHex: '#38BDF8',
    patch: {
      mode: 'logo-text',
      layout: 'emblem-top',
      emblemId: 'bolt',
      fontId: 'tech-mono',
      backingPlate: 'rounded-square',
      depth: 0.44,
      bevelEnabled: true,
      bevelThickness: 0.045,
      bevelSize: 0.03,
      bevelSegments: 3,
      frontFinish: 'obsidian-gloss',
      sideFinish: 'neon-plasma',
      emblemFinish: 'neon-plasma',
      plateFinish: 'carbon-slate',
      frontColor: '#111622',
      sideColor: '#38BDF8',
      emblemColor: '#38BDF8',
      metalness: 0.3,
      roughness: 0.16,
      clearcoat: 1.0,
      emissiveIntensity: 0.05,
      lightingPreset: 'dramatic-noir',
      backdrop: 'obsidian',
    },
  },
  {
    id: 'editorial-copper',
    name: 'Rose Atelier',
    tagline: 'Sculpted serif in warm rose copper & pearl',
    accentHex: '#DF8B72',
    patch: {
      mode: 'logo-text',
      layout: 'emblem-top',
      emblemId: 'crown',
      fontId: 'editorial',
      backingPlate: 'none',
      depth: 0.34,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.028,
      bevelSegments: 5,
      frontFinish: 'rose-copper',
      sideFinish: 'brushed-gold',
      emblemFinish: 'iridescent-pearl',
      frontColor: '#DF8B72',
      sideColor: '#E6B84C',
      emblemColor: '#E2E8F0',
      metalness: 0.94,
      roughness: 0.22,
      clearcoat: 0.3,
      emissiveIntensity: 0,
      lightingPreset: 'warm-luxury',
      backdrop: 'obsidian',
    },
  },
  {
    id: 'ceramic-gallery',
    name: 'Gallery Ceramic',
    tagline: 'Clean porcelain typography on a bright studio stage',
    accentHex: '#64748B',
    patch: {
      mode: 'logo-text',
      layout: 'emblem-left',
      emblemId: 'cube',
      fontId: 'rounded',
      backingPlate: 'pill-bar',
      depth: 0.38,
      bevelEnabled: true,
      bevelThickness: 0.06,
      bevelSize: 0.04,
      bevelSegments: 6,
      frontFinish: 'matte-ceramic',
      sideFinish: 'anodized-cobalt',
      emblemFinish: 'anodized-cobalt',
      plateFinish: 'matte-ceramic',
      frontColor: '#F1F5F9',
      sideColor: '#2563EB',
      emblemColor: '#2563EB',
      metalness: 0.02,
      roughness: 0.58,
      clearcoat: 0.18,
      emissiveIntensity: 0,
      lightingPreset: 'daylight-clean',
      backdrop: 'studio-light',
    },
  },
];

export const LEARN_3D_LESSONS: Learn3DLesson[] = [
  {
    id: 'extrusion-depth',
    number: '01',
    title: 'Extrusion & 3D Depth',
    concept: '2D Vector → 3D Solid',
    explanation:
      'Every 3D logo starts as flat 2D outlines (outer curves + inner holes like the center of O or A). Extrusion sweeps those outlines forward along the Z-axis to create solid thickness.',
    proTip: 'Try subtle depth (0.25–0.45) for refined brand marks, or bold depth (0.7+) for game titles.',
    targetTab: 'shape',
    cameraPreset: 'bevel',
    demoPatch: {
      depth: 0.72,
      showWireframe: true,
      explodedOffset: 0,
      showLightRig: false,
    },
  },
  {
    id: 'bevels-chamfer-fillet',
    number: '02',
    title: 'Bevels: Chamfer vs. Fillet',
    concept: 'How Edges Catch Specular Light',
    explanation:
      'Real-world objects never have razor-sharp 90° edges. Adding a bevel tilts the rim so studio lights bounce a crisp bright line around every letter. 1 segment makes a crisp 45° chamfer; 5–7 segments curve into a smooth luxury fillet.',
    proTip: 'Assigning a brighter metallic material to the Side/Bevel slot creates instant two-tone polish.',
    targetTab: 'shape',
    cameraPreset: 'bevel',
    demoPatch: {
      bevelEnabled: true,
      bevelThickness: 0.09,
      bevelSize: 0.06,
      bevelSegments: 6,
      frontFinish: 'obsidian-gloss',
      sideFinish: 'brushed-gold',
      frontColor: '#151923',
      sideColor: '#E6B84C',
      showWireframe: false,
      explodedOffset: 0,
    },
  },
  {
    id: 'pbr-metal-roughness',
    number: '03',
    title: 'PBR Metalness & Roughness',
    concept: 'Physically-Based Surfaces',
    explanation:
      'PBR materials react naturally to light using two core sliders: Metalness (0 = plastic/ceramic, 1 = real metal like chrome or gold) and Roughness (0 = mirror reflection, 0.6+ = soft matte scatter). Clearcoat adds a glossy lacquer layer on top.',
    proTip: 'Keep Roughness between 0.14 and 0.28 for realistic brushed metal — 0.0 looks like liquid chrome.',
    targetTab: 'materials',
    cameraPreset: 'hero',
    demoPatch: {
      frontFinish: 'liquid-chrome',
      sideFinish: 'rose-copper',
      frontColor: '#EEF2F7',
      sideColor: '#DF8B72',
      metalness: 1.0,
      roughness: 0.08,
      clearcoat: 0.85,
      showWireframe: false,
      explodedOffset: 0,
    },
  },
  {
    id: 'three-point-lighting',
    number: '04',
    title: '3-Point Studio Lighting',
    concept: 'Key, Fill & Rim Lights',
    explanation:
      'Professional 3D renders use three coordinated lights: a warm Key light for form and shadows, a cool Hemisphere Fill to soften dark sides, and a Rim backlight behind the logo to carve a glowing silhouette edge.',
    proTip: 'We turned on the 3D Light Rig markers so you can orbit around and see where each studio light sits.',
    targetTab: 'lighting',
    cameraPreset: 'top-iso',
    demoPatch: {
      showLightRig: true,
      lightingPreset: 'cool-rim',
      backdrop: 'obsidian',
      showWireframe: false,
      explodedOffset: 0,
    },
  },
  {
    id: 'layer-anatomy',
    number: '05',
    title: 'Multi-Layer Logo Anatomy',
    concept: 'Depth Hierarchy & Exploded View',
    explanation:
      'Great 3D logos stack distinct parts at different Z-depths: a solid Backing Plate, raised Emblem Crest, primary 3D Wordmark, and refined Subtitle. Separating layers creates real cast shadows and visual hierarchy.',
    proTip: 'Drag the Exploded slider in Shape to separate and inspect every component in 3D space.',
    targetTab: 'shape',
    cameraPreset: 'bevel',
    demoPatch: {
      mode: 'logo-text',
      backingPlate: 'hex-badge',
      explodedOffset: 0.72,
      showLightRig: false,
      showWireframe: false,
    },
  },
  {
    id: 'canvas-to-3d',
    number: '06',
    title: 'Sketch 2D → Extrude 3D',
    concept: 'Turning Drawings into 3D Models',
    explanation:
      'Draw any shape, badge, or calligraphy signature on your 2D Lumina Draw canvas, then click "Extrude Canvas" in Design. Lumina converts your strokes into true 3D geometry that you can light, rotate, place back as PNG, or export as a .GLB 3D file.',
    proTip: 'You can also upload any custom .SVG logo file and apply brushed gold, glass, or neon bevels instantly.',
    targetTab: 'design',
    cameraPreset: 'hero',
    demoPatch: {
      explodedOffset: 0,
      showWireframe: false,
      showLightRig: false,
      autoTurntable: true,
    },
  },
];
