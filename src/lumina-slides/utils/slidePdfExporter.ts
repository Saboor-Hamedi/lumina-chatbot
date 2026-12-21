import { resolveSlideTemplate } from '../data/slideTemplates';
import type { SlideChartSpec, SlideDeckDocument, SlideItem, SlideTemplateSpec } from '../slideTypes';
import { buildEditorialSlideVisualUrl } from './slideVisualArt';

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

function loadImageElement(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = window.setTimeout(() => resolve(null), 7000);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

function drawFittedImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
  fit: 'cover' | 'contain',
  surfaceColor: string,
  borderColor: string
) {
  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, radius);
  ctx.fillStyle = surfaceColor;
  ctx.fill();
  ctx.clip();

  const iw = img.naturalWidth || img.width || 1200;
  const ih = img.naturalHeight || img.height || 900;
  const scale = fit === 'contain' ? Math.min(w / iw, h / ih) : Math.max(w / iw, h / ih);
  const dw = iw * scale;
  const dh = ih * scale;
  const dx = x + (w - dw) / 2;
  const dy = y + (h - dh) / 2;
  ctx.drawImage(img, dx, dy, dw, dh);
  ctx.restore();

  if (radius > 0) {
    ctx.save();
    drawRoundedRect(ctx, x, y, w, h, radius);
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }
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

function drawBulletsList(
  ctx: CanvasRenderingContext2D,
  tpl: SlideTemplateSpec,
  slide: SlideItem,
  x: number,
  startY: number,
  width: number,
  compact: boolean
) {
  const items = slide.bullets ?? [];
  let py = startY + 8;
  const fontSize = compact ? 26 : 29;
  const lineH = compact ? 36 : 42;
  const gap = compact ? 20 : 26;

  items.slice(0, 6).forEach((item, idx) => {
    ctx.fillStyle = tpl.accent;
    ctx.font = `700 22px ${tpl.bodyFont}`;
    ctx.fillText(String(idx + 1).padStart(2, '0'), x, py + 4);

    ctx.fillStyle = tpl.textColor;
    ctx.font = `400 ${fontSize}px ${tpl.bodyFont}`;
    py = drawWrappedText(ctx, item, x + 56, py, width - 64, lineH, 3) + gap;
  });

  if (slide.callout) {
    const boxY = Math.min(CANVAS_H - 210, Math.max(py + 12, CANVAS_H - 230));
    drawRoundedRect(ctx, x, boxY, width, 88, 16);
    ctx.fillStyle = hexToRgba(tpl.accent, tpl.isDark ? 0.16 : 0.1);
    ctx.fill();
    ctx.strokeStyle = hexToRgba(tpl.accent, 0.35);
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = tpl.titleColor;
    ctx.font = `600 24px ${tpl.bodyFont}`;
    drawWrappedText(ctx, slide.callout, x + 28, boxY + 26, width - 56, 32, 2);
  }
}

export async function renderSlideToCanvas(
  deck: SlideDeckDocument,
  slide: SlideItem,
  index: number,
  total: number
): Promise<HTMLCanvasElement> {
  const canvas = document.createElement('canvas');
  canvas.width = CANVAS_W;
  canvas.height = CANVAS_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const effectiveTemplateId = slide.templateId ?? deck.templateId;
  const tpl = resolveSlideTemplate(effectiveTemplateId, deck.brand, deck.master);
  drawTemplateBackdrop(ctx, tpl);

  // Optional Slide Master subtle texture overlay
  if (deck.master?.texture === 'dots') {
    ctx.save();
    ctx.fillStyle = hexToRgba(tpl.accent, 0.14);
    for (let x = 48; x < CANVAS_W; x += 48) {
      for (let y = 48; y < CANVAS_H; y += 48) {
        ctx.beginPath();
        ctx.arc(x, y, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  } else if (deck.master?.texture === 'grid') {
    ctx.save();
    ctx.strokeStyle = hexToRgba(tpl.accent, 0.08);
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
    ctx.restore();
  } else if (deck.master?.texture === 'mesh') {
    ctx.save();
    const g1 = ctx.createRadialGradient(CANVAS_W * 0.18, CANVAS_H * 0.22, 10, CANVAS_W * 0.18, CANVAS_H * 0.22, 540);
    g1.addColorStop(0, hexToRgba(tpl.accent, 0.16));
    g1.addColorStop(1, hexToRgba(tpl.accent, 0));
    ctx.fillStyle = g1;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    const g2 = ctx.createRadialGradient(CANVAS_W * 0.85, CANVAS_H * 0.8, 10, CANVAS_W * 0.85, CANVAS_H * 0.8, 520);
    g2.addColorStop(0, hexToRgba(tpl.accentSecondary, 0.14));
    g2.addColorStop(1, hexToRgba(tpl.accentSecondary, 0));
    ctx.fillStyle = g2;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    ctx.restore();
  }

  // Optional Slide Master running header
  if (deck.master?.headerText?.trim() && slide.layout !== 'title') {
    ctx.fillStyle = tpl.mutedColor;
    ctx.font = `600 18px ${tpl.bodyFont}`;
    ctx.fillText(deck.master.headerText.trim(), 112, 34);
  }

  // Resolve slide image (explicit image or default editorial visual for 'visual' layout)
  const fallbackArtUrl = buildEditorialSlideVisualUrl(
    slide.image?.prompt || slide.title || deck.title,
    effectiveTemplateId
  );
  const effectiveImage =
    slide.image?.url
      ? slide.image
      : slide.layout === 'visual'
        ? { url: fallbackArtUrl, position: 'right' as const, fit: 'cover' as const }
        : null;

  let loadedImg: HTMLImageElement | null = null;
  if (effectiveImage) {
    loadedImg =
      (await loadImageElement(effectiveImage.url)) || (await loadImageElement(fallbackArtUrl));
  }

  // Full-bleed background image + measured contrast scrim
  if (effectiveImage?.position === 'background' && loadedImg) {
    drawFittedImage(ctx, loadedImg, 0, 0, CANVAS_W, CANVAS_H, 0, 'cover', tpl.bg, tpl.bg);
    const scrim = ctx.createLinearGradient(0, 0, CANVAS_W, CANVAS_H * 0.4);
    scrim.addColorStop(0, hexToRgba(tpl.bg, 0.92));
    scrim.addColorStop(0.56, hexToRgba(tpl.bg, 0.76));
    scrim.addColorStop(1, hexToRgba(tpl.bgSecondary, 0.56));
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    drawTemplateBackdropOverlayAccent(ctx, tpl);
  }

  const padX = 112;
  const contentW = CANVAS_W - padX * 2;
  ctx.textBaseline = 'top';

  const hasSplitImage =
    Boolean(effectiveImage && loadedImg) &&
    (effectiveImage!.position === 'right' || effectiveImage!.position === 'left') &&
    (slide.layout === 'title' ||
      slide.layout === 'visual' ||
      slide.layout === 'bullets' ||
      slide.layout === 'closing');
  const hasTopImage =
    Boolean(effectiveImage && loadedImg) &&
    effectiveImage!.position === 'top' &&
    (slide.layout === 'visual' || slide.layout === 'bullets' || slide.layout === 'closing');

  if (slide.layout === 'title') {
    const gap = 72;
    const textW = hasSplitImage ? Math.round((contentW - gap) * 0.54) : contentW * 0.88;
    const imgW = contentW - gap - textW;
    const textX =
      hasSplitImage && effectiveImage?.position === 'left' ? padX + imgW + gap : padX;
    const imgX =
      hasSplitImage && effectiveImage?.position === 'left' ? padX : padX + textW + gap;

    let cursorY = 250;
    if (slide.kicker) {
      ctx.fillStyle = tpl.accent;
      ctx.font = `600 24px ${tpl.bodyFont}`;
      ctx.fillText(slide.kicker, textX, cursorY);
      cursorY += 52;
    }

    ctx.fillStyle = tpl.titleColor;
    ctx.font = `700 ${hasSplitImage ? 74 : 88}px ${tpl.displayFont}`;
    cursorY = drawWrappedText(
      ctx,
      slide.title,
      textX,
      cursorY,
      textW,
      hasSplitImage ? 88 : 102,
      3
    );
    cursorY += 26;

    ctx.fillStyle = tpl.accent;
    ctx.fillRect(textX, cursorY, 112, 6);
    cursorY += 34;

    if (slide.subtitle) {
      ctx.fillStyle = tpl.textColor;
      ctx.font = `400 30px ${tpl.bodyFont}`;
      drawWrappedText(ctx, slide.subtitle, textX, cursorY, textW * 0.96, 44, 3);
    }

    const metaParts = [
      deck.author || 'Lumina Workspace',
      new Date(deck.updatedAt).toLocaleDateString(),
    ].filter(Boolean);
    ctx.fillStyle = tpl.mutedColor;
    ctx.font = `500 22px ${tpl.bodyFont}`;
    ctx.fillText(metaParts.join('  ·  '), textX, CANVAS_H - 136);

    if (hasSplitImage && loadedImg && effectiveImage) {
      drawFittedImage(
        ctx,
        loadedImg,
        imgX,
        196,
        imgW,
        660,
        24,
        effectiveImage.fit ?? 'cover',
        tpl.surface,
        tpl.surfaceBorder
      );
      if (effectiveImage.caption) {
        ctx.fillStyle = tpl.mutedColor;
        ctx.font = `400 20px ${tpl.bodyFont}`;
        ctx.fillText(effectiveImage.caption, imgX, 874, imgW);
      }
    }
  } else {
    // Standard slide header
    let cursorY = 98;
    if (slide.kicker) {
      ctx.fillStyle = tpl.accent;
      ctx.font = `600 22px ${tpl.bodyFont}`;
      ctx.fillText(slide.kicker, padX, cursorY);
      cursorY += 40;
    }

    ctx.fillStyle = tpl.titleColor;
    ctx.font = `700 54px ${tpl.displayFont}`;
    cursorY = drawWrappedText(ctx, slide.title, padX, cursorY, contentW, 64, 2);

    if (slide.subtitle) {
      cursorY += 10;
      ctx.fillStyle = tpl.mutedColor;
      ctx.font = `400 25px ${tpl.bodyFont}`;
      cursorY = drawWrappedText(ctx, slide.subtitle, padX, cursorY, contentW * 0.88, 34, 2);
    }

    cursorY += 32;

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
    } else if (slide.layout === 'table' && slide.table && slide.table.headers.length > 0) {
      const headers = slide.table.headers.slice(0, 6);
      const rows = slide.table.rows.slice(0, 8);
      const tableH = Math.min(540, CANVAS_H - cursorY - 120);
      drawRoundedRect(ctx, padX, cursorY, contentW, tableH, 18);
      ctx.fillStyle = tpl.surface;
      ctx.fill();
      ctx.strokeStyle = tpl.surfaceBorder;
      ctx.lineWidth = 2;
      ctx.stroke();

      const headerH = 68;
      const colW = contentW / headers.length;
      ctx.fillStyle = tpl.accent;
      drawRoundedRect(ctx, padX, cursorY, contentW, headerH, 18);
      ctx.fill();

      ctx.font = `700 22px ${tpl.displayFont}`;
      ctx.fillStyle = tpl.accentText || '#FFFFFF';
      headers.forEach((h, hi) => {
        ctx.fillText(h, padX + hi * colW + 22, cursorY + 20, colW - 36);
      });

      const rowH = Math.floor((tableH - headerH) / Math.max(1, rows.length));
      rows.forEach((r, ri) => {
        const ry = cursorY + headerH + ri * rowH;
        if (ri > 0) {
          ctx.strokeStyle = tpl.surfaceBorder;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(padX, ry);
          ctx.lineTo(padX + contentW, ry);
          ctx.stroke();
        }
        ctx.font = `400 21px ${tpl.bodyFont}`;
        ctx.fillStyle = tpl.textColor;
        headers.forEach((_, ci) => {
          ctx.fillText(r[ci] ?? '', padX + ci * colW + 22, ry + Math.max(14, (rowH - 24) / 2), colW - 36);
        });
      });
    } else if (slide.layout === 'math' && slide.math) {
      drawRoundedRect(ctx, padX, cursorY, contentW, 210, 22);
      ctx.fillStyle = tpl.surface;
      ctx.fill();
      ctx.strokeStyle = tpl.accent;
      ctx.lineWidth = 2.5;
      ctx.stroke();

      ctx.fillStyle = tpl.titleColor;
      ctx.font = `700 40px "Cambria Math", Georgia, serif`;
      drawWrappedText(ctx, slide.math.expression, padX + 48, cursorY + 64, contentW - 96, 52, 2);

      let my = cursorY + 238;
      if (slide.math.explanation) {
        ctx.fillStyle = tpl.textColor;
        ctx.font = `500 25px ${tpl.bodyFont}`;
        my = drawWrappedText(ctx, slide.math.explanation, padX, my, contentW, 34, 2) + 20;
      }
      if (slide.math.steps && slide.math.steps.length > 0) {
        slide.math.steps.slice(0, 4).forEach((st, si) => {
          ctx.fillStyle = tpl.accent;
          ctx.font = `700 22px ${tpl.bodyFont}`;
          ctx.fillText(`${si + 1}.`, padX, my);
          ctx.fillStyle = tpl.textColor;
          ctx.font = `400 23px ${tpl.bodyFont}`;
          my = drawWrappedText(ctx, st, padX + 42, my, contentW - 42, 32, 2) + 12;
        });
      }
    } else if (slide.layout === 'chart' && slide.chart && slide.chart.data.length > 0) {
      drawChartCard(ctx, tpl, slide.chart, padX, cursorY, contentW, Math.min(540, CANVAS_H - cursorY - 140));
      if (slide.callout) {
        ctx.fillStyle = tpl.mutedColor;
        ctx.font = `500 23px ${tpl.bodyFont}`;
        drawWrappedText(ctx, slide.callout, padX, CANVAS_H - 122, contentW, 30, 1);
      }
    } else if (hasSplitImage && loadedImg && effectiveImage) {
      const gap = 56;
      const textW = Math.round((contentW - gap) * 0.54);
      const imgW = contentW - gap - textW;
      const imgH = Math.min(590, CANVAS_H - cursorY - 126);
      const textX = effectiveImage.position === 'left' ? padX + imgW + gap : padX;
      const imgX = effectiveImage.position === 'left' ? padX : padX + textW + gap;

      drawBulletsList(ctx, tpl, slide, textX, cursorY, textW, true);
      drawFittedImage(
        ctx,
        loadedImg,
        imgX,
        cursorY,
        imgW,
        imgH,
        22,
        effectiveImage.fit ?? 'cover',
        tpl.surface,
        tpl.surfaceBorder
      );
      if (effectiveImage.caption) {
        ctx.fillStyle = tpl.mutedColor;
        ctx.font = `400 20px ${tpl.bodyFont}`;
        ctx.fillText(effectiveImage.caption, imgX, cursorY + imgH + 14, imgW);
      }
    } else if (hasTopImage && loadedImg && effectiveImage) {
      const bannerH = 290;
      drawFittedImage(
        ctx,
        loadedImg,
        padX,
        cursorY,
        contentW,
        bannerH,
        20,
        effectiveImage.fit ?? 'cover',
        tpl.surface,
        tpl.surfaceBorder
      );
      drawBulletsList(ctx, tpl, slide, padX, cursorY + bannerH + 28, contentW, true);
    } else {
      drawBulletsList(ctx, tpl, slide, padX, cursorY, contentW, false);
    }
  }

  // Optional Brand Kit Logo Watermark (top-right)
  if (deck.brand?.logoUrl) {
    const logoImg = await loadImageElement(deck.brand.logoUrl);
    if (logoImg) {
      const maxW = 220;
      const maxH = 64;
      const lw = logoImg.naturalWidth || 200;
      const lh = logoImg.naturalHeight || 60;
      const s = Math.min(maxW / lw, maxH / lh);
      const dw = lw * s;
      const dh = lh * s;
      ctx.save();
      ctx.globalAlpha = 0.92;
      ctx.drawImage(logoImg, CANVAS_W - padX - dw, 48, dw, dh);
      ctx.restore();
    }
  }

  // Freeform Canvas Overlay Elements (including native Mermaid v12 diagrams & images)
  if (slide.overlays && slide.overlays.length > 0) {
    for (const ov of slide.overlays) {
      const ox = (ov.x / 100) * CANVAS_W;
      const oy = (ov.y / 100) * CANVAS_H;
      const ow = Math.max(48, (ov.w / 100) * CANVAS_W);
      const oh = Math.max(36, (ov.h / 100) * CANVAS_H);

      if (ov.kind === 'image' || ov.kind === '3d-model' || ov.mermaid) {
        let imgEl: HTMLImageElement | null = null;
        if (ov.mermaid) {
          try {
            const mermaidMod = await import('mermaid');
            const mermaid = mermaidMod.default;
            mermaid.initialize({
              startOnLoad: false,
              securityLevel: 'strict',
              theme: tpl.isDark ? 'dark' : 'default',
              fontFamily: tpl.bodyFont || 'Inter, system-ui, sans-serif',
              flowchart: { useMaxWidth: true, htmlLabels: false, curve: 'basis' },
            });
            const mId = `lumina-pdf-mmd-${Date.now()}-${Math.floor(Math.random() * 100000)}`;
            const { svg } = await mermaid.render(mId, ov.mermaid.trim());
            imgEl = await loadImageElement(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
          } catch {
            imgEl = null;
          }
        }
        if (!imgEl && ov.imageUrl) {
          imgEl = await loadImageElement(ov.imageUrl);
        }
        if (imgEl && imgEl.naturalWidth > 0 && imgEl.naturalHeight > 0) {
          const isDiagram = Boolean(ov.mermaid) || Boolean(ov.vaultPath?.endsWith('.lumina.json'));
          const iw = imgEl.naturalWidth;
          const ih = imgEl.naturalHeight;
          const scale = isDiagram
            ? Math.min(ow / iw, oh / ih)
            : Math.max(ow / iw, oh / ih);
          const dw = iw * scale;
          const dh = ih * scale;
          const dx = ox + (ow - dw) / 2;
          const dy = oy + (oh - dh) / 2;
          ctx.save();
          if (!isDiagram) {
            drawRoundedRect(ctx, ox, oy, ow, oh, 16);
            ctx.clip();
          }
          ctx.drawImage(imgEl, dx, dy, dw, dh);
          ctx.restore();
          continue;
        }
      }

      ctx.save();
      drawRoundedRect(ctx, ox, oy, ow, oh, ov.kind === 'badge' ? oh / 2 : 16);
      ctx.fillStyle = ov.bgColor || (ov.kind === 'badge' ? tpl.accent : tpl.surface);
      ctx.fill();
      if (ov.kind === 'textbox') {
        ctx.strokeStyle = tpl.accent;
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      if (ov.text || ov.iconName) {
        ctx.fillStyle = ov.color || (ov.kind === 'badge' ? tpl.accentText : tpl.titleColor);
        const fs = Math.round((ov.fontSize ?? 14) * 1.8);
        ctx.font = `600 ${fs}px ${tpl.bodyFont}`;
        drawWrappedText(ctx, ov.text || ov.iconName || '', ox + 16, oy + Math.max(10, (oh - fs) / 2), ow - 32, fs + 6, 3);
      }
      ctx.restore();
    }
  }

  // Slide footer (citation or brand footer or deck title + tabular page counter)
  const footerText =
    slide.citation || deck.brand?.footerText || deck.brand?.companyName || deck.title;
  ctx.fillStyle = tpl.mutedColor;
  ctx.font = `500 19px ${tpl.bodyFont}`;
  ctx.fillText(footerText, padX, CANVAS_H - 64, contentW - 220);

  const numStyle = deck.master?.slideNumberStyle ?? 'fraction';
  if (numStyle !== 'hidden') {
    const pageLabel =
      numStyle === 'number'
        ? String(index + 1)
        : `${String(index + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`;
    const labelW = ctx.measureText(pageLabel).width;
    ctx.fillText(pageLabel, CANVAS_W - padX - labelW, CANVAS_H - 64);
  }

  return canvas;
}

function drawChartCard(
  ctx: CanvasRenderingContext2D,
  tpl: SlideTemplateSpec,
  chart: SlideChartSpec,
  x: number,
  y: number,
  w: number,
  h: number
) {
  drawRoundedRect(ctx, x, y, w, h, 22);
  ctx.fillStyle = tpl.surface;
  ctx.fill();
  ctx.strokeStyle = tpl.surfaceBorder;
  ctx.lineWidth = 2;
  ctx.stroke();

  const data = chart.data.slice(0, 8);
  const maxVal = Math.max(...data.map((d) => Math.max(0, d.value)), 1);
  const totalVal = Math.max(
    data.reduce((s, d) => s + Math.max(0, d.value), 0),
    1
  );
  const fmt = (v: number) => {
    const s = Number.isInteger(v) ? String(v) : v.toFixed(1);
    if (!chart.unit) return s;
    if (chart.unit === '$' || chart.unit === '€' || chart.unit === '£') return `${chart.unit}${s}`;
    return `${s}${chart.unit}`;
  };
  const seriesColor = (i: number, explicit?: string) => {
    if (explicit) return explicit;
    const palette = [
      tpl.accent,
      tpl.accentSecondary,
      hexToRgba(tpl.accent, 0.72),
      hexToRgba(tpl.accentSecondary, 0.72),
      hexToRgba(tpl.titleColor, 0.55),
    ];
    return palette[i % palette.length];
  };

  ctx.fillStyle = tpl.titleColor;
  ctx.font = `700 26px ${tpl.displayFont}`;
  ctx.fillText(
    `${chart.title || 'Data Breakdown'}${chart.unit ? ` (${chart.unit})` : ''}`,
    x + 40,
    y + 32,
    w - 80
  );

  const plotX = x + 56;
  const plotY = y + 96;
  const plotW = w - 112;
  const plotH = h - 168;

  if (chart.type === 'horizontal-bar') {
    const rowH = Math.min(72, plotH / Math.max(1, data.length));
    data.forEach((d, i) => {
      const ry = plotY + i * rowH;
      ctx.fillStyle = tpl.textColor;
      ctx.font = `500 22px ${tpl.bodyFont}`;
      ctx.fillText(d.label, plotX, ry + 10, 230);

      const trackX = plotX + 250;
      const trackW = plotW - 390;
      drawRoundedRect(ctx, trackX, ry + 6, trackW, 34, 10);
      ctx.fillStyle = hexToRgba(tpl.titleColor, 0.08);
      ctx.fill();

      const fillW = Math.max(16, (Math.max(0, d.value) / maxVal) * trackW);
      drawRoundedRect(ctx, trackX, ry + 6, fillW, 34, 10);
      ctx.fillStyle = seriesColor(i, d.color);
      ctx.fill();

      ctx.fillStyle = tpl.titleColor;
      ctx.font = `700 22px ${tpl.bodyFont}`;
      ctx.fillText(fmt(d.value), trackX + trackW + 22, ry + 10);
    });
    return;
  }

  if (chart.type === 'donut') {
    const cx = plotX + 260;
    const cy = plotY + plotH / 2;
    const radius = Math.min(148, plotH * 0.44);
    let angle = -Math.PI / 2;
    data.forEach((d, i) => {
      const sweep = (Math.max(0, d.value) / totalVal) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, angle, angle + Math.max(0.03, sweep - 0.03));
      ctx.strokeStyle = seriesColor(i, d.color);
      ctx.lineWidth = 46;
      ctx.stroke();
      angle += sweep;
    });
    ctx.fillStyle = tpl.titleColor;
    ctx.font = `700 38px ${tpl.displayFont}`;
    const totalLabel = fmt(Number(totalVal.toFixed(1)));
    const tw = ctx.measureText(totalLabel).width;
    ctx.fillText(totalLabel, cx - tw / 2, cy - 22);

    const legendX = cx + radius + 96;
    const rowH = Math.min(58, plotH / Math.max(1, data.length));
    data.forEach((d, i) => {
      const ly = plotY + 24 + i * rowH;
      ctx.fillStyle = seriesColor(i, d.color);
      drawRoundedRect(ctx, legendX, ly + 6, 18, 18, 4);
      ctx.fill();
      ctx.fillStyle = tpl.textColor;
      ctx.font = `500 23px ${tpl.bodyFont}`;
      ctx.fillText(d.label, legendX + 32, ly, 360);
      const pct = Math.round((Math.max(0, d.value) / totalVal) * 100);
      ctx.fillStyle = tpl.titleColor;
      ctx.font = `700 23px ${tpl.bodyFont}`;
      ctx.fillText(`${fmt(d.value)} · ${pct}%`, legendX + 410, ly);
    });
    return;
  }

  if (chart.type === 'line') {
    const pts = data.map((d, i) => ({
      x: data.length === 1 ? plotX + plotW / 2 : plotX + 40 + (i / (data.length - 1)) * (plotW - 80),
      y: plotY + plotH - (Math.max(0, d.value) / maxVal) * (plotH - 44),
      d,
    }));

    ctx.strokeStyle = hexToRgba(tpl.titleColor, 0.12);
    ctx.lineWidth = 1.5;
    for (let g = 0; g <= 3; g++) {
      const gy = plotY + plotH - (g / 3) * (plotH - 44);
      ctx.beginPath();
      ctx.moveTo(plotX, gy);
      ctx.lineTo(plotX + plotW, gy);
      ctx.stroke();
    }

    const grad = ctx.createLinearGradient(0, plotY, 0, plotY + plotH);
    grad.addColorStop(0, hexToRgba(tpl.accent, 0.28));
    grad.addColorStop(1, hexToRgba(tpl.accent, 0));
    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.lineTo(pts[pts.length - 1].x, plotY + plotH);
    ctx.lineTo(pts[0].x, plotY + plotH);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.strokeStyle = tpl.accent;
    ctx.lineWidth = 6;
    ctx.stroke();

    pts.forEach((p) => {
      ctx.beginPath();
      ctx.arc(p.x, p.y, 10, 0, Math.PI * 2);
      ctx.fillStyle = tpl.bg;
      ctx.fill();
      ctx.strokeStyle = tpl.accent;
      ctx.lineWidth = 5;
      ctx.stroke();

      ctx.fillStyle = tpl.titleColor;
      ctx.font = `700 22px ${tpl.bodyFont}`;
      const vTxt = fmt(p.d.value);
      ctx.fillText(vTxt, p.x - ctx.measureText(vTxt).width / 2, p.y - 36);

      ctx.fillStyle = tpl.mutedColor;
      ctx.font = `500 22px ${tpl.bodyFont}`;
      ctx.fillText(p.d.label, p.x - ctx.measureText(p.d.label).width / 2, plotY + plotH + 18);
    });
    return;
  }

  // Default vertical Bar Chart
  ctx.strokeStyle = hexToRgba(tpl.titleColor, 0.12);
  ctx.lineWidth = 1.5;
  for (let g = 0; g <= 4; g++) {
    const gy = plotY + plotH - (g / 4) * (plotH - 44);
    ctx.beginPath();
    ctx.moveTo(plotX, gy);
    ctx.lineTo(plotX + plotW, gy);
    ctx.stroke();
  }
  const slotW = plotW / data.length;
  const barW = Math.min(130, Math.max(48, slotW * 0.54));
  data.forEach((d, i) => {
    const bx = plotX + i * slotW + (slotW - barW) / 2;
    const bh = Math.max(10, (Math.max(0, d.value) / maxVal) * (plotH - 44));
    const by = plotY + plotH - bh;
    drawRoundedRect(ctx, bx, by, barW, bh, 12);
    ctx.fillStyle = seriesColor(i, d.color);
    ctx.fill();

    ctx.fillStyle = tpl.titleColor;
    ctx.font = `700 23px ${tpl.bodyFont}`;
    const vTxt = fmt(d.value);
    ctx.fillText(vTxt, bx + barW / 2 - ctx.measureText(vTxt).width / 2, by - 34);

    ctx.fillStyle = tpl.mutedColor;
    ctx.font = `500 22px ${tpl.bodyFont}`;
    ctx.fillText(d.label, bx + barW / 2 - ctx.measureText(d.label).width / 2, plotY + plotH + 18);
  });
}

function drawTemplateBackdropOverlayAccent(ctx: CanvasRenderingContext2D, tpl: SlideTemplateSpec) {
  ctx.save();
  ctx.fillStyle = tpl.accent;
  ctx.fillRect(0, 0, CANVAS_W, 6);
  ctx.restore();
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
export function buildMultiPagePdfFromJpegs(
  pages: Array<{ bytes: Uint8Array; width: number; height: number }>,
  pageSizePt: { width: number; height: number } = { width: PDF_PAGE_W, height: PDF_PAGE_H }
): Uint8Array {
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

  const totalObjects = 2 + pages.length * 3;
  const offsets: number[] = new Array(totalObjects + 1).fill(0);

  offsets[1] = offset;
  pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  offsets[2] = offset;
  const kidsRefs = pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ');
  pushStr(`2 0 obj\n<< /Type /Pages /Kids [${kidsRefs}] /Count ${pages.length} >>\nendobj\n`);

  pages.forEach((p, i) => {
    const pageId = 3 + i * 3;
    const contentId = 4 + i * 3;
    const imageId = 5 + i * 3;

    offsets[pageId] = offset;
    pushStr(
      `${pageId} 0 obj\n` +
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageSizePt.width} ${pageSizePt.height}] ` +
        `/Resources << /XObject << /Im${i} ${imageId} 0 R >> >> /Contents ${contentId} 0 R >>\n` +
        `endobj\n`
    );

    const streamCmd = `q\n${pageSizePt.width} 0 0 ${pageSizePt.height} 0 0 cm\n/Im${i} Do\nQ\n`;
    const streamBytes = encoder.encode(streamCmd);
    offsets[contentId] = offset;
    pushStr(`${contentId} 0 obj\n<< /Length ${streamBytes.length} >>\nstream\n`);
    pushBytes(streamBytes);
    pushStr('endstream\nendobj\n');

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
): Promise<{ saved: boolean; canceled: boolean; path?: string }> {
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
    const canvas = await renderSlideToCanvas(deck, deck.slides[i], i, total);
    const jpegUrl = canvas.toDataURL('image/jpeg', 0.94);
    pages.push({
      bytes: dataUrlToUint8Array(jpegUrl),
      width: CANVAS_W,
      height: CANVAS_H,
    });
    if (i % 3 === 2) {
      await new Promise((r) => window.setTimeout(r, 8));
    }
  }

  const pdfBytes = buildMultiPagePdfFromJpegs(pages);
  const pdfCopy = new Uint8Array(pdfBytes.length);
  pdfCopy.set(pdfBytes);
  const { saveExportBytesWithPicker } = await import('./slideSaveFile');
  return saveExportBytesWithPicker({
    bytes: pdfCopy,
    defaultFileName: safeFilename(deck.title, 'pdf'),
    mimeType: 'application/pdf',
    extension: 'pdf',
    filterLabel: 'PDF Document',
  });
}

export async function exportSingleSlideToPng(
  deck: SlideDeckDocument,
  slideIndex: number
): Promise<void> {
  const slide = deck.slides[slideIndex];
  if (!slide) return;
  const canvas = await renderSlideToCanvas(deck, slide, slideIndex, deck.slides.length);
  canvas.toBlob((blob) => {
    if (!blob) return;
    triggerDownload(blob, safeFilename(`${deck.title}-slide-${slideIndex + 1}`, 'png'));
  }, 'image/png');
}

export function exportSlideDeckToJson(deck: SlideDeckDocument): void {
  const blob = new Blob([JSON.stringify(deck, null, 2)], { type: 'application/json' });
  triggerDownload(blob, safeFilename(deck.title, 'lumina-slides.json'));
}
