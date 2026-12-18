import type { MaterialFinishId, Studio3DFontId } from './sceneTypes';

export interface EmblemDef {
  id: string;
  label: string;
  svg: string;
}

export const STUDIO3D_EMBLEMS: EmblemDef[] = [
  {
    id: 'prism',
    label: 'Prism',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><path d="M50 8 L92 84 L8 84 Z M50 30 L72 72 L28 72 Z" fill-rule="evenodd"/><polygon points="50,42 62,64 38,64"/></svg>`,
  },
  {
    id: 'voxa',
    label: 'Voxel V',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><polygon points="10,16 32,16 50,62 68,16 90,16 58,88 42,88"/><polygon points="44,16 56,16 50,36"/></svg>`,
  },
  {
    id: 'crown',
    label: 'Crown',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><path d="M12 76 L18 28 L38 50 L50 18 L62 50 L82 28 L88 76 Z"/><rect x="14" y="81" width="72" height="9" rx="4"/></svg>`,
  },
  {
    id: 'bolt',
    label: 'Bolt',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><polygon points="58,6 18,54 46,54 38,94 82,44 54,44"/></svg>`,
  },
  {
    id: 'diamond',
    label: 'Diamond',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><path d="M26 14 L74 14 L92 38 L50 90 L8 38 Z M34 24 L22 39 L50 74 L78 39 L66 24 Z" fill-rule="evenodd"/><polygon points="50,31 64,43 50,60 36,43"/></svg>`,
  },
  {
    id: 'shield',
    label: 'Shield',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><path d="M50 8 L86 22 L82 56 C79 74 66 86 50 93 C34 86 21 74 18 56 L14 22 Z M50 22 L28 30 L31 54 C33 66 41 75 50 80 C59 75 67 66 69 54 L72 30 Z" fill-rule="evenodd"/><polygon points="50,32 58,48 50,66 42,48"/></svg>`,
  },
  {
    id: 'hexagon',
    label: 'Hex Core',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><path d="M50 6 L88 28 L88 72 L50 94 L12 72 L12 28 Z M50 22 L74 36 L74 64 L50 78 L26 64 L26 36 Z" fill-rule="evenodd"/><polygon points="50,34 64,42 64,58 50,66 36,58 36,42"/></svg>`,
  },
  {
    id: 'starburst',
    label: 'Nova Star',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><path d="M50 4 L60 38 L96 50 L60 62 L50 96 L40 62 L4 50 L40 38 Z"/></svg>`,
  },
  {
    id: 'orbit',
    label: 'Orbit',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><path d="M50 10 A40 40 0 1 0 50 90 A40 40 0 1 0 50 10 Z M50 24 A26 26 0 1 1 50 76 A26 26 0 1 1 50 24 Z" fill-rule="evenodd"/><circle cx="50" cy="50" r="14"/></svg>`,
  },
  {
    id: 'cube',
    label: 'Iso Cube',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><polygon points="50,8 88,28 50,48 12,28"/><polygon points="10,34 47,53 47,92 10,72"/><polygon points="90,34 90,72 53,92 53,53"/></svg>`,
  },
  {
    id: 'flame',
    label: 'Flame',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><path d="M52 6 C68 24 84 40 82 62 C80 82 66 94 50 94 C32 94 18 81 18 62 C18 46 29 34 36 22 C36 33 41 39 45 41 C43 28 46 16 52 6 Z M50 50 C42 58 38 66 40 74 C42 80 46 83 50 83 C56 83 62 78 62 69 C62 60 56 55 50 50 Z" fill-rule="evenodd"/></svg>`,
  },
  {
    id: 'wings',
    label: 'Wings',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><polygon points="6,26 44,46 44,62 18,48"/><polygon points="14,52 44,68 44,82 26,70"/><polygon points="94,26 56,46 56,62 82,48"/><polygon points="86,52 56,68 56,82 74,70"/><polygon points="50,16 58,42 50,86 42,42"/></svg>`,
  },
  {
    id: 'leaf',
    label: 'Leaf',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><path d="M84 14 C50 14 20 34 16 74 C16 80 20 84 26 84 C66 80 86 50 84 14 Z M32 68 C42 54 56 42 70 32 L72 36 C58 46 46 58 36 72 Z" fill-rule="evenodd"/></svg>`,
  },
  {
    id: 'rocket',
    label: 'Rocket',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><path d="M50 8 C64 22 68 42 66 64 L82 78 L64 78 L58 88 L42 88 L36 78 L18 78 L34 64 C32 42 36 22 50 8 Z M50 32 A9 9 0 1 0 50 50 A9 9 0 1 0 50 32 Z" fill-rule="evenodd"/></svg>`,
  },
  {
    id: 'infinity',
    label: 'Infinity',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><path d="M28 28 C14 28 6 38 6 50 C6 62 14 72 28 72 C40 72 47 62 50 56 C53 62 60 72 72 72 C86 72 94 62 94 50 C94 38 86 28 72 28 C60 28 53 38 50 44 C47 38 40 28 28 28 Z M28 40 C34 40 39 45 43 50 C39 55 34 60 28 60 C21 60 17 55 17 50 C17 45 21 40 28 40 Z M72 40 C79 40 83 45 83 50 C83 55 79 60 72 60 C66 60 61 55 57 50 C61 45 66 40 72 40 Z" fill-rule="evenodd"/></svg>`,
  },
  {
    id: 'wave',
    label: 'Wave',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><path d="M8 60 C22 24 38 24 50 50 C62 76 78 76 92 40 L92 58 C78 90 60 90 50 66 C40 42 24 42 8 78 Z"/><path d="M8 34 C22 10 38 10 50 32 C62 54 78 54 92 22 L92 34 C78 64 60 64 50 42 C40 20 24 20 8 46 Z"/></svg>`,
  },
  {
    id: 'compass',
    label: 'Compass',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><path d="M50 8 A42 42 0 1 0 50 92 A42 42 0 1 0 50 8 Z M50 18 A32 32 0 1 1 50 82 A32 32 0 1 1 50 18 Z" fill-rule="evenodd"/><polygon points="68,32 56,56 32,68 44,44"/></svg>`,
  },
  {
    id: 'mountain',
    label: 'Summit',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><polygon points="6,82 42,20 62,56 72,38 94,82"/><polygon points="42,20 52,38 44,44 38,36"/></svg>`,
  },
  {
    id: 'neural',
    label: 'Neural',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><circle cx="22" cy="24" r="11"/><circle cx="78" cy="24" r="11"/><circle cx="50" cy="50" r="14"/><circle cx="22" cy="76" r="11"/><circle cx="78" cy="76" r="11"/><polygon points="26,28 46,46 42,50 22,32"/><polygon points="74,28 54,46 58,50 78,32"/><polygon points="26,72 46,54 42,50 22,68"/><polygon points="74,72 54,54 58,50 78,68"/></svg>`,
  },
  {
    id: 'heart',
    label: 'Heart',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><path d="M50 88 C20 66 8 50 8 33 C8 19 19 10 32 10 C41 10 47 15 50 22 C53 15 59 10 68 10 C81 10 92 19 92 33 C92 50 80 66 50 88 Z"/></svg>`,
  },
];

export interface FontStyleDef {
  id: Studio3DFontId;
  label: string;
  canvasFont: string;
}

export const STUDIO3D_FONTS: FontStyleDef[] = [
  { id: 'geometric', label: 'Geometric', canvasFont: '900 160px "Inter", "Segoe UI", system-ui, sans-serif' },
  { id: 'display', label: 'Impact', canvasFont: '900 162px "Arial Black", "Impact", "Segoe UI", sans-serif' },
  { id: 'editorial', label: 'Serif', canvasFont: '800 162px Georgia, "Times New Roman", serif' },
  { id: 'condensed', label: 'Tall', canvasFont: '900 166px "Arial Narrow", "Roboto Condensed", sans-serif' },
  { id: 'rounded', label: 'Round', canvasFont: '800 158px "Segoe UI", "Trebuchet MS", sans-serif' },
  { id: 'tech-mono', label: 'Mono', canvasFont: '800 152px "JetBrains Mono", Consolas, monospace' },
  { id: 'italic-sport', label: 'Sport', canvasFont: 'italic 900 158px "Arial Black", "Segoe UI", sans-serif' },
  { id: 'architectural', label: 'Clean', canvasFont: '700 154px "Segoe UI", system-ui, sans-serif' },
];

export interface FinishPreset {
  id: MaterialFinishId;
  label: string;
  metalness: number;
  roughness: number;
  clearcoat: number;
  iridescence: number;
  emissiveIntensity: number;
  brushed?: boolean;
  transmission?: number;
  defaultColor?: string;
}

export const FINISH_PRESETS: Record<MaterialFinishId, FinishPreset> = {
  matte: { id: 'matte', label: 'Matte', metalness: 0.04, roughness: 0.65, clearcoat: 0.04, iridescence: 0, emissiveIntensity: 0 },
  ceramic: { id: 'ceramic', label: 'Satin', metalness: 0.08, roughness: 0.32, clearcoat: 0.45, iridescence: 0, emissiveIntensity: 0 },
  gloss: { id: 'gloss', label: 'Gloss', metalness: 0.14, roughness: 0.11, clearcoat: 1.0, iridescence: 0, emissiveIntensity: 0 },
  metal: { id: 'metal', label: 'Metal', metalness: 0.9, roughness: 0.22, clearcoat: 0.35, iridescence: 0, emissiveIntensity: 0, brushed: true },
  gold: { id: 'gold', label: 'Gold', metalness: 0.96, roughness: 0.18, clearcoat: 0.4, iridescence: 0, emissiveIntensity: 0, brushed: true, defaultColor: '#E5B84B' },
  chrome: { id: 'chrome', label: 'Chrome', metalness: 1.0, roughness: 0.06, clearcoat: 0.9, iridescence: 0, emissiveIntensity: 0, defaultColor: '#E5EBF2' },
  copper: { id: 'copper', label: 'Copper', metalness: 0.94, roughness: 0.22, clearcoat: 0.35, iridescence: 0, emissiveIntensity: 0, brushed: true, defaultColor: '#DF8B72' },
  glass: { id: 'glass', label: 'Glass', metalness: 0.04, roughness: 0.07, clearcoat: 1.0, iridescence: 0.2, emissiveIntensity: 0.04, transmission: 0.82 },
  pearl: { id: 'pearl', label: 'Pearl', metalness: 0.48, roughness: 0.14, clearcoat: 1.0, iridescence: 1.0, emissiveIntensity: 0, defaultColor: '#E2E8F0' },
  neon: { id: 'neon', label: 'Glow', metalness: 0.18, roughness: 0.18, clearcoat: 0.75, iridescence: 0.25, emissiveIntensity: 1.2 },
};

export const QUICK_PALETTE: string[] = [
  '#2563EB', // Lumina Blue
  '#0F172A', // Obsidian Slate
  '#F8FAFC', // Ceramic White
  '#E5B84B', // Brushed Gold
  '#DF8B72', // Rose Copper
  '#10B981', // Emerald
  '#7C3AED', // Indigo Violet
  '#EF4444', // Crimson
  '#06B6D4', // Cyan
  '#EC4899', // Rose
];
