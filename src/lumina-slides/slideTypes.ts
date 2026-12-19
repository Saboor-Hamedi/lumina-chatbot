export type SlideLayoutId =
  | 'title'
  | 'bullets'
  | 'visual'
  | 'two-column'
  | 'metrics'
  | 'timeline'
  | 'comparison'
  | 'quote'
  | 'closing';

export type SlideImagePosition = 'right' | 'left' | 'background' | 'top';

export interface SlideImageSpec {
  url: string;
  alt?: string;
  caption?: string;
  prompt?: string;
  position: SlideImagePosition;
  fit?: 'cover' | 'contain';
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
  | 'graphite-minimal';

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

export interface SlideItem {
  id: string;
  layout: SlideLayoutId;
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
  image?: SlideImageSpec;
  notes?: string;
}

export interface SlideDeckDocument {
  id: string;
  title: string;
  subtitle?: string;
  author?: string;
  templateId: SlideTemplateId;
  aspectRatio: '16:9';
  slides: SlideItem[];
  createdAt: string;
  updatedAt: string;
}

export type SlideAgentScope = 'single' | 'all';

export const SLIDE_LAYOUT_OPTIONS: Array<{
  id: SlideLayoutId;
  label: string;
  description: string;
}> = [
  { id: 'title', label: 'Cover', description: 'Hero title slide with subtitle & visual' },
  { id: 'bullets', label: 'Key Points', description: 'Structured talking points with takeaway' },
  { id: 'visual', label: 'Image & Copy', description: 'Split narrative paired with a hero image' },
  { id: 'two-column', label: 'Two Columns', description: 'Side-by-side themes or architecture split' },
  { id: 'metrics', label: 'KPI Metrics', description: 'Big quantitative figures with context' },
  { id: 'timeline', label: 'Roadmap', description: 'Phased execution timeline & milestones' },
  { id: 'comparison', label: 'Comparison', description: 'Structured side-by-side matrix' },
  { id: 'quote', label: 'Pull Quote', description: 'Editorial statement with attribution' },
  { id: 'closing', label: 'Closing', description: 'Next steps and final takeaway' },
];

const VALID_LAYOUTS = new Set<SlideLayoutId>([
  'title',
  'bullets',
  'visual',
  'two-column',
  'metrics',
  'timeline',
  'comparison',
  'quote',
  'closing',
]);

const VALID_IMAGE_POSITIONS = new Set<SlideImagePosition>(['right', 'left', 'background', 'top']);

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
        .slice(0, 6)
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
            .slice(0, 5)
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
        .slice(0, 5)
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
          .slice(0, 6)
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

  let image: SlideImageSpec | undefined;
  if (src.image && typeof src.image === 'object') {
    const img = src.image as Record<string, unknown>;
    const rawUrl = typeof img.url === 'string' ? img.url.trim() : '';
    const isSafeUrl =
      rawUrl.startsWith('/api/media/') ||
      rawUrl.startsWith('data:image/') ||
      rawUrl.startsWith('blob:') ||
      rawUrl.startsWith('https://') ||
      rawUrl.startsWith('http://');
    if (isSafeUrl && rawUrl.length <= 2_500_000) {
      const position: SlideImagePosition = VALID_IMAGE_POSITIONS.has(img.position as SlideImagePosition)
        ? (img.position as SlideImagePosition)
        : 'right';
      const fit: 'cover' | 'contain' = img.fit === 'contain' ? 'contain' : 'cover';
      image = {
        url: rawUrl,
        alt: cleanOptStr(img.alt, 140),
        caption: cleanOptStr(img.caption, 140),
        prompt: cleanOptStr(img.prompt, 260),
        position,
        fit,
      };
    }
  }

  return {
    id,
    layout,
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
    image,
    notes: cleanOptStr(src.notes, 600),
  };
}

export function sanitizeSlideDeck(
  raw: unknown,
  fallbackTitle = 'Untitled Presentation'
): SlideDeckDocument {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const now = new Date().toISOString();
  const rawSlides = Array.isArray(src.slides) ? src.slides.slice(0, 30) : [];
  const slides =
    rawSlides.length > 0
      ? rawSlides.map((s, idx) => sanitizeSlideItem(s, idx))
      : createStarterSlideDeck(fallbackTitle).slides;

  const templateId: SlideTemplateId = VALID_TEMPLATE_IDS.has(src.templateId as SlideTemplateId)
    ? (src.templateId as SlideTemplateId)
    : 'obsidian-executive';

  return {
    id:
      typeof src.id === 'string' && src.id.trim()
        ? src.id.trim().slice(0, 64)
        : makeSlideId('deck'),
    title: cleanStr(src.title, fallbackTitle, 110),
    subtitle: cleanOptStr(src.subtitle, 180),
    author: cleanOptStr(src.author, 80),
    templateId,
    aspectRatio: '16:9',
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
        callout: 'Use the AI Slide Agent below to rewrite or expand this slide anytime.',
        notes: 'Elaborate briefly on each bullet without reading verbatim.',
      };
  }
}

export function createStarterSlideDeck(
  title = 'Executive Strategy Deck',
  templateId: SlideTemplateId = 'obsidian-executive'
): SlideDeckDocument {
  const now = new Date().toISOString();
  return {
    id: makeSlideId('deck'),
    title,
    subtitle: 'Prepared with Lumina Slide Studio',
    author: 'Lumina Workspace',
    templateId,
    aspectRatio: '16:9',
    createdAt: now,
    updatedAt: now,
    slides: [
      {
        id: makeSlideId('s1'),
        layout: 'title',
        kicker: 'Strategic Briefing · 2026',
        title,
        subtitle: 'A structured narrative covering vision, measurable impact, and execution milestones.',
        notes: 'Open with the core thesis and frame the three decisions needed today.',
      },
      createSlideForLayout('visual', 1),
      createSlideForLayout('metrics', 2),
      createSlideForLayout('two-column', 3),
      createSlideForLayout('timeline', 4),
      createSlideForLayout('closing', 5),
    ],
  };
}
