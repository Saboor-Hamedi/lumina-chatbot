import { DEFAULT_INK_LIGHT } from '../constants/defaults';
import { buildConnectorPoints, getPerimeterPoint, getShapeAnchorNormal } from '../geometry/arrows';
import { randomSeed, uid } from '../geometry/math';
import type { DrawElement, ResearchCardKind } from '../types/draw';

export interface DiagramTemplate {
  id: string;
  label: string;
  category: string;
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
    fillStyle: 'tint',
    strokeWidth: 2,
    strokeStyle: 'solid',
    roughness: 0,
    roundness: 'round',
    opacity: 100,
    text,
    fontFamily: 'sans',
    fontSize: 16,
    textAlign: 'center',
    updatedAt: Date.now(),
  };
}

function makeFrame(
  x: number,
  y: number,
  width: number,
  height: number,
  title: string,
  backgroundColor = '#dbeafe',
  strokeColor = '#2563eb'
): DrawElement {
  return {
    id: uid(),
    type: 'frame',
    x,
    y,
    width,
    height,
    angle: 0,
    seed: randomSeed(),
    strokeColor,
    backgroundColor,
    fillStyle: 'tint',
    strokeWidth: 1.5,
    strokeStyle: 'dashed',
    roughness: 0,
    roundness: 'round',
    opacity: 100,
    text: title,
    fontFamily: 'sans',
    fontSize: 14,
    textAlign: 'left',
    updatedAt: Date.now(),
  };
}

function makeCard(
  x: number,
  y: number,
  width: number,
  height: number,
  cardKind: ResearchCardKind,
  cardTitle: string,
  cardSource: string,
  body: string
): DrawElement {
  return {
    id: uid(),
    type: 'card',
    x,
    y,
    width,
    height,
    angle: 0,
    seed: randomSeed(),
    strokeColor: DEFAULT_INK_LIGHT,
    backgroundColor: 'transparent',
    fillStyle: 'tint',
    strokeWidth: 1.5,
    strokeStyle: 'solid',
    roughness: 0,
    roundness: 'round',
    opacity: 100,
    cardKind,
    cardTitle,
    cardSource,
    text: body,
    fontFamily: 'sans',
    fontSize: 15,
    textAlign: 'left',
    updatedAt: Date.now(),
  };
}

function makeSticky(
  x: number,
  y: number,
  width: number,
  height: number,
  text: string,
  backgroundColor = '#fef3c7'
): DrawElement {
  return {
    id: uid(),
    type: 'sticky',
    x,
    y,
    width,
    height,
    angle: 0,
    seed: randomSeed(),
    strokeColor: DEFAULT_INK_LIGHT,
    backgroundColor,
    fillStyle: 'solid',
    strokeWidth: 1.5,
    strokeStyle: 'solid',
    roughness: 0,
    roundness: 'sharp',
    opacity: 100,
    text,
    fontFamily: 'sans',
    fontSize: 14,
    textAlign: 'left',
    updatedAt: Date.now(),
  };
}

function makeArrowBetween(
  from: DrawElement,
  to: DrawElement,
  opts?: { elbowed?: boolean; label?: string; dashed?: boolean }
): DrawElement {
  const fromCenter = { x: from.x + from.width / 2, y: from.y + from.height / 2 };
  const toCenter = { x: to.x + to.width / 2, y: to.y + to.height / 2 };
  const start = getPerimeterPoint(from, toCenter, 6);
  const end = getPerimeterPoint(to, fromCenter, 6);
  const elbowed = Boolean(opts?.elbowed);
  const routed = buildConnectorPoints(start, end, elbowed, {
    startNormal: getShapeAnchorNormal(from, start),
    endNormal: getShapeAnchorNormal(to, end),
  });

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
    fillStyle: 'tint',
    strokeWidth: 2,
    strokeStyle: opts?.dashed ? 'dashed' : 'solid',
    roughness: 0,
    roundness: 'round',
    opacity: 100,
    points: routed.points,
    text: opts?.label,
    fontFamily: 'sans',
    fontSize: 13,
    textAlign: 'center',
    startArrowhead: 'none',
    endArrowhead: 'arrow',
    elbowed,
    startBinding: { elementId: from.id, focus: 0, gap: 6 },
    endBinding: { elementId: to.id, focus: Math.PI, gap: 6 },
    updatedAt: Date.now(),
  };
}

function makeDisplayFrame(
  x: number,
  y: number,
  width: number,
  height: number,
  title: string
): DrawElement {
  return {
    id: uid(),
    type: 'frame',
    x,
    y,
    width,
    height,
    angle: 0,
    seed: randomSeed(),
    strokeColor: '#2563eb',
    backgroundColor: 'transparent',
    fillStyle: 'solid',
    strokeWidth: 1.5,
    strokeStyle: 'solid',
    roughness: 0,
    roundness: 'round',
    opacity: 100,
    text: title,
    fontFamily: 'sans',
    fontSize: 16,
    textAlign: 'left',
    updatedAt: Date.now(),
  };
}

export function createDisplaySlideFrame(
  x: number,
  y: number,
  preset: '16:9' | '4:3' | 'board',
  slideNumber: number
): DrawElement {
  const dims =
    preset === '16:9'
      ? { width: 960, height: 540 }
      : preset === '4:3'
        ? { width: 840, height: 630 }
        : { width: 1080, height: 680 };
  const idx = String(slideNumber).padStart(2, '0');
  const label = preset === 'board' ? `${idx}. Project Display Board` : `${idx}. Slide ${slideNumber}`;
  return makeDisplayFrame(x, y, dims.width, dims.height, label);
}

export const STARTER_TEMPLATES: DiagramTemplate[] = [
  {
    id: 'presentation-deck',
    label: 'Presentation Deck (3 Slides)',
    category: 'Display',
    description: 'Three 16:9 display slides ready for fullscreen walkthroughs',
    createElements: () => {
      const s1 = makeDisplayFrame(0, 0, 960, 540, '01. Project Vision & Goals');
      const s1Title = makeCard(
        48,
        82,
        420,
        170,
        'paper',
        'Project Overview',
        'Executive Summary',
        'Define the problem statement, target audience, and key measurable outcomes for this initiative.'
      );
      const s1Metrics = makeCard(
        504,
        82,
        408,
        170,
        'metric',
        'Success Metrics',
        'Target KPIs',
        '• Latency & reliability targets\n• User adoption milestones\n• Quality & accuracy benchmarks'
      );
      const s1Note1 = makeSticky(48, 294, 270, 186, 'Key Objective 1:\nEstablish core architecture and local-first workflows.', '#dbeafe');
      const s1Note2 = makeSticky(345, 294, 270, 186, 'Key Objective 2:\nDeliver clean visual display and review experience.', '#ccfbf1');
      const s1Note3 = makeSticky(642, 294, 270, 186, 'Key Objective 3:\nValidate with real project data and iteration.', '#fef3c7');

      const s2 = makeDisplayFrame(1040, 0, 960, 540, '02. System Architecture');
      const s2In = makeShape('rectangle', 1096, 214, 176, 86, 'User Input &\nWorkspace', '#dbeafe', '#2563eb');
      const s2Core = makeShape('rectangle', 1350, 134, 224, 92, 'Core Engine\n(Processing)', '#ede9fe', '#6d28d9');
      const s2Store = makeShape('rectangle', 1350, 294, 224, 92, 'Local Storage\n& Vault', '#ccfbf1', '#0f766e');
      const s2Out = makeCard(1660, 198, 286, 124, 'code', 'Display & Output', 'Presentation View', 'Real-time rendered boards, exports, and interactive slides.');

      const s3 = makeDisplayFrame(2080, 0, 960, 540, '03. Roadmap & Next Steps');
      const s3M1 = makeCard(2132, 110, 266, 154, 'claim', 'Phase 1 · Foundation', 'Weeks 1–2', 'Core workspace, project creation, and local vault storage.');
      const s3M2 = makeCard(2427, 110, 266, 154, 'query', 'Phase 2 · Visual Polish', 'Weeks 3–4', 'Display frames, slide overview, and interactive presentation HUD.');
      const s3M3 = makeCard(2722, 110, 266, 154, 'metric', 'Phase 3 · Showcase', 'Week 5', 'Live demo, feedback review, and export artifacts.');
      const s3Summary = makeSticky(2132, 310, 856, 160, 'Demo Checklist:\n• Press Shift+P or click Display to launch fullscreen slide walkthrough\n• Press O for full-board overview · Press K for laser pointer · Press ← / → to navigate slides', '#fef3c7');

      return [
        s1,
        s2,
        s3,
        s1Title,
        s1Metrics,
        s1Note1,
        s1Note2,
        s1Note3,
        s2In,
        s2Core,
        s2Store,
        s2Out,
        makeArrowBetween(s2In, s2Core, { elbowed: true }),
        makeArrowBetween(s2In, s2Store, { elbowed: true }),
        makeArrowBetween(s2Core, s2Out, { elbowed: true }),
        makeArrowBetween(s2Store, s2Out, { elbowed: true }),
        s3M1,
        s3M2,
        s3M3,
        s3Summary,
        makeArrowBetween(s3M1, s3M2),
        makeArrowBetween(s3M2, s3M3),
      ];
    },
  },
  {
    id: 'project-board',
    label: 'Project Overview Board',
    category: 'Project',
    description: 'Single-screen showcase board with goals, architecture & tasks',
    createElements: () => {
      const fBoard = makeDisplayFrame(0, 0, 1080, 640, 'Project Showcase Board');
      const fGoals = makeFrame(36, 62, 312, 540, '01. Objectives & Scope', '#dbeafe', '#2563eb');
      const fDesign = makeFrame(384, 62, 312, 540, '02. System Design', '#ede9fe', '#6d28d9');
      const fNext = makeFrame(732, 62, 312, 540, '03. Deliverables & Status', '#ccfbf1', '#0f766e');

      const cGoal = makeCard(56, 112, 272, 146, 'paper', 'Core Problem', 'Brief', 'Summarize what this project solves and why it matters.');
      const nScope = makeSticky(56, 286, 272, 134, 'In Scope:\n• Primary deliverable\n• Key interactive flow', '#fef3c7');
      const nRisks = makeSticky(56, 444, 272, 130, 'Open Questions:\n• Dependencies & constraints', '#fee2e2');

      const dTop = makeShape('rectangle', 424, 126, 232, 74, 'Interface Layer', '#dbeafe', '#2563eb');
      const dMid = makeShape('rectangle', 424, 272, 232, 74, 'Domain Logic', '#ede9fe', '#6d28d9');
      const dBot = makeShape('rectangle', 424, 418, 232, 74, 'Persistence & Data', '#ccfbf1', '#0f766e');

      const cShip = makeCard(752, 112, 272, 146, 'metric', 'Key Milestones', 'Timeline', 'Track major checkpoints and review dates.');
      const nReady = makeSticky(752, 286, 272, 134, 'Ready to Display:\nClick Display in the top bar for clean presentation mode.', '#ccfbf1');
      const nAction = makeSticky(752, 444, 272, 130, 'Next Actions:\nDouble-click any card or note to customize.', '#dbeafe');

      return [
        fBoard,
        fGoals,
        fDesign,
        fNext,
        cGoal,
        nScope,
        nRisks,
        dTop,
        dMid,
        dBot,
        makeArrowBetween(dTop, dMid),
        makeArrowBetween(dMid, dBot),
        cShip,
        nReady,
        nAction,
      ];
    },
  },
  {
    id: 'lumina-rag',
    label: 'Hybrid RAG Pipeline',
    category: 'Lumina Core',
    description: 'BM25 + pgvector retrieval, RRF fusion, AI Judge & cited reply',
    createElements: () => {
      const fRetrieve = makeFrame(260, 26, 446, 286, '01. Local Hybrid Retrieval (PostgreSQL)', '#ccfbf1', '#0f766e');
      const fSynth = makeFrame(746, 26, 280, 286, '02. Grounded Synthesis', '#ede9fe', '#6d28d9');

      const query = makeCard(
        20,
        118,
        196,
        106,
        'query',
        'Research Query',
        'Chat Composer',
        'Ask across ingested arXiv PDFs & notes'
      );
      const bm25 = makeShape('rectangle', 292, 82, 168, 70, 'BM25 Lexical\n(tsvector)', '#ccfbf1', '#0f766e');
      const dense = makeShape('rectangle', 292, 198, 168, 70, 'Dense Vector\n(pgvector)', '#dbeafe', '#2563eb');
      const rrf = makeShape('diamond', 512, 114, 164, 114, 'RRF Fusion\nα = 0.5', '#fef3c7', '#d97706');
      const llm = makeCard(
        772,
        74,
        228,
        96,
        'code',
        'LLM Synthesis',
        'DeepSeek / Local',
        'Grounded reply with inline [1] citations'
      );
      const judge = makeCard(
        772,
        198,
        228,
        90,
        'metric',
        'AI / Human Judge',
        'Quality Audit',
        'Checks faithfulness & citation recall'
      );

      return [
        fRetrieve,
        fSynth,
        query,
        bm25,
        dense,
        rrf,
        llm,
        judge,
        makeArrowBetween(query, bm25, { elbowed: true }),
        makeArrowBetween(query, dense, { elbowed: true }),
        makeArrowBetween(bm25, rrf),
        makeArrowBetween(dense, rrf),
        makeArrowBetween(rrf, llm, { label: 'Top-K' }),
        makeArrowBetween(llm, judge, { label: 'Verify', dashed: true }),
      ];
    },
  },
  {
    id: 'paper-synthesis',
    label: 'Paper Synthesis Map',
    category: 'Research',
    description: 'Break down an arXiv paper into hypothesis, method & findings',
    createElements: () => {
      const fEvidence = makeFrame(330, 30, 560, 320, 'Evidence & Evaluation Notes', '#fef3c7', '#d97706');
      const paper = makeCard(
        30,
        120,
        250,
        136,
        'paper',
        'Primary Research Paper',
        'arXiv · Corpus',
        'Double-click to replace with your target paper title, authors, and core thesis.'
      );
      const hyp = makeCard(
        360,
        82,
        235,
        104,
        'claim',
        'Core Hypothesis',
        'Section 1',
        'What specific limitation or gap does this paper solve?'
      );
      const metric = makeCard(
        360,
        214,
        235,
        108,
        'metric',
        'Key Benchmarks',
        'Results Table',
        'Recall@10, latency, or ablation deltas vs. baselines.'
      );
      const note = makeSticky(
        640,
        92,
        220,
        104,
        'Open questions:\n• Does it generalize offline?\n• What chunk size works best?',
        '#fef3c7'
      );
      const takeaway = makeSticky(
        640,
        216,
        220,
        104,
        'Actionable takeaway:\nTest this method inside Lumina Search Lab.',
        '#ccfbf1'
      );

      return [
        fEvidence,
        paper,
        hyp,
        metric,
        note,
        takeaway,
        makeArrowBetween(paper, hyp),
        makeArrowBetween(paper, metric),
        makeArrowBetween(hyp, note, { dashed: true }),
        makeArrowBetween(metric, takeaway),
      ];
    },
  },
  {
    id: 'agent-loop',
    label: 'Agentic Tool Loop',
    category: 'Workflow',
    description: 'Planner, tool routing (DB / Web / DuckDB) & verification loop',
    createElements: () => {
      const prompt = makeShape('ellipse', 40, 146, 152, 68, 'User Prompt', '#dbeafe', '#2563eb');
      const planner = makeShape('diamond', 250, 122, 168, 116, 'Needs Tool?', '#fef3c7', '#d97706');
      const sqlTool = makeCard(486, 40, 210, 88, 'code', 'DuckDB / SQL', 'Local Sandbox', 'Analyze CSV & Parquet locally');
      const searchTool = makeCard(486, 144, 210, 88, 'query', 'Corpus Search', 'pgvector', 'Fetch grounded paper passages');
      const webTool = makeCard(486, 248, 210, 88, 'paper', 'Web Scraper', 'Live URLs', 'Extract clean article context');
      const reply = makeShape('rectangle', 760, 146, 176, 72, 'Streamed\nFinal Answer', '#ede9fe', '#6d28d9');

      return [
        prompt,
        planner,
        sqlTool,
        searchTool,
        webTool,
        reply,
        makeArrowBetween(prompt, planner),
        makeArrowBetween(planner, sqlTool, { elbowed: true, label: 'Data' }),
        makeArrowBetween(planner, searchTool, { label: 'Docs' }),
        makeArrowBetween(planner, webTool, { elbowed: true, label: 'URL' }),
        makeArrowBetween(sqlTool, reply, { elbowed: true }),
        makeArrowBetween(searchTool, reply),
        makeArrowBetween(webTool, reply, { elbowed: true }),
      ];
    },
  },
  {
    id: 'desktop-architecture',
    label: 'Local-First Architecture',
    category: 'System',
    description: 'Tauri desktop shell, loopback API, PostgreSQL & local GGUF',
    createElements: () => {
      const fLocal = makeFrame(46, 28, 760, 296, '100% Local Machine (Encrypted App-Data)', '#dbeafe', '#2563eb');
      const client = makeShape('rectangle', 82, 140, 174, 80, 'Tauri Desktop UI\n(React + Canvas)', '#dbeafe', '#2563eb');
      const api = makeShape('rectangle', 324, 140, 176, 80, 'Loopback API\n(127.0.0.1:3000)', '#fef3c7', '#d97706');
      const db = makeCard(566, 74, 210, 92, 'code', 'PostgreSQL + pgvector', 'Local DB', 'Papers, chunks, chat threads');
      const engine = makeCard(566, 198, 210, 92, 'paper', 'llama.cpp / Cloud', 'Provider Router', 'Offline GGUF or BYO API key');

      return [
        fLocal,
        client,
        api,
        db,
        engine,
        makeArrowBetween(client, api, { elbowed: true, label: 'SSE' }),
        makeArrowBetween(api, db, { elbowed: true }),
        makeArrowBetween(api, engine, { elbowed: true }),
      ];
    },
  },
];
