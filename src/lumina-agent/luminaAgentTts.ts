import { GoogleGenAI } from '@google/genai';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import { getAppSettings } from '../services/appSettingsStore.ts';
import type { AIProviderId } from '../types/lumina.ts';

export type AiTtsVoiceId =
  | 'gemini-kore'
  | 'gemini-puck'
  | 'gemini-fenrir'
  | 'gemini-charon'
  | 'gemini-zephyr'
  | 'openai-nova'
  | 'openai-onyx'
  | 'openai-alloy'
  | 'openai-shimmer'
  | 'deepseek-studio'
  | 'claude-studio';

export interface AiTtsVoiceSpec {
  id: AiTtsVoiceId;
  label: string;
  providerTag: string;
  style: string;
  backend: 'gemini' | 'openai' | 'deepseek-scripted' | 'claude-scripted';
  nativeVoice: string;
}

export const AI_TTS_VOICES: AiTtsVoiceSpec[] = [
  {
    id: 'gemini-kore',
    label: 'Kore',
    providerTag: 'Gemini Neural',
    style: 'Warm Studio',
    backend: 'gemini',
    nativeVoice: 'Kore',
  },
  {
    id: 'gemini-puck',
    label: 'Puck',
    providerTag: 'Gemini Neural',
    style: 'Upbeat & Clear',
    backend: 'gemini',
    nativeVoice: 'Puck',
  },
  {
    id: 'gemini-fenrir',
    label: 'Fenrir',
    providerTag: 'Gemini Neural',
    style: 'Instructor',
    backend: 'gemini',
    nativeVoice: 'Fenrir',
  },
  {
    id: 'gemini-charon',
    label: 'Charon',
    providerTag: 'Gemini Neural',
    style: 'Deep & Calm',
    backend: 'gemini',
    nativeVoice: 'Charon',
  },
  {
    id: 'gemini-zephyr',
    label: 'Zephyr',
    providerTag: 'Gemini Neural',
    style: 'Conversational',
    backend: 'gemini',
    nativeVoice: 'Zephyr',
  },
  {
    id: 'deepseek-studio',
    label: 'DeepSeek Narrator',
    providerTag: 'DeepSeek + Neural Voice',
    style: 'AI-Scripted Teacher',
    backend: 'deepseek-scripted',
    nativeVoice: 'Kore',
  },
  {
    id: 'claude-studio',
    label: 'Claude Narrator',
    providerTag: 'Claude + Neural Voice',
    style: 'Editorial Storyteller',
    backend: 'claude-scripted',
    nativeVoice: 'Zephyr',
  },
  {
    id: 'openai-nova',
    label: 'Nova',
    providerTag: 'OpenAI Neural',
    style: 'Crisp Presenter',
    backend: 'openai',
    nativeVoice: 'nova',
  },
  {
    id: 'openai-onyx',
    label: 'Onyx',
    providerTag: 'OpenAI Neural',
    style: 'Deep Keynote',
    backend: 'openai',
    nativeVoice: 'onyx',
  },
  {
    id: 'openai-alloy',
    label: 'Alloy',
    providerTag: 'OpenAI Neural',
    style: 'Balanced',
    backend: 'openai',
    nativeVoice: 'alloy',
  },
  {
    id: 'openai-shimmer',
    label: 'Shimmer',
    providerTag: 'OpenAI Neural',
    style: 'Expressive',
    backend: 'openai',
    nativeVoice: 'shimmer',
  },
];

// Dedicated v1beta audio client per Gemini Speech & Audio SDK specification.
// Cached per API key so key updates in desktop Settings take effect immediately.
let cachedAudioKey = '';
let cachedAudioAi: GoogleGenAI | null = null;

function getAudioGeminiClient(): GoogleGenAI | null {
  const settings = getAppSettings();
  const envKey =
    process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
      ? process.env.GEMINI_API_KEY.trim()
      : '';
  const apiKey = envKey || settings.apiKeys.gemini?.trim() || '';
  if (!apiKey) return null;
  if (cachedAudioAi && cachedAudioKey === apiKey) return cachedAudioAi;

  cachedAudioKey = apiKey;
  cachedAudioAi = new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
  return cachedAudioAi;
}

function resolveBcp47Language(lang?: string): string {
  const l = (lang ?? '').toLowerCase();
  if (l.includes('spanish')) return 'es-ES';
  if (l.includes('french')) return 'fr-FR';
  if (l.includes('german')) return 'de-DE';
  if (l.includes('italian')) return 'it-IT';
  if (l.includes('portuguese')) return 'pt-BR';
  if (l.includes('japanese')) return 'ja-JP';
  if (l.includes('korean')) return 'ko-KR';
  if (l.includes('chinese') || l.includes('mandarin')) return 'zh-CN';
  if (l.includes('hindi')) return 'hi-IN';
  if (l.includes('arabic')) return 'ar-XA';
  if (l.includes('russian')) return 'ru-RU';
  if (l.includes('turkish')) return 'tr-TR';
  if (l.includes('dutch')) return 'nl-NL';
  return 'en-US';
}

async function scriptNarrationWithDeepSeekOrClaude(params: {
  engine: 'deepseek' | 'claude';
  rawText: string;
  slideTitle?: string;
  language?: string;
}): Promise<string> {
  const settings = getAppSettings();
  const systemPrompt =
    'You are an engaging live presentation speaker. Rewrite the slide text below into a smooth, natural, conversational 2-to-4-sentence spoken narration (no bullet symbols, no markdown, no stage directions). Match the language of the input.';
  const userPrompt = [
    params.slideTitle ? `Slide title: ${params.slideTitle}` : '',
    params.language ? `Language: ${params.language}` : '',
    `Slide content:\n${params.rawText}`,
  ]
    .filter(Boolean)
    .join('\n');

  if (params.engine === 'deepseek') {
    const apiKey = process.env.DEEPSEEK_API_KEY || settings.apiKeys.deepseek || '';
    if (!apiKey) return params.rawText;
    try {
      const resp = await fetch('https://api.deepseek.com/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        signal: AbortSignal.timeout(15000),
        body: JSON.stringify({
          model: 'deepseek-chat',
          max_tokens: 240,
          temperature: 0.5,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
        }),
      });
      if (resp.ok) {
        const data = (await resp.json()) as { choices?: Array<{ message?: { content?: string } }> };
        const scripted = data.choices?.[0]?.message?.content?.trim();
        if (scripted) return scripted.slice(0, 1400);
      }
    } catch {
      // Keep original text if scripting fails
    }
    return params.rawText;
  }

  const anthropicKey = process.env.ANTHROPIC_API_KEY || settings.apiKeys.anthropic || '';
  if (!anthropicKey) return params.rawText;
  try {
    const resp = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': anthropicKey,
        'anthropic-version': '2023-06-01',
      },
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify({
        model: 'claude-3-5-haiku-latest',
        max_tokens: 240,
        system: systemPrompt,
        messages: [{ role: 'user', content: userPrompt }],
      }),
    });
    if (resp.ok) {
      const data = (await resp.json()) as { content?: Array<{ text?: string }> };
      const scripted = data.content?.[0]?.text?.trim();
      if (scripted) return scripted.slice(0, 1400);
    }
  } catch {
    // Keep original text if scripting fails
  }
  return params.rawText;
}

async function synthesizeWithGeminiTts(params: {
  text: string;
  voice: string;
  language: string;
}): Promise<{ audioBase64: string; mimeType: string; engine: string } | null> {
  const audioAi = getAudioGeminiClient();
  if (!audioAi) return null;

  try {
    const interaction = await (audioAi as unknown as {
      interactions: {
        create: (args: Record<string, unknown>) => Promise<{
          output_audio?: { data?: string; mime_type?: string };
          outputs?: Array<{ type?: string; data?: string; mime_type?: string }>;
        }>;
      };
    }).interactions.create({
      model: 'gemini-3.8-flash-lite-tts',
      input: params.text,
      response_format: { type: 'audio' },
      generation_config: {
        speech_config: [{ language: params.language, voice: params.voice }],
      },
      store: false,
    });

    const directData = interaction?.output_audio?.data;
    if (directData) {
      return {
        audioBase64: directData,
        mimeType: interaction.output_audio?.mime_type || 'audio/wav',
        engine: 'gemini-3.8-flash-lite-tts',
      };
    }

    const audioOut = interaction?.outputs?.find((o) => o?.type === 'audio' && o?.data);
    if (audioOut?.data) {
      return {
        audioBase64: audioOut.data,
        mimeType: audioOut.mime_type || 'audio/wav',
        engine: 'gemini-3.8-flash-lite-tts',
      };
    }
  } catch (err) {
    console.warn('[SlideTTS:Gemini] Error:', err instanceof Error ? err.message : err);
  }
  return null;
}

async function synthesizeWithOpenAiTts(params: {
  text: string;
  voice: string;
}): Promise<{ audioBase64: string; mimeType: string; engine: string } | null> {
  const settings = getAppSettings();
  const apiKey = process.env.OPENAI_API_KEY || settings.apiKeys.openai || '';
  if (!apiKey) return null;

  const models = ['gpt-4o-mini-tts', 'tts-1'];
  for (const model of models) {
    try {
      const resp = await fetch('https://api.openai.com/v1/audio/speech', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        signal: AbortSignal.timeout(30000),
        body: JSON.stringify({
          model,
          voice: params.voice,
          input: params.text,
          response_format: 'mp3',
        }),
      });
      if (!resp.ok) continue;
      const buf = Buffer.from(await resp.arrayBuffer());
      if (buf.length > 100) {
        return {
          audioBase64: buf.toString('base64'),
          mimeType: 'audio/mpeg',
          engine: `openai:${model}`,
        };
      }
    } catch (err) {
      console.warn(`[SlideTTS:OpenAI:${model}] Error:`, err instanceof Error ? err.message : err);
    }
  }
  return null;
}

/**
 * High-definition neural cloud TTS (no API key required) used seamlessly for
 * DeepSeek and other text-only providers — replaces ugly local Windows SAPI voices.
 */
function pickNeuralCloudVoice(bcp47: string): string {
  const code = bcp47.toLowerCase();
  if (code.startsWith('es')) return 'es-ES-AlvaroNeural';
  if (code.startsWith('fr')) return 'fr-FR-HenriNeural';
  if (code.startsWith('de')) return 'de-DE-ConradNeural';
  if (code.startsWith('it')) return 'it-IT-DiegoNeural';
  if (code.startsWith('pt')) return 'pt-BR-AntonioNeural';
  if (code.startsWith('ja')) return 'ja-JP-KeitaNeural';
  if (code.startsWith('ko')) return 'ko-KR-InJoonNeural';
  if (code.startsWith('zh')) return 'zh-CN-YunxiNeural';
  if (code.startsWith('hi')) return 'hi-IN-MadhurNeural';
  if (code.startsWith('ar')) return 'ar-SA-HamedNeural';
  if (code.startsWith('ru')) return 'ru-RU-DmitryNeural';
  if (code.startsWith('tr')) return 'tr-TR-AhmetNeural';
  if (code.startsWith('nl')) return 'nl-NL-MaartenNeural';
  return 'en-US-AndrewMultilingualNeural';
}

function cleanTextForNeuralTts(raw: string): string {
  return String(raw ?? '')
    .replace(/[*_`#>~]+/g, ' ')
    .replace(/&/g, ' and ')
    .replace(/[<>]/g, ' ')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function synthesizeWithNeuralCloudTts(params: {
  text: string;
  language: string;
}): Promise<{ audioBase64: string; mimeType: string; engine: string } | null> {
  const safeText = cleanTextForNeuralTts(params.text);
  if (!safeText) return null;
  const voice = pickNeuralCloudVoice(params.language);

  for (let attempt = 0; attempt < 2; attempt++) {
    const tts = new MsEdgeTTS();
    try {
      await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3);
      const { audioStream } = tts.toStream(safeText);
      const chunks: Buffer[] = [];
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => {
          try {
            tts.close();
          } catch {
            // ignore
          }
          reject(new Error('Neural TTS timeout'));
        }, 18000);
        audioStream.on('data', (chunk: Buffer) => chunks.push(chunk));
        audioStream.on('end', () => {
          clearTimeout(timer);
          resolve();
        });
        audioStream.on('error', (err: Error) => {
          clearTimeout(timer);
          reject(err);
        });
      });
      const buf = Buffer.concat(chunks);
      if (buf.length >= 512) {
        return {
          audioBase64: buf.toString('base64'),
          mimeType: 'audio/mpeg',
          engine: 'neural-cloud-tts',
        };
      }
    } catch (err) {
      console.warn(
        `[SlideTTS:NeuralCloud] Attempt ${attempt + 1} error:`,
        err instanceof Error ? err.message : err
      );
    } finally {
      try {
        tts.close();
      } catch {
        // ignore
      }
    }
  }
  return null;
}

export async function synthesizeSlideSpeechWithAi(params: {
  text: string;
  voiceId?: string;
  provider?: AIProviderId;
  slideTitle?: string;
  language?: string;
}): Promise<{
  audioBase64: string;
  mimeType: string;
  engine: string;
  voiceLabel: string;
  spokenScript: string;
  fallbackSpeech?: boolean;
}> {
  const cleanText = params.text.replace(/\s+/g, ' ').trim().slice(0, 2200);
  if (!cleanText) {
    throw new Error('Slide text is empty — nothing to narrate.');
  }

  const chosenSpec =
    AI_TTS_VOICES.find((v) => v.id === params.voiceId) ??
    (params.provider === 'deepseek'
      ? AI_TTS_VOICES.find((v) => v.id === 'deepseek-studio')!
      : params.provider === 'anthropic'
        ? AI_TTS_VOICES.find((v) => v.id === 'claude-studio')!
        : params.provider === 'openai'
          ? AI_TTS_VOICES.find((v) => v.id === 'openai-nova')!
          : AI_TTS_VOICES[0]);

  const bcp47 = resolveBcp47Language(params.language);

  // For DeepSeek Narrator & Claude Narrator, polish the slide bullets into natural spoken prose first
  let spokenScript = cleanText;
  if (chosenSpec.backend === 'deepseek-scripted') {
    spokenScript = await scriptNarrationWithDeepSeekOrClaude({
      engine: 'deepseek',
      rawText: cleanText,
      slideTitle: params.slideTitle,
      language: params.language,
    });
  } else if (chosenSpec.backend === 'claude-scripted') {
    spokenScript = await scriptNarrationWithDeepSeekOrClaude({
      engine: 'claude',
      rawText: cleanText,
      slideTitle: params.slideTitle,
      language: params.language,
    });
  }

  // Synthesize via high-definition neural AI speech (Gemini native TTS or OpenAI neural TTS)
  let audio: { audioBase64: string; mimeType: string; engine: string } | null = null;

  if (chosenSpec.backend === 'openai') {
    audio =
      (await synthesizeWithOpenAiTts({ text: spokenScript, voice: chosenSpec.nativeVoice })) ??
      (await synthesizeWithGeminiTts({ text: spokenScript, voice: 'Kore', language: bcp47 }));
  } else {
    audio =
      (await synthesizeWithGeminiTts({
        text: spokenScript,
        voice: chosenSpec.nativeVoice,
        language: bcp47,
      })) ??
      (await synthesizeWithOpenAiTts({ text: spokenScript, voice: 'nova' }));
  }

  if (!audio) {
    // Seamless free neural cloud voice fallback (works out of the box for DeepSeek!)
    audio = await synthesizeWithNeuralCloudTts({ text: spokenScript, language: bcp47 });
  }

  if (!audio) {
    throw new Error('Unable to synthesize natural voice audio right now. Please check your internet connection.');
  }

  return {
    audioBase64: audio.audioBase64,
    mimeType: audio.mimeType,
    engine:
      chosenSpec.backend === 'deepseek-scripted'
        ? `deepseek+${audio.engine}`
        : chosenSpec.backend === 'claude-scripted'
          ? `claude+${audio.engine}`
          : audio.engine,
    voiceLabel: `${chosenSpec.label} · ${chosenSpec.providerTag}`,
    spokenScript,
  };
}
