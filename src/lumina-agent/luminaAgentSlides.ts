import { getServerGeminiClient } from '../services/embeddings.ts';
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

export type SlideDeckGenre = 'lesson' | 'academic' | 'pitch' | 'technical' | 'general';

export interface DetectedSlideDeckIntent {
  topic: string;
  originalPrompt: string;
  genre: SlideDeckGenre;
  slideCount: number;
  templateId?: SlideTemplateId;
}

const SLIDE_CREATION_VERB_RE =
  /\b(create|make|build|generate|design|draft|prepare|produce|write|put together|craft|give\s+me|need|want|export|turn\s+.+\s+into|convert\s+.+\s+to|teach|explain|show)\b/i;
const SLIDE_NOUN_RE =
  /\b(pdf|pdfs|slide|slides|slids|slide\s*deck|deck|presentation|presentations|presentaion|presntation|prezentation|pitch\s*deck|keynote|powerpoint|powerpont|pptx|pdf\s+report|pdf\s+document)\b/i;
const NON_CREATION_PDF_RE =
  /\b(upload|ingest|read|parse|extract|summarize\s+(this|the|my)\s+pdf|open\s+(this|the|my)\s+pdf|in\s+python|in\s+node|code\s+to\s+(parse|read|extract)|from\s+(this|the|my)\s+pdf)\b/i;

const KNOWN_ACRONYMS = new Set([
  'AI', 'ML', 'NLP', 'LLM', 'LLMS', 'RAG', 'SQL', 'API', 'APIS', 'HTML', 'CSS', 'JS', 'TS',
  'UI', 'UX', 'PDF', 'PPTX', 'ESL', 'EFL', 'IELTS', 'TOEFL', 'CEFR', 'USA', 'UK', 'EU', 'UN',
  'CEO', 'CTO', 'CFO', 'KPI', 'KPIS', 'ROI', 'B2B', 'B2C', 'SAAS', 'STEM', 'DNA', 'RNA',
  'NASA', 'HTTP', 'HTTPS', 'CPU', 'GPU', 'RAM', 'AWS', 'GCP', 'IOT', 'VR', 'AR', '3D', '2D',
  'Q1', 'Q2', 'Q3', 'Q4', 'FAQ', 'CV', 'HR',
]);

const MINOR_TITLE_WORDS = new Set([
  'a', 'an', 'and', 'as', 'at', 'by', 'for', 'from', 'in', 'into', 'nor', 'of', 'on', 'or',
  'per', 'the', 'to', 'vs', 'with',
]);

const COMMON_TYPO_MAP: Record<string, string> = {
  englsh: 'English',
  engish: 'English',
  englsih: 'English',
  englis: 'English',
  inglish: 'English',
  introdction: 'Introduction',
  introducton: 'Introduction',
  introdcution: 'Introduction',
  introdution: 'Introduction',
  introductin: 'Introduction',
  presentaion: 'presentation',
  presntation: 'presentation',
  prezentation: 'presentation',
  presentaton: 'presentation',
  grammer: 'grammar',
  gramar: 'grammar',
  vocabularly: 'vocabulary',
  vocabulry: 'vocabulary',
  pronounciation: 'pronunciation',
  pronuciation: 'pronunciation',
  conversaton: 'conversation',
  begginer: 'beginner',
  beginer: 'beginner',
  begginers: 'beginners',
  beginers: 'beginners',
  leson: 'lesson',
  lession: 'lesson',
  tuorial: 'tutorial',
  tutorail: 'tutorial',
  bussiness: 'business',
  busines: 'business',
  histroy: 'history',
  scince: 'science',
  biologoy: 'biology',
  physic: 'physics',
  mathmatics: 'mathematics',
  mathemtics: 'mathematics',
  programing: 'programming',
  pyhton: 'Python',
  javasript: 'JavaScript',
  javascirpt: 'JavaScript',
  typescipt: 'TypeScript',
  algoritm: 'algorithm',
  machne: 'machine',
  learing: 'learning',
  artifical: 'artificial',
  inteligence: 'intelligence',
  economcs: 'economics',
  markting: 'marketing',
  stratgy: 'strategy',
};

/**
 * Fixes erratic casing typos (e.g. "ENglish" -> "English", "iNtroduction" -> "Introduction")
 * and common spelling mistakes while keeping genuine acronyms intact.
 */
function normalizeWordAndFixTypos(word: string, isFirstOrLast: boolean): string {
  const match = word.match(/^([^A-Za-z0-9]*)([A-Za-z0-9'-]+)([^A-Za-z0-9]*)$/);
  if (!match) return word;
  const [, pre, core, post] = match;
  const lower = core.toLowerCase();
  const upper = core.toUpperCase();

  if (KNOWN_ACRONYMS.has(upper)) {
    return `${pre}${upper}${post}`;
  }
  if (COMMON_TYPO_MAP[lower]) {
    const fixed = COMMON_TYPO_MAP[lower];
    const styled =
      fixed[0] === fixed[0].toUpperCase()
        ? fixed
        : isFirstOrLast || !MINOR_TITLE_WORDS.has(fixed.toLowerCase())
          ? fixed[0].toUpperCase() + fixed.slice(1)
          : fixed.toLowerCase();
    return `${pre}${styled}${post}`;
  }

  // Fix awkward double-caps like "ENglish" or "INtroduction" -> lowercase first, then Title Case
  const hasWeirdCaps =
    /^[A-Z]{2,}[a-z]+$/.test(core) ||
    /^[a-z][A-Z][a-z]+$/.test(core) ||
    /[a-z][A-Z]/.test(core);

  const normalized = hasWeirdCaps ? lower : core;
  if (!isFirstOrLast && MINOR_TITLE_WORDS.has(lower)) {
    return `${pre}${lower}${post}`;
  }
  return `${pre}${normalized[0].toUpperCase()}${normalized.slice(1).toLowerCase()}${post}`;
}

export function cleanSlideTopic(raw: string): string {
  let s = raw
    .replace(/^\/(slides|slide|deck|pdf)\b\s*/i, '')
    .replace(/\b\d{1,2}\s*[-–]?\s*(slides?|pages?|cards?)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Iteratively peel off conversational lead-ins ("go", "hey", "can you", "please", "i want you to", "make a presentation about", etc.)
  const leadPatterns = [
    /^(hey|hi|hello|ok|okay|yo|well|now|please|pls|plz)\b[\s,!]*/i,
    /^(go(\s+ahead)?(\s+and)?|let'?s|let\s+us|just|quickly)\s+/i,
    /^(can|could|would|will)\s+you\s+(please\s+)?/i,
    /^(i\s+(want|need|would\s+like)\s+(you\s+to\s+)?)/i,
    /^(help\s+me\s+(to\s+)?)/i,
    /^(create|make|build|generate|design|draft|prepare|produce|write|craft|give|put\s+together|teach\s+me|explain)\s+(me\s+)?/i,
    /^(a|an|the|some|one|my|our|new|good|great|nice|clean|simple|short|full|complete)\s+/i,
    /^(pdf\s+report|pdf\s+document|pdf|slide\s*deck|slides|slids|deck|presentation|presentaion|presntation|prezentation|pitch\s*deck|keynote|powerpoint|powerpont|pptx)\b\s*/i,
    /^(about|on|for|regarding|covering|explaining|teaching|titled|called|of)\s+/i,
  ];

  for (let pass = 0; pass < 8; pass++) {
    const before = s;
    for (const re of leadPatterns) {
      s = s.replace(re, '').trim();
    }
    if (s === before) break;
  }

  // Strip trailing filler like "please", "for me", "as a pdf", "in 10 slides"
  s = s
    .replace(/\b(as\s+a\s+)?(pdf|pptx|powerpoint|presentation|slide\s*deck|slides)\s*$/i, '')
    .replace(/\b(for\s+me|please|pls|thanks|thank\s+you)\s*[.!?]*$/i, '')
    .replace(/[.!?,;:\s]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!s) return 'Presentation Overview';

  // Smart phrasing polish: "english introduction" -> "Introduction to English"
  const words = s.split(' ').filter(Boolean);
  const fixedWords = words.map((w, i) =>
    normalizeWordAndFixTypos(w, i === 0 || i === words.length - 1)
  );
  let title = fixedWords.join(' ');

  const introSuffixMatch = title.match(/^([A-Za-z0-9+#&.\s]{2,36})\s+Introduction$/i);
  if (introSuffixMatch && !/^(an?|the|my|our|self)\b/i.test(introSuffixMatch[1].trim())) {
    const subj = introSuffixMatch[1].trim();
    title = `Introduction to ${subj}`;
  }

  return title;
}

export function classifyDeckGenre(prompt: string): SlideDeckGenre {
  const p = prompt.toLowerCase();

  // Educational / Lesson / Language / Course / Introduction / Beginner topics
  if (
    /\b(lesson|class|course|tutorial|beginner|beginners|basics|basic|fundamentals|introduction|intro\s+to|learn|learning|teach|teaching|study|guide|workshop|lecture|chapter|syllabus|grammar|vocabulary|pronunciation|speaking|reading|writing|english|spanish|french|arabic|german|chinese|japanese|language|esl|ielts|toefl|alphabet|tenses|phrases|greetings|math|mathematics|algebra|calculus|geometry|physics|chemistry|biology|history|geography|anatomy|kids|students|school|classroom|101|how\s+to)\b/i.test(
      p
    )
  ) {
    return 'lesson';
  }

  // Academic / Research Paper / Thesis
  if (
    /\b(research|paper|thesis|dissertation|literature\s+review|methodology|experiment|hypothesis|empirical|ablation|dataset|arxiv|journal|peer\s+review|citation|findings|study\s+results)\b/i.test(
      p
    )
  ) {
    return 'academic';
  }

  // Business / Startup / Executive Pitch / Strategy
  if (
    /\b(pitch|startup|investor|series\s+[a-d]|seed\s+round|fundraising|revenue|arr|mrr|kpi|quarterly|q[1-4]|boardroom|executive|business\s+plan|go.?to.?market|gtm|sales|marketing|roi|budget|roadmap|okr|enterprise|saas|pricing|market\s+size|tam|sam|som)\b/i.test(
      p
    )
  ) {
    return 'pitch';
  }

  // Technical / Software / Engineering / Architecture
  if (
    /\b(architecture|system\s+design|microservice|kubernetes|docker|cloud|devops|backend|frontend|database|postgres|api|graphql|distributed|security|infrastructure|pipeline|llm|rag|vector|neural|transformer|deployment)\b/i.test(
      p
    )
  ) {
    return 'technical';
  }

  return 'general';
}

function pickTemplateFromPrompt(prompt: string, genre?: SlideDeckGenre): SlideTemplateId | undefined {
  const p = prompt.toLowerCase();
  if (/\b(swiss|minimal|clean|white)\b/.test(p)) return 'swiss-atelier';
  if (/\b(nordic|frost|scandinavian)\b/.test(p)) return 'nordic-frost';
  if (/\b(editorial|magazine|serif|paper|academic|research|thesis)\b/.test(p)) return 'editorial-broadsheet';
  if (/\b(keynote|startup|saas)\b/.test(p)) return 'midnight-keynote';
  if (/\b(blueprint|architecture|engineering|system)\b/.test(p)) return 'cobalt-blueprint';
  if (/\b(finance|investor|bank|wealth|revenue|ledger|q[1-4]|quarterly)\b/.test(p)) return 'emerald-ledger';
  if (/\b(luxury|gold|boardroom|royal|executive)\b/.test(p)) return 'royal-boardroom';
  if (/\b(creative|design|brand|agency|copper|warm)\b/.test(p)) return 'copper-foundry';
  if (/\b(code|developer|cli|terminal|devops)\b/.test(p)) return 'carbon-terminal';
  if (/\b(climate|green|nature|sustainability|energy)\b/.test(p)) return 'forest-summit';

  // Smart genre-matched defaults so lessons look bright, warm, and classroom-ready!
  if (genre === 'lesson') return 'nordic-frost';
  if (genre === 'academic') return 'editorial-broadsheet';
  if (genre === 'technical') return 'cobalt-blueprint';
  if (genre === 'pitch') return 'obsidian-executive';
  if (genre === 'general') return 'sandstone-studio';
  return undefined;
}

/**
 * Detects whether a user chat message is asking Lumina to create a PDF or slide deck presentation.
 */
export function detectSlideDeckIntent(prompt: string): DetectedSlideDeckIntent | null {
  const trimmed = prompt.trim();
  if (!trimmed) return null;

  const slashMatch = trimmed.match(/^\/(slides|slide|deck|pdf)\b\s*([\s\S]*)$/i);
  const body = slashMatch ? slashMatch[2]?.trim() || 'Presentation Overview' : trimmed;

  if (!slashMatch) {
    if (NON_CREATION_PDF_RE.test(trimmed)) return null;
    if (!SLIDE_CREATION_VERB_RE.test(trimmed) || !SLIDE_NOUN_RE.test(trimmed)) return null;
  }

  const countMatch = body.match(/\b(\d{1,2})\s*[-–]?\s*(slides?|pages?|cards?)\b/i);
  const parsedCount = countMatch ? parseInt(countMatch[1], 10) : 10;
  const slideCount = Math.max(3, Math.min(25, Number.isFinite(parsedCount) ? parsedCount : 10));

  const cleanedTopic = cleanSlideTopic(body);
  const genre = classifyDeckGenre(`${cleanedTopic} ${trimmed}`);

  return {
    topic: cleanedTopic,
    originalPrompt: trimmed,
    genre,
    slideCount,
    templateId: pickTemplateFromPrompt(trimmed, genre),
  };
}

function extractJsonObject(raw: string): Record<string, unknown> | null {
  // Strip <think>...</think> blocks produced by reasoning models (DeepSeek R1, Qwen, etc.)
  const withoutThink = raw.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  const fenced = withoutThink.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : withoutThink;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  const slice = candidate.slice(start, end + 1);
  try {
    const parsed = JSON.parse(slice);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    // Attempt light cleanup of trailing commas before } or ]
    try {
      const repaired = slice.replace(/,\s*([}\]])/g, '$1');
      const parsed = JSON.parse(repaired);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : null;
    } catch {
      return null;
    }
  }
}

function buildGenerateDeckSystemPrompt(genre: SlideDeckGenre): string {
  const personaByGenre: Record<SlideDeckGenre, string> = {
    lesson: `You are a Master Educator, Curriculum Designer, and Subject-Matter Expert creating an engaging, crystal-clear LESSON presentation.
PEDAGOGICAL STYLE RULES:
- Make it look, read, and feel like a REAL classroom / self-study lesson — warm, clear, approachable, and genuinely educational. NEVER use corporate buzzwords like "ROI", "Throughput", "Legacy Bottlenecks", "Stakeholders", or "Phased Q1-Q4 Rollout".
- Teach REAL concrete content for the subject! For example:
  * If teaching English / a language: include real greetings & self-introduction dialogues, core grammar/sentence-building examples, everyday polite phrases, Common Mistakes vs. Correct Usage (using "comparison" layout), verb tense or fluency steps (using "timeline"), pronunciation or culture tips, and a short interactive practice/quiz on the closing slide.
  * If teaching science/math/coding/history: include clear definitions, real formulas/code snippets/dates, worked examples, misconceptions vs. facts, and practice review questions.
- Choose a bright, clean, student-friendly templateId (such as "nordic-frost", "sandstone-studio", "editorial-broadsheet", "ivory-monograph", or "oceanic-strategy") unless the user asks for dark mode.
- Only include a "chart" slide if real educational data fits naturally (e.g., global speakers, skill balance, study time split); NEVER invent fake corporate KPIs.`,

    academic: `You are an Academic Research Presenter creating a rigorous, clear conference or seminar presentation.
ACADEMIC STYLE RULES:
- Structure around Research Question & Context, Background / Related Work, Methodology, Empirical Results (with realistic "chart" or "metrics" when quantitative), Discussion & Limitations, and Conclusions.
- Prefer scholarly, crisp templates such as "editorial-broadsheet", "ivory-monograph", or "nordic-frost".`,

    technical: `You are a Principal Systems Architect creating a clear technical design & engineering presentation.
TECHNICAL STYLE RULES:
- Structure around Architecture Goals, Core System Components, Data & Control Flow, Trade-offs ("comparison"), Performance Benchmarks ("chart"/"metrics"), and Implementation Plan ("timeline").
- Prefer crisp engineering templates such as "cobalt-blueprint", "carbon-terminal", or "titanium-pro".`,

    pitch: `You are a world-class Executive Presentation Designer and Strategy Director creating a sharp, persuasive business presentation.
EXECUTIVE STYLE RULES:
- Structure around Context/Problem, Solution, Market/Opportunity, Quantified Impact ("chart" and "metrics"), Strategic Trade-offs ("comparison"), Execution Roadmap ("timeline"), and Clear Next Steps ("closing").`,

    general: `You are an Editorial Storyteller and Visual Presentation Designer creating an engaging, deeply informative presentation tailored authentically to the topic.
STYLE RULES:
- Match the vocabulary, examples, tone, and template to the actual topic (never force corporate jargon onto non-business subjects).
- Use concrete facts, real examples, vivid storytelling, and varied layouts so every slide teaches or reveals something valuable.`,
  };

  return `${personaByGenre[genre]}

CRITICAL INTELLIGENCE RULES:
1. UNDERSTAND INTENT & FIX TYPOS: Users often write casual commands with typos or odd casing (e.g. "Go make a presentation about ENglish introduction" or "creat slides on pyhton basics").
   - ALWAYS correct spelling, grammar, and capitalization automatically.
   - NEVER echo command words like "Go make a...", "Create a presentation about...", or typos in the deck title or any slide!
   - Craft a natural, publication-grade title (e.g., "Introduction to English" or "English Fundamentals: Getting Started").
2. OUTPUT FORMAT: Return STRICTLY a single valid JSON object (no markdown fences, no commentary outside JSON).

JSON schema:
{
  "title": "Clean, Typo-Free Publication-Grade Title",
  "subtitle": "Short engaging subtitle fitting the topic and audience",
  "templateId": "obsidian-executive|swiss-atelier|nordic-frost|editorial-broadsheet|midnight-keynote|emerald-ledger|copper-foundry|cobalt-blueprint|ivory-monograph|carbon-terminal|royal-boardroom|sandstone-studio|monochrome-gallery|aurora-slate|forest-summit|terracotta-press|titanium-pro|velvet-plum|oceanic-strategy|graphite-minimal",
  "slides": [
    {
      "layout": "title|bullets|visual|chart|two-column|metrics|timeline|comparison|quote|closing",
      "section": "Optional short chapter label (e.g. Warm-Up, Core Rules, Practice)",
      "kicker": "Short 2-4 word label matching the genre",
      "title": "Crisp slide headline (max 9 words)",
      "subtitle": "Optional 1-sentence framing",
      "bullets": ["Concise concrete point 1", "Concise concrete point 2", "Concise concrete point 3"],
      "callout": "Optional concise bottom tip, rule, or takeaway",
      "imagePrompt": "Optional short editorial visual description for visual/title slides (no text overlays)",
      "imagePosition": "right|left|background|top",
      "chart": {
        "type": "bar|horizontal-bar|line|donut",
        "title": "Short Chart Title",
        "unit": "%|$|M|K|x|min",
        "data": [{ "label": "Item A", "value": 25 }, { "label": "Item B", "value": 45 }]
      },
      "metrics": [{ "value": "1.5B", "label": "Global Speakers", "detail": "Short context" }],
      "columns": [
        { "heading": "Left Heading", "points": ["Concrete example A", "Concrete example B", "Concrete example C"] },
        { "heading": "Right Heading", "points": ["Concrete example D", "Concrete example E", "Concrete example F"] }
      ],
      "timeline": [{ "phase": "Step 1", "title": "Milestone", "detail": "Short explanation" }],
      "comparison": {
        "leftHeader": "Common Mistake",
        "rightHeader": "Natural / Correct Usage",
        "rows": [{ "label": "Greeting", "left": "I am having 20 years.", "right": "I am 20 years old." }]
      },
      "quote": { "text": "Memorable insight or proverb", "author": "Attribution", "role": "Context" },
      "citation": "Optional concise source citation when derived from a paper or report",
      "notes": "1-2 sentence speaker/teacher note"
    }
  ]
}

LAYOUT RULES:
- Slide 1 MUST use layout "title". Final slide MUST use layout "closing".
- Vary layouts naturally across the deck (include 2-3 "visual" slides with "imagePrompt", plus "two-column", "comparison", "timeline", "bullets", "quote", and "chart"/"metrics" where appropriate).
- Populate ONLY the structured fields matching each slide's chosen layout.
- Keep every slide crisp, scannable, and packed with real domain examples — zero generic filler.
- Generate the EXACT requested number of slides.`;
}

const UPDATE_SINGLE_SLIDE_PROMPT = `You are a super-smart Presentation Editor updating ONE specific slide inside an existing slide deck.
Understand casual requests, fix any spelling/casing typos automatically, and stay 100% faithful to the deck's genre and tone (e.g., if this is an educational lesson, write clear learner-friendly teaching examples — never corporate buzzwords).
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
Populate the fields matching the slide's layout cleanly and concisely with real domain substance.`;

const UPDATE_ALL_SLIDES_PROMPT = `You are a super-smart Presentation Director updating an ENTIRE slide deck based on the user's request.
Understand casual requests and typos effortlessly, fix spelling/casing in titles and copy, and match the requested or existing genre/style authentically (e.g., bright classroom-friendly lesson style with real examples & exercises for lessons, crisp executive style for pitches).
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
  apiKey?: string;
  model: string;
  systemPrompt: string;
  userPrompt: string;
  maxTokens: number;
  engine: string;
  extraHeaders?: Record<string, string>;
}): Promise<{ json: Record<string, unknown>; engine: string } | null> {
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(params.extraHeaders ?? {}),
    };
    if (params.apiKey) {
      headers.Authorization = `Bearer ${params.apiKey}`;
    }

    const bodyPayload: Record<string, unknown> = {
      model: params.model,
      max_tokens: params.maxTokens,
      messages: [
        { role: 'system', content: params.systemPrompt },
        { role: 'user', content: params.userPrompt },
      ],
    };
    // Avoid temperature param on reasoning models that reject it
    if (!/^(o1|o3|o4|deepseek-reasoner)/i.test(params.model)) {
      bodyPayload.temperature = 0.45;
    }

    const res = await fetch(params.url, {
      method: 'POST',
      headers,
      signal: AbortSignal.timeout(55000),
      body: JSON.stringify(bodyPayload),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      console.warn(`[SlidesAgent:${params.engine}] HTTP ${res.status}: ${errText.slice(0, 180)}`);
      return null;
    }
    const data = (await res.json()) as {
      choices?: { message?: { content?: string; reasoning_content?: string } }[];
    };
    const text = data.choices?.[0]?.message?.content || '';
    const parsed = text ? extractJsonObject(text) : null;
    if (!parsed) {
      console.warn(`[SlidesAgent:${params.engine}] Could not parse JSON from model output.`);
    }
    return parsed ? { json: parsed, engine: params.engine } : null;
  } catch (err) {
    console.warn(`[SlidesAgent:${params.engine}] Request error:`, err instanceof Error ? err.message : err);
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
      signal: AbortSignal.timeout(55000),
      body: JSON.stringify({
        model: params.model && params.model.startsWith('claude-') ? params.model : 'claude-3-5-haiku-latest',
        max_tokens: params.maxTokens,
        system: params.systemPrompt,
        messages: [{ role: 'user', content: params.userPrompt }],
      }),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      console.warn(`[SlidesAgent:anthropic] HTTP ${res.status}: ${errText.slice(0, 180)}`);
      return null;
    }
    const data = (await res.json()) as { content?: { text?: string }[] };
    const text = data.content?.[0]?.text;
    const parsed = text ? extractJsonObject(text) : null;
    return parsed ? { json: parsed, engine: 'anthropic' } : null;
  } catch (err) {
    console.warn('[SlidesAgent:anthropic] Request error:', err instanceof Error ? err.message : err);
    return null;
  }
}

async function callGeminiJson(params: {
  preferredModel?: string;
  systemPrompt: string;
  userPrompt: string;
  maxTokens: number;
}): Promise<{ json: Record<string, unknown>; engine: string } | null> {
  try {
    const ai = getServerGeminiClient();
    if (!ai) return null;

    const candidates = Array.from(
      new Set(
        [
          params.preferredModel && params.preferredModel.startsWith('gemini-')
            ? params.preferredModel
            : null,
          'gemini-4-hydrogen',
          'gemini-3.1-flash-lite',
          'gemini-2.5-flash',
        ].filter((m): m is string => Boolean(m))
      )
    );

    for (const modelName of candidates) {
      try {
        const res = await ai.models.generateContent({
          model: modelName,
          contents: params.userPrompt,
          config: {
            systemInstruction: params.systemPrompt,
            temperature: 0.45,
            maxOutputTokens: params.maxTokens,
            responseMimeType: 'application/json',
          },
        });
        const parsed = res.text ? extractJsonObject(res.text) : null;
        if (parsed) return { json: parsed, engine: `gemini:${modelName}` };
      } catch (err) {
        console.warn(
          `[SlidesAgent:gemini:${modelName}] Attempt failed:`,
          err instanceof Error ? err.message : err
        );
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

  const geminiAvailable = Boolean(
    (process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY') ||
      keys.gemini
  );
  const openAiKey = process.env.OPENAI_API_KEY || keys.openai || '';
  const anthropicKey = process.env.ANTHROPIC_API_KEY || keys.anthropic || '';
  const deepSeekKey = process.env.DEEPSEEK_API_KEY || keys.deepseek || '';
  const openRouterKey = process.env.OPENROUTER_API_KEY || keys.openrouter || '';
  const localBaseUrl = (process.env.LOCAL_LLM_BASE_URL || 'http://127.0.0.1:11434').replace(/\/$/, '');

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
      geminiAvailable
        ? callGeminiJson({
            preferredModel: active === 'gemini' ? params.preferredModel : undefined,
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
            extraHeaders: {
              'HTTP-Referer': process.env.APP_URL || 'http://127.0.0.1:3000',
              'X-Title': 'lumina-chatbot',
            },
          })
        : Promise.resolve(null),
    local: () =>
      active === 'local' && params.preferredModel && params.preferredModel !== 'lumina-offline-rag'
        ? callOpenAiCompatibleJson({
            url: `${localBaseUrl}/v1/chat/completions`,
            model: params.preferredModel,
            systemPrompt: params.systemPrompt,
            userPrompt: params.userPrompt,
            maxTokens: params.maxTokens,
            engine: 'local-llm',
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

function buildLessonFallbackDeck(
  title: string,
  slideCount: number,
  chosenTemplate: SlideTemplateId
): SlideDeckDocument {
  const clamped = Math.max(3, Math.min(25, slideCount));
  const now = new Date().toISOString();
  const isEnglishLesson = /\b(english|esl|efl|ielts|toefl)\b/i.test(title);

  const englishBlueprints: Array<(idx: number) => SlideItem> = [
    (i) => ({
      id: makeSlideId(`s${i}`),
      layout: 'visual',
      section: 'Warm-Up',
      kicker: 'Lesson Objectives',
      title: 'What You Will Learn Today',
      subtitle: 'Build confidence with practical everyday English from your very first conversation.',
      bullets: [
        'Greet people naturally and introduce yourself in formal and casual settings.',
        'Build clear sentences using the Subject + Verb + Object pattern.',
        'Avoid the most common beginner grammar mistakes with real examples.',
      ],
      callout: 'Goal: Speak clearly and simply — fluency begins with small daily sentences.',
      image: {
        url: buildEditorialSlideVisualUrl(`${title} classroom language learning`, chosenTemplate),
        alt: 'English learning visual',
        prompt: 'Warm editorial illustration of language notebooks and conversation',
        position: 'right',
        fit: 'cover',
      },
      notes: 'Welcome learners warmly and preview the three core skills covered in this lesson.',
    }),
    (i) => ({
      id: makeSlideId(`s${i}`),
      layout: 'two-column',
      section: 'Speaking',
      kicker: 'First Impressions',
      title: 'Greetings & Self-Introductions',
      subtitle: 'Match your tone to the person you are speaking with.',
      columns: [
        {
          heading: 'Casual & Everyday',
          points: [
            '"Hi! I’m Alex. Nice to meet you."',
            '"Hey, how’s it going?" — "Pretty good, thanks!"',
            '"Where are you from?" — "I’m from Kabul / Toronto."',
            '"What do you do?" — "I’m a student / designer."',
          ],
        },
        {
          heading: 'Polite & Professional',
          points: [
            '"Good morning. My name is Sara Ahmad."',
            '"It is a pleasure to meet you."',
            '"How do you do?" — "I’m doing well, thank you."',
            '"Could you please repeat that slowly?"',
          ],
        },
      ],
      notes: 'Practice reading both columns aloud and ask students to introduce themselves to a partner.',
    }),
    (i) => ({
      id: makeSlideId(`s${i}`),
      layout: 'two-column',
      section: 'Foundations',
      kicker: 'Grammar Essentials',
      title: 'Building Clear English Sentences',
      subtitle: 'Most English sentences follow one reliable structure: Subject + Verb + Object.',
      columns: [
        {
          heading: 'The 4 Core Word Types',
          points: [
            'Nouns (people, places, things): teacher, city, book',
            'Verbs (actions & states): speak, study, is, have',
            'Adjectives (describe nouns): clear, friendly, easy',
            'Adverbs (how/when): slowly, carefully, today',
          ],
        },
        {
          heading: 'Simple Sentence Examples',
          points: [
            '"She studies English every morning." (S + V + O)',
            '"We are ready for the lesson." (Subject + Be)',
            '"Do you speak English?" (Question with Do)',
            '"I do not understand this word yet." (Negative)',
          ],
        },
      ],
      notes: 'Highlight how keeping Subject + Verb + Object in order makes meaning immediately clear.',
    }),
    (i) => ({
      id: makeSlideId(`s${i}`),
      layout: 'timeline',
      section: 'Grammar',
      kicker: 'Core Tenses',
      title: 'Talking About Time: Past, Present & Future',
      subtitle: 'Start with these four everyday verb forms before learning complex tenses.',
      timeline: [
        {
          phase: 'Past',
          title: 'Simple Past',
          detail: 'Finished actions: "I practiced English yesterday." / "She visited London."',
        },
        {
          phase: 'Present',
          title: 'Simple Present',
          detail: 'Habits & facts: "I read for 15 minutes every day."',
        },
        {
          phase: 'Right Now',
          title: 'Present Continuous',
          detail: 'Happening now: "We are learning English together."',
        },
        {
          phase: 'Future',
          title: 'Will / Going To',
          detail: 'Plans & goals: "I am going to speak confidently this year."',
        },
      ],
      notes: 'Ask learners to create one personal sentence for each of the four time frames.',
    }),
    (i) => ({
      id: makeSlideId(`s${i}`),
      layout: 'comparison',
      section: 'Accuracy',
      kicker: 'Fix Common Errors',
      title: 'Common Beginner Mistakes vs. Natural English',
      subtitle: 'Spotting these four patterns immediately makes your English sound more natural.',
      comparison: {
        leftHeader: 'Common Mistake',
        rightHeader: 'Natural English',
        rows: [
          { label: 'Age', left: '"I have 22 years."', right: '"I am 22 years old."' },
          { label: 'Self-Intro', left: '"Myself Ali."', right: '"My name is Ali." / "I am Ali."' },
          { label: 'Agreement', left: '"She like music."', right: '"She likes music."' },
          { label: 'Questions', left: '"Where you live?"', right: '"Where do you live?"' },
        ],
      },
      notes: 'Reassure students that mistakes are part of learning; read the right column aloud together.',
    }),
    (i) => ({
      id: makeSlideId(`s${i}`),
      layout: 'chart',
      section: 'Study Plan',
      kicker: 'Daily Fluency Habit',
      title: 'Balanced 30-Minute Daily Practice Split',
      subtitle: 'Short, consistent daily practice beats long irregular study sessions.',
      chart: {
        type: 'donut',
        title: 'Recommended Daily Study Mix',
        unit: ' min',
        data: [
          { label: 'Listening', value: 10 },
          { label: 'Speaking Aloud', value: 8 },
          { label: 'Vocabulary', value: 6 },
          { label: 'Reading & Writing', value: 6 },
        ],
      },
      callout: 'Tip: Speak out loud for even 5 minutes a day to train pronunciation and confidence.',
      notes: 'Encourage students to combine listening with speaking aloud rather than silent reading only.',
    }),
    (i) => ({
      id: makeSlideId(`s${i}`),
      layout: 'bullets',
      section: 'Everyday Phrases',
      kicker: 'Survival English',
      title: 'Polite Phrases You Can Use Anywhere',
      subtitle: 'Keep these five expressions ready for class, travel, and work conversations.',
      bullets: [
        '"Excuse me, could you help me with this?" — polite way to start a request.',
        '"Sorry, could you say that again?" — natural when someone speaks too fast.',
        '"What does [word] mean?" — quick way to grow your vocabulary in conversation.',
        '"Thank you so much — I really appreciate it." — warm everyday gratitude.',
      ],
      callout: 'Politeness words ("please", "excuse me", "thank you") make every conversation smoother.',
      notes: 'Role-play asking a classmate or shopkeeper for help using these exact expressions.',
    }),
    (i) => ({
      id: makeSlideId(`s${i}`),
      layout: 'quote',
      section: 'Mindset',
      kicker: 'Learner Mindset',
      title: 'Progress Over Perfection',
      quote: {
        text: 'You do not need perfect grammar to communicate — every sentence you speak out loud builds real fluency.',
        author: 'Language Learning Principle',
        role: 'Foundation Course · Unit 1',
      },
      notes: 'Pause briefly to encourage learners not to fear making mistakes while practicing.',
    }),
  ];

  const genericLessonBlueprints: Array<(idx: number) => SlideItem> = [
    (i) => ({
      id: makeSlideId(`s${i}`),
      layout: 'visual',
      section: 'Overview',
      kicker: 'Learning Objectives',
      title: `What You Will Learn in ${title}`,
      subtitle: 'Clear foundational concepts, practical examples, and guided review.',
      bullets: [
        `Understand the core principles and key terminology of ${title}.`,
        'Walk through concrete real-world examples step by step.',
        'Recognize common misconceptions and apply best practices confidently.',
      ],
      callout: 'Focus on understanding the "why" behind each concept before memorizing details.',
      image: {
        url: buildEditorialSlideVisualUrl(`${title} educational diagram`, chosenTemplate),
        alt: `${title} lesson overview`,
        prompt: `Clean educational visual illustrating ${title}`,
        position: 'right',
        fit: 'cover',
      },
      notes: `Introduce the learning goals for ${title} and preview how the lesson flows.`,
    }),
    (i) => ({
      id: makeSlideId(`s${i}`),
      layout: 'two-column',
      section: 'Core Concepts',
      kicker: 'Key Building Blocks',
      title: 'Essential Ideas & Practical Examples',
      subtitle: 'Connecting theory directly to clear everyday applications.',
      columns: [
        {
          heading: 'Core Concepts',
          points: [
            `Foundational vocabulary and structure behind ${title}.`,
            'How core components connect and depend on one another.',
            'Key patterns beginners should recognize right away.',
          ],
        },
        {
          heading: 'In Practice',
          points: [
            'Start with simple, recognizable examples before complex cases.',
            'Break unfamiliar problems into small, repeatable steps.',
            'Test your understanding by explaining the idea in your own words.',
          ],
        },
      ],
      notes: 'Walk through the left concepts first, then anchor each one with a real example.',
    }),
    (i) => ({
      id: makeSlideId(`s${i}`),
      layout: 'timeline',
      section: 'Step-by-Step',
      kicker: 'Learning Path',
      title: `How to Master ${title} Step by Step`,
      timeline: [
        { phase: 'Step 1', title: 'Core Basics', detail: 'Learn essential terms, rules, and mental models.' },
        { phase: 'Step 2', title: 'Guided Examples', detail: 'Follow worked examples to see how concepts apply.' },
        { phase: 'Step 3', title: 'Active Practice', detail: 'Try short exercises and check your answers.' },
        { phase: 'Step 4', title: 'Real Application', detail: 'Use what you learned in everyday situations.' },
      ],
      notes: 'Reassure learners that mastery comes from steady step-by-step practice.',
    }),
    (i) => ({
      id: makeSlideId(`s${i}`),
      layout: 'comparison',
      section: 'Clarity Check',
      kicker: 'Avoid Confusion',
      title: 'Common Misconceptions vs. Clear Understanding',
      comparison: {
        leftHeader: 'Common Misconception',
        rightHeader: 'Accurate Approach',
        rows: [
          { label: 'Starting Out', left: 'Memorizing everything at once', right: 'Mastering core fundamentals first' },
          { label: 'Practice', left: 'Passive reading only', right: 'Active recall and short examples' },
          { label: 'Mistakes', left: 'Avoiding difficult questions', right: 'Using errors to pinpoint gaps' },
          { label: 'Retention', left: 'Long cramming sessions', right: 'Short consistent daily review' },
        ],
      },
      notes: 'Address common pitfalls early so learners build strong habits.',
    }),
    (i) => ({
      id: makeSlideId(`s${i}`),
      layout: 'quote',
      section: 'Takeaway',
      kicker: 'Study Insight',
      title: 'Understanding Beats Memorization',
      quote: {
        text: `True confidence in ${title} comes when you can connect each foundational rule to a real example you use yourself.`,
        author: 'Lesson Summary',
        role: 'Guided Foundations',
      },
      notes: 'Pause for questions before moving into the practice check.',
    }),
  ];

  const pool = isEnglishLesson ? englishBlueprints : genericLessonBlueprints;
  const slides: SlideItem[] = [
    {
      id: makeSlideId('s1'),
      layout: 'title',
      section: 'Introduction',
      kicker: isEnglishLesson ? 'English Lesson · Unit 1' : 'Guided Lesson · Fundamentals',
      title,
      subtitle: isEnglishLesson
        ? 'Essential greetings, sentence structure, everyday phrases, and confident speaking tips for beginners.'
        : `A clear, structured ${clamped}-slide lesson covering key concepts, practical examples, and review practice.`,
      image: {
        url: buildEditorialSlideVisualUrl(`${title} lesson cover`, chosenTemplate),
        alt: `${title} lesson cover`,
        prompt: `${title} warm editorial lesson illustration`,
        position: 'right',
        fit: 'cover',
      },
      notes: `Welcome learners to ${title} and set a friendly, encouraging tone.`,
    },
  ];

  const middleCount = Math.max(1, clamped - 2);
  for (let m = 0; m < middleCount; m++) {
    const bp = pool[m % pool.length];
    const slide = bp(m + 2);
    if (m >= pool.length) {
      slide.kicker = `Practice ${String(m + 1).padStart(2, '0')}`;
      slide.title = `${slide.title} (${Math.floor(m / pool.length) + 1})`;
    }
    slides.push(slide);
  }

  slides.push({
    id: makeSlideId(`s${clamped}`),
    layout: 'closing',
    section: 'Practice & Wrap-Up',
    kicker: 'Quick Practice Check',
    title: isEnglishLesson ? 'Your Turn: Try It Out!' : `Review & Next Steps for ${title}`,
    subtitle: isEnglishLesson
      ? 'Practice introducing yourself aloud using three simple sentences.'
      : 'Consolidate what you learned with a quick recap and practice prompt.',
    bullets: isEnglishLesson
      ? [
          'Say hello and share your name: "Hi, my name is ___."',
          'Share where you are from or what you do: "I am from ___ and I study/work in ___."',
          'Ask one polite follow-up question: "Nice to meet you! Where are you from?"',
        ]
      : [
          `Summarize the three most important ideas from ${title} in your own words.`,
          'Write down one question or concept you want to explore next.',
          'Review these slides for 5 minutes tomorrow to lock in memory.',
        ],
    callout: isEnglishLesson
      ? 'Great job! Tip: Ask the AI bar below to add more dialogues, vocabulary, or a quiz.'
      : 'Questions & Class Discussion',
    notes: 'Give learners 1-2 minutes to try the practice prompt and share aloud.',
  });

  return {
    id: makeSlideId('deck'),
    title,
    subtitle: `${clamped}-slide interactive lesson`,
    author: 'Lumina Lesson Studio',
    templateId: chosenTemplate,
    aspectRatio: '16:9',
    transition: 'fade',
    slides,
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Genre-aware deterministic offline fallback so Slide Studio produces genuinely relevant,
 * typo-free decks even when no cloud AI key is configured.
 */
function buildDeterministicFallbackDeck(
  topic: string,
  slideCount: number,
  templateId?: SlideTemplateId,
  genreOverride?: SlideDeckGenre
): SlideDeckDocument {
  const title = cleanSlideTopic(topic);
  const genre = genreOverride ?? classifyDeckGenre(topic);
  const chosenTemplate: SlideTemplateId =
    templateId ?? pickTemplateFromPrompt(topic, genre) ?? 'obsidian-executive';

  if (genre === 'lesson') {
    return buildLessonFallbackDeck(title, slideCount, chosenTemplate);
  }

  const clamped = Math.max(3, Math.min(25, slideCount));
  const now = new Date().toISOString();

  const middleBlueprints: Array<(idx: number) => SlideItem> = [
    (i) => ({
      id: makeSlideId(`s${i}`),
      layout: 'visual',
      section: 'Overview',
      kicker: genre === 'academic' ? 'Research Context' : 'Core Context',
      title: `Understanding ${title}`,
      subtitle: 'Key drivers, context, and foundational themes shaping this topic.',
      bullets: [
        `Establish a clear, shared foundation for ${title}.`,
        'Focus on the highest-impact principles and verifiable evidence.',
        'Connect core insights directly to practical real-world outcomes.',
      ],
      callout: `Clarity around ${title} turns complex detail into focused action.`,
      image: {
        url: buildEditorialSlideVisualUrl(`${title} editorial visual`, chosenTemplate),
        alt: `${title} visual overview`,
        prompt: `${title} editorial visual`,
        position: 'right',
        fit: 'cover',
      },
      notes: 'Anchor the audience on the core significance of the topic.',
    }),
    (i) => ({
      id: makeSlideId(`s${i}`),
      layout: 'two-column',
      section: 'Analysis',
      kicker: 'Key Dimensions',
      title: 'Current Landscape vs. Opportunity',
      columns: [
        {
          heading: 'Key Challenges',
          points: [
            'Fragmented information slows down clear decision-making.',
            'Inconsistent workflows create avoidable friction and rework.',
            'Gaps in visibility obscure what matters most.',
          ],
        },
        {
          heading: 'Strategic Direction',
          points: [
            `Structured, cohesive approach to ${title}.`,
            'Repeatable methods backed by clear milestones.',
            'Focused alignment around measurable outcomes.',
          ],
        },
      ],
      notes: 'Contrast the core challenges against the recommended path forward.',
    }),
    (i) => ({
      id: makeSlideId(`s${i}`),
      layout: 'chart',
      section: 'Trends',
      kicker: 'Data Snapshot',
      title: `${title}: Progress Trajectory`,
      subtitle: 'Edit values directly on this chart or refine with the AI bar below.',
      chart: {
        type: 'bar',
        title: 'Projected Momentum Index',
        unit: '%',
        data: [
          { label: 'Phase 1', value: 30 },
          { label: 'Phase 2', value: 52 },
          { label: 'Phase 3', value: 74 },
          { label: 'Phase 4', value: 91 },
        ],
      },
      callout: 'Click the chart to switch styles or customize every data point.',
      notes: 'Highlight steady growth across each stage.',
    }),
    (i) => ({
      id: makeSlideId(`s${i}`),
      layout: 'timeline',
      section: 'Roadmap',
      kicker: 'Step-by-Step Plan',
      title: 'Phased Execution Timeline',
      timeline: [
        { phase: 'Phase 1', title: 'Discovery', detail: 'Establish baselines, goals, and key priorities.' },
        { phase: 'Phase 2', title: 'Foundation', detail: 'Build and validate core components.' },
        { phase: 'Phase 3', title: 'Refinement', detail: 'Gather feedback and sharpen quality.' },
        { phase: 'Phase 4', title: 'Expansion', detail: 'Scale adoption and measure outcomes.' },
      ],
      notes: 'Walk sequentially across each phase and call out milestones.',
    }),
    (i) => ({
      id: makeSlideId(`s${i}`),
      layout: 'comparison',
      section: 'Trade-Offs',
      kicker: 'Comparison',
      title: 'Evaluating Approaches',
      comparison: {
        leftHeader: 'Conventional Path',
        rightHeader: 'Modern Approach',
        rows: [
          { label: 'Clarity', left: 'Scattered notes', right: 'Structured narrative' },
          { label: 'Speed', left: 'Slow manual iteration', right: 'Rapid guided iteration' },
          { label: 'Consistency', left: 'Ad-hoc formatting', right: 'Unified visual language' },
          { label: 'Impact', left: 'Hard to act on', right: 'Clear next decisions' },
        ],
      },
      notes: 'Summarize why the modern approach outperforms legacy habits.',
    }),
    (i) => ({
      id: makeSlideId(`s${i}`),
      layout: 'quote',
      section: 'Principle',
      kicker: 'Guiding Insight',
      title: 'Clarity Drives Action',
      quote: {
        text: `The strongest presentations on ${title} distill complexity into crisp, memorable takeaways everyone can act on immediately.`,
        author: 'Key Takeaway',
        role: title,
      },
      notes: 'Pause briefly before moving into final takeaways.',
    }),
  ];

  const slides: SlideItem[] = [
    {
      id: makeSlideId('s1'),
      layout: 'title',
      section: 'Overview',
      kicker: `Presentation · ${new Date().getFullYear()}`,
      title,
      subtitle: `A ${clamped}-slide structured presentation exploring ${title} with clear takeaways and visuals.`,
      image: {
        url: buildEditorialSlideVisualUrl(`${title} cover orbital`, chosenTemplate),
        alt: `${title} cover visual`,
        prompt: `${title} cover visual`,
        position: 'right',
        fit: 'cover',
      },
      notes: `Introduce ${title} and frame what the audience will take away.`,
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
    section: 'Wrap-Up',
    kicker: 'Key Takeaways',
    title: `Summary & Next Steps`,
    subtitle: `Moving forward with clarity on ${title}.`,
    bullets: [
      `Align on the core priorities established for ${title}.`,
      'Take the first concrete milestone forward this week.',
      'Use the AI bar below to customize any slide with deeper domain details.',
    ],
    callout: 'Questions & Discussion',
    notes: 'Open the floor for questions and confirm next steps.',
  });

  return {
    id: makeSlideId('deck'),
    title,
    subtitle: `${clamped} slides · Prepared with Lumina Slide Studio`,
    author: 'Lumina Workspace',
    templateId: chosenTemplate,
    aspectRatio: '16:9',
    transition: 'fade',
    slides,
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Generates a full presentation slide deck using the active AI provider (with smart
 * typo-fixing, genre/lesson awareness, and authentic fallback) and hydrates visual slides.
 */
export async function generateSlideDeckWithAgent(params: {
  prompt: string;
  originalPrompt?: string;
  slideCount?: number;
  templateId?: SlideTemplateId;
  provider?: AIProviderId;
  model?: string;
}): Promise<{ deck: SlideDeckDocument; engine: string }> {
  const slideCount = Math.max(3, Math.min(25, Math.round(params.slideCount ?? 10)));
  const rawInput = params.originalPrompt?.trim() || params.prompt.trim();
  const cleanedTopic = cleanSlideTopic(params.prompt);
  const genre = classifyDeckGenre(`${cleanedTopic} ${rawInput}`);
  const preferredTemplate = params.templateId ?? pickTemplateFromPrompt(rawInput, genre);
  const maxTokens = Math.min(7200, Math.max(2600, slideCount * 360));

  const userPrompt = [
    `Cleaned Topic: ${cleanedTopic}`,
    `Original User Request (may contain casual phrasing or typos — interpret smartly and fix typos): ${rawInput}`,
    `Detected Presentation Style: ${genre.toUpperCase()}`,
    `Exact number of slides required: ${slideCount}`,
    preferredTemplate
      ? `Recommended templateId: ${preferredTemplate}`
      : 'Choose the single best matching templateId from the allowed list.',
    genre === 'lesson'
      ? 'Design this as a genuine, engaging educational LESSON with real examples, clear explanations, common mistakes vs. correct usage, and an interactive practice/review closing slide.'
      : 'Ensure Slide 1 is layout "title" and the final slide is layout "closing", with rich visual rhythm across layouts and concrete domain substance.',
  ].join('\n');

  const res = await invokeMultiProviderSlideJson({
    systemPrompt: buildGenerateDeckSystemPrompt(genre),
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
        templateId: params.templateId ?? res.json.templateId ?? preferredTemplate,
      },
      cleanedTopic
    );
    const hydrated = await hydrateDeckSlideImages(sanitized, rawSlides, params.provider, params.model);
    return { deck: hydrated, engine: res.engine };
  }

  return {
    deck: buildDeterministicFallbackDeck(cleanedTopic, slideCount, preferredTemplate, genre),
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
    prompt: cleanTitle,
    originalPrompt: combinedPrompt,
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

