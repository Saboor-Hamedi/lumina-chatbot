/**
 * Streaming Multi-Provider LLM Client for Lumina Slides Inline Agent
 * Streams real tokens (including DeepSeek `reasoning_content` / thinking deltas)
 * from OpenAI-compatible (DeepSeek, OpenAI, OpenRouter, Ollama), Anthropic, or Gemini
 * with strict per-chunk timeouts, a single shared end-to-end deadline, instant
 * abort propagation (including Gemini `abortSignal`), and structured server telemetry.
 *
 * Module guideline: Keep this file focused and strictly under 700 lines of code.
 */

import { getServerGeminiClient } from '../../services/embeddings.ts';
import {
  clampProviderMaxTokens,
  createLinkedTimeoutSignal,
  normalizeProviderModel,
  raceWithTimeout,
  resolveConfiguredProviders,
  resolveGeminiCandidates,
} from '../../services/llmProviderConfig.ts';
import type { AIProviderId } from '../../types/lumina.ts';

export interface ProviderAttemptEvent {
  provider: string;
  model: string;
  status: 'connecting' | 'streaming' | 'failed' | 'fallback';
  reason?: string;
}

export interface StreamLlmCallbacks {
  onThinking?: (chunk: string) => void;
  onContent?: (chunk: string) => void;
  onProviderAttempt?: (info: ProviderAttemptEvent) => void;
}

export interface StreamLlmResult {
  text: string;
  thinking: string;
  engine: string;
}

interface ProviderAttemptLog {
  provider: string;
  model: string;
  ms: number;
  outcome: 'ok' | 'failed' | 'aborted' | 'deadline';
  reason?: string;
}

const CONNECT_TIMEOUT_MS = 18_000;
const FIRST_TOKEN_TIMEOUT_MS = 24_000;
const CHUNK_IDLE_TIMEOUT_MS = 22_000;
const DEFAULT_DEADLINE_MS = 54_000;

function formatErrorReason(err: unknown): string {
  if (err instanceof Error) return err.message.slice(0, 140);
  return String(err ?? 'Unknown error').slice(0, 140);
}

function getRemainingMs(deadlineAt: number): number {
  return Math.max(0, deadlineAt - Date.now());
}

async function streamOpenAiCompatible(params: {
  url: string;
  apiKey?: string;
  model: string;
  systemPrompt: string;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
  userPrompt: string;
  maxTokens: number;
  engine: string;
  jsonMode?: boolean;
  extraHeaders?: Record<string, string>;
  callbacks: StreamLlmCallbacks;
  signal?: AbortSignal;
  deadlineAt: number;
  onFirstToken?: () => void;
}): Promise<StreamLlmResult | null> {
  const effectiveModel = normalizeProviderModel(params.engine, params.model);
  const effectiveMaxTokens = clampProviderMaxTokens(params.engine, effectiveModel, params.maxTokens);

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(params.extraHeaders ?? {}),
  };
  if (params.apiKey) headers.Authorization = `Bearer ${params.apiKey}`;

  const messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
    { role: 'system', content: params.systemPrompt },
    ...(params.history ?? []).slice(-6).map((m) => ({
      role: m.role,
      content: m.content.slice(0, 900),
    })),
    { role: 'user', content: params.userPrompt },
  ];

  const isReasoningModel = /^(o1|o3|o4|deepseek-reasoner)/i.test(effectiveModel);

  const sendReq = async (modelName: string, allowJsonMode: boolean) => {
    const remaining = getRemainingMs(params.deadlineAt);
    if (remaining < 1200) return null;

    const modelTokens = clampProviderMaxTokens(params.engine, modelName, effectiveMaxTokens);
    const bodyPayload: Record<string, unknown> = {
      model: modelName,
      stream: true,
      max_tokens: modelTokens,
      messages,
    };
    if (!isReasoningModel) {
      bodyPayload.temperature = 0.35;
      if (allowJsonMode && params.jsonMode && (params.engine === 'deepseek' || params.engine === 'openai')) {
        bodyPayload.response_format = { type: 'json_object' };
      }
    }

    const linked = createLinkedTimeoutSignal(Math.min(CONNECT_TIMEOUT_MS, remaining), params.signal);
    try {
      return await fetch(params.url, {
        method: 'POST',
        headers,
        signal: linked.signal,
        body: JSON.stringify(bodyPayload),
      });
    } finally {
      linked.clear();
    }
  };

  let res: Response | null = null;
  let activeModel = effectiveModel;
  try {
    res = await sendReq(activeModel, true);
    if (!res) {
      params.callbacks.onProviderAttempt?.({
        provider: params.engine,
        model: activeModel,
        status: 'failed',
        reason: 'Request deadline reached',
      });
      return null;
    }
    if (!res.ok && params.jsonMode && res.status === 400 && !params.signal?.aborted) {
      res = await sendReq(activeModel, false);
    }
    if (
      res &&
      !res.ok &&
      params.engine === 'deepseek' &&
      activeModel !== 'deepseek-chat' &&
      (res.status === 400 || res.status === 404) &&
      !params.signal?.aborted
    ) {
      activeModel = 'deepseek-chat';
      res = await sendReq(activeModel, Boolean(params.jsonMode));
    }
  } catch (err) {
    if (params.signal?.aborted) return null;
    params.callbacks.onProviderAttempt?.({
      provider: params.engine,
      model: activeModel,
      status: 'failed',
      reason: formatErrorReason(err),
    });
    return null;
  }

  if (!res || !res.ok || !res.body) {
    const errText = res ? await res.text().catch(() => '') : '';
    params.callbacks.onProviderAttempt?.({
      provider: params.engine,
      model: activeModel,
      status: 'failed',
      reason: res
        ? `HTTP ${res.status}${errText ? `: ${errText.slice(0, 90)}` : ''}`
        : 'No response body',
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
  let content = '';
  let thinking = '';
  let inThinkTag = false;
  let receivedAnyDelta = false;

  const processSseLine = (rawLine: string) => {
    const trimmed = rawLine.trim();
    if (!trimmed.startsWith('data:')) return;
    const payload = trimmed.slice(5).trim();
    if (!payload || payload === '[DONE]') return;
    try {
      const parsed = JSON.parse(payload) as {
        choices?: Array<{
          delta?: { content?: string; reasoning_content?: string };
        }>;
      };
      const delta = parsed.choices?.[0]?.delta;
      if (!delta) return;

      if (typeof delta.reasoning_content === 'string' && delta.reasoning_content) {
        if (!receivedAnyDelta) {
          receivedAnyDelta = true;
          params.onFirstToken?.();
        }
        thinking += delta.reasoning_content;
        params.callbacks.onThinking?.(delta.reasoning_content);
      }

      if (typeof delta.content === 'string' && delta.content) {
        if (!receivedAnyDelta) {
          receivedAnyDelta = true;
          params.onFirstToken?.();
        }
        const chunk = delta.content;
        if (chunk.includes('<think>')) inThinkTag = true;
        if (inThinkTag) {
          const endIdx = chunk.indexOf('</think>');
          if (endIdx !== -1) {
            const tPart = chunk.slice(0, endIdx).replace(/<\/?think>/g, '');
            if (tPart) {
              thinking += tPart;
              params.callbacks.onThinking?.(tPart);
            }
            inThinkTag = false;
            const cPart = chunk.slice(endIdx + 8);
            if (cPart) {
              content += cPart;
              params.callbacks.onContent?.(cPart);
            }
          } else {
            const cleanT = chunk.replace(/<\/?think>/g, '');
            if (cleanT) {
              thinking += cleanT;
              params.callbacks.onThinking?.(cleanT);
            }
          }
        } else {
          content += chunk;
          params.callbacks.onContent?.(chunk);
        }
      }
    } catch {
      // Ignore malformed SSE chunk
    }
  };

  try {
    while (true) {
      if (params.signal?.aborted) {
        await reader.cancel().catch(() => {});
        return null;
      }
      const remaining = getRemainingMs(params.deadlineAt);
      if (remaining <= 0) {
        await reader.cancel().catch(() => {});
        break;
      }

      const timeoutMs = Math.min(
        receivedAnyDelta ? CHUNK_IDLE_TIMEOUT_MS : FIRST_TOKEN_TIMEOUT_MS,
        remaining
      );
      const readRes = await raceWithTimeout(reader.read(), timeoutMs, params.signal);

      if (readRes.kind === 'aborted') {
        await reader.cancel().catch(() => {});
        return null;
      }
      if (readRes.kind === 'timeout') {
        await reader.cancel().catch(() => {});
        if (content.trim()) {
          return { text: content, thinking, engine: `${params.engine}:${activeModel}` };
        }
        params.callbacks.onProviderAttempt?.({
          provider: params.engine,
          model: activeModel,
          status: 'failed',
          reason: receivedAnyDelta ? 'Stream stalled mid-response' : 'No response within timeout',
        });
        return null;
      }

      const { done, value } = readRes.value;
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) processSseLine(line);
    }

    buffer += decoder.decode();
    if (buffer.trim()) {
      for (const line of buffer.split('\n')) processSseLine(line);
    }
  } catch (err) {
    if (params.signal?.aborted) return null;
    if (!content.trim()) {
      params.callbacks.onProviderAttempt?.({
        provider: params.engine,
        model: activeModel,
        status: 'failed',
        reason: formatErrorReason(err),
      });
      return null;
    }
  }

  return content.trim() ? { text: content, thinking, engine: `${params.engine}:${activeModel}` } : null;
}

async function streamAnthropic(params: {
  apiKey: string;
  model?: string;
  systemPrompt: string;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
  userPrompt: string;
  maxTokens: number;
  callbacks: StreamLlmCallbacks;
  signal?: AbortSignal;
  deadlineAt: number;
  onFirstToken?: () => void;
}): Promise<StreamLlmResult | null> {
  const modelName =
    params.model && params.model.startsWith('claude-') ? params.model : 'claude-3-5-haiku-latest';
  const remainingConn = getRemainingMs(params.deadlineAt);
  if (remainingConn < 1200) return null;

  const linked = createLinkedTimeoutSignal(Math.min(CONNECT_TIMEOUT_MS, remainingConn), params.signal);
  let res: Response;
  try {
    res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': params.apiKey,
        'anthropic-version': '2023-06-01',
      },
      signal: linked.signal,
      body: JSON.stringify({
        model: modelName,
        max_tokens: clampProviderMaxTokens('anthropic', modelName, params.maxTokens),
        stream: true,
        system: params.systemPrompt,
        messages: [
          ...(params.history ?? []).slice(-6).map((m) => ({
            role: m.role,
            content: m.content.slice(0, 900),
          })),
          { role: 'user', content: params.userPrompt },
        ],
      }),
    });
  } catch (err) {
    if (params.signal?.aborted) return null;
    params.callbacks.onProviderAttempt?.({
      provider: 'anthropic',
      model: modelName,
      status: 'failed',
      reason: formatErrorReason(err),
    });
    return null;
  } finally {
    linked.clear();
  }

  if (!res.ok || !res.body) {
    params.callbacks.onProviderAttempt?.({
      provider: 'anthropic',
      model: modelName,
      status: 'failed',
      reason: `HTTP ${res.status}`,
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
  let content = '';
  let thinking = '';
  let receivedAny = false;

  const processAnthropicLine = (rawLine: string) => {
    const trimmed = rawLine.trim();
    if (!trimmed.startsWith('data:')) return;
    const payload = trimmed.slice(5).trim();
    if (!payload) return;
    try {
      const evt = JSON.parse(payload) as {
        type?: string;
        delta?: { type?: string; text?: string; thinking?: string };
      };
      if (evt.type === 'content_block_delta' && evt.delta) {
        if (evt.delta.type === 'thinking_delta' && evt.delta.thinking) {
          if (!receivedAny) {
            receivedAny = true;
            params.onFirstToken?.();
          }
          thinking += evt.delta.thinking;
          params.callbacks.onThinking?.(evt.delta.thinking);
        } else if (evt.delta.type === 'text_delta' && evt.delta.text) {
          if (!receivedAny) {
            receivedAny = true;
            params.onFirstToken?.();
          }
          content += evt.delta.text;
          params.callbacks.onContent?.(evt.delta.text);
        }
      }
    } catch {
      // ignore
    }
  };

  try {
    while (true) {
      if (params.signal?.aborted) {
        await reader.cancel().catch(() => {});
        return null;
      }
      const remaining = getRemainingMs(params.deadlineAt);
      if (remaining <= 0) {
        await reader.cancel().catch(() => {});
        break;
      }
      const readRes = await raceWithTimeout(
        reader.read(),
        Math.min(receivedAny ? CHUNK_IDLE_TIMEOUT_MS : FIRST_TOKEN_TIMEOUT_MS, remaining),
        params.signal
      );
      if (readRes.kind === 'aborted') {
        await reader.cancel().catch(() => {});
        return null;
      }
      if (readRes.kind === 'timeout') {
        await reader.cancel().catch(() => {});
        if (content.trim()) return { text: content, thinking, engine: `anthropic:${modelName}` };
        return null;
      }
      const { done, value } = readRes.value;
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) processAnthropicLine(line);
    }

    buffer += decoder.decode();
    if (buffer.trim()) {
      for (const line of buffer.split('\n')) processAnthropicLine(line);
    }
  } catch {
    if (params.signal?.aborted) return null;
  }

  return content.trim() ? { text: content, thinking, engine: `anthropic:${modelName}` } : null;
}

async function streamGemini(params: {
  preferredModel?: string;
  systemPrompt: string;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
  userPrompt: string;
  maxTokens: number;
  jsonMode?: boolean;
  callbacks: StreamLlmCallbacks;
  signal?: AbortSignal;
  deadlineAt: number;
  onFirstToken?: () => void;
}): Promise<StreamLlmResult | null> {
  const ai = getServerGeminiClient();
  if (!ai) return null;

  const candidates = resolveGeminiCandidates(params.preferredModel);
  const historyPrefix = (params.history ?? [])
    .slice(-6)
    .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content.slice(0, 700)}`)
    .join('\n');
  const combinedPrompt = historyPrefix
    ? `Recent conversation:\n${historyPrefix}\n\nCurrent request:\n${params.userPrompt}`
    : params.userPrompt;

  for (const modelName of candidates) {
    if (params.signal?.aborted) return null;
    const remaining = getRemainingMs(params.deadlineAt);
    if (remaining < 1200) return null;

    const linked = createLinkedTimeoutSignal(remaining, params.signal);
    try {
      const openRes = await raceWithTimeout(
        ai.models.generateContentStream({
          model: modelName,
          contents: combinedPrompt,
          config: {
            systemInstruction: params.systemPrompt,
            temperature: 0.35,
            maxOutputTokens: params.maxTokens,
            ...(params.jsonMode ? { responseMimeType: 'application/json' } : {}),
            abortSignal: linked.signal,
          },
        }),
        Math.min(CONNECT_TIMEOUT_MS, remaining),
        linked.signal
      );

      if (openRes.kind !== 'ok') {
        linked.clear();
        if (openRes.kind === 'aborted' && params.signal?.aborted) return null;
        params.callbacks.onProviderAttempt?.({
          provider: 'gemini',
          model: modelName,
          status: 'failed',
          reason: 'Timed out connecting to Gemini',
        });
        continue;
      }

      params.callbacks.onProviderAttempt?.({
        provider: 'gemini',
        model: modelName,
        status: 'streaming',
      });

      let content = '';
      let receivedAny = false;
      const iterator = openRes.value[Symbol.asyncIterator]();

      while (true) {
        if (params.signal?.aborted) {
          linked.clear();
          return null;
        }
        const remChunk = getRemainingMs(params.deadlineAt);
        if (remChunk <= 0) break;

        const nextRes = await raceWithTimeout(
          iterator.next(),
          Math.min(receivedAny ? CHUNK_IDLE_TIMEOUT_MS : FIRST_TOKEN_TIMEOUT_MS, remChunk),
          linked.signal
        );
        if (nextRes.kind === 'aborted') {
          linked.clear();
          return null;
        }
        if (nextRes.kind === 'timeout') {
          if (content.trim()) {
            linked.clear();
            return { text: content, thinking: '', engine: `gemini:${modelName}` };
          }
          params.callbacks.onProviderAttempt?.({
            provider: 'gemini',
            model: modelName,
            status: 'failed',
            reason: 'Gemini stream stalled',
          });
          break;
        }
        if (nextRes.value.done) break;
        const chunkText = nextRes.value.value?.text ?? '';
        if (chunkText) {
          if (!receivedAny) {
            receivedAny = true;
            params.onFirstToken?.();
          }
          content += chunkText;
          params.callbacks.onContent?.(chunkText);
        }
      }

      linked.clear();
      if (content.trim()) {
        return { text: content, thinking: '', engine: `gemini:${modelName}` };
      }
    } catch (err) {
      linked.clear();
      if (params.signal?.aborted) return null;
      params.callbacks.onProviderAttempt?.({
        provider: 'gemini',
        model: modelName,
        status: 'failed',
        reason: formatErrorReason(err),
      });
    }
  }
  return null;
}

export async function invokeStreamingSlideLlm(params: {
  systemPrompt: string;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
  userPrompt: string;
  maxTokens: number;
  preferredProvider?: AIProviderId;
  preferredModel?: string;
  jsonMode?: boolean;
  /** Shared end-to-end budget across all provider fallbacks (default 54s). */
  deadlineMs?: number;
  callbacks: StreamLlmCallbacks;
  signal?: AbortSignal;
}): Promise<StreamLlmResult | null> {
  const startedAt = Date.now();
  const deadlineAt = startedAt + Math.max(8_000, params.deadlineMs ?? DEFAULT_DEADLINE_MS);
  const cfg = resolveConfiguredProviders(params.preferredProvider);
  const active = cfg.activeProvider;
  const attempts: ProviderAttemptLog[] = [];
  let firstTokenAt: number | null = null;
  const markFirstToken = () => {
    if (firstTokenAt === null) firstTokenAt = Date.now();
  };

  const configuredRunners: Array<{
    id: string;
    model: string;
    run: () => Promise<StreamLlmResult | null>;
  }> = [];

  const pushIfConfigured = (id: string) => {
    if (id === 'deepseek' && cfg.deepSeekKey) {
      const m = normalizeProviderModel(
        'deepseek',
        active === 'deepseek' && params.preferredModel ? params.preferredModel : 'deepseek-chat'
      );
      configuredRunners.push({
        id,
        model: m,
        run: () =>
          streamOpenAiCompatible({
            url: 'https://api.deepseek.com/chat/completions',
            apiKey: cfg.deepSeekKey,
            model: m,
            systemPrompt: params.systemPrompt,
            history: params.history,
            userPrompt: params.userPrompt,
            maxTokens: params.maxTokens,
            engine: 'deepseek',
            jsonMode: params.jsonMode,
            callbacks: params.callbacks,
            signal: params.signal,
            deadlineAt,
            onFirstToken: markFirstToken,
          }),
      });
    } else if (id === 'gemini' && cfg.geminiAvailable) {
      const m =
        active === 'gemini' && params.preferredModel?.startsWith('gemini-')
          ? params.preferredModel
          : 'gemini-2.5-flash';
      configuredRunners.push({
        id,
        model: m,
        run: () =>
          streamGemini({
            preferredModel: active === 'gemini' ? params.preferredModel : undefined,
            systemPrompt: params.systemPrompt,
            history: params.history,
            userPrompt: params.userPrompt,
            maxTokens: params.maxTokens,
            jsonMode: params.jsonMode,
            callbacks: params.callbacks,
            signal: params.signal,
            deadlineAt,
            onFirstToken: markFirstToken,
          }),
      });
    } else if (id === 'openai' && cfg.openAiKey) {
      const m = active === 'openai' && params.preferredModel ? params.preferredModel : 'gpt-4.1-mini';
      configuredRunners.push({
        id,
        model: m,
        run: () =>
          streamOpenAiCompatible({
            url: 'https://api.openai.com/v1/chat/completions',
            apiKey: cfg.openAiKey,
            model: m,
            systemPrompt: params.systemPrompt,
            history: params.history,
            userPrompt: params.userPrompt,
            maxTokens: params.maxTokens,
            engine: 'openai',
            jsonMode: params.jsonMode,
            callbacks: params.callbacks,
            signal: params.signal,
            deadlineAt,
            onFirstToken: markFirstToken,
          }),
      });
    } else if (id === 'anthropic' && cfg.anthropicKey) {
      const m =
        active === 'anthropic' && params.preferredModel?.startsWith('claude-')
          ? params.preferredModel
          : 'claude-3-5-haiku-latest';
      configuredRunners.push({
        id,
        model: m,
        run: () =>
          streamAnthropic({
            apiKey: cfg.anthropicKey,
            model: m,
            systemPrompt: params.systemPrompt,
            history: params.history,
            userPrompt: params.userPrompt,
            maxTokens: params.maxTokens,
            callbacks: params.callbacks,
            signal: params.signal,
            deadlineAt,
            onFirstToken: markFirstToken,
          }),
      });
    } else if (id === 'openrouter' && cfg.openRouterKey) {
      const m =
        active === 'openrouter' && params.preferredModel ? params.preferredModel : 'openrouter/free';
      configuredRunners.push({
        id,
        model: m,
        run: () =>
          streamOpenAiCompatible({
            url: 'https://openrouter.ai/api/v1/chat/completions',
            apiKey: cfg.openRouterKey,
            model: m,
            systemPrompt: params.systemPrompt,
            history: params.history,
            userPrompt: params.userPrompt,
            maxTokens: params.maxTokens,
            engine: 'openrouter',
            jsonMode: params.jsonMode,
            extraHeaders: {
              'HTTP-Referer': process.env.APP_URL || 'http://127.0.0.1:3000',
              'X-Title': 'lumina-chatbot',
            },
            callbacks: params.callbacks,
            signal: params.signal,
            deadlineAt,
            onFirstToken: markFirstToken,
          }),
      });
    } else if (
      id === 'local' &&
      active === 'local' &&
      params.preferredModel &&
      params.preferredModel !== 'lumina-offline-rag'
    ) {
      configuredRunners.push({
        id,
        model: params.preferredModel,
        run: () =>
          streamOpenAiCompatible({
            url: `${cfg.localBaseUrl}/v1/chat/completions`,
            model: params.preferredModel!,
            systemPrompt: params.systemPrompt,
            history: params.history,
            userPrompt: params.userPrompt,
            maxTokens: params.maxTokens,
            engine: 'local-llm',
            jsonMode: params.jsonMode,
            callbacks: params.callbacks,
            signal: params.signal,
            deadlineAt,
            onFirstToken: markFirstToken,
          }),
      });
    }
  };

  const order = Array.from(
    new Set([active, 'gemini', 'openai', 'anthropic', 'deepseek', 'openrouter'])
  );
  for (const p of order) pushIfConfigured(p);

  const emitTelemetry = (outcome: string, finalEngine: string) => {
    const totalMs = Date.now() - startedAt;
    const ttftMs = firstTokenAt !== null ? firstTokenAt - startedAt : null;
    console.info(
      `[SlidesStream:Metrics] ${JSON.stringify({
        outcome,
        engine: finalEngine,
        totalMs,
        ttftMs,
        attempts,
      })}`
    );
  };

  for (let i = 0; i < configuredRunners.length; i++) {
    if (params.signal?.aborted) {
      emitTelemetry('aborted', 'none');
      return null;
    }
    const remaining = getRemainingMs(deadlineAt);
    if (remaining < 1200) {
      attempts.push({
        provider: configuredRunners[i].id,
        model: configuredRunners[i].model,
        ms: 0,
        outcome: 'deadline',
        reason: 'Shared deadline exhausted',
      });
      emitTelemetry('deadline', 'none');
      return null;
    }

    const runner = configuredRunners[i];
    params.callbacks.onProviderAttempt?.({
      provider: runner.id,
      model: runner.model,
      status: i === 0 ? 'connecting' : 'fallback',
    });

    const attemptStart = Date.now();
    const res = await runner.run();
    const attemptMs = Date.now() - attemptStart;

    if (params.signal?.aborted) {
      attempts.push({ provider: runner.id, model: runner.model, ms: attemptMs, outcome: 'aborted' });
      emitTelemetry('aborted', 'none');
      return null;
    }
    if (res && res.text.trim()) {
      attempts.push({ provider: runner.id, model: runner.model, ms: attemptMs, outcome: 'ok' });
      emitTelemetry('ok', res.engine);
      return res;
    }
    attempts.push({ provider: runner.id, model: runner.model, ms: attemptMs, outcome: 'failed' });
  }

  emitTelemetry('exhausted', 'none');
  return null;
}
