/**
 * Lumina Slide Code Compiler (Zero-Eval PptxGenJS-Style DSL -> Editable OOXML + Overlays)
 *
 * Compiles clean, readable PptxGenJS-style layout code (`13.333 × 7.5 in` 16:9 canvas)
 * safely into native Lumina Slides `OoxmlSlideScene` elements AND editable
 * `SlideOverlayElement` layers (including native Mermaid v12 diagrams).
 *
 * Supported calls (all coordinates in inches, or percent if `> 13.34` on x/w):
 *   slide.background = "#0F172A";
 *   slide.addText("Headline", { x: 0.8, y: 0.6, w: 11.7, h: 1.0, fontSize: 34, bold: true, color: "#FFFFFF", align: "left" });
 *   slide.addShape("roundRect", { x: 0.8, y: 2.0, w: 3.7, h: 4.5, fill: "#1E293B", line: "#334155", radius: 12 });
 *   slide.addCard({ x: 0.8, y: 2.0, w: 3.7, h: 4.5, title: "Title", body: "Details...", accent: "#3B82F6", fill: "#1E293B" });
 *   slide.addBadge("TAG", { x: 0.8, y: 0.35, w: 1.6, h: 0.4, fill: "#2563EB", color: "#FFFFFF" });
 *   slide.addLine({ x: 0.8, y: 1.65, w: 2.2, h: 0.05, color: "#2563EB" });
 *   slide.addMermaid("flowchart TD\n  ...", { x: 0.8, y: 2.0, w: 11.7, h: 4.8, title: "Architecture" });
 *
 * Security: Strictly parses tokens & JSON-like option objects — NEVER uses `eval()` or `new Function()`.
 * Module guideline: Keep this file focused and strictly under 700 lines of code.
 */

import type { OoxmlElement, OoxmlShapeElement, OoxmlSlideScene } from '../ooxmlTypes';
import {
  makeSlideId,
  type SlideItem,
  type SlideOverlayElement,
  type SlideTemplateSpec,
} from '../slideTypes';

const SLIDE_W_IN = 13.333;
const SLIDE_H_IN = 7.5;
const SLIDE_W_EMU = 12192000;
const SLIDE_H_EMU = 6858000;

export interface CompiledSlideCode {
  ooxmlScene: OoxmlSlideScene;
  overlays: SlideOverlayElement[];
  elementCount: number;
}

function toPctX(val: unknown, fallback = 0): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(100, Math.round((n / SLIDE_W_IN) * 1000) / 10));
}

function toPctY(val: unknown, fallback = 0): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(100, Math.round((n / SLIDE_H_IN) * 1000) / 10));
}

function normalizeHex(raw: unknown, fallback?: string): string | undefined {
  if (typeof raw !== 'string') return fallback;
  const clean = raw.trim();
  if (!clean) return fallback;
  if (clean.toLowerCase() === 'transparent' || clean.toLowerCase() === 'none') return undefined;
  const hex = clean.startsWith('#') ? clean : /^[0-9a-fA-F]{6}$/.test(clean) ? `#${clean}` : clean;
  return /^#[0-9a-fA-F]{3,8}$/.test(hex) ? hex : fallback;
}

/**
 * Safely parses a JS/JSON-like object literal `{ x: 1, title: "Hi", bold: true }`
 * without `eval()`. Handles single quotes, unquoted keys, trailing commas, and `\n` escapes.
 */
function parseLooseObject(src: string): Record<string, unknown> | null {
  const trimmed = src.trim();
  if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) return null;

  // Try strict JSON first
  try {
    const parsed = JSON.parse(trimmed);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    // Normalize JS object syntax -> strict JSON
    try {
      let json = '';
      let inStr: '"' | "'" | null = null;
      let esc = false;
      for (let i = 0; i < trimmed.length; i++) {
        const ch = trimmed[i];
        if (inStr) {
          if (esc) {
            json += ch;
            esc = false;
          } else if (ch === '\\') {
            json += ch;
            esc = true;
          } else if (ch === inStr) {
            json += '"';
            inStr = null;
          } else if (ch === '"' && inStr === "'") {
            json += '\\"';
          } else if (ch === '\n') {
            json += '\\n';
          } else if (ch === '\r') {
            json += '\\r';
          } else {
            json += ch;
          }
        } else {
          if (ch === "'" || ch === '"') {
            inStr = ch;
            json += '"';
          } else {
            json += ch;
          }
        }
      }
      // Quote bare identifier keys: `{ x: 1, fill_color: "red" }` -> `{ "x": 1, "fill_color": "red" }`
      json = json
        .replace(/([{,]\s*)([A-Za-z_][A-Za-z0-9_]*)\s*:/g, '$1"$2":')
        .replace(/,\s*([}\]])/g, '$1');
      const parsed = JSON.parse(json);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : null;
    } catch {
      return null;
    }
  }
}

/** Splits a method call's argument list cleanly while respecting quotes, nested braces, and parens. */
function splitCallArgs(argText: string): string[] {
  const args: string[] = [];
  let cur = '';
  let depthBrace = 0;
  let depthBracket = 0;
  let depthParen = 0;
  let inStr: '"' | "'" | '`' | null = null;
  let esc = false;

  for (let i = 0; i < argText.length; i++) {
    const ch = argText[i];
    if (inStr) {
      cur += ch;
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === inStr) inStr = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      inStr = ch;
      cur += ch;
      continue;
    }
    if (ch === '{') depthBrace++;
    else if (ch === '}') depthBrace = Math.max(0, depthBrace - 1);
    else if (ch === '[') depthBracket++;
    else if (ch === ']') depthBracket = Math.max(0, depthBracket - 1);
    else if (ch === '(') depthParen++;
    else if (ch === ')') depthParen = Math.max(0, depthParen - 1);
    else if (ch === ',' && depthBrace === 0 && depthBracket === 0 && depthParen === 0) {
      if (cur.trim()) args.push(cur.trim());
      cur = '';
      continue;
    }
    cur += ch;
  }
  if (cur.trim()) args.push(cur.trim());
  return args;
}

function unquoteString(raw: string): string {
  const t = raw.trim();
  if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'")) || (t.startsWith('`') && t.endsWith('`'))) {
    return t
      .slice(1, -1)
      .replace(/\\n/g, '\n')
      .replace(/\\r/g, '\r')
      .replace(/\\t/g, '\t')
      .replace(/\\"/g, '"')
      .replace(/\\'/g, "'");
  }
  return t;
}

/**
 * Safely compiles PptxGenJS-style declarative slide code into an editable
 * `OoxmlSlideScene` + optional `SlideOverlayElement[]` (e.g. native Mermaid diagrams).
 */
export function compileSlideCodeToScene(
  rawCode: string,
  tpl: SlideTemplateSpec
): CompiledSlideCode | null {
  const code = rawCode
    .replace(/^```(?:js|javascript|ts|typescript|slidecode)?\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  if (!code) return null;

  let backgroundColor: string | undefined = tpl.bg;
  const bgMatch = code.match(/slide\.background\s*=\s*(?:["'`]([^"'`]+)["'`]|\{\s*(?:color|fill)\s*:\s*["']([^"']+)["']\s*\})/i);
  if (bgMatch) {
    backgroundColor = normalizeHex(bgMatch[1] || bgMatch[2], tpl.bg);
  }

  const elements: OoxmlElement[] = [];
  const overlays: SlideOverlayElement[] = [];

  // Extract balanced `slide.addXxx(...)` invocations safely
  const callStartRe = /slide\.(addText|addShape|addCard|addBadge|addLine|addMermaid|addImage)\s*\(/g;
  let match: RegExpExecArray | null;
  while ((match = callStartRe.exec(code)) !== null) {
    const fnName = match[1];
    const openIdx = match.index + match[0].length;
    let depth = 1;
    let inStr: '"' | "'" | '`' | null = null;
    let esc = false;
    let endIdx = -1;

    for (let i = openIdx; i < code.length; i++) {
      const ch = code[i];
      if (inStr) {
        if (esc) esc = false;
        else if (ch === '\\') esc = true;
        else if (ch === inStr) inStr = null;
        continue;
      }
      if (ch === '"' || ch === "'" || ch === '`') {
        inStr = ch;
        continue;
      }
      if (ch === '(') depth++;
      else if (ch === ')') {
        depth--;
        if (depth === 0) {
          endIdx = i;
          break;
        }
      }
    }
    if (endIdx === -1) continue;

    const args = splitCallArgs(code.slice(openIdx, endIdx));

    if (fnName === 'addText' && args.length >= 2) {
      const text = unquoteString(args[0]);
      const opts = parseLooseObject(args[1]) ?? {};
      const alignRaw = String(opts.align ?? 'left').toLowerCase();
      const align =
        alignRaw === 'center' || alignRaw === 'right' || alignRaw === 'justify' ? alignRaw : 'left';
      const valignRaw = String(opts.valign ?? 'top').toLowerCase();
      const valign = valignRaw === 'middle' || valignRaw === 'bottom' ? valignRaw : 'top';
      elements.push({
        kind: 'shape',
        geom: 'rect',
        x: toPctX(opts.x, 6),
        y: toPctY(opts.y, 10),
        w: toPctX(opts.w, 88),
        h: toPctY(opts.h, 14),
        fill: normalizeHex(opts.fill),
        borderColor: normalizeHex(opts.line ?? opts.borderColor),
        borderWidthPx: opts.line || opts.borderColor ? Number(opts.lineWidth ?? 1) : 0,
        valign,
        paragraphs: text.split('\n').map((line) => ({
          align,
          runs: [
            {
              text: line,
              fontSizePt: Number.isFinite(Number(opts.fontSize)) ? Number(opts.fontSize) : 18,
              bold: Boolean(opts.bold),
              italic: Boolean(opts.italic),
              color: normalizeHex(opts.color, tpl.titleColor),
              fontFamily: typeof opts.fontFace === 'string' ? opts.fontFace : undefined,
            },
          ],
        })),
      });
    } else if (fnName === 'addShape' && args.length >= 2) {
      const shapeRaw = unquoteString(args[0]).toLowerCase();
      const opts = parseLooseObject(args[1]) ?? {};
      const geom: OoxmlShapeElement['geom'] =
        shapeRaw.includes('ellipse') || shapeRaw.includes('oval') || shapeRaw.includes('circle')
          ? 'ellipse'
          : shapeRaw.includes('line')
            ? 'line'
            : shapeRaw.includes('round')
              ? 'roundRect'
              : 'rect';
      const fillObj =
        opts.fill && typeof opts.fill === 'object' ? (opts.fill as Record<string, unknown>) : null;
      const lineObj =
        opts.line && typeof opts.line === 'object' ? (opts.line as Record<string, unknown>) : null;
      const textVal = typeof opts.text === 'string' ? opts.text : undefined;
      elements.push({
        kind: 'shape',
        geom,
        x: toPctX(opts.x, 10),
        y: toPctY(opts.y, 20),
        w: toPctX(opts.w, 25),
        h: toPctY(opts.h, 25),
        fill: normalizeHex(fillObj?.color ?? opts.fill, tpl.surface),
        borderColor: normalizeHex(lineObj?.color ?? opts.line ?? opts.borderColor),
        borderWidthPx: lineObj?.width ? Number(lineObj.width) : opts.line || opts.borderColor ? 1.5 : 0,
        borderRadiusPct: geom === 'roundRect' ? Number(opts.radius ?? 8) : undefined,
        valign: 'middle',
        paragraphs: textVal
          ? [
              {
                align: 'center',
                runs: [
                  {
                    text: textVal,
                    fontSizePt: Number(opts.fontSize ?? 14),
                    bold: Boolean(opts.bold),
                    color: normalizeHex(opts.color, tpl.titleColor),
                  },
                ],
              },
            ]
          : undefined,
      });
    } else if (fnName === 'addCard' && args.length >= 1) {
      const opts = parseLooseObject(args[0]) ?? {};
      const cx = toPctX(opts.x, 6);
      const cy = toPctY(opts.y, 26);
      const cw = toPctX(opts.w, 28);
      const ch = toPctY(opts.h, 58);
      const accent = normalizeHex(opts.accent, tpl.accent) ?? tpl.accent;
      elements.push({
        kind: 'shape',
        geom: 'roundRect',
        x: cx,
        y: cy,
        w: cw,
        h: ch,
        fill: normalizeHex(opts.fill, tpl.surface),
        borderColor: normalizeHex(opts.borderColor, tpl.surfaceBorder),
        borderWidthPx: 1,
        borderRadiusPct: 6,
        shadowCss: tpl.isDark
          ? '0 10px 28px rgba(0,0,0,0.35)'
          : '0 8px 24px rgba(15,23,42,0.08)',
        padLeftPt: 14,
        padRightPt: 14,
        padTopPt: 14,
        padBottomPt: 12,
        paragraphs: [
          ...(typeof opts.title === 'string' && opts.title.trim()
            ? [
                {
                  align: 'left' as const,
                  spaceAfterPt: 6,
                  runs: [
                    {
                      text: opts.title.trim(),
                      fontSizePt: Number(opts.titleSize ?? 16),
                      bold: true,
                      color: normalizeHex(opts.titleColor, tpl.titleColor),
                    },
                  ],
                },
              ]
            : []),
          ...(typeof opts.body === 'string' && opts.body.trim()
            ? opts.body.split('\n').map((line) => ({
                align: 'left' as const,
                spaceAfterPt: 4,
                runs: [
                  {
                    text: line.trim(),
                    fontSizePt: Number(opts.bodySize ?? 12.5),
                    color: normalizeHex(opts.bodyColor, tpl.textColor),
                  },
                ],
              }))
            : []),
        ],
      });
      // Subtle top accent bar inside card
      elements.push({
        kind: 'shape',
        geom: 'rect',
        x: cx,
        y: cy,
        w: cw,
        h: 0.7,
        fill: accent,
      });
    } else if (fnName === 'addBadge' && args.length >= 2) {
      const label = unquoteString(args[0]);
      const opts = parseLooseObject(args[1]) ?? {};
      overlays.push({
        id: makeSlideId('bdg'),
        kind: 'badge',
        x: toPctX(opts.x, 6),
        y: toPctY(opts.y, 6),
        w: toPctX(opts.w, 14),
        h: toPctY(opts.h, 5.5),
        text: label,
        bgColor: normalizeHex(opts.fill, tpl.accent),
        color: normalizeHex(opts.color, tpl.accentText),
        fontSize: Number(opts.fontSize ?? 11),
        fontWeight: 'bold',
      });
    } else if (fnName === 'addLine' && args.length >= 1) {
      const opts = parseLooseObject(args[0]) ?? {};
      elements.push({
        kind: 'shape',
        geom: 'rect',
        x: toPctX(opts.x, 6),
        y: toPctY(opts.y, 20),
        w: toPctX(opts.w, 20),
        h: Math.max(0.35, toPctY(opts.h, 0.4)),
        fill: normalizeHex(opts.color, tpl.accent),
      });
    } else if (fnName === 'addMermaid' && args.length >= 1) {
      const mermaidCode = unquoteString(args[0]);
      const opts = (args[1] ? parseLooseObject(args[1]) : null) ?? {};
      if (mermaidCode.trim()) {
        overlays.push({
          id: makeSlideId('mmd'),
          kind: 'image',
          x: toPctX(opts.x, 6),
          y: toPctY(opts.y, 22),
          w: toPctX(opts.w, 88),
          h: toPctY(opts.h, 68),
          text: typeof opts.title === 'string' ? opts.title : 'Diagram',
          mermaid: mermaidCode.trim(),
          opacity: 1,
        });
      }
    }
  }

  const totalCount = elements.length + overlays.length;
  if (totalCount === 0) return null;

  return {
    ooxmlScene: {
      widthEmu: SLIDE_W_EMU,
      heightEmu: SLIDE_H_EMU,
      backgroundColor,
      elements,
    },
    overlays,
    elementCount: totalCount,
  };
}

/**
 * Decompiles an existing SlideItem into readable PptxGenJS-style layout code
 * so users or agents can inspect, refine, and recompile spatial layouts directly.
 */
export function decompileSlideToCode(slide: SlideItem, tpl: SlideTemplateSpec): string {
  const lines: string[] = [`slide.background = ${JSON.stringify(tpl.bg)};`];
  if (slide.kicker) {
    lines.push(
      `slide.addBadge(${JSON.stringify(slide.kicker)}, { x: 0.7, y: 0.45, w: 2.0, h: 0.38, fill: ${JSON.stringify(tpl.accent)}, color: ${JSON.stringify(tpl.accentText)} });`
    );
  }
  if (slide.title) {
    lines.push(
      `slide.addText(${JSON.stringify(slide.title)}, { x: 0.7, y: 0.95, w: 11.9, h: 0.85, fontSize: 30, bold: true, color: ${JSON.stringify(tpl.titleColor)} });`
    );
  }
  if (slide.subtitle) {
    lines.push(
      `slide.addText(${JSON.stringify(slide.subtitle)}, { x: 0.7, y: 1.75, w: 11.5, h: 0.55, fontSize: 15, color: ${JSON.stringify(tpl.mutedColor)} });`
    );
  }
  if (slide.bullets?.length) {
    lines.push(
      `slide.addCard({ x: 0.7, y: 2.5, w: 11.9, h: 4.1, title: "Key Points", body: ${JSON.stringify(slide.bullets.join('\n'))}, fill: ${JSON.stringify(tpl.surface)}, accent: ${JSON.stringify(tpl.accent)} });`
    );
  }
  for (const ov of slide.overlays ?? []) {
    if (ov.mermaid) {
      const ix = Math.round(((ov.x / 100) * SLIDE_W_IN) * 100) / 100;
      const iy = Math.round(((ov.y / 100) * SLIDE_H_IN) * 100) / 100;
      const iw = Math.round(((ov.w / 100) * SLIDE_W_IN) * 100) / 100;
      const ih = Math.round(((ov.h / 100) * SLIDE_H_IN) * 100) / 100;
      lines.push(
        `slide.addMermaid(${JSON.stringify(ov.mermaid)}, { x: ${ix}, y: ${iy}, w: ${iw}, h: ${ih}, title: ${JSON.stringify(ov.text || 'Diagram')} });`
      );
    }
  }
  return lines.join('\n');
}
