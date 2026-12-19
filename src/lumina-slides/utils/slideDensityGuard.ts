import { makeSlideId, type SlideItem } from '../slideTypes';

export interface SlideDensityStatus {
  isDense: boolean;
  reason?: string;
  wordCount: number;
  canSplit: boolean;
}

function countWords(text?: string): number {
  if (!text) return 0;
  return text
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
}

/**
 * Quietly inspects a slide for genuine overcrowding so users are only nudged
 * when a slide truly risks hurting readability on stage or in PDF/PPTX export.
 */
export function analyzeSlideDensity(slide: SlideItem): SlideDensityStatus {
  let words = countWords(slide.title) + countWords(slide.subtitle) + countWords(slide.callout);
  const bullets = slide.bullets ?? [];
  for (const b of bullets) words += countWords(b);

  if (slide.columns) {
    for (const col of slide.columns) {
      words += countWords(col.heading);
      for (const p of col.points) words += countWords(p);
    }
  }
  if (slide.timeline) {
    for (const step of slide.timeline) {
      words += countWords(step.title) + countWords(step.detail);
    }
  }
  if (slide.comparison) {
    for (const row of slide.comparison.rows) {
      words += countWords(row.label) + countWords(row.left) + countWords(row.right);
    }
  }
  if (slide.quote) {
    words += countWords(slide.quote.text);
  }

  const maxBulletChars = bullets.reduce((m, b) => Math.max(m, b.length), 0);

  if (bullets.length >= 6) {
    return {
      isDense: true,
      reason: `${bullets.length} bullets — reads cleaner split across 2 slides`,
      wordCount: words,
      canSplit: true,
    };
  }

  if (bullets.length >= 4 && words >= 95) {
    return {
      isDense: true,
      reason: `${words} words on one slide — split or tighten for clarity`,
      wordCount: words,
      canSplit: true,
    };
  }

  if (slide.columns && (slide.columns[0].points.length >= 5 || slide.columns[1].points.length >= 5)) {
    return {
      isDense: true,
      reason: 'Dense two-column list — split or tighten',
      wordCount: words,
      canSplit: true,
    };
  }

  if (slide.comparison && slide.comparison.rows.length >= 6 && words >= 105) {
    return {
      isDense: true,
      reason: 'Dense comparison table — split into two focused tables',
      wordCount: words,
      canSplit: true,
    };
  }

  if (words >= 120 || maxBulletChars >= 165) {
    return {
      isDense: true,
      reason: `${words} words — consider tightening copy`,
      wordCount: words,
      canSplit: bullets.length >= 2 || Boolean(slide.columns) || Boolean(slide.comparison),
    };
  }

  return {
    isDense: false,
    wordCount: words,
    canSplit: false,
  };
}

/**
 * Deterministic 1-click Auto-Split: divides an overcrowded slide cleanly into two
 * balanced companion slides without requiring an LLM round-trip.
 */
export function splitDenseSlide(slide: SlideItem): [SlideItem, SlideItem] {
  const baseTitle = slide.title.replace(/\s*\(Part\s*\d+\)\s*$/i, '').trim();

  if (slide.bullets && slide.bullets.length >= 2) {
    const mid = Math.ceil(slide.bullets.length / 2);
    const first: SlideItem = {
      ...slide,
      title: `${baseTitle} (1/2)`,
      bullets: slide.bullets.slice(0, mid),
      callout: undefined,
    };
    const second: SlideItem = {
      ...slide,
      id: makeSlideId('slide'),
      section: undefined,
      title: `${baseTitle} (2/2)`,
      bullets: slide.bullets.slice(mid),
      image: slide.image?.position === 'background' ? slide.image : undefined,
      layout: slide.layout === 'visual' ? 'bullets' : slide.layout,
    };
    return [first, second];
  }

  if (slide.columns) {
    const [colA, colB] = slide.columns;
    const first: SlideItem = {
      ...slide,
      layout: 'bullets',
      title: `${baseTitle}: ${colA.heading}`,
      bullets: colA.points,
      columns: undefined,
    };
    const second: SlideItem = {
      ...slide,
      id: makeSlideId('slide'),
      section: undefined,
      layout: 'bullets',
      title: `${baseTitle}: ${colB.heading}`,
      bullets: colB.points,
      columns: undefined,
    };
    return [first, second];
  }

  if (slide.comparison && slide.comparison.rows.length >= 2) {
    const mid = Math.ceil(slide.comparison.rows.length / 2);
    const first: SlideItem = {
      ...slide,
      title: `${baseTitle} (1/2)`,
      comparison: {
        ...slide.comparison,
        rows: slide.comparison.rows.slice(0, mid),
      },
    };
    const second: SlideItem = {
      ...slide,
      id: makeSlideId('slide'),
      section: undefined,
      title: `${baseTitle} (2/2)`,
      comparison: {
        ...slide.comparison,
        rows: slide.comparison.rows.slice(mid),
      },
    };
    return [first, second];
  }

  // Fallback split: duplicate structure as a clean follow-up slide
  const first: SlideItem = { ...slide, title: `${baseTitle} (1/2)` };
  const second: SlideItem = {
    ...slide,
    id: makeSlideId('slide'),
    section: undefined,
    title: `${baseTitle} (2/2)`,
    bullets: slide.callout ? [slide.callout] : ['Continue key takeaways and next actions.'],
    callout: undefined,
  };
  return [first, second];
}
