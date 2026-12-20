/**
 * OOXML Exact-Position Scene Parser
 * Converts raw PowerPoint slide XML + theme XML + slide .rels + media buffers
 * into faithful OoxmlSlideScene objects preserving exact coordinates, linear
 * gradients, alpha transparency, shadows, rounded corners, bullets, line
 * spacing, font styling, tables, and embedded images.
 *
 * Module guideline: Keep this file focused and strictly under 700 lines of code.
 */

import type {
  OoxmlElement,
  OoxmlParagraph,
  OoxmlSlideScene,
  OoxmlTextRun,
} from '../lumina-slides/ooxmlTypes.ts';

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

function resolveColor(xml: string, theme: Record<string, string>): string | undefined {
  if (/<a:noFill\s*\/>/i.test(xml)) return undefined;
  const alphaRaw = xml.match(/<a:alpha\b[^>]*\bval="(\d+)"/i)?.[1];
  const alpha = alphaRaw ? Number(alphaRaw) / 100000 : 1;

  const srgb = xml.match(/<a:srgbClr\b[^>]*\bval="([0-9A-Fa-f]{6})"/i)?.[1];
  if (srgb) return hexToRgba(`#${srgb.toUpperCase()}`, alpha);
  const scheme = xml.match(/<a:schemeClr\b[^>]*\bval="([^"]+)"/i)?.[1];
  if (scheme && theme[scheme]) return hexToRgba(theme[scheme], alpha);
  const prst = xml.match(/<a:prstClr\b[^>]*\bval="([^"]+)"/i)?.[1];
  if (prst === 'black') return hexToRgba('#000000', alpha);
  if (prst === 'white') return hexToRgba('#FFFFFF', alpha);
  return undefined;
}

function extractFill(spPr: string, theme: Record<string, string>): string | undefined {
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

function extractXfrm(
  xml: string,
  slideW: number,
  slideH: number
): { x: number; y: number; w: number; h: number; rotationDeg?: number } | null {
  const xfrmMatch =
    xml.match(/<a:xfrm\b([^>]*)>([\s\S]*?)<\/a:xfrm>/i) ??
    xml.match(/<p:xfrm\b([^>]*)>([\s\S]*?)<\/p:xfrm>/i);
  if (!xfrmMatch) return null;
  const attrs = xfrmMatch[1];
  const body = xfrmMatch[2];
  const off = body.match(/<a:off\b[^>]*\bx="(-?\d+)"[^>]*\by="(-?\d+)"/i);
  const ext = body.match(/<a:ext\b[^>]*\bcx="(\d+)"[^>]*\bcy="(\d+)"/i);
  if (!off || !ext) return null;
  const x = (Number(off[1]) / slideW) * 100;
  const y = (Number(off[2]) / slideH) * 100;
  const w = (Number(ext[1]) / slideW) * 100;
  const h = (Number(ext[2]) / slideH) * 100;
  const rotRaw = Number(attrs.match(/\brot="(-?\d+)"/i)?.[1] ?? 0);
  const rotationDeg = rotRaw ? Math.round((rotRaw / 60000) * 10) / 10 : undefined;
  return { x, y, w, h, ...(rotationDeg ? { rotationDeg } : {}) };
}

function parseParagraphs(txBody: string, theme: Record<string, string>): OoxmlParagraph[] {
  const paras: OoxmlParagraph[] = [];
  for (const pm of txBody.matchAll(/<a:p\b[^>]*>([\s\S]*?)<\/a:p>/gi)) {
    const pXml = pm[1];
    const pPrAttrs = pXml.match(/<a:pPr\b([^>]*)/i)?.[1] ?? '';
    const algn = pPrAttrs.match(/\balgn="([^"]+)"/i)?.[1];
    const align: OoxmlParagraph['align'] =
      algn === 'ctr' ? 'center' : algn === 'r' ? 'right' : algn === 'just' ? 'justify' : 'left';
    const buCharMatch = pXml.match(/<a:buChar\b[^>]*\bchar="([^"]+)"/i)?.[1];
    const bullet = Boolean(buCharMatch) || /<a:buAutoNum\b/i.test(pXml);
    const bulletChar = buCharMatch ? decodeXml(buCharMatch) : undefined;
    const spcPct = pXml.match(/<a:lnSpc>[\s\S]*?<a:spcPct\b[^>]*\bval="(\d+)"/i)?.[1];
    const lineHeight = spcPct ? Math.max(0.95, Math.min(2.2, Number(spcPct) / 100000)) : undefined;
    const spcAftPts = pXml.match(/<a:spcAft>[\s\S]*?<a:spcPts\b[^>]*\bval="(\d+)"/i)?.[1];
    const spaceAfterPt = spcAftPts ? Number(spcAftPts) / 100 : undefined;

    const runs: OoxmlTextRun[] = [];
    for (const rm of pXml.matchAll(/<a:r\b[^>]*>([\s\S]*?)<\/a:r>/gi)) {
      const rXml = rm[1];
      const t = rXml.match(/<a:t\b[^>]*>([\s\S]*?)<\/a:t>/i)?.[1];
      if (!t) continue;
      const text = decodeXml(t);
      if (!text) continue;
      const rPrAttrs = rXml.match(/<a:rPr\b([^>]*)/i)?.[1] ?? '';
      const rPrBody = rXml.match(/<a:rPr\b[^>]*>([\s\S]*?)<\/a:rPr>/i)?.[1] ?? '';
      const sz = Number(rPrAttrs.match(/\bsz="(\d+)"/i)?.[1] ?? 0);
      const bold = /\bb="1"/i.test(rPrAttrs) || /\bb="true"/i.test(rPrAttrs);
      const italic = /\bi="1"/i.test(rPrAttrs) || /\bi="true"/i.test(rPrAttrs);
      const underline = /\bu="sng"/i.test(rPrAttrs);
      const solid = rPrBody.match(/<a:solidFill\b[^>]*>([\s\S]*?)<\/a:solidFill>/i)?.[1];
      const color = solid ? resolveColor(solid, theme) : undefined;
      const fontFamily = rPrBody.match(/<a:latin\b[^>]*\btypeface="([^"]+)"/i)?.[1];
      runs.push({
        text,
        ...(sz > 0 ? { fontSizePt: sz / 100 } : {}),
        ...(color ? { color } : {}),
        ...(bold ? { bold: true } : {}),
        ...(italic ? { italic: true } : {}),
        ...(underline ? { underline: true } : {}),
        ...(fontFamily && !fontFamily.startsWith('+') ? { fontFamily } : {}),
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

export function buildOoxmlSlideScene(params: {
  slideXml: string;
  relsXml: string;
  entries: Map<string, Buffer>;
  themeColors: Record<string, string>;
  widthEmu: number;
  heightEmu: number;
}): OoxmlSlideScene {
  const { slideXml, relsXml, entries, themeColors, widthEmu, heightEmu } = params;

  const relMap = new Map<string, string>();
  for (const rm of relsXml.matchAll(/<Relationship\b[^>]*\bId="([^"]+)"[^>]*\bTarget="([^"]+)"/gi)) {
    relMap.set(rm[1], rm[2]);
  }

  const bgBlock = slideXml.match(/<p:bg\b[^>]*>([\s\S]*?)<\/p:bg>/i)?.[1] ?? '';
  const backgroundColor = bgBlock
    ? extractFill(bgBlock, themeColors) ?? themeColors.lt1
    : themeColors.lt1;

  // Optional background blip image
  let backgroundImage: string | undefined;
  const bgBlip = bgBlock.match(/<a:blip\b[^>]*\br:embed="([^"]+)"/i)?.[1];
  if (bgBlip && relMap.has(bgBlip)) {
    const mediaPath = `ppt/${relMap.get(bgBlip)!.replace(/^\.\.\//, '')}`;
    const buf = entries.get(mediaPath);
    if (buf && buf.length < 4_000_000) {
      const ext = mediaPath.split('.').pop()?.toLowerCase() ?? 'png';
      const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'webp' ? 'image/webp' : 'image/png';
      backgroundImage = `data:${mime};base64,${buf.toString('base64')}`;
    }
  }

  const elements: OoxmlElement[] = [];
  const spTree = slideXml.match(/<p:spTree\b[^>]*>([\s\S]*)<\/p:spTree>/i)?.[1] ?? slideXml;
  const nodeRe = /<(p:sp|p:pic|p:graphicFrame)\b[\s\S]*?<\/\1>/gi;

  for (const nm of spTree.matchAll(nodeRe)) {
    const tag = nm[1];
    const block = nm[0];
    const box = extractXfrm(block, widthEmu, heightEmu);
    if (!box || box.w <= 0.1 || box.h <= 0.05) continue;

    if (tag === 'p:pic') {
      const vidRid = block.match(/<a:videoFile\b[^>]*\br:link="([^"]+)"/i)?.[1];
      const rId = vidRid ?? block.match(/<a:blip\b[^>]*\br:embed="([^"]+)"/i)?.[1];
      const target = rId ? relMap.get(rId) : undefined;
      if (!target) continue;
      const mediaPath = `ppt/${target.replace(/^\.\.\//, '')}`;
      const buf = entries.get(mediaPath);
      const isVideo = /\.(mp4|webm|mov|ogg)$/i.test(mediaPath);
      const maxSize = isVideo ? 16_000_000 : 4_000_000;
      if (!buf || buf.length > maxSize) continue;
      const ext = mediaPath.split('.').pop()?.toLowerCase() ?? 'png';
      const mime = isVideo
        ? ext === 'webm'
          ? 'video/webm'
          : ext === 'ogg'
            ? 'video/ogg'
            : 'video/mp4'
        : ext === 'jpg' || ext === 'jpeg'
          ? 'image/jpeg'
          : ext === 'webp'
            ? 'image/webp'
            : ext === 'gif'
              ? 'image/gif'
              : 'image/png';
      const isStretch = /<a:stretch\b/i.test(block) && !/<a:srcRect\b/i.test(block);
      elements.push({
        kind: 'image',
        ...box,
        fit: isStretch ? 'contain' : 'cover',
        src: `data:${mime};base64,${buf.toString('base64')}`,
      });
      continue;
    }

    if (tag === 'p:graphicFrame') {
      const tbl = block.match(/<a:tbl\b[^>]*>([\s\S]*?)<\/a:tbl>/i)?.[1];
      if (!tbl) continue;
      const rows: Array<Array<{ text: string; fill?: string; color?: string; bold?: boolean }>> = [];
      for (const tr of tbl.matchAll(/<a:tr\b[^>]*>([\s\S]*?)<\/a:tr>/gi)) {
        const row: Array<{ text: string; fill?: string; color?: string; bold?: boolean }> = [];
        for (const tc of tr[1].matchAll(/<a:tc\b[^>]*>([\s\S]*?)<\/a:tc>/gi)) {
          const cellXml = tc[1];
          const tcPr = cellXml.match(/<a:tcPr\b[^>]*>([\s\S]*?)<\/a:tcPr>/i)?.[1] ?? '';
          const paras = parseParagraphs(cellXml, themeColors);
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

    const spPr = block.match(/<p:spPr\b[^>]*>([\s\S]*?)<\/p:spPr>/i)?.[1] ?? '';
    const prst = spPr.match(/<a:prstGeom\b[^>]*\bprst="([^"]+)"/i)?.[1] ?? 'rect';
    const geom =
      prst === 'roundRect'
        ? 'roundRect'
        : prst === 'ellipse'
          ? 'ellipse'
          : prst === 'line'
            ? 'line'
            : 'rect';
    const fill = extractFill(spPr, themeColors);
    const { borderColor, borderWidthPx } = extractBorder(spPr, themeColors);
    const shadowCss = extractShadow(spPr, themeColors);
    const txBody = block.match(/<p:txBody\b[^>]*>([\s\S]*?)<\/p:txBody>/i)?.[1];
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
    const paragraphs = txBody ? parseParagraphs(txBody, themeColors) : undefined;
    const anchor = bodyPrAttrs.match(/\banchor="([^"]+)"/i)?.[1];
    const valign = anchor === 'ctr' ? 'middle' : anchor === 'b' ? 'bottom' : 'top';

    if (!fill && !borderColor && (!paragraphs || paragraphs.length === 0)) continue;
    elements.push({
      kind: 'shape',
      ...box,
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

  return { widthEmu, heightEmu, backgroundColor, ...(backgroundImage ? { backgroundImage } : {}), elements };
}
