import type { SlideDeckDocument, SlideItem, SlideTemplateId } from '../slideTypes';
import { makeSlideId } from '../slideTypes';
import { buildStoredZip, type ZipEntry } from './slidePptxExporter';

/**
 * Pure zero-dependency CSV & Excel (.xlsx) import + ECMA-376 .xlsx workbook exporter.
 * - Imports .csv/.tsv or .xlsx files directly into structured Lumina Slide Decks
 *   (Cover + Native Data Table + Auto-Detected Numeric Chart + Executive Summary).
 * - Exports any SlideDeckDocument into a clean, multi-sheet Excel (.xlsx) workbook
 *   containing an Outline sheet and a Data & Metrics sheet.
 */

export interface ParsedSpreadsheetGrid {
  title: string;
  headers: string[];
  rows: string[][];
}

function xmlEsc(str: string): string {
  return String(str ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function xmlUnesc(str: string): string {
  return String(str ?? '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

/** RFC-4180 CSV / TSV parser supporting quoted fields and embedded commas/newlines. */
export function parseCsvText(rawText: string, fallbackTitle = 'Imported Dataset'): ParsedSpreadsheetGrid {
  const clean = rawText.replace(/^\uFEFF/, '').trim();
  if (!clean) {
    return { title: fallbackTitle, headers: ['Item', 'Value'], rows: [['Sample', '100']] };
  }

  // Detect delimiter (comma, semicolon, or tab) from first line
  const firstLine = clean.split(/\r?\n/)[0] || '';
  const tabCount = (firstLine.match(/\t/g) || []).length;
  const semiCount = (firstLine.match(/;/g) || []).length;
  const commaCount = (firstLine.match(/,/g) || []).length;
  const delim =
    tabCount > commaCount && tabCount >= semiCount
      ? '\t'
      : semiCount > commaCount
        ? ';'
        : ',';

  const grid: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"' && clean[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delim) {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r') {
      // handled on \n
    } else if (ch === '\n') {
      row.push(field.trim());
      if (row.some((c) => c.length > 0)) grid.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  row.push(field.trim());
  if (row.some((c) => c.length > 0)) grid.push(row);

  if (grid.length === 0) {
    return { title: fallbackTitle, headers: ['Item', 'Value'], rows: [['Sample', '100']] };
  }

  const maxCols = Math.min(8, Math.max(2, ...grid.map((r) => r.length)));
  const headers = Array.from({ length: maxCols }, (_, ci) => grid[0][ci] || `Column ${ci + 1}`);
  const rows = grid
    .slice(1, 31)
    .map((r) => Array.from({ length: maxCols }, (_, ci) => r[ci] ?? ''));

  return { title: fallbackTitle, headers, rows };
}

async function inflateRawBytes(compressed: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream !== 'undefined') {
    const ds = new DecompressionStream('deflate-raw');
    const copy = new Uint8Array(compressed.length);
    copy.set(compressed);
    const stream = new Blob([copy.buffer]).stream().pipeThrough(ds);
    const buf = await new Response(stream).arrayBuffer();
    return new Uint8Array(buf);
  }
  throw new Error('Deflate decompression is unavailable in this runtime.');
}

async function readZipEntries(bytes: Uint8Array): Promise<Map<string, Uint8Array>> {
  const out = new Map<string, Uint8Array>();
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const dec = new TextDecoder();

  // Find End of Central Directory (0x06054b50)
  let eocdOffset = -1;
  for (let i = Math.max(0, bytes.length - 65557); i <= bytes.length - 22; i++) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
    }
  }
  if (eocdOffset < 0) return out;

  const centralCount = view.getUint16(eocdOffset + 10, true);
  let ptr = view.getUint32(eocdOffset + 16, true);

  for (let i = 0; i < centralCount && ptr + 46 <= bytes.length; i++) {
    if (view.getUint32(ptr, true) !== 0x02014b50) break;
    const method = view.getUint16(ptr + 10, true);
    const compSize = view.getUint32(ptr + 20, true);
    const nameLen = view.getUint16(ptr + 28, true);
    const extraLen = view.getUint16(ptr + 30, true);
    const commentLen = view.getUint16(ptr + 32, true);
    const localHeaderOffset = view.getUint32(ptr + 42, true);

    const name = dec.decode(bytes.subarray(ptr + 46, ptr + 46 + nameLen));
    ptr += 46 + nameLen + extraLen + commentLen;

    if (localHeaderOffset + 30 > bytes.length) continue;
    const localNameLen = view.getUint16(localHeaderOffset + 26, true);
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const slice = bytes.subarray(dataStart, dataStart + compSize);

    if (method === 0) {
      out.set(name, slice);
    } else if (method === 8) {
      try {
        out.set(name, await inflateRawBytes(slice));
      } catch {
        // skip undecodable entry
      }
    }
  }
  return out;
}

function colRefToIndex(ref: string): number {
  const letters = ref.replace(/[^A-Z]/gi, '').toUpperCase();
  let idx = 0;
  for (let i = 0; i < letters.length; i++) {
    idx = idx * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, idx - 1);
}

/** Pure client/Node .xlsx parser extracting the first worksheet into a ParsedSpreadsheetGrid. */
export async function parseXlsxArrayBuffer(
  buffer: ArrayBuffer,
  fallbackTitle = 'Excel Workbook'
): Promise<ParsedSpreadsheetGrid> {
  const entries = await readZipEntries(new Uint8Array(buffer));
  const dec = new TextDecoder();

  const sharedStrings: string[] = [];
  const ssBytes = entries.get('xl/sharedStrings.xml');
  if (ssBytes) {
    const ssXml = dec.decode(ssBytes);
    const siMatches = ssXml.match(/<si\b[^>]*>[\s\S]*?<\/si>/g) || [];
    for (const si of siMatches) {
      const tMatches = si.match(/<t\b[^>]*>([\s\S]*?)<\/t>/g) || [];
      const combined = tMatches
        .map((t) => xmlUnesc(t.replace(/<t\b[^>]*>|<\/t>/g, '')))
        .join('');
      sharedStrings.push(combined);
    }
  }

  const sheetEntryKey =
    Array.from(entries.keys())
      .filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k))
      .sort()[0] || 'xl/worksheets/sheet1.xml';
  const sheetBytes = entries.get(sheetEntryKey);
  if (!sheetBytes) {
    return { title: fallbackTitle, headers: ['Item', 'Value'], rows: [['No rows found', '0']] };
  }

  const sheetXml = dec.decode(sheetBytes);
  const rowMatches = sheetXml.match(/<row\b[^>]*>[\s\S]*?<\/row>/g) || [];
  const parsedRows: string[][] = [];

  for (const rowXml of rowMatches.slice(0, 35)) {
    const rowArr: string[] = [];
    const cellMatches = rowXml.match(/<c\b[^>]*>[\s\S]*?<\/c>/g) || [];
    for (const cellXml of cellMatches) {
      const rAttr = /r="([A-Z]+\d+)"/i.exec(cellXml)?.[1] || '';
      const typeAttr = /t="([^"]+)"/i.exec(cellXml)?.[1] || '';
      const ci = rAttr ? colRefToIndex(rAttr) : rowArr.length;

      let value = '';
      if (typeAttr === 'inlineStr') {
        const inlineMatch = /<t\b[^>]*>([\s\S]*?)<\/t>/i.exec(cellXml);
        value = inlineMatch ? xmlUnesc(inlineMatch[1]) : '';
      } else {
        const vMatch = /<v>([\s\S]*?)<\/v>/i.exec(cellXml);
        const rawV = vMatch ? xmlUnesc(vMatch[1]) : '';
        if (typeAttr === 's') {
          value = sharedStrings[Number(rawV)] ?? rawV;
        } else {
          value = rawV;
        }
      }
      rowArr[ci] = value.trim();
    }
    if (rowArr.some((c) => (c || '').length > 0)) {
      parsedRows.push(rowArr);
    }
  }

  if (parsedRows.length === 0) {
    return { title: fallbackTitle, headers: ['Item', 'Value'], rows: [['Empty Sheet', '0']] };
  }

  const maxCols = Math.min(8, Math.max(2, ...parsedRows.map((r) => r.length)));
  const headers = Array.from({ length: maxCols }, (_, ci) => parsedRows[0][ci] || `Column ${ci + 1}`);
  const rows = parsedRows
    .slice(1, 31)
    .map((r) => Array.from({ length: maxCols }, (_, ci) => r[ci] ?? ''));

  return { title: fallbackTitle, headers, rows };
}

function parseNumericCell(raw: string): number | null {
  const cleaned = String(raw ?? '')
    .replace(/[$€£¥,%\s]/g, '')
    .trim();
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

/** Converts any parsed CSV/XLSX grid directly into a clean presentation deck with native table & chart slides. */
export function buildSpreadsheetSlidesFromGrid(
  grid: ParsedSpreadsheetGrid,
  templateId: SlideTemplateId = 'obsidian-executive'
): SlideDeckDocument {
  const now = new Date().toISOString();
  const cleanTitle = grid.title.replace(/\.(csv|tsv|xlsx|xls)$/i, '').replace(/[_-]+/g, ' ').trim() || 'Data Report';

  // Detect best label column and best numeric column for chart & KPIs
  let numericColIdx = -1;
  let numericUnit = '';
  for (let ci = 1; ci < grid.headers.length; ci++) {
    const nums = grid.rows.map((r) => parseNumericCell(r[ci] ?? '')).filter((n): n is number => n !== null);
    if (nums.length >= Math.max(2, Math.floor(grid.rows.length * 0.5))) {
      numericColIdx = ci;
      const sample = grid.rows.find((r) => r[ci])?.[ci] || '';
      if (sample.includes('%')) numericUnit = '%';
      else if (sample.includes('$')) numericUnit = '$';
      else if (sample.includes('€')) numericUnit = '€';
      break;
    }
  }

  const slides: SlideItem[] = [
    {
      id: makeSlideId('slide'),
      layout: 'title',
      kicker: 'DATA INSIGHTS BRIEFING',
      title: cleanTitle,
      subtitle: `${grid.rows.length} records across ${grid.headers.length} fields — structured automatically from spreadsheet data.`,
      notes: `Welcome to the ${cleanTitle} report. This deck summarizes ${grid.rows.length} rows and highlights the leading trends.`,
    },
    {
      id: makeSlideId('slide'),
      layout: 'table',
      kicker: 'DATASET OVERVIEW',
      title: `${cleanTitle} — Data Table`,
      subtitle: `Showing top ${Math.min(8, grid.rows.length)} rows from ${grid.rows.length} imported records`,
      table: {
        headers: grid.headers.slice(0, 6),
        rows: grid.rows.slice(0, 8).map((r) => r.slice(0, 6)),
        caption: `Source: ${grid.title}`,
      },
      notes: `Here is the structured data table containing ${grid.headers.join(', ')}.`,
    },
  ];

  if (numericColIdx >= 0) {
    const chartData = grid.rows
      .slice(0, 8)
      .map((r, idx) => ({
        label: (r[0] || `Row ${idx + 1}`).slice(0, 22),
        value: parseNumericCell(r[numericColIdx] ?? '') ?? 0,
      }))
      .filter((d) => Number.isFinite(d.value));

    if (chartData.length >= 2) {
      const values = chartData.map((d) => d.value);
      const total = values.reduce((a, b) => a + b, 0);
      const avg = total / values.length;
      const maxItem = chartData.reduce((best, cur) => (cur.value > best.value ? cur : best), chartData[0]);

      slides.push({
        id: makeSlideId('slide'),
        layout: 'chart',
        kicker: 'VISUAL BREAKDOWN',
        title: `${grid.headers[numericColIdx]} by ${grid.headers[0]}`,
        subtitle: `Comparing ${chartData.length} entries across ${grid.headers[numericColIdx]}`,
        chart: {
          type: chartData.length > 5 ? 'horizontal-bar' : 'bar',
          title: grid.headers[numericColIdx],
          unit: numericUnit || undefined,
          data: chartData,
        },
        callout: `Top performer: ${maxItem.label} (${numericUnit === '$' ? '$' : ''}${maxItem.value}${numericUnit && numericUnit !== '$' ? numericUnit : ''})`,
        notes: `The chart highlights ${maxItem.label} leading ${grid.headers[numericColIdx]} at ${maxItem.value}.`,
      });

      const fmtNum = (n: number) => {
        const s = Math.abs(n) >= 100 ? Math.round(n).toLocaleString() : n.toFixed(1);
        if (numericUnit === '$' || numericUnit === '€') return `${numericUnit}${s}`;
        return `${s}${numericUnit}`;
      };

      slides.push({
        id: makeSlideId('slide'),
        layout: 'metrics',
        kicker: 'KEY HIGHLIGHTS',
        title: 'Summary Statistics',
        subtitle: `Computed directly from ${grid.headers[numericColIdx]}`,
        metrics: [
          { value: fmtNum(total), label: `Total ${grid.headers[numericColIdx]}`, detail: `Across ${chartData.length} charted rows` },
          { value: fmtNum(avg), label: 'Average Value', detail: 'Arithmetic mean across rows' },
          { value: fmtNum(maxItem.value), label: `Peak: ${maxItem.label}`, detail: 'Highest recorded entry' },
        ],
        notes: `Total ${grid.headers[numericColIdx]} reaches ${fmtNum(total)} with an average of ${fmtNum(avg)}.`,
      });
    }
  }

  slides.push({
    id: makeSlideId('slide'),
    layout: 'closing',
    kicker: 'NEXT STEPS',
    title: 'Key Decisions & Action Plan',
    subtitle: 'Use the AI Dock below to refine commentary, add charts, or export to Excel / PowerPoint.',
    bullets: [
      `Review outliers and top performers in ${grid.headers[numericColIdx >= 0 ? numericColIdx : 0]}.`,
      'Share the live editable PowerPoint (.pptx) or Excel (.xlsx) workbook with stakeholders.',
      'Ask Lumina AI to add commentary, comparisons, or strategic recommendations.',
    ],
    notes: 'That concludes our spreadsheet briefing. Feel free to explore the numbers or ask questions.',
  });

  return {
    id: `deck-data-${Date.now()}`,
    title: cleanTitle,
    subtitle: `Imported from ${grid.title}`,
    author: 'Lumina Studio',
    templateId,
    aspectRatio: '16:9',
    outputFormat: 'xlsx',
    createdAt: now,
    updatedAt: now,
    slides,
  };
}

// ── ECMA-376 Excel (.xlsx) Workbook Exporter ────────────────────────────────

function colIdxToLetter(idx: number): string {
  let n = idx + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function buildWorksheetXml(rows: Array<Array<string | number>>, headerRows = new Set<number>([0])): string {
  const rowsXml = rows
    .map((r, rIdx) => {
      const rNum = rIdx + 1;
      const isHeader = headerRows.has(rIdx);
      const cellsXml = r
        .map((val, cIdx) => {
          const ref = `${colIdxToLetter(cIdx)}${rNum}`;
          const styleAttr = isHeader ? ' s="1"' : '';
          if (typeof val === 'number' && Number.isFinite(val)) {
            return `<c r="${ref}"${styleAttr}><v>${val}</v></c>`;
          }
          return `<c r="${ref}" t="inlineStr"${styleAttr}><is><t xml:space="preserve">${xmlEsc(
            String(val ?? '')
          )}</t></is></c>`;
        })
        .join('');
      return `<row r="${rNum}">${cellsXml}</row>`;
    })
    .join('\n    ');

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <cols>
    <col min="1" max="1" width="12" customWidth="1"/>
    <col min="2" max="2" width="32" customWidth="1"/>
    <col min="3" max="6" width="26" customWidth="1"/>
  </cols>
  <sheetData>
    ${rowsXml}
  </sheetData>
</worksheet>`;
}

/** Pure builder emitting strictly valid ECMA-376 Excel (.xlsx) archive bytes. */
export function buildXlsxArchiveBytes(deck: SlideDeckDocument): Uint8Array {
  const enc = new TextEncoder();
  const entries: ZipEntry[] = [];
  const addText = (path: string, xml: string) => entries.push({ path, data: enc.encode(xml) });

  // Sheet 1: Deck Overview
  const overviewRows: Array<Array<string | number>> = [
    ['Slide #', 'Layout', 'Title', 'Subtitle / Kicker', 'Key Content', 'Speaker Notes'],
  ];
  deck.slides.forEach((s, idx) => {
    const contentParts: string[] = [];
    if (s.bullets?.length) contentParts.push(s.bullets.join(' • '));
    if (s.metrics?.length) contentParts.push(s.metrics.map((m) => `${m.label}: ${m.value}`).join(' | '));
    if (s.chart?.data?.length) contentParts.push(s.chart.data.map((d) => `${d.label}=${d.value}`).join(', '));
    if (s.table?.rows?.length) contentParts.push(`${s.table.headers.join(' / ')} (${s.table.rows.length} rows)`);
    if (s.math?.expression) contentParts.push(s.math.expression);
    if (s.callout) contentParts.push(s.callout);
    overviewRows.push([
      idx + 1,
      s.layout,
      s.title,
      s.subtitle || s.kicker || '',
      contentParts.join(' — '),
      s.notes || '',
    ]);
  });

  // Sheet 2: Structured Tables, Charts & Metrics
  const dataRows: Array<Array<string | number>> = [];
  const dataHeaderRowIndices = new Set<number>();
  deck.slides.forEach((s, idx) => {
    if (s.table && s.table.headers.length > 0) {
      dataHeaderRowIndices.add(dataRows.length);
      dataRows.push([`Slide ${idx + 1}: ${s.title}`]);
      dataHeaderRowIndices.add(dataRows.length);
      dataRows.push(s.table.headers);
      for (const r of s.table.rows) {
        dataRows.push(r.map((cell) => parseNumericCell(cell) ?? cell));
      }
      dataRows.push([]);
    }
    if (s.chart && s.chart.data.length > 0) {
      dataHeaderRowIndices.add(dataRows.length);
      dataRows.push([`Chart — Slide ${idx + 1}: ${s.chart.title || s.title}`]);
      dataHeaderRowIndices.add(dataRows.length);
      dataRows.push(['Category', `Value${s.chart.unit ? ` (${s.chart.unit})` : ''}`]);
      for (const pt of s.chart.data) {
        dataRows.push([pt.label, pt.value]);
      }
      dataRows.push([]);
    }
    if (s.comparison && s.comparison.rows.length > 0) {
      dataHeaderRowIndices.add(dataRows.length);
      dataRows.push(['Dimension', s.comparison.leftHeader, s.comparison.rightHeader]);
      for (const r of s.comparison.rows) {
        dataRows.push([r.label, r.left, r.right]);
      }
      dataRows.push([]);
    }
    if (s.metrics && s.metrics.length > 0) {
      dataHeaderRowIndices.add(dataRows.length);
      dataRows.push([`Metrics — Slide ${idx + 1}: ${s.title}`, 'Value', 'Detail']);
      for (const m of s.metrics) {
        dataRows.push([m.label, parseNumericCell(m.value) ?? m.value, m.detail || '']);
      }
      dataRows.push([]);
    }
  });
  if (dataRows.length === 0) {
    dataHeaderRowIndices.add(0);
    dataRows.push(['Metric', 'Value'], ['Total Slides', deck.slides.length]);
  }

  addText(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
  <Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>
</Types>`
  );

  addText(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>
</Relationships>`
  );

  addText(
    'xl/workbook.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="Overview" sheetId="1" r:id="rId1"/>
    <sheet name="Data &amp; Charts" sheetId="2" r:id="rId2"/>
  </sheets>
</workbook>`
  );

  addText(
    'xl/_rels/workbook.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`
  );

  addText(
    'xl/styles.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="2">
    <font><sz val="11"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
  </fonts>
  <fills count="3">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF1E3A8A"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="1">
    <border><left/><right/><top/><bottom/><diagonal/></border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="2">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
  </cellXfs>
</styleSheet>`
  );

  const nowIso = new Date().toISOString();
  addText(
    'docProps/core.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <dc:title>${xmlEsc(deck.title)}</dc:title>
  <dc:creator>${xmlEsc(deck.author || 'Lumina Studio')}</dc:creator>
  <dcterms:created xsi:type="dcterms:W3CDTF">${nowIso}</dcterms:created>
  <dcterms:modified xsi:type="dcterms:W3CDTF">${nowIso}</dcterms:modified>
</cp:coreProperties>`
  );

  addText(
    'docProps/app.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">
  <Application>Lumina Studio</Application>
</Properties>`
  );

  addText('xl/worksheets/sheet1.xml', buildWorksheetXml(overviewRows, new Set([0])));
  addText('xl/worksheets/sheet2.xml', buildWorksheetXml(dataRows, dataHeaderRowIndices));

  return buildStoredZip(entries);
}

export async function exportSlideDeckToXlsx(
  deck: SlideDeckDocument,
  onProgress?: (current: number, total: number) => void
): Promise<void> {
  onProgress?.(1, deck.slides.length);
  const bytes = buildXlsxArchiveBytes(deck);
  onProgress?.(deck.slides.length, deck.slides.length);
  const copy = new Uint8Array(bytes.length);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const slug =
    deck.title
      .replace(/[^a-zA-Z0-9\s-]/g, ' ')
      .trim()
      .replace(/\s+/g, '_')
      .replace(/_+/g, '_')
      .slice(0, 64) || 'Lumina_Workbook';
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${slug}.xlsx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}
