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
  format: 'lumina' | 'excalidraw';
  sizeBytes: number;
  updatedAt: number;
  elementCount?: number;
  frameCount?: number;
  preview?: VaultScenePreview;
}

export interface VaultRecentEntry {
  absPath: string;
  relativePath: string | null;
  name: string;
  displayName: string;
  folderLabel: string;
  format: 'lumina' | 'excalidraw';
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
}

export interface BrowseDirPayload {
  currentPath: string;
  parentPath: string | null;
  shortcuts: { label: string; path: string }[];
  directories: { name: string; path: string }[];
}

const MAX_FILE_BYTES = 25 * 1024 * 1024; // 25 MB
const MAX_WALK_DEPTH = 6;

const ALLOWED_EXTENSIONS = ['.lumina.json', '.lumina-draw.json', '.excalidraw', '.json'] as const;

const IGNORED_DIRS = new Set([
  '.git',
  'node_modules',
  '.trash',
  '.Trash',
  '__pycache__',
  '.vscode',
  '.idea',
]);

export function getDefaultVaultPath(): string {
  const home = os.homedir();
  return path.join(home, 'Documents', 'lumina-chatbot');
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

function detectFormat(fileName: string, parsed?: Record<string, unknown> | null): 'lumina' | 'excalidraw' {
  if (fileName.toLowerCase().endsWith('.excalidraw')) return 'excalidraw';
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

export function getActiveVaultRoot(): string {
  const settings = getAppSettings();
  const candidate = settings.vaultPath ? path.resolve(expandUserPath(settings.vaultPath)) : getDefaultVaultPath();
  const target = isBlockedSystemPath(candidate) ? getDefaultVaultPath() : candidate;
  try {
    ensureDir(target);
    if (fs.statSync(target).isDirectory()) {
      return target;
    }
  } catch {
    // Fall back to default Documents vault if custom path became unavailable
  }
  const fallback = getDefaultVaultPath();
  ensureDir(fallback);
  return fallback;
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

function inspectQuickMeta(filePath: string, fileName: string, sizeBytes: number): {
  format: 'lumina' | 'excalidraw';
  elementCount?: number;
  frameCount?: number;
  preview?: VaultScenePreview;
} {
  const defaultFmt = detectFormat(fileName);
  if (sizeBytes > 4 * 1024 * 1024) {
    return { format: defaultFmt };
  }
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const elements = Array.isArray(parsed?.elements)
      ? parsed.elements.filter((item) => !(item && typeof item === 'object' && (item as Record<string, unknown>).isDeleted === true))
      : null;
    const summary = elements ? extractScenePreview(elements) : null;
    return {
      format: detectFormat(fileName, parsed),
      elementCount: elements ? elements.length : undefined,
      frameCount: summary?.frameCount,
      preview: summary?.preview,
    };
  } catch {
    return { format: defaultFmt };
  }
}

function recordRecentDrawing(absPath: string, format: 'lumina' | 'excalidraw') {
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

export function getVaultTree(): VaultTreePayload {
  const vaultRoot = getActiveVaultRoot();
  const defaultVaultRoot = getDefaultVaultPath();
  const settings = getAppSettings();

  const folders: VaultFolderEntry[] = [];
  const files: VaultFileEntry[] = [];
  const folderCounts = new Map<string, number>();

  const walk = (dir: string, depth: number) => {
    if (depth > MAX_WALK_DEPTH) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      const fullPath = path.join(dir, entry.name);
      const relPosix = toPosixRelative(path.relative(vaultRoot, fullPath));

      if (entry.isDirectory()) {
        if (IGNORED_DIRS.has(entry.name)) continue;
        const parentRel = toPosixRelative(path.relative(vaultRoot, dir));
        folders.push({
          relativePath: relPosix,
          name: entry.name,
          parentFolder: parentRel,
          fileCount: 0,
        });
        walk(fullPath, depth + 1);
      } else if (entry.isFile()) {
        const ext = getDrawingExtension(entry.name);
        if (!ext) continue;
        try {
          const stat = fs.statSync(fullPath);
          if (stat.size > MAX_FILE_BYTES) continue;
          const folderRel = toPosixRelative(path.relative(vaultRoot, dir));
          const meta = inspectQuickMeta(fullPath, entry.name, stat.size);
          files.push({
            relativePath: relPosix,
            absPath: fullPath,
            name: entry.name,
            displayName: stripDrawingExtension(entry.name),
            folder: folderRel,
            extension: ext,
            format: meta.format,
            sizeBytes: stat.size,
            updatedAt: stat.mtimeMs,
            elementCount: meta.elementCount,
            frameCount: meta.frameCount,
            preview: meta.preview,
          });
          if (folderRel) {
            // Increment direct and ancestor folder counts
            const parts = folderRel.split('/');
            let acc = '';
            for (const part of parts) {
              acc = acc ? `${acc}/${part}` : part;
              folderCounts.set(acc, (folderCounts.get(acc) ?? 0) + 1);
            }
          }
        } catch {
          // Skip unreadable file
        }
      }
    }
  };

  walk(vaultRoot, 0);

  for (const folder of folders) {
    folder.fileCount = folderCounts.get(folder.relativePath) ?? 0;
  }

  folders.sort((a, b) => a.relativePath.localeCompare(b.relativePath));
  files.sort((a, b) => b.updatedAt - a.updatedAt);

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
    vaultRoot,
    defaultVaultRoot,
    displayRoot: formatDisplayPath(vaultRoot),
    recentVaults: Array.from(recentVaultSet),
    recentFiles,
    folders,
    files,
  };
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
  return getVaultTree();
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

  const format = detectFormat(fileName, parsed);
  recordRecentDrawing(targetPath, format);

  const rootWithSep = vaultRoot.endsWith(path.sep) ? vaultRoot : vaultRoot + path.sep;
  const inVault = targetPath.startsWith(rootWithSep);
  const relativePath = inVault ? toPosixRelative(path.relative(vaultRoot, targetPath)) : fileName;
  const folder = inVault ? toPosixRelative(path.relative(vaultRoot, path.dirname(targetPath))) : '';

  return {
    file: {
      relativePath,
      absPath: targetPath,
      name: fileName,
      displayName: stripDrawingExtension(fileName),
      folder,
      extension: ext,
      format,
      sizeBytes: stat.size,
      updatedAt: stat.mtimeMs,
      elementCount: Array.isArray(parsed?.elements) ? parsed.elements.length : undefined,
    },
    content,
  };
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
}): { file: VaultFileEntry; tree: VaultTreePayload } {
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
      throw new Error('File must end with .lumina.json, .excalidraw, or .json.');
    }
    targetPath = resolved;
  } else if (params.relativePath) {
    targetPath = resolveInsideVault(vaultRoot, params.relativePath);
    if (!getDrawingExtension(path.basename(targetPath))) {
      targetPath = `${targetPath}.lumina.json`;
    }
  } else {
    const folderDir = params.folder ? resolveInsideVault(vaultRoot, params.folder) : vaultRoot;
    ensureDir(folderDir);
    const rawName = sanitizeEntryName(params.name || 'Untitled Diagram') || 'Untitled Diagram';
    const existingExt = getDrawingExtension(rawName);
    const ext = existingExt ?? (parsed.type === 'excalidraw' ? '.excalidraw' : '.lumina.json');
    const baseName = existingExt ? stripDrawingExtension(rawName) : rawName;
    targetPath =
      params.overwrite === true
        ? path.join(folderDir, `${baseName}${ext}`)
        : buildUniqueFilePath(folderDir, baseName, ext);
  }

  atomicWriteFile(targetPath, params.content);

  const stat = fs.statSync(targetPath);
  const fileName = path.basename(targetPath);
  const format = detectFormat(fileName, parsed);
  recordRecentDrawing(targetPath, format);

  const rootWithSep = vaultRoot.endsWith(path.sep) ? vaultRoot : vaultRoot + path.sep;
  const inVault = targetPath.startsWith(rootWithSep);

  const file: VaultFileEntry = {
    relativePath: inVault ? toPosixRelative(path.relative(vaultRoot, targetPath)) : fileName,
    absPath: targetPath,
    name: fileName,
    displayName: stripDrawingExtension(fileName),
    folder: inVault ? toPosixRelative(path.relative(vaultRoot, path.dirname(targetPath))) : '',
    extension: getDrawingExtension(fileName) ?? '.lumina.json',
    format,
    sizeBytes: stat.size,
    updatedAt: stat.mtimeMs,
    elementCount: Array.isArray(parsed.elements) ? parsed.elements.length : undefined,
  };

  return { file, tree: getVaultTree() };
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
  return { relativePath: rel, tree: getVaultTree() };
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

  if (destAbs !== sourceAbs) {
    fs.renameSync(sourceAbs, destAbs);
    replaceRecentDrawingPath(sourceAbs, destAbs);
  }

  return {
    newRelativePath: toPosixRelative(path.relative(vaultRoot, destAbs)),
    newAbsPath: destAbs,
    tree: getVaultTree(),
  };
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
    throw new Error('Source drawing path is required.');
  }

  if (!fs.existsSync(sourceAbs) || !fs.statSync(sourceAbs).isFile()) {
    throw new Error('Drawing file not found.');
  }

  const fileName = path.basename(sourceAbs);
  const ext = getDrawingExtension(fileName);
  if (!ext) {
    throw new Error('Only drawing files can be moved.');
  }

  let destDir: string;
  if (params.destinationDir && params.destinationDir.trim()) {
    destDir = path.resolve(expandUserPath(params.destinationDir));
    if (isBlockedSystemPath(destDir)) {
      throw new Error('Cannot move drawings into a restricted system directory.');
    }
    ensureDir(destDir);
  } else {
    destDir = params.targetFolder ? resolveInsideVault(vaultRoot, params.targetFolder) : vaultRoot;
    ensureDir(destDir);
  }

  const baseName = stripDrawingExtension(fileName);
  let destAbs = path.join(destDir, fileName);
  if (path.resolve(destAbs) === path.resolve(sourceAbs)) {
    if (mode === 'copy') {
      destAbs = buildUniqueFilePath(destDir, `${baseName} Copy`, ext);
    } else {
      const rootWithSep = vaultRoot.endsWith(path.sep) ? vaultRoot : vaultRoot + path.sep;
      const inVault = destAbs.startsWith(rootWithSep);
      return {
        newRelativePath: inVault ? toPosixRelative(path.relative(vaultRoot, destAbs)) : null,
        newAbsPath: destAbs,
        inActiveVault: inVault,
        tree: getVaultTree(),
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

  const rootWithSep = vaultRoot.endsWith(path.sep) ? vaultRoot : vaultRoot + path.sep;
  const inActiveVault = destAbs.startsWith(rootWithSep);

  return {
    newRelativePath: inActiveVault ? toPosixRelative(path.relative(vaultRoot, destAbs)) : null,
    newAbsPath: destAbs,
    inActiveVault,
    tree: getVaultTree(),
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
  } else {
    fs.unlinkSync(targetAbs);
  }
  replaceRecentDrawingPath(targetAbs, null);
  return { deleted: true, tree: getVaultTree() };
}

export function browseDirectories(rawDir?: string): BrowseDirPayload {
  const home = os.homedir();
  const docs = path.join(home, 'Documents');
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
    directories.sort((a, b) => a.name.localeCompare(b.name));
  } catch {
    currentPath = home;
  }

  const parentCandidate = path.dirname(currentPath);
  const parentPath =
    parentCandidate !== currentPath && !isBlockedSystemPath(parentCandidate)
      ? parentCandidate
      : null;

  const shortcuts: { label: string; path: string }[] = [
    { label: 'lumina-chatbot', path: defaultVault },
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
