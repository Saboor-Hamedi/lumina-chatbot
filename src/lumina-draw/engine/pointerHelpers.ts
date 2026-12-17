import { DEFAULT_STYLE } from '../constants/defaults';
import {
  expandGroupSelection,
  getContainedFrameElementIds,
} from '../geometry/align';
import {
  type AnchorPortId,
  getShapeQuickPorts,
  isBindableForQuickLink,
} from '../geometry/arrows';
import { elementIntersectsRect, pickElementAtPoint } from '../geometry/hitTest';
import {
  getElementBounds,
  getElementCenter,
  getSelectionBounds,
  getSelectionHandles,
  randomSeed,
  rotatePoint,
  uid,
} from '../geometry/math';
import { createElementFromStyle } from './dragTransforms';
import type { Bounds, DrawElement, HandleId, Point, StyleConfig, ToolId } from '../types/draw';

export interface HoveredQuickPort {
  elementId: string;
  portId: AnchorPortId;
}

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
      isTouch?: boolean;
      isModifierClick?: boolean;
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
      targetIds: string[];
      origMap: Map<string, DrawElement>;
      center: Point;
      startPointerAngle: number;
      singleOrigAngle: number | null;
    }
  | { mode: 'endpoint'; snapshot: DrawElement[]; elementId: string; endKey: 'start' | 'end' }
  | { mode: 'curve'; snapshot: DrawElement[]; elementId: string }
  | { mode: 'waypoint'; snapshot: DrawElement[]; elementId: string; waypointIndex: number }
  | {
      mode: 'marquee';
      startScene: Point;
      startClientX: number;
      startClientY: number;
      isTouch?: boolean;
      additive: boolean;
      baseSelected: string[];
    }
  | {
      mode: 'create';
      snapshot: DrawElement[];
      elementId: string;
      startScene: Point;
      fromQuickLink?: boolean;
      quickLinkSourceId?: string;
      quickLinkPortId?: AnchorPortId;
    }
  | { mode: 'erase'; snapshot: DrawElement[]; markedIds: Set<string>; touchScale?: number }
  | { mode: 'laser' };

const CORNER_HANDLE_IDS = new Set<HandleId>(['nw', 'ne', 'se', 'sw']);
export const ROTATE_CURSOR = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='20' height='20' viewBox='0 0 24 24' fill='none' stroke='%230f172a' stroke-width='2.4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8'/%3E%3Cpath d='M21 3v5h-5'/%3E%3C/svg%3E") 10 10, grab`;

/**
 * Figma-style corner rotation zone: hovering slightly outside any corner handle
 * (`nw`, `ne`, `se`, `sw`) of a single shape or multi-selection/group triggers rotation.
 */
function isPointInCornerRotateZone(
  bounds: Bounds,
  angle: number,
  handles: ReturnType<typeof getSelectionHandles>,
  scenePt: Point,
  zoom: number,
  touchScale = 1
): boolean {
  const cx = bounds.x + bounds.width / 2;
  const cy = bounds.y + bounds.height / 2;
  const localPt = angle ? rotatePoint(scenePt, { x: cx, y: cy }, -angle) : scenePt;
  const pad = 5 / zoom;
  const insideBox =
    localPt.x >= bounds.x - pad &&
    localPt.x <= bounds.x + bounds.width + pad &&
    localPt.y >= bounds.y - pad &&
    localPt.y <= bounds.y + bounds.height + pad;
  if (insideBox) return false;

  const innerR = (11 * touchScale) / zoom;
  const outerR = (27 * touchScale) / zoom;
  for (const h of handles) {
    if (!CORNER_HANDLE_IDS.has(h.id)) continue;
    const dist = Math.hypot(scenePt.x - h.x, scenePt.y - h.y);
    if (dist > innerR && dist <= outerR) return true;
  }
  return false;
}

export function hitTestQuickPort(
  selectedEls: DrawElement[],
  scenePt: Point,
  zoom: number,
  touchScale = 1
) {
  if (selectedEls.length !== 1) return null;
  const single = selectedEls[0];
  if (!isBindableForQuickLink(single)) return null;
  const ports = getShapeQuickPorts(single, 14 / zoom, 6);
  const hitRadius = (11 * touchScale) / zoom;
  for (const port of ports) {
    if (Math.hypot(scenePt.x - port.x, scenePt.y - port.y) <= hitRadius) {
      return { element: single, port };
    }
  }
  return null;
}

export function resolveHoverState(
  activeTool: ToolId,
  spacePressed: boolean,
  penOnlyDraw: boolean,
  pointerType: string,
  elements: DrawElement[],
  selectedIds: string[],
  scenePt: Point,
  zoom: number
): { cursor: string; hoveredId: string | null; hoveredQuickPort: HoveredQuickPort | null } {
  if (activeTool === 'hand' || spacePressed || (penOnlyDraw && pointerType === 'touch')) {
    return { cursor: 'grab', hoveredId: null, hoveredQuickPort: null };
  }
  if (activeTool === 'eraser') {
    const hit = pickElementAtPoint(elements, scenePt, 10 / zoom, []);
    return { cursor: 'cell', hoveredId: hit && !hit.isLocked ? hit.id : null, hoveredQuickPort: null };
  }
  if (activeTool !== 'select') {
    return { cursor: 'crosshair', hoveredId: null, hoveredQuickPort: null };
  }

  const selectedEls = elements.filter((el) => selectedIds.includes(el.id) && !el.isHidden);
  if (selectedEls.length > 0 && !selectedEls.some((el) => el.isLocked)) {
    const single = selectedEls.length === 1 ? selectedEls[0] : null;
    const bounds = single ? getElementBounds(single) : getSelectionBounds(selectedEls);
    if (bounds) {
      const isConn = single && (single.type === 'arrow' || single.type === 'line');
      const handles = getSelectionHandles(bounds, zoom, single?.angle ?? 0, isConn ? single : null);
      const hit = handles.find((h) => Math.hypot(scenePt.x - h.x, scenePt.y - h.y) <= 11 / zoom);
      if (hit) {
        return {
          cursor: hit.id === 'rotate' ? ROTATE_CURSOR : hit.cursor,
          hoveredId: null,
          hoveredQuickPort: null,
        };
      }

      const quickHit = hitTestQuickPort(selectedEls, scenePt, zoom, 1);
      if (quickHit) {
        return {
          cursor: 'crosshair',
          hoveredId: null,
          hoveredQuickPort: { elementId: quickHit.element.id, portId: quickHit.port.id },
        };
      }

      if (!isConn && isPointInCornerRotateZone(bounds, single?.angle ?? 0, handles, scenePt, zoom, 1)) {
        return { cursor: ROTATE_CURSOR, hoveredId: null, hoveredQuickPort: null };
      }
    }
  }

  const hovered = pickElementAtPoint(elements, scenePt, 8 / zoom, selectedIds);
  if (!hovered) return { cursor: 'default', hoveredId: null, hoveredQuickPort: null };
  return {
    cursor: hovered.isLocked ? 'pointer' : 'move',
    hoveredId: selectedIds.includes(hovered.id) ? null : hovered.id,
    hoveredQuickPort: null,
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
  const hitRadius = (12 * touchScale) / zoom;
  let bestHandle: (typeof handles)[number] | null = null;
  let bestDist = hitRadius;
  for (const h of handles) {
    const dist = Math.hypot(scenePt.x - h.x, scenePt.y - h.y);
    if (dist <= bestDist) {
      bestDist = dist;
      bestHandle = h;
    }
  }
  if (bestHandle) return { id: bestHandle.id, single, selBounds };

  // Quick-connect ports on a single shape take precedence over corner-outer rotation when shapes are small
  if (hitTestQuickPort(selectedEls, scenePt, zoom, touchScale)) {
    return null;
  }

  if (!isConn && isPointInCornerRotateZone(selBounds, single?.angle ?? 0, handles, scenePt, zoom, touchScale)) {
    return { id: 'rotate', single, selBounds };
  }

  return null;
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
    waypoints: el.waypoints ? el.waypoints.map((p) => ({ ...p })) : undefined,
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
  styleConfig?: StyleConfig;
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
    styleConfig = DEFAULT_STYLE,
  } = params;
  const ctrlKey = deepSelectKey;
  const tol = (8 * touchScale) / zoom;
  const selectedEls = currentEls.filter((el) => selectedIds.includes(el.id) && !el.isHidden);

  if (selectedEls.length > 0 && !selectedEls.some((el) => el.isLocked) && !ctrlKey) {
    const directUnselectedHit = shiftKey
      ? (() => {
          const candidate = pickElementAtPoint(currentEls, scenePt, tol, selectedIds);
          return candidate && !selectedIds.includes(candidate.id) ? candidate : null;
        })()
      : null;

    const hitHandle = directUnselectedHit
      ? null
      : hitTestSelectionHandle(selectedEls, scenePt, zoom, touchScale);
    if (hitHandle) {
      if (hitHandle.id.startsWith('wp:') && hitHandle.single) {
        const wpIdx = Number(hitHandle.id.slice(3));
        return {
          drag: {
            mode: 'waypoint',
            snapshot: currentEls,
            elementId: hitHandle.single.id,
            waypointIndex: Number.isFinite(wpIdx) ? wpIdx : 0,
          },
        };
      }
      if (hitHandle.id.startsWith('addwp:') && hitHandle.single) {
        const segIdx = Number(hitHandle.id.slice(6));
        const el = hitHandle.single;
        const pts = el.points ?? [];
        const existingWps =
          el.waypoints && el.waypoints.length > 0
            ? el.waypoints.map((p) => ({ ...p }))
            : pts.length > 2
              ? pts.slice(1, -1).map((p) => ({ ...p }))
              : [];
        const insertIdx = Math.max(0, Math.min(existingWps.length, Number.isFinite(segIdx) ? segIdx : 0));
        const relPt = { x: scenePt.x - el.x, y: scenePt.y - el.y };
        const nextWps = [...existingWps.slice(0, insertIdx), relPt, ...existingWps.slice(insertIdx)];
        const startPt = pts[0] ?? { x: 0, y: 0 };
        const endPt = pts[pts.length - 1] ?? { x: 0, y: 0 };
        const nextLive = currentEls.map((item) =>
          item.id === el.id
            ? {
                ...item,
                curvePoint: null,
                waypoints: nextWps,
                points: [startPt, ...nextWps, endPt],
                updatedAt: Date.now(),
              }
            : item
        );
        return {
          nextLiveElements: nextLive,
          drag: {
            mode: 'waypoint',
            snapshot: currentEls,
            elementId: el.id,
            waypointIndex: insertIdx,
          },
        };
      }
      if (hitHandle.id === 'curve' && hitHandle.single) {
        if (altKey) {
          const el = hitHandle.single;
          const pts = el.points ?? [];
          const relPt = { x: scenePt.x - el.x, y: scenePt.y - el.y };
          const startPt = pts[0] ?? { x: 0, y: 0 };
          const endPt = pts[pts.length - 1] ?? { x: 0, y: 0 };
          const nextLive = currentEls.map((item) =>
            item.id === el.id
              ? {
                  ...item,
                  elbowed: false,
                  curvePoint: null,
                  waypoints: [relPt],
                  points: [startPt, relPt, endPt],
                  updatedAt: Date.now(),
                }
              : item
          );
          return {
            nextLiveElements: nextLive,
            drag: {
              mode: 'waypoint',
              snapshot: currentEls,
              elementId: el.id,
              waypointIndex: 0,
            },
          };
        }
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
      if (hitHandle.id === 'rotate') {
        const center = hitHandle.single
          ? getElementCenter(hitHandle.single)
          : {
              x: hitHandle.selBounds.x + hitHandle.selBounds.width / 2,
              y: hitHandle.selBounds.y + hitHandle.selBounds.height / 2,
            };
        const targetIds = selectedEls.map((item) => item.id);
        const origMap = new Map(selectedEls.map((item) => [item.id, item]));
        return {
          drag: {
            mode: 'rotate',
            snapshot: currentEls,
            targetIds,
            origMap,
            center,
            startPointerAngle: Math.atan2(scenePt.y - center.y, scenePt.x - center.x),
            singleOrigAngle: hitHandle.single ? hitHandle.single.angle : null,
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

    const quickHit = shiftKey ? null : hitTestQuickPort(selectedEls, scenePt, zoom, touchScale);
    if (quickHit) {
      const arrowEl = createElementFromStyle(
        'arrow',
        quickHit.port.perimeterX,
        quickHit.port.perimeterY,
        styleConfig
      );
      arrowEl.startBinding = {
        elementId: quickHit.element.id,
        focus: quickHit.port.focus,
        gap: 6,
      };
      arrowEl.points = [
        { x: 0, y: 0 },
        { x: 0, y: 0 },
      ];
      return {
        nextLiveElements: [...currentEls, arrowEl],
        nextSelectedIds: [],
        nextEditingGroupId: null,
        drag: {
          mode: 'create',
          snapshot: currentEls,
          elementId: arrowEl.id,
          startScene: { x: quickHit.port.perimeterX, y: quickHit.port.perimeterY },
          fromQuickLink: true,
          quickLinkSourceId: quickHit.element.id,
          quickLinkPortId: quickHit.port.id,
        },
      };
    }
  }

  const hitEl = pickElementAtPoint(currentEls, scenePt, tol, selectedIds);

  if (hitEl) {
    // Exit group drill-in if clicking an element outside the active editingGroupId
    const nextEditingGroupId =
      editingGroupId && !hitEl.groupIds?.includes(editingGroupId) ? null : editingGroupId;

    const hitGroupIds = expandGroupSelection(currentEls, [hitEl.id], nextEditingGroupId);
    const alreadyInSel = selectedIds.includes(hitEl.id);
    const isModifierClick = ctrlKey || shiftKey;

    let nextSel: string[];
    if (ctrlKey) {
      // Ctrl/Cmd + Click: toggle this shape/group in or out of the multi-selection
      nextSel = alreadyInSel
        ? selectedIds.filter((id) => !hitGroupIds.includes(id))
        : Array.from(new Set([...selectedIds, ...hitGroupIds]));
    } else if (shiftKey) {
      if (alreadyInSel) {
        // Shift + Click on an already-selected shape toggles it off
        nextSel = selectedIds.filter((id) => !hitGroupIds.includes(id));
      } else if (selectedEls.length > 0) {
        // Shift + Click on an unselected shape: select all visible unlocked shapes spanning
        // the bounding box between the current selection and the clicked shape at once
        const hitObjs = currentEls.filter((el) => hitGroupIds.includes(el.id) && !el.isHidden);
        const spanBox = getSelectionBounds([...selectedEls, ...hitObjs]);
        const spannedIds = spanBox
          ? currentEls
              .filter((el) => !el.isHidden && !el.isLocked && elementIntersectsRect(el, spanBox))
              .map((el) => el.id)
          : [];
        const expandedSpan = expandGroupSelection(currentEls, spannedIds, nextEditingGroupId);
        nextSel = Array.from(new Set([...selectedIds, ...hitGroupIds, ...expandedSpan]));
      } else {
        nextSel = hitGroupIds;
      }
    } else {
      nextSel = alreadyInSel
        ? expandGroupSelection(currentEls, selectedIds, nextEditingGroupId)
        : hitGroupIds;
    }

    const pendingClickIds =
      !isModifierClick && alreadyInSel && nextSel.length > hitGroupIds.length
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
          isTouch: touchScale > 1.2,
          isModifierClick,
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

  const additive = shiftKey || ctrlKey;
  return {
    nextSelectedIds: additive ? undefined : [],
    nextEditingGroupId: null,
    drag: {
      mode: 'marquee',
      startScene: scenePt,
      startClientX: clientX,
      startClientY: clientY,
      isTouch: touchScale > 1.2,
      additive,
      baseSelected: additive ? selectedIds : [],
    },
  };
}
