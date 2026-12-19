import { resolveSlideTemplate } from '../data/slideTemplates';
import type { SlideDeckDocument, SlideItem, SlideTemplateSpec } from '../slideTypes';

/**
 * Pure zero-dependency OOXML PowerPoint (.pptx) generator.
 * Produces real, natively editable 16:9 PowerPoint decks (editable text boxes,
 * KPI cards, timelines, tables, data bar visualizations, brand accents, speaker
 * notes, and embedded images) compatible with Microsoft PowerPoint, Keynote,
 * Google Slides, and LibreOffice Impress.
 */

const SLIDE_W = 12_192_000; // 13.333 in (16:9 widescreen EMU)
const SLIDE_H = 6_858_000; // 7.5 in EMU
const IN = 914_400; // EMU per inch

function emu(inches: number): number {
  return Math.round(inches * IN);
}

function xmlEsc(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function hex6(color: string, fallback = '1E293B'): string {
  const clean = color.replace('#', '').trim();
  if (/^[0-9a-fA-F]{6}$/.test(clean)) return clean.toUpperCase();
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    return clean
      .split('')
      .map((c) => c + c)
      .join('')
      .toUpperCase();
  }
  return fallback;
}

function firstFontName(fontStack: string): string {
  const first = fontStack.split(',')[0]?.replace(/['"]/g, '').trim();
  return first || 'Calibri';
}

// ── Minimal Stored ZIP Builder (CRC32 + Local/Central Headers) ──────────────

const CRC_TABLE = (() => {
  const tbl = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    tbl[n] = c >>> 0;
  }
  return tbl;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

interface ZipEntry {
  path: string;
  data: Uint8Array;
}

function buildStoredZip(entries: ZipEntry[]): Uint8Array {
  const enc = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = enc.encode(entry.path);
    const data = entry.data;
    const crc = crc32(data);

    const local = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0, true);
    lv.setUint16(8, 0, true); // stored
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0x5421, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    local.set(nameBytes, 30);

    localParts.push(local, data);

    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0x5421, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    central.set(nameBytes, 46);

    centralParts.push(central);
    offset += local.length + data.length;
  }

  const centralOffset = offset;
  let centralSize = 0;
  for (const c of centralParts) centralSize += c.length;

  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, centralOffset, true);
  ev.setUint16(20, 0, true);

  const totalLen = centralOffset + centralSize + eocd.length;
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const p of localParts) {
    out.set(p, pos);
    pos += p.length;
  }
  for (const c of centralParts) {
    out.set(c, pos);
    pos += c.length;
  }
  out.set(eocd, pos);
  return out;
}

// ── Shape Helpers ───────────────────────────────────────────────────────────

interface ShapeBuilder {
  nextId: () => number;
}

function makeTextBox(
  sb: ShapeBuilder,
  opts: {
    x: number;
    y: number;
    w: number;
    h: number;
    paragraphs: Array<{
      text: string;
      fontSizePt: number;
      bold?: boolean;
      colorHex: string;
      fontFace: string;
      align?: 'l' | 'ctr' | 'r';
      spaceAfterPt?: number;
      bulletChar?: string;
    }>;
    fillHex?: string;
    borderHex?: string;
    rounded?: boolean;
    valign?: 't' | 'ctr' | 'b';
  }
): string {
  const id = sb.nextId();
  const prst = opts.rounded ? 'roundRect' : 'rect';
  const fillXml = opts.fillHex
    ? `<a:solidFill><a:srgbClr val="${hex6(opts.fillHex)}"/></a:solidFill>`
    : '<a:noFill/>';
  const lnXml = opts.borderHex
    ? `<a:ln w="12700"><a:solidFill><a:srgbClr val="${hex6(opts.borderHex)}"/></a:solidFill></a:ln>`
    : '<a:ln><a:noFill/></a:ln>';

  const pXml = opts.paragraphs
    .map((p) => {
      const algn = p.align ? ` algn="${p.align}"` : '';
      const spcAft = p.spaceAfterPt ? `<a:spcAft><a:spcPts val="${Math.round(p.spaceAfterPt * 100)}"/></a:spcAft>` : '';
      const content = p.bulletChar ? `${p.bulletChar}  ${p.text}` : p.text;
      return `<a:p><a:pPr${algn}>${spcAft}</a:pPr><a:r><a:rPr lang="en-US" sz="${Math.round(
        p.fontSizePt * 100
      )}" b="${p.bold ? '1' : '0'}" dirty="0"><a:solidFill><a:srgbClr val="${hex6(
        p.colorHex
      )}"/></a:solidFill><a:latin typeface="${xmlEsc(p.fontFace)}"/></a:rPr><a:t>${xmlEsc(
        content
      )}</a:t></a:r></a:p>`;
    })
    .join('');

  return `<p:sp>
    <p:nvSpPr><p:cNvPr id="${id}" name="TextBox ${id}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>
    <p:spPr>
      <a:xfrm><a:off x="${emu(opts.x)}" y="${emu(opts.y)}"/><a:ext cx="${emu(opts.w)}" cy="${emu(opts.h)}"/></a:xfrm>
      <a:prstGeom prst="${prst}"><a:avLst/></a:prstGeom>
      ${fillXml}${lnXml}
    </p:spPr>
    <p:txBody>
      <a:bodyPr wrap="square" lIns="${emu(0.12)}" tIns="${emu(0.08)}" rIns="${emu(0.12)}" bIns="${emu(0.08)}" anchor="${opts.valign ?? 't'}"/>
      <a:lstStyle/>
      ${pXml}
    </p:txBody>
  </p:sp>`;
}

function makeRectShape(
  sb: ShapeBuilder,
  x: number,
  y: number,
  w: number,
  h: number,
  fillHex: string,
  rounded = false
): string {
  const id = sb.nextId();
  return `<p:sp>
    <p:nvSpPr><p:cNvPr id="${id}" name="Shape ${id}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
    <p:spPr>
      <a:xfrm><a:off x="${emu(x)}" y="${emu(y)}"/><a:ext cx="${emu(w)}" cy="${emu(h)}"/></a:xfrm>
      <a:prstGeom prst="${rounded ? 'roundRect' : 'rect'}"><a:avLst/></a:prstGeom>
      <a:solidFill><a:srgbClr val="${hex6(fillHex)}"/></a:solidFill>
      <a:ln><a:noFill/></a:ln>
    </p:spPr>
  </p:sp>`;
}

function makePictureShape(
  sb: ShapeBuilder,
  relId: string,
  x: number,
  y: number,
  w: number,
  h: number
): string {
  const id = sb.nextId();
  return `<p:pic>
    <p:nvPicPr><p:cNvPr id="${id}" name="Image ${id}"/><p:cNvPicPr><a:picLocks noChangeAspect="0"/></p:cNvPicPr><p:nvPr/></p:nvPicPr>
    <p:blipFill><a:blip r:embed="${relId}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>
    <p:spPr>
      <a:xfrm><a:off x="${emu(x)}" y="${emu(y)}"/><a:ext cx="${emu(w)}" cy="${emu(h)}"/></a:xfrm>
      <a:prstGeom prst="roundRect"><a:avLst/></a:prstGeom>
    </p:spPr>
  </p:pic>`;
}

// ── Image Fetching / Rasterization to PNG Bytes ─────────────────────────────

async function resolveImageAsPng(url: string): Promise<Uint8Array | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = window.setTimeout(() => resolve(null), 5000);
    img.onload = () => {
      window.clearTimeout(timer);
      try {
        const w = Math.min(1280, img.naturalWidth || 960);
        const h = Math.min(960, img.naturalHeight || 720);
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(16, w);
        canvas.height = Math.max(16, h);
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(null);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/png');
        const base64 = dataUrl.split(',')[1] ?? '';
        const bin = atob(base64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        resolve(bytes);
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

// ── Slide XML Builder ───────────────────────────────────────────────────────

function buildSlideXml(
  deck: SlideDeckDocument,
  slide: SlideItem,
  index: number,
  total: number,
  tpl: SlideTemplateSpec,
  imageRelId?: string,
  logoRelId?: string
): string {
  let shapeId = 2;
  const sb: ShapeBuilder = { nextId: () => shapeId++ };
  const displayFont = firstFontName(tpl.displayFont);
  const bodyFont = firstFontName(tpl.bodyFont);
  const borderHex = tpl.isDark ? '2D3748' : 'D8DEE9';
  const shapes: string[] = [];

  // Top subtle accent bar matching architectural motif
  shapes.push(makeRectShape(sb, 0, 0, 13.333, 0.06, tpl.accent));

  // Optional brand logo top-right
  if (logoRelId) {
    shapes.push(makePictureShape(sb, logoRelId, 11.7, 0.28, 1.05, 0.42));
  }

  if (slide.layout === 'title') {
    const hasImg = Boolean(imageRelId);
    const textW = hasImg ? 6.6 : 11.2;

    if (slide.kicker) {
      shapes.push(
        makeTextBox(sb, {
          x: 0.78,
          y: 1.55,
          w: textW,
          h: 0.45,
          paragraphs: [
            { text: slide.kicker, fontSizePt: 14, bold: true, colorHex: tpl.accent, fontFace: bodyFont },
          ],
        })
      );
    }

    shapes.push(
      makeTextBox(sb, {
        x: 0.78,
        y: 2.05,
        w: textW,
        h: 1.8,
        paragraphs: [
          {
            text: slide.title,
            fontSizePt: hasImg ? 36 : 42,
            bold: true,
            colorHex: tpl.titleColor,
            fontFace: displayFont,
          },
        ],
      })
    );

    shapes.push(makeRectShape(sb, 0.85, 3.92, 1.1, 0.06, tpl.accent));

    if (slide.subtitle) {
      shapes.push(
        makeTextBox(sb, {
          x: 0.78,
          y: 4.18,
          w: textW,
          h: 1.25,
          paragraphs: [
            { text: slide.subtitle, fontSizePt: 18, colorHex: tpl.textColor, fontFace: bodyFont },
          ],
        })
      );
    }

    if (imageRelId) {
      shapes.push(makePictureShape(sb, imageRelId, 7.75, 1.25, 4.8, 4.7));
    }
  } else {
    // Standard content slide header
    let bodyY = 1.65;
    if (slide.kicker) {
      shapes.push(
        makeTextBox(sb, {
          x: 0.78,
          y: 0.46,
          w: 10.6,
          h: 0.35,
          paragraphs: [
            { text: slide.kicker, fontSizePt: 12, bold: true, colorHex: tpl.accent, fontFace: bodyFont },
          ],
        })
      );
    }

    shapes.push(
      makeTextBox(sb, {
        x: 0.78,
        y: 0.8,
        w: 11.4,
        h: 0.75,
        paragraphs: [
          { text: slide.title, fontSizePt: 27, bold: true, colorHex: tpl.titleColor, fontFace: displayFont },
        ],
      })
    );

    if (slide.subtitle) {
      shapes.push(
        makeTextBox(sb, {
          x: 0.78,
          y: 1.48,
          w: 11.4,
          h: 0.45,
          paragraphs: [
            { text: slide.subtitle, fontSizePt: 14, colorHex: tpl.mutedColor, fontFace: bodyFont },
          ],
        })
      );
      bodyY = 2.02;
    }

    // Layout-specific native editable bodies
    if (slide.layout === 'metrics' && slide.metrics && slide.metrics.length > 0) {
      const count = Math.min(4, slide.metrics.length);
      const gap = 0.28;
      const cardW = (11.77 - gap * (count - 1)) / count;
      slide.metrics.slice(0, 4).forEach((m, i) => {
        const cx = 0.78 + i * (cardW + gap);
        shapes.push(
          makeTextBox(sb, {
            x: cx,
            y: bodyY + 0.2,
            w: cardW,
            h: 2.9,
            fillHex: tpl.surface,
            borderHex,
            rounded: true,
            paragraphs: [
              { text: m.value, fontSizePt: 34, bold: true, colorHex: tpl.titleColor, fontFace: displayFont, spaceAfterPt: 12 },
              { text: m.label, fontSizePt: 14, bold: true, colorHex: tpl.accent, fontFace: bodyFont, spaceAfterPt: 6 },
              ...(m.detail
                ? [{ text: m.detail, fontSizePt: 12, colorHex: tpl.mutedColor, fontFace: bodyFont }]
                : []),
            ],
          })
        );
      });
    } else if (slide.layout === 'two-column' && slide.columns) {
      const colW = 5.72;
      slide.columns.forEach((col, ci) => {
        const cx = 0.78 + ci * (colW + 0.33);
        shapes.push(
          makeTextBox(sb, {
            x: cx,
            y: bodyY,
            w: colW,
            h: 4.35,
            fillHex: tpl.surface,
            borderHex,
            rounded: true,
            paragraphs: [
              {
                text: col.heading,
                fontSizePt: 16,
                bold: true,
                colorHex: ci === 0 ? tpl.mutedColor : tpl.accent,
                fontFace: displayFont,
                spaceAfterPt: 12,
              },
              ...col.points.map((pt) => ({
                text: pt,
                fontSizePt: 13.5,
                colorHex: tpl.textColor,
                fontFace: bodyFont,
                bulletChar: '•',
                spaceAfterPt: 8,
              })),
            ],
          })
        );
      });
    } else if (slide.layout === 'timeline' && slide.timeline && slide.timeline.length > 0) {
      const steps = slide.timeline.slice(0, 5);
      const gap = 0.22;
      const stepW = (11.77 - gap * (steps.length - 1)) / steps.length;
      steps.forEach((st, i) => {
        const sx = 0.78 + i * (stepW + gap);
        shapes.push(
          makeTextBox(sb, {
            x: sx,
            y: bodyY,
            w: stepW,
            h: 0.4,
            paragraphs: [
              { text: st.phase, fontSizePt: 12, bold: true, colorHex: tpl.accent, fontFace: bodyFont },
            ],
          })
        );
        shapes.push(
          makeTextBox(sb, {
            x: sx,
            y: bodyY + 0.45,
            w: stepW,
            h: 3.65,
            fillHex: tpl.surface,
            borderHex,
            rounded: true,
            paragraphs: [
              { text: st.title, fontSizePt: 14.5, bold: true, colorHex: tpl.titleColor, fontFace: displayFont, spaceAfterPt: 10 },
              { text: st.detail, fontSizePt: 12, colorHex: tpl.textColor, fontFace: bodyFont },
            ],
          })
        );
      });
    } else if (slide.layout === 'comparison' && slide.comparison) {
      const comp = slide.comparison;
      const rows = comp.rows.slice(0, 6);
      const rowH = Math.min(0.62, 3.6 / Math.max(1, rows.length));
      // Header bar
      shapes.push(
        makeTextBox(sb, {
          x: 0.78,
          y: bodyY,
          w: 3.2,
          h: 0.55,
          fillHex: tpl.surface,
          borderHex,
          paragraphs: [{ text: 'Dimension', fontSizePt: 12.5, bold: true, colorHex: tpl.mutedColor, fontFace: bodyFont }],
        })
      );
      shapes.push(
        makeTextBox(sb, {
          x: 3.98,
          y: bodyY,
          w: 4.28,
          h: 0.55,
          fillHex: tpl.surface,
          borderHex,
          paragraphs: [{ text: comp.leftHeader, fontSizePt: 12.5, bold: true, colorHex: tpl.titleColor, fontFace: bodyFont }],
        })
      );
      shapes.push(
        makeTextBox(sb, {
          x: 8.26,
          y: bodyY,
          w: 4.29,
          h: 0.55,
          fillHex: tpl.surface,
          borderHex,
          paragraphs: [{ text: comp.rightHeader, fontSizePt: 12.5, bold: true, colorHex: tpl.accent, fontFace: bodyFont }],
        })
      );
      rows.forEach((r, idx) => {
        const ry = bodyY + 0.58 + idx * rowH;
        shapes.push(
          makeTextBox(sb, {
            x: 0.78,
            y: ry,
            w: 3.2,
            h: rowH,
            borderHex,
            paragraphs: [{ text: r.label, fontSizePt: 12, bold: true, colorHex: tpl.titleColor, fontFace: bodyFont }],
          })
        );
        shapes.push(
          makeTextBox(sb, {
            x: 3.98,
            y: ry,
            w: 4.28,
            h: rowH,
            borderHex,
            paragraphs: [{ text: r.left, fontSizePt: 12, colorHex: tpl.mutedColor, fontFace: bodyFont }],
          })
        );
        shapes.push(
          makeTextBox(sb, {
            x: 8.26,
            y: ry,
            w: 4.29,
            h: rowH,
            borderHex,
            paragraphs: [{ text: r.right, fontSizePt: 12, colorHex: tpl.textColor, fontFace: bodyFont }],
          })
        );
      });
    } else if (slide.layout === 'quote' && slide.quote) {
      shapes.push(
        makeTextBox(sb, {
          x: 0.78,
          y: bodyY + 0.2,
          w: 11.77,
          h: 3.9,
          fillHex: tpl.surface,
          borderHex,
          rounded: true,
          valign: 'ctr',
          paragraphs: [
            { text: `“${slide.quote.text}”`, fontSizePt: 22, bold: false, colorHex: tpl.titleColor, fontFace: displayFont, spaceAfterPt: 18 },
            {
              text: `${slide.quote.author}${slide.quote.role ? ` — ${slide.quote.role}` : ''}`,
              fontSizePt: 13.5,
              bold: true,
              colorHex: tpl.accent,
              fontFace: bodyFont,
            },
          ],
        })
      );
    } else if (slide.layout === 'chart' && slide.chart && slide.chart.data.length > 0) {
      // Native editable PowerPoint shape-based data visualization (bars + labels)
      const data = slide.chart.data.slice(0, 8);
      const maxVal = Math.max(...data.map((d) => Math.max(0, d.value)), 1);
      shapes.push(
        makeTextBox(sb, {
          x: 0.78,
          y: bodyY,
          w: 11.77,
          h: 0.42,
          paragraphs: [
            {
              text: `${slide.chart.title || 'Data Summary'}${slide.chart.unit ? ` (${slide.chart.unit})` : ''}`,
              fontSizePt: 13.5,
              bold: true,
              colorHex: tpl.titleColor,
              fontFace: displayFont,
            },
          ],
        })
      );
      const rowH = Math.min(0.56, 3.65 / Math.max(1, data.length));
      data.forEach((d, i) => {
        const ry = bodyY + 0.55 + i * rowH;
        const barW = Math.max(0.25, (Math.max(0, d.value) / maxVal) * 7.6);
        shapes.push(
          makeTextBox(sb, {
            x: 0.78,
            y: ry,
            w: 2.35,
            h: rowH - 0.08,
            valign: 'ctr',
            paragraphs: [{ text: d.label, fontSizePt: 12.5, bold: true, colorHex: tpl.textColor, fontFace: bodyFont }],
          })
        );
        shapes.push(
          makeRectShape(
            sb,
            3.2,
            ry + 0.08,
            barW,
            Math.max(0.24, rowH - 0.22),
            d.color || (i % 2 === 0 ? tpl.accent : tpl.accentSecondary),
            true
          )
        );
        shapes.push(
          makeTextBox(sb, {
            x: 3.3 + barW,
            y: ry,
            w: 1.5,
            h: rowH - 0.08,
            valign: 'ctr',
            paragraphs: [
              {
                text: `${d.value}${slide.chart?.unit || ''}`,
                fontSizePt: 12.5,
                bold: true,
                colorHex: tpl.titleColor,
                fontFace: bodyFont,
              },
            ],
          })
        );
      });
    } else {
      // Bullets / Visual / Closing (supports optional split image)
      const hasImg = Boolean(imageRelId);
      const textW = hasImg ? 6.2 : 11.77;
      const textX = hasImg && slide.image?.position === 'left' ? 6.35 : 0.78;
      const imgX = hasImg && slide.image?.position === 'left' ? 0.78 : 7.35;

      const paras = (slide.bullets ?? []).map((b, i) => ({
        text: b,
        fontSizePt: hasImg ? 15 : 16.5,
        colorHex: tpl.textColor,
        fontFace: bodyFont,
        bulletChar: `${String(i + 1).padStart(2, '0')}`,
        spaceAfterPt: 12,
      }));
      if (slide.callout) {
        paras.push({
          text: slide.callout,
          fontSizePt: 13.5,
          colorHex: tpl.accent,
          fontFace: bodyFont,
          bulletChar: '→',
          spaceAfterPt: 4,
        });
      }
      if (paras.length > 0) {
        shapes.push(
          makeTextBox(sb, {
            x: textX,
            y: bodyY,
            w: textW,
            h: 4.5,
            paragraphs: paras,
          })
        );
      }
      if (imageRelId) {
        shapes.push(makePictureShape(sb, imageRelId, imgX, bodyY, 5.2, 4.35));
      }
    }
  }

  // Subtle footer + slide counter
  const footerLeft = slide.citation || deck.brand?.footerText || deck.brand?.companyName || deck.title;
  shapes.push(
    makeTextBox(sb, {
      x: 0.78,
      y: 6.9,
      w: 9.2,
      h: 0.4,
      paragraphs: [{ text: footerLeft, fontSizePt: 10, colorHex: tpl.mutedColor, fontFace: bodyFont }],
    })
  );
  shapes.push(
    makeTextBox(sb, {
      x: 10.6,
      y: 6.9,
      w: 1.95,
      h: 0.4,
      paragraphs: [
        {
          text: `${String(index + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`,
          fontSizePt: 10,
          colorHex: tpl.mutedColor,
          fontFace: bodyFont,
          align: 'r',
        },
      ],
    })
  );

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:bg><p:bgPr><a:solidFill><a:srgbClr val="${hex6(tpl.bg)}"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>
      ${shapes.join('\n')}
    </p:spTree>
  </p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:sld>`;
}

function buildNotesSlideXml(notes: string): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:notes xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr/>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="2" name="Notes Placeholder"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr>
        <p:spPr/>
        <p:txBody>
          <a:bodyPr/><a:lstStyle/>
          <a:p><a:r><a:rPr lang="en-US" dirty="0"/><a:t>${xmlEsc(notes)}</a:t></a:r></a:p>
        </p:txBody>
      </p:sp>
    </p:spTree>
  </p:cSld>
</p:notes>`;
}

function safeFilename(title: string, ext: string): string {
  const slug =
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 56) || 'lumina-presentation';
  return `${slug}.${ext}`;
}

export async function exportSlideDeckToPptx(
  deck: SlideDeckDocument,
  onProgress?: (current: number, total: number) => void
): Promise<void> {
  const enc = new TextEncoder();
  const tpl = resolveSlideTemplate(deck.templateId, deck.brand);
  const entries: ZipEntry[] = [];
  const addText = (path: string, xml: string) => entries.push({ path, data: enc.encode(xml) });

  let mediaCounter = 1;
  let brandLogoPath: string | null = null;
  if (deck.brand?.logoUrl) {
    const logoBytes = await resolveImageAsPng(deck.brand.logoUrl);
    if (logoBytes) {
      brandLogoPath = `ppt/media/image${mediaCounter++}.png`;
      entries.push({ path: brandLogoPath, data: logoBytes });
    }
  }

  const contentTypeOverrides: string[] = [
    '<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>',
    '<Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>',
    '<Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>',
    '<Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>',
  ];

  const total = deck.slides.length;
  for (let i = 0; i < total; i++) {
    onProgress?.(i + 1, total);
    const slide = deck.slides[i];
    const slideNum = i + 1;

    const slideRels: string[] = [
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>',
    ];
    let nextRel = 2;

    let imageRelId: string | undefined;
    if (slide.image?.url) {
      const imgBytes = await resolveImageAsPng(slide.image.url);
      if (imgBytes) {
        const mediaName = `image${mediaCounter++}.png`;
        entries.push({ path: `ppt/media/${mediaName}`, data: imgBytes });
        imageRelId = `rId${nextRel++}`;
        slideRels.push(
          `<Relationship Id="${imageRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/${mediaName}"/>`
        );
      }
    }

    let logoRelId: string | undefined;
    if (brandLogoPath) {
      logoRelId = `rId${nextRel++}`;
      const logoFile = brandLogoPath.split('/').pop();
      slideRels.push(
        `<Relationship Id="${logoRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/${logoFile}"/>`
      );
    }

    if (slide.notes?.trim()) {
      const notesRelId = `rId${nextRel++}`;
      slideRels.push(
        `<Relationship Id="${notesRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide" Target="../notesSlides/notesSlide${slideNum}.xml"/>`
      );
      addText(`ppt/notesSlides/notesSlide${slideNum}.xml`, buildNotesSlideXml(slide.notes.trim()));
      addText(
        `ppt/notesSlides/_rels/notesSlide${slideNum}.xml.rels`,
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="../slides/slide${slideNum}.xml"/>
</Relationships>`
      );
      contentTypeOverrides.push(
        `<Override PartName="/ppt/notesSlides/notesSlide${slideNum}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.notesSlide+xml"/>`
      );
    }

    addText(
      `ppt/slides/slide${slideNum}.xml`,
      buildSlideXml(deck, slide, i, total, tpl, imageRelId, logoRelId)
    );
    addText(
      `ppt/slides/_rels/slide${slideNum}.xml.rels`,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${slideRels.join('')}</Relationships>`
    );
    contentTypeOverrides.push(
      `<Override PartName="/ppt/slides/slide${slideNum}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`
    );
  }

  // Root package boilerplate
  addText(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="png" ContentType="image/png"/>
  ${contentTypeOverrides.join('\n  ')}
</Types>`
  );

  addText(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>
</Relationships>`
  );

  const sldIdLst = deck.slides
    .map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 2}"/>`)
    .join('');

  addText(
    'ppt/presentation.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>
  <p:sldIdLst>${sldIdLst}</p:sldIdLst>
  <p:sldSz cx="${SLIDE_W}" cy="${SLIDE_H}"/>
  <p:notesSz cx="${SLIDE_H}" cy="${SLIDE_W}"/>
</p:presentation>`
  );

  const presRels = [
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>',
    ...deck.slides.map(
      (_, i) =>
        `<Relationship Id="rId${i + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${i + 1}.xml"/>`
    ),
  ];

  addText(
    'ppt/_rels/presentation.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${presRels.join('')}</Relationships>`
  );

  addText(
    'ppt/slideMasters/slideMaster1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>
  <p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>
  <p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>
</p:sldMaster>`
  );

  addText(
    'ppt/slideMasters/_rels/slideMaster1.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/>
</Relationships>`
  );

  addText(
    'ppt/slideLayouts/slideLayout1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank">
  <p:cSld name="Blank"><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>
</p:sldLayout>`
  );

  addText(
    'ppt/slideLayouts/_rels/slideLayout1.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/>
</Relationships>`
  );

  addText(
    'ppt/theme/theme1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Lumina Theme">
  <a:themeElements>
    <a:clrScheme name="Lumina">
      <a:dk1><a:srgbClr val="${hex6(tpl.titleColor)}"/></a:dk1>
      <a:lt1><a:srgbClr val="${hex6(tpl.bg)}"/></a:lt1>
      <a:dk2><a:srgbClr val="${hex6(tpl.textColor)}"/></a:dk2>
      <a:lt2><a:srgbClr val="${hex6(tpl.surface)}"/></a:lt2>
      <a:accent1><a:srgbClr val="${hex6(tpl.accent)}"/></a:accent1>
      <a:accent2><a:srgbClr val="${hex6(tpl.accentSecondary)}"/></a:accent2>
      <a:accent3><a:srgbClr val="10B981"/></a:accent3>
      <a:accent4><a:srgbClr val="F59E0B"/></a:accent4>
      <a:accent5><a:srgbClr val="6366F1"/></a:accent5>
      <a:accent6><a:srgbClr val="EC4899"/></a:accent6>
      <a:hlink><a:srgbClr val="${hex6(tpl.accent)}"/></a:hlink>
      <a:folHlink><a:srgbClr val="${hex6(tpl.mutedColor)}"/></a:folHlink>
    </a:clrScheme>
    <a:fontScheme name="Lumina">
      <a:majorFont><a:latin typeface="${xmlEsc(firstFontName(tpl.displayFont))}"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont>
      <a:minorFont><a:latin typeface="${xmlEsc(firstFontName(tpl.bodyFont))}"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont>
    </a:fontScheme>
    <a:fmtScheme name="Lumina"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst><a:lnStyleLst><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme>
  </a:themeElements>
</a:theme>`
  );

  const zipBytes = buildStoredZip(entries);
  const copy = new Uint8Array(zipBytes.length);
  copy.set(zipBytes);
  const blob = new Blob([copy.buffer], {
    type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeFilename(deck.title, 'pptx');
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}
