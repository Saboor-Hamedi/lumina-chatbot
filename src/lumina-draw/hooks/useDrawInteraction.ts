import { useCallback, useMemo, useRef, useState } from 'react';
import type React from 'react';
import {
  applyCreateDragTransform,
  applyCurveHandleTransform,
  applyEndpointTransform,
  applyMoveTransform,
  applyResizeTransform,
  createElementFromStyle,
} from '../engine/dragTransforms';
import {
  cloneElementsForAltDrag,
  hitTestSelectionHandle,
  resolveHoverCursor,
} from '../engine/pointerHelpers';
import { expandGroupSelection } from '../geometry/align';
import { findBindTarget, getPerimeterPoint, syncBoundConnectors } from '../geometry/arrows';
import { computeAlignmentSnap } from '../geometry/guides';
import {
  getElementBounds,
  getElementCenter,
  getSelectionBounds,
  hitTestElement,
  normalizeRect,
  rectIntersectsRect,
  snapValue,
} from '../geometry/math';
import type {
  AlignmentGuide,
  Bounds,
  Camera,
  DrawElement,
  EditingTextState,
  HandleId,
  LaserPoint,
  Point,
  StyleConfig,
  ToolId,
} from '../types/draw';

interface UseDrawInteractionArgs {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  elementsRef: React.MutableRefObject<DrawElement[]>;
  selectedIds: string[];
  setSelectedIds: React.Dispatch<React.SetStateAction<string[]>>;
  activeTool: ToolId;
  setActiveTool: (tool: ToolId) => void;
  toolLocked: boolean;
  penOnlyDraw: boolean;
  styleConfig: StyleConfig;
  snapToGrid: boolean;
  spacePressed: boolean;
  cameraRef: React.MutableRefObject<Camera>;
  screenToScene: (sx: number, sy: number) => Point;
  panBy: (dx: number, dy: number) => void;
  zoomAtPoint: (sx: number, sy: number, nextZoom: number) => void;
  setLiveElements: (updater: DrawElement[] | ((prev: DrawElement[]) => DrawElement[])) => void;
  commitSnapshot: (prev: DrawElement[], next: DrawElement[]) => void;
  onStartEditText: (state: EditingTextState) => void;
}

interface ActivePointer {
  clientX: number;
  clientY: number;
  pointerType: string;
}

type DragSession =
  | { mode: 'none' }
  | { mode: 'pan'; lastClientX: number; lastClientY: number }
  | { mode: 'pinch'; lastDist: number; lastMidX: number; lastMidY: number }
  | {
      mode: 'move';
      snapshot: DrawElement[];
      startScene: Point;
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
  | { mode: 'marquee'; startScene: Point; additive: boolean; baseSelected: string[] }
  | { mode: 'create'; snapshot: DrawElement[]; elementId: string; startScene: Point }
  | { mode: 'erase'; snapshot: DrawElement[]; markedIds: Set<string> }
  | { mode: 'laser' };

export function useDrawInteraction({
  canvasRef,
  elementsRef,
  selectedIds,
  setSelectedIds,
  activeTool,
  setActiveTool,
  toolLocked,
  penOnlyDraw,
  styleConfig,
  snapToGrid,
  spacePressed,
  cameraRef,
  screenToScene,
  panBy,
  zoomAtPoint,
  setLiveElements,
  commitSnapshot,
  onStartEditText,
}: UseDrawInteractionArgs) {
  const dragRef = useRef<DragSession>({ mode: 'none' });
  const pointersRef = useRef<Map<number, ActivePointer>>(new Map());
  const [marqueeBox, setMarqueeBox] = useState<Bounds | null>(null);
  const [snapBindTarget, setSnapBindTarget] = useState<DrawElement | null>(null);
  const [alignmentGuides, setAlignmentGuides] = useState<AlignmentGuide[]>([]);
  const [eraseHoverIds, setEraseHoverIds] = useState<Set<string>>(() => new Set());
  const [laserPoints, setLaserPoints] = useState<LaserPoint[]>([]);
  const [cursorStyle, setCursorStyle] = useState<string>('default');

  const getLocalScreenPoint = (e: { clientX: number; clientY: number }): Point => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return { x: e.clientX, y: e.clientY };
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (e.button !== 0 && e.button !== 1 && e.pointerType === 'mouse') return;
      e.currentTarget.setPointerCapture(e.pointerId);
      pointersRef.current.set(e.pointerId, {
        clientX: e.clientX,
        clientY: e.clientY,
        pointerType: e.pointerType,
      });

      if (pointersRef.current.size === 2) {
        const prevDrag = dragRef.current;
        if ('snapshot' in prevDrag) setLiveElements(prevDrag.snapshot);
        setMarqueeBox(null);
        setSnapBindTarget(null);
        setAlignmentGuides([]);
        const pts = Array.from(pointersRef.current.values());
        dragRef.current = {
          mode: 'pinch',
          lastDist: Math.max(10, Math.hypot(pts[1].clientX - pts[0].clientX, pts[1].clientY - pts[0].clientY)),
          lastMidX: (pts[0].clientX + pts[1].clientX) / 2,
          lastMidY: (pts[0].clientY + pts[1].clientY) / 2,
        };
        return;
      }

      if (pointersRef.current.size > 2) return;

      const screenPt = getLocalScreenPoint(e);
      const scenePt = screenToScene(screenPt.x, screenPt.y);
      const isTouch = e.pointerType === 'touch';
      const touchScale = isTouch ? 1.85 : 1;

      if (e.button === 1 || activeTool === 'hand' || spacePressed || (penOnlyDraw && isTouch)) {
        dragRef.current = { mode: 'pan', lastClientX: e.clientX, lastClientY: e.clientY };
        setCursorStyle('grabbing');
        return;
      }

      if (activeTool === 'laser') {
        dragRef.current = { mode: 'laser' };
        setLaserPoints([{ x: scenePt.x, y: scenePt.y, createdAt: Date.now() }]);
        return;
      }

      if (activeTool === 'eraser') {
        const snapshot = elementsRef.current;
        const marked = new Set<string>();
        for (let i = snapshot.length - 1; i >= 0; i -= 1) {
          if (!snapshot[i].isLocked && hitTestElement(snapshot[i], scenePt, (10 * touchScale) / cameraRef.current.zoom)) {
            marked.add(snapshot[i].id);
            break;
          }
        }
        dragRef.current = { mode: 'erase', snapshot, markedIds: marked };
        setEraseHoverIds(new Set(marked));
        return;
      }

      if (activeTool === 'text') {
        const snapshot = elementsRef.current;
        const el: DrawElement = {
          ...createElementFromStyle('text', snapValue(scenePt.x, snapToGrid), snapValue(scenePt.y, snapToGrid), styleConfig),
          width: 180,
          height: Math.round(styleConfig.fontSize * 1.4),
          text: '',
        };
        setLiveElements([...snapshot, el]);
        setSelectedIds([el.id]);
        onStartEditText({ elementId: el.id, initialText: '', isNewTextElement: true });
        if (!toolLocked) setActiveTool('select');
        return;
      }

      if (activeTool === 'select') {
        const currentEls = elementsRef.current;
        const selectedEls = currentEls.filter((el) => selectedIds.includes(el.id));

        if (selectedEls.length > 0 && !selectedEls.some((el) => el.isLocked)) {
          const hitHandle = hitTestSelectionHandle(selectedEls, scenePt, cameraRef.current.zoom, touchScale);
          if (hitHandle) {
            if (hitHandle.id === 'curve' && hitHandle.single) {
              dragRef.current = { mode: 'curve', snapshot: currentEls, elementId: hitHandle.single.id };
              return;
            }
            if ((hitHandle.id === 'start' || hitHandle.id === 'end') && hitHandle.single) {
              dragRef.current = { mode: 'endpoint', snapshot: currentEls, elementId: hitHandle.single.id, endKey: hitHandle.id };
              return;
            }
            if (hitHandle.id === 'rotate' && hitHandle.single) {
              const center = getElementCenter(hitHandle.single);
              dragRef.current = {
                mode: 'rotate',
                snapshot: currentEls,
                elementId: hitHandle.single.id,
                center,
                startAngleOffset: hitHandle.single.angle - Math.atan2(scenePt.y - center.y, scenePt.x - center.x),
              };
              return;
            }
            dragRef.current = {
              mode: 'resize',
              snapshot: currentEls,
              handle: hitHandle.id,
              origBox: hitHandle.selBounds,
              targetIds: selectedEls.map((item) => item.id),
              origMap: new Map(selectedEls.map((item) => [item.id, item])),
            };
            return;
          }
        }

        const tol = (8 * touchScale) / cameraRef.current.zoom;
        let hitEl: DrawElement | null = null;
        for (let i = currentEls.length - 1; i >= 0; i -= 1) {
          if (hitTestElement(currentEls[i], scenePt, tol)) {
            hitEl = currentEls[i];
            break;
          }
        }

        if (hitEl) {
          const hitGroupIds = expandGroupSelection(currentEls, [hitEl.id]);
          const nextSel = e.shiftKey
            ? selectedIds.includes(hitEl.id)
              ? selectedIds.filter((id) => !hitGroupIds.includes(id))
              : Array.from(new Set([...selectedIds, ...hitGroupIds]))
            : selectedIds.includes(hitEl.id)
              ? expandGroupSelection(currentEls, selectedIds)
              : hitGroupIds;
          setSelectedIds(nextSel);

          const selObjs = currentEls.filter((el) => nextSel.includes(el.id));
          if (selObjs.length > 0 && !selObjs.some((el) => el.isLocked)) {
            let workingEls = currentEls;
            let workingSel = nextSel;
            if (e.altKey) {
              const cloned = cloneElementsForAltDrag(workingEls, selObjs);
              workingEls = cloned.nextElements;
              workingSel = cloned.clonedIds;
              setLiveElements(workingEls);
              setSelectedIds(workingSel);
            }

            const origPositions = new Map<string, { x: number; y: number }>();
            const movedTargets = workingEls.filter((el) => workingSel.includes(el.id));
            movedTargets.forEach((el) => origPositions.set(el.id, { x: el.x, y: el.y }));
            dragRef.current = {
              mode: 'move',
              snapshot: currentEls,
              startScene: scenePt,
              origPositions,
              movingIds: new Set(workingSel),
              origBox: getSelectionBounds(movedTargets) ?? { x: 0, y: 0, width: 1, height: 1 },
            };
          }
          return;
        }

        if (!e.shiftKey) setSelectedIds([]);
        dragRef.current = {
          mode: 'marquee',
          startScene: scenePt,
          additive: e.shiftKey,
          baseSelected: e.shiftKey ? selectedIds : [],
        };
        return;
      }

      const snapshot = elementsRef.current;
      const sx = activeTool === 'freedraw' ? scenePt.x : snapValue(scenePt.x, snapToGrid);
      const sy = activeTool === 'freedraw' ? scenePt.y : snapValue(scenePt.y, snapToGrid);
      const newEl = createElementFromStyle(activeTool as DrawElement['type'], sx, sy, styleConfig);

      if (activeTool === 'freedraw') {
        newEl.points = [{ x: 0, y: 0 }];
        newEl.pressures = [e.pointerType === 'pen' && e.pressure > 0 ? e.pressure : 0.65];
      } else if (activeTool === 'arrow' || activeTool === 'line') {
        const bind = findBindTarget(scenePt, snapshot, new Set([newEl.id]));
        const startAnchor = bind ? getPerimeterPoint(bind.element, scenePt, 6) : { x: sx, y: sy };
        newEl.x = startAnchor.x;
        newEl.y = startAnchor.y;
        newEl.startBinding = bind?.binding ?? null;
        newEl.points = [{ x: 0, y: 0 }, { x: 0, y: 0 }];
      }

      setLiveElements([...snapshot, newEl]);
      setSelectedIds([newEl.id]);
      dragRef.current = { mode: 'create', snapshot, elementId: newEl.id, startScene: { x: sx, y: sy } };
    },
    [
      activeTool,
      cameraRef,
      elementsRef,
      onStartEditText,
      penOnlyDraw,
      screenToScene,
      selectedIds,
      setActiveTool,
      setLiveElements,
      setSelectedIds,
      snapToGrid,
      spacePressed,
      styleConfig,
      toolLocked,
    ]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (pointersRef.current.has(e.pointerId)) {
        pointersRef.current.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY, pointerType: e.pointerType });
      }

      const drag = dragRef.current;
      if (drag.mode === 'pinch' && pointersRef.current.size >= 2) {
        const pts = Array.from(pointersRef.current.values());
        const dist = Math.max(10, Math.hypot(pts[1].clientX - pts[0].clientX, pts[1].clientY - pts[0].clientY));
        const midX = (pts[0].clientX + pts[1].clientX) / 2;
        const midY = (pts[0].clientY + pts[1].clientY) / 2;
        panBy(midX - drag.lastMidX, midY - drag.lastMidY);
        const rect = canvasRef.current?.getBoundingClientRect();
        if (rect && Math.abs(dist - drag.lastDist) > 1) {
          zoomAtPoint(midX - rect.left, midY - rect.top, cameraRef.current.zoom * (dist / drag.lastDist));
        }
        drag.lastDist = dist;
        drag.lastMidX = midX;
        drag.lastMidY = midY;
        return;
      }

      const screenPt = getLocalScreenPoint(e);
      const scenePt = screenToScene(screenPt.x, screenPt.y);

      if (drag.mode === 'none') {
        setCursorStyle(
          resolveHoverCursor(
            activeTool,
            spacePressed,
            penOnlyDraw,
            e.pointerType,
            elementsRef.current,
            selectedIds,
            scenePt,
            cameraRef.current.zoom
          )
        );
        return;
      }

      if (drag.mode === 'pan') {
        panBy(e.clientX - drag.lastClientX, e.clientY - drag.lastClientY);
        drag.lastClientX = e.clientX;
        drag.lastClientY = e.clientY;
        return;
      }

      if (drag.mode === 'laser') {
        const now = Date.now();
        setLaserPoints((prev) => [...prev.filter((p) => now - p.createdAt < 700), { x: scenePt.x, y: scenePt.y, createdAt: now }]);
        return;
      }

      if (drag.mode === 'erase') {
        const curr = elementsRef.current;
        for (let i = curr.length - 1; i >= 0; i -= 1) {
          if (!curr[i].isLocked && hitTestElement(curr[i], scenePt, 10 / cameraRef.current.zoom)) {
            if (!drag.markedIds.has(curr[i].id)) {
              drag.markedIds.add(curr[i].id);
              setEraseHoverIds(new Set(drag.markedIds));
            }
            break;
          }
        }
        return;
      }

      if (drag.mode === 'marquee') {
        const box = normalizeRect(drag.startScene.x, drag.startScene.y, scenePt.x, scenePt.y);
        setMarqueeBox(box);
        const hits = elementsRef.current.filter((el) => rectIntersectsRect(box, getElementBounds(el))).map((el) => el.id);
        const expanded = expandGroupSelection(elementsRef.current, hits);
        setSelectedIds(drag.additive ? Array.from(new Set([...drag.baseSelected, ...expanded])) : expanded);
        return;
      }

      if (drag.mode === 'move') {
        let dx = snapValue(scenePt.x - drag.startScene.x, snapToGrid);
        let dy = snapValue(scenePt.y - drag.startScene.y, snapToGrid);
        if (!snapToGrid && !e.ctrlKey && !e.metaKey) {
          const snapRes = computeAlignmentSnap(
            { x: drag.origBox.x + dx, y: drag.origBox.y + dy, width: drag.origBox.width, height: drag.origBox.height },
            elementsRef.current,
            drag.movingIds,
            cameraRef.current.zoom
          );
          dx += snapRes.snapDx;
          dy += snapRes.snapDy;
          setAlignmentGuides(snapRes.guides);
        } else {
          setAlignmentGuides([]);
        }
        setLiveElements((prev) => applyMoveTransform(prev, drag.origPositions, drag.movingIds, dx, dy));
        return;
      }

      if (drag.mode === 'resize') {
        setLiveElements((prev) =>
          applyResizeTransform(prev, drag.origMap, drag.origBox, drag.handle, drag.targetIds, scenePt, snapToGrid, e.shiftKey)
        );
        return;
      }

      if (drag.mode === 'rotate') {
        let ang = Math.atan2(scenePt.y - drag.center.y, scenePt.x - drag.center.x) + drag.startAngleOffset;
        if (e.shiftKey) ang = Math.round(ang / (Math.PI / 12)) * (Math.PI / 12);
        const changedSet = new Set([drag.elementId]);
        setLiveElements((prev) =>
          syncBoundConnectors(prev.map((el) => (el.id === drag.elementId ? { ...el, angle: ang } : el)), changedSet)
        );
        return;
      }

      if (drag.mode === 'curve') {
        setLiveElements((prev) => applyCurveHandleTransform(prev, drag.elementId, scenePt));
        return;
      }

      if (drag.mode === 'endpoint') {
        setLiveElements((prev) => {
          const res = applyEndpointTransform(prev, drag.elementId, drag.endKey, scenePt, snapToGrid);
          setSnapBindTarget(res.bindTarget);
          return res.nextElements;
        });
        return;
      }

      if (drag.mode === 'create') {
        setLiveElements((prev) => {
          const res = applyCreateDragTransform(prev, drag.elementId, drag.startScene, scenePt, snapToGrid, e.shiftKey, e.pressure, e.pointerType);
          setSnapBindTarget(res.bindTarget);
          return res.nextElements;
        });
      }
    },
    [
      activeTool,
      cameraRef,
      canvasRef,
      elementsRef,
      panBy,
      penOnlyDraw,
      screenToScene,
      selectedIds,
      setLiveElements,
      setSelectedIds,
      snapToGrid,
      spacePressed,
      zoomAtPoint,
    ]
  );

  const handlePointerUp = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      pointersRef.current.delete(e.pointerId);
      if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);

      const drag = dragRef.current;
      if (drag.mode === 'pinch' && pointersRef.current.size > 0) return;

      dragRef.current = { mode: 'none' };
      setMarqueeBox(null);
      setSnapBindTarget(null);
      setAlignmentGuides([]);

      if (drag.mode === 'pan' || drag.mode === 'pinch') {
        setCursorStyle(activeTool === 'hand' || spacePressed ? 'grab' : 'default');
        return;
      }

      if (drag.mode === 'erase') {
        if (drag.markedIds.size > 0) {
          const next = drag.snapshot.filter((el) => !drag.markedIds.has(el.id));
          commitSnapshot(drag.snapshot, next);
          setSelectedIds((prev) => prev.filter((id) => !drag.markedIds.has(id)));
        }
        setEraseHoverIds(new Set());
        return;
      }

      if (drag.mode === 'move' || drag.mode === 'resize' || drag.mode === 'rotate' || drag.mode === 'endpoint' || drag.mode === 'curve') {
        const curr = elementsRef.current;
        if (curr !== drag.snapshot) commitSnapshot(drag.snapshot, curr);
        return;
      }

      if (drag.mode === 'create') {
        const created = elementsRef.current.find((el) => el.id === drag.elementId);
        let tooTiny = !created;
        if (created) {
          if (created.type === 'freedraw') tooTiny = (created.points?.length ?? 0) < 2;
          else if (created.type === 'arrow' || created.type === 'line') {
            const pts = created.points ?? [];
            const p0 = pts[0] ?? { x: 0, y: 0 };
            const pN = pts[pts.length - 1] ?? p0;
            tooTiny = Math.hypot(pN.x - p0.x, pN.y - p0.y) < 8;
          } else {
            tooTiny = created.width < 8 && created.height < 8;
          }
        }
        if (tooTiny) {
          setLiveElements(drag.snapshot);
          setSelectedIds([]);
        } else {
          commitSnapshot(drag.snapshot, elementsRef.current);
          if (!toolLocked && activeTool !== 'freedraw') setActiveTool('select');
        }
      }
    },
    [activeTool, commitSnapshot, elementsRef, setActiveTool, setLiveElements, setSelectedIds, spacePressed, toolLocked]
  );

  const handleDoubleClick = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      const screenPt = getLocalScreenPoint(e);
      const scenePt = screenToScene(screenPt.x, screenPt.y);
      const tol = 8 / cameraRef.current.zoom;
      const list = elementsRef.current;

      for (let i = list.length - 1; i >= 0; i -= 1) {
        const el = list[i];
        if (hitTestElement(el, scenePt, tol)) {
          if (el.isLocked) return;
          if (el.type === 'text' || el.type === 'rectangle' || el.type === 'diamond' || el.type === 'ellipse') {
            setSelectedIds([el.id]);
            onStartEditText({ elementId: el.id, initialText: el.text ?? '', isNewTextElement: false });
          }
          return;
        }
      }

      const el: DrawElement = {
        ...createElementFromStyle('text', scenePt.x, scenePt.y, styleConfig),
        width: 180,
        height: Math.round(styleConfig.fontSize * 1.4),
        text: '',
      };
      setLiveElements([...list, el]);
      setSelectedIds([el.id]);
      onStartEditText({ elementId: el.id, initialText: '', isNewTextElement: true });
    },
    [cameraRef, elementsRef, onStartEditText, screenToScene, setLiveElements, setSelectedIds, styleConfig]
  );

  return useMemo(
    () => ({
      marqueeBox,
      snapBindTarget,
      alignmentGuides,
      eraseHoverIds,
      laserPoints,
      setLaserPoints,
      cursorStyle,
      handlePointerDown,
      handlePointerMove,
      handlePointerUp,
      handleDoubleClick,
    }),
    [
      alignmentGuides,
      cursorStyle,
      eraseHoverIds,
      handleDoubleClick,
      handlePointerDown,
      handlePointerMove,
      handlePointerUp,
      laserPoints,
      marqueeBox,
      snapBindTarget,
    ]
  );
}
