/**
 * Cross-Workspace Vault Asset Indexer
 * Scans the active desktop vault for saved 3D Studio projects (`lumina-3d/*.lumina3d.json`)
 * and Whiteboard drawings (`*.lumina.json`). Uses async fs + an mtime-keyed cache so
 * listing never blocks the Express event loop even when scenes contain large thumbnails.
 *
 * Module guideline: Keep this file focused and strictly under 700 lines of code.
 */

import fs from 'fs';
import fsp from 'fs/promises';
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

interface CachedVaultEntry {
  mtimeMs: number;
  size: number;
  vaultRoot: string;
  asset: VaultVisualAsset | null;
}

const vaultAssetCache = new Map<string, CachedVaultEntry>();
const MAX_VAULT_FILE_BYTES = 14 * 1024 * 1024;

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
    objectCount > 0 ? `${objectCount} 3D object${objectCount === 1 ? '' : 's'}` : 'Lumina 3D Studio'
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

function parseVaultAssetContent(
  raw: string,
  absPath: string,
  vaultRoot: string,
  mtimeIso: string,
  kind: '3d' | 'draw'
): VaultVisualAsset | null {
  try {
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

    const rel = path.relative(vaultRoot, absPath).replace(/\\/g, '/');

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
        const mat =
          rec.material && typeof rec.material === 'object'
            ? (rec.material as Record<string, unknown>)
            : null;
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
        id: `3d-${rel}`,
        kind: '3d',
        name: fallbackName,
        relativePath: rel,
        updatedAt: mtimeIso,
        thumbnail: thumb || buildFallback3DPreviewSvg(fallbackName, textLabels, colors, rawObjects.length, bg),
        objectsSummary,
      };
    }

    if (!thumb) return null;
    return {
      id: `draw-${rel}`,
      kind: 'draw',
      name: title || path.basename(absPath).replace(/\.lumina\.json$/i, ''),
      relativePath: rel,
      updatedAt: mtimeIso,
      thumbnail: thumb,
    };
  } catch {
    return null;
  }
}

async function collectFilesRecursiveAsync(
  dir: string,
  suffix: string,
  out: string[],
  maxFiles: number,
  depth = 0
): Promise<void> {
  if (depth > 3 || out.length >= maxFiles) return;
  let entries: fs.Dirent[];
  try {
    entries = await fsp.readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (out.length >= maxFiles) break;
    if (entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      await collectFilesRecursiveAsync(full, suffix, out, maxFiles, depth + 1);
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith(suffix)) {
      out.push(full);
    }
  }
}

async function readOrGetCachedAssetAsync(
  absPath: string,
  vaultRoot: string,
  kind: '3d' | 'draw'
): Promise<VaultVisualAsset | null> {
  const cacheKey = `${kind}:${path.normalize(absPath)}`;
  try {
    const stat = await fsp.stat(absPath);
    if (stat.size > MAX_VAULT_FILE_BYTES) return null;
    const cached = vaultAssetCache.get(cacheKey);
    if (
      cached &&
      cached.mtimeMs === stat.mtimeMs &&
      cached.size === stat.size &&
      cached.vaultRoot === vaultRoot
    ) {
      return cached.asset;
    }
    const raw = await fsp.readFile(absPath, 'utf8');
    const asset = parseVaultAssetContent(raw, absPath, vaultRoot, stat.mtime.toISOString(), kind);
    vaultAssetCache.set(cacheKey, {
      mtimeMs: stat.mtimeMs,
      size: stat.size,
      vaultRoot,
      asset,
    });
    return asset;
  } catch {
    vaultAssetCache.delete(cacheKey);
    return null;
  }
}

/**
 * Non-blocking async listing of saved 3D Studio scenes and Whiteboard drawings
 * from the active local vault, backed by an mtime-keyed cache.
 */
export async function listVaultVisualAssetsAsync(limit = 36): Promise<VaultVisualAsset[]> {
  const vaultRoot = getActiveVaultRoot();
  const studio3dFiles: string[] = [];
  await collectFilesRecursiveAsync(path.join(vaultRoot, LUMINA_3D_FOLDER), '.lumina3d.json', studio3dFiles, 40);
  await collectFilesRecursiveAsync(vaultRoot, '.lumina3d.json', studio3dFiles, 40, 2);

  const drawFiles: string[] = [];
  await collectFilesRecursiveAsync(vaultRoot, '.lumina.json', drawFiles, 40, 2);

  const seenPaths = new Set<string>();
  const activeCacheKeys = new Set<string>();
  const jobs: Array<Promise<VaultVisualAsset | null>> = [];

  for (const abs of studio3dFiles) {
    const norm = path.normalize(abs);
    if (seenPaths.has(norm)) continue;
    seenPaths.add(norm);
    activeCacheKeys.add(`3d:${norm}`);
    jobs.push(readOrGetCachedAssetAsync(abs, vaultRoot, '3d'));
  }

  for (const abs of drawFiles) {
    const norm = path.normalize(abs);
    if (seenPaths.has(norm)) continue;
    seenPaths.add(norm);
    activeCacheKeys.add(`draw:${norm}`);
    jobs.push(readOrGetCachedAssetAsync(abs, vaultRoot, 'draw'));
  }

  // Prune stale cache entries from deleted files or previous vault roots
  for (const key of vaultAssetCache.keys()) {
    if (!activeCacheKeys.has(key)) {
      vaultAssetCache.delete(key);
    }
  }

  const resolved = await Promise.all(jobs);
  const assets = resolved.filter((a): a is VaultVisualAsset => Boolean(a));
  assets.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return assets.slice(0, Math.max(1, Math.min(60, limit)));
}

function collectFilesRecursiveSync(
  dir: string,
  suffix: string,
  out: string[],
  maxFiles: number,
  depth = 0
): void {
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
      collectFilesRecursiveSync(full, suffix, out, maxFiles, depth + 1);
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith(suffix)) {
      out.push(full);
    }
  }
}

function readOrGetCachedAssetSync(
  absPath: string,
  vaultRoot: string,
  kind: '3d' | 'draw'
): VaultVisualAsset | null {
  const cacheKey = `${kind}:${path.normalize(absPath)}`;
  try {
    const stat = fs.statSync(absPath);
    if (stat.size > MAX_VAULT_FILE_BYTES) return null;
    const cached = vaultAssetCache.get(cacheKey);
    if (
      cached &&
      cached.mtimeMs === stat.mtimeMs &&
      cached.size === stat.size &&
      cached.vaultRoot === vaultRoot
    ) {
      return cached.asset;
    }
    const raw = fs.readFileSync(absPath, 'utf8');
    const asset = parseVaultAssetContent(raw, absPath, vaultRoot, stat.mtime.toISOString(), kind);
    vaultAssetCache.set(cacheKey, {
      mtimeMs: stat.mtimeMs,
      size: stat.size,
      vaultRoot,
      asset,
    });
    return asset;
  } catch {
    vaultAssetCache.delete(cacheKey);
    return null;
  }
}

/**
 * Synchronous wrapper retained for callers that cannot await; shares the same mtime cache.
 */
export function listVaultVisualAssets(limit = 36): VaultVisualAsset[] {
  const vaultRoot = getActiveVaultRoot();
  const studio3dFiles: string[] = [];
  collectFilesRecursiveSync(path.join(vaultRoot, LUMINA_3D_FOLDER), '.lumina3d.json', studio3dFiles, 40);
  collectFilesRecursiveSync(vaultRoot, '.lumina3d.json', studio3dFiles, 40, 2);

  const drawFiles: string[] = [];
  collectFilesRecursiveSync(vaultRoot, '.lumina.json', drawFiles, 40, 2);

  const seenPaths = new Set<string>();
  const assets: VaultVisualAsset[] = [];

  for (const abs of studio3dFiles) {
    const norm = path.normalize(abs);
    if (seenPaths.has(norm)) continue;
    seenPaths.add(norm);
    const asset = readOrGetCachedAssetSync(abs, vaultRoot, '3d');
    if (asset) assets.push(asset);
  }

  for (const abs of drawFiles) {
    const norm = path.normalize(abs);
    if (seenPaths.has(norm)) continue;
    seenPaths.add(norm);
    const asset = readOrGetCachedAssetSync(abs, vaultRoot, 'draw');
    if (asset) assets.push(asset);
  }

  assets.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return assets.slice(0, Math.max(1, Math.min(60, limit)));
}
