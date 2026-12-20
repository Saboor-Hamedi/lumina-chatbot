import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  makeSlideId,
  sanitizeSlideDeck,
  type SlideDeckDocument,
  type SlideDeckSnapshot,
  type SlideVaultSummary,
} from '../lumina-slides/slideTypes.ts';

interface StoredVaultRecord {
  deck: SlideDeckDocument;
  snapshots: SlideDeckSnapshot[];
  /** Stable creation timestamp so opening or editing a deck keeps its position in the sidebar list. */
  createdAt?: string;
}

const SAFE_DECK_ID_RE = /^[a-zA-Z0-9_-]{3,72}$/;

function resolveVaultDir(): string {
  const envDir = process.env.LUMINA_DATA_DIR?.trim();
  if (envDir) return path.join(envDir, 'slides-vault');
  const home = os.homedir();
  if (process.platform === 'win32') {
    const appData = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');
    return path.join(appData, 'ai.lumina.chatbot', 'slides-vault');
  }
  if (process.platform === 'darwin') {
    return path.join(home, 'Library', 'Application Support', 'ai.lumina.chatbot', 'slides-vault');
  }
  const xdg = process.env.XDG_CONFIG_HOME || path.join(home, '.config');
  return path.join(xdg, 'ai.lumina.chatbot', 'slides-vault');
}

function ensureVaultDir(): string {
  const dir = resolveVaultDir();
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function resolveDeckPath(id: string): string | null {
  if (!SAFE_DECK_ID_RE.test(id)) return null;
  const dir = ensureVaultDir();
  const target = path.resolve(dir, `${id}.json`);
  if (!target.startsWith(dir + path.sep)) return null;
  return target;
}

function readRecord(id: string): StoredVaultRecord | null {
  const filePath = resolveDeckPath(id);
  if (!filePath || !fs.existsSync(filePath)) return null;
  try {
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Partial<StoredVaultRecord>;
    if (!raw?.deck) return null;
    const deck = sanitizeSlideDeck(raw.deck);
    const snapshots: SlideDeckSnapshot[] = Array.isArray(raw.snapshots)
      ? raw.snapshots
          .filter((s): s is SlideDeckSnapshot => Boolean(s && typeof s === 'object' && s.deck))
          .slice(0, 12)
          .map((s) => ({
            id: typeof s.id === 'string' ? s.id.slice(0, 64) : makeSlideId('snap'),
            label: typeof s.label === 'string' && s.label.trim() ? s.label.slice(0, 80) : 'Snapshot',
            createdAt: typeof s.createdAt === 'string' ? s.createdAt : new Date().toISOString(),
            slideCount: Array.isArray(s.deck.slides) ? s.deck.slides.length : 1,
            deck: sanitizeSlideDeck(s.deck, deck.title),
          }))
      : [];
    let createdAt = typeof raw.createdAt === 'string' && raw.createdAt ? raw.createdAt : undefined;
    if (!createdAt) {
      try {
        const stat = fs.statSync(filePath);
        const birth = stat.birthtimeMs && stat.birthtimeMs > 0 ? stat.birthtimeMs : stat.mtimeMs;
        createdAt = birth > 0 ? new Date(birth).toISOString() : deck.updatedAt;
      } catch {
        createdAt = deck.updatedAt;
      }
    }
    return { deck, snapshots, createdAt };
  } catch {
    return null;
  }
}

export function listSlideVaultDecks(): SlideVaultSummary[] {
  const dir = ensureVaultDir();
  const entries = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));
  const items: Array<{ summary: SlideVaultSummary; sortKey: string }> = [];

  for (const file of entries) {
    const id = file.replace(/\.json$/i, '');
    const rec = readRecord(id);
    if (!rec) continue;
    items.push({
      sortKey: rec.createdAt || rec.deck.updatedAt,
      summary: {
        id: rec.deck.id,
        title: rec.deck.title,
        templateId: rec.deck.templateId,
        slideCount: rec.deck.slides.length,
        updatedAt: rec.deck.updatedAt,
        snapshotCount: rec.snapshots.length,
        coverSlide: rec.deck.slides[0],
      },
    });
  }

  return items
    .sort((a, b) => {
      if (a.sortKey !== b.sortKey) return b.sortKey > a.sortKey ? 1 : -1;
      return a.summary.id.localeCompare(b.summary.id);
    })
    .map((x) => x.summary);
}

export function getSlideVaultDeck(id: string): StoredVaultRecord | null {
  return readRecord(id);
}

export function saveSlideVaultDeck(
  rawDeck: SlideDeckDocument,
  options?: { createSnapshot?: boolean; snapshotLabel?: string }
): StoredVaultRecord {
  const deck = sanitizeSlideDeck(rawDeck);
  const safeId = SAFE_DECK_ID_RE.test(deck.id) ? deck.id : makeSlideId('deck');
  const now = new Date().toISOString();
  const normalized: SlideDeckDocument = {
    ...deck,
    id: safeId,
    updatedAt: now,
  };
  const filePath = resolveDeckPath(safeId);
  if (!filePath) throw new Error('Invalid presentation identifier.');

  const existing = readRecord(safeId);
  let snapshots = existing?.snapshots ?? [];
  const createdAt = existing?.createdAt || existing?.deck.updatedAt || now;

  if (options?.createSnapshot) {
    const snap: SlideDeckSnapshot = {
      id: makeSlideId('snap'),
      label:
        options.snapshotLabel?.trim().slice(0, 80) ||
        `Version ${snapshots.length + 1} (${normalized.slides.length} slides)`,
      createdAt: normalized.updatedAt,
      slideCount: normalized.slides.length,
      deck: normalized,
    };
    snapshots = [snap, ...snapshots].slice(0, 12);
  }

  const payload: StoredVaultRecord = { deck: normalized, snapshots, createdAt };
  const tmpPath = `${filePath}.${process.pid}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
  return payload;
}

export function deleteSlideVaultDeck(id: string): boolean {
  const filePath = resolveDeckPath(id);
  if (!filePath || !fs.existsSync(filePath)) return false;
  fs.unlinkSync(filePath);
  return true;
}
