/**
 * Smart Streaming Inline Slide Agent
 * Orchestrates SSE streaming for the inline slide composer:
 * - Delegates instant commands to `slideStreamFastPaths.ts`
 * - Answers pure questions/coaching without mutating slides
 * - Streams live thinking, prose, and incremental `preview_slide` objects
 * - Delegates post-stream merging and fallback to `slideStreamApply.ts`
 *
 * Module guideline: Keep this file focused and strictly under 700 lines of code.
 */

import type { AIProviderId } from '../../types/lumina.ts';
import type { SlideAgentStep, SlideStreamEvent } from '../../lumina-slides/slideStreamTypes.ts';
import {
  makeSlideId,
  sanitizeSlideDeck,
  sanitizeSlideItem,
  type SlideAgentScope,
  type SlideDeckDocument,
} from '../../lumina-slides/slideTypes.ts';
import { listVaultVisualAssetsAsync, type VaultVisualAsset } from '../../services/vaultAssetsService.ts';
import { scrapeWebsiteWithCheerio } from '../luminaAgentScraper.ts';
import { extractDirectUrls } from '../luminaAgentWebTools.ts';
import { extractPromptProfile } from './slideIntentParser.ts';
import { extractJsonObject } from './slideLlmClient.ts';
import { WANTS_IMAGE_RE } from './slideLocalEditor.ts';
import { applySlideStreamResult } from './slideStreamApply.ts';
import { trySlideStreamFastPaths } from './slideStreamFastPaths.ts';
import {
  buildInlineSystemPrompt,
  detectAddSlidesIntent,
  detectSlideTextOverflow,
  extractAgentPreferences,
  extractCompletedArrayObjects,
  isExplicitVault3DImport,
  isProcedural3DRequest,
  isPureQuestion,
  isSlideEmptyOrIncomplete,
  parseRequestedSlideCount,
  SLIDE_STREAM_JSON_MARKER as JSON_MARKER,
  summarizeSlideForContext,
} from './slideStreamHelpers.ts';
import { invokeStreamingSlideLlm, type ProviderAttemptEvent } from './slideStreamLlm.ts';

export type { SlideAgentStep, SlideStreamEvent };

export async function streamSlideAgentUpdate(params: {
  deck: SlideDeckDocument;
  instruction: string;
  scope: SlideAgentScope;
  activeSlideIndex: number;
  rangeStart?: number;
  rangeEnd?: number;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
  researchContext?: string;
  provider?: AIProviderId;
  model?: string;
  emit: (evt: SlideStreamEvent) => void;
  signal?: AbortSignal;
}): Promise<SlideDeckDocument | null> {
  const { emit, signal } = params;
  const cleanDeck = sanitizeSlideDeck(params.deck);
  const now = new Date().toISOString();
  const wantsImage = WANTS_IMAGE_RE.test(params.instruction);
  const wantsVault3D = isExplicitVault3DImport(params.instruction);
  const wantsProcedural3D = isProcedural3DRequest(params.instruction);
  const profile = extractPromptProfile(params.instruction);
  // Explicit user language ALWAYS overrides the existing deck's stored language.
  const lockedLanguage = profile.language || cleanDeck.language;
  const lockedDirection: 'ltr' | 'rtl' = profile.language ? profile.direction : cleanDeck.direction ?? 'ltr';
  const languageDirective = lockedLanguage
    ? `MANDATORY OUTPUT LANGUAGE: ${lockedLanguage} (${lockedDirection.toUpperCase()}). Write ALL content and summaries strictly in ${lockedLanguage} — do NOT switch back to any other language used in existing slides.`
    : '';
  const mergedPreferences = extractAgentPreferences(
    params.instruction,
    cleanDeck.agentPreferences ?? [],
    profile.language
  );
  let idx = Math.max(0, Math.min(cleanDeck.slides.length - 1, params.activeSlideIndex));

  const emitStep = (id: string, label: string, status: SlideAgentStep['status'], detail?: string) => {
    emit({ type: 'step', step: { id, label, detail, status } });
  };

  const makeProviderHook = () => {
    let activeStepId = 'model';
    return (info: ProviderAttemptEvent) => {
      if (info.status === 'connecting') {
        emitStep(activeStepId, 'Preparing response', 'running');
        emit({ type: 'thinking', text: '→ Preparing response…\n' });
      } else if (info.status === 'fallback') {
        emitStep(activeStepId, 'Retrying connection', 'running');
        emit({ type: 'thinking', text: '→ Retrying connection…\n' });
      } else if (info.status === 'streaming') {
        emitStep(activeStepId, 'Connected', 'done');
        emitStep('write', 'Thinking & writing live', 'running');
        emit({ type: 'thinking', text: '✓ Connected — streaming live\n' });
      } else if (info.status === 'failed') {
        emitStep(activeStepId, 'Connection interrupted', 'error');
        emit({ type: 'thinking', text: '× Connection interrupted, trying backup path…\n' });
        activeStepId = 'model-retry';
      }
    };
  };

  // Scan 3D Studio vault asynchronously ONLY when user explicitly asks to import/bring a saved scene
  let assets3d: VaultVisualAsset[] = [];
  if (wantsVault3D) {
    emitStep('vault3d', 'Scanning 3D Studio vault', 'running', 'Checking saved 3D models & 3D texts');
    try {
      const allAssets = await listVaultVisualAssetsAsync(40);
      assets3d = allAssets.filter((a) => a.kind === '3d');
      emitStep(
        'vault3d',
        assets3d.length > 0
          ? `Found ${assets3d.length} 3D Studio scene${assets3d.length === 1 ? '' : 's'}`
          : 'No saved 3D Studio scenes yet',
        'done',
        assets3d.slice(0, 3).map((a) => a.name).join(', ') || 'Save a scene in 3D Studio first'
      );
      emit({
        type: 'thinking',
        text:
          assets3d.length > 0
            ? `Scanned 3D Studio vault: ${assets3d.map((a) => a.name).join(', ')}.\n`
            : 'Checked 3D Studio vault: no saved .lumina3d.json scenes found.\n',
      });
    } catch {
      emitStep('vault3d', 'Checked 3D Studio vault', 'done', '0 scenes found');
    }
  }

  // Live URL scraping + Data Science profiling right inside Slides Studio when user drops a URL
  let effectiveResearchContext = params.researchContext?.trim() || '';
  if (!effectiveResearchContext) {
    const inlineUrls = extractDirectUrls(params.instruction);
    if (inlineUrls.length > 0) {
      emitStep('scrape', 'Extracting website data & analytics', 'running', inlineUrls[0].slice(0, 56));
      emit({ type: 'thinking', text: `Scraping ${inlineUrls.join(', ')} and running Data Science profiling…\n` });
      try {
        const scraped = (
          await Promise.all(inlineUrls.slice(0, 2).map((u) => scrapeWebsiteWithCheerio(u).catch(() => null)))
        ).filter((p): p is NonNullable<typeof p> => Boolean(p));
        if (scraped.length > 0) {
          effectiveResearchContext = scraped
            .map((p, i) =>
              [
                `[WEBSITE ${i + 1}] ${p.title} (${p.finalUrl || p.url})`,
                p.dataScience?.slideReadyBrief ? `DATA SCIENCE PROFILE:\n${p.dataScience.slideReadyBrief}` : '',
                `CONTENT:\n${p.cleanMarkdown.slice(0, 5200)}`,
              ]
                .filter(Boolean)
                .join('\n\n')
            )
            .join('\n\n---\n\n');
          emitStep(
            'scrape',
            `Extracted "${scraped[0].title.slice(0, 42)}"`,
            'done',
            `${scraped[0].wordCount.toLocaleString()} words · ${scraped[0].tables.length} table(s)`
          );
        } else {
          emitStep('scrape', 'Website fetch skipped', 'done', 'Could not extract page data');
        }
      } catch {
        emitStep('scrape', 'Website fetch skipped', 'done', 'Continuing without scraped data');
      }
    }
  }
  const researchBlock = effectiveResearchContext
    ? `VERIFIED SOURCE / WEBSITE DATA (ground facts, metrics, tables, and charts 100% in this data):\n${effectiveResearchContext.slice(0, 10000)}`
    : '';

  // 0 & 1. Deterministic fast-paths (native 3D, procedural 3D, vault insert, chrome/layer deletes, pure theme)
  const fastResult = await trySlideStreamFastPaths({
    cleanDeck,
    instruction: params.instruction,
    scope: params.scope,
    idx,
    now,
    wantsImage,
    wantsVault3D,
    wantsProcedural3D,
    assets3d,
    provider: params.provider,
    model: params.model,
    emit,
    emitStep,
  });
  if (fastResult.handled) {
    return fastResult.deck;
  }

  // 2. Smart Q&A / Coaching path (answers questions cleanly without modifying slides)
  if (isPureQuestion(params.instruction)) {
    emitStep(
      'inspect',
      `Reading "${cleanDeck.title}"`,
      'done',
      `${cleanDeck.slides.length} slides · viewing Slide ${idx + 1}`
    );
    emit({
      type: 'thinking',
      text: `Reading deck "${cleanDeck.title}" (${cleanDeck.slides.length} slides, focused on Slide #${idx + 1}) to answer your question.\n`,
    });
    emit({ type: 'status', label: 'Answering…' });

    const outline = cleanDeck.slides.map((s, i) => summarizeSlideForContext(s, i)).join('\n');
    const qaPrompt = [
      languageDirective,
      `Deck Title: ${cleanDeck.title} (${cleanDeck.slides.length} slides, currently viewing Slide #${idx + 1})`,
      `Slide Outline:\n${outline}`,
      researchBlock,
      `User Question: ${params.instruction}`,
      languageDirective,
    ]
      .filter(Boolean)
      .join('\n\n');

    let reply = '';
    const qaRes = await invokeStreamingSlideLlm({
      systemPrompt: buildInlineSystemPrompt('qa', undefined, assets3d, lockedLanguage, mergedPreferences),
      history: params.history,
      userPrompt: qaPrompt,
      maxTokens: 6000,
      preferredProvider: params.provider,
      preferredModel: params.model,
      signal,
      callbacks: {
        onProviderAttempt: makeProviderHook(),
        onThinking: (chunk) => emit({ type: 'thinking', text: chunk }),
        onContent: (chunk) => {
          reply += chunk;
          emit({ type: 'thinking', text: chunk });
          emit({ type: 'message_delta', text: chunk });
        },
      },
    });

    if (signal?.aborted) return null;

    if (reply.trim()) {
      emitStep('write', 'Answer complete', 'done');
    } else {
      emitStep('write', 'Answered locally', 'done', 'No response received in time');
    }

    const finalReply =
      reply.trim() ||
      `Your deck "${cleanDeck.title}" has ${cleanDeck.slides.length} slides (currently on Slide ${idx + 1}: "${cleanDeck.slides[idx]?.title || 'Untitled'}"). Check your API key in Settings if you expected a cloud AI reply, or ask me to edit slides directly.`;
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
  const wantsAddSlides = detectAddSlidesIntent(params.instruction);

  if (textRange && effectiveScope !== 'range' && !wantsAddSlides) {
    rangeStart = Math.max(1, Math.min(cleanDeck.slides.length, parseInt(textRange[1], 10)));
    rangeEnd = Math.max(rangeStart, Math.min(cleanDeck.slides.length, parseInt(textRange[2], 10)));
    effectiveScope = 'range';
  } else if (wantsAddSlides) {
    // Always honor "another slide / one more slide / add a new slide" even when UI scope is 'single'.
    effectiveScope = 'all';
  } else if (
    effectiveScope === 'single' &&
    /\b(split\s+(this|the)?\s*slide|delete\s+(this|the|current)?\s*slide|remove\s+(this|the|current)?\s*slide|duplicate\s+(this|the|current)?\s*slide|clone\s+(this|the|current)?\s*slide|move\s+(this|the|current)?\s*slide|reorder\s+slides?|merge\s+slides?|entire\s+deck|whole\s+deck|all\s+slides)\b/i.test(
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
  const isAddSlides = wantsAddSlides;
  const requestedAddCount = parseRequestedSlideCount(params.instruction);

  const mode: 'single' | 'add' | 'range' | 'all' = isAddSlides
    ? 'add'
    : effectiveScope === 'single'
      ? 'single'
      : effectiveScope === 'range'
        ? 'range'
        : 'all';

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

  const scopeSummary =
    mode === 'add'
      ? `Adding ${requestedAddCount} new slide${requestedAddCount === 1 ? '' : 's'} after Slide ${insertAt}`
      : mode === 'single'
        ? `Editing Slide ${idx + 1}: "${cleanDeck.slides[idx]?.title || 'Untitled'}"`
        : mode === 'range'
          ? `Editing Slides ${rangeStart ?? idx + 1}–${rangeEnd ?? idx + 1}`
          : `Updating ${cleanDeck.slides.length} slides across "${cleanDeck.title}"`;

  emitStep('inspect', 'Analyzed slide context', 'done', scopeSummary);
  emit({ type: 'thinking', text: `Scope: ${scopeSummary}.\n` });
  emit({
    type: 'status',
    label:
      mode === 'add'
        ? `Writing ${requestedAddCount} slide${requestedAddCount === 1 ? '' : 's'}…`
        : mode === 'single'
          ? `Editing Slide ${idx + 1}…`
          : 'Updating deck…',
  });

  // 4. Build compact, high-signal user prompt
  const outline = cleanDeck.slides.map((s, i) => summarizeSlideForContext(s, i)).join('\n');
  let userPrompt = '';
  let maxTokens = 8000;

  if (mode === 'single') {
    const target = cleanDeck.slides[idx];
    const compactTarget = {
      ...target,
      ooxmlScene: undefined,
      ooxmlTextSummary: target.ooxmlScene ? summarizeSlideForContext(target, idx) : undefined,
      image: target.image ? { alt: target.image.alt, position: target.image.position } : undefined,
      overlays: target.overlays?.map((o) => ({ ...o, imageUrl: o.imageUrl ? '[attached]' : undefined })),
    };
    const hasDeicticRef = /\b(it|that|this|them|those)\b/i.test(params.instruction);
    const activeDiagram = target.overlays?.find((o) => Boolean(o.mermaid));
    const followUpHint =
      hasDeicticRef && (activeDiagram || (target.overlays?.length ?? 0) > 0)
        ? `Follow-up Reference Context: Active slide is #${idx + 1} ("${target.title}")${activeDiagram ? `, contains Mermaid diagram id="${activeDiagram.id}"` : ''}${target.overlays?.length ? `, ${target.overlays.length} overlay layer(s)` : ''}.`
        : '';
    userPrompt = [
      languageDirective,
      `Deck Title: ${cleanDeck.title}`,
      `Outline:\n${outline}`,
      followUpHint,
      `Target Slide (#${idx + 1}):\n${JSON.stringify(compactTarget)}`,
      researchBlock,
      `Request: ${params.instruction}`,
      languageDirective,
    ]
      .filter(Boolean)
      .join('\n\n');
    maxTokens = 8000;
  } else if (mode === 'add') {
    const active = cleanDeck.slides[idx];
    userPrompt = [
      languageDirective,
      `Deck Title: ${cleanDeck.title}`,
      cleanDeck.subtitle ? `Subtitle: ${cleanDeck.subtitle}` : '',
      `Active Slide (#${idx + 1}): ${summarizeSlideForContext(active, idx)}`,
      `Existing Outline (do NOT duplicate):\n${outline}`,
      researchBlock,
      `User Request: ${params.instruction}`,
      `Write exactly ${requestedAddCount} BRAND-NEW slide(s) inside "slides": [...] (do NOT return or replace the active slide).`,
      languageDirective,
    ]
      .filter(Boolean)
      .join('\n\n');
    maxTokens = Math.min(20_000, Math.max(4096, requestedAddCount * 1600));
  } else if (mode === 'range') {
    const sNum = Math.max(1, Math.min(cleanDeck.slides.length, Math.round(rangeStart ?? idx + 1)));
    const eNum = Math.max(sNum, Math.min(cleanDeck.slides.length, Math.round(rangeEnd ?? sNum)));
    const slice = cleanDeck.slides.slice(sNum - 1, eNum).map((s, o) => ({
      ...s,
      ooxmlScene: undefined,
      ooxmlTextSummary: s.ooxmlScene ? summarizeSlideForContext(s, sNum - 1 + o) : undefined,
      image: s.image ? { alt: s.image.alt, position: s.image.position } : undefined,
      overlays: undefined,
    }));
    userPrompt = [
      languageDirective,
      `Deck Title: ${cleanDeck.title}`,
      `Outline:\n${outline}`,
      `Slides ${sNum}–${eNum}:\n${JSON.stringify(slice)}`,
      researchBlock,
      `Request: ${params.instruction}`,
      languageDirective,
    ]
      .filter(Boolean)
      .join('\n\n');
    maxTokens = Math.min(20_000, Math.max(6000, slice.length * 1200));
  } else {
    const compactDeck = {
      title: cleanDeck.title,
      subtitle: cleanDeck.subtitle,
      templateId: cleanDeck.templateId,
      direction: cleanDeck.direction,
      language: cleanDeck.language,
      audience: cleanDeck.audience,
      slides: cleanDeck.slides.map((s, i) => ({
        id: s.id,
        layout: s.layout,
        title: s.title,
        subtitle: s.subtitle,
        bullets: s.bullets?.slice(0, 6),
        callout: s.callout,
        chart: s.chart,
        metrics: s.metrics,
        columns: s.columns,
        timeline: s.timeline,
        comparison: s.comparison,
        quote: s.quote,
        quiz: s.quiz,
        dialogue: s.dialogue,
        code: s.code,
        diagram: s.diagram,
        table: s.table,
        ooxmlTextSummary: s.ooxmlScene ? summarizeSlideForContext(s, i) : undefined,
      })),
    };
    const emptyList = cleanDeck.slides
      .map((s, i) => ({ s, num: i + 1 }))
      .filter(({ s }) => isSlideEmptyOrIncomplete(s))
      .map(({ s, num }) => `#${num} (${s.layout}: "${s.title || 'Untitled'}")`);
    const overflowList = cleanDeck.slides
      .map((s, i) => ({ num: i + 1, title: s.title || 'Untitled', ov: detectSlideTextOverflow(s) }))
      .filter(({ ov }) => ov.overflowing)
      .map(({ num, title, ov }) => `#${num} ("${title}": ${ov.reason})`);
    userPrompt = [
      `Deck: "${cleanDeck.title}" (${cleanDeck.slides.length} slides, active #${idx + 1})`,
      `Slide Outline:\n${outline}`,
      emptyList.length > 0
        ? `Empty / Incomplete Slides Detected (${emptyList.length}): ${emptyList.join(', ')}`
        : 'All slides currently have content.',
      overflowList.length > 0
        ? `Slides with Hidden / Overflowing Text Risk (${overflowList.length}): ${overflowList.join(', ')}`
        : '',
      `Current Deck JSON:\n${JSON.stringify(compactDeck)}`,
      researchBlock,
      profile.language ? `Target Language: ${profile.language} (${profile.direction})` : '',
      `User Request: ${params.instruction}`,
      languageDirective,
      `IMPORTANT: Return ONLY changed/filled slides inside "updates": [{ "slideNumber": 1-based, "slide": { ... } }] so existing unchanged slides are preserved intact.`,
    ]
      .filter(Boolean)
      .join('\n\n');
    maxTokens = Math.min(20_000, Math.max(8192, (cleanDeck.slides.length + 2) * 1000));
  }

  // 5. Stream live from LLM & emit incremental previews
  let rawBuffer = '';
  let proseEmittedLen = 0;
  let seenMarker = false;
  let emittedSlideCount = 0;

  const llmRes = await invokeStreamingSlideLlm({
    systemPrompt: buildInlineSystemPrompt(mode, requestedAddCount, assets3d, lockedLanguage, mergedPreferences),
    history: params.history,
    userPrompt,
    maxTokens,
    preferredProvider: params.provider,
    preferredModel: params.model,
    jsonMode: true,
    signal,
    callbacks: {
      onProviderAttempt: makeProviderHook(),
      onThinking: (chunk) => emit({ type: 'thinking', text: chunk }),
      onContent: (chunk) => {
        rawBuffer += chunk;
        emit({ type: 'thinking', text: chunk });
        if (!seenMarker) {
          const markerPos = rawBuffer.indexOf(JSON_MARKER);
          const trimmedStart = rawBuffer.trimStart();
          const startsWithJson = trimmedStart.startsWith('{') || trimmedStart.startsWith('```');
          const braceFallback = markerPos === -1 && !startsWithJson ? rawBuffer.indexOf('\n{') : -1;
          const splitAt =
            markerPos !== -1 ? markerPos : braceFallback !== -1 ? braceFallback : startsWithJson ? 0 : -1;
          if (splitAt !== -1) {
            if (splitAt > 0) {
              const remainingProse = rawBuffer.slice(proseEmittedLen, splitAt);
              if (remainingProse) {
                emit({ type: 'message_delta', text: remainingProse });
                proseEmittedLen = splitAt;
              }
            }
            seenMarker = true;
            emitStep('write', 'Drafting slide structure', 'running', 'Generating structured layout');
            emit({ type: 'status', label: 'Building slide layout…' });
          } else {
            const safeEnd = Math.max(proseEmittedLen, rawBuffer.length - JSON_MARKER.length);
            if (safeEnd > proseEmittedLen) {
              const delta = rawBuffer.slice(proseEmittedLen, safeEnd);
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
          const completedUpdates = mode === 'all' ? extractCompletedArrayObjects(jsonPart, '"updates"') : [];
          if (completedUpdates.length > 0) {
            while (emittedSlideCount < completedUpdates.length) {
              const entry = completedUpdates[emittedSlideCount];
              const rawSlide =
                entry.slide && typeof entry.slide === 'object'
                  ? (entry.slide as Record<string, unknown>)
                  : entry;
              const slideNum = Math.round(Number(entry.slideNumber ?? entry.index ?? 0));
              const targetPosition =
                slideNum >= 1 && slideNum <= cleanDeck.slides.length ? slideNum - 1 : emittedSlideCount;
              const orig = cleanDeck.slides[targetPosition];
              const preview = sanitizeSlideItem(
                { ...rawSlide, id: orig?.id ?? makeSlideId(`stream-${emittedSlideCount}`) },
                targetPosition
              );
              emit({ type: 'preview_slide', slide: preview, index: targetPosition, action: 'replace' });
              emitStep('write', `Updated Slide ${targetPosition + 1}`, 'running', preview.title);
              emit({ type: 'status', label: `Updated Slide ${targetPosition + 1}…` });
              emittedSlideCount += 1;
            }
          } else {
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
                action: mode === 'add' ? 'insert' : 'replace',
                totalHint: mode === 'add' ? requestedAddCount : undefined,
              });
              emitStep(
                'write',
                mode === 'add'
                  ? `Drafted slide ${emittedSlideCount + 1} of ${requestedAddCount}`
                  : `Drafted slide ${emittedSlideCount + 1}`,
                'running',
                preview.title
              );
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
        }
      },
    },
  });

  if (signal?.aborted) return null;

  const fullText = llmRes?.text ?? '';
  const markerPos = fullText.indexOf(JSON_MARKER);
  const proseLead = (markerPos !== -1 ? fullText.slice(0, markerPos) : '').trim();
  const jsonSlice = markerPos !== -1 ? fullText.slice(markerPos + JSON_MARKER.length) : fullText;
  let parsed = jsonSlice ? extractJsonObject(jsonSlice) : null;

  if (!parsed && jsonSlice) {
    const recoveredUpdates = extractCompletedArrayObjects(jsonSlice, '"updates"');
    if (recoveredUpdates.length > 0) {
      parsed = { updates: recoveredUpdates, summary: `Updated ${recoveredUpdates.length} slide(s).` };
      console.warn(`[SlidesStream] Recovered ${recoveredUpdates.length} partial slide update(s) from truncated JSON.`);
    } else {
      const recoveredSlides = extractCompletedArrayObjects(jsonSlice, '"slides"');
      if (recoveredSlides.length > 0) {
        parsed = { slides: recoveredSlides, summary: `Created ${recoveredSlides.length} slide(s).` };
        console.warn(`[SlidesStream] Recovered ${recoveredSlides.length} partial slide(s) from truncated JSON.`);
      }
    }
  }

  if (parsed && mode === 'add' && !Array.isArray(parsed.slides) && parsed.slide && typeof parsed.slide === 'object') {
    parsed = { ...parsed, slides: [parsed.slide] };
  }

  // Fast 1-shot JSON repair retry when the cloud model returned text that failed to parse
  // or omitted the expected slide/updates/deck keys — avoids falling back to the local stub.
  const hasUsablePayload = Boolean(
    parsed &&
      ((mode === 'single' && parsed.slide && typeof parsed.slide === 'object') ||
        (mode === 'add' && Array.isArray(parsed.slides) && parsed.slides.length > 0) ||
        (mode === 'range' && Array.isArray(parsed.slides) && parsed.slides.length > 0) ||
        (Array.isArray(parsed.updates) && parsed.updates.length > 0) ||
        (parsed.deck && typeof parsed.deck === 'object') ||
        (parsed.slide && typeof parsed.slide === 'object'))
  );
  if (!hasUsablePayload && fullText.trim().length > 0 && !signal?.aborted) {
    emitStep('write', 'Refining slide structure', 'running', 'Converting output into strict slide JSON');
    emit({ type: 'status', label: 'Refining slide structure…' });
    emit({ type: 'thinking', text: '→ Repairing response into strict slide JSON…\n' });
    const repairShape =
      mode === 'single'
        ? '{ "summary": "...", "slide": { ... } }'
        : mode === 'add'
          ? `{ "summary": "...", "slides": [ /* EXACTLY ${requestedAddCount} brand-new slide objects */ ] }`
          : '{ "summary": "...", "updates": [{ "slideNumber": 1, "slide": { ... } }] }';
    const repairRes = await invokeStreamingSlideLlm({
      systemPrompt: `You are a strict JSON formatter. Convert the assistant's draft below into ONE valid JSON object matching ${repairShape}. Output ONLY raw JSON (no markdown fences, no commentary).${lockedLanguage ? ` Write ALL text strictly in ${lockedLanguage}.` : ''}`,
      userPrompt: `Original request: ${params.instruction}\n\nDraft to convert:\n${fullText.slice(0, 6000)}`,
      maxTokens: Math.min(12_000, maxTokens),
      preferredProvider: params.provider,
      preferredModel: params.model,
      jsonMode: true,
      signal,
      callbacks: {
        onProviderAttempt: () => {},
        onThinking: () => {},
        onContent: () => {},
      },
    });
    if (signal?.aborted) return null;
    if (repairRes?.text) {
      const repaired = extractJsonObject(repairRes.text);
      if (repaired) {
        parsed =
          mode === 'add' && !Array.isArray(repaired.slides) && repaired.slide && typeof repaired.slide === 'object'
            ? { ...repaired, slides: [repaired.slide] }
            : repaired;
      }
    }
  }

  return applySlideStreamResult({
    parsed,
    mode,
    cleanDeck,
    instruction: params.instruction,
    effectiveScope,
    idx,
    insertAt,
    requestedAddCount,
    rangeStart,
    rangeEnd,
    wantsImage,
    assets3d,
    profile,
    agentPreferences: mergedPreferences,
    proseLead,
    fullText,
    markerPos,
    now,
    engine: llmRes?.engine,
    provider: params.provider,
    model: params.model,
    emit,
    emitStep,
  });
}
