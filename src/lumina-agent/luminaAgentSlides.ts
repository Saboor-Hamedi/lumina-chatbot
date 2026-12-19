import { GoogleGenAI } from '@google/genai';
import { getAppSettings } from '../services/appSettingsStore.ts';
import type { AIProviderId } from '../types/lumina.ts';
import {
  makeSlideId,
  sanitizeSlideDeck,
  sanitizeSlideItem,
  type SlideAgentScope,
  type SlideDeckDocument,
  type SlideItem,
  type SlideLayoutId,
  type SlideTemplateId,
} from '../lumina-slides/slideTypes.ts';

export interface DetectedSlideDeckIntent {
  topic: string;
  slideCount: number;
  templateId?: SlideTemplateId;
}

const SLIDE_CREATION_VERB_RE =
  /\b(create|make|build|generate|design|draft|prepare|produce|write|put together|craft)\b/i;
const SLIDE_NOUN_RE =
  /\b(pdf|pdfs|slide|slides|slide\s*deck|deck|presentation|pitch\s*deck|keynote|powerpoint|pptx)\b/i;
const NON_CREATION_PDF_RE =
  /\b(upload|ingest|read|parse|extract|summarize\s+(this|the|my)\s+pdf|open\s+(this|the|my)\s+pdf|in\s+python|in\s+node|code\s+to\s+(parse|read|extract))\b/i;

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
    .replace(/^(please\s+)?(create|make|build|generate|design|draft|prepare|produce|write|craft)\s+(me\s+)?(a\s+|an\s+)?/i, '')
    .replace(/\b(pdf|slide\s*deck|slides|deck|presentation|pitch\s*deck|keynote|powerpoint|pptx)\b/gi, '')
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
      "layout": "title|bullets|two-column|metrics|timeline|comparison|quote|closing",
      "kicker": "Short 2-4 word label",
      "title": "Crisp slide headline (max 9 words)",
      "subtitle": "Optional 1-sentence framing",
      "bullets": ["Concise point 1", "Concise point 2", "Concise point 3"],
      "callout": "Optional concise bottom takeaway",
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
      "notes": "1-2 sentence speaker note"
    }
  ]
}

DESIGN RULES:
- Slide 1 MUST use layout "title". Final slide MUST use layout "closing".
- Vary middle slide layouts deliberately across "bullets", "metrics", "two-column", "timeline", "comparison", and "quote" so the presentation looks bespoke and visually rhythmic.
- Populate ONLY the structured fields matching each slide's chosen layout (e.g. "metrics" for metrics slides, "columns" for two-column, "timeline" for timeline, "comparison" for comparison, "quote" for quote, "bullets" for bullets/closing).
- Keep every slide crisp, scannable, and concrete with real domain substance (no generic filler, no walls of text).
- Generate the EXACT requested number of slides.`;

const UPDATE_SINGLE_SLIDE_PROMPT = `You are a Presentation Editor updating ONE specific slide inside an existing slide deck.
Return ONLY a valid JSON object (no markdown fences, no prose):
{
  "summary": "Short 5-10 word summary of what changed",
  "slide": {
    "layout": "title|bullets|two-column|metrics|timeline|comparison|quote|closing",
    "kicker": "...",
    "title": "...",
    "subtitle": "...",
    "bullets": [...],
    "callout": "...",
    "metrics": [...],
    "columns": [...],
    "timeline": [...],
    "comparison": {...},
    "quote": {...},
    "notes": "..."
  }
}
Populate the fields matching the slide's layout cleanly and concisely.`;

const UPDATE_ALL_SLIDES_PROMPT = `You are a Presentation Director updating an ENTIRE slide deck based on the user's request.
You may rewrite slides, adjust tone, change layouts, add or remove slides, or update templateId when asked.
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
Every slide must follow the valid layout schema (title|bullets|two-column|metrics|timeline|comparison|quote|closing) with crisp, scannable content.`;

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
    const res = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: params.userPrompt,
      config: {
        systemInstruction: params.systemPrompt,
        temperature: 0.4,
        maxOutputTokens: params.maxTokens,
        responseMimeType: 'application/json',
      },
    });
    const parsed = res.text ? extractJsonObject(res.text) : null;
    return parsed ? { json: parsed, engine: 'gemini' } : null;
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
            url: 'https://api.deepseek.com/v1/chat/completions',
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
      layout: 'bullets',
      kicker: 'Executive Context',
      title: `Why ${title} Matters Now`,
      subtitle: 'Core drivers shaping strategy and execution across the landscape.',
      bullets: [
        `Establish a clear baseline for ${title} aligned with measurable outcomes.`,
        'Eliminate manual bottlenecks through focused workflow design and automation.',
        'Prioritize high-leverage initiatives that compound value over the next 12 months.',
      ],
      callout: `Focused execution on ${title} delivers faster time-to-value with lower operational risk.`,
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
      callout: 'Replace placeholders with live internal metrics using the AI Slide Agent.',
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
 * Generates a full presentation slide deck using the active AI provider (with offline fallback).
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
  const maxTokens = Math.min(7200, Math.max(2400, slideCount * 320));

  const userPrompt = [
    `Topic & Requirements: ${params.prompt}`,
    `Exact number of slides required: ${slideCount}`,
    preferredTemplate ? `Preferred templateId: ${preferredTemplate}` : 'Choose the single best matching templateId from the allowed list.',
    'Ensure Slide 1 is layout "title" and the final slide is layout "closing", with rich visual variety in between.',
  ].join('\n');

  const res = await invokeMultiProviderSlideJson({
    systemPrompt: GENERATE_DECK_SYSTEM_PROMPT,
    userPrompt,
    maxTokens,
    preferredProvider: params.provider,
    preferredModel: params.model,
  });

  if (res?.json && Array.isArray(res.json.slides) && res.json.slides.length > 0) {
    const deck = sanitizeSlideDeck(
      {
        ...res.json,
        templateId: preferredTemplate ?? res.json.templateId,
      },
      toTitleCase(params.prompt)
    );
    return { deck, engine: res.engine };
  }

  return {
    deck: buildDeterministicFallbackDeck(params.prompt, slideCount, preferredTemplate),
    engine: 'local',
  };
}

function applyDeterministicLocalUpdate(
  deck: SlideDeckDocument,
  instruction: string,
  scope: SlideAgentScope,
  activeSlideIndex: number
): { deck: SlideDeckDocument; summary: string } {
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

    const updatedSlide: SlideItem = {
      ...current,
      layout,
      callout: instruction.length <= 160 ? instruction : current.callout,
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
      summary: `Updated Slide ${idx + 1} locally (${layout} layout). Configure an AI provider key for full copy generation.`,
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
 * Updates either a single slide or the entire slide deck via the active AI provider.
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

  if (params.scope === 'single') {
    const targetSlide = cleanDeck.slides[idx];
    const outline = cleanDeck.slides
      .map((s, i) => `${i + 1}. [${s.layout}] ${s.title}`)
      .join('\n');

    const userPrompt = [
      `Deck Title: ${cleanDeck.title}`,
      `Deck Outline:\n${outline}`,
      `Target Slide (#${idx + 1} of ${cleanDeck.slides.length}) JSON:\n${JSON.stringify(targetSlide, null, 2)}`,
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
      const updatedSlide = sanitizeSlideItem(
        { ...(res.json.slide as Record<string, unknown>), id: targetSlide.id },
        idx
      );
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

    const fallback = applyDeterministicLocalUpdate(cleanDeck, params.instruction, 'single', idx);
    return { ...fallback, engine: 'local' };
  }

  // Whole-deck update
  const compactDeck = {
    title: cleanDeck.title,
    subtitle: cleanDeck.subtitle,
    templateId: cleanDeck.templateId,
    slides: cleanDeck.slides,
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
    const nextDeck = sanitizeSlideDeck(
      {
        ...cleanDeck,
        ...candidateDeck,
        id: cleanDeck.id,
        createdAt: cleanDeck.createdAt,
        updatedAt: now,
      },
      cleanDeck.title
    );
    return {
      deck: nextDeck,
      summary:
        typeof res?.json?.summary === 'string' && res.json.summary.trim()
          ? res.json.summary.trim()
          : `Updated all ${nextDeck.slides.length} slides`,
      engine: res?.engine ?? 'ai',
    };
  }

  const fallback = applyDeterministicLocalUpdate(cleanDeck, params.instruction, 'all', idx);
  return { ...fallback, engine: 'local' };
}
