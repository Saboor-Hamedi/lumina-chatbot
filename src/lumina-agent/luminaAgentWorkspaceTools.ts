import fs from 'fs';
import path from 'path';
import { getActiveVaultRoot, getVaultTree } from '../services/drawVaultService.ts';
import type { SlideDeckDocument } from '../lumina-slides/slideTypes.ts';
import type { ChatCitation } from '../types/lumina.ts';

export interface WorkspaceToolResult {
  usedTools: string[];
  blocks: string[];
}

const CANVAS_INTENT_RE =
  /\b(canvas|canvases|whiteboard|board|boards|diagram|diagrams|drawing|drawings|flowchart|flowcharts|excalidraw|lumina\s*draw|vault\s+drawings?)\b/i;

const STUDIO_3D_INTENT_RE =
  /\b(3d|three\.?js|studio\s*3d|3d\s+studio|3d\s+scene|3d\s+scenes|3d\s+model|3d\s+models|3d\s+logo|lumina3d|gltf|glb|bevel|bloom|turntable|render\s+3d)\b/i;

const PPT_WORKSPACE_INTENT_RE =
  /\b(pptx?|powerpoint|presentation|presentations|slide\s+decks?|my\s+slides|saved\s+decks?|deck\s+status|presentations?\s+folder)\b/i;

const PDF_LIBRARY_INTENT_RE =
  /\b(pdfs?|my\s+papers?|paper\s+library|local\s+library|saved\s+papers?|uploaded\s+pdfs?|ingested|arxiv\s+pdfs?|my\s+documents?|document\s+library|research\s+corpus)\b/i;

const SEARCH_ADVISOR_INTENT_RE =
  /\b(hybrid\s+search|rrf|reciprocal\s+rank|bm25|semantic\s+search|keyword\s+search|coherency|jaccard|which\s+algorithm|compare\s+algorithms?|search\s+scores?|retrieval\s+scores?)\b/i;

const WORKSPACE_LISTING_HINT_RE =
  /\b(list|show|find|search|where|what|which|how\s+many|count|open|saved|my|in\s+my|vault|workspace|folder|files?|have|got|recent)\b/i;

function extractFilterTokens(prompt: string): string[] {
  const stop = new Set([
    'what', 'which', 'where', 'show', 'list', 'find', 'search', 'open', 'have', 'that', 'this',
    'from', 'with', 'about', 'into', 'your', 'mine', 'many', 'does', 'saved', 'vault', 'folder',
    'workspace', 'canvas', 'canvases', 'diagram', 'diagrams', 'drawing', 'drawings', 'whiteboard',
    'board', 'boards', 'scene', 'scenes', 'model', 'models', 'studio', 'presentation', 'presentations',
    'slide', 'slides', 'deck', 'decks', 'pptx', 'paper', 'papers', 'pdf', 'pdfs', 'file', 'files',
    'the', 'and', 'for', 'are', 'all', 'our', 'can', 'you', 'get', 'see', 'how',
  ]);
  return prompt
    .toLowerCase()
    .split(/[^a-z0-9_-]+/)
    .filter((t) => t.length >= 3 && !stop.has(t))
    .slice(0, 6);
}

function listPresentationFilesInVault(): Array<{ name: string; sizeKb: number; updatedAt: number }> {
  try {
    const dir = path.join(getActiveVaultRoot(), 'Presentations');
    if (!fs.existsSync(dir)) return [];
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    const files: Array<{ name: string; sizeKb: number; updatedAt: number }> = [];
    for (const entry of entries) {
      if (!entry.isFile() || !/\.pptx$/i.test(entry.name)) continue;
      const full = path.join(dir, entry.name);
      const stat = fs.statSync(full);
      files.push({
        name: entry.name,
        sizeKb: Math.max(1, Math.round(stat.size / 1024)),
        updatedAt: Math.round(stat.mtimeMs),
      });
    }
    return files.sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

function runCanvasVaultTool(prompt: string): string | null {
  try {
    const tree = getVaultTree();
    const drawings = tree.files.filter((f) => f.format !== 'lumina3d');
    const tokens = extractFilterTokens(prompt);
    const matched =
      tokens.length > 0
        ? drawings.filter((f) => {
            const hay = `${f.displayName} ${f.folder} ${f.relativePath}`.toLowerCase();
            return tokens.some((t) => hay.includes(t));
          })
        : [];
    const list = (matched.length > 0 ? matched : drawings)
      .slice()
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 12);

    const lines = [
      `CANVAS VAULT TOOL (live snapshot — ${tree.displayRoot}):`,
      `- Total 2D canvases/diagrams: ${drawings.length} across ${tree.folders.filter((f) => f.relativePath !== '3D Studio').length} folder(s)`,
      ...(matched.length > 0 ? [`- Matches for (${tokens.join(', ')}): ${matched.length}`] : []),
    ];
    if (list.length > 0) {
      lines.push('- Recent / matching canvases:');
      for (const f of list) {
        const meta = [
          f.folder ? `folder: ${f.folder}` : 'root',
          typeof f.elementCount === 'number' ? `${f.elementCount} shapes/lines` : null,
          f.format,
        ]
          .filter(Boolean)
          .join(' · ');
        lines.push(`  • ${f.displayName} (${meta})`);
      }
    } else {
      lines.push('- No 2D canvases saved in this vault yet.');
    }
    lines.push(
      '- Tip: Lumina Draw supports Mermaid import, auto-layout (LR/TB), multi-select connector routing (Direct/Curved/Elbow), SVG/PNG/Excalidraw export, and native vault organization.'
    );
    return lines.join('\n');
  } catch {
    return null;
  }
}

function runStudio3DVaultTool(prompt: string): string | null {
  try {
    const tree = getVaultTree();
    const scenes = tree.files.filter((f) => f.format === 'lumina3d');
    const tokens = extractFilterTokens(prompt);
    const matched =
      tokens.length > 0
        ? scenes.filter((f) => {
            const hay = `${f.displayName} ${f.folder} ${f.relativePath}`.toLowerCase();
            return tokens.some((t) => hay.includes(t));
          })
        : [];
    const list = (matched.length > 0 ? matched : scenes)
      .slice()
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 12);

    const lines = [
      `3D STUDIO VAULT TOOL (live snapshot — ${tree.displayRoot}/3D Studio):`,
      `- Total 3D scenes: ${scenes.length}`,
      ...(matched.length > 0 ? [`- Matches for (${tokens.join(', ')}): ${matched.length}`] : []),
    ];
    if (list.length > 0) {
      lines.push('- Saved 3D scenes:');
      for (const f of list) {
        const meta = typeof f.elementCount === 'number' ? `${f.elementCount} objects` : '3D scene';
        lines.push(`  • ${f.displayName} (${meta})`);
      }
    } else {
      lines.push('- No 3D scenes saved yet.');
    }
    lines.push(
      '- Studio 3D capabilities: 3D text/emblems/shapes/SVG extrusion, bevel profiles, PBR finishes (gloss, matte, metal, gold, chrome, glass, hologram, neon), lighting rigs (studio, product, warm, cool, rim, dramatic, sunset), motion presets (spin, float, pulse, orbit, bounce, sway), and GLB/PNG export.'
    );
    return lines.join('\n');
  } catch {
    return null;
  }
}

function runPptWorkspaceTool(activeDeck?: SlideDeckDocument | null): string | null {
  try {
    const files = listPresentationFilesInVault();
    const lines = [
      `PPT WORKSPACE TOOL (live snapshot — ${getActiveVaultRoot()}\\Presentations):`,
      `- Saved .pptx presentations: ${files.length}`,
    ];
    if (files.length > 0) {
      lines.push('- Recent saved decks:');
      for (const f of files.slice(0, 12)) {
        lines.push(`  • ${f.name} (${f.sizeKb} KB)`);
      }
    }
    if (activeDeck) {
      const layouts = Array.from(new Set(activeDeck.slides.map((s) => s.layout)));
      lines.push(
        `- Currently open deck: "${activeDeck.title}" (${activeDeck.slides.length} slides, template: ${activeDeck.templateId}, layouts: ${layouts.join(', ')})`
      );
    }
    return lines.join('\n');
  } catch {
    return null;
  }
}

function runPdfLibraryTool(citations: ChatCitation[]): string | null {
  const lines = ['LOCAL PDF & RESEARCH LIBRARY TOOL:'];
  if (citations.length > 0) {
    lines.push(`- Retrieved local passages for this turn: ${citations.length}`);
    for (const c of citations.slice(0, 8)) {
      const parts = [
        c.arxivId ? `arXiv:${c.arxivId}` : null,
        c.pageNumber ? `p.${c.pageNumber}` : null,
        typeof c.score === 'number' ? `score=${c.score.toFixed(3)}` : null,
      ].filter(Boolean);
      lines.push(`  • ${c.paperTitle || 'Untitled Document'}${parts.length > 0 ? ` (${parts.join(', ')})` : ''}`);
    }
  } else {
    lines.push(
      '- No local PDF passages were retrieved for this query. If the user wants answers grounded in their ingested PDFs, remind them they can ask explicitly (e.g. "search my PDFs for ...") or switch RAG OFF for pure local PostgreSQL lookup.'
    );
  }
  return lines.join('\n');
}

function runSearchAdvisorTool(citations: ChatCitation[]): string | null {
  if (citations.length === 0) return null;
  const stats = {
    hybrid: citations.map((c) => c.score).filter((n): n is number => typeof n === 'number'),
    rrf: citations.map((c) => c.rrfScore).filter((n): n is number => typeof n === 'number'),
    semantic: citations.map((c) => c.vectorSimilarity).filter((n): n is number => typeof n === 'number'),
    bm25: citations.map((c) => c.bm25RawScore).filter((n): n is number => typeof n === 'number'),
  };
  const fmt = (arr: number[]) =>
    arr.length > 0
      ? `top=${Math.max(...arr).toFixed(3)}, mean=${(arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(3)}`
      : 'n/a';
  return [
    `SEARCH SCORE ANALYZER TOOL (${citations.length} retrieved result(s)):`,
    `- Hybrid: ${fmt(stats.hybrid)}`,
    `- RRF: ${fmt(stats.rrf)}`,
    `- Semantic: ${fmt(stats.semantic)}`,
    `- BM25/Keyword: ${fmt(stats.bm25)}`,
    '- Use these exact figures when explaining ranking differences or why a specific algorithm won.',
  ].join('\n');
}

export function runWorkspaceAgentTools(params: {
  prompt: string;
  citations?: ChatCitation[];
  activeSlideDeck?: SlideDeckDocument | null;
  onStatus?: (label: string) => void;
}): WorkspaceToolResult {
  const { prompt, citations = [], activeSlideDeck = null, onStatus } = params;
  const usedTools: string[] = [];
  const blocks: string[] = [];
  const looksLikeLookup = WORKSPACE_LISTING_HINT_RE.test(prompt);

  if (CANVAS_INTENT_RE.test(prompt) && looksLikeLookup) {
    onStatus?.('Checking your Canvas vault…');
    const out = runCanvasVaultTool(prompt);
    if (out) {
      blocks.push(out);
      usedTools.push('canvas-vault');
    }
  }

  if (STUDIO_3D_INTENT_RE.test(prompt) && looksLikeLookup) {
    onStatus?.('Checking your 3D Studio vault…');
    const out = runStudio3DVaultTool(prompt);
    if (out) {
      blocks.push(out);
      usedTools.push('studio-3d-vault');
    }
  }

  if (PPT_WORKSPACE_INTENT_RE.test(prompt) && (looksLikeLookup || Boolean(activeSlideDeck))) {
    onStatus?.('Checking your Presentations folder…');
    const out = runPptWorkspaceTool(activeSlideDeck);
    if (out) {
      blocks.push(out);
      usedTools.push('ppt-workspace');
    }
  }

  if (PDF_LIBRARY_INTENT_RE.test(prompt)) {
    const out = runPdfLibraryTool(citations);
    if (out) {
      blocks.push(out);
      usedTools.push('pdf-library');
    }
  }

  if (SEARCH_ADVISOR_INTENT_RE.test(prompt) && citations.length > 0) {
    const out = runSearchAdvisorTool(citations);
    if (out) {
      blocks.push(out);
      usedTools.push('search-advisor');
    }
  }

  return { usedTools, blocks };
}
