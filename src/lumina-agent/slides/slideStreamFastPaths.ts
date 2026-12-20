/**
 * Slide Stream Deterministic Fast-Paths
 * Handles instant, zero-LLM-latency slide operations before invoking the streaming model:
 * - Native 3D slide mode conversion
 * - Procedural 3D text/shape overlay creation & editing
 * - Explicit saved 3D Studio vault scene insertion
 * - Slide chrome/footer/motif/overlay cleanup
 * - Pure theme switches and instant delete/duplicate commands
 *
 * Module guideline: Keep this file focused and strictly under 700 lines of code.
 */

import type { AIProviderId } from '../../types/lumina.ts';
import type { SlideAgentStep, SlideStreamEvent } from '../../lumina-slides/slideStreamTypes.ts';
import type {
  SlideAgentScope,
  SlideDeckDocument,
  SlideItem,
} from '../../lumina-slides/slideTypes.ts';
import type { VaultVisualAsset } from '../../services/vaultAssetsService.ts';
import {
  applyDeterministicLocalUpdate,
  SLIDE_CONCISE_RE,
  SLIDE_MORE_TEXT_RE,
  SLIDE_THEME_RE,
  SLIDE_THEME_VERB_RE,
} from './slideLocalEditor.ts';
import {
  applyNative3DModeToSlides,
  applyProcedural3DOverlayCommand,
  create3DModelOverlay,
  matchVault3DAsset,
} from './slideStreamHelpers.ts';

export interface SlideFastPathContext {
  cleanDeck: SlideDeckDocument;
  instruction: string;
  scope: SlideAgentScope;
  idx: number;
  now: string;
  wantsImage: boolean;
  wantsVault3D: boolean;
  wantsProcedural3D: boolean;
  assets3d: VaultVisualAsset[];
  provider?: AIProviderId;
  model?: string;
  emit: (evt: SlideStreamEvent) => void;
  emitStep: (id: string, label: string, status: SlideAgentStep['status'], detail?: string) => void;
}

export interface SlideFastPathResult {
  handled: boolean;
  deck: SlideDeckDocument | null;
}

export async function trySlideStreamFastPaths(
  ctx: SlideFastPathContext
): Promise<SlideFastPathResult> {
  const {
    cleanDeck,
    instruction,
    scope,
    now,
    wantsImage,
    wantsVault3D,
    wantsProcedural3D,
    assets3d,
    provider,
    model,
    emit,
    emitStep,
  } = ctx;
  let idx = ctx.idx;

  // 0a-deck. Native 3D Slide Mode conversion (1 slide or all slides)
  const isNative3DConvertCmd =
    !wantsVault3D &&
    /\b3d\b/i.test(instruction) &&
    !/\b(word|label|footer|caption|citation|title\s+text)\b/i.test(instruction) &&
    /\b(make|turn|convert|switch|set|create|style|apply)\b/i.test(instruction) &&
    /\b(all\s+slides?|every\s+slide|whole\s+deck|entire\s+deck|deck|this\s+slide|current\s+slide|slides?\s+3d|3d\s+slides?|into\s+3d|to\s+3d|in\s+3d|off\s+3d|disable\s+3d|remove\s+3d\s+mode)\b/i.test(
      instruction
    ) &&
    !/\b(create|add|insert)\s+(?:\d+\s+|a\s+new\s+|new\s+)?(?:3d\s+)?slides?\s+(?:about|on|for)\b/i.test(
      instruction
    );

  if (isNative3DConvertCmd) {
    const disable3D = /\b(off|disable|remove|flat|2d)\b/i.test(instruction);
    const titleOnly =
      /\b(only\s+(?:the\s+)?titles?|titles?\s+(?:only|should\s+be|in)\s+3d|normal\s+(?:text|body|content))\b/i.test(
        instruction
      );
    const footerOnly = /\bfooters?\b/i.test(instruction) && !/\btitles?\b/i.test(instruction);
    const wantsShapes =
      /\b(shapes?|cubes?|spheres?|logos?|accents?|objects?|stuff)\b/i.test(instruction) ||
      (!titleOnly && !footerOnly);
    const mode3d: 'full' | 'title-only' | 'footer-only' | 'off' = disable3D
      ? 'off'
      : titleOnly
        ? 'title-only'
        : footerOnly
          ? 'footer-only'
          : 'full';
    const applyAll =
      scope === 'all' || /\b(all|every|whole|entire|deck|slides)\b/i.test(instruction);
    const targets = applyAll ? cleanDeck.slides.map((_, i) => i) : [idx];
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
    return { handled: true, deck: nextDeck };
  }

  // 0a. Procedural 3D fast-path
  const isPureProcedural3D =
    wantsProcedural3D &&
    !/\b(footer|citation|metadata|lumina\s*workspace)\b/i.test(instruction) &&
    !/\b(create|generate|make|build|add)\s+(?:\d+\s+|new\s+)?slides?\b/i.test(instruction) &&
    !/\b(rewrite|translate|all\s+slides|entire\s+deck|whole\s+deck)\b/i.test(instruction);

  if (isPureProcedural3D) {
    const explicitSlide = instruction.match(/\bslide\s+#?(\d{1,2})\b/i);
    if (explicitSlide) {
      idx = Math.max(0, Math.min(cleanDeck.slides.length - 1, parseInt(explicitSlide[1], 10) - 1));
    }
    const res3d = applyProcedural3DOverlayCommand(cleanDeck.slides[idx], instruction);
    if (res3d.modified) {
      emitStep('proc3d', 'Updated slide 3D & labels', 'done', res3d.summary);
      const nextDeck: SlideDeckDocument = {
        ...cleanDeck,
        slides: cleanDeck.slides.map((s, i) => (i === idx ? res3d.slide : s)),
        updatedAt: now,
      };
      emit({ type: 'message_delta', text: res3d.summary });
      emit({
        type: 'done',
        deck: nextDeck,
        summary: res3d.summary,
        reply: res3d.summary,
        modified: true,
        focusIndex: idx,
        engine: 'procedural-3d',
      });
      return { handled: true, deck: nextDeck };
    }
  }

  // 0b. Explicit vault import path: bring/import a saved 3D Studio scene onto the active slide
  const isDirect3DInsert =
    wantsVault3D &&
    /\b(add|insert|bring|place|put|import|use|drop|attach)\b/i.test(instruction) &&
    !/\b(create|generate|make)\s+(?:\d+\s+|new\s+)?slides?\b/i.test(instruction) &&
    !/\b(rewrite|translate|all\s+slides|entire\s+deck)\b/i.test(instruction);

  if (isDirect3DInsert) {
    const explicitSlide = instruction.match(/\bslide\s+#?(\d{1,2})\b/i);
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
      return { handled: true, deck: null };
    }

    const matched = matchVault3DAsset(instruction, assets3d)!;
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
    return { handled: true, deck: nextDeck };
  }

  // 0c. Direct chrome/label/shape fast-path
  const isHideMetaCmd =
    /\b(delete|remove|hide|clear)\b/i.test(instruction) &&
    /\b(lumina\s*workspace|author|date\s*label|meta\s*line|metadata)\b/i.test(instruction);
  const isHideFooterCmd =
    /\b(delete|remove|hide|clear)\b/i.test(instruction) &&
    /\b(footer|bottom\s*text|citation\s*line)\b/i.test(instruction);
  const isHideMotifCmd =
    /\b(delete|remove|hide|clear)\b/i.test(instruction) &&
    /\b(background\s*(?:badge|shape|band|motif|decoration|pattern|bar)|motif|behind\s+(?:the\s+)?(?:conversation|dialogue|text|content|slide)|template\s+(?:shape|badge|band|motif))\b/i.test(
      instruction
    );
  const isOverlayDeleteCmd =
    /\b(delete|remove|clear)\b/i.test(instruction) &&
    /\b(labels?|badges?|kicker|callout|text\s*box(?:es)?|shapes?|overlays?)\b/i.test(instruction) &&
    !/\ball\s+slides\b/i.test(instruction);

  if (isHideMetaCmd || isHideFooterCmd || isHideMotifCmd || isOverlayDeleteCmd) {
    const targetSlide = cleanDeck.slides[idx];
    let updatedSlide: SlideItem = { ...targetSlide };
    const actions: string[] = [];

    if (isHideMetaCmd) {
      updatedSlide = { ...updatedSlide, hideMeta: true };
      actions.push('Removed author/date line ("Lumina Workspace")');
    }
    if (isHideFooterCmd) {
      const wordMatch = instruction.match(
        /\b(?:remove|delete|strip|clear)\s+(?:the\s+)?(?:word|text|label)?\s*["“”'‘’]?([A-Za-z0-9][A-Za-z0-9\s_-]{0,28}?)["“”'‘’]?\s+from\s+(?:the\s+)?(?:slide\s+)?footer\b/i
      );
      const wordToStrip = wordMatch?.[1]?.trim();
      const applyAllSlides =
        scope === 'all' || /\b(all\s+slides?|every\s+slide|whole\s+deck|entire\s+deck)\b/i.test(instruction);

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
                footerText: cleanDeck.brand.footerText
                  ? cleanFooterText(cleanDeck.brand.footerText)
                  : cleanDeck.brand.footerText,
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
        return { handled: true, deck: nextDeck };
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
        return { handled: true, deck: nextDeck };
      }

      updatedSlide = { ...updatedSlide, hideFooter: true };
      actions.push('Removed footer line');
    }
    if (isHideMotifCmd && !updatedSlide.hideMotif) {
      updatedSlide = { ...updatedSlide, hideMotif: true };
      actions.push('Removed background template motif/badge');
    }
    if (isOverlayDeleteCmd) {
      const wantAll = /\b(all|every)\b/i.test(instruction);
      const wantShape = /\bshapes?\b/i.test(instruction);
      const wantLabel = /\b(labels?|badges?|kicker)\b/i.test(instruction);
      const wantCallout = /\bcallout\b/i.test(instruction);
      const wantText = /\btext\s*box(?:es)?\b/i.test(instruction);
      const want3dOverlay = /\b3d\b/i.test(instruction);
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
      return { handled: true, deck: nextDeck };
    }
  }

  // 1. Instant local fast-path for pure theme switches or instant delete/duplicate commands
  const wantsThemeOnly =
    SLIDE_THEME_RE.test(instruction) &&
    SLIDE_THEME_VERB_RE.test(instruction) &&
    !wantsImage &&
    !wantsVault3D &&
    !wantsProcedural3D &&
    !SLIDE_CONCISE_RE.test(instruction) &&
    !SLIDE_MORE_TEXT_RE.test(instruction) &&
    !/\b(add|insert|delete|remove|split|translate|quiz|diagram|chart|code|dialogue|comparison|timeline|visual|image|photo)\b/i.test(
      instruction
    );

  const isInstantDeleteOrDuplicate =
    /^(delete|remove|duplicate|clone)\s+(this|the|current)?\s*slide\s*#?(\d{1,2})?\.?$/i.test(
      instruction.trim()
    );

  if (wantsThemeOnly || isInstantDeleteOrDuplicate) {
    emitStep('local', 'Applying instant slide update', 'running');
    emit({
      type: 'thinking',
      text: 'Detected instant structural/theme command — applying locally without LLM latency.\n',
    });
    const localRes = await applyDeterministicLocalUpdate(
      cleanDeck,
      instruction,
      'all',
      idx,
      provider,
      model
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
    return { handled: true, deck: localRes.deck };
  }

  return { handled: false, deck: null };
}
