import * as THREE from 'three';

export function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function createBrushedBumpTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y++) {
      const shade = 114 + Math.floor((Math.sin(y * 1.6) * 0.5 + 0.5) * 28 + ((y * 31) % 17));
      ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
      ctx.fillRect(0, y, 256, 1);
    }
    for (let i = 0; i < 320; i++) {
      const x = (i * 73) % 256;
      const y = (i * 197) % 256;
      const len = 24 + ((i * 29) % 72);
      const bright = i % 2 === 0 ? 154 : 98;
      ctx.fillStyle = `rgba(${bright},${bright},${bright},0.2)`;
      ctx.fillRect(x, y, len, 1);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = Math.min(8, maxAniso);
  tex.needsUpdate = true;
  return tex;
}

export function createLightGlowTexture(): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, 'rgba(255,255,255,0.78)');
    g.addColorStop(0.28, 'rgba(255,255,255,0.34)');
    g.addColorStop(0.62, 'rgba(255,255,255,0.08)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function normalizeGeometryUvsToBounds(geo: THREE.BufferGeometry): void {
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  const pos = geo.attributes.position;
  if (!bb || !pos) return;
  const spanX = Math.max(1e-4, bb.max.x - bb.min.x);
  const spanY = Math.max(1e-4, bb.max.y - bb.min.y);
  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uvs[i * 2] = (pos.getX(i) - bb.min.x) / spanX;
    uvs[i * 2 + 1] = (pos.getY(i) - bb.min.y) / spanY;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
}

export function createLinearGradientTexture(
  fromHex: string,
  toHex: string,
  angleDeg = 135,
  maxAniso = 4
): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    const rad = (angleDeg * Math.PI) / 180;
    const dx = Math.cos(rad) * size * 0.5;
    const dy = Math.sin(rad) * size * 0.5;
    const grad = ctx.createLinearGradient(
      size * 0.5 - dx,
      size * 0.5 - dy,
      size * 0.5 + dx,
      size * 0.5 + dy
    );
    grad.addColorStop(0, fromHex);
    grad.addColorStop(1, toHex);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAniso);
  tex.needsUpdate = true;
  return tex;
}

export function createLaptopKeyboardTexture(maxAniso = 4): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(0, 0, w, h);
    const rows = 5;
    const cols = 14;
    const padX = 18;
    const padY = 18;
    const gap = 6;
    const keyW = (w - padX * 2 - gap * (cols - 1)) / cols;
    const keyH = (h - padY * 2 - gap * (rows - 1)) / rows;
    ctx.fillStyle = '#1E293B';
    for (let r = 0; r < rows; r++) {
      for (let col = 0; col < cols; col++) {
        if (r === rows - 1 && col >= 4 && col <= 9) {
          if (col === 4) {
            ctx.fillRect(
              padX + col * (keyW + gap),
              padY + r * (keyH + gap),
              keyW * 6 + gap * 5,
              keyH
            );
          }
          continue;
        }
        ctx.fillRect(padX + col * (keyW + gap), padY + r * (keyH + gap), keyW, keyH);
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAniso);
  tex.needsUpdate = true;
  return tex;
}

export interface ProceduralTexturePair {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

function configureRepeatingTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  maxAniso: number,
  repeatX = 2,
  repeatY = 2
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = Math.min(8, maxAniso);
  tex.needsUpdate = true;
  return tex;
}

export function createMarbleTextures(maxAniso: number): ProceduralTexturePair {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d');

  if (cCtx && bCtx) {
    cCtx.fillStyle = '#f5f6f8';
    cCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#848484';
    bCtx.fillRect(0, 0, size, size);

    // Subtle cloudy tonal washes
    for (let i = 0; i < 18; i++) {
      const x = ((i * 137) % size);
      const y = ((i * 211) % size);
      const r = 70 + ((i * 43) % 120);
      const g = cCtx.createRadialGradient(x, y, 6, x, y, r);
      g.addColorStop(0, i % 2 === 0 ? 'rgba(185,192,205,0.22)' : 'rgba(255,255,255,0.25)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      cCtx.fillStyle = g;
      cCtx.fillRect(0, 0, size, size);
    }

    // Organic diagonal mineral veins
    for (let v = 0; v < 14; v++) {
      const startY = (v * 39) % size;
      const amp = 14 + (v % 5) * 9;
      const freq = 0.011 + (v % 4) * 0.004;
      const alpha = v % 3 === 0 ? 0.34 : 0.18;
      const width = v % 3 === 0 ? 2.4 : 1.1;

      cCtx.beginPath();
      bCtx.beginPath();
      for (let x = 0; x <= size; x += 4) {
        const y =
          (startY +
            x * 0.45 +
            Math.sin(x * freq + v * 1.7) * amp +
            Math.cos(x * freq * 2.3 + v) * (amp * 0.42)) %
          size;
        if (x === 0) {
          cCtx.moveTo(x, y);
          bCtx.moveTo(x, y);
        } else {
          cCtx.lineTo(x, y);
          bCtx.lineTo(x, y);
        }
      }
      cCtx.strokeStyle = `rgba(110,120,138,${alpha})`;
      cCtx.lineWidth = width;
      cCtx.stroke();

      bCtx.strokeStyle = `rgba(60,60,60,${alpha * 0.8})`;
      bCtx.lineWidth = width;
      bCtx.stroke();
    }
  }

  return {
    map: configureRepeatingTexture(colorCanvas, true, maxAniso, 1.5, 1.5),
    bumpMap: configureRepeatingTexture(bumpCanvas, false, maxAniso, 1.5, 1.5),
  };
}

export function createCarbonFiberTextures(maxAniso: number): ProceduralTexturePair {
  const size = 128;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d');

  if (cCtx && bCtx) {
    cCtx.fillStyle = '#3a3f4a';
    cCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#585858';
    bCtx.fillRect(0, 0, size, size);

    const cell = 16;
    for (let row = 0; row < size / cell; row++) {
      for (let col = 0; col < size / cell; col++) {
        const x = col * cell;
        const y = row * cell;
        const diag = (row + col) % 4 < 2;
        if (diag) {
          const g = cCtx.createLinearGradient(x, y, x + cell, y);
          g.addColorStop(0, '#4a5160');
          g.addColorStop(0.5, '#8c95a6');
          g.addColorStop(1, '#3b414d');
          cCtx.fillStyle = g;
          cCtx.fillRect(x + 1, y + 1, cell - 2, cell - 2);

          const bg = bCtx.createLinearGradient(x, y, x + cell, y);
          bg.addColorStop(0, '#505050');
          bg.addColorStop(0.5, '#dcdcdc');
          bg.addColorStop(1, '#505050');
          bCtx.fillStyle = bg;
          bCtx.fillRect(x + 1, y + 1, cell - 2, cell - 2);
        } else {
          const g = cCtx.createLinearGradient(x, y, x, y + cell);
          g.addColorStop(0, '#363b46');
          g.addColorStop(0.5, '#6d7585');
          g.addColorStop(1, '#2b303a');
          cCtx.fillStyle = g;
          cCtx.fillRect(x + 1, y + 1, cell - 2, cell - 2);

          const bg = bCtx.createLinearGradient(x, y, x, y + cell);
          bg.addColorStop(0, '#424242');
          bg.addColorStop(0.5, '#b6b6b6');
          bg.addColorStop(1, '#424242');
          bCtx.fillStyle = bg;
          bCtx.fillRect(x + 1, y + 1, cell - 2, cell - 2);
        }
      }
    }
  }

  return {
    map: configureRepeatingTexture(colorCanvas, true, maxAniso, 6, 6),
    bumpMap: configureRepeatingTexture(bumpCanvas, false, maxAniso, 6, 6),
  };
}

export function createWoodGrainTextures(maxAniso: number): ProceduralTexturePair {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d');

  if (cCtx && bCtx) {
    cCtx.fillStyle = '#e6d8c5';
    cCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, size, size);

    for (let y = 0; y < size; y += 2) {
      const wave =
        Math.sin(y * 0.065) * 0.5 +
        Math.sin(y * 0.19 + 1.2) * 0.3 +
        Math.cos(y * 0.025) * 0.2;
      const ring = Math.pow((wave + 1) * 0.5, 2.2);
      const r = Math.round(168 + ring * 72);
      const g = Math.round(145 + ring * 74);
      const b = Math.round(118 + ring * 68);
      cCtx.fillStyle = `rgb(${r},${g},${b})`;
      cCtx.fillRect(0, y, size, 2);

      const bv = Math.round(92 + ring * 68);
      bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bCtx.fillRect(0, y, size, 2);
    }

    // Fine wood pores
    for (let i = 0; i < 420; i++) {
      const x = (i * 97) % size;
      const y = (i * 193) % size;
      const len = 18 + ((i * 29) % 58);
      cCtx.fillStyle = 'rgba(92,70,48,0.16)';
      cCtx.fillRect(x, y, len, 1);
      bCtx.fillStyle = 'rgba(55,55,55,0.28)';
      bCtx.fillRect(x, y, len, 1);
    }
  }

  return {
    map: configureRepeatingTexture(colorCanvas, true, maxAniso, 1.5, 2.0),
    bumpMap: configureRepeatingTexture(bumpCanvas, false, maxAniso, 1.5, 2.0),
  };
}

export function createFrostedNoiseBumpTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(size, size);
    let seed = 1337;
    for (let i = 0; i < img.data.length; i += 4) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const v = 96 + ((seed >>> 24) & 63);
      img.data[i] = v;
      img.data[i + 1] = v;
      img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }
  return configureRepeatingTexture(canvas, false, maxAniso, 4, 4);
}

export function disposeObjectTree(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments || obj instanceof THREE.Line) {
      obj.geometry?.dispose();
      if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
      else obj.material?.dispose();
    } else if (obj instanceof THREE.Sprite) {
      obj.material?.dispose();
    }
  });
}
