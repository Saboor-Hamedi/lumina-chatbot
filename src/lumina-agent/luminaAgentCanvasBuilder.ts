import { LUMINA_VAULT_INTERNAL_FOLDER, saveVaultFile } from '../services/drawVaultService.ts';
import type { DrawElement } from '../lumina-draw/types/draw.ts';

export interface GeneratedVaultAssetResult {
  tool: 'canvas-builder' | 'studio-3d-builder';
  relativePath: string;
  absPath: string;
  displayName: string;
  promptBlock: string;
}

const CREATE_CANVAS_RE =
  /\b(?:draw|create|make|build|generate|save)\s+(?:a\s+|an\s+|me\s+a\s+|me\s+an\s+)?(?:flowchart|diagram|mind\s*map|canvas|whiteboard|architecture\s+diagram)\b/i;

const CREATE_3D_RE =
  /\b(?:create|make|build|generate|design|save)\s+(?:a\s+|an\s+|me\s+a\s+|me\s+an\s+)?(?:\w+\s+){0,3}3d\s+(?:logo|scene|model|text|title|emblem|showcase)\b/i;

function makeId(prefix: string, idx: number): string {
  return `${prefix}_${Date.now().toString(36)}_${idx}_${Math.random().toString(36).slice(2, 6)}`;
}

function cleanAssetTitle(prompt: string, fallback: string): string {
  const cleaned = prompt
    .replace(/\b(?:please|can\s+you|could\s+you|go\s+ahead\s+and)\b/gi, '')
    .replace(
      /\b(?:draw|create|make|build|generate|design|save)\s+(?:a\s+|an\s+|me\s+a\s+|me\s+an\s+)?/gi,
      ''
    )
    .replace(
      /\b(?:on\s+(?:my\s+|the\s+)?canvas|in\s+(?:my\s+|the\s+)?vault|in\s+studio\s*3d|in\s+3d\s+studio|as\s+a?\s*\.?lumina(?:3d)?\.json)\b/gi,
      ''
    )
    .replace(/\b(?:flowchart|diagram|mind\s*map|canvas|whiteboard|3d\s+logo|3d\s+scene|3d\s+model|3d\s+text|3d\s+title)\b/gi, '')
    .replace(/\b(?:of|for|about|with|saying|named|called)\b/gi, ' ')
    .replace(/["'“”]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const base = cleaned || fallback;
  return base.charAt(0).toUpperCase() + base.slice(1).slice(0, 48);
}

function inferCanvasSteps(title: string, prompt: string): string[] {
  // Check for explicit arrow chain in user prompt ("A -> B -> C")
  if (prompt.includes('->') || prompt.includes('→')) {
    const parts = prompt
      .split(/->|→/)
      .map((s) => s.replace(/^.*?(?:of|about|:)\s+/i, '').replace(/[.!?]+$/, '').trim())
      .filter((s) => s.length >= 2 && s.length <= 42);
    if (parts.length >= 2) return parts.slice(0, 8);
  }

  // Comma-separated steps after "with" or ":"
  const listMatch = prompt.match(/(?:with|steps?:|stages?:)\s+([^.!?]{6,140})/i);
  if (listMatch?.[1] && listMatch[1].includes(',')) {
    const parts = listMatch[1]
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length >= 2 && s.length <= 36);
    if (parts.length >= 2) return parts.slice(0, 8);
  }

  return [
    'Input / Start',
    `${title} Core`,
    'Process & Validate',
    'Review / Decision',
    'Final Output',
  ];
}

function buildFlowchartElements(steps: string[]): DrawElement[] {
  const now = Date.now();
  const boxW = 196;
  const boxH = 74;
  const gapX = 68;
  const startX = 80;
  const centerY = 180;
  const palette = [
    { stroke: '#2563EB', bg: '#EFF6FF' },
    { stroke: '#4F46E5', bg: '#EEF2FF' },
    { stroke: '#0284C7', bg: '#F0F9FF' },
    { stroke: '#0F766E', bg: '#F0FDFA' },
    { stroke: '#7C3AED', bg: '#F5F3FF' },
  ];

  const elements: DrawElement[] = [];
  const nodeIds: string[] = [];

  steps.forEach((label, idx) => {
    const id = makeId('node', idx);
    nodeIds.push(id);
    const colors = palette[idx % palette.length];
    const isEnd = idx === 0 || idx === steps.length - 1;
    const isDecision = /decision|check|validate|if\b|review/i.test(label) && !isEnd;
    elements.push({
      id,
      type: isDecision ? 'diamond' : isEnd ? 'pill' : 'rectangle',
      x: startX + idx * (boxW + gapX),
      y: centerY,
      width: boxW,
      height: isDecision ? boxH + 18 : boxH,
      angle: 0,
      strokeColor: colors.stroke,
      backgroundColor: colors.bg,
      fillStyle: 'solid',
      strokeWidth: 2,
      strokeStyle: 'solid',
      roughness: 0,
      roundness: 'round',
      opacity: 100,
      seed: 1000 + idx * 97,
      text: label,
      fontFamily: 'sans',
      fontSize: 16,
      textAlign: 'center',
      updatedAt: now,
    });
  });

  for (let i = 0; i < nodeIds.length - 1; i++) {
    const from = elements[i];
    const to = elements[i + 1];
    const sx = from.x + from.width;
    const sy = from.y + from.height / 2;
    const ex = to.x;
    const ey = to.y + to.height / 2;
    elements.push({
      id: makeId('arrow', i),
      type: 'arrow',
      x: sx,
      y: sy,
      width: Math.max(1, ex - sx),
      height: Math.max(1, Math.abs(ey - sy)),
      angle: 0,
      strokeColor: '#475569',
      backgroundColor: 'transparent',
      fillStyle: 'solid',
      strokeWidth: 2,
      strokeStyle: 'solid',
      roughness: 0,
      roundness: 'round',
      opacity: 100,
      seed: 2000 + i * 53,
      points: [
        { x: 0, y: 0 },
        { x: ex - sx, y: ey - sy },
      ],
      startArrowhead: 'none',
      endArrowhead: 'arrow',
      elbowed: false,
      startBinding: { elementId: from.id, focus: 0, gap: 6 },
      endBinding: { elementId: to.id, focus: Math.PI, gap: 6 },
      fontFamily: 'sans',
      fontSize: 14,
      textAlign: 'center',
      updatedAt: now,
    });
  }

  return elements;
}

function pick3DFinish(prompt: string): {
  finish: string;
  color: string;
  gradientColor: string;
  sideColor: string;
} {
  const lower = prompt.toLowerCase();
  if (/\bgold|amber|brass\b/.test(lower)) {
    return { finish: 'gold', color: '#F5C451', gradientColor: '#D98A2B', sideColor: '#8A5212' };
  }
  if (/\bchrome|silver|mirror\b/.test(lower)) {
    return { finish: 'chrome', color: '#F1F5F9', gradientColor: '#CBD5E1', sideColor: '#64748B' };
  }
  if (/\bcopper|bronze|rose\b/.test(lower)) {
    return { finish: 'copper', color: '#E69A6C', gradientColor: '#B8663B', sideColor: '#723A1C' };
  }
  if (/\bneon|cyber|glow\b/.test(lower)) {
    return { finish: 'neon', color: '#38BDF8', gradientColor: '#A855F7', sideColor: '#0EA5E9' };
  }
  if (/\bglass|crystal|ice\b/.test(lower)) {
    return { finish: 'glass', color: '#E0F2FE', gradientColor: '#7DD3FC', sideColor: '#0284C7' };
  }
  return { finish: 'gloss', color: '#F8FAFC', gradientColor: '#CBD5E1', sideColor: '#2563EB' };
}

function extract3DText(prompt: string, fallback: string): string {
  const quoted = prompt.match(/["'“”]([^"'“”]{1,20})["'“”]/);
  if (quoted?.[1]) return quoted[1].trim().toUpperCase();
  const saying = prompt.match(/\b(?:saying|text|title|word)\s+([A-Za-z0-9 &_-]{1,18})/i);
  if (saying?.[1]) return saying[1].trim().toUpperCase();
  return fallback.split(' ').slice(0, 2).join(' ').toUpperCase().slice(0, 16) || 'LUMINA';
}

/**
 * Generates and saves a `.lumina.json` 2D canvas or `.lumina3d.json` 3D scene
 * directly into `<vault>/.luminachatbot/` when requested from chat.
 */
export function maybeBuildVaultAssetFromPrompt(prompt: string): GeneratedVaultAssetResult | null {
  const trimmed = prompt.trim();
  if (!trimmed) return null;

  // 1. Direct 3D Scene / Logo creation (.lumina3d.json)
  if (CREATE_3D_RE.test(trimmed)) {
    const title = cleanAssetTitle(trimmed, 'Lumina 3D Scene');
    const displayText = extract3DText(trimmed, title);
    const mat = pick3DFinish(trimmed);
    const isDark = /\b(dark|midnight|neon|cyber|studio)\b/i.test(trimmed);

    const payload = {
      format: 'lumina-3d-canvas',
      version: 3,
      scene: {
        name: title,
        env: {
          backdrop: isDark ? 'midnight' : 'auto',
          lighting: /\bwarm|sunset|gold\b/i.test(trimmed) ? 'warm' : 'studio',
          exposure: 1.0,
          stageStyle: 'shadow',
          showGrid: true,
          showFloor: true,
          showWireframe: false,
          snapToGrid: false,
          autoSpin: false,
          motionPlaying: true,
          bloomEnabled: true,
          bloomStrength: mat.finish === 'neon' ? 0.55 : 0.28,
          bloomThreshold: 1.05,
          cameraMode: 'perspective',
          cameraFov: 38,
          fogEnabled: false,
          fogDensity: 0.045,
          envMapPreset: 'studio',
          shadingMode: 'rendered',
          timelineDuration: 5,
        },
        objects: [
          {
            id: makeId('obj3d', 1),
            kind: 'text',
            name: '3D Title',
            text: displayText,
            uppercase: true,
            fontId: 'geometric',
            color: mat.color,
            gradientColor: mat.gradientColor,
            gradientAngle: 155,
            sideColor: mat.sideColor,
            finish: mat.finish,
            metalness: mat.finish === 'chrome' || mat.finish === 'gold' || mat.finish === 'copper' ? 0.85 : 0.16,
            roughness: mat.finish === 'gloss' ? 0.1 : 0.18,
            clearcoat: 1.0,
            emissiveIntensity: mat.finish === 'neon' ? 0.9 : 0,
            position: [0, 0.72, 0],
            rotation: [0, 0, 0],
            scale: [1, 1, 1],
            depth: 0.42,
            bevelThickness: 0.055,
            bevelSize: 0.032,
            bevelSegments: 4,
            letterSpacing: 0.08,
            visible: true,
            locked: false,
          },
          {
            id: makeId('obj3d', 2),
            kind: 'emblem',
            name: 'Accent Emblem',
            emblemId: 'prism',
            color: mat.sideColor,
            gradientColor: mat.color,
            gradientAngle: 135,
            sideColor: mat.gradientColor,
            finish: mat.finish,
            metalness: 0.5,
            roughness: 0.14,
            clearcoat: 1.0,
            emissiveIntensity: mat.finish === 'neon' ? 0.65 : 0,
            position: [0, 2.05, 0.08],
            rotation: [0, 0, 0],
            scale: [0.92, 0.92, 1],
            depth: 0.34,
            bevelThickness: 0.055,
            bevelSize: 0.032,
            bevelSegments: 4,
            visible: true,
            locked: false,
          },
        ],
      },
    };

    try {
      const saved = saveVaultFile({
        folder: LUMINA_VAULT_INTERNAL_FOLDER,
        name: `${title}.lumina3d.json`,
        content: JSON.stringify(payload, null, 2),
        overwrite: false,
      });
      return {
        tool: 'studio-3d-builder',
        relativePath: saved.file.relativePath,
        absPath: saved.file.absPath,
        displayName: saved.file.displayName,
        promptBlock: [
          `3D SCENE CREATED & SAVED TO VAULT:`,
          `- File: \`${saved.file.relativePath}\``,
          `- Absolute Path: \`${saved.file.absPath}\``,
          `- Finish: ${mat.finish}, Text: "${displayText}"`,
          '- Confirm clearly to the user that the `.lumina3d.json` file was created inside `.luminachatbot/` and can be opened right from **Studio 3D**.',
        ].join('\n'),
      };
    } catch {
      return null;
    }
  }

  // 2. Direct 2D Canvas / Flowchart creation (.lumina.json)
  if (CREATE_CANVAS_RE.test(trimmed)) {
    const title = cleanAssetTitle(trimmed, 'Diagram');
    const steps = inferCanvasSteps(title, trimmed);
    const elements = buildFlowchartElements(steps);
    const scenePayload = {
      type: 'lumina-draw',
      version: 2,
      elements,
    };

    try {
      const saved = saveVaultFile({
        folder: LUMINA_VAULT_INTERNAL_FOLDER,
        name: `${title}.lumina.json`,
        content: JSON.stringify(scenePayload, null, 2),
        overwrite: false,
      });
      return {
        tool: 'canvas-builder',
        relativePath: saved.file.relativePath,
        absPath: saved.file.absPath,
        displayName: saved.file.displayName,
        promptBlock: [
          `2D CANVAS DIAGRAM CREATED & SAVED TO VAULT:`,
          `- File: \`${saved.file.relativePath}\``,
          `- Absolute Path: \`${saved.file.absPath}\``,
          `- Nodes (${steps.length}): ${steps.join(' → ')}`,
          '- Confirm clearly to the user that the `.lumina.json` canvas was created inside `.luminachatbot/` and can be opened right from **Canvas**.',
        ].join('\n'),
      };
    } catch {
      return null;
    }
  }

  return null;
}
