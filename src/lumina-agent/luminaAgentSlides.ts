import { GoogleGenAI } from '@google/genai';
import { getAppSettings } from '../services/appSettingsStore.ts';
import type { AIProviderId } from '../types/lumina.ts';
import {
  makeSlideId,
  sanitizeSlideDeck,
  sanitizeSlideItem,
  type SlideAgentScope,
  type SlideDeckDocument,
  type SlideImagePosition,
  type SlideItem,
  type SlideLayoutId,
  type SlideReviewReport,
  type SlideTemplateId,
} from '../lumina-slides/slideTypes.ts';
import { buildEditorialSlideVisualUrl } from '../lumina-slides/utils/slideVisualArt.ts';
import { orchestrateMediaGeneration } from './luminaAgentMedia.ts';

export interface DetectedSlideDeckIntent {
  topic: string;
  slideCount: number;
  templateId?: SlideTemplateId;
}

const SLIDE_CREATION_VERB_RE =
  /\b(create|make|build|generate|design|draft|prepare|produce|write|put together|craft|give\s+me|need|want|export|turn\s+.+\s+into|convert\s+.+\s+to)\b/i;
const SLIDE_NOUN_RE =
  /\b(pdf|pdfs|slide|slides|slide\s*deck|deck|presentation|pitch\s*deck|keynote|powerpoint|pptx|pdf\s+report|pdf\s+document)\b/i;
const NON_CREATION_PDF_RE =
  /\b(upload|ingest|read|parse|extract|summarize\s+(this|the|my)\s+pdf|open\s+(this|the|my)\s+pdf|in\s+python|in\s+node|code\s+to\s+(parse|read|extract)|from\s+(this|the|my)\s+pdf)\b/i;

function pickTemplateFromPrompt(prompt: string): SlideTemplateId | undefined {
  const p = prompt.toLowerCase();
  if (/\b(swiss|minimal|clean|white)\b/.test(p)) return 'swiss-atelier';
  if (/\b(nordic|frost|scandinavian)\b/.test(p)) return 'nordic-frost';
  if (/\b(editorial|magazine|serif|paper|academic|research|thesis)\b/.test(p)) return 'editorial-broadsheet';
  if (/\b(keynote|ai|startup|saas|tech|software|product)\b/.test(p)) return 'midnight-keynote';
  if (/\b(blueprint|architecture|engineering|system)\b/.test(p)) return 'cobalt-blueprint';
  if (/\b(finance|investor|bank|wealth|revenue|ledger|q[1-4]|quarterly)\b/.test(p)) return 'emerald-ledger';
  if (/\b(luxury|gold|boardroom|royal|executive)\b/.test(p)) return 'royal-boardroom';
  if (/\b(creative|design|brand|agency|copper|warm)\b/.test(p)) return 'copper-foundry';
  if (/\b(code|developer|cli|terminal|devops)\b/.test(p)) return 'carbon-terminal';
  if (/\b(climate|green|nature|sustainability|energy)\b/.test(p)) return 'forest-summit';
  return undefined;
}

/**
 * Detects whether a user chat message is asking Lumina to create a PDF or slide deck presentation.
 */
export function detectSlideDeckIntent(prompt: string): DetectedSlideDeckIntent | null {
  const trimmed = prompt.trim();
  if (!trimmed) return null;

  const slashMatch = trimmed.match(/^\/(slides|slide|deck|pdf)\b\s*([\s\S]*)$/i);
  let body = trimmed;

  if (slashMatch) {
    body = slashMatch[2]?.trim() || 'Executive Presentation';
  } else {
    if (NON_CREATION_PDF_RE.test(trimmed)) return null;
    if (!SLIDE_CREATION_VERB_RE.test(trimmed) || !SLIDE_NOUN_RE.test(trimmed)) return null;
  }

  const countMatch = body.match(/\b(\d{1,2})\s*[-–]?\s*(slides?|pages?|cards?)\b/i);
  const parsedCount = countMatch ? parseInt(countMatch[1], 10) : 10;
  const slideCount = Math.max(3, Math.min(25, Number.isFinite(parsedCount) ? parsedCount : 10));

  const topic = body
    .replace(/\b\d{1,2}\s*[-–]?\s*(slides?|pages?|cards?)\b/gi, '')
    .replace(
      /^(please\s+)?(can\s+you\s+)?(create|make|build|generate|design|draft|prepare|produce|write|craft|give\s+me)\s+(me\s+)?(a\s+|an\s+)?/i,
      ''
    )
    .replace(/\b(pdf\s+report|pdf\s+document|pdf|slide\s*deck|slides|deck|presentation|pitch\s*deck|keynote|powerpoint|pptx)\b/gi, '')
    .replace(/^\s*(about|on|for|regarding|covering)\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  return {
    topic: topic || trimmed.slice(0, 140),
    slideCount,
    templateId: pickTemplateFromPrompt(trimmed),
  };
}

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  try {
    const parsed = JSON.parse(candidate.slice(start, end + 1));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

const GENERATE_DECK_SYSTEM_PROMPT = `You are a world-class Presentation Designer and Strategy Director.
Generate a complete, executive-ready slide deck strictly as a single valid JSON object (no markdown fences, no commentary outside JSON).

JSON schema:
{
  "title": "Concise Deck Title",
  "subtitle": "Short deck subtitle",
  "templateId": "obsidian-executive|swiss-atelier|nordic-frost|editorial-broadsheet|midnight-keynote|emerald-ledger|copper-foundry|cobalt-blueprint|ivory-monograph|carbon-terminal|royal-boardroom|sandstone-studio|monochrome-gallery|aurora-slate|forest-summit|terracotta-press|titanium-pro|velvet-plum|oceanic-strategy|graphite-minimal",
  "slides": [
    {
      "layout": "title|bullets|visual|chart|two-column|metrics|timeline|comparison|quote|closing",
      "section": "Optional short chapter name (e.g. Overview, Market, Architecture, Roadmap)",
      "kicker": "Short 2-4 word label",
      "title": "Crisp slide headline (max 9 words)",
      "subtitle": "Optional 1-sentence framing",
      "bullets": ["Concise point 1", "Concise point 2", "Concise point 3"],
      "callout": "Optional concise bottom takeaway",
      "imagePrompt": "Optional short editorial visual description for visual/title slides (no text overlays)",
      "imagePosition": "right|left|background|top",
      "chart": {
        "type": "bar|horizontal-bar|line|donut",
        "title": "Short Chart Title",
        "unit": "%|$|M|K|x",
        "data": [{ "label": "Q1", "value": 24 }, { "label": "Q2", "value": 46 }, { "label": "Q3", "value": 68 }, { "label": "Q4", "value": 92 }]
      },
      "metrics": [{ "value": "3.4x", "label": "Metric Name", "detail": "Short context" }],
      "columns": [
        { "heading": "Left Heading", "points": ["Point A", "Point B", "Point C"] },
        { "heading": "Right Heading", "points": ["Point A", "Point B", "Point C"] }
      ],
      "timeline": [{ "phase": "Q1", "title": "Milestone", "detail": "Short outcome" }],
      "comparison": {
        "leftHeader": "Current",
        "rightHeader": "Proposed",
        "rows": [{ "label": "Speed", "left": "Slow", "right": "Instant" }]
      },
      "quote": { "text": "Memorable insight", "author": "Name", "role": "Role" },
      "citation": "Optional concise source citation when derived from a paper or report",
      "notes": "1-2 sentence speaker note"
    }
  ]
}

DESIGN RULES:
- Slide 1 MUST use layout "title". Final slide MUST use layout "closing".
- Include 1-2 "chart" layout slides with realistic numeric data and 2-3 "visual" layout slides (with "imagePrompt") alongside "metrics", "two-column", "timeline", "comparison", "bullets", and "quote" for rich visual rhythm.
- Populate ONLY the structured fields matching each slide's chosen layout.
- Keep every slide crisp, scannable, and concrete with real domain substance (no generic filler, no walls of text).
- Generate the EXACT requested number of slides.`;

const UPDATE_SINGLE_SLIDE_PROMPT = `You are a Presentation Editor updating ONE specific slide inside an existing slide deck.
Return ONLY a valid JSON object (no markdown fences, no prose):
{
  "summary": "Short 5-10 word summary of what changed",
  "slide": {
    "layout": "title|bullets|visual|chart|two-column|metrics|timeline|comparison|quote|closing",
    "section": "...",
    "kicker": "...",
    "title": "...",
    "subtitle": "...",
    "bullets": [...],
    "callout": "...",
    "imagePrompt": "Optional visual description ONLY when user asks to add or change an image/visual",
    "imagePosition": "right|left|background|top",
    "chart": { "type": "bar|horizontal-bar|line|donut", "title": "...", "unit": "...", "data": [{ "label": "...", "value": 42 }] },
    "metrics": [...],
    "columns": [...],
    "timeline": [...],
    "comparison": {...},
    "quote": {...},
    "citation": "...",
    "notes": "..."
  }
}
Populate the fields matching the slide's layout cleanly and concisely.`;

const UPDATE_ALL_SLIDES_PROMPT = `You are a Presentation Director updating an ENTIRE slide deck based on the user's request.
You may rewrite slides, adjust tone, change layouts, add visuals ("visual" + "imagePrompt") or data charts ("chart"), generate speaker notes for every slide, add or remove slides, or update templateId when asked.
Return ONLY a valid JSON object (no markdown fences, no prose):
{
  "summary": "Short 5-12 word summary of the deck update",
  "deck": {
    "title": "...",
    "subtitle": "...",
    "templateId": "...",
    "slides": [ ... ]
  }
}
Every slide must follow the valid layout schema (title|bullets|visual|chart|two-column|metrics|timeline|comparison|quote|closing) with crisp, scannable content.`;

async function callOpenAiCompatibleJson(params: {
  url: string;
  apiKey: string;
  model: string;
  systemPrompt: string;
  userPrompt: string;
  maxTokens: number;
  engine: string;
}): Promise<{ json: Record<string, unknown>; engine: string } | null> {
  try {
    const res = await fetch(params.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.apiKey}`,
      },
      signal: AbortSignal.timeout(45000),
      body: JSON.stringify({
        model: params.model,
        max_tokens: params.maxTokens,
        temperature: 0.4,
        messages: [
          { role: 'system', content: params.systemPrompt },
          { role: 'user', content: params.userPrompt },
        ],
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const text = data.choices?.[0]?.message?.content;
    const parsed = text ? extractJsonObject(text) : null;
    return parsed ? { json: parsed, engine: params.engine } : null;
  } catch {
    return null;
  }
}

async function callAnthropicJson(params: {
  apiKey: string;
  model?: string;
  systemPrompt: string;
  userPrompt: string;
  maxTokens: number;
}): Promise<{ json: Record<string, unknown>; engine: string } | null> {
  try {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': params.apiKey,
        'anthropic-version': '2023-06-01',
      },
      signal: AbortSignal.timeout(45000),
      body: JSON.stringify({
        model: params.model && params.model.startsWith('claude-') ? params.model : 'claude-3-5-haiku-latest',
        max_tokens: params.maxTokens,
        system: params.systemPrompt,
        messages: [{ role: 'user', content: params.userPrompt }],
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { content?: { text?: string }[] };
    const text = data.content?.[0]?.text;
    const parsed = text ? extractJsonObject(text) : null;
    return parsed ? { json: parsed, engine: 'anthropic' } : null;
  } catch {
    return null;
  }
}

async function callGeminiJson(params: {
  apiKey: string;
  systemPrompt: string;
  userPrompt: string;
  maxTokens: number;
}): Promise<{ json: Record<string, unknown>; engine: string } | null> {
  try {
    if (!params.apiKey) return null;
    const ai = new GoogleGenAI({ apiKey: params.apiKey });
    for (const modelName of ['gemini-4-hydrogen', 'gemini-2.5-flash']) {
      try {
        const res = await ai.models.generateContent({
          model: modelName,
          contents: params.userPrompt,
          config: {
            systemInstruction: params.systemPrompt,
            temperature: 0.4,
            maxOutputTokens: params.maxTokens,
            responseMimeType: 'application/json',
          },
        });
        const parsed = res.text ? extractJsonObject(res.text) : null;
        if (parsed) return { json: parsed, engine: 'gemini' };
      } catch {
        // Try fallback Gemini model
      }
    }
    return null;
  } catch {
    return null;
  }
}

async function invokeMultiProviderSlideJson(params: {
  systemPrompt: string;
  userPrompt: string;
  maxTokens: number;
  preferredProvider?: AIProviderId;
  preferredModel?: string;
}): Promise<{ json: Record<string, unknown>; engine: string } | null> {
  const settings = getAppSettings();
  const keys = settings.apiKeys;
  const active = params.preferredProvider ?? settings.selectedProvider;

  const geminiKey =
    (process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
      ? process.env.GEMINI_API_KEY
      : '') ||
    keys.gemini ||
    '';
  const openAiKey = process.env.OPENAI_API_KEY || keys.openai || '';
  const anthropicKey = process.env.ANTHROPIC_API_KEY || keys.anthropic || '';
  const deepSeekKey = process.env.DEEPSEEK_API_KEY || keys.deepseek || '';
  const openRouterKey = process.env.OPENROUTER_API_KEY || keys.openrouter || '';

  const runners: Record<string, () => Promise<{ json: Record<string, unknown>; engine: string } | null>> = {
    anthropic: () =>
      anthropicKey
        ? callAnthropicJson({
            apiKey: anthropicKey,
            model: active === 'anthropic' ? params.preferredModel : undefined,
            systemPrompt: params.systemPrompt,
            userPrompt: params.userPrompt,
            maxTokens: params.maxTokens,
          })
        : Promise.resolve(null),
    openai: () =>
      openAiKey
        ? callOpenAiCompatibleJson({
            url: 'https://api.openai.com/v1/chat/completions',
            apiKey: openAiKey,
            model: active === 'openai' && params.preferredModel ? params.preferredModel : 'gpt-4.1-mini',
            systemPrompt: params.systemPrompt,
            userPrompt: params.userPrompt,
            maxTokens: params.maxTokens,
            engine: 'openai',
          })
        : Promise.resolve(null),
    gemini: () =>
      geminiKey
        ? callGeminiJson({
            apiKey: geminiKey,
            systemPrompt: params.systemPrompt,
            userPrompt: params.userPrompt,
            maxTokens: params.maxTokens,
          })
        : Promise.resolve(null),
    deepseek: () =>
      deepSeekKey
        ? callOpenAiCompatibleJson({
            url: 'https://api.deepseek.com/chat/completions',
            apiKey: deepSeekKey,
            model: active === 'deepseek' && params.preferredModel ? params.preferredModel : 'deepseek-chat',
            systemPrompt: params.systemPrompt,
            userPrompt: params.userPrompt,
            maxTokens: params.maxTokens,
            engine: 'deepseek',
          })
        : Promise.resolve(null),
    openrouter: () =>
      openRouterKey
        ? callOpenAiCompatibleJson({
            url: 'https://openrouter.ai/api/v1/chat/completions',
            apiKey: openRouterKey,
            model:
              active === 'openrouter' && params.preferredModel
                ? params.preferredModel
                : 'openrouter/free',
            systemPrompt: params.systemPrompt,
            userPrompt: params.userPrompt,
            maxTokens: params.maxTokens,
            engine: 'openrouter',
          })
        : Promise.resolve(null),
  };

  const order = Array.from(
    new Set([active, 'gemini', 'openai', 'anthropic', 'deepseek', 'openrouter'].filter((p) => p in runners))
  );

  for (const p of order) {
    const result = await runners[p]();
    if (result) return result;
  }
  return null;
}

/**
 * Generates a high-impact visual for a slide using native raster AI image APIs
 * (OpenAI / OpenRouter via Lumina Media Studio) when configured, and falls back
 * seamlessly to a bespoke template-matched editorial SVG artwork so every visual
 * renders crisply offline and in 1920x1080 PDF exports.
 */
export async function generateSlideImageWithAgent(params: {
  prompt: string;
  templateId?: SlideTemplateId;
  provider?: AIProviderId;
  model?: string;
}): Promise<{ url: string; alt: string; engine: string }> {
  const cleanPrompt = params.prompt.trim().slice(0, 420) || 'Executive strategic visual';
  const tplId: SlideTemplateId = params.templateId ?? 'obsidian-executive';
  const savedKeys = getAppSettings().apiKeys;
  const hasRasterKey = Boolean(
    process.env.OPENAI_API_KEY ||
      savedKeys.openai ||
      process.env.OPENROUTER_API_KEY ||
      savedKeys.openrouter
  );

  if (hasRasterKey) {
    try {
      const item = await orchestrateMediaGeneration({
        prompt: `${cleanPrompt}. Clean editorial presentation photography or architectural illustration, refined lighting, zero text overlays, zero watermarks.`,
        request: {
          kind: 'image',
          aspectRatio: '4:3',
          enginePreference: 'auto',
          count: 1,
        },
        provider: params.provider ?? getAppSettings().selectedProvider,
        model: params.model ?? getAppSettings().selectedModel,
        quality: 'medium',
      });
      if (item?.url) {
        return {
          url: item.url,
          alt: item.title || cleanPrompt.slice(0, 80),
          engine: item.engine || 'ai-image',
        };
      }
    } catch {
      // Fall back to bespoke editorial SVG artwork below
    }
  }

  return {
    url: buildEditorialSlideVisualUrl(cleanPrompt, tplId),
    alt: cleanPrompt.slice(0, 80),
    engine: 'editorial-vector',
  };
}

function normalizeImagePosition(raw: unknown, fallback: SlideImagePosition = 'right'): SlideImagePosition {
  if (raw === 'left' || raw === 'right' || raw === 'background' || raw === 'top') return raw;
  return fallback;
}

/**
 * Attaches crisp visuals to 'visual' slides (and any slide carrying an AI `imagePrompt`).
 * Uses up to 2 parallel native raster AI images when an image key is configured, and
 * template-harmonised editorial SVG art for remaining visual slots so generation stays fast.
 */
async function hydrateDeckSlideImages(
  deck: SlideDeckDocument,
  rawSlides: Array<Record<string, unknown>> | undefined,
  provider?: AIProviderId,
  model?: string
): Promise<SlideDeckDocument> {
  const savedKeys = getAppSettings().apiKeys;
  const hasRasterKey = Boolean(
    process.env.OPENAI_API_KEY ||
      savedKeys.openai ||
      process.env.OPENROUTER_API_KEY ||
      savedKeys.openrouter
  );

  let rasterBudget = hasRasterKey ? 2 : 0;

  const updatedSlides = await Promise.all(
    deck.slides.map(async (slide, idx) => {
      if (slide.image?.url) return slide;
      const raw = rawSlides?.[idx];
      const aiPrompt =
        typeof raw?.imagePrompt === 'string' && raw.imagePrompt.trim()
          ? raw.imagePrompt.trim()
          : '';
      const wantsVisual = slide.layout === 'visual' || Boolean(aiPrompt);
      if (!wantsVisual) return slide;

      const visualPrompt = aiPrompt || `${deck.title}: ${slide.title}`;
      const pos = normalizeImagePosition(
        raw?.imagePosition,
        slide.layout === 'title' ? 'background' : idx % 2 === 1 ? 'right' : 'left'
      );

      if (rasterBudget > 0) {
        rasterBudget -= 1;
        const generated = await generateSlideImageWithAgent({
          prompt: visualPrompt,
          templateId: deck.templateId,
          provider,
          model,
        });
        return {
          ...slide,
          image: {
            url: generated.url,
            alt: generated.alt,
            prompt: visualPrompt,
            position: pos,
            fit: 'cover' as const,
          },
        };
      }

      return {
        ...slide,
        image: {
          url: buildEditorialSlideVisualUrl(visualPrompt, deck.templateId),
          alt: slide.title,
          prompt: visualPrompt,
          position: pos,
          fit: 'cover' as const,
        },
      };
    })
  );

  return { ...deck, slides: updatedSlides };
}

function toTitleCase(input: string): string {
  const clean = input.replace(/\s+/g, ' ').trim();
  if (!clean) return 'Strategic Presentation';
  return clean
    .split(' ')
    .slice(0, 8)
    .map((w) => (w.length > 0 ? w[0].toUpperCase() + w.slice(1) : w))
    .join(' ');
}

/**
 * Deterministic offline fallback so Slide Studio works cleanly even without an active API key.
 */
function buildDeterministicFallbackDeck(
  topic: string,
  slideCount: number,
  templateId?: SlideTemplateId
): SlideDeckDocument {
  const title = toTitleCase(topic);
  const chosenTemplate: SlideTemplateId = templateId ?? pickTemplateFromPrompt(topic) ?? 'obsidian-executive';
  const clamped = Math.max(3, Math.min(25, slideCount));
  const now = new Date().toISOString();

  const middleBlueprints: Array<(idx: number) => SlideItem> = [
    (i) => ({
      id: makeSlideId(`s${i}`),
      layout: 'visual',
      kicker: 'Executive Context',
      title: `Why ${title} Matters Now`,
      subtitle: 'Core drivers shaping strategy and execution across the landscape.',
      bullets: [
        `Establish a clear baseline for ${title} aligned with measurable outcomes.`,
        'Eliminate manual bottlenecks through focused workflow design and automation.',
        'Prioritize high-leverage initiatives that compound value over the next 12 months.',
      ],
      callout: `Focused execution on ${title} delivers faster time-to-value with lower operational risk.`,
      image: {
        url: buildEditorialSlideVisualUrl(`${title} architecture vision`, chosenTemplate),
        alt: `${title} visual overview`,
        prompt: `${title} strategic architecture visual`,
        position: 'right',
        fit: 'cover',
      },
      notes: 'Anchor the room on why acting now creates a durable advantage.',
    }),
    (i) => ({
      id: makeSlideId(`s${i}`),
      layout: 'metrics',
      kicker: 'Performance Snapshot',
      title: 'Key Benchmarks & Target Impact',
      subtitle: `Quantified indicators guiding ${title} decisions.`,
      metrics: [
        { value: '3.2×', label: 'Throughput Gain', detail: 'Projected velocity improvement' },
        { value: '99.2%', label: 'Reliability Target', detail: 'Measured across core workflows' },
        { value: '42%', label: 'Cost Efficiency', detail: 'Reduction in operational overhead' },
      ],
      callout: 'Refine any figure directly on the slide or with the AI bar below.',
      notes: 'Walk through each figure and link it directly to operational priorities.',
    }),
    (i) => ({
      id: makeSlideId(`s${i}`),
      layout: 'two-column',
      kicker: 'Strategic Shift',
      title: 'Current Constraints vs. Future State',
      columns: [
        {
          heading: 'Legacy Bottlenecks',
          points: [
            'Siloed knowledge and inconsistent review cycles.',
            'Slow iteration loops between insight and delivery.',
            'Fragmented ownership across key deliverables.',
          ],
        },
        {
          heading: 'Target Operating Model',
          points: [
            `Unified end-to-end execution framework for ${title}.`,
            'Rapid visual synthesis with live stakeholder feedback.',
            'Clear accountability tied to quarterly milestones.',
          ],
        },
      ],
      notes: 'Contrast legacy friction with the streamlined future state.',
    }),
    (i) => ({
      id: makeSlideId(`s${i}`),
      layout: 'timeline',
      kicker: 'Execution Roadmap',
      title: 'Phased Rollout Plan',
      timeline: [
        { phase: 'Phase 1', title: 'Discovery & Scope', detail: 'Audit baselines, define KPIs, and align stakeholders.' },
        { phase: 'Phase 2', title: 'Pilot Build', detail: 'Validate core capabilities with an early adopter cohort.' },
        { phase: 'Phase 3', title: 'Optimization', detail: 'Refine performance, governance, and reporting cadence.' },
        { phase: 'Phase 4', title: 'Full Scale', detail: 'Expand organization-wide with ongoing enablement.' },
      ],
      notes: 'Highlight key decision gates between each phase.',
    }),
    (i) => ({
      id: makeSlideId(`s${i}`),
      layout: 'comparison',
      kicker: 'Decision Matrix',
      title: 'Evaluating Strategic Options',
      comparison: {
        leftHeader: 'Status Quo',
        rightHeader: 'Recommended Path',
        rows: [
          { label: 'Delivery Speed', left: 'Multi-week cycles', right: 'Same-day turnaround' },
          { label: 'Scalability', left: 'Linear headcount cost', right: 'Repeatable templates' },
          { label: 'Consistency', left: 'Ad-hoc formatting', right: 'Unified design system' },
          { label: 'Governance', left: 'Reactive audits', right: 'Built-in traceability' },
        ],
      },
      notes: 'Focus on speed and repeatability as the decisive differentiators.',
    }),
    (i) => ({
      id: makeSlideId(`s${i}`),
      layout: 'quote',
      kicker: 'Core Principle',
      title: 'Design for Clarity and Action',
      quote: {
        text: `Winning with ${title} comes down to turning complex insight into clear, repeatable execution that every team can trust.`,
        author: 'Strategy & Product Desk',
        role: `${title} Initiative`,
      },
      notes: 'Use this pause slide to transition into recommendations.',
    }),
  ];

  const slides: SlideItem[] = [
    {
      id: makeSlideId('s1'),
      layout: 'title',
      kicker: `Presentation · ${new Date().getFullYear()}`,
      title,
      subtitle: `A ${clamped}-slide structured briefing covering vision, benchmarks, trade-offs, and execution roadmap.`,
      image: {
        url: buildEditorialSlideVisualUrl(`${title} cover orbital`, chosenTemplate),
        alt: `${title} cover visual`,
        prompt: `${title} cover visual`,
        position: 'right',
        fit: 'cover',
      },
      notes: `Welcome stakeholders and introduce the goals for ${title}.`,
    },
  ];

  const middleCount = Math.max(1, clamped - 2);
  for (let m = 0; m < middleCount; m++) {
    const bp = middleBlueprints[m % middleBlueprints.length];
    const slide = bp(m + 2);
    if (m >= middleBlueprints.length) {
      slide.kicker = `Deep Dive ${String(m + 1).padStart(2, '0')}`;
      slide.title = `${slide.title} (Part ${Math.floor(m / middleBlueprints.length) + 1})`;
    }
    slides.push(slide);
  }

  slides.push({
    id: makeSlideId(`s${clamped}`),
    layout: 'closing',
    kicker: 'Immediate Next Steps',
    title: `Advancing ${title}`,
    subtitle: 'Confirm owners, lock Phase 1 milestones, and begin execution.',
    bullets: [
      'Sign off on scope, success criteria, and resource allocation.',
      'Kick off Phase 1 pilot and establish weekly progress checkpoints.',
      'Review initial metrics at Day 30 and prepare scale-up decision.',
    ],
    callout: 'Questions, Discussion & Decision Sign-Off',
    notes: 'Close by confirming next meeting date and named owners.',
  });

  return {
    id: makeSlideId('deck'),
    title,
    subtitle: `${clamped} slides · Prepared with Lumina Slide Studio`,
    author: 'Lumina Workspace',
    templateId: chosenTemplate,
    aspectRatio: '16:9',
    slides,
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Generates a full presentation slide deck using the active AI provider (with offline fallback)
 * and hydrates visual slides with bespoke artwork or native AI images.
 */
export async function generateSlideDeckWithAgent(params: {
  prompt: string;
  slideCount?: number;
  templateId?: SlideTemplateId;
  provider?: AIProviderId;
  model?: string;
}): Promise<{ deck: SlideDeckDocument; engine: string }> {
  const slideCount = Math.max(3, Math.min(25, Math.round(params.slideCount ?? 10)));
  const preferredTemplate = params.templateId ?? pickTemplateFromPrompt(params.prompt);
  const maxTokens = Math.min(7200, Math.max(2400, slideCount * 330));

  const userPrompt = [
    `Topic & Requirements: ${params.prompt}`,
    `Exact number of slides required: ${slideCount}`,
    preferredTemplate
      ? `Preferred templateId: ${preferredTemplate}`
      : 'Choose the single best matching templateId from the allowed list.',
    'Ensure Slide 1 is layout "title" and the final slide is layout "closing", with 2-4 "visual" layout slides carrying concise "imagePrompt" fields alongside metrics, comparison, timeline, and two-column slides.',
  ].join('\n');

  const res = await invokeMultiProviderSlideJson({
    systemPrompt: GENERATE_DECK_SYSTEM_PROMPT,
    userPrompt,
    maxTokens,
    preferredProvider: params.provider,
    preferredModel: params.model,
  });

  if (res?.json && Array.isArray(res.json.slides) && res.json.slides.length > 0) {
    const rawSlides = res.json.slides.filter(
      (s): s is Record<string, unknown> => Boolean(s && typeof s === 'object')
    );
    const sanitized = sanitizeSlideDeck(
      {
        ...res.json,
        templateId: preferredTemplate ?? res.json.templateId,
      },
      toTitleCase(params.prompt)
    );
    const hydrated = await hydrateDeckSlideImages(sanitized, rawSlides, params.provider, params.model);
    return { deck: hydrated, engine: res.engine };
  }

  return {
    deck: buildDeterministicFallbackDeck(params.prompt, slideCount, preferredTemplate),
    engine: 'local',
  };
}

const WANTS_IMAGE_RE =
  /\b(image|photo|picture|visual|illustration|artwork|graphic|diagram|background|banner)\b/i;

async function applyDeterministicLocalUpdate(
  deck: SlideDeckDocument,
  instruction: string,
  scope: SlideAgentScope,
  activeSlideIndex: number,
  provider?: AIProviderId,
  model?: string
): Promise<{ deck: SlideDeckDocument; summary: string }> {
  const lower = instruction.toLowerCase();
  const nextTemplate = pickTemplateFromPrompt(instruction);
  const updatedAt = new Date().toISOString();

  if (scope === 'single') {
    const idx = Math.max(0, Math.min(deck.slides.length - 1, activeSlideIndex));
    const current = deck.slides[idx];
    let layout: SlideLayoutId = current.layout;
    if (/\b(metric|kpi|stat|number)\b/.test(lower)) layout = 'metrics';
    else if (/\b(timeline|roadmap|phase|milestone)\b/.test(lower)) layout = 'timeline';
    else if (/\b(compare|comparison|table|matrix|vs)\b/.test(lower)) layout = 'comparison';
    else if (/\b(two.?col|split|columns)\b/.test(lower)) layout = 'two-column';
    else if (/\b(quote|testimonial)\b/.test(lower)) layout = 'quote';
    else if (WANTS_IMAGE_RE.test(lower)) layout = current.layout === 'title' ? 'title' : 'visual';

    let nextImage = current.image;
    if (/\b(remove|delete|clear)\s+(the\s+)?(image|photo|visual|picture)\b/.test(lower)) {
      nextImage = undefined;
      if (layout === 'visual') layout = 'bullets';
    } else if (WANTS_IMAGE_RE.test(lower)) {
      const pos: SlideImagePosition = /\bbackground|backdrop\b/.test(lower)
        ? 'background'
        : /\bleft\b/.test(lower)
          ? 'left'
          : /\btop|banner\b/.test(lower)
            ? 'top'
            : 'right';
      const gen = await generateSlideImageWithAgent({
        prompt: `${current.title} — ${instruction}`,
        templateId: deck.templateId,
        provider,
        model,
      });
      nextImage = {
        url: gen.url,
        alt: gen.alt,
        prompt: instruction,
        position: pos,
        fit: 'cover',
      };
    }

    const updatedSlide: SlideItem = {
      ...current,
      layout,
      image: nextImage,
      callout: !WANTS_IMAGE_RE.test(lower) && instruction.length <= 160 ? instruction : current.callout,
      metrics:
        layout === 'metrics' && !current.metrics
          ? [
              { value: '3.5×', label: 'Efficiency', detail: 'Improved team output' },
              { value: '98%', label: 'Quality', detail: 'Verified benchmark' },
              { value: '45%', label: 'Time Saved', detail: 'Faster turnaround' },
            ]
          : current.metrics,
      timeline:
        layout === 'timeline' && !current.timeline
          ? [
              { phase: 'Q1', title: 'Align', detail: 'Define scope and baseline KPIs.' },
              { phase: 'Q2', title: 'Build', detail: 'Deliver core capabilities.' },
              { phase: 'Q3', title: 'Scale', detail: 'Roll out across teams.' },
              { phase: 'Q4', title: 'Optimize', detail: 'Measure and compound impact.' },
            ]
          : current.timeline,
    };

    const slides = deck.slides.map((s, i) => (i === idx ? updatedSlide : s));
    return {
      deck: { ...deck, slides, updatedAt },
      summary: WANTS_IMAGE_RE.test(lower)
        ? `Updated visual on Slide ${idx + 1}.`
        : `Updated Slide ${idx + 1} (${layout} layout).`,
    };
  }

  if (WANTS_IMAGE_RE.test(lower)) {
    const slides = deck.slides.map((s, i) => {
      if (s.image?.url) return s;
      if (i === 0 || s.layout === 'bullets' || s.layout === 'visual') {
        return {
          ...s,
          layout: s.layout === 'bullets' ? ('visual' as SlideLayoutId) : s.layout,
          image: {
            url: buildEditorialSlideVisualUrl(`${deck.title} ${s.title}`, deck.templateId),
            alt: s.title,
            prompt: `${deck.title}: ${s.title}`,
            position: (i % 2 === 0 ? 'right' : 'left') as SlideImagePosition,
            fit: 'cover' as const,
          },
        };
      }
      return s;
    });
    return {
      deck: { ...deck, templateId: nextTemplate ?? deck.templateId, slides, updatedAt },
      summary: `Added visuals across key slides in "${deck.title}".`,
    };
  }

  return {
    deck: {
      ...deck,
      templateId: nextTemplate ?? deck.templateId,
      updatedAt,
    },
    summary: nextTemplate
      ? `Applied ${nextTemplate} template across all ${deck.slides.length} slides.`
      : 'Configure an AI provider key in Settings to rewrite the entire deck with AI.',
  };
}

/**
 * Updates either a single slide or the entire slide deck via the active AI provider,
 * including automatic image generation/removal when visual changes are requested.
 */
export async function updateSlideDeckWithAgent(params: {
  deck: SlideDeckDocument;
  instruction: string;
  scope: SlideAgentScope;
  activeSlideIndex: number;
  provider?: AIProviderId;
  model?: string;
}): Promise<{ deck: SlideDeckDocument; summary: string; engine: string }> {
  const cleanDeck = sanitizeSlideDeck(params.deck);
  const idx = Math.max(0, Math.min(cleanDeck.slides.length - 1, params.activeSlideIndex));
  const now = new Date().toISOString();
  const wantsImage = WANTS_IMAGE_RE.test(params.instruction);

  if (params.scope === 'single') {
    const targetSlide = cleanDeck.slides[idx];
    const outline = cleanDeck.slides
      .map((s, i) => `${i + 1}. [${s.layout}] ${s.title}`)
      .join('\n');

    // Strip huge base64 data URLs before sending JSON to LLM so token usage stays tiny
    const compactTarget = {
      ...targetSlide,
      image: targetSlide.image
        ? {
            alt: targetSlide.image.alt,
            position: targetSlide.image.position,
            caption: targetSlide.image.caption,
          }
        : undefined,
    };

    const userPrompt = [
      `Deck Title: ${cleanDeck.title}`,
      `Deck Outline:\n${outline}`,
      `Target Slide (#${idx + 1} of ${cleanDeck.slides.length}) JSON:\n${JSON.stringify(compactTarget, null, 2)}`,
      `User Request for Slide #${idx + 1}: ${params.instruction}`,
    ].join('\n\n');

    const res = await invokeMultiProviderSlideJson({
      systemPrompt: UPDATE_SINGLE_SLIDE_PROMPT,
      userPrompt,
      maxTokens: 1400,
      preferredProvider: params.provider,
      preferredModel: params.model,
    });

    if (res?.json?.slide && typeof res.json.slide === 'object') {
      const rawSlide = res.json.slide as Record<string, unknown>;
      const updatedSlide = sanitizeSlideItem({ ...rawSlide, id: targetSlide.id }, idx);

      // Preserve existing image unless user explicitly requested a new visual or removal
      if (/\b(remove|delete|clear)\s+(the\s+)?(image|photo|visual|picture)\b/i.test(params.instruction)) {
        updatedSlide.image = undefined;
      } else if (
        (typeof rawSlide.imagePrompt === 'string' && rawSlide.imagePrompt.trim()) ||
        wantsImage
      ) {
        const promptForImg =
          (typeof rawSlide.imagePrompt === 'string' && rawSlide.imagePrompt.trim()) ||
          `${updatedSlide.title} — ${params.instruction}`;
        const gen = await generateSlideImageWithAgent({
          prompt: promptForImg,
          templateId: cleanDeck.templateId,
          provider: params.provider,
          model: params.model,
        });
        updatedSlide.image = {
          url: gen.url,
          alt: gen.alt,
          prompt: promptForImg,
          position: normalizeImagePosition(rawSlide.imagePosition, targetSlide.image?.position ?? 'right'),
          fit: targetSlide.image?.fit ?? 'cover',
        };
      } else if (!updatedSlide.image && targetSlide.image) {
        updatedSlide.image = targetSlide.image;
      }

      const slides = cleanDeck.slides.map((s, i) => (i === idx ? updatedSlide : s));
      return {
        deck: { ...cleanDeck, slides, updatedAt: now },
        summary:
          typeof res.json.summary === 'string' && res.json.summary.trim()
            ? res.json.summary.trim()
            : `Updated Slide ${idx + 1}`,
        engine: res.engine,
      };
    }

    const fallback = await applyDeterministicLocalUpdate(
      cleanDeck,
      params.instruction,
      'single',
      idx,
      params.provider,
      params.model
    );
    return { ...fallback, engine: 'local' };
  }

  // Whole-deck update (strip large data URLs before sending to LLM, then re-attach by index/id)
  const compactDeck = {
    title: cleanDeck.title,
    subtitle: cleanDeck.subtitle,
    templateId: cleanDeck.templateId,
    slides: cleanDeck.slides.map((s) => ({
      ...s,
      image: s.image ? { alt: s.image.alt, position: s.image.position } : undefined,
    })),
  };
  const userPrompt = [
    `Current Deck JSON (${cleanDeck.slides.length} slides):\n${JSON.stringify(compactDeck)}`,
    `User Request for Entire Deck: ${params.instruction}`,
  ].join('\n\n');

  const res = await invokeMultiProviderSlideJson({
    systemPrompt: UPDATE_ALL_SLIDES_PROMPT,
    userPrompt,
    maxTokens: Math.min(7200, Math.max(3200, cleanDeck.slides.length * 360)),
    preferredProvider: params.provider,
    preferredModel: params.model,
  });

  const candidateDeck =
    res?.json?.deck && typeof res.json.deck === 'object'
      ? (res.json.deck as Record<string, unknown>)
      : res?.json && Array.isArray(res.json.slides)
        ? res.json
        : null;

  if (candidateDeck && Array.isArray(candidateDeck.slides) && candidateDeck.slides.length > 0) {
    const rawSlides = candidateDeck.slides.filter(
      (s): s is Record<string, unknown> => Boolean(s && typeof s === 'object')
    );
    const baseDeck = sanitizeSlideDeck(
      {
        ...cleanDeck,
        ...candidateDeck,
        id: cleanDeck.id,
        createdAt: cleanDeck.createdAt,
        updatedAt: now,
      },
      cleanDeck.title
    );

    // Re-attach existing images where preserved by slide id or index
    const mergedImages: SlideDeckDocument = {
      ...baseDeck,
      slides: baseDeck.slides.map((s, i) => {
        if (s.image?.url) return s;
        const prev = cleanDeck.slides.find((p) => p.id === s.id) ?? cleanDeck.slides[i];
        return prev?.image ? { ...s, image: prev.image } : s;
      }),
    };

    const hydrated = await hydrateDeckSlideImages(
      mergedImages,
      rawSlides,
      params.provider,
      params.model
    );

    return {
      deck: hydrated,
      summary:
        typeof res?.json?.summary === 'string' && res.json.summary.trim()
          ? res.json.summary.trim()
          : `Updated all ${hydrated.slides.length} slides`,
      engine: res?.engine ?? 'ai',
    };
  }

  const fallback = await applyDeterministicLocalUpdate(
    cleanDeck,
    params.instruction,
    'all',
    idx,
    params.provider,
    params.model
  );
  return { ...fallback, engine: 'local' };
}

const REVIEW_DECK_SYSTEM_PROMPT = `You are an executive Presentation Coach reviewing a slide deck for clarity, pacing, narrative arc, and visual punch.
Return ONLY a valid JSON object (no markdown fences):
{
  "overallFeedback": "2-3 crisp sentences evaluating the deck story arc and audience readiness.",
  "estimatedMinutes": 8,
  "strengths": ["Concrete strength 1", "Concrete strength 2"],
  "suggestions": [
    {
      "slideIndex": 0,
      "slideTitle": "Slide title",
      "issue": "Specific, actionable flaw (e.g. too dense, vague claim, missing data)",
      "fixInstruction": "Exact 1-sentence instruction that can be sent directly to the Slide Editor to fix it"
    }
  ]
}
Keep suggestions focused on the 3-6 highest-impact improvements.`;

function buildLocalDeckReview(deck: SlideDeckDocument): SlideReviewReport {
  const suggestions: SlideReviewReport['suggestions'] = [];
  const layoutSet = new Set(deck.slides.map((s) => s.layout));

  deck.slides.forEach((s, idx) => {
    const bulletChars = (s.bullets ?? []).join(' ').length;
    if ((s.bullets?.length ?? 0) >= 5 || bulletChars > 460) {
      suggestions.push({
        slideIndex: idx,
        slideTitle: s.title,
        issue: 'High text density may slow down audience comprehension.',
        fixInstruction: 'Tighten this slide into 3 crisp, executive-ready points under 16 words each.',
      });
    } else if (!s.notes || s.notes.trim().length < 12) {
      suggestions.push({
        slideIndex: idx,
        slideTitle: s.title,
        issue: 'Missing presenter talking points.',
        fixInstruction: 'Add concise 2-sentence speaker notes to guide delivery on this slide.',
      });
    }
  });

  if (!layoutSet.has('chart') && !layoutSet.has('metrics') && deck.slides.length >= 4) {
    const targetIdx = Math.min(2, deck.slides.length - 1);
    suggestions.unshift({
      slideIndex: targetIdx,
      slideTitle: deck.slides[targetIdx].title,
      issue: 'Deck lacks quantitative proof points or a visual data chart.',
      fixInstruction: 'Convert this slide into a clear data chart or 3 concrete KPI metrics.',
    });
  }

  return {
    overallFeedback: `"${deck.title}" spans ${deck.slides.length} slides across ${layoutSet.size} layout types. Tightening dense copy and anchoring claims with data visuals will sharpen executive impact.`,
    estimatedMinutes: Math.max(2, Math.round(deck.slides.length * 0.9)),
    strengths: [
      `Clear ${deck.slides.length}-slide structure with defined opening and closing beats.`,
      `${layoutSet.size} distinct visual layouts maintain pacing across the deck.`,
    ],
    suggestions: suggestions.slice(0, 6),
  };
}

/**
 * Reviews a slide deck for pacing, narrative flow, and actionable slide-level fixes.
 */
export async function reviewSlideDeckWithAgent(params: {
  deck: SlideDeckDocument;
  provider?: AIProviderId;
  model?: string;
}): Promise<{ report: SlideReviewReport; engine: string }> {
  const cleanDeck = sanitizeSlideDeck(params.deck);
  const compactOutline = cleanDeck.slides.map((s, idx) => ({
    slideIndex: idx,
    layout: s.layout,
    title: s.title,
    subtitle: s.subtitle,
    bulletCount: s.bullets?.length ?? 0,
    bulletsPreview: s.bullets?.slice(0, 5),
    hasImage: Boolean(s.image?.url),
    hasChart: Boolean(s.chart),
    hasNotes: Boolean(s.notes?.trim()),
  }));

  const res = await invokeMultiProviderSlideJson({
    systemPrompt: REVIEW_DECK_SYSTEM_PROMPT,
    userPrompt: `Deck Title: ${cleanDeck.title}\nSlides (${cleanDeck.slides.length}):\n${JSON.stringify(compactOutline)}`,
    maxTokens: 1600,
    preferredProvider: params.provider,
    preferredModel: params.model,
  });

  if (res?.json && typeof res.json.overallFeedback === 'string') {
    const rawSuggestions = Array.isArray(res.json.suggestions) ? res.json.suggestions : [];
    const suggestions = rawSuggestions
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .slice(0, 6)
      .map((item) => {
        const rawIdx = Math.round(Number(item.slideIndex) || 0);
        const slideIndex = Math.max(0, Math.min(cleanDeck.slides.length - 1, rawIdx));
        return {
          slideIndex,
          slideTitle:
            typeof item.slideTitle === 'string' && item.slideTitle.trim()
              ? item.slideTitle.trim().slice(0, 100)
              : cleanDeck.slides[slideIndex]?.title || `Slide ${slideIndex + 1}`,
          issue:
            typeof item.issue === 'string' && item.issue.trim()
              ? item.issue.trim().slice(0, 200)
              : 'Could be tightened for clearer executive impact.',
          fixInstruction:
            typeof item.fixInstruction === 'string' && item.fixInstruction.trim()
              ? item.fixInstruction.trim().slice(0, 220)
              : 'Make this slide sharper, more scannable, and action-oriented.',
        };
      });

    const strengths = Array.isArray(res.json.strengths)
      ? res.json.strengths
          .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
          .slice(0, 4)
      : ['Well-structured deck narrative.'];

    return {
      report: {
        overallFeedback: res.json.overallFeedback.trim().slice(0, 500),
        estimatedMinutes: Math.max(
          1,
          Math.min(60, Math.round(Number(res.json.estimatedMinutes) || cleanDeck.slides.length * 0.9))
        ),
        strengths,
        suggestions,
      },
      engine: res.engine,
    };
  }

  return { report: buildLocalDeckReview(cleanDeck), engine: 'local' };
}

/**
 * Converts a research paper, chat thread, or raw notes into a cited presentation deck.
 */
export async function generateDeckFromSourceWithAgent(params: {
  sourceTitle: string;
  sourceText: string;
  citationLabel?: string;
  slideCount?: number;
  templateId?: SlideTemplateId;
  provider?: AIProviderId;
  model?: string;
}): Promise<{ deck: SlideDeckDocument; engine: string }> {
  const cleanTitle = params.sourceTitle.trim().slice(0, 140) || 'Research Briefing';
  const excerpt = params.sourceText.replace(/\s+/g, ' ').trim().slice(0, 9000);
  const cite = params.citationLabel?.trim().slice(0, 120) || cleanTitle;

  const combinedPrompt = [
    `Transform the following source material into a clear, cited presentation titled "${cleanTitle}".`,
    `Place "${cite}" in the "citation" field of content slides grounded in this material.`,
    `Source Material:\n${excerpt}`,
  ].join('\n\n');

  const result = await generateSlideDeckWithAgent({
    prompt: combinedPrompt,
    slideCount: params.slideCount ?? 10,
    templateId: params.templateId,
    provider: params.provider,
    model: params.model,
  });

  // Ensure source citation is stamped cleanly on content slides if omitted
  const citedSlides = result.deck.slides.map((s, idx) =>
    idx > 0 && !s.citation ? { ...s, citation: `Source: ${cite}` } : s
  );

  return {
    deck: {
      ...result.deck,
      title: result.deck.title || cleanTitle,
      slides: citedSlides,
    },
    engine: result.engine,
  };
}

