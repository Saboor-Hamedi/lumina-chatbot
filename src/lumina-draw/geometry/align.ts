import type { AlignMode, DrawElement } from '../types/draw';
import { syncBoundConnectors } from './arrows';
import { getElementBounds, getSelectionBounds, uid } from './math';

/** Expand a set of element IDs to include every member sharing any top-level groupId. */
export function expandGroupSelection(elements: DrawElement[], ids: string[]): string[] {
  const seedSet = new Set(ids);
  const groupKeys = new Set<string>();
  for (const el of elements) {
    if (seedSet.has(el.id) && el.groupIds && el.groupIds.length > 0) {
      el.groupIds.forEach((g) => groupKeys.add(g));
    }
  }
  if (groupKeys.size === 0) return ids;
  return elements
    .filter((el) => seedSet.has(el.id) || (el.groupIds ?? []).some((g) => groupKeys.has(g)))
    .map((el) => el.id);
}

export function groupElements(elements: DrawElement[], selectedIds: string[]): DrawElement[] {
  if (selectedIds.length < 2) return elements;
  const selSet = new Set(selectedIds);
  const groupId = `grp_${uid()}`;
  return elements.map((el) => {
    if (!selSet.has(el.id)) return el;
    const existing = el.groupIds ?? [];
    return { ...el, groupIds: [...existing, groupId], updatedAt: Date.now() };
  });
}

export function ungroupElements(elements: DrawElement[], selectedIds: string[]): DrawElement[] {
  if (selectedIds.length === 0) return elements;
  const selSet = new Set(selectedIds);
  const outerGroups = new Set<string>();
  for (const el of elements) {
    if (selSet.has(el.id) && el.groupIds && el.groupIds.length > 0) {
      outerGroups.add(el.groupIds[el.groupIds.length - 1]);
    }
  }
  if (outerGroups.size === 0) return elements;

  return elements.map((el) => {
    if (!el.groupIds || el.groupIds.length === 0) return el;
    const nextGroups = el.groupIds.filter((g) => !outerGroups.has(g));
    return { ...el, groupIds: nextGroups.length > 0 ? nextGroups : undefined, updatedAt: Date.now() };
  });
}

export function alignElements(
  elements: DrawElement[],
  selectedIds: string[],
  mode: AlignMode
): DrawElement[] {
  const targets = elements.filter((el) => selectedIds.includes(el.id) && !el.isLocked);
  if (targets.length < 2) return elements;

  const box = getSelectionBounds(targets);
  if (!box) return elements;

  const deltas = new Map<string, { dx: number; dy: number }>();

  if (mode === 'distH' && targets.length >= 3) {
    const sorted = [...targets].sort((a, b) => getElementBounds(a).x - getElementBounds(b).x);
    const firstB = getElementBounds(sorted[0]);
    const lastB = getElementBounds(sorted[sorted.length - 1]);
    const totalSpan = lastB.x + lastB.width - firstB.x;
    const sumWidths = sorted.reduce((acc, el) => acc + getElementBounds(el).width, 0);
    const gap = (totalSpan - sumWidths) / (sorted.length - 1);
    let cursor = firstB.x;
    sorted.forEach((el) => {
      const b = getElementBounds(el);
      deltas.set(el.id, { dx: cursor - b.x, dy: 0 });
      cursor += b.width + gap;
    });
  } else if (mode === 'distV' && targets.length >= 3) {
    const sorted = [...targets].sort((a, b) => getElementBounds(a).y - getElementBounds(b).y);
    const firstB = getElementBounds(sorted[0]);
    const lastB = getElementBounds(sorted[sorted.length - 1]);
    const totalSpan = lastB.y + lastB.height - firstB.y;
    const sumHeights = sorted.reduce((acc, el) => acc + getElementBounds(el).height, 0);
    const gap = (totalSpan - sumHeights) / (sorted.length - 1);
    let cursor = firstB.y;
    sorted.forEach((el) => {
      const b = getElementBounds(el);
      deltas.set(el.id, { dx: 0, dy: cursor - b.y });
      cursor += b.height + gap;
    });
  } else {
    for (const el of targets) {
      const b = getElementBounds(el);
      let dx = 0;
      let dy = 0;
      if (mode === 'left') dx = box.x - b.x;
      else if (mode === 'centerX') dx = box.x + box.width / 2 - (b.x + b.width / 2);
      else if (mode === 'right') dx = box.x + box.width - (b.x + b.width);
      else if (mode === 'top') dy = box.y - b.y;
      else if (mode === 'centerY') dy = box.y + box.height / 2 - (b.y + b.height / 2);
      else if (mode === 'bottom') dy = box.y + box.height - (b.y + b.height);
      deltas.set(el.id, { dx, dy });
    }
  }

  const changedIds = new Set(deltas.keys());
  const next = elements.map((el) => {
    const d = deltas.get(el.id);
    if (!d) return el;
    return { ...el, x: el.x + d.dx, y: el.y + d.dy, updatedAt: Date.now() };
  });

  return syncBoundConnectors(next, changedIds);
}
