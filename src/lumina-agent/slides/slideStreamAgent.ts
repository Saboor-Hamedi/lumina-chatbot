/**
 * Smart Streaming Inline Slide Agent
 * Gives the inline slide composer main-agent intelligence with real SSE streaming:
 * - Streams live thinking/planning steps + crisp prose replies (never dumps raw JSON to UI)
 * - Answers pure questions/coaching about the deck without destroying slides
 * - Extracts readable text from OOXML imported slides so imported decks are understood
 * - Incrementally extracts & emits new/updated slides mid-stream so slides appear live & fast
 * - Instant deterministic fast-path for theme/delete/duplicate/reorder/concise commands
 *
 * Module guideline: Keep this file focused and strictly under 700 lines of code.
 */

import type { AIProviderId } from '../../types/lumina.ts';
import {
  makeSlideId,
  sanitizeSlideDeck,
  sanitizeSlideItem,
  type SlideAgentScope,
  type SlideDeckDocument,
  type SlideItem,
} from '../../lumina-slides/slideTypes.ts';
import { extractPromptProfile } from './slideIntentParser.ts';
import { extractJsonObject } from './slideLlmClient.ts';
import {
  applyDeterministicLocalUpdate,
  normalizeDialogueFromEdit,
  SLIDE_CONCISE_RE,
  SLIDE_MORE_TEXT_RE,
  SLIDE_THEME_RE,
  SLIDE_THEME_VERB_RE,
  WANTS_IMAGE_RE,
} from './slideLocalEditor.ts';
import {
  generateSlideImageWithAgent,
  hydrateDeckSlideImages,
  normalizeImagePosition,
  polishDeckQuality,
} from './slideMediaAndQuality.ts';
import {
  buildInlineSystemPrompt,
  extractCompletedArrayObjects,
  isPureQuestion,
  SLIDE_STREAM_JSON_MARKER as JSON_MARKER,
  summarizeSlideForContext,
} from './slideStreamHelpers.ts';
import { invokeStreamingSlideLlm } from './slideStreamLlm.ts';

export type SlideStreamEvent =
  | { type: 'thinking'; text: string }
  | { type: 'status'; label: string }
  | { type: 'message_delta'; text: string }
  | { type: 'preview_slide'; slide: SlideItem; index: number; totalHint?: number }
  | {
      type: 'done';
      deck: SlideDeckDocument;
      summary: string;
      reply: string;
      modified: boolean;
      focusIndex?: number;
      engine: string;
    }
  | { type: 'error'; message: string };

export async function streamSlideAgentUpdate(params: {
  deck: SlideDeckDocument;
  instruction: string;
  scope: SlideAgentScope;
  activeSlideIndex: number;
  rangeStart?: number;
  rangeEnd?: number;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
  provider?: AIProviderId;
  model?: string;
  emit: (evt: SlideStreamEvent) => void;
  signal?: AbortSignal;
}): Promise<SlideDeckDocument | null> {
  const { emit, signal } = params;
  const cleanDeck = sanitizeSlideDeck(params.deck);
  const now = new Date().toISOString();
  const wantsImage = WANTS_IMAGE_RE.test(params.instruction);
  const profile = extractPromptProfile(params.instruction);

  // 1. Instant local fast-path for pure theme switches or instant structural commands
  const wantsThemeOnly =
    SLIDE_THEME_RE.test(params.instruction) &&
    SLIDE_THEME_VERB_RE.test(params.instruction) &&
    !wantsImage &&
    !SLIDE_CONCISE_RE.test(params.instruction) &&
    !SLIDE_MORE_TEXT_RE.test(params.instruction) &&
    !/\b(add|insert|delete|remove|split|translate|quiz|diagram|chart|code|dialogue|comparison|timeline|visual|image|photo)\b/i.test(
      params.instruction
    );

  const isInstantDeleteOrDuplicate =
    /^(delete|remove|duplicate|clone)\s+(this|the|current)?\s*slide\s*#?(\d{1,2})?\.?$/i.test(
      params.instruction.trim()
    );

  if (wantsThemeOnly || isInstantDeleteOrDuplicate) {
    emit({ type: 'thinking', text: 'Applying instant structural update locally…' });
    const localRes = await applyDeterministicLocalUpdate(
      cleanDeck,
      params.instruction,
      'all',
      Math.max(0, Math.min(cleanDeck.slides.length - 1, params.activeSlideIndex)),
      params.provider,
      params.model
    );
    emit({ type: 'message_delta', text: localRes.summary });
    emit({
      type: 'done',
      deck: localRes.deck,
      summary: localRes.summary,
      reply: localRes.summary,
      modified: true,
      engine: 'local-fast',
    });
    return localRes.deck;
  }

  // 2. Smart Q&A / Coaching path (answers questions cleanly without modifying slides!)
  let idx = Math.max(0, Math.min(cleanDeck.slides.length - 1, params.activeSlideIndex));
  if (isPureQuestion(params.instruction)) {
    emit({ type: 'thinking', text: `Analyzing "${cleanDeck.title}" (${cleanDeck.slides.length} slides) to answer your question…` });
    emit({ type: 'status', label: 'Answering…' });

    const outline = cleanDeck.slides.map((s, i) => summarizeSlideForContext(s, i)).join('\n');
    const qaPrompt = [
      `Deck Title: ${cleanDeck.title} (${cleanDeck.slides.length} slides, currently viewing Slide #${idx + 1})`,
      `Slide Outline:\n${outline}`,
      `User Question: ${params.instruction}`,
    ].join('\n\n');

    let reply = '';
    const qaRes = await invokeStreamingSlideLlm({
      systemPrompt: buildInlineSystemPrompt('qa'),
      history: params.history,
      userPrompt: qaPrompt,
      maxTokens: 900,
      preferredProvider: params.provider,
      preferredModel: params.model,
      signal,
      callbacks: {
        onThinking: (chunk) => emit({ type: 'thinking', text: chunk }),
        onContent: (chunk) => {
          reply += chunk;
          emit({ type: 'message_delta', text: chunk });
        },
      },
    });

    const finalReply =
      reply.trim() ||
      `Your deck "${cleanDeck.title}" has ${cleanDeck.slides.length} slides (currently on Slide ${idx + 1}: "${cleanDeck.slides[idx]?.title || 'Untitled'}"). Ask me to edit any slide, add new slides, or tighten copy!`;
    if (!reply.trim()) emit({ type: 'message_delta', text: finalReply });
    emit({
      type: 'done',
      deck: cleanDeck,
      summary: finalReply.split('\n')[0].slice(0, 140),
      reply: finalReply,
      modified: false,
      engine: qaRes?.engine ?? 'local',
    });
    return null;
  }

  // 3. Smart Scope & Intent Detection
  let effectiveScope: SlideAgentScope = params.scope;
  let rangeStart = params.rangeStart;
  let rangeEnd = params.rangeEnd;

  const textRange = params.instruction.match(/\bslides?\s+(\d{1,2})\s*(?:to|through|-|–)\s*(\d{1,2})\b/i);
  if (textRange && effectiveScope !== 'range') {
    rangeStart = Math.max(1, Math.min(cleanDeck.slides.length, parseInt(textRange[1], 10)));
    rangeEnd = Math.max(rangeStart, Math.min(cleanDeck.slides.length, parseInt(textRange[2], 10)));
    effectiveScope = 'range';
  } else if (
    effectiveScope === 'single' &&
    /\b(split\s+(this|the)?\s*slide|(create|make|generate|build|insert|add)\s+(?:(\d{1,2})\s+|a\s+|an\s+)?(?:more\s+|new\s+|extra\s+|additional\s+)*.*slides?|delete\s+(this|the|current)?\s*slide|remove\s+(this|the|current)?\s*slide|duplicate\s+(this|the|current)?\s*slide|clone\s+(this|the|current)?\s*slide|move\s+(this|the|current)?\s*slide|reorder\s+slides?|merge\s+slides?|entire\s+deck|whole\s+deck|all\s+slides)\b/i.test(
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

  const lowerInstr = params.instruction.toLowerCase();
  const isAddSlides =
    effectiveScope === 'all' &&
    /\b(create|make|generate|build|insert|add)\s+(?:(\d{1,2})\s+|a\s+|an\s+)?(?:more\s+|new\s+|extra\s+|additional\s+)*(?:(quiz|dialogue|role\s*-?\s*play|code|diagram|practice|summary|chart|visual|timeline|table|metrics|bullets?)\s+)?slides?\b/i.test(
      params.instruction
    ) &&
    !/\b(delete|remove|split|merge|translate|rewrite\s+all)\b/i.test(params.instruction);

  const countMatch = lowerInstr.match(/\b(?:create|make|generate|build|insert|add)\s+(\d{1,2})\b/);
  const requestedAddCount = countMatch
    ? Math.max(1, Math.min(12, parseInt(countMatch[1], 10) || 1))
    : 1;

  const mode: 'single' | 'add' | 'range' | 'all' = isAddSlides
    ? 'add'
    : effectiveScope === 'single'
      ? 'single'
      : effectiveScope === 'range'
        ? 'range'
        : 'all';

  // Compute insert position for 'add' mode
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

  emit({
    type: 'thinking',
    text:
      mode === 'add'
        ? `Planning ${requestedAddCount} new slide${requestedAddCount === 1 ? '' : 's'} matching "${cleanDeck.title}"…\n`
        : mode === 'single'
          ? `Reviewing Slide ${idx + 1} in context of "${cleanDeck.title}"…\n`
          : mode === 'range'
            ? `Planning targeted updates for Slides ${rangeStart ?? idx + 1}–${rangeEnd ?? idx + 1}…\n`
            : `Reviewing all ${cleanDeck.slides.length} slides for a cohesive update…\n`,
  });
  emit({
    type: 'status',
    label:
      mode === 'add'
        ? `Writing ${requestedAddCount} slide${requestedAddCount === 1 ? '' : 's'}…`
        : mode === 'single'
          ? `Editing Slide ${idx + 1}…`
          : 'Updating deck…',
  });

  // Build compact, high-signal user prompt (including OOXML text if present)
  const outline = cleanDeck.slides.map((s, i) => summarizeSlideForContext(s, i)).join('\n');
  let userPrompt = '';
  let maxTokens = 1400;

  if (mode === 'single') {
    const target = cleanDeck.slides[idx];
    const compactTarget = {
      ...target,
      ooxmlScene: undefined,
      ooxmlTextSummary: target.ooxmlScene ? summarizeSlideForContext(target, idx) : undefined,
      image: target.image ? { alt: target.image.alt, position: target.image.position } : undefined,
    };
    userPrompt = [
      `Deck Title: ${cleanDeck.title}`,
      cleanDeck.language ? `Language: ${cleanDeck.language}` : '',
      `Outline:\n${outline}`,
      `Target Slide (#${idx + 1}):\n${JSON.stringify(compactTarget)}`,
      `Request: ${params.instruction}`,
    ]
      .filter(Boolean)
      .join('\n\n');
    maxTokens = 1400;
  } else if (mode === 'add') {
    const active = cleanDeck.slides[idx];
    userPrompt = [
      `Deck Title: ${cleanDeck.title}`,
      cleanDeck.subtitle ? `Subtitle: ${cleanDeck.subtitle}` : '',
      cleanDeck.language ? `Language: ${cleanDeck.language}` : '',
      `Active Slide (#${idx + 1}): ${summarizeSlideForContext(active, idx)}`,
      `Existing Outline (do NOT duplicate):\n${outline}`,
      `User Request: ${params.instruction}`,
      `Write exactly ${requestedAddCount} new slide(s).`,
    ]
      .filter(Boolean)
      .join('\n\n');
    maxTokens = Math.min(4600, Math.max(1200, requestedAddCount * 700));
  } else if (mode === 'range') {
    const sNum = Math.max(1, Math.min(cleanDeck.slides.length, Math.round(rangeStart ?? idx + 1)));
    const eNum = Math.max(sNum, Math.min(cleanDeck.slides.length, Math.round(rangeEnd ?? sNum)));
    const slice = cleanDeck.slides.slice(sNum - 1, eNum).map((s, o) => ({
      ...s,
      ooxmlScene: undefined,
      ooxmlTextSummary: s.ooxmlScene ? summarizeSlideForContext(s, sNum - 1 + o) : undefined,
      image: s.image ? { alt: s.image.alt, position: s.image.position } : undefined,
    }));
    userPrompt = [
      `Deck Title: ${cleanDeck.title}`,
      `Outline:\n${outline}`,
      `Slides ${sNum}–${eNum}:\n${JSON.stringify(slice)}`,
      `Request: ${params.instruction}`,
    ].join('\n\n');
    maxTokens = Math.min(4600, Math.max(1800, slice.length * 420));
  } else {
    const compactDeck = {
      title: cleanDeck.title,
      subtitle: cleanDeck.subtitle,
      templateId: cleanDeck.templateId,
      direction: cleanDeck.direction,
      language: cleanDeck.language,
      audience: cleanDeck.audience,
      slides: cleanDeck.slides.map((s, i) => ({
        ...s,
        ooxmlScene: undefined,
        ooxmlTextSummary: s.ooxmlScene ? summarizeSlideForContext(s, i) : undefined,
        image: s.image ? { alt: s.image.alt, position: s.image.position } : undefined,
      })),
    };
    userPrompt = [
      `Current Deck (${cleanDeck.slides.length} slides, active #${idx + 1}):\n${JSON.stringify(compactDeck)}`,
      profile.language ? `Target Language: ${profile.language} (${profile.direction})` : '',
      `Request: ${params.instruction}`,
    ]
      .filter(Boolean)
      .join('\n\n');
    maxTokens = Math.min(7200, Math.max(3600, (cleanDeck.slides.length + 3) * 380));
  }

  // Stream live response: prose before JSON_MARKER goes straight to message_delta,
  // while slides arriving after JSON_MARKER emit live preview_slide events!
  let rawBuffer = '';
  let proseEmittedLen = 0;
  let seenMarker = false;
  let emittedSlideCount = 0;

  const llmRes = await invokeStreamingSlideLlm({
    systemPrompt: buildInlineSystemPrompt(mode, requestedAddCount),
    history: params.history,
    userPrompt,
    maxTokens,
    preferredProvider: params.provider,
    preferredModel: params.model,
    signal,
    callbacks: {
      onThinking: (chunk) => emit({ type: 'thinking', text: chunk }),
      onContent: (chunk) => {
        rawBuffer += chunk;
        if (!seenMarker) {
          const markerPos = rawBuffer.indexOf(JSON_MARKER);
          const braceFallback = markerPos === -1 ? rawBuffer.indexOf('\n{') : -1;
          const splitAt = markerPos !== -1 ? markerPos : braceFallback;
          if (splitAt !== -1) {
            const remainingProse = rawBuffer.slice(proseEmittedLen, splitAt);
            if (remainingProse) {
              emit({ type: 'message_delta', text: remainingProse });
              proseEmittedLen = splitAt;
            }
            seenMarker = true;
            emit({ type: 'status', label: 'Building slide layout…' });
          } else {
            // Keep a small tail held back so we never leak half of <<<SLIDES_JSON>>>
            const safeEnd = Math.max(proseEmittedLen, rawBuffer.length - JSON_MARKER.length);
            if (safeEnd > proseEmittedLen) {
              const delta = rawBuffer.slice(proseEmittedLen, safeEnd);
              // Stop leaking prose if the model jumped straight into JSON
              if (!delta.trimStart().startsWith('{') && !delta.trimStart().startsWith('```')) {
                emit({ type: 'message_delta', text: delta });
              }
              proseEmittedLen = safeEnd;
            }
          }
        }

        if (seenMarker && (mode === 'add' || mode === 'all' || mode === 'range')) {
          const markerPos = rawBuffer.indexOf(JSON_MARKER);
          const jsonPart = markerPos !== -1 ? rawBuffer.slice(markerPos + JSON_MARKER.length) : rawBuffer;
          const completed = extractCompletedArrayObjects(jsonPart, '"slides"');
          while (emittedSlideCount < completed.length) {
            const rawSlide = completed[emittedSlideCount];
            const targetPosition =
              mode === 'add'
                ? insertAt + emittedSlideCount
                : mode === 'range'
                  ? Math.max(0, (rangeStart ?? idx + 1) - 1) + emittedSlideCount
                  : emittedSlideCount;
            const preview = sanitizeSlideItem(
              { ...rawSlide, id: makeSlideId(`stream-${emittedSlideCount}`) },
              targetPosition
            );
            emit({
              type: 'preview_slide',
              slide: preview,
              index: targetPosition,
              totalHint: mode === 'add' ? requestedAddCount : undefined,
            });
            emit({
              type: 'status',
              label:
                mode === 'add'
                  ? `Drafted slide ${emittedSlideCount + 1} of ${requestedAddCount}…`
                  : `Drafted slide ${emittedSlideCount + 1}…`,
            });
            emittedSlideCount += 1;
          }
        }
      },
    },
  });

  if (signal?.aborted) return null;

  const fullText = llmRes?.text ?? '';
  const markerPos = fullText.indexOf(JSON_MARKER);
  const proseLead = (markerPos !== -1 ? fullText.slice(0, markerPos) : '').trim();
  const jsonSlice = markerPos !== -1 ? fullText.slice(markerPos + JSON_MARKER.length) : fullText;
  const parsed = jsonSlice ? extractJsonObject(jsonSlice) : null;

  // Apply parsed JSON cleanly per mode
  if (parsed && mode === 'single' && parsed.slide && typeof parsed.slide === 'object') {
    const targetSlide = cleanDeck.slides[idx];
    const rawSlide = parsed.slide as Record<string, unknown>;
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
      emit({ type: 'status', label: 'Creating slide visual…' });
      const basePrompt =
        (typeof rawSlide.imagePrompt === 'string' && rawSlide.imagePrompt.trim()) ||
        `${updatedSlide.title} — ${params.instruction}`;
      const gen = await generateSlideImageWithAgent({
        prompt: basePrompt,
        templateId: cleanDeck.templateId,
        provider: params.provider,
        model: params.model,
      });
      updatedSlide.image = {
        url: gen.url,
        alt: gen.alt,
        prompt: basePrompt,
        position: normalizeImagePosition(rawSlide.imagePosition, targetSlide.image?.position ?? 'right'),
        fit: targetSlide.image?.fit ?? 'cover',
      };
    } else if (!updatedSlide.image && targetSlide.image) {
      updatedSlide.image = targetSlide.image;
    }

    const nextDeck: SlideDeckDocument = {
      ...cleanDeck,
      slides: cleanDeck.slides.map((s, i) => (i === idx ? updatedSlide : s)),
      updatedAt: now,
    };
    const summary =
      (typeof parsed.summary === 'string' && parsed.summary.trim()) ||
      proseLead ||
      `Updated Slide ${idx + 1}.`;
    if (!proseLead) emit({ type: 'message_delta', text: summary });
    emit({
      type: 'done',
      deck: nextDeck,
      summary,
      reply: proseLead || summary,
      modified: true,
      focusIndex: idx,
      engine: llmRes?.engine ?? 'ai',
    });
    return nextDeck;
  }

  if (parsed && mode === 'add' && Array.isArray(parsed.slides) && parsed.slides.length > 0) {
    const rawNew = parsed.slides.filter(
      (s): s is Record<string, unknown> => Boolean(s && typeof s === 'object')
    );
    const activeSlide = cleanDeck.slides[idx];
    const sanitizedNew: SlideItem[] = rawNew.slice(0, requestedAddCount).map((raw, offset) =>
      sanitizeSlideItem(
        { ...raw, id: makeSlideId(), section: raw.section ?? activeSlide.section },
        insertAt + offset
      )
    );
    const nextSlides = [
      ...cleanDeck.slides.slice(0, insertAt),
      ...sanitizedNew,
      ...cleanDeck.slides.slice(insertAt),
    ];
    const mergedDeck = polishDeckQuality(
      { ...cleanDeck, slides: nextSlides, updatedAt: now },
      cleanDeck.title,
      'general'
    );
    const summary =
      (typeof parsed.summary === 'string' && parsed.summary.trim()) ||
      proseLead ||
      `Added ${sanitizedNew.length} new slide${sanitizedNew.length === 1 ? '' : 's'}.`;
    if (!proseLead) emit({ type: 'message_delta', text: summary });
    emit({
      type: 'done',
      deck: mergedDeck,
      summary,
      reply: proseLead || summary,
      modified: true,
      focusIndex: insertAt,
      engine: llmRes?.engine ?? 'ai',
    });
    return mergedDeck;
  }

  if (parsed && mode === 'range' && Array.isArray(parsed.slides) && parsed.slides.length > 0) {
    const sNum = Math.max(1, Math.min(cleanDeck.slides.length, Math.round(rangeStart ?? idx + 1)));
    const eNum = Math.max(sNum, Math.min(cleanDeck.slides.length, Math.round(rangeEnd ?? sNum)));
    const sIdx = sNum - 1;
    const eIdx = eNum - 1;
    const rawUpdated = parsed.slides.filter(
      (s): s is Record<string, unknown> => Boolean(s && typeof s === 'object')
    );
    const sanitizedSlice = rawUpdated.map((raw, offset) => {
      const orig = cleanDeck.slides[sIdx + offset];
      const nextSlide = sanitizeSlideItem(
        { ...raw, id: orig?.id ?? makeSlideId(`r${offset}`) },
        sIdx + offset
      );
      if (!nextSlide.image && orig?.image) nextSlide.image = orig.image;
      return nextSlide;
    });
    const mergedSlides = [
      ...cleanDeck.slides.slice(0, sIdx),
      ...sanitizedSlice,
      ...cleanDeck.slides.slice(eIdx + 1),
    ];
    const nextDeck = await hydrateDeckSlideImages(
      { ...cleanDeck, slides: mergedSlides, updatedAt: now },
      [
        ...Array.from({ length: sIdx }, () => ({})),
        ...rawUpdated,
        ...Array.from({ length: Math.max(0, cleanDeck.slides.length - eIdx - 1) }, () => ({})),
      ],
      params.provider,
      params.model
    );
    const summary =
      (typeof parsed.summary === 'string' && parsed.summary.trim()) ||
      proseLead ||
      `Updated Slides ${sNum}–${eNum}.`;
    if (!proseLead) emit({ type: 'message_delta', text: summary });
    emit({
      type: 'done',
      deck: nextDeck,
      summary,
      reply: proseLead || summary,
      modified: true,
      focusIndex: sIdx,
      engine: llmRes?.engine ?? 'ai',
    });
    return nextDeck;
  }

  const candidateDeck =
    parsed?.deck && typeof parsed.deck === 'object'
      ? (parsed.deck as Record<string, unknown>)
      : parsed && Array.isArray(parsed.slides)
        ? parsed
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
    const summary =
      (typeof parsed?.summary === 'string' && parsed.summary.trim()) ||
      proseLead ||
      `Updated all ${hydrated.slides.length} slides.`;
    if (!proseLead) emit({ type: 'message_delta', text: summary });
    emit({
      type: 'done',
      deck: hydrated,
      summary,
      reply: proseLead || summary,
      modified: true,
      engine: llmRes?.engine ?? 'ai',
    });
    return hydrated;
  }

  // Deterministic fallback when no LLM provider key is configured or JSON failed
  emit({ type: 'thinking', text: 'Applying local slide assistant fallback…' });
  const fallback = await applyDeterministicLocalUpdate(
    cleanDeck,
    params.instruction,
    effectiveScope,
    idx,
    params.provider,
    params.model,
    rangeStart,
    rangeEnd
  );
  emit({ type: 'message_delta', text: fallback.summary });
  emit({
    type: 'done',
    deck: fallback.deck,
    summary: fallback.summary,
    reply: fallback.summary,
    modified: true,
    engine: 'local',
  });
  return fallback.deck;
}
