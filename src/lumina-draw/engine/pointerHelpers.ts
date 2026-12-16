import {
  getElementBounds,
  getSelectionBounds,
  getSelectionHandles,
  hitTestElement,
  randomSeed,
  uid,
} from '../geometry/math';
import type { DrawElement, HandleId, Point, ToolId } from '../types/draw';

export function resolveHoverCursor(
  activeTool: ToolId,
  spacePressed: boolean,
  penOnlyDraw: boolean,
  pointerType: string,
  elements: DrawElement[],
  selectedIds: string[],
  scenePt: Point,
  zoom: number
): string {
  if (activeTool === 'hand' || spacePressed || (penOnlyDraw && pointerType === 'touch')) {
    return 'grab';
  }
  if (activeTool === 'eraser') return 'cell';
  if (activeTool !== 'select') return 'crosshair';

  const selectedEls = elements.filter((el) => selectedIds.includes(el.id));
  if (selectedEls.length > 0 && !selectedEls.some((el) => el.isLocked)) {
    const single = selectedEls.length === 1 ? selectedEls[0] : null;
    const bounds = single ? getElementBounds(single) : getSelectionBounds(selectedEls);
    if (bounds) {
      const isConn = single && (single.type === 'arrow' || single.type === 'line');
      const handles = getSelectionHandles(bounds, zoom, single?.angle ?? 0, isConn ? single : null);
      const hit = handles.find((h) => Math.hypot(scenePt.x - h.x, scenePt.y - h.y) <= 10 / zoom);
      if (hit) return hit.cursor;
    }
  }

  const hoverAny = elements.some((el) => hitTestElement(el, scenePt, 8 / zoom));
  return hoverAny ? 'move' : 'default';
}

export function hitTestSelectionHandle(
  selectedEls: DrawElement[],
  scenePt: Point,
  zoom: number,
  touchScale: number
): { id: HandleId; single: DrawElement | null; selBounds: NonNullable<ReturnType<typeof getSelectionBounds>> } | null {
  const single = selectedEls.length === 1 ? selectedEls[0] : null;
  const selBounds = single ? getElementBounds(single) : getSelectionBounds(selectedEls);
  if (!selBounds) return null;

  const isConn = single && (single.type === 'arrow' || single.type === 'line');
  const handles = getSelectionHandles(selBounds, zoom, single?.angle ?? 0, isConn ? single : null);
  const hit = handles.find((h) => Math.hypot(scenePt.x - h.x, scenePt.y - h.y) <= (11 * touchScale) / zoom);
  if (!hit) return null;
  return { id: hit.id, single, selBounds };
}

export function cloneElementsForAltDrag(
  elements: DrawElement[],
  selectedObjs: DrawElement[]
): { nextElements: DrawElement[]; clonedIds: string[] } {
  const clones = selectedObjs.map((el) => ({
    ...el,
    id: uid(),
    seed: randomSeed(),
    points: el.points ? el.points.map((p) => ({ ...p })) : undefined,
    startBinding: null,
    endBinding: null,
    groupIds: undefined,
    updatedAt: Date.now(),
  }));
  return {
    nextElements: [...elements, ...clones],
    clonedIds: clones.map((c) => c.id),
  };
}
