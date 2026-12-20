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
  applyNative3DModeToSlides,
  applyProcedural3DOverlayCommand,
  buildInlineSystemPrompt,
  create3DModelOverlay,
  detectSlideTextOverflow,
  extractCompletedArrayObjects,
  isExplicitVault3DImport,
  isProcedural3DRequest,
  isPureQuestion,
  isSlideEmptyOrIncomplete,
  matchVault3DAsset,
  SLIDE_STREAM_JSON_MARKER as JSON_MARKER,
  summarizeSlideForContext,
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
  | { type: 'preview_slide'; slide: SlideItem; index: number; action?: 'insert' | 'replace'; totalHint?: number }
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
  const wantsVault3D = isExplicitVault3DImport(params.instruction);
  const wantsProcedural3D = isProcedural3DRequest(params.instruction);
  const profile = extractPromptProfile(params.instruction);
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
        emit({
          type: 'thinking',
          text: '× Connection interrupted, trying backup path…\n',
        });
        activeStepId = `model-retry`;
      }
    };
  };

  // Scan 3D Studio vault ONLY when user explicitly asks to import/bring a saved scene
  let assets3d: VaultVisualAsset[] = [];
  if (wantsVault3D) {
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

  // 0a-deck. Native 3D Slide Mode conversion (for 1 slide OR all slides — zero overlapping text,
  //          true 3D titles + elevated 3D cards + corner 3D accents visible on canvas AND thumbnails!)
  const isNative3DConvertCmd =
    !wantsVault3D &&
    /\b3d\b/i.test(params.instruction) &&
    !/\b(word|label|footer|caption|citation|title\s+text)\b/i.test(params.instruction) &&
    /\b(make|turn|convert|switch|set|create|style|apply)\b/i.test(params.instruction) &&
    /\b(all\s+slides?|every\s+slide|whole\s+deck|entire\s+deck|deck|this\s+slide|current\s+slide|slides?\s+3d|3d\s+slides?|into\s+3d|to\s+3d|in\s+3d|off\s+3d|disable\s+3d|remove\s+3d\s+mode)\b/i.test(
      params.instruction
    ) &&
    !/\b(create|add|insert)\s+(?:\d+\s+|a\s+new\s+|new\s+)?(?:3d\s+)?slides?\s+(?:about|on|for)\b/i.test(
      params.instruction
    );

  if (isNative3DConvertCmd) {
    const disable3D = /\b(off|disable|remove|flat|2d)\b/i.test(params.instruction);
    const titleOnly =
      /\b(only\s+(?:the\s+)?titles?|titles?\s+(?:only|should\s+be|in)\s+3d|normal\s+(?:text|body|content))\b/i.test(
        params.instruction
      );
    const footerOnly = /\bfooters?\b/i.test(params.instruction) && !/\btitles?\b/i.test(params.instruction);
    const wantsShapes =
      /\b(shapes?|cubes?|spheres?|logos?|accents?|objects?|stuff)\b/i.test(params.instruction) ||
      (!titleOnly && !footerOnly);
    const mode3d: 'full' | 'title-only' | 'footer-only' | 'off' = disable3D
      ? 'off'
      : titleOnly
        ? 'title-only'
        : footerOnly
          ? 'footer-only'
          : 'full';
    const applyAll =
      params.scope === 'all' ||
      /\b(all|every|whole|entire|deck|slides)\b/i.test(params.instruction);
    const targets = applyAll
      ? cleanDeck.slides.map((_, i) => i)
      : [idx];
    const nextSlides = applyNative3DModeToSlides(cleanDeck.slides, targets, mode3d, wantsShapes);
    const nextDeck: SlideDeckDocument = {
      ...cleanDeck,
      slides: nextSlides,
      updatedAt: now,
    };
    const scopeLabel = applyAll ? `all ${nextSlides.length} slides` : `Slide ${idx + 1}`;
    const summary =
      mode3d === 'off'
        ? `Switched ${scopeLabel} back to flat 2D.`
        : mode3d === 'title-only'
          ? `Styled ${scopeLabel} with 3D titles${wantsShapes ? ' & 3D accents' : ''} while keeping body text clean and normal.`
          : mode3d === 'footer-only'
            ? `Styled the footer in 3D on ${scopeLabel}.`
            : `Converted ${scopeLabel} to native 3D mode (3D titles, depth stage & corner 3D accents).`;
    emitStep('proc3d', disable3D ? 'Disabled 3D mode' : 'Applied 3D styling', 'done', summary);
    emit({ type: 'message_delta', text: summary });
    emit({
      type: 'done',
      deck: nextDeck,
      summary,
      reply: summary,
      modified: true,
      focusIndex: idx,
      engine: 'native-3d',
    });
    return nextDeck;
  }

  // 0a. Procedural 3D fast-path: create, write, draw, update, recolor, rotate, or delete
  //     3D title, 3D text, 3D shape, or 3D logo directly on the slide (never hijacks footer/meta edits!).
  const isPureProcedural3D =
    wantsProcedural3D &&
    !/\b(footer|citation|metadata|lumina\s*workspace)\b/i.test(params.instruction) &&
    !/\b(create|generate|make|build|add)\s+(?:\d+\s+|new\s+)?slides?\b/i.test(params.instruction) &&
    !/\b(rewrite|translate|all\s+slides|entire\s+deck|whole\s+deck)\b/i.test(params.instruction);

  if (isPureProcedural3D) {
    const explicitSlide = params.instruction.match(/\bslide\s+#?(\d{1,2})\b/i);
    if (explicitSlide) {
      idx = Math.max(0, Math.min(cleanDeck.slides.length - 1, parseInt(explicitSlide[1], 10) - 1));
    }
    emitStep('proc3d', 'Crafting 3D element', 'running', `Slide ${idx + 1}`);
    emit({
      type: 'thinking',
      text: `Generating editable procedural 3D element directly on Slide ${idx + 1} (without pulling unrelated vault scenes).\n`,
    });
    const res3d = applyProcedural3DOverlayCommand(cleanDeck.slides[idx], params.instruction);
    const nextDeck: SlideDeckDocument = res3d.modified
      ? {
          ...cleanDeck,
          slides: cleanDeck.slides.map((s, i) => (i === idx ? res3d.slide : s)),
          updatedAt: now,
        }
      : cleanDeck;
    emitStep('proc3d', res3d.modified ? '3D element ready' : 'No 3D change made', 'done', res3d.summary);
    emit({ type: 'message_delta', text: res3d.summary });
    emit({
      type: 'done',
      deck: nextDeck,
      summary: res3d.summary,
      reply: res3d.summary,
      modified: res3d.modified,
      focusIndex: idx,
      engine: 'procedural-3d',
    });
    return res3d.modified ? nextDeck : null;
  }

  // 0b. Explicit vault import path: bring/import a saved 3D Studio scene onto the active slide
  const isDirect3DInsert =
    wantsVault3D &&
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

  // 0c. Direct chrome/label/shape fast-path: delete/hide "Lumina Workspace" or footer,
  //     or add/remove/move/resize labels and shapes directly from the inline agent.
  const isHideMetaCmd =
    /\b(delete|remove|hide|clear)\b/i.test(params.instruction) &&
    /\b(lumina\s*workspace|author|date\s*label|meta\s*line|metadata)\b/i.test(params.instruction);
  const isHideFooterCmd =
    /\b(delete|remove|hide|clear)\b/i.test(params.instruction) &&
    /\b(footer|bottom\s*text|citation\s*line)\b/i.test(params.instruction);
  const isHideMotifCmd =
    /\b(delete|remove|hide|clear)\b/i.test(params.instruction) &&
    /\b(background\s*(?:badge|shape|band|motif|decoration|pattern|bar)|motif|behind\s+(?:the\s+)?(?:conversation|dialogue|text|content|slide)|template\s+(?:shape|badge|band|motif))\b/i.test(
      params.instruction
    );
  const isOverlayDeleteCmd =
    /\b(delete|remove|clear)\b/i.test(params.instruction) &&
    /\b(labels?|badges?|kicker|callout|text\s*box(?:es)?|shapes?|overlays?)\b/i.test(params.instruction) &&
    !/\ball\s+slides\b/i.test(params.instruction);

  if (isHideMetaCmd || isHideFooterCmd || isHideMotifCmd || isOverlayDeleteCmd) {
    const targetSlide = cleanDeck.slides[idx];
    let updatedSlide: SlideItem = { ...targetSlide };
    const actions: string[] = [];

    if (isHideMetaCmd) {
      updatedSlide = { ...updatedSlide, hideMeta: true };
      actions.push('Removed author/date line ("Lumina Workspace")');
    }
    if (isHideFooterCmd) {
      const wordMatch = params.instruction.match(
        /\b(?:remove|delete|strip|clear)\s+(?:the\s+)?(?:word|text|label)?\s*["“”'‘’]?([A-Za-z0-9][A-Za-z0-9\s_-]{0,28}?)["“”'‘’]?\s+from\s+(?:the\s+)?(?:slide\s+)?footer\b/i
      );
      const wordToStrip = wordMatch?.[1]?.trim();
      const applyAllSlides =
        params.scope === 'all' || /\b(all\s+slides?|every\s+slide|whole\s+deck|entire\s+deck)\b/i.test(params.instruction);

      if (wordToStrip) {
        const stripRe = new RegExp(`\\b${wordToStrip.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'gi');
        const cleanFooterText = (s: string) =>
          s.replace(stripRe, '').replace(/\s{2,}/g, ' ').replace(/^[\s·—–-]+|[\s·—–-]+$/g, '').trim();
        const currentFooter =
          updatedSlide.citation || cleanDeck.brand?.footerText || cleanDeck.brand?.companyName || cleanDeck.title;
        const cleaned = cleanFooterText(currentFooter);
        const nextSlides = cleanDeck.slides.map((s, i) => {
          if (!applyAllSlides && i !== idx) return s;
          const base = s.citation || cleanDeck.brand?.footerText || cleanDeck.brand?.companyName || cleanDeck.title;
          const nextTxt = cleanFooterText(base);
          return nextTxt ? { ...s, citation: nextTxt, hideFooter: false } : { ...s, citation: undefined, hideFooter: true };
        });
        const nextDeck: SlideDeckDocument = {
          ...cleanDeck,
          title: cleanFooterText(cleanDeck.title) || cleanDeck.title,
          brand: cleanDeck.brand
            ? {
                ...cleanDeck.brand,
                footerText: cleanDeck.brand.footerText ? cleanFooterText(cleanDeck.brand.footerText) : cleanDeck.brand.footerText,
              }
            : undefined,
          slides: nextSlides,
          updatedAt: now,
        };
        const summary = cleaned
          ? `Removed "${wordToStrip}" from the footer${applyAllSlides ? ' across all slides' : ` on Slide ${idx + 1}`}.`
          : `Removed "${wordToStrip}" and cleared the footer${applyAllSlides ? ' across all slides' : ` on Slide ${idx + 1}`}.`;
        emitStep('chrome', 'Updated slide footer', 'done', summary);
        emit({ type: 'message_delta', text: summary });
        emit({
          type: 'done',
          deck: nextDeck,
          summary,
          reply: summary,
          modified: true,
          focusIndex: idx,
          engine: 'local-layer',
        });
        return nextDeck;
      }

      if (applyAllSlides) {
        const nextDeck: SlideDeckDocument = {
          ...cleanDeck,
          slides: cleanDeck.slides.map((s) => ({ ...s, hideFooter: true })),
          updatedAt: now,
        };
        const summary = `Removed footer across all ${nextDeck.slides.length} slides.`;
        emitStep('chrome', 'Removed footers', 'done', summary);
        emit({ type: 'message_delta', text: summary });
        emit({
          type: 'done',
          deck: nextDeck,
          summary,
          reply: summary,
          modified: true,
          focusIndex: idx,
          engine: 'local-layer',
        });
        return nextDeck;
      }

      updatedSlide = { ...updatedSlide, hideFooter: true };
      actions.push('Removed footer line');
    }
    if (isHideMotifCmd && !updatedSlide.hideMotif) {
      updatedSlide = { ...updatedSlide, hideMotif: true };
      actions.push('Removed background template motif/badge');
    }
    if (isOverlayDeleteCmd) {
      const wantAll = /\b(all|every)\b/i.test(params.instruction);
      const wantShape = /\bshapes?\b/i.test(params.instruction);
      const wantLabel = /\b(labels?|badges?|kicker)\b/i.test(params.instruction);
      const wantCallout = /\bcallout\b/i.test(params.instruction);
      const wantText = /\btext\s*box(?:es)?\b/i.test(params.instruction);
      const want3dOverlay = /\b3d\b/i.test(params.instruction);
      const prev = updatedSlide.overlays ?? [];
      const next = prev.filter((o) => {
        if (wantAll) return false;
        if (want3dOverlay && (o.kind === '3d-text' || o.kind === '3d-shape' || o.kind === '3d-model')) return false;
        if (wantShape && (o.kind === 'shape' || o.kind === '3d-shape')) return false;
        if (wantLabel && (o.kind === 'label' || o.kind === 'badge' || o.kind === '3d-text')) return false;
        if (wantText && (o.kind === 'textbox' || o.kind === 'text')) return false;
        return true;
      });
      const removed = prev.length - next.length;
      if (removed > 0) {
        updatedSlide = { ...updatedSlide, overlays: next };
        actions.push(`Removed ${removed} layer(s)`);
      }
      if ((wantLabel || wantAll) && updatedSlide.kicker) {
        updatedSlide = { ...updatedSlide, kicker: undefined };
        actions.push('Removed top badge/kicker');
      }
      if ((wantCallout || wantAll) && updatedSlide.callout) {
        updatedSlide = { ...updatedSlide, callout: undefined };
        actions.push('Removed callout box');
      }
      if (wantLabel && removed === 0 && !targetSlide.kicker && !updatedSlide.hideMotif) {
        updatedSlide = { ...updatedSlide, hideMotif: true };
        actions.push('Removed background template accent');
      }
    }

    // Only short-circuit when we actually found and removed something; otherwise let the smart LLM handle it!
    if (actions.length > 0) {
      const summary = `${actions.join(' · ')} on Slide ${idx + 1}.`;
      const nextDeck: SlideDeckDocument = {
        ...cleanDeck,
        slides: cleanDeck.slides.map((s, i) => (i === idx ? updatedSlide : s)),
        updatedAt: now,
      };
      emitStep('chrome', 'Updated slide layers', 'done', summary);
      emit({ type: 'message_delta', text: summary });
      emit({
        type: 'done',
        deck: nextDeck,
        summary,
        reply: summary,
        modified: true,
        focusIndex: idx,
        engine: 'local-layer',
      });
      return nextDeck;
    }
  }

  // 1. Instant local fast-path for pure theme switches or instant structural commands
  const wantsThemeOnly =
    SLIDE_THEME_RE.test(params.instruction) &&
    SLIDE_THEME_VERB_RE.test(params.instruction) &&
    !wantsImage &&
    !wantsVault3D &&
    !wantsProcedural3D &&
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
    userPrompt = [
      `Deck Title: ${cleanDeck.title}`,
      cleanDeck.language ? `Language: ${cleanDeck.language}` : '',
      `Outline:\n${outline}`,
      `Target Slide (#${idx + 1}):\n${JSON.stringify(compactTarget)}`,
      `Request: ${params.instruction}`,
    ]
      .filter(Boolean)
      .join('\n\n');
    maxTokens = 8000;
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
      `Deck Title: ${cleanDeck.title}`,
      `Outline:\n${outline}`,
      `Slides ${sNum}–${eNum}:\n${JSON.stringify(slice)}`,
      `Request: ${params.instruction}`,
    ].join('\n\n');
    maxTokens = Math.min(20_000, Math.max(6000, slice.length * 1200));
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
      profile.language ? `Target Language: ${profile.language} (${profile.direction})` : '',
      `User Request: ${params.instruction}`,
      `IMPORTANT: Return ONLY changed/filled slides inside "updates": [{ "slideNumber": 1-based, "slide": { ... } }] so existing unchanged slides are preserved intact.`,
    ]
      .filter(Boolean)
      .join('\n\n');
    maxTokens = Math.min(20_000, Math.max(8192, (cleanDeck.slides.length + 2) * 1000));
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
    jsonMode: true,
    signal,
    callbacks: {
      onProviderAttempt: makeProviderHook(),
      onThinking: (chunk) => emit({ type: 'thinking', text: chunk }),
      onContent: (chunk) => {
        rawBuffer += chunk;
        // Stream every single character live into the thinking panel so it never looks frozen.
        emit({ type: 'thinking', text: chunk });
        if (!seenMarker) {
          const markerPos = rawBuffer.indexOf(JSON_MARKER);
          const trimmedStart = rawBuffer.trimStart();
          const startsWithJson = trimmedStart.startsWith('{') || trimmedStart.startsWith('```');
          const braceFallback = markerPos === -1 && !startsWithJson ? rawBuffer.indexOf('\n{') : -1;
          const splitAt = markerPos !== -1 ? markerPos : braceFallback !== -1 ? braceFallback : startsWithJson ? 0 : -1;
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
                slideNum >= 1 && slideNum <= cleanDeck.slides.length
                  ? slideNum - 1
                  : emittedSlideCount;
              const orig = cleanDeck.slides[targetPosition];
              const preview = sanitizeSlideItem(
                { ...rawSlide, id: orig?.id ?? makeSlideId(`stream-${emittedSlideCount}`) },
                targetPosition
              );
              emit({
                type: 'preview_slide',
                slide: preview,
                index: targetPosition,
                action: 'replace',
              });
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

  // Recover complete slide objects or patch updates if output truncated before final closing '}'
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

  // Handle LLM wrapping a single new slide in `{ "slide": { ... } }` during add mode
  if (parsed && mode === 'add' && !Array.isArray(parsed.slides) && parsed.slide && typeof parsed.slide === 'object') {
    parsed = { ...parsed, slides: [parsed.slide] };
  }

  const attach3DIfRequested = (slide: SlideItem, rawSlide: Record<string, unknown>): SlideItem => {
    let nextOverlays = [...(slide.overlays ?? [])];

    // Attach procedural 3D text/shapes/logos emitted by the LLM
    if (Array.isArray(rawSlide.overlays3d)) {
      const sanitized3d = sanitizeSlideItem({ ...slide, overlays: rawSlide.overlays3d }, idx).overlays ?? [];
      for (const ov of sanitized3d) {
        if (ov.kind === '3d-text' || ov.kind === '3d-shape') {
          nextOverlays.push({ ...ov, id: makeSlideId(ov.kind === '3d-text' ? '3dt' : '3ds') });
        }
      }
    }

    // Attach explicit saved 3D Studio vault scene if requested
    const requested3dId = typeof rawSlide.vault3dAssetId === 'string' ? rawSlide.vault3dAssetId.trim() : '';
    if (requested3dId && assets3d.length > 0) {
      const found = assets3d.find((a) => a.id === requested3dId || a.name.toLowerCase() === requested3dId.toLowerCase());
      if (found) {
        nextOverlays.push(create3DModelOverlay(found, nextOverlays));
      }
    }

    return nextOverlays.length === (slide.overlays?.length ?? 0)
      ? slide
      : { ...slide, overlays: nextOverlays };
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

  // Apply targeted patch updates (`"updates": [{ slideNumber, slide }]`) without EVER deleting unchanged slides!
  if (parsed && Array.isArray(parsed.updates) && parsed.updates.length > 0) {
    const mergedSlides = [...cleanDeck.slides];
    let updatedCount = 0;
    let firstUpdatedIdx = idx;

    for (const entry of parsed.updates) {
      if (!entry || typeof entry !== 'object') continue;
      const rec = entry as Record<string, unknown>;
      const rawSlide =
        rec.slide && typeof rec.slide === 'object' ? (rec.slide as Record<string, unknown>) : rec;
      const slideNum = Math.round(Number(rec.slideNumber ?? 0));
      let targetIdx =
        slideNum >= 1 && slideNum <= mergedSlides.length ? slideNum - 1 : -1;
      if (targetIdx === -1 && typeof rawSlide.id === 'string') {
        targetIdx = mergedSlides.findIndex((s) => s.id === rawSlide.id);
      }
      if (targetIdx === -1 && typeof rawSlide.title === 'string') {
        const tLower = rawSlide.title.trim().toLowerCase();
        targetIdx = mergedSlides.findIndex((s) => s.title.trim().toLowerCase() === tLower);
      }
      if (targetIdx === -1) continue;

      const orig = mergedSlides[targetIdx];
      let nextSlide = sanitizeSlideItem(
        { ...rawSlide, id: orig.id, templateId: orig.templateId },
        targetIdx
      );
      nextSlide = attach3DIfRequested(
        {
          ...nextSlide,
          image: nextSlide.image?.url ? nextSlide.image : orig.image,
          overlays: nextSlide.overlays ?? orig.overlays,
          hideMeta: nextSlide.hideMeta ?? orig.hideMeta,
          hideFooter: nextSlide.hideFooter ?? orig.hideFooter,
          is3D: nextSlide.is3D ?? orig.is3D,
          title3D: nextSlide.title3D ?? orig.title3D,
          footer3D: nextSlide.footer3D ?? orig.footer3D,
        },
        rawSlide
      );
      mergedSlides[targetIdx] = nextSlide;
      if (updatedCount === 0) firstUpdatedIdx = targetIdx;
      updatedCount += 1;
    }

    if (updatedCount > 0) {
      const nextDeck: SlideDeckDocument = {
        ...cleanDeck,
        slides: mergedSlides,
        updatedAt: now,
      };
      emitStep('write', `Updated ${updatedCount} slide${updatedCount === 1 ? '' : 's'}`, 'done');
      const summary =
        (typeof parsed.summary === 'string' && parsed.summary.trim()) ||
        proseLead ||
        `Updated ${updatedCount} slide${updatedCount === 1 ? '' : 's'} while keeping the rest of your deck intact.`;
      if (!proseLead) emit({ type: 'message_delta', text: summary });
      emit({
        type: 'done',
        deck: nextDeck,
        summary,
        reply: proseLead || summary,
        modified: true,
        focusIndex: firstUpdatedIdx,
        engine: llmRes?.engine ?? 'ai',
      });
      return nextDeck;
    }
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
    const userAskedToDeleteOrShorten =
      /\b(delete|remove|drop|trim|shorten|cut|reduce|fewer|keep\s+only)\b/i.test(params.instruction);

    // SAFETY GUARD: If the LLM returned fewer slides than the current deck (e.g. only the filled
    // empty slides or truncated output) and the user did NOT ask to delete slides, merge them
    // into cleanDeck.slides instead of accidentally wiping out the rest of the deck!
    if (rawSlides.length < cleanDeck.slides.length && !userAskedToDeleteOrShorten) {
      const mergedSlides = [...cleanDeck.slides];
      let firstMatched = idx;
      let matchedAny = false;
      rawSlides.forEach((raw, rIdx) => {
        let targetIdx =
          typeof raw.id === 'string' ? mergedSlides.findIndex((s) => s.id === raw.id) : -1;
        if (targetIdx === -1 && typeof raw.title === 'string') {
          const tl = raw.title.trim().toLowerCase();
          targetIdx = mergedSlides.findIndex((s) => s.title.trim().toLowerCase() === tl);
        }
        if (targetIdx === -1) targetIdx = Math.min(mergedSlides.length - 1, rIdx);
        const prev = mergedSlides[targetIdx];
        const nextSlide = attach3DIfRequested(
          sanitizeSlideItem({ ...raw, id: prev.id, templateId: prev.templateId }, targetIdx),
          raw
        );
        mergedSlides[targetIdx] = {
          ...nextSlide,
          bullets: nextSlide.bullets?.length ? nextSlide.bullets : prev.bullets,
          chart: nextSlide.chart ?? prev.chart,
          metrics: nextSlide.metrics?.length ? nextSlide.metrics : prev.metrics,
          columns: nextSlide.columns ?? prev.columns,
          timeline: nextSlide.timeline?.length ? nextSlide.timeline : prev.timeline,
          comparison: nextSlide.comparison ?? prev.comparison,
          quote: nextSlide.quote ?? prev.quote,
          quiz: nextSlide.quiz ?? prev.quiz,
          dialogue: nextSlide.dialogue ?? prev.dialogue,
          code: nextSlide.code ?? prev.code,
          diagram: nextSlide.diagram ?? prev.diagram,
          table: nextSlide.table ?? prev.table,
          image: nextSlide.image?.url ? nextSlide.image : prev.image,
          overlays: nextSlide.overlays ?? prev.overlays,
          hideMeta: nextSlide.hideMeta ?? prev.hideMeta,
          hideFooter: nextSlide.hideFooter ?? prev.hideFooter,
        };
        if (!matchedAny) firstMatched = targetIdx;
        matchedAny = true;
      });
      const safeDeck: SlideDeckDocument = {
        ...cleanDeck,
        slides: mergedSlides,
        updatedAt: now,
      };
      emitStep('write', `Merged ${rawSlides.length} updated slide(s)`, 'done');
      const summary =
        (typeof parsed?.summary === 'string' && parsed.summary.trim()) ||
        proseLead ||
        `Updated ${rawSlides.length} slide(s) and preserved all ${mergedSlides.length} slides.`;
      if (!proseLead) emit({ type: 'message_delta', text: summary });
      emit({
        type: 'done',
        deck: safeDeck,
        summary,
        reply: proseLead || summary,
        modified: true,
        focusIndex: firstMatched,
        engine: llmRes?.engine ?? 'ai',
      });
      return safeDeck;
    }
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
          bullets: s.bullets?.length ? s.bullets : prev?.bullets,
          chart: s.chart ?? prev?.chart,
          metrics: s.metrics?.length ? s.metrics : prev?.metrics,
          columns: s.columns ?? prev?.columns,
          timeline: s.timeline?.length ? s.timeline : prev?.timeline,
          comparison: s.comparison ?? prev?.comparison,
          quote: s.quote ?? prev?.quote,
          quiz: s.quiz ?? prev?.quiz,
          dialogue: s.dialogue ?? prev?.dialogue,
          code: s.code ?? prev?.code,
          diagram: s.diagram ?? prev?.diagram,
          table: s.table ?? prev?.table,
          image: s.image?.url ? s.image : prev?.image,
          overlays: s.overlays ?? prev?.overlays,
          templateId: s.templateId ?? prev?.templateId,
          hideMeta: s.hideMeta ?? prev?.hideMeta,
          hideFooter: s.hideFooter ?? prev?.hideFooter,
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
  console.warn(
    `[SlidesStream] Falling back to local assistant (engine=${llmRes?.engine ?? 'none'}, textLen=${fullText.length}, hasMarker=${markerPos !== -1}, mode=${mode}).`
  );
  emitStep('fallback', 'Applying local slide assistant', 'running', 'Applying local fallback update');
  emit({ type: 'thinking', text: 'Cloud response could not be parsed as slide JSON — applying local fallback.\n' });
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
