import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type React from 'react';
import {
  applyCreateDragTransform,
  applyCurveHandleTransform,
  applyEndpointTransform,
  applyMoveTransform,
  applyResizeTransform,
  applyRotateTransform,
  applyWaypointTransform,
  createElementFromStyle,
  removeWaypointAt,
  spawnConnectedNodeFromPort,
} from '../engine/dragTransforms';
import {
  type DragSession,
  type HoveredQuickPort,
  hitTestSelectionHandle,
  resolveHoverState,
  resolveSelectPointerDown,
} from '../engine/pointerHelpers';
import { expandGroupSelection, getEffectiveGroupId } from '../geometry/align';
import {
  findBindTarget,
  findMagneticPortSnap,
  getPerimeterPoint,
  syncBoundConnectors,
} from '../geometry/arrows';
import { computeAlignmentSnap } from '../geometry/guides';
import { elementIntersectsRect, pickElementAtPoint } from '../geometry/hitTest';
import {
  getElementBounds,
  getSelectionBounds,
  normalizeRect,
  rotatePoint,
  snapValue,
} from '../geometry/math';
import type {
  AlignmentGuide,
  Bounds,
  Camera,
  DrawElement,
  EditingTextState,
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
  editingGroupId: string | null;
  setEditingGroupId: React.Dispatch<React.SetStateAction<string | null>>;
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
  pinchTransform: (dx: number, dy: number, screenX: number, screenY: number, scaleFactor: number) => void;
  zoomAtPoint: (sx: number, sy: number, nextZoom: number) => void;
  setLiveElements: (updater: DrawElement[] | ((prev: DrawElement[]) => DrawElement[])) => void;
  commitSnapshot: (prev: DrawElement[], next: DrawElement[]) => void;
  editingTextId?: string | null;
  onStartEditText: (state: EditingTextState) => void;
  onManualEdit?: () => void;
  onCloseContextMenu?: () => void;
  onOpenContextMenuAt?: (clientX: number, clientY: number, touchScale: number) => void;
}

interface ActivePointer {
  clientX: number;
  clientY: number;
  pointerType: string;
}

const TOUCH_LONG_PRESS_MS = 520;
const TOUCH_LONG_PRESS_MAX_MOVE = 10;
const TOUCH_DOUBLE_TAP_MS = 380;
const TOUCH_DOUBLE_TAP_MAX_DIST = 36;
const TOUCH_TAP_MAX_MOVE = 14;

export function useDrawInteraction({
  canvasRef,
  elementsRef,
  selectedIds,
  setSelectedIds,
  editingGroupId,
  setEditingGroupId,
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
  pinchTransform,
  zoomAtPoint,
  setLiveElements,
  commitSnapshot,
  editingTextId,
  onStartEditText,
  onManualEdit,
  onCloseContextMenu,
  onOpenContextMenuAt,
}: UseDrawInteractionArgs) {
  const dragRef = useRef<DragSession>({ mode: 'none' });
  const pointersRef = useRef<Map<number, ActivePointer>>(new Map());
  const longPressTimerRef = useRef<number | null>(null);
  const longPressOriginRef = useRef<{ pointerId: number; clientX: number; clientY: number } | null>(null);
  const longPressTriggeredRef = useRef(false);
  const touchDownMetaRef = useRef<{
    pointerId: number;
    time: number;
    clientX: number;
    clientY: number;
    pointerType: string;
  } | null>(null);
  const lastTouchTapRef = useRef<{ time: number; clientX: number; clientY: number } | null>(null);
  const lastTouchDoubleTapAtRef = useRef<number>(0);
  const pendingMoveRef = useRef<{
    clientX: number;
    clientY: number;
    shiftKey: boolean;
    ctrlKey: boolean;
    metaKey: boolean;
  } | null>(null);
  const moveRafRef = useRef<number | null>(null);
  const [marqueeBox, setMarqueeBox] = useState<Bounds | null>(null);
  const [snapBindTarget, setSnapBindTarget] = useState<DrawElement | null>(null);
  const [snapBindPoint, setSnapBindPoint] = useState<Point | null>(null);
  const [hoveredElementId, setHoveredElementId] = useState<string | null>(null);
  const [hoveredQuickPort, setHoveredQuickPort] = useState<HoveredQuickPort | null>(null);
  const [isInteracting, setIsInteracting] = useState<boolean>(false);
  const [rotationPivot, setRotationPivot] = useState<Point | null>(null);
  const [transformHud, setTransformHud] = useState<{ text: string; x: number; y: number } | null>(null);
  const [alignmentGuides, setAlignmentGuides] = useState<AlignmentGuide[]>([]);
  const [eraseHoverIds, setEraseHoverIds] = useState<Set<string>>(() => new Set());
  const [laserPoints, setLaserPoints] = useState<LaserPoint[]>([]);
  const [cursorStyle, setCursorStyle] = useState<string>('default');

  const getLocalScreenPoint = useCallback(
    (e: { clientX: number; clientY: number }): Point => {
      const rect = canvasRef.current?.getBoundingClientRect();
      if (!rect) return { x: e.clientX, y: e.clientY };
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    },
    [canvasRef]
  );

  const cancelScheduledMove = useCallback(() => {
    pendingMoveRef.current = null;
    if (moveRafRef.current !== null) {
      window.cancelAnimationFrame(moveRafRef.current);
      moveRafRef.current = null;
    }
  }, []);

  const cancelLongPress = useCallback(() => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    longPressOriginRef.current = null;
  }, []);

  useEffect(() => {
    return () => {
      cancelScheduledMove();
      cancelLongPress();
    };
  }, [cancelLongPress, cancelScheduledMove]);

  const clearTransientOverlays = useCallback(() => {
    setMarqueeBox(null);
    setSnapBindTarget(null);
    setSnapBindPoint(null);
    setTransformHud(null);
    setRotationPivot(null);
    setAlignmentGuides((prev) => (prev.length === 0 ? prev : []));
    setIsInteracting(false);
  }, []);

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      onCloseContextMenu?.();
      if (e.button !== 0 && e.button !== 1 && e.pointerType === 'mouse') return;

      // Let clicking canvas while a text editor is open finish committing via blur cleanly without spawning duplicates
      if (editingTextId) return;

      cancelLongPress();
      longPressTriggeredRef.current = false;

      if (activeTool !== 'text') {
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Ignore synthetic or uncapturable pointers
        }
      }
      pointersRef.current.set(e.pointerId, {
        clientX: e.clientX,
        clientY: e.clientY,
        pointerType: e.pointerType,
      });

      if (pointersRef.current.size === 2) {
        cancelScheduledMove();
        touchDownMetaRef.current = null;
        lastTouchTapRef.current = null;
        const prevDrag = dragRef.current;
        if ('snapshot' in prevDrag) setLiveElements(prevDrag.snapshot);
        clearTransientOverlays();
        const pts = Array.from(pointersRef.current.values());
        dragRef.current = {
          mode: 'pinch',
          lastDist: Math.max(
            10,
            Math.hypot(pts[1].clientX - pts[0].clientX, pts[1].clientY - pts[0].clientY)
          ),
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
      setHoveredElementId(null);
      setHoveredQuickPort(null);

      touchDownMetaRef.current = {
        pointerId: e.pointerId,
        time: Date.now(),
        clientX: e.clientX,
        clientY: e.clientY,
        pointerType: e.pointerType,
      };

      const armTouchLongPress = () => {
        if (!isTouch || !onOpenContextMenuAt) return;
        const origin = { pointerId: e.pointerId, clientX: e.clientX, clientY: e.clientY };
        longPressOriginRef.current = origin;
        longPressTimerRef.current = window.setTimeout(() => {
          longPressTimerRef.current = null;
          if (!longPressOriginRef.current || longPressOriginRef.current.pointerId !== origin.pointerId) {
            return;
          }
          const currDrag = dragRef.current;
          const canTrigger =
            currDrag.mode === 'none' ||
            currDrag.mode === 'pan' ||
            currDrag.mode === 'marquee' ||
            (currDrag.mode === 'move' && !currDrag.didMove);
          if (!canTrigger) return;
          cancelScheduledMove();
          if (currDrag.mode === 'move' && currDrag.altClone) {
            setLiveElements(currDrag.snapshot);
          }
          dragRef.current = { mode: 'none' };
          clearTransientOverlays();
          longPressOriginRef.current = null;
          longPressTriggeredRef.current = true;
          lastTouchTapRef.current = null;
          if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
            try {
              navigator.vibrate(12);
            } catch {
              // Ignore vibration restrictions
            }
          }
          onOpenContextMenuAt(origin.clientX, origin.clientY, 1.85);
        }, TOUCH_LONG_PRESS_MS);
      };

      if (e.button === 1 || activeTool === 'hand' || spacePressed || (penOnlyDraw && isTouch)) {
        dragRef.current = { mode: 'pan', lastClientX: e.clientX, lastClientY: e.clientY };
        setCursorStyle('grabbing');
        if (isTouch && (activeTool === 'hand' || penOnlyDraw)) {
          armTouchLongPress();
        }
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
        const hit = pickElementAtPoint(snapshot, scenePt, (10 * touchScale) / cameraRef.current.zoom, []);
        if (hit && !hit.isLocked) marked.add(hit.id);
        dragRef.current = { mode: 'erase', snapshot, markedIds: marked, touchScale };
        setEraseHoverIds(new Set(marked));
        return;
      }

      if (activeTool === 'text') {
        const snapshot = elementsRef.current;
        const tol = (8 * touchScale) / cameraRef.current.zoom;
        const hit = pickElementAtPoint(snapshot, scenePt, tol, selectedIds);
        if (
          hit &&
          !hit.isLocked &&
          (hit.type === 'text' ||
            hit.type === 'rectangle' ||
            hit.type === 'diamond' ||
            hit.type === 'ellipse' ||
            hit.type === 'triangle' ||
            hit.type === 'cylinder' ||
            hit.type === 'parallelogram' ||
            hit.type === 'pill' ||
            hit.type === 'cloud' ||
            hit.type === 'callout' ||
            hit.type === 'table' ||
            hit.type === 'frame' ||
            hit.type === 'sticky' ||
            hit.type === 'card' ||
            hit.type === 'arrow' ||
            hit.type === 'line')
        ) {
          setSelectedIds([hit.id]);
          if (hit.type === 'table') {
            const rows = Math.max(1, hit.tableRows ?? hit.tableData?.length ?? 3);
            const cols = Math.max(1, hit.tableCols ?? hit.tableData?.[0]?.length ?? 3);
            const center = { x: hit.x + hit.width / 2, y: hit.y + hit.height / 2 };
            const localPt = hit.angle ? rotatePoint(scenePt, center, -hit.angle) : scenePt;
            const col = Math.max(0, Math.min(cols - 1, Math.floor(((localPt.x - hit.x) / Math.max(1, hit.width)) * cols)));
            const row = Math.max(0, Math.min(rows - 1, Math.floor(((localPt.y - hit.y) / Math.max(1, hit.height)) * rows)));
            const cellVal = hit.tableData?.[row]?.[col] ?? '';
            onStartEditText({
              elementId: hit.id,
              initialText: cellVal,
              isNewTextElement: false,
              tableCell: { row, col },
            });
          } else {
            const initialText =
              hit.type === 'card'
                ? [hit.cardTitle, hit.text].filter(Boolean).join('\n')
                : hit.text ?? '';
            onStartEditText({ elementId: hit.id, initialText, isNewTextElement: false });
          }
          if (!toolLocked) setActiveTool('select');
          return;
        }

        const el: DrawElement = {
          ...createElementFromStyle(
            'text',
            snapValue(scenePt.x, snapToGrid),
            snapValue(scenePt.y, snapToGrid),
            styleConfig
          ),
          textAlign: 'left',
          width: 84,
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
        const res = resolveSelectPointerDown({
          currentEls: elementsRef.current,
          selectedIds,
          editingGroupId,
          scenePt,
          clientX: e.clientX,
          clientY: e.clientY,
          shiftKey: e.shiftKey,
          altKey: e.altKey,
          deepSelectKey: e.ctrlKey || e.metaKey,
          zoom: cameraRef.current.zoom,
          touchScale,
          styleConfig,
        });
        if (res.nextLiveElements) setLiveElements(res.nextLiveElements);
        if (res.nextSelectedIds) setSelectedIds(res.nextSelectedIds);
        if (res.nextEditingGroupId !== undefined && res.nextEditingGroupId !== editingGroupId) {
          setEditingGroupId(res.nextEditingGroupId);
        }
        dragRef.current = res.drag;
        if (
          res.drag.mode === 'resize' ||
          res.drag.mode === 'rotate' ||
          res.drag.mode === 'endpoint' ||
          res.drag.mode === 'curve' ||
          res.drag.mode === 'waypoint' ||
          res.drag.mode === 'create'
        ) {
          setIsInteracting(true);
          if (res.drag.mode === 'rotate') {
            setRotationPivot(res.drag.center);
            setCursorStyle('grabbing');
          }
        } else {
          armTouchLongPress();
        }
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
        const zoom = cameraRef.current.zoom;
        const bind = findBindTarget(
          scenePt,
          snapshot,
          new Set([newEl.id]),
          (24 * touchScale) / Math.max(0.25, zoom)
        );
        const magPort = bind ? findMagneticPortSnap(scenePt, bind.element, zoom, 6) : null;
        const startAnchor = magPort
          ? { x: magPort.perimeterX, y: magPort.perimeterY }
          : bind
            ? getPerimeterPoint(bind.element, scenePt, 6, bind.binding.focus)
            : { x: sx, y: sy };
        newEl.x = startAnchor.x;
        newEl.y = startAnchor.y;
        newEl.startBinding = bind
          ? magPort
            ? { elementId: bind.element.id, focus: magPort.focus, gap: 6 }
            : bind.binding
          : null;
        newEl.points = [
          { x: 0, y: 0 },
          { x: 0, y: 0 },
        ];
        setSnapBindTarget(bind?.element ?? null);
        setSnapBindPoint(bind ? startAnchor : null);
      }

      // Place new Section Frames behind existing elements so they frame content naturally
      setLiveElements(activeTool === 'frame' ? [newEl, ...snapshot] : [...snapshot, newEl]);
      setSelectedIds([]);
      setEditingGroupId(null);
      setIsInteracting(true);
      dragRef.current = {
        mode: 'create',
        snapshot,
        elementId: newEl.id,
        startScene: { x: sx, y: sy },
      };
    },
    [
      activeTool,
      cameraRef,
      cancelLongPress,
      cancelScheduledMove,
      clearTransientOverlays,
      editingGroupId,
      editingTextId,
      elementsRef,
      getLocalScreenPoint,
      onCloseContextMenu,
      onOpenContextMenuAt,
      onStartEditText,
      penOnlyDraw,
      screenToScene,
      selectedIds,
      setActiveTool,
      setEditingGroupId,
      setLiveElements,
      setSelectedIds,
      snapToGrid,
      spacePressed,
      styleConfig,
      toolLocked,
    ]
  );

  const applyCoalescedDragSample = useCallback(
    (sample: {
      clientX: number;
      clientY: number;
      shiftKey: boolean;
      ctrlKey: boolean;
      metaKey: boolean;
    }) => {
      const drag = dragRef.current;
      const screenPt = getLocalScreenPoint(sample);
      const scenePt = screenToScene(screenPt.x, screenPt.y);

      if (drag.mode === 'marquee') {
        const marqueeThreshold = drag.isTouch ? 8 : 3;
        if (
          Math.hypot(sample.clientX - drag.startClientX, sample.clientY - drag.startClientY) <
          marqueeThreshold
        ) {
          return;
        }
        const box = normalizeRect(drag.startScene.x, drag.startScene.y, scenePt.x, scenePt.y);
        setMarqueeBox(box);
        const hits = elementsRef.current
          .filter((el) => !el.isLocked && !el.isHidden && elementIntersectsRect(el, box))
          .map((el) => el.id);
        const expanded = expandGroupSelection(elementsRef.current, hits, editingGroupId);
        setSelectedIds(
          drag.additive ? Array.from(new Set([...drag.baseSelected, ...expanded])) : expanded
        );
        return;
      }

      if (drag.mode === 'move') {
        const moveThreshold = drag.isModifierClick || drag.isTouch ? 8 : 3;
        if (
          !drag.didMove &&
          Math.hypot(sample.clientX - drag.startClientX, sample.clientY - drag.startClientY) <
            moveThreshold
        ) {
          return;
        }
        if (!drag.didMove) {
          drag.didMove = true;
          setIsInteracting(true);
        }
        let dx = snapValue(scenePt.x - drag.startScene.x, snapToGrid);
        let dy = snapValue(scenePt.y - drag.startScene.y, snapToGrid);

        // Shift locks movement strictly to horizontal or vertical axis
        let axisLock: 'x' | 'y' | null = null;
        if (sample.shiftKey) {
          if (Math.abs(dx) >= Math.abs(dy)) {
            dy = 0;
            axisLock = 'x';
          } else {
            dx = 0;
            axisLock = 'y';
          }
        }

        if (!snapToGrid && !sample.ctrlKey && !sample.metaKey) {
          // Always snap against immutable pre-drag snapshot so bound connectors never cause feedback-loop shake
          const snapRes = computeAlignmentSnap(
            {
              x: drag.origBox.x + dx,
              y: drag.origBox.y + dy,
              width: drag.origBox.width,
              height: drag.origBox.height,
            },
            drag.snapshot,
            drag.movingIds,
            cameraRef.current.zoom
          );
          if (axisLock !== 'y') dx += snapRes.snapDx;
          if (axisLock !== 'x') dy += snapRes.snapDy;
          setAlignmentGuides((prev) =>
            prev.length === 0 && snapRes.guides.length === 0 ? prev : snapRes.guides
          );
        } else {
          setAlignmentGuides((prev) => (prev.length === 0 ? prev : []));
        }

        setLiveElements(
          applyMoveTransform(elementsRef.current, drag.origPositions, drag.movingIds, dx, dy)
        );
        const nx = Math.round(drag.origBox.x + dx);
        const ny = Math.round(drag.origBox.y + dy);
        const hudLabel =
          axisLock === 'x'
            ? `↔ ${Math.round(dx) >= 0 ? '+' : ''}${Math.round(dx)}px`
            : axisLock === 'y'
              ? `↕ ${Math.round(dy) >= 0 ? '+' : ''}${Math.round(dy)}px`
              : `${nx}, ${ny}`;
        setTransformHud({
          text: hudLabel,
          x: drag.origBox.x + dx + drag.origBox.width / 2,
          y: drag.origBox.y + dy + drag.origBox.height,
        });
        return;
      }

      if (drag.mode === 'resize') {
        const nextEls = applyResizeTransform(
          elementsRef.current,
          drag.origMap,
          drag.origBox,
          drag.handle,
          drag.targetIds,
          scenePt,
          snapToGrid,
          sample.shiftKey
        );
        setLiveElements(nextEls);
        const targetEls = nextEls.filter((el) => drag.targetIds.includes(el.id));
        const b = getSelectionBounds(targetEls);
        if (b) {
          setTransformHud({
            text: `${Math.round(b.width)} × ${Math.round(b.height)}`,
            x: b.x + b.width / 2,
            y: b.y + b.height,
          });
        }
        return;
      }

      if (drag.mode === 'rotate') {
        const pointerAngle = Math.atan2(scenePt.y - drag.center.y, scenePt.x - drag.center.x);
        let deltaAngle = pointerAngle - drag.startPointerAngle;
        if (sample.shiftKey) {
          const step = Math.PI / 12;
          if (drag.singleOrigAngle !== null) {
            const snappedAbs = Math.round((drag.singleOrigAngle + deltaAngle) / step) * step;
            deltaAngle = snappedAbs - drag.singleOrigAngle;
          } else {
            deltaAngle = Math.round(deltaAngle / step) * step;
          }
        }
        const nextEls = applyRotateTransform(
          elementsRef.current,
          drag.origMap,
          drag.targetIds,
          drag.center,
          deltaAngle
        );
        setLiveElements(nextEls);
        const targetEls = nextEls.filter((el) => drag.origMap.has(el.id));
        const b =
          targetEls.length === 1
            ? getElementBounds(targetEls[0])
            : getSelectionBounds(targetEls);
        if (b) {
          const text =
            drag.singleOrigAngle !== null
              ? `${Math.round(((((drag.singleOrigAngle + deltaAngle) * 180) / Math.PI) % 360 + 360) % 360)}°`
              : (() => {
                  let relDeg = Math.round(((deltaAngle * 180) / Math.PI) % 360);
                  if (relDeg > 180) relDeg -= 360;
                  if (relDeg < -180) relDeg += 360;
                  return `${relDeg > 0 ? '+' : ''}${relDeg}°`;
                })();
          setTransformHud({ text, x: b.x + b.width / 2, y: b.y + b.height });
        }
        return;
      }

      if (drag.mode === 'curve') {
        setLiveElements(applyCurveHandleTransform(elementsRef.current, drag.elementId, scenePt));
        return;
      }

      if (drag.mode === 'waypoint') {
        setLiveElements(
          applyWaypointTransform(
            elementsRef.current,
            drag.elementId,
            drag.waypointIndex,
            scenePt,
            snapToGrid
          )
        );
        return;
      }

      if (drag.mode === 'endpoint') {
        const res = applyEndpointTransform(
          elementsRef.current,
          drag.elementId,
          drag.endKey,
          scenePt,
          snapToGrid,
          cameraRef.current.zoom
        );
        setLiveElements(res.nextElements);
        setSnapBindTarget(res.bindTarget);
        setSnapBindPoint(res.bindPoint);
      }
    },
    [
      cameraRef,
      editingGroupId,
      elementsRef,
      getLocalScreenPoint,
      screenToScene,
      setLiveElements,
      setSelectedIds,
      snapToGrid,
    ]
  );

  const flushPendingMove = useCallback(() => {
    if (moveRafRef.current !== null) {
      window.cancelAnimationFrame(moveRafRef.current);
      moveRafRef.current = null;
    }
    const pending = pendingMoveRef.current;
    if (!pending) return;
    pendingMoveRef.current = null;
    applyCoalescedDragSample(pending);
  }, [applyCoalescedDragSample]);

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (pointersRef.current.has(e.pointerId)) {
        pointersRef.current.set(e.pointerId, {
          clientX: e.clientX,
          clientY: e.clientY,
          pointerType: e.pointerType,
        });
      }

      const lpOrigin = longPressOriginRef.current;
      if (
        lpOrigin &&
        lpOrigin.pointerId === e.pointerId &&
        Math.hypot(e.clientX - lpOrigin.clientX, e.clientY - lpOrigin.clientY) >
          TOUCH_LONG_PRESS_MAX_MOVE
      ) {
        cancelLongPress();
      }

      const drag = dragRef.current;
      if (drag.mode === 'pinch' && pointersRef.current.size >= 2) {
        const pts = Array.from(pointersRef.current.values());
        const dist = Math.max(
          10,
          Math.hypot(pts[1].clientX - pts[0].clientX, pts[1].clientY - pts[0].clientY)
        );
        const midX = (pts[0].clientX + pts[1].clientX) / 2;
        const midY = (pts[0].clientY + pts[1].clientY) / 2;
        const rect = canvasRef.current?.getBoundingClientRect();
        const scaleFactor = Math.abs(dist - drag.lastDist) > 0.5 ? dist / drag.lastDist : 1;
        if (rect) {
          pinchTransform(
            midX - drag.lastMidX,
            midY - drag.lastMidY,
            midX - rect.left,
            midY - rect.top,
            scaleFactor
          );
        } else {
          panBy(midX - drag.lastMidX, midY - drag.lastMidY);
        }
        drag.lastDist = dist;
        drag.lastMidX = midX;
        drag.lastMidY = midY;
        return;
      }

      const screenPt = getLocalScreenPoint(e);
      const scenePt = screenToScene(screenPt.x, screenPt.y);

      if (drag.mode === 'none') {
        if (e.pointerType === 'touch') return;
        const hover = resolveHoverState(
          activeTool,
          spacePressed,
          penOnlyDraw,
          e.pointerType,
          elementsRef.current,
          selectedIds,
          scenePt,
          cameraRef.current.zoom
        );
        setCursorStyle((prev) => (prev === hover.cursor ? prev : hover.cursor));
        setHoveredElementId((prev) => (prev === hover.hoveredId ? prev : hover.hoveredId));
        setHoveredQuickPort((prev) => {
          if (
            prev?.elementId === hover.hoveredQuickPort?.elementId &&
            prev?.portId === hover.hoveredQuickPort?.portId
          ) {
            return prev;
          }
          return hover.hoveredQuickPort;
        });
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
        setLaserPoints((prev) => [
          ...prev.filter((p) => now - p.createdAt < 700),
          { x: scenePt.x, y: scenePt.y, createdAt: now },
        ]);
        return;
      }

      if (drag.mode === 'erase') {
        const curr = elementsRef.current;
        const hit = pickElementAtPoint(
          curr,
          scenePt,
          (10 * (drag.touchScale ?? 1)) / cameraRef.current.zoom,
          []
        );
        if (hit && !hit.isLocked && !drag.markedIds.has(hit.id)) {
          drag.markedIds.add(hit.id);
          setEraseHoverIds(new Set(drag.markedIds));
        }
        return;
      }

      if (
        drag.mode === 'marquee' ||
        drag.mode === 'move' ||
        drag.mode === 'resize' ||
        drag.mode === 'rotate' ||
        drag.mode === 'curve' ||
        drag.mode === 'waypoint' ||
        drag.mode === 'endpoint'
      ) {
        pendingMoveRef.current = {
          clientX: e.clientX,
          clientY: e.clientY,
          shiftKey: e.shiftKey,
          ctrlKey: e.ctrlKey,
          metaKey: e.metaKey,
        };
        if (moveRafRef.current === null) {
          moveRafRef.current = window.requestAnimationFrame(() => {
            moveRafRef.current = null;
            const latest = pendingMoveRef.current;
            if (!latest) return;
            pendingMoveRef.current = null;
            applyCoalescedDragSample(latest);
          });
        }
        return;
      }

      if (drag.mode === 'create') {
        const res = applyCreateDragTransform(
          elementsRef.current,
          drag.elementId,
          drag.startScene,
          scenePt,
          snapToGrid,
          e.shiftKey,
          e.pressure,
          e.pointerType,
          cameraRef.current.zoom
        );
        setLiveElements(res.nextElements);
        setSnapBindTarget(res.bindTarget);
        setSnapBindPoint(res.bindPoint);
        const created = res.nextElements.find((el) => el.id === drag.elementId);
        if (
          created &&
          (created.type === 'rectangle' ||
            created.type === 'diamond' ||
            created.type === 'ellipse' ||
            created.type === 'triangle' ||
            created.type === 'cylinder' ||
            created.type === 'parallelogram' ||
            created.type === 'pill' ||
            created.type === 'cloud' ||
            created.type === 'callout' ||
            created.type === 'table' ||
            created.type === 'frame' ||
            created.type === 'sticky' ||
            created.type === 'card')
        ) {
          setTransformHud({
            text: `${Math.round(created.width)} × ${Math.round(created.height)}`,
            x: created.x + created.width / 2,
            y: created.y + created.height,
          });
        }
      }
    },
    [
      activeTool,
      applyCoalescedDragSample,
      cameraRef,
      cancelLongPress,
      canvasRef,
      elementsRef,
      getLocalScreenPoint,
      panBy,
      penOnlyDraw,
      pinchTransform,
      screenToScene,
      selectedIds,
      setLiveElements,
      snapToGrid,
      spacePressed,
      zoomAtPoint,
    ]
  );

  const runDoubleActionAt = useCallback(
    (clientX: number, clientY: number, touchScale: number) => {
      if (editingTextId) return;
      const screenPt = getLocalScreenPoint({ clientX, clientY });
      const scenePt = screenToScene(screenPt.x, screenPt.y);
      const tol = (8 * touchScale) / cameraRef.current.zoom;
      const list = elementsRef.current;

      // Double-clicking/double-tapping a connector waypoint diamond removes that waypoint;
      // double-clicking/double-tapping rotate knob resets angle to 0°
      const selectedObjs = list.filter((el) => selectedIds.includes(el.id) && !el.isHidden);
      if (selectedObjs.length === 1 && !selectedObjs[0].isLocked) {
        const hitHandle = hitTestSelectionHandle(selectedObjs, scenePt, cameraRef.current.zoom, touchScale);
        if (hitHandle && hitHandle.id.startsWith('wp:') && hitHandle.single) {
          const wpIdx = Number(hitHandle.id.slice(3));
          const next = removeWaypointAt(list, hitHandle.single.id, wpIdx);
          commitSnapshot(list, next);
          onManualEdit?.();
          return;
        }
        if (hitHandle && hitHandle.id === 'rotate' && hitHandle.single && hitHandle.single.angle !== 0) {
          const resetId = hitHandle.single.id;
          const next = syncBoundConnectors(
            list.map((el) => (el.id === resetId ? { ...el, angle: 0, updatedAt: Date.now() } : el)),
            new Set([resetId])
          );
          commitSnapshot(list, next);
          onManualEdit?.();
          return;
        }
      }

      const standardHit = pickElementAtPoint(list, scenePt, tol, selectedIds);
      let hit = standardHit;
      if (!hit) {
        const connectorTol = Math.max(12 * touchScale, (16 * touchScale) / cameraRef.current.zoom);
        const connectorsOnly = list.filter((el) => el.type === 'arrow' || el.type === 'line');
        hit = pickElementAtPoint(connectorsOnly, scenePt, connectorTol, selectedIds);
      }
      if (hit) {
        if (hit.isLocked) return;

        // Figma / Excalidraw-grade group drill-in: double-click/tap enters the effective group
        const effGroup = getEffectiveGroupId(hit, editingGroupId);
        if (effGroup && selectedIds.length > 1) {
          setEditingGroupId(effGroup);
          const innerSelection = expandGroupSelection(list, [hit.id], effGroup);
          setSelectedIds(innerSelection);
          return;
        }

        if (
          hit.type === 'text' ||
          hit.type === 'rectangle' ||
          hit.type === 'diamond' ||
          hit.type === 'ellipse' ||
          hit.type === 'triangle' ||
          hit.type === 'cylinder' ||
          hit.type === 'parallelogram' ||
          hit.type === 'pill' ||
          hit.type === 'cloud' ||
          hit.type === 'callout' ||
          hit.type === 'table' ||
          hit.type === 'frame' ||
          hit.type === 'sticky' ||
          hit.type === 'card' ||
          hit.type === 'arrow' ||
          hit.type === 'line'
        ) {
          setSelectedIds([hit.id]);
          if (hit.type === 'table') {
            const rows = Math.max(1, hit.tableRows ?? hit.tableData?.length ?? 3);
            const cols = Math.max(1, hit.tableCols ?? hit.tableData?.[0]?.length ?? 3);
            const center = { x: hit.x + hit.width / 2, y: hit.y + hit.height / 2 };
            const localPt = hit.angle ? rotatePoint(scenePt, center, -hit.angle) : scenePt;
            const col = Math.max(0, Math.min(cols - 1, Math.floor(((localPt.x - hit.x) / Math.max(1, hit.width)) * cols)));
            const row = Math.max(0, Math.min(rows - 1, Math.floor(((localPt.y - hit.y) / Math.max(1, hit.height)) * rows)));
            const cellVal = hit.tableData?.[row]?.[col] ?? '';
            onStartEditText({
              elementId: hit.id,
              initialText: cellVal,
              isNewTextElement: false,
              tableCell: { row, col },
            });
          } else {
            const initialText =
              hit.type === 'card'
                ? [hit.cardTitle, hit.text].filter(Boolean).join('\n')
                : hit.text ?? '';
            onStartEditText({ elementId: hit.id, initialText, isNewTextElement: false });
          }
        }
        return;
      }

      const el: DrawElement = {
        ...createElementFromStyle('text', scenePt.x, scenePt.y, styleConfig),
        textAlign: 'left',
        width: 84,
        height: Math.round(styleConfig.fontSize * 1.4),
        text: '',
      };
      setLiveElements([...list, el]);
      setSelectedIds([el.id]);
      setEditingGroupId(null);
      onStartEditText({ elementId: el.id, initialText: '', isNewTextElement: true });
    },
    [
      cameraRef,
      commitSnapshot,
      editingGroupId,
      editingTextId,
      elementsRef,
      getLocalScreenPoint,
      onManualEdit,
      onStartEditText,
      screenToScene,
      selectedIds,
      setEditingGroupId,
      setLiveElements,
      setSelectedIds,
      styleConfig,
    ]
  );

  const handlePointerUp = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      cancelLongPress();
      flushPendingMove();
      pointersRef.current.delete(e.pointerId);
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }

      if (longPressTriggeredRef.current) {
        if (pointersRef.current.size === 0) {
          longPressTriggeredRef.current = false;
        }
        touchDownMetaRef.current = null;
        dragRef.current = { mode: 'none' };
        clearTransientOverlays();
        return;
      }

      const drag = dragRef.current;
      if (drag.mode === 'pinch') {
        if (pointersRef.current.size >= 2) {
          const pts = Array.from(pointersRef.current.values());
          drag.lastDist = Math.max(
            10,
            Math.hypot(pts[1].clientX - pts[0].clientX, pts[1].clientY - pts[0].clientY)
          );
          drag.lastMidX = (pts[0].clientX + pts[1].clientX) / 2;
          drag.lastMidY = (pts[0].clientY + pts[1].clientY) / 2;
          return;
        }
        if (pointersRef.current.size > 0) return;
      }

      dragRef.current = { mode: 'none' };
      clearTransientOverlays();

      const downMeta = touchDownMetaRef.current;
      touchDownMetaRef.current = null;

      if (drag.mode === 'pan' || drag.mode === 'pinch') {
        setCursorStyle(activeTool === 'hand' || spacePressed ? 'grab' : 'default');
        return;
      }

      if (drag.mode === 'erase') {
        if (drag.markedIds.size > 0) {
          const next = drag.snapshot.filter((el) => !drag.markedIds.has(el.id));
          commitSnapshot(drag.snapshot, next);
          onManualEdit?.();
          setSelectedIds((prev) => prev.filter((id) => !drag.markedIds.has(id)));
        }
        setEraseHoverIds(new Set());
        return;
      }

      const maybeTriggerTouchDoubleTap = () => {
        if (activeTool !== 'select' || e.pointerType === 'mouse' || !downMeta) return false;
        if (downMeta.pointerId !== e.pointerId) return false;
        const now = Date.now();
        const moveDist = Math.hypot(e.clientX - downMeta.clientX, e.clientY - downMeta.clientY);
        if (now - downMeta.time > 360 || moveDist > TOUCH_TAP_MAX_MOVE) {
          lastTouchTapRef.current = null;
          return false;
        }
        const prev = lastTouchTapRef.current;
        if (
          prev &&
          now - prev.time <= TOUCH_DOUBLE_TAP_MS &&
          Math.hypot(e.clientX - prev.clientX, e.clientY - prev.clientY) <= TOUCH_DOUBLE_TAP_MAX_DIST
        ) {
          lastTouchTapRef.current = null;
          lastTouchDoubleTapAtRef.current = now;
          runDoubleActionAt(e.clientX, e.clientY, e.pointerType === 'touch' ? 1.85 : 1.25);
          return true;
        }
        lastTouchTapRef.current = { time: now, clientX: e.clientX, clientY: e.clientY };
        return false;
      };

      if (drag.mode === 'marquee') {
        maybeTriggerTouchDoubleTap();
        return;
      }

      if (drag.mode === 'none') {
        maybeTriggerTouchDoubleTap();
        return;
      }

      if (drag.mode === 'move') {
        if (!drag.didMove) {
          if (drag.altClone) setLiveElements(drag.snapshot);
          if (drag.pendingClickIds) setSelectedIds(drag.pendingClickIds);
          maybeTriggerTouchDoubleTap();
          return;
        }
        lastTouchTapRef.current = null;
        const curr = elementsRef.current;
        if (curr !== drag.snapshot) {
          commitSnapshot(drag.snapshot, curr);
          onManualEdit?.();
        }
        return;
      }

      if (
        drag.mode === 'resize' ||
        drag.mode === 'rotate' ||
        drag.mode === 'endpoint' ||
        drag.mode === 'curve' ||
        drag.mode === 'waypoint'
      ) {
        if (drag.mode === 'rotate') {
          setCursorStyle('default');
        }
        const curr = elementsRef.current;
        if (curr !== drag.snapshot) {
          commitSnapshot(drag.snapshot, curr);
          onManualEdit?.();
        }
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
        if (
          drag.fromQuickLink &&
          tooTiny &&
          drag.quickLinkSourceId &&
          drag.quickLinkPortId
        ) {
          // Rapid Flowchart / Mind-Map Mode: 1-tap/click on any cardinal port spawns & connects a matching node!
          const spawned = spawnConnectedNodeFromPort(
            drag.snapshot,
            drag.quickLinkSourceId,
            drag.quickLinkPortId,
            styleConfig
          );
          if (spawned) {
            commitSnapshot(drag.snapshot, spawned.nextElements);
            onManualEdit?.();
            setSelectedIds([spawned.newNode.id]);
            onStartEditText({
              elementId: spawned.newNode.id,
              initialText: '',
              isNewTextElement: false,
            });
          } else {
            setLiveElements(drag.snapshot);
          }
        } else if (
          created &&
          (created.type === 'sticky' || created.type === 'card' || created.type === 'table') &&
          tooTiny
        ) {
          const defW = created.type === 'sticky' ? 210 : created.type === 'table' ? 320 : 256;
          const defH = created.type === 'sticky' ? 150 : created.type === 'table' ? 136 : 124;
          const sized = elementsRef.current.map((item) =>
            item.id === created.id ? { ...item, width: defW, height: defH } : item
          );
          commitSnapshot(drag.snapshot, sized);
          onManualEdit?.();
          setSelectedIds([created.id]);
          if (!toolLocked) setActiveTool('select');
          if (created.type === 'table') {
            onStartEditText({
              elementId: created.id,
              initialText: created.tableData?.[0]?.[0] ?? 'Column 1',
              isNewTextElement: false,
              tableCell: { row: 0, col: 0 },
            });
          } else {
            onStartEditText({
              elementId: created.id,
              initialText: created.type === 'card' ? `${created.cardTitle ?? 'Research Insight'}\n` : '',
              isNewTextElement: false,
            });
          }
        } else if (tooTiny || !created) {
          setLiveElements(drag.snapshot);
          if (!drag.fromQuickLink) setSelectedIds([]);
        } else {
          commitSnapshot(drag.snapshot, elementsRef.current);
          onManualEdit?.();
          if (drag.fromQuickLink) {
            setSelectedIds([created.id]);
          } else if (activeTool === 'freedraw') {
            setSelectedIds([]);
          } else if (!toolLocked) {
            setSelectedIds([created.id]);
            setActiveTool('select');
          } else {
            setSelectedIds([]);
          }
        }
      }
    },
    [
      activeTool,
      cancelLongPress,
      clearTransientOverlays,
      commitSnapshot,
      elementsRef,
      flushPendingMove,
      onManualEdit,
      onStartEditText,
      runDoubleActionAt,
      setActiveTool,
      setLiveElements,
      setSelectedIds,
      spacePressed,
      styleConfig,
      toolLocked,
    ]
  );

  const handlePointerCancel = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      cancelLongPress();
      cancelScheduledMove();
      pointersRef.current.delete(e.pointerId);
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      touchDownMetaRef.current = null;
      lastTouchTapRef.current = null;
      if (pointersRef.current.size === 0) {
        longPressTriggeredRef.current = false;
      }

      const drag = dragRef.current;
      if (drag.mode === 'pinch' && pointersRef.current.size > 0) return;

      if ('snapshot' in drag) {
        setLiveElements(drag.snapshot);
      }
      dragRef.current = { mode: 'none' };
      clearTransientOverlays();
      setEraseHoverIds(new Set());
      setCursorStyle(activeTool === 'hand' || spacePressed ? 'grab' : 'default');
    },
    [
      activeTool,
      cancelLongPress,
      cancelScheduledMove,
      clearTransientOverlays,
      setLiveElements,
      spacePressed,
    ]
  );

  const handleDoubleClick = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      // Suppress browser-synthesized dblclick right after our native touch double-tap handler ran
      if (Date.now() - lastTouchDoubleTapAtRef.current < 480) return;
      runDoubleActionAt(e.clientX, e.clientY, 1);
    },
    [runDoubleActionAt]
  );

  return useMemo(
    () => ({
      marqueeBox,
      snapBindTarget,
      snapBindPoint,
      hoveredElementId,
      hoveredQuickPort,
      isInteracting,
      rotationPivot,
      transformHud,
      alignmentGuides,
      eraseHoverIds,
      laserPoints,
      setLaserPoints,
      cursorStyle,
      handlePointerDown,
      handlePointerMove,
      handlePointerUp,
      handlePointerCancel,
      handleDoubleClick,
    }),
    [
      alignmentGuides,
      cursorStyle,
      eraseHoverIds,
      handleDoubleClick,
      handlePointerCancel,
      handlePointerDown,
      handlePointerMove,
      handlePointerUp,
      hoveredElementId,
      hoveredQuickPort,
      isInteracting,
      laserPoints,
      marqueeBox,
      rotationPivot,
      snapBindPoint,
      snapBindTarget,
      transformHud,
    ]
  );
}
