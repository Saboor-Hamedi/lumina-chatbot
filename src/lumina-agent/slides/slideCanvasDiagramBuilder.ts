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
  const dir = kind === 'hierarchy' ? 'TD' : 'LR';
  const lines = [`flowchart ${dir}`];

  cleanNodes.forEach((n, idx) => {
    const id = `N${idx + 1}`;
    const label = esc(n.label).slice(0, 32);
    const detail = n.detail ? esc(n.detail).slice(0, 36) : '';
    const text = detail ? `${label}<br/>${detail}` : label;
    if (idx === 0 || (kind === 'flow' && idx === cleanNodes.length - 1)) {
      lines.push(`  ${id}(["${text}"])`);
    } else if (/decision|check|validate|if\b|branch|gate|eval/i.test(label)) {
      lines.push(`  ${id}{"${text}"}`);
    } else {
      lines.push(`  ${id}["${text}"]`);
    }
  });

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
 * Compiles a Mermaid / quick-flow diagram into a themed Lumina Canvas scene,
 * saves an editable `.lumina.json` copy to the local Canvas vault, and returns
 * a crisp Base64 SVG data URL ready for slide rendering & PPTX/PDF export.
 */
export function buildSlideCanvasDiagram(params: {
  spec: CanvasDiagramSpec;
  templateId?: SlideTemplateId;
}): BuiltSlideCanvasDiagram | null {
  const sourceText =
    params.spec.mermaid?.trim() ||
    (params.spec.steps ? buildMermaidFromSteps(params.spec.steps) : '');
  if (!sourceText) return null;

  const parsed = parseDiagramTextToElements(sourceText, 80, 80);
  if (!parsed.elements || parsed.elements.length === 0) return null;

  const tpl = getSlideTemplate(params.templateId ?? 'nordic-frost');
  const isDark = Boolean(tpl.isDark);
  const chosenTheme: DiagramThemeId =
    params.spec.theme && VALID_THEMES.has(params.spec.theme)
      ? params.spec.theme
      : isDark
        ? 'dark-neon'
        : 'academic-ieee';

  const themedElements = applyDiagramThemeToElements(
    parsed.elements,
    new Set<string>(),
    chosenTheme,
    'board'
  );

  // Render crisp SVG without baking a mismatched background rectangle (slide canvas provides the surface)
  const svgMarkup = exportToSvgString(themedElements, isDark, false);
  const svgDataUrl = `data:image/svg+xml;base64,${Buffer.from(svgMarkup, 'utf8').toString('base64')}`;

  const title = params.spec.title?.trim() || 'Canvas Diagram';
  let vaultPath: string | undefined;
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
    // Saving to vault is best-effort; SVG still renders cleanly on the slide
  }

  return {
    title,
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
  let spec = normalizeRawCanvasSpec(
    rawSlide.canvasDiagram ?? rawSlide.canvas_diagram,
    slide.title || 'Canvas Diagram'
  );

  if (
    !spec &&
    forceUpgradeDiagramLayout &&
    slide.diagram?.nodes &&
    slide.diagram.nodes.length >= 2
  ) {
    const mermaid = buildMermaidFromNodes(slide.diagram.nodes, slide.diagram.kind ?? 'flow');
    if (mermaid) {
      spec = {
        title: slide.diagram.title || slide.title || 'Canvas Diagram',
        mermaid,
        placement: 'main',
      };
    }
  }

  if (!spec) return slide;

  const built = buildSlideCanvasDiagram({
    spec,
    templateId: slide.templateId ?? deckTemplateId,
  });
  if (!built) return slide;

  // Remove any previously generated Canvas diagram overlay on this slide so re-edits replace cleanly
  const existingOverlays = (slide.overlays ?? []).filter(
    (ov) => !(ov.kind === 'image' && ov.vaultPath?.endsWith('.lumina.json'))
  );

  const hasBodyText =
    Boolean(slide.bullets && slide.bullets.length > 0) ||
    Boolean(slide.columns && slide.columns.length > 0) ||
    Boolean(slide.metrics && slide.metrics.length > 0) ||
    Boolean(slide.table?.rows?.length) ||
    Boolean(slide.code?.code) ||
    Boolean(slide.dialogue?.turns?.length) ||
    Boolean(slide.quiz?.question);

  const useSideOverlay =
    built.placement === 'overlay' || (built.placement === 'right' && hasBodyText) || (built.placement === 'main' && hasBodyText && slide.layout !== 'diagram' && slide.layout !== 'visual');

  if (useSideOverlay) {
    const overlay: SlideOverlayElement = {
      id: makeSlideId('cnv'),
      kind: 'image',
      x: 52,
      y: 20,
      w: 44,
      h: 64,
      text: built.title,
      imageUrl: built.svgDataUrl,
      vaultPath: built.vaultPath,
      opacity: 1,
    };
    return {
      ...slide,
      overlays: [...existingOverlays, overlay],
    };
  }

  // Main diagram stage: keep crisp slide title + subtitle/callout, clear redundant card-based diagram nodes
  // so the Lumina Canvas SVG diagram takes center stage cleanly with zero overlap.
  const mainOverlay: SlideOverlayElement = {
    id: makeSlideId('cnv'),
    kind: 'image',
    x: 6,
    y: slide.subtitle ? 26 : 21,
    w: 88,
    h: slide.callout ? 58 : 68,
    text: built.title,
    imageUrl: built.svgDataUrl,
    vaultPath: built.vaultPath,
    opacity: 1,
  };

  return {
    ...slide,
    layout: 'bullets',
    bullets: [],
    diagram: undefined,
    image: undefined,
    overlays: [...existingOverlays, mainOverlay],
  };
}
