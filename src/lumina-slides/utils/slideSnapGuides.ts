/**
 * Smart Magnetic Snap Guides Engine
 * Shared by both native SlideCanvas overlays and OOXML exact-position shapes.
 * Computes magnetic alignment against canvas center (50%), safe margins (4%, 96%),
 * and sibling element edges/centers, returning snapped coordinates + visual guide lines.
 *
 * Module guideline: Keep this file focused and strictly under 700 lines of code.
 */

export interface SnapRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SnapGuideLine {
  axis: 'x' | 'y';
  pos: number; // 0..100 percentage of slide width/height
  kind: 'center' | 'margin' | 'sibling';
}

interface SnapTarget {
  value: number;
  kind: 'center' | 'margin' | 'sibling';
}

export interface ComputeSnapResult {
  x: number;
  y: number;
  guides: SnapGuideLine[];
}

export function computeSlideSnap(
  moving: SnapRect,
  siblings: SnapRect[],
  options: { threshold?: number; disabled?: boolean } = {}
): ComputeSnapResult {
  const threshold = options.threshold ?? 1.25;
  if (options.disabled) {
    return { x: moving.x, y: moving.y, guides: [] };
  }

  const xTargets: SnapTarget[] = [
    { value: 50, kind: 'center' },
    { value: 4, kind: 'margin' },
    { value: 96, kind: 'margin' },
  ];
  const yTargets: SnapTarget[] = [
    { value: 50, kind: 'center' },
    { value: 4, kind: 'margin' },
    { value: 96, kind: 'margin' },
  ];

  for (const sib of siblings) {
    xTargets.push(
      { value: sib.x, kind: 'sibling' },
      { value: sib.x + sib.w / 2, kind: 'sibling' },
      { value: sib.x + sib.w, kind: 'sibling' }
    );
    yTargets.push(
      { value: sib.y, kind: 'sibling' },
      { value: sib.y + sib.h / 2, kind: 'sibling' },
      { value: sib.y + sib.h, kind: 'sibling' }
    );
  }

  // Test moving left, center, and right edges against vertical targets
  const xAnchors = [
    { offset: 0, edge: moving.x },
    { offset: moving.w / 2, edge: moving.x + moving.w / 2 },
    { offset: moving.w, edge: moving.x + moving.w },
  ];

  let bestDx = Infinity;
  let bestX = moving.x;
  let xGuide: SnapGuideLine | null = null;

  for (const anchor of xAnchors) {
    for (const target of xTargets) {
      const dist = Math.abs(anchor.edge - target.value);
      if (dist <= threshold && dist < bestDx) {
        bestDx = dist;
        bestX = target.value - anchor.offset;
        xGuide = { axis: 'x', pos: target.value, kind: target.kind };
      }
    }
  }

  // Test moving top, middle, and bottom edges against horizontal targets
  const yAnchors = [
    { offset: 0, edge: moving.y },
    { offset: moving.h / 2, edge: moving.y + moving.h / 2 },
    { offset: moving.h, edge: moving.y + moving.h },
  ];

  let bestDy = Infinity;
  let bestY = moving.y;
  let yGuide: SnapGuideLine | null = null;

  for (const anchor of yAnchors) {
    for (const target of yTargets) {
      const dist = Math.abs(anchor.edge - target.value);
      if (dist <= threshold && dist < bestDy) {
        bestDy = dist;
        bestY = target.value - anchor.offset;
        yGuide = { axis: 'y', pos: target.value, kind: target.kind };
      }
    }
  }

  const guides: SnapGuideLine[] = [];
  if (xGuide) guides.push(xGuide);
  if (yGuide) guides.push(yGuide);

  return {
    x: Math.round(bestX * 10) / 10,
    y: Math.round(bestY * 10) / 10,
    guides,
  };
}
