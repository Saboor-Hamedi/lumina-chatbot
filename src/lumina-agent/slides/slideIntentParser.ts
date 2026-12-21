/**
 * Slide Intent Parser
 * Classifies deck creation & edit requests, normalizes typos, cleans topics, and detects target languages, layouts, and formats.
 *
 * Module guideline: Keep this file focused and strictly under 700 lines of code
 * (comments excluded). Split into a sibling module under ./slides/ if it grows.
 */

import type {
  SlideAgentScope,
  SlideOutputFormat,
  SlideTemplateId,
} from '../../lumina-slides/slideTypes.ts';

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
  /\b(create|make|build|generate|design|draft|prepare|produce|write|put together|craft|give\s+me|need|want|export|turn\s+.+\s+into|convert\s+.+\s+to|teach|explain|show|redo|rebuild|remake)\b/i;
const SLIDE_NOUN_RE =
  /\b(pdf|pdfs|ppt|ppts|pptx|powerpoint|powerpont|slide|slides|slids|slide\s*deck|deck|presentation|presentations|presentaion|presntation|prezentation|pitch\s*deck|keynote|docx|word\s+doc(?:ument)?|word\s+file|pdf\s+report|pdf\s+document|xlsx|excel|spreadsheet|workbook|lesson\s+slides|study\s+guide|handout)\b/i;
const NON_CREATION_PDF_RE =
  /\b(?:(?:upload|ingest|read|parse|extract\s+(?:text|data|tables?)?\s+from|summarize|open)\s+(?:this|the|my)\s+(?:pdf|doc|docx|ppt|pptx|xlsx|csv)\b|in\s+python|in\s+node|code\s+to\s+(?:parse|read|extract)\s+(?:a\s+|the\s+)?(?:pdf|doc|docx|ppt|pptx))/i;
const SLIDE_CODE_REQUEST_RE =
  /\b(python|node\.?js|javascript|typescript|react|pptxgenjs|python-pptx|macro|vba|programmatically|code|script|library|snippet)\b/i;
const SLIDE_KNOWLEDGE_QUESTION_RE =
  /^(what|why|how|when|where|who|which|is|are|does|do|did|can|could|would|should)\b/i;
const SLIDE_TOPIC_STYLE_RE =
  /\b(powerpoint|powerpont|pptx?|slides?|slide\s*deck|deck|presentation|presentaion|presentation)\b\s*(?:about|on|of|over|covering|regarding|for|from|:)\s*\S+/i;
const SLIDE_NOUN_ENDING_RE =
  /^[A-Za-z0-9][A-Za-z0-9\s,'&+#.-]{5,90}\b(powerpoint|powerpont|pptx?|slides?|slide\s*deck|deck|presentation)\s*$/i;

const DEICTIC_TOPIC_RE =
  /^(?:that|this|it|them|those|these|there|here|above|previous|earlier|same|the\s+(?:url|link|website|web\s*site|site|page|webpage|article|data|content|info|information|topic|subject|deck|ppt|presentation|slides?)|this\s+(?:url|link|website|site|page|data|content)|that\s+(?:url|link|website|site|page|data|content)|website|url|link|page|site|data|content|presentation\s+overview)$/i;

export const CORRECTION_REBUILD_RE =
  /\b(not\s+like\s+that|no[,\s]+(?:create|make|build|generate|redo|rebuild|update|do\s+it|i\s+meant|use)|i\s+meant|wrong\s+(?:topic|subject|deck|slides?)|instead\s+(?:create|make|build|extract|use)|start\s+over|redo\s+(?:that|it|the\s+(?:ppt|deck|slides?|presentation))|rebuild\s+(?:that|it|the\s+(?:ppt|deck|slides?|presentation)))\b/i;

export function isDeicticOrWeakTopic(topic: string): boolean {
  const cleaned = topic.replace(/[.!?,;:\s]+/g, ' ').trim();
  if (!cleaned || cleaned.length <= 2) return true;
  if (DEICTIC_TOPIC_RE.test(cleaned)) return true;
  // Also catch leftover command fragments like "Update That" or "Extract Data From Website"
  if (
    /^(?:no|not\s+like\s+that|update|fix|redo|rebuild|extract(?:\s+the)?\s+data|from\s+(?:the|this|that)\s+(?:website|site|url|link|page))\b/i.test(
      cleaned
    ) &&
    cleaned.split(/\s+/).length <= 7
  ) {
    return true;
  }
  return false;
}

export interface ConversationSlideContext {
  recentUrls: string[];
  isCorrectionOrRebuild: boolean;
  referencesPriorContext: boolean;
  inheritedTopic: string | null;
  inheritedSlideCount: number | null;
  conversationSummary: string;
}

/**
 * Inspects recent conversation history so follow-ups like
 * "not like that, update that, i meant extract the data from the website create a ppt"
 * or "no create about that" resolve the actual URL, topic, and slide count instead of
 * creating a deck about the literal word "that".
 */
export function resolveConversationSlideContext(
  messages: Array<{ role: string; content: string }>,
  currentUserMessage: string,
  activeDeckSlideCount?: number
): ConversationSlideContext {
  const urlRe = /https?:\/\/[^\s<>()]+/gi;
  const extractUrls = (text: string): string[] => {
    const matches = text.match(urlRe) ?? [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const raw of matches) {
      const cleaned = raw.replace(/[.,;!?`'")\]]+$/, '');
      if (!seen.has(cleaned)) {
        seen.add(cleaned);
        out.push(cleaned);
      }
    }
    return out;
  };

  const currentUrls = extractUrls(currentUserMessage);
  const recentWindow = messages.slice(-10);
  const historyUrls: string[] = [];
  const seenUrls = new Set<string>(currentUrls);

  // Search backwards through recent turns (prior user messages first, then assistant messages)
  for (let i = recentWindow.length - 1; i >= 0; i--) {
    const m = recentWindow[i];
    if (!m?.content) continue;
    for (const u of extractUrls(m.content)) {
      if (!seenUrls.has(u)) {
        seenUrls.add(u);
        historyUrls.push(u);
      }
    }
  }

  const lower = currentUserMessage.toLowerCase();
  const isCorrectionOrRebuild = CORRECTION_REBUILD_RE.test(currentUserMessage);
  const referencesPriorContext =
    isCorrectionOrRebuild ||
    /\b(about\s+that|from\s+that|on\s+that|update\s+that|fix\s+that|using\s+that|with\s+that|the\s+website|that\s+website|this\s+website|the\s+url|that\s+url|the\s+link|that\s+link|the\s+site|that\s+site|the\s+page|from\s+there|from\s+above|above\s+(?:url|link|website|data|content))\b/i.test(
      lower
    );

  // Include prior URLs when the current message has none AND references prior context / website / correction
  const recentUrls =
    currentUrls.length > 0
      ? [...currentUrls, ...historyUrls.slice(0, 1)].slice(0, 2)
      : referencesPriorContext
        ? historyUrls.slice(0, 2)
        : [];

  // Recover slide count from recent user messages or active deck if omitted on a correction turn
  let inheritedSlideCount: number | null = null;
  for (let i = recentWindow.length - 2; i >= 0; i--) {
    const m = recentWindow[i];
    if (m?.role !== 'user') continue;
    const cm = m.content.match(/\b(\d{1,2})\s*[-–]?\s*(?:slides?|slids?|pages?|cards?|sections?|ppts?|pptx)\b/i);
    if (cm) {
      const n = parseInt(cm[1], 10);
      if (Number.isFinite(n) && n >= 3 && n <= 25) {
        inheritedSlideCount = n;
        break;
      }
    }
  }
  if (inheritedSlideCount === null && isCorrectionOrRebuild && activeDeckSlideCount && activeDeckSlideCount >= 3) {
    inheritedSlideCount = Math.min(25, activeDeckSlideCount);
  }

  // Recover a real substantive topic from prior user turns if the current prompt is deictic
  let inheritedTopic: string | null = null;
  for (let i = recentWindow.length - 2; i >= 0; i--) {
    const m = recentWindow[i];
    if (m?.role !== 'user' || !m.content.trim()) continue;
    const candidate = cleanSlideTopic(m.content);
    if (candidate && !isDeicticOrWeakTopic(candidate)) {
      inheritedTopic = candidate;
      break;
    }
  }

  // Compact multi-turn conversation summary for the slide generator LLM
  const summaryLines = recentWindow
    .slice(-6)
    .map((m) => {
      const role = m.role === 'user' ? 'User' : 'Assistant';
      const snippet = m.content.replace(/\s+/g, ' ').trim().slice(0, 320);
      return `${role}: ${snippet}`;
    })
    .filter(Boolean);

  return {
    recentUrls,
    isCorrectionOrRebuild,
    referencesPriorContext,
    inheritedTopic,
    inheritedSlideCount,
    conversationSummary: summaryLines.join('\n'),
  };
}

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
    .replace(/https?:\/\/[^\s<>()]+/gi, ' ')
    .replace(/\b\d{1,2}\s*[-–]?\s*(slides?|slids?|pages?|cards?|sections?|ppts?|pptx)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Iteratively peel off conversational lead-ins and correction phrases
  // ("not like that", "no,", "i meant", "extract the data from the website", "go", "can you", etc.)
  const leadPatterns = [
    /^(not\s+like\s+that|no\s+not\s+like\s+that|no|nope|wait|actually|sorry|instead)\b[\s,!.:-]*/i,
    /^(hey|hi|hello|ok|okay|yo|well|now|please|pls|plz)\b[\s,!]*/i,
    /^(go(\s+ahead)?(\s+and)?|let'?s|let\s+us|just|quickly)\s+/i,
    /^(can|could|would|will)\s+you\s+(please\s+)?/i,
    /^(i\s+(meant|mean|want|need|would\s+like)\s+(you\s+to\s+|to\s+)?)/i,
    /^(update|fix|redo|rebuild|remake|replace)\s+(that|it|this|the\s+(?:ppt|deck|slides?|presentation))[\s,!.:-]*/i,
    /^(extract|scrape|pull|fetch|get|use|take|analyze)\s+(?:all\s+)?(?:the\s+)?(?:data|info|information|content|tables?|stats?)\s+(?:from\s+)?(?:this\s+|that\s+|the\s+)?(?:website|web\s*site|site|url|link|page|webpage)?[\s,!.:-]*(?:and\s+|to\s+)?/i,
    /^(help\s+me\s+(to\s+)?)/i,
    /^(create|make|build|generate|design|draft|prepare|produce|write|craft|give|put\s+together|teach\s+me|explain)\s+(me\s+)?/i,
    /^(a|an|the|some|one|my|our|new|good|great|nice|clean|simple|short|full|complete)\s+/i,
    /^(pdf\s+report|pdf\s+document|word\s+document|word\s+doc|word\s+file|excel\s+workbook|excel\s+sheet|excel\s+file|spreadsheet|workbook|lesson\s+slides|study\s+guide|handout|pdf|ppt|ppts|pptx|docx|doc|xlsx|excel|slide\s*deck|slides|slids|deck|presentation|presentaion|presntation|prezentation|pitch\s*deck|keynote|powerpoint|powerpont)\b\s*/i,
    /^(topic|subject|theme)\s*[:\-]?\s*/i,
    /^(about|on|for|regarding|covering|explaining|teaching|titled|called|of|from)\s+/i,
  ];

  for (let pass = 0; pass < 12; pass++) {
    const before = s;
    for (const re of leadPatterns) {
      s = s.replace(re, '').trim();
    }
    if (s === before) break;
  }

  // Strip trailing filler like "please", "for me", "from this website", "as a pdf", "as pptx"
  s = s
    .replace(/\b(from\s+(?:this|that|the)\s+(?:website|web\s*site|site|url|link|page|webpage))\s*$/i, '')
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

export function pickTemplateFromPrompt(prompt: string, genre?: SlideDeckGenre): SlideTemplateId | undefined {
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
    if (
      /\b(bahasa\s+inggris|in\s+english|to\s+english|into\s+english|use\s+english|write\s+in\s+english|english\s+only|switch\s+to\s+english|change\s+(?:the\s+)?language\s+to\s+english)\b/i.test(
        lower
      )
    ) {
      language = 'English';
      direction = 'ltr';
    } else if (/\b(in|to|into|use|switch\s+to|write\s+in)\s+(bahasa\s+indonesia|indonesian|bahasa)\b/i.test(lower)) {
      language = 'Bahasa Indonesia';
      direction = 'ltr';
    } else if (/\b(in|to|into|use|switch\s+to|write\s+in)\s+(bahasa\s+melayu|malay)\b/i.test(lower)) {
      language = 'Malay';
      direction = 'ltr';
    } else {
      const ltrMatch = lower.match(
        /\b(?:in|to|into|use|write\s+in|switch\s+to|language\s*[:=]\s*|bilingual\s+english[-\s]+)\s*(english|indonesian|malay|spanish|french|german|italian|portuguese|turkish|russian|chinese|mandarin|japanese|korean|hindi|dutch|swedish|polish|vietnamese|thai|tagalog|filipino|bengali|tamil|swahili|greek|ukrainian)\b/i
      );
      if (ltrMatch) {
        const lang = ltrMatch[1].toLowerCase();
        language =
          lang === 'indonesian'
            ? 'Bahasa Indonesia'
            : lang[0].toUpperCase() + lang.slice(1);
        if (/\bbilingual\b/i.test(lower) && lang !== 'english') {
          language = `Bilingual English–${language}`;
        }
      }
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

  // Adding/inserting more slides onto the active deck ("add 4 more slides", "create 2 more slides", "insert a quiz slide")
  const wantsAddMoreSlides =
    /\b(add|insert|append|create|make|generate|build)\s+(?:(\d{1,2})\s+|a\s+|an\s+)?(?:more|extra|additional|another)\s+(?:[a-z0-9-]+\s+){0,2}slides?\b/i.test(
      lower
    ) ||
    /\b(add|insert|append)\s+(?:\d{1,2}\s+|a\s+|an\s+)?(?:new\s+)?(?:[a-z0-9-]+\s+){0,2}slides?\b/i.test(
      lower
    );
  if (wantsAddMoreSlides) {
    return {
      instruction: trimmed,
      scope: 'all',
      slideIndex: activeIndex,
    };
  }

  // A fresh "make/create/build a presentation/slides..." request OR a correction like
  // "not like that, i meant extract the data from the website create a ppt" / "no create about that"
  // should trigger full grounded deck creation/rebuild rather than a narrow single-slide edit!
  if (
    CORRECTION_REBUILD_RE.test(trimmed) &&
    (SLIDE_NOUN_RE.test(trimmed) ||
      /\b(website|web\s*site|url|link|extract|scrape|about\s+that|from\s+that)\b/i.test(lower))
  ) {
    return null;
  }

  const startsWithCreationVerb =
    /^\s*(?:(?:please|hey|hi|ok|okay|can\s+you|could\s+you|would\s+you|go\s+ahead\s+and)\s+)?(?:create|make|build|generate|design|draft|prepare|produce)\b/i.test(
      trimmed
    );
  if (
    startsWithCreationVerb &&
    SLIDE_NOUN_RE.test(trimmed) &&
    !/@ppt\b/i.test(lower) &&
    !/\b(this|the|my|our|current|existing|previous|last|latest)\s+(deck|presentation|slides?|ppt|pptx)\b/i.test(lower)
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
    /@ppt\b/i.test(lower) ||
    /\b(all|every|entire|whole|across\s+the|deck[-\s]?wide)\b/i.test(lower) ||
    /\b(this|the|my|our|current|existing|last|latest)\s+(deck|presentation|slides|ppt|pptx|lesson\s+deck)\b/i.test(lower);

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

