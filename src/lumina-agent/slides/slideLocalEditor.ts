/**
 * Slide Deterministic Local Editor
 * Applies instant offline slide edits (theme switches, concise/expand rewrites, layout conversions, dialogue formatting, and image updates).
 *
 * Module guideline: Keep this file focused and strictly under 700 lines of code
 * (comments excluded). Split into a sibling module under ./slides/ if it grows.
 */

import type { AIProviderId } from '../../types/lumina.ts';
import {
  createSlideForLayout,
  makeSlideId,
  sanitizeSlideDeck,
  type SlideAgentScope,
  type SlideColumn,
  type SlideDeckDocument,
  type SlideImagePosition,
  type SlideItem,
  type SlideLayoutId,
  type SlideTemplateId,
} from '../../lumina-slides/slideTypes.ts';
import { SLIDE_TEMPLATES } from '../../lumina-slides/data/slideTemplates.ts';
import { buildEditorialSlideVisualUrl } from '../../lumina-slides/utils/slideVisualArt.ts';
import { extractPromptProfile, pickTemplateFromPrompt } from './slideIntentParser.ts';
import { generateSlideImageWithAgent } from './slideMediaAndQuality.ts';

export const WANTS_IMAGE_RE =
  /\b(image|photo|picture|visual|illustration|artwork|graphic|diagram|background|banner)\b/i;

export function inferLayoutFromInstruction(lower: string, currentLayout: SlideLayoutId): SlideLayoutId {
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

export const SLIDE_THEME_RE = /\b(theme|template|style|palette|color\s*scheme|colors?|look|design)\b/i;
export const SLIDE_THEME_VERB_RE = /\b(change|switch|apply|use|different|another|new|try|restyle|update|set|give)\b/i;
export const SLIDE_CONCISE_RE = /\b(concise|shorter|short|condense|simplify|trim|less\s+text|brief|minimal|fewer\s+words)\b/i;
export const SLIDE_MORE_TEXT_RE = /\b(texty|text-heavy|more\s+text|wordy|detailed|more\s+detail|expand|longer)\b/i;

export function truncateSlideText(value: string, maxLen: number): string {
  const clean = value.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, Math.max(8, maxLen - 1)).replace(/[\s,.;:]+$/, '')}…`;
}

export function makeSlideConcise(slide: SlideItem): SlideItem {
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

export function makeSlideMoreTexty(slide: SlideItem): SlideItem {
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

export function resolveRequestedTemplate(instruction: string, currentTemplate: SlideTemplateId): SlideTemplateId {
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

export function buildImageVariationPrompt(basePrompt: string, seed: string): string {
  return `${basePrompt} — variant ${seed}`;
}

export async function applyDeterministicLocalUpdate(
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

  if (/\b(duplicate|clone|copy)\s+(this|the|current|slide)\b/.test(lower)) {
    const numMatch = lower.match(/\bslide\s+#?(\d{1,2})\b/);
    const srcIdx = numMatch
      ? Math.max(0, Math.min(deck.slides.length - 1, (parseInt(numMatch[1], 10) || 1) - 1))
      : Math.max(0, Math.min(deck.slides.length - 1, activeSlideIndex));
    const original = deck.slides[srcIdx];
    const cloned: SlideItem = {
      ...JSON.parse(JSON.stringify(original)),
      id: makeSlideId(),
      title: `${original.title} (Copy)`,
    };
    const slides = [...deck.slides.slice(0, srcIdx + 1), cloned, ...deck.slides.slice(srcIdx + 1)];
    return {
      deck: { ...deck, slides, updatedAt },
      summary: `Duplicated Slide ${srcIdx + 1} to position ${srcIdx + 2}.`,
    };
  }

  if (/\bmove\s+(this|the|current|slide)\b/.test(lower) && deck.slides.length > 1) {
    const fromMatch = lower.match(/\bslide\s+#?(\d{1,2})\b/);
    const fromIdx = fromMatch
      ? Math.max(0, Math.min(deck.slides.length - 1, (parseInt(fromMatch[1], 10) || 1) - 1))
      : Math.max(0, Math.min(deck.slides.length - 1, activeSlideIndex));
    const toMatch = lower.match(/\b(?:to|position)\s+#?(\d{1,2})\b/);
    let toIdx = fromIdx;
    if (toMatch) {
      toIdx = Math.max(0, Math.min(deck.slides.length - 1, (parseInt(toMatch[1], 10) || 1) - 1));
    } else if (/\b(up|left|earlier|back|first|start|top)\b/.test(lower)) {
      toIdx = /\b(first|start|top)\b/.test(lower) ? 0 : Math.max(0, fromIdx - 1);
    } else if (/\b(down|right|later|forward|last|end|bottom)\b/.test(lower)) {
      toIdx = /\b(last|end|bottom)\b/.test(lower) ? deck.slides.length - 1 : Math.min(deck.slides.length - 1, fromIdx + 1);
    }
    if (toIdx !== fromIdx) {
      const slides = [...deck.slides];
      const [moved] = slides.splice(fromIdx, 1);
      slides.splice(toIdx, 0, moved);
      return {
        deck: { ...deck, slides, updatedAt },
        summary: `Moved Slide ${fromIdx + 1} to position ${toIdx + 1}.`,
      };
    }
  }

  if (
    /\b(create|make|generate|build|insert|add)\s+(?:(\d{1,2})\s+|a\s+|an\s+)?(?:more\s+|new\s+|extra\s+|additional\s+)*(?:(quiz|dialogue|role\s*-?\s*play|code|diagram|practice|summary|chart|visual|timeline|table|metrics|bullets?)\s+)?slides?\b/.test(
      lower
    )
  ) {
    const countMatch = lower.match(/\b(?:create|make|generate|build|insert|add)\s+(\d{1,2})\b/);
    const requestedCount = countMatch ? Math.max(1, Math.min(12, parseInt(countMatch[1], 10) || 1)) : 1;
    const afterMatch = lower.match(/after\s+slide\s+#?(\d{1,2})/);
    const beforeMatch = lower.match(/before\s+slide\s+#?(\d{1,2})/);
    const atEnd = /\b(at\s+the\s+end|end\s+of\s+(the\s+)?deck|last)\b/.test(lower);
    const insertAt = atEnd
      ? deck.slides.length
      : beforeMatch
        ? Math.max(0, Math.min(deck.slides.length, (parseInt(beforeMatch[1], 10) || 1) - 1))
        : afterMatch
          ? Math.max(1, Math.min(deck.slides.length, parseInt(afterMatch[1], 10)))
          : Math.min(deck.slides.length, activeSlideIndex + 1);
    const hasExplicitLayout = /\b(quiz|dialogue|role\s*-?\s*play|code|diagram|practice|summary|chart|visual|timeline|table|metrics|bullets?)\b/.test(
      lower
    );
    const explicitLayout = /role\s*-?\s*play/.test(lower)
      ? 'dialogue'
      : inferLayoutFromInstruction(lower, 'bullets');
    const safePool: SlideLayoutId[] = ['bullets', 'two-column', 'metrics', 'dialogue', 'quiz'];
    const createdSlides: SlideItem[] = Array.from({ length: requestedCount }, (_, offset) => {
      const chosenLayout = hasExplicitLayout
        ? explicitLayout
        : requestedCount > 1
          ? safePool[offset % safePool.length]
          : 'bullets';
      const base = createSlideForLayout(chosenLayout, insertAt + offset);
      return {
        ...base,
        title: requestedCount > 1 ? `${deck.title} — Part ${deck.slides.length + offset + 1}` : base.title,
      };
    });
    const slides = [...deck.slides.slice(0, insertAt), ...createdSlides, ...deck.slides.slice(insertAt)];
    return {
      deck: { ...deck, slides, updatedAt },
      summary:
        requestedCount === 1
          ? `Inserted a new ${createdSlides[0].layout} slide at position ${insertAt + 1}.`
          : `Added ${requestedCount} new slides starting at position ${insertAt + 1}.`,
    };
  }

  if (/\b(delete|remove)\s+(this|the|current)?\s*slide(?:\s+#?(\d{1,2}))?\b/.test(lower) && deck.slides.length > 1) {
    const delMatch = lower.match(/\b(?:delete|remove)\s+(?:this|the|current)?\s*slide(?:\s+#?(\d{1,2}))?\b/);
    const delIdx = delMatch?.[1]
      ? Math.max(0, Math.min(deck.slides.length - 1, (parseInt(delMatch[1], 10) || 1) - 1))
      : Math.max(0, Math.min(deck.slides.length - 1, activeSlideIndex));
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
/**
 * Deterministic post-check for inline slide edits: if the user asked for a
 * conversation/dialogue (or the model emitted "Speaker: line" text inside bullets),
 * cleanly normalize it into a proper `dialogue` layout with alternating turns
 * and the requested speaker labels.
 */
export function normalizeDialogueFromEdit(slide: SlideItem, instruction: string): SlideItem {
  const wantsDialogue =
    /\b(dialogue|dialog|conversation|roleplay|chat\s+between|debate\s+between|interview\s+between)\b/i.test(
      instruction
    );

  // Extract requested speaker labels from phrases like "between Student 1 and Student 2"
  const betweenMatch = instruction.match(
    /\bbetween\s+(?:a\s+|an\s+|the\s+)?([A-Za-z0-9 ]{2,24}?)\s+and\s+(?:a\s+|an\s+|the\s+)?([A-Za-z0-9 ]{2,24}?)(?:\s+(?:about|on|regarding|discussing)\b|[.,;!?]|$)/i
  );
  const reqSpeakerA = betweenMatch?.[1]?.trim();
  const reqSpeakerB = betweenMatch?.[2]?.trim();

  // Already a valid dialogue — just apply explicitly requested speaker names if generic
  if (slide.layout === 'dialogue' && slide.dialogue && slide.dialogue.turns.length >= 2) {
    return {
      ...slide,
      dialogue: {
        ...slide.dialogue,
        speakerA: reqSpeakerA || slide.dialogue.speakerA,
        speakerB: reqSpeakerB || slide.dialogue.speakerB,
      },
    };
  }

  // Parse "Speaker: text" lines out of bullets if the model dumped dialogue into bullets
  const sourceLines = (slide.bullets ?? []).map((b) => b.trim()).filter(Boolean);
  const speakerLineRe = /^([A-Za-z][A-Za-z0-9 ._'-]{0,24}):\s*(.+)$/;
  const parsedLines = sourceLines
    .map((line) => {
      const m = line.match(speakerLineRe);
      return m ? { speaker: m[1].trim(), text: m[2].trim() } : null;
    })
    .filter((x): x is { speaker: string; text: string } => x !== null);

  if ((wantsDialogue || parsedLines.length >= 2) && parsedLines.length >= 2) {
    const distinctSpeakers = Array.from(new Set(parsedLines.map((p) => p.speaker)));
    const speakerA = reqSpeakerA || distinctSpeakers[0] || 'Speaker 1';
    const speakerB = reqSpeakerB || distinctSpeakers[1] || 'Speaker 2';
    return {
      ...slide,
      layout: 'dialogue',
      bullets: undefined,
      dialogue: {
        speakerA,
        speakerB,
        context: slide.subtitle || undefined,
        turns: parsedLines.slice(0, 6).map((p, idx) => ({
          speaker:
            p.speaker.toLowerCase() === speakerA.toLowerCase() || (distinctSpeakers.length === 1 && idx % 2 === 0)
              ? 'A'
              : 'B',
          text: p.text,
        })),
      },
    };
  }

  return slide;
}

