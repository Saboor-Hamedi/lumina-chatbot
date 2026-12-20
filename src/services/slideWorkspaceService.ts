import fs from 'fs';
import path from 'path';
import { getActiveVaultRoot } from './drawVaultService.ts';
import { buildPptxArchiveBytes } from '../lumina-slides/utils/slidePptxExporter.ts';
import { sanitizeSlideDeck, type SlideDeckDocument } from '../lumina-slides/slideTypes.ts';
import { parsePptxBuffer } from '../lumina-agent/slideFileImporter.ts';
import { saveSlideVaultDeck } from './slideVaultStore.ts';

const PRESENTATIONS_FOLDER = 'lumina-ppt';
const INDEX_FILE = '.lumina-slide-index.json';

interface SlideWorkspaceIndex {
  files: Record<string, string>;
}

function ensureDir(dir: string) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function presentationsDir(): string {
  const dir = path.join(getActiveVaultRoot(), PRESENTATIONS_FOLDER);
  ensureDir(dir);
  return dir;
}

function indexPath(): string {
  return path.join(presentationsDir(), INDEX_FILE);
}

function readIndex(): SlideWorkspaceIndex {
  try {
    const raw = JSON.parse(fs.readFileSync(indexPath(), 'utf8')) as Partial<SlideWorkspaceIndex>;
    if (raw && typeof raw.files === 'object' && raw.files) {
      const files: Record<string, string> = {};
      for (const [id, name] of Object.entries(raw.files)) {
        if (typeof id === 'string' && typeof name === 'string' && /^[^<>:"/\\|?*]+\.pptx$/i.test(name)) {
          files[id] = name;
        }
      }
      return { files };
    }
  } catch {
    // Fresh index
  }
  return { files: {} };
}

function writeIndex(index: SlideWorkspaceIndex) {
  const target = indexPath();
  const tmp = `${target}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(tmp, JSON.stringify(index, null, 2), 'utf8');
    fs.renameSync(tmp, target);
  } catch {
    try {
      if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
    } catch {
      // Ignore cleanup error
    }
  }
}

export function sanitizeSlideFileName(title: string, fallback = 'Presentation'): string {
  const clean = String(title ?? '')
    .replace(/[—–―]/g, '-')
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ')
    .replace(/[. ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/g, '')
    .slice(0, 90)
    .trim();
  const base = clean || fallback;
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(base)) return `${base} Deck`;
  return base;
}

function buildUniqueFileName(dir: string, base: string, currentFile?: string): string {
  const existsForOther = (name: string) => {
    if (currentFile && name.toLowerCase() === currentFile.toLowerCase()) return false;
    return fs.existsSync(path.join(dir, name));
  };
  let candidate = `${base}.pptx`;
  if (!existsForOther(candidate)) return candidate;
  for (let i = 2; i < 500; i += 1) {
    candidate = `${base} (${i}).pptx`;
    if (!existsForOther(candidate)) return candidate;
  }
  return `${base} (${Date.now()}).pptx`;
}

function removeOldIndexedFile(dir: string, previousFile: string | undefined, nextFile: string) {
  if (!previousFile) return;
  if (previousFile.toLowerCase() === nextFile.toLowerCase()) return;
  try {
    const oldPath = path.resolve(dir, previousFile);
    const dirWithSep = path.resolve(dir) + path.sep;
    if (oldPath.startsWith(dirWithSep) && fs.existsSync(oldPath)) {
      fs.unlinkSync(oldPath);
    }
  } catch {
    // Stale file cleanup is best-effort
  }
}

/**
 * Writes an editable PowerPoint (.pptx) copy of the deck into the active
 * workspace folder under Presentations/, keeping one topic-named file per deck id.
 */
export async function syncSlideDeckToWorkspace(
  rawDeck: SlideDeckDocument,
  pptxBytes?: Uint8Array | Buffer
): Promise<{ relativePath: string; absPath: string; fileName: string }> {
  const deck = sanitizeSlideDeck(rawDeck);
  const dir = presentationsDir();
  const index = readIndex();
  const previousFile = index.files[deck.id];
  const baseName = sanitizeSlideFileName(deck.title);
  const fileName = buildUniqueFileName(dir, baseName, previousFile);
  const targetPath = path.join(dir, fileName);

  const bytes = pptxBytes ?? (await buildPptxArchiveBytes(deck));
  const tmpPath = `${targetPath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, Buffer.from(bytes));
  fs.renameSync(tmpPath, targetPath);

  index.files[deck.id] = fileName;
  removeOldIndexedFile(dir, previousFile, fileName);
  writeIndex(index);

  return {
    relativePath: `${PRESENTATIONS_FOLDER}/${fileName}`,
    absPath: targetPath,
    fileName,
  };
}

/**
 * Renames/syncs an already exported workspace presentation without rebuilding
 * its bytes (used when the title changes outside the open Studio instance).
 */
export async function renameSlideDeckWorkspaceFile(
  rawDeck: SlideDeckDocument
): Promise<{ relativePath: string; absPath: string; fileName: string } | null> {
  const deck = sanitizeSlideDeck(rawDeck);
  const dir = presentationsDir();
  const index = readIndex();
  const previousFile = index.files[deck.id];
  if (!previousFile) return null;
  const previousPath = path.join(dir, previousFile);
  if (!fs.existsSync(previousPath)) return null;

  const baseName = sanitizeSlideFileName(deck.title);
  const fileName = buildUniqueFileName(dir, baseName, previousFile);
  const targetPath = path.join(dir, fileName);

  if (fileName.toLowerCase() !== previousFile.toLowerCase()) {
    fs.renameSync(previousPath, targetPath);
  }
  index.files[deck.id] = fileName;
  writeIndex(index);

  return {
    relativePath: `${PRESENTATIONS_FOLDER}/${fileName}`,
    absPath: targetPath,
    fileName,
  };
}

export function removeSlideDeckFromWorkspace(deckId: string): boolean {
  try {
    const dir = presentationsDir();
    const index = readIndex();
    const fileName = index.files[deckId];
    if (!fileName) return false;
    const targetPath = path.join(dir, fileName);
    if (fs.existsSync(targetPath)) fs.unlinkSync(targetPath);
    delete index.files[deckId];
    writeIndex(index);
    return true;
  } catch {
    return false;
  }
}

/**
 * Scans `<vault>/lumina-ppt/` for any `.pptx` or `.ppt` files placed there by
 * MCP clients, external tools, or the user, and auto-imports them into Slides
 * Vault so they immediately show up and open in the Presentations sidebar.
 */
export function syncUnindexedWorkspacePresentations(): number {
  try {
    const dir = presentationsDir();
    const index = readIndex();
    const knownFiles = new Set(Object.values(index.files).map((f) => f.toLowerCase()));
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    let imported = 0;

    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const fileName = entry.name;
      if (fileName.startsWith('.') || fileName.startsWith('~$')) continue;
      if (!/\.(pptx|ppt)$/i.test(fileName)) continue;
      if (knownFiles.has(fileName.toLowerCase())) continue;

      const absPath = path.join(dir, fileName);
      const baseTitle = fileName
        .replace(/\.(pptx|ppt)$/i, '')
        .replace(/[_-]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim() || 'Imported Presentation';
      const ext = path.extname(fileName).toLowerCase();
      const now = new Date().toISOString();
      const id = `ws-${Date.now().toString(36)}-${imported}-${Math.random().toString(36).slice(2, 6)}`;

      let deck: SlideDeckDocument | null = null;
      if (ext === '.pptx') {
        try {
          const buf = fs.readFileSync(absPath);
          const parsed = parsePptxBuffer(buf, baseTitle);
          const importedSlides = parsed.richSlides?.length ? parsed.richSlides : parsed.slides;
          if (importedSlides.length > 0) {
            deck = sanitizeSlideDeck(
              {
                id,
                title: parsed.title || baseTitle,
                templateId: 'arctic-glass',
                slides: importedSlides,
                createdAt: now,
                updatedAt: now,
              },
              baseTitle
            );
          }
        } catch {
          // Skip unreadable/in-progress file write; will retry on next listing
          continue;
        }
      } else {
        deck = sanitizeSlideDeck(
          {
            id,
            title: baseTitle,
            subtitle: 'Legacy .ppt file detected',
            templateId: 'atelier-espresso',
            slides: [
              {
                id: `${id}-s1`,
                layout: 'bullets',
                title: baseTitle,
                bullets: [
                  `Detected legacy PowerPoint file: ${fileName}`,
                  'Re-save as .pptx in PowerPoint, Keynote, or LibreOffice for full native slide editing inside Lumina.',
                ],
              },
            ],
            createdAt: now,
            updatedAt: now,
          },
          baseTitle
        );
      }

      if (deck) {
        saveSlideVaultDeck(deck);
        index.files[deck.id] = fileName;
        knownFiles.add(fileName.toLowerCase());
        imported += 1;
      }
    }

    if (imported > 0) {
      writeIndex(index);
    }
    return imported;
  } catch {
    return 0;
  }
}
