import { GoogleGenAI } from '@google/genai';
import { getAppSettings } from '../services/appSettingsStore.ts';
import type { AIProviderId } from '../types/lumina.ts';

const STUDIO3D_DIRECTOR_SYSTEM_PROMPT = `You are a professional 3D Studio Lighting, Material, and Camera Director.
Given a user request and a brief summary of the current 3D scene, return ONLY a compact JSON object (no markdown fences, no commentary) with any applicable keys:
{
  "summary": "short 4-10 word description of changes",
  "envPatch": {
    "lighting": "studio"|"product"|"warm"|"cool"|"rim"|"dramatic"|"sunset",
    "backdrop": "auto"|"light"|"dark"|"midnight"|"transparent"|"custom",
    "customBackdropColor": "#RRGGBB",
    "stageStyle": "shadow"|"mirror"|"podium"|"none",
    "cameraMode": "perspective"|"orthographic",
    "bloomEnabled": true|false,
    "bloomStrength": 0.0-1.5,
    "exposure": 0.7-1.6
  },
  "applyTo": "selected"|"all"|"none",
  "objectPatch": {
    "color": "#RRGGBB",
    "finish": "matte"|"ceramic"|"gloss"|"metal"|"gold"|"chrome"|"copper"|"glass"|"frosted"|"pearl"|"hologram"|"neon",
    "surfaceTexture": "none"|"brushed"|"marble"|"carbon"|"wood"|"frosted",
    "motion": "none"|"spin"|"float"|"pulse"|"orbit"|"bounce"|"sway"
  },
  "cameraPreset": "hero"|"front"|"back"|"top"|"side"|"left"|"iso",
  "addObjects": [
    { "kind": "shape"|"text", "shape": "box"|"sphere"|"blob"|"torus"|"torusKnot"|"star3d", "text": "TITLE", "color": "#RRGGBB", "finish": "gloss"|"chrome"|"gold"|"neon", "position": [x,y,z] }
  ]
}
Omit any keys that are not relevant to the request.`;

function extractJsonObject(raw: string): unknown | null {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  try {
    return JSON.parse(candidate.slice(start, end + 1));
  } catch {
    return null;
  }
}

async function directWithOpenAiCompatible(
  url: string,
  apiKey: string,
  model: string,
  userContent: string,
  engine: string
): Promise<{ rawPlan: unknown; engine: string } | null> {
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      signal: AbortSignal.timeout(14000),
      body: JSON.stringify({
        model,
        max_tokens: 512,
        temperature: 0.2,
        messages: [
          { role: 'system', content: STUDIO3D_DIRECTOR_SYSTEM_PROMPT },
          { role: 'user', content: userContent },
        ],
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const text = data.choices?.[0]?.message?.content;
    const rawPlan = text ? extractJsonObject(text) : null;
    return rawPlan ? { rawPlan, engine } : null;
  } catch {
    return null;
  }
}

async function directWithAnthropic(
  apiKey: string,
  userContent: string
): Promise<{ rawPlan: unknown; engine: string } | null> {
  try {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      signal: AbortSignal.timeout(14000),
      body: JSON.stringify({
        model: 'claude-3-5-haiku-latest',
        max_tokens: 512,
        system: STUDIO3D_DIRECTOR_SYSTEM_PROMPT,
        messages: [{ role: 'user', content: userContent }],
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { content?: { text?: string }[] };
    const text = data.content?.[0]?.text;
    const rawPlan = text ? extractJsonObject(text) : null;
    return rawPlan ? { rawPlan, engine: 'anthropic' } : null;
  } catch {
    return null;
  }
}

async function directWithGemini(
  apiKey: string,
  userContent: string
): Promise<{ rawPlan: unknown; engine: string } | null> {
  try {
    if (!apiKey) return null;
    const ai = new GoogleGenAI({ apiKey });
    const res = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: userContent,
      config: {
        systemInstruction: STUDIO3D_DIRECTOR_SYSTEM_PROMPT,
        temperature: 0.2,
        maxOutputTokens: 512,
      },
    });
    const rawPlan = res.text ? extractJsonObject(res.text) : null;
    return rawPlan ? { rawPlan, engine: 'gemini' } : null;
  } catch {
    return null;
  }
}

/**
 * DB-free multi-provider 3D Studio Scene Director.
 * Keeps all API keys server-side and fails over cleanly to local mode if no key is set.
 */
export async function directStudio3DScene(
  prompt: string,
  sceneBrief: string,
  preferredProvider?: AIProviderId
): Promise<{ rawPlan: unknown | null; engine: string }> {
  const settings = getAppSettings();
  const keys = settings.apiKeys;
  const active = preferredProvider ?? settings.selectedProvider;

  const geminiKey = process.env.GEMINI_API_KEY || keys.gemini || '';
  const openAiKey = process.env.OPENAI_API_KEY || keys.openai || '';
  const anthropicKey = process.env.ANTHROPIC_API_KEY || keys.anthropic || '';
  const deepSeekKey = process.env.DEEPSEEK_API_KEY || keys.deepseek || '';
  const openRouterKey = process.env.OPENROUTER_API_KEY || keys.openrouter || '';

  const userContent = `Current Scene:\n${sceneBrief}\n\nDirector Request:\n${prompt}`;

  const runners: Record<string, () => Promise<{ rawPlan: unknown; engine: string } | null>> = {
    anthropic: () => (anthropicKey ? directWithAnthropic(anthropicKey, userContent) : Promise.resolve(null)),
    openai: () =>
      openAiKey
        ? directWithOpenAiCompatible(
            'https://api.openai.com/v1/chat/completions',
            openAiKey,
            'gpt-4.1-mini',
            userContent,
            'openai'
          )
        : Promise.resolve(null),
    gemini: () => (geminiKey ? directWithGemini(geminiKey, userContent) : Promise.resolve(null)),
    deepseek: () =>
      deepSeekKey
        ? directWithOpenAiCompatible(
            'https://api.deepseek.com/chat/completions',
            deepSeekKey,
            'deepseek-chat',
            userContent,
            'deepseek'
          )
        : Promise.resolve(null),
    openrouter: () =>
      openRouterKey
        ? directWithOpenAiCompatible(
            'https://openrouter.ai/api/v1/chat/completions',
            openRouterKey,
            'openrouter/free',
            userContent,
            'openrouter'
          )
        : Promise.resolve(null),
  };

  const order = Array.from(
    new Set([active, 'anthropic', 'openai', 'gemini', 'deepseek', 'openrouter'].filter((p) => p in runners))
  );

  for (const p of order) {
    const result = await runners[p]();
    if (result) return result;
  }

  return { rawPlan: null, engine: 'local' };
}
