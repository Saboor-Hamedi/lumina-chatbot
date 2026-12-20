/**
 * Smart Streaming Inline Slide Agent
 * Gives the inline slide composer main-agent intelligence with real SSE streaming:
 * - Emits structured Antigravity-style step traces + live thinking tokens + prose replies
 * - Answers pure questions/coaching about the deck without destroying slides
 * - Connects directly to Lumina 3D Studio vault assets to bring 3D models & 3D texts onto slides
 * - Incrementally extracts & emits new/updated slides mid-stream so slides appear live & fast
 * - Instant deterministic fast-path for theme/delete/duplicate/3D insertion commands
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
import { listVaultVisualAssets, type VaultVisualAsset } from '../../services/vaultAssetsService.ts';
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
  create3DModelOverlay,
  extractCompletedArrayObjects,
  isPureQuestion,
  matchVault3DAsset,
  SLIDE_STREAM_JSON_MARKER as JSON_MARKER,
  summarizeSlideForContext,
  WANTS_3D_STUDIO_RE,
} from './slideStreamHelpers.ts';
import { invokeStreamingSlideLlm, type ProviderAttemptEvent } from './slideStreamLlm.ts';

export interface SlideAgentStep {
  id: string;
  label: string;
  detail?: string;
  status: 'running' | 'done' | 'error';
}

export type SlideStreamEvent =
  | { type: 'step'; step: SlideAgentStep }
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
  const wants3D = WANTS_3D_STUDIO_RE.test(params.instruction);
  const profile = extractPromptProfile(params.instruction);
  let idx = Math.max(0, Math.min(cleanDeck.slides.length - 1, params.activeSlideIndex));

  const emitStep = (id: string, label: string, status: SlideAgentStep['status'], detail?: string) => {
    emit({ type: 'step', step: { id, label, detail, status } });
  };

  const makeProviderHook = () => {
    let activeStepId = 'model';
    return (info: ProviderAttemptEvent) => {
      if (info.status === 'connecting') {
        emitStep(activeStepId, `Connecting to ${info.provider}`, 'running', info.model);
        emit({ type: 'thinking', text: `→ Connecting to ${info.provider} (${info.model})…\n` });
      } else if (info.status === 'fallback') {
        emitStep(activeStepId, `Switching ${info.provider} model`, 'running', info.detail || info.model);
        emit({ type: 'thinking', text: `→ ${info.detail || `Switched to ${info.model}`}\n` });
      } else if (info.status === 'streaming') {
        emitStep(activeStepId, `Connected to ${info.provider}`, 'done', info.model);
        emitStep('write', 'Writing response', 'running', `Streaming from ${info.model}`);
        emit({ type: 'thinking', text: `✓ Streaming live from ${info.provider}/${info.model}\n` });
      } else if (info.status === 'failed') {
        emitStep(activeStepId, `${info.provider} unavailable`, 'error', info.detail || info.model);
        emit({
          type: 'thinking',
          text: `× ${info.provider}/${info.model} failed (${info.detail || 'unavailable'}), trying next option…\n`,
        });
        activeStepId = `model-${info.provider}`;
      }
    };
  };

  // Scan 3D Studio assets if the user mentions 3D models/text/editor
  let assets3d: VaultVisualAsset[] = [];
  if (wants3D) {
    emitStep('vault3d', 'Scanning 3D Studio vault', 'running', 'Checking saved 3D models & 3D texts');
    try {
      assets3d = listVaultVisualAssets(40).filter((a) => a.kind === '3d');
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

  // 0. Direct fast-path: bring/insert/add a 3D Studio model or 3D text onto the active slide
  const isDirect3DInsert =
    wants3D &&
    /\b(add|insert|bring|place|put|import|use|drop|attach)\b/i.test(params.instruction) &&
    !/\b(create|generate|make)\s+(?:\d+\s+|new\s+)?slides?\b/i.test(params.instruction) &&
    !/\b(rewrite|translate|all\s+slides|entire\s+deck)\b/i.test(params.instruction);

  if (isDirect3DInsert) {
    const explicitSlide = params.instruction.match(/\bslide\s+#?(\d{1,2})\b/i);
    if (explicitSlide) {
      idx = Math.max(0, Math.min(cleanDeck.slides.length - 1, parseInt(explicitSlide[1], 10) - 1));
    }

    if (assets3d.length === 0) {
      const msg =
        'No saved 3D Studio scenes were found in your workspace yet. Open **3D Studio** in the sidebar, save your 3D model or 3D text scene, and then ask me to bring it onto any slide (or click **Insert → 3D Model**).';
      emit({ type: 'message_delta', text: msg });
      emit({
        type: 'done',
        deck: cleanDeck,
        summary: 'No saved 3D Studio scenes found yet.',
        reply: msg,
        modified: false,
        engine: 'vault-3d',
      });
      return null;
    }

    const matched = matchVault3DAsset(params.instruction, assets3d)!;
    emitStep('place3d', `Placing "${matched.name}" on Slide ${idx + 1}`, 'running', matched.objectsSummary);
    const targetSlide = cleanDeck.slides[idx];
    const overlay = create3DModelOverlay(matched, targetSlide.overlays);
    const updatedSlide: SlideItem = {
      ...targetSlide,
      overlays: [...(targetSlide.overlays ?? []), overlay],
    };
    const nextDeck: SlideDeckDocument = {
      ...cleanDeck,
      slides: cleanDeck.slides.map((s, i) => (i === idx ? updatedSlide : s)),
      updatedAt: now,
    };
    emitStep('place3d', `Placed "${matched.name}" on Slide ${idx + 1}`, 'done', 'Draggable & resizable 3D layer');
    const reply = `Added **${matched.name}** from 3D Studio onto Slide ${idx + 1}${matched.objectsSummary ? ` (${matched.objectsSummary})` : ''}. Drag or resize it anywhere on the canvas.`;
    emit({ type: 'message_delta', text: reply });
    emit({
      type: 'done',
      deck: nextDeck,
      summary: `Placed 3D model "${matched.name}" on Slide ${idx + 1}`,
      reply,
      modified: true,
      focusIndex: idx,
      engine: 'vault-3d',
    });
    return nextDeck;
  }

  // 1. Instant local fast-path for pure theme switches or instant structural commands
  const wantsThemeOnly =
    SLIDE_THEME_RE.test(params.instruction) &&
    SLIDE_THEME_VERB_RE.test(params.instruction) &&
    !wantsImage &&
    !wants3D &&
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
    emitStep('local', 'Applying instant slide update', 'running');
    emit({ type: 'thinking', text: 'Detected instant structural/theme command — applying locally without LLM latency.\n' });
    const localRes = await applyDeterministicLocalUpdate(
      cleanDeck,
      params.instruction,
      'all',
      idx,
      params.provider,
      params.model
    );
    emitStep('local', 'Applied update', 'done', localRes.summary);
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
  if (isPureQuestion(params.instruction)) {
    emitStep('inspect', `Reading "${cleanDeck.title}"`, 'done', `${cleanDeck.slides.length} slides · viewing Slide ${idx + 1}`);
    emit({
      type: 'thinking',
      text: `Reading deck "${cleanDeck.title}" (${cleanDeck.slides.length} slides, focused on Slide #${idx + 1}) to answer your question.\n`,
    });
    emit({ type: 'status', label: 'Answering…' });

    const outline = cleanDeck.slides.map((s, i) => summarizeSlideForContext(s, i)).join('\n');
    const qaPrompt = [
      `Deck Title: ${cleanDeck.title} (${cleanDeck.slides.length} slides, currently viewing Slide #${idx + 1})`,
      `Slide Outline:\n${outline}`,
      `User Question: ${params.instruction}`,
    ].join('\n\n');

    let reply = '';
    const qaRes = await invokeStreamingSlideLlm({
      systemPrompt: buildInlineSystemPrompt('qa', undefined, assets3d),
      history: params.history,
      userPrompt: qaPrompt,
      maxTokens: 900,
      preferredProvider: params.provider,
      preferredModel: params.model,
      signal,
      callbacks: {
        onProviderAttempt: makeProviderHook(),
        onThinking: (chunk) => emit({ type: 'thinking', text: chunk }),
        onContent: (chunk) => {
          reply += chunk;
          emit({ type: 'message_delta', text: chunk });
        },
      },
    });

    if (signal?.aborted) return null;

    if (reply.trim()) {
      emitStep('write', 'Answer complete', 'done', qaRes?.engine);
    } else {
      emitStep('write', 'Answered locally', 'done', 'No cloud model responded in time');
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
      overlays: target.overlays?.map((o) => ({ ...o, imageUrl: o.imageUrl ? '[attached]' : undefined })),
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
      overlays: undefined,
    }));
    userPrompt = [
      `Deck Title: ${cleanDeck.title}`,
      `Outline:\n${outline}`,
      `Slides ${sNum}–${eNum}:\n${JSON.stringify(slice)}`,
      `Request: ${params.instruction}`,
    ].join('\n\n');
    maxTokens = Math.min(4600, Math.max(1800, slice.length * 420));
  } else {
    // Keep full-deck payload compact even on 20+ slide imported decks so LLM responds fast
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
        bullets: s.bullets?.slice(0, 5),
        callout: s.callout,
        ooxmlTextSummary: s.ooxmlScene ? summarizeSlideForContext(s, i) : undefined,
      })),
    };
    userPrompt = [
      `Current Deck (${cleanDeck.slides.length} slides, active #${idx + 1}):\n${JSON.stringify(compactDeck)}`,
      profile.language ? `Target Language: ${profile.language} (${profile.direction})` : '',
      `Request: ${params.instruction}`,
    ]
      .filter(Boolean)
      .join('\n\n');
    maxTokens = Math.min(6400, Math.max(2600, (cleanDeck.slides.length + 2) * 320));
  }

  let rawBuffer = '';
  let proseEmittedLen = 0;
  let seenMarker = false;
  let emittedSlideCount = 0;

  const llmRes = await invokeStreamingSlideLlm({
    systemPrompt: buildInlineSystemPrompt(mode, requestedAddCount, assets3d),
    history: params.history,
    userPrompt,
    maxTokens,
    preferredProvider: params.provider,
    preferredModel: params.model,
    signal,
    callbacks: {
      onProviderAttempt: makeProviderHook(),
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
      },
    },
  });

  if (signal?.aborted) return null;

  const fullText = llmRes?.text ?? '';
  const markerPos = fullText.indexOf(JSON_MARKER);
  const proseLead = (markerPos !== -1 ? fullText.slice(0, markerPos) : '').trim();
  const jsonSlice = markerPos !== -1 ? fullText.slice(markerPos + JSON_MARKER.length) : fullText;
  const parsed = jsonSlice ? extractJsonObject(jsonSlice) : null;

  const attach3DIfRequested = (slide: SlideItem, rawSlide: Record<string, unknown>): SlideItem => {
    const requested3dId = typeof rawSlide.vault3dAssetId === 'string' ? rawSlide.vault3dAssetId.trim() : '';
    if (!requested3dId || assets3d.length === 0) return slide;
    const found = assets3d.find((a) => a.id === requested3dId || a.name.toLowerCase() === requested3dId.toLowerCase());
    if (!found) return slide;
    return {
      ...slide,
      overlays: [...(slide.overlays ?? []), create3DModelOverlay(found, slide.overlays)],
    };
  };

  // Apply parsed JSON cleanly per mode
  if (parsed && mode === 'single' && parsed.slide && typeof parsed.slide === 'object') {
    const targetSlide = cleanDeck.slides[idx];
    const rawSlide = parsed.slide as Record<string, unknown>;
    let updatedSlide = normalizeDialogueFromEdit(
      sanitizeSlideItem({ ...rawSlide, id: targetSlide.id, templateId: targetSlide.templateId }, idx),
      params.instruction
    );

    // Preserve existing overlays unless explicitly replaced
    if (!updatedSlide.overlays && targetSlide.overlays) {
      updatedSlide.overlays = targetSlide.overlays;
    }
    updatedSlide = attach3DIfRequested(updatedSlide, rawSlide);

    if (/\b(remove|delete|clear)\s+(the\s+)?(image|photo|visual|picture)\b/i.test(params.instruction)) {
      updatedSlide.image = undefined;
    } else if (
      (typeof rawSlide.imagePrompt === 'string' && rawSlide.imagePrompt.trim()) ||
      (wantsImage && updatedSlide.layout !== 'diagram')
    ) {
      emitStep('media', 'Generating slide visual', 'running');
      emit({ type: 'status', label: 'Creating slide visual…' });
      const basePrompt =
        (typeof rawSlide.imagePrompt === 'string' && rawSlide.imagePrompt.trim()) ||
        `${updatedSlide.title} — ${params.instruction}`;
      const gen = await generateSlideImageWithAgent({
        prompt: basePrompt,
        templateId: updatedSlide.templateId ?? cleanDeck.templateId,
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
      emitStep('media', 'Visual ready', 'done');
    } else if (!updatedSlide.image && targetSlide.image) {
      updatedSlide.image = targetSlide.image;
    }

    const nextDeck: SlideDeckDocument = {
      ...cleanDeck,
      slides: cleanDeck.slides.map((s, i) => (i === idx ? updatedSlide : s)),
      updatedAt: now,
    };
    emitStep('write', `Updated Slide ${idx + 1}`, 'done', updatedSlide.title);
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
      attach3DIfRequested(
        sanitizeSlideItem(
          { ...raw, id: makeSlideId(), section: raw.section ?? activeSlide.section },
          insertAt + offset
        ),
        raw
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
    emitStep('write', `Added ${sanitizedNew.length} new slide${sanitizedNew.length === 1 ? '' : 's'}`, 'done');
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
        { ...raw, id: orig?.id ?? makeSlideId(`r${offset}`), templateId: orig?.templateId },
        sIdx + offset
      );
      if (!nextSlide.image && orig?.image) nextSlide.image = orig.image;
      if (!nextSlide.overlays && orig?.overlays) nextSlide.overlays = orig.overlays;
      return attach3DIfRequested(nextSlide, raw);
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
    emitStep('write', `Updated Slides ${sNum}–${eNum}`, 'done');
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
        const prev = cleanDeck.slides.find((p) => p.id === s.id) ?? cleanDeck.slides[i];
        return {
          ...s,
          image: s.image?.url ? s.image : prev?.image,
          overlays: s.overlays ?? prev?.overlays,
          templateId: s.templateId ?? prev?.templateId,
        };
      }),
    };
    const hydrated = await hydrateDeckSlideImages(
      mergedImages,
      rawSlides,
      params.provider,
      params.model
    );
    emitStep('write', `Updated ${hydrated.slides.length} slides`, 'done');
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
  emitStep('fallback', 'Applying local slide assistant', 'running', 'Cloud model unavailable — applying deterministic update');
  emit({ type: 'thinking', text: 'Cloud LLM unavailable or returned non-JSON — applying smart local fallback.\n' });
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
  emitStep('fallback', 'Applied local update', 'done', fallback.summary);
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
