/**
 * Smart 16:9 Spatial Layout Planner for Lumina Slides Agent
 *
 * Ensures agent-placed content, Mermaid diagrams, images, GIFs, videos,
 * labels, and 3D badges never overlap each other, clip off-canvas, or cover
 * the slide's title/header/footer safe zones.
 *
 * Logical 16:9 Safe Zones (percentages 0..100):
 * - Header / Title Zone:  x: 5..95,  y: 4..20
 * - Corner 3D/Logo Zone:  x: 83..95, y: 5..19
 * - Main Full Stage:      x: 5..95,  y: 22..88 (or y: 27..83 w/ subtitle + callout)
 * - Split Left (Text):    x: 5..48,  y: 22..86
 * - Split Right (Visual): x: 52..95, y: 22..86
 * - Footer Safe Zone:     y: 90..99 (never cover when footer is visible)
 *
 * Module guideline: Keep this file focused and strictly under 700 lines of code.
 */

import type { SlideItem, SlideOverlayElement } from '../../lumina-slides/slideTypes.ts';

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(n * 10) / 10));
}

function overlapArea(a: SlideOverlayElement, b: SlideOverlayElement): number {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.w, b.x + b.w);
  const y2 = Math.min(a.y + a.h, b.y + b.h);
  if (x2 <= x1 || y2 <= y1) return 0;
  return (x2 - x1) * (y2 - y1);
}

function isMajorVisual(ov: SlideOverlayElement): boolean {
  return (
    ov.kind === 'image' ||
    ov.kind === 'video' ||
    ov.kind === '3d-model' ||
    Boolean(ov.mermaid)
  );
}

function isCornerAccent(ov: SlideOverlayElement): boolean {
  return ov.kind === '3d-shape' || ov.kind === 'icon';
}

function slideHasMainBodyText(slide: SlideItem): boolean {
  return Boolean(
    (slide.bullets && slide.bullets.length > 0) ||
      (slide.columns && slide.columns.length > 0) ||
      (slide.metrics && slide.metrics.length > 0) ||
      (slide.timeline && slide.timeline.length > 0) ||
      (slide.comparison?.rows && slide.comparison.rows.length > 0) ||
      (slide.table?.rows && slide.table.rows.length > 0) ||
      slide.code?.code ||
      (slide.dialogue?.turns && slide.dialogue.turns.length > 0) ||
      slide.quiz?.question ||
      slide.quote?.text
  );
}

/**
 * Automatically snaps, clamps, and de-overlaps agent-placed overlays onto
 * balanced 16:9 presentation zones while leaving deliberate user positions intact.
 */
export function autoLayoutSlideOverlays(slide: SlideItem): SlideItem {
  if (!slide.overlays || slide.overlays.length === 0) return slide;
  // Never disturb imported full-fidelity OOXML slides unless a brand-new visual overlaps
  const safeTop = slide.hideTitle ? 5 : slide.subtitle ? 26 : 21;
  const safeBottom = slide.hideFooter ? 94 : slide.callout ? 82 : 89;
  const safeHeight = Math.max(24, safeBottom - safeTop);
  const hasBody = slideHasMainBodyText(slide);

  let changed = false;
  const next: SlideOverlayElement[] = slide.overlays.map((ov) => ({ ...ov }));

  // 1. Clamp every overlay cleanly inside slide margins & keep major visuals out of title/footer zones
  for (let i = 0; i < next.length; i++) {
    const ov = next[i];
    if (ov.behindText || ov.kind === 'freehand' || ov.kind === 'line' || ov.kind === 'arrow') {
      continue;
    }

    const origX = ov.x;
    const origY = ov.y;
    const origW = ov.w;
    const origH = ov.h;

    if (isCornerAccent(ov)) {
      // Keep decorative 3D shapes/icons from sitting on top of the main title text
      if (ov.x < 76 && ov.y < safeTop && ov.w <= 22 && ov.h <= 26) {
        ov.x = 84;
        ov.y = 5;
        ov.w = Math.min(12, ov.w);
        ov.h = Math.min(18, ov.h);
      }
    } else if (isMajorVisual(ov)) {
      const isFullBg = ov.w >= 96 && ov.h >= 96;
      if (!isFullBg) {
        if (ov.y < safeTop) {
          const shift = safeTop - ov.y;
          ov.y = safeTop;
          ov.h = Math.max(18, Math.min(ov.h, safeBottom - ov.y));
          void shift;
        }
        if (ov.y + ov.h > safeBottom) {
          ov.h = Math.max(18, safeBottom - ov.y);
        }
        // If slide has body text on the left and a large visual overlaps it, dock visual cleanly on the right
        if (hasBody && ov.x < 46 && ov.w >= 34 && !slide.ooxmlScene) {
          ov.x = 52;
          ov.w = 43;
          ov.y = safeTop;
          ov.h = Math.min(safeHeight, 62);
        }
      }
    }

    // Global canvas bounds clamp
    ov.w = clamp(ov.w, 3, 100);
    ov.h = clamp(ov.h, 2.5, 100);
    ov.x = clamp(ov.x, 0, Math.max(0, 100 - ov.w));
    ov.y = clamp(ov.y, 0, Math.max(0, 100 - ov.h));

    if (ov.x !== origX || ov.y !== origY || ov.w !== origW || ov.h !== origH) {
      changed = true;
    }
  }

  // 2. If 2+ non-fullscreen major visuals (diagram + image/GIF/video) overlap significantly, tile them cleanly side-by-side
  const majorIndices = next
    .map((ov, i) => ({ ov, i }))
    .filter(({ ov }) => isMajorVisual(ov) && !ov.behindText && !(ov.w >= 96 && ov.h >= 96))
    .map(({ i }) => i);

  if (majorIndices.length >= 2) {
    let hasCollision = false;
    for (let a = 0; a < majorIndices.length; a++) {
      for (let b = a + 1; b < majorIndices.length; b++) {
        const oa = next[majorIndices[a]];
        const ob = next[majorIndices[b]];
        const minArea = Math.min(oa.w * oa.h, ob.w * ob.h);
        if (minArea > 0 && overlapArea(oa, ob) / minArea > 0.22) {
          hasCollision = true;
          break;
        }
      }
      if (hasCollision) break;
    }

    if (hasCollision) {
      const count = majorIndices.length;
      const gap = 3;
      const totalW = 90;
      const eachW = (totalW - gap * (count - 1)) / count;
      const startX = hasBody ? 51 : 5;
      const availW = hasBody ? 44 : totalW;
      const slotW = (availW - gap * (count - 1)) / count;
      const h = Math.min(safeHeight, 62);
      majorIndices.forEach((idx, pos) => {
        next[idx] = {
          ...next[idx],
          x: clamp(startX + pos * (slotW + gap), 3, 97),
          y: safeTop,
          w: clamp(hasBody ? slotW : eachW, 12, 92),
          h: clamp(h, 20, safeHeight),
        };
      });
      changed = true;
    }
  }

  return changed ? { ...slide, overlays: next } : slide;
}
