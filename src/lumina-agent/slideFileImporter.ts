import zlib from 'zlib';

export interface ParsedPresentationImport {
  title: string;
  slides: Array<{ title: string; body: string }>;
  sourceText: string;
  detectedFormat: 'pptx' | 'markdown' | 'text';
}

const MAX_ARCHIVE_BYTES = 12 * 1024 * 1024; // 12 MB raw upload cap
const MAX_INFLATED_TOTAL = 20 * 1024 * 1024; // 20 MB zip-bomb cap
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

function extractTextFromSlideXml(xml: string): { title: string; body: string } {
  const paragraphs: string[] = [];
  const pMatches = xml.matchAll(/<a:p\b[^>]*>([\s\S]*?)<\/a:p>/gi);
  for (const m of pMatches) {
    const chunk = m[1];
    const runs: string[] = [];
    for (const r of chunk.matchAll(/<a:t\b[^>]*>([\s\S]*?)<\/a:t>/gi)) {
      const decoded = decodeXmlEntities(r[1]).replace(/\s+/g, ' ').trim();
      if (decoded) runs.push(decoded);
    }
    const line = runs.join(' ').replace(/\s+/g, ' ').trim();
    if (line) paragraphs.push(line);
  }
  const title = (paragraphs[0] ?? 'Imported Slide').slice(0, 120);
  const body = paragraphs.slice(1).join('\n').slice(0, 1400);
  return { title, body };
}

/**
 * Safely reads PPTX (ZIP OOXML) slide XML entries from a Buffer using the ZIP
 * Central Directory with strict bounds and decompression size guards.
 */
export function parsePptxBuffer(
  buffer: Buffer,
  fallbackTitle = 'Imported Presentation'
): ParsedPresentationImport {
  if (!Buffer.isBuffer(buffer) || buffer.length < 22) {
    throw new Error('File is empty or not a valid PowerPoint (.pptx) archive.');
  }
  if (buffer.length > MAX_ARCHIVE_BYTES) {
    throw new Error('PowerPoint file exceeds the 12 MB limit.');
  }

  // Locate End of Central Directory (EOCD) signature 0x06054b50 from tail
  const minOffset = Math.max(0, buffer.length - 65557);
  let eocdOffset = -1;
  for (let i = buffer.length - 22; i >= minOffset; i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error('Invalid PowerPoint archive header.');
  }

  const totalEntries = buffer.readUInt16LE(eocdOffset + 10);
  const cdSize = buffer.readUInt32LE(eocdOffset + 12);
  const cdOffset = buffer.readUInt32LE(eocdOffset + 16);

  if (cdOffset + cdSize > buffer.length || totalEntries > 4000) {
    throw new Error('PowerPoint archive directory is malformed.');
  }

  const slideFiles: Array<{ num: number; xml: string }> = [];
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
    const entryName = buffer.toString('utf8', cursor + 46, nameEnd);
    cursor = nameEnd + extraLen + commentLen;

    const slideMatch = entryName.match(/^ppt\/slides\/slide(\d+)\.xml$/i);
    if (!slideMatch) continue;
    if (slideFiles.length >= MAX_SLIDE_ENTRIES) continue;
    if (uncompSize > 4 * 1024 * 1024 || inflatedTotal + uncompSize > MAX_INFLATED_TOTAL) {
      continue;
    }

    if (localHeaderOffset + 30 > buffer.length) continue;
    if (buffer.readUInt32LE(localHeaderOffset) !== 0x04034b50) continue;
    const localNameLen = buffer.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = buffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compSize;
    if (dataEnd > buffer.length) continue;

    const slice = buffer.subarray(dataStart, dataEnd);
    let rawBytes: Buffer;
    if (method === 0) {
      rawBytes = slice;
    } else if (method === 8) {
      rawBytes = zlib.inflateRawSync(slice, { maxOutputLength: 4 * 1024 * 1024 });
    } else {
      continue;
    }

    inflatedTotal += rawBytes.length;
    slideFiles.push({
      num: Number(slideMatch[1]) || slideFiles.length + 1,
      xml: rawBytes.toString('utf8'),
    });
  }

  if (slideFiles.length === 0) {
    throw new Error('No readable slides were found inside this PowerPoint file.');
  }

  slideFiles.sort((a, b) => a.num - b.num);
  const slides = slideFiles.map((sf) => extractTextFromSlideXml(sf.xml));
  const cleanTitle = slides[0]?.title || fallbackTitle;
  const sourceText = slides
    .map((s, idx) => `Slide ${idx + 1}: ${s.title}${s.body ? `\n${s.body}` : ''}`)
    .join('\n\n')
    .slice(0, 12000);

  return {
    title: cleanTitle.slice(0, 110),
    slides,
    sourceText,
    detectedFormat: 'pptx',
  };
}

/**
 * Splits Markdown or plain notes into structured slide sections.
 */
export function parseMarkdownOrTextSlides(
  rawText: string,
  fallbackTitle = 'Imported Presentation'
): ParsedPresentationImport {
  const cleaned = rawText.replace(/\r\n/g, '\n').trim().slice(0, 40000);
  if (!cleaned) {
    throw new Error('Imported document is empty.');
  }

  const isMarkdown = /^#{1,3}\s+/m.test(cleaned) || /^\s*---\s*$/m.test(cleaned);
  let chunks: string[] = [];

  if (/^\s*---\s*$/m.test(cleaned)) {
    chunks = cleaned
      .split(/^\s*---\s*$/m)
      .map((c) => c.trim())
      .filter(Boolean);
  } else if (/^#{1,2}\s+/m.test(cleaned)) {
    chunks = cleaned
      .split(/(?=^#{1,2}\s+)/m)
      .map((c) => c.trim())
      .filter(Boolean);
  } else {
    chunks = cleaned
      .split(/\n{2,}/)
      .map((c) => c.trim())
      .filter(Boolean);
  }

  const slides = chunks.slice(0, 25).map((chunk, idx) => {
    const lines = chunk
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    const first = (lines[0] ?? `Slide ${idx + 1}`).replace(/^#{1,6}\s+/, '').trim();
    const body = lines
      .slice(1)
      .map((l) => l.replace(/^[-*•]\s+/, '').trim())
      .filter(Boolean)
      .join('\n');
    return {
      title: first.slice(0, 110) || `Slide ${idx + 1}`,
      body: body.slice(0, 1200),
    };
  });

  const title = slides[0]?.title || fallbackTitle;
  const sourceText = slides
    .map((s, idx) => `Slide ${idx + 1}: ${s.title}${s.body ? `\n${s.body}` : ''}`)
    .join('\n\n')
    .slice(0, 12000);

  return {
    title: title.slice(0, 110),
    slides,
    sourceText,
    detectedFormat: isMarkdown ? 'markdown' : 'text',
  };
}
