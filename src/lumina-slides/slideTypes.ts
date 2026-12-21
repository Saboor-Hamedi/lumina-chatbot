import type { OoxmlSlideScene } from './ooxmlTypes';

export type SlideLayoutId =
  | 'title'
  | 'bullets'
  | 'visual'
  | 'chart'
  | 'table'
  | 'math'
  | 'two-column'
  | 'metrics'
  | 'timeline'
  | 'comparison'
  | 'quote'
  | 'quiz'
  | 'dialogue'
  | 'code'
  | 'diagram'
  | 'closing'
  | 'blank';

export type SlideImagePosition = 'right' | 'left' | 'background' | 'top';
export type SlideImageRadius = 'none' | 'md' | 'xl' | 'full';

export interface SlideImageSpec {
  url: string;
  alt?: string;
  caption?: string;
  prompt?: string;
  position: SlideImagePosition;
  fit?: 'cover' | 'contain';
  focalX?: number;
  focalY?: number;
  radius?: SlideImageRadius;
}

export type SlideChartType = 'bar' | 'horizontal-bar' | 'line' | 'donut';

export interface SlideChartDatum {
  label: string;
  value: number;
  color?: string;
}

export interface SlideChartSpec {
  type: SlideChartType;
  title?: string;
  unit?: string;
  data: SlideChartDatum[];
}

export type SlideTransitionId = 'fade' | 'slide' | 'zoom' | '3d-flip' | 'none';

export interface SlideBrandKit {
  companyName?: string;
  logoUrl?: string;
  accentOverride?: string;
  footerText?: string;
}

export type SlideNumberStyle = 'fraction' | 'number' | 'hidden';
export type SlideBackgroundTexture = 'none' | 'mesh' | 'dots' | 'grid';

export interface SlideMasterTheme {
  displayFont?: string;
  bodyFont?: string;
  accentColor?: string;
  texture?: SlideBackgroundTexture;
  slideNumberStyle?: SlideNumberStyle;
  headerText?: string;
  /** Corner radius of the 16:9 slide frame (defaults to crisp PowerPoint 'none') */
  cornerRadius?: 'none' | 'sm' | 'md' | 'lg';
}

export type SlideTemplateCategory = 'Executive' | 'Minimal' | 'Editorial' | 'Tech' | 'Creative';

export type SlideMotifId =
  | 'architectural-grid'
  | 'split-rail'
  | 'editorial-rule'
  | 'swiss-blocks'
  | 'corner-frame'
  | 'subtle-orb'
  | 'diagonal-band'
  | 'dot-matrix'
  | 'monolith-bar'
  | 'blueprint';

export type SlideTemplateId =
  | 'obsidian-executive'
  | 'swiss-atelier'
  | 'nordic-frost'
  | 'editorial-broadsheet'
  | 'midnight-keynote'
  | 'emerald-ledger'
  | 'copper-foundry'
  | 'cobalt-blueprint'
  | 'ivory-monograph'
  | 'carbon-terminal'
  | 'royal-boardroom'
  | 'sandstone-studio'
  | 'monochrome-gallery'
  | 'aurora-slate'
  | 'forest-summit'
  | 'terracotta-press'
  | 'titanium-pro'
  | 'velvet-plum'
  | 'oceanic-strategy'
  | 'graphite-minimal'
  | 'atelier-espresso'
  | 'atelier-parchment'
  | 'arctic-glass'
  | 'botanical-sage'
  | 'solstice-indigo'
  | 'coral-editorial';

export interface SlideTemplateSpec {
  id: SlideTemplateId;
  name: string;
  category: SlideTemplateCategory;
  tagline: string;
  isDark: boolean;
  bg: string;
  bgSecondary: string;
  surface: string;
  surfaceBorder: string;
  titleColor: string;
  textColor: string;
  mutedColor: string;
  accent: string;
  accentSecondary: string;
  accentText: string;
  displayFont: string;
  bodyFont: string;
  motif: SlideMotifId;
}

export interface SlideMetric {
  value: string;
  label: string;
  detail?: string;
}

export interface SlideColumn {
  heading: string;
  points: string[];
}

export interface SlideTimelineStep {
  phase: string;
  title: string;
  detail: string;
}

export interface SlideComparisonRow {
  label: string;
  left: string;
  right: string;
}

export interface SlideQuizSpec {
  question: string;
  options: string[];
  correctIndex: number;
  explanation?: string;
}

export interface SlideDialogueTurn {
  speaker: 'A' | 'B';
  text: string;
  translation?: string;
}

export interface SlideDialogueSpec {
  speakerA: string;
  speakerB: string;
  context?: string;
  turns: SlideDialogueTurn[];
}

export interface SlideCodeSpec {
  language: string;
  code: string;
  caption?: string;
}

export type SlideDiagramKind = 'flow' | 'cycle' | 'hierarchy';

export interface SlideDiagramNode {
  id: string;
  label: string;
  detail?: string;
}

export interface SlideDiagramSpec {
  kind: SlideDiagramKind;
  title?: string;
  nodes: SlideDiagramNode[];
}

export interface SlideTableSpec {
  title?: string;
  headers: string[];
  rows: string[][];
  caption?: string;
}

export interface SlideMathSpec {
  expression: string;
  caption?: string;
  explanation?: string;
  steps?: string[];
}

export type SlideOverlayKind =
  | 'text'
  | 'textbox'
  | 'label'
  | 'badge'
  | 'shape'
  | 'line'
  | 'arrow'
  | 'icon'
  | 'freehand'
  | '3d-model'
  | '3d-text'
  | '3d-shape'
  | 'video'
  | 'image';

export type Slide3DShapeKind =
  | 'cube'
  | 'sphere'
  | 'cylinder'
  | 'pyramid'
  | 'torus'
  | 'diamond'
  | 'star'
  | 'hex-logo'
  | 'shield-logo'
  | 'ring';

export type Slide3DFinish = 'metallic' | 'matte' | 'glossy' | 'neon' | 'glass';

export interface Slide3DStyle {
  shape3d?: Slide3DShapeKind;
  depth?: number;
  rotateX?: number;
  rotateY?: number;
  finish?: Slide3DFinish;
  accentColor?: string;
  monogram?: string;
}

export type SlideOverlayShapeVariant =
  | 'rect'
  | 'rounded'
  | 'pill'
  | 'circle'
  | 'diamond'
  | 'triangle'
  | 'callout';

export interface SlideOverlayElement {
  id: string;
  kind: SlideOverlayKind;
  /** Percentage coordinates (0..100) relative to 16:9 canvas */
  x: number;
  y: number;
  w: number;
  h: number;
  text?: string;
  color?: string;
  bgColor?: string;
  borderColor?: string;
  borderWidth?: number;
  opacity?: number;
  rotation?: number;
  fontSize?: number;
  fontWeight?: 'normal' | 'semibold' | 'bold';
  iconName?: string;
  shape?: SlideOverlayShapeVariant;
  /** Image or rendered 3D Studio preview URL for 3d-model overlays */
  imageUrl?: string;
  /** Vault relative path back to the source .lumina3d.json scene */
  vaultPath?: string;
  /** Raw Mermaid v12 source for crisp native template-themed diagram rendering inside Slides */
  mermaid?: string;
  /** Normalized 0..100 points inside the overlay bounding box for freehand strokes */
  points?: Array<{ x: number; y: number }>;
  /** Procedural 3D appearance settings for '3d-text' and '3d-shape' overlays */
  style3d?: Slide3DStyle;
  /** When true, renders this overlay behind the main slide text layer (z-5 vs z-25) */
  behindText?: boolean;
  /** Custom corner radius in pixels (0 = sharp, 8 = soft, 16 = round, 999 = pill) */
  borderRadius?: number;
  /** Elevation shadow preset */
  shadow?: 'none' | 'soft' | 'lifted';
}

export interface SlideOutlineItem {
  id: string;
  title: string;
  layout: SlideLayoutId;
  section?: string;
  summary: string;
}

export interface SlideElementStyleOverride {
  /** Custom font size in logical 960x540 px */
  fontSize?: number;
  /** Custom resized width in logical 960x540 px */
  widthPx?: number;
  /** Custom resized height in logical 960x540 px */
  heightPx?: number;
  /** Smooth drag offset X in logical px */
  offsetX?: number;
  /** Smooth drag offset Y in logical px */
  offsetY?: number;
}

export type ActiveSlideSelection =
  | { kind: 'overlay'; id: string; label: string; fontSize?: number }
  | { kind: 'ooxml'; index: number; label: string; fontSize?: number }
  | {
      kind: 'native';
      blockKey: string;
      label: string;
      defaultFontSize: number;
      fontSize?: number;
    }
  | null;

export interface SlideItem {
  id: string;
  layout: SlideLayoutId;
  /** Optional per-slide design template override (falls back to deck.templateId) */
  templateId?: SlideTemplateId;
  /** Optional chapter / section label displayed on the left rail */
  section?: string;
  kicker?: string;
  title: string;
  subtitle?: string;
  bullets?: string[];
  callout?: string;
  metrics?: SlideMetric[];
  columns?: [SlideColumn, SlideColumn];
  timeline?: SlideTimelineStep[];
  comparison?: {
    leftHeader: string;
    rightHeader: string;
    rows: SlideComparisonRow[];
  };
  quote?: {
    text: string;
    author: string;
    role?: string;
  };
  chart?: SlideChartSpec;
  table?: SlideTableSpec;
  math?: SlideMathSpec;
  quiz?: SlideQuizSpec;
  dialogue?: SlideDialogueSpec;
  code?: SlideCodeSpec;
  diagram?: SlideDiagramSpec;
  image?: SlideImageSpec;
  /** When true, hides the title-slide author/date metadata line ("Lumina Workspace · date") */
  hideMeta?: boolean;
  /** When true, hides the subtle footer text line */
  hideFooter?: boolean;
  /** When true, hides the template's decorative background motif/badge behind slide content */
  hideMotif?: boolean;
  /** When true, removes the default built-in title placeholder */
  hideTitle?: boolean;
  /** When true, removes the default built-in subtitle placeholder */
  hideSubtitle?: boolean;
  /** When true, renders the entire slide (title + depth stage) in native 3D */
  is3D?: boolean;
  /** When true, renders ONLY the slide title in 3D extruded typography (normal 2D body) */
  title3D?: boolean;
  /** When true, renders the slide footer in 3D extruded typography */
  footer3D?: boolean;
  /** Per-slide font size multiplier (0.7 to 1.5, default 1.0) */
  fontScale?: number;
  /** Per-element font size, width/height resize, and offset overrides for native template labels/blocks */
  elementStyles?: Record<string, SlideElementStyleOverride>;
  overlays?: SlideOverlayElement[];
  /** Optional source citation shown subtly in the slide footer */
  citation?: string;
  notes?: string;
  /** Optional PptxGenJS-style declarative layout code compiled into `ooxmlScene` + `overlays` */
  slideCode?: string;
  /** Exact-position OOXML scene preserved when importing external .pptx files */
  ooxmlScene?: OoxmlSlideScene;
  /** Original untouched OOXML scene snapshot so repeated Design theme changes never drift or lose backgrounds */
  originalOoxmlScene?: OoxmlSlideScene;
}

export type SlideOutputFormat = 'pptx' | 'pdf' | 'docx' | 'xlsx' | 'slides';

export interface SlideDeckDocument {
  id: string;
  title: string;
  subtitle?: string;
  author?: string;
  templateId: SlideTemplateId;
  /** Original starting template of the deck so the Default template slot can restore it */
  originalTemplateId?: SlideTemplateId;
  aspectRatio: '16:9';
  outputFormat?: SlideOutputFormat;
  transition?: SlideTransitionId;
  direction?: 'ltr' | 'rtl';
  language?: string;
  audience?: string;
  /** Persistent user instructions remembered across turns (e.g. "Always write in English", "No default images") */
  agentPreferences?: string[];
  brand?: SlideBrandKit;
  master?: SlideMasterTheme;
  slides: SlideItem[];
  createdAt: string;
  updatedAt: string;
}

export interface SlideDeckSnapshot {
  id: string;
  label: string;
  createdAt: string;
  slideCount: number;
  deck: SlideDeckDocument;
}

export interface SlideVaultSummary {
  id: string;
  title: string;
  templateId: SlideTemplateId;
  slideCount: number;
  updatedAt: string;
  snapshotCount: number;
  coverSlide?: SlideItem;
}

export interface SlideReviewSuggestion {
  slideIndex: number;
  slideTitle: string;
  issue: string;
  fixInstruction: string;
}

export interface SlideReviewReport {
  overallFeedback: string;
  estimatedMinutes: number;
  strengths: string[];
  suggestions: SlideReviewSuggestion[];
}

export type SlideAgentScope = 'single' | 'range' | 'all';

export const SLIDE_LAYOUT_OPTIONS: Array<{
  id: SlideLayoutId;
  label: string;
  description: string;
}> = [
  { id: 'title', label: 'Cover', description: 'Hero title slide with subtitle & visual' },
  { id: 'blank', label: 'Blank Canvas', description: '100% clean blank slide with zero default labels' },
  { id: 'bullets', label: 'Key Points', description: 'Structured talking points with takeaway' },
  { id: 'visual', label: 'Image & Copy', description: 'Split narrative paired with a hero image' },
  { id: 'chart', label: 'Data Chart', description: 'Live bar, line, or donut data visualization' },
  { id: 'table', label: 'Data Table', description: 'Structured multi-column table from CSV/Excel or data' },
  { id: 'math', label: 'Math / LaTeX', description: 'Crisp KaTeX formula display with derivation steps' },
  { id: 'two-column', label: 'Two Columns', description: 'Side-by-side themes or architecture split' },
  { id: 'metrics', label: 'KPI Metrics', description: 'Big quantitative figures with context' },
  { id: 'timeline', label: 'Roadmap', description: 'Phased execution timeline & milestones' },
  { id: 'comparison', label: 'Comparison', description: 'Structured side-by-side matrix' },
  { id: 'quote', label: 'Pull Quote', description: 'Editorial statement with attribution' },
  { id: 'quiz', label: 'Interactive Quiz', description: 'Multiple-choice check with revealable answer' },
  { id: 'dialogue', label: 'Dialogue', description: 'Two-speaker conversation bubbles for lessons' },
  { id: 'code', label: 'Code Example', description: 'Clean syntax-framed code block & explanation' },
  { id: 'diagram', label: 'Flow Diagram', description: 'Node-and-arrow process, cycle, or hierarchy map' },
  { id: 'closing', label: 'Closing', description: 'Next steps and final takeaway' },
];

const VALID_LAYOUTS = new Set<SlideLayoutId>([
  'title',
  'bullets',
  'visual',
  'chart',
  'table',
  'math',
  'two-column',
  'metrics',
  'timeline',
  'comparison',
  'quote',
  'quiz',
  'dialogue',
  'code',
  'diagram',
  'closing',
  'blank',
]);

const VALID_IMAGE_POSITIONS = new Set<SlideImagePosition>(['right', 'left', 'background', 'top']);
const VALID_CHART_TYPES = new Set<SlideChartType>(['bar', 'horizontal-bar', 'line', 'donut']);
const VALID_TRANSITIONS = new Set<SlideTransitionId>(['fade', 'slide', 'zoom', '3d-flip', 'none']);

const VALID_TEMPLATE_IDS = new Set<SlideTemplateId>([
  'obsidian-executive',
  'swiss-atelier',
  'nordic-frost',
  'editorial-broadsheet',
  'midnight-keynote',
  'emerald-ledger',
  'copper-foundry',
  'cobalt-blueprint',
  'ivory-monograph',
  'carbon-terminal',
  'royal-boardroom',
  'sandstone-studio',
  'monochrome-gallery',
  'aurora-slate',
  'forest-summit',
  'terracotta-press',
  'titanium-pro',
  'velvet-plum',
  'oceanic-strategy',
  'graphite-minimal',
  'atelier-espresso',
  'atelier-parchment',
  'arctic-glass',
  'botanical-sage',
  'solstice-indigo',
  'coral-editorial',
]);

export function makeSlideId(prefix = 'slide'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function cleanStr(val: unknown, fallback: string, maxLen = 240): string {
  if (typeof val !== 'string') return fallback;
  const trimmed = val.replace(/\s+/g, ' ').trim();
  return trimmed ? trimmed.slice(0, maxLen) : fallback;
}

function cleanOptStr(val: unknown, maxLen = 320): string | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.replace(/\s+/g, ' ').trim();
  return trimmed ? trimmed.slice(0, maxLen) : undefined;
}

function isSafeImageUrl(url: string): boolean {
  return (
    url.startsWith('/api/media/') ||
    url.startsWith('/api/slides/media/') ||
    url.startsWith('data:image/') ||
    url.startsWith('data:video/') ||
    url.startsWith('blob:') ||
    url.startsWith('https://') ||
    url.startsWith('http://')
  );
}

function cleanHexColor(val: unknown): string | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  if (trimmed.toLowerCase() === 'transparent') return 'transparent';
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed : undefined;
}

export function sanitizeSlideItem(raw: unknown, index: number): SlideItem {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const layout: SlideLayoutId = VALID_LAYOUTS.has(src.layout as SlideLayoutId)
    ? (src.layout as SlideLayoutId)
    : index === 0
      ? 'title'
      : 'bullets';

  const id =
    typeof src.id === 'string' && src.id.trim()
      ? src.id.trim().slice(0, 64)
      : makeSlideId(`s${index + 1}`);

  const bullets = Array.isArray(src.bullets)
    ? src.bullets
        .map((b) => cleanOptStr(b, 200))
        .filter((b): b is string => Boolean(b))
        .slice(0, 14)
    : undefined;

  const metrics = Array.isArray(src.metrics)
    ? src.metrics
        .filter((m): m is Record<string, unknown> => Boolean(m && typeof m === 'object'))
        .slice(0, 4)
        .map((m) => ({
          value: cleanStr(m.value, '—', 28),
          label: cleanStr(m.label, 'Metric', 64),
          detail: cleanOptStr(m.detail, 110),
        }))
    : undefined;

  let columns: [SlideColumn, SlideColumn] | undefined;
  if (Array.isArray(src.columns) && src.columns.length >= 2) {
    const parseCol = (c: unknown, fallbackHeading: string): SlideColumn => {
      const rec = (c && typeof c === 'object' ? c : {}) as Record<string, unknown>;
      const pts = Array.isArray(rec.points)
        ? rec.points
            .map((p) => cleanOptStr(p, 160))
            .filter((p): p is string => Boolean(p))
            .slice(0, 12)
        : [];
      return {
        heading: cleanStr(rec.heading, fallbackHeading, 72),
        points: pts.length > 0 ? pts : ['Key detail to expand'],
      };
    };
    columns = [parseCol(src.columns[0], 'Column A'), parseCol(src.columns[1], 'Column B')];
  }

  const timeline = Array.isArray(src.timeline)
    ? src.timeline
        .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === 'object'))
        .slice(0, 10)
        .map((t, i) => ({
          phase: cleanStr(t.phase, `Phase ${i + 1}`, 28),
          title: cleanStr(t.title, `Milestone ${i + 1}`, 64),
          detail: cleanStr(t.detail, '', 140),
        }))
    : undefined;

  let comparison: SlideItem['comparison'];
  if (src.comparison && typeof src.comparison === 'object') {
    const comp = src.comparison as Record<string, unknown>;
    const rows = Array.isArray(comp.rows)
      ? comp.rows
          .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
          .slice(0, 12)
          .map((r) => ({
            label: cleanStr(r.label, 'Criterion', 56),
            left: cleanStr(r.left, '—', 110),
            right: cleanStr(r.right, '—', 110),
          }))
      : [];
    if (rows.length > 0) {
      comparison = {
        leftHeader: cleanStr(comp.leftHeader, 'Option A', 48),
        rightHeader: cleanStr(comp.rightHeader, 'Option B', 48),
        rows,
      };
    }
  }

  let quote: SlideItem['quote'];
  if (src.quote && typeof src.quote === 'object') {
    const q = src.quote as Record<string, unknown>;
    const text = cleanOptStr(q.text, 280);
    if (text) {
      quote = {
        text,
        author: cleanStr(q.author, 'Leadership Team', 72),
        role: cleanOptStr(q.role, 80),
      };
    }
  }

  let chart: SlideChartSpec | undefined;
  if (src.chart && typeof src.chart === 'object') {
    const ch = src.chart as Record<string, unknown>;
    const chartType: SlideChartType = VALID_CHART_TYPES.has(ch.type as SlideChartType)
      ? (ch.type as SlideChartType)
      : 'bar';
    const data = Array.isArray(ch.data)
      ? ch.data
          .filter((d): d is Record<string, unknown> => Boolean(d && typeof d === 'object'))
          .slice(0, 8)
          .map((d, i) => ({
            label: cleanStr(d.label, `Item ${i + 1}`, 28),
            value: Number.isFinite(Number(d.value)) ? Number(d.value) : 0,
            color: cleanHexColor(d.color),
          }))
      : [];
    if (data.length >= 2) {
      chart = {
        type: chartType,
        title: cleanOptStr(ch.title, 80),
        unit: cleanOptStr(ch.unit, 16),
        data,
      };
    }
  }

  let quiz: SlideQuizSpec | undefined;
  if (src.quiz && typeof src.quiz === 'object') {
    const qz = src.quiz as Record<string, unknown>;
    const options = Array.isArray(qz.options)
      ? qz.options
          .map((o) => cleanOptStr(o, 140))
          .filter((o): o is string => Boolean(o))
          .slice(0, 5)
      : [];
    const question = cleanOptStr(qz.question, 220);
    if (question && options.length >= 2) {
      const rawIdx = Math.round(Number(qz.correctIndex));
      const correctIndex =
        Number.isFinite(rawIdx) && rawIdx >= 0 && rawIdx < options.length ? rawIdx : 0;
      quiz = {
        question,
        options,
        correctIndex,
        explanation: cleanOptStr(qz.explanation, 240),
      };
    }
  }

  let dialogue: SlideDialogueSpec | undefined;
  if (src.dialogue && typeof src.dialogue === 'object') {
    const dlg = src.dialogue as Record<string, unknown>;
    const turns = Array.isArray(dlg.turns)
      ? dlg.turns
          .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === 'object'))
          .slice(0, 20)
          .map((t, i) => ({
            speaker: (t.speaker === 'B' ? 'B' : t.speaker === 'A' ? 'A' : i % 2 === 0 ? 'A' : 'B') as
              | 'A'
              | 'B',
            text: cleanStr(t.text, '...', 180),
            translation: cleanOptStr(t.translation, 180),
          }))
      : [];
    if (turns.length >= 2) {
      dialogue = {
        speakerA: cleanStr(dlg.speakerA, 'Speaker A', 36),
        speakerB: cleanStr(dlg.speakerB, 'Speaker B', 36),
        context: cleanOptStr(dlg.context, 120),
        turns,
      };
    }
  }

  let code: SlideCodeSpec | undefined;
  if (src.code && typeof src.code === 'object') {
    const cd = src.code as Record<string, unknown>;
    const rawCode = typeof cd.code === 'string' ? cd.code.replace(/\r\n/g, '\n').trim() : '';
    if (rawCode) {
      code = {
        language: cleanStr(cd.language, 'text', 24),
        code: rawCode.slice(0, 1400),
        caption: cleanOptStr(cd.caption, 180),
      };
    }
  }

  let diagram: SlideDiagramSpec | undefined;
  if (src.diagram && typeof src.diagram === 'object') {
    const dg = src.diagram as Record<string, unknown>;
    const kind: SlideDiagramKind =
      dg.kind === 'cycle' || dg.kind === 'hierarchy' ? dg.kind : 'flow';
    const nodes = Array.isArray(dg.nodes)
      ? dg.nodes
          .filter((n): n is Record<string, unknown> => Boolean(n && typeof n === 'object'))
          .slice(0, 10)
          .map((n, i) => ({
            id: cleanStr(n.id, `n${i + 1}`, 24),
            label: cleanStr(n.label, `Step ${i + 1}`, 42),
            detail: cleanOptStr(n.detail, 90),
          }))
      : [];
    if (nodes.length >= 2) {
      diagram = {
        kind,
        title: cleanOptStr(dg.title, 72),
        nodes,
      };
    }
  }

  let table: SlideTableSpec | undefined;
  if (src.table && typeof src.table === 'object') {
    const tb = src.table as Record<string, unknown>;
    const headers = Array.isArray(tb.headers)
      ? tb.headers
          .map((h) => cleanOptStr(h, 60))
          .filter((h): h is string => Boolean(h))
          .slice(0, 8)
      : [];
    const rows = Array.isArray(tb.rows)
      ? tb.rows
          .filter((r): r is unknown[] => Array.isArray(r))
          .slice(0, 12)
          .map((r) => r.slice(0, Math.max(headers.length, 8)).map((cell) => cleanStr(cell, '—', 90)))
      : [];
    if (headers.length >= 2 && rows.length >= 1) {
      table = {
        title: cleanOptStr(tb.title, 80),
        headers,
        rows,
        caption: cleanOptStr(tb.caption, 180),
      };
    }
  }

  let math: SlideMathSpec | undefined;
  if (src.math && typeof src.math === 'object') {
    const m = src.math as Record<string, unknown>;
    const expression = typeof m.expression === 'string' ? m.expression.trim().slice(0, 600) : '';
    if (expression) {
      const steps = Array.isArray(m.steps)
        ? m.steps
            .map((st) => cleanOptStr(st, 220))
            .filter((st): st is string => Boolean(st))
            .slice(0, 6)
        : undefined;
      math = {
        expression,
        caption: cleanOptStr(m.caption, 200),
        explanation: cleanOptStr(m.explanation, 400),
        steps: steps && steps.length > 0 ? steps : undefined,
      };
    }
  }

  let overlays: SlideOverlayElement[] | undefined;
  if (Array.isArray(src.overlays)) {
    const validKinds = new Set<SlideOverlayKind>([
      'text',
      'textbox',
      'label',
      'badge',
      'shape',
      'line',
      'arrow',
      'icon',
      'freehand',
      '3d-model',
      '3d-text',
      '3d-shape',
      'video',
      'image',
    ]);
    const valid3DShapes = new Set<Slide3DShapeKind>([
      'cube',
      'sphere',
      'cylinder',
      'pyramid',
      'torus',
      'diamond',
      'star',
      'hex-logo',
      'shield-logo',
      'ring',
    ]);
    const valid3DFinishes = new Set<Slide3DFinish>([
      'metallic',
      'matte',
      'glossy',
      'neon',
      'glass',
    ]);
    const validShapes = new Set<SlideOverlayShapeVariant>([
      'rect',
      'rounded',
      'pill',
      'circle',
      'diamond',
      'triangle',
      'callout',
    ]);
    const parsed = src.overlays
      .filter((o): o is Record<string, unknown> => Boolean(o && typeof o === 'object'))
      .slice(0, 40)
      .map((o, idx2) => {
        const kind: SlideOverlayKind = validKinds.has(o.kind as SlideOverlayKind)
          ? (o.kind as SlideOverlayKind)
          : 'text';
        const clampPct = (v: unknown, def: number, min: number, max: number) => {
          const n = Number(v);
          return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : def;
        };
        const rawFontSize = Number(o.fontSize);
        const rawBorderW = Number(o.borderWidth);
        const rawOpacity = Number(o.opacity);
        const rawRot = Number(o.rotation);
        const rawImgUrl = typeof o.imageUrl === 'string' ? o.imageUrl.trim() : '';
        const imageUrl =
          rawImgUrl && isSafeImageUrl(rawImgUrl) && rawImgUrl.length <= 2_500_000
            ? rawImgUrl
            : undefined;
        const points = Array.isArray(o.points)
          ? o.points
              .filter((p): p is { x: unknown; y: unknown } => Boolean(p && typeof p === 'object'))
              .slice(0, 260)
              .map((p) => ({
                x: clampPct(p.x, 0, 0, 100),
                y: clampPct(p.y, 0, 0, 100),
              }))
          : undefined;

        return {
          id: typeof o.id === 'string' && o.id.trim() ? o.id.trim().slice(0, 48) : makeSlideId(`ov${idx2}`),
          kind,
          x: clampPct(o.x, 12, 0, 96),
          y: clampPct(o.y, 16, 0, 95),
          w: clampPct(o.w, 22, 2, 95),
          h: clampPct(o.h, 12, 2, 90),
          text: cleanOptStr(o.text, 240),
          color: cleanHexColor(o.color),
          bgColor: cleanHexColor(o.bgColor),
          borderColor: cleanHexColor(o.borderColor),
          borderWidth:
            Number.isFinite(rawBorderW) && rawBorderW >= 0 && rawBorderW <= 12
              ? Math.round(rawBorderW)
              : undefined,
          opacity:
            Number.isFinite(rawOpacity) && rawOpacity >= 0.05 && rawOpacity <= 1
              ? Math.round(rawOpacity * 100) / 100
              : undefined,
          rotation:
            Number.isFinite(rawRot) && rawRot >= -360 && rawRot <= 360
              ? Math.round(rawRot)
              : undefined,
          fontSize:
            Number.isFinite(rawFontSize) && rawFontSize >= 10 && rawFontSize <= 72
              ? Math.round(rawFontSize)
              : undefined,
          fontWeight: (
            o.fontWeight === 'normal' || o.fontWeight === 'semibold' || o.fontWeight === 'bold'
              ? o.fontWeight
              : undefined
          ) as 'normal' | 'semibold' | 'bold' | undefined,
          iconName: cleanOptStr(o.iconName, 36),
          shape: validShapes.has(o.shape as SlideOverlayShapeVariant)
            ? (o.shape as SlideOverlayShapeVariant)
            : 'rect',
          imageUrl,
          vaultPath: cleanOptStr(o.vaultPath, 240),
          mermaid: cleanOptStr(o.mermaid, 6000),
          points: points && points.length >= 2 ? points : undefined,
          style3d: (() => {
            if (!o.style3d || typeof o.style3d !== 'object') return undefined;
            const s3 = o.style3d as Record<string, unknown>;
            const depthNum = Number(s3.depth);
            const rxNum = Number(s3.rotateX);
            const ryNum = Number(s3.rotateY);
            const clampNum = (n: number, min: number, max: number) =>
              Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : undefined;
            return {
              shape3d: valid3DShapes.has(s3.shape3d as Slide3DShapeKind)
                ? (s3.shape3d as Slide3DShapeKind)
                : undefined,
              depth: clampNum(depthNum, 1, 24),
              rotateX: clampNum(rxNum, -45, 45),
              rotateY: clampNum(ryNum, -45, 45),
              finish: valid3DFinishes.has(s3.finish as Slide3DFinish)
                ? (s3.finish as Slide3DFinish)
                : undefined,
              accentColor: cleanHexColor(s3.accentColor),
              monogram: cleanOptStr(s3.monogram, 12),
            };
          })(),
          behindText: Boolean(o.behindText) || undefined,
          borderRadius: (() => {
            const br = Number(o.borderRadius);
            return Number.isFinite(br) && br >= 0 && br <= 999 ? Math.round(br) : undefined;
          })(),
          shadow: (
            o.shadow === 'none' || o.shadow === 'soft' || o.shadow === 'lifted'
              ? o.shadow
              : undefined
          ) as 'none' | 'soft' | 'lifted' | undefined,
        };
      });
    if (parsed.length > 0) overlays = parsed;
  }

  let image: SlideImageSpec | undefined;
  if (src.image && typeof src.image === 'object') {
    const img = src.image as Record<string, unknown>;
    const rawUrl = typeof img.url === 'string' ? img.url.trim() : '';
    if (isSafeImageUrl(rawUrl) && rawUrl.length <= 2_500_000) {
      const position: SlideImagePosition = VALID_IMAGE_POSITIONS.has(img.position as SlideImagePosition)
        ? (img.position as SlideImagePosition)
        : 'right';
      const fit: 'cover' | 'contain' = img.fit === 'contain' ? 'contain' : 'cover';
      const focalX = Number.isFinite(Number(img.focalX))
        ? Math.max(0, Math.min(100, Number(img.focalX)))
        : undefined;
      const focalY = Number.isFinite(Number(img.focalY))
        ? Math.max(0, Math.min(100, Number(img.focalY)))
        : undefined;
      const radius: SlideImageRadius | undefined =
        img.radius === 'none' || img.radius === 'md' || img.radius === 'xl' || img.radius === 'full'
          ? img.radius
          : undefined;
      image = {
        url: rawUrl,
        alt: cleanOptStr(img.alt, 140),
        caption: cleanOptStr(img.caption, 140),
        prompt: cleanOptStr(img.prompt, 260),
        position,
        fit,
        focalX,
        focalY,
        radius,
      };
    }
  }

  const slideTemplateId = VALID_TEMPLATE_IDS.has(src.templateId as SlideTemplateId)
    ? (src.templateId as SlideTemplateId)
    : undefined;

  return {
    id,
    layout,
    templateId: slideTemplateId,
    section: cleanOptStr(src.section, 42),
    kicker: cleanOptStr(src.kicker, 64),
    title: cleanStr(src.title, `Slide ${index + 1}`, 120),
    subtitle: cleanOptStr(src.subtitle, 220),
    bullets: bullets && bullets.length > 0 ? bullets : undefined,
    callout: cleanOptStr(src.callout, 200),
    metrics: metrics && metrics.length > 0 ? metrics : undefined,
    columns,
    timeline: timeline && timeline.length > 0 ? timeline : undefined,
    comparison,
    quote,
    chart,
    table,
    math,
    quiz,
    dialogue,
    code,
    diagram,
    image,
    hideMeta: Boolean(src.hideMeta) || undefined,
    hideFooter: Boolean(src.hideFooter) || undefined,
    hideMotif: Boolean(src.hideMotif) || undefined,
    hideTitle: Boolean(src.hideTitle) || undefined,
    hideSubtitle: Boolean(src.hideSubtitle) || undefined,
    is3D: Boolean(src.is3D) || undefined,
    title3D: Boolean(src.title3D) || undefined,
    footer3D: Boolean(src.footer3D) || undefined,
    fontScale:
      typeof src.fontScale === 'number' && Number.isFinite(src.fontScale)
        ? Math.max(0.7, Math.min(1.5, Math.round(src.fontScale * 100) / 100))
        : undefined,
    elementStyles: (() => {
      if (!src.elementStyles || typeof src.elementStyles !== 'object' || Array.isArray(src.elementStyles)) {
        return undefined;
      }
      const out: Record<string, SlideElementStyleOverride> = {};
      for (const [k, rawVal] of Object.entries(src.elementStyles as Record<string, unknown>)) {
        if (!rawVal || typeof rawVal !== 'object') continue;
        const v = rawVal as Record<string, unknown>;
        const entry: SlideElementStyleOverride = {};
        if (typeof v.fontSize === 'number' && Number.isFinite(v.fontSize)) {
          entry.fontSize = Math.max(8, Math.min(96, Math.round(v.fontSize)));
        }
        if (typeof v.widthPx === 'number' && Number.isFinite(v.widthPx)) {
          entry.widthPx = Math.max(48, Math.min(920, Math.round(v.widthPx)));
        }
        if (typeof v.heightPx === 'number' && Number.isFinite(v.heightPx)) {
          entry.heightPx = Math.max(22, Math.min(480, Math.round(v.heightPx)));
        }
        if (typeof v.offsetX === 'number' && Number.isFinite(v.offsetX)) {
          entry.offsetX = Math.max(-460, Math.min(460, Math.round(v.offsetX)));
        }
        if (typeof v.offsetY === 'number' && Number.isFinite(v.offsetY)) {
          entry.offsetY = Math.max(-260, Math.min(260, Math.round(v.offsetY)));
        }
        if (Object.keys(entry).length > 0) {
          out[k.slice(0, 64)] = entry;
        }
      }
      return Object.keys(out).length > 0 ? out : undefined;
    })(),
    overlays,
    citation: cleanOptStr(src.citation, 140),
    notes: cleanOptStr(src.notes, 700),
    slideCode: cleanOptStr(src.slideCode, 12000),
    ooxmlScene:
      src.ooxmlScene &&
      typeof src.ooxmlScene === 'object' &&
      Array.isArray((src.ooxmlScene as OoxmlSlideScene).elements)
        ? (src.ooxmlScene as OoxmlSlideScene)
        : undefined,
    originalOoxmlScene:
      src.originalOoxmlScene &&
      typeof src.originalOoxmlScene === 'object' &&
      Array.isArray((src.originalOoxmlScene as OoxmlSlideScene).elements)
        ? (src.originalOoxmlScene as OoxmlSlideScene)
        : undefined,
  };
}

export function sanitizeSlideDeck(
  raw: unknown,
  fallbackTitle = 'Untitled Presentation'
): SlideDeckDocument {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const now = new Date().toISOString();
  const rawSlides = Array.isArray(src.slides) ? src.slides.slice(0, 60) : [];
  const slides =
    rawSlides.length > 0
      ? rawSlides.map((s, idx) => sanitizeSlideItem(s, idx))
      : createStarterSlideDeck(fallbackTitle).slides;

  const templateId: SlideTemplateId = VALID_TEMPLATE_IDS.has(src.templateId as SlideTemplateId)
    ? (src.templateId as SlideTemplateId)
    : 'obsidian-executive';
  const originalTemplateId: SlideTemplateId | undefined = VALID_TEMPLATE_IDS.has(
    src.originalTemplateId as SlideTemplateId
  )
    ? (src.originalTemplateId as SlideTemplateId)
    : undefined;

  const transition: SlideTransitionId = VALID_TRANSITIONS.has(src.transition as SlideTransitionId)
    ? (src.transition as SlideTransitionId)
    : 'fade';

  let brand: SlideBrandKit | undefined;
  if (src.brand && typeof src.brand === 'object') {
    const b = src.brand as Record<string, unknown>;
    const rawLogo = typeof b.logoUrl === 'string' ? b.logoUrl.trim() : '';
    const logoUrl = rawLogo && isSafeImageUrl(rawLogo) && rawLogo.length <= 1_200_000 ? rawLogo : undefined;
    const companyName = cleanOptStr(b.companyName, 64);
    const accentOverride = cleanHexColor(b.accentOverride);
    const footerText = cleanOptStr(b.footerText, 100);
    if (logoUrl || companyName || accentOverride || footerText) {
      brand = { companyName, logoUrl, accentOverride, footerText };
    }
  }

  let master: SlideMasterTheme | undefined;
  if (src.master && typeof src.master === 'object') {
    const m = src.master as Record<string, unknown>;
    const displayFont = cleanOptStr(m.displayFont, 90);
    const bodyFont = cleanOptStr(m.bodyFont, 90);
    const accentColor = cleanHexColor(m.accentColor);
    const texture: SlideBackgroundTexture | undefined =
      m.texture === 'none' || m.texture === 'mesh' || m.texture === 'dots' || m.texture === 'grid'
        ? m.texture
        : undefined;
    const slideNumberStyle: SlideNumberStyle | undefined =
      m.slideNumberStyle === 'fraction' || m.slideNumberStyle === 'number' || m.slideNumberStyle === 'hidden'
        ? m.slideNumberStyle
        : undefined;
    const headerText = cleanOptStr(m.headerText, 80);
    const cornerRadius: SlideMasterTheme['cornerRadius'] =
      m.cornerRadius === 'none' ||
      m.cornerRadius === 'sm' ||
      m.cornerRadius === 'md' ||
      m.cornerRadius === 'lg'
        ? m.cornerRadius
        : undefined;
    if (displayFont || bodyFont || accentColor || texture || slideNumberStyle || headerText || cornerRadius) {
      master = {
        displayFont,
        bodyFont,
        accentColor,
        texture,
        slideNumberStyle,
        headerText,
        cornerRadius,
      };
    }
  }

  const direction: 'ltr' | 'rtl' | undefined =
    src.direction === 'rtl' ? 'rtl' : src.direction === 'ltr' ? 'ltr' : undefined;

  const outputFormat: SlideOutputFormat | undefined =
    src.outputFormat === 'pptx' ||
    src.outputFormat === 'pdf' ||
    src.outputFormat === 'docx' ||
    src.outputFormat === 'xlsx' ||
    src.outputFormat === 'slides'
      ? src.outputFormat
      : undefined;

  return {
    id:
      typeof src.id === 'string' && src.id.trim()
        ? src.id.trim().slice(0, 64)
        : makeSlideId('deck'),
    title: cleanStr(src.title, fallbackTitle, 110),
    subtitle: cleanOptStr(src.subtitle, 180),
    author: cleanOptStr(src.author, 80),
    templateId,
    ...(originalTemplateId ? { originalTemplateId } : {}),
    aspectRatio: '16:9',
    outputFormat,
    transition,
    direction,
    language: cleanOptStr(src.language, 48),
    audience: cleanOptStr(src.audience, 64),
    agentPreferences: Array.isArray(src.agentPreferences)
      ? src.agentPreferences
          .filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
          .map((p) => p.trim().slice(0, 120))
          .slice(-12)
      : undefined,
    brand,
    master,
    slides,
    createdAt: typeof src.createdAt === 'string' ? src.createdAt : now,
    updatedAt: typeof src.updatedAt === 'string' ? src.updatedAt : now,
  };
}

export function createSlideForLayout(layout: SlideLayoutId, index: number): SlideItem {
  const id = makeSlideId('slide');
  switch (layout) {
    case 'title':
      return {
        id,
        layout,
        section: 'Overview',
        kicker: 'Presentation Deck',
        title: 'Strategic Overview',
        subtitle: 'Clear narrative, measurable outcomes, and execution roadmap.',
        notes: 'Introduce the core objective and set expectations for the session.',
      };
    case 'visual':
      return {
        id,
        layout,
        kicker: `Visual Focus ${String(index + 1).padStart(2, '0')}`,
        title: 'Architecture & System Vision',
        subtitle: 'Pair a crisp narrative with high-impact visual storytelling.',
        bullets: [
          'Anchor complex ideas with a clear diagram or editorial photograph.',
          'Keep copy tightly scoped to three concise, scannable insights.',
          'Generate an AI visual or drop any local image straight onto this frame.',
        ],
        callout: 'Click the visual frame to upload, reposition, or generate with AI.',
        notes: 'Let the visual carry the story while highlighting the three supporting points.',
      };
    case 'chart':
      return {
        id,
        layout,
        kicker: 'Performance Trend',
        title: 'Quarterly Growth Trajectory',
        subtitle: 'Sustained momentum across core adoption and efficiency benchmarks.',
        chart: {
          type: 'bar',
          title: 'Quarterly Adoption Index',
          unit: '%',
          data: [
            { label: 'Q1', value: 28 },
            { label: 'Q2', value: 44 },
            { label: 'Q3', value: 63 },
            { label: 'Q4', value: 86 },
          ],
        },
        callout: 'Click the chart to switch between Bar, Line, or Donut and edit values inline.',
        notes: 'Point to the acceleration between Q2 and Q4 driven by workflow automation.',
      };
    case 'table':
      return {
        id,
        layout,
        kicker: 'Data Breakdown',
        title: 'Structured Metrics Table',
        subtitle: 'Compare key dimensions cleanly — click any cell to edit or import CSV/Excel.',
        table: {
          title: 'Regional Performance Summary',
          headers: ['Segment', 'Q1', 'Q2', 'Q3', 'YoY'],
          rows: [
            ['North America', '$420K', '$510K', '$640K', '+34%'],
            ['Europe', '$310K', '$365K', '$430K', '+28%'],
            ['Asia-Pacific', '$195K', '$260K', '$355K', '+52%'],
            ['Latin America', '$92K', '$118K', '$154K', '+41%'],
          ],
        },
        callout: 'Import any .csv or .xlsx file to populate tables and charts automatically.',
        notes: 'Highlight the fastest-growing segment and how Q3 outperformed earlier baselines.',
      };
    case 'math':
      return {
        id,
        layout,
        kicker: 'Formula & Derivation',
        title: 'Scaled Dot-Product Attention',
        subtitle: 'Clean KaTeX equation rendering for STEM, engineering, and quantitative decks.',
        math: {
          expression: '\\text{Attention}(Q, K, V) = \\text{softmax}\\!\\left(\\frac{QK^T}{\\sqrt{d_k}}\\right)V',
          caption: 'Scaling by √d_k prevents large dot products from saturating the softmax gradients.',
          steps: [
            '1. Compute pairwise similarity scores via matrix product Q · Kᵀ.',
            '2. Divide by √d_k to stabilize variance across embedding dimensions.',
            '3. Apply softmax to obtain attention weights and compute weighted sum of V.',
          ],
        },
        notes: 'Walk through the numerator first, then explain why the √d_k denominator matters.',
      };
    case 'two-column':
      return {
        id,
        layout,
        kicker: `Section ${String(index + 1).padStart(2, '0')}`,
        title: 'Current State vs. Target Architecture',
        columns: [
          {
            heading: 'Current Challenges',
            points: [
              'Fragmented tooling increases handoff latency across teams.',
              'Manual reporting cycles delay strategic adjustments.',
              'Limited visibility into end-to-end performance metrics.',
            ],
          },
          {
            heading: 'Proposed Direction',
            points: [
              'Unified desktop workflow with instant offline-first iteration.',
              'Automated synthesis and repeatable executive deliverables.',
              'Transparent real-time telemetry tied directly to outcomes.',
            ],
          },
        ],
        notes: 'Contrast the legacy friction points against the streamlined architecture.',
      };
    case 'metrics':
      return {
        id,
        layout,
        kicker: 'Impact Summary',
        title: 'Measurable Performance Highlights',
        subtitle: 'Benchmarked across Q1–Q4 operational cohorts.',
        metrics: [
          { value: '3.4×', label: 'Faster Delivery', detail: 'Draft-to-final cycle reduction' },
          { value: '98.6%', label: 'Accuracy Rate', detail: 'Verified across key milestones' },
          { value: '$1.8M', label: 'Annual Savings', detail: 'Consolidated infrastructure cost' },
        ],
        callout: 'Every metric is grounded in verified quarterly baselines.',
        notes: 'Highlight the strongest ROI figure first, then tie it to operational efficiency.',
      };
    case 'timeline':
      return {
        id,
        layout,
        kicker: 'Execution Plan',
        title: 'Four-Quarter Delivery Roadmap',
        timeline: [
          { phase: 'Q1', title: 'Foundation', detail: 'Core architecture, data pipelines, and initial pilot.' },
          { phase: 'Q2', title: 'Expansion', detail: 'Workflow automation and cross-team onboarding.' },
          { phase: 'Q3', title: 'Optimization', detail: 'Performance tuning, governance, and analytics.' },
          { phase: 'Q4', title: 'Scale', detail: 'Full production rollout and global enablement.' },
        ],
        notes: 'Walk left-to-right across each quarter and call out key dependencies.',
      };
    case 'comparison':
      return {
        id,
        layout,
        kicker: 'Evaluation Matrix',
        title: 'Strategic Trade-Off Analysis',
        comparison: {
          leftHeader: 'Standard Approach',
          rightHeader: 'Recommended Path',
          rows: [
            { label: 'Time to Value', left: '6–9 months setup', right: '2–3 weeks deployment' },
            { label: 'Data Privacy', left: 'Third-party cloud lock-in', right: '100% local ownership' },
            { label: 'Iteration Speed', left: 'Manual formatting rounds', right: 'Instant live templates' },
            { label: 'Total Cost', left: 'Recurring per-seat fees', right: 'Predictable low overhead' },
          ],
        },
        notes: 'Emphasize speed, ownership, and total cost advantage.',
      };
    case 'quote':
      return {
        id,
        layout,
        kicker: 'Guiding Principle',
        title: 'Clarity Scales Better Than Complexity',
        quote: {
          text: 'The most persuasive presentations distill intricate research into crisp visual decisions that every stakeholder can act on immediately.',
          author: 'Design & Strategy Desk',
          role: 'Executive Briefing Notes',
        },
        notes: 'Pause after reading the statement to anchor the transition to the next section.',
      };
    case 'quiz':
      return {
        id,
        layout,
        kicker: 'Quick Check',
        title: 'Test Your Understanding',
        subtitle: 'Select the best answer below, then click Reveal Answer in Presenter Mode.',
        quiz: {
          question: 'Which sentence is grammatically natural in everyday English?',
          options: [
            'I am having 22 years old.',
            'I am 22 years old.',
            'I have 22 years old.',
            'My age has 22 years.',
          ],
          correctIndex: 1,
          explanation: 'In English, use the verb "to be" (I am + age) rather than "to have" when stating age.',
        },
        notes: 'Give learners 20 seconds to pick an answer before revealing the explanation.',
      };
    case 'dialogue':
      return {
        id,
        layout,
        kicker: 'Real Conversation',
        title: 'Meeting Someone New',
        dialogue: {
          speakerA: 'Maya',
          speakerB: 'Liam',
          context: 'First day at a language workshop',
          turns: [
            { speaker: 'A', text: 'Hi! I am Maya. Nice to meet you.' },
            { speaker: 'B', text: 'Nice to meet you too, Maya! I am Liam. Where are you from?' },
            { speaker: 'A', text: 'I am from Madrid, and I am learning English for my work.' },
            { speaker: 'B', text: 'That is awesome. Let us practice together today!' },
          ],
        },
        callout: 'Try reading Speaker A and Speaker B aloud with a partner.',
        notes: 'Model natural intonation and friendly pacing for each line.',
      };
    case 'code':
      return {
        id,
        layout,
        kicker: 'Code Walkthrough',
        title: 'Clean Example in Practice',
        subtitle: 'Read the snippet top to bottom and notice how each step stays self-contained.',
        code: {
          language: 'python',
          code: `def greet_learner(name: str, level: str = "Beginner") -> str:\n    return f"Welcome, {name}! Starting {level} track."\n\nprint(greet_learner("Sara", "A1"))`,
          caption: 'Default parameter values keep function calls concise and readable.',
        },
        callout: 'Tip: Keep slide code snippets under 10 lines so every line stays readable.',
        notes: 'Walk through the function signature first, then trace the return value.',
      };
    case 'diagram':
      return {
        id,
        layout,
        kicker: 'Visual Map',
        title: 'How the Pieces Connect',
        subtitle: 'Follow the flow from left to right to see how each stage feeds the next.',
        diagram: {
          kind: 'flow',
          title: 'Core Workflow',
          nodes: [
            { id: 'n1', label: '1. Input', detail: 'Gather context & key goals' },
            { id: 'n2', label: '2. Structure', detail: 'Organize core building blocks' },
            { id: 'n3', label: '3. Practice', detail: 'Apply with guided examples' },
            { id: 'n4', label: '4. Mastery', detail: 'Review & iterate confidently' },
          ],
        },
        notes: 'Highlight how each stage builds directly on the previous step.',
      };
    case 'closing':
      return {
        id,
        layout,
        kicker: 'Next Steps',
        title: 'Ready to Move Forward',
        subtitle: 'Align on immediate owners and kick off Phase 1 this week.',
        bullets: [
          'Approve scope and target milestones with leadership.',
          'Provision pilot workspace and confirm core stakeholders.',
          'Schedule Week 2 review to inspect early results.',
        ],
        callout: 'Questions & Discussion',
        notes: 'Confirm owners and exact dates before closing the meeting.',
      };
    case 'bullets':
    default:
      return {
        id,
        layout: 'bullets',
        kicker: `Slide ${String(index + 1).padStart(2, '0')}`,
        title: 'Core Insights & Recommendations',
        subtitle: 'Focused takeaways structured for executive clarity.',
        bullets: [
          'Lead with the primary finding so decision-makers grasp value immediately.',
          'Support every strategic claim with concrete evidence and scoped timelines.',
          'Keep visual hierarchy restrained so key numbers stand out effortlessly.',
        ],
        callout: 'Use the AI bar below to rewrite or expand this slide anytime.',
        notes: 'Elaborate briefly on each bullet without reading verbatim.',
      };
  }
}

export function createStarterSlideDeck(
  title = 'Untitled Presentation',
  templateId: SlideTemplateId = 'obsidian-executive'
): SlideDeckDocument {
  const now = new Date().toISOString();
  return {
    id: makeSlideId('deck'),
    title,
    subtitle: '',
    author: '',
    templateId,
    aspectRatio: '16:9',
    transition: 'fade',
    createdAt: now,
    updatedAt: now,
    slides: [
      {
        id: makeSlideId('s1'),
        layout: 'title',
        title: '',
        subtitle: '',
      },
    ],
  };
}
