import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import vm from 'vm';
import { getServerGeminiClient } from '../services/embeddings.ts';
import { getAppSettings } from '../services/appSettingsStore.ts';
import type {
  AIProviderId,
  AttachedImageInput,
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

// In-memory LRU-like cache of vision descriptions keyed by content hash so we never spend tokens twice
const visionCaptionCache = new Map<string, string>();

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
  prompts: string[];
  count: number;
  aspectRatio: MediaAspectRatio;
  explicitSlash: boolean;
}

const WORD_TO_COUNT: Record<string, number> = {
  two: 2,
  couple: 2,
  pair: 2,
  three: 3,
  few: 3,
  four: 4,
  several: 3,
  multiple: 3,
};

function detectRequestedCount(text: string, kind: GeneratedMediaKind): number {
  const maxForKind = kind === 'image' ? 4 : 2;
  const numMatch = text.match(
    /\b([2-6])\s+(?:different\s+|distinct\s+|unique\s+|separate\s+|awesome\s+|high[\s-]quality\s+|cinematic\s+|animated\s+)?(?:images?|pictures?|photos?|photographs?|illustrations?|artworks?|posters?|wallpapers?|variations?|versions?|concepts?|scenes?|gifs?|videos?|clips?)\b/i
  );
  if (numMatch) {
    return Math.min(maxForKind, Math.max(1, Number(numMatch[1])));
  }
  const wordMatch = text.match(
    /\b(two|three|four|couple\s+of|pair\s+of|few|several|multiple)\s+(?:different\s+|distinct\s+|unique\s+|separate\s+|animated\s+)?(?:images?|pictures?|photos?|illustrations?|artworks?|posters?|variations?|versions?|concepts?|scenes?|gifs?|videos?|clips?)\b/i
  );
  if (wordMatch) {
    const key = wordMatch[1].toLowerCase().split(/\s+/)[0];
    return Math.min(maxForKind, WORD_TO_COUNT[key] ?? 2);
  }
  return 1;
}

function splitMultiScenePrompts(basePrompt: string, count: number, kind: GeneratedMediaKind): string[] {
  if (count <= 1) return [basePrompt];

  // Pattern 1: "create 3 images: A, B, and C" or "generate 2 images — 1) A 2) B"
  const colonIdx = basePrompt.indexOf(':');
  if (colonIdx !== -1 && colonIdx < 68) {
    const afterColon = basePrompt.slice(colonIdx + 1).trim();
    const parts = afterColon
      .split(/\s*(?:;|\n|\b\d+\)\s*|\b\d+\.\s+|,\s*(?:and\s+)?|\band\s+(?=(?:a|an|the)\s+))/i)
      .map((s) => s.trim())
      .filter((s) => s.length >= 5);
    if (parts.length >= 2) {
      return parts.slice(0, count);
    }
  }

  // Pattern 2: "generate an image of X and an image of Y"
  const explicitAnd = basePrompt.split(/\band\s+(?:an?\s+)?(?:another\s+)?(?:image|picture|photo|gif|video)\s+(?:of\s+)?/i);
  if (explicitAnd.length >= 2 && explicitAnd.every((p) => p.trim().length >= 6)) {
    return explicitAnd.map((p) => p.trim()).slice(0, count);
  }

  // Otherwise generate distinct artistic variations of the same concept
  const angleHints =
    kind === 'image'
      ? [
          'wide cinematic establishing shot, rich atmospheric depth',
          'intimate dramatic close-up angle, sculptural lighting and crisp detail',
          'aerial golden-hour perspective, sweeping composition and vibrant contrast',
          'moody editorial studio lighting, rich shadows and refined color grading',
        ]
      : [
          'wide cinematic dolly-in composition with rich atmosphere',
          'dynamic parallax tracking shot with contrasting twilight palette',
        ];

  return Array.from({ length: count }, (_, idx) => `${basePrompt} (${angleHints[idx % angleHints.length]})`);
}

function detectAspectRatio(text: string, kind: GeneratedMediaKind): MediaAspectRatio {
  if (/\b9\s*:\s*16\b|\b(portrait|vertical|reel|tiktok|shorts?)\b/i.test(text)) return '9:16';
  if (/\b1\s*:\s*1\b|\b(square|avatar|icon|logo)\b/i.test(text)) return '1:1';
  if (/\b4\s*:\s*3\b|\bclassic\b/i.test(text)) return '4:3';
  if (/\b16\s*:\s*9\b|\b(widescreen|landscape|cinematic|banner|wallpaper)\b/i.test(text)) return '16:9';
  return kind === 'image' ? '1:1' : '16:9';
}

function userExplicitlyWantsText(prompt: string): boolean {
  return /\b(text|typography|lettering|title|quote|slogan|poster with words|logo with|label|labeled|chart|graph|infographic|diagram|sign saying|banner saying|caption)\b/i.test(
    prompt
  );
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
  if (aspectRatio === '16:9') return { width: 1024, height: 576 };
  if (aspectRatio === '9:16') return { width: 576, height: 1024 };
  if (aspectRatio === '4:3') return { width: 960, height: 720 };
  return { width: 1024, height: 1024 };
}

/**
 * Detects explicit slash commands (/image, /gif, /video) or natural-language
 * requests to generate 1..4 images, animated GIFs, or videos while ignoring pure
 * informational, analytical, or chart/image-reading questions.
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
    const body = slashMatch[2].trim() || `A cinematic creative ${kind}`;
    const count = detectRequestedCount(body, kind);
    return {
      kind,
      cleanPrompt: body,
      prompts: splitMultiScenePrompts(body, count, kind),
      count,
      aspectRatio: detectAspectRatio(body, kind),
      explicitSlash: true,
    };
  }

  // 2. Guard against informational / analysis / inspection questions about existing images/videos/graphs
  if (
    /^\s*(what|why|how|when|where|who|explain|describe|analyze|analyse|read|inspect|summarize|define|compare|difference between|find|search|look up|show me youtube|watch|fetch|scrape|tell me about)\b/i.test(
      trimmed
    ) &&
    !/\b(generate|create|make|render|produce|animate|design|draw|paint|synthesize)\s+(me\s+)?((an?|[2-6]|two|three|four|few|several|multiple|couple\s+of)\s+)?(new\s+|different\s+|distinct\s+|animated\s+)?(gifs?|videos?|clips?|movies?|reels?|images?|pictures?|photos?|photographs?|artworks?|illustrations?|posters?|animations?)\b/i.test(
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
    /\b(animated\s+gifs?|gifs?|looping\s+animations?|motion\s+loops?|cinemagraphs?|animated\s+loops?|animation\s+gifs?)\b/i;
  const videoPattern =
    /\b(videos?|short\s+videos?|motion\s+videos?|video\s+clips?|cinematic\s+clips?|short\s+films?|movie\s+clips?|promo\s+videos?|timelapse\s+videos?|animation\s+videos?|reels?)\b/i;
  const imagePattern =
    /\b(images?|pictures?|photos?|photographs?|illustrations?|artworks?|posters?|wallpapers?|banners?|concept\s+art|digital\s+art|portraits?|thumbnails?|logos?|icons?|paintings?|scenes?)\b/i;

  let kind: GeneratedMediaKind | null = null;
  if (gifPattern.test(trimmed)) kind = 'gif';
  else if (videoPattern.test(trimmed)) kind = 'video';
  else if (imagePattern.test(trimmed)) kind = 'image';
  if (!kind) return null;

  const count = detectRequestedCount(trimmed, kind);
  return {
    kind,
    cleanPrompt: trimmed,
    prompts: splitMultiScenePrompts(trimmed, count, kind),
    count,
    aspectRatio: detectAspectRatio(trimmed, kind),
    explicitSlash: false,
  };
}

const DISALLOWED_SCRIPT_PATTERNS: RegExp[] = [
  /\bfetch\s*\(/i,
  /\bXMLHttpRequest\b/i,
  /\bWebSocket\b/i,
  /\bEventSource\b/i,
  /\b(?:window|document|globalThis|localStorage|sessionStorage|indexedDB)\s*[.[]/i,
  /\b(?:parent|top|opener)\s*\.\s*(?:postMessage|document|location|window)/i,
  /\bnavigator\s*\./i,
  /\beval\s*\(/i,
  /\bnew\s+Function\s*\(/i,
  /\bimportScripts\s*\(/i,
  /\bpostMessage\s*\(/i,
  /\bimport\s*\(/i,
  /\brequire\s*\(/i,
  /\bprocess\s*\./i,
  /__proto__|constructor\s*\[|prototype\s*\[/i,
];

function stripJsCommentsForCheck(code: string): string {
  return code
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:\\])\/\/[^\n]*/g, '$1 ');
}

export function sanitizeMotionScript(rawScript: string): string | null {
  const cleaned = rawScript
    .replace(/^```(?:javascript|js|ts)?\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  if (!cleaned || cleaned.length < 36 || cleaned.length > 26000) return null;

  let body = cleaned;
  const wrapped = body.match(
    /^(?:export\s+)?function\s+\w+\s*\([^)]*\)\s*\{([\s\S]*)\}\s*;?$/
  );
  if (wrapped) {
    body = wrapped[1].trim();
  } else {
    const arrow = body.match(
      /^(?:const|let|var)\s+\w+\s*=\s*\([^)]*\)\s*=>\s*\{([\s\S]*)\}\s*;?$/
    );
    if (arrow) {
      body = arrow[1].trim();
    }
  }

  const codeWithoutComments = stripJsCommentsForCheck(body);
  for (const forbidden of DISALLOWED_SCRIPT_PATTERNS) {
    if (forbidden.test(codeWithoutComments)) {
      return null;
    }
  }

  // Must actually draw onto ctx or call the Cinema Toolkit L.*
  if (!/\b(ctx|L)\./.test(codeWithoutComments)) return null;

  // Verify valid JavaScript syntax (compile-only, never executes) so broken LLM output never blanks the player
  try {
    new vm.Script(`(function(ctx, w, h, t, frame, totalFrames, L) {\n${body}\n})`);
  } catch {
    return null;
  }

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
 * High-craft 10-theme Cinema Fallback Engine powered by the sandboxed `L` Cinema Toolkit.
 * Guarantees silky-smooth 60fps borderless cinematography with ZERO prompt text drawn on canvas.
 */
function buildProceduralFallbackScript(
  prompt: string,
  kind: GeneratedMediaKind
): { title: string; visualSummary: string; note: string; script: string } {
  const variationSalt = Date.now() ^ Math.floor(Math.random() * 1_000_000);
  const seed = (hashPrompt(prompt) ^ variationSalt) % 9973;
  const lower = prompt.toLowerCase();

  type CinemaScene =
    | 'space'
    | 'ocean'
    | 'cyber'
    | 'sunset'
    | 'forest'
    | 'aurora'
    | 'fire'
    | 'neural'
    | 'storm'
    | 'silk';

  const allScenes: CinemaScene[] = [
    'ocean',
    'sunset',
    'space',
    'cyber',
    'forest',
    'aurora',
    'fire',
    'neural',
    'storm',
    'silk',
  ];

  let scene: CinemaScene = allScenes[Math.abs(seed) % allScenes.length];
  if (/space|galaxy|cosmos|nebula|planet|star|black hole|orbit|solar|moon|rocket|astronaut/i.test(lower)) {
    scene = 'space';
  } else if (/ocean|sea|wave|water|beach|underwater|whale|coral|island|coast|ship/i.test(lower)) {
    scene = 'ocean';
  } else if (/cyber|neon|city|tokyo|synthwave|street|car|night\s*city|futuristic|blade|rain/i.test(lower)) {
    scene = 'cyber';
  } else if (/sunset|sunrise|desert|mountain|canyon|golden|alpine|valley|meadow/i.test(lower)) {
    scene = 'sunset';
  } else if (/forest|tree|jungle|wood|nature|firefl|garden|flower|leaf|park|deer/i.test(lower)) {
    scene = 'forest';
  } else if (/fire|lava|volcano|ember|dragon|explosion|flame|magma|phoenix/i.test(lower)) {
    scene = 'fire';
  } else if (/neural|brain|ai|network|data|dna|quantum|circuit|atom|science|hologram/i.test(lower)) {
    scene = 'neural';
  } else if (/storm|lightning|thunder|cloud|sky|airplane|fly|wind/i.test(lower)) {
    scene = 'storm';
  } else if (/abstract|silk|fluid|liquid|glass|prism|minimal|wave|gradient|art/i.test(lower)) {
    scene = 'silk';
  } else if (/aurora|northern|arctic|snow|ice|winter/i.test(lower)) {
    scene = 'aurora';
  }

  const shortTitle = prompt.replace(/\s+/g, ' ').trim().slice(0, 56) || 'Cinema Visual Scene';
  const tExpr = kind === 'image' ? '0.45' : 't';
  const isLoop = kind === 'gif';

  let script = '';
  let visualSummary = '';

  if (scene === 'space') {
    visualSummary = 'Deep-space cinema flyby with glowing ringed planet, volumetric nebula clouds, orbital stardust, and twinkling starfield.';
    script = `
const u = ${tExpr};
const TAU = Math.PI * 2;
const drift = ${isLoop ? 'Math.sin(u * TAU)' : 'L.ease(u)'};
L.sky(ctx, w, h, [[0, '#02040E'], [0.45, '#070E28'], [1, '#120826']]);
L.camera(ctx, w, h, ${isLoop ? '1.03 + 0.03 * Math.sin(u * TAU)' : '1.0 + 0.14 * L.ease(u)'}, ${isLoop ? 'Math.sin(u * TAU) * 14' : '(u - 0.5) * -36'}, ${isLoop ? 'Math.cos(u * TAU) * 8' : '(0.5 - u) * 14'}, 0);
L.stars(ctx, w, h, 160, u, ${seed});
L.glow(ctx, w * 0.28, h * 0.34, w * 0.48, '#6366F1', 0.28);
L.glow(ctx, w * 0.72, h * 0.62, w * 0.45, '#EC4899', 0.22);
L.glow(ctx, w * 0.56, h * 0.28, w * 0.35, '#38BDF8', 0.20);
// Glowing ringed planet
const px = w * (0.54 + drift * 0.03);
const py = h * (0.48 - drift * 0.02);
const pr = Math.min(w, h) * 0.21;
// Back ring half
ctx.save();
ctx.translate(px, py);
ctx.rotate(-0.28);
ctx.scale(1, 0.28);
ctx.strokeStyle = 'rgba(165, 210, 255, 0.42)';
ctx.lineWidth = pr * 0.18;
ctx.beginPath(); ctx.arc(0, 0, pr * 1.78, Math.PI, TAU); ctx.stroke();
ctx.restore();
// Planet sphere
const pGrad = ctx.createRadialGradient(px - pr * 0.35, py - pr * 0.3, pr * 0.1, px, py, pr);
pGrad.addColorStop(0, '#BAE6FD');
pGrad.addColorStop(0.35, '#3B82F6');
pGrad.addColorStop(0.75, '#1E1B4B');
pGrad.addColorStop(1, '#040615');
ctx.fillStyle = pGrad;
ctx.beginPath(); ctx.arc(px, py, pr, 0, TAU); ctx.fill();
// Front ring half
ctx.save();
ctx.translate(px, py);
ctx.rotate(-0.28);
ctx.scale(1, 0.28);
ctx.strokeStyle = 'rgba(196, 226, 255, 0.72)';
ctx.lineWidth = pr * 0.16;
ctx.beginPath(); ctx.arc(0, 0, pr * 1.78, 0, Math.PI); ctx.stroke();
ctx.strokeStyle = 'rgba(244, 114, 182, 0.45)';
ctx.lineWidth = pr * 0.05;
ctx.beginPath(); ctx.arc(0, 0, pr * 2.08, 0, Math.PI); ctx.stroke();
ctx.restore();
L.sun(ctx, w * 0.19, h * 0.24, Math.min(w, h) * 0.045, '#FFFFFF', '#60A5FA');
L.rays(ctx, w * 0.19, h * 0.24, 9, w * 0.55, u, '#93C5FD', 0.14);
L.particles(ctx, w, h, u, 42, { color: '#E0F2FE', vx: 22, vy: -8, size: 2.2, seed: ${seed + 7} });
ctx.setTransform(1, 0, 0, 1, 0, 0);
L.vignette(ctx, w, h, 0.52);
`.trim();
  } else if (scene === 'ocean') {
    visualSummary = 'Cinematic golden-hour ocean panorama with glowing low sun, volumetric clouds, crepuscular light rays, and shimmering animated water reflections.';
    script = `
const u = ${tExpr};
const TAU = Math.PI * 2;
const horizon = h * 0.56;
const sunX = w * (0.5 + ${isLoop ? 'Math.sin(u * TAU) * 0.025' : '(u - 0.5) * 0.06'});
const sunY = horizon - h * (0.11 + ${isLoop ? 'Math.cos(u * TAU) * 0.015' : 'L.ease(u) * 0.03'});
L.sky(ctx, w, h, [[0, '#0B1736'], [0.28, '#2B2D5C'], [0.46, '#C2415E'], [0.56, '#FB923C'], [1, '#051526']]);
L.camera(ctx, w, h, ${isLoop ? '1.02 + 0.02 * Math.sin(u * TAU)' : '1.0 + 0.09 * L.ease(u)'}, 0, ${isLoop ? 'Math.sin(u * TAU) * 5' : '-10 * L.ease(u)'}, 0);
L.stars(ctx, w, h * 0.4, 48, u, ${seed});
L.sun(ctx, sunX, sunY, Math.min(w, h) * 0.09, '#FFFBEB', '#F97316');
L.rays(ctx, sunX, sunY, 10, w * 0.6, u, '#FDE68A', 0.16);
L.clouds(ctx, w, h, u, 9, h * 0.08, horizon - h * 0.06, '#FDA4AF', 0.34, ${seed});
L.mountains(ctx, w, h, horizon + 4, h * 0.12, ${seed + 3}, '#1D1838', u * 18, 'rgba(251,146,60,0.22)');
L.ocean(ctx, w, h, horizon, u, '#041224', '#0C3559', '#FDBA74', sunX);
L.bokeh(ctx, w, h, u, 14, ['#FDE68A', '#FB923C', '#38BDF8'], ${seed + 19});
ctx.setTransform(1, 0, 0, 1, 0, 0);
L.vignette(ctx, w, h, 0.42);
`.trim();
  } else if (scene === 'cyber') {
    visualSummary = 'Rain-slicked futuristic neon skyline at night with magenta/cyan volumetric haze, parallax skyscrapers, illuminated windows, and reflective street shimmer.';
    script = `
const u = ${tExpr};
const TAU = Math.PI * 2;
L.sky(ctx, w, h, [[0, '#050212'], [0.45, '#190A38'], [0.75, '#3B0F54'], [1, '#0A0618']]);
L.camera(ctx, w, h, ${isLoop ? '1.03 + 0.025 * Math.sin(u * TAU)' : '1.0 + 0.12 * L.ease(u)'}, ${isLoop ? 'Math.sin(u * TAU) * 18' : '(0.5 - u) * 44'}, 0, 0);
L.stars(ctx, w, h * 0.45, 70, u, ${seed});
L.glow(ctx, w * 0.3, h * 0.52, w * 0.45, '#EC4899', 0.32);
L.glow(ctx, w * 0.72, h * 0.56, w * 0.42, '#22D3EE', 0.28);
L.clouds(ctx, w, h, u, 7, h * 0.05, h * 0.36, '#A855F7', 0.22, ${seed + 5});
L.city(ctx, w, h, h * 0.72, u, ${seed}, '#EC4899', '#22D3EE');
// Wet neon street reflection
L.ocean(ctx, w, h, h * 0.72, u * 1.4, '#090414', '#1E0B36', '#22D3EE', w * 0.5);
// Diagonal neon rain streaks
L.particles(ctx, w, h, u, 85, { color: '#67E8F9', vx: -35, vy: 280, size: 1.4, streak: true, seed: ${seed + 11} });
L.bokeh(ctx, w, h, u, 16, ['#EC4899', '#22D3EE', '#A855F7'], ${seed + 29});
ctx.setTransform(1, 0, 0, 1, 0, 0);
L.vignette(ctx, w, h, 0.5);
`.trim();
  } else if (scene === 'sunset') {
    visualSummary = 'Golden-hour alpine mountain ranges bathed in warm volumetric sunlight, drifting clouds, misty valleys, and slow cinematic camera push.';
    script = `
const u = ${tExpr};
const TAU = Math.PI * 2;
const sunX = w * 0.64;
const sunY = h * (0.42 - ${isLoop ? 'Math.sin(u * TAU) * 0.02' : 'L.ease(u) * 0.04'});
L.sky(ctx, w, h, [[0, '#1C1438'], [0.35, '#7C2D52'], [0.65, '#EA580C'], [0.85, '#FDE047'], [1, '#271422']]);
L.camera(ctx, w, h, ${isLoop ? '1.03 + 0.025 * Math.sin(u * TAU)' : '1.0 + 0.11 * L.ease(u)'}, ${isLoop ? 'Math.sin(u * TAU) * 14' : '(u - 0.5) * -28'}, 0, 0);
L.sun(ctx, sunX, sunY, Math.min(w, h) * 0.1, '#FFFBEB', '#F59E0B');
L.rays(ctx, sunX, sunY, 12, w * 0.75, u, '#FDE68A', 0.22);
L.clouds(ctx, w, h, u, 8, h * 0.08, h * 0.44, '#FED7AA', 0.36, ${seed});
L.mountains(ctx, w, h, h * 0.58, h * 0.22, ${seed + 1}, '#4C1D3D', u * 16, 'rgba(251,146,60,0.35)');
L.mountains(ctx, w, h, h * 0.70, h * 0.18, ${seed + 17}, '#2E142D', u * 34, 'rgba(253,186,116,0.22)');
L.mountains(ctx, w, h, h * 0.84, h * 0.14, ${seed + 41}, '#140B1A', u * 58, 'rgba(0,0,0,0)');
L.particles(ctx, w, h, u, 36, { color: '#FEF08A', vx: 16, vy: -14, size: 2.3, seed: ${seed + 73} });
ctx.setTransform(1, 0, 0, 1, 0, 0);
L.vignette(ctx, w, h, 0.42);
`.trim();
  } else if (scene === 'forest') {
    visualSummary = 'Moonlit enchanted pine forest with volumetric silver light beams, mist-veiled silhouettes, and drifting golden fireflies.';
    script = `
const u = ${tExpr};
const TAU = Math.PI * 2;
L.sky(ctx, w, h, [[0, '#040D1A'], [0.45, '#0C2638'], [0.78, '#134E4A'], [1, '#051518']]);
L.camera(ctx, w, h, ${isLoop ? '1.02 + 0.025 * Math.sin(u * TAU)' : '1.0 + 0.1 * L.ease(u)'}, ${isLoop ? 'Math.sin(u * TAU) * 12' : '(0.5 - u) * 26'}, 0, 0);
L.stars(ctx, w, h * 0.52, 85, u, ${seed});
L.sun(ctx, w * 0.34, h * 0.24, Math.min(w, h) * 0.065, '#F0FDFA', '#5EEAD4');
L.rays(ctx, w * 0.34, h * 0.24, 10, w * 0.75, u, '#99F6E4', 0.16);
L.mountains(ctx, w, h, h * 0.62, h * 0.18, ${seed + 9}, '#0B2B36', u * 14, 'rgba(94,234,212,0.2)');
L.forest(ctx, w, h, h * 0.86, u, ${seed}, '#05191F', true);
L.bokeh(ctx, w, h, u, 18, ['#FDE047', '#34D399', '#5EEAD4'], ${seed + 51});
ctx.setTransform(1, 0, 0, 1, 0, 0);
L.vignette(ctx, w, h, 0.46);
`.trim();
  } else if (scene === 'fire') {
    visualSummary = 'Dramatic volcanic eruption atmosphere with glowing magma ridges, billowing heat haze, and rising sparks and embers.';
    script = `
const u = ${tExpr};
const TAU = Math.PI * 2;
L.sky(ctx, w, h, [[0, '#0B0408'], [0.42, '#2B0912'], [0.78, '#7C1D12'], [1, '#1A0706']]);
L.camera(ctx, w, h, ${isLoop ? '1.03 + 0.03 * Math.sin(u * TAU)' : '1.0 + 0.13 * L.ease(u)'}, ${isLoop ? 'Math.sin(u * TAU) * 10' : '(u - 0.5) * -18'}, 0, 0);
L.glow(ctx, w * 0.5, h * 0.72, w * 0.58, '#F97316', 0.42 + 0.08 * Math.sin(u * TAU * 2));
L.glow(ctx, w * 0.5, h * 0.78, w * 0.34, '#FACC15', 0.36);
L.clouds(ctx, w, h, u * 1.3, 9, h * 0.1, h * 0.58, '#991B1B', 0.34, ${seed});
L.mountains(ctx, w, h, h * 0.76, h * 0.24, ${seed + 5}, '#1C090C', u * 16, 'rgba(249,115,22,0.4)');
L.mountains(ctx, w, h, h * 0.88, h * 0.14, ${seed + 31}, '#0D0406', u * 34, 'rgba(250,204,21,0.18)');
L.particles(ctx, w, h, u, 95, { color: '#FDBA74', vx: 18, vy: -145, size: 2.6, seed: ${seed + 13} });
L.bokeh(ctx, w, h, u, 16, ['#FACC15', '#F97316', '#EF4444'], ${seed + 43});
ctx.setTransform(1, 0, 0, 1, 0, 0);
L.vignette(ctx, w, h, 0.5);
`.trim();
  } else if (scene === 'neural') {
    visualSummary = 'Illuminated 3D-feel holographic neural lattice with pulsing signal pathways, glowing energy nodes, and floating bokeh depth.';
    script = `
const u = ${tExpr};
const TAU = Math.PI * 2;
L.sky(ctx, w, h, [[0, '#030816'], [0.5, '#091834'], [1, '#040A18']]);
L.camera(ctx, w, h, ${isLoop ? '1.02 + 0.025 * Math.sin(u * TAU)' : '1.0 + 0.1 * L.ease(u)'}, 0, 0, ${isLoop ? 'Math.sin(u * TAU) * 0.012' : '(u - 0.5) * 0.025'});
L.glow(ctx, w * 0.5, h * 0.5, w * 0.45, '#3B82F6', 0.28);
L.glow(ctx, w * 0.35, h * 0.45, w * 0.3, '#10B981', 0.18);
L.glow(ctx, w * 0.68, h * 0.55, w * 0.3, '#8B5CF6', 0.20);
const nodes = [];
for (let i = 0; i < 34; i++) {
  const bx = (0.12 + 0.76 * L.hash(i * 13 + ${seed})) * w;
  const by = (0.14 + 0.72 * L.hash(i * 29 + ${seed})) * h;
  const x = bx + Math.cos(u * TAU + i * 0.8) * (w * 0.028);
  const y = by + Math.sin(u * TAU + i * 1.1) * (h * 0.036);
  nodes.push({ x, y, p: L.hash(i * 7 + 3) });
}
ctx.save();
ctx.globalCompositeOperation = 'lighter';
for (let i = 0; i < nodes.length; i++) {
  for (let j = i + 1; j < nodes.length; j++) {
    const dx = nodes[i].x - nodes[j].x, dy = nodes[i].y - nodes[j].y;
    const d = Math.hypot(dx, dy);
    const maxD = Math.min(w, h) * 0.28;
    if (d < maxD) {
      const a = (1 - d / maxD) * 0.45;
      ctx.strokeStyle = 'rgba(96, 165, 250, ' + a.toFixed(3) + ')';
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(nodes[i].x, nodes[i].y); ctx.lineTo(nodes[j].x, nodes[j].y); ctx.stroke();
      const pt = (u * 2 + nodes[i].p) % 1;
      const sx = L.lerp(nodes[i].x, nodes[j].x, pt);
      const sy = L.lerp(nodes[i].y, nodes[j].y, pt);
      ctx.fillStyle = 'rgba(167, 243, 208, ' + (a * 1.5).toFixed(3) + ')';
      ctx.beginPath(); ctx.arc(sx, sy, 2.1, 0, TAU); ctx.fill();
    }
  }
}
for (let i = 0; i < nodes.length; i++) {
  const pulse = 0.65 + 0.35 * Math.sin(u * TAU * 2 + i);
  L.glow(ctx, nodes[i].x, nodes[i].y, 16 * pulse, i % 2 === 0 ? '#38BDF8' : '#A78BFA', 0.55);
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath(); ctx.arc(nodes[i].x, nodes[i].y, 2.8 + pulse * 1.6, 0, TAU); ctx.fill();
}
ctx.restore();
L.particles(ctx, w, h, u, 40, { color: '#93C5FD', vx: 12, vy: -16, size: 1.8, seed: ${seed + 91} });
ctx.setTransform(1, 0, 0, 1, 0, 0);
L.vignette(ctx, w, h, 0.48);
`.trim();
  } else if (scene === 'storm') {
    visualSummary = 'Atmospheric storm clouds rolling across a dramatic twilight sky with distant volumetric light breaks and sweeping rain.';
    script = `
const u = ${tExpr};
const TAU = Math.PI * 2;
L.sky(ctx, w, h, [[0, '#070C18'], [0.42, '#1E293B'], [0.75, '#334155'], [1, '#0F172A']]);
L.camera(ctx, w, h, ${isLoop ? '1.02 + 0.02 * Math.sin(u * TAU)' : '1.0 + 0.1 * L.ease(u)'}, ${isLoop ? 'Math.sin(u * TAU) * 14' : '(u - 0.5) * -32'}, 0, 0);
const flash = Math.pow(Math.max(0, Math.sin(u * TAU * 3 + 0.8)), 16);
if (flash > 0.05) L.glow(ctx, w * 0.58, h * 0.32, w * 0.65, '#BAE6FD', flash * 0.55);
L.clouds(ctx, w, h, u * 1.6, 13, h * 0.02, h * 0.54, '#94A3B8', 0.34, ${seed});
L.mountains(ctx, w, h, h * 0.72, h * 0.2, ${seed + 19}, '#0F172A', u * 22, 'rgba(148,163,184,0.26)');
L.ocean(ctx, w, h, h * 0.76, u * 1.5, '#070E1A', '#1E293B', '#93C5FD', w * 0.58);
L.particles(ctx, w, h, u, 110, { color: '#CBD5E1', vx: -55, vy: 320, size: 1.3, streak: true, seed: ${seed + 7} });
ctx.setTransform(1, 0, 0, 1, 0, 0);
L.vignette(ctx, w, h, 0.5);
`.trim();
  } else if (scene === 'silk') {
    visualSummary = 'Flowing iridescent liquid-silk ribbons sweeping across an obsidian studio backdrop with soft luminous highlights and depth bokeh.';
    script = `
const u = ${tExpr};
const TAU = Math.PI * 2;
L.sky(ctx, w, h, [[0, '#060814'], [0.5, '#111632'], [1, '#070A18']]);
L.camera(ctx, w, h, ${isLoop ? '1.02 + 0.025 * Math.sin(u * TAU)' : '1.0 + 0.08 * L.ease(u)'}, 0, 0, 0);
L.aurora(ctx, w, h, u, '#38BDF8', '#A855F7', '#F472B6');
L.glow(ctx, w * 0.5, h * 0.5, w * 0.42, '#6366F1', 0.24);
L.bokeh(ctx, w, h, u, 22, ['#38BDF8', '#A855F7', '#F472B6', '#FDE68A'], ${seed + 17});
L.particles(ctx, w, h, u, 48, { color: '#E0E7FF', vx: 18, vy: -12, size: 2.0, seed: ${seed + 5} });
ctx.setTransform(1, 0, 0, 1, 0, 0);
L.vignette(ctx, w, h, 0.44);
`.trim();
  } else {
    // aurora default — lush northern lights over arctic mountains and mirror lake
    visualSummary = 'Shimmering emerald and violet aurora borealis dancing over snow-dusted arctic mountain peaks reflected in a calm midnight lake.';
    script = `
const u = ${tExpr};
const TAU = Math.PI * 2;
L.sky(ctx, w, h, [[0, '#020914'], [0.42, '#071D2F'], [0.7, '#0F2E42'], [1, '#040E1C']]);
L.camera(ctx, w, h, ${isLoop ? '1.02 + 0.02 * Math.sin(u * TAU)' : '1.0 + 0.1 * L.ease(u)'}, ${isLoop ? 'Math.sin(u * TAU) * 12' : '(0.5 - u) * 24'}, 0, 0);
L.stars(ctx, w, h * 0.62, 130, u, ${seed});
L.aurora(ctx, w, h, u, '#10B981', '#38BDF8', '#8B5CF6');
L.mountains(ctx, w, h, h * 0.66, h * 0.2, ${seed + 3}, '#0B1A2B', u * 16, 'rgba(56,189,248,0.22)');
L.mountains(ctx, w, h, h * 0.72, h * 0.13, ${seed + 23}, '#06111F', u * 30, 'rgba(16,185,129,0.14)');
L.ocean(ctx, w, h, h * 0.72, u, '#030B16', '#0A2538', '#34D399', w * 0.5);
L.particles(ctx, w, h, u, 36, { color: '#A7F3D0', vx: 10, vy: -12, size: 1.9, seed: ${seed + 61} });
ctx.setTransform(1, 0, 0, 1, 0, 0);
L.vignette(ctx, w, h, 0.45);
`.trim();
  }

  return {
    title: shortTitle,
    visualSummary,
    note: `Rendered in Lumina Cinema Studio (${scene} scene).`,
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
  const allowText = userExplicitlyWantsText(userPrompt);
  const modeGuidance =
    kind === 'gif'
      ? `Format: Seamless looping GIF (${width}x${height}, ${durationSec}s @ ${fps}fps). Every animation MUST be strictly periodic in t*Math.PI*2 so t=0 matches t=1 seamlessly.`
      : kind === 'video'
        ? `Format: Borderless Cinema Video (${width}x${height}, ${durationSec}s @ ${fps}fps). Direct a 3-act cinematic sequence across t in [0,1]: Act 1 (0..0.35) establishing camera push & atmosphere, Act 2 (0.35..0.75) hero subject motion & environmental parallax, Act 3 (0.75..1.0) dramatic light crescendo & smooth easing.`
        : `Format: High-Resolution Studio Artwork (${width}x${height}, t=0.5). Compose layered lighting, shadows, depth, atmospheric perspective, and expressive subject geometry.`;

  const textRule = allowText
    ? '- Include clean typography ONLY for the specific text/labels the user requested; never echo the raw user prompt.'
    : '- CRITICAL: NEVER draw the user prompt, title, subtitle, caption, watermark, or any text onto the canvas. Pure borderless visual art only.';

  return [
    'You are Lumina Cinema Director. Write expressive, cinema-grade HTML5 Canvas 2D JavaScript for the body of `function renderFrame(ctx, w, h, t, frame, totalFrames, L)`.',
    modeGuidance,
    `Scene Request: "${userPrompt}"`,
    'If the user request is short or open-ended, invent a vivid, memorable, original cinematic scene (e.g., golden-hour ocean sailboat, lantern festival over misty river, neon rain skyline, glowing bioluminescent jellyfish, mountain sunrise train, astronaut floating near a ringed nebula).',
    'Built-in Cinema Toolkit `L` is ALREADY available as the 7th parameter (combine `L.*` atmosphere with custom `ctx.*` hero artwork):',
    '- Math: L.ease(t), L.smooth(a,b,x), L.lerp(a,b,t), L.clamp(v,a,b), L.hash(n), L.noise(x,y), L.fbm(x,y,oct)',
    '- Camera: L.camera(ctx,w,h,zoom,panX,panY,tiltRad) (call ctx.setTransform(1,0,0,1,0,0) before L.vignette)',
    '- Atmosphere: L.sky(ctx,w,h,[[stop,color],...]), L.sun(ctx,x,y,r,core,halo), L.stars(ctx,w,h,count,t,seed), L.aurora(ctx,w,h,t,c1,c2,c3), L.clouds(ctx,w,h,t,count,yMin,yMax,color,alpha,seed), L.rays(ctx,x,y,count,len,t,color,alpha)',
    '- Worlds: L.mountains(ctx,w,h,yBase,amp,seed,color,parallaxX,mistColor), L.ocean(ctx,w,h,yHorizon,t,deepCol,midCol,specCol,sunX), L.city(ctx,w,h,yBase,t,seed,neon1,neon2), L.forest(ctx,w,h,yBase,t,seed,color,firefliesBool)',
    '- FX: L.particles(ctx,w,h,t,count,{color,vx,vy,size,streak,seed}), L.bokeh(ctx,w,h,t,count,colors,seed), L.glow(ctx,x,y,r,color,alpha), L.vignette(ctx,w,h,strength)',
    'Rules:',
    textRule,
    '- Paint a custom recognizable hero subject using smooth bezier curves, gradients, shadows, and reflections layered with `L.*` atmosphere.',
    '- Keep code 100% deterministic (use L.hash / Math.sin, NEVER Math.random()).',
    '- Do NOT access window, document, fetch, eval, or Function.',
    '- Output EXACTLY in this format (no extra commentary):',
    'TITLE: 3-5 word title',
    'SUMMARY: 1-2 sentences describing the exact visual scene, colors, and motion',
    '```javascript',
    '// pure JS body of renderFrame(ctx, w, h, t, frame, totalFrames, L)',
    '```',
  ].join('\n');
}

function extractDirectorOutput(rawText: string): { title?: string; note?: string; visualSummary?: string; script?: string } | null {
  const trimmed = rawText.trim();
  if (!trimmed) return null;

  // 1. Preferred format: TITLE: ... SUMMARY: ... ```javascript ... ```
  const jsFence = trimmed.match(/```(?:javascript|js|ts)?\s*\n([\s\S]*?)```/i);
  if (jsFence && jsFence[1].trim().length > 35) {
    const titleMatch = trimmed.match(/^TITLE:\s*(.+)$/im);
    const summaryMatch = trimmed.match(/^SUMMARY:\s*(.+)$/im);
    return {
      title: titleMatch?.[1]?.trim(),
      visualSummary: summaryMatch?.[1]?.trim(),
      script: jsFence[1].trim(),
    };
  }

  // 2. Fallback: JSON output if a model returned JSON
  const tryParseJson = (s: string) => {
    try {
      const obj = JSON.parse(s) as { title?: string; note?: string; visualSummary?: string; script?: string };
      if (obj && typeof obj.script === 'string') return obj;
    } catch {
      return null;
    }
    return null;
  };

  const direct = tryParseJson(trimmed);
  if (direct) return direct;

  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    const parsed = tryParseJson(trimmed.slice(firstBrace, lastBrace + 1));
    if (parsed) return parsed;
  }

  // 3. Last resort: raw JS directly without fences
  if (/\b(ctx|L)\./.test(trimmed)) {
    return { script: trimmed };
  }

  return null;
}

async function callProviderForText(params: {
  provider: AIProviderId;
  model: string;
  systemPrompt: string;
  userPrompt: string;
  maxTokens?: number;
  jsonMode?: boolean;
}): Promise<string | null> {
  const savedKeys = getAppSettings().apiKeys;
  const maxTokens = params.maxTokens ?? 1500;
  const wantJson = params.jsonMode !== false;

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
    const body: Record<string, unknown> = {
      model: params.model || 'gpt-4.1-mini',
      max_tokens: maxTokens,
      messages: [
        { role: 'system', content: params.systemPrompt },
        { role: 'user', content: params.userPrompt },
      ],
    };
    if (wantJson) body.response_format = { type: 'json_object' };
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      signal: AbortSignal.timeout(45000),
      body: JSON.stringify(body),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    return data.choices?.[0]?.message?.content ?? null;
  }

  if (params.provider === 'openrouter') {
    const apiKey = process.env.OPENROUTER_API_KEY || savedKeys.openrouter || '';
    if (!apiKey) return null;
    const doOr = async (m: string) =>
      fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
          'HTTP-Referer': process.env.APP_URL || 'http://127.0.0.1:3000',
          'X-Title': 'lumina-chatbot',
        },
        signal: AbortSignal.timeout(45000),
        body: JSON.stringify({
          model: m,
          max_tokens: maxTokens,
          messages: [
            { role: 'system', content: params.systemPrompt },
            { role: 'user', content: params.userPrompt },
          ],
        }),
      });
    const reqModel = params.model || 'openrouter/free';
    let res = await doOr(reqModel);
    if (!res.ok && reqModel !== 'openrouter/free') {
      res = await doOr('openrouter/free');
    }
    if (!res.ok) return null;
    const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    return data.choices?.[0]?.message?.content ?? null;
  }

  if (params.provider === 'deepseek') {
    const apiKey = process.env.DEEPSEEK_API_KEY || savedKeys.deepseek || '';
    if (!apiKey) return null;
    const doDs = async (m: string, useJsonFmt: boolean) => {
      const body: Record<string, unknown> = {
        model: m,
        max_tokens: maxTokens,
        messages: [
          { role: 'system', content: params.systemPrompt },
          { role: 'user', content: params.userPrompt },
        ],
      };
      if (useJsonFmt && m !== 'deepseek-reasoner') {
        body.response_format = { type: 'json_object' };
      }
      return fetch('https://api.deepseek.com/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        signal: AbortSignal.timeout(45000),
        body: JSON.stringify(body),
      });
    };
    const requestedModel = params.model || 'deepseek-flash';
    let res = await doDs(requestedModel, wantJson);
    if (!res.ok && (res.status === 400 || res.status === 404)) {
      res = await doDs('deepseek-chat', false);
    }
    if (!res.ok) return null;
    const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    return data.choices?.[0]?.message?.content ?? null;
  }

  return null;
}

function buildCleanRasterPrompt(prompt: string): string {
  const clean = prompt.trim();
  if (userExplicitlyWantsText(clean)) return clean;
  return `${clean}. High-detail editorial quality, natural composition and lighting, borderless edge-to-edge frame, strictly no text overlays, no watermarks, no captions or labels.`;
}

/**
 * Native OpenAI Image Generation (`gpt-image-1` high quality, with `dall-e-3` HD fallback).
 */
async function generateWithOpenAiImage(params: {
  prompt: string;
  aspectRatio: MediaAspectRatio;
  apiKey: string;
  directedBy?: string;
  quality?: 'high' | 'medium';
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

  const rasterPrompt = buildCleanRasterPrompt(params.prompt);

  const attempts: Array<{ model: string; body: Record<string, unknown>; dims: [number, number] }> = [
    {
      model: 'gpt-image-1',
      body: {
        model: 'gpt-image-1',
        prompt: rasterPrompt,
        size: sizeGptImage,
        quality: params.quality ?? 'high',
        n: 1,
      },
      dims: sizeGptImage.split('x').map(Number) as [number, number],
    },
    {
      model: 'dall-e-3',
      body: {
        model: 'dall-e-3',
        prompt: rasterPrompt,
        size: sizeDalle3,
        quality: 'hd',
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
        signal: AbortSignal.timeout(95000),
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
      const visualSummary = (first.revised_prompt || params.prompt).slice(0, 260);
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
        visualSummary,
        note: params.directedBy
          ? `Directed by ${params.directedBy} · OpenAI ${attempt.model}.`
          : `OpenAI ${attempt.model}.`,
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
        prompt: buildCleanRasterPrompt(params.prompt),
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
      visualSummary: params.prompt.slice(0, 240),
      note: 'OpenAI Sora 2 (MP4).',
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
    'black-forest-labs/flux.2-pro',
    'google/gemini-2.5-flash-image-preview',
    'openai/gpt-5-image-mini',
  ];
  const dims = getDimensionsForMedia('image', params.aspectRatio);
  const rasterPrompt = buildCleanRasterPrompt(params.prompt);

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
              content: `Generate a crisp, high-resolution ${params.aspectRatio} image: ${rasterPrompt}`,
            },
          ],
        }),
      });
      if (!res.ok) continue;

      const payload = (await res.json()) as {
        choices?: Array<{
          message?: {
            images?: Array<{ image_url?: { url?: string }; url?: string }>;
            content?: string | Array<{ type?: string; text?: string; image_url?: { url?: string } }>;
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
        visualSummary: params.prompt.slice(0, 240),
        note: params.directedBy
          ? `Directed by ${params.directedBy} · OpenRouter (${model}).`
          : `OpenRouter (${model}).`,
        createdAt: new Date().toISOString(),
      };
    } catch {
      // Try next OpenRouter image model
    }
  }
  return null;
}

/**
 * Universal Visual & Cinema Motion Studio generator powered by ANY provider
 * (Claude, Gemini Free Tier, OpenAI, OpenRouter, DeepSeek, or offline Local).
 * Uses compact `L.*` Cinema Toolkit scripts to minimize token spend while maximizing visual craft.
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
  const fps = params.kind === 'gif' ? 18 : params.kind === 'video' ? 30 : 1;

  const directorSystem =
    'You are Lumina Cinema Director. Write compact, high-craft Canvas 2D scenes using the `L` toolkit + custom ctx hero geometry. ' +
    'NEVER render the user prompt or captions on the canvas unless explicitly requested. Output TITLE, SUMMARY, and a single ```javascript block.';
  const directorUser = buildMotionDirectorPrompt(
    params.prompt,
    params.kind,
    width,
    height,
    durationSec || 1,
    fps
  );

  let parsedTitle = '';
  let parsedSummary = '';
  let safeScript: string | null = null;

  if (params.provider !== 'local') {
    const tokenBudget = params.kind === 'video' ? 1900 : 1400;
    const raw = await callProviderForText({
      provider: params.provider,
      model: params.model,
      systemPrompt: directorSystem,
      userPrompt: directorUser,
      maxTokens: tokenBudget,
      jsonMode: false,
    }).catch(() => null);

    if (raw) {
      const extracted = extractDirectorOutput(raw);
      if (extracted?.script) {
        safeScript = sanitizeMotionScript(extracted.script);
        parsedTitle = (extracted.title || '').trim().slice(0, 72);
        parsedSummary = (extracted.visualSummary || extracted.note || '').trim().slice(0, 260);
      }
    }
  }

  if (!safeScript) {
    const fallback = buildProceduralFallbackScript(params.prompt, params.kind);
    safeScript = fallback.script;
    parsedTitle = parsedTitle || fallback.title;
    parsedSummary = parsedSummary || fallback.visualSummary;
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
    title: parsedTitle || params.prompt.slice(0, 64) || 'Lumina Media',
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
    visualSummary: parsedSummary || params.prompt.slice(0, 220),
    note: `Directed by ${providerNameMap[params.provider]}.`,
    createdAt: new Date().toISOString(),
  };
}

/**
 * Generates a single media asset (Image, Animated GIF, or Video) with automatic
 * high-quality native image delegation when OpenAI/OpenRouter keys are configured.
 */
export async function orchestrateMediaGeneration(params: {
  prompt: string;
  request: MediaGenerationRequest;
  provider: AIProviderId;
  model: string;
  quality?: 'high' | 'medium';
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

  // 1. IMAGE generation: always prefer crisp native raster models (OpenAI / OpenRouter) when configured,
  //    even when chatting with DeepSeek, Claude, or Free Gemini — zero wasted extra LLM prompt-rewrite calls
  //    when the prompt is already descriptive!
  if (kind === 'image' && enginePref !== 'studio') {
    const wantsCanvasGraphic = /\b(canvas|procedural|generative art|interactive graphic)\b/i.test(params.prompt);
    if (!wantsCanvasGraphic) {
      let finalPrompt = params.prompt;
      const wordCount = params.prompt.trim().split(/\s+/).length;
      // Only enrich ultra-short prompts (< 6 words) to save tokens while boosting image craft
      if (wordCount < 6 && params.provider !== 'local' && (openAiKey || openRouterKey)) {
        const enriched = await callProviderForText({
          provider: params.provider,
          model: params.model,
          systemPrompt:
            'Turn this short image request into one crisp visual description (subject, lighting, lens, palette, composition). Never add text overlays. Return ONLY 1-2 sentences.',
          userPrompt: params.prompt,
          maxTokens: 120,
          jsonMode: false,
        }).catch(() => null);
        if (enriched && enriched.trim().length > 10) {
          finalPrompt = enriched.trim().slice(0, 500);
        }
      }

      if (params.provider === 'openai' && openAiKey) {
        params.onStatus?.('Generating high-resolution image with OpenAI…');
        const nativeImg = await generateWithOpenAiImage({
          prompt: finalPrompt,
          aspectRatio,
          apiKey: openAiKey,
          quality: params.quality ?? 'high',
        });
        if (nativeImg) return nativeImg;
      }

      if (params.provider === 'openrouter' && openRouterKey) {
        params.onStatus?.('Generating high-resolution image with OpenRouter…');
        const orImg = await generateWithOpenRouterImage({
          prompt: finalPrompt,
          aspectRatio,
          apiKey: openRouterKey,
        });
        if (orImg) return orImg;
      }

      // Cross-provider delegation for DeepSeek / Claude / Free Gemini whenever OpenAI or OpenRouter is available
      if (params.provider !== 'local') {
        if (openAiKey) {
          params.onStatus?.(`Rendering ${providerLabel} image via OpenAI…`);
          const delegated = await generateWithOpenAiImage({
            prompt: finalPrompt,
            aspectRatio,
            apiKey: openAiKey,
            directedBy: providerLabel,
            quality: params.quality ?? 'high',
          });
          if (delegated) return delegated;
        }
        if (openRouterKey) {
          params.onStatus?.(`Rendering ${providerLabel} image via OpenRouter…`);
          const delegated = await generateWithOpenRouterImage({
            prompt: finalPrompt,
            aspectRatio,
            apiKey: openRouterKey,
            directedBy: providerLabel,
          });
          if (delegated) return delegated;
        }
      }
    }
  }

  // 2. VIDEO generation: try OpenAI Sora when OpenAI is active (or explicitly configured for video), else Cinema Motion Studio
  if (kind === 'video' && enginePref !== 'studio' && params.provider === 'openai' && openAiKey) {
    const soraVideo = await generateWithOpenAiSora({
      prompt: params.prompt,
      aspectRatio,
      apiKey: openAiKey,
      onStatus: params.onStatus,
    });
    if (soraVideo) return soraVideo;
  }

  // 3. Universal Cinema & Visual Studio (Claude, Gemini, OpenAI, OpenRouter, DeepSeek, Local)
  const verb =
    kind === 'gif'
      ? `Animating looping GIF with ${providerLabel}…`
      : kind === 'video'
        ? `Directing cinema video with ${providerLabel}…`
        : `Composing studio image with ${providerLabel}…`;
  params.onStatus?.(verb);

  return generateMotionMediaWithProvider({
    prompt: params.prompt,
    kind,
    aspectRatio,
    provider: params.provider,
    model: params.model,
  });
}

/**
 * Generates 1..4 media items in parallel and streams each finished item immediately via `onItemReady`.
 */
export async function orchestrateMediaBatch(params: {
  prompts: string[];
  request: MediaGenerationRequest;
  provider: AIProviderId;
  model: string;
  onStatus?: (label: string) => void;
  onItemReady?: (item: GeneratedMediaItem) => void;
}): Promise<GeneratedMediaItem[]> {
  const maxItems = params.request.kind === 'image' ? 4 : 2;
  const targets = params.prompts.slice(0, maxItems);
  if (targets.length === 0) return [];

  if (targets.length > 1) {
    params.onStatus?.(
      `Generating ${targets.length} ${params.request.kind === 'image' ? 'images' : params.request.kind === 'gif' ? 'GIFs' : 'videos'}…`
    );
  }

  const quality: 'high' | 'medium' = targets.length >= 3 ? 'medium' : 'high';
  const results = await Promise.all(
    targets.map(async (singlePrompt) => {
      const item = await orchestrateMediaGeneration({
        prompt: singlePrompt,
        request: { ...params.request, count: 1 },
        provider: params.provider,
        model: params.model,
        quality,
        onStatus: targets.length === 1 ? params.onStatus : undefined,
      });
      params.onItemReady?.(item);
      return item;
    })
  );

  return results;
}

export function formatGeneratedMediaForPrompt(items: GeneratedMediaItem[]): string {
  if (items.length === 0) return '';
  const lines = items.map(
    (item, i) =>
      `${i + 1}. [${item.kind.toUpperCase()}] ${item.visualSummary || item.title} (${item.width}x${item.height}` +
      `${item.durationSec ? `, ${item.durationSec}s` : ''})`
  );
  return (
    `GENERATED MEDIA ALREADY RENDERED CENTERED ABOVE YOUR REPLY:\n${lines.join('\n')}\n` +
    `Reply in 1–2 concise sentences acknowledging what was generated (do NOT repeat the raw prompt verbatim, do NOT write a long essay, and NEVER claim you cannot generate images, GIFs, or videos).`
  );
}

// ============================================================================
// Visual, Image & Graph/Chart Understanding Engine (supports DeepSeek & Vision LLMs)
// ============================================================================

export interface ResolvedVisionImage {
  label: string;
  mimeType: string;
  base64: string;
  cacheKey: string;
}

/**
 * Extracts structured summaries of Mermaid graphs/charts, numeric Markdown tables,
 * and previously generated media from recent chat history so ALL models — including
 * text-only DeepSeek — accurately understand charts, graphs, and visual results.
 */
export function buildGraphAndVisualHistorySummary(params: {
  messages: Array<{ role: string; content: string; generatedMedia?: GeneratedMediaItem[] }>;
}): string {
  const sections: string[] = [];

  // 1. Summarize previously generated images, GIFs, and videos across recent turns
  const priorMedia: string[] = [];
  params.messages.forEach((m, msgIdx) => {
    if (Array.isArray(m.generatedMedia) && m.generatedMedia.length > 0) {
      m.generatedMedia.forEach((item, i) => {
        priorMedia.push(
          `- Turn ${msgIdx + 1} #${i + 1} [${item.kind.toUpperCase()}]: ${item.visualSummary || item.title} (${item.width}x${item.height}${item.durationSec ? `, ${item.durationSec}s` : ''})`
        );
      });
    }
  });
  if (priorMedia.length > 0) {
    sections.push(`PREVIOUS VISUAL MEDIA IN THIS CHAT:\n${priorMedia.slice(-8).join('\n')}`);
  }

  // 2. Parse Mermaid graphs & charts from recent assistant/user results
  const graphInsights: string[] = [];
  for (const m of params.messages.slice(-6)) {
    const mermaidBlocks = [...m.content.matchAll(/```mermaid\s*\n([\s\S]*?)```/gi)];
    for (const block of mermaidBlocks.slice(0, 2)) {
      const code = block[1].trim();
      const lines = code
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l && !l.startsWith('%%'));
      if (lines.length === 0) continue;
      const chartType = lines[0].split(/\s+/)[0];
      if (/^pie\b/i.test(chartType)) {
        const slices = lines
          .slice(1)
          .filter((l) => l.includes(':'))
          .slice(0, 12)
          .join(', ');
        graphInsights.push(`- Pie chart (${lines[0]}): ${slices}`);
      } else if (/^xychart/i.test(chartType)) {
        const summary = lines.slice(0, 10).join(' | ');
        graphInsights.push(`- XY Chart: ${summary}`);
      } else {
        const edges = lines
          .slice(1)
          .filter((l) => /-->|==>|-.->|--|->|<--|:/.test(l))
          .slice(0, 14)
          .join('; ');
        graphInsights.push(`- Graph (${lines[0]}): ${edges || lines.slice(1, 8).join('; ')}`);
      }
    }

    // 3. Parse numeric Markdown tables (metrics / chart datasets) into min/max/trend facts
    const tableMatch = m.content.match(/(\|[^\n]+\|\n\|[\s:|-]+\|\n(?:\|[^\n]+\|\n?){2,})/);
    if (tableMatch) {
      const rows = tableMatch[1]
        .trim()
        .split('\n')
        .map((r) =>
          r
            .replace(/^\||\|$/g, '')
            .split('|')
            .map((c) => c.trim())
        );
      if (rows.length >= 4) {
        const headers = rows[0];
        const dataRows = rows.slice(2, 18);
        const colStats: string[] = [];
        for (let c = 1; c < Math.min(headers.length, 6); c++) {
          const vals = dataRows
            .map((r) => Number((r[c] ?? '').replace(/[^0-9eE.+-]/g, '')))
            .filter((n) => Number.isFinite(n));
          if (vals.length >= 2) {
            const min = Math.min(...vals);
            const max = Math.max(...vals);
            const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
            const trend = vals[vals.length - 1] > vals[0] ? 'rising' : vals[vals.length - 1] < vals[0] ? 'falling' : 'flat';
            colStats.push(`${headers[c]}: min=${min}, max=${max}, avg=${avg.toFixed(2)} (${trend})`);
          }
        }
        if (colStats.length > 0) {
          graphInsights.push(`- Data table (${dataRows.length} rows, cols: ${headers.join(', ')}): ${colStats.join(' · ')}`);
        }
      }
    }
  }

  if (graphInsights.length > 0) {
    sections.push(`PARSED GRAPHS & CHART DATA IN RECENT RESULTS:\n${graphInsights.slice(-5).join('\n')}`);
  }

  return sections.join('\n\n');
}

/**
 * Collects attached images (and referenced locally-cached generated images) for the current turn.
 */
export function resolveVisionImagesForTurn(params: {
  attachedImages?: AttachedImageInput[];
  recentMessages: Array<{ role: string; content: string; generatedMedia?: GeneratedMediaItem[] }>;
  userPrompt: string;
}): ResolvedVisionImage[] {
  const images: ResolvedVisionImage[] = [];

  // 1. User-attached/pasted images (always included, up to 4)
  for (const att of (params.attachedImages ?? []).slice(0, 4)) {
    const match = att.dataUrl.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,([\s\S]+)$/);
    if (!match) continue;
    const base64 = match[2];
    if (base64.length > 8_000_000) continue; // cap ~6MB per image
    const hash = crypto.createHash('sha1').update(base64.slice(0, 4096)).digest('hex').slice(0, 12);
    images.push({
      label: att.name || 'Attached image',
      mimeType: match[1],
      base64,
      cacheKey: `att-${hash}`,
    });
  }

  // 2. If user references previous images/charts in the conversation ("this image", "the graph above", "compare the images"),
  //    load up to 2 locally-cached native raster images from recent turns so vision models can literally re-inspect them!
  const referencesVisual =
    images.length === 0 &&
    /\b(image|picture|photo|chart|graph|plot|diagram|figure|screenshot|above|generated|look at|what is in|what's in|explain the visual|colors? in)\b/i.test(
      params.userPrompt
    );

  if (referencesVisual) {
    const recentCached = [...params.recentMessages]
      .reverse()
      .flatMap((m) => m.generatedMedia ?? [])
      .filter((item) => item.kind === 'image' && item.url && item.url.startsWith('/api/media/'))
      .slice(0, 2);

    for (const item of recentCached) {
      const filename = item.url!.replace('/api/media/', '');
      const cached = getCachedMediaFile(filename);
      if (!cached) continue;
      try {
        const buf = fs.readFileSync(cached.filePath);
        if (buf.length > 0 && buf.length <= 6_000_000) {
          images.push({
            label: item.title || filename,
            mimeType: cached.mimeType,
            base64: buf.toString('base64'),
            cacheKey: `media-${filename}`,
          });
        }
      } catch {
        // Ignore unreadable cache file
      }
    }
  }

  return images;
}

/**
 * Vision bridge for text-only providers like **DeepSeek** and offline **Local** models:
 * DeepSeek API rejects binary `image_url` blocks with HTTP 400. When images/charts are present
 * and the user is on DeepSeek, this uses any configured vision-capable provider (free Gemini,
 * OpenAI, Claude, or OpenRouter) to extract a concise, cached visual & chart-data readout
 * (axes, numbers, labels, trends, objects) so DeepSeek can reason over images and graphs accurately.
 */
export async function describeImagesForTextOnlyModel(
  images: ResolvedVisionImage[],
  userPrompt: string
): Promise<string> {
  if (images.length === 0) return '';

  const savedKeys = getAppSettings().apiKeys;
  const geminiKey =
    (process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
      ? process.env.GEMINI_API_KEY
      : '') || savedKeys.gemini;
  const openAiKey = process.env.OPENAI_API_KEY || savedKeys.openai || '';
  const anthropicKey = process.env.ANTHROPIC_API_KEY || savedKeys.anthropic || '';
  const openRouterKey = process.env.OPENROUTER_API_KEY || savedKeys.openrouter || '';

  const readerPrompt =
    `Concisely inspect this image for a downstream reasoning assistant answering: "${userPrompt.slice(0, 220)}". ` +
    `If it is a chart, graph, diagram, table, or screenshot, extract exact titles, axis labels, legends, numeric values, and trends. ` +
    `Otherwise describe key subjects, layout, colors, and visible text in 3–5 crisp sentences.`;

  const describeOne = async (img: ResolvedVisionImage): Promise<string> => {
    const cached = visionCaptionCache.get(img.cacheKey);
    if (cached) return cached;

    let caption = '';

    // 1. Free-tier Gemini vision (fast, accurate on charts/graphs & zero extra paid key needed)
    if (!caption && geminiKey) {
      try {
        if (!process.env.GEMINI_API_KEY && savedKeys.gemini) {
          process.env.GEMINI_API_KEY = savedKeys.gemini;
        }
        const ai = getServerGeminiClient();
        if (ai) {
          const resp = await ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: [
              {
                role: 'user',
                parts: [
                  { text: readerPrompt },
                  { inlineData: { mimeType: img.mimeType, data: img.base64 } },
                ],
              },
            ],
          });
          caption = (resp.text ?? '').trim();
        }
      } catch {
        // Fall through to next available vision provider
      }
    }

    // 2. OpenAI gpt-4.1-mini vision
    if (!caption && openAiKey) {
      try {
        const res = await fetch('https://api.openai.com/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${openAiKey}`,
          },
          signal: AbortSignal.timeout(25000),
          body: JSON.stringify({
            model: 'gpt-4.1-mini',
            max_tokens: 280,
            messages: [
              {
                role: 'user',
                content: [
                  { type: 'text', text: readerPrompt },
                  { type: 'image_url', image_url: { url: `data:${img.mimeType};base64,${img.base64}`, detail: 'auto' } },
                ],
              },
            ],
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
          caption = (data.choices?.[0]?.message?.content ?? '').trim();
        }
      } catch {
        // Fall through
      }
    }

    // 3. Anthropic Claude vision
    if (!caption && anthropicKey) {
      try {
        const mediaType =
          img.mimeType === 'image/jpeg' ||
          img.mimeType === 'image/png' ||
          img.mimeType === 'image/gif' ||
          img.mimeType === 'image/webp'
            ? img.mimeType
            : 'image/png';
        const res = await fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': anthropicKey,
            'anthropic-version': '2023-06-01',
          },
          signal: AbortSignal.timeout(25000),
          body: JSON.stringify({
            model: 'claude-3-5-haiku-latest',
            max_tokens: 280,
            messages: [
              {
                role: 'user',
                content: [
                  {
                    type: 'image',
                    source: { type: 'base64', media_type: mediaType, data: img.base64 },
                  },
                  { type: 'text', text: readerPrompt },
                ],
              },
            ],
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as { content?: { text?: string }[] };
          caption = (data.content?.map((c) => c.text ?? '').join('') ?? '').trim();
        }
      } catch {
        // Fall through
      }
    }

    // 4. OpenRouter vision fallback
    if (!caption && openRouterKey) {
      try {
        const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${openRouterKey}`,
            'HTTP-Referer': process.env.APP_URL || 'http://127.0.0.1:3000',
            'X-Title': 'lumina-chatbot',
          },
          signal: AbortSignal.timeout(25000),
          body: JSON.stringify({
            model: 'google/gemini-2.0-flash-exp:free',
            max_tokens: 280,
            messages: [
              {
                role: 'user',
                content: [
                  { type: 'text', text: readerPrompt },
                  { type: 'image_url', image_url: { url: `data:${img.mimeType};base64,${img.base64}` } },
                ],
              },
            ],
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
          caption = (data.choices?.[0]?.message?.content ?? '').trim();
        }
      } catch {
        // Ignore
      }
    }

    if (!caption) {
      caption = `Attached image "${img.label}" (${img.mimeType}). Note: active model is text-only and no vision helper key (Gemini/OpenAI/Claude/OpenRouter) is configured to read raw pixels directly.`;
    } else {
      if (visionCaptionCache.size > 48) {
        const firstKey = visionCaptionCache.keys().next().value;
        if (firstKey) visionCaptionCache.delete(firstKey);
      }
      visionCaptionCache.set(img.cacheKey, caption);
    }

    return `[Image: ${img.label}]\n${caption}`;
  };

  const descriptions = await Promise.all(images.map(describeOne));
  return `VISUAL INSPECTION OF ATTACHED / REFERENCED IMAGES:\n${descriptions.join('\n\n')}`;
}
