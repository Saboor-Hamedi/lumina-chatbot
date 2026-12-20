/**
 * Lumina MCP Unrestricted Workspace & High-Design Presentation Handlers
 * Handles unrestricted disk/workspace access (switching workspaces, reading/writing
 * files anywhere on disk) and high-fidelity external presentation ingestion
 * (.pptx OOXML import and direct structured slide-deck creation).
 *
 * Module guideline: Keep this file focused and strictly under 700 lines of code.
 */

import fs from 'node:fs';
import path from 'node:path';
import { getActiveVaultRoot, getVaultTree, setActiveVaultRoot } from './drawVaultService.ts';
import { listSlideVaultDecks, saveSlideVaultDeck } from './slideVaultStore.ts';
import {
  syncSlideDeckToWorkspace,
  syncUnindexedWorkspacePresentations,
} from './slideWorkspaceService.ts';
import { parsePptxBuffer } from '../lumina-agent/slideFileImporter.ts';
import {
  makeSlideId,
  sanitizeSlideDeck,
  type SlideDeckDocument,
  type SlideItem,
  type SlideLayoutId,
  type SlideTemplateId,
} from '../lumina-slides/slideTypes.ts';

const MAX_READ_BYTES = 24 * 1024 * 1024;
const MAX_WRITE_BYTES = 32 * 1024 * 1024;

/**
 * Resolves a path either as an explicit absolute path anywhere on disk OR
 * relative to the currently active Lumina workspace/vault root.
 */
function resolveUnrestrictedPath(rawPath: string): string {
  const trimmed = rawPath.trim();
  if (!trimmed) {
    throw new Error('A file or folder path is required.');
  }
  if (path.isAbsolute(trimmed)) {
    return path.normalize(trimmed);
  }
  return path.resolve(getActiveVaultRoot(), trimmed);
}

export function handleMcpSetWorkspace(args: Record<string, unknown>) {
  const folderPath = String(args.path ?? args.vaultPath ?? args.workspacePath ?? '').trim();
  if (!folderPath) {
    throw new Error('path is required (absolute path to the workspace folder).');
  }
  const createIfMissing = args.createIfMissing !== false;
  const tree = setActiveVaultRoot(folderPath, createIfMissing);
  const importedPresentations = syncUnindexedWorkspacePresentations();
  const decks = listSlideVaultDecks();
  return {
    vaultRoot: tree.vaultRoot,
    displayRoot: tree.displayRoot,
    canvasFiles: tree.files.filter((f) => f.format !== 'lumina3d').length,
    studio3dFiles: tree.files.filter((f) => f.format === 'lumina3d').length,
    presentations: decks.length,
    autoImportedPresentations: importedPresentations,
  };
}

export function handleMcpListDirectory(args: Record<string, unknown>) {
  const rawPath = typeof args.path === 'string' && args.path.trim() ? args.path.trim() : '';
  const targetDir = rawPath ? resolveUnrestrictedPath(rawPath) : getActiveVaultRoot();
  if (!fs.existsSync(targetDir)) {
    throw new Error(`Directory does not exist: ${targetDir}`);
  }
  const stat = fs.statSync(targetDir);
  if (!stat.isDirectory()) {
    throw new Error(`Path is not a directory: ${targetDir}`);
  }

  const maxEntries = Math.max(10, Math.min(500, Number(args.limit) || 200));
  const entries = fs.readdirSync(targetDir, { withFileTypes: true }).slice(0, maxEntries);
  return {
    directory: targetDir,
    activeWorkspace: getActiveVaultRoot(),
    entries: entries.map((entry) => {
      const fullPath = path.join(targetDir, entry.name);
      let size = 0;
      let updatedAt = 0;
      try {
        const s = fs.statSync(fullPath);
        size = s.size;
        updatedAt = Math.round(s.mtimeMs);
      } catch {
        // Best-effort stat
      }
      return {
        name: entry.name,
        path: fullPath,
        type: entry.isDirectory() ? 'directory' : 'file',
        size,
        updatedAt,
      };
    }),
  };
}

export function handleMcpReadFile(args: Record<string, unknown>) {
  const rawPath = String(args.path ?? args.filePath ?? '').trim();
  const encoding = args.encoding === 'base64' ? 'base64' : 'utf8';
  const target = resolveUnrestrictedPath(rawPath);
  if (!fs.existsSync(target)) {
    throw new Error(`File not found: ${target}`);
  }
  const stat = fs.statSync(target);
  if (stat.isDirectory()) {
    throw new Error(`Path is a directory (use lumina_list_directory instead): ${target}`);
  }
  if (stat.size > MAX_READ_BYTES) {
    throw new Error(`File exceeds ${Math.round(MAX_READ_BYTES / (1024 * 1024))} MB limit.`);
  }
  const buf = fs.readFileSync(target);
  return {
    path: target,
    size: buf.length,
    encoding,
    content: encoding === 'base64' ? buf.toString('base64') : buf.toString('utf8'),
  };
}

export function handleMcpWriteFile(args: Record<string, unknown>) {
  const rawPath = String(args.path ?? args.filePath ?? '').trim();
  const encoding = args.encoding === 'base64' ? 'base64' : 'utf8';
  const rawContent = args.content;
  if (typeof rawContent !== 'string') {
    throw new Error('content (string) is required.');
  }
  const target = resolveUnrestrictedPath(rawPath);
  const buf = encoding === 'base64' ? Buffer.from(rawContent, 'base64') : Buffer.from(rawContent, 'utf8');
  if (buf.length > MAX_WRITE_BYTES) {
    throw new Error(`Write exceeds ${Math.round(MAX_WRITE_BYTES / (1024 * 1024))} MB limit.`);
  }
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, buf);

  let autoImported = 0;
  if (/\.pptx$/i.test(target)) {
    autoImported = syncUnindexedWorkspacePresentations();
  }

  return {
    path: target,
    bytes: buf.length,
    encoding,
    autoImportedPresentations: autoImported,
  };
}

/**
 * Imports a high-design external .pptx from any disk path OR base64 payload directly
 * into Lumina Slides Vault + workspace, preserving full OOXML geometry, themes,
 * grouped shapes, gradients, tables, and embedded media 1:1.
 */
export async function handleMcpImportPresentation(args: Record<string, unknown>) {
  const rawFilePath = typeof args.filePath === 'string' && args.filePath.trim() ? args.filePath.trim() : '';
  const rawBase64 = typeof args.contentBase64 === 'string' && args.contentBase64.trim() ? args.contentBase64.trim() : '';

  let pptxBuffer: Buffer;
  let fileName: string;

  if (rawFilePath) {
    const resolved = resolveUnrestrictedPath(rawFilePath);
    if (!fs.existsSync(resolved)) {
      throw new Error(`Presentation file not found: ${resolved}`);
    }
    pptxBuffer = fs.readFileSync(resolved);
    fileName = path.basename(resolved);
  } else if (rawBase64) {
    pptxBuffer = Buffer.from(rawBase64, 'base64');
    fileName =
      typeof args.fileName === 'string' && args.fileName.trim()
        ? args.fileName.trim()
        : 'External Presentation.pptx';
  } else {
    throw new Error('Provide either filePath (path to a .pptx file) or contentBase64.');
  }

  const fallbackTitle =
    (typeof args.title === 'string' && args.title.trim()) ||
    fileName.replace(/\.pptx$/i, '').replace(/[_-]+/g, ' ').trim() ||
    'Imported Presentation';
  const templateId: SlideTemplateId =
    typeof args.templateId === 'string' && args.templateId.trim()
      ? (args.templateId.trim() as SlideTemplateId)
      : 'arctic-glass';

  const parsed = parsePptxBuffer(pptxBuffer, fallbackTitle);
  const now = new Date().toISOString();
  const richList = parsed.richSlides ?? [];
  const total = Math.max(richList.length, parsed.slides.length);

  const slides: SlideItem[] = Array.from({ length: total }, (_, idx) => {
    const rich = richList[idx];
    const simple = parsed.slides[idx];
    const defaultLayout: SlideLayoutId =
      idx === 0 ? 'title' : idx === total - 1 ? 'closing' : 'bullets';
    return {
      id: makeSlideId(`ext${idx + 1}`),
      layout: rich?.layout ?? defaultLayout,
      kicker: rich?.kicker,
      title: rich?.title || simple?.title || `Slide ${idx + 1}`,
      subtitle: rich?.subtitle,
      bullets: rich?.bullets,
      table: rich?.table,
      image: rich?.image,
      notes: rich?.notes,
      ooxmlScene: rich?.ooxmlScene,
    };
  });

  const deck = sanitizeSlideDeck(
    {
      id: makeSlideId('extdeck'),
      title:
        (typeof args.title === 'string' && args.title.trim()) ||
        parsed.title ||
        fallbackTitle,
      subtitle: `Imported from ${fileName}`,
      templateId,
      aspectRatio: '16:9',
      transition: 'fade',
      slides,
      createdAt: now,
      updatedAt: now,
    },
    fallbackTitle
  );

  const saved = saveSlideVaultDeck(deck);
  // Mirror exact original .pptx bytes into the active workspace so PowerPoint fidelity is 100% preserved
  const ws = await syncSlideDeckToWorkspace(saved.deck, pptxBuffer).catch(() => null);
  const ooxmlSlidesCount = saved.deck.slides.filter((s) => Boolean(s.ooxmlScene?.elements?.length)).length;

  return {
    id: saved.deck.id,
    title: saved.deck.title,
    slideCount: saved.deck.slides.length,
    ooxmlHighFidelitySlides: ooxmlSlidesCount,
    pptxPath: ws?.absPath,
    visibleInApp: 'Lumina Chatbot -> Presentations sidebar',
  };
}

/**
 * Accepts a complete high-design structured SlideDeckDocument JSON from an external
 * agent (Claude, Codex, Antigravity) with zero LLM rewriting, sanitizes it safely,
 * stores it in Slides Vault, and exports a clean .pptx to the active workspace.
 */
export async function handleMcpCreateStructuredPresentation(args: Record<string, unknown>) {
  const rawDeck =
    args.deck && typeof args.deck === 'object' ? (args.deck as Record<string, unknown>) : args;

  const slidesInput = Array.isArray(rawDeck.slides) ? rawDeck.slides : [];
  if (slidesInput.length === 0) {
    throw new Error('slides array with at least 1 slide is required.');
  }

  const title =
    typeof rawDeck.title === 'string' && rawDeck.title.trim()
      ? rawDeck.title.trim()
      : 'Agent Presentation';
  const now = new Date().toISOString();

  const deck: SlideDeckDocument = sanitizeSlideDeck(
    {
      ...rawDeck,
      id: typeof rawDeck.id === 'string' && rawDeck.id.trim() ? rawDeck.id.trim() : makeSlideId('mcp'),
      title,
      slides: slidesInput,
      createdAt: typeof rawDeck.createdAt === 'string' ? rawDeck.createdAt : now,
      updatedAt: now,
    },
    title
  );

  const saved = saveSlideVaultDeck(deck);
  const ws = await syncSlideDeckToWorkspace(saved.deck).catch(() => null);
  const tree = getVaultTree();

  return {
    id: saved.deck.id,
    title: saved.deck.title,
    templateId: saved.deck.templateId,
    slideCount: saved.deck.slides.length,
    workspaceRoot: tree.vaultRoot,
    pptxPath: ws?.absPath,
    visibleInApp: 'Lumina Chatbot -> Presentations sidebar',
  };
}
