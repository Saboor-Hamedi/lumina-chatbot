/**
 * Presentation File Importer (.pptx, Markdown, Plain Text)
 * Parses OOXML PowerPoint (.pptx) archives safely from a Buffer using the ZIP
 * Central Directory with decompression bounds. Extracts rich structured slides:
 * smart title detection (by font size, skipping tiny page numbers), real bullets,
 * tables, speaker notes, and embedded images.
 *
 * Module guideline: Keep this file focused and strictly under 700 lines of code.
 */

import zlib from 'zlib';
import type { SlideItem } from '../lumina-slides/slideTypes.ts';
import {
  buildOoxmlSlideScene,
  parseSlideSizeEmu,
  parseThemeColors,
  parseThemeFonts,
} from './ooxmlSceneParser.ts';

export interface ParsedPresentationImport {
  title: string;
  slides: Array<{ title: string; body: string }>;
  richSlides?: Partial<SlideItem>[];
  sourceText: string;
  detectedFormat: 'pptx' | 'markdown' | 'text';
}

const MAX_ARCHIVE_BYTES = 16 * 1024 * 1024;
const MAX_INFLATED_TOTAL = 28 * 1024 * 1024;
const MAX_SLIDE_ENTRIES = 60;

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : '';
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : '';
    });
}

function extractParagraphsWithSize(xml: string): Array<{ text: string; maxSz: number }> {
  const out: Array<{ text: string; maxSz: number }> = [];
  for (const m of xml.matchAll(/<a:p\b[^>]*>([\s\S]*?)<\/a:p>/gi)) {
    const chunk = m[1];
    let maxSz = 0;
    for (const szm of chunk.matchAll(/\bsz="(\d+)"/gi)) {
      const val = Number(szm[1]);
      if (Number.isFinite(val) && val > maxSz) maxSz = val;
    }
    const runs: string[] = [];
    for (const r of chunk.matchAll(/<a:t\b[^>]*>([\s\S]*?)<\/a:t>/gi)) {
      const decoded = decodeXmlEntities(r[1]).replace(/\s+/g, ' ').trim();
      if (decoded) runs.push(decoded);
    }
    const line = runs.join(' ').replace(/\s+/g, ' ').trim();
    if (line) out.push({ text: line, maxSz });
  }
  return out;
}

function extractFirstTable(xml: string): { headers: string[]; rows: string[][] } | undefined {
  const tblMatch = xml.match(/<a:tbl\b[^>]*>([\s\S]*?)<\/a:tbl>/i);
  if (!tblMatch) return undefined;
  const parsedRows: string[][] = [];
  for (const tr of tblMatch[1].matchAll(/<a:tr\b[^>]*>([\s\S]*?)<\/a:tr>/gi)) {
    const cells: string[] = [];
    for (const tc of tr[1].matchAll(/<a:tc\b[^>]*>([\s\S]*?)<\/a:tc>/gi)) {
      const cellText = extractParagraphsWithSize(tc[1])
        .map((p) => p.text)
        .join(' ')
        .trim();
      cells.push(cellText);
    }
    if (cells.some(Boolean)) parsedRows.push(cells);
  }
  if (parsedRows.length < 2) return undefined;
  return {
    headers: parsedRows[0].map((h, i) => h || `Col ${i + 1}`),
    rows: parsedRows.slice(1, 9),
  };
}

function extractRichSlide(
  slideXml: string,
  slideIdx: number,
  notesXml?: string,
  imageDataUrl?: string
): { simple: { title: string; body: string }; rich: Partial<SlideItem> } {
  const table = extractFirstTable(slideXml);
  const xmlWithoutTable = table ? slideXml.replace(/<a:tbl\b[\s\S]*?<\/a:tbl>/gi, '') : slideXml;
  const rawParas = extractParagraphsWithSize(xmlWithoutTable).filter(
    // Drop standalone slide numbers like "1", "02", "3 / 12"
    (p) => !/^\d{1,3}(?:\s*\/\s*\d{1,3})?$/.test(p.text)
  );

  // Pick largest font paragraph as the real slide title when available
  let titleIdx = 0;
  let bestScore = -1;
  for (let i = 0; i < Math.min(rawParas.length, 6); i++) {
    const p = rawParas[i];
    if (p.text.length > 110) continue;
    const score = p.maxSz > 0 ? p.maxSz : i === 0 ? 2200 : 1200;
    if (score > bestScore) {
      bestScore = score;
      titleIdx = i;
    }
  }

  const title = (rawParas[titleIdx]?.text ?? `Slide ${slideIdx + 1}`).slice(0, 120);
  const rest = rawParas
    .filter((_, i) => i !== titleIdx)
    .map((p) => p.text)
    .filter((t) => t.toLowerCase() !== title.toLowerCase());

  const notes = notesXml
    ? extractParagraphsWithSize(notesXml)
        .map((p) => p.text)
        .join(' ')
        .slice(0, 1200)
    : undefined;

  const isCover = slideIdx === 0 && rest.length <= 2 && !table;
  const rich: Partial<SlideItem> = {
    layout: table ? 'table' : isCover ? 'title' : imageDataUrl ? 'visual' : 'bullets',
    title,
    ...(isCover
      ? { subtitle: rest.join(' · ').slice(0, 260) }
      : table
        ? { table, subtitle: rest[0]?.slice(0, 180) }
        : {
            bullets: rest.slice(0, 7).map((b) => b.slice(0, 240)),
          }),
    ...(imageDataUrl
      ? { image: { url: imageDataUrl, alt: title, position: 'right' } }
      : {}),
    ...(notes ? { notes } : {}),
  };

  return {
    simple: { title, body: rest.join('\n').slice(0, 1600) },
    rich,
  };
}

function readZipEntries(buffer: Buffer): Map<string, Buffer> {
  const map = new Map<string, Buffer>();
  const minOffset = Math.max(0, buffer.length - 65557);
  let eocdOffset = -1;
  for (let i = buffer.length - 22; i >= minOffset; i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) throw new Error('Invalid PowerPoint archive header.');

  const totalEntries = buffer.readUInt16LE(eocdOffset + 10);
  const cdSize = buffer.readUInt32LE(eocdOffset + 12);
  const cdOffset = buffer.readUInt32LE(eocdOffset + 16);
  if (cdOffset + cdSize > buffer.length || totalEntries > 4000) {
    throw new Error('PowerPoint archive directory is malformed.');
  }

  let cursor = cdOffset;
  let inflatedTotal = 0;
  for (let i = 0; i < totalEntries && cursor + 46 <= cdOffset + cdSize; i++) {
    if (buffer.readUInt32LE(cursor) !== 0x02014b50) break;
    const method = buffer.readUInt16LE(cursor + 10);
    const compSize = buffer.readUInt32LE(cursor + 20);
    const uncompSize = buffer.readUInt32LE(cursor + 24);
    const nameLen = buffer.readUInt16LE(cursor + 28);
    const extraLen = buffer.readUInt16LE(cursor + 30);
    const commentLen = buffer.readUInt16LE(cursor + 32);
    const localHeaderOffset = buffer.readUInt32LE(cursor + 42);
    const nameEnd = cursor + 46 + nameLen;
    if (nameEnd > buffer.length) break;
    const entryName = buffer.toString('utf8', cursor + 46, nameEnd).replace(/\\/g, '/');
    cursor = nameEnd + extraLen + commentLen;

    const keep =
      /^ppt\/presentation\.xml$/i.test(entryName) ||
      /^ppt\/theme\/theme\d+\.xml$/i.test(entryName) ||
      /^ppt\/slideLayouts\/slideLayout\d+\.xml$/i.test(entryName) ||
      /^ppt\/slideMasters\/slideMaster\d+\.xml$/i.test(entryName) ||
      /^ppt\/slides\/slide\d+\.xml$/i.test(entryName) ||
      /^ppt\/slides\/_rels\/slide\d+\.xml\.rels$/i.test(entryName) ||
      /^ppt\/notesSlides\/notesSlide\d+\.xml$/i.test(entryName) ||
      /^ppt\/media\/.+\.(png|jpg|jpeg|webp|gif|svg|mp4|webm|mov|ogg)$/i.test(entryName);
    if (!keep) continue;
    const isVideo = /\.(mp4|webm|mov|ogg)$/i.test(entryName);
    const maxEntry = isVideo ? 16 * 1024 * 1024 : 6 * 1024 * 1024;
    if (uncompSize > maxEntry || inflatedTotal + uncompSize > MAX_INFLATED_TOTAL) continue;
    if (localHeaderOffset + 30 > buffer.length) continue;
    if (buffer.readUInt32LE(localHeaderOffset) !== 0x04034b50) continue;

    const localNameLen = buffer.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = buffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compSize;
    if (dataEnd > buffer.length) continue;

    const slice = buffer.subarray(dataStart, dataEnd);
    let rawBytes: Buffer;
    try {
      rawBytes =
        method === 0
          ? slice
          : method === 8
            ? zlib.inflateRawSync(slice, { maxOutputLength: 6 * 1024 * 1024 })
            : Buffer.alloc(0);
    } catch {
      continue;
    }
    if (rawBytes.length === 0) continue;
    inflatedTotal += rawBytes.length;
    map.set(entryName, rawBytes);
  }
  return map;
}

export function parsePptxBuffer(
  buffer: Buffer,
  fallbackTitle = 'Imported Presentation'
): ParsedPresentationImport {
  if (!Buffer.isBuffer(buffer) || buffer.length < 22) {
    throw new Error('File is empty or not a valid PowerPoint (.pptx) archive.');
  }
  if (buffer.length > MAX_ARCHIVE_BYTES) {
    throw new Error('PowerPoint file exceeds the 16 MB limit.');
  }

  const entries = readZipEntries(buffer);
  const { widthEmu, heightEmu } = parseSlideSizeEmu(entries.get('ppt/presentation.xml')?.toString('utf8'));
  const themeXml = entries.get('ppt/theme/theme1.xml')?.toString('utf8');
  const themeColors = parseThemeColors(themeXml);
  const themeFonts = parseThemeFonts(themeXml);
  const masterXml = entries.get('ppt/slideMasters/slideMaster1.xml')?.toString('utf8');
  const slideNums = Array.from(entries.keys())
    .map((k) => k.match(/^ppt\/slides\/slide(\d+)\.xml$/i)?.[1])
    .filter((n): n is string => Boolean(n))
    .map((n) => Number(n))
    .sort((a, b) => a - b)
    .slice(0, MAX_SLIDE_ENTRIES);

  if (slideNums.length === 0) {
    throw new Error('No readable slides were found inside this PowerPoint file.');
  }

  const simpleSlides: Array<{ title: string; body: string }> = [];
  const richSlides: Partial<SlideItem>[] = [];

  for (let idx = 0; idx < slideNums.length; idx++) {
    const num = slideNums[idx];
    const slideXml = entries.get(`ppt/slides/slide${num}.xml`)?.toString('utf8') ?? '';
    const notesXml = entries.get(`ppt/notesSlides/notesSlide${num}.xml`)?.toString('utf8');
    const relsXml = entries.get(`ppt/slides/_rels/slide${num}.xml.rels`)?.toString('utf8') ?? '';
    const layoutTarget = relsXml.match(/Target="\.\.\/(slideLayouts\/slideLayout\d+\.xml)"/i)?.[1];
    const layoutXml = layoutTarget ? entries.get(`ppt/${layoutTarget}`)?.toString('utf8') : undefined;

    let imageDataUrl: string | undefined;
    const imgMatch = relsXml.match(/Target="\.\.\/media\/([^"]+\.(?:png|jpg|jpeg|webp|svg))"/i);
    if (imgMatch) {
      const mediaBuf = entries.get(`ppt/media/${imgMatch[1]}`);
      if (mediaBuf && mediaBuf.length < 4_000_000) {
        const ext = imgMatch[1].split('.').pop()?.toLowerCase() ?? 'png';
        const mime =
          ext === 'jpg' || ext === 'jpeg'
            ? 'image/jpeg'
            : ext === 'webp'
              ? 'image/webp'
              : ext === 'svg'
                ? 'image/svg+xml'
                : 'image/png';
        imageDataUrl = `data:${mime};base64,${mediaBuf.toString('base64')}`;
      }
    }

    const { simple, rich } = extractRichSlide(slideXml, idx, notesXml, imageDataUrl);
    const ooxmlScene = buildOoxmlSlideScene({
      slideXml,
      relsXml,
      entries,
      themeColors,
      themeFonts,
      layoutXml,
      masterXml,
      widthEmu,
      heightEmu,
    });
    simpleSlides.push(simple);
    richSlides.push({
      ...rich,
      ...(ooxmlScene.elements.length > 0 ? { ooxmlScene } : {}),
    });
  }

  const cleanTitle = simpleSlides[0]?.title || fallbackTitle;
  const sourceText = simpleSlides
    .map((s, idx) => `Slide ${idx + 1}: ${s.title}${s.body ? `\n${s.body}` : ''}`)
    .join('\n\n')
    .slice(0, 12000);

  return {
    title: cleanTitle.slice(0, 110),
    slides: simpleSlides,
    richSlides,
    sourceText,
    detectedFormat: 'pptx',
  };
}

/**
 * Parses Markdown / plain text into logical slides split on headings or "---" dividers.
 */
export function parseMarkdownOrTextSlides(
  rawText: string,
  fallbackTitle = 'Imported Notes'
): ParsedPresentationImport {
  const normalized = rawText.replace(/\r\n/g, '\n').trim();
  const blocks = normalized
    .split(/\n(?=#{1,3}\s+)|\n-{3,}\n/)
    .map((b) => b.trim())
    .filter(Boolean)
    .slice(0, MAX_SLIDE_ENTRIES);

  const slides = (blocks.length > 0 ? blocks : [normalized]).map((block, idx) => {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    const first = (lines[0] ?? `Slide ${idx + 1}`).replace(/^#{1,6}\s+/, '').trim();
    const rest = lines.slice(1).join('\n').trim();
    return {
      title: first.slice(0, 120),
      body: rest.slice(0, 1600),
    };
  });

  const cleanTitle = slides[0]?.title || fallbackTitle;
  return {
    title: cleanTitle.slice(0, 110),
    slides,
    richSlides: slides.map((s, idx) => ({
      layout: idx === 0 ? 'title' : 'bullets',
      title: s.title,
      ...(idx === 0
        ? { subtitle: s.body.slice(0, 240) }
        : { bullets: s.body.split('\n').map((l) => l.replace(/^[-*•]\s*/, '').trim()).filter(Boolean).slice(0, 7) }),
    })),
    sourceText: normalized.slice(0, 12000),
    detectedFormat: /^#{1,3}\s+/m.test(normalized) ? 'markdown' : 'text',
  };
}
