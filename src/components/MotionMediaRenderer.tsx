import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Camera,
  Download,
  Loader2,
  Maximize2,
  Pause,
  Play,
  RefreshCw,
  Repeat,
  Sparkles,
  X,
} from 'lucide-react';
import { encodeRgbaFramesToGif } from '../lib/gifEncoder';
import type { GeneratedMediaItem } from '../types/lumina';

interface MotionMediaRendererProps {
  item: GeneratedMediaItem;
  onRegenerate?: () => void;
  regenerating?: boolean;
  compact?: boolean;
  onOpenLightbox?: (src: string, kind: 'image' | 'gif') => void;
}

function escapeInlineScript(script: string): string {
  return script
    .replace(/<\/(script)/gi, '<\\/$1')
    .replace(/<!--/g, '<\\!--');
}

/**
 * Deterministic Canvas 2D Cinema Graphics Toolkit (`L`) injected inside the
 * strict CSP sandbox (no network, no eval, no same-origin). Gives every AI model
 * cinema-grade atmosphere, camera choreography, reflections, particles & bokeh
 * while keeping generated scripts ultra-compact and token-efficient.
 */
const CINEMA_TOOLKIT_JS = `
const L = (() => {
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, x) => { const k = clamp((x - a) / (b - a || 1), 0, 1); return k * k * (3 - 2 * k); };
  const ease = (t) => { const x = clamp(t, 0, 1); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
  const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123; return x - Math.floor(x); };
  const noise = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const n00 = hash(xi * 57 + yi * 131);
    const n10 = hash((xi + 1) * 57 + yi * 131);
    const n01 = hash(xi * 57 + (yi + 1) * 131);
    const n11 = hash((xi + 1) * 57 + (yi + 1) * 131);
    return lerp(lerp(n00, n10, u), lerp(n01, n11, u), v);
  };
  const fbm = (x, y, oct = 4) => {
    let val = 0, amp = 0.5, freq = 1;
    for (let i = 0; i < oct; i++) { val += amp * noise(x * freq, y * freq); freq *= 2.02; amp *= 0.5; }
    return val;
  };
  const hexRgba = (hex, a) => {
    if (typeof hex !== 'string') return 'rgba(255,255,255,' + a + ')';
    if (hex.startsWith('rgb') || hex.startsWith('hsl')) return hex;
    const h = hex.replace('#', '');
    const full = h.length === 3 ? h[0]+h[0]+h[1]+h[1]+h[2]+h[2] : h.slice(0, 6);
    const r = parseInt(full.slice(0, 2), 16) || 255;
    const g = parseInt(full.slice(2, 4), 16) || 255;
    const b = parseInt(full.slice(4, 6), 16) || 255;
    return 'rgba(' + r + ',' + g + ',' + b + ',' + clamp(a, 0, 1).toFixed(3) + ')';
  };
  const camera = (ctx, w, h, zoom = 1, panX = 0, panY = 0, tilt = 0) => {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.translate(w * 0.5 + panX, h * 0.5 + panY);
    if (tilt) ctx.rotate(tilt);
    ctx.scale(zoom, zoom);
    ctx.translate(-w * 0.5, -h * 0.5);
  };
  const sky = (ctx, w, h, stops) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    const arr = Array.isArray(stops) && stops.length >= 2 ? stops : [[0, '#040814'], [1, '#101E38']];
    for (const s of arr) g.addColorStop(clamp(s[0], 0, 1), s[1]);
    ctx.fillStyle = g;
    ctx.fillRect(-w * 0.25, -h * 0.25, w * 1.5, h * 1.5);
  };
  const glow = (ctx, x, y, r, color = '#60A5FA', alpha = 0.45) => {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(x, y, 0, x, y, Math.max(1, r));
    g.addColorStop(0, hexRgba(color, alpha));
    g.addColorStop(0.45, hexRgba(color, alpha * 0.35));
    g.addColorStop(1, hexRgba(color, 0));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, Math.max(1, r), 0, TAU); ctx.fill();
    ctx.restore();
  };
  const sun = (ctx, x, y, r, core = '#FFFBEB', halo = '#F59E0B') => {
    glow(ctx, x, y, r * 4.2, halo, 0.42);
    glow(ctx, x, y, r * 2.1, core, 0.55);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, '#FFFFFF');
    g.addColorStop(0.65, core);
    g.addColorStop(1, hexRgba(halo, 0.9));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  };
  const stars = (ctx, w, h, count = 120, t = 0, seed = 1) => {
    ctx.save();
    for (let i = 0; i < count; i++) {
      const sx = hash(i * 17.3 + seed) * w;
      const sy = hash(i * 31.7 + seed + 19) * h;
      const sz = 0.6 + hash(i * 43.1 + seed) * 1.8;
      const tw = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * TAU * (1 + Math.floor(hash(i + seed) * 3)) + i * 2.3));
      ctx.fillStyle = i % 7 === 0 ? hexRgba('#93C5FD', tw) : i % 11 === 0 ? hexRgba('#FDE68A', tw) : hexRgba('#FFFFFF', tw * 0.92);
      ctx.beginPath(); ctx.arc(sx, sy, sz, 0, TAU); ctx.fill();
    }
    ctx.restore();
  };
  const aurora = (ctx, w, h, t = 0, c1 = '#10B981', c2 = '#38BDF8', c3 = '#8B5CF6') => {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const phase = t * TAU;
    for (let band = 0; band < 4; band++) {
      const baseY = h * (0.2 + band * 0.11);
      const grad = ctx.createLinearGradient(0, baseY - h * 0.18, 0, baseY + h * 0.22);
      const col = band % 3 === 0 ? c1 : band % 3 === 1 ? c2 : c3;
      grad.addColorStop(0, hexRgba(col, 0));
      grad.addColorStop(0.45, hexRgba(col, 0.34));
      grad.addColorStop(0.75, hexRgba(band % 2 === 0 ? c2 : c3, 0.16));
      grad.addColorStop(1, hexRgba(col, 0));
      ctx.fillStyle = grad;
      ctx.beginPath();
      const step = Math.max(12, Math.round(w / 48));
      const pts = [];
      for (let x = -step; x <= w + step; x += step) {
        const nx = x / w;
        const y = baseY
          + Math.sin(nx * TAU * (1.1 + band * 0.25) + phase * (band % 2 === 0 ? 1 : -1) + band * 1.4) * h * 0.08
          + Math.cos(nx * TAU * 2.2 - phase + band) * h * 0.032;
        pts.push([x, y]);
      }
      ctx.moveTo(pts[0][0], pts[0][1] - h * 0.14);
      for (const p of pts) ctx.lineTo(p[0], p[1] - h * (0.1 + 0.04 * Math.sin(p[0] * 0.01 + phase)));
      for (let i = pts.length - 1; i >= 0; i--) ctx.lineTo(pts[i][0], pts[i][1] + h * 0.11);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  };
  const clouds = (ctx, w, h, t = 0, count = 8, yMin = 0, yMax = h * 0.45, color = '#FFFFFF', alpha = 0.3, seed = 1) => {
    ctx.save();
    for (let i = 0; i < count; i++) {
      const speed = 0.15 + hash(i * 9 + seed) * 0.35;
      const cx = ((hash(i * 23 + seed) + t * speed) % 1.35 - 0.17) * w;
      const cy = lerp(yMin, yMax, hash(i * 37 + seed));
      const rx = w * (0.12 + hash(i * 53 + seed) * 0.16);
      const ry = rx * (0.28 + hash(i * 61 + seed) * 0.12);
      for (let p = -1; p <= 1; p++) {
        const px = cx + p * rx * 0.42;
        const py = cy + Math.abs(p) * ry * 0.18;
        const pr = rx * (p === 0 ? 0.72 : 0.54);
        const g = ctx.createRadialGradient(px, py - pr * 0.15, 0, px, py, pr);
        g.addColorStop(0, hexRgba(color, alpha));
        g.addColorStop(0.55, hexRgba(color, alpha * 0.42));
        g.addColorStop(1, hexRgba(color, 0));
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.ellipse(px, py, pr, pr * 0.44, 0, 0, TAU); ctx.fill();
      }
    }
    ctx.restore();
  };
  const rays = (ctx, x, y, count = 10, len = 500, t = 0, color = '#FEF08A', alpha = 0.16) => {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.translate(x, y);
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * TAU + Math.sin(t * TAU + i) * 0.05;
      const spread = 0.045 + 0.025 * Math.sin(t * TAU * 2 + i * 1.7);
      const g = ctx.createLinearGradient(0, 0, Math.cos(ang) * len, Math.sin(ang) * len);
      g.addColorStop(0, hexRgba(color, alpha));
      g.addColorStop(0.6, hexRgba(color, alpha * 0.25));
      g.addColorStop(1, hexRgba(color, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(ang - spread) * len, Math.sin(ang - spread) * len);
      ctx.lineTo(Math.cos(ang + spread) * len, Math.sin(ang + spread) * len);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  };
  const mountains = (ctx, w, h, yBase, amp, seed = 1, color = '#101828', parallaxX = 0, mistColor) => {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(-w * 0.2, h * 1.2);
    const step = Math.max(8, Math.round(w / 90));
    for (let x = -w * 0.15; x <= w * 1.15; x += step) {
      const nx = (x + parallaxX) / (w * 0.28) + seed * 0.17;
      const ridge = 1 - Math.abs(fbm(nx, seed * 0.31, 4) * 2 - 1);
      const y = yBase - Math.pow(ridge, 1.35) * amp;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(w * 1.2, h * 1.2);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    if (mistColor) {
      const mg = ctx.createLinearGradient(0, yBase - amp * 0.35, 0, yBase + amp * 0.45);
      mg.addColorStop(0, 'rgba(0,0,0,0)');
      mg.addColorStop(0.55, mistColor);
      mg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = mg;
      ctx.fillRect(-w * 0.2, yBase - amp * 0.35, w * 1.4, amp * 0.8);
    }
    ctx.restore();
  };
  const ocean = (ctx, w, h, yHorizon, t = 0, deepCol = '#031224', midCol = '#0C3559', specCol = '#FDBA74', sunX = w * 0.5) => {
    ctx.save();
    const g = ctx.createLinearGradient(0, yHorizon, 0, h);
    g.addColorStop(0, midCol);
    g.addColorStop(0.45, deepCol);
    g.addColorStop(1, '#020812');
    ctx.fillStyle = g;
    ctx.fillRect(-w * 0.2, yHorizon, w * 1.4, h - yHorizon + h * 0.2);

    // Specular shimmering reflection bands
    const phase = t * TAU;
    const rows = 36;
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < rows; i++) {
      const f = i / rows;
      const py = yHorizon + Math.pow(f, 1.65) * (h - yHorizon);
      const bandW = (0.04 + f * 0.26) * w;
      const jitter = Math.sin(phase * 2 + i * 1.9) * (6 + f * 24);
      const alpha = (1 - f * 0.55) * (0.28 + 0.16 * Math.sin(phase * 3 + i * 2.7));
      ctx.fillStyle = hexRgba(specCol, alpha);
      ctx.fillRect(sunX - bandW * 0.5 + jitter, py, bandW, Math.max(1.2, 1.5 + f * 4.5));
    }
    // Subtle moving horizontal wave crests
    for (let i = 0; i < 18; i++) {
      const f = i / 18;
      const py = yHorizon + 4 + Math.pow(f, 1.5) * (h - yHorizon - 6);
      ctx.strokeStyle = hexRgba('#E0F2FE', 0.06 + 0.06 * (1 - f));
      ctx.lineWidth = 1 + f * 1.4;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 24) {
        const wy = py + Math.sin(x * 0.025 + phase * 2 + i) * (1.2 + f * 3.5);
        if (x === 0) ctx.moveTo(x, wy); else ctx.lineTo(x, wy);
      }
      ctx.stroke();
    }
    ctx.restore();
  };
  const city = (ctx, w, h, yBase, t = 0, seed = 1, neon1 = '#EC4899', neon2 = '#22D3EE') => {
    ctx.save();
    for (let layer = 0; layer < 2; layer++) {
      const count = layer === 0 ? 22 : 16;
      const col = layer === 0 ? '#120C28' : '#090616';
      const par = t * (layer === 0 ? 18 : 42);
      for (let i = -2; i < count + 2; i++) {
        const bw = (w / count) * (0.72 + hash(i * 11 + layer * 97 + seed) * 0.65);
        const bh = h * ((layer === 0 ? 0.16 : 0.22) + hash(i * 29 + layer * 53 + seed) * (layer === 0 ? 0.28 : 0.34));
        const bx = ((i / count) * w - par % (w / count));
        const by = yBase - bh;
        ctx.fillStyle = col;
        ctx.fillRect(bx, by, bw + 1, bh + h * 0.15);
        // Illuminated window grid
        const wCols = Math.max(2, Math.floor(bw / 10));
        const wRows = Math.max(3, Math.floor(bh / 14));
        for (let r = 0; r < wRows; r++) {
          for (let c = 0; c < wCols; c++) {
            const rnd = hash(i * 101 + r * 31 + c * 17 + layer * 7 + seed);
            if (rnd > 0.62) {
              const neon = rnd > 0.91 ? neon1 : rnd > 0.82 ? neon2 : '#FDE68A';
              ctx.fillStyle = hexRgba(neon, layer === 0 ? 0.38 : 0.68);
              ctx.fillRect(bx + 3 + c * (bw / wCols), by + 5 + r * 12, Math.max(2, bw / wCols - 4), 5);
            }
          }
        }
        if (layer === 1 && hash(i * 41 + seed) > 0.65) {
          ctx.fillStyle = i % 2 === 0 ? neon1 : neon2;
          ctx.fillRect(bx + 2, by + 2, bw - 4, 2.5);
        }
      }
    }
    ctx.restore();
  };
  const forest = (ctx, w, h, yBase, t = 0, seed = 1, color = '#061B20', fireflies = true) => {
    ctx.save();
    const phase = t * TAU;
    for (let layer = 0; layer < 2; layer++) {
      const n = layer === 0 ? 28 : 18;
      ctx.fillStyle = layer === 0 ? hexRgba(color, 0.72) : color;
      for (let i = -1; i <= n + 1; i++) {
        const tx = (i / n) * w + (hash(i * 19 + layer * 41 + seed) - 0.5) * (w / n);
        const th = h * ((layer === 0 ? 0.18 : 0.26) + hash(i * 37 + layer * 13 + seed) * 0.2);
        const tw = th * 0.32;
        const sway = Math.sin(phase + i * 0.7) * (layer === 0 ? 2.5 : 5);
        ctx.beginPath();
        ctx.moveTo(tx + sway, yBase - th);
        ctx.lineTo(tx - tw * 0.5, yBase + h * 0.2);
        ctx.lineTo(tx + tw * 0.5, yBase + h * 0.2);
        ctx.closePath();
        ctx.fill();
      }
    }
    if (fireflies) {
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 34; i++) {
        const fx = hash(i * 23 + seed) * w + Math.cos(phase + i * 1.3) * 28;
        const fy = lerp(yBase - h * 0.35, h * 0.94, hash(i * 47 + seed)) + Math.sin(phase * 2 + i * 0.9) * 18;
        const pulse = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(phase * 2 + i * 2.1));
        glow(ctx, fx, fy, 12 * pulse, '#FDE047', 0.55 * pulse);
        ctx.fillStyle = hexRgba('#FEF9C3', pulse);
        ctx.beginPath(); ctx.arc(fx, fy, 2.2, 0, TAU); ctx.fill();
      }
    }
    ctx.restore();
  };
  const particles = (ctx, w, h, t = 0, count = 60, opts = {}) => {
    const color = opts.color || '#FFFFFF';
    const vx = opts.vx ?? 12;
    const vy = opts.vy ?? -30;
    const size = opts.size ?? 2.2;
    const streak = Boolean(opts.streak);
    const seed = opts.seed ?? 1;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < count; i++) {
      const spd = 0.6 + hash(i * 19 + seed) * 0.85;
      const x = ((hash(i * 11 + seed) * w + vx * t * spd * 3) % w + w) % w;
      const y = ((hash(i * 29 + seed) * h + vy * t * spd * 3) % h + h) % h;
      const a = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(t * TAU * 2 + i * 1.7));
      if (streak) {
        ctx.strokeStyle = hexRgba(color, a * 0.6);
        ctx.lineWidth = size;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - vx * 0.04, y - vy * 0.04);
        ctx.stroke();
      } else {
        ctx.fillStyle = hexRgba(color, a * 0.85);
        ctx.beginPath();
        ctx.arc(x, y, size * (0.55 + hash(i * 41 + seed) * 0.8), 0, TAU);
        ctx.fill();
      }
    }
    ctx.restore();
  };
  const bokeh = (ctx, w, h, t = 0, count = 16, colors = ['#60A5FA', '#A78BFA', '#F472B6'], seed = 1) => {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const phase = t * TAU;
    for (let i = 0; i < count; i++) {
      const bx = hash(i * 13 + seed) * w + Math.sin(phase + i * 1.1) * 24;
      const by = hash(i * 31 + seed) * h + Math.cos(phase + i * 0.8) * 18;
      const r = 10 + hash(i * 53 + seed) * (Math.min(w, h) * 0.065);
      const col = colors[i % colors.length] || '#FFFFFF';
      const a = 0.08 + 0.14 * (0.5 + 0.5 * Math.sin(phase + i * 2.3));
      const g = ctx.createRadialGradient(bx, by, r * 0.2, bx, by, r);
      g.addColorStop(0, hexRgba(col, a * 0.7));
      g.addColorStop(0.75, hexRgba(col, a));
      g.addColorStop(1, hexRgba(col, 0));
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(bx, by, r, 0, TAU); ctx.fill();
    }
    ctx.restore();
  };
  const vignette = (ctx, w, h, strength = 0.45) => {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const g = ctx.createRadialGradient(w * 0.5, h * 0.5, Math.min(w, h) * 0.34, w * 0.5, h * 0.5, Math.max(w, h) * 0.76);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(2,5,14,' + clamp(strength, 0, 0.85).toFixed(3) + ')');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  };
  return { clamp, lerp, smooth, ease, hash, noise, fbm, camera, sky, glow, sun, stars, aurora, clouds, rays, mountains, ocean, city, forest, particles, bokeh, vignette };
})();
`;

/**
 * Strict CSP-hardened sandbox HTML document (runs inside <iframe sandbox="allow-scripts">
 * WITHOUT allow-same-origin and WITHOUT 'unsafe-eval').
 */
function buildSandboxHtml(motionScript: string): string {
  const safeScript = escapeInlineScript(motionScript || '');
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline';" />
<style>
  html, body { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; background: #050811; display: flex; align-items: center; justify-content: center; }
  canvas { width: 100%; height: 100%; object-fit: cover; display: block; }
</style>
</head>
<body>
<canvas id="stage"></canvas>
<script>
window.__luminaRender = null;
window.__luminaCompileError = null;
window.addEventListener('error', function(ev) {
  var msg = (ev && ev.message) ? String(ev.message) : 'Scene script error';
  window.__luminaCompileError = msg;
  parent.postMessage({ type: 'error', message: msg }, '*');
});
${CINEMA_TOOLKIT_JS}
window.__luminaL = L;
</script>
<script>
window.__luminaRender = function(ctx, w, h, t, frame, totalFrames, L) {
${safeScript}
};
</script>
<script>
(() => {
  const canvas = document.getElementById('stage');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const toolkit = window.__luminaL;
  let renderFn = null;
  let W = 960, H = 540;
  let kind = 'video';
  let durationSec = 6;
  let fps = 30;
  let playing = true;
  let loop = true;
  let speed = 1;
  let progress = 0;
  let lastTs = 0;
  let rafId = 0;
  let lastReportTs = 0;

  function drawAt(t) {
    if (!renderFn || !ctx) return;
    const clamped = ((t % 1) + 1) % 1;
    const totalFrames = Math.max(1, Math.round((durationSec || 1) * (fps || 30)));
    const frame = Math.min(totalFrames - 1, Math.floor(clamped * totalFrames));
    try {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      ctx.shadowBlur = 0;
      ctx.shadowColor = 'transparent';
      ctx.clearRect(0, 0, W, H);
      renderFn(ctx, W, H, clamped, frame, totalFrames, toolkit);
      ctx.restore();
    } catch (err) {
      parent.postMessage({ type: 'error', message: String(err && err.message ? err.message : err) }, '*');
      playing = false;
    }
  }

  function tick(ts) {
    if (!lastTs) lastTs = ts;
    const dt = Math.min(0.1, (ts - lastTs) / 1000);
    lastTs = ts;
    if (playing && kind !== 'image') {
      progress += (dt * speed) / Math.max(0.5, durationSec);
      if (progress >= 1) {
        if (loop) {
          progress = progress % 1;
        } else {
          progress = 0.9999;
          playing = false;
          parent.postMessage({ type: 'time', t: 1, playing: false }, '*');
        }
      }
      drawAt(progress);
      if (ts - lastReportTs > 65) {
        lastReportTs = ts;
        parent.postMessage({ type: 'time', t: progress, playing }, '*');
      }
    }
    rafId = requestAnimationFrame(tick);
  }

  window.addEventListener('message', async (ev) => {
    const msg = ev.data;
    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'init') {
      W = Math.max(120, Math.min(1920, Number(msg.width) || 960));
      H = Math.max(120, Math.min(1920, Number(msg.height) || 540));
      kind = msg.kind || 'video';
      durationSec = Number(msg.durationSec) || (kind === 'video' ? 6 : 4);
      fps = Number(msg.fps) || (kind === 'video' ? 30 : 18);
      canvas.width = W;
      canvas.height = H;
      playing = kind !== 'image' && msg.autoplay !== false;
      loop = true;
      speed = 1;
      progress = kind === 'image' ? 0.5 : 0;

      if (typeof window.__luminaRender !== 'function') {
        parent.postMessage({ type: 'error', message: window.__luminaCompileError || 'Scene failed to compile.' }, '*');
        return;
      }

      try {
        renderFn = window.__luminaRender;
        drawAt(progress);
        parent.postMessage({ type: 'ready' }, '*');
        if (kind === 'image') {
          try {
            parent.postMessage({ type: 'png', dataUrl: canvas.toDataURL('image/png') }, '*');
          } catch {}
        }
        if (rafId) cancelAnimationFrame(rafId);
        lastTs = 0;
        rafId = requestAnimationFrame(tick);
      } catch (err) {
        parent.postMessage({ type: 'error', message: String(err && err.message ? err.message : err) }, '*');
      }
    } else if (msg.type === 'play') {
      if (progress >= 0.995) progress = 0;
      playing = true;
      lastTs = 0;
      parent.postMessage({ type: 'time', t: progress, playing: true }, '*');
    } else if (msg.type === 'pause') {
      playing = false;
      parent.postMessage({ type: 'time', t: progress, playing: false }, '*');
    } else if (msg.type === 'seek') {
      progress = Math.max(0, Math.min(0.9999, Number(msg.t) || 0));
      drawAt(progress);
      parent.postMessage({ type: 'time', t: progress, playing }, '*');
    } else if (msg.type === 'setSpeed') {
      speed = Math.max(0.25, Math.min(2, Number(msg.speed) || 1));
    } else if (msg.type === 'setLoop') {
      loop = Boolean(msg.loop);
    } else if (msg.type === 'capturePng') {
      drawAt(progress);
      parent.postMessage({ type: 'png', dataUrl: canvas.toDataURL('image/png'), download: Boolean(msg.download) }, '*');
    } else if (msg.type === 'captureGifFrames') {
      if (!renderFn) return;
      const maxW = Math.max(180, Math.min(640, Number(msg.maxWidth) || 460));
      const scale = W > maxW ? maxW / W : 1;
      const gw = Math.max(64, Math.round((W * scale) / 2) * 2);
      const gh = Math.max(64, Math.round((H * scale) / 2) * 2);
      const frameCount = Math.max(8, Math.min(64, Number(msg.frameCount) || 36));
      const delayCs = Math.max(3, Math.round((durationSec * 100) / frameCount));

      const off = document.createElement('canvas');
      off.width = gw;
      off.height = gh;
      const octx = off.getContext('2d', { willReadFrequently: true });
      const buffers = [];
      const transfers = [];
      for (let i = 0; i < frameCount; i++) {
        const ft = i / frameCount;
        octx.save();
        octx.setTransform(1, 0, 0, 1, 0, 0);
        octx.globalAlpha = 1;
        octx.globalCompositeOperation = 'source-over';
        octx.shadowBlur = 0;
        octx.clearRect(0, 0, gw, gh);
        octx.scale(gw / W, gh / H);
        try {
          renderFn(octx, W, H, ft, i, frameCount, toolkit);
        } catch {}
        octx.restore();
        const imgData = octx.getImageData(0, 0, gw, gh);
        const ab = imgData.data.buffer.slice(0);
        buffers.push(ab);
        transfers.push(ab);
      }
      parent.postMessage({
        type: 'gifFrames',
        requestId: msg.requestId || 'auto',
        width: gw,
        height: gh,
        delayCs,
        frames: buffers,
      }, '*', transfers);
    } else if (msg.type === 'recordWebm') {
      if (!renderFn || typeof canvas.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
        parent.postMessage({ type: 'webmError', message: 'WebM export is unavailable in this browser.' }, '*');
        return;
      }
      try {
        const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
          ? 'video/webm;codecs=vp9'
          : MediaRecorder.isTypeSupported('video/webm;codecs=vp8')
            ? 'video/webm;codecs=vp8'
            : 'video/webm';
        const stream = canvas.captureStream(30);
        const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 4200000 });
        const chunks = [];
        recorder.ondataavailable = (e) => { if (e.data && e.data.size > 0) chunks.push(e.data); };
        const wasPlaying = playing;
        playing = false;
        recorder.onstop = async () => {
          playing = wasPlaying;
          const blob = new Blob(chunks, { type: mime });
          const ab = await blob.arrayBuffer();
          parent.postMessage({ type: 'webm', mimeType: mime, buffer: ab }, '*', [ab]);
        };
        recorder.start(100);
        const recDurationMs = Math.min(8000, Math.max(2500, durationSec * 1000));
        const recStart = performance.now();
        function stepRecord(now) {
          const elapsed = now - recStart;
          const rt = Math.min(0.9999, elapsed / recDurationMs);
          drawAt(rt);
          if (elapsed < recDurationMs) {
            requestAnimationFrame(stepRecord);
          } else {
            recorder.stop();
          }
        }
        requestAnimationFrame(stepRecord);
      } catch (err) {
        parent.postMessage({ type: 'webmError', message: String(err && err.message ? err.message : err) }, '*');
      }
    }
  });
})();
</script>
</body>
</html>`;
}

function formatTimecode(sec: number): string {
  const s = Math.max(0, sec);
  const mins = Math.floor(s / 60);
  const rem = s - mins * 60;
  return `${String(mins).padStart(2, '0')}:${rem < 10 ? '0' : ''}${rem.toFixed(1)}`;
}

function triggerBlobDownload(blobOrUrl: Blob | string, filename: string) {
  const url = typeof blobOrUrl === 'string' ? blobOrUrl : URL.createObjectURL(blobOrUrl);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  if (typeof blobOrUrl !== 'string') {
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
}

function slugifyFilename(title: string, ext: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return `${base || 'lumina-media'}.${ext}`;
}

export function MotionMediaRenderer({
  item,
  onRegenerate,
  regenerating,
  compact = false,
  onOpenLightbox,
}: MotionMediaRendererProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(item.kind !== 'image');
  const [loop, setLoop] = useState(true);
  const [speed, setSpeed] = useState<0.5 | 1 | 1.5>(1);
  const [progress, setProgress] = useState(0);
  const [pngDataUrl, setPngDataUrl] = useState<string | null>(null);
  const [gifObjectUrl, setGifObjectUrl] = useState<string | null>(null);
  const [encodingGif, setEncodingGif] = useState(false);
  const [recordingWebm, setRecordingWebm] = useState(false);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const gifBlobRef = useRef<Blob | null>(null);
  const pendingGifDownloadRef = useRef(false);

  const durationSec = item.durationSec ?? (item.kind === 'video' ? 6 : 4);
  const sandboxHtml = useMemo(() => buildSandboxHtml(item.motionScript || ''), [item.motionScript]);
  const aspectStyle = useMemo(
    () => ({ aspectRatio: `${item.width || 16} / ${item.height || 9}` }),
    [item.width, item.height]
  );

  useEffect(() => {
    setReady(false);
    setRenderError(null);
    setPngDataUrl(null);
    gifBlobRef.current = null;
    setGifObjectUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
  }, [item.id, item.motionScript]);

  const postToSandbox = useCallback((payload: Record<string, unknown>) => {
    iframeRef.current?.contentWindow?.postMessage(payload, '*');
  }, []);

  const handleIframeLoad = useCallback(() => {
    if (!item.motionScript) return;
    setRenderError(null);
    postToSandbox({
      type: 'init',
      width: item.width,
      height: item.height,
      kind: item.kind,
      durationSec,
      fps: item.fps ?? (item.kind === 'video' ? 30 : 18),
      autoplay: item.kind !== 'image',
    });
  }, [item.motionScript, item.width, item.height, item.kind, item.fps, durationSec, postToSandbox]);

  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      if (ev.source !== iframeRef.current?.contentWindow) return;
      const data = ev.data;
      if (!data || typeof data !== 'object') return;

      if (data.type === 'ready') {
        setReady(true);
        if (item.kind === 'gif' && !gifBlobRef.current) {
          setEncodingGif(true);
          window.setTimeout(() => {
            postToSandbox({
              type: 'captureGifFrames',
              requestId: 'auto',
              maxWidth: Math.min(460, item.width || 460),
              frameCount: 36,
            });
          }, 120);
        }
      } else if (data.type === 'time') {
        setProgress(Number(data.t) || 0);
        setPlaying(Boolean(data.playing));
      } else if (data.type === 'png' && typeof data.dataUrl === 'string') {
        setPngDataUrl(data.dataUrl);
        if (data.download) {
          triggerBlobDownload(data.dataUrl, slugifyFilename(item.title, 'png'));
        }
      } else if (data.type === 'gifFrames' && Array.isArray(data.frames)) {
        try {
          const rgbaFrames = (data.frames as ArrayBuffer[]).map((ab) => new Uint8ClampedArray(ab));
          const blob = encodeRgbaFramesToGif({
            width: Number(data.width),
            height: Number(data.height),
            frames: rgbaFrames,
            delayCs: Number(data.delayCs) || 8,
            loopCount: 0,
          });
          gifBlobRef.current = blob;
          setGifObjectUrl((prev) => {
            if (prev) URL.revokeObjectURL(prev);
            return URL.createObjectURL(blob);
          });
          if (pendingGifDownloadRef.current) {
            pendingGifDownloadRef.current = false;
            triggerBlobDownload(blob, slugifyFilename(item.title, 'gif'));
          }
        } catch (err) {
          setRenderError(err instanceof Error ? err.message : 'GIF encoding failed.');
        } finally {
          setEncodingGif(false);
        }
      } else if (data.type === 'webm' && data.buffer instanceof ArrayBuffer) {
        setRecordingWebm(false);
        const blob = new Blob([data.buffer], { type: String(data.mimeType || 'video/webm') });
        triggerBlobDownload(blob, slugifyFilename(item.title, 'webm'));
      } else if (data.type === 'webmError') {
        setRecordingWebm(false);
        setRenderError(String(data.message || 'WebM export failed.'));
      } else if (data.type === 'error') {
        setRenderError(String(data.message || 'Scene rendering error.'));
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [item.kind, item.title, item.width, postToSandbox]);

  useEffect(() => {
    return () => {
      if (gifObjectUrl) URL.revokeObjectURL(gifObjectUrl);
    };
  }, [gifObjectUrl]);

  const handleTogglePlay = () => {
    if (playing) {
      postToSandbox({ type: 'pause' });
      setPlaying(false);
    } else {
      postToSandbox({ type: 'play' });
      setPlaying(true);
    }
  };

  const handleToggleLoop = () => {
    const next = !loop;
    setLoop(next);
    postToSandbox({ type: 'setLoop', loop: next });
  };

  const handleCycleSpeed = () => {
    const next: 0.5 | 1 | 1.5 = speed === 1 ? 1.5 : speed === 1.5 ? 0.5 : 1;
    setSpeed(next);
    postToSandbox({ type: 'setSpeed', speed: next });
  };

  const handleExportGif = () => {
    if (gifBlobRef.current) {
      triggerBlobDownload(gifBlobRef.current, slugifyFilename(item.title, 'gif'));
      return;
    }
    pendingGifDownloadRef.current = true;
    setEncodingGif(true);
    postToSandbox({
      type: 'captureGifFrames',
      requestId: 'download',
      maxWidth: Math.min(480, item.width || 480),
      frameCount: item.kind === 'video' ? 42 : 36,
    });
  };

  const handleExportWebm = () => {
    if (recordingWebm) return;
    setRecordingWebm(true);
    postToSandbox({ type: 'recordWebm' });
  };

  const handleDownloadPng = () => {
    if (pngDataUrl && item.kind === 'image') {
      triggerBlobDownload(pngDataUrl, slugifyFilename(item.title, 'png'));
    } else {
      postToSandbox({ type: 'capturePng', download: true });
    }
  };

  const openExpand = () => {
    const src = gifObjectUrl || pngDataUrl;
    if (src && onOpenLightbox && (item.kind === 'image' || item.kind === 'gif')) {
      onOpenLightbox(src, item.kind);
      return;
    }
    setLightboxOpen(true);
  };

  const showControlsAlways = item.kind === 'video' && !playing;

  return (
    <>
      {/* Borderless, centered cinema frame — zero prompt headers or chrome borders */}
      <div
        className={`group/media relative mx-auto w-full rounded-[16px] overflow-hidden bg-[#050811] shadow-[0_14px_38px_-14px_rgba(0,0,0,0.45)] select-none ${
          compact ? '' : 'max-w-[660px]'
        }`}
        style={{ ...aspectStyle, maxHeight: compact ? '340px' : '440px' }}
      >
        {/* Genuine looping GIF89a display once encoded */}
        {item.kind === 'gif' && gifObjectUrl ? (
          <img
            src={gifObjectUrl}
            alt="Generated animation"
            className="w-full h-full object-cover block cursor-zoom-in"
            onClick={openExpand}
          />
        ) : null}

        <iframe
          key={item.id}
          ref={iframeRef}
          title="Generated visual media"
          sandbox="allow-scripts"
          srcDoc={sandboxHtml}
          onLoad={handleIframeLoad}
          className={`w-full h-full border-0 block ${
            item.kind === 'gif' && gifObjectUrl ? 'hidden' : ''
          }`}
        />

        {/* Click-to-play/pause invisible surface for borderless cinema video */}
        {item.kind === 'video' && ready && !renderError && (
          <button
            type="button"
            onClick={handleTogglePlay}
            aria-label={playing ? 'Pause video' : 'Play video'}
            className="absolute inset-0 cursor-pointer bg-transparent focus:outline-none"
          />
        )}

        {/* Subtle center play glyph only when video is paused */}
        {item.kind === 'video' && ready && !playing && !renderError && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="w-12 h-12 rounded-full bg-black/50 backdrop-blur-md text-white flex items-center justify-center shadow-lg">
              <Play className="w-5 h-5 ml-0.5 fill-current" />
            </div>
          </div>
        )}

        {!ready && !renderError && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#050811]/75 text-white/80 text-xs gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-[#60A5FA]" />
          </div>
        )}

        {encodingGif && item.kind === 'gif' && !gifObjectUrl && (
          <div className="absolute bottom-3 right-3 px-2.5 py-1 rounded-full bg-black/55 backdrop-blur-md text-[11px] text-white/90 inline-flex items-center gap-1.5">
            <Loader2 className="w-3 h-3 animate-spin text-[#60A5FA]" />
            <span>GIF</span>
          </div>
        )}

        {renderError && (
          <div className="absolute inset-x-3 bottom-3 px-3 py-2 rounded-[10px] bg-red-950/85 text-red-200 text-xs">
            {renderError}
          </div>
        )}

        {/* Borderless Cinema Video — auto-hiding floating glass controls on hover/pause */}
        {item.kind === 'video' && ready && !renderError && (
          <div
            onClick={(e) => e.stopPropagation()}
            className={`absolute inset-x-0 bottom-0 pt-10 pb-2.5 px-3 bg-gradient-to-t from-black/80 via-black/40 to-transparent transition-opacity duration-200 ${
              showControlsAlways
                ? 'opacity-100'
                : 'opacity-0 group-hover/media:opacity-100 focus-within:opacity-100'
            }`}
          >
            <div className="flex items-center gap-2 text-white">
              <button
                type="button"
                onClick={handleTogglePlay}
                aria-label={playing ? 'Pause' : 'Play'}
                className="w-7 h-7 rounded-full bg-white/15 hover:bg-white/25 backdrop-blur-md flex items-center justify-center transition-colors cursor-pointer shrink-0"
              >
                {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
              </button>

              <input
                type="range"
                min={0}
                max={1000}
                value={Math.round(progress * 1000)}
                onChange={(e) => {
                  const nextT = Number(e.target.value) / 1000;
                  setProgress(nextT);
                  postToSandbox({ type: 'seek', t: nextT });
                }}
                aria-label="Timeline"
                className="flex-1 h-1 accent-white cursor-pointer"
              />

              <span className="text-[10.5px] font-mono tabular-nums text-white/80 shrink-0 hidden sm:inline">
                {formatTimecode(progress * durationSec)} / {formatTimecode(durationSec)}
              </span>

              <button
                type="button"
                onClick={handleCycleSpeed}
                title="Playback speed"
                className="px-1.5 py-0.5 rounded-md bg-white/12 hover:bg-white/22 text-[10px] font-mono cursor-pointer transition-colors"
              >
                {speed}×
              </button>

              <button
                type="button"
                onClick={handleToggleLoop}
                title={loop ? 'Loop ON' : 'Loop OFF'}
                className={`p-1.5 rounded-full transition-colors cursor-pointer ${
                  loop ? 'bg-[#2563EB]/85 text-white' : 'bg-white/12 text-white/70 hover:text-white'
                }`}
              >
                <Repeat className="w-3 h-3" />
              </button>

              <button
                type="button"
                disabled={recordingWebm}
                onClick={handleExportWebm}
                title="Download WebM video"
                className="px-2 py-1 rounded-full bg-white/15 hover:bg-white/25 backdrop-blur-md text-[10.5px] font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                {recordingWebm ? <Loader2 className="w-3 h-3 animate-spin" /> : <Download className="w-3 h-3" />}
                <span className="hidden sm:inline">{recordingWebm ? 'Saving…' : 'WebM'}</span>
              </button>

              <button
                type="button"
                disabled={encodingGif}
                onClick={handleExportGif}
                title="Export as GIF"
                className="p-1.5 rounded-full bg-white/15 hover:bg-white/25 backdrop-blur-md cursor-pointer disabled:opacity-50"
              >
                {encodingGif ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
              </button>

              <button
                type="button"
                onClick={handleDownloadPng}
                title="Save frame as PNG"
                className="p-1.5 rounded-full bg-white/15 hover:bg-white/25 backdrop-blur-md cursor-pointer"
              >
                <Camera className="w-3 h-3" />
              </button>

              {onRegenerate && (
                <button
                  type="button"
                  disabled={regenerating}
                  onClick={onRegenerate}
                  title="Generate variation"
                  className="p-1.5 rounded-full bg-white/15 hover:bg-white/25 backdrop-blur-md cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3 h-3 ${regenerating ? 'animate-spin' : ''}`} />
                </button>
              )}

              <button
                type="button"
                onClick={() => setLightboxOpen(true)}
                title="Fullscreen"
                className="p-1.5 rounded-full bg-white/15 hover:bg-white/25 backdrop-blur-md cursor-pointer"
              >
                <Maximize2 className="w-3 h-3" />
              </button>
            </div>
          </div>
        )}

        {/* Borderless Image / GIF — minimal hover glass pill in bottom-right corner */}
        {item.kind !== 'video' && ready && !renderError && (
          <div className="absolute bottom-2.5 right-2.5 flex items-center gap-1 p-1 rounded-full bg-black/55 backdrop-blur-md text-white opacity-0 group-hover/media:opacity-100 focus-within:opacity-100 transition-opacity duration-150">
            <button
              type="button"
              disabled={item.kind === 'gif' && encodingGif}
              onClick={item.kind === 'gif' ? handleExportGif : handleDownloadPng}
              title={item.kind === 'gif' ? 'Download GIF' : 'Download PNG'}
              className="px-2 py-1 rounded-full hover:bg-white/18 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
            >
              {item.kind === 'gif' && encodingGif ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <Download className="w-3 h-3" />
              )}
              <span>{item.kind === 'gif' ? 'GIF' : 'PNG'}</span>
            </button>

            {onRegenerate && (
              <button
                type="button"
                disabled={regenerating}
                onClick={onRegenerate}
                title="Generate variation"
                className="p-1.5 rounded-full hover:bg-white/18 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3 h-3 ${regenerating ? 'animate-spin' : ''}`} />
              </button>
            )}

            {(gifObjectUrl || pngDataUrl) && (
              <button
                type="button"
                onClick={openExpand}
                title="Expand"
                className="p-1.5 rounded-full hover:bg-white/18 cursor-pointer"
              >
                <Maximize2 className="w-3 h-3" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Borderless Fullscreen Lightbox (no prompt overlay) */}
      {lightboxOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[9999] bg-black/88 backdrop-blur-md flex items-center justify-center p-6"
            onClick={() => setLightboxOpen(false)}
          >
            <div
              className="relative max-w-[92vw] max-h-[90vh] w-full flex items-center justify-center"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => setLightboxOpen(false)}
                aria-label="Close fullscreen"
                className="fixed top-5 right-5 w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>

              {item.kind === 'video' ? (
                <div
                  className="w-full max-w-[1100px] rounded-[16px] overflow-hidden bg-[#050811] shadow-2xl"
                  style={aspectStyle}
                >
                  <iframe
                    title="Fullscreen video"
                    sandbox="allow-scripts"
                    srcDoc={sandboxHtml}
                    onLoad={(e) => {
                      e.currentTarget.contentWindow?.postMessage(
                        {
                          type: 'init',
                          width: item.width,
                          height: item.height,
                          kind: 'video',
                          durationSec,
                          fps: item.fps ?? 30,
                          autoplay: true,
                        },
                        '*'
                      );
                    }}
                    className="w-full h-full border-0 block"
                  />
                </div>
              ) : (
                <img
                  src={gifObjectUrl || pngDataUrl || ''}
                  alt="Expanded visual"
                  className="max-w-[90vw] max-h-[86vh] rounded-[14px] shadow-2xl object-contain"
                />
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
