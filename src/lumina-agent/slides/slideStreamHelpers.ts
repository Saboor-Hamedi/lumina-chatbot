/**
 * Slide Stream Helpers
 * Pure context summarizers, Q&A intent detection, 3D Studio asset matching,
 * incremental JSON slide array parser, and system prompt builders shared by
 * the streaming inline Slide Agent.
 *
 * Module guideline: Keep this file focused and strictly under 700 lines of code.
 */

import type { SlideItem, SlideOverlayElement } from '../../lumina-slides/slideTypes.ts';
import { makeSlideId } from '../../lumina-slides/slideTypes.ts';
import type { VaultVisualAsset } from '../../services/vaultAssetsService.ts';

export const SLIDE_STREAM_JSON_MARKER = '<<<SLIDES_JSON>>>';

export const WANTS_3D_STUDIO_RE =
  /\b(3d|three[\s-]?d|3d\s*editor|3d\s*studio|3d\s*model|3d\s*text|3d\s*logo|3d\s*scene|3d\s*object|from\s+(?:the\s+)?3d)\b/i;

export function summarizeSlideForContext(slide: SlideItem, idx: number): string {
  const ooxmlText = slide.ooxmlScene
    ? slide.ooxmlScene.elements
        .map((el) =>
          el.kind === 'shape'
            ? (el.paragraphs ?? [])
                .map((p) => p.runs.map((r) => r.text).join(''))
                .join(' ')
            : el.kind === 'table'
              ? el.rows.map((r) => r.map((c) => c.text).join(' | ')).join('; ')
              : ''
        )
        .filter(Boolean)
        .join(' · ')
        .slice(0, 260)
    : '';
  const body =
    ooxmlText ||
    slide.bullets?.slice(0, 4).join(' • ') ||
    slide.subtitle ||
    slide.quote?.text ||
    '';
  return `${idx + 1}. [${slide.layout}${slide.ooxmlScene ? '/imported' : ''}] ${slide.title || 'Untitled'}${body ? ` — ${body.slice(0, 220)}` : ''}`;
}

export function isPureQuestion(instruction: string): boolean {
  const clean = instruction.trim();
  const asksQuestion =
    /^(what|why|how|who|when|where|can you explain|explain|review|critique|analyze|summarize|give me feedback|tell me|suggest|rate|check|which|list)\b/i.test(
      clean
    ) || clean.endsWith('?');
  const asksEdit =
    /\b(edit|change|update|rewrite|add|insert|bring|place|put|import|create|make|build|generate|delete|remove|split|merge|translate|convert|turn|switch|replace|fix|tighten|shorten|expand|redesign|restyle|apply|set)\b/i.test(
      clean
    );
  return asksQuestion && !asksEdit;
}

/**
 * Matches a user instruction against saved 3D Studio assets in the vault by
 * filename, scene name, or 3D text content, falling back to the newest asset.
 */
export function matchVault3DAsset(
  instruction: string,
  assets3d: VaultVisualAsset[]
): VaultVisualAsset | null {
  if (assets3d.length === 0) return null;
  const tokens = instruction
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(
      (t) =>
        t.length >= 2 &&
        ![
          'add',
          'insert',
          'bring',
          'place',
          'put',
          'import',
          'my',
          'the',
          'from',
          'our',
          '3d',
          'model',
          'models',
          'editor',
          'studio',
          'scene',
          'slide',
          'here',
          'this',
          'onto',
          'into',
          'with',
          'and',
          'for',
        ].includes(t)
    );

  if (tokens.length === 0) return assets3d[0];

  let best: VaultVisualAsset | null = null;
  let bestScore = 0;
  for (const asset of assets3d) {
    const haystack = `${asset.name} ${asset.relativePath} ${asset.objectsSummary ?? ''}`.toLowerCase();
    let score = 0;
    for (const tok of tokens) {
      if (haystack.includes(tok)) score += tok.length >= 4 ? 3 : 1;
    }
    if (score > bestScore) {
      bestScore = score;
      best = asset;
    }
  }
  return best ?? assets3d[0];
}

export function create3DModelOverlay(
  asset: VaultVisualAsset,
  existingOverlays: SlideOverlayElement[] = []
): SlideOverlayElement {
  const offset = (existingOverlays.filter((o) => o.kind === '3d-model').length % 3) * 4;
  return {
    id: makeSlideId('3d'),
    kind: '3d-model',
    x: Math.min(60, 56 - offset),
    y: Math.min(48, 22 + offset),
    w: 36,
    h: 46,
    text: asset.name,
    imageUrl: asset.thumbnail,
    vaultPath: asset.relativePath,
    opacity: 1,
  };
}

/**
 * Incrementally extracts complete JSON objects inside `"slides": [ ... ]`
 * as the LLM streams so newly written slides can render immediately on screen.
 */
export function extractCompletedArrayObjects(
  jsonTail: string,
  key = '"slides"'
): Record<string, unknown>[] {
  const keyPos = jsonTail.indexOf(key);
  if (keyPos === -1) return [];
  const arrStart = jsonTail.indexOf('[', keyPos);
  if (arrStart === -1) return [];

  const found: Record<string, unknown>[] = [];
  let depth = 0;
  let inStr = false;
  let esc = false;
  let objStart = -1;

  for (let i = arrStart + 1; i < jsonTail.length; i++) {
    const ch = jsonTail[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') {
      inStr = true;
      continue;
    }
    if (ch === '{') {
      if (depth === 0) objStart = i;
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0 && objStart !== -1) {
        const rawObj = jsonTail.slice(objStart, i + 1);
        try {
          const parsed = JSON.parse(rawObj);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            found.push(parsed as Record<string, unknown>);
          }
        } catch {
          // Wait until valid
        }
        objStart = -1;
      }
    } else if (ch === ']' && depth === 0) {
      break;
    }
  }
  return found;
}

export function buildInlineSystemPrompt(
  mode: 'qa' | 'single' | 'add' | 'range' | 'all',
  countHint?: number,
  assets3d?: VaultVisualAsset[]
): string {
  const studio3dHint =
    assets3d && assets3d.length > 0
      ? `\nAvailable 3D Studio Models in user's local vault (you may attach one to a slide by setting "vault3dAssetId": "<id>"):\n${assets3d
          .slice(0, 12)
          .map((a) => `- id="${a.id}" | name="${a.name}"${a.objectsSummary ? ` (${a.objectsSummary})` : ''}`)
          .join('\n')}`
      : '';

  if (mode === 'qa') {
    return `You are Lumina's Senior Presentation Director & Coach embedded directly inside Slides Studio.
Answer the user's question about their presentation clearly, concisely, and specifically — referencing real slide numbers and content.
Use clean plain prose or short bullet points. Do NOT output JSON.${studio3dHint}`;
  }

  const schemaDesc =
    mode === 'single'
      ? `{
  "summary": "Short 5-10 word summary",
  "slide": {
    "layout": "title|bullets|visual|chart|two-column|metrics|timeline|comparison|quote|quiz|dialogue|code|diagram|table|closing",
    "kicker": "...",
    "title": "Crisp, natural headline (max 9 words)",
    "subtitle": "...",
    "bullets": ["..."],
    "callout": "...",
    "imagePrompt": "ONLY when user asks to add/change an image",
    "imagePosition": "right|left|background|top",
    "vault3dAssetId": "OPTIONAL exact id from Available 3D Studio Models when user asks to place a 3D model/text",
    "chart": { "type": "bar|horizontal-bar|line|donut", "title": "...", "unit": "...", "data": [{ "label": "...", "value": 42 }] },
    "metrics": [{ "value": "...", "label": "...", "detail": "..." }],
    "columns": [{ "heading": "...", "points": ["..."] }],
    "timeline": [{ "phase": "...", "title": "...", "detail": "..." }],
    "comparison": { "leftHeader": "...", "rightHeader": "...", "rows": [{ "label": "...", "left": "...", "right": "..." }] },
    "quote": { "text": "...", "author": "...", "role": "..." },
    "quiz": { "question": "...", "options": ["..."], "correctIndex": 0, "explanation": "..." },
    "dialogue": { "speakerA": "...", "speakerB": "...", "context": "...", "turns": [{ "speaker": "A", "text": "..." }] },
    "code": { "language": "...", "code": "...", "caption": "..." },
    "diagram": { "kind": "flow|cycle|hierarchy", "title": "...", "nodes": [{ "id": "n1", "label": "...", "detail": "..." }] },
    "table": { "headers": ["..."], "rows": [["..."]] },
    "notes": "1-2 sentence speaker note"
  }
}`
      : mode === 'add'
        ? `{
  "summary": "Short 5-10 word summary",
  "slides": [ /* EXACTLY ${countHint ?? 1} brand-new slide objects continuing the deck's exact topic without repeating existing titles */ ]
}`
        : mode === 'range'
          ? `{
  "summary": "Short 5-10 word summary",
  "slides": [ /* updated slide objects for the requested range only */ ]
}`
          : `{
  "summary": "Short 5-12 word summary",
  "deck": {
    "title": "...",
    "subtitle": "...",
    "templateId": "...",
    "direction": "ltr|rtl",
    "language": "...",
    "audience": "...",
    "slides": [ /* complete updated slides array */ ]
  }
}`;

  return `You are Lumina's Smart Inline Presentation Agent — fast, sharp, visually disciplined, and domain-accurate like the main AI assistant.
RULES:
1. First write 1 short, natural sentence explaining what you're doing for the user (plain text, NO markdown code fences yet).
2. Immediately after that sentence, output the exact delimiter line:
${SLIDE_STREAM_JSON_MARKER}
3. Immediately after ${SLIDE_STREAM_JSON_MARKER}, output ONLY one valid JSON object matching this schema (no markdown backticks, no trailing text):
${schemaDesc}
4. Understand casual requests & fix typos automatically. Stay 100% faithful to the deck's topic, tone, and language.
5. STRICT DESIGN & ALIGNMENT DISCIPLINE:
   - Headlines ("title"): crisp 1-line phrase (max 8 words) with zero filler prefixes ("Slide 3:", "Overview of...").
   - Bullets: 3-4 bullets per slide, each <= 14 words, parallel phrasing (never walls of prose).
   - Multi-item cards ("columns", "metrics", "timeline", "comparison", "diagram", "table"): keep counts and item lengths evenly balanced across columns/cards (2 equal columns of 3-4 points, 3-4 KPIs, 3-5 timeline phases, 3-5 diagram nodes, max 5 table cols with <= 6 words per cell) so every element aligns cleanly on the 16:9 canvas and exports cleanly to PowerPoint.
   - Vary layouts across adjacent slides (choose dialogue, quiz, comparison, chart, metrics, timeline, diagram, table, visual, or code whenever fitting).
6. For RTL languages (Arabic, Persian, Hebrew, Urdu), set "direction": "rtl" and write naturally in that language.
7. Be concise and fast — populate ONLY the fields needed for each slide's layout.${studio3dHint}`;
}
