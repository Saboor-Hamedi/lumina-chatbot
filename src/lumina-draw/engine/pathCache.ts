import { createRng } from '../geometry/math';
import type { DrawElement, Point, RoughnessLevel } from '../types/draw';
import { buildInkPath2D, buildInkRibbonOutline } from './inkSmoothing';

export interface CachedStrokeGeometry {
  inkPath?: Path2D | null;
  inkOutline?: Point[];
  hatchSegments?: [number, number, number, number][];
}

/**
 * WeakMap keyed by immutable DrawElement object identity:
 * - Zero manual invalidation (new object created on edit -> cache miss once, then cached)
 * - Zero memory leaks (removed/undone elements are garbage-collected cleanly)
 */
const elementGeoCache = new WeakMap<DrawElement, CachedStrokeGeometry>();

export function getCachedInkData(el: DrawElement): { outline: Point[]; path: Path2D | null } {
  let cached = elementGeoCache.get(el);
  if (cached?.inkOutline) {
    return { outline: cached.inkOutline, path: cached.inkPath ?? null };
  }
  const outline = buildInkRibbonOutline(
    el.points ?? [],
    el.pressures,
    el.strokeWidth,
    el.x,
    el.y
  );
  const path = buildInkPath2D(outline);
  cached = { ...(cached ?? {}), inkOutline: outline, inkPath: path };
  elementGeoCache.set(el, cached);
  return { outline, path };
}

export function getCachedHatchSegments(
  el: DrawElement
): [number, number, number, number][] {
  let cached = elementGeoCache.get(el);
  if (cached?.hatchSegments) return cached.hatchSegments;

  const rng = createRng(el.seed + 7919);
  const segs: [number, number, number, number][] = [];
  const gap = Math.max(7, el.strokeWidth * 3.4);
  const diag = el.width + el.height;

  for (let offset = -diag; offset <= diag; offset += gap) {
    const jitter = el.roughness === 0 ? 0 : (rng() - 0.5) * el.roughness * 1.8;
    segs.push([el.x + offset + jitter, el.y + el.height + 6, el.x + offset + el.height, el.y - 6]);
  }

  if (el.fillStyle === 'cross-hatch') {
    for (let offset = -diag; offset <= diag; offset += gap) {
      const jitter = el.roughness === 0 ? 0 : (rng() - 0.5) * el.roughness * 1.8;
      segs.push([el.x + offset, el.y - 6, el.x + offset + el.height + jitter, el.y + el.height + 6]);
    }
  }

  cached = { ...(cached ?? {}), hatchSegments: segs };
  elementGeoCache.set(el, cached);
  return segs;
}

export function buildRoughSegmentCoords(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  roughness: RoughnessLevel,
  rng: () => number
): { mx: number; my: number; sx: number; sy: number; ex: number; ey: number } {
  const len = Math.hypot(x2 - x1, y2 - y1);
  const maxOffset = Math.min(roughness * 1.9, Math.max(0.4, len * 0.018));
  const j = (scale = 1) => (rng() - 0.5) * 2 * maxOffset * scale;
  return {
    sx: x1 + j(0.45),
    sy: y1 + j(0.45),
    mx: (x1 + x2) / 2 + j(1.1),
    my: (y1 + y2) / 2 + j(1.1),
    ex: x2 + j(0.45),
    ey: y2 + j(0.45),
  };
}
