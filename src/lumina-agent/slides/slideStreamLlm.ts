/**
 * Multi-Provider Streaming LLM Client for Inline Slide Agent
 * Streams real token deltas + reasoning/thinking traces from OpenAI-compatible
 * (DeepSeek, OpenAI, OpenRouter, Ollama/Local), Anthropic, and Gemini APIs.
 *
 * Guarantees strict per-provider connection & inactivity timeouts, automatic
 * DeepSeek `deepseek-flash` -> `deepseek-chat` fallback, and immediate AbortSignal
 * cancellation so the inline agent can never hang indefinitely.
 *
 * Module guideline: Keep this file focused and strictly under 700 lines of code.
 */

import { getAppSettings } from '../../services/appSettingsStore.ts';
import { getServerGeminiClient } from '../../services/embeddings.ts';
import type { AIProviderId } from '../../types/lumina.ts';

export interface ProviderAttemptEvent {
  provider: string;
  model: string;
  status: 'connecting' | 'streaming' | 'fallback' | 'failed';
  detail?: string;
}

export interface StreamSlideLlmCallbacks {
  onThinking?: (chunk: string) => void;
  onContent?: (chunk: string) => void;
  onProviderAttempt?: (info: ProviderAttemptEvent) => void;
}

export interface StreamSlideLlmResult {
  text: string;
  thinking: string;
  engine: string;
}

interface StreamChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

/**
 * Combines a parent user-cancellation AbortSignal with a hard timeout so
 * network requests ALWAYS enforce timeouts even when a parent signal exists.
 */
function createLinkedTimeoutSignal(
  parent: AbortSignal | undefined,
  timeoutMs: number
): { signal: AbortSignal; clear: () => void; isTimedOut: () => boolean } {
  const controller = new AbortController();
  let timedOut = false;

  const onParentAbort = () => controller.abort();
  if (parent) {
    if (parent.aborted) {
      controller.abort();
    } else {
      parent.addEventListener('abort', onParentAbort, { once: true });
    }
  }

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  return {
    signal: controller.signal,
    isTimedOut: () => timedOut,
    clear: () => {
      clearTimeout(timer);
      if (parent) parent.removeEventListener('abort', onParentAbort);
    },
  };
}

/** Races an async chunk read against an inactivity timeout + parent abort signal. */
function raceWithTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  parent?: AbortSignal
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    if (parent?.aborted) {
      reject(new Error('Aborted'));
      return;
    }
    const timer = setTimeout(() => reject(new Error('Stream inactivity timeout')), timeoutMs);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error('Aborted'));
    };
    parent?.addEventListener('abort', onAbort, { once: true });

    promise.then(
      (val) => {
        clearTimeout(timer);
        parent?.removeEventListener('abort', onAbort);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        parent?.removeEventListener('abort', onAbort);
        reject(err);
      }
    );
  });
}

async function streamOpenAiCompatible(params: {
  url: string;
  apiKey?: string;
  model: string;
  messages: StreamChatMessage[];
  maxTokens: number;
  engine: string;
  jsonMode?: boolean;
  extraHeaders?: Record<string, string>;
  callbacks: StreamSlideLlmCallbacks;
  signal?: AbortSignal;
}): Promise<StreamSlideLlmResult | null> {
  if (params.signal?.aborted) return null;

  const normalizeModelForEngine = (m: string) => {
    // DeepSeek official API only accepts 'deepseek-chat' or 'deepseek-reasoner' (not 'deepseek-flash')
    if (params.engine === 'deepseek' && !/^(deepseek-chat|deepseek-reasoner)$/i.test(m)) {
      return 'deepseek-chat';
    }
    return m;
  };

  const clampMaxTokensForModel = (m: string, requested: number) => {
    if (params.engine === 'deepseek' && /deepseek-chat/i.test(m)) {
      return Math.min(8192, requested);
    }
    return requested;
  };

  const attemptModel = async (
    modelName: string,
    maxTokensOverride?: number,
    useJsonFormat = true
  ): Promise<Response | null> => {
    const linked = createLinkedTimeoutSignal(params.signal, 30_000);
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        ...(params.extraHeaders ?? {}),
      };
      if (params.apiKey) headers.Authorization = `Bearer ${params.apiKey}`;

      const effectiveMaxTokens = clampMaxTokensForModel(
        modelName,
        maxTokensOverride ?? params.maxTokens
      );
      const bodyPayload: Record<string, unknown> = {
        model: modelName,
        max_tokens: effectiveMaxTokens,
        stream: true,
        messages: params.messages,
      };
      const isReasoningModel = /^(o1|o3|o4|deepseek-reasoner)/i.test(modelName);
      if (!isReasoningModel) {
        bodyPayload.temperature = 0.35;
        if (
          useJsonFormat &&
          params.jsonMode &&
          (params.engine === 'deepseek' || params.engine === 'openai')
        ) {
          bodyPayload.response_format = { type: 'json_object' };
        }
        if (params.jsonMode && params.engine === 'openrouter') {
          // Prevent OpenRouter free reasoning models from burning 20k tokens on thinking before emitting JSON
          bodyPayload.reasoning = { effort: 'low' };
        }
      }

      const res = await fetch(params.url, {
        method: 'POST',
        headers,
        signal: linked.signal,
        body: JSON.stringify(bodyPayload),
      });
      return res;
    } catch (err) {
      console.warn(`[SlidesStream:${params.engine}] Fetch error:`, err instanceof Error ? err.message : err);
      return null;
    } finally {
      linked.clear();
    }
  };

  try {
    let activeModel = normalizeModelForEngine(params.model);
    params.callbacks.onProviderAttempt?.({
      provider: params.engine,
      model: activeModel,
      status: 'connecting',
    });

    let res = await attemptModel(activeModel);

    // If a provider rejects max_tokens > 8192 or response_format with HTTP 400, retry cleanly
    if (res && !res.ok && res.status === 400) {
      const errPreview = await res.clone().text().catch(() => '');
      console.warn(`[SlidesStream:${params.engine}] HTTP 400 (${activeModel}): ${errPreview.slice(0, 220)}`);
      res = await attemptModel(activeModel, Math.min(8192, params.maxTokens), false);
    }

    if (
      res &&
      !res.ok &&
      params.engine === 'deepseek' &&
      activeModel !== 'deepseek-chat' &&
      (res.status === 400 || res.status === 404)
    ) {
      params.callbacks.onProviderAttempt?.({
        provider: params.engine,
        model: 'deepseek-chat',
        status: 'fallback',
        detail: 'Retrying connection',
      });
      activeModel = 'deepseek-chat';
      res = await attemptModel(activeModel, Math.min(8192, params.maxTokens));
    }

    if (!res || !res.ok || !res.body) {
      if (res && !res.ok) {
        const errText = await res.text().catch(() => '');
        console.warn(`[SlidesStream:${params.engine}] Failed HTTP ${res.status}: ${errText.slice(0, 220)}`);
      }
      params.callbacks.onProviderAttempt?.({
        provider: params.engine,
        model: activeModel,
        status: 'failed',
        detail: res ? `HTTP ${res.status}` : 'Connection timed out',
      });
      return null;
    }

    params.callbacks.onProviderAttempt?.({
      provider: params.engine,
      model: activeModel,
      status: 'streaming',
    });

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let fullText = '';
    let fullThinking = '';
    let inThinkTag = false;

    const emitParsedChunk = (rawChunk: string) => {
      let rest = rawChunk;
      while (rest.length > 0) {
        if (inThinkTag) {
          const endIdx = rest.indexOf('</think>');
          if (endIdx === -1) {
            fullThinking += rest;
            params.callbacks.onThinking?.(rest);
            return;
          }
          const thinkPart = rest.slice(0, endIdx);
          if (thinkPart) {
            fullThinking += thinkPart;
            params.callbacks.onThinking?.(thinkPart);
          }
          inThinkTag = false;
          rest = rest.slice(endIdx + 8);
        } else {
          const startIdx = rest.indexOf('<think>');
          if (startIdx === -1) {
            fullText += rest;
            params.callbacks.onContent?.(rest);
            return;
          }
          const normalPart = rest.slice(0, startIdx);
          if (normalPart) {
            fullText += normalPart;
            params.callbacks.onContent?.(normalPart);
          }
          inThinkTag = true;
          rest = rest.slice(startIdx + 7);
        }
      }
    };

    try {
      const processSseLine = (rawLine: string) => {
        const line = rawLine.trim();
        if (!line.startsWith('data:')) return;
        const payload = line.slice(5).trim();
        if (!payload || payload === '[DONE]') return;
        try {
          const parsed = JSON.parse(payload) as {
            choices?: Array<{
              delta?: { content?: string; reasoning_content?: string; reasoning?: string };
            }>;
          };
          const delta = parsed.choices?.[0]?.delta;
          if (!delta) return;
          const thinkDelta = delta.reasoning_content ?? delta.reasoning;
          if (typeof thinkDelta === 'string' && thinkDelta) {
            fullThinking += thinkDelta;
            params.callbacks.onThinking?.(thinkDelta);
          }
          if (typeof delta.content === 'string' && delta.content) {
            emitParsedChunk(delta.content);
          }
        } catch {
          // Ignore partial or malformed SSE line
        }
      };

      while (true) {
        if (params.signal?.aborted) {
          await reader.cancel().catch(() => {});
          return null;
        }
        const { value, done } = await raceWithTimeout(reader.read(), 28_000, params.signal);
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const rawLine of lines) processSseLine(rawLine);
      }
      // Flush any trailing SSE line without a final newline
      if (buffer.trim()) processSseLine(buffer);
    } catch {
      await reader.cancel().catch(() => {});
      if (params.signal?.aborted) return null;
      if (fullText.trim()) {
        return { text: fullText, thinking: fullThinking, engine: `${params.engine}:${activeModel}` };
      }
      return null;
    }

    return fullText.trim()
      ? { text: fullText, thinking: fullThinking, engine: `${params.engine}:${activeModel}` }
      : null;
  } catch {
    return null;
  }
}

async function streamAnthropic(params: {
  apiKey: string;
  model?: string;
  systemPrompt: string;
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  maxTokens: number;
  callbacks: StreamSlideLlmCallbacks;
  signal?: AbortSignal;
}): Promise<StreamSlideLlmResult | null> {
  if (params.signal?.aborted) return null;
  const modelName =
    params.model && params.model.startsWith('claude-') ? params.model : 'claude-3-5-haiku-latest';
  params.callbacks.onProviderAttempt?.({
    provider: 'anthropic',
    model: modelName,
    status: 'connecting',
  });

  const linked = createLinkedTimeoutSignal(params.signal, 20_000);
  try {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': params.apiKey,
        'anthropic-version': '2023-06-01',
      },
      signal: linked.signal,
      body: JSON.stringify({
        model: modelName,
        max_tokens: params.maxTokens,
        stream: true,
        system: params.systemPrompt,
        messages: params.messages,
      }),
    });
    linked.clear();

    if (!res.ok || !res.body) {
      params.callbacks.onProviderAttempt?.({
        provider: 'anthropic',
        model: modelName,
        status: 'failed',
        detail: `HTTP ${res.status}`,
      });
      return null;
    }

    params.callbacks.onProviderAttempt?.({
      provider: 'anthropic',
      model: modelName,
      status: 'streaming',
    });

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let fullText = '';
    let fullThinking = '';

    try {
      while (true) {
        if (params.signal?.aborted) {
          await reader.cancel().catch(() => {});
          return null;
        }
        const { value, done } = await raceWithTimeout(reader.read(), 22_000, params.signal);
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line.startsWith('data:')) continue;
          const payload = line.slice(5).trim();
          if (!payload) continue;
          try {
            const evt = JSON.parse(payload) as {
              type?: string;
              delta?: { type?: string; text?: string; thinking?: string };
            };
            if (evt.type === 'content_block_delta') {
              if (evt.delta?.type === 'thinking_delta' && evt.delta.thinking) {
                fullThinking += evt.delta.thinking;
                params.callbacks.onThinking?.(evt.delta.thinking);
              } else if (evt.delta?.type === 'text_delta' && evt.delta.text) {
                fullText += evt.delta.text;
                params.callbacks.onContent?.(evt.delta.text);
              }
            }
          } catch {
            // Ignore malformed chunk
          }
        }
      }
    } catch {
      await reader.cancel().catch(() => {});
      if (params.signal?.aborted) return null;
      return fullText.trim() ? { text: fullText, thinking: fullThinking, engine: 'anthropic' } : null;
    }

    return fullText.trim() ? { text: fullText, thinking: fullThinking, engine: 'anthropic' } : null;
  } catch {
    linked.clear();
    return null;
  }
}

async function streamGemini(params: {
  preferredModel?: string;
  systemPrompt: string;
  userPrompt: string;
  maxTokens: number;
  callbacks: StreamSlideLlmCallbacks;
  signal?: AbortSignal;
}): Promise<StreamSlideLlmResult | null> {
  if (params.signal?.aborted) return null;
  try {
    const ai = getServerGeminiClient();
    if (!ai) return null;

    // Prefer fast, reliable Gemini models first so streaming starts in <2s
    const candidates = Array.from(
      new Set(
        [
          params.preferredModel && params.preferredModel.startsWith('gemini-')
            ? params.preferredModel
            : null,
          'gemini-2.5-flash',
          'gemini-2.5-flash-lite',
          'gemini-2.0-flash',
        ].filter((m): m is string => Boolean(m))
      )
    );

    for (const modelName of candidates) {
      if (params.signal?.aborted) return null;
      params.callbacks.onProviderAttempt?.({
        provider: 'gemini',
        model: modelName,
        status: 'connecting',
      });
      try {
        const stream = await raceWithTimeout(
          ai.models.generateContentStream({
            model: modelName,
            contents: params.userPrompt,
            config: {
              systemInstruction: params.systemPrompt,
              temperature: 0.4,
              maxOutputTokens: params.maxTokens,
            },
          }),
          18_000,
          params.signal
        );

        params.callbacks.onProviderAttempt?.({
          provider: 'gemini',
          model: modelName,
          status: 'streaming',
        });

        let fullText = '';
        let fullThinking = '';
        const iterator = stream[Symbol.asyncIterator]();

        while (true) {
          if (params.signal?.aborted) return null;
          const next = await raceWithTimeout(iterator.next(), 22_000, params.signal);
          if (next.done) break;
          const chunk = next.value;
          const parts = chunk.candidates?.[0]?.content?.parts ?? [];
          for (const part of parts as Array<{ text?: string; thought?: boolean }>) {
            if (!part.text) continue;
            if (part.thought) {
              fullThinking += part.text;
              params.callbacks.onThinking?.(part.text);
            } else {
              fullText += part.text;
              params.callbacks.onContent?.(part.text);
            }
          }
          if (parts.length === 0 && chunk.text) {
            fullText += chunk.text;
            params.callbacks.onContent?.(chunk.text);
          }
        }

        if (fullText.trim()) {
          return { text: fullText, thinking: fullThinking, engine: `gemini:${modelName}` };
        }
      } catch (err) {
        if (params.signal?.aborted) return null;
        params.callbacks.onProviderAttempt?.({
          provider: 'gemini',
          model: modelName,
          status: 'failed',
          detail: err instanceof Error ? err.message.slice(0, 80) : 'Request failed',
        });
      }
    }
    return null;
  } catch {
    return null;
  }
}

export async function invokeStreamingSlideLlm(params: {
  systemPrompt: string;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
  userPrompt: string;
  maxTokens: number;
  preferredProvider?: AIProviderId;
  preferredModel?: string;
  jsonMode?: boolean;
  callbacks: StreamSlideLlmCallbacks;
  signal?: AbortSignal;
}): Promise<StreamSlideLlmResult | null> {
  const settings = getAppSettings();
  const keys = settings.apiKeys;
  const active = params.preferredProvider ?? settings.selectedProvider;

  const geminiAvailable = Boolean(
    (process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY') ||
      keys.gemini
  );
  const openAiKey = process.env.OPENAI_API_KEY || keys.openai || '';
  const anthropicKey = process.env.ANTHROPIC_API_KEY || keys.anthropic || '';
  const deepSeekKey = process.env.DEEPSEEK_API_KEY || keys.deepseek || '';
  const openRouterKey = process.env.OPENROUTER_API_KEY || keys.openrouter || '';
  const localBaseUrl = (process.env.LOCAL_LLM_BASE_URL || 'http://127.0.0.1:11434').replace(/\/$/, '');

  const trimmedHistory = (params.history ?? []).slice(-4).map((m) => ({
    role: m.role,
    content: m.content.slice(0, 500),
  }));

  const fullMessages: StreamChatMessage[] = [
    { role: 'system', content: params.systemPrompt },
    ...trimmedHistory,
    { role: 'user', content: params.userPrompt },
  ];

  const geminiCombinedPrompt =
    trimmedHistory.length > 0
      ? `Recent conversation:\n${trimmedHistory
          .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`)
          .join('\n')}\n\nCurrent request:\n${params.userPrompt}`
      : params.userPrompt;

  const runners: Record<string, () => Promise<StreamSlideLlmResult | null>> = {
    anthropic: () =>
      anthropicKey
        ? streamAnthropic({
            apiKey: anthropicKey,
            model: active === 'anthropic' ? params.preferredModel : undefined,
            systemPrompt: params.systemPrompt,
            messages: [...trimmedHistory, { role: 'user', content: params.userPrompt }],
            maxTokens: params.maxTokens,
            callbacks: params.callbacks,
            signal: params.signal,
          })
        : Promise.resolve(null),
    openai: () =>
      openAiKey
        ? streamOpenAiCompatible({
            url: 'https://api.openai.com/v1/chat/completions',
            apiKey: openAiKey,
            model: active === 'openai' && params.preferredModel ? params.preferredModel : 'gpt-4.1-mini',
            messages: fullMessages,
            maxTokens: params.maxTokens,
            engine: 'openai',
            jsonMode: params.jsonMode,
            callbacks: params.callbacks,
            signal: params.signal,
          })
        : Promise.resolve(null),
    gemini: () =>
      geminiAvailable
        ? streamGemini({
            preferredModel: active === 'gemini' ? params.preferredModel : undefined,
            systemPrompt: params.systemPrompt,
            userPrompt: geminiCombinedPrompt,
            maxTokens: params.maxTokens,
            callbacks: params.callbacks,
            signal: params.signal,
          })
        : Promise.resolve(null),
    deepseek: () =>
      deepSeekKey
        ? streamOpenAiCompatible({
            url: 'https://api.deepseek.com/chat/completions',
            apiKey: deepSeekKey,
            model: active === 'deepseek' && params.preferredModel ? params.preferredModel : 'deepseek-chat',
            messages: fullMessages,
            maxTokens: params.maxTokens,
            engine: 'deepseek',
            jsonMode: params.jsonMode,
            callbacks: params.callbacks,
            signal: params.signal,
          })
        : Promise.resolve(null),
    openrouter: () =>
      openRouterKey
        ? streamOpenAiCompatible({
            url: 'https://openrouter.ai/api/v1/chat/completions',
            apiKey: openRouterKey,
            model:
              active === 'openrouter' && params.preferredModel
                ? params.preferredModel
                : 'openrouter/free',
            messages: fullMessages,
            maxTokens: params.maxTokens,
            engine: 'openrouter',
            jsonMode: params.jsonMode,
            extraHeaders: {
              'HTTP-Referer': process.env.APP_URL || 'http://127.0.0.1:3000',
              'X-Title': 'lumina-chatbot',
            },
            callbacks: params.callbacks,
            signal: params.signal,
          })
        : Promise.resolve(null),
    local: () =>
      active === 'local' && params.preferredModel && params.preferredModel !== 'lumina-offline-rag'
        ? streamOpenAiCompatible({
            url: `${localBaseUrl}/v1/chat/completions`,
            model: params.preferredModel,
            messages: fullMessages,
            maxTokens: params.maxTokens,
            engine: 'local-llm',
            callbacks: params.callbacks,
            signal: params.signal,
          })
        : Promise.resolve(null),
  };

  const order = Array.from(
    new Set([active, 'deepseek', 'openai', 'anthropic', 'gemini', 'openrouter'].filter((p) => p in runners))
  );

  for (const p of order) {
    if (params.signal?.aborted) return null;
    const result = await runners[p]();
    if (result) return result;
  }
  return null;
}
