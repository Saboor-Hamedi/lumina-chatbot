/**
 * Pure-TypeScript, dependency-free GIF89a binary encoder.
 * Uses 15-bit RGB555 adaptive histogram palette quantization + O(1) LUT mapping
 * + flat-array variable-width LZW compression for fast client-side animated GIF creation.
 */

export interface GifEncodeOptions {
  width: number;
  height: number;
  /** Array of RGBA pixel buffers (length = width * height * 4 each) */
  frames: Uint8ClampedArray[];
  /** Frame delay in centiseconds (1/100 sec). E.g. 6 ≈ 16.6fps, 5 = 20fps */
  delayCs: number;
  /** 0 = infinite loop (Netscape 2.0 extension) */
  loopCount?: number;
}

class ByteWriter {
  private chunks: Uint8Array[] = [];
  private buf: Uint8Array;
  private pos = 0;

  constructor(chunkSize = 65536) {
    this.buf = new Uint8Array(chunkSize);
  }

  private flushIfNeeded(need = 1) {
    if (this.pos + need > this.buf.length) {
      this.chunks.push(this.buf.subarray(0, this.pos));
      this.buf = new Uint8Array(Math.max(65536, need * 2));
      this.pos = 0;
    }
  }

  writeByte(b: number) {
    this.flushIfNeeded(1);
    this.buf[this.pos++] = b & 0xff;
  }

  writeUint16LE(v: number) {
    this.flushIfNeeded(2);
    this.buf[this.pos++] = v & 0xff;
    this.buf[this.pos++] = (v >> 8) & 0xff;
  }

  writeAscii(s: string) {
    this.flushIfNeeded(s.length);
    for (let i = 0; i < s.length; i++) {
      this.buf[this.pos++] = s.charCodeAt(i) & 0xff;
    }
  }

  writeBytes(arr: Uint8Array, len = arr.length) {
    this.flushIfNeeded(len);
    this.buf.set(arr.subarray(0, len), this.pos);
    this.pos += len;
  }

  toUint8Array(): Uint8Array {
    if (this.pos > 0) {
      this.chunks.push(this.buf.subarray(0, this.pos));
      this.pos = 0;
    }
    let total = 0;
    for (const c of this.chunks) total += c.length;
    const out = new Uint8Array(total);
    let offset = 0;
    for (const c of this.chunks) {
      out.set(c, offset);
      offset += c.length;
    }
    return out;
  }
}

/**
 * Builds an adaptive 256-color Global Color Table from sampled frames
 * plus a 32,768-entry RGB555 -> paletteIndex lookup table.
 */
function buildAdaptivePalette(frames: Uint8ClampedArray[]): {
  palette: Uint8Array;
  lut: Uint8Array;
} {
  const BUCKETS = 32768; // 5 bits per channel
  const counts = new Uint32Array(BUCKETS);
  const sumR = new Uint32Array(BUCKETS);
  const sumG = new Uint32Array(BUCKETS);
  const sumB = new Uint32Array(BUCKETS);

  // Sample pixels across frames (stride adapts to keep build < 25ms)
  const frameStep = Math.max(1, Math.floor(frames.length / 20));
  for (let f = 0; f < frames.length; f += frameStep) {
    const data = frames[f];
    const totalPixels = data.length >>> 2;
    const pixelStep = Math.max(1, Math.floor(totalPixels / 18000));
    for (let p = 0; p < totalPixels; p += pixelStep) {
      const idx = p << 2;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
      counts[key]++;
      sumR[key] += r;
      sumG[key] += g;
      sumB[key] += b;
    }
  }

  // Collect populated buckets sorted by popularity
  const populated: number[] = [];
  for (let k = 0; k < BUCKETS; k++) {
    if (counts[k] > 0) populated.push(k);
  }
  populated.sort((a, b) => counts[b] - counts[a]);

  // Select up to 240 dominant distinct buckets (avoid near-duplicates) + 16 safety anchors
  const palette = new Uint8Array(256 * 3);
  let palSize = 0;

  const addColor = (r: number, g: number, b: number) => {
    if (palSize >= 256) return;
    palette[palSize * 3] = r;
    palette[palSize * 3 + 1] = g;
    palette[palSize * 3 + 2] = b;
    palSize++;
  };

  // Pass 1: well-separated dominant colors
  for (let i = 0; i < populated.length && palSize < 224; i++) {
    const k = populated[i];
    const c = counts[k];
    const r = Math.round(sumR[k] / c);
    const g = Math.round(sumG[k] / c);
    const b = Math.round(sumB[k] / c);

    let tooClose = false;
    for (let j = 0; j < palSize; j++) {
      const dr = palette[j * 3] - r;
      const dg = palette[j * 3 + 1] - g;
      const db = palette[j * 3 + 2] - b;
      if (dr * dr + dg * dg + db * db < 140) {
        tooClose = true;
        break;
      }
    }
    if (!tooClose) addColor(r, g, b);
  }

  // Pass 2: fill remaining slots with next most frequent buckets
  for (let i = 0; i < populated.length && palSize < 248; i++) {
    const k = populated[i];
    const c = counts[k];
    const r = Math.round(sumR[k] / c);
    const g = Math.round(sumG[k] / c);
    const b = Math.round(sumB[k] / c);
    let exact = false;
    for (let j = 0; j < palSize; j++) {
      if (
        Math.abs(palette[j * 3] - r) <= 3 &&
        Math.abs(palette[j * 3 + 1] - g) <= 3 &&
        Math.abs(palette[j * 3 + 2] - b) <= 3
      ) {
        exact = true;
        break;
      }
    }
    if (!exact) addColor(r, g, b);
  }

  // Fill any remaining slots with grayscale & primary anchors
  const anchors: [number, number, number][] = [
    [0, 0, 0],
    [255, 255, 255],
    [32, 32, 48],
    [96, 96, 112],
    [160, 160, 176],
    [224, 224, 232],
    [56, 189, 248],
    [99, 102, 241],
  ];
  for (const [r, g, b] of anchors) {
    if (palSize >= 256) break;
    addColor(r, g, b);
  }
  while (palSize < 256) {
    addColor(palSize, palSize, palSize);
  }

  // Precompute RGB555 -> nearest palette index LUT for populated keys lazily/eagerly
  const lut = new Uint8Array(BUCKETS);
  const lutComputed = new Uint8Array(BUCKETS);

  const findNearest = (r: number, g: number, b: number): number => {
    let bestIdx = 0;
    let bestDist = 0x7fffffff;
    for (let i = 0; i < 256; i++) {
      const dr = palette[i * 3] - r;
      const dg = palette[i * 3 + 1] - g;
      const db = palette[i * 3 + 2] - b;
      const dist = dr * dr * 2 + dg * dg * 4 + db * db;
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
        if (dist === 0) break;
      }
    }
    return bestIdx;
  };

  for (let i = 0; i < populated.length; i++) {
    const k = populated[i];
    const r = ((k >> 10) & 31) * 8 + 4;
    const g = ((k >> 5) & 31) * 8 + 4;
    const b = (k & 31) * 8 + 4;
    lut[k] = findNearest(r, g, b);
    lutComputed[k] = 1;
  }

  // Fallback helper for any unseen RGB555 bucket during frame quantization
  for (let k = 0; k < BUCKETS; k++) {
    if (!lutComputed[k]) {
      const r = ((k >> 10) & 31) * 8 + 4;
      const g = ((k >> 5) & 31) * 8 + 4;
      const b = (k & 31) * 8 + 4;
      lut[k] = findNearest(r, g, b);
    }
  }

  return { palette, lut };
}

/**
 * Variable-width GIF LZW compression writing directly to ByteWriter sub-blocks.
 */
function writeLzwImageData(writer: ByteWriter, indices: Uint8Array): void {
  const MIN_CODE_SIZE = 8;
  const CLEAR_CODE = 1 << MIN_CODE_SIZE; // 256
  const EOI_CODE = CLEAR_CODE + 1; // 257
  const MAX_CODE = 4096;
  const HASH_SIZE = 8191;

  writer.writeByte(MIN_CODE_SIZE);

  const hashKeys = new Int32Array(HASH_SIZE).fill(-1);
  const hashVals = new Int16Array(HASH_SIZE);

  const subBlock = new Uint8Array(256);
  let subLen = 0;
  let bitAcc = 0;
  let bitCount = 0;

  const flushSubBlock = () => {
    if (subLen > 0) {
      writer.writeByte(subLen);
      writer.writeBytes(subBlock, subLen);
      subLen = 0;
    }
  };

  const emitCode = (code: number, size: number) => {
    bitAcc |= code << bitCount;
    bitCount += size;
    while (bitCount >= 8) {
      subBlock[subLen++] = bitAcc & 0xff;
      if (subLen === 255) flushSubBlock();
      bitAcc >>>= 8;
      bitCount -= 8;
    }
  };

  let codeSize = MIN_CODE_SIZE + 1;
  let nextCode = EOI_CODE + 1;

  emitCode(CLEAR_CODE, codeSize);

  if (indices.length > 0) {
    let prefix = indices[0];
    for (let i = 1; i < indices.length; i++) {
      const suffix = indices[i];
      const key = (prefix << 8) | suffix;
      let slot = ((prefix << 5) ^ suffix) % HASH_SIZE;
      if (slot < 0) slot += HASH_SIZE;

      let found = -1;
      while (hashKeys[slot] !== -1) {
        if (hashKeys[slot] === key) {
          found = hashVals[slot];
          break;
        }
        slot = (slot + 1) % HASH_SIZE;
      }

      if (found !== -1) {
        prefix = found;
      } else {
        emitCode(prefix, codeSize);
        if (nextCode < MAX_CODE) {
          hashKeys[slot] = key;
          hashVals[slot] = nextCode;
          if (nextCode === (1 << codeSize) && codeSize < 12) {
            codeSize++;
          }
          nextCode++;
        } else {
          emitCode(CLEAR_CODE, codeSize);
          hashKeys.fill(-1);
          codeSize = MIN_CODE_SIZE + 1;
          nextCode = EOI_CODE + 1;
        }
        prefix = suffix;
      }
    }
    emitCode(prefix, codeSize);
  }

  emitCode(EOI_CODE, codeSize);
  if (bitCount > 0) {
    subBlock[subLen++] = bitAcc & 0xff;
  }
  flushSubBlock();
  writer.writeByte(0); // Block terminator
}

/**
 * Encodes an array of RGBA pixel frames into a standards-compliant animated GIF89a Blob.
 */
export function encodeRgbaFramesToGif(opts: GifEncodeOptions): Blob {
  const { width, height, frames } = opts;
  const delayCs = Math.max(2, Math.min(65535, Math.round(opts.delayCs)));
  const loopCount = opts.loopCount ?? 0;

  if (frames.length === 0 || width <= 0 || height <= 0) {
    throw new Error('Cannot encode GIF with empty frames.');
  }

  const { palette, lut } = buildAdaptivePalette(frames);
  const writer = new ByteWriter(Math.max(131072, width * height * 2));

  // 1. GIF89a Header
  writer.writeAscii('GIF89a');

  // 2. Logical Screen Descriptor
  writer.writeUint16LE(width);
  writer.writeUint16LE(height);
  writer.writeByte(0xf7); // Global color table = 1, color res = 7 (8-bit), sort = 0, size = 7 (256 colors)
  writer.writeByte(0); // Background color index
  writer.writeByte(0); // Pixel aspect ratio

  // 3. Global Color Table (768 bytes)
  writer.writeBytes(palette);

  // 4. Netscape 2.0 Application Extension (infinite loop)
  writer.writeByte(0x21);
  writer.writeByte(0xff);
  writer.writeByte(0x0b);
  writer.writeAscii('NETSCAPE2.0');
  writer.writeByte(0x03);
  writer.writeByte(0x01);
  writer.writeUint16LE(loopCount);
  writer.writeByte(0x00);

  // 5. Quantize & encode each frame
  const pixelCount = width * height;
  const indexed = new Uint8Array(pixelCount);

  for (let f = 0; f < frames.length; f++) {
    const rgba = frames[f];
    for (let p = 0; p < pixelCount; p++) {
      const idx = p << 2;
      const key = ((rgba[idx] >> 3) << 10) | ((rgba[idx + 1] >> 3) << 5) | (rgba[idx + 2] >> 3);
      indexed[p] = lut[key];
    }

    // Graphic Control Extension
    writer.writeByte(0x21);
    writer.writeByte(0xf9);
    writer.writeByte(0x04);
    writer.writeByte(0x04); // Disposal method 1 (do not dispose), no transparency
    writer.writeUint16LE(delayCs);
    writer.writeByte(0x00); // Transparent color index (unused)
    writer.writeByte(0x00);

    // Image Descriptor
    writer.writeByte(0x2c);
    writer.writeUint16LE(0);
    writer.writeUint16LE(0);
    writer.writeUint16LE(width);
    writer.writeUint16LE(height);
    writer.writeByte(0x00); // No local color table, not interlaced

    // LZW Image Data
    writeLzwImageData(writer, indexed);
  }

  // 6. GIF Trailer
  writer.writeByte(0x3b);

  const bytes = writer.toUint8Array();
  const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  return new Blob([ab], { type: 'image/gif' });
}

/**
 * Converts a loaded HTMLVideoElement (e.g., Sora MP4 or WebM) into a real animated GIF89a Blob.
 */
export async function encodeVideoElementToGif(
  video: HTMLVideoElement,
  opts?: { maxWidth?: number; fps?: number; maxDurationSec?: number; onProgress?: (pct: number) => void }
): Promise<Blob> {
  const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 4;
  const captureDuration = Math.min(duration, opts?.maxDurationSec ?? 5);
  const fps = Math.max(6, Math.min(18, opts?.fps ?? 12));
  const frameCount = Math.max(6, Math.min(64, Math.round(captureDuration * fps)));
  const maxWidth = opts?.maxWidth ?? 480;

  const srcW = video.videoWidth || 640;
  const srcH = video.videoHeight || 360;
  const scale = srcW > maxWidth ? maxWidth / srcW : 1;
  const width = Math.max(64, Math.round((srcW * scale) / 2) * 2);
  const height = Math.max(64, Math.round((srcH * scale) / 2) * 2);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Unable to initialize canvas for GIF export.');

  const wasPaused = video.paused;
  const prevTime = video.currentTime;
  video.pause();

  const frames: Uint8ClampedArray[] = [];
  for (let i = 0; i < frameCount; i++) {
    const targetTime = Math.min(captureDuration - 0.02, (i / frameCount) * captureDuration);
    await new Promise<void>((resolve) => {
      const onSeeked = () => {
        video.removeEventListener('seeked', onSeeked);
        resolve();
      };
      video.addEventListener('seeked', onSeeked, { once: true });
      video.currentTime = Math.max(0, targetTime);
    });
    ctx.drawImage(video, 0, 0, width, height);
    frames.push(ctx.getImageData(0, 0, width, height).data);
    opts?.onProgress?.(Math.round(((i + 1) / frameCount) * 85));
  }

  video.currentTime = prevTime;
  if (!wasPaused) void video.play().catch(() => {});

  const delayCs = Math.max(3, Math.round(100 / fps));
  const blob = encodeRgbaFramesToGif({ width, height, frames, delayCs, loopCount: 0 });
  opts?.onProgress?.(100);
  return blob;
}
