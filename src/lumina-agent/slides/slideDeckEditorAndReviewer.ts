/**
 * Slide Deck Editor & Reviewer
 * Executes AI-powered single, range, and full-deck updates with local fallback safety, plus executive coaching deck reviews.
 *
 * Module guideline: Keep this file focused and strictly under 700 lines of code
 * (comments excluded). Split into a sibling module under ./slides/ if it grows.
 */

import type { AIProviderId } from '../../types/lumina.ts';
import {
  makeSlideId,
  sanitizeSlideDeck,
  sanitizeSlideItem,
  type SlideAgentScope,
  type SlideDeckDocument,
  type SlideItem,
  type SlideReviewReport,
} from '../../lumina-slides/slideTypes.ts';
import { extractPromptProfile } from './slideIntentParser.ts';
import {
  UPDATE_ALL_SLIDES_PROMPT,
  UPDATE_RANGE_SLIDES_PROMPT,
  UPDATE_SINGLE_SLIDE_PROMPT,
  REVIEW_DECK_SYSTEM_PROMPT,
} from './slidePrompts.ts';
import { invokeMultiProviderSlideJson } from './slideLlmClient.ts';
import {
  generateSlideImageWithAgent,
  hydrateDeckSlideImages,
  normalizeImagePosition,
  polishDeckQuality,
} from './slideMediaAndQuality.ts';
import {
  applyDeterministicLocalUpdate,
  normalizeDialogueFromEdit,
  resolveRequestedTemplate,
  SLIDE_CONCISE_RE,
  SLIDE_MORE_TEXT_RE,
  SLIDE_THEME_RE,
  SLIDE_THEME_VERB_RE,
  WANTS_IMAGE_RE,
} from './slideLocalEditor.ts';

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
    /\b(split\s+(this|the)?\s*slide|create\s+(?:(\d{1,2})\s+|a\s+|an\s+)?(?:more\s+|new\s+|extra\s+|additional\s+)*.*slides?|insert\s+(?:(\d{1,2})\s+|a\s+|an\s+)?(?:more\s+|new\s+|extra\s+|additional\s+)*.*slides?|add\s+(?:(\d{1,2})\s+|a\s+|an\s+)?(?:more\s+|new\s+|extra\s+|additional\s+)*.*slides?|delete\s+(this|the|current)?\s*slide|remove\s+(this|the|current)?\s*slide|duplicate\s+(this|the|current)?\s*slide|clone\s+(this|the|current)?\s*slide|move\s+(this|the|current)?\s*slide|reorder\s+slides?|merge\s+slides?)\b/i.test(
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
      const updatedSlide = normalizeDialogueFromEdit(
        sanitizeSlideItem({ ...rawSlide, id: targetSlide.id }, idx),
        params.instruction
      );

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

  // Fast, focused path for "create/add/insert N new slides" — asks the LLM for
  // ONLY the new slides (grounded on the deck title + outline) so it never
  // truncates, never drops existing slides, and always stays strictly on topic.
  const lowerInstr = params.instruction.toLowerCase();
  const isAddSlidesRequest =
    /\b(create|insert|add)\s+(?:(\d{1,2})\s+|a\s+|an\s+)?(?:more\s+|new\s+|extra\s+|additional\s+)*(?:(quiz|dialogue|role\s*-?\s*play|code|diagram|practice|summary|chart|visual|timeline|table|metrics|bullets?)\s+)?slides?\b/i.test(
      params.instruction
    ) && !/\b(delete|remove|split|merge|translate)\b/i.test(params.instruction);

  if (isAddSlidesRequest) {
    const countMatch = lowerInstr.match(/\b(?:create|insert|add)\s+(\d{1,2})\b/);
    const requestedCount = countMatch ? Math.max(1, Math.min(12, parseInt(countMatch[1], 10) || 1)) : 1;
    const afterMatch = lowerInstr.match(/after\s+slide\s+#?(\d{1,2})/);
    const beforeMatch = lowerInstr.match(/before\s+slide\s+#?(\d{1,2})/);
    const atEnd = /\b(at\s+the\s+end|end\s+of\s+(the\s+)?deck|last)\b/.test(lowerInstr);
    const insertAt = atEnd
      ? cleanDeck.slides.length
      : beforeMatch
        ? Math.max(0, Math.min(cleanDeck.slides.length, (parseInt(beforeMatch[1], 10) || 1) - 1))
        : afterMatch
          ? Math.max(1, Math.min(cleanDeck.slides.length, parseInt(afterMatch[1], 10)))
          : Math.min(cleanDeck.slides.length, idx + 1);

    const existingOutline = cleanDeck.slides
      .map((s, i) => `${i + 1}. [${s.layout}] ${s.title}`)
      .join('\n');
    const activeSlide = cleanDeck.slides[idx];
    const addSystemPrompt = `You are an expert presentation author. Generate ONLY ${requestedCount} brand-new slide(s) to insert into an existing presentation deck.
STRICT RULES:
- Return ONLY a valid JSON object: { "summary": "short confirmation", "slides": [ ... ] }.
- Every new slide MUST directly continue and deepen the EXACT topic of the presentation below. NEVER invent an unrelated topic.
- Do NOT repeat titles or points that already exist in the outline.
- Use natural, crisp slide titles (no "Slide X:" prefix, no repetitive phrasing).
- For dialogue/role-play slides, use layout "dialogue" with speakerA, speakerB, context, and turns: [{ "speaker": "A" | "B", "text": "..." }].
- For quiz slides, use layout "quiz" with quiz: { "question": "...", "options": ["...","...","...","..."], "correctIndex": 0, "explanation": "..." }.
- Valid layouts: "bullets", "two-column", "metrics", "timeline", "table", "chart", "quiz", "dialogue", "code", "diagram", "quote".
- Keep text concise and scannable so every slide fits comfortably on a single 16:9 canvas.
- Include brief 1-2 sentence speaker notes in "notes".`;

    const addUserPrompt = [
      `Deck Title: ${cleanDeck.title}`,
      cleanDeck.subtitle ? `Deck Subtitle: ${cleanDeck.subtitle}` : '',
      cleanDeck.language ? `Language: ${cleanDeck.language}` : '',
      cleanDeck.audience ? `Audience: ${cleanDeck.audience}` : '',
      `Active Slide (#${idx + 1}): [${activeSlide.layout}] ${activeSlide.title}${activeSlide.bullets?.length ? ` — ${activeSlide.bullets.slice(0, 3).join('; ')}` : ''}`,
      `Existing Slide Outline (do NOT repeat these):\n${existingOutline}`,
      `User Request: ${params.instruction}`,
      `Generate exactly ${requestedCount} new slide(s) in JSON.`,
    ]
      .filter(Boolean)
      .join('\n\n');

    const addRes = await invokeMultiProviderSlideJson({
      systemPrompt: addSystemPrompt,
      userPrompt: addUserPrompt,
      maxTokens: Math.min(4800, Math.max(1200, requestedCount * 750)),
      preferredProvider: params.provider,
      preferredModel: params.model,
    });

    const rawNewSlides = Array.isArray(addRes?.json?.slides)
      ? addRes.json.slides.filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
      : [];

    if (addRes && rawNewSlides.length > 0) {
      const sanitizedNew: SlideItem[] = rawNewSlides.slice(0, requestedCount).map((raw, offset) =>
        sanitizeSlideItem(
          {
            ...raw,
            id: makeSlideId(),
            section: raw.section ?? activeSlide.section,
          },
          insertAt + offset
        )
      );
      const nextSlides = [
        ...cleanDeck.slides.slice(0, insertAt),
        ...sanitizedNew,
        ...cleanDeck.slides.slice(insertAt),
      ];
      const mergedDeck: SlideDeckDocument = polishDeckQuality(
        {
          ...cleanDeck,
          slides: nextSlides,
          updatedAt: now,
        },
        cleanDeck.title,
        'general'
      );
      return {
        deck: mergedDeck,
        summary:
          typeof addRes.json.summary === 'string' && addRes.json.summary.trim()
            ? addRes.json.summary.trim()
            : `Added ${sanitizedNew.length} new slide${sanitizedNew.length === 1 ? '' : 's'} on "${cleanDeck.title}".`,
        engine: addRes.engine,
      };
    }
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
    maxTokens: Math.min(8192, Math.max(4096, (cleanDeck.slides.length + 4) * 420)),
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


export function buildLocalDeckReview(deck: SlideDeckDocument): SlideReviewReport {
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
