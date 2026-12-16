import { DEFAULT_INK_LIGHT, DEFAULT_STYLE } from '../constants/defaults';
import { buildConnectorPoints, getPerimeterPoint } from '../geometry/arrows';
import { randomSeed, uid } from '../geometry/math';
import type { DrawElement } from '../types/draw';

export interface DiagramTemplate {
  id: string;
  label: string;
  description: string;
  createElements: () => DrawElement[];
}

function makeShape(
  type: 'rectangle' | 'diamond' | 'ellipse',
  x: number,
  y: number,
  width: number,
  height: number,
  text: string,
  backgroundColor: string,
  strokeColor = DEFAULT_INK_LIGHT
): DrawElement {
  return {
    id: uid(),
    type,
    x,
    y,
    width,
    height,
    angle: 0,
    seed: randomSeed(),
    strokeColor,
    backgroundColor,
    fillStyle: 'hachure',
    strokeWidth: 2,
    strokeStyle: 'solid',
    roughness: 1,
    roundness: 'round',
    opacity: 100,
    text,
    fontFamily: DEFAULT_STYLE.fontFamily,
    fontSize: 17,
    textAlign: 'center',
    updatedAt: Date.now(),
  };
}

function makeArrowBetween(from: DrawElement, to: DrawElement, elbowed = false): DrawElement {
  const fromCenter = { x: from.x + from.width / 2, y: from.y + from.height / 2 };
  const toCenter = { x: to.x + to.width / 2, y: to.y + to.height / 2 };
  const start = getPerimeterPoint(from, toCenter, 6);
  const end = getPerimeterPoint(to, fromCenter, 6);
  const routed = buildConnectorPoints(start, end, elbowed);

  return {
    id: uid(),
    type: 'arrow',
    x: routed.x,
    y: routed.y,
    width: 1,
    height: 1,
    angle: 0,
    seed: randomSeed(),
    strokeColor: DEFAULT_INK_LIGHT,
    backgroundColor: 'transparent',
    fillStyle: 'hachure',
    strokeWidth: 2,
    strokeStyle: 'solid',
    roughness: 1,
    roundness: 'round',
    opacity: 100,
    points: routed.points,
    fontFamily: DEFAULT_STYLE.fontFamily,
    fontSize: 16,
    textAlign: 'center',
    startArrowhead: 'none',
    endArrowhead: 'arrow',
    elbowed,
    startBinding: { elementId: from.id, focus: 0, gap: 6 },
    endBinding: { elementId: to.id, focus: 0, gap: 6 },
    updatedAt: Date.now(),
  };
}

export const STARTER_TEMPLATES: DiagramTemplate[] = [
  {
    id: 'flowchart',
    label: 'Decision Flowchart',
    description: 'Clean start -> check -> branch diagram',
    createElements: () => {
      const start = makeShape('ellipse', 80, 120, 150, 68, 'User Query', '#a5d8ff', '#1971c2');
      const decision = makeShape('diamond', 300, 94, 170, 120, 'Needs Data?', '#ffec99', '#f08c00');
      const retrieve = makeShape('rectangle', 550, 40, 185, 76, 'Search Corpus', '#b2f2bb', '#2f9e44');
      const direct = makeShape('rectangle', 550, 180, 185, 76, 'Direct Answer', '#d0bfff', '#6741d9');
      const output = makeShape('rectangle', 810, 110, 175, 78, 'Stream Reply', '#ffc9c9', '#e03131');
      return [
        start,
        decision,
        retrieve,
        direct,
        output,
        makeArrowBetween(start, decision),
        makeArrowBetween(decision, retrieve),
        makeArrowBetween(decision, direct),
        makeArrowBetween(retrieve, output),
        makeArrowBetween(direct, output),
      ];
    },
  },
  {
    id: 'architecture',
    label: 'System Architecture',
    description: 'Frontend, API, Cache & Storage layers',
    createElements: () => {
      const client = makeShape('rectangle', 100, 140, 165, 86, 'Desktop Client', '#a5d8ff', '#1971c2');
      const gateway = makeShape('rectangle', 340, 140, 175, 86, 'Local API Server', '#ffec99', '#f08c00');
      const db = makeShape('ellipse', 600, 60, 170, 84, 'Vector Store', '#b2f2bb', '#2f9e44');
      const model = makeShape('rectangle', 600, 220, 170, 84, 'LLM Provider', '#d0bfff', '#6741d9');
      return [
        client,
        gateway,
        db,
        model,
        makeArrowBetween(client, gateway, true),
        makeArrowBetween(gateway, db, true),
        makeArrowBetween(gateway, model, true),
      ];
    },
  },
];
