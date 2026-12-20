import { execFileSync } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { getAppSettings, updateAppSettings, type RecentDrawingRecord } from './appSettingsStore.ts';

export interface VaultFolderEntry {
  relativePath: string;
  name: string;
  parentFolder: string;
  fileCount: number;
}

export interface VaultPreviewPrimitive {
  type: 'rect' | 'ellipse' | 'diamond' | 'frame' | 'sticky' | 'card' | 'line' | 'text';
  x: number;
  y: number;
  w: number;
  h: number;
  stroke?: string;
  bg?: string;
  pts?: [number, number][];
}

export interface VaultScenePreview {
  minX: number;
  minY: number;
  width: number;
  height: number;
  items: VaultPreviewPrimitive[];
}

export interface VaultFileEntry {
  relativePath: string;
  absPath: string;
  name: string;
  displayName: string;
  folder: string;
  extension: string;
  format: 'lumina' | 'excalidraw' | 'lumina3d';
  sizeBytes: number;
  updatedAt: number;
  elementCount?: number;
  frameCount?: number;
  preview?: VaultScenePreview;
  thumbnail?: string;
}

export interface VaultRecentEntry {
  absPath: string;
  relativePath: string | null;
  name: string;
  displayName: string;
  folderLabel: string;
  format: 'lumina' | 'excalidraw' | 'lumina3d';
  openedAt: number;
  inActiveVault: boolean;
}

export interface VaultTreePayload {
  vaultRoot: string;
  defaultVaultRoot: string;
  displayRoot: string;
  recentVaults: string[];
  recentFiles: VaultRecentEntry[];
  folders: VaultFolderEntry[];
  files: VaultFileEntry[];
  totalFiles: number;
  truncated: boolean;
}

export interface VaultFilesPagePayload {
  folder: string | null;
  query: string;
  offset: number;
  limit: number;
  total: number;
  hasMore: boolean;
  files: VaultFileEntry[];
}

export interface VaultPreviewItemPayload {
  elementCount?: number;
  frameCount?: number;
  preview?: VaultScenePreview;
}

export interface BrowseDirPayload {
  currentPath: string;
  parentPath: string | null;
  shortcuts: { label: string; path: string }[];
  directories: { name: string; path: string }[];
}

const MAX_FILE_BYTES = 25 * 1024 * 1024; // 25 MB
const MAX_WALK_DEPTH = 6;
const MAX_INLINE_TREE_FILES = 2000;
const EAGER_PREVIEW_FILE_LIMIT = 48;
const MAX_PREVIEW_CACHE_ENTRIES = 3000;
const MAX_PREVIEW_BATCH_SIZE = 60;
const INDEX_TTL_MS = 5 * 60 * 1000;

const ALLOWED_EXTENSIONS = ['.lumina3d.json', '.lumina.json', '.lumina-draw.json', '.excalidraw', '.json'] as const;

const IGNORED_DIRS = new Set([
  '.git',
  'node_modules',
  '.trash',
  '.Trash',
  '__pycache__',
  '.vscode',
  '.idea',
  '.lumina-history',
]);

const NATURAL_COLLATOR = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: 'base',
});

function compareNatural(a: string, b: string): number {
  return NATURAL_COLLATOR.compare(a, b);
}

function compareFileEntries(a: VaultFileEntry, b: VaultFileEntry): number {
  const folderCmp = compareNatural(a.folder, b.folder);
  if (folderCmp !== 0) return folderCmp;
  const nameCmp = compareNatural(a.displayName || a.name, b.displayName || b.name);
  if (nameCmp !== 0) return nameCmp;
  return compareNatural(a.relativePath, b.relativePath);
}

interface PreviewCacheEntry {
  mtimeMs: number;
  sizeBytes: number;
  format: 'lumina' | 'excalidraw' | 'lumina3d';
  elementCount?: number;
  frameCount?: number;
  preview?: VaultScenePreview;
  thumbnail?: string;
}

interface VaultIndex {
  vaultRoot: string;
  builtAt: number;
  folders: VaultFolderEntry[];
  folderByPath: Map<string, VaultFolderEntry>;
  filesByFolder: Map<string, VaultFileEntry[]>;
  fileByRelPath: Map<string, VaultFileEntry>;
  totalFiles: number;
}

// LRU preview cache keyed by absolute file path
const previewCache = new Map<string, PreviewCacheEntry>();
// Active in-memory vault index (invalidated on vault root switch or explicit refresh)
let activeIndex: VaultIndex | null = null;

function getPreviewFromCache(absPath: string, mtimeMs: number, sizeBytes: number): PreviewCacheEntry | null {
  const hit = previewCache.get(absPath);
  if (!hit) return null;
  if (hit.mtimeMs !== mtimeMs || hit.sizeBytes !== sizeBytes) {
    previewCache.delete(absPath);
    return null;
  }
  // Refresh LRU order
  previewCache.delete(absPath);
  previewCache.set(absPath, hit);
  return hit;
}

function setPreviewInCache(absPath: string, entry: PreviewCacheEntry) {
  if (previewCache.has(absPath)) {
    previewCache.delete(absPath);
  } else if (previewCache.size >= MAX_PREVIEW_CACHE_ENTRIES) {
    const oldestKey = previewCache.keys().next().value;
    if (oldestKey !== undefined) previewCache.delete(oldestKey);
  }
  previewCache.set(absPath, entry);
}

export function invalidateVaultIndex() {
  activeIndex = null;
}

let cachedSystemDocumentsDir: string | null = null;

/**
 * Resolves the user's real OS Documents directory.
 * On Windows with OneDrive Folder Backup enabled, `os.homedir()/Documents`
 * differs from the actual File Explorer Documents library (`OneDrive/Documents`).
 */
export function getSystemDocumentsDir(): string {
  if (cachedSystemDocumentsDir) return cachedSystemDocumentsDir;
  const home = os.homedir();
  const fallback = path.join(home, 'Documents');

  if (process.platform === 'win32') {
    try {
      const resolved = execFileSync(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-Command', "[Environment]::GetFolderPath('MyDocuments')"],
        { encoding: 'utf8', timeout: 3000, windowsHide: true }
      ).trim();
      if (resolved && path.isAbsolute(resolved)) {
        cachedSystemDocumentsDir = resolved;
        return resolved;
      }
    } catch {
      // Fallback below
    }
    const oneDriveBase = process.env.OneDrive || process.env.OneDriveConsumer || process.env.OneDriveCommercial;
    if (oneDriveBase) {
      const oneDriveDocs = path.join(oneDriveBase, 'Documents');
      if (fs.existsSync(oneDriveDocs)) {
        cachedSystemDocumentsDir = oneDriveDocs;
        return oneDriveDocs;
      }
    }
  }

  cachedSystemDocumentsDir = fallback;
  return fallback;
}

export function getDefaultVaultPath(): string {
  return path.join(getSystemDocumentsDir(), 'Lumina Chatbot');
}

function getLegacyDefaultVaultPaths(): string[] {
  const home = os.homedir();
  const nextLower = path.resolve(getDefaultVaultPath()).toLowerCase();
  const candidates = [
    path.join(home, 'Documents', 'Lumina Chatbot'),
    path.join(home, 'Documents', 'lumina-chatbot'),
  ];
  return candidates.filter((c) => path.resolve(c).toLowerCase() !== nextLower);
}

function isLegacyDefaultVaultPath(targetPath: string): boolean {
  const norm = path.resolve(targetPath).toLowerCase();
  return getLegacyDefaultVaultPaths().some((c) => path.resolve(c).toLowerCase() === norm);
}

/**
 * Moves old default vault folders (e.g. ~/Documents/lumina-chatbot or non-OneDrive
 * ~/Documents/Lumina Chatbot) into the real OS Documents/Lumina Chatbot folder so
 * existing canvases remain visible in File Explorer.
 */
function migrateLegacyDefaultVault(): void {
  const next = getDefaultVaultPath();
  if (fs.existsSync(next)) return;
  for (const legacy of getLegacyDefaultVaultPaths()) {
    try {
      if (fs.existsSync(legacy)) {
        ensureDir(path.dirname(next));
        fs.renameSync(legacy, next);
        return;
      }
    } catch {
      // Try next candidate or keep using fallback if locked/cross-device.
    }
  }
}

function expandUserPath(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed === '~') return os.homedir();
  if (trimmed.startsWith('~/') || trimmed.startsWith('~\\')) {
    return path.join(os.homedir(), trimmed.slice(2));
  }
  return trimmed;
}

function isBlockedSystemPath(absPath: string): boolean {
  if (!absPath || absPath.includes('\0')) return true;
  const resolved = path.resolve(absPath);
  const normalized = resolved.toLowerCase();

  if (process.platform === 'win32') {
    const blockedWin = [
      'c:\\windows',
      'c:\\program files',
      'c:\\program files (x86)',
      'c:\\programdata',
      'c:\\system volume information',
    ];
    return blockedWin.some((b) => normalized === b || normalized.startsWith(`${b}\\`));
  }

  const blockedPosix = ['/etc', '/proc', '/sys', '/dev', '/bin', '/sbin', '/usr', '/boot', '/lib', '/lib64', '/var/run'];
  if (resolved === '/') return true;
  return blockedPosix.some((b) => normalized === b || normalized.startsWith(`${b}/`));
}

export function sanitizeEntryName(raw: string): string {
  const clean = raw
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '')
    .replace(/\.+$/, '')
    .slice(0, 120);
  return clean;
}

function toPosixRelative(rel: string): string {
  return rel.split(path.sep).join('/').replace(/^\/+/, '').replace(/\/+$/, '');
}

function getDrawingExtension(fileName: string): string | null {
  const lower = fileName.toLowerCase();
  for (const ext of ALLOWED_EXTENSIONS) {
    if (lower.endsWith(ext)) return ext;
  }
  return null;
}

function stripDrawingExtension(fileName: string): string {
  const ext = getDrawingExtension(fileName);
  if (!ext) return fileName;
  return fileName.slice(0, fileName.length - ext.length) || fileName;
}

function detectFormat(
  fileName: string,
  parsed?: Record<string, unknown> | null
): 'lumina' | 'excalidraw' | 'lumina3d' {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.lumina3d.json')) return 'lumina3d';
  if (parsed && parsed.format === 'lumina-3d-canvas') return 'lumina3d';
  if (lower.endsWith('.excalidraw')) return 'excalidraw';
  if (parsed && parsed.type === 'excalidraw') return 'excalidraw';
  return 'lumina';
}

function formatDisplayPath(absPath: string): string {
  const home = os.homedir();
  const resolved = path.resolve(absPath);
  if (resolved === home) return '~';
  if (resolved.startsWith(home + path.sep)) {
    return `~/${toPosixRelative(path.relative(home, resolved))}`;
  }
  return resolved;
}

function ensureDir(dirPath: string) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

export const LUMINA_CHAT_FOLDER = 'lumina-chat';
export const LUMINA_PPT_FOLDER = 'lumina-ppt';
export const LUMINA_3D_FOLDER = 'lumina-3d';
export const LUMINA_VAULT_INTERNAL_FOLDER = LUMINA_CHAT_FOLDER;

const LEGACY_VAULT_FOLDER_MAP: Array<{ legacy: string; canonical: string }> = [
  { legacy: '.luminachatbot', canonical: LUMINA_CHAT_FOLDER },
  { legacy: 'Presentations', canonical: LUMINA_PPT_FOLDER },
  { legacy: '3D Studio', canonical: LUMINA_3D_FOLDER },
];

function migrateFolderContents(fromDir: string, toDir: string): void {
  if (!fs.existsSync(fromDir) || !fs.statSync(fromDir).isDirectory()) return;
  if (!fs.existsSync(toDir)) {
    try {
      fs.renameSync(fromDir, toDir);
      return;
    } catch {
      // Fall back to recursive merge below if target exists or rename is blocked
    }
  }
  ensureDir(toDir);
  for (const entry of fs.readdirSync(fromDir, { withFileTypes: true })) {
    const src = path.join(fromDir, entry.name);
    const dst = path.join(toDir, entry.name);
    if (entry.isDirectory()) {
      migrateFolderContents(src, dst);
    } else if (!fs.existsSync(dst)) {
      try {
        fs.renameSync(src, dst);
      } catch {
        // Ignore locked file
      }
    }
  }
  try {
    if (fs.readdirSync(fromDir).length === 0) {
      fs.rmdirSync(fromDir);
    }
  } catch {
    // Non-fatal cleanup
  }
}

export function enforceCanonicalVaultFolders(vaultRoot: string): void {
  for (const { legacy, canonical } of LEGACY_VAULT_FOLDER_MAP) {
    migrateFolderContents(path.join(vaultRoot, legacy), path.join(vaultRoot, canonical));
    ensureDir(path.join(vaultRoot, canonical));
  }
}

export function getActiveVaultRoot(): string {
  migrateLegacyDefaultVault();
  const settings = getAppSettings();
  const rawCandidate = settings.vaultPath ? path.resolve(expandUserPath(settings.vaultPath)) : getDefaultVaultPath();
  const candidate = isLegacyDefaultVaultPath(rawCandidate) ? getDefaultVaultPath() : rawCandidate;
  const target = isBlockedSystemPath(candidate) ? getDefaultVaultPath() : candidate;
  try {
    ensureDir(target);
    if (fs.statSync(target).isDirectory()) {
      enforceCanonicalVaultFolders(target);
      return target;
    }
  } catch {
    // Fall back to default Documents vault if custom path became unavailable
  }
  const fallback = getDefaultVaultPath();
  ensureDir(fallback);
  enforceCanonicalVaultFolders(fallback);
  return fallback;
}

/**
 * Returns the dedicated `.luminachatbot` folder inside the active vault root
 * for storing `.lumina.json` (2D canvases) and `.lumina3d.json` (3D scenes).
 */
export function getLuminaInternalVaultDir(): string {
  const dir = path.join(getActiveVaultRoot(), LUMINA_VAULT_INTERNAL_FOLDER);
  ensureDir(dir);
  return dir;
}

function resolveInsideVault(vaultRoot: string, relativePath: string): string {
  if (relativePath.includes('\0')) {
    throw new Error('Invalid path.');
  }
  const normalizedRel = relativePath.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!normalizedRel) return vaultRoot;
  const resolved = path.resolve(vaultRoot, normalizedRel);
  const rootWithSep = vaultRoot.endsWith(path.sep) ? vaultRoot : vaultRoot + path.sep;
  if (resolved !== vaultRoot && !resolved.startsWith(rootWithSep)) {
    throw new Error('Path escapes the active vault directory.');
  }
  return resolved;
}

function atomicWriteFile(filePath: string, content: string) {
  const dir = path.dirname(filePath);
  ensureDir(dir);
  const tmpPath = path.join(dir, `.lumina.${process.pid}.${Date.now()}.tmp`);
  try {
    fs.writeFileSync(tmpPath, content, 'utf8');
    fs.renameSync(tmpPath, filePath);
  } catch {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // Ignore cleanup error
    }
    fs.writeFileSync(filePath, content, 'utf8');
  }
}

function moveFileCrossDevice(src: string, dest: string) {
  ensureDir(path.dirname(dest));
  try {
    fs.renameSync(src, dest);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === 'EXDEV') {
      fs.copyFileSync(src, dest);
      fs.unlinkSync(src);
    } else {
      throw err;
    }
  }
}

function extractScenePreview(rawElements: unknown[]): {
  frameCount: number;
  preview?: VaultScenePreview;
} {
  let frameCount = 0;
  const items: VaultPreviewPrimitive[] = [];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  const includeBounds = (x: number, y: number, w: number, h: number) => {
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(w) || !Number.isFinite(h)) return;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x + w > maxX) maxX = x + w;
    if (y + h > maxY) maxY = y + h;
  };

  for (const raw of rawElements) {
    if (!raw || typeof raw !== 'object') continue;
    const el = raw as Record<string, unknown>;
    if (el.isDeleted === true || el.isHidden === true) continue;
    const rawType = typeof el.type === 'string' ? el.type : '';
    if (rawType === 'frame') frameCount += 1;

    const x = Number(el.x);
    const y = Number(el.y);
    const w = Math.abs(Number(el.width) || 0);
    const h = Math.abs(Number(el.height) || 0);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;

    const stroke = typeof el.strokeColor === 'string' ? el.strokeColor : undefined;
    const bg = typeof el.backgroundColor === 'string' ? el.backgroundColor : undefined;

    if (rawType === 'arrow' || rawType === 'line' || rawType === 'freedraw') {
      const rawPts = Array.isArray(el.points) ? el.points : [];
      const pts: [number, number][] = [];
      const step = rawPts.length > 14 ? Math.ceil(rawPts.length / 14) : 1;
      for (let i = 0; i < rawPts.length; i += step) {
        const pt = rawPts[i];
        let px: number | null = null;
        let py: number | null = null;
        if (Array.isArray(pt) && pt.length >= 2) {
          px = x + Number(pt[0]);
          py = y + Number(pt[1]);
        } else if (pt && typeof pt === 'object') {
          const obj = pt as { x?: unknown; y?: unknown };
          px = x + Number(obj.x);
          py = y + Number(obj.y);
        }
        if (px !== null && py !== null && Number.isFinite(px) && Number.isFinite(py)) {
          pts.push([Math.round(px), Math.round(py)]);
          includeBounds(px, py, 2, 2);
        }
      }
      if (pts.length >= 2 && items.length < 72) {
        items.push({
          type: 'line',
          x: Math.round(x),
          y: Math.round(y),
          w: Math.round(w),
          h: Math.round(h),
          stroke,
          pts,
        });
      }
      continue;
    }

    const effW = Math.max(8, w || (rawType === 'text' ? 84 : 64));
    const effH = Math.max(8, h || (rawType === 'text' ? 20 : 40));
    includeBounds(x, y, effW, effH);

    if (items.length >= 72) continue;
    let mappedType: VaultPreviewPrimitive['type'] = 'rect';
    if (rawType === 'ellipse') mappedType = 'ellipse';
    else if (rawType === 'diamond') mappedType = 'diamond';
    else if (rawType === 'frame') mappedType = 'frame';
    else if (rawType === 'sticky') mappedType = 'sticky';
    else if (rawType === 'card') mappedType = 'card';
    else if (rawType === 'text') mappedType = 'text';

    items.push({
      type: mappedType,
      x: Math.round(x),
      y: Math.round(y),
      w: Math.round(effW),
      h: Math.round(effH),
      stroke,
      bg,
    });
  }

  if (items.length === 0 || !Number.isFinite(minX) || !Number.isFinite(minY)) {
    return { frameCount };
  }

  return {
    frameCount,
    preview: {
      minX: Math.round(minX),
      minY: Math.round(minY),
      width: Math.max(40, Math.round(maxX - minX)),
      height: Math.max(40, Math.round(maxY - minY)),
      items,
    },
  };
}

function extractMetaFromParsed(
  fileName: string,
  parsed: Record<string, unknown>
): {
  format: 'lumina' | 'excalidraw' | 'lumina3d';
  elementCount?: number;
  frameCount?: number;
  preview?: VaultScenePreview;
  thumbnail?: string;
} {
  const format = detectFormat(fileName, parsed);
  if (format === 'lumina3d') {
    const sceneObj =
      parsed?.scene && typeof parsed.scene === 'object'
        ? (parsed.scene as Record<string, unknown>)
        : parsed;
    const objects = Array.isArray(sceneObj?.objects) ? sceneObj.objects : null;
    const rawThumb =
      typeof sceneObj?.thumbnail === 'string'
        ? sceneObj.thumbnail
        : typeof parsed?.thumbnail === 'string'
          ? parsed.thumbnail
          : undefined;
    const thumbnail =
      rawThumb && rawThumb.startsWith('data:image/') && rawThumb.length <= 120_000
        ? rawThumb
        : undefined;
    return {
      format,
      elementCount: objects ? objects.length : undefined,
      thumbnail,
    };
  }
  const elements = Array.isArray(parsed?.elements)
    ? parsed.elements.filter(
        (item) => !(item && typeof item === 'object' && (item as Record<string, unknown>).isDeleted === true)
      )
    : null;
  const summary = elements ? extractScenePreview(elements) : null;
  return {
    format,
    elementCount: elements ? elements.length : undefined,
    frameCount: summary?.frameCount,
    preview: summary?.preview,
  };
}

function hydrateFileMeta(entry: VaultFileEntry, includePreview: boolean): VaultFileEntry {
  let stat: fs.Stats;
  try {
    stat = fs.statSync(entry.absPath);
  } catch {
    return entry;
  }

  entry.sizeBytes = stat.size;
  entry.updatedAt = stat.mtimeMs;

  if (!includePreview) {
    // Still opportunistically attach already-cached preview metadata at zero disk cost
    const cached = getPreviewFromCache(entry.absPath, stat.mtimeMs, stat.size);
    if (cached) {
      entry.format = cached.format;
      entry.elementCount = cached.elementCount;
      entry.frameCount = cached.frameCount;
      entry.preview = cached.preview;
      entry.thumbnail = cached.thumbnail;
    }
    return entry;
  }

  const cached = getPreviewFromCache(entry.absPath, stat.mtimeMs, stat.size);
  if (cached) {
    entry.format = cached.format;
    entry.elementCount = cached.elementCount;
    entry.frameCount = cached.frameCount;
    entry.preview = cached.preview;
    entry.thumbnail = cached.thumbnail;
    return entry;
  }

  if (stat.size > 4 * 1024 * 1024) {
    return entry;
  }

  try {
    const raw = fs.readFileSync(entry.absPath, 'utf8');
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const meta = extractMetaFromParsed(entry.name, parsed);
    setPreviewInCache(entry.absPath, {
      mtimeMs: stat.mtimeMs,
      sizeBytes: stat.size,
      format: meta.format,
      elementCount: meta.elementCount,
      frameCount: meta.frameCount,
      preview: meta.preview,
      thumbnail: meta.thumbnail,
    });
    entry.format = meta.format;
    entry.elementCount = meta.elementCount;
    entry.frameCount = meta.frameCount;
    entry.preview = meta.preview;
    entry.thumbnail = meta.thumbnail;
  } catch {
    // Keep lightweight file metadata if file cannot be parsed
  }
  return entry;
}

function buildVaultIndex(vaultRoot: string): VaultIndex {
  const folders: VaultFolderEntry[] = [];
  const folderByPath = new Map<string, VaultFolderEntry>();
  const filesByFolder = new Map<string, VaultFileEntry[]>();
  const fileByRelPath = new Map<string, VaultFileEntry>();
  const folderCounts = new Map<string, number>();
  let totalFiles = 0;

  filesByFolder.set('', []);

  // Directory-only Dirent walk: ZERO per-file statSync/readFileSync so 100k-1M files scan rapidly.
  const walk = (dir: string, folderRel: string, depth: number) => {
    if (depth > MAX_WALK_DEPTH) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }

    let folderList = filesByFolder.get(folderRel);
    if (!folderList) {
      folderList = [];
      filesByFolder.set(folderRel, folderList);
    }

    for (let i = 0; i < entries.length; i += 1) {
      const entry = entries[i];
      const name = entry.name;
      if (name.charCodeAt(0) === 46 /* '.' */) continue;

      if (entry.isDirectory()) {
        if (IGNORED_DIRS.has(name)) continue;
        const relPosix = folderRel ? `${folderRel}/${name}` : name;
        const folderObj: VaultFolderEntry = {
          relativePath: relPosix,
          name,
          parentFolder: folderRel,
          fileCount: 0,
        };
        folders.push(folderObj);
        folderByPath.set(relPosix, folderObj);
        filesByFolder.set(relPosix, []);
        walk(path.join(dir, name), relPosix, depth + 1);
      } else if (entry.isFile()) {
        const ext = getDrawingExtension(name);
        if (!ext) continue;
        const relPosix = folderRel ? `${folderRel}/${name}` : name;
        const fullPath = path.join(dir, name);
        const fileObj: VaultFileEntry = {
          relativePath: relPosix,
          absPath: fullPath,
          name,
          displayName: stripDrawingExtension(name),
          folder: folderRel,
          extension: ext,
          format: detectFormat(name),
          sizeBytes: 0,
          updatedAt: 0,
        };
        folderList.push(fileObj);
        fileByRelPath.set(relPosix, fileObj);
        totalFiles += 1;

        if (folderRel) {
          const parts = folderRel.split('/');
          let acc = '';
          for (let p = 0; p < parts.length; p += 1) {
            acc = acc ? `${acc}/${parts[p]}` : parts[p];
            folderCounts.set(acc, (folderCounts.get(acc) ?? 0) + 1);
          }
        }
      }
    }
  };

  walk(vaultRoot, '', 0);

  for (const folder of folders) {
    folder.fileCount = folderCounts.get(folder.relativePath) ?? 0;
  }

  // Stable natural alphanumeric sort — NEVER jumps when opening or saving drawings!
  folders.sort((a, b) => compareNatural(a.relativePath, b.relativePath));
  for (const list of filesByFolder.values()) {
    if (list.length > 1) {
      list.sort(compareFileEntries);
    }
  }

  return {
    vaultRoot,
    builtAt: Date.now(),
    folders,
    folderByPath,
    filesByFolder,
    fileByRelPath,
    totalFiles,
  };
}

function getOrBuildIndex(vaultRoot: string, forceRebuild = false): VaultIndex {
  if (
    !forceRebuild &&
    activeIndex &&
    activeIndex.vaultRoot === vaultRoot &&
    Date.now() - activeIndex.builtAt < INDEX_TTL_MS
  ) {
    return activeIndex;
  }
  activeIndex = buildVaultIndex(vaultRoot);
  return activeIndex;
}

function insertSortedFile(list: VaultFileEntry[], item: VaultFileEntry) {
  let lo = 0;
  let hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (compareFileEntries(list[mid], item) < 0) lo = mid + 1;
    else hi = mid;
  }
  list.splice(lo, 0, item);
}

function adjustAncestorFolderCounts(index: VaultIndex, folderRel: string, delta: number) {
  if (!folderRel || delta === 0) return;
  const parts = folderRel.split('/');
  let acc = '';
  for (let i = 0; i < parts.length; i += 1) {
    acc = acc ? `${acc}/${parts[i]}` : parts[i];
    const folder = index.folderByPath.get(acc);
    if (folder) {
      folder.fileCount = Math.max(0, folder.fileCount + delta);
    }
  }
}

function ensureFolderInIndex(index: VaultIndex, folderRel: string) {
  if (!folderRel) return;
  const parts = folderRel.split('/');
  let acc = '';
  let parent = '';
  let inserted = false;
  for (let i = 0; i < parts.length; i += 1) {
    acc = acc ? `${acc}/${parts[i]}` : parts[i];
    if (!index.folderByPath.has(acc)) {
      const entry: VaultFolderEntry = {
        relativePath: acc,
        name: parts[i],
        parentFolder: parent,
        fileCount: 0,
      };
      index.folders.push(entry);
      index.folderByPath.set(acc, entry);
      if (!index.filesByFolder.has(acc)) {
        index.filesByFolder.set(acc, []);
      }
      inserted = true;
    }
    parent = acc;
  }
  if (inserted) {
    index.folders.sort((a, b) => compareNatural(a.relativePath, b.relativePath));
  }
}

function upsertFileInIndex(index: VaultIndex, file: VaultFileEntry): boolean {
  const existing = index.fileByRelPath.get(file.relativePath);
  if (existing) {
    Object.assign(existing, file);
    return false;
  }

  ensureFolderInIndex(index, file.folder);
  let folderList = index.filesByFolder.get(file.folder);
  if (!folderList) {
    folderList = [];
    index.filesByFolder.set(file.folder, folderList);
  }
  insertSortedFile(folderList, file);
  index.fileByRelPath.set(file.relativePath, file);
  index.totalFiles += 1;
  adjustAncestorFolderCounts(index, file.folder, 1);
  return true;
}

function removeFileFromIndex(index: VaultIndex, relativePath: string): boolean {
  const existing = index.fileByRelPath.get(relativePath);
  if (!existing) return false;
  index.fileByRelPath.delete(relativePath);
  const list = index.filesByFolder.get(existing.folder);
  if (list) {
    const idx = list.findIndex((f) => f.relativePath === relativePath);
    if (idx >= 0) list.splice(idx, 1);
  }
  index.totalFiles = Math.max(0, index.totalFiles - 1);
  adjustAncestorFolderCounts(index, existing.folder, -1);
  previewCache.delete(existing.absPath);
  return true;
}

function recordRecentDrawing(absPath: string, format: 'lumina' | 'excalidraw' | 'lumina3d') {
  const settings = getAppSettings();
  const normalizedAbs = path.resolve(absPath);
  const name = path.basename(normalizedAbs);
  const existing = (settings.recentDrawings ?? []).filter(
    (r) => path.resolve(r.absPath) !== normalizedAbs
  );
  const next: RecentDrawingRecord[] = [
    { absPath: normalizedAbs, name, format, openedAt: Date.now() },
    ...existing,
  ].slice(0, 18);
  updateAppSettings({ recentDrawings: next });
}

function recordRecentVault(vaultPath: string) {
  const settings = getAppSettings();
  const normalized = path.resolve(vaultPath);
  const existing = (settings.recentVaults ?? []).filter((p) => path.resolve(p) !== normalized);
  updateAppSettings({
    vaultPath: normalized,
    recentVaults: [normalized, ...existing].slice(0, 8),
  });
}

function replaceRecentDrawingPath(oldAbs: string, newAbs: string | null) {
  const settings = getAppSettings();
  const normOld = path.resolve(oldAbs);
  const list = settings.recentDrawings ?? [];
  const next: RecentDrawingRecord[] = [];
  for (const item of list) {
    const itemAbs = path.resolve(item.absPath);
    if (itemAbs === normOld) {
      if (newAbs) {
        const normNew = path.resolve(newAbs);
        next.push({
          ...item,
          absPath: normNew,
          name: path.basename(normNew),
          openedAt: Date.now(),
        });
      }
      continue;
    }
    if (itemAbs.startsWith(normOld + path.sep)) {
      if (newAbs) {
        const suffix = itemAbs.slice(normOld.length);
        const normNew = path.resolve(newAbs + suffix);
        next.push({ ...item, absPath: normNew, name: path.basename(normNew) });
      }
      continue;
    }
    next.push(item);
  }
  updateAppSettings({ recentDrawings: next.slice(0, 18) });
}

function buildRecentPayload(vaultRoot: string): {
  defaultVaultRoot: string;
  recentFiles: VaultRecentEntry[];
  recentVaults: string[];
} {
  const defaultVaultRoot = getDefaultVaultPath();
  const settings = getAppSettings();
  const rootWithSep = vaultRoot.endsWith(path.sep) ? vaultRoot : vaultRoot + path.sep;
  const recentFiles: VaultRecentEntry[] = [];
  for (const rec of settings.recentDrawings ?? []) {
    const abs = path.resolve(rec.absPath);
    if (!fs.existsSync(abs)) continue;
    const inActiveVault = abs.startsWith(rootWithSep);
    const relativePath = inActiveVault ? toPosixRelative(path.relative(vaultRoot, abs)) : null;
    const parentDir = path.dirname(abs);
    const folderLabel = inActiveVault
      ? toPosixRelative(path.relative(vaultRoot, parentDir)) || path.basename(vaultRoot)
      : formatDisplayPath(parentDir);
    recentFiles.push({
      absPath: abs,
      relativePath,
      name: path.basename(abs),
      displayName: stripDrawingExtension(path.basename(abs)),
      folderLabel,
      format: rec.format,
      openedAt: rec.openedAt,
      inActiveVault,
    });
  }

  const recentVaultSet = new Set<string>([vaultRoot, defaultVaultRoot]);
  for (const rv of settings.recentVaults ?? []) {
    const norm = path.resolve(expandUserPath(rv));
    if (!isBlockedSystemPath(norm) && fs.existsSync(norm)) {
      recentVaultSet.add(norm);
    }
  }

  return {
    defaultVaultRoot,
    recentFiles,
    recentVaults: Array.from(recentVaultSet),
  };
}

export function getVaultTree(forceRebuild = false): VaultTreePayload {
  const vaultRoot = getActiveVaultRoot();
  const index = getOrBuildIndex(vaultRoot, forceRebuild);
  const { defaultVaultRoot, recentFiles, recentVaults } = buildRecentPayload(vaultRoot);

  // Collect up to MAX_INLINE_TREE_FILES across folders in stable natural order.
  // For vaults with millions of drawings, folders still carry exact fileCount,
  // while files are streamed in pages via /api/vault/files.
  const files: VaultFileEntry[] = [];
  const truncated = index.totalFiles > MAX_INLINE_TREE_FILES;
  const shouldEagerPreview = index.totalFiles <= EAGER_PREVIEW_FILE_LIMIT;

  const pushSlice = (list: VaultFileEntry[] | undefined) => {
    if (!list || files.length >= MAX_INLINE_TREE_FILES) return;
    const remaining = MAX_INLINE_TREE_FILES - files.length;
    const take = Math.min(list.length, remaining);
    for (let i = 0; i < take; i += 1) {
      const entry = list[i];
      if (shouldEagerPreview) {
        hydrateFileMeta(entry, true);
      } else if (entry.updatedAt === 0 && files.length < 300) {
        // Hydrate lightweight stat/cached preview for top rows only
        hydrateFileMeta(entry, false);
      }
      files.push(entry);
    }
  };

  for (const folder of index.folders) {
    pushSlice(index.filesByFolder.get(folder.relativePath));
    if (files.length >= MAX_INLINE_TREE_FILES) break;
  }
  pushSlice(index.filesByFolder.get(''));

  return {
    vaultRoot,
    defaultVaultRoot,
    displayRoot: formatDisplayPath(vaultRoot),
    recentVaults,
    recentFiles,
    folders: index.folders,
    files,
    totalFiles: index.totalFiles,
    truncated,
  };
}

export function queryVaultFilesPage(params: {
  folder?: string | null;
  query?: string;
  offset?: number;
  limit?: number;
  withPreviews?: boolean;
}): VaultFilesPagePayload {
  const vaultRoot = getActiveVaultRoot();
  const index = getOrBuildIndex(vaultRoot, false);
  const folderParam = params.folder === undefined ? null : params.folder;
  const needle = (params.query ?? '').trim().toLowerCase();
  const offset = Math.max(0, Math.floor(Number(params.offset) || 0));
  const limit = Math.max(1, Math.min(500, Math.floor(Number(params.limit) || 100)));
  const withPreviews = params.withPreviews === true;

  const page: VaultFileEntry[] = [];
  let total = 0;

  if (folderParam !== null) {
    const folderList = index.filesByFolder.get(folderParam) ?? [];
    if (!needle) {
      total = folderList.length;
      const end = Math.min(folderList.length, offset + limit);
      for (let i = offset; i < end; i += 1) {
        page.push(hydrateFileMeta(folderList[i], withPreviews && page.length < MAX_PREVIEW_BATCH_SIZE));
      }
    } else {
      for (let i = 0; i < folderList.length; i += 1) {
        const f = folderList[i];
        if (
          f.displayName.toLowerCase().includes(needle) ||
          f.relativePath.toLowerCase().includes(needle) ||
          f.format.includes(needle)
        ) {
          if (total >= offset && page.length < limit) {
            page.push(hydrateFileMeta(f, withPreviews && page.length < MAX_PREVIEW_BATCH_SIZE));
          }
          total += 1;
        }
      }
    }
  } else {
    // Query across all folders in deterministic natural order
    const orderedLists: VaultFileEntry[][] = [];
    for (const folder of index.folders) {
      const list = index.filesByFolder.get(folder.relativePath);
      if (list && list.length > 0) orderedLists.push(list);
    }
    const rootList = index.filesByFolder.get('');
    if (rootList && rootList.length > 0) orderedLists.push(rootList);

    if (!needle) {
      total = index.totalFiles;
      let cursor = 0;
      for (let l = 0; l < orderedLists.length; l += 1) {
        const list = orderedLists[l];
        const nextCursor = cursor + list.length;
        if (nextCursor <= offset) {
          cursor = nextCursor;
          continue;
        }
        const startInList = Math.max(0, offset - cursor);
        for (let i = startInList; i < list.length && page.length < limit; i += 1) {
          page.push(hydrateFileMeta(list[i], withPreviews && page.length < MAX_PREVIEW_BATCH_SIZE));
        }
        cursor = nextCursor;
        if (page.length >= limit) break;
      }
    } else {
      for (let l = 0; l < orderedLists.length; l += 1) {
        const list = orderedLists[l];
        for (let i = 0; i < list.length; i += 1) {
          const f = list[i];
          if (
            f.displayName.toLowerCase().includes(needle) ||
            f.relativePath.toLowerCase().includes(needle) ||
            f.format.includes(needle)
          ) {
            if (total >= offset && page.length < limit) {
              page.push(hydrateFileMeta(f, withPreviews && page.length < MAX_PREVIEW_BATCH_SIZE));
            }
            total += 1;
          }
        }
      }
    }
  }

  return {
    folder: folderParam,
    query: params.query ?? '',
    offset,
    limit,
    total,
    hasMore: offset + page.length < total,
    files: page,
  };
}

export function hydrateVaultPreviewsBatch(relativePaths: string[]): Record<string, VaultPreviewItemPayload> {
  const vaultRoot = getActiveVaultRoot();
  const index = getOrBuildIndex(vaultRoot, false);
  const result: Record<string, VaultPreviewItemPayload> = {};
  const capped = relativePaths.slice(0, MAX_PREVIEW_BATCH_SIZE);

  for (const rel of capped) {
    if (typeof rel !== 'string' || !rel) continue;
    const entry = index.fileByRelPath.get(rel);
    if (!entry) continue;
    const hydrated = hydrateFileMeta(entry, true);
    result[rel] = {
      elementCount: hydrated.elementCount,
      frameCount: hydrated.frameCount,
      preview: hydrated.preview,
    };
  }
  return result;
}

export function setActiveVaultRoot(rawPath: string, createIfMissing = true): VaultTreePayload {
  const expanded = expandUserPath(rawPath);
  if (!expanded) {
    throw new Error('Vault directory path is required.');
  }
  const resolved = path.resolve(expanded);
  if (isBlockedSystemPath(resolved)) {
    throw new Error('Cannot use a restricted system directory as a drawing vault.');
  }

  if (fs.existsSync(resolved)) {
    if (!fs.statSync(resolved).isDirectory()) {
      throw new Error('Selected path exists but is not a directory.');
    }
  } else if (createIfMissing) {
    fs.mkdirSync(resolved, { recursive: true });
  } else {
    throw new Error('Directory does not exist.');
  }

  recordRecentVault(resolved);
  invalidateVaultIndex();
  return getVaultTree(true);
}

export function readVaultFile(params: { relativePath?: string; absPath?: string }): {
  file: VaultFileEntry;
  content: string;
} {
  const vaultRoot = getActiveVaultRoot();
  let targetPath: string;

  if (params.relativePath) {
    targetPath = resolveInsideVault(vaultRoot, params.relativePath);
  } else if (params.absPath) {
    const expanded = expandUserPath(params.absPath);
    targetPath = path.resolve(expanded);
    if (isBlockedSystemPath(targetPath)) {
      throw new Error('Access to system paths is not allowed.');
    }
  } else {
    throw new Error('File path is required.');
  }

  const fileName = path.basename(targetPath);
  const ext = getDrawingExtension(fileName);
  if (!ext) {
    throw new Error('Unsupported file type. Only .lumina.json, .excalidraw, and .json drawings are supported.');
  }
  if (!fs.existsSync(targetPath)) {
    throw new Error('Drawing file was not found.');
  }
  const stat = fs.statSync(targetPath);
  if (!stat.isFile()) {
    throw new Error('Target path is not a file.');
  }
  if (stat.size > MAX_FILE_BYTES) {
    throw new Error('Drawing file exceeds the 25 MB size limit.');
  }

  const content = fs.readFileSync(targetPath, 'utf8');
  let parsed: Record<string, unknown> | null = null;
  try {
    parsed = JSON.parse(content) as Record<string, unknown>;
  } catch {
    throw new Error('Drawing file is not valid JSON.');
  }

  const meta = extractMetaFromParsed(fileName, parsed);
  setPreviewInCache(targetPath, {
    mtimeMs: stat.mtimeMs,
    sizeBytes: stat.size,
    format: meta.format,
    elementCount: meta.elementCount,
    frameCount: meta.frameCount,
    preview: meta.preview,
    thumbnail: meta.thumbnail,
  });
  recordRecentDrawing(targetPath, meta.format);

  const rootWithSep = vaultRoot.endsWith(path.sep) ? vaultRoot : vaultRoot + path.sep;
  const inVault = targetPath.startsWith(rootWithSep);
  const relativePath = inVault ? toPosixRelative(path.relative(vaultRoot, targetPath)) : fileName;
  const folder = inVault ? toPosixRelative(path.relative(vaultRoot, path.dirname(targetPath))) : '';

  const file: VaultFileEntry = {
    relativePath,
    absPath: targetPath,
    name: fileName,
    displayName: stripDrawingExtension(fileName),
    folder,
    extension: ext,
    format: meta.format,
    sizeBytes: stat.size,
    updatedAt: stat.mtimeMs,
    elementCount: meta.elementCount,
    frameCount: meta.frameCount,
    preview: meta.preview,
    thumbnail: meta.thumbnail,
  };

  if (inVault && activeIndex && activeIndex.vaultRoot === vaultRoot) {
    const indexed = activeIndex.fileByRelPath.get(relativePath);
    if (indexed) Object.assign(indexed, file);
  }

  return { file, content };
}

function buildUniqueFilePath(dir: string, baseName: string, ext: string): string {
  let candidate = path.join(dir, `${baseName}${ext}`);
  if (!fs.existsSync(candidate)) return candidate;
  for (let i = 2; i < 500; i += 1) {
    candidate = path.join(dir, `${baseName} (${i})${ext}`);
    if (!fs.existsSync(candidate)) return candidate;
  }
  return path.join(dir, `${baseName}-${Date.now()}${ext}`);
}

export function saveVaultFile(params: {
  relativePath?: string;
  absPath?: string;
  folder?: string;
  name?: string;
  content: string;
  overwrite?: boolean;
}): { file: VaultFileEntry; isNew: boolean; totalFiles: number; folders: VaultFolderEntry[] } {
  const vaultRoot = getActiveVaultRoot();
  if (typeof params.content !== 'string' || Buffer.byteLength(params.content, 'utf8') > MAX_FILE_BYTES) {
    throw new Error('Drawing content is invalid or exceeds 25 MB.');
  }
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(params.content) as Record<string, unknown>;
  } catch {
    throw new Error('Drawing content must be valid JSON.');
  }

  let targetPath: string;

  if (params.absPath) {
    const resolved = path.resolve(expandUserPath(params.absPath));
    if (isBlockedSystemPath(resolved)) {
      throw new Error('Cannot write to a restricted system directory.');
    }
    if (!getDrawingExtension(path.basename(resolved))) {
      throw new Error('File must end with .lumina3d.json, .lumina.json, .excalidraw, or .json.');
    }
    targetPath = resolved;
  } else if (params.relativePath) {
    targetPath = resolveInsideVault(vaultRoot, params.relativePath);
    if (!getDrawingExtension(path.basename(targetPath))) {
      const defaultExt = parsed.format === 'lumina-3d-canvas' ? '.lumina3d.json' : '.lumina.json';
      targetPath = `${targetPath}${defaultExt}`;
    }
  } else {
    const folderDir = params.folder ? resolveInsideVault(vaultRoot, params.folder) : vaultRoot;
    ensureDir(folderDir);
    const isLumina3D = parsed.format === 'lumina-3d-canvas';
    const rawName =
      sanitizeEntryName(params.name || (isLumina3D ? 'Untitled 3D Scene' : 'Untitled Diagram')) ||
      (isLumina3D ? 'Untitled 3D Scene' : 'Untitled Diagram');
    const existingExt = getDrawingExtension(rawName);
    const ext =
      existingExt ??
      (isLumina3D
        ? '.lumina3d.json'
        : parsed.type === 'excalidraw'
          ? '.excalidraw'
          : '.lumina.json');
    const baseName = existingExt ? stripDrawingExtension(rawName) : rawName;
    targetPath =
      params.overwrite === true
        ? path.join(folderDir, `${baseName}${ext}`)
        : buildUniqueFilePath(folderDir, baseName, ext);
  }

  atomicWriteFile(targetPath, params.content);

  const stat = fs.statSync(targetPath);
  const fileName = path.basename(targetPath);
  const meta = extractMetaFromParsed(fileName, parsed);
  setPreviewInCache(targetPath, {
    mtimeMs: stat.mtimeMs,
    sizeBytes: stat.size,
    format: meta.format,
    elementCount: meta.elementCount,
    frameCount: meta.frameCount,
    preview: meta.preview,
    thumbnail: meta.thumbnail,
  });
  recordRecentDrawing(targetPath, meta.format);

  const rootWithSep = vaultRoot.endsWith(path.sep) ? vaultRoot : vaultRoot + path.sep;
  const inVault = targetPath.startsWith(rootWithSep);

  const file: VaultFileEntry = {
    relativePath: inVault ? toPosixRelative(path.relative(vaultRoot, targetPath)) : fileName,
    absPath: targetPath,
    name: fileName,
    displayName: stripDrawingExtension(fileName),
    folder: inVault ? toPosixRelative(path.relative(vaultRoot, path.dirname(targetPath))) : '',
    extension: getDrawingExtension(fileName) ?? '.lumina.json',
    format: meta.format,
    sizeBytes: stat.size,
    updatedAt: stat.mtimeMs,
    elementCount: meta.elementCount,
    frameCount: meta.frameCount,
    preview: meta.preview,
    thumbnail: meta.thumbnail,
  };

  // O(1) incremental index update — NEVER rescans 1,000,000 files on save!
  const index = getOrBuildIndex(vaultRoot, false);
  const isNew = inVault ? upsertFileInIndex(index, file) : false;

  return {
    file,
    isNew,
    totalFiles: index.totalFiles,
    folders: index.folders,
  };
}

export function createVaultFolder(folderPath: string): { relativePath: string; tree: VaultTreePayload } {
  const vaultRoot = getActiveVaultRoot();
  const cleanSegments = folderPath
    .replace(/\\/g, '/')
    .split('/')
    .map((seg) => sanitizeEntryName(seg))
    .filter(Boolean);
  if (cleanSegments.length === 0) {
    throw new Error('Folder name is required.');
  }
  const rel = cleanSegments.join('/');
  const resolved = resolveInsideVault(vaultRoot, rel);
  ensureDir(resolved);

  const index = getOrBuildIndex(vaultRoot, false);
  ensureFolderInIndex(index, rel);
  return { relativePath: rel, tree: getVaultTree(false) };
}

export function renameVaultEntry(fromPath: string, rawNewName: string): {
  newRelativePath: string;
  newAbsPath: string;
  tree: VaultTreePayload;
} {
  const vaultRoot = getActiveVaultRoot();
  const sourceAbs = resolveInsideVault(vaultRoot, fromPath);
  if (sourceAbs === vaultRoot || !fs.existsSync(sourceAbs)) {
    throw new Error('Item not found in vault.');
  }

  const stat = fs.statSync(sourceAbs);
  const cleanName = sanitizeEntryName(rawNewName);
  if (!cleanName) {
    throw new Error('A valid new name is required.');
  }

  let finalName = cleanName;
  if (stat.isFile()) {
    const prevExt = getDrawingExtension(path.basename(sourceAbs)) ?? '.lumina.json';
    if (!getDrawingExtension(finalName)) {
      finalName = `${finalName}${prevExt}`;
    }
  }

  const destAbs = path.join(path.dirname(sourceAbs), finalName);
  const rootWithSep = vaultRoot.endsWith(path.sep) ? vaultRoot : vaultRoot + path.sep;
  if (!destAbs.startsWith(rootWithSep)) {
    throw new Error('Invalid rename destination.');
  }
  if (destAbs !== sourceAbs && fs.existsSync(destAbs)) {
    throw new Error(`"${finalName}" already exists in this folder.`);
  }

  const newRelativePath = toPosixRelative(path.relative(vaultRoot, destAbs));

  if (destAbs !== sourceAbs) {
    fs.renameSync(sourceAbs, destAbs);
    replaceRecentDrawingPath(sourceAbs, destAbs);

    const cached = previewCache.get(sourceAbs);
    if (cached) {
      previewCache.delete(sourceAbs);
      setPreviewInCache(destAbs, cached);
    }

    if (stat.isFile() && activeIndex && activeIndex.vaultRoot === vaultRoot) {
      const oldRel = toPosixRelative(path.relative(vaultRoot, sourceAbs));
      const oldEntry = activeIndex.fileByRelPath.get(oldRel);
      removeFileFromIndex(activeIndex, oldRel);
      const updatedFile: VaultFileEntry = {
        ...(oldEntry ?? {
          extension: getDrawingExtension(finalName) ?? '.lumina.json',
          format: detectFormat(finalName),
          sizeBytes: stat.size,
          updatedAt: stat.mtimeMs,
        }),
        relativePath: newRelativePath,
        absPath: destAbs,
        name: finalName,
        displayName: stripDrawingExtension(finalName),
        folder: toPosixRelative(path.relative(vaultRoot, path.dirname(destAbs))),
      };
      upsertFileInIndex(activeIndex, updatedFile);
    } else {
      invalidateVaultIndex();
    }
  }

  return {
    newRelativePath,
    newAbsPath: destAbs,
    tree: getVaultTree(false),
  };
}

function buildUniqueDirPath(dir: string, folderName: string): string {
  let candidate = path.join(dir, folderName);
  if (!fs.existsSync(candidate)) return candidate;
  for (let i = 2; i < 500; i += 1) {
    candidate = path.join(dir, `${folderName} (${i})`);
    if (!fs.existsSync(candidate)) return candidate;
  }
  return path.join(dir, `${folderName}-${Date.now()}`);
}

function moveDirCrossDevice(src: string, dest: string) {
  try {
    fs.renameSync(src, dest);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === 'EXDEV') {
      fs.cpSync(src, dest, { recursive: true });
      fs.rmSync(src, { recursive: true, force: true });
    } else {
      throw err;
    }
  }
}

export function moveVaultEntry(params: {
  fromPath?: string;
  fromAbsPath?: string;
  targetFolder?: string;
  destinationDir?: string;
  mode?: 'move' | 'copy';
}): {
  newRelativePath: string | null;
  newAbsPath: string;
  inActiveVault: boolean;
  isDirectory?: boolean;
  tree: VaultTreePayload;
} {
  const vaultRoot = getActiveVaultRoot();
  const mode = params.mode === 'copy' ? 'copy' : 'move';

  let sourceAbs: string;
  if (params.fromPath) {
    sourceAbs = resolveInsideVault(vaultRoot, params.fromPath);
  } else if (params.fromAbsPath) {
    sourceAbs = path.resolve(expandUserPath(params.fromAbsPath));
    if (isBlockedSystemPath(sourceAbs)) {
      throw new Error('Source path is not allowed.');
    }
  } else {
    throw new Error('Source path is required.');
  }

  if (!fs.existsSync(sourceAbs)) {
    throw new Error('Item not found.');
  }
  const sourceStat = fs.statSync(sourceAbs);

  let destDir: string;
  if (params.destinationDir && params.destinationDir.trim()) {
    destDir = path.resolve(expandUserPath(params.destinationDir));
    if (isBlockedSystemPath(destDir)) {
      throw new Error('Cannot move items into a restricted system directory.');
    }
    ensureDir(destDir);
  } else {
    destDir = params.targetFolder ? resolveInsideVault(vaultRoot, params.targetFolder) : vaultRoot;
    ensureDir(destDir);
  }

  const rootWithSep = vaultRoot.endsWith(path.sep) ? vaultRoot : vaultRoot + path.sep;

  // Support moving or copying folders (including nesting & re-parenting)
  if (sourceStat.isDirectory()) {
    if (path.resolve(sourceAbs) === path.resolve(vaultRoot)) {
      throw new Error('Cannot move the vault root directory.');
    }
    const normSrc = path.resolve(sourceAbs);
    const normDestDir = path.resolve(destDir);
    if (normDestDir === normSrc || normDestDir.startsWith(normSrc + path.sep)) {
      throw new Error('Cannot move a folder into itself or one of its subfolders.');
    }

    const folderName = path.basename(normSrc);
    let destAbs = path.join(normDestDir, folderName);
    if (path.resolve(destAbs) === normSrc) {
      if (mode === 'copy') {
        destAbs = buildUniqueDirPath(normDestDir, `${folderName} Copy`);
      } else {
        const inVault = destAbs.startsWith(rootWithSep);
        return {
          newRelativePath: inVault ? toPosixRelative(path.relative(vaultRoot, destAbs)) : null,
          newAbsPath: destAbs,
          inActiveVault: inVault,
          isDirectory: true,
          tree: getVaultTree(false),
        };
      }
    } else if (fs.existsSync(destAbs)) {
      destAbs = buildUniqueDirPath(normDestDir, folderName);
    }

    if (mode === 'copy') {
      fs.cpSync(normSrc, destAbs, { recursive: true });
    } else {
      moveDirCrossDevice(normSrc, destAbs);
      replaceRecentDrawingPath(normSrc, destAbs);
    }

    invalidateVaultIndex();
    const inActiveVault = destAbs.startsWith(rootWithSep);
    const newRelativePath = inActiveVault ? toPosixRelative(path.relative(vaultRoot, destAbs)) : null;

    return {
      newRelativePath,
      newAbsPath: destAbs,
      inActiveVault,
      isDirectory: true,
      tree: getVaultTree(false),
    };
  }

  if (!sourceStat.isFile()) {
    throw new Error('Drawing file not found.');
  }

  const fileName = path.basename(sourceAbs);
  const ext = getDrawingExtension(fileName);
  if (!ext) {
    throw new Error('Only drawing files and folders can be moved.');
  }

  const baseName = stripDrawingExtension(fileName);
  let destAbs = path.join(destDir, fileName);
  if (path.resolve(destAbs) === path.resolve(sourceAbs)) {
    if (mode === 'copy') {
      destAbs = buildUniqueFilePath(destDir, `${baseName} Copy`, ext);
    } else {
      const inVault = destAbs.startsWith(rootWithSep);
      return {
        newRelativePath: inVault ? toPosixRelative(path.relative(vaultRoot, destAbs)) : null,
        newAbsPath: destAbs,
        inActiveVault: inVault,
        isDirectory: false,
        tree: getVaultTree(false),
      };
    }
  } else if (fs.existsSync(destAbs)) {
    destAbs = buildUniqueFilePath(destDir, baseName, ext);
  }

  if (mode === 'copy') {
    fs.copyFileSync(sourceAbs, destAbs);
    recordRecentDrawing(destAbs, detectFormat(path.basename(destAbs)));
  } else {
    moveFileCrossDevice(sourceAbs, destAbs);
    replaceRecentDrawingPath(sourceAbs, destAbs);
  }

  const inActiveVault = destAbs.startsWith(rootWithSep);
  const newRelativePath = inActiveVault ? toPosixRelative(path.relative(vaultRoot, destAbs)) : null;

  const index = getOrBuildIndex(vaultRoot, false);
  const srcInVault = sourceAbs.startsWith(rootWithSep);
  const oldRel = srcInVault ? toPosixRelative(path.relative(vaultRoot, sourceAbs)) : null;
  const oldEntry = oldRel ? index.fileByRelPath.get(oldRel) : undefined;
  if (mode === 'move' && oldRel) {
    removeFileFromIndex(index, oldRel);
  }
  if (inActiveVault && newRelativePath) {
    const destStat = fs.statSync(destAbs);
    const destName = path.basename(destAbs);
    const newEntry: VaultFileEntry = {
      relativePath: newRelativePath,
      absPath: destAbs,
      name: destName,
      displayName: stripDrawingExtension(destName),
      folder: toPosixRelative(path.relative(vaultRoot, path.dirname(destAbs))),
      extension: getDrawingExtension(destName) ?? ext,
      format: oldEntry?.format ?? detectFormat(destName),
      sizeBytes: destStat.size,
      updatedAt: destStat.mtimeMs,
      elementCount: oldEntry?.elementCount,
      frameCount: oldEntry?.frameCount,
      preview: oldEntry?.preview,
    };
    upsertFileInIndex(index, newEntry);
  }

  return {
    newRelativePath,
    newAbsPath: destAbs,
    inActiveVault,
    isDirectory: false,
    tree: getVaultTree(false),
  };
}

export function deleteVaultEntry(relativePath: string): { deleted: boolean; tree: VaultTreePayload } {
  const vaultRoot = getActiveVaultRoot();
  const targetAbs = resolveInsideVault(vaultRoot, relativePath);
  if (targetAbs === vaultRoot) {
    throw new Error('Cannot delete the vault root directory.');
  }
  if (!fs.existsSync(targetAbs)) {
    throw new Error('Item not found.');
  }
  const stat = fs.statSync(targetAbs);
  if (stat.isDirectory()) {
    fs.rmSync(targetAbs, { recursive: true, force: true });
    invalidateVaultIndex();
  } else {
    fs.unlinkSync(targetAbs);
    if (activeIndex && activeIndex.vaultRoot === vaultRoot) {
      removeFileFromIndex(activeIndex, toPosixRelative(path.relative(vaultRoot, targetAbs)));
    }
  }
  replaceRecentDrawingPath(targetAbs, null);
  return { deleted: true, tree: getVaultTree(false) };
}

function pruneNestedRelativePaths(paths: string[]): string[] {
  const cleaned = Array.from(
    new Set(
      paths
        .map((p) => (typeof p === 'string' ? p.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '').trim() : ''))
        .filter(Boolean)
    )
  ).sort((a, b) => a.length - b.length);

  const kept: string[] = [];
  for (const candidate of cleaned) {
    if (kept.some((parent) => candidate === parent || candidate.startsWith(`${parent}/`))) {
      continue;
    }
    kept.push(candidate);
  }
  return kept;
}

export function bulkDeleteVaultEntries(relativePaths: string[]): {
  deletedCount: number;
  deletedPaths: string[];
  errors: string[];
  tree: VaultTreePayload;
} {
  const vaultRoot = getActiveVaultRoot();
  const pruned = pruneNestedRelativePaths(relativePaths);
  if (pruned.length === 0) {
    return { deletedCount: 0, deletedPaths: [], errors: [], tree: getVaultTree(false) };
  }

  const deletedAbs: string[] = [];
  const deletedPaths: string[] = [];
  const errors: string[] = [];
  let touchedDirectory = false;

  for (const rel of pruned) {
    try {
      const targetAbs = resolveInsideVault(vaultRoot, rel);
      if (targetAbs === vaultRoot) {
        errors.push('Cannot delete the vault root directory.');
        continue;
      }
      if (!fs.existsSync(targetAbs)) continue;
      const stat = fs.statSync(targetAbs);
      if (stat.isDirectory()) {
        fs.rmSync(targetAbs, { recursive: true, force: true });
        touchedDirectory = true;
      } else {
        fs.unlinkSync(targetAbs);
        if (activeIndex && activeIndex.vaultRoot === vaultRoot) {
          removeFileFromIndex(activeIndex, toPosixRelative(path.relative(vaultRoot, targetAbs)));
        }
      }
      deletedAbs.push(path.resolve(targetAbs));
      deletedPaths.push(rel);
    } catch (err) {
      errors.push(`${rel}: ${err instanceof Error ? err.message : 'Unable to delete'}`);
    }
  }

  if (touchedDirectory) {
    invalidateVaultIndex();
  }

  // Update recentDrawings in a single write
  if (deletedAbs.length > 0) {
    const settings = getAppSettings();
    const list = settings.recentDrawings ?? [];
    const next = list.filter((item) => {
      const itemAbs = path.resolve(item.absPath);
      return !deletedAbs.some(
        (removed) => itemAbs === removed || itemAbs.startsWith(removed + path.sep)
      );
    });
    if (next.length !== list.length) {
      updateAppSettings({ recentDrawings: next.slice(0, 18) });
    }
  }

  return {
    deletedCount: deletedPaths.length,
    deletedPaths,
    errors,
    tree: getVaultTree(false),
  };
}

export function bulkMoveVaultEntries(params: {
  paths: string[];
  targetFolder?: string;
  destinationDir?: string;
  mode?: 'move' | 'copy';
}): {
  movedCount: number;
  movedItems: Array<{ fromPath: string; newRelativePath: string | null; newAbsPath: string }>;
  errors: string[];
  tree: VaultTreePayload;
} {
  const vaultRoot = getActiveVaultRoot();
  const mode = params.mode === 'copy' ? 'copy' : 'move';
  const pruned = pruneNestedRelativePaths(params.paths);
  if (pruned.length === 0) {
    return { movedCount: 0, movedItems: [], errors: [], tree: getVaultTree(false) };
  }

  let destDir: string;
  if (params.destinationDir && params.destinationDir.trim()) {
    destDir = path.resolve(expandUserPath(params.destinationDir));
    if (isBlockedSystemPath(destDir)) {
      throw new Error('Cannot move items into a restricted system directory.');
    }
    ensureDir(destDir);
  } else {
    destDir = params.targetFolder ? resolveInsideVault(vaultRoot, params.targetFolder) : vaultRoot;
    ensureDir(destDir);
  }

  const rootWithSep = vaultRoot.endsWith(path.sep) ? vaultRoot : vaultRoot + path.sep;
  const index = getOrBuildIndex(vaultRoot, false);
  const movedItems: Array<{ fromPath: string; newRelativePath: string | null; newAbsPath: string }> = [];
  const errors: string[] = [];
  let touchedDirectory = false;

  for (const rel of pruned) {
    try {
      const sourceAbs = resolveInsideVault(vaultRoot, rel);
      if (sourceAbs === vaultRoot || !fs.existsSync(sourceAbs)) continue;
      const stat = fs.statSync(sourceAbs);

      if (stat.isDirectory()) {
        const normSrc = path.resolve(sourceAbs);
        const normDestDir = path.resolve(destDir);
        if (normDestDir === normSrc || normDestDir.startsWith(normSrc + path.sep)) {
          errors.push(`Cannot move "${rel}" into itself.`);
          continue;
        }
        const folderName = path.basename(normSrc);
        let destAbs = path.join(normDestDir, folderName);
        if (path.resolve(destAbs) === normSrc) {
          if (mode === 'copy') {
            destAbs = buildUniqueDirPath(normDestDir, `${folderName} Copy`);
          } else {
            continue;
          }
        } else if (fs.existsSync(destAbs)) {
          destAbs = buildUniqueDirPath(normDestDir, folderName);
        }

        if (mode === 'copy') {
          fs.cpSync(normSrc, destAbs, { recursive: true });
        } else {
          moveDirCrossDevice(normSrc, destAbs);
          replaceRecentDrawingPath(normSrc, destAbs);
        }
        touchedDirectory = true;
        const inActiveVault = destAbs.startsWith(rootWithSep);
        movedItems.push({
          fromPath: rel,
          newRelativePath: inActiveVault ? toPosixRelative(path.relative(vaultRoot, destAbs)) : null,
          newAbsPath: destAbs,
        });
      } else if (stat.isFile()) {
        const fileName = path.basename(sourceAbs);
        const ext = getDrawingExtension(fileName);
        if (!ext) continue;
        const baseName = stripDrawingExtension(fileName);
        let destAbs = path.join(destDir, fileName);
        if (path.resolve(destAbs) === path.resolve(sourceAbs)) {
          if (mode === 'copy') {
            destAbs = buildUniqueFilePath(destDir, `${baseName} Copy`, ext);
          } else {
            continue;
          }
        } else if (fs.existsSync(destAbs)) {
          destAbs = buildUniqueFilePath(destDir, baseName, ext);
        }

        if (mode === 'copy') {
          fs.copyFileSync(sourceAbs, destAbs);
        } else {
          moveFileCrossDevice(sourceAbs, destAbs);
          replaceRecentDrawingPath(sourceAbs, destAbs);
        }

        const inActiveVault = destAbs.startsWith(rootWithSep);
        const newRelativePath = inActiveVault ? toPosixRelative(path.relative(vaultRoot, destAbs)) : null;

        if (!touchedDirectory) {
          const oldEntry = index.fileByRelPath.get(rel);
          if (mode === 'move') removeFileFromIndex(index, rel);
          if (inActiveVault && newRelativePath) {
            const destStat = fs.statSync(destAbs);
            const destName = path.basename(destAbs);
            upsertFileInIndex(index, {
              relativePath: newRelativePath,
              absPath: destAbs,
              name: destName,
              displayName: stripDrawingExtension(destName),
              folder: toPosixRelative(path.relative(vaultRoot, path.dirname(destAbs))),
              extension: getDrawingExtension(destName) ?? ext,
              format: oldEntry?.format ?? detectFormat(destName),
              sizeBytes: destStat.size,
              updatedAt: destStat.mtimeMs,
              elementCount: oldEntry?.elementCount,
              frameCount: oldEntry?.frameCount,
              preview: oldEntry?.preview,
            });
          }
        }

        movedItems.push({ fromPath: rel, newRelativePath, newAbsPath: destAbs });
      }
    } catch (err) {
      errors.push(`${rel}: ${err instanceof Error ? err.message : 'Unable to move'}`);
    }
  }

  if (touchedDirectory) {
    invalidateVaultIndex();
  }

  return {
    movedCount: movedItems.length,
    movedItems,
    errors,
    tree: getVaultTree(false),
  };
}

export function browseDirectories(rawDir?: string): BrowseDirPayload {
  const home = os.homedir();
  const docs = getSystemDocumentsDir();
  const desktop = path.join(home, 'Desktop');
  const defaultVault = getDefaultVaultPath();
  const activeVault = getActiveVaultRoot();

  const candidate = rawDir ? path.resolve(expandUserPath(rawDir)) : path.dirname(activeVault);
  let currentPath = !isBlockedSystemPath(candidate) && fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()
    ? candidate
    : fs.existsSync(docs)
      ? docs
      : home;

  const directories: { name: string; path: string }[] = [];
  try {
    const entries = fs.readdirSync(currentPath, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
      const full = path.join(currentPath, entry.name);
      if (isBlockedSystemPath(full)) continue;
      directories.push({ name: entry.name, path: full });
    }
    directories.sort((a, b) => compareNatural(a.name, b.name));
  } catch {
    currentPath = home;
  }

  const parentCandidate = path.dirname(currentPath);
  const parentPath =
    parentCandidate !== currentPath && !isBlockedSystemPath(parentCandidate)
      ? parentCandidate
      : null;

  const shortcuts: { label: string; path: string }[] = [
    { label: 'Lumina Chatbot', path: defaultVault },
    { label: 'Documents', path: docs },
    ...(fs.existsSync(desktop) ? [{ label: 'Desktop', path: desktop }] : []),
    { label: 'Home', path: home },
  ];

  return {
    currentPath,
    parentPath,
    shortcuts,
    directories,
  };
}

/**
 * Opens the native OS folder picker dialog so the user can choose a vault
 * directory directly without an in-app path modal.
 */
export function pickNativeFolder(initialDir?: string): { path: string | null; canceled: boolean } {
  const startDir =
    initialDir && fs.existsSync(initialDir) ? path.resolve(initialDir) : getSystemDocumentsDir();

  if (process.platform === 'win32') {
    const escapedStart = startDir.replace(/'/g, "''");
    const psScript = [
      'Add-Type -TypeDefinition @"',
      'using System; using System.Runtime.InteropServices;',
      'public static class LuminaFolderDpi {',
      '  [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr value);',
      '  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();',
      '  public static void Enable() { try { if (!SetProcessDpiAwarenessContext(new IntPtr(-4))) SetProcessDPIAware(); } catch { try { SetProcessDPIAware(); } catch {} } }',
      '}',
      '"@ -ErrorAction SilentlyContinue',
      'try { [LuminaFolderDpi]::Enable() } catch {}',
      'Add-Type -AssemblyName System.Windows.Forms',
      'Add-Type -AssemblyName System.Drawing',
      '[System.Windows.Forms.Application]::EnableVisualStyles()',
      '$dialog = New-Object System.Windows.Forms.FolderBrowserDialog',
      "$dialog.Description = 'Choose your Lumina Chatbot vault folder'",
      '$dialog.UseDescriptionForTitle = $true',
      '$dialog.ShowNewFolderButton = $true',
      `if (Test-Path -LiteralPath '${escapedStart}') { $dialog.SelectedPath = '${escapedStart}' }`,
      '$owner = New-Object System.Windows.Forms.Form',
      '$owner.TopMost = $true',
      '$owner.StartPosition = [System.Windows.Forms.FormStartPosition]::CenterScreen',
      '$owner.Size = New-Object System.Drawing.Size(0, 0)',
      '$owner.ShowInTaskbar = $false',
      '$owner.Opacity = 0',
      '$owner.Show()',
      '$owner.Activate()',
      '$result = $dialog.ShowDialog($owner)',
      '$owner.Close()',
      '$owner.Dispose()',
      'if ($result -eq [System.Windows.Forms.DialogResult]::OK -and $dialog.SelectedPath) { [Console]::Out.Write($dialog.SelectedPath) }',
    ].join('; ');
    try {
      const selected = execFileSync(
        'powershell.exe',
        ['-NoProfile', '-STA', '-Command', psScript],
        { encoding: 'utf8', timeout: 120000, windowsHide: true }
      ).trim();
      if (!selected) return { path: null, canceled: true };
      const resolved = path.resolve(selected);
      if (isBlockedSystemPath(resolved)) {
        throw new Error('Cannot use a system directory as a vault folder.');
      }
      return { path: resolved, canceled: false };
    } catch (err) {
      if (err instanceof Error && err.message.includes('system directory')) throw err;
      return { path: null, canceled: true };
    }
  }

  if (process.platform === 'darwin') {
    const escapedStart = startDir.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    const script = `POSIX path of (choose folder with prompt "Choose your Lumina Chatbot vault folder" default location POSIX file "${escapedStart}")`;
    try {
      const selected = execFileSync('osascript', ['-e', script], {
        encoding: 'utf8',
        timeout: 120000,
      }).trim();
      if (!selected) return { path: null, canceled: true };
      return { path: path.resolve(selected), canceled: false };
    } catch {
      return { path: null, canceled: true };
    }
  }

  // Linux fallback: zenity -> kdialog
  try {
    const selected = execFileSync(
      'zenity',
      ['--file-selection', '--directory', '--title=Choose Lumina Chatbot Vault Folder', `--filename=${startDir}/`],
      { encoding: 'utf8', timeout: 120000 }
    ).trim();
    if (!selected) return { path: null, canceled: true };
    return { path: path.resolve(selected), canceled: false };
  } catch {
    try {
      const selected = execFileSync(
        'kdialog',
        ['--getexistingdirectory', startDir, '--title', 'Choose Lumina Chatbot Vault Folder'],
        { encoding: 'utf8', timeout: 120000 }
      ).trim();
      if (!selected) return { path: null, canceled: true };
      return { path: path.resolve(selected), canceled: false };
    } catch {
      return { path: null, canceled: true };
    }
  }
}

// ------------------------------------------------------------------
// Local Canvas Version History Snapshots (.lumina-history)
// ------------------------------------------------------------------
export interface VaultSnapshotMeta {
  id: string;
  label: string;
  source: 'manual' | 'auto' | 'restore-backup';
  createdAt: number;
  elementCount: number;
  frameCount: number;
  preview?: VaultScenePreview;
}

interface StoredSnapshotFile extends VaultSnapshotMeta {
  key: string;
  content: string;
}

const MAX_SNAPSHOTS_PER_DRAWING = 30;
const SNAPSHOT_ID_PATTERN = /^[a-zA-Z0-9_-]{4,64}$/;

function resolveSnapshotBucketDir(rawKey: string): { bucketDir: string; normalizedKey: string } {
  const normalizedKey = String(rawKey || '').trim().replace(/\\/g, '/').slice(0, 512);
  if (!normalizedKey) {
    throw new Error('Snapshot key is required.');
  }
  const hash = crypto.createHash('sha256').update(normalizedKey).digest('hex').slice(0, 32);
  const historyRoot = path.join(getActiveVaultRoot(), '.lumina-history');
  const bucketDir = path.join(historyRoot, hash);
  ensureDir(bucketDir);
  return { bucketDir, normalizedKey };
}

function readSnapshotMetaFromFile(filePath: string): VaultSnapshotMeta | null {
  try {
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Partial<StoredSnapshotFile>;
    if (!raw || typeof raw.id !== 'string' || typeof raw.createdAt !== 'number') return null;
    return {
      id: raw.id,
      label: typeof raw.label === 'string' && raw.label.trim() ? raw.label.trim() : 'Snapshot',
      source:
        raw.source === 'auto' || raw.source === 'restore-backup' ? raw.source : 'manual',
      createdAt: raw.createdAt,
      elementCount: typeof raw.elementCount === 'number' ? raw.elementCount : 0,
      frameCount: typeof raw.frameCount === 'number' ? raw.frameCount : 0,
      preview: raw.preview,
    };
  } catch {
    return null;
  }
}

export function listDrawingSnapshots(rawKey: string): VaultSnapshotMeta[] {
  const { bucketDir } = resolveSnapshotBucketDir(rawKey);
  if (!fs.existsSync(bucketDir)) return [];
  const entries = fs.readdirSync(bucketDir, { withFileTypes: true });
  const metas: VaultSnapshotMeta[] = [];
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
    const meta = readSnapshotMetaFromFile(path.join(bucketDir, entry.name));
    if (meta) metas.push(meta);
  }
  metas.sort((a, b) => b.createdAt - a.createdAt);
  return metas;
}

export function createDrawingSnapshot(params: {
  key: string;
  label?: string;
  source?: 'manual' | 'auto' | 'restore-backup';
  content: string;
}): { snapshot: VaultSnapshotMeta; snapshots: VaultSnapshotMeta[] } {
  const { bucketDir, normalizedKey } = resolveSnapshotBucketDir(params.key);
  const content = typeof params.content === 'string' ? params.content : '';
  if (!content || Buffer.byteLength(content, 'utf8') > MAX_FILE_BYTES) {
    throw new Error('Snapshot payload is empty or exceeds size limit.');
  }

  let parsed: Record<string, unknown> = {};
  try {
    parsed = JSON.parse(content) as Record<string, unknown>;
  } catch {
    throw new Error('Snapshot content must be valid JSON.');
  }

  const rawElements = Array.isArray(parsed?.elements) ? parsed.elements : [];
  const { frameCount, preview } = extractScenePreview(rawElements);
  const source: VaultSnapshotMeta['source'] =
    params.source === 'auto' || params.source === 'restore-backup' ? params.source : 'manual';
  const createdAt = Date.now();
  const id = `snap_${createdAt.toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
  const defaultLabel =
    source === 'auto'
      ? 'Auto checkpoint'
      : source === 'restore-backup'
        ? 'Before restore'
        : 'Checkpoint';
  const label =
    typeof params.label === 'string' && params.label.trim()
      ? params.label.trim().slice(0, 80)
      : defaultLabel;

  const record: StoredSnapshotFile = {
    id,
    key: normalizedKey,
    label,
    source,
    createdAt,
    elementCount: rawElements.length,
    frameCount,
    preview,
    content,
  };

  atomicWriteFile(path.join(bucketDir, `${id}.json`), JSON.stringify(record));

  // Prune if over MAX_SNAPSHOTS_PER_DRAWING (prefer pruning oldest auto snapshots first)
  const all = listDrawingSnapshots(normalizedKey);
  if (all.length > MAX_SNAPSHOTS_PER_DRAWING) {
    const excess = all.length - MAX_SNAPSHOTS_PER_DRAWING;
    const autoOldestFirst = all
      .filter((s) => s.source === 'auto')
      .sort((a, b) => a.createdAt - b.createdAt);
    const otherOldestFirst = all
      .filter((s) => s.source !== 'auto')
      .sort((a, b) => a.createdAt - b.createdAt);
    const toRemove = [...autoOldestFirst, ...otherOldestFirst].slice(0, excess);
    for (const item of toRemove) {
      try {
        fs.unlinkSync(path.join(bucketDir, `${item.id}.json`));
      } catch {
        // Ignore cleanup failure
      }
    }
  }

  const { key: _k, content: _c, ...meta } = record;
  return {
    snapshot: meta,
    snapshots: listDrawingSnapshots(normalizedKey),
  };
}

export function loadDrawingSnapshot(
  rawKey: string,
  snapshotId: string
): { snapshot: VaultSnapshotMeta; content: string } {
  if (!SNAPSHOT_ID_PATTERN.test(snapshotId)) {
    throw new Error('Invalid snapshot id.');
  }
  const { bucketDir } = resolveSnapshotBucketDir(rawKey);
  const filePath = path.join(bucketDir, `${snapshotId}.json`);
  if (!fs.existsSync(filePath)) {
    throw new Error('Snapshot not found.');
  }
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as StoredSnapshotFile;
  if (!raw || typeof raw.content !== 'string') {
    throw new Error('Snapshot file is corrupted.');
  }
  const { key: _k, content, ...meta } = raw;
  return { snapshot: meta, content };
}

export function deleteDrawingSnapshot(rawKey: string, snapshotId: string): VaultSnapshotMeta[] {
  if (!SNAPSHOT_ID_PATTERN.test(snapshotId)) {
    throw new Error('Invalid snapshot id.');
  }
  const { bucketDir, normalizedKey } = resolveSnapshotBucketDir(rawKey);
  const filePath = path.join(bucketDir, `${snapshotId}.json`);
  if (fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
  }
  return listDrawingSnapshots(normalizedKey);
}

