/**
 * Slide Media & Quality Polish
 * Resolves Wikimedia Commons imagery, generates AI slide visuals, removes repetitive phrasing, caps overcrowded bullets, and ensures notes.
 *
 * Module guideline: Keep this file focused and strictly under 700 lines of code
 * (comments excluded). Split into a sibling module under ./slides/ if it grows.
 */

import { getAppSettings } from '../../services/appSettingsStore.ts';
import type { AIProviderId } from '../../types/lumina.ts';
import type {
  SlideDeckDocument,
  SlideImagePosition,
  SlideItem,
  SlideTemplateId,
} from '../../lumina-slides/slideTypes.ts';
import { buildEditorialSlideVisualUrl } from '../../lumina-slides/utils/slideVisualArt.ts';
import { orchestrateMediaGeneration } from '../luminaAgentMedia.ts';
import type { SlideDeckGenre } from './slideIntentParser.ts';

export async function fetchFreeWikimediaSlideImage(query: string): Promise<{ url: string; alt: string } | null> {
  const cleanQuery = query
    .replace(/[^a-zA-Z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .slice(0, 5)
    .join(' ');
  if (cleanQuery.length < 3) return null;

  try {
    const apiUrl = new URL('https://commons.wikimedia.org/w/api.php');
    apiUrl.searchParams.set('action', 'query');
    apiUrl.searchParams.set('generator', 'search');
    apiUrl.searchParams.set('gsrnamespace', '6');
    apiUrl.searchParams.set('gsrlimit', '6');
    apiUrl.searchParams.set('gsrsearch', `${cleanQuery} filetype:bitmap`);
    apiUrl.searchParams.set('prop', 'imageinfo');
    apiUrl.searchParams.set('iiprop', 'url|mime|size');
    apiUrl.searchParams.set('iiurlwidth', '1280');
    apiUrl.searchParams.set('format', 'json');
    apiUrl.searchParams.set('origin', '*');

    const res = await fetch(apiUrl.toString(), {
      headers: { 'User-Agent': 'LuminaChatbotDesktop/2.1 (+https://github.com/lumina-chatbot)' },
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      query?: {
        pages?: Record<
          string,
          {
            title?: string;
            imageinfo?: Array<{
              thumburl?: string;
              url?: string;
              mime?: string;
              width?: number;
              height?: number;
            }>;
          }
        >;
      };
    };
    const pages = Object.values(data.query?.pages ?? {});
    for (const page of pages) {
      const info = page.imageinfo?.[0];
      if (!info) continue;
      if (!info.mime || !/^image\/(jpeg|png|webp)$/i.test(info.mime)) continue;
      const w = info.width ?? 0;
      const h = info.height ?? 0;
      if (w < 640 || h < 360) continue;
      if (/logo|icon|flag|coat_of_arms|map|diagram|stamp/i.test(page.title ?? '')) continue;
      const chosenUrl = info.thumburl || info.url;
      if (!chosenUrl || !/^https:\/\//i.test(chosenUrl)) continue;
      return {
        url: chosenUrl,
        alt: (page.title ?? cleanQuery).replace(/^File:/i, '').replace(/\.[a-z0-9]+$/i, '').slice(0, 80),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export async function generateSlideImageWithAgent(params: {
  prompt: string;
  templateId?: SlideTemplateId;
  provider?: AIProviderId;
  model?: string;
}): Promise<{ url: string; alt: string; engine: string }> {
  const cleanPrompt = params.prompt.trim().slice(0, 420) || 'Executive strategic visual';
  const tplId: SlideTemplateId = params.templateId ?? 'obsidian-executive';
  const savedKeys = getAppSettings().apiKeys;
  const hasRasterKey = Boolean(
    process.env.OPENAI_API_KEY ||
      savedKeys.openai ||
      process.env.OPENROUTER_API_KEY ||
      savedKeys.openrouter
  );

  if (hasRasterKey) {
    try {
      const item = await orchestrateMediaGeneration({
        prompt: `${cleanPrompt}. Clean editorial presentation photography or architectural illustration, refined lighting, zero text overlays, zero watermarks.`,
        request: {
          kind: 'image',
          aspectRatio: '4:3',
          enginePreference: 'auto',
          count: 1,
        },
        provider: params.provider ?? getAppSettings().selectedProvider,
        model: params.model ?? getAppSettings().selectedModel,
        quality: 'medium',
      });
      if (item?.url) {
        return {
          url: item.url,
          alt: item.title || cleanPrompt.slice(0, 80),
          engine: item.engine || 'ai-image',
        };
      }
    } catch {
      // Fall back to bespoke editorial SVG artwork below
    }
  }

  return {
    url: buildEditorialSlideVisualUrl(cleanPrompt, tplId),
    alt: cleanPrompt.slice(0, 80),
    engine: 'editorial-vector',
  };
}

export function normalizeImagePosition(raw: unknown, fallback: SlideImagePosition = 'right'): SlideImagePosition {
  if (raw === 'left' || raw === 'right' || raw === 'background' || raw === 'top') return raw;
  return fallback;
}

/**
 * Attaches crisp visuals to 'visual' slides (and any slide carrying an AI `imagePrompt`).
 * Uses up to 2 parallel native raster AI images when an image key is configured, and
 * template-harmonised editorial SVG art for remaining visual slots so generation stays fast.
 */
/**
 * Deterministic post-processing pass that guarantees every generated deck feels
 * natural and cohesive even on smaller/faster models (e.g. DeepSeek Flash):
 * - Strips redundant "Slide 2:", "Lesson 3:", "Part 1 -" prefixes.
 * - Removes repeated deck-topic echoes (e.g. "Learn English" / "Learning English")
 *   from middle slide titles when they appear repeatedly.
 * - Deduplicates identical titles.
 * - Fills missing speaker notes so Narrate mode reads every slide smoothly.
 */
export function polishDeckQuality(
  deck: SlideDeckDocument,
  topic: string,
  genre: SlideDeckGenre
): SlideDeckDocument {
  const topicClean = topic.replace(/^how\s+to\s+/i, '').trim();
  const topicPatterns: RegExp[] = [];
  if (topic.length >= 5) {
    topicPatterns.push(new RegExp(`\\s*[:\\-–—]\\s*${topic.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'i'));
    topicPatterns.push(new RegExp(`\\b(?:about|for|in)\\s+${topic.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'i'));
  }
  if (topicClean.length >= 4 && topicClean.toLowerCase() !== topic.toLowerCase()) {
    const escaped = topicClean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    topicPatterns.push(new RegExp(`\\s*[:\\-–—]\\s*${escaped}\\s*$`, 'i'));
    topicPatterns.push(new RegExp(`\\b(?:about|for|in|to|of)\\s+${escaped}\\s*$`, 'i'));
    topicPatterns.push(new RegExp(`\\b(?:learn|learning)\\s+${escaped}\\b`, 'i'));
  }

  const seenTitles = new Set<string>();
  const leadingWordCounts = new Map<string, number>();

  const polishedSlides = deck.slides.map((slide, idx) => {
    const isCover = idx === 0 && slide.layout === 'title';
    let nextTitle = (slide.title || '').trim();

    if (!isCover) {
      // Strip robotic prefixes like "Slide 2:", "Lesson 3 -", "Part 1:"
      nextTitle = nextTitle
        .replace(/^(?:slide|part|lesson|section|chapter)\s*\d*\s*[:\-–—]\s*/i, '')
        .trim();

      // Count how often this title echoes the topic phrase or repeats a leading verb
      const echoesTopic =
        topicPatterns.some((re) => re.test(nextTitle)) ||
        (topicClean.length >= 5 && nextTitle.toLowerCase().includes(topicClean.toLowerCase()));
      if (echoesTopic && deck.slides.length >= 4) {
        let stripped = nextTitle;
        for (const re of topicPatterns) {
          stripped = stripped.replace(re, '').trim();
        }
        stripped = stripped.replace(/[:\-–—,\s]+$/g, '').trim();
        if (stripped.split(/\s+/).length >= 2) {
          nextTitle = stripped.charAt(0).toUpperCase() + stripped.slice(1);
        }
      }

      // If a leading word like "Listen" repeats 3+ times across middle slides, strip it if remainder is meaningful
      const words = nextTitle.split(/\s+/);
      const firstWord = (words[0] || '').toLowerCase().replace(/[^a-z]/g, '');
      const count = (leadingWordCounts.get(firstWord) ?? 0) + 1;
      leadingWordCounts.set(firstWord, count);
      if (count >= 3 && words.length >= 3 && /^(listen|listening|learn|learning|practice|practicing|understand|understanding)$/i.test(firstWord)) {
        const rest = words.slice(1).join(' ').replace(/^(?:to|about|with|for|the|on|in)\s+/i, '').trim();
        if (rest.length >= 4) {
          nextTitle = rest.charAt(0).toUpperCase() + rest.slice(1);
        }
      }
    }

    if (!nextTitle) nextTitle = isCover ? deck.title : `Section ${idx}`;

    // Deduplicate identical titles across non-cover slides
    const key = nextTitle.toLowerCase();
    if (!isCover && seenTitles.has(key)) {
      nextTitle = `${nextTitle} (${idx + 1})`;
    }
    seenTitles.add(nextTitle.toLowerCase());

    // Ensure every slide has natural speaker notes for Narrate / Video mode
    let nextNotes = slide.notes?.trim();
    if (!nextNotes) {
      const firstBullet = slide.bullets?.[0]?.trim();
      nextNotes = isCover
        ? `Welcome to ${deck.title}. ${slide.subtitle || `Let's explore the key ideas step by step.`}`
        : firstBullet
          ? `${nextTitle}. ${firstBullet}`
          : `${nextTitle}. ${slide.subtitle || `Key takeaway for this ${genre === 'lesson' ? 'lesson' : 'section'}.`}`;
    }

    // Never mutate imported high-design OOXML slides
    if (slide.ooxmlScene?.elements?.length) {
      return {
        ...slide,
        notes: nextNotes,
      };
    }

    // Alignment & density guards so cards, columns, and tables never overflow or skew
    const bulletLimit = slide.layout === 'visual' ? 4 : 5;
    const nextBullets = Array.isArray(slide.bullets)
      ? slide.bullets
          .map((b) => b.trim())
          .filter(Boolean)
          .slice(0, bulletLimit)
          .map((b) => (b.length > 155 ? `${b.slice(0, 152).trimEnd()}…` : b))
      : slide.bullets;

    const cleanColumn = (col: NonNullable<SlideItem['columns']>[number]) => ({
      ...col,
      heading: col.heading.trim().slice(0, 56),
      points: (col.points ?? [])
        .map((p) => p.trim())
        .filter(Boolean)
        .slice(0, 4)
        .map((p) => (p.length > 115 ? `${p.slice(0, 112).trimEnd()}…` : p)),
    });
    const nextColumns: SlideItem['columns'] =
      Array.isArray(slide.columns) && slide.columns.length >= 2
        ? [cleanColumn(slide.columns[0]), cleanColumn(slide.columns[1])]
        : slide.columns;

    const nextMetrics = Array.isArray(slide.metrics)
      ? slide.metrics.slice(0, 4).map((m) => ({
          ...m,
          value: m.value.trim().slice(0, 18),
          label: m.label.trim().slice(0, 44),
          detail: m.detail ? m.detail.trim().slice(0, 76) : undefined,
        }))
      : slide.metrics;

    const nextTimeline = Array.isArray(slide.timeline)
      ? slide.timeline.slice(0, 5).map((t) => ({
          ...t,
          phase: t.phase.trim().slice(0, 22),
          title: t.title.trim().slice(0, 54),
          detail: t.detail.trim().slice(0, 110),
        }))
      : slide.timeline;

    const nextComparison = slide.comparison
      ? {
          ...slide.comparison,
          leftHeader: slide.comparison.leftHeader.trim().slice(0, 42),
          rightHeader: slide.comparison.rightHeader.trim().slice(0, 42),
          rows: slide.comparison.rows.slice(0, 5).map((r) => ({
            label: r.label.trim().slice(0, 34),
            left: r.left.trim().slice(0, 92),
            right: r.right.trim().slice(0, 92),
          })),
        }
      : slide.comparison;

    const nextDiagram = slide.diagram
      ? {
          ...slide.diagram,
          nodes: slide.diagram.nodes.slice(0, 5).map((n) => ({
            ...n,
            label: n.label.trim().slice(0, 40),
            detail: n.detail ? n.detail.trim().slice(0, 88) : undefined,
          })),
        }
      : slide.diagram;

    const nextTable = slide.table
      ? {
          ...slide.table,
          headers: slide.table.headers.slice(0, 5).map((h) => h.trim().slice(0, 36)),
          rows: slide.table.rows
            .slice(0, 7)
            .map((row) => row.slice(0, 5).map((cell) => cell.trim().slice(0, 64))),
        }
      : slide.table;

    return {
      ...slide,
      title: nextTitle,
      bullets: nextBullets,
      columns: nextColumns,
      metrics: nextMetrics,
      timeline: nextTimeline,
      comparison: nextComparison,
      diagram: nextDiagram,
      table: nextTable,
      notes: nextNotes,
    };
  });

  return {
    ...deck,
    slides: polishedSlides,
  };
}

export async function hydrateDeckSlideImages(
  deck: SlideDeckDocument,
  rawSlides: Array<Record<string, unknown>> | undefined,
  provider?: AIProviderId,
  model?: string
): Promise<SlideDeckDocument> {
  const savedKeys = getAppSettings().apiKeys;
  const hasRasterKey = Boolean(
    process.env.OPENAI_API_KEY ||
      savedKeys.openai ||
      process.env.OPENROUTER_API_KEY ||
      savedKeys.openrouter
  );

  let rasterBudget = hasRasterKey ? 2 : 0;

  const updatedSlides = await Promise.all(
    deck.slides.map(async (slide, idx) => {
      if (slide.image?.url) return slide;
      const raw = rawSlides?.[idx];
      const aiPrompt =
        typeof raw?.imagePrompt === 'string' && raw.imagePrompt.trim()
          ? raw.imagePrompt.trim()
          : '';
      const wantsVisual =
        slide.layout === 'visual' ||
        (slide.layout === 'title' && idx === 0) ||
        Boolean(aiPrompt);
      if (!wantsVisual) return slide;

      const visualPrompt = aiPrompt || `${deck.title}: ${slide.title}`;
      const pos = normalizeImagePosition(
        raw?.imagePosition,
        slide.layout === 'title' ? 'right' : idx % 2 === 1 ? 'right' : 'left'
      );

      if (rasterBudget > 0) {
        rasterBudget -= 1;
        const generated = await generateSlideImageWithAgent({
          prompt: visualPrompt,
          templateId: deck.templateId,
          provider,
          model,
        });
        return {
          ...slide,
          image: {
            url: generated.url,
            alt: generated.alt,
            prompt: visualPrompt,
            position: pos,
            fit: 'cover' as const,
          },
        };
      }

      // Free topic-matched photo fallback for DeepSeek / keyless setups
      const freePhoto = await fetchFreeWikimediaSlideImage(visualPrompt);
      if (freePhoto) {
        return {
          ...slide,
          image: {
            url: freePhoto.url,
            alt: freePhoto.alt,
            prompt: visualPrompt,
            position: pos,
            fit: 'cover' as const,
          },
        };
      }

      return {
        ...slide,
        image: {
          url: buildEditorialSlideVisualUrl(visualPrompt, deck.templateId),
          alt: slide.title,
          prompt: visualPrompt,
          position: pos,
          fit: 'cover' as const,
        },
      };
    })
  );

  return { ...deck, slides: updatedSlides };
}

