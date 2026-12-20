import type { SlideDeckDocument } from '../slideTypes';
import { buildMultiPagePdfFromJpegs, renderSlideToCanvas } from './slidePdfExporter';

/**
 * 1-Click Printable Study Handout PDF Exporter (#10).
 * Composes crisp A4 portrait pages with 2 slide thumbnails stacked on the left
 * and clean ruled note-taking lines + speaker takeaway cues on the right.
 */

const HANDOUT_W = 1654; // A4 @ 200 DPI
const HANDOUT_H = 2339;
const A4_PT_W = 595;
const A4_PT_H = 842;

function dataUrlToBytes(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(',')[1] ?? '';
  const bin = atob(base64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function exportSlideHandoutPdf(
  deck: SlideDeckDocument,
  onProgress?: (current: number, total: number) => void
): Promise<void> {
  const total = deck.slides.length;
  const renderedSlides: HTMLCanvasElement[] = [];

  for (let i = 0; i < total; i++) {
    onProgress?.(i + 1, total);
    renderedSlides.push(await renderSlideToCanvas(deck, deck.slides[i], i, total));
  }

  const pages: Array<{ bytes: Uint8Array; width: number; height: number }> = [];
  const totalPages = Math.ceil(total / 2);

  for (let p = 0; p < totalPages; p++) {
    const pageCanvas = document.createElement('canvas');
    pageCanvas.width = HANDOUT_W;
    pageCanvas.height = HANDOUT_H;
    const ctx = pageCanvas.getContext('2d');
    if (!ctx) continue;

    // Clean crisp white paper sheet
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, HANDOUT_W, HANDOUT_H);

    // Header bar
    ctx.fillStyle = '#0F172A';
    ctx.font = '700 34px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(deck.title, 96, 110, HANDOUT_W - 340);

    ctx.fillStyle = '#64748B';
    ctx.font = '500 22px "DM Sans", system-ui, sans-serif';
    const pageTag = `Study Handout · Page ${p + 1} / ${totalPages}`;
    ctx.fillText(pageTag, HANDOUT_W - 96 - ctx.measureText(pageTag).width, 108);

    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(96, 138);
    ctx.lineTo(HANDOUT_W - 96, 138);
    ctx.stroke();

    // Two slide slots per page
    const slots = [p * 2, p * 2 + 1].filter((idx) => idx < total);
    slots.forEach((slideIdx, slotPos) => {
      const slotTop = 195 + slotPos * 1020;
      const slideCanvas = renderedSlides[slideIdx];
      const slide = deck.slides[slideIdx];

      const thumbX = 96;
      const thumbW = 840;
      const thumbH = 472;

      // Slide thumbnail with subtle frame
      ctx.save();
      ctx.shadowColor = 'rgba(15, 23, 42, 0.12)';
      ctx.shadowBlur = 14;
      ctx.shadowOffsetY = 4;
      ctx.drawImage(slideCanvas, thumbX, slotTop, thumbW, thumbH);
      ctx.restore();

      ctx.strokeStyle = '#CBD5E1';
      ctx.lineWidth = 2;
      ctx.strokeRect(thumbX, slotTop, thumbW, thumbH);

      // Slide label underneath thumbnail
      ctx.fillStyle = '#334155';
      ctx.font = '700 23px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(`Slide ${slideIdx + 1}: ${slide.title}`, thumbX, slotTop + thumbH + 42, thumbW);

      if (slide.notes?.trim()) {
        ctx.fillStyle = '#64748B';
        ctx.font = '400 20px "DM Sans", system-ui, sans-serif';
        const snippet = slide.notes.trim().slice(0, 175) + (slide.notes.trim().length > 175 ? '…' : '');
        ctx.fillText(`Key cue: ${snippet}`, thumbX, slotTop + thumbH + 78, thumbW);
      }

      // Ruled notes area on the right side
      const notesX = thumbX + thumbW + 64;
      const notesW = HANDOUT_W - notesX - 96;
      ctx.fillStyle = '#475569';
      ctx.font = '700 22px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText('NOTES & QUESTIONS', notesX, slotTop + 26);

      ctx.strokeStyle = '#CBD5E1';
      ctx.lineWidth = 1.5;
      for (let line = 0; line < 13; line++) {
        const ly = slotTop + 76 + line * 58;
        ctx.beginPath();
        ctx.moveTo(notesX, ly);
        ctx.lineTo(notesX + notesW, ly);
        ctx.stroke();
      }
    });

    const jpegUrl = pageCanvas.toDataURL('image/jpeg', 0.92);
    pages.push({
      bytes: dataUrlToBytes(jpegUrl),
      width: HANDOUT_W,
      height: HANDOUT_H,
    });
  }

  const pdfBytes = buildMultiPagePdfFromJpegs(pages, { width: A4_PT_W, height: A4_PT_H });
  const copy = new Uint8Array(pdfBytes.length);
  copy.set(pdfBytes);
  const blob = new Blob([copy.buffer], { type: 'application/pdf' });
  const slug =
    deck.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'lumina-handout';

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${slug}-study-handout.pdf`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}
