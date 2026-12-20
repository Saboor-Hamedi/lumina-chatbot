import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyDiagramThemeToElements,
  DIAGRAM_THEMES,
  findMatchesInElements,
  replaceAllMatchesInElements,
  replaceSingleMatchInElements,
} from '../engine/diagramThemes.ts';
import {
  alignElements,
  expandGroupSelection,
  getContainedFrameElementIds,
  getElementDisplayName,
  groupElements,
  reverseConnectors,
  swapShapeType,
  ungroupElements,
} from '../geometry/align.ts';
import {
  buildConnectorPoints,
  collectRoutingObstacles,
  findBindTarget,
  findMagneticPortSnap,
  getConnectorLabelCenter,
  getPerimeterPoint,
  getShapeAnchorNormal,
  getShapeQuickPorts,
  syncBoundConnectors,
} from '../geometry/arrows.ts';
import { computeAlignmentSnap } from '../geometry/guides.ts';
import {
  elementIntersectsRect,
  getTableCellAtScenePoint,
  pickElementAtPoint,
} from '../geometry/hitTest.ts';
import {
  getElementBounds,
  getElementCenter,
  getSelectionBounds,
  getSelectionHandles,
  hitTestElement,
  resizeBoundsByHandle,
} from '../geometry/math.ts';
import {
  applyStylePatchToElements,
  measureTextBlock,
  resolveCommittedTextElements,
} from '../geometry/textMetrics.ts';
import { autoLayoutElements } from '../geometry/autoLayout.ts';
import {
  applyCreateDragTransform,
  applyResizeTransform,
  applyRotateTransform,
  applyTableStructureAction,
  applyWaypointTransform,
  createElementFromStyle,
  removeWaypointAt,
  spawnConnectedNodeFromPort,
} from '../engine/dragTransforms.ts';
import {
  buildDiagramChatSummary,
  buildMultiPagePdfFromJpegs,
  collectScopedDiagramElements,
  exportToMermaidCode,
  exportToSvgString,
  getAskLuminaPromptHint,
  parseSceneJson,
  serializeExcalidrawScene,
  serializeScene,
} from '../engine/exportScene.ts';
import { DEFAULT_STYLE, resolveLabelColorForFill } from '../constants/defaults.ts';
import {
  clearRecentColorsForTest,
  getRecentColors,
  hexToHsv,
  hsvToHex,
  recordRecentColor,
} from '../components/DrawColorPicker.tsx';
import { createArchIconElement, getArchIconPreset } from '../constants/archIcons.ts';
import { parseDiagramTextToElements } from '../engine/mermaidImport.ts';
import { parseSmartPasteText } from '../engine/smartPaste.ts';
import { buildConnectorSegmentCoords } from '../engine/pathCache.ts';
import {
  parseDrawClipboardText,
  serializeDrawClipboardText,
} from '../hooks/useDrawKeyboard.ts';
import {
  cloneElementsPreserveBindings,
  hitTestSelectionHandle,
  resolveHoverState,
  resolveSelectPointerDown,
  ROTATE_CURSOR,
} from '../engine/pointerHelpers.ts';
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
  const r1 = makeRect('r1', 10, 20, 50, 40, { name: 'Alpha Node' });
  const r2 = makeRect('r2', 110, 90, 50, 40);
  const { nextElements: grouped, groupId } = groupElements([r1, r2], ['r1', 'r2']);
  assert.ok(groupId);
  assert.deepEqual(expandGroupSelection(grouped, ['r1']), ['r1', 'r2']);
  // Drilled into group: individual member can be selected without ungrouping
  assert.deepEqual(expandGroupSelection(grouped, ['r1'], groupId), ['r1']);

  // Aligning inside the group (drilled-in) aligns members cleanly
  const aligned = alignElements(grouped, ['r1', 'r2'], 'top', groupId);
  assert.equal(getElementBounds(aligned[1]).y, 20);

  const ungrouped = ungroupElements(aligned, ['r1', 'r2']);
  assert.equal(ungrouped[0].groupIds, undefined);

  const serialized = serializeScene(ungrouped, true, false, 'dots', { [groupId!]: 'Cluster A' });
  const parsed = parseSceneJson(serialized);
  assert.equal(parsed.elements.length, 2);
  assert.equal(parsed.gridEnabled, true);
  assert.equal(parsed.elements[0].name, 'Alpha Node');
  assert.equal(parsed.elements[1].y, 20);
  assert.equal(parsed.groupNames?.[groupId!], 'Cluster A');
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

test('Lumina frames hit-test header and perimeter without trapping interior shapes', () => {
  const frame: DrawElement = {
    ...makeRect('fr1', 50, 50, 400, 260, { text: 'Retrieval Layer' }),
    type: 'frame',
  };
  const innerCard: DrawElement = {
    ...makeRect('c1', 120, 120, 220, 110, {
      cardKind: 'paper',
      cardTitle: 'Dense Passage Retrieval',
      cardSource: 'arXiv:2004.04906',
      text: 'Dual encoder retrieval benchmark',
    }),
    type: 'card',
  };

  // Frame header bar hits frame
  assert.equal(hitTestElement(frame, { x: 140, y: 64 }), true);
  // Frame empty interior does NOT trap pointer
  assert.equal(hitTestElement(frame, { x: 240, y: 240 }), false);
  // Inner Knowledge Card is picked cleanly inside frame
  assert.equal(pickElementAtPoint([frame, innerCard], { x: 200, y: 160 })?.id, 'c1');
});

test('Knowledge Card text commit splits title/body and v2 JSON round-trip preserves Lumina metadata', () => {
  const card: DrawElement = {
    ...makeRect('card1', 10, 20, 250, 120, {
      fillStyle: 'tint',
      cardKind: 'claim',
      cardTitle: 'Initial',
      cardSource: 'arXiv:2401.12345',
      text: 'Old body',
    }),
    type: 'card',
  };

  const committed = resolveCommittedTextElements([card], 'card1', 'Hybrid RRF improves recall\n+14% nDCG@10 on SciFact', false);
  assert.equal(committed.changed, true);
  const updatedCard = committed.nextElements[0];
  assert.equal(updatedCard.cardTitle, 'Hybrid RRF improves recall');
  assert.equal(updatedCard.text, '+14% nDCG@10 on SciFact');

  const json = serializeScene([updatedCard], true, true, 'lines');
  const parsed = parseSceneJson(json);
  assert.equal(parsed.gridStyle, 'lines');
  assert.equal(parsed.elements[0].type, 'card');
  assert.equal(parsed.elements[0].fillStyle, 'tint');
  assert.equal(parsed.elements[0].cardKind, 'claim');
  assert.equal(parsed.elements[0].cardSource, 'arXiv:2401.12345');

  const summary = buildDiagramChatSummary([updatedCard], 'Research Map');
  assert.ok(summary.includes('Lumina Canvas "Research Map"'));
  assert.ok(summary.includes('Hybrid RRF improves recall'));
  assert.ok(summary.includes('arXiv:2401.12345'));
});

test('parseDiagramTextToElements converts Mermaid flowcharts with subgraphs and quick-flow shorthand', () => {
  const mermaidSrc = `flowchart LR
    subgraph Retrieval["Local Hybrid Retrieval"]
      Q(("User Query")) --> B["BM25"]
      Q --> V["pgvector"]
      B --> R{"RRF Fusion"}
      V --> R
    end
    R -->|"Top-K"| L["LLM Reply"]`;
  const parsed = parseDiagramTextToElements(mermaidSrc, 80, 80);
  assert.equal(parsed.nodeCount, 5);
  assert.equal(parsed.edgeCount, 5);
  assert.ok(parsed.elements.some((el) => el.type === 'frame' && el.text === 'Local Hybrid Retrieval'));
  assert.ok(parsed.elements.some((el) => el.type === 'arrow' && el.text === 'Top-K'));

  const quick = parseDiagramTextToElements('Query -> Hybrid Search -> Grounded Answer', 40, 40);
  assert.equal(quick.nodeCount, 3);
  assert.equal(quick.edgeCount, 2);
});

test('autoLayoutElements arranges connected graphs topologically and syncs bound connectors', () => {
  const n1 = makeRect('n1', 500, 400, 140, 64, { text: 'Start' });
  const n2 = makeRect('n2', 40, 40, 140, 64, { text: 'End' });
  const edge: DrawElement = {
    ...makeRect('e1', 500, 400, 1, 1),
    type: 'arrow',
    points: [{ x: 0, y: 0 }, { x: -300, y: -300 }],
    startBinding: { elementId: 'n1', focus: 0, gap: 6 },
    endBinding: { elementId: 'n2', focus: 0, gap: 6 },
  };

  const laidOut = autoLayoutElements([n1, n2, edge], [], 'LR');
  const outN1 = laidOut.find((el) => el.id === 'n1')!;
  const outN2 = laidOut.find((el) => el.id === 'n2')!;
  const outEdge = laidOut.find((el) => el.id === 'e1')!;
  assert.ok(outN1.x < outN2.x, 'Upstream node should be placed to the left of downstream node in LR layout');
  assert.ok(outEdge.points && outEdge.points.length >= 2);
  const startAbsX = outEdge.x + outEdge.points[0].x;
  assert.ok(Math.abs(startAbsX - (outN1.x + outN1.width + 6)) < 2);
});

test('Dist H and Dist V are strictly idempotent on spaced AND overlapping varied-width shapes (never blow apart)', () => {
  // Case 1: Spaced shapes with uneven widths — endpoints must remain strictly pinned
  const s1 = makeRect('s1', 0, 50, 120, 60);
  const s2 = makeRect('s2', 150, 50, 80, 60);
  const s3 = makeRect('s3', 400, 50, 100, 60);
  const ids = ['s1', 's2', 's3'];

  const pass1 = alignElements([s1, s2, s3], ids, 'distH');
  assert.equal(pass1[0].x, 0, 'First shape stays strictly pinned');
  assert.equal(pass1[2].x, 400, 'Last shape stays strictly pinned');
  // Available space = 400 - 120 - 80 = 200 -> gap = 100 -> s2.x = 120 + 100 = 220
  assert.ok(Math.abs(pass1[1].x - 220) < 1e-4);

  // Repeated clicks (5x) must produce ZERO drift
  let curr = pass1;
  for (let i = 0; i < 5; i += 1) {
    curr = alignElements(curr, ids, 'distH');
  }
  assert.deepEqual(
    curr.map((e) => e.x),
    pass1.map((e) => e.x)
  );

  // Case 2: Overlapping varied-width shapes (the exact case that previously exploded outward every click!)
  const o1 = makeRect('o1', 100, 100, 400, 60);
  const o2 = makeRect('o2', 120, 110, 80, 60);
  const o3 = makeRect('o3', 140, 120, 100, 60);
  const oIds = ['o1', 'o2', 'o3'];

  const untangled1 = alignElements([o1, o2, o3], oIds, 'distH');
  const untangled2 = alignElements(untangled1, oIds, 'distH');
  const untangled5 = alignElements(alignElements(alignElements(untangled2, oIds, 'distH'), oIds, 'distH'), oIds, 'distH');
  assert.deepEqual(
    untangled5.map((e) => e.x),
    untangled1.map((e) => e.x),
    'Overlapping shapes untangle once and stay 100% stable across repeated Dist H clicks'
  );

  // Case 3: Dist V idempotence
  const v1 = makeRect('v1', 20, 10, 80, 180);
  const v2 = makeRect('v2', 20, 40, 80, 50);
  const v3 = makeRect('v3', 20, 70, 80, 60);
  const vIds = ['v1', 'v2', 'v3'];
  const dv1 = alignElements([v1, v2, v3], vIds, 'distV');
  const dv4 = alignElements(alignElements(alignElements(dv1, vIds, 'distV'), vIds, 'distV'), vIds, 'distV');
  assert.deepEqual(
    dv4.map((e) => e.y),
    dv1.map((e) => e.y),
    'Dist V must never drift across repeated clicks'
  );
});

test('group-aware align, Pack H/V, Match W/H, frame containment, naming, and hidden elements work cleanly', () => {
  // Two grouped items + one standalone item: aligning top must keep the group's internal vertical offset intact
  const gA = makeRect('gA', 0, 100, 60, 40, { groupIds: ['grp_1'] });
  const gB = makeRect('gB', 0, 160, 60, 40, { groupIds: ['grp_1'] });
  const solo = makeRect('solo', 200, 20, 80, 80);

  const aligned = alignElements([gA, gB, solo], ['gA', 'gB', 'solo'], 'top');
  const outGA = aligned.find((e) => e.id === 'gA')!;
  const outGB = aligned.find((e) => e.id === 'gB')!;
  assert.equal(outGA.y, 20);
  assert.equal(outGB.y - outGA.y, 60, 'Internal group offset preserved during align');

  // Pack H uses exact 24px gap and Match W matches primary width
  const packed = alignElements([makeRect('p1', 0, 0, 100, 40), makeRect('p2', 300, 0, 60, 40)], ['p1', 'p2'], 'packH');
  assert.equal(packed[1].x, 124);
  const matched = alignElements(packed, ['p1', 'p2'], 'matchWidth');
  assert.equal(matched[1].width, 100);

  // Frame containment finds unlocked elements inside frame, ignores outside elements, and marquee inside frame skips frame
  const frame: DrawElement = { ...makeRect('f1', 0, 0, 400, 300, { text: 'Stage' }), type: 'frame' };
  const inside = makeRect('in1', 80, 90, 100, 60);
  const outside = makeRect('out1', 600, 90, 100, 60);
  assert.deepEqual(getContainedFrameElementIds([frame, inside, outside], new Set(['f1'])), ['in1']);
  assert.equal(elementIntersectsRect(frame, { x: 60, y: 80, width: 140, height: 100 }), false);
  assert.equal(elementIntersectsRect(inside, { x: 60, y: 80, width: 140, height: 100 }), true);

  // Display name resolution and hidden element skip
  const hidden = makeRect('h1', 10, 10, 100, 100, { name: 'Secret', isHidden: true, backgroundColor: '#ffffff' });
  assert.equal(getElementDisplayName(hidden), 'Secret');
  assert.equal(hitTestElement(hidden, { x: 50, y: 50 }), false);
  assert.equal(pickElementAtPoint([hidden], { x: 50, y: 50 }), null);
});

test('Excalidraw import merges bound containerId text, embedded files images, curved arrows, and exports cleanly back', () => {
  const excalidrawDoc = {
    type: 'excalidraw',
    version: 2,
    elements: [
      {
        id: 'box-1',
        type: 'rectangle',
        x: 40,
        y: 60,
        width: 180,
        height: 80,
        strokeColor: '#1e1e1e',
        backgroundColor: '#dbeafe',
        fillStyle: 'solid',
        strokeWidth: 2,
        opacity: 100,
        locked: false,
      },
      {
        id: 'lbl-1',
        type: 'text',
        containerId: 'box-1',
        text: 'API Gateway',
        x: 70,
        y: 90,
        width: 120,
        height: 24,
        fontSize: 18,
      },
      {
        id: 'arr-1',
        type: 'arrow',
        x: 226,
        y: 100,
        points: [
          [0, 0],
          [70, -35],
          [140, 0],
        ],
        startBinding: { elementId: 'box-1', focus: 0, gap: 6 },
        endArrowhead: 'triangle',
      },
      {
        id: 'img-1',
        type: 'image',
        fileId: 'file-abc',
        x: 400,
        y: 60,
        width: 120,
        height: 80,
      },
    ],
    files: {
      'file-abc': {
        id: 'file-abc',
        dataURL: 'data:image/png;base64,iVBORw0KGgo=',
        mimeType: 'image/png',
      },
    },
  };

  const parsed = parseSceneJson(JSON.stringify(excalidrawDoc));
  assert.equal(parsed.sourceFormat, 'excalidraw');
  assert.equal(parsed.elements.length, 3, 'Bound container text should merge into parent rectangle');

  const box = parsed.elements.find((e) => e.id === 'box-1')!;
  assert.equal(box.text, 'API Gateway');
  const arrow = parsed.elements.find((e) => e.id === 'arr-1')!;
  assert.ok(arrow.curvePoint, '3-point curved Excalidraw arrow should preserve curvePoint');
  const img = parsed.elements.find((e) => e.id === 'img-1')!;
  assert.equal(img.imageDataUrl, 'data:image/png;base64,iVBORw0KGgo=');

  // Round-trip 2-way Excalidraw export
  const exported = serializeExcalidrawScene(parsed.elements);
  const reParsed = parseSceneJson(exported);
  assert.equal(reParsed.sourceFormat, 'excalidraw');
  assert.equal(reParsed.elements.find((e) => e.id === 'box-1')?.text, 'API Gateway');
});

test('Magnetic quick-connect ports snap cleanly and initiate bound arrow drag directly from Select tool', () => {
  const a = makeRect('a', 100, 100, 120, 60);
  const b = makeRect('b', 340, 100, 120, 60);

  const portsA = getShapeQuickPorts(a, 14, 6);
  const eastPort = portsA.find((p) => p.id === 'e')!;
  assert.equal(eastPort.perimeterX, 226);
  assert.equal(eastPort.perimeterY, 130);

  // Clicking East quick-connect port spawns a live bound arrow in create mode
  const down = resolveSelectPointerDown({
    currentEls: [a, b],
    selectedIds: ['a'],
    scenePt: { x: eastPort.x, y: eastPort.y },
    clientX: eastPort.x,
    clientY: eastPort.y,
    shiftKey: false,
    altKey: false,
    zoom: 1,
    touchScale: 1,
  });
  assert.equal(down.drag.mode, 'create');
  assert.ok(down.nextLiveElements && down.nextLiveElements.length === 3);
  const spawnedArrow = down.nextLiveElements[2];
  assert.equal(spawnedArrow.type, 'arrow');
  assert.equal(spawnedArrow.startBinding?.elementId, 'a');

  // Dragging near West port of shape B magnetically snaps onto exact West perimeter (334, 130)
  const nearWestB = { x: 330, y: 132 };
  const snapped = findMagneticPortSnap(nearWestB, b, 1, 6);
  assert.ok(snapped);
  assert.equal(snapped.id, 'w');
  assert.equal(snapped.perimeterX, 334);
  assert.equal(snapped.perimeterY, 130);
});

test('Smart elbow connector routing automatically detours around intermediate obstacle shapes', () => {
  const src = makeRect('src', 0, 100, 100, 60);
  const obstacle = makeRect('obs', 180, 70, 120, 120);
  const dst = makeRect('dst', 380, 100, 100, 60);

  const obstacles = collectRoutingObstacles([src, obstacle, dst], new Set(['src', 'dst', 'arr']));
  assert.equal(obstacles.length, 1);

  const routed = buildConnectorPoints({ x: 106, y: 130 }, { x: 374, y: 130 }, true, {
    startNormal: { x: 1, y: 0 },
    endNormal: { x: -1, y: 0 },
    obstacles,
  });

  // Must detour above or below the obstacle (y < 70 or y > 190), never cutting straight through y=130
  assert.ok(routed.points.length >= 4, 'Detoured orthogonal path should have at least 4 vertices');
  const absPts = routed.points.map((p) => ({ x: routed.x + p.x, y: routed.y + p.y }));
  const hasDetourY = absPts.some((p) => p.y < 68 || p.y > 192);
  assert.equal(hasDetourY, true, 'Elbow connector should route cleanly above or below blocking obstacle');

  // Verify no interior segment passes through the obstacle rectangle (180..300, 70..190)
  for (let i = 0; i < absPts.length - 1; i += 1) {
    const a = absPts[i];
    const b = absPts[i + 1];
    const minX = Math.min(a.x, b.x);
    const maxX = Math.max(a.x, b.x);
    const minY = Math.min(a.y, b.y);
    const maxY = Math.max(a.y, b.y);
    const hitsObstacle = maxX > 180 && minX < 300 && maxY > 70 && minY < 190;
    assert.equal(hitsObstacle, false, `Segment ${i} should not intersect obstacle`);
  }
});

test('Manual connector waypoints persist when dragging bound shapes and remove cleanly on double-click', () => {
  const a = makeRect('a', 0, 100, 100, 60);
  const b = makeRect('b', 300, 100, 100, 60);
  const arrow: DrawElement = {
    ...makeRect('arr', 106, 130, 1, 1),
    type: 'arrow',
    elbowed: true,
    points: [{ x: 0, y: 0 }, { x: 94, y: 0 }, { x: 188, y: 0 }],
    waypoints: [{ x: 94, y: 0 }],
    startBinding: { elementId: 'a', focus: 0, gap: 6 },
    endBinding: { elementId: 'b', focus: Math.PI, gap: 6 },
  };

  // Drag waypoint 0 to absolute scene coordinate (200, 40)
  const withWp = applyWaypointTransform([a, b, arrow], 'arr', 0, { x: 200, y: 40 }, false);
  const arrWithWp = withWp.find((e) => e.id === 'arr')!;
  assert.equal(arrWithWp.waypoints?.length, 1);
  assert.equal(arrWithWp.x + arrWithWp.waypoints![0].x, 200);
  assert.equal(arrWithWp.y + arrWithWp.waypoints![0].y, 40);

  // Move bound shape B; manual waypoint stays anchored at exact scene coordinate (200, 40)
  const movedB = { ...b, y: 200 };
  const synced = syncBoundConnectors([a, movedB, arrWithWp], new Set(['b']));
  const arrSynced = synced.find((e) => e.id === 'arr')!;
  assert.equal(arrSynced.waypoints?.length, 1);
  assert.ok(Math.abs(arrSynced.x + arrSynced.waypoints![0].x - 200) < 1e-6);
  assert.ok(Math.abs(arrSynced.y + arrSynced.waypoints![0].y - 40) < 1e-6);

  // Double-click remove waypoint restores clean auto-routing
  const removed = removeWaypointAt(synced, 'arr', 0);
  const arrRemoved = removed.find((e) => e.id === 'arr')!;
  assert.equal(arrRemoved.waypoints, undefined);
});

test('Architecture icon nodes render vector icon paths in SVG export and preserve iconName in JSON round-trip', () => {
  const llmPreset = getArchIconPreset('llm')!;
  const llmNode = createArchIconElement(llmPreset, 120, 80);
  assert.equal(llmNode.iconName, 'llm');
  assert.equal(llmNode.text, llmPreset.defaultText);

  const svg = exportToSvgString([llmNode], false);
  assert.ok(svg.includes('<path '), 'Exported SVG should contain vector icon path markup');
  assert.ok(svg.includes(llmPreset.defaultText));

  const json = serializeScene([llmNode], true, false, 'dots');
  const parsed = parseSceneJson(json);
  assert.equal(parsed.elements[0].iconName, 'llm');
});

test('collectScopedDiagramElements extracts only selected subgraph and internal edges for Live Chat Sync', () => {
  const n1 = makeRect('n1', 0, 0, 100, 60, { text: 'Query' });
  const n2 = makeRect('n2', 200, 0, 100, 60, { text: 'Vector DB' });
  const n3 = makeRect('n3', 400, 0, 100, 60, { text: 'Unselected' });
  const e12: DrawElement = {
    ...makeRect('e12', 106, 30, 1, 1),
    type: 'arrow',
    points: [{ x: 0, y: 0 }, { x: 88, y: 0 }],
    startBinding: { elementId: 'n1', focus: 0, gap: 6 },
    endBinding: { elementId: 'n2', focus: Math.PI, gap: 6 },
  };
  const e23: DrawElement = {
    ...makeRect('e23', 306, 30, 1, 1),
    type: 'arrow',
    points: [{ x: 0, y: 0 }, { x: 88, y: 0 }],
    startBinding: { elementId: 'n2', focus: 0, gap: 6 },
    endBinding: { elementId: 'n3', focus: Math.PI, gap: 6 },
  };

  const scoped = collectScopedDiagramElements([n1, n2, n3, e12, e23], ['n1', 'n2']);
  assert.equal(scoped.isSelectionScope, true);
  assert.deepEqual(
    scoped.elements.map((e) => e.id).sort(),
    ['e12', 'n1', 'n2'],
    'Should include selected nodes and internal connecting arrow, excluding unselected nodes and external edges'
  );

  const expandHint = getAskLuminaPromptHint('expand', true);
  assert.ok(expandHint.includes('```mermaid'));
  assert.ok(expandHint.toLowerCase().includes('selected'));
});

test('exportToSvgString matches canvas parity for rounded diamonds, rounded elbows, start/end arrowheads, and ink ribbons', () => {
  const diamond: DrawElement = {
    ...makeRect('d1', 10, 10, 120, 80, { roundness: 'round' }),
    type: 'diamond',
  };
  const elbow: DrawElement = {
    ...makeRect('e1', 0, 0, 100, 100, { roundness: 'round', text: 'Route' }),
    type: 'arrow',
    elbowed: true,
    startArrowhead: 'dot',
    endArrowhead: 'triangle',
    points: [
      { x: 0, y: 0 },
      { x: 60, y: 0 },
      { x: 60, y: 80 },
      { x: 120, y: 80 },
    ],
  };
  const ink: DrawElement = {
    ...makeRect('f1', 20, 20, 40, 20),
    type: 'freedraw',
    points: [
      { x: 0, y: 0 },
      { x: 15, y: 6 },
      { x: 35, y: 12 },
    ],
    pressures: [0.4, 0.7, 0.5],
  };

  const svg = exportToSvgString([diamond, elbow, ink], true);
  assert.ok(svg.includes(' Q '), 'Rounded diamond, elbow bends, and ink ribbon should emit quadratic SVG curves');
  assert.ok(svg.includes('<circle '), 'Start dot arrowhead should emit an SVG circle');
  assert.ok(svg.includes('<polygon '), 'End triangle arrowhead should emit a filled SVG polygon');
  assert.ok(svg.includes('Route'), 'Connector label should be present in SVG');
});

test('Cross-vault clipboard payload round-trips elements and preserves legacy blueprint grid mapping', () => {
  const node = makeRect('clip1', 40, 50, 140, 70, { text: 'Vault Node' });
  const serialized = serializeDrawClipboardText([node]);
  const parsed = parseDrawClipboardText(serialized);
  assert.ok(parsed && parsed.length === 1);
  assert.equal(parsed[0].text, 'Vault Node');
  assert.equal(parseDrawClipboardText('regular plain text'), null);

  const legacyBlueprintJson = JSON.stringify({
    type: 'lumina-draw',
    version: 2,
    elements: [node],
    gridEnabled: true,
    gridStyle: 'blueprint',
  });
  const migrated = parseSceneJson(legacyBlueprintJson);
  assert.equal(migrated.gridStyle, 'lines');
});

test('swapShapeType morphs shapes while preserving text/styles and re-anchoring bound arrows, and empty connector labels normalize cleanly', () => {
  const src = makeRect('s1', 0, 100, 120, 80, {
    text: 'Decision',
    strokeColor: '#2563eb',
    backgroundColor: '#dbeafe',
    angle: 0.2,
  });
  const dst = makeRect('s2', 300, 100, 120, 80, { text: 'Next' });
  const locked = makeRect('s3', 0, 260, 100, 60, { isLocked: true });
  const arrow: DrawElement = {
    ...makeRect('arr1', 126, 140, 1, 1, { text: 'Initial' }),
    type: 'arrow',
    points: [{ x: 0, y: 0 }, { x: 168, y: 0 }],
    startBinding: { elementId: 's1', focus: 0, gap: 6 },
    endBinding: { elementId: 's2', focus: Math.PI, gap: 6 },
  };

  const swappedDiamond = swapShapeType([src, dst, locked, arrow], ['s1', 's3'], 'diamond');
  const d1 = swappedDiamond.find((e) => e.id === 's1')!;
  const l1 = swappedDiamond.find((e) => e.id === 's3')!;
  const a1 = swappedDiamond.find((e) => e.id === 'arr1')!;
  assert.equal(d1.type, 'diamond');
  assert.equal(d1.text, 'Decision');
  assert.equal(d1.strokeColor, '#2563eb');
  assert.equal(d1.backgroundColor, '#dbeafe');
  assert.equal(d1.angle, 0.2);
  assert.equal(l1.type, 'rectangle', 'Locked shapes must not be morphed');
  assert.equal(a1.startBinding?.elementId, 's1');
  assert.ok(Number.isFinite(a1.x) && Number.isFinite(a1.y));

  const swappedEllipse = swapShapeType(swappedDiamond, ['s1'], 'ellipse');
  assert.equal(swappedEllipse.find((e) => e.id === 's1')?.type, 'ellipse');

  // Whitespace-only connector label commits cleanly as empty string
  const clearedLabel = resolveCommittedTextElements([src, dst, arrow], 'arr1', '   \n  ', false);
  assert.equal(clearedLabel.changed, true);
  assert.equal(clearedLabel.nextElements.find((e) => e.id === 'arr1')?.text, '');
});

test('Figma-style chain equal-gap snapping snaps a 3rd shape to match neighbor gap and emits paired spacing badges', () => {
  // Two horizontal shapes with an exact 40px gap: [0..100] and [140..240]
  const a = makeRect('a', 0, 100, 100, 60);
  const b = makeRect('b', 140, 100, 100, 60);
  // Dragging 3rd shape near x=283 (3px off ideal 240 + 40 = 280)
  const snap = computeAlignmentSnap({ x: 283, y: 100, width: 100, height: 60 }, [a, b], new Set(['c']), 1);
  assert.equal(snap.snapDx, -3);
  const spacingGuides = snap.guides.filter((g) => g.kind === 'spacing');
  assert.equal(spacingGuides.length, 2);
  assert.equal(spacingGuides[0].label, '40px');
  assert.equal(spacingGuides[1].label, '40px');
});

test('reverseConnectors flips points, waypoints, and start/end bindings while preserving curve geometry', () => {
  const arrow: DrawElement = {
    ...makeRect('arr', 100, 50, 200, 1),
    type: 'arrow',
    points: [{ x: 0, y: 0 }, { x: 200, y: 0 }],
    curvePoint: { x: 100, y: -40 },
    startBinding: { elementId: 'n1', focus: 0, gap: 6 },
    endBinding: { elementId: 'n2', focus: Math.PI, gap: 6 },
  };
  const reversed = reverseConnectors([arrow], ['arr'])[0];
  assert.equal(reversed.x, 300);
  assert.equal(reversed.y, 50);
  assert.deepEqual(reversed.points, [{ x: 0, y: 0 }, { x: -200, y: 0 }]);
  assert.equal(reversed.startBinding?.elementId, 'n2');
  assert.equal(reversed.endBinding?.elementId, 'n1');
  // Curve control point remains at exact same absolute coordinate (200, 10)
  assert.equal(reversed.x + reversed.curvePoint!.x, 200);
  assert.equal(reversed.y + reversed.curvePoint!.y, 10);
});

test('parseSmartPasteText converts Mermaid, Markdown bullet lists, and plain text into live canvas elements', () => {
  const mermaidRes = parseSmartPasteText('Query -> Hybrid Search -> Answer', { x: 500, y: 300 }, DEFAULT_STYLE);
  assert.equal(mermaidRes?.kind, 'mermaid');
  assert.ok((mermaidRes?.elements.length ?? 0) >= 5);

  const listRes = parseSmartPasteText('- Collect papers\n- Build index\n- Evaluate RAG', { x: 400, y: 250 }, DEFAULT_STYLE);
  assert.equal(listRes?.kind, 'list');
  assert.equal(listRes?.elements.length, 3);
  assert.ok(listRes?.elements.every((el) => el.type === 'sticky'));
  assert.equal(listRes?.elements[0].text, 'Collect papers');

  const textRes = parseSmartPasteText('https://arxiv.org/abs/2004.04906', { x: 300, y: 200 }, DEFAULT_STYLE);
  assert.equal(textRes?.kind, 'text');
  assert.equal(textRes?.elements.length, 1);
  assert.equal(textRes?.elements[0].type, 'text');
});

test('exportToMermaidCode emits subgraphs for frames, shapes, and labeled arrows, and SVG supports transparent background', () => {
  const frame: DrawElement = { ...makeRect('f1', 0, 0, 500, 220, { text: 'Retrieval Stage' }), type: 'frame' };
  const n1 = makeRect('n1', 30, 70, 140, 60, { text: 'Query' });
  const n2: DrawElement = { ...makeRect('n2', 280, 70, 140, 60, { text: 'Relevant?' }), type: 'diamond' };
  const edge: DrawElement = {
    ...makeRect('e1', 176, 100, 1, 1, { text: 'Top-K' }),
    type: 'arrow',
    points: [{ x: 0, y: 0 }, { x: 98, y: 0 }],
    startBinding: { elementId: 'n1', focus: 0, gap: 6 },
    endBinding: { elementId: 'n2', focus: Math.PI, gap: 6 },
  };

  const mermaid = exportToMermaidCode([frame, n1, n2, edge]);
  assert.ok(mermaid.startsWith('flowchart LR'));
  assert.ok(mermaid.includes('subgraph S1["Retrieval Stage"]'));
  assert.ok(mermaid.includes('N1["Query"]'));
  assert.ok(mermaid.includes('N2{"Relevant?"}'));
  assert.ok(mermaid.includes('N1 -->|"Top-K"| N2'));

  const transparentSvg = exportToSvgString([n1], false, false);
  const opaqueSvg = exportToSvgString([n1], false, true);
  assert.equal(transparentSvg.includes('fill="#f9fafc"'), false);
  assert.equal(opaqueSvg.includes('fill="#f9fafc"'), true);
});

test('computeAlignmentSnap ignores bound arrows, lines, freedraw strokes, and enclosing frames to prevent drag shake', () => {
  const shapeA = makeRect('a', 100, 100, 120, 60);
  const boundArrow: DrawElement = {
    ...makeRect('arr1', 226, 130, 1, 1),
    type: 'arrow',
    points: [{ x: 0, y: 0 }, { x: 140, y: 0 }],
    startBinding: { elementId: 'a', focus: 0, gap: 6 },
  };
  const stroke: DrawElement = {
    ...makeRect('pen1', 102, 101, 1, 1),
    type: 'freedraw',
    points: [{ x: 0, y: 0 }, { x: 120, y: 60 }],
  };
  // Moving shapeA by 2px right brings its right edge within 4px of boundArrow's tail and aligned with its Y
  const snap = computeAlignmentSnap(
    { x: 102, y: 101, width: 120, height: 60 },
    [shapeA, boundArrow, stroke],
    new Set(['a']),
    1
  );
  assert.equal(snap.snapDx, 0);
  assert.equal(snap.snapDy, 0);
  assert.equal(snap.guides.length, 0);
});

test('Ctrl+Click toggles individual shapes, Shift+Click spans multiple shapes at once, and Ctrl/Shift empty drag is additive marquee', () => {
  const s1 = makeRect('s1', 0, 0, 80, 60);
  const s2 = makeRect('s2', 120, 0, 80, 60);
  const s3 = makeRect('s3', 240, 0, 80, 60);
  const far = makeRect('far', 600, 400, 80, 60);
  const all = [s1, s2, s3, far];

  // Ctrl+Click s3 while s1 is selected adds s3 without selecting s2
  const ctrlAdd = resolveSelectPointerDown({
    currentEls: all,
    selectedIds: ['s1'],
    scenePt: { x: 280, y: 30 },
    clientX: 280,
    clientY: 30,
    shiftKey: false,
    altKey: false,
    deepSelectKey: true,
    zoom: 1,
    touchScale: 1,
  });
  assert.deepEqual(ctrlAdd.nextSelectedIds, ['s1', 's3']);

  // Ctrl+Click s1 again toggles s1 off, leaving s3 selected
  const ctrlToggleOff = resolveSelectPointerDown({
    currentEls: all,
    selectedIds: ['s1', 's3'],
    scenePt: { x: 40, y: 30 },
    clientX: 40,
    clientY: 30,
    shiftKey: false,
    altKey: false,
    deepSelectKey: true,
    zoom: 1,
    touchScale: 1,
  });
  assert.deepEqual(ctrlToggleOff.nextSelectedIds, ['s3']);

  // Shift+Click s3 while s1 is selected spans s1..s3 (including s2 in between), excluding far
  const shiftSpan = resolveSelectPointerDown({
    currentEls: all,
    selectedIds: ['s1'],
    scenePt: { x: 280, y: 30 },
    clientX: 280,
    clientY: 30,
    shiftKey: true,
    altKey: false,
    deepSelectKey: false,
    zoom: 1,
    touchScale: 1,
  });
  assert.deepEqual(new Set(shiftSpan.nextSelectedIds), new Set(['s1', 's2', 's3']));

  // Ctrl+Drag on empty space initiates additive marquee preserving baseSelected
  const ctrlMarquee = resolveSelectPointerDown({
    currentEls: all,
    selectedIds: ['s1'],
    scenePt: { x: 450, y: 30 },
    clientX: 450,
    clientY: 30,
    shiftKey: false,
    altKey: false,
    deepSelectKey: true,
    zoom: 1,
    touchScale: 1,
  });
  assert.equal(ctrlMarquee.drag.mode, 'marquee');
  if (ctrlMarquee.drag.mode === 'marquee') {
    assert.equal(ctrlMarquee.drag.additive, true);
    assert.deepEqual(ctrlMarquee.drag.baseSelected, ['s1']);
  }
});

test('Lightweight HSV/Hex color conversion and filled-shape text contrast resolution work accurately', () => {
  for (const hex of ['#2563eb', '#059669', '#e11d48', '#ffffff', '#000000']) {
    const hsv = hexToHsv(hex);
    assert.equal(hsvToHex(hsv.h, hsv.s, hsv.v), hex);
  }
  // Dark ink on dark cobalt/slate solid fill flips to crisp white for legibility
  assert.equal(resolveLabelColorForFill('#181b20', '#2563eb', 'solid'), '#ffffff');
  assert.equal(resolveLabelColorForFill('#181b20', '#334155', 'solid'), '#ffffff');
  // Light ink on white solid fill flips to dark obsidian ink
  assert.equal(resolveLabelColorForFill('#eceff4', '#ffffff', 'solid'), '#181b20');
  // High-contrast dark ink on pastel mist stays unchanged
  assert.equal(resolveLabelColorForFill('#181b20', '#dbeafe', 'tint'), '#181b20');
});

test('Group and multi-selection rotation orbits shapes rigidly, rotates connectors/ink, and activates via rotate handle', () => {
  const a = makeRect('g1', 50, 70, 100, 60); // center (100, 100)
  const b = makeRect('g2', 250, 70, 100, 60); // center (300, 100)
  const ink: DrawElement = {
    ...makeRect('ink1', 150, 100, 40, 20),
    type: 'freedraw',
    points: [
      { x: 0, y: 0 },
      { x: 40, y: 0 },
      { x: 40, y: 20 },
    ],
  };
  const internalArrow: DrawElement = {
    ...makeRect('arr_in', 156, 100, 88, 1),
    type: 'arrow',
    points: [
      { x: 0, y: 0 },
      { x: 88, y: 0 },
    ],
    startBinding: { elementId: 'g1', focus: 0, gap: 6 },
    endBinding: { elementId: 'g2', focus: Math.PI, gap: 6 },
  };
  const externalNode = makeRect('ext', 500, 70, 100, 60);
  const externalArrow: DrawElement = {
    ...makeRect('arr_ext', 356, 100, 138, 1),
    type: 'arrow',
    points: [
      { x: 0, y: 0 },
      { x: 138, y: 0 },
    ],
    startBinding: { elementId: 'g2', focus: 0, gap: 6 },
    endBinding: { elementId: 'ext', focus: Math.PI, gap: 6 },
  };

  const groupedRes = groupElements(
    [a, b, ink, internalArrow, externalNode, externalArrow],
    ['g1', 'g2', 'ink1', 'arr_in']
  );
  assert.ok(groupedRes.groupId);
  const scene = groupedRes.nextElements;
  const groupIds = ['g1', 'g2', 'ink1', 'arr_in'];
  const groupEls = scene.filter((el) => groupIds.includes(el.id));
  const selBounds = getSelectionBounds(groupEls)!;
  const handles = getSelectionHandles(selBounds, 1, 0, null);
  const rotateHandle = handles.find((h) => h.id === 'rotate')!;
  assert.ok(rotateHandle);

  // Clicking the rotate handle on a multi-selected group initiates group rotation mode
  const down = resolveSelectPointerDown({
    currentEls: scene,
    selectedIds: groupIds,
    scenePt: { x: rotateHandle.x, y: rotateHandle.y },
    clientX: rotateHandle.x,
    clientY: rotateHandle.y,
    shiftKey: false,
    altKey: false,
    zoom: 1,
    touchScale: 1,
  });
  assert.equal(down.drag.mode, 'rotate');
  if (down.drag.mode === 'rotate') {
    assert.deepEqual(new Set(down.drag.targetIds), new Set(groupIds));
    assert.equal(down.drag.singleOrigAngle, null);

    // Rotate the entire group +90° clockwise around its shared center
    const rotated90 = applyRotateTransform(
      scene,
      down.drag.origMap,
      down.drag.targetIds,
      down.drag.center,
      Math.PI / 2
    );
    const aRot = rotated90.find((el) => el.id === 'g1')!;
    const bRot = rotated90.find((el) => el.id === 'g2')!;
    const inkRot = rotated90.find((el) => el.id === 'ink1')!;
    const arrInRot = rotated90.find((el) => el.id === 'arr_in')!;
    const extRot = rotated90.find((el) => el.id === 'ext')!;
    const arrExtRot = rotated90.find((el) => el.id === 'arr_ext')!;

    // Both grouped shapes rotated +90° and kept exact 200px center-to-center distance
    assert.ok(Math.abs(aRot.angle - Math.PI / 2) < 1e-6);
    assert.ok(Math.abs(bRot.angle - Math.PI / 2) < 1e-6);
    const ca = getElementCenter(aRot);
    const cb = getElementCenter(bRot);
    assert.ok(Math.abs(Math.hypot(cb.x - ca.x, cb.y - ca.y) - 200) < 1e-4);
    assert.ok(Math.abs(ca.x - cb.x) < 1e-4); // Horizontal pair became vertical
    assert.ok(cb.y > ca.y);

    // Freedraw ink rotated rigidly into points with angle === 0
    assert.equal(inkRot.angle, 0);
    assert.equal(inkRot.points?.length, 3);
    const inkDelta01 = inkRot.points![1];
    assert.ok(Math.abs(inkDelta01.x) < 1e-4 && Math.abs(inkDelta01.y - 40) < 1e-4);

    // Internal arrow rotated rigidly to point vertically downward
    const arrStart = { x: arrInRot.x + arrInRot.points![0].x, y: arrInRot.y + arrInRot.points![0].y };
    const arrEnd = { x: arrInRot.x + arrInRot.points![1].x, y: arrInRot.y + arrInRot.points![1].y };
    assert.ok(Math.abs(arrEnd.x - arrStart.x) < 1e-4);
    assert.ok(Math.abs(arrEnd.y - arrStart.y - 88) < 1e-4);

    // External stationary shape stayed untouched while external arrow stayed synced to rotated g2
    assert.equal(extRot.x, externalNode.x);
    assert.equal(extRot.y, externalNode.y);
    const extArrStart = { x: arrExtRot.x + arrExtRot.points![0].x, y: arrExtRot.y + arrExtRot.points![0].y };
    assert.ok(Math.hypot(extArrStart.x - cb.x, extArrStart.y - cb.y) < 70);

    // Full 360° rotation returns every grouped element to its exact original position
    const rotated360 = applyRotateTransform(
      scene,
      down.drag.origMap,
      down.drag.targetIds,
      down.drag.center,
      Math.PI * 2
    );
    const a360 = rotated360.find((el) => el.id === 'g1')!;
    const b360 = rotated360.find((el) => el.id === 'g2')!;
    assert.ok(Math.abs(a360.x - a.x) < 1e-4 && Math.abs(a360.y - a.y) < 1e-4);
    assert.ok(Math.abs(b360.x - b.x) < 1e-4 && Math.abs(b360.y - b.y) < 1e-4);
  }
});

test('Figma-style corner-outer rotate zone and proportional group resize', () => {
  const rectA = makeRect('ra', 100, 100, 120, 80, { fontSize: 16 });
  const rectB = makeRect('rb', 260, 120, 100, 60, { angle: Math.PI / 6, fontSize: 20 });
  const group = [rectA, rectB];
  const bounds = getSelectionBounds(group)!;

  // Hovering slightly outside the NW corner activates rotate handle and rotate cursor
  const outerNw = { x: bounds.x - 16, y: bounds.y - 16 };
  assert.equal(hitTestSelectionHandle(group, outerNw, 1, 1)?.id, 'rotate');
  const hover = resolveHoverState(
    'select',
    false,
    false,
    'mouse',
    group,
    ['ra', 'rb'],
    outerNw,
    1
  );
  assert.equal(hover.cursor, ROTATE_CURSOR);

  // Resizing the group 2x scales both dimensions and font sizes proportionally
  const origMap = new Map(group.map((el) => [el.id, { ...el }]));
  const resized = applyResizeTransform(
    group,
    origMap,
    bounds,
    'se',
    ['ra', 'rb'],
    { x: bounds.x + bounds.width * 2, y: bounds.y + bounds.height * 2 },
    false,
    false
  );
  const nextA = resized.find((el) => el.id === 'ra')!;
  const nextB = resized.find((el) => el.id === 'rb')!;
  assert.ok(Math.abs(nextA.width - 240) < 1e-4);
  assert.ok(Math.abs(nextA.height - 160) < 1e-4);
  assert.equal(nextA.fontSize, 32);
  assert.equal(nextB.fontSize, 40);
});

test('Rapid flowchart mode spawns connected nodes and cascades to avoid overlap', () => {
  const start = makeRect('n0', 100, 100, 140, 70, {
    backgroundColor: '#dbeafe',
    fillStyle: 'solid',
    text: 'Start',
  });
  const first = spawnConnectedNodeFromPort([start], 'n0', 'e', DEFAULT_STYLE);
  assert.ok(first);
  assert.equal(first.nextElements.length, 3); // start + newNode + connector
  assert.equal(first.newNode.type, 'rectangle');
  assert.equal(first.newNode.backgroundColor, '#dbeafe');
  assert.equal(first.connector.startBinding?.elementId, 'n0');
  assert.equal(first.connector.endBinding?.elementId, first.newNode.id);
  assert.ok(first.newNode.x > start.x + start.width);

  // Spawning a second node from the same East port cascades vertically to avoid overlapping the first
  const second = spawnConnectedNodeFromPort(first.nextElements, 'n0', 'e', DEFAULT_STYLE);
  assert.ok(second);
  assert.equal(second.nextElements.length, 5);
  assert.ok(
    Math.abs(second.newNode.y - first.newNode.y) >= 40,
    'Second spawned node should cascade neatly away from the first'
  );
});

test('New diagram shapes and editable table support hit-test, shape swap, SVG export, and JSON round-trip', () => {
  const shapes: DrawElement['type'][] = [
    'triangle',
    'cylinder',
    'parallelogram',
    'pill',
    'cloud',
    'callout',
  ];
  const created = shapes.map((type, idx) =>
    createElementFromStyle(type, idx * 180, 40, DEFAULT_STYLE)
  );
  for (const el of created) {
    el.width = 140;
    el.height = 90;
    el.backgroundColor = '#e0f2fe';
    el.text = el.type;
    // Center point must hit-test positively
    assert.equal(
      hitTestElement(el, { x: el.x + el.width / 2, y: el.y + el.height / 2 }),
      true,
      `Expected center hit on ${el.type}`
    );
  }

  // Swapping shape type works across all new geometric shapes
  const swapped = swapShapeType(created, [created[0].id], 'cylinder');
  assert.equal(swapped[0].type, 'cylinder');

  // Table creation, hit-test, SVG export, and JSON round-trip
  const table = createElementFromStyle('table', 40, 220, DEFAULT_STYLE);
  table.width = 320;
  table.height = 136;
  table.tableData = [
    ['Service', 'Owner', 'SLA'],
    ['Auth API', 'Core', '99.9%'],
    ['Search', 'ML', '99.5%'],
  ];
  assert.equal(hitTestElement(table, { x: 200, y: 280 }), true);

  const all = [...created, table];
  const svg = exportToSvgString(all, false, true);
  assert.ok(svg.includes('<svg'));
  assert.ok(svg.includes('Auth API'));

  const json = serializeScene(all, true, false, 'dots');
  const parsed = parseSceneJson(json);
  assert.equal(parsed.elements.length, all.length);
  const parsedTable = parsed.elements.find((e) => e.type === 'table')!;
  assert.ok(parsedTable);
  assert.equal(parsedTable.tableRows, 3);
  assert.equal(parsedTable.tableCols, 3);
  assert.equal(parsedTable.tableHeader, true);
  assert.equal(parsedTable.tableData?.[1]?.[0], 'Auth API');
});

test('Recent colors store deduplicates and caps at 7, and PDF generator produces valid PDF 1.4', () => {
  clearRecentColorsForTest();
  const palette = [
    '#111111',
    '#222222',
    '#333333',
    '#444444',
    '#555555',
    '#666666',
    '#777777',
    '#888888',
  ];
  for (const hex of palette) recordRecentColor(hex);
  assert.equal(getRecentColors().length, 7);
  assert.equal(getRecentColors()[0], '#888888');
  assert.equal(getRecentColors().includes('#111111'), false);

  // Re-picking an existing color moves it to the front without duplicating
  recordRecentColor('#333');
  assert.equal(getRecentColors().length, 7);
  assert.equal(getRecentColors()[0], '#333333');

  // Verify pure-TS multi-page PDF 1.4 binary structure
  const dummyJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0xff, 0xd9]);
  const pdf = buildMultiPagePdfFromJpegs([
    { jpegBytes: dummyJpeg, widthPx: 1600, heightPx: 900 },
    { jpegBytes: dummyJpeg, widthPx: 1600, heightPx: 900 },
  ]);
  const text = new TextDecoder('latin1').decode(pdf);
  assert.ok(text.startsWith('%PDF-1.4\n'));
  assert.ok(text.includes('/Count 2'));
  assert.ok(text.includes('/Filter /DCTDecode'));
  assert.ok(text.includes('xref\n'));
  assert.ok(text.trimEnd().endsWith('%%EOF'));
});

test('Targeted table row/column deletion, insertion, and cell hit-testing work at any index', () => {
  const table = createElementFromStyle('table', 100, 100, DEFAULT_STYLE);
  table.width = 300;
  table.height = 150;
  table.tableRows = 3;
  table.tableCols = 3;
  table.tableData = [
    ['H1', 'H2', 'H3'],
    ['A1', 'A2', 'A3'],
    ['B1', 'B2', 'B3'],
  ];

  // Hit-testing exact middle cell (row 1, col 1)
  assert.deepEqual(getTableCellAtScenePoint(table, { x: 250, y: 175 }), { row: 1, col: 1 });
  // Hit-testing top-right cell (row 0, col 2)
  assert.deepEqual(getTableCellAtScenePoint(table, { x: 360, y: 120 }), { row: 0, col: 2 });

  // Delete middle column (index 1 -> H2/A2/B2 removed, H1 & H3 preserved)
  const afterDelCol = applyTableStructureAction(table, 'deleteColAt', 1);
  assert.equal(afterDelCol.tableCols, 2);
  assert.deepEqual(afterDelCol.tableData, [
    ['H1', 'H3'],
    ['A1', 'A3'],
    ['B1', 'B3'],
  ]);

  // Delete middle row (index 1 -> A1/A3 removed, header & B row preserved)
  const afterDelRow = applyTableStructureAction(afterDelCol, 'deleteRowAt', 1);
  assert.equal(afterDelRow.tableRows, 2);
  assert.deepEqual(afterDelRow.tableData, [
    ['H1', 'H3'],
    ['B1', 'B3'],
  ]);

  // Insert row above index 1 and column left of index 1
  const afterInsRow = applyTableStructureAction(afterDelRow, 'insertRowAbove', 1);
  assert.equal(afterInsRow.tableRows, 3);
  assert.deepEqual(afterInsRow.tableData?.[1], ['', '']);
  assert.deepEqual(afterInsRow.tableData?.[2], ['B1', 'B3']);

  const afterInsCol = applyTableStructureAction(afterInsRow, 'insertColLeft', 1);
  assert.equal(afterInsCol.tableCols, 3);
  assert.equal(afterInsCol.tableData?.[0]?.[0], 'H1');
  assert.equal(afterInsCol.tableData?.[0]?.[2], 'H3');
});

test('Touch-screen ergonomics pick nearest overlapping handle, tag touch drag sessions, and honor pen-only palm rejection', () => {
  const smallBox = createElementFromStyle('rectangle', 100, 100, DEFAULT_STYLE);
  smallBox.width = 24;
  smallBox.height = 24;

  // On a small 24x24 shape with touchScale=1.85 (hit radius 22.2px), all corners are within radius;
  // nearest-handle picking must choose 'se' when finger taps closest to bottom-right corner (124, 124).
  const hitSe = hitTestSelectionHandle([smallBox], { x: 126, y: 125 }, 1, 1.85);
  assert.equal(hitSe?.id, 'se');

  // Tapping closest to top-left corner (100, 100) must pick 'nw'.
  const hitNw = hitTestSelectionHandle([smallBox], { x: 98, y: 99 }, 1, 1.85);
  assert.equal(hitNw?.id, 'nw');

  // Touch select-down on a shape tags drag.isTouch = true for finger-jitter forgiveness; mouse sets isTouch = false.
  const touchMove = resolveSelectPointerDown({
    currentEls: [smallBox],
    selectedIds: [],
    scenePt: { x: 112, y: 112 },
    clientX: 112,
    clientY: 112,
    shiftKey: false,
    altKey: false,
    zoom: 1,
    touchScale: 1.85,
  });
  assert.equal(touchMove.drag.mode, 'move');
  assert.equal(touchMove.drag.mode === 'move' && touchMove.drag.isTouch, true);

  const mouseMarquee = resolveSelectPointerDown({
    currentEls: [smallBox],
    selectedIds: [],
    scenePt: { x: 400, y: 400 },
    clientX: 400,
    clientY: 400,
    shiftKey: false,
    altKey: false,
    zoom: 1,
    touchScale: 1,
  });
  assert.equal(mouseMarquee.drag.mode, 'marquee');
  assert.equal(mouseMarquee.drag.mode === 'marquee' && mouseMarquee.drag.isTouch, false);

  const touchMarquee = resolveSelectPointerDown({
    currentEls: [smallBox],
    selectedIds: [],
    scenePt: { x: 400, y: 400 },
    clientX: 400,
    clientY: 400,
    shiftKey: false,
    altKey: false,
    zoom: 1,
    touchScale: 1.85,
  });
  assert.equal(touchMarquee.drag.mode, 'marquee');
  assert.equal(touchMarquee.drag.mode === 'marquee' && touchMarquee.drag.isTouch, true);

  // Palm-rejection mode: finger touch pans ('grab'), stylus pen stays in draw ('crosshair')
  const fingerHover = resolveHoverState('freedraw', false, true, 'touch', [smallBox], [], { x: 0, y: 0 }, 1);
  const penHover = resolveHoverState('freedraw', false, true, 'pen', [smallBox], [], { x: 0, y: 0 }, 1);
  assert.equal(fingerHover.cursor, 'grab');
  assert.equal(penHover.cursor, 'crosshair');
});

test('Diagram themes restyle unlocked elements by scope (selection vs whole board) while preserving geometry and text', () => {
  const boxA = createElementFromStyle('rectangle', 40, 40, DEFAULT_STYLE);
  boxA.text = 'Retriever';
  const boxB = createElementFromStyle('rectangle', 260, 40, DEFAULT_STYLE);
  boxB.text = 'Generator';
  const lockedBox = createElementFromStyle('rectangle', 480, 40, DEFAULT_STYLE);
  lockedBox.isLocked = true;
  lockedBox.strokeColor = '#ff00ff';

  assert.equal(DIAGRAM_THEMES.length, 5);

  // Selection scope should only restyle boxA
  const selectionStyled = applyDiagramThemeToElements(
    [boxA, boxB, lockedBox],
    new Set([boxA.id]),
    'blueprint',
    'selection'
  );
  assert.equal(selectionStyled[0].strokeColor, '#1D4ED8');
  assert.equal(selectionStyled[0].fontFamily, 'mono');
  assert.equal(selectionStyled[0].text, 'Retriever');
  assert.equal(selectionStyled[1].strokeColor, boxB.strokeColor);
  assert.equal(selectionStyled[2].strokeColor, '#ff00ff');

  // Whole board scope restyles all unlocked elements and leaves locked untouched
  const boardStyled = applyDiagramThemeToElements(
    [boxA, boxB, lockedBox],
    new Set(),
    'warm-sketch',
    'board'
  );
  assert.equal(boardStyled[0].fontFamily, 'hand');
  assert.equal(boardStyled[0].roughness, 2);
  assert.equal(boardStyled[1].strokeColor, '#7C2D12');
  assert.equal(boardStyled[2].strokeColor, '#ff00ff');
});

test('Find & Replace locates and updates matches across shapes, research cards, and individual table cells', () => {
  const shape = createElementFromStyle('rectangle', 0, 0, DEFAULT_STYLE);
  shape.text = 'Vector DB latency';

  const card = createElementFromStyle('card', 200, 0, DEFAULT_STYLE);
  card.cardTitle = 'Vector Retrieval Study';
  card.cardSource = 'arXiv:2501.00001';
  card.text = 'Evaluates vector recall at scale';

  const table = createElementFromStyle('table', 0, 220, DEFAULT_STYLE);
  table.tableRows = 2;
  table.tableCols = 2;
  table.tableData = [
    ['Metric', 'Vector Engine'],
    ['P95', 'pgvector HNSW'],
  ];

  const allMatches = findMatchesInElements([shape, card, table], 'vector', false);
  // shape.text + card.cardTitle + card.text + table[0][1] + table[1][1] = 5 matches
  assert.equal(allMatches.length, 5);

  const cellMatch = allMatches.find((m) => m.field === 'tableCell' && m.row === 0 && m.col === 1);
  assert.ok(cellMatch);
  const singleRes = replaceSingleMatchInElements([shape, card, table], cellMatch, 'Vector', 'Hybrid', true);
  assert.equal(singleRes.replaced, true);
  assert.equal(singleRes.elements[2].tableData?.[0]?.[1], 'Hybrid Engine');
  assert.equal(singleRes.elements[2].tableData?.[1]?.[1], 'pgvector HNSW');

  const allRes = replaceAllMatchesInElements([shape, card, table], 'vector', 'semantic', false);
  assert.equal(allRes.replacedCount, 5);
  assert.equal(allRes.elements[0].text, 'semantic DB latency');
  assert.equal(allRes.elements[1].cardTitle, 'semantic Retrieval Study');
  assert.equal(allRes.elements[2].tableData?.[1]?.[1], 'pgsemantic HNSW');
});

test('applyStylePatchToElements updates all unlocked connectors in a whole-diagram selection without polluting shapes', () => {
  const n1 = makeRect('n1', 0, 0, 120, 60);
  const n2 = makeRect('n2', 240, 0, 120, 60);
  const n3 = makeRect('n3', 480, 0, 120, 60);
  const lockedArrow: DrawElement = {
    ...makeRect('arr-locked', 0, 140, 120, 1, {
      type: 'arrow',
      isLocked: true,
      points: [{ x: 0, y: 0 }, { x: 120, y: 0 }],
      elbowed: false,
      startArrowhead: 'none',
      endArrowhead: 'arrow',
    }),
  };
  const a1: DrawElement = {
    ...makeRect('a1', 120, 30, 120, 1, {
      type: 'arrow',
      points: [{ x: 0, y: 0 }, { x: 120, y: 0 }],
      elbowed: false,
      startBinding: { elementId: 'n1', focus: 0, gap: 6 },
      endBinding: { elementId: 'n2', focus: Math.PI, gap: 6 },
      startArrowhead: 'none',
      endArrowhead: 'arrow',
    }),
  };
  const a2: DrawElement = {
    ...makeRect('a2', 360, 30, 120, 1, {
      type: 'line',
      points: [{ x: 0, y: 0 }, { x: 120, y: 0 }],
      elbowed: false,
      startBinding: { elementId: 'n2', focus: 0, gap: 6 },
      endBinding: { elementId: 'n3', focus: Math.PI, gap: 6 },
      startArrowhead: 'none',
      endArrowhead: 'none',
    }),
  };

  const diagram = [n1, n2, n3, lockedArrow, a1, a2];
  const allIds = diagram.map((e) => e.id);

  // Switch all connectors to Curved in a single click
  const curved = applyStylePatchToElements(diagram, allIds, { elbowed: false, curved: true });
  assert.equal(curved.find((e) => e.id === 'n1'), n1);
  assert.equal(curved.find((e) => e.id === 'arr-locked'), lockedArrow);
  assert.ok(curved.find((e) => e.id === 'a1')?.curvePoint);
  assert.ok(curved.find((e) => e.id === 'a2')?.curvePoint);

  // Switch all connectors to Elbow in a single click
  const elbowed = applyStylePatchToElements(curved, allIds, { elbowed: true, curved: false });
  assert.equal(elbowed.find((e) => e.id === 'n1')?.elbowed, undefined);
  assert.equal(elbowed.find((e) => e.id === 'arr-locked')?.elbowed, false);
  assert.equal(elbowed.find((e) => e.id === 'a1')?.elbowed, true);
  assert.equal(elbowed.find((e) => e.id === 'a1')?.curvePoint, null);
  assert.equal(elbowed.find((e) => e.id === 'a2')?.elbowed, true);
  assert.equal(elbowed.find((e) => e.id === 'a2')?.curvePoint, null);

  // Update arrowheads across all unlocked connectors without polluting shapes
  const headed = applyStylePatchToElements(elbowed, allIds, {
    startArrowhead: 'dot',
    endArrowhead: 'triangle',
  });
  assert.equal(headed.find((e) => e.id === 'n1')?.startArrowhead, undefined);
  assert.equal(headed.find((e) => e.id === 'a1')?.startArrowhead, 'dot');
  assert.equal(headed.find((e) => e.id === 'a1')?.endArrowhead, 'triangle');
  assert.equal(headed.find((e) => e.id === 'a2')?.startArrowhead, 'dot');
  assert.equal(headed.find((e) => e.id === 'a2')?.endArrowhead, 'triangle');
  assert.equal(headed.find((e) => e.id === 'arr-locked')?.startArrowhead, 'none');
});
