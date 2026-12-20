/**
 * Lumina Model Context Protocol (MCP) Server
 * Spec-compliant JSON-RPC 2.0 MCP endpoint over loopback HTTP so Codex, Claude,
 * and Antigravity can inspect and create Canvas diagrams, 3D scenes, and full
 * illustrated PowerPoint (.pptx) presentations in the local Lumina vault.
 *
 * Strictly enforces the persisted Read vs. Read & Write permission gate from
 * OS app-data settings.json (never localStorage).
 *
 * Module guideline: Keep this file focused and strictly under 700 lines of code.
 */

import fs from 'node:fs';
import path from 'node:path';
import { getAppSettings } from './appSettingsStore.ts';
import { getVaultTree } from './drawVaultService.ts';
import {
  deleteSlideVaultDeck,
  getSlideVaultDeck,
  listSlideVaultDecks,
  saveSlideVaultDeck,
} from './slideVaultStore.ts';
import {
  removeSlideDeckFromWorkspace,
  syncSlideDeckToWorkspace,
} from './slideWorkspaceService.ts';
import { buildPptxArchiveBytes } from '../lumina-slides/utils/slidePptxExporter.ts';
import { maybeBuildVaultAssetFromPrompt } from '../lumina-agent/luminaAgentCanvasBuilder.ts';
import {
  generateSlideDeckWithAgent,
  generateSlideImageWithAgent,
  updateSlideDeckWithAgent,
} from '../lumina-agent/luminaAgentSlides.ts';
import type { SlideImagePosition, SlideTemplateId } from '../lumina-slides/slideTypes.ts';

export interface McpToolDefinition {
  name: string;
  description: string;
  access: 'read' | 'write';
  inputSchema: Record<string, unknown>;
}

const MCP_PROTOCOL_VERSION = '2025-03-26';

export const LUMINA_MCP_TOOLS: McpToolDefinition[] = [
  {
    name: 'lumina_get_vault_info',
    description: 'Returns the active Lumina Chatbot vault path, asset counts, and MCP permission mode.',
    access: 'read',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'lumina_list_vault_files',
    description: 'Lists Canvas (.lumina.json) and 3D Studio (.lumina3d.json) files in the local vault.',
    access: 'read',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'lumina_list_presentations',
    description: 'Lists all presentations stored in the local Slides Vault.',
    access: 'read',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'lumina_get_presentation',
    description: 'Reads the full slide-by-slide outline, content, image status, and speaker notes of a presentation.',
    access: 'read',
    inputSchema: {
      type: 'object',
      properties: {
        deckId: { type: 'string', description: 'ID of the presentation from lumina_list_presentations.' },
      },
      required: ['deckId'],
    },
  },
  {
    name: 'lumina_create_canvas',
    description: 'Creates a new Canvas flowchart/diagram (.lumina.json) in the local vault. Requires Read & Write.',
    access: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        prompt: { type: 'string', description: 'Diagram or flowchart description.' },
      },
      required: ['prompt'],
    },
  },
  {
    name: 'lumina_create_3d_scene',
    description: 'Creates a new 3D scene (.lumina3d.json) in the local vault. Requires Read & Write.',
    access: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        prompt: { type: 'string', description: '3D scene or model description.' },
      },
      required: ['prompt'],
    },
  },
  {
    name: 'lumina_create_presentation',
    description:
      'ALWAYS use this native tool to create presentations inside Lumina Chatbot (do NOT install pptxgenjs or run external scripts). Generates an accurate, illustrated deck directly in Lumina\'s Presentations sidebar and writes a Microsoft PowerPoint-validated .pptx into the active vault. Requires Read & Write.',
    access: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        prompt: { type: 'string', description: 'Topic, goal, audience, and style instructions.' },
        slideCount: { type: 'number', description: 'Exact number of slides (3 to 20, default 8).' },
        templateId: { type: 'string', description: 'Optional template ID (e.g. atelier-espresso, arctic-glass, botanical-sage).' },
      },
      required: ['prompt'],
    },
  },
  {
    name: 'lumina_update_presentation',
    description:
      'Updates an existing presentation by ID: edit slides, add new on-topic slides, insert quiz/role-play slides, delete, duplicate, or reorder. Requires Read & Write.',
    access: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        deckId: { type: 'string', description: 'Presentation ID.' },
        instruction: { type: 'string', description: 'What to update, add, insert, delete, or reorder.' },
        slideNumber: { type: 'number', description: 'Optional 1-based target slide number.' },
        scope: { type: 'string', enum: ['single', 'all'], description: 'Target one slide or the whole deck (default all).' },
      },
      required: ['deckId', 'instruction'],
    },
  },
  {
    name: 'lumina_add_slide_image',
    description:
      'Generates or fetches a visual image and attaches it to a specific slide, then updates the workspace .pptx. Requires Read & Write.',
    access: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        deckId: { type: 'string', description: 'Presentation ID.' },
        slideNumber: { type: 'number', description: '1-based slide number to add the image to.' },
        prompt: { type: 'string', description: 'Optional image description (defaults to slide title/topic).' },
        position: { type: 'string', enum: ['right', 'left', 'background'], description: 'Image placement (default right).' },
      },
      required: ['deckId', 'slideNumber'],
    },
  },
  {
    name: 'lumina_export_presentation',
    description:
      'Exports a presentation as a strictly validated Microsoft PowerPoint (.pptx) file into the vault Presentations/ folder (or optional outputPath). Requires Read & Write.',
    access: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        deckId: { type: 'string', description: 'Presentation ID.' },
        outputPath: { type: 'string', description: 'Optional absolute .pptx path.' },
      },
      required: ['deckId'],
    },
  },
  {
    name: 'lumina_delete_presentation',
    description: 'Deletes a presentation from Slides Vault and removes its workspace .pptx file. Requires Read & Write.',
    access: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        deckId: { type: 'string', description: 'Presentation ID to delete.' },
      },
      required: ['deckId'],
    },
  },
];

export function getMcpClientConfigs(endpointUrl = 'http://127.0.0.1:3000/api/mcp') {
  const settings = getAppSettings();
  const mode = settings.mcpConfig?.mode ?? 'read';
  return {
    endpoint: endpointUrl,
    enabled: settings.mcpConfig?.enabled !== false,
    mode,
    toolsCount: {
      read: LUMINA_MCP_TOOLS.filter((t) => t.access === 'read').length,
      write: LUMINA_MCP_TOOLS.filter((t) => t.access === 'write').length,
    },
    tools: LUMINA_MCP_TOOLS.map((t) => ({ name: t.name, access: t.access })),
    configs: {
      codex: `[mcp_servers.lumina-chatbot]\nurl = "${endpointUrl}"\nenabled = true\n`,
      claude: JSON.stringify(
        { mcpServers: { 'lumina-chatbot': { type: 'http', url: endpointUrl } } },
        null,
        2
      ),
      antigravity: JSON.stringify(
        { mcpServers: { 'lumina-chatbot': { serverUrl: endpointUrl } } },
        null,
        2
      ),
    },
  };
}

function jsonRpcOk(id: unknown, result: unknown) {
  return { jsonrpc: '2.0', id: id ?? null, result };
}

function jsonRpcError(id: unknown, code: number, message: string) {
  return { jsonrpc: '2.0', id: id ?? null, error: { code, message } };
}

function textResult(data: unknown) {
  return {
    content: [{ type: 'text', text: typeof data === 'string' ? data : JSON.stringify(data, null, 2) }],
  };
}

export async function handleMcpJsonRpc(body: unknown): Promise<Record<string, unknown>> {
  const req = (body && typeof body === 'object' ? body : {}) as {
    jsonrpc?: string;
    id?: unknown;
    method?: string;
    params?: Record<string, unknown>;
  };

  const settings = getAppSettings();
  const mcp = settings.mcpConfig ?? {
    enabled: true,
    mode: 'read' as const,
    apps: { codex: false, claude: false, antigravity: false },
  };

  if (!mcp.enabled) {
    return jsonRpcError(req.id, -32001, 'Lumina MCP server is disabled. Enable it in Settings -> Apps (MCP).');
  }

  switch (req.method) {
    case 'initialize':
      return jsonRpcOk(req.id, {
        protocolVersion: MCP_PROTOCOL_VERSION,
        capabilities: { tools: { listChanged: true } },
        serverInfo: { name: 'lumina-chatbot', version: '2.1.5' },
      });

    case 'notifications/initialized':
    case 'ping':
      return jsonRpcOk(req.id, {});

    case 'tools/list': {
      const visible = LUMINA_MCP_TOOLS.filter(
        (t) => mcp.mode === 'read-write' || t.access === 'read'
      ).map(({ name, description, inputSchema }) => ({ name, description, inputSchema }));
      return jsonRpcOk(req.id, { tools: visible });
    }

    case 'tools/call': {
      const toolName = String(req.params?.name ?? '');
      const args = (req.params?.arguments && typeof req.params.arguments === 'object'
        ? req.params.arguments
        : {}) as Record<string, unknown>;

      const def = LUMINA_MCP_TOOLS.find((t) => t.name === toolName);
      if (!def) return jsonRpcError(req.id, -32602, `Unknown MCP tool: ${toolName}`);
      if (def.access === 'write' && mcp.mode !== 'read-write') {
        return jsonRpcError(
          req.id,
          -32003,
          `Tool "${toolName}" requires Read & Write mode. Switch permissions in Settings -> Apps (MCP).`
        );
      }

      try {
        if (toolName === 'lumina_get_vault_info') {
          const tree = getVaultTree();
          const decks = listSlideVaultDecks();
          return jsonRpcOk(
            req.id,
            textResult({
              vaultRoot: tree.vaultRoot,
              displayRoot: tree.displayRoot,
              mode: mcp.mode,
              canvasFiles: tree.files.filter((f) => f.format !== 'lumina3d').length,
              studio3dFiles: tree.files.filter((f) => f.format === 'lumina3d').length,
              presentations: decks.length,
            })
          );
        }

        if (toolName === 'lumina_list_vault_files') {
          const tree = getVaultTree();
          return jsonRpcOk(
            req.id,
            textResult({
              files: tree.files.map((f) => ({
                name: f.name,
                displayName: f.displayName,
                relativePath: f.relativePath,
                format: f.format,
                updatedAt: f.updatedAt,
              })),
            })
          );
        }

        if (toolName === 'lumina_list_presentations') {
          const decks = listSlideVaultDecks();
          return jsonRpcOk(
            req.id,
            textResult({
              presentations: decks.map((d) => ({
                id: d.id,
                title: d.title,
                slideCount: d.slideCount,
                templateId: d.templateId,
                updatedAt: d.updatedAt,
              })),
            })
          );
        }

        if (toolName === 'lumina_get_presentation') {
          const deckId = String(args.deckId ?? '').trim();
          if (!deckId) return jsonRpcError(req.id, -32602, 'deckId is required.');
          const full = getSlideVaultDeck(deckId);
          if (!full) return jsonRpcError(req.id, -32602, `Presentation not found: ${deckId}`);
          return jsonRpcOk(
            req.id,
            textResult({
              id: full.deck.id,
              title: full.deck.title,
              subtitle: full.deck.subtitle,
              templateId: full.deck.templateId,
              slides: full.deck.slides.map((s, idx) => ({
                slideNumber: idx + 1,
                id: s.id,
                layout: s.layout,
                title: s.title,
                subtitle: s.subtitle,
                bullets: s.bullets,
                hasImage: Boolean(s.image?.url),
                notes: s.notes,
              })),
            })
          );
        }

        if (toolName === 'lumina_create_canvas') {
          const prompt = String(args.prompt ?? '').trim();
          if (!prompt) return jsonRpcError(req.id, -32602, 'prompt is required.');
          const created = maybeBuildVaultAssetFromPrompt(
            /\b(diagram|canvas|flowchart|chart)\b/i.test(prompt) ? prompt : `create a canvas diagram of ${prompt}`
          );
          if (!created) return jsonRpcError(req.id, -32000, 'Could not build canvas diagram.');
          return jsonRpcOk(req.id, textResult(created));
        }

        if (toolName === 'lumina_create_3d_scene') {
          const prompt = String(args.prompt ?? '').trim();
          if (!prompt) return jsonRpcError(req.id, -32602, 'prompt is required.');
          const created = maybeBuildVaultAssetFromPrompt(
            /\b(3d|scene|model)\b/i.test(prompt) ? prompt : `create a 3d scene of ${prompt}`
          );
          if (!created) return jsonRpcError(req.id, -32000, 'Could not build 3D scene.');
          return jsonRpcOk(req.id, textResult(created));
        }

        if (toolName === 'lumina_create_presentation') {
          const prompt = String(args.prompt ?? '').trim();
          if (!prompt) return jsonRpcError(req.id, -32602, 'prompt is required.');
          const slideCount = Math.max(3, Math.min(20, Number(args.slideCount) || 8));
          const templateId =
            typeof args.templateId === 'string' && args.templateId.trim()
              ? (args.templateId.trim() as SlideTemplateId)
              : undefined;
          const generated = await generateSlideDeckWithAgent({
            prompt,
            slideCount,
            templateId,
            provider: settings.selectedProvider,
            model: settings.selectedModel,
          });
          const saved = saveSlideVaultDeck(generated.deck);
          const ws = await syncSlideDeckToWorkspace(saved.deck).catch(() => null);
          return jsonRpcOk(
            req.id,
            textResult({
              id: saved.deck.id,
              title: saved.deck.title,
              templateId: saved.deck.templateId,
              slideCount: saved.deck.slides.length,
              pptxPath: ws?.absPath,
              visibleInApp: 'Lumina Chatbot -> Presentations sidebar',
              engine: generated.engine,
            })
          );
        }

        if (toolName === 'lumina_update_presentation') {
          const deckId = String(args.deckId ?? '').trim();
          const instruction = String(args.instruction ?? '').trim();
          if (!deckId || !instruction) {
            return jsonRpcError(req.id, -32602, 'deckId and instruction are required.');
          }
          const full = getSlideVaultDeck(deckId);
          if (!full) return jsonRpcError(req.id, -32602, `Presentation not found: ${deckId}`);
          const slideIdx =
            typeof args.slideNumber === 'number'
              ? Math.max(0, Math.min(full.deck.slides.length - 1, Math.floor(args.slideNumber) - 1))
              : 0;
          const scope = args.scope === 'single' ? 'single' : 'all';
          const updated = await updateSlideDeckWithAgent({
            deck: full.deck,
            instruction,
            scope,
            activeSlideIndex: slideIdx,
            provider: settings.selectedProvider,
            model: settings.selectedModel,
          });
          const saved = saveSlideVaultDeck(updated.deck);
          const ws = await syncSlideDeckToWorkspace(saved.deck).catch(() => null);
          return jsonRpcOk(
            req.id,
            textResult({
              id: saved.deck.id,
              title: saved.deck.title,
              slideCount: saved.deck.slides.length,
              summary: updated.summary,
              pptxPath: ws?.absPath,
            })
          );
        }

        if (toolName === 'lumina_add_slide_image') {
          const deckId = String(args.deckId ?? '').trim();
          const slideNumber = Number(args.slideNumber) || 1;
          if (!deckId) return jsonRpcError(req.id, -32602, 'deckId is required.');
          const full = getSlideVaultDeck(deckId);
          if (!full) return jsonRpcError(req.id, -32602, `Presentation not found: ${deckId}`);
          const slideIdx = Math.max(0, Math.min(full.deck.slides.length - 1, Math.floor(slideNumber) - 1));
          const targetSlide = full.deck.slides[slideIdx];
          const prompt =
            typeof args.prompt === 'string' && args.prompt.trim()
              ? args.prompt.trim()
              : `${targetSlide.title} — ${full.deck.title}`;
          const position: SlideImagePosition =
            args.position === 'left' || args.position === 'background' ? args.position : 'right';

          const img = await generateSlideImageWithAgent({
            prompt,
            templateId: full.deck.templateId,
            provider: settings.selectedProvider,
            model: settings.selectedModel,
          });
          const nextSlides = full.deck.slides.map((s, i) =>
            i === slideIdx
              ? { ...s, image: { url: img.url, alt: img.alt || targetSlide.title, position } }
              : s
          );
          const saved = saveSlideVaultDeck({
            ...full.deck,
            slides: nextSlides,
            updatedAt: new Date().toISOString(),
          });
          const ws = await syncSlideDeckToWorkspace(saved.deck).catch(() => null);
          return jsonRpcOk(
            req.id,
            textResult({
              id: saved.deck.id,
              slideNumber: slideIdx + 1,
              position,
              alt: img.alt,
              engine: img.engine,
              pptxPath: ws?.absPath,
            })
          );
        }

        if (toolName === 'lumina_export_presentation') {
          const deckId = String(args.deckId ?? '').trim();
          if (!deckId) return jsonRpcError(req.id, -32602, 'deckId is required.');
          const full = getSlideVaultDeck(deckId);
          if (!full) return jsonRpcError(req.id, -32602, `Presentation not found: ${deckId}`);

          if (typeof args.outputPath === 'string' && args.outputPath.trim()) {
            const target = path.resolve(args.outputPath.trim());
            const finalPath = target.toLowerCase().endsWith('.pptx') ? target : `${target}.pptx`;
            const bytes = await buildPptxArchiveBytes(full.deck);
            fs.mkdirSync(path.dirname(finalPath), { recursive: true });
            fs.writeFileSync(finalPath, Buffer.from(bytes));
            return jsonRpcOk(
              req.id,
              textResult({ id: deckId, path: finalPath, bytes: bytes.byteLength, slides: full.deck.slides.length })
            );
          }

          const ws = await syncSlideDeckToWorkspace(full.deck);
          return jsonRpcOk(
            req.id,
            textResult({ id: deckId, path: ws.absPath, fileName: ws.fileName, slides: full.deck.slides.length })
          );
        }

        if (toolName === 'lumina_delete_presentation') {
          const deckId = String(args.deckId ?? '').trim();
          if (!deckId) return jsonRpcError(req.id, -32602, 'deckId is required.');
          const deleted = deleteSlideVaultDeck(deckId);
          removeSlideDeckFromWorkspace(deckId);
          return jsonRpcOk(req.id, textResult({ id: deckId, deleted }));
        }

        return jsonRpcError(req.id, -32601, `Unhandled tool: ${toolName}`);
      } catch (err) {
        return jsonRpcError(
          req.id,
          -32000,
          err instanceof Error ? err.message : 'MCP tool execution failed.'
        );
      }
    }

    default:
      return jsonRpcError(req.id, -32601, `Method not found: ${String(req.method ?? '')}`);
  }
}
