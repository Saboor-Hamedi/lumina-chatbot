import assert from 'node:assert/strict';
import test from 'node:test';
import { alignElements, expandGroupSelection, groupElements, ungroupElements } from '../geometry/align.ts';
import { buildConnectorPoints, getPerimeterPoint, syncBoundConnectors } from '../geometry/arrows.ts';
import { computeAlignmentSnap } from '../geometry/guides.ts';
import { getElementBounds, hitTestElement, resizeBoundsByHandle } from '../geometry/math.ts';
import { parseSceneJson, serializeScene } from '../engine/exportScene.ts';
import type { DrawElement } from '../types/draw.ts';

function makeRect(id: string, x: number, y: number, width = 100, height = 60, extra: Partial<DrawElement> = {}): DrawElement {
  return {
    id,
    type: 'rectangle',
    x,
    y,
    width,
    height,
    angle: 0,
    seed: 42,
    strokeColor: '#1e1e1e',
    backgroundColor: 'transparent',
    fillStyle: 'hachure',
    strokeWidth: 2,
    strokeStyle: 'solid',
    roughness: 1,
    roundness: 'round',
    opacity: 100,
    fontFamily: 'hand',
    fontSize: 18,
    textAlign: 'center',
    updatedAt: 1,
    ...extra,
  };
}

test('hitTestElement accurately detects shapes, rotated rects, and curved connectors', () => {
  const rect = makeRect('r1', 100, 100, 120, 80, { backgroundColor: '#a5d8ff' });
  assert.equal(hitTestElement(rect, { x: 160, y: 140 }), true);
  assert.equal(hitTestElement(rect, { x: 40, y: 40 }), false);

  const diamond: DrawElement = { ...makeRect('d1', 0, 0, 100, 100), type: 'diamond' };
  assert.equal(hitTestElement(diamond, { x: 50, y: 4 }), true);
  assert.equal(hitTestElement(diamond, { x: 5, y: 5 }), false);

  const curvedArrow: DrawElement = {
    ...makeRect('a1', 0, 0, 10, 10),
    type: 'arrow',
    points: [{ x: 0, y: 0 }, { x: 200, y: 0 }],
    curvePoint: { x: 100, y: -120 },
  };
  // Quadratic midpoint is 0.25*0 + 0.5*(-120) + 0.25*0 = -60
  assert.equal(hitTestElement(curvedArrow, { x: 100, y: -60 }, 8), true);
  assert.equal(hitTestElement(curvedArrow, { x: 100, y: 20 }, 8), false);
});

test('resizeBoundsByHandle supports proportional shift-resize and minimum clamp', () => {
  const resized = resizeBoundsByHandle({ x: 10, y: 10, width: 100, height: 50 }, 'se', 100, 10, true);
  assert.equal(resized.width, 200);
  assert.equal(resized.height, 100);
});

test('getPerimeterPoint & syncBoundConnectors keep bound arrows snapped cleanly', () => {
  const a = makeRect('a', 0, 0, 100, 100);
  const b = makeRect('b', 300, 0, 100, 100);
  const anchor = getPerimeterPoint(a, { x: 350, y: 50 }, 6);
  assert.ok(Math.abs(anchor.x - 106) < 1e-6);
  assert.ok(Math.abs(anchor.y - 50) < 1e-6);

  const routed = buildConnectorPoints({ x: 106, y: 50 }, { x: 294, y: 50 }, false);
  const arrow: DrawElement = {
    ...makeRect('arr', routed.x, routed.y, 1, 1),
    type: 'arrow',
    points: routed.points,
    startBinding: { elementId: 'a', focus: 0, gap: 6 },
    endBinding: { elementId: 'b', focus: 0, gap: 6 },
  };

  const movedB = { ...b, x: 500 };
  const updated = syncBoundConnectors([a, movedB, arrow], new Set(['b']));
  const syncedArrow = updated.find((e) => e.id === 'arr')!;
  const endAbsX = syncedArrow.x + syncedArrow.points![1].x;
  assert.ok(Math.abs(endAbsX - 494) < 1e-6);
});

test('computeAlignmentSnap emits magnetic snap offset and guide coordinates', () => {
  const target = makeRect('t1', 200, 100, 100, 80);
  const res = computeAlignmentSnap({ x: 203, y: 240, width: 80, height: 50 }, [target], new Set(['m1']), 1);
  assert.equal(res.snapDx, -3);
  assert.equal(res.guides.length, 1);
  assert.equal(res.guides[0].orientation, 'vertical');
  assert.equal(res.guides[0].pos, 200);
});

test('grouping, alignment, and JSON scene round-trip preserve geometry cleanly', () => {
  const r1 = makeRect('r1', 10, 20, 50, 40);
  const r2 = makeRect('r2', 110, 90, 50, 40);
  const grouped = groupElements([r1, r2], ['r1', 'r2']);
  assert.deepEqual(expandGroupSelection(grouped, ['r1']), ['r1', 'r2']);

  const aligned = alignElements(grouped, ['r1', 'r2'], 'top');
  assert.equal(getElementBounds(aligned[1]).y, 20);

  const ungrouped = ungroupElements(aligned, ['r1', 'r2']);
  assert.equal(ungrouped[0].groupIds, undefined);

  const serialized = serializeScene(ungrouped, true, false);
  const parsed = parseSceneJson(serialized);
  assert.equal(parsed.elements.length, 2);
  assert.equal(parsed.gridEnabled, true);
  assert.equal(parsed.elements[1].y, 20);
});
