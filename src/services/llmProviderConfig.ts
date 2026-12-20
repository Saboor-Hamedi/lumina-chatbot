/**
 * Shared LLM Provider Configuration, Alias Normalization & Timeout Utilities
 * Centralizes provider key resolution, DeepSeek/OpenAI model alias mapping,
 * max-token clamping, Gemini candidate selection, and AbortSignal timeout linking
 * across the main agent, slide JSON client, and streaming slide agent.
 */

import type { AIProviderId } from '../types/lumina.ts';
import { getAppSettings } from './appSettingsStore.ts';

export const GEMINI_FAST_CANDIDATES = [
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-2.0-flash',
] as const;

export interface ResolvedProviderKeys {
  activeProvider: AIProviderId;
  geminiAvailable: boolean;
  openAiKey: string;
  anthropicKey: string;
  deepSeekKey: string;
  openRouterKey: string;
  localBaseUrl: string;
}

export function resolveConfiguredProviders(preferredProvider?: AIProviderId): ResolvedProviderKeys {
  const settings = getAppSettings();
  const keys = settings.apiKeys;
  const activeProvider = preferredProvider ?? settings.selectedProvider;

  const geminiAvailable = Boolean(
    (process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY') ||
      keys.gemini
  );

  return {
    activeProvider,
    geminiAvailable,
    openAiKey: process.env.OPENAI_API_KEY || keys.openai || '',
    anthropicKey: process.env.ANTHROPIC_API_KEY || keys.anthropic || '',
    deepSeekKey: process.env.DEEPSEEK_API_KEY || keys.deepseek || '',
    openRouterKey: process.env.OPENROUTER_API_KEY || keys.openrouter || '',
    localBaseUrl: (process.env.LOCAL_LLM_BASE_URL || 'http://127.0.0.1:11434').replace(/\/$/, ''),
  };
}

/**
 * Normalizes UI-friendly model aliases into provider-accepted wire IDs.
 * DeepSeek's public REST API only accepts `deepseek-chat` and `deepseek-reasoner`.
 */
export function normalizeProviderModel(engine: string, rawModel: string): string {
  const trimmed = (rawModel || '').trim();
  const eng = engine.toLowerCase();
  if (eng === 'deepseek') {
    if (/^deepseek-reasoner$/i.test(trimmed)) return 'deepseek-reasoner';
    if (/^deepseek-chat$/i.test(trimmed)) return 'deepseek-chat';
    return 'deepseek-chat';
  }
  return trimmed;
}

/**
 * Clamps `max_tokens` to each provider/model's documented output ceiling so
 * requests never fail with HTTP 400 invalid max_tokens.
 */
export function clampProviderMaxTokens(engine: string, model: string, requested: number): number {
  const safe = Math.max(256, Math.round(requested || 2048));
  const eng = engine.toLowerCase();
  if (eng === 'deepseek') {
    if (/deepseek-reasoner/i.test(model)) return Math.min(32_000, safe);
    return Math.min(8192, safe);
  }
  if (eng === 'anthropic') {
    return Math.min(8192, safe);
  }
  if (eng === 'openai') {
    return Math.min(16_384, safe);
  }
  return Math.min(20_000, safe);
}

/**
 * Builds deduplicated ordered Gemini model candidates starting with any explicit preferred model.
 */
export function resolveGeminiCandidates(preferredModel?: string): string[] {
  return Array.from(
    new Set(
      [
        preferredModel && preferredModel.startsWith('gemini-') ? preferredModel : null,
        ...GEMINI_FAST_CANDIDATES,
      ].filter((m): m is string => Boolean(m))
    )
  );
}

/**
 * Links an optional external AbortSignal with a hard timeout, returning a controller
 * and cleanup function so timers & listeners never leak.
 */
export function createLinkedTimeoutSignal(
  timeoutMs: number,
  externalSignal?: AbortSignal
): { signal: AbortSignal; clear: () => void; wasTimedOut: () => boolean } {
  const controller = new AbortController();
  let timedOut = false;
  const clampedMs = Math.max(50, Math.round(timeoutMs));

  const onExternalAbort = () => {
    controller.abort(externalSignal?.reason);
  };
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort(externalSignal.reason);
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new Error(`Timeout after ${clampedMs}ms`));
  }, clampedMs);

  return {
    signal: controller.signal,
    wasTimedOut: () => timedOut,
    clear: () => {
      clearTimeout(timer);
      if (externalSignal) {
        externalSignal.removeEventListener('abort', onExternalAbort);
      }
    },
  };
}

/**
 * Races a promise against a timeout and optional external AbortSignal.
 * Resolves to `'timeout'` or `'aborted'` cleanly without unhandled rejections.
 */
export function raceWithTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  signal?: AbortSignal
): Promise<{ kind: 'ok'; value: T } | { kind: 'timeout' } | { kind: 'aborted' }> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      resolve({ kind: 'aborted' });
      return;
    }
    let settled = false;
    const clampedMs = Math.max(50, Math.round(timeoutMs));
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve({ kind: 'timeout' });
    }, clampedMs);

    const onAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve({ kind: 'aborted' });
    };

    const cleanup = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    };

    signal?.addEventListener('abort', onAbort, { once: true });

    promise.then(
      (value) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve({ kind: 'ok', value });
      },
      (err) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(err);
      }
    );
  });
}
