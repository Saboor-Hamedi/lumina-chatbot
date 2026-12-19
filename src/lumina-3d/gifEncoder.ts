/**
 * Zero-dependency, lightweight GIF89a looping animated GIF encoder.
 * Uses a fast 6×6×6 RGB cube + 40-step neutral grayscale 256-color palette
 * with O(1) per-pixel quantization and spec-compliant variable-width LZW compression.
 */

const PALETTE = new Uint8Array(256 * 3);

// Build global 256-color table once:
// 0..215 = 6x6x6 RGB cube, 216..255 = 40 grayscale shades (256 total)
(function initPalette() {
  let idx = 0;
  for (let r = 0; r < 6; r++) {
    for (let g = 0; g < 6; g++) {
      for (let b = 0; b < 6; b++) {
        PALETTE[idx * 3] = Math.round((r * 255) / 5);
        PALETTE[idx * 3 + 1] = Math.round((g * 255) / 5);
        PALETTE[idx * 3 + 2] = Math.round((b * 255) / 5);
        idx++;
      }
    }
  }
  for (let i = 0; i < 40; i++) {
    const v = Math.round((i * 255) / 39);
    PALETTE[idx * 3] = v;
    PALETTE[idx * 3 + 1] = v;
    PALETTE[idx * 3 + 2] = v;
    idx++;
  }
})();

function quantizeRgbaToIndices(rgba: Uint8ClampedArray, width: number, height: number): Uint8Array {
  const count = width * height;
  const out = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    const p = i * 4;
    const r = rgba[p];
    const g = rgba[p + 1];
    const b = rgba[p + 2];
    const max = r > g ? (r > b ? r : b) : g > b ? g : b;
    const min = r < g ? (r < b ? r : b) : g < b ? g : b;
    if (max - min <= 10) {
      // Crisp neutral grayscale band
      const luma = (r * 77 + g * 150 + b * 29) >> 8;
      out[i] = 216 + Math.min(39, Math.round((luma * 39) / 255));
    } else {
      const ri = Math.round((r * 5) / 255);
      const gi = Math.round((g * 5) / 255);
      const bi = Math.round((b * 5) / 255);
      out[i] = ri * 36 + gi * 6 + bi;
    }
  }
  return out;
}

function lzwEncode(indices: Uint8Array, minCodeSize: number): number[] {
  const clearCode = 1 << minCodeSize;
  const eoiCode = clearCode + 1;
  let codeSize = minCodeSize + 1;
  let nextCode = eoiCode + 1;

  // Open-addressed hash table (size 8192) for fast O(1) LZW dictionary lookup
  const TABLE_SIZE = 8192;
  const keys = new Int32Array(TABLE_SIZE);
  const vals = new Int16Array(TABLE_SIZE);
  const resetTable = () => {
    keys.fill(-1);
    codeSize = minCodeSize + 1;
    nextCode = eoiCode + 1;
  };
  resetTable();

  const bytes: number[] = [];
  let bitBuf = 0;
  let bitCount = 0;

  const writeCode = (code: number) => {
    bitBuf |= code << bitCount;
    bitCount += codeSize;
    while (bitCount >= 8) {
      bytes.push(bitBuf & 0xff);
      bitBuf >>= 8;
      bitCount -= 8;
    }
  };

  writeCode(clearCode);
  if (indices.length === 0) {
    writeCode(eoiCode);
    if (bitCount > 0) bytes.push(bitBuf & 0xff);
    return bytes;
  }

  let prefix = indices[0];
  for (let i = 1; i < indices.length; i++) {
    const k = indices[i];
    const key = (prefix << 8) | k;
    let slot = ((prefix << 5) ^ k) & (TABLE_SIZE - 1);
    let found = -1;
    while (keys[slot] !== -1) {
      if (keys[slot] === key) {
        found = vals[slot];
        break;
      }
      slot = (slot + 1) & (TABLE_SIZE - 1);
    }

    if (found !== -1) {
      prefix = found;
    } else {
      writeCode(prefix);
      if (nextCode < 4096) {
        keys[slot] = key;
        vals[slot] = nextCode;
        if (nextCode === 1 << codeSize && codeSize < 12) {
          codeSize++;
        }
        nextCode++;
      } else {
        writeCode(clearCode);
        resetTable();
      }
      prefix = k;
    }
  }

  writeCode(prefix);
  writeCode(eoiCode);
  if (bitCount > 0) {
    bytes.push(bitBuf & 0xff);
  }
  return bytes;
}

export interface GifFrameInput {
  rgba: Uint8ClampedArray;
  delayCs: number; // centiseconds (e.g. 5 = 50ms = 20fps)
}

export function encodeAnimatedGifBlob(
  width: number,
  height: number,
  frames: GifFrameInput[]
): Blob {
  const out: number[] = [];
  const pushStr = (s: string) => {
    for (let i = 0; i < s.length; i++) out.push(s.charCodeAt(i));
  };
  const pushU16 = (v: number) => {
    out.push(v & 0xff, (v >> 8) & 0xff);
  };

  // Header
  pushStr('GIF89a');
  // Logical Screen Descriptor
  pushU16(width);
  pushU16(height);
  out.push(0xf7); // Global Color Table Flag=1, ColorRes=7, Sort=0, Size=7 (256 colors)
  out.push(0); // Background color index
  out.push(0); // Pixel aspect ratio

  // Global Color Table (256 * 3 bytes)
  for (let i = 0; i < PALETTE.length; i++) {
    out.push(PALETTE[i]);
  }

  // NETSCAPE2.0 Infinite Loop Application Extension
  out.push(0x21, 0xff, 0x0b);
  pushStr('NETSCAPE2.0');
  out.push(0x03, 0x01, 0x00, 0x00, 0x00);

  for (const frame of frames) {
    // Graphic Control Extension
    out.push(0x21, 0xf9, 0x04);
    out.push(0x04); // Disposal method: do not dispose
    pushU16(Math.max(2, Math.round(frame.delayCs)));
    out.push(0x00); // Transparent index (unused)
    out.push(0x00); // Block terminator

    // Image Descriptor
    out.push(0x2c);
    pushU16(0);
    pushU16(0);
    pushU16(width);
    pushU16(height);
    out.push(0x00); // No local color table, not interlaced

    // Image Data (LZW min code size = 8)
    const minCodeSize = 8;
    out.push(minCodeSize);
    const indices = quantizeRgbaToIndices(frame.rgba, width, height);
    const compressed = lzwEncode(indices, minCodeSize);
    for (let offset = 0; offset < compressed.length; offset += 255) {
      const len = Math.min(255, compressed.length - offset);
      out.push(len);
      for (let j = 0; j < len; j++) {
        out.push(compressed[offset + j]);
      }
    }
    out.push(0x00); // Sub-block terminator
  }

  // GIF Trailer
  out.push(0x3b);
  return new Blob([new Uint8Array(out)], { type: 'image/gif' });
}
