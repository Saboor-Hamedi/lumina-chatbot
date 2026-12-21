/**
 * Slide Multi-Provider JSON Client
 * Invokes OpenAI-compatible (DeepSeek, OpenAI, OpenRouter, etc.), Anthropic, or Gemini models and extracts validated JSON responses.
 *
 * Module guideline: Keep this file focused and strictly under 700 lines of code
 * (comments excluded). Split into a sibling module under ./slides/ if it grows.
 */

import { getServerGeminiClient } from '../../services/embeddings.ts';
import {
  clampProviderMaxTokens,
  normalizeProviderModel,
  resolveConfiguredProviders,
  resolveGeminiCandidates,
} from '../../services/llmProviderConfig.ts';
import type { AIProviderId } from '../../types/lumina.ts';

export function extractJsonObject(raw: string): Record<string, unknown> | null {
  // Strip <think>...</think> blocks produced by reasoning models (DeepSeek R1, Qwen, etc.)
  const withoutThink = raw.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  const fenced = withoutThink.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : withoutThink;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  const slice = candidate.slice(start, end + 1);
  try {
    const parsed = JSON.parse(slice);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    // Attempt light cleanup: trailing commas & literal control characters (newlines/tabs) inside JSON strings
    try {
      let inStr = false;
      let esc = false;
      let escaped = '';
      for (let i = 0; i < slice.length; i++) {
        const ch = slice[i];
        if (inStr) {
          if (esc) {
            escaped += ch;
            esc = false;
          } else if (ch === '\\') {
            escaped += ch;
            esc = true;
          } else if (ch === '"') {
            escaped += ch;
            inStr = false;
          } else if (ch === '\n') {
            escaped += '\\n';
          } else if (ch === '\r') {
            escaped += '\\r';
          } else if (ch === '\t') {
            escaped += '\\t';
          } else {
            escaped += ch;
          }
        } else {
          if (ch === '"') inStr = true;
          escaped += ch;
        }
      }
      const repaired = escaped.replace(/,\s*([}\]])/g, '$1');
      const parsed = JSON.parse(repaired);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : null;
    } catch {
      return null;
    }
  }
}

export async function callOpenAiCompatibleJson(params: {
  url: string;
  apiKey?: string;
  model: string;
  systemPrompt: string;
  userPrompt: string;
  maxTokens: number;
  engine: string;
  extraHeaders?: Record<string, string>;
}): Promise<{ json: Record<string, unknown>; engine: string } | null> {
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(params.extraHeaders ?? {}),
    };
    if (params.apiKey) {
      headers.Authorization = `Bearer ${params.apiKey}`;
    }

    const effectiveModel = normalizeProviderModel(params.engine, params.model);
    const bodyPayload: Record<string, unknown> = {
      model: effectiveModel,
      max_tokens: clampProviderMaxTokens(params.engine, effectiveModel, params.maxTokens),
      messages: [
        { role: 'system', content: params.systemPrompt },
        { role: 'user', content: params.userPrompt },
      ],
    };
    if (!/^(o1|o3|o4|deepseek-reasoner)/i.test(effectiveModel)) {
      bodyPayload.temperature = 0.45;
      if (params.engine === 'deepseek' || params.engine === 'openai') {
        bodyPayload.response_format = { type: 'json_object' };
      }
    }

    const sendReq = async (modelName: string) => {
      const normalized = normalizeProviderModel(params.engine, modelName);
      const effectiveMax = clampProviderMaxTokens(params.engine, normalized, params.maxTokens);
      const payload: Record<string, unknown> = {
        ...bodyPayload,
        model: normalized,
        max_tokens: effectiveMax,
      };
      return fetch(params.url, {
        method: 'POST',
        headers,
        signal: AbortSignal.timeout(45000),
        body: JSON.stringify(payload),
      });
    };

    let res = await sendReq(effectiveModel);
    if (
      !res.ok &&
      params.engine === 'deepseek' &&
      effectiveModel !== 'deepseek-chat' &&
      (res.status === 400 || res.status === 404)
    ) {
      res = await sendReq('deepseek-chat');
    }
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      console.warn(`[SlidesAgent:${params.engine}] HTTP ${res.status}: ${errText.slice(0, 180)}`);
      return null;
    }
    const data = (await res.json()) as {
      choices?: { message?: { content?: string; reasoning_content?: string }; finish_reason?: string }[];
    };
    const choice = data.choices?.[0];
    const text = choice?.message?.content || '';
    const parsed = text ? extractJsonObject(text) : null;
    if (!parsed) {
      console.warn(
        `[SlidesAgent:${params.engine}] Could not parse JSON (len=${text.length}, finish=${choice?.finish_reason ?? 'unknown'}).`
      );
    }
    return parsed ? { json: parsed, engine: params.engine } : null;
  } catch (err) {
    console.warn(`[SlidesAgent:${params.engine}] Request error:`, err instanceof Error ? err.message : err);
    return null;
  }
}

export async function callAnthropicJson(params: {
  apiKey: string;
  model?: string;
  systemPrompt: string;
  userPrompt: string;
  maxTokens: number;
}): Promise<{ json: Record<string, unknown>; engine: string } | null> {
  try {
    const modelName =
      params.model && params.model.startsWith('claude-') ? params.model : 'claude-3-5-haiku-latest';
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': params.apiKey,
        'anthropic-version': '2023-06-01',
      },
      signal: AbortSignal.timeout(55000),
      body: JSON.stringify({
        model: modelName,
        max_tokens: clampProviderMaxTokens('anthropic', modelName, params.maxTokens),
        system: params.systemPrompt,
        messages: [{ role: 'user', content: params.userPrompt }],
      }),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      console.warn(`[SlidesAgent:anthropic] HTTP ${res.status}: ${errText.slice(0, 180)}`);
      return null;
    }
    const data = (await res.json()) as { content?: { text?: string }[] };
    const text = data.content?.[0]?.text;
    const parsed = text ? extractJsonObject(text) : null;
    return parsed ? { json: parsed, engine: 'anthropic' } : null;
  } catch (err) {
    console.warn('[SlidesAgent:anthropic] Request error:', err instanceof Error ? err.message : err);
    return null;
  }
}

export async function callGeminiJson(params: {
  preferredModel?: string;
  systemPrompt: string;
  userPrompt: string;
  maxTokens: number;
}): Promise<{ json: Record<string, unknown>; engine: string } | null> {
  try {
    const ai = getServerGeminiClient();
    if (!ai) return null;

    const candidates = resolveGeminiCandidates(params.preferredModel);

    for (const modelName of candidates) {
      try {
        const res = await ai.models.generateContent({
          model: modelName,
          contents: params.userPrompt,
          config: {
            systemInstruction: params.systemPrompt,
            temperature: 0.45,
            maxOutputTokens: params.maxTokens,
            responseMimeType: 'application/json',
          },
        });
        const parsed = res.text ? extractJsonObject(res.text) : null;
        if (parsed) return { json: parsed, engine: `gemini:${modelName}` };
      } catch (err) {
        console.warn(
          `[SlidesAgent:gemini:${modelName}] Attempt failed:`,
          err instanceof Error ? err.message : err
        );
      }
    }
    return null;
  } catch {
    return null;
  }
}

export async function invokeMultiProviderSlideJson(params: {
  systemPrompt: string;
  userPrompt: string;
  maxTokens: number;
  preferredProvider?: AIProviderId;
  preferredModel?: string;
}): Promise<{ json: Record<string, unknown>; engine: string } | null> {
  const cfg = resolveConfiguredProviders(params.preferredProvider);
  const active = cfg.activeProvider;
  const { geminiAvailable, openAiKey, anthropicKey, deepSeekKey, openRouterKey, localBaseUrl } = cfg;

  const runners: Record<string, () => Promise<{ json: Record<string, unknown>; engine: string } | null>> = {
    anthropic: () =>
      anthropicKey
        ? callAnthropicJson({
            apiKey: anthropicKey,
            model: active === 'anthropic' ? params.preferredModel : undefined,
            systemPrompt: params.systemPrompt,
            userPrompt: params.userPrompt,
            maxTokens: params.maxTokens,
          })
        : Promise.resolve(null),
    openai: () =>
      openAiKey
        ? callOpenAiCompatibleJson({
            url: 'https://api.openai.com/v1/chat/completions',
            apiKey: openAiKey,
            model: active === 'openai' && params.preferredModel ? params.preferredModel : 'gpt-4.1-mini',
            systemPrompt: params.systemPrompt,
            userPrompt: params.userPrompt,
            maxTokens: params.maxTokens,
            engine: 'openai',
          })
        : Promise.resolve(null),
    gemini: () =>
      geminiAvailable
        ? callGeminiJson({
            preferredModel: active === 'gemini' ? params.preferredModel : undefined,
            systemPrompt: params.systemPrompt,
            userPrompt: params.userPrompt,
            maxTokens: params.maxTokens,
          })
        : Promise.resolve(null),
    deepseek: () =>
      deepSeekKey
        ? callOpenAiCompatibleJson({
            url: 'https://api.deepseek.com/chat/completions',
            apiKey: deepSeekKey,
            model: active === 'deepseek' && params.preferredModel ? params.preferredModel : 'deepseek-chat',
            systemPrompt: params.systemPrompt,
            userPrompt: params.userPrompt,
            maxTokens: params.maxTokens,
            engine: 'deepseek',
          })
        : Promise.resolve(null),
    openrouter: () =>
      openRouterKey
        ? callOpenAiCompatibleJson({
            url: 'https://openrouter.ai/api/v1/chat/completions',
            apiKey: openRouterKey,
            model:
              active === 'openrouter' && params.preferredModel
                ? params.preferredModel
                : 'openrouter/free',
            systemPrompt: params.systemPrompt,
            userPrompt: params.userPrompt,
            maxTokens: params.maxTokens,
            engine: 'openrouter',
            extraHeaders: {
              'HTTP-Referer': process.env.APP_URL || 'http://127.0.0.1:3000',
              'X-Title': 'lumina-chatbot',
            },
          })
        : Promise.resolve(null),
    local: () =>
      active === 'local' && params.preferredModel && params.preferredModel !== 'lumina-offline-rag'
        ? callOpenAiCompatibleJson({
            url: `${localBaseUrl}/v1/chat/completions`,
            model: params.preferredModel,
            systemPrompt: params.systemPrompt,
            userPrompt: params.userPrompt,
            maxTokens: params.maxTokens,
            engine: 'local-llm',
          })
        : Promise.resolve(null),
  };

  const order = Array.from(
    new Set([active, 'gemini', 'openai', 'anthropic', 'deepseek', 'openrouter'].filter((p) => p in runners))
  );

  for (const p of order) {
    const result = await runners[p]();
    if (result) return result;
  }
  return null;
}

/**
 * Generates a high-impact visual for a slide using native raster AI image APIs
 * (OpenAI / OpenRouter via Lumina Media Studio) when configured, and falls back
 * seamlessly to a bespoke template-matched editorial SVG artwork so every visual
 * renders crisply offline and in 1920x1080 PDF exports.
 */
/**
 * Free, zero-API-key editorial photography lookup via Wikimedia Commons.
 * Used automatically when no OpenAI/OpenRouter image key is configured
 * (e.g. DeepSeek-only setups), falling back gracefully to bespoke SVG art.
 */
