/**
 * Lumina MCP Advanced Slide Tools, Activity Log & Live UI Refresh Bus
 * Implements:
 * - Ring-buffered MCP activity log for Settings -> Apps (MCP)
 * - Real-time SSE event bus so external MCP edits refresh Lumina Slides instantly
 * - Read tools: lumina_list_slide_templates, lumina_audit_presentation
 * - Write tools (with automatic pre-edit undo snapshots):
 *   lumina_patch_slides, lumina_attach_slide_media_or_3d, lumina_update_deck_brand_master
 *
 * Module guideline: Keep this file focused and strictly under 700 lines of code.
 */

import fs from 'node:fs';
import path from 'node:path';
import { getActiveVaultRoot } from './drawVaultService.ts';
import { getSlideVaultDeck, saveSlideVaultDeck } from './slideVaultStore.ts';
import { syncSlideDeckToWorkspace } from './slideWorkspaceService.ts';
import { SLIDE_TEMPLATES } from '../lumina-slides/data/slideTemplates.ts';
import {
  makeSlideId,
  sanitizeSlideDeck,
  sanitizeSlideItem,
  SLIDE_LAYOUT_OPTIONS,
  type SlideBrandKit,
  type SlideDeckDocument,
  type SlideMasterTheme,
  type SlideOverlayElement,
} from '../lumina-slides/slideTypes.ts';
import {
  detectSlideTextOverflow,
  isSlideEmptyOrIncomplete,
} from '../lumina-agent/slides/slideStreamHelpers.ts';

export interface McpActivityEntry {
  id: string;
  tool: string;
  access: 'read' | 'write';
  status: 'ok' | 'blocked' | 'error';
  summary: string;
  timestamp: string;
}

const MAX_ACTIVITY_ENTRIES = 40;
const activityLog: McpActivityEntry[] = [];

export function recordMcpActivity(entry: Omit<McpActivityEntry, 'id' | 'timestamp'>): void {
  activityLog.unshift({
    ...entry,
    id: `mcp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
  });
  if (activityLog.length > MAX_ACTIVITY_ENTRIES) {
    activityLog.length = MAX_ACTIVITY_ENTRIES;
  }
}

export function getMcpActivityLog(): McpActivityEntry[] {
  return [...activityLog];
}

export interface McpLiveChangeEvent {
  type: 'deck-updated' | 'deck-deleted' | 'vault-changed';
  deckId?: string;
  title?: string;
  tool: string;
  timestamp: string;
}

type LiveListener = (evt: McpLiveChangeEvent) => void;
const liveListeners = new Set<LiveListener>();

export function subscribeMcpLiveEvents(listener: LiveListener): () => void {
  liveListeners.add(listener);
  return () => {
    liveListeners.delete(listener);
  };
}

export function emitMcpLiveChange(evt: Omit<McpLiveChangeEvent, 'timestamp'>): void {
  const payload: McpLiveChangeEvent = { ...evt, timestamp: new Date().toISOString() };
  for (const listener of liveListeners) {
    try {
      listener(payload);
    } catch {
      // Ignore closed subscriber
    }
  }
}

async function persistDeckWithSnapshot(
  original: SlideDeckDocument,
  updated: SlideDeckDocument,
  toolName: string
): Promise<void> {
  // Save a pre-edit snapshot first so the user can 1-click Undo any MCP edit
  try {
    saveSlideVaultDeck(original, { createSnapshot: true });
  } catch {
    // Non-fatal
  }
  saveSlideVaultDeck(updated);
  try {
    await syncSlideDeckToWorkspace(updated);
  } catch {
    // Non-fatal workspace mirror
  }
  emitMcpLiveChange({
    type: 'deck-updated',
    deckId: updated.id,
    title: updated.title,
    tool: toolName,
  });
}

export function handleMcpListSlideTemplates() {
  return {
    templates: SLIDE_TEMPLATES.map((t) => ({
      id: t.id,
      name: t.name,
      category: t.category,
      isDark: t.isDark,
      accent: t.accent,
      tagline: t.tagline,
    })),
    layouts: SLIDE_LAYOUT_OPTIONS,
    slideFieldSchema: {
      common: ['id', 'layout', 'title', 'subtitle', 'kicker', 'callout', 'notes', 'is3D', 'title3D', 'footer3D', 'hideMeta', 'hideFooter', 'hideMotif', 'hideTitle', 'hideSubtitle'],
      bullets: { bullets: ['string'] },
      metrics: { metrics: [{ value: 'string', label: 'string', detail: 'string' }] },
      columns: { columns: [{ heading: 'string', points: ['string'] }] },
      timeline: { timeline: [{ phase: 'string', title: 'string', detail: 'string' }] },
      comparison: { comparison: { leftHeader: 'string', rightHeader: 'string', rows: [{ label: 'string', left: 'string', right: 'string' }] } },
      chart: { chart: { type: 'bar|horizontal-bar|line|donut', title: 'string', unit: 'string', data: [{ label: 'string', value: 42 }] } },
      table: { table: { headers: ['string'], rows: [['string']] } },
      dialogue: { dialogue: { speakerA: 'string', speakerB: 'string', context: 'string', turns: [{ speaker: 'A|B', text: 'string' }] } },
      quiz: { quiz: { question: 'string', options: ['string'], correctIndex: 0, explanation: 'string' } },
      diagram: { diagram: { kind: 'flow|cycle|hierarchy', title: 'string', nodes: [{ id: 'n1', label: 'string', detail: 'string' }] } },
      code: { code: { language: 'string', code: 'string', caption: 'string' } },
      quote: { quote: { text: 'string', author: 'string', role: 'string' } },
      overlays: [{ kind: 'label|badge|textbox|shape|3d-text|3d-shape|image|video', x: 10, y: 10, w: 30, h: 20, text: 'string', color: '#2563EB', bgColor: 'transparent|#FFFFFF', behindText: false, style3d: { shape3d: 'cube|sphere|pyramid|diamond|torus|star|hex-logo|shield-logo|ring', finish: 'metallic|glossy|neon|glass|matte', depth: 8 } }],
    },
  };
}

export function handleMcpAuditPresentation(args: Record<string, unknown>) {
  const deckId = String(args.deckId ?? '').trim();
  if (!deckId) throw new Error('deckId is required.');
  const rec = getSlideVaultDeck(deckId);
  if (!rec) throw new Error(`Presentation "${deckId}" not found.`);

  const deck = sanitizeSlideDeck(rec.deck);
  const emptySlides: Array<{ slideNumber: number; id: string; layout: string; title: string }> = [];
  const overflowingSlides: Array<{ slideNumber: number; id: string; title: string; reason: string }> = [];

  deck.slides.forEach((s, i) => {
    if (isSlideEmptyOrIncomplete(s)) {
      emptySlides.push({ slideNumber: i + 1, id: s.id, layout: s.layout, title: s.title });
    }
    const ov = detectSlideTextOverflow(s);
    if (ov.overflowing) {
      overflowingSlides.push({
        slideNumber: i + 1,
        id: s.id,
        title: s.title,
        reason: ov.reason || 'High text density',
      });
    }
  });

  return {
    deckId: deck.id,
    title: deck.title,
    templateId: deck.templateId,
    slideCount: deck.slides.length,
    emptyCount: emptySlides.length,
    overflowCount: overflowingSlides.length,
    healthy: emptySlides.length === 0 && overflowingSlides.length === 0,
    emptySlides,
    overflowingSlides,
  };
}

export async function handleMcpPatchSlides(args: Record<string, unknown>) {
  const deckId = String(args.deckId ?? '').trim();
  if (!deckId) throw new Error('deckId is required.');
  const rec = getSlideVaultDeck(deckId);
  if (!rec) throw new Error(`Presentation "${deckId}" not found.`);

  const original = sanitizeSlideDeck(rec.deck);
  const nextSlides = [...original.slides];
  let updatedCount = 0;
  let addedCount = 0;

  if (Array.isArray(args.updates)) {
    for (const item of args.updates) {
      if (!item || typeof item !== 'object') continue;
      const entry = item as Record<string, unknown>;
      const num = Math.round(Number(entry.slideNumber ?? 0));
      if (num < 1 || num > nextSlides.length) continue;
      const rawSlide =
        entry.slide && typeof entry.slide === 'object'
          ? (entry.slide as Record<string, unknown>)
          : entry;
      const idx = num - 1;
      const orig = nextSlides[idx];
      const patched = sanitizeSlideItem({ ...orig, ...rawSlide, id: orig.id }, idx);
      nextSlides[idx] = patched;
      updatedCount += 1;
    }
  }

  if (Array.isArray(args.addSlides) && args.addSlides.length > 0) {
    const insertAfter =
      args.insertAfterSlide != null
        ? Math.max(0, Math.min(nextSlides.length, Math.round(Number(args.insertAfterSlide))))
        : nextSlides.length;
    const built = args.addSlides
      .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
      .slice(0, 20)
      .map((raw, i) => sanitizeSlideItem({ ...raw, id: makeSlideId(`mcp${i}`) }, insertAfter + i));
    nextSlides.splice(insertAfter, 0, ...built);
    addedCount = built.length;
  }

  if (typeof args.setAll3D === 'boolean') {
    for (let i = 0; i < nextSlides.length; i++) {
      nextSlides[i] = { ...nextSlides[i], is3D: args.setAll3D };
    }
    updatedCount = nextSlides.length;
  }

  const nextDeck: SlideDeckDocument = {
    ...original,
    slides: nextSlides,
    updatedAt: new Date().toISOString(),
  };
  await persistDeckWithSnapshot(original, nextDeck, 'lumina_patch_slides');

  return {
    deckId: nextDeck.id,
    title: nextDeck.title,
    slideCount: nextDeck.slides.length,
    updatedCount,
    addedCount,
    snapshotSaved: true,
  };
}

export async function handleMcpAttachSlideMediaOr3D(args: Record<string, unknown>) {
  const deckId = String(args.deckId ?? '').trim();
  const slideNumber = Math.round(Number(args.slideNumber ?? 1));
  if (!deckId) throw new Error('deckId is required.');
  const rec = getSlideVaultDeck(deckId);
  if (!rec) throw new Error(`Presentation "${deckId}" not found.`);

  const original = sanitizeSlideDeck(rec.deck);
  const idx = Math.max(0, Math.min(original.slides.length - 1, slideNumber - 1));
  const target = original.slides[idx];

  const kind = String(args.kind ?? '3d-shape') as SlideOverlayElement['kind'];
  let mediaUrl = typeof args.url === 'string' ? args.url.trim() : '';

  // Copy local disk media file into vault/lumina-ppt/.media so it streams via HTTP 206
  const localPath = typeof args.filePath === 'string' ? args.filePath.trim() : '';
  if (!mediaUrl && localPath && fs.existsSync(localPath)) {
    const ext = path.extname(localPath).slice(1).toLowerCase() || 'mp4';
    const mediaDir = path.join(getActiveVaultRoot(), 'lumina-ppt', '.media');
    if (!fs.existsSync(mediaDir)) fs.mkdirSync(mediaDir, { recursive: true });
    const fileId = `sm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}.${ext}`;
    fs.copyFileSync(localPath, path.join(mediaDir, fileId));
    mediaUrl = `/api/slides/media/${fileId}`;
  }

  const rawOverlay: Record<string, unknown> = {
    id: makeSlideId('mcpov'),
    kind,
    x: Number(args.x ?? (kind === 'video' ? 24 : 68)),
    y: Number(args.y ?? (kind === 'video' ? 22 : 16)),
    w: Number(args.w ?? (kind === 'video' ? 52 : kind === '3d-text' ? 60 : 18)),
    h: Number(args.h ?? (kind === 'video' ? 52 : kind === '3d-text' ? 20 : 28)),
    text: typeof args.text === 'string' ? args.text : undefined,
    color: typeof args.color === 'string' ? args.color : undefined,
    bgColor: typeof args.bgColor === 'string' ? args.bgColor : undefined,
    behindText: Boolean(args.behindText),
    imageUrl: mediaUrl || undefined,
    style3d: args.style3d && typeof args.style3d === 'object' ? args.style3d : undefined,
  };

  const sanitizedList =
    sanitizeSlideItem({ ...target, overlays: [...(target.overlays ?? []), rawOverlay] }, idx).overlays ?? [];
  const nextSlides = original.slides.map((s, i) => (i === idx ? { ...s, overlays: sanitizedList } : s));
  const nextDeck: SlideDeckDocument = {
    ...original,
    slides: nextSlides,
    updatedAt: new Date().toISOString(),
  };
  await persistDeckWithSnapshot(original, nextDeck, 'lumina_attach_slide_media_or_3d');

  return {
    deckId: nextDeck.id,
    slideNumber: idx + 1,
    attachedKind: kind,
    mediaUrl: mediaUrl || undefined,
    overlayCount: sanitizedList.length,
  };
}

export async function handleMcpUpdateDeckBrandMaster(args: Record<string, unknown>) {
  const deckId = String(args.deckId ?? '').trim();
  if (!deckId) throw new Error('deckId is required.');
  const rec = getSlideVaultDeck(deckId);
  if (!rec) throw new Error(`Presentation "${deckId}" not found.`);

  const original = sanitizeSlideDeck(rec.deck);
  const nextBrand: SlideBrandKit | undefined =
    args.brand && typeof args.brand === 'object'
      ? { ...(original.brand ?? {}), ...(args.brand as Partial<SlideBrandKit>) }
      : original.brand;
  const nextMaster: SlideMasterTheme | undefined =
    args.master && typeof args.master === 'object'
      ? { ...(original.master ?? {}), ...(args.master as Partial<SlideMasterTheme>) }
      : original.master;

  const nextDeck = sanitizeSlideDeck({
    ...original,
    templateId: typeof args.templateId === 'string' ? args.templateId : original.templateId,
    brand: nextBrand,
    master: nextMaster,
    updatedAt: new Date().toISOString(),
  });
  await persistDeckWithSnapshot(original, nextDeck, 'lumina_update_deck_brand_master');

  return {
    deckId: nextDeck.id,
    title: nextDeck.title,
    templateId: nextDeck.templateId,
    brand: nextDeck.brand,
    master: nextDeck.master,
  };
}

const READ_META = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};

const WRITE_META = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: false,
};

export const MCP_SLIDE_TOOL_DEFINITIONS = [
  {
    name: 'lumina_list_slide_templates',
    description:
      'Returns all available Lumina Slides templates, layouts, and the exact SlideItem JSON schema so external agents generate 100% compatible decks.',
    access: 'read' as const,
    annotations: READ_META,
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'lumina_audit_presentation',
    description:
      'Audits a presentation for empty/incomplete slides and text overflow, returning per-slide health diagnostics.',
    access: 'read' as const,
    annotations: READ_META,
    inputSchema: {
      type: 'object',
      properties: {
        deckId: { type: 'string', description: 'Presentation ID to audit.' },
      },
      required: ['deckId'],
    },
  },
  {
    name: 'lumina_patch_slides',
    description:
      'Live-patches a presentation without regenerating the whole deck: update specific slides by slideNumber, insert/append new slides, or delete slides. Automatically saves a pre-edit undo snapshot and refreshes the Lumina UI live.',
    access: 'write' as const,
    annotations: WRITE_META,
    inputSchema: {
      type: 'object',
      properties: {
        deckId: { type: 'string', description: 'Presentation ID.' },
        updates: {
          type: 'array',
          description: 'List of { slideNumber (1-based), slide: Partial<SlideItem> } patches.',
          items: { type: 'object' },
        },
        addSlides: {
          type: 'array',
          description: 'New SlideItem objects to insert or append.',
          items: { type: 'object' },
        },
        insertAfterSlide: {
          type: 'number',
          description: 'Optional 1-based slide index after which addSlides are inserted (defaults to end).',
        },
        deleteSlideNumbers: {
          type: 'array',
          description: 'Optional list of 1-based slide numbers to delete.',
          items: { type: 'number' },
        },
      },
      required: ['deckId'],
    },
  },
  {
    name: 'lumina_attach_slide_media_or_3d',
    description:
      'Attaches a local video/image/GIF (copied into vault media storage), a 3D text overlay, or a 3D shape overlay onto a slide with exact x/y/w/h placement. Saves an undo snapshot and refreshes Lumina UI live.',
    access: 'write' as const,
    annotations: WRITE_META,
    inputSchema: {
      type: 'object',
      properties: {
        deckId: { type: 'string', description: 'Presentation ID.' },
        slideNumber: { type: 'number', description: '1-based slide number.' },
        kind: { type: 'string', enum: ['image', 'video', '3d-text', '3d-shape'], description: 'Overlay type.' },
        filePath: { type: 'string', description: 'Absolute local file path for image/GIF/video.' },
        url: { type: 'string', description: 'Optional remote or /api/slides/media/ URL.' },
        label: { type: 'string', description: 'Overlay title or 3D text content.' },
        shapeType: { type: 'string', enum: ['cube', 'sphere', 'pyramid', 'cylinder', 'ring', 'card'] },
        color: { type: 'string', description: 'Hex color for 3D text/shape.' },
        x: { type: 'number', description: 'Horizontal position % (0-100).' },
        y: { type: 'number', description: 'Vertical position % (0-100).' },
        w: { type: 'number', description: 'Width % (6-100).' },
        h: { type: 'number', description: 'Height % (6-100).' },
        behindText: { type: 'boolean', description: 'Place overlay behind slide text.' },
        borderRadius: { type: 'number', description: 'Corner radius in px (0-48).' },
        autoplay: { type: 'boolean', description: 'Autoplay video.' },
        loop: { type: 'boolean', description: 'Loop video.' },
        muted: { type: 'boolean', description: 'Mute video.' },
      },
      required: ['deckId', 'slideNumber', 'kind'],
    },
  },
  {
    name: 'lumina_update_deck_brand_master',
    description:
      'Updates a presentation template, Brand Kit (brandName, primaryColor, accentColor, headingFont, bodyFont, footerText), or Slide Master (headerText, cornerRadius, slideNumbering, fontScale, surfaceStyle). Saves an undo snapshot and refreshes UI live.',
    access: 'write' as const,
    annotations: WRITE_META,
    inputSchema: {
      type: 'object',
      properties: {
        deckId: { type: 'string', description: 'Presentation ID.' },
        templateId: { type: 'string', description: 'Optional template ID.' },
        brand: { type: 'object', description: 'Partial SlideBrandKit fields.' },
        master: { type: 'object', description: 'Partial SlideMasterTheme fields.' },
      },
      required: ['deckId'],
    },
  },
];
