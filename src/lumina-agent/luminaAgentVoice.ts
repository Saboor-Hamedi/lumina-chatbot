import { GoogleGenAI } from '@google/genai';
import { getAppSettings } from '../services/appSettingsStore.ts';
import type { AIProviderId } from '../types/lumina.ts';

const VOICE_POLISH_SYSTEM_PROMPT =
  'Fix grammar, spelling, punctuation, capitalization, and remove spoken fillers (um, uh, erm, like) in this voice transcript. ' +
  'Preserve the exact meaning, natural tone, and all technical terms or proper nouns. ' +
  'Return ONLY the corrected text with no surrounding quotes, markdown, or commentary.';

function offlineVoicePolish(raw: string): string {
  const noFillers = raw
    .replace(/\b(um+|uh+|erm+|ah+)\b[,\s]*/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!noFillers) return raw.trim();
  const capped = noFillers.charAt(0).toUpperCase() + noFillers.slice(1);
  return /[.!?]$/.test(capped) ? capped : `${capped}.`;
}

async function polishWithOpenAiCompatible(
  url: string,
  apiKey: string,
  model: string,
  text: string,
  engine: string
): Promise<{ polished: string; engine: string } | null> {
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      signal: AbortSignal.timeout(12000),
      body: JSON.stringify({
        model,
        max_tokens: 512,
        temperature: 0.1,
        messages: [
          { role: 'system', content: VOICE_POLISH_SYSTEM_PROMPT },
          { role: 'user', content: text },
        ],
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const out = data.choices?.[0]?.message?.content?.trim();
    return out ? { polished: out, engine } : null;
  } catch {
    return null;
  }
}

async function polishWithAnthropic(
  apiKey: string,
  text: string
): Promise<{ polished: string; engine: string } | null> {
  try {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      signal: AbortSignal.timeout(12000),
      body: JSON.stringify({
        model: 'claude-3-5-haiku-latest',
        max_tokens: 512,
        system: VOICE_POLISH_SYSTEM_PROMPT,
        messages: [{ role: 'user', content: text }],
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { content?: { text?: string }[] };
    const out = data.content?.[0]?.text?.trim();
    return out ? { polished: out, engine: 'anthropic' } : null;
  } catch {
    return null;
  }
}

async function polishWithGemini(
  apiKey: string,
  text: string
): Promise<{ polished: string; engine: string } | null> {
  try {
    if (!apiKey) return null;
    const ai = new GoogleGenAI({ apiKey });
    const res = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: text,
      config: {
        systemInstruction: VOICE_POLISH_SYSTEM_PROMPT,
        temperature: 0.1,
        maxOutputTokens: 512,
      },
    });
    const out = res.text?.trim();
    return out ? { polished: out, engine: 'gemini' } : null;
  } catch {
    return null;
  }
}

let cachedSttModels: { ids: string[]; fetchedAt: number } | null = null;
let cachedAudioModels: { ids: string[]; fetchedAt: number } | null = null;

/**
 * Dynamically discovers live Speech-to-Text models on OpenRouter's dedicated
 * `/api/v1/audio/transcriptions/models` endpoint (free models like
 * `fish-audio/transcribe-2-pro:free` first, then fast paid STT models).
 */
async function getOpenRouterSttModelIds(apiKey: string): Promise<string[]> {
  if (cachedSttModels && Date.now() - cachedSttModels.fetchedAt < 10 * 60 * 1000) {
    return cachedSttModels.ids;
  }
  const defaults = [
    'fish-audio/transcribe-2-pro:free',
    'openai/whisper-large-v3',
    'cohere/transcribe-2',
  ];
  try {
    const res = await fetch('https://openrouter.ai/api/v1/audio/transcriptions/models', {
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      signal: AbortSignal.timeout(10000),
    });
    if (res.ok) {
      const payload = (await res.json()) as {
        data?: Array<{
          id: string;
          pricing?: { prompt?: string; completion?: string; audio?: string };
        }>;
      };
      const models = (payload.data ?? []).filter((m) => Boolean(m?.id));
      models.sort((a, b) => {
        const aFree = a.id.endsWith(':free') || Number(a.pricing?.prompt ?? '1') <= 0;
        const bFree = b.id.endsWith(':free') || Number(b.pricing?.prompt ?? '1') <= 0;
        if (aFree !== bFree) return aFree ? -1 : 1;
        return 0;
      });
      const ids = Array.from(new Set([...models.slice(0, 6).map((m) => m.id), ...defaults]));
      cachedSttModels = { ids, fetchedAt: Date.now() };
      return ids;
    }
  } catch {
    // Use defaults
  }
  return defaults;
}

/**
 * Dynamically discovers live audio-input chat models from OpenRouter as a secondary fallback.
 */
async function getOpenRouterAudioModelIds(apiKey: string): Promise<string[]> {
  if (cachedAudioModels && Date.now() - cachedAudioModels.fetchedAt < 10 * 60 * 1000) {
    return cachedAudioModels.ids;
  }
  try {
    const res = await fetch('https://openrouter.ai/api/v1/models', {
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      signal: AbortSignal.timeout(10000),
    });
    if (res.ok) {
      const payload = (await res.json()) as {
        data?: Array<{
          id: string;
          architecture?: { input_modalities?: string[] };
          pricing?: { prompt?: string; completion?: string };
        }>;
      };
      const audioModels = (payload.data ?? []).filter((m) =>
        Array.isArray(m.architecture?.input_modalities) &&
        m.architecture!.input_modalities!.includes('audio')
      );
      audioModels.sort((a, b) => {
        const costA = Number(a.pricing?.prompt ?? '1') + Number(a.pricing?.completion ?? '1');
        const costB = Number(b.pricing?.prompt ?? '1') + Number(b.pricing?.completion ?? '1');
        const aFree = Number.isFinite(costA) && costA <= 0;
        const bFree = Number.isFinite(costB) && costB <= 0;
        if (aFree !== bFree) return aFree ? -1 : 1;
        const aFlash = /gemini.*flash/i.test(a.id) ? 0 : 1;
        const bFlash = /gemini.*flash/i.test(b.id) ? 0 : 1;
        if (aFlash !== bFlash) return aFlash - bFlash;
        return costA - costB;
      });
      const ids = audioModels.slice(0, 5).map((m) => m.id);
      if (ids.length > 0) {
        cachedAudioModels = { ids, fetchedAt: Date.now() };
        return ids;
      }
    }
  } catch {
    // Fall back to known current audio models
  }
  return ['google/gemini-2.5-flash', 'google/gemini-2.0-flash-001', 'openai/gpt-4o-audio-preview'];
}

/**
 * Transcribe recorded audio (16 kHz mono WAV base64) and auto-polish grammar in one step.
 * Priority:
 *  1) Google Gemini native multimodal audio (when configured)
 *  2) OpenRouter dedicated Speech-to-Text endpoint (`/api/v1/audio/transcriptions`,
 *     including free flagship models like `fish-audio/transcribe-2-pro:free`)
 *  3) OpenRouter multimodal chat audio fallback
 * Always finishes by polishing grammar with the user's active model.
 */
export async function luminaAgentTranscribeAudio(
  audioBase64: string,
  mimeType: string,
  preferredProvider?: AIProviderId
): Promise<{ text: string; engine: string; error?: string }> {
  const cleanB64 = audioBase64.replace(/^data:[^;]+;base64,/, '').trim();
  if (!cleanB64) return { text: '', engine: 'none', error: 'No audio was recorded.' };

  const settings = getAppSettings();
  const keys = settings.apiKeys;
  const geminiKey = keys.gemini || process.env.GEMINI_API_KEY || '';
  const openRouterKey = keys.openrouter || process.env.OPENROUTER_API_KEY || '';

  const format = mimeType.includes('mp3')
    ? 'mp3'
    : mimeType.includes('mp4')
      ? 'mp4'
      : mimeType.includes('ogg')
        ? 'ogg'
        : 'wav';

  const transcribePrompt =
    'Transcribe the spoken audio accurately into clean text. Fix grammar, punctuation, and capitalization, ' +
    'and remove spoken fillers (um, uh). Preserve the speaker\'s exact meaning and technical terms. ' +
    'If there is only silence or background noise, return an empty string. ' +
    'Return ONLY the final polished transcript with no quotes or explanation.';

  // 1. Google Gemini native multimodal audio transcription + polish
  if (geminiKey) {
    const ai = new GoogleGenAI({ apiKey: geminiKey });
    const cleanMime = (mimeType || 'audio/wav').split(';')[0].trim();
    for (const model of ['gemini-2.5-flash', 'gemini-2.0-flash']) {
      try {
        const res = await ai.models.generateContent({
          model,
          contents: [
            {
              role: 'user',
              parts: [
                { inlineData: { mimeType: cleanMime, data: cleanB64 } },
                { text: transcribePrompt },
              ],
            },
          ],
          config: { temperature: 0.1, maxOutputTokens: 1024 },
        });
        const out = res.text?.trim();
        if (out) {
          if (preferredProvider && preferredProvider !== 'gemini') {
            const refined = await luminaAgentPolishVoice(out, preferredProvider);
            return { text: refined.polished, engine: `gemini+${refined.engine}` };
          }
          return { text: out, engine: 'gemini' };
        }
      } catch {
        // Try next model
      }
    }
  }

  // 2. OpenRouter dedicated Speech-to-Text endpoint (works on FREE accounts too!)
  if (openRouterKey) {
    const sttModels = await getOpenRouterSttModelIds(openRouterKey);
    for (const model of sttModels) {
      try {
        const res = await fetch('https://openrouter.ai/api/v1/audio/transcriptions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${openRouterKey}`,
            'HTTP-Referer': 'https://lumina-chatbot.local',
            'X-Title': 'Lumina Chatbot',
          },
          signal: AbortSignal.timeout(25000),
          body: JSON.stringify({
            model,
            input_audio: { data: cleanB64, format },
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as { text?: string };
          const rawText = data.text?.trim();
          if (rawText) {
            const refined = await luminaAgentPolishVoice(rawText, preferredProvider);
            return { text: refined.polished, engine: `stt+${refined.engine}` };
          }
        }
      } catch {
        // Try next STT model
      }
    }

    // 3. OpenRouter multimodal chat audio fallback
    const candidateModels = await getOpenRouterAudioModelIds(openRouterKey);
    for (const model of candidateModels) {
      try {
        const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${openRouterKey}`,
            'HTTP-Referer': 'https://lumina-chatbot.local',
            'X-Title': 'Lumina Chatbot',
          },
          signal: AbortSignal.timeout(25000),
          body: JSON.stringify({
            model,
            max_tokens: 1024,
            temperature: 0.1,
            messages: [
              {
                role: 'user',
                content: [
                  { type: 'text', text: transcribePrompt },
                  { type: 'input_audio', input_audio: { data: cleanB64, format } },
                ],
              },
            ],
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
          const out = data.choices?.[0]?.message?.content?.trim();
          if (out) {
            if (preferredProvider && preferredProvider !== 'openrouter') {
              const refined = await luminaAgentPolishVoice(out, preferredProvider);
              return { text: refined.polished, engine: `openrouter+${refined.engine}` };
            }
            return { text: out, engine: 'openrouter' };
          }
        }
      } catch {
        // Try next live audio model
      }
    }
  }

  return {
    text: '',
    engine: 'none',
    error: 'Could not transcribe right now — please try speaking again.',
  };
}

/**
 * Lumina Agent unified voice grammar & phrasing polisher.
 * Works across ALL configured cloud providers (Claude, Gemini, DeepSeek, OpenRouter)
 * starting with the user's active provider, with automatic failover and offline fallback.
 */
export async function luminaAgentPolishVoice(
  rawText: string,
  preferredProvider?: AIProviderId
): Promise<{ polished: string; engine: string }> {
  const cleaned = rawText.replace(/\s+/g, ' ').trim();
  if (!cleaned) return { polished: '', engine: 'local' };

  const settings = getAppSettings();
  const keys = settings.apiKeys;
  const active = preferredProvider ?? settings.selectedProvider;

  const geminiKey = process.env.GEMINI_API_KEY || keys.gemini || '';
  const openAiKey = process.env.OPENAI_API_KEY || keys.openai || '';
  const anthropicKey = process.env.ANTHROPIC_API_KEY || keys.anthropic || '';
  const deepSeekKey = process.env.DEEPSEEK_API_KEY || keys.deepseek || '';
  const openRouterKey = process.env.OPENROUTER_API_KEY || keys.openrouter || '';

  const runners: Record<string, () => Promise<{ polished: string; engine: string } | null>> = {
    anthropic: () => (anthropicKey ? polishWithAnthropic(anthropicKey, cleaned) : Promise.resolve(null)),
    openai: () =>
      openAiKey
        ? polishWithOpenAiCompatible(
            'https://api.openai.com/v1/chat/completions',
            openAiKey,
            'gpt-4.1-mini',
            cleaned,
            'openai'
          )
        : Promise.resolve(null),
    gemini: () => (geminiKey ? polishWithGemini(geminiKey, cleaned) : Promise.resolve(null)),
    deepseek: () =>
      deepSeekKey
        ? polishWithOpenAiCompatible(
            'https://api.deepseek.com/chat/completions',
            deepSeekKey,
            'deepseek-chat',
            cleaned,
            'deepseek'
          )
        : Promise.resolve(null),
    openrouter: () =>
      openRouterKey
        ? polishWithOpenAiCompatible(
            'https://openrouter.ai/api/v1/chat/completions',
            openRouterKey,
            'openrouter/free',
            cleaned,
            'openrouter'
          )
        : Promise.resolve(null),
  };

  // Try active provider first, then failover across all other configured cloud providers
  const order = Array.from(
    new Set([active, 'anthropic', 'openai', 'gemini', 'deepseek', 'openrouter'].filter((p) => p in runners))
  );

  for (const p of order) {
    const result = await runners[p]();
    if (result) return result;
  }

  return { polished: offlineVoicePolish(cleaned), engine: 'local' };
}
