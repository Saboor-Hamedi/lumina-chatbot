import { isTauriRuntime } from '../components/titlebar/utils/windowControls';
import type {
  AIProviderId,
  AlgorithmAccuracySummary,
  AttachedImageInput,
  ChatCitation,
  GeneratedMediaItem,
  JudgeMode,
  JudgeVerdict,
  MediaGenerationRequest,
  ScrapedPageMeta,
  SearchAlgorithm,
} from '../types/lumina';
import type { SlideDeckDocument } from '../lumina-slides/slideTypes';

/**
 * API base URL. In the desktop (Tauri) app the frontend is served from
 * `tauri://localhost`, so API calls go to the local sidecar server on
 * 127.0.0.1:3000. In browser dev, Vite proxies `/api` to the same server.
 */
export const API_BASE = isTauriRuntime() ? 'http://127.0.0.1:3000' : '';

function apiUrl(url: string): string {
  return url.startsWith('http') ? url : `${API_BASE}${url}`;
}

function buildHeaders(extra: Record<string, string> = {}): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    ...extra,
  };
}

export async function apiJson<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = buildHeaders(
    (options.headers as Record<string, string> | undefined) ?? {}
  );
  const target = apiUrl(url);
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch(target, {
        ...options,
        headers,
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error((data as { error?: string }).error || `Request failed (${response.status})`);
      }
      return data as T;
    } catch (err) {
      lastError = err;
      const isNetworkErr = err instanceof TypeError;
      if (!isNetworkErr || attempt === 2) throw err;
      await new Promise((r) => setTimeout(r, 450 * (attempt + 1)));
    }
  }
  throw lastError;
}

export function keepalivePostJson(url: string, payload: unknown): Promise<Response> {
  return fetch(apiUrl(url), {
    method: 'POST',
    headers: buildHeaders(),
    body: JSON.stringify(payload),
    keepalive: true,
  });
}

export interface StreamChatCallbacks {
  onSession?: (sessionId: number | null) => void;
  onSessionTitle?: (sessionId: number, title: string) => void;
  onCitations?: (
    citations: ChatCitation[],
    latencyMs: number,
    algorithm: SearchAlgorithm,
    accuracySummary?: AlgorithmAccuracySummary | null
  ) => void;
  onDelta?: (text: string) => void;
  onStatus?: (label: string) => void;
  onScraped?: (pages: ScrapedPageMeta[]) => void;
  onMedia?: (item: GeneratedMediaItem) => void;
  onSlideDeck?: (deck: SlideDeckDocument) => void;
  onJudge?: (verdict: JudgeVerdict) => void;
  onMemory?: (event: { action: 'saved' | 'updated' | 'deleted'; summary: string }) => void;
  onUsage?: (usage: { promptTokens: number; completionTokens: number; totalTokens: number }) => void;
  onDone?: (meta: { latencyMs: number; provider: AIProviderId; model: string }) => void;
  onError?: (message: string) => void;
}

export async function streamChatMessage(
  payload: {
    sessionId?: number | null;
    prompt: string;
    history?: Array<{
      role: 'user' | 'assistant' | 'system';
      content: string;
      generatedMedia?: GeneratedMediaItem[];
    }>;
    quotedText?: string;
    mediaRequest?: MediaGenerationRequest;
    attachedImages?: AttachedImageInput[];
    provider: AIProviderId;
    model: string;
    searchAlgorithm: SearchAlgorithm;
    alpha: number;
    useRag: boolean;
    topK?: number;
    judgeMode?: JudgeMode;
    localBaseUrl?: string;
    activeSlideDeck?: SlideDeckDocument;
    activeSlideIndex?: number;
  },
  callbacks: StreamChatCallbacks,
  signal?: AbortSignal
): Promise<void> {
  const headers = buildHeaders();
  const target = apiUrl('/api/chat/stream');
  const body = JSON.stringify(payload);

  let response: Response | null = null;
  let lastFetchError: unknown = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      response = await fetch(target, {
        method: 'POST',
        headers,
        body,
        signal,
      });
      if ((response.status === 502 || response.status === 503) && attempt === 0 && !signal?.aborted) {
        await new Promise((r) => setTimeout(r, 550));
        continue;
      }
      break;
    } catch (err) {
      lastFetchError = err;
      const isTransientNetwork = err instanceof TypeError && !signal?.aborted;
      if (!isTransientNetwork || attempt === 1) throw err;
      await new Promise((r) => setTimeout(r, 550));
    }
  }

  if (!response) {
    throw lastFetchError instanceof Error ? lastFetchError : new Error('Unable to reach chat stream server.');
  }

  if (!response.ok) {
    let msg = '';
    const rawText = await response.text().catch(() => '');
    try {
      const parsed = JSON.parse(rawText) as { error?: string };
      if (parsed?.error) msg = parsed.error;
    } catch {
      // Upstream reverse proxy or Vite returned non-JSON (e.g. HTML 502)
    }
    if (!msg) {
      msg =
        response.status === 502 || response.status === 503
          ? `Server connection interrupted (${response.status}). Please retry in a moment.`
          : `Stream failed (${response.status})`;
    }
    callbacks.onError?.(msg);
    throw new Error(msg);
  }

  if (!response.body) {
    const msg = 'No response stream returned from server.';
    callbacks.onError?.(msg);
    throw new Error(msg);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const frames = buffer.split('\n\n');
    buffer = frames.pop() ?? '';

    for (const frame of frames) {
      const line = frame
        .split('\n')
        .find((l) => l.startsWith('data:'));
      if (!line) continue;
      const jsonStr = line.slice(5).trim();
      if (!jsonStr) continue;

      try {
        const evt = JSON.parse(jsonStr);
        if (evt.type === 'session') callbacks.onSession?.(evt.sessionId);
        else if (evt.type === 'sessionTitle' && typeof evt.sessionId === 'number' && typeof evt.title === 'string') {
          callbacks.onSessionTitle?.(evt.sessionId, evt.title);
        } else if (evt.type === 'citations') {
          callbacks.onCitations?.(
            evt.citations,
            evt.latencyMs,
            evt.algorithm,
            evt.accuracySummary ?? null
          );
        } else if (evt.type === 'delta') callbacks.onDelta?.(evt.text);
        else if (evt.type === 'status') callbacks.onStatus?.(evt.label);
        else if (evt.type === 'scraped') callbacks.onScraped?.(evt.pages ?? []);
        else if (evt.type === 'media' && evt.item) callbacks.onMedia?.(evt.item as GeneratedMediaItem);
        else if (evt.type === 'slideDeck' && evt.deck) callbacks.onSlideDeck?.(evt.deck as SlideDeckDocument);
        else if (evt.type === 'judge') callbacks.onJudge?.(evt.verdict);
        else if (evt.type === 'memory') callbacks.onMemory?.({ action: evt.action, summary: evt.summary });
        else if (evt.type === 'usage') callbacks.onUsage?.(evt);
        else if (evt.type === 'done') callbacks.onDone?.(evt);
        else if (evt.type === 'error') callbacks.onError?.(evt.message);
      } catch {
        // Ignore malformed partial SSE frame
      }
    }
  }
}
