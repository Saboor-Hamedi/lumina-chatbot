/**
 * Cross-Workspace Vault Asset Indexer
 * Scans the active desktop vault for saved 3D Studio projects (`lumina-3d/*.lumina3d.json`)
 * and Whiteboard drawings (`*.lumina.json`). Synthesizes crisp isometric vector previews
 * whenever a 3D Studio scene has not yet saved a raster thumbnail so 3D texts and models
 * are always discoverable by Slides Studio and the Inline Slide Agent.
 *
 * Module guideline: Keep this file focused and strictly under 700 lines of code.
 */

import fs from 'fs';
import path from 'path';
import { getActiveVaultRoot, LUMINA_3D_FOLDER } from './drawVaultService.ts';

export interface VaultVisualAsset {
  id: string;
  kind: '3d' | 'draw';
  name: string;
  relativePath: string;
  updatedAt: string;
  thumbnail: string;
  /** Human-readable summary of 3D objects/text inside the scene (for agent + tooltips) */
  objectsSummary?: string;
}

function collectFilesRecursive(dir: string, suffix: string, out: string[], maxFiles: number, depth = 0): void {
  if (depth > 3 || out.length >= maxFiles || !fs.existsSync(dir)) return;
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (out.length >= maxFiles) break;
    if (entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectFilesRecursive(full, suffix, out, maxFiles, depth + 1);
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith(suffix)) {
      out.push(full);
    }
  }
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function buildFallback3DPreviewSvg(
  title: string,
  textLabels: string[],
  colors: string[],
  objectCount: number,
  bgColor?: string
): string {
  const bg = bgColor && /^#[0-9a-fA-F]{6}$/.test(bgColor) ? bgColor : '#121826';
  const primary = colors[0] && /^#[0-9a-fA-F]{6}$/.test(colors[0]) ? colors[0] : '#6366f1';
  const secondary = colors[1] && /^#[0-9a-fA-F]{6}$/.test(colors[1]) ? colors[1] : '#38bdf8';
  const headline = escapeXml((textLabels[0] || title || '3D Scene').slice(0, 26));
  const sub = escapeXml(
    objectCount > 0
      ? `${objectCount} 3D object${objectCount === 1 ? '' : 's'}`
      : 'Lumina 3D Studio'
  );

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360" width="640" height="360">
    <defs>
      <linearGradient id="bg3d" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${bg}" />
        <stop offset="100%" stop-color="#0b1020" />
      </linearGradient>
      <linearGradient id="cubeTop" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${primary}" />
        <stop offset="100%" stop-color="${secondary}" />
      </linearGradient>
    </defs>
    <rect width="640" height="360" rx="18" fill="url(#bg3d)" />
    <g opacity="0.14" stroke="#ffffff" stroke-width="1">
      <line x1="80" y1="275" x2="560" y2="275" />
      <line x1="120" y1="245" x2="520" y2="245" />
      <line x1="160" y1="215" x2="480" y2="215" />
    </g>
    <g transform="translate(320, 146)">
      <polygon points="0,-68 68,-34 0,0 -68,-34" fill="url(#cubeTop)" opacity="0.95" />
      <polygon points="-68,-34 0,0 0,72 -68,38" fill="${primary}" opacity="0.72" />
      <polygon points="68,-34 0,0 0,72 68,38" fill="${secondary}" opacity="0.54" />
    </g>
    <text x="320" y="274" text-anchor="middle" fill="#f8fafc" font-family="Inter, system-ui, sans-serif" font-size="26" font-weight="700">${headline}</text>
    <text x="320" y="304" text-anchor="middle" fill="#94a3b8" font-family="Inter, system-ui, sans-serif" font-size="14" font-weight="500">${sub}</text>
  </svg>`;

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function inspectVaultJson(
  absPath: string,
  kind: '3d' | 'draw'
): { title?: string; thumbnail?: string; objectsSummary?: string } {
  try {
    const stat = fs.statSync(absPath);
    if (stat.size > 14 * 1024 * 1024) return {};
    const raw = fs.readFileSync(absPath, 'utf8');
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const scene =
      parsed.scene && typeof parsed.scene === 'object'
        ? (parsed.scene as Record<string, unknown>)
        : parsed;

    const thumb =
      typeof scene.thumbnail === 'string' && scene.thumbnail.startsWith('data:image/')
        ? scene.thumbnail
        : typeof parsed.thumbnail === 'string' && parsed.thumbnail.startsWith('data:image/')
          ? parsed.thumbnail
          : typeof parsed.previewDataUrl === 'string' && parsed.previewDataUrl.startsWith('data:image/')
            ? parsed.previewDataUrl
            : undefined;

    const title =
      typeof scene.name === 'string' && scene.name.trim()
        ? scene.name.trim()
        : typeof parsed.name === 'string' && parsed.name.trim()
          ? parsed.name.trim()
          : undefined;

    if (kind === '3d') {
      const rawObjects = Array.isArray(scene.objects)
        ? scene.objects
        : Array.isArray(parsed.objects)
          ? parsed.objects
          : [];
      const textLabels: string[] = [];
      const kinds: string[] = [];
      const colors: string[] = [];

      for (const obj of rawObjects) {
        if (!obj || typeof obj !== 'object') continue;
        const rec = obj as Record<string, unknown>;
        const k = typeof rec.type === 'string' ? rec.type : typeof rec.kind === 'string' ? rec.kind : '';
        if (k) kinds.push(k);
        const textVal =
          typeof rec.text === 'string' && rec.text.trim()
            ? rec.text.trim()
            : typeof rec.textContent === 'string' && rec.textContent.trim()
              ? rec.textContent.trim()
              : '';
        if (textVal) textLabels.push(textVal.slice(0, 40));
        const mat = rec.material && typeof rec.material === 'object' ? (rec.material as Record<string, unknown>) : null;
        const col =
          (mat && typeof mat.color === 'string' ? mat.color : undefined) ||
          (typeof rec.color === 'string' ? rec.color : undefined);
        if (col && /^#[0-9a-fA-F]{6}$/.test(col)) colors.push(col);
      }

      const uniqueKinds = Array.from(new Set(kinds)).slice(0, 5);
      const summaryParts: string[] = [];
      if (textLabels.length > 0) summaryParts.push(`3D Text: "${textLabels.slice(0, 2).join('", "')}"`);
      if (rawObjects.length > 0) {
        summaryParts.push(
          `${rawObjects.length} object${rawObjects.length === 1 ? '' : 's'}${uniqueKinds.length ? ` (${uniqueKinds.join(', ')})` : ''}`
        );
      }
      const objectsSummary = summaryParts.join(' · ') || '3D Studio model';
      const fallbackName = title || path.basename(absPath).replace(/\.lumina3d\.json$/i, '');
      const bg =
        typeof scene.backgroundColor === 'string'
          ? scene.backgroundColor
          : typeof parsed.backgroundColor === 'string'
            ? parsed.backgroundColor
            : undefined;

      return {
        title,
        thumbnail: thumb || buildFallback3DPreviewSvg(fallbackName, textLabels, colors, rawObjects.length, bg),
        objectsSummary,
      };
    }

    return { title, thumbnail: thumb };
  } catch {
    return {};
  }
}

/**
 * Lists saved 3D Studio scenes (including 3D texts & models) and Whiteboard drawings
 * from the active local vault, newest first.
 */
export function listVaultVisualAssets(limit = 36): VaultVisualAsset[] {
  const vaultRoot = getActiveVaultRoot();
  const assets: VaultVisualAsset[] = [];

  // 1. Saved 3D Studio scenes (`lumina-3d/` + root)
  const studio3dFiles: string[] = [];
  collectFilesRecursive(path.join(vaultRoot, LUMINA_3D_FOLDER), '.lumina3d.json', studio3dFiles, 40);
  collectFilesRecursive(vaultRoot, '.lumina3d.json', studio3dFiles, 40, 2);
  const seenPaths = new Set<string>();

  for (const abs of studio3dFiles) {
    const norm = path.normalize(abs);
    if (seenPaths.has(norm)) continue;
    seenPaths.add(norm);
    const { title, thumbnail, objectsSummary } = inspectVaultJson(abs, '3d');
    if (!thumbnail) continue;
    const rel = path.relative(vaultRoot, abs).replace(/\\/g, '/');
    const mtime = fs.statSync(abs).mtime.toISOString();
    assets.push({
      id: `3d-${rel}`,
      kind: '3d',
      name: title || path.basename(abs).replace(/\.lumina3d\.json$/i, ''),
      relativePath: rel,
      updatedAt: mtime,
      thumbnail,
      objectsSummary,
    });
  }

  // 2. Saved Whiteboard drawings (`*.lumina.json`) that have embedded thumbnails
  const drawFiles: string[] = [];
  collectFilesRecursive(vaultRoot, '.lumina.json', drawFiles, 40, 2);
  for (const abs of drawFiles) {
    const norm = path.normalize(abs);
    if (seenPaths.has(norm)) continue;
    seenPaths.add(norm);
    const { title, thumbnail } = inspectVaultJson(abs, 'draw');
    if (!thumbnail) continue;
    const rel = path.relative(vaultRoot, abs).replace(/\\/g, '/');
    const mtime = fs.statSync(abs).mtime.toISOString();
    assets.push({
      id: `draw-${rel}`,
      kind: 'draw',
      name: title || path.basename(abs).replace(/\.lumina\.json$/i, ''),
      relativePath: rel,
      updatedAt: mtime,
      thumbnail,
    });
  }

  assets.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return assets.slice(0, Math.max(1, Math.min(60, limit)));
}
