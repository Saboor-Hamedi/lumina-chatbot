import { resolveSlideTemplate } from '../data/slideTemplates';
import { buildOoxmlSceneSlideXml } from './ooxmlPptxSerializer';
import type {
  SlideChartSpec,
  SlideDeckDocument,
  SlideItem,
  SlideOverlayElement,
  SlideTemplateSpec,
} from '../slideTypes';

/**
 * Pure zero-dependency ECMA-376 OOXML PowerPoint (.pptx) generator.
 * Produces strictly validated, natively editable 16:9 PowerPoint decks
 * (complete with slideMaster, slideLayout, 3-entry theme fmtScheme,
 * notesMaster + notesSlides, presProps, viewProps, tableStyles, docProps,
 * editable text boxes, KPI cards, timelines, tables, data bar charts,
 * quiz/dialogue/code/diagram layouts, brand accents, and embedded PNGs)
 * compatible with Microsoft PowerPoint (Windows/Mac/Web), Keynote,
 * Google Slides, and LibreOffice Impress.
 */

const SLIDE_W = 12_192_000; // 13.333 in (16:9 widescreen EMU)
const SLIDE_H = 6_858_000; // 7.5 in EMU
const IN = 914_400; // EMU per inch

function emu(inches: number): number {
  return Math.max(0, Math.round(inches * IN));
}

function xmlEsc(str: string): string {
  // Strip XML 1.0 illegal control characters before escaping entities
  return String(str ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function hex6(color: string, fallback = '1E293B'): string {
  const clean = String(color ?? '').replace('#', '').trim();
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
  const first = String(fontStack ?? '').split(',')[0]?.replace(/['"]/g, '').trim();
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

export interface ZipEntry {
  path: string;
  data: Uint8Array;
}

export function buildStoredZip(entries: ZipEntry[]): Uint8Array {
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
    lv.setUint16(4, 20, true); // version needed 2.0
    lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lv.setUint16(8, 0, true); // stored (no compression)
    lv.setUint16(10, 0x5421, true); // mod time (matches central header)
    lv.setUint16(12, 0x5421, true); // mod date (matches central header)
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
    cv.setUint16(4, 20, true); // version made by
    cv.setUint16(6, 20, true); // version needed
    cv.setUint16(8, 0x0800, true); // UTF-8 filename flag
    cv.setUint16(10, 0, true); // stored
    cv.setUint16(12, 0x5421, true); // mod time (matches local header)
    cv.setUint16(14, 0x5421, true); // mod date (matches local header)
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
  rtl: boolean;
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

  const safeParas =
    opts.paragraphs.length > 0
      ? opts.paragraphs
      : [{ text: ' ', fontSizePt: 12, colorHex: '1E293B', fontFace: 'Calibri' }];

  const pXml = safeParas
    .map((p) => {
      const algnVal = p.align ?? (sb.rtl ? 'r' : undefined);
      const rtlAttr = sb.rtl ? ' rtl="1"' : '';
      const algnAttr = algnVal ? ` algn="${algnVal}"` : '';
      const spcAft =
        p.spaceAfterPt && p.spaceAfterPt > 0
          ? `<a:spcAft><a:spcPts val="${Math.round(p.spaceAfterPt * 100)}"/></a:spcAft>`
          : '';
      const lnSpc = '<a:lnSpc><a:spcPct val="118000"/></a:lnSpc>';
      const pPr = `<a:pPr${algnAttr}${rtlAttr}>${lnSpc}${spcAft}</a:pPr>`;
      const content = p.bulletChar ? `${p.bulletChar}  ${p.text}` : p.text;
      const sz = Math.max(800, Math.min(9600, Math.round(p.fontSizePt * 100)));
      const bAttr = p.bold ? ' b="1"' : '';
      const face = xmlEsc(p.fontFace);
      return `<a:p>${pPr}<a:r><a:rPr lang="en-US" sz="${sz}"${bAttr} dirty="0"><a:solidFill><a:srgbClr val="${hex6(
        p.colorHex
      )}"/></a:solidFill><a:latin typeface="${face}"/><a:ea typeface="${face}"/><a:cs typeface="${face}"/></a:rPr><a:t>${xmlEsc(
        content
      )}</a:t></a:r><a:endParaRPr lang="en-US" sz="${sz}" dirty="0"/></a:p>`;
    })
    .join('');

  const padX = opts.fillHex ? emu(0.22) : emu(0.1);
  const padY = opts.fillHex ? emu(0.18) : emu(0.06);

  return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="TextBox ${id}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${emu(
    opts.x
  )}" y="${emu(opts.y)}"/><a:ext cx="${emu(opts.w)}" cy="${emu(
    opts.h
  )}"/></a:xfrm><a:prstGeom prst="${prst}"><a:avLst/></a:prstGeom>${fillXml}${lnXml}</p:spPr><p:txBody><a:bodyPr wrap="square" rtlCol="${
    sb.rtl ? '1' : '0'
  }" lIns="${padX}" tIns="${padY}" rIns="${padX}" bIns="${padY}" anchor="${
    opts.valign ?? 't'
  }"><a:normAutofit fontScale="85000" lnSpcReduction="10000"/></a:bodyPr><a:lstStyle/>${pXml}</p:txBody></p:sp>`;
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
  return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Shape ${id}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${emu(
    x
  )}" y="${emu(y)}"/><a:ext cx="${emu(w)}" cy="${emu(
    h
  )}"/></a:xfrm><a:prstGeom prst="${
    rounded ? 'roundRect' : 'rect'
  }"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="${hex6(
    fillHex
  )}"/></a:solidFill><a:ln><a:noFill/></a:ln></p:spPr></p:sp>`;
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
  return `<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="Image ${id}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="${relId}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="${emu(
    x
  )}" y="${emu(y)}"/><a:ext cx="${emu(w)}" cy="${emu(
    h
  )}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`;
}

function makeArrowShape(
  sb: ShapeBuilder,
  x: number,
  y: number,
  w: number,
  h: number,
  fillHex: string
): string {
  const id = sb.nextId();
  return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Arrow ${id}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${emu(
    x
  )}" y="${emu(y)}"/><a:ext cx="${emu(w)}" cy="${emu(
    h
  )}"/></a:xfrm><a:prstGeom prst="rightArrow"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="${hex6(
    fillHex
  )}"/></a:solidFill><a:ln><a:noFill/></a:ln></p:spPr></p:sp>`;
}

function makeNativeTableGraphicFrame(
  sb: ShapeBuilder,
  headers: string[],
  rows: string[][],
  x: number,
  y: number,
  w: number,
  h: number,
  tpl: SlideTemplateSpec,
  borderHex: string,
  bodyFont: string
): string {
  const id = sb.nextId();
  const safeHeaders = headers.length > 0 ? headers : ['Column 1', 'Column 2'];
  const colCount = safeHeaders.length;
  const colW = Math.round(emu(w) / colCount);
  const totalRows = 1 + rows.length;
  const rowH = Math.max(emu(0.38), Math.round(emu(h) / Math.max(2, totalRows)));

  const gridColsXml = safeHeaders.map(() => `<a:gridCol w="${colW}"/>`).join('');

  const borderXml = `<a:lnL w="9525"><a:solidFill><a:srgbClr val="${hex6(borderHex)}"/></a:solidFill></a:lnL><a:lnR w="9525"><a:solidFill><a:srgbClr val="${hex6(borderHex)}"/></a:solidFill></a:lnR><a:lnT w="9525"><a:solidFill><a:srgbClr val="${hex6(borderHex)}"/></a:solidFill></a:lnT><a:lnB w="9525"><a:solidFill><a:srgbClr val="${hex6(borderHex)}"/></a:solidFill></a:lnB>`;

  const buildCell = (text: string, isHeader: boolean, isAltRow: boolean) => {
    const fill = isHeader
      ? hex6(tpl.accent)
      : isAltRow
        ? hex6(tpl.surface)
        : hex6(tpl.bgSecondary || tpl.bg);
    const textColor = isHeader ? hex6(tpl.accentText || 'FFFFFF') : hex6(tpl.textColor);
    const sz = isHeader ? 1200 : 1100;
    const face = xmlEsc(bodyFont);
    const rtlAttr = sb.rtl ? ' rtl="1" algn="r"' : '';
    return `<a:tc><a:txBody><a:bodyPr wrap="square"/><a:lstStyle/><a:p><a:pPr${rtlAttr}/><a:r><a:rPr lang="en-US" sz="${sz}"${
      isHeader ? ' b="1"' : ''
    } dirty="0"><a:solidFill><a:srgbClr val="${textColor}"/></a:solidFill><a:latin typeface="${face}"/><a:ea typeface="${face}"/><a:cs typeface="${face}"/></a:rPr><a:t>${xmlEsc(
      text || ' '
    )}</a:t></a:r><a:endParaRPr lang="en-US" sz="${sz}" dirty="0"/></a:p></a:txBody><a:tcPr marL="91440" marR="91440" marT="54864" marB="54864" anchor="ctr">${borderXml}<a:solidFill><a:srgbClr val="${fill}"/></a:solidFill></a:tcPr></a:tc>`;
  };

  const headerRowXml = `<a:tr h="${Math.round(rowH * 1.08)}">${safeHeaders
    .map((hd) => buildCell(hd, true, false))
    .join('')}</a:tr>`;
  const bodyRowsXml = rows
    .slice(0, 10)
    .map(
      (r, rIdx) =>
        `<a:tr h="${rowH}">${safeHeaders
          .map((_, ci) => buildCell(r[ci] ?? '', false, rIdx % 2 === 1))
          .join('')}</a:tr>`
    )
    .join('');

  return `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${id}" name="Table ${id}"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="${emu(
    x
  )}" y="${emu(y)}"/><a:ext cx="${emu(w)}" cy="${emu(
    h
  )}"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr firstRow="1" bandRow="1"/><a:tblGrid>${gridColsXml}</a:tblGrid>${headerRowXml}${bodyRowsXml}</a:tbl></a:graphicData></a:graphic></p:graphicFrame>`;
}

function makeChartGraphicFrame(
  sb: ShapeBuilder,
  chartRelId: string,
  x: number,
  y: number,
  w: number,
  h: number
): string {
  const id = sb.nextId();
  return `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${id}" name="Chart ${id}"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="${emu(
    x
  )}" y="${emu(y)}"/><a:ext cx="${emu(w)}" cy="${emu(
    h
  )}"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:id="${chartRelId}"/></a:graphicData></a:graphic></p:graphicFrame>`;
}

function buildChartXml(chart: SlideChartSpec, tpl: SlideTemplateSpec): string {
  const data = chart.data.slice(0, 10);
  const accentHex = hex6(tpl.accent, '2563EB');
  const accent2Hex = hex6(tpl.accentSecondary, '0EA5E9');
  const titleHex = hex6(tpl.titleColor, '0F172A');
  const mutedHex = hex6(tpl.mutedColor, '64748B');
  const surfaceHex = hex6(tpl.surface, 'FFFFFF');
  const chartTitle = `${chart.title || 'Data Overview'}${chart.unit ? ` (${chart.unit})` : ''}`;
  const bodyFont = xmlEsc(firstFontName(tpl.bodyFont));

  const catPts = data
    .map((d, i) => `<c:pt idx="${i}"><c:v>${xmlEsc(d.label)}</c:v></c:pt>`)
    .join('');
  const valPts = data
    .map((d, i) => `<c:pt idx="${i}"><c:v>${Number.isFinite(d.value) ? d.value : 0}</c:v></c:pt>`)
    .join('');

  const palette = [accentHex, accent2Hex, '10B981', 'F59E0B', '6366F1', 'EC4899', '14B8A6', '8B5CF6'];
  const dPtXml = data
    .map(
      (d, i) =>
        `<c:dPt><c:idx val="${i}"/><c:spPr><a:solidFill><a:srgbClr val="${hex6(
          d.color || palette[i % palette.length],
          accentHex
        )}"/></a:solidFill></c:spPr></c:dPt>`
    )
    .join('');

  const seriesXml = `<c:ser><c:idx val="0"/><c:order val="0"/><c:tx><c:v>${xmlEsc(
    chart.title || 'Series 1'
  )}</c:v></c:tx><c:spPr><a:solidFill><a:srgbClr val="${accentHex}"/></a:solidFill><a:ln w="28575"><a:solidFill><a:srgbClr val="${accentHex}"/></a:solidFill></a:ln></c:spPr>${
    chart.type === 'donut' || chart.type === 'bar' || chart.type === 'horizontal-bar' ? dPtXml : ''
  }<c:dLbls><c:showLegendKey val="0"/><c:showVal val="1"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="${
    chart.type === 'donut' ? '1' : '0'
  }"/><c:showBubbleSize val="0"/></c:dLbls><c:cat><c:strLit><c:ptCount val="${
    data.length
  }"/>${catPts}</c:strLit></c:cat><c:val><c:numLit><c:formatCode>General</c:formatCode><c:ptCount val="${
    data.length
  }"/>${valPts}</c:numLit></c:val>${
    chart.type === 'line' ? '<c:smooth val="1"/>' : ''
  }</c:ser>`;

  const axesXml = `<c:catAx><c:axId val="1001"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="${
    chart.type === 'horizontal-bar' ? 'l' : 'b'
  }"/><c:tickLblPos val="nextTo"/><c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="1000"><a:solidFill><a:srgbClr val="${mutedHex}"/></a:solidFill><a:latin typeface="${bodyFont}"/></a:defRPr></a:pPr><a:endParaRPr lang="en-US"/></a:p></c:txPr><c:crossAx val="1002"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/></c:catAx><c:valAx><c:axId val="1002"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="${
    chart.type === 'horizontal-bar' ? 'b' : 'l'
  }"/><c:majorGridlines><c:spPr><a:ln w="6350"><a:solidFill><a:srgbClr val="${mutedHex}"/></a:solidFill></a:ln></c:spPr></c:majorGridlines><c:numFmt formatCode="General" sourceLinked="1"/><c:tickLblPos val="nextTo"/><c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="1000"><a:solidFill><a:srgbClr val="${mutedHex}"/></a:solidFill><a:latin typeface="${bodyFont}"/></a:defRPr></a:pPr><a:endParaRPr lang="en-US"/></a:p></c:txPr><c:crossAx val="1001"/><c:crosses val="autoZero"/><c:crossBetween val="between"/></c:valAx>`;

  let plotInnerXml = '';
  if (chart.type === 'donut') {
    plotInnerXml = `<c:doughnutChart><c:varyColors val="1"/>${seriesXml}<c:firstSliceAng val="0"/><c:holeSize val="55"/></c:doughnutChart>`;
  } else if (chart.type === 'line') {
    plotInnerXml = `<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${seriesXml}<c:marker val="1"/><c:axId val="1001"/><c:axId val="1002"/></c:lineChart>${axesXml}`;
  } else {
    const barDir = chart.type === 'horizontal-bar' ? 'bar' : 'col';
    plotInnerXml = `<c:barChart><c:barDir val="${barDir}"/><c:grouping val="clustered"/><c:varyColors val="0"/>${seriesXml}<c:gapWidth val="120"/><c:axId val="1001"/><c:axId val="1002"/></c:barChart>${axesXml}`;
  }

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <c:date1904 val="0"/>
  <c:lang val="en-US"/>
  <c:roundedCorners val="1"/>
  <c:chart>
    <c:title>
      <c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="1400" b="1"><a:solidFill><a:srgbClr val="${titleHex}"/></a:solidFill><a:latin typeface="${bodyFont}"/></a:defRPr></a:pPr><a:r><a:rPr lang="en-US" sz="1400" b="1"><a:solidFill><a:srgbClr val="${titleHex}"/></a:solidFill><a:latin typeface="${bodyFont}"/></a:rPr><a:t>${xmlEsc(
        chartTitle
      )}</a:t></a:r></a:p></c:rich></c:tx>
      <c:overlay val="0"/>
    </c:title>
    <c:autoTitleDeleted val="0"/>
    <c:plotArea>
      <c:layout/>
      ${plotInnerXml}
    </c:plotArea>
    ${
      chart.type === 'donut'
        ? `<c:legend><c:legendPos val="r"/><c:overlay val="0"/><c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="1050"><a:solidFill><a:srgbClr val="${titleHex}"/></a:solidFill><a:latin typeface="${bodyFont}"/></a:defRPr></a:pPr><a:endParaRPr lang="en-US"/></a:p></c:txPr></c:legend>`
        : ''
    }
    <c:plotVisOnly val="1"/>
    <c:dispBlanksAs val="gap"/>
  </c:chart>
  <c:spPr><a:solidFill><a:srgbClr val="${surfaceHex}"/></a:solidFill><a:ln><a:noFill/></a:ln></c:spPr>
</c:chartSpace>`;
}

function renderOverlayShape(
  sb: ShapeBuilder,
  ov: SlideOverlayElement,
  tpl: SlideTemplateSpec,
  bodyFont: string,
  overlayImageRelId?: string
): string {
  const x = (ov.x / 100) * 13.333;
  const y = (ov.y / 100) * 7.5;
  const w = Math.max(0.4, (ov.w / 100) * 13.333);
  const h = Math.max(0.2, (ov.h / 100) * 7.5);
  if ((ov.kind === '3d-model' || ov.kind === 'image') && overlayImageRelId) {
    return makePictureShape(sb, overlayImageRelId, x, y, w, h);
  }
  if (ov.kind === 'video') {
    if (overlayImageRelId) {
      return makePictureShape(sb, overlayImageRelId, x, y, w, h);
    }
    return makeTextBox(sb, {
      x,
      y,
      w,
      h,
      fillHex: '#0B0F19',
      borderHex: tpl.accent,
      rounded: true,
      valign: 'ctr',
      paragraphs: [
        {
          text: `▶  ${ov.text || 'Video Clip'}`,
          fontSizePt: 16,
          bold: true,
          colorHex: '#FFFFFF',
          fontFace: bodyFont,
          align: 'ctr',
        },
        {
          text: 'Embedded media from Lumina Slides',
          fontSizePt: 10.5,
          colorHex: '#94A3B8',
          fontFace: bodyFont,
          align: 'ctr',
        },
      ],
    });
  }
  if (ov.kind === '3d-text') {
    const id = sb.nextId();
    const textHex = hex6(ov.color || tpl.accent);
    const fontSz = Math.round((ov.fontSize ?? 36) * 100);
    return `<p:sp>
      <p:nvSpPr><p:cNvPr id="${id}" name="3DText ${id}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>
      <p:spPr>
        <a:xfrm><a:off x="${emu(x)}" y="${emu(y)}"/><a:ext cx="${emu(w)}" cy="${emu(h)}"/></a:xfrm>
        <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
        <a:noFill/>
        <a:ln><a:noFill/></a:ln>
      </p:spPr>
      <p:txBody>
        <a:bodyPr anchor="ctr" wrap="square"/>
        <a:lstStyle/>
        <a:p>
          <a:pPr algn="ctr"/>
          <a:r>
            <a:rPr lang="en-US" sz="${fontSz}" b="1">
              <a:solidFill><a:srgbClr val="${textHex}"/></a:solidFill>
              <a:effectLst>
                <a:outerShdw blurRad="63500" dist="50800" dir="2700000" algn="tl" rotWithShape="0">
                  <a:srgbClr val="0F172A"><a:alpha val="45000"/></a:srgbClr>
                </a:outerShdw>
              </a:effectLst>
              <a:latin typeface="${xmlEsc(bodyFont)}"/>
            </a:rPr>
            <a:t>${xmlEsc(ov.text || '3D Title')}</a:t>
          </a:r>
        </a:p>
      </p:txBody>
    </p:sp>`;
  }
  if (ov.kind === '3d-shape') {
    const shape3dMap: Record<string, string> = {
      cube: 'cube',
      sphere: 'ellipse',
      cylinder: 'can',
      pyramid: 'triangle',
      torus: 'donut',
      ring: 'donut',
      diamond: 'diamond',
      star: 'star5',
      'hex-logo': 'hexagon',
      'shield-logo': 'homePlate',
    };
    const prst = shape3dMap[ov.style3d?.shape3d ?? 'cube'] ?? 'cube';
    const id = sb.nextId();
    const fillHex = hex6(ov.color || tpl.accent);
    const monogram = ov.style3d?.monogram || '';
    const tx = monogram
      ? `<p:txBody><a:bodyPr anchor="ctr"/><a:lstStyle/><a:p><a:pPr algn="ctr"/><a:r><a:rPr lang="en-US" sz="1800" b="1"><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:latin typeface="${xmlEsc(bodyFont)}"/></a:rPr><a:t>${xmlEsc(monogram)}</a:t></a:r></a:p></p:txBody>`
      : '';
    return `<p:sp>
      <p:nvSpPr><p:cNvPr id="${id}" name="3DShape ${id}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
      <p:spPr>
        <a:xfrm><a:off x="${emu(x)}" y="${emu(y)}"/><a:ext cx="${emu(w)}" cy="${emu(h)}"/></a:xfrm>
        <a:prstGeom prst="${prst}"><a:avLst/></a:prstGeom>
        <a:solidFill><a:srgbClr val="${fillHex}"/></a:solidFill>
        <a:ln w="9525"><a:solidFill><a:srgbClr val="FFFFFF"><a:alpha val="40000"/></a:srgbClr></a:solidFill></a:ln>
        <a:effectLst>
          <a:outerShdw blurRad="76200" dist="50800" dir="5400000" algn="ctr" rotWithShape="0">
            <a:srgbClr val="0F172A"><a:alpha val="35000"/></a:srgbClr>
          </a:outerShdw>
        </a:effectLst>
        <a:sp3d extrusionH="76200" prstMaterial="metal">
          <a:bevelT w="50800" h="50800" prst="circle"/>
        </a:sp3d>
      </p:spPr>
      ${tx}
    </p:sp>`;
  }
  if (ov.kind === 'arrow') {
    return makeArrowShape(sb, x, y, w, h, ov.color || tpl.accent);
  }
  if (ov.kind === 'line') {
    return makeRectShape(sb, x, y + h / 2 - 0.025, w, 0.05, ov.color || tpl.accent, false);
  }
  if (ov.kind === 'shape') {
    const geomMap: Record<string, string> = {
      rect: 'rect',
      rounded: 'roundRect',
      pill: 'roundRect',
      circle: 'ellipse',
      triangle: 'triangle',
      diamond: 'diamond',
      callout: 'wedgeRoundRectCallout',
    };
    const prst = geomMap[ov.shape ?? 'rect'] ?? 'roundRect';
    const id = sb.nextId();
    const fillHex = hex6(ov.bgColor || ov.color || tpl.accent);
    const tx = ov.text
      ? `<p:txBody><a:bodyPr anchor="ctr"/><a:lstStyle/><a:p><a:pPr algn="ctr"/><a:r><a:rPr lang="en-US" sz="${Math.round(
          (ov.fontSize ?? 13) * 100
        )}" b="1"><a:solidFill><a:srgbClr val="${hex6(
          ov.color || '#FFFFFF'
        )}"/></a:solidFill><a:latin typeface="${xmlEsc(bodyFont)}"/></a:rPr><a:t>${xmlEsc(
          ov.text
        )}</a:t></a:r></a:p></p:txBody>`
      : '';
    return `<p:sp>
      <p:nvSpPr><p:cNvPr id="${id}" name="OverlayShape ${id}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
      <p:spPr>
        <a:xfrm><a:off x="${emu(x)}" y="${emu(y)}"/><a:ext cx="${emu(w)}" cy="${emu(h)}"/></a:xfrm>
        <a:prstGeom prst="${prst}"><a:avLst/></a:prstGeom>
        <a:solidFill><a:srgbClr val="${fillHex}"/></a:solidFill>
        <a:ln><a:noFill/></a:ln>
      </p:spPr>
      ${tx}
    </p:sp>`;
  }
  if (ov.kind === 'freehand') {
    const pts = ov.points && ov.points.length >= 2 ? ov.points : null;
    if (!pts) {
      return makeRectShape(sb, x, y + h / 2 - 0.02, w, 0.04, ov.color || tpl.accent, true);
    }
    const id = sb.nextId();
    const strokeHex = hex6(ov.color || tpl.accent);
    const strokeWidthEmu = Math.max(12700, Math.round((ov.borderWidth ?? 3) * 9525));
    const pathCommands = pts
      .map((pt, idx) => {
        const px = Math.max(0, Math.min(1000, Math.round(pt.x * 10)));
        const py = Math.max(0, Math.min(1000, Math.round(pt.y * 10)));
        return idx === 0
          ? `<a:moveTo><a:pt x="${px}" y="${py}"/></a:moveTo>`
          : `<a:lnTo><a:pt x="${px}" y="${py}"/></a:lnTo>`;
      })
      .join('');
    return `<p:sp>
      <p:nvSpPr><p:cNvPr id="${id}" name="Freehand ${id}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
      <p:spPr>
        <a:xfrm><a:off x="${emu(x)}" y="${emu(y)}"/><a:ext cx="${emu(w)}" cy="${emu(h)}"/></a:xfrm>
        <a:custGeom>
          <a:avLst/><a:gdLst/><a:ahLst/><a:cxnLst/>
          <a:rect l="l" t="t" r="r" b="b"/>
          <a:pathLst><a:path w="1000" h="1000" fill="none">${pathCommands}</a:path></a:pathLst>
        </a:custGeom>
        <a:noFill/>
        <a:ln w="${strokeWidthEmu}" cap="rnd">
          <a:solidFill><a:srgbClr val="${strokeHex}"/></a:solidFill>
          <a:round/>
        </a:ln>
      </p:spPr>
    </p:sp>`;
  }
  const isTag = ov.kind === 'badge' || ov.kind === 'label';
  return makeTextBox(sb, {
    x,
    y,
    w,
    h,
    fillHex: ov.bgColor || (isTag ? tpl.accent : tpl.surface),
    borderHex: ov.borderColor || (ov.kind === 'textbox' ? tpl.accent : undefined),
    rounded: true,
    valign: 'ctr',
    paragraphs: [
      {
        text: ov.text || ov.iconName || 'Note',
        fontSizePt: ov.fontSize ?? (isTag ? 12 : 14),
        bold: isTag || ov.kind === 'icon' || ov.fontWeight === 'bold',
        colorHex: ov.color || (isTag ? tpl.accentText : tpl.titleColor),
        fontFace: bodyFont,
        align: isTag || ov.kind === 'icon' ? 'ctr' : undefined,
      },
    ],
  });
}

// ── Image Fetching / Rasterization to PNG Bytes ─────────────────────────────

async function resolveImageAsPng(url: string): Promise<Uint8Array | null> {
  if (typeof window === 'undefined' || typeof Image === 'undefined') return null;
  const resolvedUrl =
    url.startsWith('/api/') && typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window
      ? `http://127.0.0.1:3000${url}`
      : url;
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
    img.src = resolvedUrl;
  });
}

async function resolveMermaidAsPng(code: string, tpl: SlideTemplateSpec): Promise<Uint8Array | null> {
  if (typeof window === 'undefined' || typeof document === 'undefined') return null;
  try {
    const mermaidMod = await import('mermaid');
    const mermaid = mermaidMod.default;
    const isDark = Boolean(tpl.isDark);
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      theme: isDark ? 'dark' : 'default',
      fontFamily: tpl.bodyFont || 'Inter, system-ui, sans-serif',
      flowchart: { useMaxWidth: true, htmlLabels: false, curve: 'basis' },
    });
    const id = `lumina-pptx-mmd-${Date.now()}-${Math.floor(Math.random() * 100000)}`;
    const { svg } = await mermaid.render(id, code.trim());
    const dataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    return await resolveImageAsPng(dataUrl);
  } catch {
    return null;
  }
}

async function resolveVideoPosterAsPng(url: string): Promise<Uint8Array | null> {
  if (typeof window === 'undefined' || typeof document === 'undefined') return null;
  const resolvedUrl =
    url.startsWith('/api/') && '__TAURI_INTERNALS__' in window
      ? `http://127.0.0.1:3000${url}`
      : url;
  return new Promise((resolve) => {
    const video = document.createElement('video');
    video.crossOrigin = 'anonymous';
    video.muted = true;
    video.playsInline = true;
    video.preload = 'metadata';
    const timer = window.setTimeout(() => resolve(null), 4000);
    const capture = () => {
      window.clearTimeout(timer);
      try {
        const w = Math.min(1280, video.videoWidth || 960);
        const h = Math.min(720, video.videoHeight || 540);
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(16, w);
        canvas.height = Math.max(16, h);
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(null);
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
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
    video.onloadeddata = capture;
    video.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    video.src = resolvedUrl;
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
  logoRelId?: string,
  chartRelId?: string,
  overlayImageRels?: Map<string, string>
): string {
  let shapeId = 2;
  const sb: ShapeBuilder = { nextId: () => shapeId++, rtl: deck.direction === 'rtl' };
  const displayFont = firstFontName(tpl.displayFont);
  const bodyFont = firstFontName(tpl.bodyFont);
  const borderHex = tpl.isDark ? '2D3748' : 'D8DEE9';
  const shapes: string[] = [];

  // Top subtle accent bar
  shapes.push(makeRectShape(sb, 0, 0, 13.333, 0.06, tpl.accent));

  // Optional Slide Master running header text
  if (deck.master?.headerText?.trim() && slide.layout !== 'title') {
    shapes.push(
      makeTextBox(sb, {
        x: 0.78,
        y: 0.14,
        w: 8.5,
        h: 0.28,
        paragraphs: [
          {
            text: deck.master.headerText.trim(),
            fontSizePt: 9.5,
            bold: true,
            colorHex: tpl.mutedColor,
            fontFace: bodyFont,
          },
        ],
      })
    );
  }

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
            h: 3.15,
            fillHex: tpl.surface,
            borderHex,
            rounded: true,
            valign: 'ctr',
            paragraphs: [
              { text: m.value, fontSizePt: 34, bold: true, colorHex: tpl.titleColor, fontFace: displayFont, spaceAfterPt: 10 },
              { text: m.label, fontSizePt: 13.5, bold: true, colorHex: tpl.accent, fontFace: bodyFont, spaceAfterPt: 6 },
              ...(m.detail
                ? [{ text: m.detail, fontSizePt: 11.5, colorHex: tpl.mutedColor, fontFace: bodyFont }]
                : []),
            ],
          })
        );
        shapes.push(makeRectShape(sb, cx + 0.22, bodyY + 0.34, 0.52, 0.055, tpl.accent, true));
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
    } else if (slide.layout === 'table' && slide.table && slide.table.headers.length > 0) {
      shapes.push(
        makeNativeTableGraphicFrame(
          sb,
          slide.table.headers,
          slide.table.rows,
          0.78,
          bodyY,
          11.77,
          4.15,
          tpl,
          borderHex,
          bodyFont
        )
      );
      if (slide.table.caption || slide.callout) {
        shapes.push(
          makeTextBox(sb, {
            x: 0.78,
            y: bodyY + 4.25,
            w: 11.77,
            h: 0.45,
            paragraphs: [
              {
                text: slide.table.caption || slide.callout || '',
                fontSizePt: 12,
                colorHex: tpl.mutedColor,
                fontFace: bodyFont,
              },
            ],
          })
        );
      }
    } else if (slide.layout === 'comparison' && slide.comparison) {
      const comp = slide.comparison;
      shapes.push(
        makeNativeTableGraphicFrame(
          sb,
          ['Dimension', comp.leftHeader, comp.rightHeader],
          comp.rows.slice(0, 8).map((r) => [r.label, r.left, r.right]),
          0.78,
          bodyY,
          11.77,
          4.25,
          tpl,
          borderHex,
          bodyFont
        )
      );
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
    } else if (slide.layout === 'chart' && slide.chart && slide.chart.data.length > 0 && chartRelId) {
      shapes.push(makeChartGraphicFrame(sb, chartRelId, 0.78, bodyY, 11.77, 4.35));
      if (slide.callout) {
        shapes.push(
          makeTextBox(sb, {
            x: 0.78,
            y: bodyY + 4.42,
            w: 11.77,
            h: 0.42,
            paragraphs: [
              { text: slide.callout, fontSizePt: 12.5, colorHex: tpl.accent, fontFace: bodyFont },
            ],
          })
        );
      }
    } else if (slide.layout === 'math' && slide.math) {
      shapes.push(
        makeTextBox(sb, {
          x: 0.78,
          y: bodyY,
          w: 11.77,
          h: 1.65,
          fillHex: tpl.surface,
          borderHex: tpl.accent,
          rounded: true,
          valign: 'ctr',
          paragraphs: [
            {
              text: slide.math.expression,
              fontSizePt: 22,
              bold: true,
              colorHex: tpl.titleColor,
              fontFace: 'Cambria Math',
              align: 'ctr',
            },
          ],
        })
      );
      if (slide.math.explanation) {
        shapes.push(
          makeTextBox(sb, {
            x: 0.78,
            y: bodyY + 1.82,
            w: 11.77,
            h: 0.65,
            paragraphs: [
              {
                text: slide.math.explanation,
                fontSizePt: 14,
                colorHex: tpl.textColor,
                fontFace: bodyFont,
              },
            ],
          })
        );
      }
      if (slide.math.steps && slide.math.steps.length > 0) {
        shapes.push(
          makeTextBox(sb, {
            x: 0.78,
            y: bodyY + 2.55,
            w: 11.77,
            h: 1.95,
            fillHex: tpl.surface,
            borderHex,
            rounded: true,
            paragraphs: slide.math.steps.slice(0, 5).map((st, idx) => ({
              text: st,
              fontSizePt: 13,
              colorHex: tpl.textColor,
              fontFace: bodyFont,
              bulletChar: `${idx + 1}.`,
              spaceAfterPt: 8,
            })),
          })
        );
      }
    } else if (slide.layout === 'quiz' && slide.quiz) {
      shapes.push(
        makeTextBox(sb, {
          x: 0.78,
          y: bodyY,
          w: 11.77,
          h: 0.95,
          fillHex: tpl.surface,
          borderHex,
          rounded: true,
          valign: 'ctr',
          paragraphs: [
            { text: slide.quiz.question, fontSizePt: 16, bold: true, colorHex: tpl.titleColor, fontFace: displayFont },
          ],
        })
      );
      slide.quiz.options.slice(0, 4).forEach((opt, oi) => {
        const col = oi % 2;
        const row = Math.floor(oi / 2);
        const letter = String.fromCharCode(65 + oi);
        const isCorrect = oi === slide.quiz!.correctIndex;
        shapes.push(
          makeTextBox(sb, {
            x: 0.78 + col * 6.02,
            y: bodyY + 1.15 + row * 1.05,
            w: 5.75,
            h: 0.9,
            fillHex: tpl.surface,
            borderHex: isCorrect ? '16A34A' : borderHex,
            rounded: true,
            valign: 'ctr',
            paragraphs: [
              { text: `${letter}.  ${opt}`, fontSizePt: 13.5, bold: isCorrect, colorHex: tpl.textColor, fontFace: bodyFont },
            ],
          })
        );
      });
      if (slide.quiz.explanation) {
        shapes.push(
          makeTextBox(sb, {
            x: 0.78,
            y: bodyY + 3.4,
            w: 11.77,
            h: 0.9,
            paragraphs: [
              {
                text: `Answer (${String.fromCharCode(65 + slide.quiz.correctIndex)}): ${slide.quiz.explanation}`,
                fontSizePt: 12.5,
                colorHex: tpl.accent,
                fontFace: bodyFont,
              },
            ],
          })
        );
      }
    } else if (slide.layout === 'dialogue' && slide.dialogue) {
      const turns = slide.dialogue.turns.slice(0, 5);
      const rowH = Math.min(0.86, 4.15 / Math.max(1, turns.length));
      turns.forEach((t, ti) => {
        const isA = t.speaker === 'A';
        const name = isA ? slide.dialogue!.speakerA : slide.dialogue!.speakerB;
        shapes.push(
          makeTextBox(sb, {
            x: isA ? 0.78 : 3.2,
            y: bodyY + ti * (rowH + 0.08),
            w: 9.35,
            h: rowH,
            fillHex: tpl.surface,
            borderHex: isA ? tpl.accent : borderHex,
            rounded: true,
            valign: 'ctr',
            paragraphs: [
              { text: `${name}: ${t.text}`, fontSizePt: 13, colorHex: tpl.textColor, fontFace: bodyFont },
            ],
          })
        );
      });
    } else if (slide.layout === 'code' && slide.code) {
      shapes.push(
        makeTextBox(sb, {
          x: 0.78,
          y: bodyY,
          w: 11.77,
          h: 3.7,
          fillHex: '111827',
          borderHex: '334155',
          rounded: true,
          paragraphs: [
            { text: slide.code.language.toUpperCase(), fontSizePt: 10, bold: true, colorHex: '94A3B8', fontFace: 'Consolas', spaceAfterPt: 8 },
            ...slide.code.code.split('\n').slice(0, 14).map((line) => ({
              text: line || ' ',
              fontSizePt: 12.5,
              colorHex: 'F1F5F9',
              fontFace: 'Consolas',
              spaceAfterPt: 2,
            })),
          ],
        })
      );
      if (slide.code.caption || slide.callout) {
        shapes.push(
          makeTextBox(sb, {
            x: 0.78,
            y: bodyY + 3.85,
            w: 11.77,
            h: 0.55,
            paragraphs: [
              { text: slide.code.caption || slide.callout || '', fontSizePt: 12.5, colorHex: tpl.mutedColor, fontFace: bodyFont },
            ],
          })
        );
      }
    } else if (slide.layout === 'diagram' && slide.diagram && slide.diagram.nodes.length > 0) {
      const nodes = slide.diagram.nodes.slice(0, 5);
      const count = nodes.length;
      const gap = count > 1 ? 0.52 : 0;
      const cardW = (11.77 - gap * (count - 1)) / count;
      nodes.forEach((node, ni) => {
        const cx = 0.78 + ni * (cardW + gap);
        shapes.push(
          makeTextBox(sb, {
            x: cx,
            y: bodyY + 0.45,
            w: cardW,
            h: 3.1,
            fillHex: tpl.surface,
            borderHex: ni === 0 ? tpl.accent : borderHex,
            rounded: true,
            paragraphs: [
              { text: String(ni + 1).padStart(2, '0'), fontSizePt: 11, bold: true, colorHex: tpl.accent, fontFace: bodyFont, spaceAfterPt: 8 },
              { text: node.label, fontSizePt: 14, bold: true, colorHex: tpl.titleColor, fontFace: displayFont, spaceAfterPt: 8 },
              ...(node.detail
                ? [{ text: node.detail, fontSizePt: 11.5, colorHex: tpl.textColor, fontFace: bodyFont }]
                : []),
            ],
          })
        );
        if (ni < count - 1) {
          shapes.push(
            makeArrowShape(sb, cx + cardW + 0.08, bodyY + 1.82, gap - 0.16, 0.36, tpl.accent)
          );
        }
      });
    } else {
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

  // Freeform Canvas Overlay Elements (dragged textboxes, labels, badges, arrows, shapes, icons, 3D models)
  if (slide.overlays && slide.overlays.length > 0) {
    for (const ov of slide.overlays) {
      shapes.push(renderOverlayShape(sb, ov, tpl, bodyFont, overlayImageRels?.get(ov.id)));
    }
  }

  // Subtle footer + slide counter (respecting Slide Master slideNumberStyle)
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
  const numStyle = deck.master?.slideNumberStyle ?? 'fraction';
  if (numStyle !== 'hidden') {
    const numText =
      numStyle === 'number'
        ? String(index + 1)
        : `${String(index + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`;
    shapes.push(
      makeTextBox(sb, {
        x: 10.6,
        y: 6.9,
        w: 1.95,
        h: 0.4,
        paragraphs: [
          {
            text: numText,
            fontSizePt: 10,
            colorHex: tpl.mutedColor,
            fontFace: bodyFont,
            align: 'r',
          },
        ],
      })
    );
  }

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:bg><p:bgPr><a:solidFill><a:srgbClr val="${hex6(tpl.bg)}"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>
      ${shapes.join('\n      ')}
    </p:spTree>
  </p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:sld>`;
}

function buildNotesSlideXml(notes: string): string {
  const lines = notes
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const parasXml = (lines.length > 0 ? lines : [notes])
    .map(
      (line) =>
        `<a:p><a:r><a:rPr lang="en-US" dirty="0"/><a:t>${xmlEsc(
          line
        )}</a:t></a:r><a:endParaRPr lang="en-US" dirty="0"/></a:p>`
    )
    .join('');

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:notes xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="2" name="Slide Image Placeholder 1"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg"/></p:nvPr></p:nvSpPr>
        <p:spPr/>
      </p:sp>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="3" name="Notes Placeholder 2"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr>
        <p:spPr/>
        <p:txBody>
          <a:bodyPr/><a:lstStyle/>
          ${parasXml}
        </p:txBody>
      </p:sp>
    </p:spTree>
  </p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:notes>`;
}

function buildNotesMasterXml(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:notesMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="2" name="Slide Image Placeholder 1"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg"/></p:nvPr></p:nvSpPr>
        <p:spPr>
          <a:xfrm><a:off x="685800" y="1143000"/><a:ext cx="5486400" cy="3086100"/></a:xfrm>
          <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
          <a:noFill/>
          <a:ln w="12700"><a:solidFill><a:prstClr val="black"/></a:solidFill></a:ln>
        </p:spPr>
      </p:sp>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="3" name="Notes Placeholder 2"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" sz="quarter" idx="1"/></p:nvPr></p:nvSpPr>
        <p:spPr>
          <a:xfrm><a:off x="685800" y="4457700"/><a:ext cx="5486400" cy="3600450"/></a:xfrm>
          <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
        </p:spPr>
        <p:txBody>
          <a:bodyPr vert="horz" lIns="91440" tIns="45720" rIns="91440" bIns="45720" rtlCol="0"/>
          <a:lstStyle/>
          <a:p><a:endParaRPr lang="en-US"/></a:p>
        </p:txBody>
      </p:sp>
    </p:spTree>
  </p:cSld>
  <p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>
  <p:notesStyle>
    <a:lvl1pPr marL="0" algn="l" defTabSz="914400" rtl="0" eaLnBrk="1" latinLnBrk="0" hangingPunct="1">
      <a:defRPr sz="1200" kern="1200"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="+mn-lt"/><a:ea typeface="+mn-ea"/><a:cs typeface="+mn-cs"/></a:defRPr>
    </a:lvl1pPr>
  </p:notesStyle>
</p:notesMaster>`;
}

function safeFilename(title: string, ext: string): string {
  const slug =
    title
      .replace(/[—–―]/g, '-')
      .replace(/[^a-zA-Z0-9\s-]/g, ' ')
      .trim()
      .replace(/\s+/g, '_')
      .replace(/_+/g, '_')
      .slice(0, 64) || 'Lumina_Presentation';
  return `${slug}.${ext}`;
}

/**
 * Pure builder returning the raw .pptx ZIP bytes (exported so Node tests and
 * browser downloaders can both verify and emit strictly valid OOXML archives).
 */
export async function buildPptxArchiveBytes(
  deck: SlideDeckDocument,
  onProgress?: (current: number, total: number) => void
): Promise<Uint8Array> {
  const enc = new TextEncoder();
  const tpl = resolveSlideTemplate(deck.templateId, deck.brand, deck.master);
  const entries: ZipEntry[] = [];
  const addText = (path: string, xml: string) => entries.push({ path, data: enc.encode(xml) });

  let mediaCounter = 1;
  let chartCounter = 1;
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
    '<Override PartName="/ppt/presProps.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presProps+xml"/>',
    '<Override PartName="/ppt/viewProps.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.viewProps+xml"/>',
    '<Override PartName="/ppt/tableStyles.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.tableStyles+xml"/>',
    '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>',
    '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>',
  ];

  let hasAnyNotes = false;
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

    const slideTpl = slide.templateId
      ? resolveSlideTemplate(slide.templateId, deck.brand, deck.master)
      : tpl;

    let chartRelId: string | undefined;
    if (slide.layout === 'chart' && slide.chart && slide.chart.data.length > 0) {
      const chartIdx = chartCounter++;
      chartRelId = `rId${nextRel++}`;
      addText(`ppt/charts/chart${chartIdx}.xml`, buildChartXml(slide.chart, slideTpl));
      slideRels.push(
        `<Relationship Id="${chartRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/chart${chartIdx}.xml"/>`
      );
      contentTypeOverrides.push(
        `<Override PartName="/ppt/charts/chart${chartIdx}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`
      );
    }

    if (slide.notes?.trim()) {
      hasAnyNotes = true;
      const notesRelId = `rId${nextRel++}`;
      slideRels.push(
        `<Relationship Id="${notesRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide" Target="../notesSlides/notesSlide${slideNum}.xml"/>`
      );
      addText(`ppt/notesSlides/notesSlide${slideNum}.xml`, buildNotesSlideXml(slide.notes.trim()));
      addText(
        `ppt/notesSlides/_rels/notesSlide${slideNum}.xml.rels`,
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesMaster" Target="../notesMasters/notesMaster1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="../slides/slide${slideNum}.xml"/>
</Relationships>`
      );
      contentTypeOverrides.push(
        `<Override PartName="/ppt/notesSlides/notesSlide${slideNum}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.notesSlide+xml"/>`
      );
    }

    // Resolve overlay image/3D/video relationships once so BOTH imported OOXML slides and native slides preserve overlays
    const overlayImageRels = new Map<string, string>();
    for (const ov of slide.overlays ?? []) {
      if ((ov.kind === '3d-model' || ov.kind === 'image' || ov.kind === 'video') && (ov.imageUrl || ov.mermaid)) {
        const ovBytes =
          ov.kind === 'video' && ov.imageUrl
            ? await resolveVideoPosterAsPng(ov.imageUrl)
            : ov.mermaid && !ov.imageUrl
              ? await resolveMermaidAsPng(ov.mermaid, tpl)
              : ov.imageUrl
                ? await resolveImageAsPng(ov.imageUrl)
                : null;
        if (ovBytes) {
          const mediaName = `image${mediaCounter++}.png`;
          entries.push({ path: `ppt/media/${mediaName}`, data: ovBytes });
          const relId = `rId${nextRel++}`;
          overlayImageRels.set(ov.id, relId);
          slideRels.push(
            `<Relationship Id="${relId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/${mediaName}"/>`
          );
        }
      }
    }

    if (slide.ooxmlScene && slide.ooxmlScene.elements.length > 0) {
      let ooxmlBgRelId: string | undefined;
      if (slide.ooxmlScene.backgroundImage) {
        const bgBytes = await resolveImageAsPng(slide.ooxmlScene.backgroundImage);
        if (bgBytes) {
          const mediaName = `image${mediaCounter++}.png`;
          entries.push({ path: `ppt/media/${mediaName}`, data: bgBytes });
          ooxmlBgRelId = `rId${nextRel++}`;
          slideRels.push(
            `<Relationship Id="${ooxmlBgRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/${mediaName}"/>`
          );
        }
      }
      const ooxmlImageRels = new Map<number, string>();
      for (let elIdx = 0; elIdx < slide.ooxmlScene.elements.length; elIdx++) {
        const el = slide.ooxmlScene.elements[elIdx];
        if (el.kind !== 'image' || !el.src || /^data:video\//i.test(el.src)) continue;
        const elBytes = await resolveImageAsPng(el.src);
        if (elBytes) {
          const mediaName = `image${mediaCounter++}.png`;
          entries.push({ path: `ppt/media/${mediaName}`, data: elBytes });
          const relId = `rId${nextRel++}`;
          ooxmlImageRels.set(elIdx, relId);
          slideRels.push(
            `<Relationship Id="${relId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/${mediaName}"/>`
          );
        }
      }
      let nextOverlaySpId = slide.ooxmlScene.elements.length + 12;
      const overlaySb: ShapeBuilder = {
        nextId: () => nextOverlaySpId++,
        rtl: deck.direction === 'rtl',
      };
      const ooxmlBodyFont = (slideTpl.bodyFont.split(',')[0] || 'Segoe UI').replace(/['"]/g, '').trim();
      const extraShapesXml = (slide.overlays ?? []).map((ov) =>
        renderOverlayShape(overlaySb, ov, slideTpl, ooxmlBodyFont, overlayImageRels.get(ov.id))
      );
      addText(
        `ppt/slides/slide${slideNum}.xml`,
        buildOoxmlSceneSlideXml(slide.ooxmlScene, ooxmlImageRels, ooxmlBgRelId, extraShapesXml)
      );
    } else {
      addText(
        `ppt/slides/slide${slideNum}.xml`,
        buildSlideXml(deck, slide, i, total, slideTpl, imageRelId, logoRelId, chartRelId, overlayImageRels)
      );
    }
    addText(
      `ppt/slides/_rels/slide${slideNum}.xml.rels`,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${slideRels.join('')}</Relationships>`
    );
    contentTypeOverrides.push(
      `<Override PartName="/ppt/slides/slide${slideNum}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`
    );
  }

  // Build presentation relationships dynamically with non-colliding rIds
  let presRelSeq = 1;
  const slideMasterRelId = `rId${presRelSeq++}`;
  const presRels: string[] = [
    `<Relationship Id="${slideMasterRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>`,
  ];

  let notesMasterRelId: string | null = null;
  if (hasAnyNotes) {
    notesMasterRelId = `rId${presRelSeq++}`;
    presRels.push(
      `<Relationship Id="${notesMasterRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesMaster" Target="notesMasters/notesMaster1.xml"/>`
    );
    addText('ppt/notesMasters/notesMaster1.xml', buildNotesMasterXml());
    // Microsoft PowerPoint strictly requires notesMaster to reference its own
    // dedicated theme part (theme2.xml), never sharing theme1.xml with slideMaster.
    addText(
      'ppt/notesMasters/_rels/notesMaster1.xml.rels',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme2.xml"/>
</Relationships>`
    );
    contentTypeOverrides.push(
      '<Override PartName="/ppt/notesMasters/notesMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.notesMaster+xml"/>',
      '<Override PartName="/ppt/theme/theme2.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>'
    );
  }

  const slideIdsXml: string[] = [];
  for (let i = 0; i < total; i++) {
    const rId = `rId${presRelSeq++}`;
    presRels.push(
      `<Relationship Id="${rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${i + 1}.xml"/>`
    );
    slideIdsXml.push(`<p:sldId id="${256 + i}" r:id="${rId}"/>`);
  }

  const presPropsRelId = `rId${presRelSeq++}`;
  const viewPropsRelId = `rId${presRelSeq++}`;
  const tableStylesRelId = `rId${presRelSeq++}`;
  const themeRelId = `rId${presRelSeq++}`;
  presRels.push(
    `<Relationship Id="${presPropsRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/presProps" Target="presProps.xml"/>`,
    `<Relationship Id="${viewPropsRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/viewProps" Target="viewProps.xml"/>`,
    `<Relationship Id="${tableStylesRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/tableStyles" Target="tableStyles.xml"/>`,
    `<Relationship Id="${themeRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/>`
  );

  // Root package files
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
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>
</Relationships>`
  );

  const nowIso = new Date().toISOString();
  addText(
    'docProps/core.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <dc:title>${xmlEsc(deck.title)}</dc:title>
  <dc:creator>${xmlEsc(deck.author || 'Lumina Slides')}</dc:creator>
  <cp:lastModifiedBy>${xmlEsc(deck.author || 'Lumina Slides')}</cp:lastModifiedBy>
  <dcterms:created xsi:type="dcterms:W3CDTF">${nowIso}</dcterms:created>
  <dcterms:modified xsi:type="dcterms:W3CDTF">${nowIso}</dcterms:modified>
</cp:coreProperties>`
  );

  addText(
    'docProps/app.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">
  <Application>Lumina Slides Studio</Application>
  <PresentationFormat>Widescreen</PresentationFormat>
  <Slides>${total}</Slides>
  <ScaleCrop>false</ScaleCrop>
  <LinksUpToDate>false</LinksUpToDate>
  <SharedDoc>false</SharedDoc>
  <HyperlinksChanged>false</HyperlinksChanged>
</Properties>`
  );

  const notesMasterLstXml = notesMasterRelId
    ? `<p:notesMasterIdLst><p:notesMasterId r:id="${notesMasterRelId}"/></p:notesMasterIdLst>`
    : '';

  addText(
    'ppt/presentation.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" saveSubsetFonts="1">
  <p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="${slideMasterRelId}"/></p:sldMasterIdLst>
  ${notesMasterLstXml}
  <p:sldIdLst>${slideIdsXml.join('')}</p:sldIdLst>
  <p:sldSz cx="${SLIDE_W}" cy="${SLIDE_H}"/>
  <p:notesSz cx="${SLIDE_H}" cy="${SLIDE_W}"/>
  <p:defaultTextStyle>
    <a:defPPr><a:defRPr lang="en-US"/></a:defPPr>
  </p:defaultTextStyle>
</p:presentation>`
  );

  addText(
    'ppt/_rels/presentation.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${presRels.join('')}</Relationships>`
  );

  addText(
    'ppt/presProps.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentationPr xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"/>`
  );

  addText(
    'ppt/viewProps.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:viewPr xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:normalViewPr><p:restoredLeft sz="15620"/><p:restoredTop sz="94660"/></p:normalViewPr>
  <p:slideViewPr><p:cSldViewPr><p:cViewPr varScale="1"><p:scale><a:sx n="100" d="100"/><a:sy n="100" d="100"/></p:scale><p:origin x="0" y="0"/></p:cViewPr></p:cSldViewPr></p:slideViewPr>
</p:viewPr>`
  );

  addText(
    'ppt/tableStyles.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<a:tblStyleLst xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" def="{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}"/>`
  );

  addText(
    'ppt/slideMasters/slideMaster1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>
    </p:spTree>
  </p:cSld>
  <p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>
  <p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>
  <p:txStyles>
    <p:titleStyle><a:lvl1pPr algn="l"><a:defRPr sz="4000"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="+mj-lt"/></a:defRPr></a:lvl1pPr></p:titleStyle>
    <p:bodyStyle><a:lvl1pPr algn="l"><a:defRPr sz="1800"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="+mn-lt"/></a:defRPr></a:lvl1pPr></p:bodyStyle>
    <p:otherStyle><a:defPPr><a:defRPr lang="en-US"/></a:defPPr></p:otherStyle>
  </p:txStyles>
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
<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank" preserve="1">
  <p:cSld name="Blank">
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>
    </p:spTree>
  </p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:sldLayout>`
  );

  addText(
    'ppt/slideLayouts/_rels/slideLayout1.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/>
</Relationships>`
  );

  // Strict ECMA-376 theme with >= 3 fillStyleLst, lnStyleLst, effectStyleLst & bgFillStyleLst entries
  const themeXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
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
    <a:fmtScheme name="Lumina">
      <a:fillStyleLst>
        <a:solidFill><a:schemeClr val="phClr"/></a:solidFill>
        <a:solidFill><a:schemeClr val="phClr"/></a:solidFill>
        <a:solidFill><a:schemeClr val="phClr"/></a:solidFill>
      </a:fillStyleLst>
      <a:lnStyleLst>
        <a:ln w="9525" cap="flat" cmpd="sng" algn="ctr"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:prstDash val="solid"/></a:ln>
        <a:ln w="19050" cap="flat" cmpd="sng" algn="ctr"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:prstDash val="solid"/></a:ln>
        <a:ln w="28575" cap="flat" cmpd="sng" algn="ctr"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:prstDash val="solid"/></a:ln>
      </a:lnStyleLst>
      <a:effectStyleLst>
        <a:effectStyle><a:effectLst/></a:effectStyle>
        <a:effectStyle><a:effectLst/></a:effectStyle>
        <a:effectStyle><a:effectLst/></a:effectStyle>
      </a:effectStyleLst>
      <a:bgFillStyleLst>
        <a:solidFill><a:schemeClr val="phClr"/></a:solidFill>
        <a:solidFill><a:schemeClr val="phClr"/></a:solidFill>
        <a:solidFill><a:schemeClr val="phClr"/></a:solidFill>
      </a:bgFillStyleLst>
    </a:fmtScheme>
  </a:themeElements>
  <a:objectDefaults/>
  <a:extraClrSchemeLst/>
</a:theme>`;
  addText('ppt/theme/theme1.xml', themeXml);
  if (hasAnyNotes) {
    addText('ppt/theme/theme2.xml', themeXml);
  }

  return buildStoredZip(entries);
}

export async function exportSlideDeckToPptx(
  deck: SlideDeckDocument,
  onProgress?: (current: number, total: number) => void
): Promise<{ saved: boolean; canceled: boolean; path?: string }> {
  const zipBytes = await buildPptxArchiveBytes(deck, onProgress);
  const { saveExportBytesWithPicker } = await import('./slideSaveFile');
  return saveExportBytesWithPicker({
    bytes: zipBytes,
    defaultFileName: safeFilename(deck.title, 'pptx'),
    mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    extension: 'pptx',
    filterLabel: 'PowerPoint Presentation',
  });
}
