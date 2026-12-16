import { useCallback, useRef, useState } from 'react';
import type React from 'react';
import {
  applyCreateDragTransform,
  applyEndpointTransform,
  applyMoveTransform,
  applyResizeTransform,
  createElementFromStyle,
} from '../engine/dragTransforms';
import { findBindTarget, getPerimeterPoint, syncBoundConnectors } from '../geometry/arrows';
import {
  getElementBounds,
  getElementCenter,
  getSelectionBounds,
  getSelectionHandles,
  hitTestElement,
  normalizeRect,
  randomSeed,
  rectIntersectsRect,
  snapValue,
  uid,
} from '../geometry/math';
import type {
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
  styleConfig: StyleConfig;
  snapToGrid: boolean;
  spacePressed: boolean;
  cameraRef: React.MutableRefObject<Camera>;
  screenToScene: (sx: number, sy: number) => Point;
  panBy: (dx: number, dy: number) => void;
  setLiveElements: (updater: DrawElement[] | ((prev: DrawElement[]) => DrawElement[])) => void;
  commitSnapshot: (prev: DrawElement[], next: DrawElement[]) => void;
  onStartEditText: (state: EditingTextState) => void;
}

type DragSession =
  | { mode: 'none' }
  | { mode: 'pan'; lastClientX: number; lastClientY: number }
  | {
      mode: 'move';
      snapshot: DrawElement[];
      startScene: Point;
      origPositions: Map<string, { x: number; y: number }>;
      movingIds: Set<string>;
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
  styleConfig,
  snapToGrid,
  spacePressed,
  cameraRef,
  screenToScene,
  panBy,
  setLiveElements,
  commitSnapshot,
  onStartEditText,
}: UseDrawInteractionArgs) {
  const dragRef = useRef<DragSession>({ mode: 'none' });
  const [marqueeBox, setMarqueeBox] = useState<Bounds | null>(null);
  const [snapBindTarget, setSnapBindTarget] = useState<DrawElement | null>(null);
  const [eraseHoverIds, setEraseHoverIds] = useState<Set<string>>(() => new Set());
  const [laserPoints, setLaserPoints] = useState<LaserPoint[]>([]);
  const [cursorStyle, setCursorStyle] = useState<string>('default');

  const getLocalScreenPoint = (e: React.PointerEvent | React.MouseEvent): Point => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return { x: e.clientX, y: e.clientY };
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (e.button !== 0 && e.button !== 1) return;
      e.currentTarget.setPointerCapture(e.pointerId);

      const screenPt = getLocalScreenPoint(e);
      const scenePt = screenToScene(screenPt.x, screenPt.y);

      if (e.button === 1 || activeTool === 'hand' || spacePressed) {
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
          if (hitTestElement(snapshot[i], scenePt, 10 / cameraRef.current.zoom)) {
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
          ...createElementFromStyle(
            'text',
            snapValue(scenePt.x, snapToGrid),
            snapValue(scenePt.y, snapToGrid),
            styleConfig
          ),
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

        if (selectedEls.length > 0) {
          const single = selectedEls.length === 1 ? selectedEls[0] : null;
          const selBounds = single ? getElementBounds(single) : getSelectionBounds(selectedEls);
          if (selBounds) {
            const isConn = single && (single.type === 'arrow' || single.type === 'line');
            const handles = getSelectionHandles(
              selBounds,
              cameraRef.current.zoom,
              single?.angle ?? 0,
              isConn ? single : null
            );
            const hitHandle = handles.find(
              (h) => Math.hypot(scenePt.x - h.x, scenePt.y - h.y) <= 10 / cameraRef.current.zoom
            );

            if (hitHandle) {
              if ((hitHandle.id === 'start' || hitHandle.id === 'end') && single) {
                dragRef.current = { mode: 'endpoint', snapshot: currentEls, elementId: single.id, endKey: hitHandle.id };
                return;
              }
              if (hitHandle.id === 'rotate' && single) {
                const center = getElementCenter(single);
                const startAng = Math.atan2(scenePt.y - center.y, scenePt.x - center.x);
                dragRef.current = {
                  mode: 'rotate',
                  snapshot: currentEls,
                  elementId: single.id,
                  center,
                  startAngleOffset: single.angle - startAng,
                };
                return;
              }
              dragRef.current = {
                mode: 'resize',
                snapshot: currentEls,
                handle: hitHandle.id,
                origBox: selBounds,
                targetIds: selectedEls.map((item) => item.id),
                origMap: new Map(selectedEls.map((item) => [item.id, item])),
              };
              return;
            }
          }
        }

        const tol = 8 / cameraRef.current.zoom;
        let hitEl: DrawElement | null = null;
        for (let i = currentEls.length - 1; i >= 0; i -= 1) {
          if (hitTestElement(currentEls[i], scenePt, tol)) {
            hitEl = currentEls[i];
            break;
          }
        }

        if (hitEl) {
          const nextSel = e.shiftKey
            ? selectedIds.includes(hitEl.id)
              ? selectedIds.filter((id) => id !== hitEl!.id)
              : [...selectedIds, hitEl.id]
            : selectedIds.includes(hitEl.id)
              ? selectedIds
              : [hitEl.id];
          setSelectedIds(nextSel);

          if (nextSel.length > 0) {
            let workingEls = currentEls;
            let workingSel = nextSel;
            if (e.altKey) {
              const clones = workingEls
                .filter((el) => workingSel.includes(el.id))
                .map((el) => ({
                  ...el,
                  id: uid(),
                  seed: randomSeed(),
                  points: el.points ? el.points.map((p) => ({ ...p })) : undefined,
                  startBinding: null,
                  endBinding: null,
                  updatedAt: Date.now(),
                }));
              workingEls = [...workingEls, ...clones];
              workingSel = clones.map((c) => c.id);
              setLiveElements(workingEls);
              setSelectedIds(workingSel);
            }

            const origPositions = new Map<string, { x: number; y: number }>();
            workingEls.forEach((el) => {
              if (workingSel.includes(el.id)) origPositions.set(el.id, { x: el.x, y: el.y });
            });
            dragRef.current = {
              mode: 'move',
              snapshot: currentEls,
              startScene: scenePt,
              origPositions,
              movingIds: new Set(workingSel),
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
      } else if (activeTool === 'arrow' || activeTool === 'line') {
        const bind = findBindTarget(scenePt, snapshot, new Set([newEl.id]));
        const startAnchor = bind ? getPerimeterPoint(bind.element, scenePt, 6) : { x: sx, y: sy };
        newEl.x = startAnchor.x;
        newEl.y = startAnchor.y;
        newEl.startBinding = bind?.binding ?? null;
        newEl.points = [
          { x: 0, y: 0 },
          { x: 0, y: 0 },
        ];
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
      const screenPt = getLocalScreenPoint(e);
      const scenePt = screenToScene(screenPt.x, screenPt.y);
      const drag = dragRef.current;

      if (drag.mode === 'none') {
        if (activeTool === 'hand' || spacePressed) {
          setCursorStyle('grab');
        } else if (activeTool === 'select') {
          const selectedEls = elementsRef.current.filter((el) => selectedIds.includes(el.id));
          if (selectedEls.length > 0) {
            const single = selectedEls.length === 1 ? selectedEls[0] : null;
            const bounds = single ? getElementBounds(single) : getSelectionBounds(selectedEls);
            if (bounds) {
              const isConn = single && (single.type === 'arrow' || single.type === 'line');
              const handles = getSelectionHandles(
                bounds,
                cameraRef.current.zoom,
                single?.angle ?? 0,
                isConn ? single : null
              );
              const hit = handles.find(
                (h) => Math.hypot(scenePt.x - h.x, scenePt.y - h.y) <= 10 / cameraRef.current.zoom
              );
              if (hit) {
                setCursorStyle(hit.cursor);
                return;
              }
            }
          }
          const hoverAny = elementsRef.current.some((el) =>
            hitTestElement(el, scenePt, 8 / cameraRef.current.zoom)
          );
          setCursorStyle(hoverAny ? 'move' : 'default');
        } else if (activeTool === 'eraser') {
          setCursorStyle('cell');
        } else {
          setCursorStyle('crosshair');
        }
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
        for (let i = curr.length - 1; i >= 0; i -= 1) {
          if (hitTestElement(curr[i], scenePt, 10 / cameraRef.current.zoom)) {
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
        const hits = elementsRef.current
          .filter((el) => rectIntersectsRect(box, getElementBounds(el)))
          .map((el) => el.id);
        setSelectedIds(drag.additive ? Array.from(new Set([...drag.baseSelected, ...hits])) : hits);
        return;
      }

      if (drag.mode === 'move') {
        const dx = snapValue(scenePt.x - drag.startScene.x, snapToGrid);
        const dy = snapValue(scenePt.y - drag.startScene.y, snapToGrid);
        setLiveElements((prev) => applyMoveTransform(prev, drag.origPositions, drag.movingIds, dx, dy));
        return;
      }

      if (drag.mode === 'resize') {
        setLiveElements((prev) =>
          applyResizeTransform(
            prev,
            drag.origMap,
            drag.origBox,
            drag.handle,
            drag.targetIds,
            scenePt,
            snapToGrid,
            e.shiftKey
          )
        );
        return;
      }

      if (drag.mode === 'rotate') {
        let ang = Math.atan2(scenePt.y - drag.center.y, scenePt.x - drag.center.x) + drag.startAngleOffset;
        if (e.shiftKey) {
          const step = Math.PI / 12;
          ang = Math.round(ang / step) * step;
        }
        const changedSet = new Set([drag.elementId]);
        setLiveElements((prev) =>
          syncBoundConnectors(
            prev.map((el) => (el.id === drag.elementId ? { ...el, angle: ang } : el)),
            changedSet
          )
        );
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
          const res = applyCreateDragTransform(
            prev,
            drag.elementId,
            drag.startScene,
            scenePt,
            snapToGrid,
            e.shiftKey
          );
          setSnapBindTarget(res.bindTarget);
          return res.nextElements;
        });
      }
    },
    [
      activeTool,
      cameraRef,
      elementsRef,
      panBy,
      screenToScene,
      selectedIds,
      setLiveElements,
      setSelectedIds,
      snapToGrid,
      spacePressed,
    ]
  );

  const handlePointerUp = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      const drag = dragRef.current;
      dragRef.current = { mode: 'none' };
      setMarqueeBox(null);
      setSnapBindTarget(null);

      if (drag.mode === 'pan') {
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

      if (drag.mode === 'move' || drag.mode === 'resize' || drag.mode === 'rotate' || drag.mode === 'endpoint') {
        const curr = elementsRef.current;
        if (curr !== drag.snapshot) commitSnapshot(drag.snapshot, curr);
        return;
      }

      if (drag.mode === 'create') {
        const created = elementsRef.current.find((el) => el.id === drag.elementId);
        let tooTiny = !created;
        if (created) {
          if (created.type === 'freedraw') {
            tooTiny = (created.points?.length ?? 0) < 2;
          } else if (created.type === 'arrow' || created.type === 'line') {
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
    [
      activeTool,
      commitSnapshot,
      elementsRef,
      setActiveTool,
      setLiveElements,
      setSelectedIds,
      spacePressed,
      toolLocked,
    ]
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

  return {
    marqueeBox,
    snapBindTarget,
    eraseHoverIds,
    laserPoints,
    setLaserPoints,
    cursorStyle,
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
    handleDoubleClick,
  };
}
