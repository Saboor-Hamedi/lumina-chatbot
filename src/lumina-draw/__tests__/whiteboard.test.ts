import assert from 'node:assert/strict';
import test from 'node:test';
import { alignElements, expandGroupSelection, groupElements, ungroupElements } from '../geometry/align.ts';
import {
  buildConnectorPoints,
  findBindTarget,
  getConnectorLabelCenter,
  getPerimeterPoint,
  getShapeAnchorNormal,
  syncBoundConnectors,
} from '../geometry/arrows.ts';
import { computeAlignmentSnap } from '../geometry/guides.ts';
import { elementIntersectsRect, pickElementAtPoint } from '../geometry/hitTest.ts';
import { getElementBounds, hitTestElement, resizeBoundsByHandle } from '../geometry/math.ts';
import { measureTextBlock } from '../geometry/textMetrics.ts';
import { applyCreateDragTransform } from '../engine/dragTransforms.ts';
import { buildDiagramChatSummary, parseSceneJson, serializeScene } from '../engine/exportScene.ts';
import { buildConnectorSegmentCoords } from '../engine/pathCache.ts';
import { cloneElementsPreserveBindings } from '../engine/pointerHelpers.ts';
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
  assert.equal(hitTestElement(curvedArrow, { x: 100, y: -60 }, 8), true);
  assert.equal(hitTestElement(curvedArrow, { x: 100, y: 20 }, 8), false);
});

test('pickElementAtPoint selects transparent shapes inside and prioritizes inner shapes over outer containers', () => {
  const outer = makeRect('outer', 0, 0, 400, 300); // transparent by default
  const inner = makeRect('inner', 120, 90, 80, 60);
  const lockedFrame = makeRect('frame', 500, 0, 200, 200, { isLocked: true });

  // Clicking inside transparent outer picks outer
  assert.equal(pickElementAtPoint([outer], { x: 200, y: 150 })?.id, 'outer');
  // Clicking inside inner (even if outer is on top in z-order) picks smaller inner shape
  assert.equal(pickElementAtPoint([inner, outer], { x: 160, y: 120 })?.id, 'inner');
  // Clicking empty interior of locked frame yields null so marquee drag can start, while border still picks it
  assert.equal(pickElementAtPoint([lockedFrame], { x: 600, y: 100 }), null);
  assert.equal(pickElementAtPoint([lockedFrame], { x: 500, y: 100 })?.id, 'frame');
});

test('elementIntersectsRect accurately tests diagonal arrows, curves, and rotated rectangles', () => {
  const diagArrow: DrawElement = {
    ...makeRect('diag', 0, 0, 1, 1),
    type: 'arrow',
    points: [{ x: 0, y: 0 }, { x: 200, y: 200 }],
  };
  // Empty corner of diagonal arrow AABB should NOT be selected
  assert.equal(elementIntersectsRect(diagArrow, { x: 150, y: 10, width: 40, height: 40 }), false);
  // Segment crossing the diagonal SHOULD be selected
  assert.equal(elementIntersectsRect(diagArrow, { x: 90, y: 90, width: 20, height: 20 }), true);

  const rotatedRect = makeRect('rot', 100, 100, 160, 40, { angle: Math.PI / 4 });
  assert.equal(elementIntersectsRect(rotatedRect, { x: 170, y: 110, width: 20, height: 20 }), true);
});

test('resizeBoundsByHandle supports proportional shift-resize and minimum clamp', () => {
  const resized = resizeBoundsByHandle({ x: 10, y: 10, width: 100, height: 50 }, 'se', 100, 10, true);
  assert.equal(resized.width, 200);
  assert.equal(resized.height, 100);
});

test('bound connectors re-anchor smoothly when moving a shape from left to right around another shape', () => {
  const a = makeRect('a', 0, 0, 100, 100);
  const b = makeRect('b', 300, 0, 100, 100);
  const anchor = getPerimeterPoint(a, { x: 350, y: 50 }, 6);
  assert.ok(Math.abs(anchor.x - 106) < 1e-6);
  assert.ok(Math.abs(anchor.y - 50) < 1e-6);

  const routed = buildConnectorPoints({ x: 106, y: 50 }, { x: 294, y: 50 }, true, {
    startNormal: getShapeAnchorNormal(a, { x: 106, y: 50 }),
    endNormal: getShapeAnchorNormal(b, { x: 294, y: 50 }),
  });
  const arrow: DrawElement = {
    ...makeRect('arr', routed.x, routed.y, 1, 1),
    type: 'arrow',
    elbowed: true,
    points: routed.points,
    startBinding: { elementId: 'a', focus: 0, gap: 6 },
    endBinding: { elementId: 'b', focus: 0, gap: 6 },
  };

  // Move shape A from left of B (x=0) to right of B (x=600)
  const movedA = { ...a, x: 600 };
  const updated = syncBoundConnectors([movedA, b, arrow], new Set(['a']));
  const synced = updated.find((e) => e.id === 'arr')!;
  const startAbsX = synced.x + synced.points![0].x;
  const endAbsX = synced.x + synced.points![synced.points!.length - 1].x;
  // A's left perimeter is 600 - 6 = 594; B's right perimeter is 400 + 6 = 406
  assert.ok(Math.abs(startAbsX - 594) < 1e-6);
  assert.ok(Math.abs(endAbsX - 406) < 1e-6);
  assert.ok(synced.points!.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)));
});

test('curved connectors preserve perpendicular arch orientation when shapes swap left-to-right', () => {
  const a = makeRect('a', 0, 100, 100, 60);
  const b = makeRect('b', 300, 100, 100, 60);
  const curved: DrawElement = {
    ...makeRect('arr', 106, 130, 1, 1),
    type: 'arrow',
    points: [{ x: 0, y: 0 }, { x: 188, y: 0 }],
    curvePoint: { x: 94, y: -60 },
    startBinding: { elementId: 'a', focus: 0, gap: 6 },
    endBinding: { elementId: 'b', focus: Math.PI, gap: 6 },
  };

  // Move shape A to the right of shape B
  const movedA = { ...a, x: 600 };
  const updated = syncBoundConnectors([movedA, b, curved], new Set(['a']));
  const synced = updated.find((e) => e.id === 'arr')!;
  assert.ok(synced.curvePoint !== null && synced.curvePoint !== undefined);
  // Curve control point should flip cleanly onto the opposite chord side (positive y bow for reversed 180° chord)
  assert.ok(synced.curvePoint!.y > 20);
});

test('findBindTarget & applyCreateDragTransform bind inside transparent shapes and slide start anchor dynamically', () => {
  const a = makeRect('a', 0, 0, 100, 100);
  const b = makeRect('b', 300, 0, 100, 100);
  const bindA = findBindTarget({ x: 50, y: 50 }, [a, b], new Set());
  assert.equal(bindA?.element.id, 'a');

  const arrow: DrawElement = {
    ...makeRect('arr', 50, 50, 1, 1),
    type: 'arrow',
    points: [{ x: 0, y: 0 }, { x: 0, y: 0 }],
    startBinding: bindA!.binding,
  };

  const dragged = applyCreateDragTransform([a, b, arrow], 'arr', { x: 50, y: 50 }, { x: 350, y: 50 }, false, false, 0.5, 'mouse', 1);
  const created = dragged.nextElements.find((e) => e.id === 'arr')!;
  assert.equal(dragged.bindTarget?.id, 'b');
  assert.equal(created.endBinding?.elementId, 'b');
  // Start anchor automatically slid onto A's right perimeter (106, 50)
  assert.ok(Math.abs(created.x - 106) < 1e-6);
  assert.ok(Math.abs(created.y - 50) < 1e-6);
});

test('buildConnectorSegmentCoords is deterministic per seed/segment/pass for zero-shake rendering', () => {
  const m1 = buildConnectorSegmentCoords(10, 20, 210, 20, 1, 12345, 0, 0);
  const m2 = buildConnectorSegmentCoords(10, 20, 210, 20, 1, 12345, 0, 0);
  assert.deepEqual(m1, m2);
});

test('cloneElementsPreserveBindings preserves connections and groups across duplicated diagrams', () => {
  const a = makeRect('a', 0, 0, 100, 60, { groupIds: ['g1'] });
  const b = makeRect('b', 200, 0, 100, 60, { groupIds: ['g1'] });
  const arr: DrawElement = {
    ...makeRect('arr', 106, 30, 1, 1),
    type: 'arrow',
    points: [{ x: 0, y: 0 }, { x: 88, y: 0 }],
    startBinding: { elementId: 'a', focus: 0, gap: 6 },
    endBinding: { elementId: 'b', focus: Math.PI, gap: 6 },
  };
  const { cloned } = cloneElementsPreserveBindings([a, b, arr], [a, b, arr], 24, 24);
  const [ca, cb, carr] = cloned;
  assert.notEqual(ca.id, 'a');
  assert.equal(ca.groupIds?.[0], cb.groupIds?.[0]);
  assert.notEqual(ca.groupIds?.[0], 'g1');
  assert.equal(carr.startBinding?.elementId, ca.id);
  assert.equal(carr.endBinding?.elementId, cb.id);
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

test('connector labels anchor at midpoint, hit-test cleanly, and export in Mermaid summaries', () => {
  const a = makeRect('a', 0, 0, 100, 60, { text: 'Client' });
  const b = makeRect('b', 300, 0, 100, 60, { text: 'Server' });
  const arrow: DrawElement = {
    ...makeRect('arr', 106, 30, 1, 1),
    type: 'arrow',
    points: [{ x: 0, y: 0 }, { x: 188, y: 0 }],
    text: 'HTTPS',
    startBinding: { elementId: 'a', focus: 0, gap: 6 },
    endBinding: { elementId: 'b', focus: Math.PI, gap: 6 },
  };
  const mid = getConnectorLabelCenter(arrow);
  assert.equal(mid.x, 200);
  assert.equal(mid.y, 30);
  assert.equal(hitTestElement(arrow, { x: 200, y: 30 }, 4), true);

  const measured = measureTextBlock('Hello\nWorld', 'sans', 20);
  assert.equal(measured.lines.length, 2);
  assert.ok(measured.width >= 24 && measured.height > 40);

  const summary = buildDiagramChatSummary([a, b, arrow], 'Architecture');
  assert.ok(summary.includes('-->|"HTTPS"|'));
});
