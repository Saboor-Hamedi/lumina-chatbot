/**
 * OOXML Exact-Position Scene Parser
 * Converts raw PowerPoint slide XML + layout/master XML + theme XML + slide .rels
 * + media buffers into faithful OoxmlSlideScene objects preserving exact
 * coordinates, nested group transforms (<p:grpSp>), connector lines (<p:cxnSp>),
 * OOXML tint/shade/lumMod/lumOff color modifiers, linear gradients, alpha
 * transparency, shadows, rounded corners, bullets, line spacing, font styling,
 * tables, and embedded images/SVGs/videos.
 *
 * Module guideline: Keep this file focused and strictly under 700 lines of code.
 */

import type {
  OoxmlElement,
  OoxmlParagraph,
  OoxmlSlideScene,
  OoxmlTextRun,
} from '../lumina-slides/ooxmlTypes.ts';

interface GroupTransform {
  // Maps child EMU coordinates into slide EMU coordinates:
  // slideX = offX + (childX - chOffX) * scaleX
  offX: number;
  offY: number;
  chOffX: number;
  chOffY: number;
  scaleX: number;
  scaleY: number;
}

const IDENTITY_TRANSFORM: GroupTransform = {
  offX: 0,
  offY: 0,
  chOffX: 0,
  chOffY: 0,
  scaleX: 1,
  scaleY: 1,
};

function decodeXml(raw: string): string {
  return raw
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16) || 32))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10) || 32));
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h / 6, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  if (s === 0) {
    const v = clampByte(l * 255);
    return [v, v, v];
  }
  const hue2rgb = (p: number, q: number, tRaw: number) => {
    let t = tRaw;
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [
    clampByte(hue2rgb(p, q, h + 1 / 3) * 255),
    clampByte(hue2rgb(p, q, h) * 255),
    clampByte(hue2rgb(p, q, h - 1 / 3) * 255),
  ];
}

function applyOoxmlColorTransforms(hex: string, xml: string): string {
  const clean = hex.replace('#', '');
  let r = parseInt(clean.slice(0, 2), 16);
  let g = parseInt(clean.slice(2, 4), 16);
  let b = parseInt(clean.slice(4, 6), 16);
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) return hex;

  const tintRaw = xml.match(/<a:tint\b[^>]*\bval="(\d+)"/i)?.[1];
  if (tintRaw) {
    const t = Math.max(0, Math.min(1, Number(tintRaw) / 100000));
    r = clampByte(r * t + 255 * (1 - t));
    g = clampByte(g * t + 255 * (1 - t));
    b = clampByte(b * t + 255 * (1 - t));
  }

  const shadeRaw = xml.match(/<a:shade\b[^>]*\bval="(\d+)"/i)?.[1];
  if (shadeRaw) {
    const s = Math.max(0, Math.min(1, Number(shadeRaw) / 100000));
    r = clampByte(r * s);
    g = clampByte(g * s);
    b = clampByte(b * s);
  }

  const lumModRaw = xml.match(/<a:lumMod\b[^>]*\bval="(\d+)"/i)?.[1];
  const lumOffRaw = xml.match(/<a:lumOff\b[^>]*\bval="(-?\d+)"/i)?.[1];
  if (lumModRaw || lumOffRaw) {
    const [h, s, l] = rgbToHsl(r, g, b);
    const mod = lumModRaw ? Number(lumModRaw) / 100000 : 1;
    const off = lumOffRaw ? Number(lumOffRaw) / 100000 : 0;
    const nextL = Math.max(0, Math.min(1, l * mod + off));
    [r, g, b] = hslToRgb(h, s, nextL);
  }

  return `#${[r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('').toUpperCase()}`;
}

function hexToRgba(hex: string, alpha = 1): string {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) return hex;
  if (alpha >= 0.995) return `#${clean.toUpperCase()}`;
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;
}

export function parseSlideSizeEmu(presentationXml?: string): { widthEmu: number; heightEmu: number } {
  const m = presentationXml?.match(/<p:sldSz\b[^>]*\bcx="(\d+)"[^>]*\bcy="(\d+)"/i);
  if (m) {
    const cx = Number(m[1]);
    const cy = Number(m[2]);
    if (cx > 0 && cy > 0) return { widthEmu: cx, heightEmu: cy };
  }
  return { widthEmu: 12_192_000, heightEmu: 6_858_000 };
}

export function parseThemeFonts(themeXml?: string): { major?: string; minor?: string } {
  if (!themeXml) return {};
  const majorBlock = themeXml.match(/<a:majorFont\b[^>]*>([\s\S]*?)<\/a:majorFont>/i)?.[1];
  const minorBlock = themeXml.match(/<a:minorFont\b[^>]*>([\s\S]*?)<\/a:minorFont>/i)?.[1];
  const major = majorBlock?.match(/<a:latin\b[^>]*\btypeface="([^"]+)"/i)?.[1];
  const minor = minorBlock?.match(/<a:latin\b[^>]*\btypeface="([^"]+)"/i)?.[1];
  return {
    ...(major ? { major } : {}),
    ...(minor ? { minor } : {}),
  };
}

export function parseThemeColors(themeXml?: string): Record<string, string> {
  const colors: Record<string, string> = {
    dk1: '#111827',
    lt1: '#FFFFFF',
    dk2: '#1F2937',
    lt2: '#F3F4F6',
    accent1: '#2563EB',
    accent2: '#0EA5E9',
    accent3: '#10B981',
    accent4: '#F59E0B',
    accent5: '#8B5CF6',
    accent6: '#EC4899',
    hlink: '#2563EB',
    folHlink: '#6B7280',
  };
  if (!themeXml) return colors;
  const schemeMatch = themeXml.match(/<a:clrScheme\b[^>]*>([\s\S]*?)<\/a:clrScheme>/i);
  if (!schemeMatch) return colors;
  for (const key of Object.keys(colors)) {
    const re = new RegExp(`<a:${key}\\b[^>]*>([\\s\\S]*?)<\\/a:${key}>`, 'i');
    const block = schemeMatch[1].match(re)?.[1];
    if (!block) continue;
    const srgb = block.match(/<a:srgbClr\b[^>]*\bval="([0-9A-Fa-f]{6})"/i)?.[1];
    const sys = block.match(/<a:sysClr\b[^>]*\blastClr="([0-9A-Fa-f]{6})"/i)?.[1];
    if (srgb) colors[key] = `#${srgb.toUpperCase()}`;
    else if (sys) colors[key] = `#${sys.toUpperCase()}`;
  }
  colors.tx1 = colors.dk1;
  colors.bg1 = colors.lt1;
  colors.tx2 = colors.dk2;
  colors.bg2 = colors.lt2;
  return colors;
}

const PRESET_COLOR_HEX: Record<string, string> = {
  black: '#000000',
  white: '#FFFFFF',
  red: '#DC2626',
  blue: '#2563EB',
  green: '#16A34A',
  gray: '#6B7280',
  grey: '#6B7280',
  silver: '#D1D5DB',
  navy: '#1E3A8A',
  teal: '#0D9488',
  orange: '#EA580C',
  yellow: '#EAB308',
  purple: '#7C3AED',
};

function resolveColor(xml: string, theme: Record<string, string>): string | undefined {
  if (/<a:noFill\s*\/>/i.test(xml)) return undefined;
  const alphaRaw = xml.match(/<a:alpha\b[^>]*\bval="(\d+)"/i)?.[1];
  const alpha = alphaRaw ? Number(alphaRaw) / 100000 : 1;

  let baseHex: string | undefined;
  const srgb = xml.match(/<a:srgbClr\b[^>]*\bval="([0-9A-Fa-f]{6})"/i)?.[1];
  if (srgb) {
    baseHex = `#${srgb.toUpperCase()}`;
  } else {
    const scheme = xml.match(/<a:schemeClr\b[^>]*\bval="([^"]+)"/i)?.[1];
    if (scheme && theme[scheme]) baseHex = theme[scheme];
    else {
      const prst = xml.match(/<a:prstClr\b[^>]*\bval="([^"]+)"/i)?.[1]?.toLowerCase();
      if (prst && PRESET_COLOR_HEX[prst]) baseHex = PRESET_COLOR_HEX[prst];
    }
  }
  if (!baseHex) return undefined;
  const transformed = applyOoxmlColorTransforms(baseHex, xml);
  return hexToRgba(transformed, alpha);
}

function extractFill(spPr: string, theme: Record<string, string>): string | undefined {
  if (/<a:noFill\s*\/>/i.test(spPr) && !/<a:solidFill|<a:gradFill/i.test(spPr)) return undefined;
  const solidBlock = spPr.match(/<a:solidFill\b[^>]*>([\s\S]*?)<\/a:solidFill>/i)?.[1];
  if (solidBlock) return resolveColor(solidBlock, theme);

  const gradBlock = spPr.match(/<a:gradFill\b[^>]*>([\s\S]*?)<\/a:gradFill>/i)?.[1];
  if (gradBlock) {
    const stops: Array<{ pos: number; color: string }> = [];
    for (const gs of gradBlock.matchAll(/<a:gs\b[^>]*\bpos="(\d+)"[^>]*>([\s\S]*?)<\/a:gs>/gi)) {
      const c = resolveColor(gs[2], theme);
      if (c) stops.push({ pos: Math.round(Number(gs[1]) / 1000), color: c });
    }
    if (stops.length >= 2) {
      stops.sort((a, b) => a.pos - b.pos);
      const angRaw = Number(gradBlock.match(/<a:lin\b[^>]*\bang="(\d+)"/i)?.[1] ?? 5400000);
      // OOXML angles are 60000ths of a degree clockwise from right; CSS is clockwise from top.
      const cssDeg = Math.round(((angRaw / 60000) + 90) % 360);
      return `linear-gradient(${cssDeg}deg, ${stops.map((s) => `${s.color} ${s.pos}%`).join(', ')})`;
    }
    if (stops.length === 1) return stops[0].color;
  }
  return undefined;
}

function extractShadow(spPr: string, theme: Record<string, string>): string | undefined {
  const shdw = spPr.match(/<a:outerShdw\b([^>]*)>([\s\S]*?)<\/a:outerShdw>/i);
  if (!shdw) return undefined;
  const attrs = shdw[1];
  const blur = Math.max(2, Math.min(36, Math.round(Number(attrs.match(/\bblurRad="(\d+)"/i)?.[1] ?? 50800) / 12700)));
  const dist = Math.max(1, Math.min(24, Math.round(Number(attrs.match(/\bdist="(\d+)"/i)?.[1] ?? 38100) / 12700)));
  const dirDeg = Number(attrs.match(/\bdir="(\d+)"/i)?.[1] ?? 5400000) / 60000;
  const rad = (dirDeg * Math.PI) / 180;
  const x = Math.round(Math.cos(rad) * dist);
  const y = Math.round(Math.sin(rad) * dist);
  const color = resolveColor(shdw[2], theme) ?? 'rgba(15, 23, 42, 0.16)';
  return `${x}px ${y}px ${blur}px ${color}`;
}

function extractBorder(
  spPr: string,
  theme: Record<string, string>
): { borderColor?: string; borderWidthPx?: number } {
  const lnBlock = spPr.match(/<a:ln\b([^>]*)>([\s\S]*?)<\/a:ln>/i);
  if (!lnBlock) return {};
  if (/<a:noFill\s*\/>/i.test(lnBlock[2])) return {};
  const wEmu = Number(lnBlock[1].match(/\bw="(\d+)"/i)?.[1] ?? 12700);
  const solid = lnBlock[2].match(/<a:solidFill\b[^>]*>([\s\S]*?)<\/a:solidFill>/i)?.[1];
  const color = solid ? resolveColor(solid, theme) : undefined;
  if (!color) return {};
  return {
    borderColor: color,
    borderWidthPx: Math.max(0.75, Math.min(6, wEmu / 12700)),
  };
}

function extractRawXfrm(xml: string): {
  x: number;
  y: number;
  w: number;
  h: number;
  chX?: number;
  chY?: number;
  chW?: number;
  chH?: number;
  rotationDeg?: number;
} | null {
  const xfrmMatch =
    xml.match(/<a:xfrm\b([^>]*)>([\s\S]*?)<\/a:xfrm>/i) ??
    xml.match(/<p:xfrm\b([^>]*)>([\s\S]*?)<\/p:xfrm>/i);
  if (!xfrmMatch) return null;
  const attrs = xfrmMatch[1];
  const body = xfrmMatch[2];
  const off = body.match(/<a:off\b[^>]*\bx="(-?\d+)"[^>]*\by="(-?\d+)"/i);
  const ext = body.match(/<a:ext\b[^>]*\bcx="(\d+)"[^>]*\bcy="(\d+)"/i);
  if (!off || !ext) return null;
  const chOff = body.match(/<a:chOff\b[^>]*\bx="(-?\d+)"[^>]*\by="(-?\d+)"/i);
  const chExt = body.match(/<a:chExt\b[^>]*\bcx="(\d+)"[^>]*\bcy="(\d+)"/i);
  const rotRaw = Number(attrs.match(/\brot="(-?\d+)"/i)?.[1] ?? 0);
  const rotationDeg = rotRaw ? Math.round((rotRaw / 60000) * 10) / 10 : undefined;
  return {
    x: Number(off[1]),
    y: Number(off[2]),
    w: Number(ext[1]),
    h: Number(ext[2]),
    ...(chOff ? { chX: Number(chOff[1]), chY: Number(chOff[2]) } : {}),
    ...(chExt ? { chW: Number(chExt[1]), chH: Number(chExt[2]) } : {}),
    ...(rotationDeg ? { rotationDeg } : {}),
  };
}

function projectBox(
  xml: string,
  transform: GroupTransform,
  slideW: number,
  slideH: number
): { x: number; y: number; w: number; h: number; rotationDeg?: number } | null {
  const raw = extractRawXfrm(xml);
  if (!raw) return null;
  const worldX = transform.offX + (raw.x - transform.chOffX) * transform.scaleX;
  const worldY = transform.offY + (raw.y - transform.chOffY) * transform.scaleY;
  const worldW = raw.w * transform.scaleX;
  const worldH = raw.h * transform.scaleY;
  return {
    x: (worldX / slideW) * 100,
    y: (worldY / slideH) * 100,
    w: (worldW / slideW) * 100,
    h: (worldH / slideH) * 100,
    ...(raw.rotationDeg ? { rotationDeg: raw.rotationDeg } : {}),
  };
}

function composeGroupTransform(parent: GroupTransform, grpXml: string): GroupTransform {
  const grpSpPr = grpXml.match(/<p:grpSpPr\b[^>]*>([\s\S]*?)<\/p:grpSpPr>/i)?.[1] ?? '';
  const raw = extractRawXfrm(grpSpPr);
  if (!raw || !raw.chW || !raw.chH || raw.chW <= 0 || raw.chH <= 0) return parent;

  const worldOffX = parent.offX + (raw.x - parent.chOffX) * parent.scaleX;
  const worldOffY = parent.offY + (raw.y - parent.chOffY) * parent.scaleY;
  const worldW = raw.w * parent.scaleX;
  const worldH = raw.h * parent.scaleY;

  return {
    offX: worldOffX,
    offY: worldOffY,
    chOffX: raw.chX ?? 0,
    chOffY: raw.chY ?? 0,
    scaleX: worldW / raw.chW,
    scaleY: worldH / raw.chH,
  };
}

/**
 * Balanced top-level XML node extractor for spTree and nested grpSp containers.
 * Correctly handles arbitrarily nested <p:grpSp> elements without losing or
 * double-parsing child shapes.
 */
function extractTopLevelNodes(
  containerXml: string
): Array<{ tag: 'p:sp' | 'p:pic' | 'p:graphicFrame' | 'p:cxnSp' | 'p:grpSp'; xml: string }> {
  const results: Array<{
    tag: 'p:sp' | 'p:pic' | 'p:graphicFrame' | 'p:cxnSp' | 'p:grpSp';
    xml: string;
  }> = [];
  const openRe = /<(p:sp|p:pic|p:graphicFrame|p:cxnSp|p:grpSp)\b/gi;
  let pos = 0;

  while (pos < containerXml.length) {
    openRe.lastIndex = pos;
    const m = openRe.exec(containerXml);
    if (!m) break;
    const tag = m[1] as 'p:sp' | 'p:pic' | 'p:graphicFrame' | 'p:cxnSp' | 'p:grpSp';
    const startIdx = m.index;
    const tagRe = new RegExp(`<(\\/?)${tag}\\b[^>]*?(\\/?)>`, 'gi');
    tagRe.lastIndex = startIdx;
    let depth = 0;
    let endIdx = -1;
    let tm: RegExpExecArray | null;
    while ((tm = tagRe.exec(containerXml)) !== null) {
      const isClose = tm[1] === '/';
      const isSelfClosing = tm[2] === '/';
      if (isClose) {
        depth -= 1;
        if (depth <= 0) {
          endIdx = tm.index + tm[0].length;
          break;
        }
      } else if (!isSelfClosing) {
        depth += 1;
      } else if (depth === 0) {
        endIdx = tm.index + tm[0].length;
        break;
      }
    }
    if (endIdx < 0) {
      pos = startIdx + m[0].length;
      continue;
    }
    results.push({ tag, xml: containerXml.slice(startIdx, endIdx) });
    pos = endIdx;
  }

  return results;
}

function parseParagraphs(
  txBody: string,
  theme: Record<string, string>,
  themeFonts?: { major?: string; minor?: string }
): OoxmlParagraph[] {
  const paras: OoxmlParagraph[] = [];
  for (const pm of txBody.matchAll(/<a:p\b[^>]*>([\s\S]*?)<\/a:p>/gi)) {
    const pXml = pm[1];
    const pPrAttrs = pXml.match(/<a:pPr\b([^>]*)/i)?.[1] ?? '';
    const algn = pPrAttrs.match(/\balgn="([^"]+)"/i)?.[1];
    const align: OoxmlParagraph['align'] =
      algn === 'ctr' ? 'center' : algn === 'r' ? 'right' : algn === 'just' ? 'justify' : 'left';
    const buCharMatch = pXml.match(/<a:buChar\b[^>]*\bchar="([^"]+)"/i)?.[1];
    const bullet = !/<a:buNone\s*\/>/i.test(pXml) && (Boolean(buCharMatch) || /<a:buAutoNum\b/i.test(pXml));
    const bulletChar = buCharMatch ? decodeXml(buCharMatch) : undefined;
    const spcPct = pXml.match(/<a:lnSpc>[\s\S]*?<a:spcPct\b[^>]*\bval="(\d+)"/i)?.[1];
    const lineHeight = spcPct ? Math.max(0.95, Math.min(2.2, Number(spcPct) / 100000)) : undefined;
    const spcAftPts = pXml.match(/<a:spcAft>[\s\S]*?<a:spcPts\b[^>]*\bval="(\d+)"/i)?.[1];
    const spaceAfterPt = spcAftPts ? Number(spcAftPts) / 100 : undefined;

    const defRPrBody = pXml.match(/<a:defRPr\b[^>]*>([\s\S]*?)<\/a:defRPr>/i)?.[1] ?? '';
    const defRPrAttrs = pXml.match(/<a:defRPr\b([^>]*)/i)?.[1] ?? '';
    const defSz = Number(defRPrAttrs.match(/\bsz="(\d+)"/i)?.[1] ?? 0);
    const defColor = defRPrBody.match(/<a:solidFill\b[^>]*>([\s\S]*?)<\/a:solidFill>/i)?.[1];
    const resolvedDefColor = defColor ? resolveColor(defColor, theme) : undefined;

    const runs: OoxmlTextRun[] = [];
    for (const rm of pXml.matchAll(/<(a:r|a:fld|a:br)\b[^>]*?(?:\/>|>([\s\S]*?)<\/\1>)/gi)) {
      if (rm[1].toLowerCase() === 'a:br') {
        runs.push({ text: '\n' });
        continue;
      }
      const rXml = rm[2] ?? '';
      const t = rXml.match(/<a:t\b[^>]*>([\s\S]*?)<\/a:t>/i)?.[1];
      if (!t) continue;
      const text = decodeXml(t);
      if (!text) continue;
      const rPrAttrs = rXml.match(/<a:rPr\b([^>]*)/i)?.[1] ?? '';
      const rPrBody = rXml.match(/<a:rPr\b[^>]*>([\s\S]*?)<\/a:rPr>/i)?.[1] ?? '';
      const sz = Number(rPrAttrs.match(/\bsz="(\d+)"/i)?.[1] ?? 0) || defSz;
      const bold = /\bb="1"/i.test(rPrAttrs) || /\bb="true"/i.test(rPrAttrs);
      const italic = /\bi="1"/i.test(rPrAttrs) || /\bi="true"/i.test(rPrAttrs);
      const underline = /\bu="sng"/i.test(rPrAttrs);
      const solid = rPrBody.match(/<a:solidFill\b[^>]*>([\s\S]*?)<\/a:solidFill>/i)?.[1];
      const color = (solid ? resolveColor(solid, theme) : undefined) ?? resolvedDefColor;
      const rawFont = rPrBody.match(/<a:latin\b[^>]*\btypeface="([^"]+)"/i)?.[1];
      const fontFamily =
        rawFont === '+mj-lt'
          ? themeFonts?.major
          : rawFont === '+mn-lt'
            ? themeFonts?.minor
            : rawFont && !rawFont.startsWith('+')
              ? rawFont
              : undefined;
      runs.push({
        text,
        ...(sz > 0 ? { fontSizePt: sz / 100 } : {}),
        ...(color ? { color } : {}),
        ...(bold ? { bold: true } : {}),
        ...(italic ? { italic: true } : {}),
        ...(underline ? { underline: true } : {}),
        ...(fontFamily ? { fontFamily } : {}),
      });
    }
    if (runs.length > 0) {
      paras.push({
        runs,
        align,
        bullet,
        ...(bulletChar ? { bulletChar } : {}),
        ...(lineHeight ? { lineHeight } : {}),
        ...(spaceAfterPt ? { spaceAfterPt } : {}),
      });
    }
  }
  return paras;
}

function normalizeMediaPath(target: string): string {
  const clean = target.replace(/\\/g, '/').replace(/^\/+/, '');
  if (clean.startsWith('ppt/')) return clean;
  if (clean.startsWith('../')) return `ppt/${clean.replace(/^(\.\.\/)+/, '')}`;
  return `ppt/media/${clean}`;
}

function mediaMimeType(mediaPath: string): { mime: string; isVideo: boolean } {
  const ext = mediaPath.split('.').pop()?.toLowerCase() ?? 'png';
  if (/^(mp4|webm|mov|ogg)$/.test(ext)) {
    return {
      isVideo: true,
      mime: ext === 'webm' ? 'video/webm' : ext === 'ogg' ? 'video/ogg' : 'video/mp4',
    };
  }
  const mime =
    ext === 'jpg' || ext === 'jpeg'
      ? 'image/jpeg'
      : ext === 'webp'
        ? 'image/webp'
        : ext === 'gif'
          ? 'image/gif'
          : ext === 'svg'
            ? 'image/svg+xml'
            : 'image/png';
  return { mime, isVideo: false };
}

export function buildOoxmlSlideScene(params: {
  slideXml: string;
  relsXml: string;
  entries: Map<string, Buffer>;
  themeColors: Record<string, string>;
  themeFonts?: { major?: string; minor?: string };
  layoutXml?: string;
  masterXml?: string;
  widthEmu: number;
  heightEmu: number;
}): OoxmlSlideScene {
  const {
    slideXml,
    relsXml,
    entries,
    themeColors,
    themeFonts,
    layoutXml,
    masterXml,
    widthEmu,
    heightEmu,
  } = params;

  const relMap = new Map<string, string>();
  for (const rm of relsXml.matchAll(/<Relationship\b[^>]*\bId="([^"]+)"[^>]*\bTarget="([^"]+)"/gi)) {
    relMap.set(rm[1], rm[2]);
  }

  // Cascade background fill: Slide -> SlideLayout -> SlideMaster -> Theme lt1
  const slideBg = slideXml.match(/<p:bg\b[^>]*>([\s\S]*?)<\/p:bg>/i)?.[1] ?? '';
  const layoutBg = layoutXml?.match(/<p:bg\b[^>]*>([\s\S]*?)<\/p:bg>/i)?.[1] ?? '';
  const masterBg = masterXml?.match(/<p:bg\b[^>]*>([\s\S]*?)<\/p:bg>/i)?.[1] ?? '';
  const effectiveBgBlock = slideBg || layoutBg || masterBg;
  const backgroundColor = effectiveBgBlock
    ? extractFill(effectiveBgBlock, themeColors) ?? themeColors.lt1
    : themeColors.lt1;

  let backgroundImage: string | undefined;
  const bgBlip = slideBg.match(/<a:blip\b[^>]*\br:embed="([^"]+)"/i)?.[1];
  if (bgBlip && relMap.has(bgBlip)) {
    const mediaPath = normalizeMediaPath(relMap.get(bgBlip)!);
    const buf = entries.get(mediaPath);
    if (buf && buf.length < 4_000_000) {
      const { mime } = mediaMimeType(mediaPath);
      backgroundImage = `data:${mime};base64,${buf.toString('base64')}`;
    }
  }

  const elements: OoxmlElement[] = [];

  const visitContainer = (containerXml: string, transform: GroupTransform, depth: number) => {
    if (depth > 8) return;
    const nodes = extractTopLevelNodes(containerXml);
    for (const node of nodes) {
      if (node.tag === 'p:grpSp') {
        const nextTransform = composeGroupTransform(transform, node.xml);
        const inner = node.xml.replace(/^<p:grpSp\b[^>]*>/i, '').replace(/<\/p:grpSp>$/i, '');
        visitContainer(inner, nextTransform, depth + 1);
        continue;
      }

      const box = projectBox(node.xml, transform, widthEmu, heightEmu);
      if (!box) continue;

      if (node.tag === 'p:cxnSp') {
        const spPr = node.xml.match(/<p:spPr\b[^>]*>([\s\S]*?)<\/p:spPr>/i)?.[1] ?? '';
        const { borderColor, borderWidthPx } = extractBorder(spPr, themeColors);
        if (!borderColor) continue;
        elements.push({
          kind: 'shape',
          x: box.x,
          y: box.y,
          w: Math.max(box.w, 0.2),
          h: Math.max(box.h, 0.25),
          ...(box.rotationDeg ? { rotationDeg: box.rotationDeg } : {}),
          geom: 'line',
          borderColor,
          borderWidthPx: borderWidthPx ?? 1.5,
        });
        continue;
      }

      if (box.w <= 0.08 && box.h <= 0.05) continue;

      if (node.tag === 'p:pic') {
        const vidRid = node.xml.match(/<a:videoFile\b[^>]*\br:link="([^"]+)"/i)?.[1];
        const rId = vidRid ?? node.xml.match(/<a:blip\b[^>]*\br:embed="([^"]+)"/i)?.[1];
        const target = rId ? relMap.get(rId) : undefined;
        if (!target) continue;
        const mediaPath = normalizeMediaPath(target);
        const buf = entries.get(mediaPath);
        const { mime, isVideo } = mediaMimeType(mediaPath);
        const maxSize = isVideo ? 16_000_000 : 5_000_000;
        if (!buf || buf.length > maxSize) continue;
        const isStretch = /<a:stretch\b/i.test(node.xml) && !/<a:srcRect\b/i.test(node.xml);
        elements.push({
          kind: 'image',
          ...box,
          fit: isStretch ? 'contain' : 'cover',
          src: `data:${mime};base64,${buf.toString('base64')}`,
        });
        continue;
      }

      if (node.tag === 'p:graphicFrame') {
        const tbl = node.xml.match(/<a:tbl\b[^>]*>([\s\S]*?)<\/a:tbl>/i)?.[1];
        if (!tbl) continue;
        const rows: Array<Array<{ text: string; fill?: string; color?: string; bold?: boolean }>> = [];
        for (const tr of tbl.matchAll(/<a:tr\b[^>]*>([\s\S]*?)<\/a:tr>/gi)) {
          const row: Array<{ text: string; fill?: string; color?: string; bold?: boolean }> = [];
          for (const tc of tr[1].matchAll(/<a:tc\b[^>]*>([\s\S]*?)<\/a:tc>/gi)) {
            const cellXml = tc[1];
            const tcPr = cellXml.match(/<a:tcPr\b[^>]*>([\s\S]*?)<\/a:tcPr>/i)?.[1] ?? '';
            const paras = parseParagraphs(cellXml, themeColors, themeFonts);
            const text = paras.map((p) => p.runs.map((r) => r.text).join('')).join(' ').trim();
            const firstRun = paras[0]?.runs[0];
            row.push({
              text,
              fill: tcPr ? extractFill(tcPr, themeColors) : undefined,
              color: firstRun?.color,
              bold: firstRun?.bold,
            });
          }
          if (row.length > 0) rows.push(row);
        }
        if (rows.length > 0) {
          elements.push({ kind: 'table', ...box, rows });
        }
        continue;
      }

      // <p:sp> shape / textbox
      const spPr = node.xml.match(/<p:spPr\b[^>]*>([\s\S]*?)<\/p:spPr>/i)?.[1] ?? '';
      const prst = spPr.match(/<a:prstGeom\b[^>]*\bprst="([^"]+)"/i)?.[1] ?? 'rect';
      const geom =
        prst === 'roundRect' || prst === 'snip1Rect' || prst === 'round2SameRect'
          ? 'roundRect'
          : prst === 'ellipse' || prst === 'oval'
            ? 'ellipse'
            : prst === 'line' || prst === 'straightConnector1'
              ? 'line'
              : 'rect';
      const fill = extractFill(spPr, themeColors);
      const { borderColor, borderWidthPx } = extractBorder(spPr, themeColors);
      const shadowCss = extractShadow(spPr, themeColors);
      const txBody = node.xml.match(/<p:txBody\b[^>]*>([\s\S]*?)<\/p:txBody>/i)?.[1];
      const bodyPrAttrs = txBody?.match(/<a:bodyPr\b([^>]*)/i)?.[1] ?? '';
      const padLeftPt = bodyPrAttrs.match(/\blIns="(\d+)"/i)?.[1]
        ? Number(bodyPrAttrs.match(/\blIns="(\d+)"/i)![1]) / 12700
        : undefined;
      const padRightPt = bodyPrAttrs.match(/\brIns="(\d+)"/i)?.[1]
        ? Number(bodyPrAttrs.match(/\brIns="(\d+)"/i)![1]) / 12700
        : undefined;
      const padTopPt = bodyPrAttrs.match(/\btIns="(\d+)"/i)?.[1]
        ? Number(bodyPrAttrs.match(/\btIns="(\d+)"/i)![1]) / 12700
        : undefined;
      const padBottomPt = bodyPrAttrs.match(/\bbIns="(\d+)"/i)?.[1]
        ? Number(bodyPrAttrs.match(/\bbIns="(\d+)"/i)![1]) / 12700
        : undefined;
      const paragraphs = txBody ? parseParagraphs(txBody, themeColors, themeFonts) : undefined;
      const anchor = bodyPrAttrs.match(/\banchor="([^"]+)"/i)?.[1];
      const valign = anchor === 'ctr' ? 'middle' : anchor === 'b' ? 'bottom' : 'top';

      if (!fill && !borderColor && (!paragraphs || paragraphs.length === 0)) continue;
      elements.push({
        kind: 'shape',
        ...box,
        w: geom === 'line' ? Math.max(box.w, 0.2) : box.w,
        h: geom === 'line' ? Math.max(box.h, 0.25) : box.h,
        geom,
        ...(fill ? { fill } : {}),
        ...(borderColor ? { borderColor, borderWidthPx } : {}),
        ...(shadowCss ? { shadowCss } : {}),
        ...(paragraphs && paragraphs.length > 0 ? { paragraphs } : {}),
        ...(padLeftPt !== undefined ? { padLeftPt } : {}),
        ...(padRightPt !== undefined ? { padRightPt } : {}),
        ...(padTopPt !== undefined ? { padTopPt } : {}),
        ...(padBottomPt !== undefined ? { padBottomPt } : {}),
        valign,
      });
    }
  };

  const spTree = slideXml.match(/<p:spTree\b[^>]*>([\s\S]*)<\/p:spTree>/i)?.[1] ?? slideXml;
  visitContainer(spTree, IDENTITY_TRANSFORM, 0);

  return {
    widthEmu,
    heightEmu,
    backgroundColor,
    ...(backgroundImage ? { backgroundImage } : {}),
    elements,
  };
}
