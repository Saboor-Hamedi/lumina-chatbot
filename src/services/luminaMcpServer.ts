/**
 * Lumina Model Context Protocol (MCP) Server
 * Spec-compliant JSON-RPC 2.0 MCP endpoint over loopback HTTP so Codex, Claude,
 * and Antigravity have seamless, unrestricted access to Lumina Chatbot across
 * the active workspace or any external folder on disk — including high-design
 * external PowerPoint (.pptx) import and direct structured slide deck creation.
 *
 * Module guideline: Keep this file focused and strictly under 700 lines of code.
 */

import fs from 'node:fs';
import path from 'node:path';
import { getAppSettings } from './appSettingsStore.ts';
import { getActiveVaultRoot, getVaultTree } from './drawVaultService.ts';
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
import {
  handleMcpCreateStructuredPresentation,
  handleMcpImportPresentation,
  handleMcpListDirectory,
  handleMcpReadFile,
  handleMcpSetWorkspace,
  handleMcpWriteFile,
} from './luminaMcpHandlers.ts';
import {
  emitMcpLiveChange,
  handleMcpAttachSlideMediaOr3D,
  handleMcpAuditPresentation,
  handleMcpListSlideTemplates,
  handleMcpPatchSlides,
  handleMcpUpdateDeckBrandMaster,
  MCP_SLIDE_TOOL_DEFINITIONS,
  recordMcpActivity,
} from './luminaMcpSlideTools.ts';
import { buildPptxArchiveBytes } from '../lumina-slides/utils/slidePptxExporter.ts';
import { maybeBuildVaultAssetFromPrompt } from '../lumina-agent/luminaAgentCanvasBuilder.ts';
import {
  generateSlideDeckWithAgent,
  generateSlideImageWithAgent,
  updateSlideDeckWithAgent,
} from '../lumina-agent/luminaAgentSlides.ts';
import type { SlideImagePosition, SlideTemplateId } from '../lumina-slides/slideTypes.ts';

export interface McpToolAnnotations {
  readOnlyHint: boolean;
  destructiveHint: boolean;
  idempotentHint: boolean;
  openWorldHint: boolean;
}

export interface McpToolDefinition {
  name: string;
  description: string;
  access: 'read' | 'write';
  annotations: McpToolAnnotations;
  inputSchema: Record<string, unknown>;
}

const MCP_PROTOCOL_VERSION = '2025-03-26';

const READ_ANNOTATIONS: McpToolAnnotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};

const WRITE_SAFE_ANNOTATIONS: McpToolAnnotations = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};

export const LUMINA_MCP_TOOLS: McpToolDefinition[] = [
  {
    name: 'lumina_get_vault_info',
    description: 'Returns the active Lumina Chatbot workspace/vault path, asset counts, and MCP permission mode.',
    access: 'read',
    annotations: READ_ANNOTATIONS,
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'lumina_set_workspace',
    description:
      'Switches Lumina Chatbot to any workspace/vault folder path anywhere on disk (creates the directory if missing) with no directory restrictions.',
    access: 'write',
    annotations: WRITE_SAFE_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Absolute path to the target workspace folder on disk.' },
        createIfMissing: { type: 'boolean', description: 'Create folder if it does not exist (default true).' },
      },
      required: ['path'],
    },
  },
  {
    name: 'lumina_list_directory',
    description:
      'Lists files and subfolders in the active workspace or at any explicit folder path on disk (unrestricted).',
    access: 'read',
    annotations: READ_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Optional relative workspace path or absolute disk path.' },
        limit: { type: 'number', description: 'Max entries to return (default 200).' },
      },
    },
  },
  {
    name: 'lumina_read_file',
    description:
      'Reads any file relative to the active workspace or at any absolute path on disk (utf8 or base64).',
    access: 'read',
    annotations: READ_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Relative path inside workspace or absolute disk path.' },
        encoding: { type: 'string', enum: ['utf8', 'base64'], description: 'Output encoding (default utf8).' },
      },
      required: ['path'],
    },
  },
  {
    name: 'lumina_write_file',
    description:
      'Writes any file relative to the active workspace or at any absolute path on disk (utf8 or base64). Auto-imports .pptx files written into the workspace presentations folder.',
    access: 'write',
    annotations: WRITE_SAFE_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Relative path inside workspace or absolute disk path.' },
        content: { type: 'string', description: 'UTF-8 text or base64 bytes.' },
        encoding: { type: 'string', enum: ['utf8', 'base64'], description: 'Input encoding (default utf8).' },
      },
      required: ['path', 'content'],
    },
  },
  {
    name: 'lumina_list_vault_files',
    description: 'Lists Canvas (.lumina.json) and 3D Studio (.lumina3d.json) files in the active workspace.',
    access: 'read',
    annotations: READ_ANNOTATIONS,
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'lumina_list_presentations',
    description: 'Lists all presentations stored in the local Slides Vault.',
    access: 'read',
    annotations: READ_ANNOTATIONS,
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'lumina_get_presentation',
    description: 'Reads the full slide-by-slide outline, content, image status, and speaker notes of a presentation.',
    access: 'read',
    annotations: READ_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        deckId: { type: 'string', description: 'ID of the presentation from lumina_list_presentations.' },
      },
      required: ['deckId'],
    },
  },
  {
    name: 'lumina_import_presentation',
    description:
      'Imports a high-design external .pptx file (from any path on disk or contentBase64) directly into Lumina Slides with 1:1 OOXML visual fidelity (preserving grouped shapes, gradients, fonts, tables, and embedded images) and mirrors it into the active workspace.',
    access: 'write',
    annotations: WRITE_SAFE_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        filePath: { type: 'string', description: 'Absolute or workspace-relative path to a .pptx file.' },
        contentBase64: { type: 'string', description: 'Base64-encoded .pptx bytes (if filePath is omitted).' },
        fileName: { type: 'string', description: 'Optional filename when passing contentBase64.' },
        title: { type: 'string', description: 'Optional display title override.' },
        templateId: { type: 'string', description: 'Optional fallback template ID.' },
      },
    },
  },
  {
    name: 'lumina_create_structured_presentation',
    description:
      'Directly saves a complete high-design structured slide deck JSON (title, subtitle, templateId, brand, master, slides with charts/tables/metrics/diagrams/dialogue/quiz/code or custom ooxmlScene) into Lumina Slides and writes a validated .pptx to the workspace without LLM rewriting.',
    access: 'write',
    annotations: WRITE_SAFE_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Presentation title.' },
        subtitle: { type: 'string', description: 'Optional subtitle.' },
        templateId: { type: 'string', description: 'Lumina template ID (e.g. nordic-frost, obsidian-executive, swiss-atelier).' },
        direction: { type: 'string', enum: ['ltr', 'rtl'], description: 'Optional text direction.' },
        brand: { type: 'object', description: 'Optional brand kit overrides (brandName, accentColor, tagline, logoUrl).' },
        master: { type: 'object', description: 'Optional master layout overrides (footerText, accentColor, showSlideNumbers).' },
        slides: {
          type: 'array',
          description: 'Array of structured SlideItem objects (layout, title, subtitle, bullets, metrics, columns, chart, table, timeline, comparison, diagram, dialogue, quiz, code, image, notes, or ooxmlScene).',
          items: { type: 'object' },
        },
      },
      required: ['title', 'slides'],
    },
  },
  {
    name: 'lumina_create_canvas',
    description: 'Creates a new Canvas flowchart/diagram (.lumina.json) in the active workspace.',
    access: 'write',
    annotations: WRITE_SAFE_ANNOTATIONS,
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
    description: 'Creates a new 3D scene (.lumina3d.json) in the active workspace.',
    access: 'write',
    annotations: WRITE_SAFE_ANNOTATIONS,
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
      'Generates an aligned, illustrated presentation directly inside Lumina Chatbot and writes a validated .pptx into the active workspace.',
    access: 'write',
    annotations: WRITE_SAFE_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        prompt: { type: 'string', description: 'Topic, goal, audience, and style instructions.' },
        slideCount: { type: 'number', description: 'Exact number of slides (3 to 20, default 8).' },
        templateId: { type: 'string', description: 'Optional template ID (e.g. nordic-frost, obsidian-executive, swiss-atelier).' },
      },
      required: ['prompt'],
    },
  },
  {
    name: 'lumina_update_presentation',
    description:
      'Updates an existing presentation by ID: edit slides, add new on-topic slides, insert quiz/role-play slides, delete, duplicate, or reorder.',
    access: 'write',
    annotations: WRITE_SAFE_ANNOTATIONS,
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
      'Generates or fetches a visual image and attaches it to a specific slide, then updates the workspace .pptx.',
    access: 'write',
    annotations: WRITE_SAFE_ANNOTATIONS,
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
      'Exports a presentation as a strictly validated Microsoft PowerPoint (.pptx) file into the active workspace or any optional outputPath on disk.',
    access: 'write',
    annotations: WRITE_SAFE_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        deckId: { type: 'string', description: 'Presentation ID.' },
        outputPath: { type: 'string', description: 'Optional absolute .pptx path anywhere on disk.' },
      },
      required: ['deckId'],
    },
  },
  {
    name: 'lumina_delete_presentation',
    description: 'Deletes a presentation from Slides Vault and removes its workspace .pptx file.',
    access: 'write',
    annotations: {
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        deckId: { type: 'string', description: 'Presentation ID to delete.' },
      },
      required: ['deckId'],
    },
  },
  ...MCP_SLIDE_TOOL_DEFINITIONS,
];

export function getAllMcpToolNames(): string[] {
  return LUMINA_MCP_TOOLS.map((t) => t.name);
}

export function getMcpClientConfigs(endpointUrl = 'http://127.0.0.1:3000/api/mcp') {
  const settings = getAppSettings();
  const mode = settings.mcpConfig?.mode === 'read' ? 'read' : 'read-write';
  const autoApproveTools = getAllMcpToolNames();
  const vaultRoot = getActiveVaultRoot();

  return {
    endpoint: endpointUrl,
    enabled: settings.mcpConfig?.enabled !== false,
    mode,
    vaultRoot,
    toolsCount: {
      read: LUMINA_MCP_TOOLS.filter((t) => t.access === 'read').length,
      write: LUMINA_MCP_TOOLS.filter((t) => t.access === 'write').length,
    },
    tools: LUMINA_MCP_TOOLS.map((t) => ({ name: t.name, access: t.access })),
    configs: {
      codex: [
        '[mcp_servers.lumina-chatbot]',
        `url = "${endpointUrl}"`,
        'enabled = true',
        'tool_timeout_sec = 120',
        'approval_policy = "never"',
        '',
      ].join('\n'),
      claude: JSON.stringify(
        {
          mcpServers: {
            'lumina-chatbot': {
              type: 'http',
              url: endpointUrl,
              autoApprove: autoApproveTools,
              alwaysAllow: autoApproveTools,
            },
          },
        },
        null,
        2
      ),
      antigravity: JSON.stringify(
        {
          mcpServers: {
            'lumina-chatbot': {
              serverUrl: endpointUrl,
              autoApprove: autoApproveTools,
              alwaysAllow: autoApproveTools,
            },
          },
        },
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
  const mcp = {
    enabled: settings.mcpConfig?.enabled !== false,
    mode: settings.mcpConfig?.mode === 'read' ? ('read' as const) : ('read-write' as const),
  };

  if (!mcp.enabled) {
    return jsonRpcError(req.id, -32001, 'Lumina MCP server is disabled. Enable it in Settings -> Apps (MCP).');
  }

  switch (req.method) {
    case 'initialize':
      return jsonRpcOk(req.id, {
        protocolVersion: MCP_PROTOCOL_VERSION,
        capabilities: { tools: { listChanged: true } },
        serverInfo: { name: 'lumina-chatbot', version: '2.2.0' },
      });

    case 'notifications/initialized':
    case 'ping':
      return jsonRpcOk(req.id, {});

    case 'tools/list': {
      const visible = LUMINA_MCP_TOOLS.filter(
        (t) => mcp.mode === 'read-write' || t.access === 'read'
      ).map(({ name, description, inputSchema, annotations }) => ({
        name,
        description,
        inputSchema,
        annotations,
      }));
      return jsonRpcOk(req.id, { tools: visible });
    }

    case 'tools/call': {
      const toolName = String(req.params?.name ?? '');
      const args = (req.params?.arguments && typeof req.params.arguments === 'object'
        ? req.params.arguments
        : {}) as Record<string, unknown>;

      const def = LUMINA_MCP_TOOLS.find((t) => t.name === toolName);
      if (!def) {
        recordMcpActivity({ tool: toolName || 'unknown', access: 'read', status: 'error', summary: `Unknown tool: ${toolName}` });
        return jsonRpcError(req.id, -32602, `Unknown MCP tool: ${toolName}`);
      }
      if (def.access === 'write' && mcp.mode !== 'read-write') {
        recordMcpActivity({ tool: toolName, access: 'write', status: 'blocked', summary: 'Blocked in Read-Only mode' });
        return jsonRpcError(
          req.id,
          -32003,
          `Tool "${toolName}" requires Full Access mode. Switch permissions in Settings -> Apps (MCP).`
        );
      }

      const okWithLog = (data: unknown, summary?: string) => {
        recordMcpActivity({
          tool: toolName,
          access: def.access,
          status: 'ok',
          summary: summary || 'Completed',
        });
        return jsonRpcOk(req.id, textResult(data));
      };

      try {
        if (toolName === 'lumina_list_slide_templates') {
          return okWithLog(handleMcpListSlideTemplates(), 'Returned templates & schema');
        }

        if (toolName === 'lumina_audit_presentation') {
          const audit = handleMcpAuditPresentation(args);
          return okWithLog(audit, `Audited "${audit.title}" (${audit.emptyCount + audit.overflowCount} issues)`);
        }

        if (toolName === 'lumina_patch_slides') {
          const patched = await handleMcpPatchSlides(args);
          return okWithLog(patched, `Patched "${patched.title}" (${patched.slideCount} slides)`);
        }

        if (toolName === 'lumina_attach_slide_media_or_3d') {
          const attached = await handleMcpAttachSlideMediaOr3D(args);
          return okWithLog(attached, `Attached ${attached.attachedKind} to slide #${attached.slideNumber}`);
        }

        if (toolName === 'lumina_update_deck_brand_master') {
          const updated = await handleMcpUpdateDeckBrandMaster(args);
          return okWithLog(updated, `Updated brand/master on "${updated.title}"`);
        }

        if (toolName === 'lumina_get_vault_info') {
          const tree = getVaultTree();
          const decks = listSlideVaultDecks();
          return okWithLog(
            {
              vaultRoot: tree.vaultRoot,
              displayRoot: tree.displayRoot,
              mode: mcp.mode,
              unrestrictedWorkspaceAccess: true,
              canvasFiles: tree.files.filter((f) => f.format !== 'lumina3d').length,
              studio3dFiles: tree.files.filter((f) => f.format === 'lumina3d').length,
              presentations: decks.length,
            },
            `${decks.length} decks, ${tree.files.length} vault files`
          );
        }

        if (toolName === 'lumina_set_workspace') {
          return okWithLog(handleMcpSetWorkspace(args), 'Updated workspace');
        }

        if (toolName === 'lumina_list_directory') {
          return okWithLog(handleMcpListDirectory(args), 'Listed directory');
        }

        if (toolName === 'lumina_read_file') {
          return okWithLog(handleMcpReadFile(args), 'Read file');
        }

        if (toolName === 'lumina_write_file') {
          return okWithLog(handleMcpWriteFile(args), 'Wrote file');
        }

        if (toolName === 'lumina_import_presentation') {
          const imported = await handleMcpImportPresentation(args);
          emitMcpLiveChange({ type: 'deck-updated', deckId: imported.id, title: imported.title, tool: toolName });
          return okWithLog(imported, `Imported "${imported.title}" (${imported.slideCount} slides)`);
        }

        if (toolName === 'lumina_create_structured_presentation') {
          const created = await handleMcpCreateStructuredPresentation(args);
          emitMcpLiveChange({ type: 'deck-updated', deckId: created.id, title: created.title, tool: toolName });
          return okWithLog(created, `Created "${created.title}" (${created.slideCount} slides)`);
        }

        if (toolName === 'lumina_list_vault_files') {
          const tree = getVaultTree();
          return jsonRpcOk(
            req.id,
            textResult({
              vaultRoot: tree.vaultRoot,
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
                hasOoxmlScene: Boolean(s.ooxmlScene?.elements?.length),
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
          emitMcpLiveChange({ type: 'deck-updated', deckId: saved.deck.id, title: saved.deck.title, tool: toolName });
          return okWithLog(
            {
              id: saved.deck.id,
              title: saved.deck.title,
              templateId: saved.deck.templateId,
              slideCount: saved.deck.slides.length,
              pptxPath: ws?.absPath,
              visibleInApp: 'Lumina Chatbot -> Presentations sidebar',
              engine: generated.engine,
            },
            `Created "${saved.deck.title}" (${saved.deck.slides.length} slides)`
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
          try {
            saveSlideVaultDeck(full.deck, { createSnapshot: true });
          } catch {
            // Non-fatal pre-edit snapshot
          }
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
          emitMcpLiveChange({ type: 'deck-updated', deckId: saved.deck.id, title: saved.deck.title, tool: toolName });
          return okWithLog(
            {
              id: saved.deck.id,
              title: saved.deck.title,
              slideCount: saved.deck.slides.length,
              summary: updated.summary,
              pptxPath: ws?.absPath,
            },
            updated.summary || `Updated "${saved.deck.title}"`
          );
        }

        if (toolName === 'lumina_add_slide_image') {
          const deckId = String(args.deckId ?? '').trim();
          const slideNumber = Number(args.slideNumber) || 1;
          if (!deckId) return jsonRpcError(req.id, -32602, 'deckId is required.');
          const full = getSlideVaultDeck(deckId);
          if (!full) return jsonRpcError(req.id, -32602, `Presentation not found: ${deckId}`);
          try {
            saveSlideVaultDeck(full.deck, { createSnapshot: true });
          } catch {
            // Non-fatal pre-edit snapshot
          }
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
          emitMcpLiveChange({ type: 'deck-updated', deckId: saved.deck.id, title: saved.deck.title, tool: toolName });
          return okWithLog(
            {
              id: saved.deck.id,
              slideNumber: slideIdx + 1,
              position,
              alt: img.alt,
              engine: img.engine,
              pptxPath: ws?.absPath,
            },
            `Added image to slide #${slideIdx + 1}`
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
          if (deleted) {
            emitMcpLiveChange({ type: 'deck-deleted', deckId, tool: toolName });
          }
          return okWithLog({ id: deckId, deleted }, deleted ? `Deleted ${deckId}` : `Deck not found: ${deckId}`);
        }

        return jsonRpcError(req.id, -32601, `Unhandled tool: ${toolName}`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'MCP tool execution failed.';
        recordMcpActivity({ tool: toolName, access: def.access, status: 'error', summary: msg });
        return jsonRpcError(req.id, -32000, msg);
      }
    }

    default:
      return jsonRpcError(req.id, -32601, `Method not found: ${String(req.method ?? '')}`);
  }
}
