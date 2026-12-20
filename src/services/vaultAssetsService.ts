/**
 * Cross-Workspace Vault Asset Indexer
 * Scans the active desktop vault for saved 3D Studio projects (`lumina-3d/*.lumina3d.json`)
 * and Whiteboard drawings (`*.lumina.json`) that include embedded preview thumbnails,
 * returning fast, DB-free visual cards for the Slides Media Picker.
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

function extractImageThumbnailFromJson(absPath: string): { title?: string; thumbnail?: string } {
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

    return { title, thumbnail: thumb };
  } catch {
    return {};
  }
}

/**
 * Lists saved 3D Studio renders and Whiteboard drawings with valid preview images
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
    const { title, thumbnail } = extractImageThumbnailFromJson(abs);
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
    });
  }

  // 2. Saved Whiteboard drawings (`*.lumina.json`) that have embedded thumbnails or PNG exports
  const drawFiles: string[] = [];
  collectFilesRecursive(vaultRoot, '.lumina.json', drawFiles, 40, 2);
  for (const abs of drawFiles) {
    const norm = path.normalize(abs);
    if (seenPaths.has(norm)) continue;
    seenPaths.add(norm);
    const { title, thumbnail } = extractImageThumbnailFromJson(abs);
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
