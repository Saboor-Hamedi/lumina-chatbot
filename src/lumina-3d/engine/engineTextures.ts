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
