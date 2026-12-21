/**
 * Slide Stream Post-LLM Response Application
 * Merges parsed streaming LLM responses safely back into the SlideDeckDocument across
 * single, add, range, targeted `updates`, and full-deck modes, preserving existing
 * media/overlays/templates and recovering gracefully via local fallback when needed.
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
  type SlideItem,
} from '../../lumina-slides/slideTypes.ts';
import type { VaultVisualAsset } from '../../services/vaultAssetsService.ts';
import type { PromptDeckProfile } from './slideIntentParser.ts';
import { applyDeterministicLocalUpdate, normalizeDialogueFromEdit } from './slideLocalEditor.ts';
import {
  generateSlideImageWithAgent,
  hydrateDeckSlideImages,
  normalizeImagePosition,
  polishDeckQuality,
} from './slideMediaAndQuality.ts';
import {
  create3DModelOverlay,
  detectSlideTextOverflow,
  summarizeSlideDiff,
} from './slideStreamHelpers.ts';
import { getSlideTemplate } from '../../lumina-slides/data/slideTemplates.ts';
import { compileSlideCodeToScene } from '../../lumina-slides/utils/slideCodeCompiler.ts';
import { applyCanvasDiagramToSlide } from './slideCanvasDiagramBuilder.ts';
import { autoLayoutSlideOverlays } from './slideLayoutPlanner.ts';

export interface SlideStreamApplyParams {
  parsed: Record<string, unknown> | null;
  mode: 'single' | 'add' | 'range' | 'all';
  cleanDeck: SlideDeckDocument;
  instruction: string;
  effectiveScope: SlideAgentScope;
  idx: number;
  insertAt: number;
  requestedAddCount: number;
  rangeStart?: number;
  rangeEnd?: number;
  wantsImage: boolean;
  assets3d: VaultVisualAsset[];
  profile: PromptDeckProfile;
  agentPreferences?: string[];
  proseLead: string;
  fullText: string;
  markerPos: number;
  now: string;
  engine?: string;
  provider?: AIProviderId;
  model?: string;
  emit: (evt: SlideStreamEvent) => void;
  emitStep: (id: string, label: string, status: SlideAgentStep['status'], detail?: string) => void;
}

export async function applySlideStreamResult(
  params: SlideStreamApplyParams
): Promise<SlideDeckDocument | null> {
  const {
    parsed,
    mode,
    cleanDeck,
    instruction,
    effectiveScope,
    idx,
    insertAt,
    requestedAddCount,
    rangeStart,
    rangeEnd,
    wantsImage,
    assets3d,
    profile,
    agentPreferences,
    proseLead,
    fullText,
    markerPos,
    now,
    engine,
    provider,
    model,
    emit,
    emitStep,
  } = params;

  const explicitlyWantsCanvas =
    /\b(canvas|diagram|flowchart|architecture|pipeline|mind\s*map|workflow|concept\s*map|org\s*chart|sequence\s*diagram|block\s*diagram|visual\s*map|draw\s+(?:a\s+)?diagram|replace\s+(?:the\s+)?(?:default\s+|template\s+)?(?:image|photo|picture|visual)\s+with\s+(?:a\s+)?diagram)\b/i.test(
      instruction
    );

  const hasCanvasDiagramOverlay = (slide: SlideItem): boolean =>
    Boolean(slide.overlays?.some((ov) => ov.kind === 'image' && ov.vaultPath?.endsWith('.lumina.json')));

  const rawClearsImage = (rawSlide: Record<string, unknown>): boolean =>
    rawSlide.clearDefaultImage === true ||
    rawSlide.replaceImageWithDiagram === true ||
    rawSlide.image === null;

  const attach3DIfRequested = (slide: SlideItem, rawSlide: Record<string, unknown>): SlideItem => {
    let nextOverlays = [...(slide.overlays ?? [])];

    // Surgical overlay deletion by exact id (preserves all other overlays intact)
    if (Array.isArray(rawSlide.deleteOverlayIds) && rawSlide.deleteOverlayIds.length > 0) {
      const dropIds = new Set(
        rawSlide.deleteOverlayIds
          .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
          .map((x) => x.trim())
      );
      if (dropIds.size > 0) {
        nextOverlays = nextOverlays.filter((ov) => !dropIds.has(ov.id));
      }
    }

    // Surgical overlay patching by exact id (move, resize, retext, recolor, fontSize, behindText, etc.)
    if (Array.isArray(rawSlide.overlayPatches) && rawSlide.overlayPatches.length > 0) {
      const patchById = new Map<string, Record<string, unknown>>();
      for (const entry of rawSlide.overlayPatches) {
        if (!entry || typeof entry !== 'object') continue;
        const rec = entry as Record<string, unknown>;
        if (typeof rec.id === 'string' && rec.id.trim()) {
          patchById.set(rec.id.trim(), rec);
        }
      }
      if (patchById.size > 0) {
        nextOverlays = nextOverlays.map((ov) => {
          const patch = patchById.get(ov.id);
          if (!patch) return ov;
          const mergedRaw = { ...ov, ...patch, id: ov.id, kind: ov.kind };
          const sanitized = sanitizeSlideItem({ ...slide, overlays: [mergedRaw] }, idx).overlays?.[0];
          return sanitized ?? ov;
        });
      }
    }

    if (Array.isArray(rawSlide.overlays3d)) {
      const sanitized3d = sanitizeSlideItem({ ...slide, overlays: rawSlide.overlays3d }, idx).overlays ?? [];
      for (const ov of sanitized3d) {
        if (ov.kind === '3d-text' || ov.kind === '3d-shape') {
          nextOverlays.push({ ...ov, id: makeSlideId(ov.kind === '3d-text' ? '3dt' : '3ds') });
        }
      }
    }

    const requested3dId = typeof rawSlide.vault3dAssetId === 'string' ? rawSlide.vault3dAssetId.trim() : '';
    if (requested3dId && assets3d.length > 0) {
      const found = assets3d.find(
        (a) => a.id === requested3dId || a.name.toLowerCase() === requested3dId.toLowerCase()
      );
      if (found) {
        nextOverlays.push(create3DModelOverlay(found, nextOverlays));
      }
    }

    const with3d =
      nextOverlays.length === (slide.overlays?.length ?? 0) &&
      nextOverlays.every((ov, i) => ov === slide.overlays?.[i])
        ? slide
        : { ...slide, overlays: nextOverlays };

    // Optional PptxGenJS-style declarative `codeScene` -> compiled into editable OOXML + overlays
    const rawCodeScene =
      typeof rawSlide.codeScene === 'string' && rawSlide.codeScene.trim().length > 10
        ? rawSlide.codeScene.trim()
        : typeof rawSlide.slideCode === 'string' && rawSlide.slideCode.trim().length > 10
          ? rawSlide.slideCode.trim()
          : '';
    let withCode = with3d;
    if (rawCodeScene) {
      const tpl = getSlideTemplate(with3d.templateId ?? cleanDeck.templateId);
      const compiled = compileSlideCodeToScene(rawCodeScene, tpl);
      if (compiled) {
        withCode = {
          ...with3d,
          slideCode: rawCodeScene,
          ooxmlScene: compiled.ooxmlScene,
          image: undefined,
          overlays: [...(with3d.overlays ?? []), ...compiled.overlays],
        };
      }
    }

    const withDiagram = applyCanvasDiagramToSlide(
      withCode,
      rawSlide,
      cleanDeck.templateId,
      explicitlyWantsCanvas && (withCode.layout === 'diagram' || Boolean(withCode.image?.url))
    );
    return autoLayoutSlideOverlays(withDiagram);
  };

  // Single slide mode
  if (parsed && mode === 'single' && parsed.slide && typeof parsed.slide === 'object') {
    const targetSlide = cleanDeck.slides[idx];
    const rawSlide = parsed.slide as Record<string, unknown>;
    let updatedSlide = normalizeDialogueFromEdit(
      sanitizeSlideItem({ ...rawSlide, id: targetSlide.id, templateId: targetSlide.templateId }, idx),
      instruction
    );

    if (!updatedSlide.overlays && targetSlide.overlays) {
      updatedSlide.overlays = targetSlide.overlays;
    }
    updatedSlide = attach3DIfRequested(updatedSlide, rawSlide);

    const replacedWithDiagram = hasCanvasDiagramOverlay(updatedSlide);
    const shouldClearImage =
      rawClearsImage(rawSlide) ||
      replacedWithDiagram ||
      /\b(remove|delete|clear)\s+(the\s+)?(default\s+|template\s+)?(image|photo|visual|picture)\b/i.test(instruction);

    if (shouldClearImage && !(typeof rawSlide.imagePrompt === 'string' && rawSlide.imagePrompt.trim())) {
      updatedSlide.image = undefined;
    } else if (
      (typeof rawSlide.imagePrompt === 'string' && rawSlide.imagePrompt.trim()) ||
      (wantsImage && updatedSlide.layout !== 'diagram' && !replacedWithDiagram)
    ) {
      emitStep('media', 'Generating slide visual', 'running');
      emit({ type: 'status', label: 'Creating slide visual…' });
      const basePrompt =
        (typeof rawSlide.imagePrompt === 'string' && rawSlide.imagePrompt.trim()) ||
        `${updatedSlide.title} — ${instruction}`;
      const gen = await generateSlideImageWithAgent({
        prompt: basePrompt,
        templateId: updatedSlide.templateId ?? cleanDeck.templateId,
        provider,
        model,
      });
      updatedSlide.image = {
        url: gen.url,
        alt: gen.alt,
        prompt: basePrompt,
        position: normalizeImagePosition(rawSlide.imagePosition, targetSlide.image?.position ?? 'right'),
        fit: targetSlide.image?.fit ?? 'cover',
      };
      emitStep('media', 'Visual ready', 'done');
    } else if (!updatedSlide.image && targetSlide.image && !replacedWithDiagram) {
      updatedSlide.image = targetSlide.image;
    }

    const nextDeck: SlideDeckDocument = {
      ...cleanDeck,
      ...(profile.language ? { language: profile.language, direction: profile.direction } : {}),
      ...(agentPreferences?.length ? { agentPreferences } : {}),
      slides: cleanDeck.slides.map((s, i) => (i === idx ? updatedSlide : s)),
      updatedAt: now,
    };
    emitStep('write', `Updated Slide ${idx + 1}`, 'done', updatedSlide.title);
    const factualDiff = summarizeSlideDiff(targetSlide, updatedSlide);
    const overflowCheck = detectSlideTextOverflow(updatedSlide);
    const rawSummary =
      (typeof parsed.summary === 'string' && parsed.summary.trim()) ||
      proseLead ||
      `Updated Slide ${idx + 1}.`;
    const summaryParts = [factualDiff || rawSummary];
    if (overflowCheck.overflowing) {
      summaryParts.push(`(Overflow risk: ${overflowCheck.reason})`);
    }
    const summary = summaryParts.join(' ');
    if (!proseLead) emit({ type: 'message_delta', text: summary });
    emit({
      type: 'done',
      deck: nextDeck,
      summary,
      reply: proseLead || summary,
      modified: true,
      focusIndex: idx,
      engine: engine ?? 'ai',
    });
    return nextDeck;
  }

  // Add new slides mode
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
      {
        ...cleanDeck,
        ...(profile.language ? { language: profile.language, direction: profile.direction } : {}),
        ...(agentPreferences?.length ? { agentPreferences } : {}),
        slides: nextSlides,
        updatedAt: now,
      },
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
      engine: engine ?? 'ai',
    });
    return mergedDeck;
  }

  // Range mode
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
      if (!nextSlide.image && orig?.image && !rawClearsImage(raw)) nextSlide.image = orig.image;
      if (!nextSlide.overlays && orig?.overlays) nextSlide.overlays = orig.overlays;
      return attach3DIfRequested(nextSlide, raw);
    });
    const mergedSlides = [
      ...cleanDeck.slides.slice(0, sIdx),
      ...sanitizedSlice,
      ...cleanDeck.slides.slice(eIdx + 1),
    ];
    const nextDeck = await hydrateDeckSlideImages(
      {
        ...cleanDeck,
        ...(profile.language ? { language: profile.language, direction: profile.direction } : {}),
        ...(agentPreferences?.length ? { agentPreferences } : {}),
        slides: mergedSlides,
        updatedAt: now,
      },
      [
        ...Array.from({ length: sIdx }, () => ({})),
        ...rawUpdated,
        ...Array.from({ length: Math.max(0, cleanDeck.slides.length - eIdx - 1) }, () => ({})),
      ],
      provider,
      model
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
      engine: engine ?? 'ai',
    });
    return nextDeck;
  }

  // Recover cleanly when the model returns a single `"slide": { ... }` object during `mode === 'all'` or `'range'`
  if (
    parsed &&
    mode !== 'single' &&
    mode !== 'add' &&
    !Array.isArray(parsed.updates) &&
    !Array.isArray(parsed.slides) &&
    !(parsed.deck && typeof parsed.deck === 'object') &&
    parsed.slide &&
    typeof parsed.slide === 'object'
  ) {
    const targetSlide = cleanDeck.slides[idx];
    const rawSlide = parsed.slide as Record<string, unknown>;
    let updatedSlide = normalizeDialogueFromEdit(
      sanitizeSlideItem({ ...rawSlide, id: targetSlide.id, templateId: targetSlide.templateId }, idx),
      instruction
    );
    if (!updatedSlide.overlays && targetSlide.overlays) updatedSlide.overlays = targetSlide.overlays;
    updatedSlide = attach3DIfRequested(updatedSlide, rawSlide);
    if (!updatedSlide.image && targetSlide.image && !rawClearsImage(rawSlide) && !hasCanvasDiagramOverlay(updatedSlide)) {
      updatedSlide.image = targetSlide.image;
    }
    const nextDeck: SlideDeckDocument = {
      ...cleanDeck,
      ...(profile.language ? { language: profile.language, direction: profile.direction } : {}),
      ...(agentPreferences?.length ? { agentPreferences } : {}),
      slides: cleanDeck.slides.map((s, i) => (i === idx ? updatedSlide : s)),
      updatedAt: now,
    };
    const factualDiff = summarizeSlideDiff(targetSlide, updatedSlide);
    const overflowCheck = detectSlideTextOverflow(updatedSlide);
    const rawSummary =
      (typeof parsed.summary === 'string' && parsed.summary.trim()) ||
      proseLead ||
      `Updated Slide ${idx + 1}.`;
    const summaryParts = [factualDiff || rawSummary];
    if (overflowCheck.overflowing) {
      summaryParts.push(`(Overflow risk: ${overflowCheck.reason})`);
    }
    const summary = summaryParts.join(' ');
    emitStep('write', `Updated Slide ${idx + 1}`, 'done', updatedSlide.title);
    if (!proseLead) emit({ type: 'message_delta', text: summary });
    emit({
      type: 'done',
      deck: nextDeck,
      summary,
      reply: proseLead || summary,
      modified: true,
      focusIndex: idx,
      engine: engine ?? 'ai',
    });
    return nextDeck;
  }

  // Targeted patch updates (`"updates": [{ slideNumber, slide }]`)
  if (parsed && Array.isArray(parsed.updates) && parsed.updates.length > 0) {
    const mergedSlides = [...cleanDeck.slides];
    let updatedCount = 0;
    let firstUpdatedIdx = idx;

    for (const entry of parsed.updates) {
      if (!entry || typeof entry !== 'object') continue;
      const rec = entry as Record<string, unknown>;
      const rawSlide =
        rec.slide && typeof rec.slide === 'object' ? (rec.slide as Record<string, unknown>) : rec;
      const rawNum =
        rec.slideNumber ??
        rec.slide_number ??
        rec.number ??
        (typeof rec.index === 'number' ? rec.index + 1 : undefined);
      const slideNum = Math.round(Number(rawNum ?? 0));
      let targetIdx = slideNum >= 1 && slideNum <= mergedSlides.length ? slideNum - 1 : -1;
      if (targetIdx === -1 && typeof rawSlide.id === 'string') {
        targetIdx = mergedSlides.findIndex((s) => s.id === rawSlide.id);
      }
      if (targetIdx === -1 && typeof rawSlide.title === 'string') {
        const tLower = rawSlide.title.trim().toLowerCase();
        targetIdx = mergedSlides.findIndex((s) => s.title.trim().toLowerCase() === tLower);
      }
      if (targetIdx === -1 && parsed.updates.length === 1) {
        targetIdx = idx;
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
          image: rawClearsImage(rawSlide) ? undefined : nextSlide.image?.url ? nextSlide.image : orig.image,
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
        ...(profile.language ? { language: profile.language, direction: profile.direction } : {}),
        ...(agentPreferences?.length ? { agentPreferences } : {}),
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
        engine: engine ?? 'ai',
      });
      return nextDeck;
    }
  }

  // Full deck / slides array response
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
      /\b(delete|remove|drop|trim|shorten|cut|reduce|fewer|keep\s+only)\b/i.test(instruction);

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
        engine: engine ?? 'ai',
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
        agentPreferences: agentPreferences?.length ? agentPreferences : cleanDeck.agentPreferences,
        createdAt: cleanDeck.createdAt,
        updatedAt: now,
      },
      cleanDeck.title
    );
    const mergedImages: SlideDeckDocument = {
      ...baseDeck,
      slides: baseDeck.slides.map((s, i) => {
        const prev = cleanDeck.slides.find((p) => p.id === s.id) ?? cleanDeck.slides[i];
        const mergedSlide: SlideItem = {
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
          image: rawClearsImage(rawSlides[i] ?? {}) ? undefined : s.image?.url ? s.image : prev?.image,
          overlays: s.overlays ?? prev?.overlays,
          templateId: s.templateId ?? prev?.templateId,
          hideMeta: s.hideMeta ?? prev?.hideMeta,
          hideFooter: s.hideFooter ?? prev?.hideFooter,
        };
        return autoLayoutSlideOverlays(
          applyCanvasDiagramToSlide(
            mergedSlide,
            rawSlides[i] ?? {},
            baseDeck.templateId,
            explicitlyWantsCanvas && mergedSlide.layout === 'diagram'
          )
        );
      }),
    };
    const hydrated = await hydrateDeckSlideImages(mergedImages, rawSlides, provider, model);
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
      engine: engine ?? 'ai',
    });
    return hydrated;
  }

  // Deterministic fallback when no LLM provider key is configured or JSON failed
  console.warn(
    `[SlidesStream] Falling back to local assistant (engine=${engine ?? 'none'}, textLen=${fullText.length}, hasMarker=${markerPos !== -1}, mode=${mode}, hasParsed=${Boolean(parsed)}, keys=${parsed ? Object.keys(parsed).join(',') : 'none'}).`
  );
  emitStep('fallback', 'Applying local slide assistant', 'running', 'Applying local fallback update');
  emit({
    type: 'thinking',
    text: 'Cloud response could not be parsed as slide JSON — applying local fallback.\n',
  });
  const fallback = await applyDeterministicLocalUpdate(
    cleanDeck,
    instruction,
    effectiveScope,
    idx,
    provider,
    model,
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
