import type { MaterialFinishId, Studio3DFontId } from './sceneTypes';

export interface EmblemDef {
  id: string;
  label: string;
  svg: string;
  category?: 'light' | 'brand' | 'media' | 'organic';
  defaultLight?: boolean;
  defaultColor?: string;
}

export const STUDIO3D_EMBLEMS: EmblemDef[] = [
  {
    id: 'bulb',
    label: 'Light Bulb',
    category: 'light',
    defaultLight: true,
    defaultColor: '#FBBF24',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><path d="M50 8 C31 8 18 21 18 39 C18 51 25 59 31 67 C34 71 35 74 35 76 L65 76 C65 74 66 71 69 67 C75 59 82 51 82 39 C82 21 69 8 50 8 Z M50 24 C58 24 65 30 65 38 C65 44 61 48 56 54 L44 54 C39 48 35 44 35 38 C35 30 42 24 50 24 Z" fill-rule="evenodd"/><rect x="36" y="80" width="28" height="6" rx="3"/><rect x="40" y="89" width="20" height="5" rx="2.5"/></svg>`,
  },
  {
    id: 'sun',
    label: 'Sun',
    category: 'light',
    defaultLight: true,
    defaultColor: '#F59E0B',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><circle cx="50" cy="50" r="22"/><polygon points="50,4 56,21 44,21"/><polygon points="50,96 56,79 44,79"/><polygon points="4,50 21,44 21,56"/><polygon points="96,50 79,44 79,56"/><polygon points="17,17 32,26 26,32"/><polygon points="83,83 68,74 74,68"/><polygon points="83,17 74,32 68,26"/><polygon points="17,83 26,68 32,74"/></svg>`,
  },
  {
    id: 'moon',
    label: 'Moon',
    category: 'light',
    defaultLight: true,
    defaultColor: '#A78BFA',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><path d="M62 12 C40 12 22 30 22 52 C22 74 40 90 62 90 C73 90 83 85 90 77 C79 79 68 75 60 67 C50 57 48 41 55 28 C58 21 63 16 69 13 C67 12 64 12 62 12 Z"/><polygon points="78,20 81,28 89,31 81,34 78,42 75,34 67,31 75,28"/></svg>`,
  },
  {
    id: 'spark',
    label: 'Spark',
    category: 'light',
    defaultLight: true,
    defaultColor: '#38BDF8',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><path d="M44 6 C46 32 54 42 80 44 C54 46 46 56 44 82 C42 56 34 46 8 44 C34 42 42 32 44 6 Z"/><path d="M78 58 C79 69 83 73 94 74 C83 75 79 79 78 90 C77 79 73 75 62 74 C73 73 77 69 78 58 Z"/></svg>`,
  },
  {
    id: 'blob',
    label: 'Blob',
    category: 'organic',
    defaultColor: '#8B5CF6',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><path d="M56 10 C75 12 91 25 91 45 C91 63 82 86 61 90 C41 94 20 84 12 66 C4 48 11 26 28 16 C37 11 47 9 56 10 Z"/></svg>`,
  },
  {
    id: 'cloud',
    label: 'Cloud',
    category: 'organic',
    defaultColor: '#38BDF8',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><path d="M28 78 L74 78 C85 78 93 70 93 59 C93 49 86 41 76 40 C73 25 60 16 45 18 C31 20 22 31 22 44 C13 46 7 53 7 62 C7 71 16 78 28 78 Z"/></svg>`,
  },
  {
    id: 'prism',
    label: 'Prism',
    category: 'brand',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><path d="M50 8 L92 84 L8 84 Z M50 30 L72 72 L28 72 Z" fill-rule="evenodd"/><polygon points="50,42 62,64 38,64"/></svg>`,
  },
  {
    id: 'voxa',
    label: 'Voxel V',
    category: 'brand',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><polygon points="10,16 32,16 50,62 68,16 90,16 58,88 42,88"/><polygon points="44,16 56,16 50,36"/></svg>`,
  },
  {
    id: 'crown',
    label: 'Crown',
    category: 'brand',
    defaultColor: '#E5B84B',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><path d="M12 76 L18 28 L38 50 L50 18 L62 50 L82 28 L88 76 Z"/><rect x="14" y="81" width="72" height="9" rx="4"/></svg>`,
  },
  {
    id: 'bolt',
    label: 'Bolt',
    category: 'light',
    defaultLight: true,
    defaultColor: '#F59E0B',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><polygon points="58,6 18,54 46,54 38,94 82,44 54,44"/></svg>`,
  },
  {
    id: 'diamond',
    label: 'Diamond',
    category: 'brand',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><path d="M26 14 L74 14 L92 38 L50 90 L8 38 Z M34 24 L22 39 L50 74 L78 39 L66 24 Z" fill-rule="evenodd"/><polygon points="50,31 64,43 50,60 36,43"/></svg>`,
  },
  {
    id: 'shield',
    label: 'Shield',
    category: 'brand',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><path d="M50 8 L86 22 L82 56 C79 74 66 86 50 93 C34 86 21 74 18 56 L14 22 Z M50 22 L28 30 L31 54 C33 66 41 75 50 80 C59 75 67 66 69 54 L72 30 Z" fill-rule="evenodd"/><polygon points="50,32 58,48 50,66 42,48"/></svg>`,
  },
  {
    id: 'hexagon',
    label: 'Hex Core',
    category: 'brand',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><path d="M50 6 L88 28 L88 72 L50 94 L12 72 L12 28 Z M50 22 L74 36 L74 64 L50 78 L26 64 L26 36 Z" fill-rule="evenodd"/><polygon points="50,34 64,42 64,58 50,66 36,58 36,42"/></svg>`,
  },
  {
    id: 'starburst',
    label: 'Nova Star',
    category: 'light',
    defaultLight: true,
    defaultColor: '#38BDF8',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><path d="M50 4 L60 38 L96 50 L60 62 L50 96 L40 62 L4 50 L40 38 Z"/></svg>`,
  },
  {
    id: 'orbit',
    label: 'Orbit',
    category: 'brand',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><path d="M50 10 A40 40 0 1 0 50 90 A40 40 0 1 0 50 10 Z M50 24 A26 26 0 1 1 50 76 A26 26 0 1 1 50 24 Z" fill-rule="evenodd"/><circle cx="50" cy="50" r="14"/></svg>`,
  },
  {
    id: 'cube',
    label: 'Iso Cube',
    category: 'brand',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><polygon points="50,8 88,28 50,48 12,28"/><polygon points="10,34 47,53 47,92 10,72"/><polygon points="90,34 90,72 53,92 53,53"/></svg>`,
  },
  {
    id: 'flame',
    label: 'Flame',
    category: 'light',
    defaultLight: true,
    defaultColor: '#F97316',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><path d="M52 6 C68 24 84 40 82 62 C80 82 66 94 50 94 C32 94 18 81 18 62 C18 46 29 34 36 22 C36 33 41 39 45 41 C43 28 46 16 52 6 Z M50 50 C42 58 38 66 40 74 C42 80 46 83 50 83 C56 83 62 78 62 69 C62 60 56 55 50 50 Z" fill-rule="evenodd"/></svg>`,
  },
  {
    id: 'wings',
    label: 'Wings',
    category: 'brand',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><polygon points="6,26 44,46 44,62 18,48"/><polygon points="14,52 44,68 44,82 26,70"/><polygon points="94,26 56,46 56,62 82,48"/><polygon points="86,52 56,68 56,82 74,70"/><polygon points="50,16 58,42 50,86 42,42"/></svg>`,
  },
  {
    id: 'leaf',
    label: 'Leaf',
    category: 'organic',
    defaultColor: '#10B981',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><path d="M84 14 C50 14 20 34 16 74 C16 80 20 84 26 84 C66 80 86 50 84 14 Z M32 68 C42 54 56 42 70 32 L72 36 C58 46 46 58 36 72 Z" fill-rule="evenodd"/></svg>`,
  },
  {
    id: 'rocket',
    label: 'Rocket',
    category: 'brand',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><path d="M50 8 C64 22 68 42 66 64 L82 78 L64 78 L58 88 L42 88 L36 78 L18 78 L34 64 C32 42 36 22 50 8 Z M50 32 A9 9 0 1 0 50 50 A9 9 0 1 0 50 32 Z" fill-rule="evenodd"/></svg>`,
  },
  {
    id: 'infinity',
    label: 'Infinity',
    category: 'brand',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><path d="M28 28 C14 28 6 38 6 50 C6 62 14 72 28 72 C40 72 47 62 50 56 C53 62 60 72 72 72 C86 72 94 62 94 50 C94 38 86 28 72 28 C60 28 53 38 50 44 C47 38 40 28 28 28 Z M28 40 C34 40 39 45 43 50 C39 55 34 60 28 60 C21 60 17 55 17 50 C17 45 21 40 28 40 Z M72 40 C79 40 83 45 83 50 C83 55 79 60 72 60 C66 60 61 55 57 50 C61 45 66 40 72 40 Z" fill-rule="evenodd"/></svg>`,
  },
  {
    id: 'wave',
    label: 'Wave',
    category: 'organic',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><path d="M8 60 C22 24 38 24 50 50 C62 76 78 76 92 40 L92 58 C78 90 60 90 50 66 C40 42 24 42 8 78 Z"/><path d="M8 34 C22 10 38 10 50 32 C62 54 78 54 92 22 L92 34 C78 64 60 64 50 42 C40 20 24 20 8 46 Z"/></svg>`,
  },
  {
    id: 'compass',
    label: 'Compass',
    category: 'brand',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><path d="M50 8 A42 42 0 1 0 50 92 A42 42 0 1 0 50 8 Z M50 18 A32 32 0 1 1 50 82 A32 32 0 1 1 50 18 Z" fill-rule="evenodd"/><polygon points="68,32 56,56 32,68 44,44"/></svg>`,
  },
  {
    id: 'mountain',
    label: 'Summit',
    category: 'organic',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><polygon points="6,82 42,20 62,56 72,38 94,82"/><polygon points="42,20 52,38 44,44 38,36"/></svg>`,
  },
  {
    id: 'neural',
    label: 'Neural',
    category: 'brand',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><circle cx="22" cy="24" r="11"/><circle cx="78" cy="24" r="11"/><circle cx="50" cy="50" r="14"/><circle cx="22" cy="76" r="11"/><circle cx="78" cy="76" r="11"/><polygon points="26,28 46,46 42,50 22,32"/><polygon points="74,28 54,46 58,50 78,32"/><polygon points="26,72 46,54 42,50 22,68"/><polygon points="74,72 54,54 58,50 78,68"/></svg>`,
  },
  {
    id: 'heart',
    label: 'Heart',
    category: 'organic',
    defaultColor: '#EC4899',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><path d="M50 88 C20 66 8 50 8 33 C8 19 19 10 32 10 C41 10 47 15 50 22 C53 15 59 10 68 10 C81 10 92 19 92 33 C92 50 80 66 50 88 Z"/></svg>`,
  },
  {
    id: 'play',
    label: 'Play',
    category: 'media',
    defaultColor: '#EF4444',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><path d="M24 14 L84 50 L24 86 Z"/></svg>`,
  },
  {
    id: 'music',
    label: 'Music',
    category: 'media',
    defaultColor: '#EC4899',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><path d="M36 22 L84 12 L84 68 C84 78 76 86 65 86 C55 86 48 80 48 72 C48 64 55 58 65 58 C68 58 71 59 74 60 L74 30 L46 36 L46 74 C46 84 38 92 27 92 C17 92 10 86 10 78 C10 70 17 64 27 64 C30 64 33 65 36 66 Z"/></svg>`,
  },
  {
    id: 'camera',
    label: 'Camera',
    category: 'media',
    defaultColor: '#2563EB',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><path d="M18 28 L33 28 L39 18 L61 18 L67 28 L82 28 C88 28 92 32 92 38 L92 76 C92 82 88 86 82 86 L18 86 C12 86 8 82 8 76 L8 38 C8 32 12 28 18 28 Z M50 38 A19 19 0 1 0 50 76 A19 19 0 1 0 50 38 Z" fill-rule="evenodd"/><circle cx="50" cy="57" r="10"/></svg>`,
  },
  {
    id: 'trophy',
    label: 'Trophy',
    category: 'media',
    defaultColor: '#E5B84B',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><path d="M26 14 L74 14 L74 42 C74 56 64 66 55 68 L55 78 L70 78 L70 88 L30 88 L30 78 L45 78 L45 68 C36 66 26 56 26 42 Z"/><path d="M10 20 L24 20 L24 46 C14 46 10 38 10 28 Z"/><path d="M90 20 L76 20 L76 46 C86 46 90 38 90 28 Z"/></svg>`,
  },
  {
    id: 'globe',
    label: 'Globe',
    category: 'media',
    defaultColor: '#06B6D4',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><path d="M50 8 A42 42 0 1 0 50 92 A42 42 0 1 0 50 8 Z M50 18 A32 32 0 1 1 50 82 A32 32 0 1 1 50 18 Z" fill-rule="evenodd"/><rect x="14" y="45" width="72" height="10" rx="2"/><path d="M50 14 C64 24 68 38 68 50 C68 62 64 76 50 86 C36 76 32 62 32 50 C32 38 36 24 50 14 Z M50 24 C43 32 41 42 41 50 C41 58 43 68 50 76 C57 68 59 58 59 50 C59 42 57 32 50 24 Z" fill-rule="evenodd"/></svg>`,
  },
  {
    id: 'lock',
    label: 'Lock',
    category: 'media',
    defaultColor: '#10B981',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><path d="M26 44 L26 32 C26 18 36 10 50 10 C64 10 74 18 74 32 L74 44 L80 44 C84 44 88 48 88 52 L88 82 C88 87 84 90 80 90 L20 90 C16 90 12 87 12 82 L12 52 C12 48 16 44 20 44 Z M38 44 L62 44 L62 32 C62 25 57 21 50 21 C43 21 38 25 38 32 Z M50 58 A7 7 0 1 0 50 72 A7 7 0 1 0 50 58 Z" fill-rule="evenodd"/></svg>`,
  },
  {
    id: 'bell',
    label: 'Bell',
    category: 'media',
    defaultColor: '#F59E0B',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><path d="M50 10 C32 10 22 23 22 42 L22 58 L12 72 L88 72 L78 58 L78 42 C78 23 68 10 50 10 Z"/><path d="M38 78 L62 78 C62 86 57 92 50 92 C43 92 38 86 38 78 Z"/></svg>`,
  },
  {
    id: 'eye',
    label: 'Eye',
    category: 'media',
    defaultColor: '#6366F1',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><path d="M6 50 C18 26 34 18 50 18 C66 18 82 26 94 50 C82 74 66 82 50 82 C34 82 18 74 6 50 Z M50 30 A20 20 0 1 0 50 70 A20 20 0 1 0 50 30 Z" fill-rule="evenodd"/><circle cx="50" cy="50" r="10"/></svg>`,
  },
  {
    id: 'chat',
    label: 'Chat',
    category: 'media',
    defaultColor: '#3B82F6',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><path d="M18 16 L82 16 C88 16 92 20 92 26 L92 64 C92 70 88 74 82 74 L42 74 L20 90 L24 74 L18 74 C12 74 8 70 8 64 L8 26 C8 20 12 16 18 16 Z M28 38 L72 38 L72 46 L28 46 Z M28 52 L58 52 L58 60 L28 60 Z" fill-rule="evenodd"/></svg>`,
  },
  {
    id: 'code',
    label: 'Code',
    category: 'media',
    defaultColor: '#14B8A6',
    svg: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><polygon points="36,24 10,50 36,76 42,69 23,50 42,31"/><polygon points="64,24 90,50 64,76 58,69 77,50 58,31"/><polygon points="56,16 64,18 44,84 36,82"/></svg>`,
  },
];

export interface FontStyleDef {
  id: Studio3DFontId;
  label: string;
  canvasFont: string;
}

export const STUDIO3D_FONTS: FontStyleDef[] = [
  { id: 'geometric', label: 'Geometric', canvasFont: '900 160px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif' },
  { id: 'display', label: 'Impact', canvasFont: '900 162px "Arial Black", "Impact", "Segoe UI", sans-serif' },
  { id: 'editorial', label: 'Serif', canvasFont: '800 162px Georgia, "Times New Roman", serif' },
  { id: 'condensed', label: 'Tall', canvasFont: '900 166px "Arial Narrow", "Roboto Condensed", sans-serif' },
  { id: 'rounded', label: 'Round', canvasFont: '800 158px "Segoe UI", "Trebuchet MS", sans-serif' },
  { id: 'tech-mono', label: 'Mono', canvasFont: '800 152px "JetBrains Mono", Consolas, monospace' },
  { id: 'italic-sport', label: 'Sport', canvasFont: 'italic 900 158px "Arial Black", "Segoe UI", sans-serif' },
  { id: 'architectural', label: 'Clean', canvasFont: '700 154px "Segoe UI", system-ui, sans-serif' },
  { id: 'script', label: 'Script', canvasFont: 'italic 700 164px "Brush Script MT", "Segoe Script", Georgia, cursive' },
  { id: 'cyber', label: 'Cyber', canvasFont: '900 156px "Orbitron", "Eurostile", "Arial Black", sans-serif' },
  { id: 'luxury', label: 'Luxury', canvasFont: '700 160px "Didot", "Bodoni MT", "Playfair Display", Georgia, serif' },
  { id: 'retro', label: 'Retro', canvasFont: '900 160px "Rockwell", "Courier New", Georgia, serif' },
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
  defaultGradientColor?: string;
}

export const FINISH_PRESETS: Record<MaterialFinishId, FinishPreset> = {
  matte: { id: 'matte', label: 'Matte', metalness: 0.04, roughness: 0.65, clearcoat: 0.04, iridescence: 0, emissiveIntensity: 0 },
  ceramic: { id: 'ceramic', label: 'Satin', metalness: 0.08, roughness: 0.32, clearcoat: 0.45, iridescence: 0, emissiveIntensity: 0 },
  gloss: { id: 'gloss', label: 'Gloss', metalness: 0.14, roughness: 0.11, clearcoat: 1.0, iridescence: 0, emissiveIntensity: 0 },
  metal: { id: 'metal', label: 'Metal', metalness: 0.9, roughness: 0.22, clearcoat: 0.35, iridescence: 0, emissiveIntensity: 0, brushed: true },
  gold: { id: 'gold', label: 'Gold', metalness: 0.96, roughness: 0.18, clearcoat: 0.4, iridescence: 0, emissiveIntensity: 0, brushed: true, defaultColor: '#E5B84B' },
  chrome: { id: 'chrome', label: 'Chrome', metalness: 1.0, roughness: 0.06, clearcoat: 0.9, iridescence: 0, emissiveIntensity: 0, defaultColor: '#E5EBF2' },
  copper: { id: 'copper', label: 'Copper', metalness: 0.94, roughness: 0.22, clearcoat: 0.35, iridescence: 0, emissiveIntensity: 0, brushed: true, defaultColor: '#DF8B72' },
  glass: { id: 'glass', label: 'Glass', metalness: 0.04, roughness: 0.06, clearcoat: 1.0, iridescence: 0.22, emissiveIntensity: 0.04, transmission: 0.86 },
  frosted: { id: 'frosted', label: 'Frost', metalness: 0.04, roughness: 0.38, clearcoat: 0.55, iridescence: 0.12, emissiveIntensity: 0.03, transmission: 0.72 },
  pearl: { id: 'pearl', label: 'Pearl', metalness: 0.48, roughness: 0.14, clearcoat: 1.0, iridescence: 1.0, emissiveIntensity: 0, defaultColor: '#E2E8F0' },
  hologram: { id: 'hologram', label: 'Holo', metalness: 0.88, roughness: 0.09, clearcoat: 1.0, iridescence: 1.0, emissiveIntensity: 0.14, defaultColor: '#60A5FA', defaultGradientColor: '#C084FC' },
  neon: { id: 'neon', label: 'Neon', metalness: 0.18, roughness: 0.18, clearcoat: 0.75, iridescence: 0.25, emissiveIntensity: 1.25 },
};

export interface GradientPairPreset {
  id: string;
  label: string;
  from: string;
  to: string;
  angle: number;
}

export const GRADIENT_PAIR_PRESETS: GradientPairPreset[] = [
  { id: 'ocean', label: 'Ocean', from: '#2563EB', to: '#06B6D4', angle: 135 },
  { id: 'aurora', label: 'Aurora', from: '#7C3AED', to: '#EC4899', angle: 135 },
  { id: 'sunset', label: 'Sunset', from: '#F97316', to: '#EC4899', angle: 120 },
  { id: 'gold-rose', label: 'Luxe', from: '#F59E0B', to: '#DF8B72', angle: 135 },
  { id: 'mint-sky', label: 'Mint', from: '#10B981', to: '#38BDF8', angle: 135 },
  { id: 'chrome-ice', label: 'Chrome', from: '#F8FAFC', to: '#60A5FA', angle: 160 },
];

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
