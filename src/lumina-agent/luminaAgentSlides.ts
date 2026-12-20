import { getServerGeminiClient } from '../services/embeddings.ts';
import { getAppSettings } from '../services/appSettingsStore.ts';
import type { AIProviderId } from '../types/lumina.ts';
import {
  createSlideForLayout,
  makeSlideId,
  sanitizeSlideDeck,
  sanitizeSlideItem,
  type SlideAgentScope,
  type SlideColumn,
  type SlideDeckDocument,
  type SlideImagePosition,
  type SlideItem,
  type SlideLayoutId,
  type SlideOutlineItem,
  type SlideOutputFormat,
  type SlideReviewReport,
  type SlideTemplateId,
} from '../lumina-slides/slideTypes.ts';
import { buildEditorialSlideVisualUrl } from '../lumina-slides/utils/slideVisualArt.ts';
import { SLIDE_TEMPLATES } from '../lumina-slides/data/slideTemplates.ts';
import {
  buildSpreadsheetSlidesFromGrid,
  parseCsvText,
  parseXlsxArrayBuffer,
} from '../lumina-slides/utils/slideSpreadsheetUtils.ts';
import { orchestrateMediaGeneration } from './luminaAgentMedia.ts';
import { parseMarkdownOrTextSlides, parsePptxBuffer } from './slideFileImporter.ts';

export type SlideDeckGenre = 'lesson' | 'academic' | 'pitch' | 'technical' | 'general';

export interface PromptDeckProfile {
  language?: string;
  direction: 'ltr' | 'rtl';
  audience?: string;
}

export interface DetectedSlideDeckIntent {
  topic: string;
  originalPrompt: string;
  genre: SlideDeckGenre;
  slideCount: number;
  requestedFormat: SlideOutputFormat;
  templateId?: SlideTemplateId;
  profile: PromptDeckProfile;
}

export interface DetectedSlideEditIntent {
  instruction: string;
  scope: SlideAgentScope;
  slideIndex: number;
  rangeStart?: number;
  rangeEnd?: number;
}

const SLIDE_CREATION_VERB_RE =
  /\b(create|make|build|generate|design|draft|prepare|produce|write|put together|craft|give\s+me|need|want|export|turn\s+.+\s+into|convert\s+.+\s+to|teach|explain|show)\b/i;
const SLIDE_NOUN_RE =
  /\b(pdf|pdfs|ppt|ppts|pptx|powerpoint|powerpont|slide|slides|slids|slide\s*deck|deck|presentation|presentations|presentaion|presntation|prezentation|pitch\s*deck|keynote|docx|word\s+doc(?:ument)?|word\s+file|pdf\s+report|pdf\s+document|xlsx|excel|spreadsheet|workbook|lesson\s+slides|study\s+guide|handout)\b/i;
const NON_CREATION_PDF_RE =
  /\b(upload|ingest|read|parse|extract|summarize\s+(this|the|my)\s+(pdf|doc|docx|ppt|pptx|xlsx|csv)|open\s+(this|the|my)\s+(pdf|doc|docx|ppt|pptx|xlsx|csv)|in\s+python|in\s+node|code\s+to\s+(parse|read|extract)|from\s+(this|the|my)\s+(pdf|doc|docx|ppt|pptx))\b/i;
const SLIDE_CODE_REQUEST_RE =
  /\b(python|node\.?js|javascript|typescript|react|pptxgenjs|python-pptx|macro|vba|programmatically|code|script|library|snippet)\b/i;
const SLIDE_KNOWLEDGE_QUESTION_RE =
  /^(what|why|how|when|where|who|which|is|are|does|do|did|can|could|would|should)\b/i;
const SLIDE_TOPIC_STYLE_RE =
  /\b(powerpoint|powerpont|pptx?|slides?|slide\s*deck|deck|presentation|presentaion|presentation)\b\s*(?:about|on|of|over|covering|regarding|for|:)\s*\S+/i;
const SLIDE_NOUN_ENDING_RE =
  /^[A-Za-z0-9][A-Za-z0-9\s,'&+#.-]{5,90}\b(powerpoint|powerpont|pptx?|slides?|slide\s*deck|deck|presentation)\s*$/i;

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
    .replace(/^\/(slides|slide|deck|pdf|ppt|pptx|docx|doc)\b\s*/i, '')
    .replace(/\b\d{1,2}\s*[-–]?\s*(slides?|slids?|pages?|cards?|sections?|ppts?|pptx)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Iteratively peel off conversational lead-ins ("go", "hey", "can you", "please", "topic about", etc.)
  const leadPatterns = [
    /^(hey|hi|hello|ok|okay|yo|well|now|please|pls|plz)\b[\s,!]*/i,
    /^(go(\s+ahead)?(\s+and)?|let'?s|let\s+us|just|quickly)\s+/i,
    /^(can|could|would|will)\s+you\s+(please\s+)?/i,
    /^(i\s+(want|need|would\s+like)\s+(you\s+to\s+)?)/i,
    /^(help\s+me\s+(to\s+)?)/i,
    /^(create|make|build|generate|design|draft|prepare|produce|write|craft|give|put\s+together|teach\s+me|explain)\s+(me\s+)?/i,
    /^(a|an|the|some|one|my|our|new|good|great|nice|clean|simple|short|full|complete)\s+/i,
    /^(pdf\s+report|pdf\s+document|word\s+document|word\s+doc|word\s+file|excel\s+workbook|excel\s+sheet|excel\s+file|spreadsheet|workbook|lesson\s+slides|study\s+guide|handout|pdf|ppt|ppts|pptx|docx|doc|xlsx|excel|slide\s*deck|slides|slids|deck|presentation|presentaion|presntation|prezentation|pitch\s*deck|keynote|powerpoint|powerpont)\b\s*/i,
    /^(topic|subject|theme)\s*[:\-]?\s*/i,
    /^(about|on|for|regarding|covering|explaining|teaching|titled|called|of)\s+/i,
  ];

  for (let pass = 0; pass < 10; pass++) {
    const before = s;
    for (const re of leadPatterns) {
      s = s.replace(re, '').trim();
    }
    if (s === before) break;
  }

  // Strip trailing filler like "please", "for me", "as a pdf", "as pptx", "in word format"
  s = s
    .replace(/\b(as\s+a\s+|in\s+)?(pdf|ppt|ppts|pptx|docx|doc|xlsx|excel|spreadsheet|workbook|word\s+document|word\s+doc|powerpoint|presentation|slide\s*deck|slides)\s*(format|file)?\s*$/i, '')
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

export function extractPromptProfile(raw: string): PromptDeckProfile {
  const lower = raw.toLowerCase();
  let language: string | undefined;
  let direction: 'ltr' | 'rtl' = 'ltr';

  const rtlLangs: Array<[RegExp, string]> = [
    [/\b(in\s+arabic|arabic\s+language|to\s+arabic|bilingual\s+.*arabic)\b|[\u0600-\u06FF]/i, 'Arabic'],
    [/\b(in\s+persian|in\s+farsi|in\s+dari|to\s+persian|to\s+farsi|bilingual\s+.*(persian|farsi|dari))\b/i, 'Persian'],
    [/\b(in\s+urdu|to\s+urdu)\b/i, 'Urdu'],
    [/\b(in\s+hebrew|to\s+hebrew)\b|[\u0590-\u05FF]/i, 'Hebrew'],
    [/\b(in\s+pashto|to\s+pashto)\b/i, 'Pashto'],
  ];

  // Prioritize Persian/Farsi/Dari/Pashto/Urdu over generic Arabic script check
  if (/\b(in\s+persian|in\s+farsi|in\s+dari|to\s+persian|to\s+farsi|persian|farsi|dari)\b/i.test(lower) && /\b(in|to|bilingual|translate)\b/i.test(lower)) {
    language = 'Persian';
    direction = 'rtl';
  } else if (/\b(in\s+urdu|to\s+urdu)\b/i.test(lower)) {
    language = 'Urdu';
    direction = 'rtl';
  } else if (/\b(in\s+pashto|to\s+pashto)\b/i.test(lower)) {
    language = 'Pashto';
    direction = 'rtl';
  } else {
    for (const [re, name] of rtlLangs) {
      if (re.test(raw)) {
        language = name;
        direction = 'rtl';
        break;
      }
    }
  }

  if (!language) {
    const ltrMatch = lower.match(
      /\b(?:in|to|into|bilingual\s+english[-\s]+)\s+(spanish|french|german|italian|portuguese|turkish|russian|chinese|mandarin|japanese|korean|hindi|dutch|swedish|polish)\b/i
    );
    if (ltrMatch) {
      const lang = ltrMatch[1];
      language = lang[0].toUpperCase() + lang.slice(1).toLowerCase();
      if (/\bbilingual\b/i.test(lower)) language = `Bilingual English–${language}`;
    }
  } else if (/\bbilingual\b/i.test(lower)) {
    language = `Bilingual English–${language}`;
  }

  let audience: string | undefined;
  if (/\b(kids|children|elementary|grade\s+[1-6]|young\s+learners|10.?year.?olds?)\b/i.test(lower)) {
    audience = 'Kids / Young Learners';
  } else if (/\b(a1|a2|complete\s+beginners?|absolute\s+beginners?|beginners?)\b/i.test(lower)) {
    audience = 'Beginners (A1–A2)';
  } else if (/\b(b1|b2|intermediate)\b/i.test(lower)) {
    audience = 'Intermediate (B1–B2)';
  } else if (/\b(c1|c2|advanced|university|college|graduate|phd|undergraduate)\b/i.test(lower)) {
    audience = 'University / Advanced';
  } else if (/\b(high\s+school|middle\s+school|teens|teenagers|students)\b/i.test(lower)) {
    audience = 'Students';
  } else if (/\b(investors?|board|executives?|c.?suite|ceo|leadership)\b/i.test(lower)) {
    audience = 'Executives & Investors';
  } else if (/\b(developers?|engineers?|architects?|programmers?)\b/i.test(lower)) {
    audience = 'Software Engineers';
  }

  return { language, direction, audience };
}

export function detectRequestedOutputFormat(prompt: string, slashCmd?: string): SlideOutputFormat {
  const cmd = slashCmd?.toLowerCase();
  if (cmd === 'docx' || cmd === 'doc') return 'docx';
  if (cmd === 'xlsx' || cmd === 'excel') return 'xlsx';
  if (cmd === 'pdf') return 'pdf';
  if (cmd === 'ppt' || cmd === 'pptx') return 'pptx';

  const lower = prompt.toLowerCase();
  const asksPpt = /\b(ppt|ppts|pptx|powerpoint|powerpont)\b/.test(lower);
  const asksXlsx = /\b(xlsx|excel|spreadsheet|workbook)\b/.test(lower);
  const asksDocx = /\b(docx|word\s+doc(?:ument)?|word\s+file|handout|study\s+guide)\b/.test(lower);
  const asksPdf = /\b(pdf|pdfs|pdf\s+report|pdf\s+document)\b/.test(lower);

  if (asksXlsx && !asksPpt && !/\bslides?\b/.test(lower)) return 'xlsx';
  if (asksDocx && !asksPpt && !/\bslides?\b/.test(lower)) return 'docx';
  if (asksPpt) return 'pptx';
  if (asksPdf) return 'pdf';
  return 'slides';
}

/**
 * Detects whether a user chat message is asking Lumina to create a PowerPoint (.pptx),
 * PDF, Word (.docx), Excel (.xlsx), or interactive slide presentation.
 */
export function detectSlideDeckIntent(prompt: string): DetectedSlideDeckIntent | null {
  const trimmed = prompt.trim();
  if (!trimmed) return null;

  const slashMatch = trimmed.match(/^\/(slides|slide|deck|pdf|ppt|pptx|docx|doc|xlsx|excel)\b\s*([\s\S]*)$/i);
  const body = slashMatch ? slashMatch[2]?.trim() || 'Presentation Overview' : trimmed;

  if (!slashMatch) {
    if (NON_CREATION_PDF_RE.test(trimmed)) return null;
    if (SLIDE_CODE_REQUEST_RE.test(trimmed) && /\b(ppt|pptx|powerpoint|slide|slides|presentation|pdf|docx|xlsx)\b/i.test(trimmed)) {
      return null;
    }
    const hasCreationVerb = SLIDE_CREATION_VERB_RE.test(trimmed);
    const hasNoun = SLIDE_NOUN_RE.test(trimmed);
    const looksLikeQuestion = SLIDE_KNOWLEDGE_QUESTION_RE.test(trimmed);
    if (looksLikeQuestion && !/\b(create|make|build|generate|design|draft|prepare|produce|export|turn|convert)\b/i.test(trimmed)) {
      return null;
    }
    if (!(hasCreationVerb && hasNoun)) {
      const topicStyleRequest =
        SLIDE_TOPIC_STYLE_RE.test(trimmed) ||
        (!looksLikeQuestion && SLIDE_NOUN_ENDING_RE.test(trimmed));
      if (!topicStyleRequest) return null;
      if (/^(i|we|you|they|he|she|it|please|can|could|would|should|do|does|did|is|are|was|were)\b/i.test(trimmed)) {
        return null;
      }
    }
  }

  const countMatch =
    body.match(/\b(\d{1,2})\s*[-–]?\s*(slides?|slids?|pages?|cards?|sections?|ppts?|pptx)\b/i) ??
    body.match(/\b(?:slides?|pages?|sections?|ppts?)\s*[:=]\s*(\d{1,2})\b/i);
  const parsedCount = countMatch ? parseInt(countMatch[1], 10) : 10;
  const slideCount = Math.max(3, Math.min(25, Number.isFinite(parsedCount) ? parsedCount : 10));

  const requestedFormat = detectRequestedOutputFormat(trimmed, slashMatch?.[1]);
  const cleanedTopic = cleanSlideTopic(body);
  const genre = classifyDeckGenre(`${cleanedTopic} ${trimmed}`);
  const profile = extractPromptProfile(trimmed);

  return {
    topic: cleanedTopic,
    originalPrompt: trimmed,
    genre,
    slideCount,
    requestedFormat,
    templateId: pickTemplateFromPrompt(trimmed, genre),
    profile,
  };
}

/**
 * Detects when the user in Chat is asking to modify their existing/active presentation deck
 * (e.g. "change slide 3 to a quiz", "translate this deck to Spanish", "add 2 slides about past tense").
 */
export function detectSlideEditIntent(
  prompt: string,
  activeDeckSlideCount?: number,
  activeSlideIndex?: number
): DetectedSlideEditIntent | null {
  if (!activeDeckSlideCount || activeDeckSlideCount <= 0) return null;
  const trimmed = prompt.trim();
  if (!trimmed || trimmed.startsWith('/')) return null;

  const lower = trimmed.toLowerCase();
  const activeIndex = Math.max(
    0,
    Math.min(activeDeckSlideCount - 1, Math.round(activeSlideIndex ?? 0))
  );

  // A fresh "make/create/build a presentation/slides..." request should create a new deck,
  // not be misread as editing the currently active deck's slide.
  const startsWithCreationVerb =
    /^\s*(?:(?:please|hey|hi|ok|okay|can\s+you|could\s+you|would\s+you|go\s+ahead\s+and)\s+)?(?:create|make|build|generate|design|draft|prepare|produce)\b/i.test(
      trimmed
    );
  if (
    startsWithCreationVerb &&
    SLIDE_NOUN_RE.test(trimmed) &&
    !/\b(this|the|my|current|existing)\s+(deck|presentation|slides?|ppt|pptx)\b/i.test(lower)
  ) {
    return null;
  }

  // Explicit range: "slides 2 to 5" / "slides 2-5"
  const rangeMatch = lower.match(/\bslides?\s+(\d{1,2})\s*(?:to|through|-|–)\s*(\d{1,2})\b/);
  if (rangeMatch) {
    const start = Math.max(1, Math.min(activeDeckSlideCount, parseInt(rangeMatch[1], 10)));
    const end = Math.max(start, Math.min(activeDeckSlideCount, parseInt(rangeMatch[2], 10)));
    return {
      instruction: trimmed,
      scope: 'range',
      slideIndex: start - 1,
      rangeStart: start,
      rangeEnd: end,
    };
  }

  const editVerb =
    /\b(change|update|edit|rewrite|redesign|turn|convert|replace|swap|refresh|add|insert|delete|remove|split|improve|make|fix|translate|put|give|shorten|simplify|condense|trim|expand|restyle|polish|adapt|different|new)\b/i;

  // Explicit single slide reference: "slide 3", "on slide 4", "change slide 2 to a quiz"
  const singleMatch = lower.match(/\bslide\s+#?(\d{1,2})\b/);
  if (singleMatch && editVerb.test(lower)) {
    const num = Math.max(1, Math.min(activeDeckSlideCount, parseInt(singleMatch[1], 10)));
    const isStructural = /\b(insert|add\s+a?\s*slide|after\s+slide|before\s+slide|delete\s+slide|remove\s+slide|split\s+slide)\b/i.test(
      lower
    );
    return {
      instruction: trimmed,
      scope: isStructural ? 'all' : 'single',
      slideIndex: num - 1,
    };
  }

  // Ordinal single-slide references: "first slide", "last slide", "second slide", "this/current slide"
  const ordinalMatch = lower.match(
    /\b(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|last|current|this)\s+slide\b/
  );
  if (ordinalMatch && editVerb.test(lower)) {
    const word = ordinalMatch[1];
    const wordMap: Record<string, number> = {
      first: 0,
      second: 1,
      third: 2,
      fourth: 3,
      fifth: 4,
      sixth: 5,
      seventh: 6,
      eighth: 7,
      ninth: 8,
      tenth: 9,
    };
    const idx =
      word === 'last'
        ? activeDeckSlideCount - 1
        : word === 'current' || word === 'this'
          ? activeIndex
          : Math.min(activeDeckSlideCount - 1, wordMap[word] ?? 0);
    return {
      instruction: trimmed,
      scope: 'single',
      slideIndex: idx,
    };
  }

  const mentionsWholeDeck =
    /\b(all|every|entire|whole|across\s+the|deck[-\s]?wide)\b/i.test(lower) ||
    /\b(this|the|my|current|existing)\s+(deck|presentation|slides|ppt|pptx|lesson\s+deck)\b/i.test(lower);

  // Direct image/photo/visual changes without explicitly naming a slide -> active slide
  const wantsImageEdit =
    /\b(image|photo|picture|visual|illustration|artwork|graphic|background|banner)\b/i.test(lower) &&
    /\b(change|replace|swap|refresh|update|new|different|another|remove|delete|clear|add|put|generate|redesign)\b/i.test(
      lower
    );
  if (wantsImageEdit && !mentionsWholeDeck) {
    return {
      instruction: trimmed,
      scope: 'single',
      slideIndex: activeIndex,
    };
  }

  // Theme/template/style changes apply to the whole deck
  const wantsThemeEdit =
    /\b(theme|template|style|palette|color\s*scheme|colors?|look|design)\b/i.test(lower) &&
    /\b(change|switch|apply|use|different|another|new|try|restyle|update|set|make)\b/i.test(lower);
  if (wantsThemeEdit) {
    return {
      instruction: trimmed,
      scope: 'all',
      slideIndex: activeIndex,
    };
  }

  // Concise / texty / density edits keep the current slide scope unless the user says all/deck
  const wantsDensityEdit =
    /\b(concise|shorter|short|condense|simplify|trim|less\s+text|texty|more\s+text|wordy|detailed|more\s+detail|expand|bullets?)\b/i.test(
      lower
    ) && /\b(make|more|less|fewer|add|reduce|shorten|simplify|condense|trim|expand|rewrite|turn)\b/i.test(lower);
  if (wantsDensityEdit && !mentionsWholeDeck) {
    return {
      instruction: trimmed,
      scope: 'single',
      slideIndex: activeIndex,
    };
  }

  const hasEditVerb = editVerb.test(lower);
  if (mentionsWholeDeck && hasEditVerb) {
    return {
      instruction: trimmed,
      scope: 'all',
      slideIndex: 0,
    };
  }

  // Short imperative follow-ups with an active deck ("make it more concise", "use a different image")
  if (
    hasEditVerb &&
    trimmed.length <= 100 &&
    /^(please\s+)?(change|replace|swap|refresh|update|make|shorten|simplify|condense|trim|restyle|rewrite|edit|fix|add|remove|delete|use|put|give|turn)\b/i.test(
      trimmed
    )
  ) {
    return {
      instruction: trimmed,
      scope: 'single',
      slideIndex: activeIndex,
    };
  }

  return null;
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
    lesson: `You are a Master Educator, Curriculum Designer, and Subject-Matter Expert creating an engaging, natural, crystal-clear LESSON presentation.
PEDAGOGICAL STYLE RULES:
- Make it look, read, and feel like a REAL classroom / self-study lesson — warm, clear, approachable, and genuinely educational. NEVER use corporate buzzwords like "ROI", "Throughput", "Legacy Bottlenecks", "Stakeholders", or "Phased Q1-Q4 Rollout".
- NATURAL, VARIED TITLES (CRITICAL):
  * Write every slide title like a real teacher or textbook author — short, specific, natural, and completely distinct from one another.
  * NEVER repeat the deck topic phrase (e.g. "Learn English", "Learning English"), "Lesson:", "About", or the same leading verb (e.g. "Listen...", "Practice...") across multiple slide titles.
  * Good title sequence for "How to Learn English": "Welcome & Goals", "Start with Everyday Sounds", "Greetings That Sound Natural", "Build Words in Context", "How Simple Sentences Work", "Speaking Without Fear", "Common Mistakes to Avoid", "Quick Check", "Your 15-Minute Routine", "Next Steps".
- Teach REAL concrete content for the subject! For example:
  * If teaching English / a language: include real greetings & self-introduction dialogues, core grammar/sentence-building examples, everyday polite phrases, Common Mistakes vs. Correct Usage (using "comparison" layout), fluency milestones (using "timeline"), pronunciation or confidence tips, and a short interactive practice/quiz.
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
   - NEVER repeat the deck's topic name, "Lesson", "About", or the same leading word across multiple slide titles. Every slide title must be unique, concise, and natural.
2. OUTPUT FORMAT: Return STRICTLY a single valid JSON object (no markdown fences, no commentary outside JSON).

JSON schema:
{
  "title": "Clean, Typo-Free Publication-Grade Title",
  "subtitle": "Short engaging subtitle fitting the topic and audience",
  "templateId": "obsidian-executive|swiss-atelier|nordic-frost|editorial-broadsheet|midnight-keynote|emerald-ledger|copper-foundry|cobalt-blueprint|ivory-monograph|carbon-terminal|royal-boardroom|sandstone-studio|monochrome-gallery|aurora-slate|forest-summit|terracotta-press|titanium-pro|velvet-plum|oceanic-strategy|graphite-minimal",
  "direction": "ltr|rtl",
  "language": "Optional language label (e.g. English, Spanish, Arabic, Bilingual English-Persian)",
  "audience": "Optional audience label (e.g. Beginners A1-A2, Kids, University, Executives)",
  "slides": [
    {
      "layout": "title|bullets|visual|chart|two-column|metrics|timeline|comparison|quote|quiz|dialogue|code|diagram|closing",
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
        "rows": [{ "label": "Age", "left": "I have 20 years.", "right": "I am 20 years old." }]
      },
      "quote": { "text": "Memorable insight or proverb", "author": "Attribution", "role": "Context" },
      "quiz": {
        "question": "Clear check-for-understanding question",
        "options": ["Option A", "Option B", "Option C", "Option D"],
        "correctIndex": 1,
        "explanation": "Brief 1-sentence reason why this answer is right"
      },
      "dialogue": {
        "speakerA": "Maya",
        "speakerB": "Liam",
        "context": "Everyday coffee shop greeting",
        "turns": [
          { "speaker": "A", "text": "Hi! Nice to meet you.", "translation": "Optional translation for bilingual lessons" },
          { "speaker": "B", "text": "Nice to meet you too! Where are you from?" }
        ]
      },
      "code": {
        "language": "python",
        "code": "def greet(name):\n    return f'Hello, {name}!'",
        "caption": "Short explanation of what the snippet demonstrates"
      },
      "diagram": {
        "kind": "flow|cycle|hierarchy",
        "title": "Short Diagram Title",
        "nodes": [
          { "id": "n1", "label": "Subject", "detail": "Who performs the action" },
          { "id": "n2", "label": "Verb", "detail": "The action or state" },
          { "id": "n3", "label": "Object", "detail": "Who receives the action" }
        ]
      },
      "citation": "Optional concise source citation when derived from a paper or report",
      "notes": "1-2 sentence speaker/teacher note"
    }
  ]
}

LAYOUT RULES:
- Slide 1 MUST use layout "title". Final slide MUST use layout "closing".
- Vary layouts naturally across the deck:
  * For language/educational lessons: use "dialogue" for conversations, "diagram" for grammar/process maps, "quiz" for knowledge checks, "comparison" for mistakes vs. correct usage, and "visual" for concept intros.
  * For coding/technical decks: include "code" for clean runnable snippets and "diagram" for architecture/data flows.
- Always include a concise, vivid "imagePrompt" (no text overlays) on Slide 1 ("title") and on every "visual" slide so the presentation is richly illustrated.
- Populate ONLY the structured fields matching each slide's chosen layout.
- If the requested language is Arabic, Persian, Farsi, Dari, Hebrew, Pashto, or Urdu, set "direction": "rtl" and write all slide content naturally in that language.
- Generate the EXACT requested number of slides.`;
}

const UPDATE_SINGLE_SLIDE_PROMPT = `You are a super-smart Presentation Editor updating ONE specific slide inside an existing slide deck.
Understand casual requests, fix any spelling/casing typos automatically, and stay 100% faithful to the deck's genre, language, and tone (e.g., if this is an educational lesson, write clear learner-friendly teaching examples — never corporate buzzwords).
Return ONLY a valid JSON object (no markdown fences, no prose):
{
  "summary": "Short 5-10 word summary of what changed",
  "slide": {
    "layout": "title|bullets|visual|chart|two-column|metrics|timeline|comparison|quote|quiz|dialogue|code|diagram|closing",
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
    "quiz": { "question": "...", "options": ["...", "...", "...", "..."], "correctIndex": 0, "explanation": "..." },
    "dialogue": { "speakerA": "...", "speakerB": "...", "context": "...", "turns": [{ "speaker": "A", "text": "..." }] },
    "code": { "language": "...", "code": "...", "caption": "..." },
    "diagram": { "kind": "flow|cycle|hierarchy", "title": "...", "nodes": [{ "id": "n1", "label": "...", "detail": "..." }] },
    "citation": "...",
    "notes": "..."
  }
}
Populate the fields matching the slide's layout cleanly and concisely with real domain substance.`;

const UPDATE_ALL_SLIDES_PROMPT = `You are a super-smart Presentation Director updating an ENTIRE slide deck (or performing structural operations like adding, splitting, merging, reordering, or translating slides) based on the user's request.
Understand casual requests and typos effortlessly, fix spelling/casing in titles and copy, and match the requested or existing genre/style/language authentically.
You may rewrite slides, adjust reading level/audience, translate into any language (set "direction": "rtl" for Arabic/Persian/Hebrew/Urdu), change layouts (including quiz, dialogue, code, diagram, chart, visual), generate speaker notes, add/insert/split/delete slides, or update templateId.
Return ONLY a valid JSON object (no markdown fences, no prose):
{
  "summary": "Short 5-12 word summary of the deck update",
  "deck": {
    "title": "...",
    "subtitle": "...",
    "templateId": "...",
    "direction": "ltr|rtl",
    "language": "...",
    "audience": "...",
    "slides": [ ... ]
  }
}
Every slide must follow the valid layout schema (title|bullets|visual|chart|two-column|metrics|timeline|comparison|quote|quiz|dialogue|code|diagram|closing) with crisp, scannable content.`;

const UPDATE_RANGE_SLIDES_PROMPT = `You are a super-smart Presentation Editor updating a SPECIFIC SUBSET (range) of slides inside an existing presentation deck.
Preserve the deck's language, genre, and continuity with surrounding slides. Return ONLY a valid JSON object:
{
  "summary": "Short 5-12 word summary of what changed across these slides",
  "slides": [ ...updated slide objects for the requested range only... ]
}
Every slide must use a valid layout (title|bullets|visual|chart|two-column|metrics|timeline|comparison|quote|quiz|dialogue|code|diagram|closing).`;

const OUTLINE_SYSTEM_PROMPT = `You are a Master Presentation Planner designing a crisp slide-by-slide blueprint BEFORE full writing.
Interpret casual prompts and typos cleanly; never copy raw command words into the title.
Match the exact genre (lesson, academic, technical, pitch, general), language, and audience level.
Return ONLY a valid JSON object:
{
  "title": "Clean Publication-Grade Title",
  "subtitle": "Short framing subtitle",
  "templateId": "nordic-frost|sandstone-studio|editorial-broadsheet|obsidian-executive|cobalt-blueprint|carbon-terminal|swiss-atelier|midnight-keynote|emerald-ledger|ivory-monograph",
  "direction": "ltr|rtl",
  "language": "Optional language",
  "audience": "Optional audience",
  "outline": [
    {
      "title": "Crisp slide headline (max 9 words)",
      "layout": "title|bullets|visual|chart|two-column|metrics|timeline|comparison|quote|quiz|dialogue|code|diagram|closing",
      "section": "Short chapter label",
      "summary": "1-sentence description of the concrete content/examples on this slide"
    }
  ]
}
Slide 1 MUST be "title", final slide MUST be "closing". Generate the exact requested slide count with varied, appropriate layouts.`;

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
/**
 * Deterministic post-processing pass that guarantees every generated deck feels
 * natural and cohesive even on smaller/faster models (e.g. DeepSeek Flash):
 * - Strips redundant "Slide 2:", "Lesson 3:", "Part 1 -" prefixes.
 * - Removes repeated deck-topic echoes (e.g. "Learn English" / "Learning English")
 *   from middle slide titles when they appear repeatedly.
 * - Deduplicates identical titles.
 * - Fills missing speaker notes so Narrate mode reads every slide smoothly.
 */
function polishDeckQuality(
  deck: SlideDeckDocument,
  topic: string,
  genre: SlideDeckGenre
): SlideDeckDocument {
  const topicClean = topic.replace(/^how\s+to\s+/i, '').trim();
  const topicPatterns: RegExp[] = [];
  if (topic.length >= 5) {
    topicPatterns.push(new RegExp(`\\s*[:\\-–—]\\s*${topic.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'i'));
    topicPatterns.push(new RegExp(`\\b(?:about|for|in)\\s+${topic.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'i'));
  }
  if (topicClean.length >= 4 && topicClean.toLowerCase() !== topic.toLowerCase()) {
    const escaped = topicClean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    topicPatterns.push(new RegExp(`\\s*[:\\-–—]\\s*${escaped}\\s*$`, 'i'));
    topicPatterns.push(new RegExp(`\\b(?:about|for|in|to|of)\\s+${escaped}\\s*$`, 'i'));
    topicPatterns.push(new RegExp(`\\b(?:learn|learning)\\s+${escaped}\\b`, 'i'));
  }

  const seenTitles = new Set<string>();
  const leadingWordCounts = new Map<string, number>();

  const polishedSlides = deck.slides.map((slide, idx) => {
    const isCover = idx === 0 && slide.layout === 'title';
    let nextTitle = (slide.title || '').trim();

    if (!isCover) {
      // Strip robotic prefixes like "Slide 2:", "Lesson 3 -", "Part 1:"
      nextTitle = nextTitle
        .replace(/^(?:slide|part|lesson|section|chapter)\s*\d*\s*[:\-–—]\s*/i, '')
        .trim();

      // Count how often this title echoes the topic phrase or repeats a leading verb
      const echoesTopic =
        topicPatterns.some((re) => re.test(nextTitle)) ||
        (topicClean.length >= 5 && nextTitle.toLowerCase().includes(topicClean.toLowerCase()));
      if (echoesTopic && deck.slides.length >= 4) {
        let stripped = nextTitle;
        for (const re of topicPatterns) {
          stripped = stripped.replace(re, '').trim();
        }
        stripped = stripped.replace(/[:\-–—,\s]+$/g, '').trim();
        if (stripped.split(/\s+/).length >= 2) {
          nextTitle = stripped.charAt(0).toUpperCase() + stripped.slice(1);
        }
      }

      // If a leading word like "Listen" repeats 3+ times across middle slides, strip it if remainder is meaningful
      const words = nextTitle.split(/\s+/);
      const firstWord = (words[0] || '').toLowerCase().replace(/[^a-z]/g, '');
      const count = (leadingWordCounts.get(firstWord) ?? 0) + 1;
      leadingWordCounts.set(firstWord, count);
      if (count >= 3 && words.length >= 3 && /^(listen|listening|learn|learning|practice|practicing|understand|understanding)$/i.test(firstWord)) {
        const rest = words.slice(1).join(' ').replace(/^(?:to|about|with|for|the|on|in)\s+/i, '').trim();
        if (rest.length >= 4) {
          nextTitle = rest.charAt(0).toUpperCase() + rest.slice(1);
        }
      }
    }

    if (!nextTitle) nextTitle = isCover ? deck.title : `Section ${idx}`;

    // Deduplicate identical titles across non-cover slides
    const key = nextTitle.toLowerCase();
    if (!isCover && seenTitles.has(key)) {
      nextTitle = `${nextTitle} (${idx + 1})`;
    }
    seenTitles.add(nextTitle.toLowerCase());

    // Ensure every slide has natural speaker notes for Narrate / Video mode
    let nextNotes = slide.notes?.trim();
    if (!nextNotes) {
      const firstBullet = slide.bullets?.[0]?.trim();
      nextNotes = isCover
        ? `Welcome to ${deck.title}. ${slide.subtitle || `Let's explore the key ideas step by step.`}`
        : firstBullet
          ? `${nextTitle}. ${firstBullet}`
          : `${nextTitle}. ${slide.subtitle || `Key takeaway for this ${genre === 'lesson' ? 'lesson' : 'section'}.`}`;
    }

    return {
      ...slide,
      title: nextTitle,
      notes: nextNotes,
    };
  });

  return {
    ...deck,
    slides: polishedSlides,
  };
}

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
      const wantsVisual =
        slide.layout === 'visual' ||
        (slide.layout === 'title' && idx === 0) ||
        Boolean(aiPrompt);
      if (!wantsVisual) return slide;

      const visualPrompt = aiPrompt || `${deck.title}: ${slide.title}`;
      const pos = normalizeImagePosition(
        raw?.imagePosition,
        slide.layout === 'title' ? 'right' : idx % 2 === 1 ? 'right' : 'left'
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

function extractSourceSentences(sourceText?: string): string[] {
  if (!sourceText) return [];
  const cleaned = sourceText
    .replace(/```[\s\S]*?```/g, (m) => m.replace(/\s+/g, ' '))
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_`~|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return [];
  const raw = cleaned.split(/(?<=[.!?])\s+|\s+•\s+|\s+—\s+/);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw) {
    const sentence = part.replace(/^[\s\-•\d.)]+/, '').trim();
    if (sentence.length < 32 || sentence.length > 280) continue;
    const key = sentence.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(sentence);
    if (out.length >= 60) break;
  }
  return out;
}

function topicKeyword(topic: string): string {
  const stop = new Set([
    'about', 'with', 'from', 'into', 'that', 'this', 'your', 'their', 'have', 'will',
    'presentation', 'slides', 'slide', 'deck', 'powerpoint', 'lesson', 'topic', 'guide',
    'the', 'and', 'for', 'in', 'of', 'on', 'to', 'a', 'an', 'or',
  ]);
  const primaryPhrase = topic.split(/\s+(?:in|of|for|on|about|with)\s+/i)[0] || topic;
  const words = primaryPhrase
    .split(/[^A-Za-z0-9+#.]+/)
    .map((w) => w.trim())
    .filter((w) => w.length > 2 && !stop.has(w.toLowerCase()));
  return words.slice(0, 3).join(' ') || topic;
}

function buildSourceDrivenFallbackDeck(
  title: string,
  slideCount: number,
  chosenTemplate: SlideTemplateId,
  genre: SlideDeckGenre,
  sourceText?: string
): SlideDeckDocument {
  const clamped = Math.max(3, Math.min(25, slideCount));
  const now = new Date().toISOString();
  const sentences = extractSourceSentences(sourceText);
  const keyword = topicKeyword(title);

  const buckets: string[][] = Array.from({ length: Math.max(1, clamped - 2) }, () => []);
  if (sentences.length > 0) {
    const baseSize = Math.floor(sentences.length / buckets.length);
    const remainder = sentences.length % buckets.length;
    let cursor = 0;
    for (let b = 0; b < buckets.length; b++) {
      const take = baseSize + (b < remainder ? 1 : 0);
      buckets[b] = sentences.slice(cursor, cursor + take).slice(0, 5);
      cursor += take;
    }
  }

  const slides: SlideItem[] = [
    {
      id: makeSlideId('s1'),
      layout: 'title',
      section: 'Introduction',
      kicker: genre === 'lesson' ? 'Lesson Overview' : 'Presentation Overview',
      title,
      subtitle:
        sentences.length > 0
          ? sentences[0].slice(0, 190)
          : `A focused ${clamped}-slide overview of ${title}.`,
      image: {
        url: buildEditorialSlideVisualUrl(`${title} cover`, chosenTemplate),
        alt: `${title} cover`,
        prompt: `Editorial visual representing ${title}`,
        position: 'right',
        fit: 'cover',
      },
      notes: `Introduce ${title} and outline the key ideas covered in this deck.`,
    },
  ];

  const naturalFallbackSlides =
    genre === 'lesson'
      ? [
          {
            title: 'Where to Start',
            section: 'Foundations',
            kicker: 'Getting Started',
            bullets: [
              'Focus on one clear goal at a time instead of memorizing everything at once.',
              'Start with the most frequent words, ideas, or patterns you will use every day.',
              'Keep early sessions short and consistent so progress feels effortless.',
            ],
          },
          {
            title: 'Core Building Blocks',
            section: 'Core Concepts',
            kicker: 'Essentials',
            bullets: [
              'Understand how the key parts fit together before chasing edge cases.',
              'Learn in small, meaningful chunks rather than isolated facts.',
              'Write down one simple rule and one real example for each concept.',
            ],
          },
          {
            title: 'See It in Context',
            section: 'Examples',
            kicker: 'Real Usage',
            bullets: [
              'Notice how ideas appear naturally in real conversations, articles, or projects.',
              'Compare two similar examples to spot what changes and what stays the same.',
              'Try paraphrasing an example in your own words right after reading it.',
            ],
          },
          {
            title: 'Active Practice Beats Passive Study',
            section: 'Practice',
            kicker: 'Hands-On',
            bullets: [
              'Spend more time recalling, speaking, or solving than simply re-reading notes.',
              'Say your answers out loud or teach the idea briefly to someone else.',
              'Short daily repetitions build stronger memory than one long weekend session.',
            ],
          },
          {
            title: 'Common Mistakes to Avoid',
            section: 'Pitfalls',
            kicker: 'Watch Out',
            bullets: [
              'Waiting to feel "ready" before using what you already know.',
              'Jumping between too many resources instead of finishing one clear path.',
              'Treating mistakes as failures instead of useful feedback on what to refine.',
            ],
          },
          {
            title: 'Build a Simple Routine',
            section: 'Habits',
            kicker: 'Daily Plan',
            bullets: [
              'Pick a fixed 15–20 minute window each day that is easy to protect.',
              'Mix quick review, one new idea, and five minutes of active use.',
              'Track your streak weekly and adjust the difficulty as you grow.',
            ],
          },
          {
            title: 'Measuring Your Progress',
            section: 'Growth',
            kicker: 'Check-In',
            bullets: [
              'Revisit something that felt hard two weeks ago and notice the difference.',
              'Look for small real-world wins instead of vague perfection.',
              'Set one concrete milestone for the next 30 days.',
            ],
          },
          {
            title: 'Keeping Momentum Going',
            section: 'Next Stage',
            kicker: 'Consistency',
            bullets: [
              'Connect practice to topics you genuinely enjoy and care about.',
              'Share progress with a study partner or community for accountability.',
              'Rest when tired, then return gently the next day.',
            ],
          },
        ]
      : [
          {
            title: 'Context & Overview',
            section: 'Overview',
            kicker: 'Introduction',
            bullets: [
              `Frame the core purpose and scope of ${title}.`,
              'Highlight the main challenge or opportunity driving attention today.',
              'Align on the key terms used throughout this presentation.',
            ],
          },
          {
            title: 'Core Components',
            section: 'Structure',
            kicker: 'Foundations',
            bullets: [
              'Break the subject into its primary building blocks and roles.',
              'Explain how those components interact in practice.',
              'Identify which part creates the greatest leverage.',
            ],
          },
          {
            title: 'Real-World Example',
            section: 'Case Study',
            kicker: 'In Practice',
            bullets: [
              'Walk through a concrete scenario from start to finish.',
              'Note the practical decisions and trade-offs involved.',
              'Capture the clearest takeaway anyone can apply immediately.',
            ],
          },
          {
            title: 'Common Misconceptions',
            section: 'Perspective',
            kicker: 'Key Insight',
            bullets: [
              'Clarify assumptions that often lead to confusion or wasted effort.',
              'Contrast the common myth with what works in practice.',
              'Offer a simple rule of thumb to remember the difference.',
            ],
          },
          {
            title: 'Practical Takeaways',
            section: 'Application',
            kicker: 'Actionable',
            bullets: [
              'Turn the main findings into clear, doable next steps.',
              'Prioritize high-impact actions that can begin right away.',
              'Define how you will know the approach is working.',
            ],
          },
        ];

  const middleCount = Math.max(1, clamped - 2);
  for (let m = 0; m < middleCount; m++) {
    const content = buckets[m] ?? [];
    const index = m + 2;
    const preset = naturalFallbackSlides[m % naturalFallbackSlides.length];
    const rawHeading =
      content.length > 0
        ? content[0].replace(/[.!?].*$/, '').split(/\s+/).slice(0, 8).join(' ')
        : preset.title;
    const slideTitle = rawHeading.charAt(0).toUpperCase() + rawHeading.slice(1);
    const bulletSource = content.length > 0 ? content : preset.bullets;
    const bullets = bulletSource.slice(0, 4).map((line) => line.slice(0, 220));
    const layout: SlideLayoutId =
      content.length >= 2 && m % 3 === 1 ? 'two-column' : m % 5 === 3 ? 'visual' : 'bullets';

    if (layout === 'two-column') {
      const mid = Math.max(1, Math.ceil(bullets.length / 2));
      slides.push({
        id: makeSlideId(`s${index}`),
        layout: 'two-column',
        section: preset.section,
        kicker: preset.kicker,
        title: slideTitle,
        columns: [
          { heading: 'Key Ideas', points: bullets.slice(0, mid) },
          {
            heading: 'Details & Examples',
            points: bullets.slice(mid).length > 0 ? bullets.slice(mid) : bullets.slice(0, mid),
          },
        ],
        notes: `Walk through the key ideas on "${slideTitle}" with a concrete example.`,
      });
      continue;
    }

    if (layout === 'visual') {
      slides.push({
        id: makeSlideId(`s${index}`),
        layout: 'visual',
        section: preset.section,
        kicker: preset.kicker,
        title: slideTitle,
        bullets,
        callout: content[0]?.slice(0, 180),
        image: {
          url: buildEditorialSlideVisualUrl(`${title} ${slideTitle}`, chosenTemplate),
          alt: `${slideTitle} visual`,
          prompt: `Editorial visual for ${slideTitle}`,
          position: m % 2 === 0 ? 'right' : 'left',
          fit: 'cover',
        },
        notes: `Use the visual to reinforce "${slideTitle}".`,
      });
      continue;
    }

    slides.push({
      id: makeSlideId(`s${index}`),
      layout: 'bullets',
      section: preset.section,
      kicker: preset.kicker,
      title: slideTitle,
      bullets,
      notes: `Elaborate on each point on "${slideTitle}" naturally.`,
    });
  }

  const closingPoints =
    sentences.length >= 3
      ? sentences.slice(-3).map((line) => line.slice(0, 220))
      : [
          `Review the core ideas covered in ${title}.`,
          `Explain ${keyword} in your own words using one concrete example.`,
          `Note one question to explore next about ${title}.`,
        ];

  slides.push({
    id: makeSlideId(`s${clamped}`),
    layout: 'closing',
    section: 'Wrap-Up',
    kicker: genre === 'lesson' ? 'Review & Practice' : 'Key Takeaways',
    title: 'Summary & Next Steps',
    subtitle: `Consolidating the main ideas from ${title}.`,
    bullets: closingPoints,
    callout: 'Questions & Discussion',
    notes: `Close by revisiting the main points and inviting questions about ${title}.`,
  });

  return {
    id: makeSlideId('deck'),
    title,
    subtitle:
      sentences.length > 0
        ? sentences[0].slice(0, 160)
        : `${clamped}-slide ${genre === 'lesson' ? 'lesson' : 'presentation'} on ${title}`,
    author: 'Lumina Workspace',
    templateId: chosenTemplate,
    aspectRatio: '16:9',
    transition: 'fade',
    slides,
    createdAt: now,
    updatedAt: now,
  };
}

function buildLessonFallbackDeck(
  title: string,
  slideCount: number,
  chosenTemplate: SlideTemplateId,
  sourceText?: string
): SlideDeckDocument {
  return buildSourceDrivenFallbackDeck(title, slideCount, chosenTemplate, 'lesson', sourceText);
}

/**
 * Genre-aware deterministic offline fallback so Slide Studio produces genuinely relevant,
 * typo-free decks even when no cloud AI key is configured.
 */
function buildDeterministicFallbackDeck(
  topic: string,
  slideCount: number,
  templateId?: SlideTemplateId,
  genreOverride?: SlideDeckGenre,
  sourceText?: string
): SlideDeckDocument {
  const title = cleanSlideTopic(topic);
  const genre = genreOverride ?? classifyDeckGenre(topic);
  const chosenTemplate: SlideTemplateId =
    templateId ?? pickTemplateFromPrompt(topic, genre) ?? 'obsidian-executive';

  if (genre === 'lesson') {
    return buildLessonFallbackDeck(title, slideCount, chosenTemplate, sourceText);
  }
  if (sourceText && extractSourceSentences(sourceText).length >= 3) {
    return buildSourceDrivenFallbackDeck(title, slideCount, chosenTemplate, genre, sourceText);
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

export interface GeneratedSlideOutline {
  title: string;
  subtitle?: string;
  templateId: SlideTemplateId;
  direction: 'ltr' | 'rtl';
  language?: string;
  audience?: string;
  outline: SlideOutlineItem[];
  engine: string;
}

/**
 * Generates an editable slide-by-slide outline blueprint BEFORE full slide generation.
 */
export async function generateSlideOutlineWithAgent(params: {
  prompt: string;
  slideCount?: number;
  templateId?: SlideTemplateId;
  provider?: AIProviderId;
  model?: string;
}): Promise<GeneratedSlideOutline> {
  const slideCount = Math.max(3, Math.min(25, Math.round(params.slideCount ?? 10)));
  const rawInput = params.prompt.trim();
  const cleanedTopic = cleanSlideTopic(rawInput);
  const genre = classifyDeckGenre(`${cleanedTopic} ${rawInput}`);
  const profile = extractPromptProfile(rawInput);
  const preferredTemplate: SlideTemplateId =
    params.templateId ?? pickTemplateFromPrompt(rawInput, genre) ?? 'nordic-frost';

  const userPrompt = [
    `Cleaned Topic: ${cleanedTopic}`,
    `Original Request: ${rawInput}`,
    `Detected Genre: ${genre.toUpperCase()}`,
    profile.language ? `Requested Language: ${profile.language} (direction: ${profile.direction})` : '',
    profile.audience ? `Target Audience/Level: ${profile.audience}` : '',
    `Exact Slide Count: ${slideCount}`,
    `Recommended templateId: ${preferredTemplate}`,
  ]
    .filter(Boolean)
    .join('\n');

  const res = await invokeMultiProviderSlideJson({
    systemPrompt: OUTLINE_SYSTEM_PROMPT,
    userPrompt,
    maxTokens: Math.min(2600, Math.max(900, slideCount * 130)),
    preferredProvider: params.provider,
    preferredModel: params.model,
  });

  if (res?.json && Array.isArray(res.json.outline) && res.json.outline.length > 0) {
    const rawItems = res.json.outline.filter(
      (item): item is Record<string, unknown> => Boolean(item && typeof item === 'object')
    );
    const validLayouts = new Set<SlideLayoutId>([
      'title', 'bullets', 'visual', 'chart', 'two-column', 'metrics',
      'timeline', 'comparison', 'quote', 'quiz', 'dialogue', 'code', 'diagram', 'closing',
    ]);
    const outline: SlideOutlineItem[] = rawItems.slice(0, 25).map((item, idx) => ({
      id: makeSlideId(`o${idx + 1}`),
      title:
        typeof item.title === 'string' && item.title.trim()
          ? item.title.trim().slice(0, 110)
          : `Slide ${idx + 1}`,
      layout: validLayouts.has(item.layout as SlideLayoutId)
        ? (item.layout as SlideLayoutId)
        : idx === 0
          ? 'title'
          : idx === rawItems.length - 1
            ? 'closing'
            : 'bullets',
      section:
        typeof item.section === 'string' && item.section.trim()
          ? item.section.trim().slice(0, 40)
          : undefined,
      summary:
        typeof item.summary === 'string' && item.summary.trim()
          ? item.summary.trim().slice(0, 200)
          : 'Core concepts and examples for this slide.',
    }));
    if (outline.length > 0) {
      return {
        title:
          typeof res.json.title === 'string' && res.json.title.trim()
            ? res.json.title.trim().slice(0, 110)
            : cleanedTopic,
        subtitle:
          typeof res.json.subtitle === 'string' && res.json.subtitle.trim()
            ? res.json.subtitle.trim().slice(0, 180)
            : undefined,
        templateId: params.templateId ?? (res.json.templateId as SlideTemplateId) ?? preferredTemplate,
        direction: res.json.direction === 'rtl' || profile.direction === 'rtl' ? 'rtl' : 'ltr',
        language:
          typeof res.json.language === 'string' && res.json.language.trim()
            ? res.json.language.trim()
            : profile.language,
        audience:
          typeof res.json.audience === 'string' && res.json.audience.trim()
            ? res.json.audience.trim()
            : profile.audience,
        outline,
        engine: res.engine,
      };
    }
  }

  // Deterministic outline derived directly from our genre-aware fallback deck
  const fallbackDeck = buildDeterministicFallbackDeck(cleanedTopic, slideCount, preferredTemplate, genre);
  return {
    title: fallbackDeck.title,
    subtitle: fallbackDeck.subtitle,
    templateId: fallbackDeck.templateId,
    direction: profile.direction,
    language: profile.language,
    audience: profile.audience,
    outline: fallbackDeck.slides.map((s) => ({
      id: makeSlideId('out'),
      title: s.title,
      layout: s.layout,
      section: s.section,
      summary: s.subtitle || s.bullets?.[0] || s.notes || 'Key slide content.',
    })),
    engine: 'local',
  };
}

/**
 * Generates a full presentation slide deck using the active AI provider (with smart
 * typo-fixing, audience/language/RTL awareness, optional outline blueprint, and authentic fallback).
 */
export async function generateSlideDeckWithAgent(params: {
  prompt: string;
  originalPrompt?: string;
  researchContext?: string;
  sourceText?: string;
  slideCount?: number;
  templateId?: SlideTemplateId;
  outputFormat?: SlideOutputFormat;
  outline?: SlideOutlineItem[];
  provider?: AIProviderId;
  model?: string;
}): Promise<{ deck: SlideDeckDocument; engine: string }> {
  const effectiveOutline = Array.isArray(params.outline) && params.outline.length >= 3 ? params.outline.slice(0, 25) : undefined;
  const slideCount = effectiveOutline
    ? effectiveOutline.length
    : Math.max(3, Math.min(25, Math.round(params.slideCount ?? 10)));
  const rawInput = params.originalPrompt?.trim() || params.prompt.trim();
  const cleanedTopic = cleanSlideTopic(params.prompt);
  const genre = classifyDeckGenre(`${cleanedTopic} ${rawInput}`);
  const profile = extractPromptProfile(rawInput);
  const preferredTemplate = params.templateId ?? pickTemplateFromPrompt(rawInput, genre);
  const outputFormat: SlideOutputFormat = params.outputFormat ?? detectRequestedOutputFormat(rawInput);
  const maxTokens = Math.min(8192, Math.max(2800, slideCount * 420));

  const outlineBlock = effectiveOutline
    ? `APPROVED SLIDE-BY-SLIDE BLUEPRINT (follow this exact slide order, titles, and layouts):\n${effectiveOutline
        .map(
          (item, i) =>
            `${i + 1}. [${item.layout}] ${item.title}${item.section ? ` (${item.section})` : ''} — ${item.summary}`
        )
        .join('\n')}`
    : '';

  const researchBlock = params.researchContext?.trim()
    ? `VERIFIED RESEARCH & SOURCE CONTEXT (ground all facts, tables, charts, and citations in these findings):\n${params.researchContext.trim().slice(0, 8000)}`
    : '';

  const userPrompt = [
    `Cleaned Topic: ${cleanedTopic}`,
    `Original User Request (may contain casual phrasing or typos — interpret smartly and fix typos): ${rawInput}`,
    `Detected Presentation Style: ${genre.toUpperCase()}`,
    `Target Output Format: ${outputFormat.toUpperCase()}`,
    profile.language
      ? `Target Language: ${profile.language} (text direction: ${profile.direction.toUpperCase()}). Write all slide copy naturally in this language.`
      : '',
    profile.audience
      ? `Target Audience & Difficulty: ${profile.audience}. Adapt vocabulary, tone, and examples strictly to this level.`
      : '',
    `Exact number of slides required: ${slideCount}`,
    preferredTemplate
      ? `Recommended templateId: ${preferredTemplate}`
      : 'Choose the single best matching templateId from the allowed list.',
    outlineBlock,
    researchBlock,
    outputFormat === 'xlsx'
      ? 'Include rich structured "table" (with headers & rows), "chart" (with numeric series), and "metrics" slides so the exported Excel (.xlsx) workbook contains clear, well-organized quantitative sheets.'
      : genre === 'lesson'
        ? 'Design this as a genuine, natural, engaging LESSON with varied, distinct slide titles (NEVER repeat the topic name, "Lesson:", or the same leading verb like "Listen" across titles). Use real examples, a "dialogue", "math" (LaTeX formula), or "code" slide where fitting, a "diagram" for visual structure, a "quiz" knowledge check, common mistakes vs. natural usage, and a practice closing slide.'
        : 'Ensure Slide 1 is layout "title" and the final slide is layout "closing", with rich visual rhythm across layouts (including "table", "math" when formulas apply, "diagram", "visual", "chart"/"metrics", "comparison", "timeline") and concrete domain substance.',
  ]
    .filter(Boolean)
    .join('\n');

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
    const sanitized = polishDeckQuality(
      sanitizeSlideDeck(
        {
          ...res.json,
          templateId: params.templateId ?? res.json.templateId ?? preferredTemplate,
          outputFormat,
          direction: res.json.direction === 'rtl' || profile.direction === 'rtl' ? 'rtl' : 'ltr',
          language: res.json.language ?? profile.language,
          audience: res.json.audience ?? profile.audience,
        },
        cleanedTopic
      ),
      cleanedTopic,
      genre
    );
    const hydrated = await hydrateDeckSlideImages(sanitized, rawSlides, params.provider, params.model);
    return { deck: hydrated, engine: res.engine };
  }

  const fallback = buildDeterministicFallbackDeck(cleanedTopic, slideCount, preferredTemplate, genre, params.sourceText);
  // If user supplied a custom outline in offline mode, apply their titles & layouts cleanly
  const slides = effectiveOutline
    ? effectiveOutline.map((item, idx) => {
        const base = fallback.slides[idx] ?? createSlideForLayout(item.layout, idx);
        const layoutTemplate = base.layout === item.layout ? base : createSlideForLayout(item.layout, idx);
        return {
          ...layoutTemplate,
          id: makeSlideId(`s${idx + 1}`),
          layout: item.layout,
          section: item.section ?? layoutTemplate.section,
          title: item.title,
          subtitle: item.summary || layoutTemplate.subtitle,
        };
      })
    : fallback.slides;

  return {
    deck: {
      ...fallback,
      outputFormat,
      direction: profile.direction,
      language: profile.language,
      audience: profile.audience,
      slides,
    },
    engine: 'local',
  };
}

const WANTS_IMAGE_RE =
  /\b(image|photo|picture|visual|illustration|artwork|graphic|diagram|background|banner)\b/i;

function inferLayoutFromInstruction(lower: string, currentLayout: SlideLayoutId): SlideLayoutId {
  if (/\b(quiz|multiple\s+choice|question|test\s+check)\b/.test(lower)) return 'quiz';
  if (/\b(dialogue|dialog|conversation|chat\s+example|roleplay)\b/.test(lower)) return 'dialogue';
  if (/\b(code|snippet|program|syntax|script)\b/.test(lower)) return 'code';
  if (/\b(diagram|flowchart|flow\s+chart|concept\s+map|mind\s+map|hierarchy|cycle)\b/.test(lower)) return 'diagram';
  if (/\b(chart|bar\s+chart|line\s+chart|donut|graph|plot)\b/.test(lower)) return 'chart';
  if (/\b(metric|kpi|stat|number)\b/.test(lower)) return 'metrics';
  if (/\b(timeline|roadmap|phase|milestone)\b/.test(lower)) return 'timeline';
  if (/\b(compare|comparison|table|matrix|vs)\b/.test(lower)) return 'comparison';
  if (/\b(two.?col|columns)\b/.test(lower)) return 'two-column';
  if (/\b(quote|testimonial)\b/.test(lower)) return 'quote';
  if (WANTS_IMAGE_RE.test(lower)) return currentLayout === 'title' ? 'title' : 'visual';
  return currentLayout;
}

const SLIDE_THEME_RE = /\b(theme|template|style|palette|color\s*scheme|colors?|look|design)\b/i;
const SLIDE_THEME_VERB_RE = /\b(change|switch|apply|use|different|another|new|try|restyle|update|set|give)\b/i;
const SLIDE_CONCISE_RE = /\b(concise|shorter|short|condense|simplify|trim|less\s+text|brief|minimal|fewer\s+words)\b/i;
const SLIDE_MORE_TEXT_RE = /\b(texty|text-heavy|more\s+text|wordy|detailed|more\s+detail|expand|longer)\b/i;

function truncateSlideText(value: string, maxLen: number): string {
  const clean = value.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, Math.max(8, maxLen - 1)).replace(/[\s,.;:]+$/, '')}…`;
}

function makeSlideConcise(slide: SlideItem): SlideItem {
  const next: SlideItem = { ...slide };
  if (next.subtitle) next.subtitle = truncateSlideText(next.subtitle, 96);
  if (next.bullets) {
    next.bullets = next.bullets.slice(0, 3).map((b) => truncateSlideText(b, 84));
  }
  if (next.columns) {
    next.columns = next.columns.map((col) => ({
      ...col,
      points: col.points.slice(0, 3).map((pt) => truncateSlideText(pt, 76)),
    })) as [SlideColumn, SlideColumn];
  }
  if (next.timeline) {
    next.timeline = next.timeline.slice(0, 3).map((item) => ({
      ...item,
      detail: truncateSlideText(item.detail, 84),
    }));
  }
  if (next.comparison) {
    next.comparison = {
      ...next.comparison,
      rows: next.comparison.rows.slice(0, 3).map((row) => ({
        ...row,
        left: truncateSlideText(row.left, 70),
        right: truncateSlideText(row.right, 70),
      })),
    };
  }
  if (next.callout) next.callout = truncateSlideText(next.callout, 104);
  if (next.quote) next.quote = { ...next.quote, text: truncateSlideText(next.quote.text, 120) };
  return next;
}

function makeSlideMoreTexty(slide: SlideItem): SlideItem {
  const next: SlideItem = { ...slide };
  const extraCandidates = [slide.notes, slide.subtitle, slide.callout]
    .map((v) => (v ? v.trim() : ''))
    .filter((v) => v.length > 20);

  if (next.bullets || next.layout === 'bullets' || next.layout === 'two-column') {
    const bullets = [...(next.bullets ?? [])];
    for (const candidate of extraCandidates) {
      if (bullets.length >= 5) break;
      const already = bullets.some((b) => b.toLowerCase().includes(candidate.toLowerCase().slice(0, 24)));
      if (!already) bullets.push(truncateSlideText(candidate, 180));
    }
    if (bullets.length < 5) {
      bullets.push(
        `${next.title}: explain this point with a concrete example and connect it to the main topic.`
      );
    }
    next.bullets = bullets;
  }

  if (next.columns) {
    next.columns = next.columns.map((col, colIdx) => {
      const points = [...col.points];
      if (points.length < 4) {
        const candidate = extraCandidates[colIdx % Math.max(1, extraCandidates.length)];
        if (candidate && !points.some((p) => p.includes(candidate.slice(0, 24)))) {
          points.push(truncateSlideText(candidate, 140));
        }
      }
      if (points.length < 3) {
        points.push(`${col.heading}: add a concrete example that clarifies this idea.`);
      }
      return { ...col, points };
    }) as [SlideColumn, SlideColumn];
  }

  if (next.layout === 'quote' && next.quote) {
    next.quote = {
      ...next.quote,
      text: truncateSlideText(
        `${next.quote.text} ${next.quote.text.endsWith('.') ? '' : '.'} This idea connects directly to the central theme of ${next.title}.`,
        220
      ),
    };
  }

  return next;
}

function resolveRequestedTemplate(instruction: string, currentTemplate: SlideTemplateId): SlideTemplateId {
  const explicit = pickTemplateFromPrompt(instruction);
  if (explicit && explicit !== currentTemplate) return explicit;
  const lower = instruction.toLowerCase();
  if (/\b(dark|night|midnight|obsidian|black)\b/.test(lower)) {
    return currentTemplate === 'midnight-keynote' ? 'obsidian-executive' : 'midnight-keynote';
  }
  if (/\b(light|bright|clean|white)\b/.test(lower)) {
    return currentTemplate === 'nordic-frost' ? 'swiss-atelier' : 'nordic-frost';
  }
  const ids = SLIDE_TEMPLATES.map((t) => t.id);
  const idx = ids.indexOf(currentTemplate);
  return ids[(idx + 1 + ids.length) % ids.length] ?? 'nordic-frost';
}

function buildImageVariationPrompt(basePrompt: string, seed: string): string {
  return `${basePrompt} — variant ${seed}`;
}

async function applyDeterministicLocalUpdate(
  deck: SlideDeckDocument,
  instruction: string,
  scope: SlideAgentScope,
  activeSlideIndex: number,
  provider?: AIProviderId,
  model?: string,
  rangeStart?: number,
  rangeEnd?: number
): Promise<{ deck: SlideDeckDocument; summary: string }> {
  const lower = instruction.toLowerCase();
  const wantsTheme = SLIDE_THEME_RE.test(instruction) && SLIDE_THEME_VERB_RE.test(instruction);
  const wantsConcise = SLIDE_CONCISE_RE.test(instruction);
  const wantsMoreText = SLIDE_MORE_TEXT_RE.test(instruction);
  const wantsImage = WANTS_IMAGE_RE.test(instruction);
  const wantsImageRefresh =
    wantsImage && /\b(change|replace|swap|refresh|update|new|different|another|redesign)\b/i.test(lower);
  const nextTemplate = wantsTheme
    ? resolveRequestedTemplate(instruction, deck.templateId)
    : pickTemplateFromPrompt(instruction);
  const profile = extractPromptProfile(instruction);
  const updatedAt = new Date().toISOString();
  const variationSeed = `${Date.now()}-${Math.floor(Math.random() * 100000)}`;

  // Local structural commands: split, delete, or insert a new slide
  if (/\bsplit\b/.test(lower) && scope !== 'range') {
    const idx = Math.max(0, Math.min(deck.slides.length - 1, activeSlideIndex));
    const cur = deck.slides[idx];
    const bullets = cur.bullets ?? [];
    const mid = Math.max(1, Math.ceil(bullets.length / 2));
    const s1: SlideItem = {
      ...cur,
      bullets: bullets.length > 1 ? bullets.slice(0, mid) : cur.bullets,
    };
    const s2: SlideItem = {
      ...createSlideForLayout(cur.layout === 'title' ? 'bullets' : cur.layout, idx + 1),
      title: `${cur.title} (Continued)`,
      section: cur.section,
      bullets: bullets.length > 1 ? bullets.slice(mid) : ['Continue exploring key details and examples.'],
    };
    const slides = [...deck.slides.slice(0, idx), s1, s2, ...deck.slides.slice(idx + 1)];
    return {
      deck: { ...deck, slides, updatedAt },
      summary: `Split Slide ${idx + 1} into two slides.`,
    };
  }

  if (/\b(insert|add)\s+(a\s+)?(new\s+)?(quiz|dialogue|code|diagram|practice|summary|chart|visual|timeline)?\s*slide\b/.test(lower)) {
    const afterMatch = lower.match(/after\s+slide\s+#?(\d{1,2})/);
    const insertAt = afterMatch
      ? Math.max(1, Math.min(deck.slides.length, parseInt(afterMatch[1], 10)))
      : Math.min(deck.slides.length, activeSlideIndex + 1);
    const chosenLayout = inferLayoutFromInstruction(lower, 'bullets');
    const created = createSlideForLayout(chosenLayout, insertAt);
    const slides = [...deck.slides.slice(0, insertAt), created, ...deck.slides.slice(insertAt)];
    return {
      deck: { ...deck, slides, updatedAt },
      summary: `Inserted a new ${chosenLayout} slide at position ${insertAt + 1}.`,
    };
  }

  if (/\b(delete|remove)\s+slide\s+#?(\d{1,2})\b/.test(lower) && deck.slides.length > 1) {
    const delMatch = lower.match(/\b(?:delete|remove)\s+slide\s+#?(\d{1,2})\b/);
    const delIdx = Math.max(0, Math.min(deck.slides.length - 1, (parseInt(delMatch![1], 10) || 1) - 1));
    const slides = deck.slides.filter((_, i) => i !== delIdx);
    return {
      deck: { ...deck, slides, updatedAt },
      summary: `Removed Slide ${delIdx + 1}.`,
    };
  }

  if (scope === 'single') {
    const idx = Math.max(0, Math.min(deck.slides.length - 1, activeSlideIndex));
    const current = deck.slides[idx];
    const layout = inferLayoutFromInstruction(lower, current.layout);
    const layoutChanged = layout !== current.layout;
    const removesImage = /\b(remove|delete|clear)\s+(the\s+)?(image|photo|visual|picture)\b/.test(lower);
    const shouldGenerateImage = wantsImage && !removesImage && layout !== 'diagram';

    if (!layoutChanged && !removesImage && !shouldGenerateImage && !wantsConcise && !wantsMoreText && !wantsTheme) {
      return {
        deck,
        summary: 'Configure an AI provider key in Settings to rewrite this slide with AI.',
      };
    }

    let nextImage = current.image;
    if (removesImage) {
      nextImage = undefined;
    } else if (shouldGenerateImage) {
      const pos: SlideImagePosition = /\bbackground|backdrop\b/.test(lower)
        ? 'background'
        : /\bleft\b/.test(lower)
          ? 'left'
          : /\btop|banner\b/.test(lower)
            ? 'top'
            : 'right';
      const promptForImage = wantsImageRefresh
        ? buildImageVariationPrompt(`${current.title} — ${instruction}`, variationSeed)
        : `${current.title} — ${instruction}`;
      const gen = await generateSlideImageWithAgent({
        prompt: promptForImage,
        templateId: deck.templateId,
        provider,
        model,
      });
      nextImage = {
        url: gen.url,
        alt: gen.alt,
        prompt: promptForImage,
        position: pos,
        fit: 'cover',
      };
    }

    const scaffold = layoutChanged ? createSlideForLayout(layout, idx) : current;
    let updatedSlide: SlideItem = {
      ...scaffold,
      ...current,
      layout,
      image: nextImage,
      quiz: layout === 'quiz' ? current.quiz ?? scaffold.quiz : current.quiz,
      dialogue: layout === 'dialogue' ? current.dialogue ?? scaffold.dialogue : current.dialogue,
      code: layout === 'code' ? current.code ?? scaffold.code : current.code,
      diagram: layout === 'diagram' ? current.diagram ?? scaffold.diagram : current.diagram,
      chart: layout === 'chart' ? current.chart ?? scaffold.chart : current.chart,
      metrics: layout === 'metrics' ? current.metrics ?? scaffold.metrics : current.metrics,
      timeline: layout === 'timeline' ? current.timeline ?? scaffold.timeline : current.timeline,
      comparison: layout === 'comparison' ? current.comparison ?? scaffold.comparison : current.comparison,
      callout:
        layoutChanged && !current.callout && instruction.length <= 140 && !wantsImage
          ? instruction
          : current.callout,
    };

    if (wantsConcise) updatedSlide = makeSlideConcise(updatedSlide);
    if (wantsMoreText) updatedSlide = makeSlideMoreTexty(updatedSlide);

    const slides = deck.slides.map((s, i) => (i === idx ? updatedSlide : s));
    const summaryParts: string[] = [];
    if (removesImage) summaryParts.push(`Removed visual on Slide ${idx + 1}.`);
    else if (shouldGenerateImage) summaryParts.push(`Updated visual on Slide ${idx + 1}.`);
    if (layoutChanged) summaryParts.push(`Changed Slide ${idx + 1} to ${layout} layout.`);
    if (wantsConcise) summaryParts.push(`Made Slide ${idx + 1} more concise.`);
    if (wantsMoreText) summaryParts.push(`Added more detail to Slide ${idx + 1}.`);
    if (wantsTheme) summaryParts.push(`Applied ${nextTemplate} template across the deck.`);

    return {
      deck: {
        ...deck,
        templateId: wantsTheme ? nextTemplate ?? deck.templateId : deck.templateId,
        slides,
        updatedAt,
      },
      summary: summaryParts.join(' ') || `Updated Slide ${idx + 1}.`,
    };
  }

  if (scope === 'range' && rangeStart && rangeEnd) {
    const sIdx = Math.max(0, Math.min(deck.slides.length - 1, rangeStart - 1));
    const eIdx = Math.max(sIdx, Math.min(deck.slides.length - 1, rangeEnd - 1));
    const targetLayout = inferLayoutFromInstruction(lower, 'bullets');
    const slides = await Promise.all(
      deck.slides.map(async (s, i) => {
        if (i < sIdx || i > eIdx) return s;
        const scaffold = createSlideForLayout(targetLayout, i);
        let nextSlide: SlideItem = {
          ...scaffold,
          ...s,
          layout: targetLayout !== 'bullets' ? targetLayout : s.layout,
        };
        if (wantsImage && !/\b(remove|delete|clear)\s+(the\s+)?(image|photo|visual|picture)\b/.test(lower)) {
          const promptForImage = buildImageVariationPrompt(
            `${s.title} — ${instruction}`,
            `${variationSeed}-${i}`
          );
          nextSlide = {
            ...nextSlide,
            layout: nextSlide.layout === 'title' ? 'title' : 'visual',
            image: {
              url: buildEditorialSlideVisualUrl(promptForImage, wantsTheme ? nextTemplate ?? deck.templateId : deck.templateId),
              alt: s.title,
              prompt: promptForImage,
              position: (i % 2 === 0 ? 'right' : 'left') as SlideImagePosition,
              fit: 'cover' as const,
            },
          };
        }
        if (wantsConcise) nextSlide = makeSlideConcise(nextSlide);
        if (wantsMoreText) nextSlide = makeSlideMoreTexty(nextSlide);
        return nextSlide;
      })
    );
    const summaryParts: string[] = [];
    if (targetLayout !== 'bullets') summaryParts.push(`Changed slides ${sIdx + 1}–${eIdx + 1} to ${targetLayout} layout.`);
    if (wantsImage) summaryParts.push(`Updated visuals on slides ${sIdx + 1}–${eIdx + 1}.`);
    if (wantsConcise) summaryParts.push(`Made slides ${sIdx + 1}–${eIdx + 1} more concise.`);
    if (wantsMoreText) summaryParts.push(`Added more detail to slides ${sIdx + 1}–${eIdx + 1}.`);
    if (wantsTheme) summaryParts.push(`Applied ${nextTemplate} template across the deck.`);
    return {
      deck: {
        ...deck,
        templateId: wantsTheme ? nextTemplate ?? deck.templateId : deck.templateId,
        slides,
        updatedAt,
      },
      summary: summaryParts.join(' ') || `Updated Slides ${sIdx + 1}–${eIdx + 1}.`,
    };
  }

  // Whole-deck transform: theme, images, concise/texty, language
  const hasWholeTransform = Boolean(
    wantsTheme || wantsImage || wantsConcise || wantsMoreText || nextTemplate || profile.direction === 'rtl' || profile.language
  );
  if (!hasWholeTransform) {
    return {
      deck,
      summary: 'Configure an AI provider key in Settings to rewrite the entire deck with AI.',
    };
  }

  const effectiveTemplate = wantsTheme ? nextTemplate ?? deck.templateId : deck.templateId;
  let slides = await Promise.all(
    deck.slides.map(async (slide, i) => {
      let next = slide;
      if (wantsImage && !/\b(remove|delete|clear)\s+(the\s+)?(image|photo|visual|picture)\b/.test(lower)) {
        const hasVisualSlot =
          Boolean(slide.image) || slide.layout === 'visual' || slide.layout === 'title' || i === 0;
        if (wantsImageRefresh ? hasVisualSlot : !slide.image && hasVisualSlot) {
          const promptForImage = buildImageVariationPrompt(
            `${deck.title} — ${slide.title} — ${instruction}`,
            `${variationSeed}-${i}`
          );
          next = {
            ...next,
            layout: next.layout === 'bullets' ? 'visual' : next.layout,
            image: {
              url: buildEditorialSlideVisualUrl(promptForImage, effectiveTemplate),
              alt: slide.title,
              prompt: promptForImage,
              position: (i % 2 === 0 ? 'right' : 'left') as SlideImagePosition,
              fit: 'cover' as const,
            },
          };
        }
      }
      if (wantsConcise) next = makeSlideConcise(next);
      if (wantsMoreText) next = makeSlideMoreTexty(next);
      return next;
    })
  );

  if (/\b(remove|delete|clear)\s+(all\s+)?(the\s+)?(images?|photos?|visuals?|pictures?)\b/.test(lower)) {
    slides = slides.map((slide) => ({ ...slide, image: undefined }));
  }

  const summaryParts: string[] = [];
  if (wantsTheme) summaryParts.push(`Applied ${effectiveTemplate} template across all ${slides.length} slides.`);
  if (wantsImage) summaryParts.push(`Updated visuals across key slides in "${deck.title}".`);
  if (wantsConcise) summaryParts.push(`Made all ${slides.length} slides more concise.`);
  if (wantsMoreText) summaryParts.push(`Added more detail across all ${slides.length} slides.`);

  return {
    deck: {
      ...deck,
      templateId: effectiveTemplate,
      direction: profile.direction === 'rtl' ? 'rtl' : deck.direction,
      language: profile.language ?? deck.language,
      audience: profile.audience ?? deck.audience,
      slides,
      updatedAt,
    },
    summary: summaryParts.join(' ') || `Updated all ${slides.length} slides.`,
  };
}

/**
 * Updates a single slide, a specific slide range (e.g. slides 2-5), or the entire slide deck
 * via the active AI provider, including smart natural-language range & structural command parsing.
 */
export async function updateSlideDeckWithAgent(params: {
  deck: SlideDeckDocument;
  instruction: string;
  scope: SlideAgentScope;
  activeSlideIndex: number;
  rangeStart?: number;
  rangeEnd?: number;
  provider?: AIProviderId;
  model?: string;
}): Promise<{ deck: SlideDeckDocument; summary: string; engine: string }> {
  const cleanDeck = sanitizeSlideDeck(params.deck);
  const now = new Date().toISOString();
  const wantsImage = WANTS_IMAGE_RE.test(params.instruction);
  const profile = extractPromptProfile(params.instruction);
  const wantsThemeOnly =
    SLIDE_THEME_RE.test(params.instruction) &&
    SLIDE_THEME_VERB_RE.test(params.instruction) &&
    !WANTS_IMAGE_RE.test(params.instruction) &&
    !SLIDE_CONCISE_RE.test(params.instruction) &&
    !SLIDE_MORE_TEXT_RE.test(params.instruction) &&
    !/\b(add|insert|delete|remove|split|translate|quiz|diagram|chart|code|dialogue|comparison|timeline|visual|image|photo)\b/i.test(
      params.instruction
    );
  if (wantsThemeOnly) {
    const themeUpdate = await applyDeterministicLocalUpdate(
      cleanDeck,
      params.instruction,
      'all',
      Math.max(0, Math.min(cleanDeck.slides.length - 1, params.activeSlideIndex)),
      params.provider,
      params.model
    );
    return { ...themeUpdate, engine: 'local' };
  }

  // Auto-detect explicit slide range or structural operations from natural text
  let effectiveScope: SlideAgentScope = params.scope;
  let idx = Math.max(0, Math.min(cleanDeck.slides.length - 1, params.activeSlideIndex));
  let rangeStart = params.rangeStart;
  let rangeEnd = params.rangeEnd;

  const textRange = params.instruction.match(/\bslides?\s+(\d{1,2})\s*(?:to|through|-|–)\s*(\d{1,2})\b/i);
  if (textRange && effectiveScope !== 'range') {
    rangeStart = Math.max(1, Math.min(cleanDeck.slides.length, parseInt(textRange[1], 10)));
    rangeEnd = Math.max(rangeStart, Math.min(cleanDeck.slides.length, parseInt(textRange[2], 10)));
    effectiveScope = 'range';
  } else if (
    effectiveScope === 'single' &&
    /\b(split\s+(this|the)?\s*slide|insert\s+a?\s*.*slide|add\s+\d*\s*.*slides?|delete\s+slide|remove\s+slide|merge\s+slides?)\b/i.test(
      params.instruction
    )
  ) {
    effectiveScope = 'all';
  } else if (effectiveScope === 'single') {
    const explicitSlide = params.instruction.match(/\bslide\s+#?(\d{1,2})\b/i);
    if (explicitSlide) {
      idx = Math.max(0, Math.min(cleanDeck.slides.length - 1, parseInt(explicitSlide[1], 10) - 1));
    }
  }

  if (effectiveScope === 'single') {
    const targetSlide = cleanDeck.slides[idx];
    const outline = cleanDeck.slides
      .map((s, i) => `${i + 1}. [${s.layout}] ${s.title}`)
      .join('\n');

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
      cleanDeck.language ? `Deck Language: ${cleanDeck.language}` : '',
      cleanDeck.audience ? `Deck Audience: ${cleanDeck.audience}` : '',
      `Deck Outline:\n${outline}`,
      `Target Slide (#${idx + 1} of ${cleanDeck.slides.length}) JSON:\n${JSON.stringify(compactTarget, null, 2)}`,
      `User Request for Slide #${idx + 1}: ${params.instruction}`,
    ]
      .filter(Boolean)
      .join('\n\n');

    const res = await invokeMultiProviderSlideJson({
      systemPrompt: UPDATE_SINGLE_SLIDE_PROMPT,
      userPrompt,
      maxTokens: 1500,
      preferredProvider: params.provider,
      preferredModel: params.model,
    });

    if (res?.json?.slide && typeof res.json.slide === 'object') {
      const rawSlide = res.json.slide as Record<string, unknown>;
      const updatedSlide = sanitizeSlideItem({ ...rawSlide, id: targetSlide.id }, idx);

      if (/\b(remove|delete|clear)\s+(the\s+)?(image|photo|visual|picture)\b/i.test(params.instruction)) {
        updatedSlide.image = undefined;
      } else if (
        (typeof rawSlide.imagePrompt === 'string' && rawSlide.imagePrompt.trim()) ||
        (wantsImage && updatedSlide.layout !== 'diagram')
      ) {
        const baseImagePrompt =
          (typeof rawSlide.imagePrompt === 'string' && rawSlide.imagePrompt.trim()) ||
          `${updatedSlide.title} — ${params.instruction}`;
        const promptForImg = /\b(change|replace|swap|refresh|new|different|another|update)\b/i.test(params.instruction)
          ? `${baseImagePrompt} — variant ${Date.now()}-${Math.floor(Math.random() * 100000)}`
          : baseImagePrompt;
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

  // Range update: edit only slides rangeStart..rangeEnd (1-based inclusive)
  if (effectiveScope === 'range') {
    const sNum = Math.max(1, Math.min(cleanDeck.slides.length, Math.round(rangeStart ?? idx + 1)));
    const eNum = Math.max(sNum, Math.min(cleanDeck.slides.length, Math.round(rangeEnd ?? sNum)));
    const sIdx = sNum - 1;
    const eIdx = eNum - 1;
    const targetSlice = cleanDeck.slides.slice(sIdx, eIdx + 1).map((s) => ({
      ...s,
      image: s.image ? { alt: s.image.alt, position: s.image.position } : undefined,
    }));
    const outline = cleanDeck.slides.map((s, i) => `${i + 1}. [${s.layout}] ${s.title}`).join('\n');

    const userPrompt = [
      `Deck Title: ${cleanDeck.title}`,
      `Full Outline:\n${outline}`,
      `Slides to Update (Slides ${sNum} to ${eNum}):\n${JSON.stringify(targetSlice)}`,
      `User Request for Slides ${sNum}–${eNum}: ${params.instruction}`,
    ].join('\n\n');

    const res = await invokeMultiProviderSlideJson({
      systemPrompt: UPDATE_RANGE_SLIDES_PROMPT,
      userPrompt,
      maxTokens: Math.min(4800, Math.max(1800, targetSlice.length * 420)),
      preferredProvider: params.provider,
      preferredModel: params.model,
    });

    if (res?.json && Array.isArray(res.json.slides) && res.json.slides.length > 0) {
      const rawUpdated = res.json.slides.filter(
        (s): s is Record<string, unknown> => Boolean(s && typeof s === 'object')
      );
      const sanitizedSlice = rawUpdated.map((raw, offset) => {
        const orig = cleanDeck.slides[sIdx + offset];
        const nextSlide = sanitizeSlideItem({ ...raw, id: orig?.id ?? makeSlideId(`r${offset}`) }, sIdx + offset);
        if (!nextSlide.image && orig?.image) nextSlide.image = orig.image;
        return nextSlide;
      });
      const mergedSlides = [
        ...cleanDeck.slides.slice(0, sIdx),
        ...sanitizedSlice,
        ...cleanDeck.slides.slice(eIdx + 1),
      ];
      const hydrated = await hydrateDeckSlideImages(
        { ...cleanDeck, slides: mergedSlides, updatedAt: now },
        [
          ...Array.from({ length: sIdx }, () => ({})),
          ...rawUpdated,
          ...Array.from({ length: Math.max(0, cleanDeck.slides.length - eIdx - 1) }, () => ({})),
        ],
        params.provider,
        params.model
      );
      return {
        deck: hydrated,
        summary:
          typeof res.json.summary === 'string' && res.json.summary.trim()
            ? res.json.summary.trim()
            : `Updated Slides ${sNum}–${eNum}`,
        engine: res.engine,
      };
    }

    const fallback = await applyDeterministicLocalUpdate(
      cleanDeck,
      params.instruction,
      'range',
      idx,
      params.provider,
      params.model,
      sNum,
      eNum
    );
    return { ...fallback, engine: 'local' };
  }

  // Whole-deck & structural update
  const compactDeck = {
    title: cleanDeck.title,
    subtitle: cleanDeck.subtitle,
    templateId: cleanDeck.templateId,
    direction: cleanDeck.direction,
    language: cleanDeck.language,
    audience: cleanDeck.audience,
    slides: cleanDeck.slides.map((s) => ({
      ...s,
      image: s.image ? { alt: s.image.alt, position: s.image.position } : undefined,
    })),
  };
  const userPrompt = [
    `Current Deck JSON (${cleanDeck.slides.length} slides, active slide is #${idx + 1}):\n${JSON.stringify(compactDeck)}`,
    profile.language
      ? `Detected target language: ${profile.language} (direction: ${profile.direction})`
      : '',
    `User Request for Entire Deck: ${params.instruction}`,
  ]
    .filter(Boolean)
    .join('\n\n');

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
        direction:
          candidateDeck.direction === 'rtl' || profile.direction === 'rtl'
            ? 'rtl'
            : candidateDeck.direction === 'ltr'
              ? 'ltr'
              : cleanDeck.direction,
        language: (candidateDeck.language as string | undefined) ?? profile.language ?? cleanDeck.language,
        audience: (candidateDeck.audience as string | undefined) ?? profile.audience ?? cleanDeck.audience,
        createdAt: cleanDeck.createdAt,
        updatedAt: now,
      },
      cleanDeck.title
    );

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
    sourceText: excerpt,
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

/**
 * Imports an existing .pptx (base64), .md, or .txt file and redesigns it cleanly
 * into the chosen Lumina Slide Studio template.
 */
export async function importPresentationWithAgent(params: {
  fileName: string;
  contentBase64?: string;
  rawText?: string;
  templateId?: SlideTemplateId;
  restyleWithAi?: boolean;
  provider?: AIProviderId;
  model?: string;
}): Promise<{ deck: SlideDeckDocument; engine: string; importedSlidesCount: number }> {
  const cleanName = params.fileName.replace(/\.[^.]+$/, '').trim().slice(0, 100) || 'Imported Presentation';
  const chosenTemplate: SlideTemplateId = params.templateId ?? 'nordic-frost';

  // Direct CSV / TSV / Excel (.xlsx) spreadsheet-to-slides pipeline (#4)
  if (/\.(csv|tsv|xlsx)$/i.test(params.fileName)) {
    const isXlsx = /\.xlsx$/i.test(params.fileName);
    const grid = isXlsx
      ? await parseXlsxArrayBuffer(
          Uint8Array.from(Buffer.from(params.contentBase64 ?? '', 'base64')).buffer,
          cleanName
        )
      : parseCsvText(params.rawText ?? '', cleanName);
    const deck = buildSpreadsheetSlidesFromGrid(grid, chosenTemplate);
    return {
      deck,
      engine: 'spreadsheet-import',
      importedSlidesCount: deck.slides.length,
    };
  }

  const isPptx = /\.pptx$/i.test(params.fileName);

  const parsed = isPptx
    ? parsePptxBuffer(Buffer.from(params.contentBase64 ?? '', 'base64'), cleanName)
    : parseMarkdownOrTextSlides(params.rawText ?? '', cleanName);

  if (params.restyleWithAi !== false) {
    const slideCount = Math.max(3, Math.min(25, parsed.slides.length));
    const res = await generateSlideDeckWithAgent({
      prompt: parsed.title,
      originalPrompt: `Redesign and organize this imported ${parsed.detectedFormat.toUpperCase()} presentation titled "${parsed.title}" into crisp, modern slides while preserving all key facts, examples, and structure:\n\n${parsed.sourceText}`,
      sourceText: parsed.sourceText,
      slideCount,
      templateId: chosenTemplate,
      provider: params.provider,
      model: params.model,
    });
    if (res.engine !== 'local') {
      return { deck: res.deck, engine: res.engine, importedSlidesCount: parsed.slides.length };
    }
  }

  // Exact structural local import (preserves every imported slide cleanly)
  const now = new Date().toISOString();
  const slides: SlideItem[] = parsed.slides.slice(0, 25).map((s, idx) => {
    const lines = s.body
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (idx === 0) {
      return {
        id: makeSlideId('imp1'),
        layout: 'title',
        kicker: `Imported ${parsed.detectedFormat.toUpperCase()}`,
        title: s.title,
        subtitle: lines.slice(0, 2).join(' — ') || `Redesigned from ${params.fileName}`,
      };
    }
    return {
      id: makeSlideId(`imp${idx + 1}`),
      layout: idx === parsed.slides.length - 1 ? 'closing' : 'bullets',
      kicker: `Slide ${String(idx + 1).padStart(2, '0')}`,
      title: s.title,
      bullets: lines.length > 0 ? lines.slice(0, 6) : ['Expand this slide directly on the canvas or with AI.'],
    };
  });

  return {
    deck: sanitizeSlideDeck(
      {
        id: makeSlideId('deck'),
        title: parsed.title,
        subtitle: `Imported from ${params.fileName}`,
        templateId: chosenTemplate,
        aspectRatio: '16:9',
        transition: 'fade',
        slides,
        createdAt: now,
        updatedAt: now,
      },
      parsed.title
    ),
    engine: 'local-import',
    importedSlidesCount: parsed.slides.length,
  };
}


