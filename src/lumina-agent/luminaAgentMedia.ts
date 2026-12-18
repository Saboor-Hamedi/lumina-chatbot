import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { getServerGeminiClient } from '../services/embeddings.ts';
import { getAppSettings } from '../services/appSettingsStore.ts';
import type {
  AIProviderId,
  GeneratedMediaItem,
  GeneratedMediaKind,
  MediaAspectRatio,
  MediaGenerationRequest,
} from '../types/lumina.ts';

const DATA_DIR = process.env.LUMINA_DATA_DIR || process.cwd();
const MEDIA_CACHE_DIR = path.resolve(DATA_DIR, '.lumina-cache', 'media');
const SAFE_MEDIA_FILENAME = /^[a-zA-Z0-9._-]+$/;

const MIME_BY_EXT: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
};

function ensureMediaCacheDir(): void {
  if (!fs.existsSync(MEDIA_CACHE_DIR)) {
    fs.mkdirSync(MEDIA_CACHE_DIR, { recursive: true });
  }
}

function saveCachedMediaBuffer(buffer: Buffer, ext: string): { filename: string; url: string } {
  ensureMediaCacheDir();
  const safeExt = ext.startsWith('.') ? ext.toLowerCase() : `.${ext.toLowerCase()}`;
  const validExt = safeExt in MIME_BY_EXT ? safeExt : '.png';
  const id = `${Date.now().toString(36)}-${crypto.randomBytes(5).toString('hex')}`;
  const filename = `lumina-media-${id}${validExt}`;
  const dest = path.resolve(MEDIA_CACHE_DIR, filename);
  if (!dest.startsWith(MEDIA_CACHE_DIR + path.sep)) {
    throw new Error('Blocked unsafe media cache path.');
  }
  fs.writeFileSync(dest, buffer);
  return { filename, url: `/api/media/${filename}` };
}

export function getCachedMediaFile(filename: string): { filePath: string; mimeType: string } | null {
  if (!filename || !SAFE_MEDIA_FILENAME.test(filename) || filename.includes('..')) {
    return null;
  }
  const resolved = path.resolve(MEDIA_CACHE_DIR, filename);
  if (!resolved.startsWith(MEDIA_CACHE_DIR + path.sep)) {
    return null;
  }
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
    return null;
  }
  const ext = path.extname(resolved).toLowerCase();
  const mimeType = MIME_BY_EXT[ext] || 'application/octet-stream';
  return { filePath: resolved, mimeType };
}

export interface DetectedMediaIntent {
  kind: GeneratedMediaKind;
  cleanPrompt: string;
  aspectRatio: MediaAspectRatio;
  explicitSlash: boolean;
}

function detectAspectRatio(text: string, kind: GeneratedMediaKind): MediaAspectRatio {
  if (/\b9\s*:\s*16\b|\b(portrait|vertical|reel|tiktok|shorts?)\b/i.test(text)) return '9:16';
  if (/\b1\s*:\s*1\b|\b(square|avatar|icon|logo)\b/i.test(text)) return '1:1';
  if (/\b4\s*:\s*3\b|\bclassic\b/i.test(text)) return '4:3';
  if (/\b16\s*:\s*9\b|\b(widescreen|landscape|cinematic|banner|wallpaper)\b/i.test(text)) return '16:9';
  return kind === 'image' ? '1:1' : '16:9';
}

export function getDimensionsForMedia(
  kind: GeneratedMediaKind,
  aspectRatio: MediaAspectRatio
): { width: number; height: number } {
  if (kind === 'gif') {
    if (aspectRatio === '1:1') return { width: 480, height: 480 };
    if (aspectRatio === '9:16') return { width: 360, height: 640 };
    if (aspectRatio === '4:3') return { width: 520, height: 390 };
    return { width: 640, height: 360 };
  }
  if (kind === 'video') {
    if (aspectRatio === '1:1') return { width: 720, height: 720 };
    if (aspectRatio === '9:16') return { width: 540, height: 960 };
    if (aspectRatio === '4:3') return { width: 800, height: 600 };
    return { width: 960, height: 540 };
  }
  // Image
  if (aspectRatio === '16:9') return { width: 1024, height: 576 };
  if (aspectRatio === '9:16') return { width: 576, height: 1024 };
  if (aspectRatio === '4:3') return { width: 960, height: 720 };
  return { width: 896, height: 896 };
}

/**
 * Detects explicit slash commands (/image, /gif, /video) or natural-language
 * requests to generate an image, animated GIF, or video while ignoring pure
 * informational queries (e.g. "what is a gif?", "find a youtube video").
 */
export function detectMediaGenerationIntent(rawPrompt: string): DetectedMediaIntent | null {
  const trimmed = rawPrompt.trim();
  if (!trimmed) return null;

  // 1. Explicit slash commands always win
  const slashMatch = trimmed.match(/^\/(image|img|gif|video|vid)\b\s*([\s\S]*)$/i);
  if (slashMatch) {
    const cmd = slashMatch[1].toLowerCase();
    const kind: GeneratedMediaKind =
      cmd === 'gif' ? 'gif' : cmd === 'video' || cmd === 'vid' ? 'video' : 'image';
    const body = slashMatch[2].trim() || `A stunning creative ${kind}`;
    return {
      kind,
      cleanPrompt: body,
      aspectRatio: detectAspectRatio(body, kind),
      explicitSlash: true,
    };
  }

  // 2. Guard against non-generation queries (informational, search, diagrams, code-only)
  if (
    /^\s*(what|why|how|when|where|who|explain|define|compare|difference between|find|search|look up|show me youtube|watch|fetch|scrape)\b/i.test(
      trimmed
    ) &&
    !/\b(generate|create|make|render|produce|animate|design|draw)\s+(me\s+)?(an?\s+)?(new\s+)?(animated\s+)?(gif|video|clip|movie|reel|image|picture|photo|artwork|illustration|poster|animation)\b/i.test(
      trimmed
    )
  ) {
    return null;
  }

  if (/\b(mermaid|flowchart|sequence diagram|er diagram|architecture diagram|whiteboard|lumina draw)\b/i.test(trimmed)) {
    return null;
  }

  const actionVerb =
    /\b(generate|create|make|render|produce|animate|design|draw|paint|synthesize|build|craft|turn\s+.+\s+into)\b/i;
  if (!actionVerb.test(trimmed)) return null;

  const gifPattern =
    /\b(animated\s+gif|gif|looping\s+animation|motion\s+loop|cinemagraph|animated\s+loop|animation\s+gif)\b/i;
  const videoPattern =
    /\b(video|short\s+video|motion\s+video|video\s+clip|cinematic\s+clip|short\s+film|movie\s+clip|promo\s+video|timelapse\s+video|animation\s+video|reel)\b/i;
  const imagePattern =
    /\b(image|picture|photo|photograph|illustration|artwork|poster|wallpaper|banner|concept\s+art|digital\s+art|portrait|thumbnail|logo|icon|painting|scene)\b/i;

  if (gifPattern.test(trimmed)) {
    return {
      kind: 'gif',
      cleanPrompt: trimmed,
      aspectRatio: detectAspectRatio(trimmed, 'gif'),
      explicitSlash: false,
    };
  }
  if (videoPattern.test(trimmed)) {
    return {
      kind: 'video',
      cleanPrompt: trimmed,
      aspectRatio: detectAspectRatio(trimmed, 'video'),
      explicitSlash: false,
    };
  }
  if (imagePattern.test(trimmed)) {
    return {
      kind: 'image',
      cleanPrompt: trimmed,
      aspectRatio: detectAspectRatio(trimmed, 'image'),
      explicitSlash: false,
    };
  }

  return null;
}

const DISALLOWED_SCRIPT_PATTERNS: RegExp[] = [
  /\bfetch\s*\(/i,
  /\bXMLHttpRequest\b/i,
  /\bWebSocket\b/i,
  /\bEventSource\b/i,
  /\bwindow\b/i,
  /\bdocument\b/i,
  /\bglobalThis\b/i,
  /\bself\b/i,
  /\bparent\b/i,
  /\btop\b/i,
  /\bopener\b/i,
  /\beval\s*\(/i,
  /\bFunction\s*\(/i,
  /\bimportScripts\b/i,
  /\blocalStorage\b/i,
  /\bsessionStorage\b/i,
  /\bindexedDB\b/i,
  /\bcookie\b/i,
  /\bpostMessage\b/i,
  /\blocation\b/i,
  /\bnavigator\b/i,
  /\bimport\s*\(/i,
  /\brequire\s*\(/i,
  /\bprocess\b/i,
  /__proto__|constructor\s*\[|prototype\s*\[/i,
];

export function sanitizeMotionScript(rawScript: string): string | null {
  const cleaned = rawScript
    .replace(/^```(?:javascript|js|ts)?\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  if (!cleaned || cleaned.length < 40 || cleaned.length > 24000) return null;

  // Strip optional function wrapper if the model wrapped renderFrame(...)
  let body = cleaned;
  const wrapped = body.match(
    /^(?:export\s+)?function\s+renderFrame\s*\([^)]*\)\s*\{([\s\S]*)\}\s*;?$/
  );
  if (wrapped) {
    body = wrapped[1].trim();
  } else {
    const arrow = body.match(
      /^(?:const|let|var)\s+renderFrame\s*=\s*\([^)]*\)\s*=>\s*\{([\s\S]*)\}\s*;?$/
    );
    if (arrow) {
      body = arrow[1].trim();
    }
  }

  for (const forbidden of DISALLOWED_SCRIPT_PATTERNS) {
    if (forbidden.test(body)) {
      return null;
    }
  }

  // Must actually draw onto ctx
  if (!/\bctx\./.test(body)) return null;
  return body;
}

function hashPrompt(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h >>> 0);
}

/**
 * Deterministic, rich Canvas 2D visual/motion generator used when offline (Local)
 * or if an LLM returns malformed code — guarantees every provider can always
 * produce a genuinely attractive, looping animation or crisp artwork.
 */
function buildProceduralFallbackScript(
  prompt: string,
  kind: GeneratedMediaKind
): { title: string; note: string; script: string } {
  const seed = hashPrompt(prompt);
  const lower = prompt.toLowerCase();

  let theme: 'space' | 'ocean' | 'cyber' | 'sunset' | 'neural' | 'aurora' = 'aurora';
  if (/space|galaxy|cosmos|nebula|planet|star|black hole|orbit|solar|moon|rocket/i.test(lower)) {
    theme = 'space';
  } else if (/ocean|sea|wave|water|underwater|whale|coral|rain|storm/i.test(lower)) {
    theme = 'ocean';
  } else if (/cyber|neon|city|tokyo|synthwave|matrix|glitch|laser|retro|grid|futuristic/i.test(lower)) {
    theme = 'cyber';
  } else if (/sunset|sunrise|desert|mountain|fire|lava|volcano|golden|warm|autumn/i.test(lower)) {
    theme = 'sunset';
  } else if (/neural|brain|ai|network|data|dna|quantum|circuit|atom|science|graph/i.test(lower)) {
    theme = 'neural';
  }

  const palettes: Record<typeof theme, [string, string, string, string, string]> = {
    space: ['#040615', '#0D1538', '#6366F1', '#38BDF8', '#F472B6'],
    ocean: ['#021324', '#063254', '#0EA5E9', '#2DD4BF', '#BAE6FD'],
    cyber: ['#080312', '#1B0B36', '#EC4899', '#22D3EE', '#A855F7'],
    sunset: ['#1A0918', '#581C3E', '#F97316', '#FACC15', '#FB7185'],
    neural: ['#050B18', '#0F1F3A', '#3B82F6', '#34D399', '#A78BFA'],
    aurora: ['#040C17', '#0C2135', '#10B981', '#38BDF8', '#818CF8'],
  };

  const [bg0, bg1, c1, c2, c3] = palettes[theme];
  const shortTitle = prompt.replace(/\s+/g, ' ').trim().slice(0, 56) || 'Lumina Visual Creation';
  const safeTitle = shortTitle.replace(/["'\\`]/g, '');

  const script = `
const TAU = Math.PI * 2;
const phase = ${kind === 'image' ? '0.32' : 't'} * TAU;
const seed = ${seed % 9973};
const rand = (n) => {
  const x = Math.sin(n * 127.1 + seed * 0.137) * 43758.5453123;
  return x - Math.floor(x);
};

// Deep atmospheric background gradient
const bg = ctx.createRadialGradient(w * 0.5, h * 0.42, Math.min(w, h) * 0.05, w * 0.5, h * 0.5, Math.max(w, h) * 0.85);
bg.addColorStop(0, '${bg1}');
bg.addColorStop(1, '${bg0}');
ctx.fillStyle = bg;
ctx.fillRect(0, 0, w, h);

// Volumetric luminous ribbons / nebula waves
ctx.save();
ctx.globalCompositeOperation = 'lighter';
for (let layer = 0; layer < 4; layer++) {
  const grad = ctx.createLinearGradient(0, h * 0.15, w, h * 0.85);
  grad.addColorStop(0, '${c1}00');
  grad.addColorStop(0.35, layer % 2 === 0 ? '${c1}44' : '${c2}44');
  grad.addColorStop(0.7, '${c3}38');
  grad.addColorStop(1, '${c2}00');
  ctx.fillStyle = grad;
  ctx.beginPath();
  const baseY = h * (0.28 + layer * 0.16);
  ctx.moveTo(0, h);
  for (let x = 0; x <= w; x += 18) {
    const nx = x / w;
    const wave =
      Math.sin(nx * TAU * (1.2 + layer * 0.35) + phase * (layer % 2 === 0 ? 1 : -1) + layer) * (h * 0.085) +
      Math.cos(nx * TAU * 2.1 - phase + layer * 1.7) * (h * 0.035);
    ctx.lineTo(x, baseY + wave);
  }
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fill();
}

// Orbital energy rings & focal glowing core
const cx = w * 0.5;
const cy = h * 0.47;
const R = Math.min(w, h) * 0.24;
const glow = ctx.createRadialGradient(cx, cy, R * 0.08, cx, cy, R * 1.45);
glow.addColorStop(0, '${c2}CC');
glow.addColorStop(0.38, '${c1}55');
glow.addColorStop(0.75, '${c3}18');
glow.addColorStop(1, 'rgba(0,0,0,0)');
ctx.fillStyle = glow;
ctx.beginPath();
ctx.arc(cx, cy, R * 1.45, 0, TAU);
ctx.fill();

for (let ring = 0; ring < 3; ring++) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(phase * (ring % 2 === 0 ? 1 : -1) + ring * 0.9);
  ctx.scale(1, 0.42 + ring * 0.14);
  ctx.strokeStyle = ring === 0 ? '${c2}BB' : ring === 1 ? '${c1}99' : '${c3}88';
  ctx.lineWidth = Math.max(1.5, w * 0.0028);
  ctx.beginPath();
  ctx.arc(0, 0, R * (0.72 + ring * 0.32), 0, TAU);
  ctx.stroke();

  // Orbiting satellite node
  const ang = phase * (ring + 1) + ring * 2.1;
  const ox = Math.cos(ang) * R * (0.72 + ring * 0.32);
  const oy = Math.sin(ang) * R * (0.72 + ring * 0.32);
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(ox, oy, Math.max(3, w * 0.006), 0, TAU);
  ctx.fill();
  ctx.restore();
}

// Sparkling star / particle field with smooth looping drift
const count = 72;
for (let i = 0; i < count; i++) {
  const bx = rand(i + 1) * w;
  const by = rand(i + 91) * h;
  const r = 1 + rand(i + 211) * (w * 0.0042);
  const orbit = 6 + rand(i + 307) * 18;
  const px = bx + Math.cos(phase + i * 0.7) * orbit;
  const py = by + Math.sin(phase + i * 1.1) * orbit;
  const alpha = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(phase * 2 + i * 1.9));
  ctx.fillStyle = i % 3 === 0 ? '${c2}' : i % 3 === 1 ? '${c3}' : '#FFFFFF';
  ctx.globalAlpha = alpha * 0.85;
  ctx.beginPath();
  ctx.arc(px, py, r, 0, TAU);
  ctx.fill();
}
ctx.restore();

// Crisp luminous glass vignette & title caption bar for video/artwork polish
const vig = ctx.createRadialGradient(cx, cy, Math.min(w, h) * 0.3, cx, cy, Math.max(w, h) * 0.78);
vig.addColorStop(0, 'rgba(0,0,0,0)');
vig.addColorStop(1, 'rgba(2,6,18,0.55)');
ctx.fillStyle = vig;
ctx.fillRect(0, 0, w, h);

ctx.save();
ctx.font = '600 ' + Math.round(Math.max(13, w * 0.022)) + 'px system-ui, -apple-system, sans-serif';
ctx.fillStyle = 'rgba(255,255,255,0.88)';
ctx.textAlign = 'left';
ctx.textBaseline = 'bottom';
ctx.shadowColor = 'rgba(0,0,0,0.65)';
ctx.shadowBlur = 10;
ctx.fillText('${safeTitle}', Math.round(w * 0.045), h - Math.round(h * 0.055));
ctx.restore();
`.trim();

  return {
    title: shortTitle,
    note: `Synthesized with Lumina procedural ${theme} visual engine.`,
    script,
  };
}

function buildMotionDirectorPrompt(
  userPrompt: string,
  kind: GeneratedMediaKind,
  width: number,
  height: number,
  durationSec: number,
  fps: number
): string {
  const modeGuidance =
    kind === 'gif'
      ? `Target format: Seamless looping Animated GIF (${width}x${height}, ${durationSec}s @ ${fps}fps). ` +
        `CRITICAL: Every animation MUST loop seamlessly from t=0 to t=1 using periodic math (e.g. Math.sin(t * Math.PI * 2), Math.cos(t * Math.PI * 2), modulo offsets) so frame 0 connects smoothly to the last frame with zero jump.`
      : kind === 'video'
        ? `Target format: Cinematic Motion Video (${width}x${height}, ${durationSec}s @ ${fps}fps). ` +
          `Design a dynamic 3-act visual narrative across t in [0, 1] with smooth camera movement (zoom/pan/parallax), rich layered atmosphere, dramatic lighting, smooth cubic easing, and crisp focal composition.`
        : `Target format: High-Resolution Studio Artwork Image (${width}x${height}, rendered at t=0.5). ` +
          `Compose a rich, gallery-grade illustration/visual with layered lighting, depth, shadows, textures, highlights, and clear subject storytelling matching the prompt.`;

  return [
    'You are an award-winning Creative Technologist, Illustrator, and Motion Graphics Director.',
    modeGuidance,
    `User Request: "${userPrompt}"`,
    'Write a deterministic HTML5 Canvas 2D JavaScript routine body for `function renderFrame(ctx, w, h, t, frame, totalFrames)` where:',
    '- `ctx` is a CanvasRenderingContext2D, `w` and `h` are pixel dimensions, `t` is normalized progress in [0, 1), `frame` is integer index, `totalFrames` is total frame count.',
    '- Paint the FULL background every frame (never leave transparent/black unless intentional).',
    '- Make the subject of the user prompt unmistakably recognizable using expressive Canvas 2D geometry (bezier curves, radial/linear gradients, shadows, composite glow, layered parallax shapes, animated motion, particles, and optional tasteful typography ONLY when appropriate).',
    '- Keep code 100% pure & deterministic (derive pseudo-random numbers from sin/hash, NEVER use Math.random() so frames never flicker!).',
    '- FORBIDDEN identifiers (security sandbox): window, document, fetch, XMLHttpRequest, WebSocket, eval, Function, globalThis, self, parent, top, navigator, location, localStorage, postMessage.',
    '- Return STRICT JSON ONLY (no markdown fences, no commentary outside JSON):',
    '{"title":"Short 3-6 word title","note":"1 sentence describing the visual design","script":"...pure JS body of renderFrame..."}',
  ].join('\n');
}

function extractDirectorJson(rawText: string): { title?: string; note?: string; script?: string } | null {
  const trimmed = rawText.trim();
  if (!trimmed) return null;

  const tryParse = (s: string) => {
    try {
      const obj = JSON.parse(s) as { title?: string; note?: string; script?: string };
      if (obj && typeof obj.script === 'string') return obj;
    } catch {
      return null;
    }
    return null;
  };

  const direct = tryParse(trimmed);
  if (direct) return direct;

  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) {
    const parsed = tryParse(fenced[1].trim());
    if (parsed) return parsed;
  }

  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    const parsed = tryParse(trimmed.slice(firstBrace, lastBrace + 1));
    if (parsed) return parsed;
  }

  return null;
}

async function callProviderForText(params: {
  provider: AIProviderId;
  model: string;
  systemPrompt: string;
  userPrompt: string;
  maxTokens?: number;
}): Promise<string | null> {
  const savedKeys = getAppSettings().apiKeys;
  const maxTokens = params.maxTokens ?? 2600;

  if (params.provider === 'anthropic') {
    const apiKey = process.env.ANTHROPIC_API_KEY || savedKeys.anthropic || '';
    if (!apiKey) return null;
    const modelId = params.model || 'claude-sonnet-4-20250514';
    const doReq = async (m: string) =>
      fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
        },
        signal: AbortSignal.timeout(45000),
        body: JSON.stringify({
          model: m,
          max_tokens: maxTokens,
          system: params.systemPrompt,
          messages: [{ role: 'user', content: params.userPrompt }],
        }),
      });
    let res = await doReq(modelId);
    if (!res.ok && modelId !== 'claude-3-7-sonnet-latest' && (res.status === 400 || res.status === 404)) {
      res = await doReq('claude-3-7-sonnet-latest');
    }
    if (!res.ok) return null;
    const data = (await res.json()) as { content?: { type?: string; text?: string }[] };
    return data.content?.map((c) => c.text ?? '').join('') || null;
  }

  if (params.provider === 'gemini') {
    if (!process.env.GEMINI_API_KEY && savedKeys.gemini) {
      process.env.GEMINI_API_KEY = savedKeys.gemini;
    }
    const ai = getServerGeminiClient();
    if (!ai) return null;
    // Strictly use free-tier Gemini models only (user declined paid API key flow)
    const freeModel = params.model === 'gemini-3.1-flash-lite' ? 'gemini-3.5-flash-lite' : 'gemini-4-hydrogen';
    try {
      const interaction = await ai.interactions.create({
        model: freeModel,
        input: `${params.systemPrompt}\n\n${params.userPrompt}`,
        store: false,
      });
      const rawInteraction = interaction as unknown as {
        outputs?: Array<{ text?: string }>;
        steps?: Array<{
          content?: Array<{ text?: string }>;
          outputs?: Array<{ text?: string }>;
          text?: string;
        }>;
      };
      const parts: string[] = [];
      for (const o of rawInteraction.outputs ?? []) {
        if (typeof o?.text === 'string') parts.push(o.text);
      }
      if (parts.length === 0) {
        for (const step of rawInteraction.steps ?? []) {
          if (typeof step?.text === 'string') parts.push(step.text);
          for (const c of step?.content ?? []) {
            if (typeof c?.text === 'string') parts.push(c.text);
          }
          for (const o of step?.outputs ?? []) {
            if (typeof o?.text === 'string') parts.push(o.text);
          }
        }
      }
      const textOut = parts.join('');
      if (textOut.trim()) return textOut;
    } catch {
      // Fallback to generateContent on free-tier gemini-4-hydrogen
      try {
        const resp = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: params.userPrompt,
          config: { systemInstruction: params.systemPrompt },
        });
        return resp.text ?? null;
      } catch {
        return null;
      }
    }
    return null;
  }

  if (params.provider === 'openai') {
    const apiKey = process.env.OPENAI_API_KEY || savedKeys.openai || '';
    if (!apiKey) return null;
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      signal: AbortSignal.timeout(45000),
      body: JSON.stringify({
        model: params.model || 'gpt-4.1-mini',
        max_tokens: maxTokens,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: params.systemPrompt },
          { role: 'user', content: params.userPrompt },
        ],
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    return data.choices?.[0]?.message?.content ?? null;
  }

  if (params.provider === 'openrouter') {
    const apiKey = process.env.OPENROUTER_API_KEY || savedKeys.openrouter || '';
    if (!apiKey) return null;
    const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        'HTTP-Referer': process.env.APP_URL || 'http://127.0.0.1:3000',
        'X-Title': 'lumina-chatbot',
      },
      signal: AbortSignal.timeout(45000),
      body: JSON.stringify({
        model: params.model || 'openrouter/free',
        max_tokens: maxTokens,
        messages: [
          { role: 'system', content: params.systemPrompt },
          { role: 'user', content: params.userPrompt },
        ],
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    return data.choices?.[0]?.message?.content ?? null;
  }

  if (params.provider === 'deepseek') {
    const apiKey = process.env.DEEPSEEK_API_KEY || savedKeys.deepseek || '';
    if (!apiKey) return null;
    const doDs = async (m: string) =>
      fetch('https://api.deepseek.com/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        signal: AbortSignal.timeout(45000),
        body: JSON.stringify({
          model: m,
          max_tokens: maxTokens,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: params.systemPrompt },
            { role: 'user', content: params.userPrompt },
          ],
        }),
      });
    let res = await doDs(params.model || 'deepseek-flash');
    if (!res.ok && (res.status === 400 || res.status === 404)) {
      res = await doDs('deepseek-chat');
    }
    if (!res.ok) return null;
    const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    return data.choices?.[0]?.message?.content ?? null;
  }

  return null;
}

/**
 * Native OpenAI Image Generation (`gpt-image-1`, with automatic `dall-e-3` fallback).
 */
async function generateWithOpenAiImage(params: {
  prompt: string;
  aspectRatio: MediaAspectRatio;
  apiKey: string;
  directedBy?: string;
}): Promise<GeneratedMediaItem | null> {
  const sizeGptImage =
    params.aspectRatio === '16:9' || params.aspectRatio === '4:3'
      ? '1536x1024'
      : params.aspectRatio === '9:16'
        ? '1024x1536'
        : '1024x1024';

  const sizeDalle3 =
    params.aspectRatio === '16:9' || params.aspectRatio === '4:3'
      ? '1792x1024'
      : params.aspectRatio === '9:16'
        ? '1024x1792'
        : '1024x1024';

  const attempts: Array<{ model: string; body: Record<string, unknown>; dims: [number, number] }> = [
    {
      model: 'gpt-image-1',
      body: { model: 'gpt-image-1', prompt: params.prompt, size: sizeGptImage, n: 1 },
      dims: sizeGptImage.split('x').map(Number) as [number, number],
    },
    {
      model: 'dall-e-3',
      body: {
        model: 'dall-e-3',
        prompt: params.prompt,
        size: sizeDalle3,
        n: 1,
        response_format: 'b64_json',
      },
      dims: sizeDalle3.split('x').map(Number) as [number, number],
    },
  ];

  for (const attempt of attempts) {
    try {
      const res = await fetch('https://api.openai.com/v1/images/generations', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${params.apiKey}`,
        },
        signal: AbortSignal.timeout(90000),
        body: JSON.stringify(attempt.body),
      });
      if (!res.ok) continue;
      const payload = (await res.json()) as {
        data?: Array<{ b64_json?: string; url?: string; revised_prompt?: string }>;
      };
      const first = payload.data?.[0];
      if (!first) continue;

      let imgBuffer: Buffer | null = null;
      if (first.b64_json) {
        imgBuffer = Buffer.from(first.b64_json, 'base64');
      } else if (first.url) {
        const dl = await fetch(first.url, { signal: AbortSignal.timeout(30000) });
        if (dl.ok) {
          imgBuffer = Buffer.from(await dl.arrayBuffer());
        }
      }
      if (!imgBuffer || imgBuffer.length === 0) continue;

      const saved = saveCachedMediaBuffer(imgBuffer, '.png');
      return {
        id: `media-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`,
        kind: 'image',
        prompt: params.prompt,
        title: params.prompt.slice(0, 64),
        engine: 'openai-image',
        provider: 'openai',
        model: attempt.model,
        mimeType: 'image/png',
        url: saved.url,
        width: attempt.dims[0],
        height: attempt.dims[1],
        aspectRatio: params.aspectRatio,
        note: params.directedBy
          ? `Art-directed by ${params.directedBy} · Rendered via OpenAI ${attempt.model}.`
          : first.revised_prompt?.slice(0, 180) || `Rendered via OpenAI ${attempt.model}.`,
        createdAt: new Date().toISOString(),
      };
    } catch {
      // Try next fallback model
    }
  }
  return null;
}

/**
 * Native OpenAI Sora Video Generation (`POST /v1/videos` -> poll -> download MP4).
 */
async function generateWithOpenAiSora(params: {
  prompt: string;
  aspectRatio: MediaAspectRatio;
  apiKey: string;
  onStatus?: (label: string) => void;
}): Promise<GeneratedMediaItem | null> {
  const size =
    params.aspectRatio === '9:16'
      ? '720x1280'
      : params.aspectRatio === '1:1'
        ? '720x720'
        : '1280x720';
  const [width, height] = size.split('x').map(Number);

  try {
    params.onStatus?.('Submitting video job to OpenAI Sora…');
    const createRes = await fetch('https://api.openai.com/v1/videos', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.apiKey}`,
      },
      signal: AbortSignal.timeout(30000),
      body: JSON.stringify({
        model: 'sora-2',
        prompt: params.prompt,
        size,
        seconds: '4',
      }),
    });
    if (!createRes.ok) return null;

    const job = (await createRes.json()) as { id?: string; status?: string; progress?: number };
    if (!job.id) return null;

    const started = Date.now();
    let status = job.status || 'queued';
    while (status !== 'completed' && status !== 'failed' && Date.now() - started < 95_000) {
      await new Promise((r) => setTimeout(r, 3500));
      const pollRes = await fetch(`https://api.openai.com/v1/videos/${encodeURIComponent(job.id)}`, {
        headers: { Authorization: `Bearer ${params.apiKey}` },
        signal: AbortSignal.timeout(15000),
      });
      if (!pollRes.ok) break;
      const pollData = (await pollRes.json()) as { status?: string; progress?: number };
      status = pollData.status || status;
      const pct = typeof pollData.progress === 'number' ? ` (${Math.round(pollData.progress)}%)` : '';
      params.onStatus?.(`Rendering OpenAI Sora video${pct}…`);
    }

    if (status !== 'completed') return null;

    const dlRes = await fetch(
      `https://api.openai.com/v1/videos/${encodeURIComponent(job.id)}/content`,
      {
        headers: { Authorization: `Bearer ${params.apiKey}` },
        signal: AbortSignal.timeout(45000),
      }
    );
    if (!dlRes.ok) return null;
    const mp4Buf = Buffer.from(await dlRes.arrayBuffer());
    if (mp4Buf.length === 0) return null;

    const saved = saveCachedMediaBuffer(mp4Buf, '.mp4');
    return {
      id: `media-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`,
      kind: 'video',
      prompt: params.prompt,
      title: params.prompt.slice(0, 64),
      engine: 'openai-sora',
      provider: 'openai',
      model: 'sora-2',
      mimeType: 'video/mp4',
      url: saved.url,
      width,
      height,
      aspectRatio: params.aspectRatio,
      durationSec: 4,
      fps: 24,
      note: 'Rendered natively via OpenAI Sora 2 (MP4).',
      createdAt: new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

/**
 * Native OpenRouter Image Generation (`modalities: ['image', 'text']`).
 */
async function generateWithOpenRouterImage(params: {
  prompt: string;
  aspectRatio: MediaAspectRatio;
  apiKey: string;
  directedBy?: string;
}): Promise<GeneratedMediaItem | null> {
  const imageModels = [
    'google/gemini-2.5-flash-image-preview',
    'black-forest-labs/flux.2-pro',
    'openai/gpt-5-image-mini',
  ];
  const dims = getDimensionsForMedia('image', params.aspectRatio);

  for (const model of imageModels) {
    try {
      const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${params.apiKey}`,
          'HTTP-Referer': process.env.APP_URL || 'http://127.0.0.1:3000',
          'X-Title': 'lumina-chatbot',
        },
        signal: AbortSignal.timeout(75000),
        body: JSON.stringify({
          model,
          modalities: ['image', 'text'],
          messages: [
            {
              role: 'user',
              content: `Generate a high-quality ${params.aspectRatio} image: ${params.prompt}`,
            },
          ],
        }),
      });
      if (!res.ok) continue;

      const payload = (await res.json()) as {
        choices?: Array<{
          message?: {
            images?: Array<{ image_url?: { url?: string }; url?: string }>;
            content?: string | Array<{ type?: string; image_url?: { url?: string } }>;
          };
        }>;
      };
      const msg = payload.choices?.[0]?.message;
      let rawUrl = msg?.images?.[0]?.image_url?.url || msg?.images?.[0]?.url || '';
      if (!rawUrl && Array.isArray(msg?.content)) {
        const imgPart = msg.content.find((p) => p.image_url?.url);
        rawUrl = imgPart?.image_url?.url || '';
      }
      if (!rawUrl) continue;

      let buf: Buffer | null = null;
      let ext = '.png';
      if (rawUrl.startsWith('data:image/')) {
        const match = rawUrl.match(/^data:image\/([a-zA-Z0-9+]+);base64,([\s\S]+)$/);
        if (match) {
          const fmt = match[1].toLowerCase();
          ext = fmt === 'jpeg' || fmt === 'jpg' ? '.jpg' : fmt === 'webp' ? '.webp' : '.png';
          buf = Buffer.from(match[2], 'base64');
        }
      } else if (/^https?:\/\//i.test(rawUrl)) {
        const dl = await fetch(rawUrl, { signal: AbortSignal.timeout(30000) });
        if (dl.ok) {
          const ct = dl.headers.get('content-type') || '';
          ext = ct.includes('jpeg') ? '.jpg' : ct.includes('webp') ? '.webp' : '.png';
          buf = Buffer.from(await dl.arrayBuffer());
        }
      }
      if (!buf || buf.length === 0) continue;

      const saved = saveCachedMediaBuffer(buf, ext);
      return {
        id: `media-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`,
        kind: 'image',
        prompt: params.prompt,
        title: params.prompt.slice(0, 64),
        engine: 'openrouter-image',
        provider: 'openrouter',
        model,
        mimeType: MIME_BY_EXT[ext] || 'image/png',
        url: saved.url,
        width: dims.width,
        height: dims.height,
        aspectRatio: params.aspectRatio,
        note: params.directedBy
          ? `Art-directed by ${params.directedBy} · Rendered via OpenRouter (${model}).`
          : `Rendered via OpenRouter (${model}).`,
        createdAt: new Date().toISOString(),
      };
    } catch {
      // Try next OpenRouter image model
    }
  }
  return null;
}

/**
 * Universal Visual & Motion Studio generator powered by ANY provider
 * (Claude, Gemini Free Tier, OpenAI, OpenRouter, DeepSeek, or offline Local).
 */
async function generateMotionMediaWithProvider(params: {
  prompt: string;
  kind: GeneratedMediaKind;
  aspectRatio: MediaAspectRatio;
  provider: AIProviderId;
  model: string;
}): Promise<GeneratedMediaItem> {
  const { width, height } = getDimensionsForMedia(params.kind, params.aspectRatio);
  const durationSec = params.kind === 'gif' ? 4 : params.kind === 'video' ? 6 : 0;
  const fps = params.kind === 'gif' ? 16 : params.kind === 'video' ? 30 : 1;

  const directorSystem =
    'You are Lumina Visual & Motion Studio, an expert Canvas 2D generative artist and motion designer. ' +
    'Always return a single valid JSON object with keys "title", "note", and "script".';
  const directorUser = buildMotionDirectorPrompt(
    params.prompt,
    params.kind,
    width,
    height,
    durationSec || 1,
    fps
  );

  let parsedTitle = '';
  let parsedNote = '';
  let safeScript: string | null = null;

  if (params.provider !== 'local') {
    const raw = await callProviderForText({
      provider: params.provider,
      model: params.model,
      systemPrompt: directorSystem,
      userPrompt: directorUser,
      maxTokens: 2800,
    }).catch(() => null);

    if (raw) {
      const extracted = extractDirectorJson(raw);
      if (extracted?.script) {
        safeScript = sanitizeMotionScript(extracted.script);
        parsedTitle = (extracted.title || '').trim().slice(0, 80);
        parsedNote = (extracted.note || '').trim().slice(0, 220);
      }
    }
  }

  if (!safeScript) {
    const fallback = buildProceduralFallbackScript(params.prompt, params.kind);
    safeScript = fallback.script;
    parsedTitle = parsedTitle || fallback.title;
    parsedNote = parsedNote || fallback.note;
  }

  const providerNameMap: Record<AIProviderId, string> = {
    anthropic: 'Claude',
    gemini: 'Gemini',
    openai: 'OpenAI',
    openrouter: 'OpenRouter',
    deepseek: 'DeepSeek',
    local: 'Local Studio',
  };

  return {
    id: `media-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`,
    kind: params.kind,
    prompt: params.prompt,
    title: parsedTitle || params.prompt.slice(0, 64) || 'Lumina Media Creation',
    engine: params.kind === 'image' ? 'lumina-visual-studio' : 'lumina-motion-studio',
    provider: params.provider,
    model: params.model,
    mimeType:
      params.kind === 'gif'
        ? 'image/gif'
        : params.kind === 'video'
          ? 'video/webm'
          : 'image/png',
    width,
    height,
    aspectRatio: params.aspectRatio,
    durationSec: durationSec || undefined,
    fps: params.kind === 'image' ? undefined : fps,
    motionScript: safeScript,
    note:
      parsedNote ||
      `Directed by ${providerNameMap[params.provider]} in Lumina ${params.kind === 'image' ? 'Visual' : 'Motion'} Studio.`,
    createdAt: new Date().toISOString(),
  };
}

/**
 * Top-level multi-provider media orchestrator supporting Image, Animated GIF, and Video
 * across Claude, Gemini, OpenAI, OpenRouter, DeepSeek, and Local.
 */
export async function orchestrateMediaGeneration(params: {
  prompt: string;
  request: MediaGenerationRequest;
  provider: AIProviderId;
  model: string;
  onStatus?: (label: string) => void;
}): Promise<GeneratedMediaItem> {
  const kind = params.request.kind;
  const aspectRatio: MediaAspectRatio =
    params.request.aspectRatio ?? detectAspectRatio(params.prompt, kind);
  const enginePref = params.request.enginePreference ?? 'auto';

  const savedKeys = getAppSettings().apiKeys;
  const openAiKey = process.env.OPENAI_API_KEY || savedKeys.openai || '';
  const openRouterKey = process.env.OPENROUTER_API_KEY || savedKeys.openrouter || '';

  const providerLabel =
    params.provider === 'anthropic'
      ? 'Claude'
      : params.provider === 'openai'
        ? 'OpenAI'
        : params.provider === 'gemini'
          ? 'Gemini'
          : params.provider === 'openrouter'
            ? 'OpenRouter'
            : params.provider === 'deepseek'
              ? 'DeepSeek'
              : 'Lumina Local';

  // 1. IMAGE generation: try native OpenAI / OpenRouter raster APIs when configured, else Visual Studio
  if (kind === 'image' && enginePref !== 'studio') {
    if (params.provider === 'openai' && openAiKey) {
      params.onStatus?.('Generating image with OpenAI…');
      const nativeImg = await generateWithOpenAiImage({
        prompt: params.prompt,
        aspectRatio,
        apiKey: openAiKey,
      });
      if (nativeImg) return nativeImg;
    }

    if (params.provider === 'openrouter' && openRouterKey) {
      params.onStatus?.('Generating image with OpenRouter…');
      const orImg = await generateWithOpenRouterImage({
        prompt: params.prompt,
        aspectRatio,
        apiKey: openRouterKey,
      });
      if (orImg) return orImg;
    }

    // Cross-provider delegation: e.g. chatting with Claude/Gemini/DeepSeek while an OpenAI or OpenRouter key is configured
    const wantsPhoto = /\b(photo|photograph|photorealistic|realistic|portrait|camera|dslr|3d render|cinematic still)\b/i.test(
      params.prompt
    );
    if (
      (params.provider === 'anthropic' || params.provider === 'gemini' || params.provider === 'deepseek') &&
      (openAiKey || openRouterKey) &&
      (enginePref === 'native' || wantsPhoto)
    ) {
      params.onStatus?.(`${providerLabel} is art-directing image prompt…`);
      let refinedPrompt = params.prompt;
      const artDir = await callProviderForText({
        provider: params.provider,
        model: params.model,
        systemPrompt:
          'Expand the user request into a vivid, concise 1-paragraph image generation prompt (lighting, composition, palette, texture). Return ONLY the refined prompt text.',
        userPrompt: params.prompt,
        maxTokens: 280,
      }).catch(() => null);
      if (artDir && artDir.trim().length > 12) {
        refinedPrompt = artDir.trim().slice(0, 900);
      }

      if (openAiKey) {
        params.onStatus?.(`Rendering ${providerLabel}-directed image via OpenAI…`);
        const delegated = await generateWithOpenAiImage({
          prompt: refinedPrompt,
          aspectRatio,
          apiKey: openAiKey,
          directedBy: providerLabel,
        });
        if (delegated) return delegated;
      }
      if (openRouterKey) {
        params.onStatus?.(`Rendering ${providerLabel}-directed image via OpenRouter…`);
        const delegated = await generateWithOpenRouterImage({
          prompt: refinedPrompt,
          aspectRatio,
          apiKey: openRouterKey,
          directedBy: providerLabel,
        });
        if (delegated) return delegated;
      }
    }
  }

  // 2. VIDEO generation: try OpenAI Sora when active provider is OpenAI, otherwise Cinema Motion Studio
  if (kind === 'video' && enginePref !== 'studio' && params.provider === 'openai' && openAiKey) {
    const soraVideo = await generateWithOpenAiSora({
      prompt: params.prompt,
      aspectRatio,
      apiKey: openAiKey,
      onStatus: params.onStatus,
    });
    if (soraVideo) return soraVideo;
  }

  // 3. Universal AI Visual & Motion Studio (Claude, Gemini, OpenAI, OpenRouter, DeepSeek, Local)
  const verb =
    kind === 'gif'
      ? `Directing looping GIF animation with ${providerLabel}…`
      : kind === 'video'
        ? `Directing cinema motion video with ${providerLabel}…`
        : `Composing studio artwork with ${providerLabel}…`;
  params.onStatus?.(verb);

  return generateMotionMediaWithProvider({
    prompt: params.prompt,
    kind,
    aspectRatio,
    provider: params.provider,
    model: params.model,
  });
}

export function formatGeneratedMediaForPrompt(items: GeneratedMediaItem[]): string {
  if (items.length === 0) return '';
  const lines = items.map(
    (item) =>
      `- [${item.kind.toUpperCase()}] "${item.title}" (${item.width}x${item.height}` +
      `${item.durationSec ? `, ${item.durationSec}s @ ${item.fps ?? 24}fps` : ''}, engine: ${item.engine}) — ${item.note ?? ''}`
  );
  return (
    `GENERATED MEDIA ALREADY DISPLAYED IN THIS RESPONSE:\n${lines.join('\n')}\n` +
    `The interactive ${items[0].kind.toUpperCase()} player/viewer (with instant download & export controls) is already rendered right above/inside your message. ` +
    `Briefly present what you created in 2–4 crisp sentences (highlight the visual concept, motion/style details, and offer 1–2 creative ways the user can iterate on it). ` +
    `NEVER claim you cannot generate images, GIFs, or videos.`
  );
}
