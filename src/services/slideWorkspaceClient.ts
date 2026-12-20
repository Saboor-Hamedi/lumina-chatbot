import { apiJson } from '../lib/apiClient';
import type { SlideDeckDocument } from '../lumina-slides/slideTypes';
import { buildPptxArchiveBytes } from '../lumina-slides/utils/slidePptxExporter';

const lastSyncedByDeck = new Map<string, string>();
const inFlightByDeck = new Map<string, Promise<string | null>>();

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

/**
 * Mirrors a deck as a real editable .pptx inside the active workspace folder
 * (~/Documents/Lumina Chatbot/Presentations) using the browser rasterizer so
 * visuals are embedded as PNGs. Non-fatal: callers may safely ignore failures.
 */
export async function syncDeckToWorkspace(deck: SlideDeckDocument): Promise<string | null> {
  const key = `${deck.id}::${deck.title}::${deck.updatedAt}::${deck.slides.length}`;
  if (lastSyncedByDeck.get(deck.id) === key) return null;
  const existing = inFlightByDeck.get(deck.id);
  if (existing) {
    await existing.catch(() => undefined);
    if (lastSyncedByDeck.get(deck.id) === key) return null;
  }

  const task = (async () => {
    let pptxBase64: string | undefined;
    try {
      const bytes = await buildPptxArchiveBytes(deck);
      if (bytes.length > 0 && bytes.length < 14_000_000) {
        pptxBase64 = bytesToBase64(bytes);
      }
    } catch {
      pptxBase64 = undefined;
    }
    const saved = await apiJson<{ relativePath: string; fileName: string }>('/api/slides/workspace-save', {
      method: 'POST',
      body: JSON.stringify({ deck, pptxBase64 }),
    });
    lastSyncedByDeck.set(deck.id, key);
    return saved?.relativePath ?? null;
  })();

  inFlightByDeck.set(deck.id, task);
  try {
    return await task;
  } finally {
    if (inFlightByDeck.get(deck.id) === task) inFlightByDeck.delete(deck.id);
  }
}
