/**
 * OOXML Round-Trip PPTX Slide Serializer
 * Converts an edited `OoxmlSlideScene` back into valid ECMA-376 DrawingML/PresentationML
 * slide XML (`ppt/slides/slideN.xml`) so imported PowerPoint decks retain their exact
 * positions, edited text runs, shapes, tables, and embedded images on `.pptx` export.
 *
 * Module guideline: Keep this file focused and strictly under 700 lines of code.
 */

import type {
  OoxmlElement,
  OoxmlParagraph,
  OoxmlShapeElement,
  OoxmlSlideScene,
  OoxmlTableElement,
} from '../ooxmlTypes';

const SLIDE_W_EMU = 12192000; // 13.333 in (standard 16:9 widescreen)
const SLIDE_H_EMU = 6858000; // 7.5 in
const PT_EMU = 12700;

function escXml(str: string): string {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Normalizes `#RRGGBB`, `#RGB`, `rgb(...)`, `rgba(...)`, or `linear-gradient(...)`
 * into a 6-digit uppercase hex color (`RRGGBB`) plus optional alpha (0..100000).
 */
function parseCssColor(raw?: string): { hex: string; alpha?: number } | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === 'transparent' || trimmed === 'none') return null;

  // For gradients, extract the first color stop as a solid fill fallback
  const hexMatch = trimmed.match(/#([0-9a-f]{3}|[0-9a-f]{6})\b/i);
  if (hexMatch) {
    let h = hexMatch[1].toUpperCase();
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    return { hex: h };
  }

  const rgbaMatch = trimmed.match(
    /rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*([\d.]+))?\s*\)/i
  );
  if (rgbaMatch) {
    const r = Math.min(255, Number(rgbaMatch[1])).toString(16).padStart(2, '0');
    const g = Math.min(255, Number(rgbaMatch[2])).toString(16).padStart(2, '0');
    const b = Math.min(255, Number(rgbaMatch[3])).toString(16).padStart(2, '0');
    const a = rgbaMatch[4] !== undefined ? Math.max(0, Math.min(1, Number(rgbaMatch[4]))) : 1;
    return {
      hex: `${r}${g}${b}`.toUpperCase(),
      alpha: a < 0.99 ? Math.round(a * 100000) : undefined,
    };
  }

  return null;
}

function buildSrgbClrXml(color: { hex: string; alpha?: number }): string {
  if (color.alpha !== undefined) {
    return `<a:srgbClr val="${color.hex}"><a:alpha val="${color.alpha}"/></a:srgbClr>`;
  }
  return `<a:srgbClr val="${color.hex}"/>`;
}

function pctToX(pct: number): number {
  return Math.round((pct / 100) * SLIDE_W_EMU);
}

function pctToY(pct: number): number {
  return Math.round((pct / 100) * SLIDE_H_EMU);
}

function buildParagraphXml(para: OoxmlParagraph): string {
  const algnMap: Record<NonNullable<OoxmlParagraph['align']>, string> = {
    left: 'l',
    center: 'ctr',
    right: 'r',
    justify: 'just',
  };
  const algnAttr = para.align ? ` algn="${algnMap[para.align]}"` : '';
  const lnSpc =
    para.lineHeight && para.lineHeight > 0.5
      ? `<a:lnSpc><a:spcPct val="${Math.round(para.lineHeight * 100000)}"/></a:lnSpc>`
      : '';
  const spcAft =
    para.spaceAfterPt && para.spaceAfterPt > 0
      ? `<a:spcAft><a:spcPts val="${Math.round(para.spaceAfterPt * 100)}"/></a:spcAft>`
      : '';
  const buXml = para.bullet
    ? `<a:buChar char="${escXml(para.bulletChar || '•')}"/>`
    : '<a:buNone/>';

  const runsXml = para.runs
    .map((run) => {
      const sz = Math.max(600, Math.min(24000, Math.round((run.fontSizePt ?? 16) * 100)));
      const bAttr = run.bold ? ' b="1"' : '';
      const iAttr = run.italic ? ' i="1"' : '';
      const uAttr = run.underline ? ' u="sng"' : '';
      const col = parseCssColor(run.color) ?? { hex: '111827' };
      const latin = run.fontFamily
        ? `<a:latin typeface="${escXml(run.fontFamily.split(',')[0].replace(/['"]/g, '').trim())}"/>`
        : '';
      return `<a:r><a:rPr lang="en-US" sz="${sz}"${bAttr}${iAttr}${uAttr} dirty="0"><a:solidFill>${buildSrgbClrXml(col)}</a:solidFill>${latin}</a:rPr><a:t>${escXml(run.text)}</a:t></a:r>`;
    })
    .join('');

  return `<a:p><a:pPr${algnAttr}>${lnSpc}${spcAft}${buXml}</a:pPr>${runsXml || '<a:endParaRPr lang="en-US"/>'}</a:p>`;
}

function buildShapeElementXml(el: OoxmlShapeElement, spId: number): string {
  const x = pctToX(el.x);
  const y = pctToY(el.y);
  const cx = Math.max(PT_EMU, pctToX(el.w));
  const cy = Math.max(PT_EMU, pctToY(el.h));
  const rotAttr = el.rotationDeg ? ` rot="${Math.round(el.rotationDeg * 60000)}"` : '';

  const prst =
    el.geom === 'ellipse'
      ? 'ellipse'
      : el.geom === 'roundRect'
        ? 'roundRect'
        : el.geom === 'line'
          ? 'line'
          : 'rect';

  const fillCol = parseCssColor(el.fill);
  const fillXml = fillCol
    ? `<a:solidFill>${buildSrgbClrXml(fillCol)}</a:solidFill>`
    : '<a:noFill/>';

  const borderCol = parseCssColor(el.borderColor);
  const lnW = Math.max(6350, Math.round((el.borderWidthPx ?? 1) * 9525));
  const lnXml = borderCol
    ? `<a:ln w="${lnW}"><a:solidFill>${buildSrgbClrXml(borderCol)}</a:solidFill></a:ln>`
    : '<a:ln><a:noFill/></a:ln>';

  const anchorMap = { top: 't', middle: 'ctr', bottom: 'b' } as const;
  const anchor = anchorMap[el.valign ?? 'top'];
  const lIns = Math.round((el.padLeftPt ?? 4) * PT_EMU);
  const rIns = Math.round((el.padRightPt ?? 4) * PT_EMU);
  const tIns = Math.round((el.padTopPt ?? 2) * PT_EMU);
  const bIns = Math.round((el.padBottomPt ?? 2) * PT_EMU);

  const parasXml =
    el.paragraphs && el.paragraphs.length > 0
      ? el.paragraphs.map(buildParagraphXml).join('')
      : '<a:p><a:endParaRPr lang="en-US"/></a:p>';

  return `<p:sp>
  <p:nvSpPr>
    <p:cNvPr id="${spId}" name="Shape ${spId}"/>
    <p:cNvSpPr/>
    <p:nvPr/>
  </p:nvSpPr>
  <p:spPr>
    <a:xfrm${rotAttr}><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm>
    <a:prstGeom prst="${prst}"><a:avLst/></a:prstGeom>
    ${fillXml}
    ${lnXml}
  </p:spPr>
  <p:txBody>
    <a:bodyPr wrap="square" lIns="${lIns}" tIns="${tIns}" rIns="${rIns}" bIns="${bIns}" anchor="${anchor}"/>
    <a:lstStyle/>
    ${parasXml}
  </p:txBody>
</p:sp>`;
}

function buildImageElementXml(el: OoxmlElement & { kind: 'image' }, spId: number, relId: string): string {
  const x = pctToX(el.x);
  const y = pctToY(el.y);
  const cx = Math.max(PT_EMU, pctToX(el.w));
  const cy = Math.max(PT_EMU, pctToY(el.h));
  const rotAttr = el.rotationDeg ? ` rot="${Math.round(el.rotationDeg * 60000)}"` : '';

  return `<p:pic>
  <p:nvPicPr>
    <p:cNvPr id="${spId}" name="${escXml(el.alt || `Image ${spId}`)}"/>
    <p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr>
    <p:nvPr/>
  </p:nvPicPr>
  <p:blipFill>
    <a:blip r:embed="${relId}"/>
    <a:stretch><a:fillRect/></a:stretch>
  </p:blipFill>
  <p:spPr>
    <a:xfrm${rotAttr}><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm>
    <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
  </p:spPr>
</p:pic>`;
}

function buildTableElementXml(el: OoxmlTableElement, spId: number): string {
  const x = pctToX(el.x);
  const y = pctToY(el.y);
  const cx = Math.max(PT_EMU * 10, pctToX(el.w));
  const cy = Math.max(PT_EMU * 10, pctToY(el.h));
  const rows = el.rows.length > 0 ? el.rows : [[{ text: '' }]];
  const colCount = Math.max(1, ...rows.map((r) => r.length));
  const colW = Math.round(cx / colCount);
  const rowH = Math.max(220000, Math.round(cy / rows.length));

  const gridCols = Array.from({ length: colCount }, () => `<a:gridCol w="${colW}"/>`).join('');
  const rowsXml = rows
    .map((row, ri) => {
      const cells = Array.from({ length: colCount }, (_, ci) => {
        const cell = row[ci] ?? { text: '' };
        const fillCol = parseCssColor(cell.fill) ?? (ri === 0 ? { hex: 'E2E8F0' } : { hex: 'FFFFFF' });
        const textCol = parseCssColor(cell.color) ?? { hex: '111827' };
        const boldAttr = cell.bold || ri === 0 ? ' b="1"' : '';
        return `<a:tc>
          <a:txBody>
            <a:bodyPr/>
            <a:lstStyle/>
            <a:p><a:r><a:rPr lang="en-US" sz="1200"${boldAttr} dirty="0"><a:solidFill>${buildSrgbClrXml(textCol)}</a:solidFill></a:rPr><a:t>${escXml(cell.text)}</a:t></a:r></a:p>
          </a:txBody>
          <a:tcPr marL="72000" marR="72000" marT="45000" marB="45000" anchor="ctr">
            <a:solidFill>${buildSrgbClrXml(fillCol)}</a:solidFill>
          </a:tcPr>
        </a:tc>`;
      }).join('');
      return `<a:tr h="${rowH}">${cells}</a:tr>`;
    })
    .join('');

  return `<p:graphicFrame>
  <p:nvGraphicFramePr>
    <p:cNvPr id="${spId}" name="Table ${spId}"/>
    <p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr>
    <p:nvPr/>
  </p:nvGraphicFramePr>
  <p:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></p:xfrm>
  <a:graphic>
    <a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table">
      <a:tbl>
        <a:tblPr firstRow="1" bandRow="1"/>
        <a:tblGrid>${gridCols}</a:tblGrid>
        ${rowsXml}
      </a:tbl>
    </a:graphicData>
  </a:graphic>
</p:graphicFrame>`;
}

/**
 * Serializes an `OoxmlSlideScene` to valid PresentationML slide XML.
 * `imageRelByIndex` maps element indices (`el.kind === 'image'`) to their slide relationship IDs.
 */
export function buildOoxmlSceneSlideXml(
  scene: OoxmlSlideScene,
  imageRelByIndex: Map<number, string>,
  bgImageRelId?: string,
  extraShapesXml: string[] = []
): string {
  const bgCol = parseCssColor(scene.backgroundColor) ?? { hex: 'FFFFFF' };
  const bgXml = bgImageRelId
    ? `<p:bg><p:bgPr><a:blipFill><a:blip r:embed="${bgImageRelId}"/><a:stretch><a:fillRect/></a:stretch></a:blipFill><a:effectLst/></p:bgPr></p:bg>`
    : `<p:bg><p:bgPr><a:solidFill>${buildSrgbClrXml(bgCol)}</a:solidFill><a:effectLst/></p:bgPr></p:bg>`;

  let nextId = 2;
  const shapesXml = [
    ...scene.elements.map((el, idx) => {
      const spId = nextId++;
      if (el.kind === 'shape') return buildShapeElementXml(el, spId);
      if (el.kind === 'image') {
        const relId = imageRelByIndex.get(idx);
        return relId ? buildImageElementXml(el, spId, relId) : '';
      }
      if (el.kind === 'table') return buildTableElementXml(el, spId);
      return '';
    }),
    ...extraShapesXml,
  ]
    .filter(Boolean)
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    ${bgXml}
    <p:spTree>
      <p:nvGrpSpPr>
        <p:cNvPr id="1" name=""/>
        <p:cNvGrpSpPr/>
        <p:nvPr/>
      </p:nvGrpSpPr>
      <p:grpSpPr>
        <a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm>
      </p:grpSpPr>
      ${shapesXml}
    </p:spTree>
  </p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:sld>`;
}
