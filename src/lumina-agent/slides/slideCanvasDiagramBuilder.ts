/**
 * Lumina Canvas Diagram Builder for Slides
 * Renders Mermaid flowcharts, quick-flow chains (`A -> B -> C`), or structured
 * slide diagram nodes into real editable Lumina Canvas `.lumina.json` scenes
 * (saved in the local Canvas vault) AND crisp standalone SVG visuals embedded
 * directly onto presentation slides (resizable, draggable, PPTX/PDF exportable,
 * and 1-click editable in Lumina Canvas).
 */

import {
  applyDiagramThemeToElements,
  type DiagramThemeId,
} from '../../lumina-draw/engine/diagramThemes.ts';
import { exportToSvgString, serializeScene } from '../../lumina-draw/engine/exportScene.ts';
import { parseDiagramTextToElements } from '../../lumina-draw/engine/mermaidImport.ts';
import { getSlideTemplate } from '../../lumina-slides/data/slideTemplates.ts';
import {
  makeSlideId,
  type SlideDiagramNode,
  type SlideItem,
  type SlideOverlayElement,
  type SlideTemplateId,
} from '../../lumina-slides/slideTypes.ts';
import { LUMINA_CHAT_FOLDER, saveVaultFile } from '../../services/drawVaultService.ts';

export interface CanvasDiagramSpec {
  title?: string;
  mermaid?: string;
  steps?: string[];
  theme?: DiagramThemeId;
  placement?: 'main' | 'right' | 'overlay';
}

export interface BuiltSlideCanvasDiagram {
  title: string;
  mermaid: string;
  svgDataUrl: string;
  vaultPath?: string;
  nodeCount: number;
  edgeCount: number;
  placement: 'main' | 'right' | 'overlay';
}

const VALID_THEMES = new Set<DiagramThemeId>([
  'academic-ieee',
  'blueprint',
  'dark-neon',
  'minimal-mono',
  'warm-sketch',
]);

function sanitizeDiagramFileStem(title: string): string {
  const cleaned = title
    .replace(/[^a-zA-Z0-9\s_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 48);
  return cleaned || 'Slide Diagram';
}

function buildMermaidFromNodes(
  nodes: SlideDiagramNode[],
  kind: 'flow' | 'cycle' | 'hierarchy' = 'flow'
): string {
  const cleanNodes = nodes
    .filter((n) => n && typeof n.label === 'string' && n.label.trim().length > 0)
    .slice(0, 8);
  if (cleanNodes.length === 0) return '';

  const esc = (s: string) => s.replace(/["[\]{}()<>]/g, ' ').replace(/\s+/g, ' ').trim();
  const dir = kind === 'hierarchy' ? 'TD' : cleanNodes.length >= 5 && kind === 'flow' ? 'TD' : 'LR';
  const lines = [`flowchart ${dir}`];

  const renderNode = (n: SlideDiagramNode, idx: number) => {
    const id = `N${idx + 1}`;
    const label = esc(n.label).slice(0, 32);
    const detail = n.detail ? esc(n.detail).slice(0, 36) : '';
    const text = detail ? `${label}<br/>${detail}` : label;
    if (idx === 0 || (kind === 'flow' && idx === cleanNodes.length - 1)) {
      return `  ${id}(["${text}"])`;
    }
    if (/decision|check|validate|if\b|branch|gate|eval|verify|test/i.test(label)) {
      return `  ${id}{"${text}"}`;
    }
    if (/data|store|db|database|index|cache|vault|memory|corpus/i.test(label)) {
      return `  ${id}[("${text}")]`;
    }
    return `  ${id}["${text}"]`;
  };

  if (kind === 'flow' && cleanNodes.length >= 4) {
    // Use neutral numeric phase grouping so non-English decks never get hardcoded English headings
    const splitAt = Math.ceil(cleanNodes.length / 2);
    const group1Label = esc(cleanNodes[0].label).slice(0, 22) || '1';
    const group2Label = esc(cleanNodes[splitAt].label).slice(0, 22) || '2';
    lines.push(`  subgraph Phase1["1 · ${group1Label}"]`);
    for (let i = 0; i < splitAt; i += 1) lines.push(renderNode(cleanNodes[i], i));
    lines.push('  end');
    lines.push(`  subgraph Phase2["2 · ${group2Label}"]`);
    for (let i = splitAt; i < cleanNodes.length; i += 1) lines.push(renderNode(cleanNodes[i], i));
    lines.push('  end');
  } else {
    cleanNodes.forEach((n, idx) => lines.push(renderNode(n, idx)));
  }

  if (kind === 'hierarchy' && cleanNodes.length >= 3) {
    for (let i = 1; i < cleanNodes.length; i += 1) {
      lines.push(`  N1 --> N${i + 1}`);
    }
  } else {
    for (let i = 0; i < cleanNodes.length - 1; i += 1) {
      lines.push(`  N${i + 1} --> N${i + 2}`);
    }
    if (kind === 'cycle' && cleanNodes.length >= 3) {
      lines.push(`  N${cleanNodes.length} -.-> N1`);
    }
  }

  return lines.join('\n');
}

function buildMermaidFromSteps(steps: string[]): string {
  const clean = steps.map((s) => s.trim()).filter((s) => s.length > 0).slice(0, 8);
  if (clean.length < 2) return '';
  return clean.join(' -> ');
}

function normalizeRawCanvasSpec(
  raw: unknown,
  fallbackTitle: string
): CanvasDiagramSpec | null {
  if (!raw) return null;
  if (typeof raw === 'string' && raw.trim().length >= 5) {
    return {
      title: fallbackTitle,
      mermaid: raw.trim(),
      placement: 'main',
    };
  }
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>;
    const mermaid =
      typeof obj.mermaid === 'string' && obj.mermaid.trim().length >= 5
        ? obj.mermaid.trim()
        : typeof obj.code === 'string' && obj.code.trim().length >= 5
          ? obj.code.trim()
          : typeof obj.syntax === 'string' && obj.syntax.trim().length >= 5
            ? obj.syntax.trim()
            : undefined;
    const steps = Array.isArray(obj.steps)
      ? obj.steps.filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
      : undefined;
    if (!mermaid && (!steps || steps.length < 2)) return null;

    const rawTheme = typeof obj.theme === 'string' ? (obj.theme.trim() as DiagramThemeId) : undefined;
    const rawPlacement = typeof obj.placement === 'string' ? obj.placement.trim().toLowerCase() : '';
    const placement: 'main' | 'right' | 'overlay' =
      rawPlacement === 'right' || rawPlacement === 'overlay' || rawPlacement === 'main'
        ? rawPlacement
        : 'main';

    return {
      title:
        typeof obj.title === 'string' && obj.title.trim()
          ? obj.title.trim().slice(0, 80)
          : fallbackTitle,
      mermaid,
      steps,
      theme: rawTheme && VALID_THEMES.has(rawTheme) ? rawTheme : undefined,
      placement,
    };
  }
  return null;
}

/**
 * Matches a slide template's palette and tone to the best Lumina Canvas
 * diagram theme when the agent does not specify one explicitly.
 */
function inferDiagramThemeForTemplate(
  templateId: SlideTemplateId | undefined,
  tpl: ReturnType<typeof getSlideTemplate>
): DiagramThemeId {
  if (tpl.isDark) return 'dark-neon';
  const id = (templateId ?? '').toLowerCase();
  if (/ocean|blue|sky|tech|cyber|indigo|blueprint|slate|quantum|matrix/.test(id)) return 'blueprint';
  if (/warm|sand|terracotta|coral|amber|sunset|editorial|ivory|linen|autumn|gold/.test(id)) return 'warm-sketch';
  if (/minimal|mono|frost|nordic|clean|paper|swiss|zen|chalk/.test(id)) return 'minimal-mono';
  return 'academic-ieee';
}

/**
 * Synthesizes a clean Mermaid flowchart from existing slide content when a user
 * asks to replace an image with a diagram or upgrade a slide without explicit `diagram.nodes`.
 */
function buildMermaidFromSlideContent(slide: SlideItem): string {
  const esc = (s: string) => s.replace(/["[\]{}()<>]/g, ' ').replace(/\s+/g, ' ').trim();
  if (slide.diagram?.nodes && slide.diagram.nodes.length >= 2) {
    return buildMermaidFromNodes(slide.diagram.nodes, slide.diagram.kind ?? 'flow');
  }
  if (slide.timeline && slide.timeline.length >= 2) {
    return buildMermaidFromNodes(
      slide.timeline.slice(0, 6).map((t, i) => ({ id: `t${i + 1}`, label: t.title || t.phase, detail: t.detail })),
      'flow'
    );
  }
  if (slide.columns && slide.columns.length >= 2) {
    const nodes: SlideDiagramNode[] = [
      { id: 'root', label: esc(slide.title || 'Overview').slice(0, 28) },
      ...slide.columns.slice(0, 5).map((c, i) => ({
        id: `c${i + 1}`,
        label: c.heading,
        detail: c.points?.[0],
      })),
    ];
    return buildMermaidFromNodes(nodes, 'hierarchy');
  }
  if (slide.metrics && slide.metrics.length >= 2) {
    return buildMermaidFromNodes(
      slide.metrics.slice(0, 5).map((m, i) => ({ id: `m${i + 1}`, label: `${m.value} ${m.label}`, detail: m.detail })),
      'flow'
    );
  }
  if (slide.bullets && slide.bullets.length >= 2) {
    return buildMermaidFromNodes(
      slide.bullets.slice(0, 5).map((b, i) => {
        const clean = esc(b);
        const parts = clean.split(/[:—–-]/);
        return {
          id: `b${i + 1}`,
          label: (parts[0] || clean).trim().slice(0, 28),
          detail: parts.length > 1 ? parts.slice(1).join(' ').trim().slice(0, 36) : undefined,
        };
      }),
      'flow'
    );
  }
  return '';
}

/**
 * Compiles a Mermaid / quick-flow diagram into a themed Lumina Canvas scene,
 * saves an editable `.lumina.json` copy to the local Canvas vault, and returns
 * a crisp Base64 SVG data URL ready for slide rendering & PPTX/PDF export.
 */
/**
 * Sanitizes common LLM-generated Mermaid typos before parsing or rendering:
 * strips markdown fences, normalizes unicode arrows, removes spaces inside
 * `subgraph` IDs, and quotes bracket labels containing parentheses or colons.
 */
export function sanitizeMermaidSyntax(raw: string): string {
  const stripped = raw
    .replace(/^```(?:mermaid)?\s*/i, '')
    .replace(/```\s*$/i, '')
    .replace(/→/g, '-->')
    .replace(/⇒/g, '==>')
    .replace(/⋯/g, '-.->')
    .trim();
  if (!stripped) return '';

  return stripped
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('%%')) return line;

      // Fix `subgraph My Group["Label"]` -> `subgraph My_Group["Label"]`
      let next = line.replace(
        /^(\s*subgraph\s+)([A-Za-z0-9_ -]+?)(\s*\[.+?\]\s*)$/i,
        (_m, pre: string, idPart: string, labelPart: string) =>
          `${pre}${idPart.trim().replace(/\s+/g, '_')}${labelPart}`
      );

      // Quote unquoted node labels containing `(` `)` or `:` inside `[...]` so Mermaid v12 never fails
      next = next.replace(/\[([^\]"()]*[:()][^\]"]*)\]/g, (_m, inner: string) => {
        const clean = inner.replace(/"/g, "'").trim();
        return `["${clean}"]`;
      });

      return next;
    })
    .join('\n')
    .trim();
}

export function buildSlideCanvasDiagram(params: {
  spec: CanvasDiagramSpec;
  templateId?: SlideTemplateId;
}): BuiltSlideCanvasDiagram | null {
  const sourceText =
    params.spec.mermaid?.trim() ||
    (params.spec.steps ? buildMermaidFromSteps(params.spec.steps) : '');
  if (!sourceText) return null;

  const cleanMermaid = sanitizeMermaidSyntax(sourceText);
  if (!cleanMermaid) return null;

  const isNativeNonFlowchart =
    /^(?:sequenceDiagram|mindmap|stateDiagram(?:-v2)?|classDiagram|erDiagram|pie|gantt|timeline|journey|quadrantChart|gitGraph)\b/i.test(
      cleanMermaid
    );

  const title = params.spec.title?.trim() || 'Mermaid Diagram';
  const parsed = isNativeNonFlowchart
    ? { elements: [], nodeCount: 0, edgeCount: 0, direction: 'TB' as const }
    : parseDiagramTextToElements(cleanMermaid, 80, 80);

  let svgDataUrl = '';
  let vaultPath: string | undefined;

  if (parsed.elements && parsed.elements.length > 0) {
    const tpl = getSlideTemplate(params.templateId ?? 'nordic-frost');
    const isDark = Boolean(tpl.isDark);
    const chosenTheme: DiagramThemeId =
      params.spec.theme && VALID_THEMES.has(params.spec.theme)
        ? params.spec.theme
        : inferDiagramThemeForTemplate(params.templateId, tpl);

    const themedElements = applyDiagramThemeToElements(
      parsed.elements,
      new Set<string>(),
      chosenTheme,
      'board'
    );

    const svgMarkup = exportToSvgString(themedElements, isDark, false);
    svgDataUrl = `data:image/svg+xml;base64,${Buffer.from(svgMarkup, 'utf8').toString('base64')}`;

    try {
      const sceneJson = serializeScene(themedElements, true, true, 'dots');
      const saved = saveVaultFile({
        folder: LUMINA_CHAT_FOLDER,
        name: `${sanitizeDiagramFileStem(title)}.lumina.json`,
        content: sceneJson,
        overwrite: false,
      });
      vaultPath = saved.file.relativePath;
    } catch {
      // Saving to vault is best-effort; native Mermaid still renders crisply on the slide
    }
  } else if (!isNativeNonFlowchart) {
    return null;
  }

  return {
    title,
    mermaid: cleanMermaid,
    svgDataUrl,
    vaultPath,
    nodeCount: parsed.nodeCount,
    edgeCount: parsed.edgeCount,
    placement: params.spec.placement ?? 'main',
  };
}

/**
 * Applies a `canvasDiagram` emitted by the Main Agent or Inline Slide Agent onto
 * a SlideItem as an interactive, resizable, PPTX-exportable Lumina Canvas diagram
 * overlay (with 1-click "Edit in Canvas" link via `vaultPath`).
 *
 * Also upgrades `layout: 'diagram'` slides automatically when `forceUpgradeDiagramLayout`
 * is true (e.g. user explicitly asked to draw a Canvas diagram on a slide).
 */
export function applyCanvasDiagramToSlide(
  slide: SlideItem,
  rawSlide: Record<string, unknown>,
  deckTemplateId?: SlideTemplateId,
  forceUpgradeDiagramLayout = false
): SlideItem {
  const wantsClearDefaultImage = Boolean(
    rawSlide.clearDefaultImage === true || rawSlide.replaceImageWithDiagram === true
  );

  let spec = normalizeRawCanvasSpec(
    rawSlide.canvasDiagram ?? rawSlide.canvas_diagram,
    slide.title || 'Canvas Diagram'
  );

  if (!spec && (forceUpgradeDiagramLayout || rawSlide.replaceImageWithDiagram === true)) {
    const synthesized = buildMermaidFromSlideContent(slide);
    if (synthesized) {
      spec = {
        title: slide.diagram?.title || slide.title || 'Canvas Diagram',
        mermaid: synthesized,
        placement: slide.bullets?.length ? 'right' : 'main',
      };
    }
  }

  // If the agent explicitly cleared the default template image without adding a diagram, strip it cleanly.
  if (!spec) {
    if (!wantsClearDefaultImage) return slide;
    const strippedOverlays = (slide.overlays ?? []).filter((ov) => ov.kind !== 'image');
    const strippedScene = slide.ooxmlScene
      ? {
          ...slide.ooxmlScene,
          elements: slide.ooxmlScene.elements.filter((el) => el.kind !== 'image'),
        }
      : slide.ooxmlScene;
    return {
      ...slide,
      image: undefined,
      overlays: strippedOverlays,
      ooxmlScene: strippedScene,
    };
  }

  const built = buildSlideCanvasDiagram({
    spec,
    templateId: slide.templateId ?? deckTemplateId,
  });
  if (!built) return slide;

  // Remove any previously generated Canvas diagram overlay — and when replacing a default image,
  // also remove leftover template/stock image overlays and OOXML picture elements cleanly.
  const existingOverlays = (slide.overlays ?? []).filter((ov) => {
    if (ov.kind === 'image' && ov.vaultPath?.endsWith('.lumina.json')) return false;
    if (wantsClearDefaultImage && ov.kind === 'image') return false;
    return true;
  });

  const cleanedScene =
    wantsClearDefaultImage && slide.ooxmlScene
      ? {
          ...slide.ooxmlScene,
          elements: slide.ooxmlScene.elements.filter((el) => el.kind !== 'image'),
        }
      : slide.ooxmlScene;

  const hasBodyText =
    Boolean(slide.bullets && slide.bullets.length > 0) ||
    Boolean(slide.columns && slide.columns.length > 0) ||
    Boolean(slide.metrics && slide.metrics.length > 0) ||
    Boolean(slide.table?.rows?.length) ||
    Boolean(slide.code?.code) ||
    Boolean(slide.dialogue?.turns?.length) ||
    Boolean(slide.quiz?.question);

  const useSideOverlay =
    built.placement === 'overlay' ||
    (built.placement === 'right' && hasBodyText) ||
    (built.placement === 'main' &&
      hasBodyText &&
      slide.layout !== 'diagram' &&
      slide.layout !== 'visual');

  if (useSideOverlay) {
    const overlay: SlideOverlayElement = {
      id: makeSlideId('cnv'),
      kind: 'image',
      x: 52,
      y: 20,
      w: 44,
      h: 64,
      text: built.title,
      imageUrl: built.svgDataUrl || undefined,
      vaultPath: built.vaultPath,
      mermaid: built.mermaid,
      opacity: 1,
    };
    return {
      ...slide,
      // Always clear default template image when placing a Canvas diagram so they never collide.
      image: undefined,
      ooxmlScene: cleanedScene,
      overlays: [...existingOverlays, overlay],
    };
  }

  // Main diagram stage: keep crisp slide title + subtitle/callout, clear redundant card-based diagram nodes
  // and default template image so the Lumina Canvas SVG diagram takes center stage with zero overlap.
  const mainOverlay: SlideOverlayElement = {
    id: makeSlideId('cnv'),
    kind: 'image',
    x: 6,
    y: slide.subtitle ? 26 : 21,
    w: 88,
    h: slide.callout ? 58 : 68,
    text: built.title,
    imageUrl: built.svgDataUrl || undefined,
    vaultPath: built.vaultPath,
    mermaid: built.mermaid,
    opacity: 1,
  };

  return {
    ...slide,
    layout: 'bullets',
    bullets: [],
    diagram: undefined,
    image: undefined,
    ooxmlScene: cleanedScene,
    overlays: [...existingOverlays, mainOverlay],
  };
}
