import type {
  PhotoAdjustments,
  PhotoCropAspect,
  PhotoFilterId,
  PhotoFrameStyle,
} from './sceneTypes';

export const DEFAULT_PHOTO_ADJUSTMENTS: PhotoAdjustments = {
  filter: 'none',
  exposure: 0,
  contrast: 0,
  saturation: 0,
  warmth: 0,
  vignette: 0,
  flipX: false,
  flipY: false,
  rotate90: 0,
  cropAspect: 'original',
};

export interface PhotoFilterPreset {
  id: PhotoFilterId;
  label: string;
  swatch: string;
  brightness: number;
  contrast: number;
  saturate: number;
  sepia: number;
  grayscale: number;
  hueRotate: number;
  tint?: string;
  vignetteBoost: number;
}

export const PHOTO_FILTER_PRESETS: Record<PhotoFilterId, PhotoFilterPreset> = {
  none: {
    id: 'none',
    label: 'Clean',
    swatch: '#94A3B8',
    brightness: 1,
    contrast: 1,
    saturate: 1,
    sepia: 0,
    grayscale: 0,
    hueRotate: 0,
    vignetteBoost: 0,
  },
  vivid: {
    id: 'vivid',
    label: 'Vivid',
    swatch: '#2563EB',
    brightness: 1.04,
    contrast: 1.14,
    saturate: 1.38,
    sepia: 0,
    grayscale: 0,
    hueRotate: 0,
    vignetteBoost: 0.08,
  },
  studio: {
    id: 'studio',
    label: 'Studio',
    swatch: '#60A5FA',
    brightness: 1.05,
    contrast: 1.12,
    saturate: 1.06,
    sepia: 0,
    grayscale: 0,
    hueRotate: 0,
    tint: 'rgba(219, 234, 254, 0.06)',
    vignetteBoost: 0.14,
  },
  warm: {
    id: 'warm',
    label: 'Golden',
    swatch: '#F59E0B',
    brightness: 1.04,
    contrast: 1.08,
    saturate: 1.16,
    sepia: 0.16,
    grayscale: 0,
    hueRotate: -5,
    tint: 'rgba(251, 191, 36, 0.11)',
    vignetteBoost: 0.12,
  },
  bw: {
    id: 'bw',
    label: 'B&W',
    swatch: '#64748B',
    brightness: 1.02,
    contrast: 1.18,
    saturate: 0,
    sepia: 0,
    grayscale: 1,
    hueRotate: 0,
    vignetteBoost: 0.16,
  },
  noir: {
    id: 'noir',
    label: 'Noir',
    swatch: '#1E293B',
    brightness: 0.94,
    contrast: 1.42,
    saturate: 0,
    sepia: 0.06,
    grayscale: 1,
    hueRotate: 0,
    vignetteBoost: 0.42,
  },
  cinema: {
    id: 'cinema',
    label: 'Cinema',
    swatch: '#0E7490',
    brightness: 0.98,
    contrast: 1.22,
    saturate: 1.12,
    sepia: 0.06,
    grayscale: 0,
    hueRotate: -8,
    tint: 'rgba(14, 116, 144, 0.12)',
    vignetteBoost: 0.28,
  },
  retro: {
    id: 'retro',
    label: 'Film',
    swatch: '#EC4899',
    brightness: 1.03,
    contrast: 0.96,
    saturate: 0.86,
    sepia: 0.26,
    grayscale: 0,
    hueRotate: -4,
    tint: 'rgba(244, 114, 182, 0.08)',
    vignetteBoost: 0.24,
  },
};

export const PHOTO_FRAME_OPTIONS: { id: PhotoFrameStyle; label: string }[] = [
  { id: 'frameless', label: 'Flat' },
  { id: 'card', label: 'Card' },
  { id: 'polaroid', label: 'Polaroid' },
  { id: 'gallery', label: 'Frame' },
  { id: 'device', label: 'Phone' },
  { id: 'laptop', label: 'Laptop' },
  { id: 'tablet', label: 'Tablet' },
  { id: 'mug', label: 'Mug' },
  { id: 'poster', label: 'Poster' },
  { id: 'circle', label: 'Coin' },
];

export const PHOTO_CROP_OPTIONS: { id: PhotoCropAspect; label: string; ratio: number | null }[] = [
  { id: 'original', label: 'Fit', ratio: null },
  { id: '1:1', label: '1:1', ratio: 1 },
  { id: '4:3', label: '4:3', ratio: 4 / 3 },
  { id: '16:9', label: '16:9', ratio: 16 / 9 },
  { id: '9:16', label: '9:16', ratio: 9 / 16 },
];

export function resolvePhotoDisplayAspect(
  rawAspect: number,
  adjust?: PhotoAdjustments
): number {
  const safeRaw = Math.max(0.35, Math.min(3.2, Number.isFinite(rawAspect) ? rawAspect : 1.33));
  const cropId = adjust?.cropAspect ?? 'original';
  const cropOpt = PHOTO_CROP_OPTIONS.find((c) => c.id === cropId);
  if (cropOpt && cropOpt.ratio !== null) {
    return cropOpt.ratio;
  }
  const rot = (((adjust?.rotate90 ?? 0) % 360) + 360) % 360;
  return rot === 90 || rot === 270 ? 1 / safeRaw : safeRaw;
}

const MAX_PHOTO_BYTES = 45 * 1024 * 1024; // 45 MB guard

// Fast decoded image LRU cache (avoids re-decoding large DataURLs on slider/geometry edits)
const decodedImageCache = new Map<string, Promise<HTMLImageElement>>();

export function loadPhotoImage(src: string): Promise<HTMLImageElement> {
  const existing = decodedImageCache.get(src);
  if (existing) {
    // Refresh LRU order
    decodedImageCache.delete(src);
    decodedImageCache.set(src, existing);
    return existing;
  }

  const p = new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if ((img.naturalWidth || img.width) <= 0 || (img.naturalHeight || img.height) <= 0) {
        decodedImageCache.delete(src);
        reject(new Error('Image has zero dimensions'));
        return;
      }
      resolve(img);
    };
    img.onerror = () => {
      decodedImageCache.delete(src);
      reject(new Error('Failed to load photo'));
    };
    img.src = src;
  });

  if (decodedImageCache.size >= 24) {
    const oldest = decodedImageCache.keys().next().value;
    if (oldest) decodedImageCache.delete(oldest);
  }
  decodedImageCache.set(src, p);
  return p;
}

/**
 * Reads & validates an image blob using fast object-URL decoding (low peak RAM),
 * preserving crisp 2560px detail for 4K exports while keeping project JSON fast.
 */
export async function readPhotoFileToDataUrl(
  file: Blob,
  maxEdge = 2560
): Promise<{ dataUrl: string; width: number; height: number; aspect: number }> {
  if (!file || file.size <= 0) {
    throw new Error('Empty image file.');
  }
  if (file.size > MAX_PHOTO_BYTES) {
    throw new Error('Image is larger than 45 MB. Please pick a smaller file.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => {
        if ((el.naturalWidth || el.width) <= 0 || (el.naturalHeight || el.height) <= 0) {
          reject(new Error('Unsupported or corrupted image.'));
          return;
        }
        resolve(el);
      };
      el.onerror = () => reject(new Error('Unsupported image format. Use PNG, JPG, or WebP.'));
      el.src = objectUrl;
    });

    const nw = img.naturalWidth || img.width;
    const nh = img.naturalHeight || img.height;

    const ratio = Math.min(1, maxEdge / Math.max(nw, nh));
    const w = Math.max(1, Math.round(nw * ratio));
    const h = Math.max(1, Math.round(nh * ratio));

    // If small enough and already web-safe PNG/JPEG/WebP, read directly to avoid re-encoding
    if (
      ratio >= 1 &&
      file.size <= 4 * 1024 * 1024 &&
      ['image/png', 'image/jpeg', 'image/webp'].includes(file.type)
    ) {
      const rawUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result ?? ''));
        reader.onerror = () => reject(new Error('Unable to read image file'));
        reader.readAsDataURL(file);
      });
      return { dataUrl: rawUrl, width: nw, height: nh, aspect: nw / Math.max(1, nh) };
    }

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context unavailable.');
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, w, h);

    const keepAlpha = file.type === 'image/png' || file.type === 'image/webp';
    const dataUrl = keepAlpha ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.94);
    return { dataUrl, width: w, height: h, aspect: w / Math.max(1, h) };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Renders a graded, filtered, flipped/rotated & center-cropped photo onto a target canvas
 * at interactive (1280px) or full export (2048px) resolution with zero heap churn.
 */
export function renderGradedPhotoCanvas(
  img: HTMLImageElement,
  adjust: PhotoAdjustments | undefined,
  targetCanvas: HTMLCanvasElement,
  maxDim = 1280
): { width: number; height: number } {
  const adj = adjust ?? DEFAULT_PHOTO_ADJUSTMENTS;
  const preset = PHOTO_FILTER_PRESETS[adj.filter] ?? PHOTO_FILTER_PRESETS.none;

  const rot = (((adj.rotate90 ?? 0) % 360) + 360) % 360;
  const swapped = rot === 90 || rot === 270;
  const srcW = Math.max(1, img.naturalWidth || img.width || 800);
  const srcH = Math.max(1, img.naturalHeight || img.height || 800);
  const effW = swapped ? srcH : srcW;
  const effH = swapped ? srcW : srcH;
  const effAspect = effW / effH;

  const cropOpt = PHOTO_CROP_OPTIONS.find((c) => c.id === (adj.cropAspect ?? 'original'));
  const targetAspect = cropOpt?.ratio ?? effAspect;

  let outW: number;
  let outH: number;
  if (targetAspect >= 1) {
    outW = Math.min(maxDim, Math.max(256, Math.round(Math.min(maxDim, Math.max(effW, effH)))));
    outH = Math.max(64, Math.round(outW / targetAspect));
  } else {
    outH = Math.min(maxDim, Math.max(256, Math.round(Math.min(maxDim, Math.max(effW, effH)))));
    outW = Math.max(64, Math.round(outH * targetAspect));
  }

  if (targetCanvas.width !== outW || targetCanvas.height !== outH) {
    targetCanvas.width = outW;
    targetCanvas.height = outH;
  }

  const ctx = targetCanvas.getContext('2d');
  if (!ctx) return { width: outW, height: outH };

  ctx.save();
  ctx.clearRect(0, 0, outW, outH);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const brightness = Math.max(0.25, Math.min(2.1, preset.brightness * (1 + adj.exposure)));
  const contrast = Math.max(0.3, Math.min(2.2, preset.contrast * (1 + adj.contrast)));
  const saturate = Math.max(0, Math.min(2.5, preset.saturate * (1 + adj.saturation)));
  const warmth = adj.warmth;
  const extraSepia = warmth > 0 ? Math.min(0.45, warmth * 0.48) : 0;
  const hue = preset.hueRotate + (warmth < 0 ? warmth * 26 : warmth * -8);

  const filterParts: string[] = [
    `brightness(${brightness.toFixed(3)})`,
    `contrast(${contrast.toFixed(3)})`,
    `saturate(${saturate.toFixed(3)})`,
  ];
  const totalSepia = Math.min(1, preset.sepia + extraSepia);
  if (totalSepia > 0.005) filterParts.push(`sepia(${totalSepia.toFixed(3)})`);
  if (preset.grayscale > 0.005) filterParts.push(`grayscale(${preset.grayscale.toFixed(3)})`);
  if (Math.abs(hue) > 0.5) filterParts.push(`hue-rotate(${hue.toFixed(1)}deg)`);
  ctx.filter = filterParts.join(' ');

  // Center-cover fit so aspect crops fill cleanly without stretching
  const coverScale = Math.max(outW / effW, outH / effH);
  const drawW = srcW * coverScale;
  const drawH = srcH * coverScale;

  ctx.translate(outW * 0.5, outH * 0.5);
  ctx.scale(adj.flipX ? -1 : 1, adj.flipY ? -1 : 1);
  if (rot !== 0) ctx.rotate((rot * Math.PI) / 180);
  ctx.drawImage(img, -drawW * 0.5, -drawH * 0.5, drawW, drawH);
  ctx.restore();

  // Warmth / Cool color cast & preset tint (smooth translucent wash)
  if (preset.tint || Math.abs(warmth) > 0.03) {
    ctx.save();
    if (preset.tint) {
      ctx.globalCompositeOperation = 'source-atop';
      ctx.fillStyle = preset.tint;
      ctx.fillRect(0, 0, outW, outH);
    }
    if (Math.abs(warmth) > 0.03) {
      ctx.globalCompositeOperation = 'source-atop';
      ctx.fillStyle =
        warmth > 0
          ? `rgba(255, 178, 72, ${(warmth * 0.24).toFixed(3)})`
          : `rgba(56, 189, 248, ${(-warmth * 0.22).toFixed(3)})`;
      ctx.fillRect(0, 0, outW, outH);
    }
    ctx.restore();
  }

  // Smooth optical vignette
  const totalVignette = Math.min(1, adj.vignette + preset.vignetteBoost);
  if (totalVignette > 0.02) {
    ctx.save();
    const cx = outW * 0.5;
    const cy = outH * 0.5;
    const outerR = Math.hypot(cx, cy) * 1.06;
    const innerR = outerR * (0.48 - totalVignette * 0.14);
    const grad = ctx.createRadialGradient(cx, cy, Math.max(1, innerR), cx, cy, outerR);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(0.68, `rgba(0,0,0,${(totalVignette * 0.18).toFixed(3)})`);
    grad.addColorStop(1, `rgba(0,0,0,${(totalVignette * 0.72).toFixed(3)})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, outW, outH);
    ctx.restore();
  }

  return { width: outW, height: outH };
}

let cachedSamplePhotoUrl: string | null = null;
export function getStudioSamplePhotoUrl(): string {
  if (cachedSamplePhotoUrl) return cachedSamplePhotoUrl;
  const c = document.createElement('canvas');
  c.width = 1200;
  c.height = 900;
  const ctx = c.getContext('2d');
  if (ctx) {
    const sky = ctx.createLinearGradient(0, 0, 1200, 900);
    sky.addColorStop(0, '#0F172A');
    sky.addColorStop(0.38, '#1E3A8A');
    sky.addColorStop(0.7, '#2563EB');
    sky.addColorStop(1, '#F59E0B');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 1200, 900);

    const sun = ctx.createRadialGradient(780, 340, 20, 780, 340, 340);
    sun.addColorStop(0, 'rgba(254, 243, 199, 0.98)');
    sun.addColorStop(0.28, 'rgba(251, 191, 36, 0.65)');
    sun.addColorStop(0.65, 'rgba(236, 72, 153, 0.2)');
    sun.addColorStop(1, 'rgba(15, 23, 42, 0)');
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, 1200, 900);

    ctx.fillStyle = 'rgba(15, 23, 42, 0.42)';
    ctx.beginPath();
    ctx.moveTo(0, 620);
    ctx.lineTo(280, 440);
    ctx.lineTo(540, 560);
    ctx.lineTo(860, 390);
    ctx.lineTo(1200, 550);
    ctx.lineTo(1200, 900);
    ctx.lineTo(0, 900);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
    ctx.beginPath();
    ctx.moveTo(0, 720);
    ctx.lineTo(360, 520);
    ctx.lineTo(660, 650);
    ctx.lineTo(980, 490);
    ctx.lineTo(1200, 620);
    ctx.lineTo(1200, 900);
    ctx.lineTo(0, 900);
    ctx.closePath();
    ctx.fill();

    const water = ctx.createLinearGradient(0, 700, 0, 900);
    water.addColorStop(0, 'rgba(251, 191, 36, 0.22)');
    water.addColorStop(1, 'rgba(15, 23, 42, 0.92)');
    ctx.fillStyle = water;
    ctx.fillRect(0, 710, 1200, 190);
  }
  cachedSamplePhotoUrl = c.toDataURL('image/jpeg', 0.92);
  return cachedSamplePhotoUrl;
}

const mockupArtworkCache = new Map<string, string>();

/**
 * Generates crisp procedural studio screen / product-wrap artwork for 3D device mockups
 * (Laptop, Phone, Tablet, Mug, Poster) so mockups look showcase-ready immediately before
 * the user drops their own screenshot or logo.
 */
export function getMockupArtworkUrl(
  kind: 'laptop' | 'device' | 'tablet' | 'mug' | 'poster',
  title = 'STUDIO',
  accent = '#2563EB'
): string {
  const key = `${kind}|${title}|${accent}`;
  const cached = mockupArtworkCache.get(key);
  if (cached) return cached;

  const dims =
    kind === 'laptop'
      ? { w: 1280, h: 800 }
      : kind === 'tablet'
        ? { w: 1120, h: 840 }
        : kind === 'device'
          ? { w: 720, h: 1280 }
          : kind === 'mug'
            ? { w: 1280, h: 640 }
            : { w: 900, h: 1200 };

  const c = document.createElement('canvas');
  c.width = dims.w;
  c.height = dims.h;
  const ctx = c.getContext('2d');
  if (ctx) {
    const bg = ctx.createLinearGradient(0, 0, dims.w, dims.h);
    if (kind === 'mug') {
      bg.addColorStop(0, '#F8FAFC');
      bg.addColorStop(1, '#E2E8F0');
    } else if (kind === 'poster') {
      bg.addColorStop(0, '#0F172A');
      bg.addColorStop(0.55, '#1E293B');
      bg.addColorStop(1, accent);
    } else {
      bg.addColorStop(0, '#0B1120');
      bg.addColorStop(0.55, '#111827');
      bg.addColorStop(1, '#1E293B');
    }
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, dims.w, dims.h);

    // Subtle luminous orb glow
    const orb = ctx.createRadialGradient(
      dims.w * 0.72,
      dims.h * 0.28,
      20,
      dims.w * 0.72,
      dims.h * 0.28,
      Math.max(dims.w, dims.h) * 0.55
    );
    orb.addColorStop(0, `${accent}77`);
    orb.addColorStop(0.5, `${accent}1A`);
    orb.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = orb;
    ctx.fillRect(0, 0, dims.w, dims.h);

    if (kind === 'laptop' || kind === 'tablet') {
      // Crisp studio UI chrome mockup cards
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      ctx.fillRect(48, 42, dims.w - 96, 56);
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(82, 70, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#F8FAFC';
      ctx.font = '700 28px "Plus Jakarta Sans", "Segoe UI", sans-serif';
      ctx.fillText(title.toUpperCase().slice(0, 18), 108, 80);

      // Left sidebar + hero analytics card
      ctx.fillStyle = 'rgba(255,255,255,0.05)';
      ctx.fillRect(48, 124, 240, dims.h - 172);
      ctx.fillStyle = 'rgba(255,255,255,0.07)';
      ctx.fillRect(316, 124, dims.w - 364, (dims.h - 200) * 0.54);
      ctx.fillStyle = 'rgba(255,255,255,0.05)';
      ctx.fillRect(316, 124 + (dims.h - 200) * 0.58, (dims.w - 392) * 0.5, (dims.h - 200) * 0.42);
      ctx.fillRect(
        344 + (dims.w - 392) * 0.5,
        124 + (dims.h - 200) * 0.58,
        (dims.w - 392) * 0.5,
        (dims.h - 200) * 0.42
      );

      // Sleek wave chart inside hero card
      ctx.strokeStyle = accent;
      ctx.lineWidth = 6;
      ctx.beginPath();
      const chartX = 356;
      const chartW = dims.w - 444;
      const chartBaseY = 124 + (dims.h - 200) * 0.44;
      for (let i = 0; i <= 12; i++) {
        const px = chartX + (chartW * i) / 12;
        const py = chartBaseY - (Math.sin(i * 0.72) * 48 + i * 11 + 30);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();

      ctx.fillStyle = 'rgba(248,250,252,0.75)';
      ctx.font = '600 22px "Plus Jakarta Sans", "Segoe UI", sans-serif';
      ctx.fillText('Drop any screenshot to replace screen', 356, 178);
    } else if (kind === 'device') {
      // Mobile app hero preview
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.fillRect(54, 140, dims.w - 108, 380);
      ctx.fillStyle = accent;
      ctx.fillRect(54, 560, dims.w - 108, 120);
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      ctx.fillRect(54, 714, dims.w - 108, 180);
      ctx.fillRect(54, 926, dims.w - 108, 180);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 56px "Plus Jakarta Sans", "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(title.toUpperCase().slice(0, 12), dims.w * 0.5, 345);
      ctx.font = '500 26px "Plus Jakarta Sans", "Segoe UI", sans-serif';
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fillText('Drop your screen image', dims.w * 0.5, 630);
    } else if (kind === 'mug') {
      // Clean wrap-around brand mark centered on front of ceramic mug
      ctx.fillStyle = accent;
      ctx.fillRect(0, 0, dims.w, 46);
      ctx.fillRect(0, dims.h - 46, dims.w, 46);
      ctx.fillStyle = '#0F172A';
      ctx.font = '900 108px "Plus Jakarta Sans", "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(title.toUpperCase().slice(0, 14), dims.w * 0.5, dims.h * 0.48);
      ctx.fillStyle = accent;
      ctx.font = '700 32px "Plus Jakarta Sans", "Segoe UI", sans-serif';
      ctx.fillText('LIMITED EDITION', dims.w * 0.5, dims.h * 0.66);
    } else {
      // Poster editorial composition
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 4;
      ctx.strokeRect(56, 56, dims.w - 112, dims.h - 112);
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(dims.w * 0.5, dims.h * 0.44, 210, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '900 92px "Plus Jakarta Sans", "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(title.toUpperCase().slice(0, 12), dims.w * 0.5, dims.h * 0.78);
      ctx.font = '500 28px "Plus Jakarta Sans", "Segoe UI", sans-serif';
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.fillText('EXHIBITION PRINT · 3D STUDIO', dims.w * 0.5, dims.h * 0.85);
    }
  }

  const url = c.toDataURL('image/png');
  if (mockupArtworkCache.size > 16) {
    const first = mockupArtworkCache.keys().next().value;
    if (first) mockupArtworkCache.delete(first);
  }
  mockupArtworkCache.set(key, url);
  return url;
}
