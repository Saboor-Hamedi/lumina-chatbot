/**
 * Slide Deterministic Fallback Builder
 * Builds clean, source-grounded or lesson-structured decks locally when cloud LLMs are unavailable or return incomplete JSON.
 *
 * Module guideline: Keep this file focused and strictly under 700 lines of code
 * (comments excluded). Split into a sibling module under ./slides/ if it grows.
 */

import {
  makeSlideId,
  sanitizeSlideDeck,
  type SlideDeckDocument,
  type SlideItem,
  type SlideLayoutId,
  type SlideTemplateId,
} from '../../lumina-slides/slideTypes.ts';
import { buildEditorialSlideVisualUrl } from '../../lumina-slides/utils/slideVisualArt.ts';
import {
  classifyDeckGenre,
  cleanSlideTopic,
  extractPromptProfile,
  pickTemplateFromPrompt,
  type SlideDeckGenre,
} from './slideIntentParser.ts';
import { hydrateDeckSlideImages } from './slideMediaAndQuality.ts';

export function extractSourceSentences(sourceText?: string): string[] {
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

export function topicKeyword(topic: string): string {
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

export function buildSourceDrivenFallbackDeck(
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

export function buildLessonFallbackDeck(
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
export function buildDeterministicFallbackDeck(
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

