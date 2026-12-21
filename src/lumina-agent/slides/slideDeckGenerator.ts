/**
 * Slide Deck Generator & Importer
 * Orchestrates AI outline planning, full deck generation, source-document-to-deck conversion, and PPTX/XLSX/CSV/Markdown import.
 *
 * Module guideline: Keep this file focused and strictly under 700 lines of code
 * (comments excluded). Split into a sibling module under ./slides/ if it grows.
 */

import type { AIProviderId } from '../../types/lumina.ts';
import {
  createSlideForLayout,
  makeSlideId,
  sanitizeSlideDeck,
  type SlideDeckDocument,
  type SlideItem,
  type SlideLayoutId,
  type SlideOutlineItem,
  type SlideOutputFormat,
  type SlideTemplateId,
} from '../../lumina-slides/slideTypes.ts';
import {
  buildSpreadsheetSlidesFromGrid,
  parseCsvText,
  parseXlsxArrayBuffer,
} from '../../lumina-slides/utils/slideSpreadsheetUtils.ts';
import { parseMarkdownOrTextSlides, parsePptxBuffer } from '../slideFileImporter.ts';
import {
  classifyDeckGenre,
  cleanSlideTopic,
  detectRequestedOutputFormat,
  extractPromptProfile,
  pickTemplateFromPrompt,
} from './slideIntentParser.ts';
import { buildGenerateDeckSystemPrompt, OUTLINE_SYSTEM_PROMPT } from './slidePrompts.ts';
import { invokeMultiProviderSlideJson } from './slideLlmClient.ts';
import { hydrateDeckSlideImages, polishDeckQuality } from './slideMediaAndQuality.ts';
import { buildDeterministicFallbackDeck } from './slideFallbackBuilder.ts';
import { applyCanvasDiagramToSlide } from './slideCanvasDiagramBuilder.ts';
import { autoLayoutSlideOverlays } from './slideLayoutPlanner.ts';
import { extractAgentPreferences } from './slideStreamHelpers.ts';
import { getSlideTemplate } from '../../lumina-slides/data/slideTemplates.ts';
import { compileSlideCodeToScene } from '../../lumina-slides/utils/slideCodeCompiler.ts';

export interface GeneratedSlideOutline {
  title: string;
  subtitle?: string;
  templateId: SlideTemplateId;
  direction: 'ltr' | 'rtl';
  language?: string;
  audience?: string;
  outline: SlideOutlineItem[];
  engine: string;
}

/**
 * Generates an editable slide-by-slide outline blueprint BEFORE full slide generation.
 */
export async function generateSlideOutlineWithAgent(params: {
  prompt: string;
  slideCount?: number;
  templateId?: SlideTemplateId;
  provider?: AIProviderId;
  model?: string;
}): Promise<GeneratedSlideOutline> {
  const slideCount = Math.max(3, Math.min(25, Math.round(params.slideCount ?? 10)));
  const rawInput = params.prompt.trim();
  const cleanedTopic = cleanSlideTopic(rawInput);
  const genre = classifyDeckGenre(`${cleanedTopic} ${rawInput}`);
  const profile = extractPromptProfile(rawInput);
  const preferredTemplate: SlideTemplateId =
    params.templateId ?? pickTemplateFromPrompt(rawInput, genre) ?? 'nordic-frost';

  const userPrompt = [
    `Cleaned Topic: ${cleanedTopic}`,
    `Original Request: ${rawInput}`,
    `Detected Genre: ${genre.toUpperCase()}`,
    profile.language ? `Requested Language: ${profile.language} (direction: ${profile.direction})` : '',
    profile.audience ? `Target Audience/Level: ${profile.audience}` : '',
    `Exact Slide Count: ${slideCount}`,
    `Recommended templateId: ${preferredTemplate}`,
  ]
    .filter(Boolean)
    .join('\n');

  const res = await invokeMultiProviderSlideJson({
    systemPrompt: OUTLINE_SYSTEM_PROMPT,
    userPrompt,
    maxTokens: Math.min(2600, Math.max(900, slideCount * 130)),
    preferredProvider: params.provider,
    preferredModel: params.model,
  });

  if (res?.json && Array.isArray(res.json.outline) && res.json.outline.length > 0) {
    const rawItems = res.json.outline.filter(
      (item): item is Record<string, unknown> => Boolean(item && typeof item === 'object')
    );
    const validLayouts = new Set<SlideLayoutId>([
      'title', 'bullets', 'visual', 'chart', 'two-column', 'metrics',
      'timeline', 'comparison', 'quote', 'quiz', 'dialogue', 'code', 'diagram', 'closing',
    ]);
    const outline: SlideOutlineItem[] = rawItems.slice(0, 25).map((item, idx) => ({
      id: makeSlideId(`o${idx + 1}`),
      title:
        typeof item.title === 'string' && item.title.trim()
          ? item.title.trim().slice(0, 110)
          : `Slide ${idx + 1}`,
      layout: validLayouts.has(item.layout as SlideLayoutId)
        ? (item.layout as SlideLayoutId)
        : idx === 0
          ? 'title'
          : idx === rawItems.length - 1
            ? 'closing'
            : 'bullets',
      section:
        typeof item.section === 'string' && item.section.trim()
          ? item.section.trim().slice(0, 40)
          : undefined,
      summary:
        typeof item.summary === 'string' && item.summary.trim()
          ? item.summary.trim().slice(0, 200)
          : 'Core concepts and examples for this slide.',
    }));
    if (outline.length > 0) {
      return {
        title:
          typeof res.json.title === 'string' && res.json.title.trim()
            ? res.json.title.trim().slice(0, 110)
            : cleanedTopic,
        subtitle:
          typeof res.json.subtitle === 'string' && res.json.subtitle.trim()
            ? res.json.subtitle.trim().slice(0, 180)
            : undefined,
        templateId: params.templateId ?? (res.json.templateId as SlideTemplateId) ?? preferredTemplate,
        direction: res.json.direction === 'rtl' || profile.direction === 'rtl' ? 'rtl' : 'ltr',
        language:
          typeof res.json.language === 'string' && res.json.language.trim()
            ? res.json.language.trim()
            : profile.language,
        audience:
          typeof res.json.audience === 'string' && res.json.audience.trim()
            ? res.json.audience.trim()
            : profile.audience,
        outline,
        engine: res.engine,
      };
    }
  }

  // Deterministic outline derived directly from our genre-aware fallback deck
  const fallbackDeck = buildDeterministicFallbackDeck(cleanedTopic, slideCount, preferredTemplate, genre);
  return {
    title: fallbackDeck.title,
    subtitle: fallbackDeck.subtitle,
    templateId: fallbackDeck.templateId,
    direction: profile.direction,
    language: profile.language,
    audience: profile.audience,
    outline: fallbackDeck.slides.map((s) => ({
      id: makeSlideId('out'),
      title: s.title,
      layout: s.layout,
      section: s.section,
      summary: s.subtitle || s.bullets?.[0] || s.notes || 'Key slide content.',
    })),
    engine: 'local',
  };
}

/**
 * Generates a full presentation slide deck using the active AI provider (with smart
 * typo-fixing, audience/language/RTL awareness, optional outline blueprint, and authentic fallback).
 */
export async function generateSlideDeckWithAgent(params: {
  prompt: string;
  originalPrompt?: string;
  conversationContext?: string;
  researchContext?: string;
  sourceText?: string;
  slideCount?: number;
  templateId?: SlideTemplateId;
  outputFormat?: SlideOutputFormat;
  outline?: SlideOutlineItem[];
  provider?: AIProviderId;
  model?: string;
}): Promise<{ deck: SlideDeckDocument; engine: string }> {
  const effectiveOutline = Array.isArray(params.outline) && params.outline.length >= 3 ? params.outline.slice(0, 25) : undefined;
  const slideCount = effectiveOutline
    ? effectiveOutline.length
    : Math.max(3, Math.min(25, Math.round(params.slideCount ?? 10)));
  const rawInput = params.originalPrompt?.trim() || params.prompt.trim();
  const cleanedTopic = cleanSlideTopic(params.prompt);
  const genre = classifyDeckGenre(`${cleanedTopic} ${rawInput}`);
  const profile = extractPromptProfile(rawInput);
  const preferredTemplate = params.templateId ?? pickTemplateFromPrompt(rawInput, genre);
  const outputFormat: SlideOutputFormat = params.outputFormat ?? detectRequestedOutputFormat(rawInput);
  const maxTokens = Math.min(20_000, Math.max(4096, slideCount * 900));
  const explicitlyWantsCanvas = /\b(canvas|diagram|flowchart|architecture|pipeline|mind\s*map|workflow|sequence\s*diagram|er\s*diagram|state\s*diagram)\b/i.test(
    `${rawInput} ${params.conversationContext ?? ''}`
  );
  const dialogueCountMatch = rawInput.match(/\b(\d{1,2})\s+(?:slides?\s+)?(?:conversation|dialogue|dialog|role[\s-]?play)s?\b/i);
  const dialogueRequirement = dialogueCountMatch
    ? `EXACT DIALOGUE REQUIREMENT: Include EXACTLY ${dialogueCountMatch[1]} separate slides with "layout": "dialogue" (each with 6–8 realistic alternating turns inside "dialogue.turns"). Keep exact speaker names requested by the user.`
    : '';
  const languageDirective = profile.language
    ? `MANDATORY OUTPUT LANGUAGE: ${profile.language} (${profile.direction.toUpperCase()}). Write EVERY slide title, subtitle, bullet, dialogue turn, diagram node, table cell, quiz, and speaker note STRICTLY in ${profile.language}.`
    : '';

  const outlineBlock = effectiveOutline
    ? `APPROVED SLIDE-BY-SLIDE BLUEPRINT (follow this exact slide order, titles, and layouts):\n${effectiveOutline
        .map(
          (item, i) =>
            `${i + 1}. [${item.layout}] ${item.title}${item.section ? ` (${item.section})` : ''} — ${item.summary}`
        )
        .join('\n')}`
    : '';

  const conversationBlock = params.conversationContext?.trim()
    ? `RECENT CONVERSATION CONTEXT (use this to understand follow-ups, corrections, and references like "that", "it", or "the website"):\n${params.conversationContext.trim().slice(0, 2400)}`
    : '';

  const researchBlock = params.researchContext?.trim()
    ? `VERIFIED RESEARCH & SOURCE CONTEXT (CRITICAL — base the deck title, every fact, table, KPI metric, and chart strictly on this extracted source data; NEVER invent unrelated content):\n${params.researchContext.trim().slice(0, 14000)}`
    : '';

  const userPrompt = [
    languageDirective,
    `Resolved Presentation Topic: ${cleanedTopic}`,
    `Latest User Message: ${rawInput}`,
    dialogueRequirement,
    conversationBlock,
    `Detected Presentation Style: ${genre.toUpperCase()}`,
    `Target Output Format: ${outputFormat.toUpperCase()}`,
    profile.audience
      ? `Target Audience & Difficulty: ${profile.audience}. Adapt vocabulary, tone, and examples strictly to this level.`
      : '',
    `Exact number of slides required: ${slideCount}`,
    preferredTemplate
      ? `Recommended templateId: ${preferredTemplate}`
      : 'Choose the single best matching templateId from the allowed list.',
    outlineBlock,
    researchBlock,
    outputFormat === 'xlsx'
      ? 'Include rich structured "table" (with headers & rows), "chart" (with numeric series), and "metrics" slides so the exported Excel (.xlsx) workbook contains clear, well-organized quantitative sheets.'
      : genre === 'lesson'
        ? 'Design this as a genuine, natural, engaging LESSON with varied, distinct slide titles (NEVER repeat the topic name, "Lesson:", or the same leading verb like "Listen" across titles). Use real examples, a "dialogue", "math" (LaTeX formula), or "code" slide where fitting, a "canvasDiagram" or "diagram" for visual structure, a "quiz" knowledge check, common mistakes vs. natural usage, and a practice closing slide.'
        : 'Ensure Slide 1 is layout "title" and the final slide is layout "closing", with rich visual rhythm across layouts (including "table", "chart", "metrics", "canvasDiagram" for workflows/pipelines/architectures, "visual", "comparison", "timeline") and concrete domain substance.',
    languageDirective,
  ]
    .filter(Boolean)
    .join('\n');

  const res = await invokeMultiProviderSlideJson({
    systemPrompt: buildGenerateDeckSystemPrompt(genre),
    userPrompt,
    maxTokens,
    preferredProvider: params.provider,
    preferredModel: params.model,
  });

  if (res?.json && Array.isArray(res.json.slides) && res.json.slides.length > 0) {
    const rawSlides = res.json.slides.filter(
      (s): s is Record<string, unknown> => Boolean(s && typeof s === 'object')
    );
    const sanitized = polishDeckQuality(
      sanitizeSlideDeck(
        {
          ...res.json,
          templateId: params.templateId ?? res.json.templateId ?? preferredTemplate,
          outputFormat,
          direction: res.json.direction === 'rtl' || profile.direction === 'rtl' ? 'rtl' : 'ltr',
          language: res.json.language ?? profile.language,
          audience: res.json.audience ?? profile.audience,
        },
        cleanedTopic
      ),
      cleanedTopic,
      genre
    );
    const withCanvasDiagrams: SlideDeckDocument = {
      ...sanitized,
      agentPreferences: extractAgentPreferences(
        rawInput,
        sanitized.agentPreferences ?? [],
        profile.language
      ),
      slides: sanitized.slides.map((slide, i) => {
        const rawSlide = rawSlides[i] ?? {};
        let cur: SlideItem = slide;
        const rawCodeScene =
          typeof rawSlide.codeScene === 'string' && rawSlide.codeScene.trim().length > 10
            ? rawSlide.codeScene.trim()
            : typeof rawSlide.slideCode === 'string' && rawSlide.slideCode.trim().length > 10
              ? rawSlide.slideCode.trim()
              : '';
        if (rawCodeScene) {
          const tpl = getSlideTemplate(cur.templateId ?? sanitized.templateId);
          const compiled = compileSlideCodeToScene(rawCodeScene, tpl);
          if (compiled) {
            cur = {
              ...cur,
              slideCode: rawCodeScene,
              ooxmlScene: compiled.ooxmlScene,
              image: undefined,
              overlays: [...(cur.overlays ?? []), ...compiled.overlays],
            };
          }
        }
        return autoLayoutSlideOverlays(
          applyCanvasDiagramToSlide(
            cur,
            rawSlide,
            sanitized.templateId,
            explicitlyWantsCanvas && cur.layout === 'diagram'
          )
        );
      }),
    };
    const skipStockImages = /\b(no|zero|without|don'?t\s+use|never\s+use)\s+(?:default|stock|template)?\s*images?\b/i.test(rawInput);
    const hydrated = skipStockImages
      ? withCanvasDiagrams
      : await hydrateDeckSlideImages(withCanvasDiagrams, rawSlides, params.provider, params.model);
    return { deck: hydrated, engine: res.engine };
  }

  const fallback = buildDeterministicFallbackDeck(cleanedTopic, slideCount, preferredTemplate, genre, params.sourceText);
  // If user supplied a custom outline in offline mode, apply their titles & layouts cleanly
  const slides = effectiveOutline
    ? effectiveOutline.map((item, idx) => {
        const base = fallback.slides[idx] ?? createSlideForLayout(item.layout, idx);
        const layoutTemplate = base.layout === item.layout ? base : createSlideForLayout(item.layout, idx);
        return {
          ...layoutTemplate,
          id: makeSlideId(`s${idx + 1}`),
          layout: item.layout,
          section: item.section ?? layoutTemplate.section,
          title: item.title,
          subtitle: item.summary || layoutTemplate.subtitle,
        };
      })
    : fallback.slides;

  return {
    deck: {
      ...fallback,
      outputFormat,
      direction: profile.direction,
      language: profile.language,
      audience: profile.audience,
      slides,
    },
    engine: 'local',
  };
}


export async function generateDeckFromSourceWithAgent(params: {
  sourceTitle: string;
  sourceText: string;
  citationLabel?: string;
  slideCount?: number;
  templateId?: SlideTemplateId;
  provider?: AIProviderId;
  model?: string;
}): Promise<{ deck: SlideDeckDocument; engine: string }> {
  const cleanTitle = params.sourceTitle.trim().slice(0, 140) || 'Research Briefing';
  const excerpt = params.sourceText.replace(/\s+/g, ' ').trim().slice(0, 9000);
  const cite = params.citationLabel?.trim().slice(0, 120) || cleanTitle;

  const combinedPrompt = [
    `Transform the following source material into a clear, cited presentation titled "${cleanTitle}".`,
    `Place "${cite}" in the "citation" field of content slides grounded in this material.`,
    `Source Material:\n${excerpt}`,
  ].join('\n\n');

  const result = await generateSlideDeckWithAgent({
    prompt: cleanTitle,
    originalPrompt: combinedPrompt,
    sourceText: excerpt,
    slideCount: params.slideCount ?? 10,
    templateId: params.templateId,
    provider: params.provider,
    model: params.model,
  });

  // Ensure source citation is stamped cleanly on content slides if omitted
  const citedSlides = result.deck.slides.map((s, idx) =>
    idx > 0 && !s.citation ? { ...s, citation: `Source: ${cite}` } : s
  );

  return {
    deck: {
      ...result.deck,
      title: result.deck.title || cleanTitle,
      slides: citedSlides,
    },
    engine: result.engine,
  };
}

/**
 * Imports an existing .pptx (base64), .md, or .txt file and redesigns it cleanly
 * into the chosen Lumina Slide Studio template.
 */
export async function importPresentationWithAgent(params: {
  fileName: string;
  contentBase64?: string;
  rawText?: string;
  templateId?: SlideTemplateId;
  restyleWithAi?: boolean;
  provider?: AIProviderId;
  model?: string;
}): Promise<{ deck: SlideDeckDocument; engine: string; importedSlidesCount: number }> {
  const cleanName = params.fileName.replace(/\.[^.]+$/, '').trim().slice(0, 100) || 'Imported Presentation';
  const chosenTemplate: SlideTemplateId = params.templateId ?? 'nordic-frost';

  // Direct CSV / TSV / Excel (.xlsx) spreadsheet-to-slides pipeline (#4)
  if (/\.(csv|tsv|xlsx)$/i.test(params.fileName)) {
    const isXlsx = /\.xlsx$/i.test(params.fileName);
    const grid = isXlsx
      ? await parseXlsxArrayBuffer(
          Uint8Array.from(Buffer.from(params.contentBase64 ?? '', 'base64')).buffer,
          cleanName
        )
      : parseCsvText(params.rawText ?? '', cleanName);
    const deck = buildSpreadsheetSlidesFromGrid(grid, chosenTemplate);
    return {
      deck,
      engine: 'spreadsheet-import',
      importedSlidesCount: deck.slides.length,
    };
  }

  const isPptx = /\.pptx$/i.test(params.fileName);

  const parsed = isPptx
    ? parsePptxBuffer(Buffer.from(params.contentBase64 ?? '', 'base64'), cleanName)
    : parseMarkdownOrTextSlides(params.rawText ?? '', cleanName);

  // Preserve high-design external .pptx slides (with OOXML scenes, shapes, tables, media)
  // unless the caller explicitly requests AI redesign; raw markdown/text defaults to AI styling.
  const shouldRestyleWithAi = isPptx
    ? params.restyleWithAi === true
    : params.restyleWithAi !== false;

  if (shouldRestyleWithAi) {
    const slideCount = Math.max(3, Math.min(25, parsed.slides.length));
    const res = await generateSlideDeckWithAgent({
      prompt: parsed.title,
      originalPrompt: `Redesign and organize this imported ${parsed.detectedFormat.toUpperCase()} presentation titled "${parsed.title}" into crisp, modern slides while preserving all key facts, examples, and structure:\n\n${parsed.sourceText}`,
      sourceText: parsed.sourceText,
      slideCount,
      templateId: chosenTemplate,
      provider: params.provider,
      model: params.model,
    });
    if (res.engine !== 'local') {
      return { deck: res.deck, engine: res.engine, importedSlidesCount: parsed.slides.length };
    }
  }

  // Exact structural / high-design OOXML import (preserves ooxmlScene, images, tables, notes, and bullets)
  const now = new Date().toISOString();
  const richList = parsed.richSlides ?? [];
  const hasOoxmlScenes = richList.some((r) => Boolean(r.ooxmlScene?.elements?.length));
  const totalCount = Math.min(40, Math.max(richList.length, parsed.slides.length));
  const slides: SlideItem[] = Array.from({ length: totalCount }, (_, idx) => {
    const rich = richList[idx];
    const simple = parsed.slides[idx];
    if (rich) {
      const fallbackLayout: SlideLayoutId =
        idx === 0 ? 'title' : idx === totalCount - 1 ? 'closing' : 'bullets';
      return {
        id: makeSlideId(`imp${idx + 1}`),
        layout: rich.layout ?? fallbackLayout,
        kicker: rich.kicker,
        title: rich.title || simple?.title || `Slide ${idx + 1}`,
        subtitle: rich.subtitle,
        bullets: rich.bullets,
        table: rich.table,
        image: rich.image,
        notes: rich.notes,
        ooxmlScene: rich.ooxmlScene,
      };
    }

    const lines = (simple?.body ?? '')
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (idx === 0) {
      return {
        id: makeSlideId('imp1'),
        layout: 'title',
        kicker: `Imported ${parsed.detectedFormat.toUpperCase()}`,
        title: simple?.title || parsed.title,
        subtitle: lines.slice(0, 2).join(' — ') || `Imported from ${params.fileName}`,
      };
    }
    return {
      id: makeSlideId(`imp${idx + 1}`),
      layout: idx === totalCount - 1 ? 'closing' : 'bullets',
      kicker: `Slide ${String(idx + 1).padStart(2, '0')}`,
      title: simple?.title || `Slide ${idx + 1}`,
      bullets: lines.length > 0 ? lines.slice(0, 6) : ['Expand this slide directly on the canvas or with AI.'],
    };
  });

  return {
    deck: sanitizeSlideDeck(
      {
        id: makeSlideId('deck'),
        title: parsed.title,
        subtitle: `Imported from ${params.fileName}`,
        templateId: chosenTemplate,
        aspectRatio: '16:9',
        transition: 'fade',
        slides,
        createdAt: now,
        updatedAt: now,
      },
      parsed.title
    ),
    engine: hasOoxmlScenes ? 'ooxml-fidelity-import' : 'local-import',
    importedSlidesCount: parsed.slides.length,
  };
}


