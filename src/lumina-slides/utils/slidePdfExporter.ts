import { getSlideTemplate } from '../data/slideTemplates';
import type { SlideDeckDocument, SlideItem, SlideTemplateSpec } from '../slideTypes';

const CANVAS_W = 1920;
const CANVAS_H = 1080;
// Widescreen 16:9 PDF page dimensions in points (13.333in x 7.5in)
const PDF_PAGE_W = 960;
const PDF_PAGE_H = 540;

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const num = parseInt(full, 16);
  if (!Number.isFinite(num)) return `rgba(59,130,246,${alpha})`;
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r},${g},${b},${alpha})`;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 6
): string[] {
  const words = text.trim().split(/\s+/);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const next = `${current} ${words[i]}`;
    if (ctx.measureText(next).width <= maxWidth) {
      current = next;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length >= maxLines - 1) {
        const rest = [current, ...words.slice(i + 1)].join(' ');
        let clipped = rest;
        while (clipped.length > 3 && ctx.measureText(`${clipped}…`).width > maxWidth) {
          clipped = clipped.slice(0, -1).trimEnd();
        }
        lines.push(clipped !== rest ? `${clipped}…` : clipped);
        return lines;
      }
    }
  }
  lines.push(current);
  return lines;
}

function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines = 5
): number {
  const lines = wrapTextLines(ctx, text, maxWidth, maxLines);
  lines.forEach((line, idx) => {
    ctx.fillText(line, x, y + idx * lineHeight);
  });
  return y + lines.length * lineHeight;
}

function drawTemplateBackdrop(ctx: CanvasRenderingContext2D, tpl: SlideTemplateSpec) {
  const grad = ctx.createLinearGradient(0, 0, CANVAS_W, CANVAS_H);
  grad.addColorStop(0, tpl.bg);
  grad.addColorStop(1, tpl.bgSecondary);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

  ctx.save();
  switch (tpl.motif) {
    case 'architectural-grid': {
      ctx.strokeStyle = hexToRgba(tpl.accent, tpl.isDark ? 0.08 : 0.06);
      ctx.lineWidth = 1;
      for (let x = 120; x < CANVAS_W; x += 120) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, CANVAS_H);
        ctx.stroke();
      }
      for (let y = 120; y < CANVAS_H; y += 120) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(CANVAS_W, y);
        ctx.stroke();
      }
      ctx.fillStyle = tpl.accent;
      ctx.fillRect(0, 0, CANVAS_W, 8);
      break;
    }
    case 'split-rail': {
      ctx.fillStyle = hexToRgba(tpl.accent, tpl.isDark ? 0.14 : 0.09);
      ctx.fillRect(0, 0, 26, CANVAS_H);
      ctx.fillStyle = tpl.accent;
      ctx.fillRect(0, 0, 8, CANVAS_H);
      break;
    }
    case 'editorial-rule': {
      ctx.strokeStyle = hexToRgba(tpl.titleColor, 0.16);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(96, 68);
      ctx.lineTo(CANVAS_W - 96, 68);
      ctx.moveTo(96, CANVAS_H - 86);
      ctx.lineTo(CANVAS_W - 96, CANVAS_H - 86);
      ctx.stroke();
      ctx.fillStyle = tpl.accent;
      ctx.fillRect(96, 66, 110, 5);
      break;
    }
    case 'swiss-blocks': {
      ctx.fillStyle = tpl.accent;
      ctx.fillRect(96, 0, 12, 86);
      ctx.fillStyle = hexToRgba(tpl.accentSecondary, 0.06);
      ctx.fillRect(CANVAS_W - 260, 0, 260, CANVAS_H);
      break;
    }
    case 'corner-frame': {
      ctx.strokeStyle = hexToRgba(tpl.accent, 0.45);
      ctx.lineWidth = 2;
      ctx.strokeRect(48, 48, CANVAS_W - 96, CANVAS_H - 96);
      ctx.fillStyle = tpl.accent;
      ctx.fillRect(48, 48, 72, 4);
      ctx.fillRect(48, 48, 4, 72);
      ctx.fillRect(CANVAS_W - 120, CANVAS_H - 52, 72, 4);
      ctx.fillRect(CANVAS_W - 52, CANVAS_H - 120, 4, 72);
      break;
    }
    case 'subtle-orb': {
      const orb1 = ctx.createRadialGradient(CANVAS_W * 0.85, CANVAS_H * 0.16, 20, CANVAS_W * 0.85, CANVAS_H * 0.16, 520);
      orb1.addColorStop(0, hexToRgba(tpl.accent, 0.22));
      orb1.addColorStop(1, hexToRgba(tpl.accent, 0));
      ctx.fillStyle = orb1;
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

      const orb2 = ctx.createRadialGradient(CANVAS_W * 0.14, CANVAS_H * 0.88, 20, CANVAS_W * 0.14, CANVAS_H * 0.88, 420);
      orb2.addColorStop(0, hexToRgba(tpl.accentSecondary, 0.16));
      orb2.addColorStop(1, hexToRgba(tpl.accentSecondary, 0));
      ctx.fillStyle = orb2;
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
      break;
    }
    case 'diagonal-band': {
      ctx.fillStyle = hexToRgba(tpl.accent, tpl.isDark ? 0.12 : 0.08);
      ctx.beginPath();
      ctx.moveTo(CANVAS_W - 420, 0);
      ctx.lineTo(CANVAS_W, 0);
      ctx.lineTo(CANVAS_W, CANVAS_H);
      ctx.lineTo(CANVAS_W - 220, CANVAS_H);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'dot-matrix': {
      ctx.fillStyle = hexToRgba(tpl.accent, 0.16);
      for (let x = 80; x < CANVAS_W; x += 64) {
        for (let y = 80; y < CANVAS_H; y += 64) {
          ctx.beginPath();
          ctx.arc(x, y, 1.8, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      break;
    }
    case 'monolith-bar': {
      ctx.fillStyle = tpl.accent;
      ctx.fillRect(96, 86, 68, 8);
      ctx.fillStyle = hexToRgba(tpl.accent, 0.09);
      ctx.fillRect(0, CANVAS_H - 96, CANVAS_W, 96);
      break;
    }
    case 'blueprint': {
      ctx.strokeStyle = hexToRgba(tpl.accent, 0.15);
      ctx.lineWidth = 1;
      for (let x = 64; x < CANVAS_W; x += 64) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, CANVAS_H);
        ctx.stroke();
      }
      for (let y = 64; y < CANVAS_H; y += 64) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(CANVAS_W, y);
        ctx.stroke();
      }
      ctx.strokeStyle = hexToRgba(tpl.accent, 0.4);
      ctx.lineWidth = 2;
      ctx.strokeRect(56, 56, CANVAS_W - 112, CANVAS_H - 112);
      break;
    }
  }
  ctx.restore();
}

function renderSlideToCanvas(
  deck: SlideDeckDocument,
  slide: SlideItem,
  index: number,
  total: number
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = CANVAS_W;
  canvas.height = CANVAS_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const tpl = getSlideTemplate(deck.templateId);
  drawTemplateBackdrop(ctx, tpl);

  const padX = 112;
  const contentW = CANVAS_W - padX * 2;
  ctx.textBaseline = 'top';

  if (slide.layout === 'title') {
    let cursorY = 260;
    if (slide.kicker) {
      ctx.fillStyle = tpl.accent;
      ctx.font = `600 24px ${tpl.bodyFont}`;
      ctx.fillText(slide.kicker, padX, cursorY);
      cursorY += 54;
    }

    ctx.fillStyle = tpl.titleColor;
    ctx.font = `700 88px ${tpl.displayFont}`;
    cursorY = drawWrappedText(ctx, slide.title, padX, cursorY, contentW * 0.88, 102, 3);
    cursorY += 26;

    ctx.fillStyle = tpl.accent;
    ctx.fillRect(padX, cursorY, 112, 6);
    cursorY += 36;

    if (slide.subtitle) {
      ctx.fillStyle = tpl.textColor;
      ctx.font = `400 32px ${tpl.bodyFont}`;
      drawWrappedText(ctx, slide.subtitle, padX, cursorY, contentW * 0.78, 48, 3);
    }

    // Cover metadata line
    const metaParts = [deck.author || 'Lumina Workspace', new Date(deck.updatedAt).toLocaleDateString()].filter(Boolean);
    ctx.fillStyle = tpl.mutedColor;
    ctx.font = `500 22px ${tpl.bodyFont}`;
    ctx.fillText(metaParts.join('  ·  '), padX, CANVAS_H - 136);
  } else {
    // Standard slide header
    let cursorY = 104;
    if (slide.kicker) {
      ctx.fillStyle = tpl.accent;
      ctx.font = `600 22px ${tpl.bodyFont}`;
      ctx.fillText(slide.kicker, padX, cursorY);
      cursorY += 42;
    }

    ctx.fillStyle = tpl.titleColor;
    ctx.font = `700 54px ${tpl.displayFont}`;
    cursorY = drawWrappedText(ctx, slide.title, padX, cursorY, contentW, 64, 2);

    if (slide.subtitle) {
      cursorY += 12;
      ctx.fillStyle = tpl.mutedColor;
      ctx.font = `400 26px ${tpl.bodyFont}`;
      cursorY = drawWrappedText(ctx, slide.subtitle, padX, cursorY, contentW * 0.88, 36, 2);
    }

    cursorY += 34;

    if (slide.layout === 'metrics' && slide.metrics && slide.metrics.length > 0) {
      const count = slide.metrics.length;
      const gap = 32;
      const cardW = (contentW - gap * (count - 1)) / count;
      const cardH = 340;

      slide.metrics.forEach((m, i) => {
        const cx = padX + i * (cardW + gap);
        drawRoundedRect(ctx, cx, cursorY, cardW, cardH, 20);
        ctx.fillStyle = tpl.surface;
        ctx.fill();
        ctx.strokeStyle = tpl.surfaceBorder;
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.fillStyle = tpl.accent;
        ctx.fillRect(cx + 32, cursorY + 34, 48, 5);

        ctx.fillStyle = tpl.titleColor;
        ctx.font = `700 72px ${tpl.displayFont}`;
        ctx.fillText(m.value, cx + 32, cursorY + 62, cardW - 64);

        ctx.fillStyle = tpl.textColor;
        ctx.font = `600 26px ${tpl.bodyFont}`;
        drawWrappedText(ctx, m.label, cx + 32, cursorY + 168, cardW - 64, 34, 2);

        if (m.detail) {
          ctx.fillStyle = tpl.mutedColor;
          ctx.font = `400 22px ${tpl.bodyFont}`;
          drawWrappedText(ctx, m.detail, cx + 32, cursorY + 236, cardW - 64, 30, 3);
        }
      });

      if (slide.callout) {
        ctx.fillStyle = tpl.mutedColor;
        ctx.font = `500 24px ${tpl.bodyFont}`;
        drawWrappedText(ctx, slide.callout, padX, cursorY + cardH + 42, contentW, 34, 2);
      }
    } else if (slide.layout === 'two-column' && slide.columns) {
      const gap = 40;
      const colW = (contentW - gap) / 2;
      const colH = Math.min(540, CANVAS_H - cursorY - 120);

      slide.columns.forEach((col, ci) => {
        const cx = padX + ci * (colW + gap);
        drawRoundedRect(ctx, cx, cursorY, colW, colH, 20);
        ctx.fillStyle = tpl.surface;
        ctx.fill();
        ctx.strokeStyle = tpl.surfaceBorder;
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.fillStyle = ci === 0 ? tpl.mutedColor : tpl.accent;
        ctx.font = `700 28px ${tpl.displayFont}`;
        ctx.fillText(col.heading, cx + 36, cursorY + 34, colW - 72);

        ctx.strokeStyle = tpl.surfaceBorder;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(cx + 36, cursorY + 82);
        ctx.lineTo(cx + colW - 36, cursorY + 82);
        ctx.stroke();

        let py = cursorY + 108;
        ctx.font = `400 24px ${tpl.bodyFont}`;
        for (const pt of col.points.slice(0, 5)) {
          ctx.fillStyle = ci === 0 ? tpl.mutedColor : tpl.accent;
          ctx.beginPath();
          ctx.arc(cx + 46, py + 14, 4.5, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = tpl.textColor;
          py = drawWrappedText(ctx, pt, cx + 68, py, colW - 104, 34, 3) + 18;
          if (py > cursorY + colH - 42) break;
        }
      });
    } else if (slide.layout === 'timeline' && slide.timeline && slide.timeline.length > 0) {
      const steps = slide.timeline;
      const count = steps.length;
      const gap = 28;
      const stepW = (contentW - gap * (count - 1)) / count;
      const lineY = cursorY + 56;

      ctx.strokeStyle = hexToRgba(tpl.accent, 0.35);
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(padX + 24, lineY);
      ctx.lineTo(padX + contentW - 24, lineY);
      ctx.stroke();

      steps.forEach((step, idx) => {
        const sx = padX + idx * (stepW + gap);
        ctx.fillStyle = tpl.accent;
        ctx.beginPath();
        ctx.arc(sx + 24, lineY, 14, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = tpl.accent;
        ctx.font = `700 22px ${tpl.bodyFont}`;
        ctx.fillText(step.phase, sx + 4, cursorY);

        drawRoundedRect(ctx, sx, lineY + 38, stepW, 340, 16);
        ctx.fillStyle = tpl.surface;
        ctx.fill();
        ctx.strokeStyle = tpl.surfaceBorder;
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.fillStyle = tpl.titleColor;
        ctx.font = `700 26px ${tpl.displayFont}`;
        const afterTitle = drawWrappedText(ctx, step.title, sx + 26, lineY + 64, stepW - 52, 34, 2);

        ctx.fillStyle = tpl.textColor;
        ctx.font = `400 22px ${tpl.bodyFont}`;
        drawWrappedText(ctx, step.detail, sx + 26, afterTitle + 16, stepW - 52, 32, 5);
      });
    } else if (slide.layout === 'comparison' && slide.comparison) {
      const comp = slide.comparison;
      const tableH = Math.min(520, CANVAS_H - cursorY - 120);
      drawRoundedRect(ctx, padX, cursorY, contentW, tableH, 18);
      ctx.fillStyle = tpl.surface;
      ctx.fill();
      ctx.strokeStyle = tpl.surfaceBorder;
      ctx.lineWidth = 2;
      ctx.stroke();

      const col1W = contentW * 0.28;
      const col2W = contentW * 0.36;
      const headerH = 72;

      ctx.fillStyle = hexToRgba(tpl.accent, tpl.isDark ? 0.14 : 0.08);
      drawRoundedRect(ctx, padX, cursorY, contentW, headerH, 18);
      ctx.fill();

      ctx.font = `700 24px ${tpl.displayFont}`;
      ctx.fillStyle = tpl.mutedColor;
      ctx.fillText('Dimension', padX + 32, cursorY + 22);
      ctx.fillStyle = tpl.titleColor;
      ctx.fillText(comp.leftHeader, padX + col1W + 24, cursorY + 22);
      ctx.fillStyle = tpl.accent;
      ctx.fillText(comp.rightHeader, padX + col1W + col2W + 24, cursorY + 22);

      const rows = comp.rows.slice(0, 6);
      const rowH = Math.floor((tableH - headerH) / Math.max(1, rows.length));
      rows.forEach((row, idx) => {
        const ry = cursorY + headerH + idx * rowH;
        if (idx > 0) {
          ctx.strokeStyle = tpl.surfaceBorder;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(padX, ry);
          ctx.lineTo(padX + contentW, ry);
          ctx.stroke();
        }
        ctx.font = `600 22px ${tpl.bodyFont}`;
        ctx.fillStyle = tpl.titleColor;
        drawWrappedText(ctx, row.label, padX + 32, ry + 22, col1W - 48, 30, 2);

        ctx.font = `400 22px ${tpl.bodyFont}`;
        ctx.fillStyle = tpl.mutedColor;
        drawWrappedText(ctx, row.left, padX + col1W + 24, ry + 22, col2W - 48, 30, 2);

        ctx.font = `500 22px ${tpl.bodyFont}`;
        ctx.fillStyle = tpl.textColor;
        drawWrappedText(ctx, row.right, padX + col1W + col2W + 24, ry + 22, contentW - col1W - col2W - 48, 30, 2);
      });
    } else if (slide.layout === 'quote' && slide.quote) {
      drawRoundedRect(ctx, padX, cursorY + 20, contentW, 430, 24);
      ctx.fillStyle = tpl.surface;
      ctx.fill();
      ctx.strokeStyle = tpl.surfaceBorder;
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = tpl.accent;
      ctx.font = `700 96px ${tpl.displayFont}`;
      ctx.fillText('“', padX + 52, cursorY + 42);

      ctx.fillStyle = tpl.titleColor;
      ctx.font = `500 38px ${tpl.displayFont}`;
      const afterQuote = drawWrappedText(ctx, slide.quote.text, padX + 76, cursorY + 128, contentW - 152, 54, 4);

      ctx.fillStyle = tpl.accent;
      ctx.font = `700 24px ${tpl.bodyFont}`;
      ctx.fillText(slide.quote.author, padX + 76, Math.min(cursorY + 368, afterQuote + 28));
      if (slide.quote.role) {
        ctx.fillStyle = tpl.mutedColor;
        ctx.font = `400 21px ${tpl.bodyFont}`;
        ctx.fillText(slide.quote.role, padX + 76, Math.min(cursorY + 402, afterQuote + 62));
      }
    } else {
      // Bullets or Closing layout
      const items = slide.bullets ?? [];
      let py = cursorY + 8;
      items.slice(0, 6).forEach((item, idx) => {
        ctx.fillStyle = tpl.accent;
        ctx.font = `700 22px ${tpl.bodyFont}`;
        ctx.fillText(String(idx + 1).padStart(2, '0'), padX, py + 4);

        ctx.fillStyle = tpl.textColor;
        ctx.font = `400 29px ${tpl.bodyFont}`;
        py = drawWrappedText(ctx, item, padX + 58, py, contentW - 72, 42, 3) + 26;
      });

      if (slide.callout) {
        const boxY = Math.min(CANVAS_H - 210, Math.max(py + 18, CANVAS_H - 230));
        drawRoundedRect(ctx, padX, boxY, contentW, 92, 16);
        ctx.fillStyle = hexToRgba(tpl.accent, tpl.isDark ? 0.16 : 0.1);
        ctx.fill();
        ctx.strokeStyle = hexToRgba(tpl.accent, 0.35);
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.fillStyle = tpl.titleColor;
        ctx.font = `600 25px ${tpl.bodyFont}`;
        drawWrappedText(ctx, slide.callout, padX + 32, boxY + 28, contentW - 64, 34, 2);
      }
    }
  }

  // Slide footer (subtle title + tabular page counter)
  ctx.fillStyle = tpl.mutedColor;
  ctx.font = `500 19px ${tpl.bodyFont}`;
  ctx.fillText(deck.title, padX, CANVAS_H - 64, contentW - 220);

  const pageLabel = `${String(index + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`;
  const labelW = ctx.measureText(pageLabel).width;
  ctx.fillText(pageLabel, CANVAS_W - padX - labelW, CANVAS_H - 64);

  return canvas;
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(',')[1] ?? '';
  const bin = atob(base64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

/**
 * Pure zero-dependency PDF 1.4 encoder that packs high-DPI 16:9 JPEG slide renders
 * into a multi-page widescreen PDF document with exact byte-offset xref table.
 */
function buildMultiPagePdfFromJpegs(pages: Array<{ bytes: Uint8Array; width: number; height: number }>): Uint8Array {
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  let offset = 0;

  const pushStr = (s: string) => {
    const b = encoder.encode(s);
    chunks.push(b);
    offset += b.length;
  };
  const pushBytes = (b: Uint8Array) => {
    chunks.push(b);
    offset += b.length;
  };

  pushStr('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');

  // Object allocation:
  // 1 = Catalog, 2 = Pages, then for each page i (0..n-1):
  //   pageObj = 3 + i*3
  //   contentObj = 4 + i*3
  //   imageObj = 5 + i*3
  const totalObjects = 2 + pages.length * 3;
  const offsets: number[] = new Array(totalObjects + 1).fill(0);

  // 1: Catalog
  offsets[1] = offset;
  pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  // 2: Pages
  offsets[2] = offset;
  const kidsRefs = pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ');
  pushStr(`2 0 obj\n<< /Type /Pages /Kids [${kidsRefs}] /Count ${pages.length} >>\nendobj\n`);

  pages.forEach((p, i) => {
    const pageId = 3 + i * 3;
    const contentId = 4 + i * 3;
    const imageId = 5 + i * 3;

    // Page object
    offsets[pageId] = offset;
    pushStr(
      `${pageId} 0 obj\n` +
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PDF_PAGE_W} ${PDF_PAGE_H}] ` +
        `/Resources << /XObject << /Im${i} ${imageId} 0 R >> >> /Contents ${contentId} 0 R >>\n` +
        `endobj\n`
    );

    // Content stream drawing the slide full-bleed across the 16:9 widescreen page
    const streamCmd = `q\n${PDF_PAGE_W} 0 0 ${PDF_PAGE_H} 0 0 cm\n/Im${i} Do\nQ\n`;
    const streamBytes = encoder.encode(streamCmd);
    offsets[contentId] = offset;
    pushStr(`${contentId} 0 obj\n<< /Length ${streamBytes.length} >>\nstream\n`);
    pushBytes(streamBytes);
    pushStr('endstream\nendobj\n');

    // JPEG Image XObject
    offsets[imageId] = offset;
    pushStr(
      `${imageId} 0 obj\n` +
        `<< /Type /XObject /Subtype /Image /Width ${p.width} /Height ${p.height} ` +
        `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.bytes.length} >>\n` +
        `stream\n`
    );
    pushBytes(p.bytes);
    pushStr('\nendstream\nendobj\n');
  });

  const xrefOffset = offset;
  pushStr(`xref\n0 ${totalObjects + 1}\n`);
  pushStr('0000000000 65535 f \n');
  for (let id = 1; id <= totalObjects; id++) {
    pushStr(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`);
  }
  pushStr(
    `trailer\n<< /Size ${totalObjects + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`
  );

  const merged = new Uint8Array(offset);
  let pos = 0;
  for (const c of chunks) {
    merged.set(c, pos);
    pos += c.length;
  }
  return merged;
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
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

export async function exportSlideDeckToPdf(
  deck: SlideDeckDocument,
  onProgress?: (current: number, total: number) => void
): Promise<void> {
  if (typeof document !== 'undefined' && 'fonts' in document) {
    try {
      await document.fonts.ready;
    } catch {
      // Proceed with fallback font metrics
    }
  }

  const total = deck.slides.length;
  const pages: Array<{ bytes: Uint8Array; width: number; height: number }> = [];

  for (let i = 0; i < total; i++) {
    onProgress?.(i + 1, total);
    const canvas = renderSlideToCanvas(deck, deck.slides[i], i, total);
    const jpegUrl = canvas.toDataURL('image/jpeg', 0.94);
    pages.push({
      bytes: dataUrlToUint8Array(jpegUrl),
      width: CANVAS_W,
      height: CANVAS_H,
    });
    // Yield briefly so UI progress bar paints smoothly for 15–20+ slide decks
    if (i % 3 === 2) {
      await new Promise((r) => window.setTimeout(r, 8));
    }
  }

  const pdfBytes = buildMultiPagePdfFromJpegs(pages);
  const pdfCopy = new Uint8Array(pdfBytes.length);
  pdfCopy.set(pdfBytes);
  const blob = new Blob([pdfCopy.buffer], { type: 'application/pdf' });
  triggerDownload(blob, safeFilename(deck.title, 'pdf'));
}

export function exportSingleSlideToPng(deck: SlideDeckDocument, slideIndex: number): void {
  const slide = deck.slides[slideIndex];
  if (!slide) return;
  const canvas = renderSlideToCanvas(deck, slide, slideIndex, deck.slides.length);
  canvas.toBlob((blob) => {
    if (!blob) return;
    triggerDownload(blob, safeFilename(`${deck.title}-slide-${slideIndex + 1}`, 'png'));
  }, 'image/png');
}

export function exportSlideDeckToJson(deck: SlideDeckDocument): void {
  const blob = new Blob([JSON.stringify(deck, null, 2)], { type: 'application/json' });
  triggerDownload(blob, safeFilename(deck.title, 'lumina-slides.json'));
}
