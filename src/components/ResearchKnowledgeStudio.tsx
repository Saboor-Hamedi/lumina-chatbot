import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  FileText,
  Layers,
  Network,
  Table2,
  Workflow,
} from 'lucide-react';
import { randomSeed, uid } from '../lumina-draw/geometry/math';
import type { DrawElement } from '../lumina-draw/types/draw';
import type { PaperRecord } from '../types/lumina';
import type { PaperCanvasCardPayload } from './ArxivLibrary';

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'using', 'based',
  'over', 'under', 'through', 'between', 'within', 'without', 'their', 'these',
  'those', 'have', 'been', 'were', 'which', 'where', 'when', 'while', 'about',
  'such', 'more', 'most', 'some', 'many', 'than', 'then', 'only', 'also', 'very',
  'can', 'will', 'each', 'both', 'into', 'paper', 'study', 'show', 'shows', 'model',
  'models', 'approach', 'method', 'methods', 'results', 'system', 'systems', 'data',
  'task', 'tasks', 'work', 'novel', 'propose', 'proposed', 'present', 'presented',
  'evaluate', 'evaluation', 'performance', 'large', 'learning', 'neural', 'network',
  'networks', 'framework', 'analysis', 'problem', 'via', 'towards', 'toward', 'new',
]);

const FACULTY_COLORS = [
  '#2563EB',
  '#7C3AED',
  '#059669',
  '#D97706',
  '#DC2626',
  '#0891B2',
  '#DB2777',
  '#4F46E5',
];

export interface PaperGraphNode {
  paper: PaperRecord;
  x: number;
  y: number;
  color: string;
  keywords: string[];
  degree: number;
}

export interface PaperGraphEdge {
  id: string;
  sourceId: number;
  targetId: number;
  weight: number;
  sharedTerms: string[];
  sameFaculty: boolean;
}

export function extractPaperKeywords(paper: PaperRecord, limit = 8): string[] {
  const text = `${paper.title || ''} ${paper.categories || ''} ${paper.abstract || ''}`.toLowerCase();
  const counts = new Map<string, number>();
  const tokens = text.match(/[a-z][a-z0-9-]{2,}/g) ?? [];
  for (const tok of tokens) {
    if (STOP_WORDS.has(tok) || /^\d+$/.test(tok)) continue;
    counts.set(tok, (counts.get(tok) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([term]) => term);
}

export function buildPaperKnowledgeGraph(papers: PaperRecord[]): {
  nodes: PaperGraphNode[];
  edges: PaperGraphEdge[];
  facultyColorMap: Map<string, string>;
} {
  const capped = papers.slice(0, 36);
  const facultyColorMap = new Map<string, string>();
  const keywordsById = new Map<number, string[]>();

  for (const p of capped) {
    const fac = (p.faculty || 'General').trim();
    if (!facultyColorMap.has(fac)) {
      facultyColorMap.set(fac, FACULTY_COLORS[facultyColorMap.size % FACULTY_COLORS.length]);
    }
    keywordsById.set(p.id, extractPaperKeywords(p, 10));
  }

  // Group by faculty to place nodes in clean radial clusters
  const faculties = Array.from(facultyColorMap.keys());
  const byFaculty = new Map<string, PaperRecord[]>();
  for (const p of capped) {
    const fac = (p.faculty || 'General').trim();
    const list = byFaculty.get(fac) ?? [];
    list.push(p);
    byFaculty.set(fac, list);
  }

  const centerX = 460;
  const centerY = 260;
  const nodes: PaperGraphNode[] = [];
  const nodePos = new Map<number, { x: number; y: number }>();

  if (faculties.length <= 1) {
    const n = capped.length;
    const radius = Math.min(200, Math.max(100, n * 18));
    capped.forEach((p, idx) => {
      const angle = (idx / Math.max(1, n)) * Math.PI * 2 - Math.PI / 2;
      const x = n === 1 ? centerX : Math.round(centerX + Math.cos(angle) * radius);
      const y = n === 1 ? centerY : Math.round(centerY + Math.sin(angle) * (radius * 0.78));
      nodePos.set(p.id, { x, y });
      nodes.push({
        paper: p,
        x,
        y,
        color: facultyColorMap.get((p.faculty || 'General').trim()) ?? FACULTY_COLORS[0],
        keywords: keywordsById.get(p.id) ?? [],
        degree: 0,
      });
    });
  } else {
    const clusterR = 165;
    faculties.forEach((fac, fIdx) => {
      const members = byFaculty.get(fac) ?? [];
      const clusterAngle = (fIdx / faculties.length) * Math.PI * 2 - Math.PI / 2;
      const cx = centerX + Math.cos(clusterAngle) * clusterR;
      const cy = centerY + Math.sin(clusterAngle) * (clusterR * 0.72);
      const localR = members.length <= 1 ? 0 : Math.min(82, 34 + members.length * 10);
      members.forEach((p, mIdx) => {
        const a = (mIdx / Math.max(1, members.length)) * Math.PI * 2 + clusterAngle;
        const x = Math.round(cx + Math.cos(a) * localR);
        const y = Math.round(cy + Math.sin(a) * localR);
        nodePos.set(p.id, { x, y });
        nodes.push({
          paper: p,
          x,
          y,
          color: facultyColorMap.get(fac) ?? FACULTY_COLORS[0],
          keywords: keywordsById.get(p.id) ?? [],
          degree: 0,
        });
      });
    });
  }

  // Compute similarity edges (shared keywords + shared faculty)
  const edges: PaperGraphEdge[] = [];
  const degreeMap = new Map<number, number>();

  for (let i = 0; i < capped.length; i++) {
    const a = capped[i];
    const termsA = new Set(keywordsById.get(a.id) ?? []);
    for (let j = i + 1; j < capped.length; j++) {
      const b = capped[j];
      const termsB = keywordsById.get(b.id) ?? [];
      const shared = termsB.filter((t) => termsA.has(t));
      const sameFaculty = (a.faculty || '').trim().toLowerCase() === (b.faculty || '').trim().toLowerCase();
      const weight = shared.length * 2 + (sameFaculty ? 1 : 0);
      if (shared.length >= 2 || (sameFaculty && shared.length >= 1) || (sameFaculty && capped.length <= 10)) {
        edges.push({
          id: `${a.id}-${b.id}`,
          sourceId: a.id,
          targetId: b.id,
          weight,
          sharedTerms: shared.slice(0, 3),
          sameFaculty,
        });
      }
    }
  }

  // Keep top strongest edges so dense graphs remain readable
  edges.sort((a, b) => b.weight - a.weight);
  const prunedEdges = edges.slice(0, Math.min(48, capped.length * 2));
  for (const e of prunedEdges) {
    degreeMap.set(e.sourceId, (degreeMap.get(e.sourceId) ?? 0) + 1);
    degreeMap.set(e.targetId, (degreeMap.get(e.targetId) ?? 0) + 1);
  }

  for (const node of nodes) {
    node.degree = degreeMap.get(node.paper.id) ?? 0;
  }

  return { nodes, edges: prunedEdges, facultyColorMap };
}

export function exportKnowledgeGraphToDrawElements(papers: PaperRecord[]): DrawElement[] {
  const { nodes, edges } = buildPaperKnowledgeGraph(papers.slice(0, 14));
  if (nodes.length === 0) return [];
  const now = Date.now();
  const cardIdByPaperId = new Map<number, string>();
  const cardElements: DrawElement[] = [];

  const cardW = 260;
  const cardH = 132;

  nodes.forEach((node) => {
    const id = uid();
    cardIdByPaperId.set(node.paper.id, id);
    const sx = Math.round((node.x - 460) * 2.15 + 480);
    const sy = Math.round((node.y - 260) * 2.05 + 320);
    const snippet = (node.paper.abstract || '').replace(/\s+/g, ' ').trim();
    const shortBody = snippet.length > 110 ? `${snippet.slice(0, 107)}…` : snippet;

    cardElements.push({
      id,
      type: 'card',
      x: sx,
      y: sy,
      width: cardW,
      height: cardH,
      angle: 0,
      seed: randomSeed(),
      strokeColor: node.color,
      backgroundColor: 'transparent',
      fillStyle: 'tint',
      strokeWidth: 1.5,
      strokeStyle: 'solid',
      roughness: 0,
      roundness: 'round',
      opacity: 100,
      cardKind: 'paper',
      cardTitle: node.paper.title.trim(),
      cardSource: node.paper.arxivId
        ? node.paper.arxivId.startsWith('localpdf-')
          ? 'Local PDF'
          : `arXiv:${node.paper.arxivId}`
        : node.paper.faculty,
      cardRefId: node.paper.arxivId || String(node.paper.id),
      text: shortBody || node.keywords.slice(0, 5).join(', '),
      fontFamily: 'sans',
      fontSize: 13,
      textAlign: 'left',
      updatedAt: now,
    });
  });

  const arrowElements: DrawElement[] = [];
  const cardById = new Map(cardElements.map((c) => [c.id, c]));

  for (const edge of edges.slice(0, 20)) {
    const fromId = cardIdByPaperId.get(edge.sourceId);
    const toId = cardIdByPaperId.get(edge.targetId);
    if (!fromId || !toId) continue;
    const fromCard = cardById.get(fromId);
    const toCard = cardById.get(toId);
    if (!fromCard || !toCard) continue;

    const x1 = fromCard.x + fromCard.width / 2;
    const y1 = fromCard.y + fromCard.height / 2;
    const x2 = toCard.x + toCard.width / 2;
    const y2 = toCard.y + toCard.height / 2;

    arrowElements.push({
      id: uid(),
      type: 'arrow',
      x: x1,
      y: y1,
      width: Math.abs(x2 - x1),
      height: Math.abs(y2 - y1),
      angle: 0,
      seed: randomSeed(),
      strokeColor: '#64748B',
      backgroundColor: 'transparent',
      fillStyle: 'solid',
      strokeWidth: 1.5,
      strokeStyle: edge.sharedTerms.length >= 2 ? 'solid' : 'dashed',
      roughness: 0,
      roundness: 'round',
      opacity: 90,
      points: [
        { x: 0, y: 0 },
        { x: x2 - x1, y: y2 - y1 },
      ],
      startBinding: { elementId: fromId, focus: 0, gap: 6 },
      endBinding: { elementId: toId, focus: 0, gap: 6 },
      startArrowhead: 'none',
      endArrowhead: 'arrow',
      text: edge.sharedTerms.slice(0, 2).join(', ') || undefined,
      fontFamily: 'sans',
      fontSize: 11,
      textAlign: 'center',
      updatedAt: now,
    });
  }

  return [...cardElements, ...arrowElements];
}

export function exportComparisonMatrixToDrawElements(
  papers: PaperRecord[],
  notesByPaperId: Record<number, string> = {}
): DrawElement[] {
  if (papers.length === 0) return [];
  const header = ['Paper', 'Faculty & Year', 'Key Concepts', 'Core Focus', 'Notes'];
  const rows = papers.map((p) => {
    const year = p.publishedAt ? p.publishedAt.slice(0, 4) : 'Local';
    const keywords = extractPaperKeywords(p, 4).join(', ') || '—';
    const cleanAbs = (p.abstract || '').replace(/\s+/g, ' ').trim();
    const summary = cleanAbs.length > 96 ? `${cleanAbs.slice(0, 93)}…` : cleanAbs || '—';
    const note = notesByPaperId[p.id]?.trim() || `${p.chunkCount} chunks`;
    return [
      p.title.length > 52 ? `${p.title.slice(0, 49)}…` : p.title,
      `${p.faculty || 'Research'} (${year})`,
      keywords,
      summary,
      note,
    ];
  });

  const tableData = [header, ...rows];
  const tableEl: DrawElement = {
    id: uid(),
    type: 'table',
    x: 100,
    y: 100,
    width: 860,
    height: Math.max(180, tableData.length * 58),
    angle: 0,
    seed: randomSeed(),
    strokeColor: '#334155',
    backgroundColor: '#FFFFFF',
    fillStyle: 'solid',
    strokeWidth: 1.5,
    strokeStyle: 'solid',
    roughness: 0,
    roundness: 'sharp',
    opacity: 100,
    tableRows: tableData.length,
    tableCols: header.length,
    tableData,
    tableHeader: true,
    fontFamily: 'sans',
    fontSize: 13,
    textAlign: 'left',
    updatedAt: Date.now(),
  };

  return [tableEl];
}

interface ResearchKnowledgeStudioProps {
  papers: PaperRecord[];
  onOpenPaperPdf: (paper: PaperRecord) => void;
  onSendPaperToCanvas?: (paper: PaperCanvasCardPayload) => void;
  onSendElementsToCanvas?: (elements: DrawElement[], label: string) => void;
}

export function ResearchKnowledgeStudio({
  papers,
  onOpenPaperPdf,
  onSendPaperToCanvas,
  onSendElementsToCanvas,
}: ResearchKnowledgeStudioProps) {
  const [view, setView] = useState<'graph' | 'matrix'>('graph');
  const [selectedNodeId, setSelectedNodeId] = useState<number | null>(null);
  const [hoveredNodeId, setHoveredNodeId] = useState<number | null>(null);
  const [matrixIds, setMatrixIds] = useState<number[]>(() => papers.slice(0, 4).map((p) => p.id));
  const [notesByPaperId, setNotesByPaperId] = useState<Record<number, string>>({});
  const [copiedMd, setCopiedMd] = useState(false);

  const graph = useMemo(() => buildPaperKnowledgeGraph(papers), [papers]);

  const effectiveMatrixIds = useMemo(() => {
    const valid = matrixIds.filter((id) => papers.some((p) => p.id === id));
    return valid.length > 0 ? valid : papers.slice(0, 4).map((p) => p.id);
  }, [matrixIds, papers]);

  const matrixPapers = useMemo(
    () => papers.filter((p) => effectiveMatrixIds.includes(p.id)),
    [effectiveMatrixIds, papers]
  );

  const selectedNode = useMemo(
    () => graph.nodes.find((n) => n.paper.id === selectedNodeId) ?? graph.nodes[0] ?? null,
    [graph.nodes, selectedNodeId]
  );

  const connectedToHover = useMemo(() => {
    const focus = hoveredNodeId ?? selectedNode?.paper.id ?? null;
    if (focus === null) return new Set<number>();
    const set = new Set<number>([focus]);
    for (const e of graph.edges) {
      if (e.sourceId === focus) set.add(e.targetId);
      if (e.targetId === focus) set.add(e.sourceId);
    }
    return set;
  }, [graph.edges, hoveredNodeId, selectedNode]);

  const toggleMatrixPaper = (id: number) => {
    setMatrixIds((prev) => {
      const base = prev.length > 0 ? prev : effectiveMatrixIds;
      if (base.includes(id)) {
        return base.length > 1 ? base.filter((x) => x !== id) : base;
      }
      return [...base, id].slice(0, 8);
    });
  };

  const handleCopyMarkdown = () => {
    const header = '| Paper | Faculty & Year | Key Concepts | Core Focus | Notes |\n|---|---|---|---|---|';
    const rows = matrixPapers.map((p) => {
      const esc = (s: string) => s.replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();
      const year = p.publishedAt ? p.publishedAt.slice(0, 4) : 'Local';
      const kw = extractPaperKeywords(p, 4).join(', ');
      const abs = (p.abstract || '').slice(0, 120);
      const note = notesByPaperId[p.id] || `${p.chunkCount} chunks`;
      return `| ${esc(p.title)} | ${esc(`${p.faculty} (${year})`)} | ${esc(kw)} | ${esc(abs)} | ${esc(note)} |`;
    });
    void navigator.clipboard?.writeText(`${header}\n${rows.join('\n')}`).then(() => {
      setCopiedMd(true);
      window.setTimeout(() => setCopiedMd(false), 1500);
    });
  };

  if (papers.length === 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-10 text-center space-y-2">
        <Network className="w-8 h-8 text-[#94A3B8]" />
        <h3 className="text-sm font-semibold text-[#181B20] dark:text-[#ECEFF4]">
          No local papers indexed yet
        </h3>
        <p className="text-xs text-[#6B7280] dark:text-[#8E95A5] max-w-sm">
          Ingest arXiv papers or drop local PDFs in your Offline Library to generate a 100% local Knowledge Graph and side-by-side Comparison Matrix.
        </p>
      </div>
    );
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      {/* Sub-header toolbar */}
      <div className="px-6 py-2.5 border-b border-black/[0.05] dark:border-white/[0.06] bg-[#F8F9FB] dark:bg-[#15171C] flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="inline-flex items-center p-0.5 rounded-md bg-black/[0.05] dark:bg-white/[0.06]">
          <button
            type="button"
            onClick={() => setView('graph')}
            className={`px-2.5 py-1 rounded text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              view === 'graph'
                ? 'bg-white dark:bg-[#23262F] text-[#181B20] dark:text-[#ECEFF4] shadow-xs'
                : 'text-[#6B7280] dark:text-[#8E95A5]'
            }`}
          >
            <Network className="w-3.5 h-3.5" />
            <span>Knowledge Graph ({graph.nodes.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setView('matrix')}
            className={`px-2.5 py-1 rounded text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              view === 'matrix'
                ? 'bg-white dark:bg-[#23262F] text-[#181B20] dark:text-[#ECEFF4] shadow-xs'
                : 'text-[#6B7280] dark:text-[#8E95A5]'
            }`}
          >
            <Table2 className="w-3.5 h-3.5" />
            <span>Comparison Matrix ({matrixPapers.length})</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          {view === 'graph' && onSendElementsToCanvas && (
            <button
              type="button"
              onClick={() => {
                const els = exportKnowledgeGraphToDrawElements(papers);
                if (els.length > 0) {
                  onSendElementsToCanvas(
                    els,
                    `Paper Knowledge Graph (${Math.min(14, papers.length)} papers)`
                  );
                }
              }}
              className="h-7 px-3 rounded-md bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Workflow className="w-3.5 h-3.5" />
              <span>Export Graph to Whiteboard</span>
            </button>
          )}

          {view === 'matrix' && (
            <>
              <button
                type="button"
                onClick={handleCopyMarkdown}
                className="h-7 px-2.5 rounded-md border border-black/[0.09] dark:border-white/[0.11] bg-white dark:bg-[#23262F] text-xs font-medium text-[#181B20] dark:text-[#ECEFF4] hover:border-[#2563EB] inline-flex items-center gap-1.5 cursor-pointer"
              >
                {copiedMd ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedMd ? 'Copied MD' : 'Copy Markdown'}</span>
              </button>
              {onSendElementsToCanvas && (
                <button
                  type="button"
                  onClick={() => {
                    const els = exportComparisonMatrixToDrawElements(matrixPapers, notesByPaperId);
                    if (els.length > 0) {
                      onSendElementsToCanvas(
                        els,
                        `Comparison Matrix (${matrixPapers.length} papers)`
                      );
                    }
                  }}
                  className="h-7 px-3 rounded-md bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Table2 className="w-3.5 h-3.5" />
                  <span>Export Table to Whiteboard</span>
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {view === 'graph' ? (
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
          {/* Interactive SVG Graph Canvas */}
          <div className="flex-1 min-h-[280px] relative bg-[#FAFBFD] dark:bg-[#12141A] overflow-hidden">
            <svg viewBox="0 0 920 520" className="w-full h-full select-none">
              {/* Edges */}
              {graph.edges.map((edge) => {
                const src = graph.nodes.find((n) => n.paper.id === edge.sourceId);
                const dst = graph.nodes.find((n) => n.paper.id === edge.targetId);
                if (!src || !dst) return null;
                const active =
                  connectedToHover.size === 0 ||
                  (connectedToHover.has(edge.sourceId) && connectedToHover.has(edge.targetId));
                const mx = (src.x + dst.x) / 2;
                const my = (src.y + dst.y) / 2;
                return (
                  <g key={edge.id} opacity={active ? 0.85 : 0.16}>
                    <line
                      x1={src.x}
                      y1={src.y}
                      x2={dst.x}
                      y2={dst.y}
                      stroke={edge.sameFaculty ? src.color : '#64748B'}
                      strokeWidth={Math.min(3.2, 1 + edge.weight * 0.35)}
                      strokeDasharray={edge.sharedTerms.length >= 2 ? undefined : '4 4'}
                    />
                    {active && edge.sharedTerms[0] && (
                      <text
                        x={mx}
                        y={my - 4}
                        textAnchor="middle"
                        className="fill-[#64748B] dark:fill-[#94A3B8] text-[9px] font-mono pointer-events-none"
                      >
                        {edge.sharedTerms[0]}
                      </text>
                    )}
                  </g>
                );
              })}

              {/* Nodes */}
              {graph.nodes.map((node) => {
                const isSelected = selectedNode?.paper.id === node.paper.id;
                const isHighlighted =
                  connectedToHover.size === 0 || connectedToHover.has(node.paper.id);
                const r = Math.min(20, 11 + node.degree * 1.4);
                const shortTitle =
                  node.paper.title.length > 26
                    ? `${node.paper.title.slice(0, 24)}…`
                    : node.paper.title;
                return (
                  <g
                    key={node.paper.id}
                    transform={`translate(${node.x}, ${node.y})`}
                    opacity={isHighlighted ? 1 : 0.28}
                    onMouseEnter={() => setHoveredNodeId(node.paper.id)}
                    onMouseLeave={() => setHoveredNodeId(null)}
                    onClick={() => setSelectedNodeId(node.paper.id)}
                    className="cursor-pointer"
                  >
                    {isSelected && (
                      <circle r={r + 5} fill="none" stroke={node.color} strokeWidth={2} strokeOpacity={0.55} />
                    )}
                    <circle
                      r={r}
                      fill={node.color}
                      fillOpacity={0.9}
                      stroke="#FFFFFF"
                      strokeWidth={2}
                    />
                    <text
                      y={r + 13}
                      textAnchor="middle"
                      className="fill-[#181B20] dark:fill-[#ECEFF4] text-[10px] font-medium pointer-events-none"
                    >
                      {shortTitle}
                    </text>
                  </g>
                );
              })}
            </svg>

            {/* Faculty legend */}
            <div className="absolute bottom-3 left-3 flex flex-wrap gap-2 bg-white/90 dark:bg-[#171B24]/90 backdrop-blur-sm border border-black/[0.07] dark:border-white/[0.08] rounded-lg px-2.5 py-1.5 max-w-[90%]">
              {Array.from(graph.facultyColorMap.entries()).map(([fac, color]) => (
                <span key={fac} className="inline-flex items-center gap-1.5 text-[10.5px] text-[#475569] dark:text-[#CBD5E1]">
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: color }} />
                  <span className="truncate max-w-[140px]">{fac}</span>
                </span>
              ))}
            </div>
          </div>

          {/* Selected node inspector */}
          {selectedNode && (
            <aside className="w-full lg:w-[290px] shrink-0 border-t lg:border-t-0 lg:border-l border-black/[0.06] dark:border-white/[0.07] bg-white dark:bg-[#1B1D22] p-4 overflow-y-auto island-scroll space-y-3">
              <div className="space-y-1">
                <span
                  className="inline-block px-2 py-0.5 rounded text-[10px] font-medium text-white"
                  style={{ backgroundColor: selectedNode.color }}
                >
                  {selectedNode.paper.faculty || 'Research'}
                </span>
                <h3 className="text-xs font-semibold text-[#181B20] dark:text-[#ECEFF4] leading-snug">
                  {selectedNode.paper.title}
                </h3>
                <p className="text-[11px] text-[#6B7280] dark:text-[#8E95A5]">
                  {selectedNode.paper.authors || 'Local Document'} · {selectedNode.paper.chunkCount} chunks
                </p>
              </div>

              {selectedNode.keywords.length > 0 && (
                <div className="space-y-1">
                  <div className="text-[10px] font-medium uppercase tracking-wide text-[#64748B]">
                    Extracted Concepts
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {selectedNode.keywords.slice(0, 7).map((kw) => (
                      <span
                        key={kw}
                        className="px-1.5 py-0.5 rounded bg-black/[0.045] dark:bg-white/[0.07] text-[10.5px] font-mono text-[#334155] dark:text-[#CBD5E1]"
                      >
                        {kw}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {selectedNode.paper.abstract && (
                <p className="text-[11.5px] text-[#475569] dark:text-[#A1A8B8] leading-relaxed line-clamp-6">
                  {selectedNode.paper.abstract}
                </p>
              )}

              <div className="flex flex-col gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => onOpenPaperPdf(selectedNode.paper)}
                  className="w-full h-7 px-2.5 rounded-md bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Open Offline PDF</span>
                </button>
                {onSendPaperToCanvas && (
                  <button
                    type="button"
                    onClick={() =>
                      onSendPaperToCanvas({
                        paperId: selectedNode.paper.id,
                        arxivId: selectedNode.paper.arxivId,
                        title: selectedNode.paper.title,
                        authors: selectedNode.paper.authors,
                        faculty: selectedNode.paper.faculty,
                        abstract: selectedNode.paper.abstract,
                        publishedAt: selectedNode.paper.publishedAt,
                      })
                    }
                    className="w-full h-7 px-2.5 rounded-md border border-[#2563EB]/35 bg-[#2563EB]/[0.07] text-[#1D4ED8] dark:text-[#93C5FD] text-xs font-medium inline-flex items-center justify-center gap-1.5 hover:bg-[#2563EB]/15 cursor-pointer"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>Send Card to Whiteboard</span>
                  </button>
                )}
              </div>
            </aside>
          )}
        </div>
      ) : (
        /* Paper Comparison Matrix View */
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          {/* Paper selection bar */}
          <div className="px-6 py-2 border-b border-black/[0.05] dark:border-white/[0.06] flex items-center gap-1.5 overflow-x-auto shrink-0">
            <span className="text-[11px] font-medium text-[#64748B] shrink-0 mr-1">Compare:</span>
            {papers.slice(0, 20).map((p) => {
              const checked = effectiveMatrixIds.includes(p.id);
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => toggleMatrixPaper(p.id)}
                  className={`h-6 px-2 rounded-md text-[11px] font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    checked
                      ? 'border-[#2563EB] bg-[#2563EB]/12 text-[#1D4ED8] dark:text-[#93C5FD]'
                      : 'border-black/[0.08] dark:border-white/[0.1] text-[#64748B] hover:text-[#181B20] dark:hover:text-[#ECEFF4]'
                  }`}
                >
                  {p.title.length > 26 ? `${p.title.slice(0, 24)}…` : p.title}
                </button>
              );
            })}
          </div>

          <div className="flex-1 overflow-auto island-scroll p-6">
            <div className="rounded-xl border border-black/[0.08] dark:border-white/[0.1] overflow-hidden bg-white dark:bg-[#171A21]">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F8FAFC] dark:bg-[#1E222D] border-b border-black/[0.07] dark:border-white/[0.08]">
                    <th className="py-2.5 px-3 font-semibold text-[#334155] dark:text-[#E2E8F0] w-[22%]">Paper</th>
                    <th className="py-2.5 px-3 font-semibold text-[#334155] dark:text-[#E2E8F0] w-[14%]">Faculty &amp; Year</th>
                    <th className="py-2.5 px-3 font-semibold text-[#334155] dark:text-[#E2E8F0] w-[18%]">Key Concepts</th>
                    <th className="py-2.5 px-3 font-semibold text-[#334155] dark:text-[#E2E8F0] w-[28%]">Core Focus</th>
                    <th className="py-2.5 px-3 font-semibold text-[#334155] dark:text-[#E2E8F0] w-[18%]">Comparison Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.06] dark:divide-white/[0.07]">
                  {matrixPapers.map((p) => {
                    const kw = extractPaperKeywords(p, 5);
                    const year = p.publishedAt ? p.publishedAt.slice(0, 4) : 'Local';
                    return (
                      <tr key={p.id} className="align-top hover:bg-black/[0.015] dark:hover:bg-white/[0.02]">
                        <td className="py-2.5 px-3 space-y-1">
                          <button
                            type="button"
                            onClick={() => onOpenPaperPdf(p)}
                            className="font-semibold text-[#181B20] dark:text-[#ECEFF4] hover:text-[#2563EB] dark:hover:text-[#60A5FA] text-left cursor-pointer leading-snug"
                          >
                            {p.title}
                          </button>
                          <div className="text-[10.5px] font-mono text-[#64748B]">{p.arxivId}</div>
                        </td>
                        <td className="py-2.5 px-3 text-[#475569] dark:text-[#A1A8B8]">
                          <div className="font-medium">{p.faculty || 'Research'}</div>
                          <div className="text-[10.5px] text-[#64748B]">{year} · {p.chunkCount} chunks</div>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="flex flex-wrap gap-1">
                            {kw.map((term) => (
                              <span
                                key={term}
                                className="px-1.5 py-0.5 rounded bg-black/[0.045] dark:bg-white/[0.07] text-[10.5px] font-mono text-[#334155] dark:text-[#CBD5E1]"
                              >
                                {term}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-[#475569] dark:text-[#A1A8B8] leading-relaxed">
                          {(p.abstract || 'No abstract available.').slice(0, 180)}
                          {(p.abstract || '').length > 180 ? '…' : ''}
                        </td>
                        <td className="py-2.5 px-3">
                          <input
                            value={notesByPaperId[p.id] ?? ''}
                            onChange={(e) =>
                              setNotesByPaperId((prev) => ({ ...prev, [p.id]: e.target.value }))
                            }
                            placeholder="Add takeaway / metric…"
                            className="w-full h-7 px-2 rounded-md border border-black/[0.09] dark:border-white/[0.11] bg-[#FAFBFD] dark:bg-[#11151E] text-[11px] text-[#181B20] dark:text-[#ECEFF4] placeholder-[#8E95A5] outline-none focus:border-[#2563EB]"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
