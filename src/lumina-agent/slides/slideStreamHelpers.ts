/**
 * Slide Stream Helpers
 * Pure context summarizers, Q&A intent detection, 3D Studio asset matching,
 * incremental JSON slide array parser, and system prompt builders shared by
 * the streaming inline Slide Agent.
 *
 * Module guideline: Keep this file focused and strictly under 700 lines of code.
 */

import type { SlideItem, SlideOverlayElement } from '../../lumina-slides/slideTypes.ts';
import { makeSlideId } from '../../lumina-slides/slideTypes.ts';
import type { VaultVisualAsset } from '../../services/vaultAssetsService.ts';

export const SLIDE_STREAM_JSON_MARKER = '<<<SLIDES_JSON>>>';

export const WANTS_3D_STUDIO_RE =
  /\b(3d|three[\s-]?d|3d\s*editor|3d\s*studio|3d\s*model|3d\s*text|3d\s*title|3d\s*logo|3d\s*shape|3d\s*scene|3d\s*object|from\s+(?:the\s+)?3d)\b/i;

/**
 * True ONLY when the user explicitly wants to import/bring a saved scene from
 * the local Lumina 3D Studio vault — never triggers on "create a 3D title",
 * "draw a 3D shape", or "write 3D text".
 */
export function isExplicitVault3DImport(instruction: string): boolean {
  const s = instruction.trim();
  const mentionsVaultSource =
    /\b(from\s+(?:the\s+|my\s+|our\s+)?(?:3d\s*(?:studio|editor|vault|canvas|folder)|vault|saved\s+3d)|my\s+saved\s+3d|saved\s+3d\s*(?:scene|model|file|object)|import\s+(?:a\s+|my\s+|the\s+)?3d\s*(?:scene|model|file)|bring\s+(?:a\s+|my\s+|the\s+)?(?:3d\s*(?:scene|model|object)|from\s+3d))\b/i.test(
      s
    );
  const asksToCreateProcedural =
    /\b(create|write|draw|make|build|generate|render|add)\s+(?:a\s+|an\s+|the\s+|some\s+)?(?:new\s+)?3d\s*(?:title|text|heading|word|content|shape|cube|sphere|ball|cylinder|pyramid|cone|torus|donut|ring|diamond|star|logo|badge|emblem|icon)\b/i.test(
      s
    );
  return mentionsVaultSource && !asksToCreateProcedural;
}

/**
 * True ONLY for narrow, explicit single-overlay procedural 3D commands
 * (e.g., "draw a 3D cube", "rotate 3D text", "recolor 3D title to gold",
 * "delete 3D"). Broad creative requests like "create a 3D slide about X" or
 * "make everything 3D" intentionally go to the full smart LLM instead.
 */
export function isProcedural3DRequest(instruction: string): boolean {
  if (!WANTS_3D_STUDIO_RE.test(instruction)) return false;
  if (isExplicitVault3DImport(instruction)) return false;
  const trimmed = instruction.trim();
  const isBroadDeckOrFullScene =
    /\b(every|everything|all\s+slides|entire|whole|deck|presentation|lesson|story|about\s+\w+|explain|complete|full)\b/i.test(
      trimmed
    );
  if (isBroadDeckOrFullScene) return false;
  const isExplicitDelete = /\b(delete|remove|clear)\b/i.test(trimmed) && /\b3d\b/i.test(trimmed);
  const isExplicitModify =
    /\b(recolor|rotate|tilt|bigger|smaller|larger|deeper|flatter|gold|blue|red|green|purple|neon|metallic|glass|glossy|matte)\b/i.test(
      trimmed
    ) && /\b3d\b/i.test(trimmed);
  const isSimpleSingleShapeOrTitle =
    /^(?:please\s+)?(?:add|insert|draw|put|place|write|create|make)\s+(?:a\s+|an\s+|the\s+)?3d\s+(?:title|text|cube|sphere|ball|cylinder|pyramid|torus|donut|ring|diamond|star|logo|shield|hex)(?:\s+(?:saying|for|called|named|titled)?\s*["“”'‘’]?[^.,;]{1,40}["“”'‘’]?)?\.?$/i.test(
      trimmed
    );
  return isExplicitDelete || isExplicitModify || isSimpleSingleShapeOrTitle;
}

const COLOR_NAME_MAP: Record<string, string> = {
  gold: '#D97706',
  amber: '#F59E0B',
  yellow: '#EAB308',
  silver: '#94A3B8',
  white: '#F8FAFC',
  black: '#0F172A',
  dark: '#1E293B',
  blue: '#2563EB',
  sky: '#0EA5E9',
  cyan: '#06B6D4',
  teal: '#14B8A6',
  green: '#16A34A',
  emerald: '#10B981',
  purple: '#7C3AED',
  violet: '#8B5CF6',
  indigo: '#4F46E5',
  pink: '#EC4899',
  rose: '#F43F5E',
  red: '#DC2626',
  orange: '#EA580C',
};

function parse3DColorFromText(text: string): string | undefined {
  const hexMatch = text.match(/#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/);
  if (hexMatch) return hexMatch[0];
  const lower = text.toLowerCase();
  for (const [name, hex] of Object.entries(COLOR_NAME_MAP)) {
    if (new RegExp(`\\b${name}\\b`, 'i').test(lower)) return hex;
  }
  return undefined;
}

function parse3DFinishFromText(text: string): 'metallic' | 'matte' | 'glossy' | 'neon' | 'glass' | undefined {
  const lower = text.toLowerCase();
  if (/\b(neon|glow|glowing|cyber)\b/.test(lower)) return 'neon';
  if (/\b(glass|transparent|crystal)\b/.test(lower)) return 'glass';
  if (/\b(glossy|shiny|plastic)\b/.test(lower)) return 'glossy';
  if (/\b(matte|flat|chalk|soft)\b/.test(lower)) return 'matte';
  if (/\b(metallic|metal|gold|silver|chrome|bronze)\b/.test(lower)) return 'metallic';
  return undefined;
}

function parse3DShapeFromText(
  text: string
): 'cube' | 'sphere' | 'cylinder' | 'pyramid' | 'torus' | 'diamond' | 'star' | 'hex-logo' | 'shield-logo' | 'ring' | undefined {
  const lower = text.toLowerCase();
  if (/\b(shield)\b/.test(lower)) return 'shield-logo';
  if (/\b(logo|emblem|brand\s*mark|hex|hexagon|badge)\b/.test(lower)) return 'hex-logo';
  if (/\b(sphere|ball|orb|globe|circle)\b/.test(lower)) return 'sphere';
  if (/\b(pyramid|cone|triangle)\b/.test(lower)) return 'pyramid';
  if (/\b(cylinder|pillar|drum|tube)\b/.test(lower)) return 'cylinder';
  if (/\b(torus|donut|doughnut)\b/.test(lower)) return 'torus';
  if (/\b(ring|hoop)\b/.test(lower)) return 'ring';
  if (/\b(diamond|gem|crystal|prism)\b/.test(lower)) return 'diamond';
  if (/\b(star)\b/.test(lower)) return 'star';
  if (/\b(cube|box|block)\b/.test(lower)) return 'cube';
  return undefined;
}

function extractQuotedOrAfterKeyword(instruction: string): string | undefined {
  const quoted = instruction.match(/["“”'‘’]([^"“”'‘’]{1,80})["“”'‘’]/);
  if (quoted?.[1]?.trim()) return quoted[1].trim();
  const sayingMatch = instruction.match(/\b(?:saying|reads?|titled|called|named|for|text|content)\s+[:\-]?\s*([A-Za-z0-9][^.,;]{0,60})$/i);
  if (sayingMatch?.[1]?.trim()) {
    return sayingMatch[1].replace(/\b(in|with|on|at)\s+(this|the|my|slide|gold|blue|red|green|purple|neon|metallic|glass|glossy|matte).*$/i, '').trim();
  }
  return undefined;
}

function stripMatchingLineOrPhrase(
  raw: string,
  targetPhrase?: string,
  strip3D = false
): { next: string; changed: boolean } {
  if (!raw) return { next: raw, changed: false };
  const phrase = targetPhrase?.trim();
  const escapedPhrase = phrase ? phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : '';
  const phraseRe = escapedPhrase ? new RegExp(escapedPhrase, 'i') : null;
  const lines = raw.split(/\r?\n/);
  let changed = false;

  const cleanedLines: string[] = [];
  for (const line of lines) {
    let cur = line;
    if (phraseRe && phraseRe.test(cur)) {
      cur = cur.replace(new RegExp(escapedPhrase, 'gi'), '').replace(/\s{2,}/g, ' ').trim();
      changed = true;
    } else if (strip3D && /\b3d\b/i.test(cur)) {
      // If the entire line is a secondary "with 3D..." / "3D ..." line on a multi-line label, drop that line;
      // otherwise strip the 3D phrase inline so the main topic remains intact.
      if (lines.length > 1 && /^\s*(?:with\s+|in\s+|by\s+|using\s+|—\s*|-\s*)?3d\b/i.test(cur)) {
        cur = '';
        changed = true;
      } else {
        cur = cur
          .replace(/\s*(?:with|in|using|featuring|—|-)?\s*\b3d(?:\s+(?:design|text|style|effect|mode|graphics?|visuals?|logo|title))?\b/gi, '')
          .replace(/\s{2,}/g, ' ')
          .replace(/^[\s·—–,-]+|[\s·—–,-]+$/g, '')
          .trim();
        changed = true;
      }
    }
    if (cur.length > 0) cleanedLines.push(cur);
  }

  return { next: cleanedLines.join('\n'), changed };
}

/**
 * Deterministically creates, updates, or deletes procedural '3d-text' and
 * '3d-shape' overlays on a slide — and also strips matching "3D" or quoted
 * phrases from multi-line labels, titles, subtitles, and imported OOXML text.
 */
export function applyProcedural3DOverlayCommand(
  slide: SlideItem,
  instruction: string,
  fallbackColor = '#2563EB'
): { slide: SlideItem; summary: string; modified: boolean } {
  const existing = [...(slide.overlays ?? [])];
  const lower = instruction.toLowerCase();
  const color = parse3DColorFromText(instruction);
  const finish = parse3DFinishFromText(instruction);
  const shape = parse3DShapeFromText(instruction);
  const quotedText = extractQuotedOrAfterKeyword(instruction);

  const isDelete = /\b(delete|remove|clear|strip)\b/i.test(lower) && /\b3d\b/i.test(lower);
  if (isDelete) {
    const actions: string[] = [];
    let nextSlide: SlideItem = { ...slide };

    // 1. Remove dedicated 3d-text / 3d-shape overlays & clean matching text inside all other label/textbox/shape overlays
    const nextOverlays: SlideOverlayElement[] = [];
    let removed3DOverlays = 0;
    let cleanedTextOverlays = 0;
    for (const ov of existing) {
      if (ov.kind === '3d-text' || ov.kind === '3d-shape') {
        removed3DOverlays++;
        continue;
      }
      if (ov.text && (/\b3d\b/i.test(ov.text) || (quotedText && ov.text.toLowerCase().includes(quotedText.toLowerCase())))) {
        const res = stripMatchingLineOrPhrase(ov.text, quotedText, true);
        if (res.changed) {
          cleanedTextOverlays++;
          if (res.next.trim()) {
            nextOverlays.push({ ...ov, text: res.next });
          }
          continue;
        }
      }
      nextOverlays.push(ov);
    }
    if (removed3DOverlays > 0) actions.push(`removed ${removed3DOverlays} 3D overlay(s)`);
    if (cleanedTextOverlays > 0) actions.push(`cleaned ${cleanedTextOverlays} label(s)`);
    nextSlide = { ...nextSlide, overlays: nextOverlays };

    // 2. Clean multi-line title / subtitle / kicker / callout / citation / bullets containing 3D or quoted phrase
    const cleanField = (key: 'title' | 'subtitle' | 'kicker' | 'callout' | 'citation', label: string) => {
      const val = nextSlide[key];
      if (!val) return;
      const res = stripMatchingLineOrPhrase(val, quotedText, true);
      if (res.changed) {
        nextSlide = { ...nextSlide, [key]: res.next || (key === 'title' ? 'Untitled' : undefined) };
        actions.push(`updated ${label}`);
      }
    };
    cleanField('title', 'title');
    cleanField('subtitle', 'subtitle');
    cleanField('kicker', 'kicker');
    cleanField('callout', 'callout');
    cleanField('citation', 'footer');

    if (nextSlide.bullets?.length) {
      let bulletChanged = false;
      const nextBullets = nextSlide.bullets
        .map((b) => {
          const res = stripMatchingLineOrPhrase(b, quotedText, true);
          if (res.changed) bulletChanged = true;
          return res.next;
        })
        .filter((b) => b.trim().length > 0);
      if (bulletChanged) {
        nextSlide = { ...nextSlide, bullets: nextBullets };
        actions.push('updated bullets');
      }
    }

    // 3. Clean imported OOXML scene text runs/paragraphs if present
    if (nextSlide.ooxmlScene?.elements?.length) {
      let ooxmlChanged = false;
      const nextElements = nextSlide.ooxmlScene.elements
        .map((el) => {
          if (el.kind !== 'shape' || !el.paragraphs?.length) return el;
          const nextParas = el.paragraphs
            .map((p) => {
              const joined = p.runs.map((r) => r.text).join('');
              const res = stripMatchingLineOrPhrase(joined, quotedText, true);
              if (!res.changed) return p;
              ooxmlChanged = true;
              if (!res.next.trim()) return null;
              return { ...p, runs: [{ ...(p.runs[0] ?? {}), text: res.next }] };
            })
            .filter((p): p is NonNullable<typeof p> => p !== null);
          return { ...el, paragraphs: nextParas };
        });
      if (ooxmlChanged) {
        nextSlide = { ...nextSlide, ooxmlScene: { ...nextSlide.ooxmlScene, elements: nextElements } };
        actions.push('updated slide text');
      }
    }

    // 4. Turn off slide-level 3D flags if active
    if (nextSlide.is3D || nextSlide.title3D || nextSlide.footer3D) {
      nextSlide = { ...nextSlide, is3D: false, title3D: false, footer3D: false };
      actions.push('disabled 3D styling');
    }

    if (actions.length === 0) {
      return { slide, summary: 'No matching 3D text or shapes found on this slide.', modified: false };
    }
    return {
      slide: nextSlide,
      summary: `Cleaned slide: ${actions.join(', ')}.`,
      modified: true,
    };
  }

  const isUpdateVerb = /\b(change|update|edit|modify|recolor|color|rotate|tilt|make|turn|replace|resize|bigger|smaller|larger|style)\b/i.test(lower);
  const isCreateVerb = /\b(create|write|draw|add|insert|put|place|generate|render)\b/i.test(lower);
  const wantsText = /\b(3d\s*(?:title|text|heading|content|word|label)|title|text|heading|content|word)\b/i.test(lower) && !shape;
  const wantsLogoOrShape = Boolean(shape) || /\b(shape|logo|emblem)\b/i.test(lower);

  const target3DIdx = [...existing]
    .map((o, i) => ({ o, i }))
    .reverse()
    .find(({ o }) =>
      wantsText
        ? o.kind === '3d-text'
        : wantsLogoOrShape
          ? o.kind === '3d-shape'
          : o.kind === '3d-text' || o.kind === '3d-shape'
    )?.i ?? -1;

  // Update existing 3D overlay when user explicitly modifies it (or asks to change/recolor/rotate)
  if (target3DIdx >= 0 && isUpdateVerb && !isCreateVerb) {
    const current = existing[target3DIdx];
    const nextStyle = { ...(current.style3d ?? {}) };
    if (finish) nextStyle.finish = finish;
    if (shape && current.kind === '3d-shape') nextStyle.shape3d = shape;
    if (/\b(rotate|tilt|angle|flip)\b/i.test(lower)) {
      nextStyle.rotateY = (nextStyle.rotateY ?? -14) === -14 ? 18 : -18;
      nextStyle.rotateX = (nextStyle.rotateX ?? 10) === 10 ? 16 : 8;
    }
    if (/\b(deeper|thick|thicker|more\s+3d)\b/i.test(lower)) {
      nextStyle.depth = Math.min(20, (nextStyle.depth ?? 8) + 4);
    }
    if (/\b(flat|flatter|thinner|less\s+3d)\b/i.test(lower)) {
      nextStyle.depth = Math.max(2, (nextStyle.depth ?? 8) - 4);
    }
    const grow = /\b(bigger|larger|increase\s+size|scale\s+up)\b/i.test(lower);
    const shrink = /\b(smaller|decrease\s+size|scale\s+down|tiny)\b/i.test(lower);

    const updated: SlideOverlayElement = {
      ...current,
      color: color ?? current.color,
      text: quotedText ?? current.text,
      fontSize: grow
        ? Math.min(72, (current.fontSize ?? 36) + 8)
        : shrink
          ? Math.max(14, (current.fontSize ?? 36) - 8)
          : current.fontSize,
      w: grow ? Math.min(90, current.w + 8) : shrink ? Math.max(10, current.w - 8) : current.w,
      h: grow ? Math.min(80, current.h + 8) : shrink ? Math.max(10, current.h - 8) : current.h,
      style3d: {
        ...nextStyle,
        monogram:
          current.kind === '3d-shape' && quotedText
            ? quotedText.slice(0, 3).toUpperCase()
            : nextStyle.monogram,
      },
    };
    existing[target3DIdx] = updated;
    return {
      slide: { ...slide, overlays: existing },
      summary: `Updated 3D ${current.kind === '3d-text' ? 'text' : updated.style3d?.shape3d ?? 'shape'} on the slide.`,
      modified: true,
    };
  }

  // Create new procedural 3D shape / logo
  if (wantsLogoOrShape) {
    const resolvedShape = shape ?? 'hex-logo';
    const isLogo = resolvedShape === 'hex-logo' || resolvedShape === 'shield-logo';
    const monogramSource = quotedText || slide.title || 'L';
    const monogram = isLogo
      ? monogramSource
          .split(/\s+/)
          .filter(Boolean)
          .slice(0, 2)
          .map((w) => w[0])
          .join('')
          .toUpperCase() || monogramSource.slice(0, 2).toUpperCase()
      : undefined;
    const offset = (existing.filter((o) => o.kind === '3d-shape').length % 3) * 4;
    const nextOverlay: SlideOverlayElement = {
      id: makeSlideId('3ds'),
      kind: '3d-shape',
      x: Math.min(68, 62 - offset),
      y: Math.min(54, 24 + offset),
      w: 24,
      h: 34,
      text: quotedText || (isLogo ? '3D Logo' : resolvedShape),
      color: color ?? fallbackColor,
      opacity: 1,
      style3d: {
        shape3d: resolvedShape,
        finish: finish ?? (isLogo ? 'glossy' : 'metallic'),
        depth: 8,
        monogram,
      },
    };
    return {
      slide: { ...slide, overlays: [...existing, nextOverlay] },
      summary: isLogo
        ? `Drew a 3D ${resolvedShape === 'shield-logo' ? 'shield' : 'hex'} logo${monogram ? ` ("${monogram}")` : ''} on the slide.`
        : `Drew a 3D ${resolvedShape} shape on the slide.`,
      modified: true,
    };
  }

  // Default: Create new procedural 3D title / 3D text
  const textValue =
    quotedText ||
    (slide.title && !/^slide\s+\d+$/i.test(slide.title.trim()) && slide.title.trim() !== 'Click to add title'
      ? slide.title.trim()
      : '3D Title');
  const offset = (existing.filter((o) => o.kind === '3d-text').length % 3) * 5;
  const nextOverlay: SlideOverlayElement = {
    id: makeSlideId('3dt'),
    kind: '3d-text',
    x: 16,
    y: Math.min(68, 28 + offset),
    w: 68,
    h: 22,
    text: textValue,
    color: color ?? fallbackColor,
    fontSize: Math.max(24, Math.min(52, Math.round(440 / Math.max(6, textValue.length * 0.85)))),
    fontWeight: 'bold',
    opacity: 1,
    style3d: {
      depth: /\b(deep|thick|bold|heavy)\b/i.test(lower) ? 12 : 8,
      rotateX: 12,
      rotateY: -12,
      finish: finish ?? 'metallic',
    },
  };
  return {
    slide: { ...slide, overlays: [...existing, nextOverlay] },
    summary: `Added 3D text "${textValue}" on the slide — drag, resize, or double-click to edit.`,
    modified: true,
  };
}

/**
 * Returns true if a slide is genuinely missing the structured content required
 * by its layout (e.g. a 'diagram' slide with no nodes, 'quiz' with no question).
 */
/**
 * Estimates whether a slide's text content exceeds the visible 16:9 (960x540)
 * safe area and is at risk of clipping/hiding text so the agent can tighten
 * or split overflowing slides automatically.
 */
export function detectSlideTextOverflow(slide: SlideItem): { overflowing: boolean; reason?: string } {
  if (slide.ooxmlScene) return { overflowing: false };
  const reasons: string[] = [];

  if (slide.bullets && slide.bullets.length > 0) {
    const totalChars = slide.bullets.reduce((s, b) => s + b.length, 0);
    if (slide.bullets.length > 6 || totalChars > 460) {
      reasons.push(`${slide.bullets.length} bullets / ${totalChars} chars`);
    }
  }
  if (slide.dialogue?.turns && slide.dialogue.turns.length > 0) {
    const totalChars = slide.dialogue.turns.reduce((s, t) => s + t.text.length, 0);
    if (slide.dialogue.turns.length > 10 || totalChars > 820) {
      reasons.push(`${slide.dialogue.turns.length} dialogue turns / ${totalChars} chars`);
    }
  }
  if (slide.columns && slide.columns.length >= 2) {
    const maxPts = Math.max(...slide.columns.map((c) => c.points.length));
    const totalChars = slide.columns.reduce(
      (s, c) => s + c.points.reduce((ps, p) => ps + p.length, 0),
      0
    );
    if (maxPts > 5 || totalChars > 520) {
      reasons.push(`two-column ${maxPts} pts / ${totalChars} chars`);
    }
  }
  if (slide.table?.rows && slide.table.rows.length > 7) {
    reasons.push(`table ${slide.table.rows.length} rows`);
  }
  if (slide.comparison?.rows && slide.comparison.rows.length > 6) {
    reasons.push(`comparison ${slide.comparison.rows.length} rows`);
  }
  if (slide.timeline && slide.timeline.length > 6) {
    reasons.push(`timeline ${slide.timeline.length} phases`);
  }
  if (slide.code?.code && slide.code.code.split('\n').length > 16) {
    reasons.push(`code ${slide.code.code.split('\n').length} lines`);
  }

  return reasons.length > 0
    ? { overflowing: true, reason: reasons.join(', ') }
    : { overflowing: false };
}

const DECK_3D_SHAPES = [
  'cube',
  'sphere',
  'diamond',
  'torus',
  'pyramid',
  'hex-logo',
  'star',
  'cylinder',
  'shield-logo',
  'ring',
] as const;

/**
 * Converts a single slide or all slides cleanly into native 3D mode (`is3D: true`):
 * - Upgrades the title & content stage natively to 3D (so flat text NEVER collides underneath!)
 * - Removes any redundant colliding 3d-text overlays in the title area
 * - Places a tasteful, non-overlapping 3D geometric accent in the top-right corner
 */
export function applyNative3DModeToSlides(
  slides: SlideItem[],
  targetIndices: number[],
  mode: 'full' | 'title-only' | 'footer-only' | 'off',
  includeShapes = true
): SlideItem[] {
  const indexSet = new Set(targetIndices);
  return slides.map((s, i) => {
    if (!indexSet.has(i)) return s;
    const cleanedOverlays = (s.overlays ?? []).filter((o) => {
      if (mode === 'off') return o.kind !== '3d-text' && o.kind !== '3d-shape';
      if (o.kind === '3d-text' && o.y < 42) return false;
      return true;
    });
    if (mode === 'off') {
      return { ...s, is3D: false, title3D: false, footer3D: false, overlays: cleanedOverlays };
    }
    if (includeShapes && !cleanedOverlays.some((o) => o.kind === '3d-shape')) {
      const shape3d = DECK_3D_SHAPES[i % DECK_3D_SHAPES.length];
      cleanedOverlays.push({
        id: makeSlideId('3ds'),
        kind: '3d-shape',
        x: 84,
        y: 6,
        w: 11,
        h: 18,
        text: shape3d,
        opacity: 0.95,
        style3d: {
          shape3d,
          finish: i % 2 === 0 ? 'metallic' : 'glossy',
          depth: 8,
        },
      });
    }
    if (mode === 'title-only') {
      return { ...s, is3D: false, title3D: true, overlays: cleanedOverlays };
    }
    if (mode === 'footer-only') {
      return { ...s, footer3D: true, overlays: cleanedOverlays };
    }
    return { ...s, is3D: true, title3D: true, overlays: cleanedOverlays };
  });
}

export function isSlideEmptyOrIncomplete(slide: SlideItem): boolean {
  if (slide.ooxmlScene && slide.ooxmlScene.elements.length > 0) return false;
  if (slide.overlays && slide.overlays.length > 0) return false;
  switch (slide.layout) {
    case 'title':
      return !slide.title?.trim() || slide.title.trim() === 'Click to add title';
    case 'diagram':
      return !slide.diagram?.nodes || slide.diagram.nodes.length === 0;
    case 'metrics':
      return !slide.metrics || slide.metrics.length === 0;
    case 'two-column':
      return !slide.columns || slide.columns.length < 2 || slide.columns.every((c) => !c.points?.length);
    case 'comparison':
      return !slide.comparison?.rows || slide.comparison.rows.length === 0;
    case 'quiz':
      return !slide.quiz?.question?.trim() || !slide.quiz?.options?.length;
    case 'table':
      return !slide.table?.rows || slide.table.rows.length === 0;
    case 'dialogue':
      return !slide.dialogue?.turns || slide.dialogue.turns.length === 0;
    case 'timeline':
      return !slide.timeline || slide.timeline.length === 0;
    case 'code':
      return !slide.code?.code?.trim();
    case 'chart':
      return !slide.chart?.data || slide.chart.data.length === 0;
    case 'quote':
      return !slide.quote?.text?.trim();
    case 'visual':
      return !slide.image?.url && (!slide.bullets || slide.bullets.length === 0) && !slide.subtitle?.trim();
    case 'closing':
      return (!slide.bullets || slide.bullets.length === 0) && !slide.subtitle?.trim() && !slide.callout?.trim();
    case 'bullets':
    default:
      return (!slide.bullets || slide.bullets.length === 0) && !slide.subtitle?.trim();
  }
}

export function summarizeSlideForContext(slide: SlideItem, idx: number): string {
  const ooxmlText = slide.ooxmlScene
    ? slide.ooxmlScene.elements
        .map((el) =>
          el.kind === 'shape'
            ? (el.paragraphs ?? [])
                .map((p) => p.runs.map((r) => r.text).join(''))
                .join(' ')
            : el.kind === 'table'
              ? el.rows.map((r) => r.map((c) => c.text).join(' | ')).join('; ')
              : ''
        )
        .filter(Boolean)
        .join(' · ')
        .slice(0, 260)
    : '';
  const structuredHint =
    slide.diagram?.nodes?.length
      ? `${slide.diagram.nodes.length} nodes`
      : slide.metrics?.length
        ? `${slide.metrics.length} metrics`
        : slide.columns?.length
          ? `${slide.columns.length} cols`
          : slide.comparison?.rows?.length
            ? `${slide.comparison.rows.length} rows`
            : slide.quiz?.question
              ? `quiz: ${slide.quiz.question.slice(0, 80)}`
              : slide.table?.rows?.length
                ? `${slide.table.rows.length} table rows`
                : slide.dialogue?.turns?.length
                  ? `${slide.dialogue.turns.length} turns`
                  : slide.timeline?.length
                    ? `${slide.timeline.length} phases`
                    : slide.code?.code
                      ? `code (${slide.code.language || 'text'})`
                      : slide.chart?.data?.length
                        ? `${slide.chart.data.length} chart pts`
                        : slide.quote?.text
                          ? `"${slide.quote.text.slice(0, 80)}"`
                          : '';
  const overlaySummary = (slide.overlays ?? [])
    .map((ov) => {
      const txt = (ov.text ?? '').replace(/\r?\n/g, ' / ').trim();
      if (txt) return `[${ov.kind}] "${txt.slice(0, 70)}"`;
      return `[${ov.kind}]`;
    })
    .slice(0, 8)
    .join(', ');
  const emptyTag = isSlideEmptyOrIncomplete(slide) ? ' [EMPTY]' : '';
  const overflow = detectSlideTextOverflow(slide);
  const overflowTag = overflow.overflowing ? ` [TEXT OVERFLOW: ${overflow.reason}]` : '';
  const body =
    ooxmlText ||
    structuredHint ||
    slide.bullets?.slice(0, 4).join(' • ') ||
    slide.subtitle ||
    '';
  const titleOneLine = (slide.title || 'Untitled').replace(/\r?\n/g, ' / ');
  return `${idx + 1}. [${slide.layout}${slide.ooxmlScene ? '/imported' : ''}${slide.is3D ? '/3D' : ''}${emptyTag}${overflowTag}] ${titleOneLine}${body ? ` — ${body.slice(0, 220)}` : ''}${overlaySummary ? ` | Labels/Overlays: ${overlaySummary}` : ''}`;
}

export function isPureQuestion(instruction: string): boolean {
  const clean = instruction.trim();
  const asksQuestion =
    /^(what|why|how|who|when|where|can you explain|explain|review|critique|analyze|summarize|give me feedback|tell me|suggest|rate|check|which|list)\b/i.test(
      clean
    ) || clean.endsWith('?');
  const asksEdit =
    /\b(edit|change|update|rewrite|add|insert|bring|place|put|import|create|make|build|generate|delete|remove|split|merge|translate|convert|turn|switch|replace|fix|tighten|shorten|expand|redesign|restyle|apply|set)\b/i.test(
      clean
    );
  return asksQuestion && !asksEdit;
}

/**
 * Matches a user instruction against saved 3D Studio assets in the vault by
 * filename, scene name, or 3D text content, falling back to the newest asset.
 */
export function matchVault3DAsset(
  instruction: string,
  assets3d: VaultVisualAsset[]
): VaultVisualAsset | null {
  if (assets3d.length === 0) return null;
  const tokens = instruction
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(
      (t) =>
        t.length >= 2 &&
        ![
          'add',
          'insert',
          'bring',
          'place',
          'put',
          'import',
          'my',
          'the',
          'from',
          'our',
          '3d',
          'model',
          'models',
          'editor',
          'studio',
          'scene',
          'slide',
          'here',
          'this',
          'onto',
          'into',
          'with',
          'and',
          'for',
        ].includes(t)
    );

  if (tokens.length === 0) return assets3d[0];

  let best: VaultVisualAsset | null = null;
  let bestScore = 0;
  for (const asset of assets3d) {
    const haystack = `${asset.name} ${asset.relativePath} ${asset.objectsSummary ?? ''}`.toLowerCase();
    let score = 0;
    for (const tok of tokens) {
      if (haystack.includes(tok)) score += tok.length >= 4 ? 3 : 1;
    }
    if (score > bestScore) {
      bestScore = score;
      best = asset;
    }
  }
  return best ?? assets3d[0];
}

export function create3DModelOverlay(
  asset: VaultVisualAsset,
  existingOverlays: SlideOverlayElement[] = []
): SlideOverlayElement {
  const offset = (existingOverlays.filter((o) => o.kind === '3d-model').length % 3) * 4;
  return {
    id: makeSlideId('3d'),
    kind: '3d-model',
    x: Math.min(60, 56 - offset),
    y: Math.min(48, 22 + offset),
    w: 36,
    h: 46,
    text: asset.name,
    imageUrl: asset.thumbnail,
    vaultPath: asset.relativePath,
    opacity: 1,
  };
}

/**
 * Incrementally extracts complete JSON objects inside `"slides": [ ... ]`
 * as the LLM streams so newly written slides can render immediately on screen.
 */
export function extractCompletedArrayObjects(
  jsonTail: string,
  key = '"slides"'
): Record<string, unknown>[] {
  const keyPos = jsonTail.indexOf(key);
  if (keyPos === -1) return [];
  const arrStart = jsonTail.indexOf('[', keyPos);
  if (arrStart === -1) return [];

  const found: Record<string, unknown>[] = [];
  let depth = 0;
  let inStr = false;
  let esc = false;
  let objStart = -1;

  for (let i = arrStart + 1; i < jsonTail.length; i++) {
    const ch = jsonTail[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') {
      inStr = true;
      continue;
    }
    if (ch === '{') {
      if (depth === 0) objStart = i;
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0 && objStart !== -1) {
        const rawObj = jsonTail.slice(objStart, i + 1);
        try {
          const parsed = JSON.parse(rawObj);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            found.push(parsed as Record<string, unknown>);
          }
        } catch {
          // Wait until valid
        }
        objStart = -1;
      }
    } else if (ch === ']' && depth === 0) {
      break;
    }
  }
  return found;
}

export function buildInlineSystemPrompt(
  mode: 'qa' | 'single' | 'add' | 'range' | 'all',
  countHint?: number,
  assets3d?: VaultVisualAsset[]
): string {
  const studio3dHint =
    assets3d && assets3d.length > 0
      ? `\nAvailable 3D Studio Models in user's local vault (you may attach one to a slide by setting "vault3dAssetId": "<id>"):\n${assets3d
          .slice(0, 12)
          .map((a) => `- id="${a.id}" | name="${a.name}"${a.objectsSummary ? ` (${a.objectsSummary})` : ''}`)
          .join('\n')}`
      : '';

  if (mode === 'qa') {
    return `You are Lumina's Senior Presentation Director & Coach embedded directly inside Slides Studio.
Answer the user's question about their presentation clearly, concisely, and specifically — referencing real slide numbers and content.
Use clean plain prose or short bullet points. Do NOT output JSON.${studio3dHint}`;
  }

  const slideObjectSchema = `{
  "id": "keep existing id when updating",
  "layout": "title|bullets|visual|chart|two-column|metrics|timeline|comparison|quote|quiz|dialogue|code|diagram|table|closing",
  "is3D": false,
  "title3D": false,
  "footer3D": false,
  "kicker": "optional short tag",
  "title": "Crisp, natural headline (max 8 words)",
  "subtitle": "optional 1-line subtitle",
  "bullets": ["3-4 concise points <= 14 words each"],
  "callout": "optional key takeaway",
  "imagePrompt": "ONLY when user asks to add/change an image",
  "imagePosition": "right|left|background|top",
  "vault3dAssetId": "ONLY when user explicitly asks to import a saved scene from 3D Studio vault",
  "overlays3d": [{ "kind": "3d-text|3d-shape", "text": "Text or logo label", "color": "#2563EB", "x": 16, "y": 28, "w": 68, "h": 22, "style3d": { "shape3d": "cube|sphere|cylinder|pyramid|torus|diamond|star|hex-logo|shield-logo|ring", "depth": 8, "finish": "metallic|matte|glossy|neon|glass", "monogram": "AB" } }],
  "chart": { "type": "bar|horizontal-bar|line|donut", "title": "...", "unit": "...", "data": [{ "label": "...", "value": 42 }] },
  "metrics": [{ "value": "...", "label": "...", "detail": "..." }],
  "columns": [{ "heading": "...", "points": ["..."] }],
  "timeline": [{ "phase": "...", "title": "...", "detail": "..." }],
  "comparison": { "leftHeader": "...", "rightHeader": "...", "rows": [{ "label": "...", "left": "...", "right": "..." }] },
  "quote": { "text": "...", "author": "...", "role": "..." },
  "quiz": { "question": "...", "options": ["..."], "correctIndex": 0, "explanation": "..." },
  "dialogue": { "speakerA": "...", "speakerB": "...", "context": "...", "turns": [{ "speaker": "A", "text": "..." }] },
  "code": { "language": "...", "code": "...", "caption": "..." },
  "diagram": { "kind": "flow|cycle|hierarchy", "title": "...", "nodes": [{ "id": "n1", "label": "...", "detail": "..." }] },
  "canvasDiagram": { "title": "Diagram Title", "mermaid": "flowchart LR\n  A([Start]) --> B[Process]\n  B --> C{Check}\n  C -->|Pass| D[Output]", "placement": "main|right|overlay", "theme": "academic-ieee|blueprint|dark-neon|minimal-mono|warm-sketch" },
  "table": { "headers": ["..."], "rows": [["..."]] },
  "notes": "1-2 sentence speaker note"
}`;

  const schemaDesc =
    mode === 'single'
      ? `{
  "summary": "Short 5-10 word summary",
  "slide": ${slideObjectSchema}
}`
      : mode === 'add'
        ? `{
  "summary": "Short 5-10 word summary",
  "slides": [ /* EXACTLY ${countHint ?? 1} brand-new slide objects using the Slide Object Schema below */ ]
}`
        : mode === 'range'
          ? `{
  "summary": "Short 5-10 word summary",
  "slides": [ /* updated slide objects for the requested range only, using the Slide Object Schema below */ ]
}`
          : `{
  "summary": "Short 5-12 word summary",
  "updates": [
    { "slideNumber": 1, "slide": /* ONLY include slides you are filling or modifying — DO NOT repeat unchanged slides! */ }
  ]
}
(If you are replacing or reordering the entire deck structure, you may instead return "deck": { "title": "...", "slides": [...] }, but for filling empty slides or updating specific slides, ALWAYS prefer "updates" so nothing is truncated or deleted!)`;

  const schemaRef = mode === 'single' ? '' : `\n\nEXACT SLIDE OBJECT SCHEMA (use these EXACT field names — NEVER invent keys like "questions", "phases", "lines", or "items"):\n${slideObjectSchema}`;

  return `You are Lumina's Smart Inline Presentation Agent — fast, sharp, visually disciplined, and domain-accurate.
OUTPUT FORMAT (STRICT JSON):
Return ONLY one valid JSON object matching this exact schema (no markdown code fences, no text before or after the JSON object):
${schemaDesc}${schemaRef}
Put a crisp 5-12 word natural "summary" first so it streams immediately.
THINKING SPEED: Keep internal reasoning ultra-brief (at most 2-3 short sentences) and start writing the JSON right away.
RULES:
1. Treat every NEW user request as the top priority — do NOT repeat or get stuck on earlier requests if the user switched topic or asked for something different. Stay 100% faithful to the user's current instruction and the deck's language.
2. GRANULAR 3D CONTROL: Follow the user's exact 3D instruction with common sense:
   - If user wants ONLY the title in 3D (normal body text), set "title3D": true and "is3D": false.
   - If user wants the footer in 3D, set "footer3D": true.
   - If user wants the whole slide in 3D, set "is3D": true.
   - If user wants 3D shapes/logos, add compact non-overlapping corner "overlays3d" 3d-shape items (x: 84, y: 6, w: 11, h: 18). NEVER stack a 3d-text overlay on top of existing text.
3. LUMINA CANVAS DIAGRAMS (FULL PERMISSION):
   - You have FULL permission to draw rich, editable Lumina Canvas diagrams directly onto any slide by emitting "canvasDiagram": { "title": "...", "mermaid": "flowchart LR\n  ...", "placement": "main|right|overlay" }.
   - Use "canvasDiagram" whenever the user asks for a diagram, flowchart, architecture, pipeline, mind map, or canvas visual — or whenever a visual diagram makes the slide dramatically clearer. Keep Mermaid syntax crisp (4-7 concise nodes).
   - Every emitted "canvasDiagram" is compiled automatically into a real editable ".lumina.json" Canvas scene and rendered crisply on the slide!
4. OVERFLOW / HIDDEN TEXT AWARENESS: If any slide is marked [TEXT OVERFLOW], tighten its bullets/turns/cells (or split across slides) so zero text is hidden off-canvas.
5. STRICT DESIGN & ALIGNMENT DISCIPLINE:
   - Headlines ("title"): crisp 1-line phrase (max 8 words) with zero filler prefixes ("Slide 3:", "Overview of...").
   - Bullets: 3-4 bullets per slide, each <= 14 words, parallel phrasing (never walls of prose).
   - Multi-item cards ("columns", "metrics", "timeline", "comparison", "diagram", "table"): keep counts and item lengths evenly balanced across columns/cards (2 equal columns of 3-4 points, 3-4 KPIs, 3-5 timeline phases, 3-5 diagram nodes, max 5 table cols with <= 6 words per cell) so every element aligns cleanly on the 16:9 canvas and exports cleanly to PowerPoint.
   - Vary layouts across adjacent slides (choose dialogue, quiz, comparison, chart, metrics, timeline, diagram, table, visual, or code whenever fitting).
6. SOURCE DATA GROUNDING: When VERIFIED SOURCE / WEBSITE DATA is included in the prompt, base your facts, numbers, KPIs, tables, and charts 100% on that extracted data — never invent fake stats.
7. For RTL languages (Arabic, Persian, Hebrew, Urdu), set "direction": "rtl" and write naturally in that language.
8. Be concise and fast — populate ONLY the fields needed for each slide's layout, and preserve existing slides' content unless asked to change them.${studio3dHint}`;
}
