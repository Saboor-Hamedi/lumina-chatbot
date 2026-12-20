import { resolveSlideTemplate } from '../data/slideTemplates';
import type { SlideDeckDocument } from '../slideTypes';
import { buildStoredZip, type ZipEntry } from './slidePptxExporter';

/**
 * Pure zero-dependency ECMA-376 Microsoft Word (.docx) OOXML exporter.
 * Converts any Lumina Slide Deck / Document into a cleanly formatted,
 * natively editable Word document (.docx) with styled cover header,
 * section headings, bullet points, KPI cards, comparison tables,
 * dialogue scripts, quiz questions + answer keys, code blocks, and notes.
 */

function xmlEsc(str: string): string {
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
  return fallback;
}

function p(
  text: string,
  opts?: {
    sizeHalfPt?: number;
    bold?: boolean;
    italic?: boolean;
    color?: string;
    spaceBefore?: number;
    spaceAfter?: number;
    indentLeft?: number;
    font?: string;
    rtl?: boolean;
    shading?: string;
  }
): string {
  const sz = opts?.sizeHalfPt ?? 22; // 11pt default
  const rPrParts: string[] = [
    `<w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/>`,
  ];
  if (opts?.bold) rPrParts.push('<w:b/>');
  if (opts?.italic) rPrParts.push('<w:i/>');
  if (opts?.color) rPrParts.push(`<w:color w:val="${hex6(opts.color)}"/>`);
  if (opts?.font) {
    const f = xmlEsc(opts.font);
    rPrParts.push(`<w:rFonts w:ascii="${f}" w:hAnsi="${f}" w:cs="${f}"/>`);
  }

  const pPrParts: string[] = [];
  if (opts?.rtl) pPrParts.push('<w:bidi/><w:jc w:val="right"/>');
  if (opts?.spaceBefore || opts?.spaceAfter) {
    pPrParts.push(
      `<w:spacing w:before="${opts.spaceBefore ?? 0}" w:after="${opts.spaceAfter ?? 120}"/>`
    );
  }
  if (opts?.indentLeft) {
    pPrParts.push(`<w:ind w:left="${opts.indentLeft}"/>`);
  }
  if (opts?.shading) {
    pPrParts.push(`<w:shd w:val="clear" w:color="auto" w:fill="${hex6(opts.shading)}"/>`);
  }

  const pPr = pPrParts.length > 0 ? `<w:pPr>${pPrParts.join('')}</w:pPr>` : '';
  return `<w:p>${pPr}<w:r><w:rPr>${rPrParts.join('')}</w:rPr><w:t xml:space="preserve">${xmlEsc(
    text
  )}</w:t></w:r></w:p>`;
}

function buildWordTable(headers: string[], rows: string[][], accentHex: string, rtl: boolean): string {
  const safeHeaders = headers.length > 0 ? headers : ['Column 1', 'Column 2'];
  const colW = Math.floor(9360 / safeHeaders.length);
  const cellXml = (text: string, isHeader: boolean) =>
    `<w:tc><w:tcPr><w:tcW w:w="${colW}" w:type="dxa"/>${
      isHeader ? `<w:shd w:val="clear" w:color="auto" w:fill="${accentHex}"/>` : ''
    }</w:tcPr>${p(text || ' ', {
      sizeHalfPt: isHeader ? 21 : 20,
      bold: isHeader,
      color: isHeader ? 'FFFFFF' : '1E293B',
      spaceAfter: 40,
      rtl,
    })}</w:tc>`;

  const headerTr = `<w:tr>${safeHeaders.map((h) => cellXml(h, true)).join('')}</w:tr>`;
  const bodyTrs = rows
    .slice(0, 20)
    .map((r) => `<w:tr>${safeHeaders.map((_, ci) => cellXml(r[ci] ?? '', false)).join('')}</w:tr>`)
    .join('');

  return `<w:tbl><w:tblPr><w:tblW w:w="9360" w:type="dxa"/><w:tblBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:left w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:right w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="E2E8F0"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="E2E8F0"/></w:tblBorders></w:tblPr>${headerTr}${bodyTrs}</w:tbl>`;
}

export function buildDocxArchiveBytes(deck: SlideDeckDocument): Uint8Array {
  const enc = new TextEncoder();
  const tpl = resolveSlideTemplate(deck.templateId, deck.brand, deck.master);
  const accent = hex6(tpl.accent, '2563EB');
  const rtl = deck.direction === 'rtl';
  const bodyBlocks: string[] = [];

  // Document Cover Title
  bodyBlocks.push(
    p(deck.title, {
      sizeHalfPt: 48,
      bold: true,
      color: '0F172A',
      spaceBefore: 0,
      spaceAfter: 120,
      rtl,
    })
  );
  if (deck.subtitle) {
    bodyBlocks.push(
      p(deck.subtitle, {
        sizeHalfPt: 26,
        color: '475569',
        spaceAfter: 240,
        rtl,
      })
    );
  }

  deck.slides.forEach((slide, idx) => {
    // Section Heading
    const heading = `${idx + 1}. ${slide.title}`;
    bodyBlocks.push(
      p(heading, {
        sizeHalfPt: 32,
        bold: true,
        color: accent,
        spaceBefore: 260,
        spaceAfter: 80,
        rtl,
      })
    );
    if (slide.subtitle) {
      bodyBlocks.push(
        p(slide.subtitle, {
          sizeHalfPt: 22,
          italic: true,
          color: '64748B',
          spaceAfter: 100,
          rtl,
        })
      );
    }

    if (slide.bullets && slide.bullets.length > 0) {
      for (const b of slide.bullets) {
        bodyBlocks.push(
          p(`•  ${b}`, {
            sizeHalfPt: 22,
            color: '1E293B',
            indentLeft: 360,
            spaceAfter: 80,
            rtl,
          })
        );
      }
    }

    if (slide.metrics && slide.metrics.length > 0) {
      for (const m of slide.metrics) {
        bodyBlocks.push(
          p(`${m.value} — ${m.label}${m.detail ? `: ${m.detail}` : ''}`, {
            sizeHalfPt: 22,
            bold: true,
            color: '0F172A',
            indentLeft: 360,
            spaceAfter: 80,
            rtl,
          })
        );
      }
    }

    if (slide.columns && slide.columns.length > 0) {
      for (const col of slide.columns) {
        bodyBlocks.push(
          p(col.heading, { sizeHalfPt: 24, bold: true, color: '0F172A', spaceBefore: 100, spaceAfter: 60, rtl })
        );
        for (const pt of col.points) {
          bodyBlocks.push(
            p(`•  ${pt}`, { sizeHalfPt: 22, color: '1E293B', indentLeft: 360, spaceAfter: 60, rtl })
          );
        }
      }
    }

    if (slide.timeline && slide.timeline.length > 0) {
      for (const st of slide.timeline) {
        bodyBlocks.push(
          p(`${st.phase} · ${st.title}: ${st.detail}`, {
            sizeHalfPt: 22,
            color: '1E293B',
            indentLeft: 360,
            spaceAfter: 80,
            rtl,
          })
        );
      }
    }

    if (slide.table && slide.table.headers.length > 0) {
      bodyBlocks.push(buildWordTable(slide.table.headers, slide.table.rows, accent, rtl));
      if (slide.table.caption) {
        bodyBlocks.push(p(slide.table.caption, { sizeHalfPt: 19, italic: true, color: '64748B', spaceBefore: 60, spaceAfter: 100, rtl }));
      }
    }

    if (slide.math) {
      bodyBlocks.push(
        p(slide.math.expression, {
          sizeHalfPt: 26,
          bold: true,
          color: '0F172A',
          font: 'Cambria Math',
          shading: 'F1F5F9',
          spaceBefore: 80,
          spaceAfter: 80,
        })
      );
      if (slide.math.explanation) {
        bodyBlocks.push(p(slide.math.explanation, { sizeHalfPt: 21, color: '334155', spaceAfter: 80, rtl }));
      }
      if (slide.math.steps && slide.math.steps.length > 0) {
        slide.math.steps.forEach((step, si) => {
          bodyBlocks.push(
            p(`${si + 1}.  ${step}`, { sizeHalfPt: 20, color: '1E293B', indentLeft: 360, spaceAfter: 50, rtl })
          );
        });
      }
    }

    if (slide.comparison) {
      bodyBlocks.push(
        buildWordTable(
          ['Dimension', slide.comparison.leftHeader, slide.comparison.rightHeader],
          slide.comparison.rows.map((r) => [r.label, r.left, r.right]),
          accent,
          rtl
        )
      );
    }

    if (slide.dialogue) {
      for (const t of slide.dialogue.turns) {
        const who = t.speaker === 'A' ? slide.dialogue.speakerA : slide.dialogue.speakerB;
        bodyBlocks.push(
          p(`${who}: "${t.text}"`, {
            sizeHalfPt: 22,
            color: '1E293B',
            indentLeft: 360,
            spaceAfter: 80,
            rtl,
          })
        );
      }
    }

    if (slide.quiz) {
      bodyBlocks.push(
        p(`Question: ${slide.quiz.question}`, {
          sizeHalfPt: 23,
          bold: true,
          color: '0F172A',
          spaceAfter: 80,
          rtl,
        })
      );
      slide.quiz.options.forEach((opt, oi) => {
        bodyBlocks.push(
          p(`${String.fromCharCode(65 + oi)}. ${opt}`, {
            sizeHalfPt: 21,
            color: '1E293B',
            indentLeft: 420,
            spaceAfter: 50,
            rtl,
          })
        );
      });
      bodyBlocks.push(
        p(
          `Answer (${String.fromCharCode(65 + slide.quiz.correctIndex)}): ${slide.quiz.explanation || ''}`,
          { sizeHalfPt: 20, italic: true, color: accent, indentLeft: 360, spaceAfter: 100, rtl }
        )
      );
    }

    if (slide.code) {
      bodyBlocks.push(
        p(slide.code.language.toUpperCase(), {
          sizeHalfPt: 18,
          bold: true,
          color: '475569',
          font: 'Consolas',
          spaceAfter: 40,
        })
      );
      for (const line of slide.code.code.split('\n')) {
        bodyBlocks.push(
          p(line || ' ', {
            sizeHalfPt: 19,
            color: '0F172A',
            font: 'Consolas',
            indentLeft: 300,
            spaceAfter: 20,
            shading: 'F1F5F9',
          })
        );
      }
    }

    if (slide.diagram && slide.diagram.nodes.length > 0) {
      slide.diagram.nodes.forEach((n, ni) => {
        bodyBlocks.push(
          p(`Step ${ni + 1} — ${n.label}${n.detail ? `: ${n.detail}` : ''}`, {
            sizeHalfPt: 22,
            color: '1E293B',
            indentLeft: 360,
            spaceAfter: 70,
            rtl,
          })
        );
      });
    }

    if (slide.quote) {
      bodyBlocks.push(
        p(`“${slide.quote.text}” — ${slide.quote.author}`, {
          sizeHalfPt: 23,
          italic: true,
          color: '334155',
          indentLeft: 360,
          spaceAfter: 100,
          rtl,
        })
      );
    }

    if (slide.callout) {
      bodyBlocks.push(
        p(`Key Takeaway: ${slide.callout}`, {
          sizeHalfPt: 21,
          bold: true,
          color: accent,
          spaceAfter: 100,
          rtl,
        })
      );
    }

    if (slide.notes?.trim()) {
      bodyBlocks.push(
        p(`Notes: ${slide.notes.trim()}`, {
          sizeHalfPt: 19,
          italic: true,
          color: '64748B',
          spaceAfter: 140,
          rtl,
        })
      );
    }
  });

  const entries: ZipEntry[] = [];
  const addText = (path: string, xml: string) => entries.push({ path, data: enc.encode(xml) });

  addText(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
  <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
  <Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>
</Types>`
  );

  addText(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>
</Relationships>`
  );

  addText(
    'word/_rels/document.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`
  );

  addText(
    'word/styles.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr></w:rPrDefault>
    <w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault>
  </w:docDefaults>
</w:styles>`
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
  <Application>Lumina Document Studio</Application>
</Properties>`
  );

  addText(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${bodyBlocks.join('\n    ')}
    <w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr>
  </w:body>
</w:document>`
  );

  return buildStoredZip(entries);
}

export async function exportSlideDeckToDocx(
  deck: SlideDeckDocument,
  onProgress?: (current: number, total: number) => void
): Promise<void> {
  onProgress?.(1, deck.slides.length);
  const bytes = buildDocxArchiveBytes(deck);
  onProgress?.(deck.slides.length, deck.slides.length);
  const copy = new Uint8Array(bytes.length);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
  const slug =
    deck.title
      .replace(/[^a-zA-Z0-9\s-]/g, ' ')
      .trim()
      .replace(/\s+/g, '_')
      .replace(/_+/g, '_')
      .slice(0, 64) || 'Lumina_Document';
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${slug}.docx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}
