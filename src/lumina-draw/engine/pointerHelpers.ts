import {
  expandGroupSelection,
  getContainedFrameElementIds,
} from '../geometry/align';
import { pickElementAtPoint } from '../geometry/hitTest';
import {
  getElementBounds,
  getElementCenter,
  getSelectionBounds,
  getSelectionHandles,
  randomSeed,
  uid,
} from '../geometry/math';
import type { Bounds, DrawElement, HandleId, Point, ToolId } from '../types/draw';

export type DragSession =
  | { mode: 'none' }
  | { mode: 'pan'; lastClientX: number; lastClientY: number }
  | { mode: 'pinch'; lastDist: number; lastMidX: number; lastMidY: number }
  | {
      mode: 'move';
      snapshot: DrawElement[];
      startScene: Point;
      startClientX: number;
      startClientY: number;
      didMove: boolean;
      pendingClickIds?: string[];
      altClone: boolean;
      origPositions: Map<string, { x: number; y: number }>;
      movingIds: Set<string>;
      origBox: Bounds;
    }
  | {
      mode: 'resize';
      snapshot: DrawElement[];
      handle: HandleId;
      origBox: Bounds;
      targetIds: string[];
      origMap: Map<string, DrawElement>;
    }
  | {
      mode: 'rotate';
      snapshot: DrawElement[];
      elementId: string;
      center: Point;
      startAngleOffset: number;
    }
  | { mode: 'endpoint'; snapshot: DrawElement[]; elementId: string; endKey: 'start' | 'end' }
  | { mode: 'curve'; snapshot: DrawElement[]; elementId: string }
  | {
      mode: 'marquee';
      startScene: Point;
      startClientX: number;
      startClientY: number;
      additive: boolean;
      baseSelected: string[];
    }
  | { mode: 'create'; snapshot: DrawElement[]; elementId: string; startScene: Point }
  | { mode: 'erase'; snapshot: DrawElement[]; markedIds: Set<string> }
  | { mode: 'laser' };

export function resolveHoverState(
  activeTool: ToolId,
  spacePressed: boolean,
  penOnlyDraw: boolean,
  pointerType: string,
  elements: DrawElement[],
  selectedIds: string[],
  scenePt: Point,
  zoom: number
): { cursor: string; hoveredId: string | null } {
  if (activeTool === 'hand' || spacePressed || (penOnlyDraw && pointerType === 'touch')) {
    return { cursor: 'grab', hoveredId: null };
  }
  if (activeTool === 'eraser') {
    const hit = pickElementAtPoint(elements, scenePt, 10 / zoom, []);
    return { cursor: 'cell', hoveredId: hit && !hit.isLocked ? hit.id : null };
  }
  if (activeTool !== 'select') {
    return { cursor: 'crosshair', hoveredId: null };
  }

  const selectedEls = elements.filter((el) => selectedIds.includes(el.id) && !el.isHidden);
  if (selectedEls.length > 0 && !selectedEls.some((el) => el.isLocked)) {
    const single = selectedEls.length === 1 ? selectedEls[0] : null;
    const bounds = single ? getElementBounds(single) : getSelectionBounds(selectedEls);
    if (bounds) {
      const isConn = single && (single.type === 'arrow' || single.type === 'line');
      const handles = getSelectionHandles(bounds, zoom, single?.angle ?? 0, isConn ? single : null);
      const hit = handles.find((h) => Math.hypot(scenePt.x - h.x, scenePt.y - h.y) <= 11 / zoom);
      if (hit) return { cursor: hit.cursor, hoveredId: null };
    }
  }

  const hovered = pickElementAtPoint(elements, scenePt, 8 / zoom, selectedIds);
  if (!hovered) return { cursor: 'default', hoveredId: null };
  return {
    cursor: hovered.isLocked ? 'pointer' : 'move',
    hoveredId: selectedIds.includes(hovered.id) ? null : hovered.id,
  };
}

export function hitTestSelectionHandle(
  selectedEls: DrawElement[],
  scenePt: Point,
  zoom: number,
  touchScale: number
): {
  id: HandleId;
  single: DrawElement | null;
  selBounds: NonNullable<ReturnType<typeof getSelectionBounds>>;
} | null {
  const single = selectedEls.length === 1 ? selectedEls[0] : null;
  const selBounds = single ? getElementBounds(single) : getSelectionBounds(selectedEls);
  if (!selBounds) return null;

  const isConn = single && (single.type === 'arrow' || single.type === 'line');
  const handles = getSelectionHandles(selBounds, zoom, single?.angle ?? 0, isConn ? single : null);
  const hit = handles.find(
    (h) => Math.hypot(scenePt.x - h.x, scenePt.y - h.y) <= (12 * touchScale) / zoom
  );
  if (!hit) return null;
  return { id: hit.id, single, selBounds };
}

/**
 * Duplicate a selection while remapping internal connector bindings & group IDs
 * so cloned connected diagrams keep their live arrows attached cleanly.
 */
export function cloneElementsPreserveBindings(
  elements: DrawElement[],
  selectedObjs: DrawElement[],
  offsetX = 0,
  offsetY = 0
): { nextElements: DrawElement[]; cloned: DrawElement[]; clonedIds: string[] } {
  const idMap = new Map<string, string>();
  const groupMap = new Map<string, string>();
  for (const el of selectedObjs) {
    idMap.set(el.id, uid());
    el.groupIds?.forEach((gid) => {
      if (!groupMap.has(gid)) groupMap.set(gid, `grp_${uid()}`);
    });
  }

  const cloned = selectedObjs.map((el) => ({
    ...el,
    id: idMap.get(el.id) ?? uid(),
    x: el.x + offsetX,
    y: el.y + offsetY,
    seed: randomSeed(),
    isLocked: false,
    points: el.points ? el.points.map((p) => ({ ...p })) : undefined,
    curvePoint: el.curvePoint ? { ...el.curvePoint } : el.curvePoint,
    startBinding:
      el.startBinding && idMap.has(el.startBinding.elementId)
        ? { ...el.startBinding, elementId: idMap.get(el.startBinding.elementId)! }
        : null,
    endBinding:
      el.endBinding && idMap.has(el.endBinding.elementId)
        ? { ...el.endBinding, elementId: idMap.get(el.endBinding.elementId)! }
        : null,
    groupIds: el.groupIds?.map((gid) => groupMap.get(gid) ?? gid),
    updatedAt: Date.now(),
  }));

  return {
    nextElements: [...elements, ...cloned],
    cloned,
    clonedIds: cloned.map((c) => c.id),
  };
}

export function resolveSelectPointerDown(params: {
  currentEls: DrawElement[];
  selectedIds: string[];
  editingGroupId?: string | null;
  scenePt: Point;
  clientX: number;
  clientY: number;
  shiftKey: boolean;
  altKey: boolean;
  deepSelectKey?: boolean;
  zoom: number;
  touchScale: number;
}): {
  drag: DragSession;
  nextSelectedIds?: string[];
  nextEditingGroupId?: string | null;
  nextLiveElements?: DrawElement[];
} {
  const {
    currentEls,
    selectedIds,
    editingGroupId = null,
    scenePt,
    clientX,
    clientY,
    shiftKey,
    altKey,
    deepSelectKey = false,
    zoom,
    touchScale,
  } = params;
  const selectedEls = currentEls.filter((el) => selectedIds.includes(el.id) && !el.isHidden);

  if (selectedEls.length > 0 && !selectedEls.some((el) => el.isLocked)) {
    const hitHandle = hitTestSelectionHandle(selectedEls, scenePt, zoom, touchScale);
    if (hitHandle) {
      if (hitHandle.id === 'curve' && hitHandle.single) {
        return { drag: { mode: 'curve', snapshot: currentEls, elementId: hitHandle.single.id } };
      }
      if ((hitHandle.id === 'start' || hitHandle.id === 'end') && hitHandle.single) {
        return {
          drag: {
            mode: 'endpoint',
            snapshot: currentEls,
            elementId: hitHandle.single.id,
            endKey: hitHandle.id,
          },
        };
      }
      if (hitHandle.id === 'rotate' && hitHandle.single) {
        const center = getElementCenter(hitHandle.single);
        return {
          drag: {
            mode: 'rotate',
            snapshot: currentEls,
            elementId: hitHandle.single.id,
            center,
            startAngleOffset:
              hitHandle.single.angle - Math.atan2(scenePt.y - center.y, scenePt.x - center.x),
          },
        };
      }
      return {
        drag: {
          mode: 'resize',
          snapshot: currentEls,
          handle: hitHandle.id,
          origBox: hitHandle.selBounds,
          targetIds: selectedEls.map((item) => item.id),
          origMap: new Map(selectedEls.map((item) => [item.id, item])),
        },
      };
    }
  }

  const tol = (8 * touchScale) / zoom;
  const hitEl = pickElementAtPoint(currentEls, scenePt, tol, selectedIds);

  if (hitEl) {
    // Exit group drill-in if clicking an element outside the active editingGroupId
    const nextEditingGroupId =
      editingGroupId && !hitEl.groupIds?.includes(editingGroupId) ? null : editingGroupId;

    // Ctrl/Cmd+Click directly deep-selects an individual member bypassing group expansion
    const hitGroupIds = deepSelectKey
      ? [hitEl.id]
      : expandGroupSelection(currentEls, [hitEl.id], nextEditingGroupId);
    const alreadyInSel = selectedIds.includes(hitEl.id);

    const nextSel = shiftKey
      ? alreadyInSel
        ? selectedIds.filter((id) => !hitGroupIds.includes(id))
        : Array.from(new Set([...selectedIds, ...hitGroupIds]))
      : alreadyInSel && !deepSelectKey
        ? expandGroupSelection(currentEls, selectedIds, nextEditingGroupId)
        : hitGroupIds;

    const pendingClickIds =
      !shiftKey && !deepSelectKey && alreadyInSel && nextSel.length > hitGroupIds.length
        ? hitGroupIds
        : undefined;

    const selObjs = currentEls.filter((el) => nextSel.includes(el.id) && !el.isHidden);
    if (selObjs.length > 0 && !selObjs.some((el) => el.isLocked)) {
      // Frame containment: dragging a Section Frame also moves unlocked elements physically inside it
      const selectedFrameIds = new Set(
        selObjs.filter((el) => el.type === 'frame').map((el) => el.id)
      );
      const containedIds =
        selectedFrameIds.size > 0
          ? getContainedFrameElementIds(currentEls, selectedFrameIds)
          : [];
      const moveTargetIdSet = new Set<string>([...nextSel, ...containedIds]);

      let workingEls = currentEls;
      let workingSel = nextSel;
      let movingIds = moveTargetIdSet;

      if (altKey) {
        const cloneObjs = workingEls.filter((el) => moveTargetIdSet.has(el.id));
        const cloned = cloneElementsPreserveBindings(workingEls, cloneObjs);
        workingEls = cloned.nextElements;
        // Select only the cloned versions of `nextSel` (or all if frame cloned)
        workingSel = cloned.clonedIds;
        movingIds = new Set(cloned.clonedIds);
      }

      const origPositions = new Map<string, { x: number; y: number }>();
      const movedTargets = workingEls.filter((el) => movingIds.has(el.id));
      movedTargets.forEach((el) => origPositions.set(el.id, { x: el.x, y: el.y }));

      // Use selected elements' bounds for snapping alignment guides cleanly
      const snapObjs = workingEls.filter((el) => workingSel.includes(el.id));

      return {
        nextSelectedIds: workingSel,
        nextEditingGroupId,
        nextLiveElements: altKey ? workingEls : undefined,
        drag: {
          mode: 'move',
          snapshot: currentEls,
          startScene: scenePt,
          startClientX: clientX,
          startClientY: clientY,
          didMove: false,
          pendingClickIds,
          altClone: altKey,
          origPositions,
          movingIds,
          origBox: getSelectionBounds(snapObjs) ??
            getSelectionBounds(movedTargets) ?? { x: 0, y: 0, width: 1, height: 1 },
        },
      };
    }

    return {
      drag: { mode: 'none' },
      nextSelectedIds: nextSel,
      nextEditingGroupId,
    };
  }

  return {
    nextSelectedIds: shiftKey ? undefined : [],
    nextEditingGroupId: null,
    drag: {
      mode: 'marquee',
      startScene: scenePt,
      startClientX: clientX,
      startClientY: clientY,
      additive: shiftKey,
      baseSelected: shiftKey ? selectedIds : [],
    },
  };
}
