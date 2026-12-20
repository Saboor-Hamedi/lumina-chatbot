/**
 * useSlideAgentActions
 * Handles AI deck generation, real-time streaming inline edits (thinking + prose + live slide previews),
 * multi-turn conversation memory, cancellation, revert, presentation import, and image generation/upload.
 *
 * Module guideline: Keep this file focused and strictly under 700 lines of code.
 */

import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import { API_BASE, apiJson } from '../../lib/apiClient';
import { syncDeckToWorkspace } from '../../services/slideWorkspaceClient';
import type { AIProviderId } from '../../types/lumina';
import {
  sanitizeSlideDeck,
  sanitizeSlideItem,
  type SlideAgentScope,
  type SlideDeckDocument,
  type SlideItem,
  type SlideLayoutId,
  type SlideOutlineItem,
  type SlideTemplateId,
} from '../slideTypes';
import { compressImageFileToDataUrl } from '../utils/slideWorkspaceMedia';
import type { SlideAgentStep, SlideStreamSseEvent } from '../slideStreamTypes';

export type { SlideAgentStep };

interface UseSlideAgentActionsOptions {
  deck: SlideDeckDocument;
  activeSlide: SlideItem;
  safeIndex: number;
  activeProvider?: AIProviderId;
  activeModel?: string;
  isAgentBusy: boolean;
  isGeneratingImage: boolean;
  preAgentDeckRef: MutableRefObject<SlideDeckDocument | null>;
  commitDeck: (next: SlideDeckDocument, pushUndo?: boolean) => void;
  setActiveIndex: (index: number | ((prev: number) => number)) => void;
  setIsAgentBusy: (busy: boolean) => void;
  setIsGeneratingImage: (busy: boolean) => void;
  setCanRevertAgentEdit: (can: boolean) => void;
  setLastAgentSummary: (summary: string | null) => void;
  setGenerateModalState: (state: { open: boolean; mode: 'prompt' | 'import' }) => void;
  setStudioView: (view: 'slides' | 'document') => void;
  handleUpdateActiveSlide: (patch: Partial<SlideItem>, pushUndo?: boolean) => void;
  onVaultSaved?: () => void;
  onNotify?: (title: string, message: string, type?: 'success' | 'error' | 'info') => void;
}

export function useSlideAgentActions({
  deck,
  activeSlide,
  safeIndex,
  activeProvider,
  activeModel,
  isAgentBusy,
  isGeneratingImage,
  preAgentDeckRef,
  commitDeck,
  setActiveIndex,
  setIsAgentBusy,
  setIsGeneratingImage,
  setCanRevertAgentEdit,
  setLastAgentSummary,
  setGenerateModalState,
  setStudioView,
  handleUpdateActiveSlide,
  onVaultSaved,
  onNotify,
}: UseSlideAgentActionsOptions) {
  const [streamStatus, setStreamStatus] = useState<string | null>(null);
  const [streamSteps, setStreamSteps] = useState<SlideAgentStep[]>([]);
  const [streamThinking, setStreamThinking] = useState<string>('');
  const [streamReply, setStreamReply] = useState<string>('');
  const [streamSlideCount, setStreamSlideCount] = useState<number>(0);
  const [streamStartedAt, setStreamStartedAt] = useState<number | null>(null);

  const agentHistoryRef = useRef<Array<{ role: 'user' | 'assistant'; content: string }>>([]);
  const abortControllerRef = useRef<AbortController | null>(null);
  const userStoppedRef = useRef<boolean>(false);
  const activeRunIdRef = useRef<number>(0);
  const lastDeckIdRef = useRef<string>(deck.id);

  // Reset inline conversation context when switching presentations
  useEffect(() => {
    if (lastDeckIdRef.current !== deck.id) {
      lastDeckIdRef.current = deck.id;
      activeRunIdRef.current += 1;
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
      agentHistoryRef.current = [];
      setIsAgentBusy(false);
      setStreamStatus(null);
      setStreamSteps([]);
      setStreamThinking('');
      setStreamReply('');
      setStreamSlideCount(0);
      setStreamStartedAt(null);
    }
  }, [deck.id, setIsAgentBusy]);

  // Abort any in-flight stream on unmount
  useEffect(() => {
    return () => {
      activeRunIdRef.current += 1;
      abortControllerRef.current?.abort();
    };
  }, []);

  const handleStopAgentStream = useCallback(() => {
    userStoppedRef.current = true;
    activeRunIdRef.current += 1;
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setIsAgentBusy(false);
    setStreamStatus(null);
    setStreamSteps((prev) =>
      prev.map((s) => (s.status === 'running' ? { ...s, status: 'error', detail: 'Stopped' } : s))
    );
    setStreamReply((prev) => prev || 'Stopped.');
  }, [setIsAgentBusy]);

  const handleClearAgentStream = useCallback(() => {
    if (isAgentBusy) return;
    setStreamStatus(null);
    setStreamSteps([]);
    setStreamThinking('');
    setStreamReply('');
    setStreamSlideCount(0);
    setStreamStartedAt(null);
  }, [isAgentBusy]);

  const handleUploadImageFile = useCallback(
    async (file: File) => {
      try {
        const dataUrl = await compressImageFileToDataUrl(file);
        const supportsSplit =
          activeSlide.layout === 'title' ||
          activeSlide.layout === 'visual' ||
          activeSlide.layout === 'bullets' ||
          activeSlide.layout === 'closing';
        const nextLayout: SlideLayoutId = supportsSplit ? activeSlide.layout : 'visual';
        handleUpdateActiveSlide(
          {
            layout: nextLayout,
            image: {
              url: dataUrl,
              alt: file.name.replace(/\.[^.]+$/, ''),
              position: activeSlide.image?.position ?? 'right',
              fit: activeSlide.image?.fit ?? 'cover',
              focalX: activeSlide.image?.focalX ?? 50,
              focalY: activeSlide.image?.focalY ?? 50,
              radius: activeSlide.image?.radius ?? 'md',
            },
          },
          true
        );
        setLastAgentSummary(`Added image to Slide ${safeIndex + 1}.`);
      } catch (err) {
        onNotify?.(
          'Image upload failed',
          err instanceof Error ? err.message : 'Unable to load image file.',
          'error'
        );
      }
    },
    [activeSlide, handleUpdateActiveSlide, onNotify, safeIndex, setLastAgentSummary]
  );

  const handleGenerateAiSlideImage = useCallback(
    async (customPrompt?: string) => {
      if (isGeneratingImage) return;
      const promptText =
        (customPrompt ?? '').trim() ||
        `${activeSlide.title}${activeSlide.subtitle ? ` — ${activeSlide.subtitle}` : ''}`;
      setIsGeneratingImage(true);
      setLastAgentSummary(`Creating visual for Slide ${safeIndex + 1}…`);
      try {
        const resp = await apiJson<{ url: string; alt?: string; engine: string }>(
          '/api/slides/generate-image',
          {
            method: 'POST',
            body: JSON.stringify({
              prompt: promptText,
              templateId: deck.templateId,
              provider: activeProvider,
              model: activeModel,
            }),
          }
        );
        if (resp?.url) {
          const supportsSplit =
            activeSlide.layout === 'title' ||
            activeSlide.layout === 'visual' ||
            activeSlide.layout === 'bullets' ||
            activeSlide.layout === 'closing';
          handleUpdateActiveSlide(
            {
              layout: supportsSplit ? activeSlide.layout : 'visual',
              image: {
                url: resp.url,
                alt: resp.alt || activeSlide.title,
                prompt: promptText,
                position: activeSlide.image?.position ?? 'right',
                fit: activeSlide.image?.fit ?? 'cover',
                focalX: activeSlide.image?.focalX ?? 50,
                focalY: activeSlide.image?.focalY ?? 50,
                radius: activeSlide.image?.radius ?? 'md',
              },
            },
            true
          );
          setLastAgentSummary(`Updated visual on Slide ${safeIndex + 1}.`);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to generate slide image.';
        setLastAgentSummary(msg);
        onNotify?.('Image generation failed', msg, 'error');
      } finally {
        setIsGeneratingImage(false);
      }
    },
    [
      activeModel,
      activeProvider,
      activeSlide,
      deck.templateId,
      handleUpdateActiveSlide,
      isGeneratingImage,
      onNotify,
      safeIndex,
      setIsGeneratingImage,
      setLastAgentSummary,
    ]
  );

  const handleRevertLastAiEdit = useCallback(() => {
    const previous = preAgentDeckRef.current;
    if (!previous) return;
    commitDeck(previous, true);
    setActiveIndex((i) => Math.min(previous.slides.length - 1, i));
    preAgentDeckRef.current = null;
    setCanRevertAgentEdit(false);
    setLastAgentSummary('Reverted the last AI edit.');
    setStreamReply('Reverted to the previous slide version.');
  }, [commitDeck, preAgentDeckRef, setActiveIndex, setCanRevertAgentEdit, setLastAgentSummary]);

  const handleAgentUpdate = async (
    instruction: string,
    scope: SlideAgentScope,
    targetIndexOverride?: number,
    range?: { start: number; end: number }
  ) => {
    if (isAgentBusy) return;
    const targetIdx = targetIndexOverride ?? safeIndex;
    const baseDeck = deck;
    preAgentDeckRef.current = baseDeck;
    setCanRevertAgentEdit(false);
    setIsAgentBusy(true);
    userStoppedRef.current = false;
    setStreamStartedAt(Date.now());
    setStreamSteps([
      {
        id: 'init',
        label:
          scope === 'range' && range
            ? `Inspecting Slides ${range.start}–${range.end}`
            : scope === 'single'
              ? `Inspecting Slide ${targetIdx + 1}`
              : `Inspecting ${baseDeck.slides.length} slides`,
        detail: baseDeck.title,
        status: 'running',
      },
    ]);
    setStreamThinking('');
    setStreamReply('');
    setStreamSlideCount(0);
    setStreamStatus(
      scope === 'range' && range
        ? `Updating Slides ${range.start}–${range.end}…`
        : scope === 'single'
          ? `Working on Slide ${targetIdx + 1}…`
          : `Working on ${baseDeck.slides.length} slides…`
    );

    const runId = ++activeRunIdRef.current;
    const isCurrentRun = () => activeRunIdRef.current === runId;

    const controller = new AbortController();
    abortControllerRef.current = controller;
    let timedOutByWatchdog = false;
    let watchdogTimer: ReturnType<typeof setTimeout> | null = null;
    const armWatchdog = (ms = 60_000) => {
      if (watchdogTimer) clearTimeout(watchdogTimer);
      watchdogTimer = setTimeout(() => {
        if (!isCurrentRun()) return;
        timedOutByWatchdog = true;
        controller.abort();
      }, ms);
    };
    armWatchdog(60_000);

    let receivedAnyEvent = false;
    let receivedDone = false;
    let pushedUndoForPreview = false;
    let previewSlides = [...baseDeck.slides];
    let firstPreviewFocused = false;

    const applyFinalResult = (
      finalDeck: SlideDeckDocument,
      summaryText: string,
      replyText: string,
      modified: boolean,
      focusIndex?: number
    ) => {
      if (modified) {
        const sanitized = sanitizeSlideDeck(finalDeck, baseDeck.title);
        // Push undo once if preview didn't already push the baseDeck onto history
        commitDeck(sanitized, !pushedUndoForPreview);
        if (typeof focusIndex === 'number' && focusIndex >= 0 && focusIndex < sanitized.slides.length) {
          setActiveIndex(focusIndex);
        } else if (sanitized.slides.length > baseDeck.slides.length) {
          const oldIds = new Set(baseDeck.slides.map((s) => s.id));
          const insertedIdx = sanitized.slides.findIndex((s) => !oldIds.has(s.id));
          if (insertedIdx >= 0) setActiveIndex(insertedIdx);
        } else if (targetIdx >= sanitized.slides.length) {
          setActiveIndex(Math.max(0, sanitized.slides.length - 1));
        }
        setCanRevertAgentEdit(true);
        onVaultSaved?.();
        void syncDeckToWorkspace(sanitized).catch(() => {
          // Non-fatal background mirror
        });
      } else {
        preAgentDeckRef.current = null;
        setCanRevertAgentEdit(false);
      }

      const cleanSummary = summaryText || 'Presentation updated.';
      setLastAgentSummary(cleanSummary);
      if (replyText) {
        setStreamReply(replyText);
      }
      agentHistoryRef.current = [
        ...agentHistoryRef.current.slice(-2),
        { role: 'user', content: instruction },
        { role: 'assistant', content: (replyText || cleanSummary).slice(0, 400) },
      ];
    };

    try {
      const response = await fetch(`${API_BASE}/api/slides/stream-update`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          deck: baseDeck,
          instruction,
          scope,
          activeSlideIndex: targetIdx,
          rangeStart: range?.start,
          rangeEnd: range?.end,
          history: agentHistoryRef.current,
          provider: activeProvider,
          model: activeModel,
        }),
      });

      if (!response.ok || !response.body) {
        throw new Error(`Streaming endpoint unavailable (${response.status})`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let sseBuffer = '';

      const processEvent = (evt: SlideStreamSseEvent) => {
        if (!isCurrentRun()) return;
        receivedAnyEvent = true;
        armWatchdog(60_000);
        if (evt.type === 'step' && evt.step) {
          const incoming = evt.step;
          setStreamSteps((prev) => {
            const withoutInit = prev.filter((s) => s.id !== 'init');
            const idxFound = withoutInit.findIndex((s) => s.id === incoming.id);
            if (idxFound >= 0) {
              const copy = [...withoutInit];
              copy[idxFound] = incoming;
              return copy;
            }
            return [...withoutInit, incoming];
          });
        } else if (evt.type === 'thinking' && evt.text) {
          setStreamThinking((prev) => (prev ? `${prev}${evt.text}` : evt.text ?? ''));
        } else if (evt.type === 'status' && evt.label) {
          setStreamStatus(evt.label);
        } else if (evt.type === 'message_delta' && evt.text) {
          setStreamReply((prev) => `${prev}${evt.text}`);
        } else if (evt.type === 'preview_slide' && evt.slide && typeof evt.index === 'number') {
          const cleanSlide = sanitizeSlideItem(evt.slide, evt.index);
          const nextArr = [...previewSlides];
          if (evt.action === 'insert') {
            nextArr.splice(Math.max(0, Math.min(nextArr.length, evt.index)), 0, cleanSlide);
          } else if (evt.index >= 0 && evt.index < nextArr.length) {
            nextArr[evt.index] = cleanSlide;
          } else {
            nextArr.push(cleanSlide);
          }
          previewSlides = nextArr;
          setStreamSlideCount((c) => c + 1);
          const previewDeck: SlideDeckDocument = {
            ...baseDeck,
            slides: previewSlides,
            updatedAt: new Date().toISOString(),
          };
          commitDeck(previewDeck, !pushedUndoForPreview);
          pushedUndoForPreview = true;
          if (!firstPreviewFocused) {
            firstPreviewFocused = true;
            setActiveIndex(Math.max(0, Math.min(previewSlides.length - 1, evt.index)));
          }
        } else if (evt.type === 'done' && evt.deck) {
          receivedDone = true;
          applyFinalResult(
            evt.deck,
            evt.summary || 'Presentation updated.',
            evt.reply || evt.summary || '',
            evt.modified !== false,
            evt.focusIndex
          );
        } else if (evt.type === 'error' && evt.message) {
          throw new Error(evt.message);
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        sseBuffer += decoder.decode(value, { stream: true });
        const lines = sseBuffer.split('\n');
        sseBuffer = lines.pop() ?? '';
        for (const rawLine of lines) {
          const trimmed = rawLine.trim();
          if (!trimmed.startsWith('data:')) continue;
          const payload = trimmed.slice(5).trim();
          if (!payload || payload === '[DONE]') continue;
          try {
            const evt = JSON.parse(payload) as SlideStreamSseEvent;
            processEvent(evt);
          } catch {
            // Skip malformed partial frame
          }
        }
      }

      if (!receivedDone && !controller.signal.aborted && !receivedAnyEvent) {
        throw new Error('Empty stream response');
      }
    } catch (err) {
      if (controller.signal.aborted) {
        // KEEP every slide already generated/streamed before Stop or timeout!
        if (pushedUndoForPreview) {
          const partialDeck: SlideDeckDocument = {
            ...baseDeck,
            slides: previewSlides,
            updatedAt: new Date().toISOString(),
          };
          onVaultSaved?.();
          void syncDeckToWorkspace(partialDeck).catch(() => {
            // Non-fatal background mirror
          });
        }
        if (!isCurrentRun()) return;
        if (pushedUndoForPreview) {
          setCanRevertAgentEdit(true);
        }
        setStreamStatus(null);
        if (timedOutByWatchdog && !userStoppedRef.current) {
          setStreamSteps((prev) =>
            prev.map((s) => (s.status === 'running' ? { ...s, status: 'error', detail: 'Timed out' } : s))
          );
          setStreamReply((prev) =>
            pushedUndoForPreview
              ? `${prev ? `${prev}\n\n` : ''}Timed out — kept the slides generated so far. Click Undo to revert.`
              : 'Timed out waiting for a response. Please try again or shorten the request.'
          );
        } else if (pushedUndoForPreview) {
          setStreamReply((prev) =>
            `${prev ? `${prev}\n\n` : ''}Stopped — kept the slides created so far. Click Undo to revert.`
          );
        } else {
          setStreamReply((prev) => prev || 'Stopped.');
        }
        return;
      }

      if (!isCurrentRun()) return;

      // Graceful fallback to non-streaming endpoint if stream failed before first event
      if (!receivedAnyEvent) {
        try {
          setStreamStatus('Finishing update…');
          const resp = await apiJson<{
            deck: SlideDeckDocument;
            summary: string;
            engine: string;
          }>('/api/slides/update', {
            method: 'POST',
            body: JSON.stringify({
              deck: baseDeck,
              instruction,
              scope,
              activeSlideIndex: targetIdx,
              rangeStart: range?.start,
              rangeEnd: range?.end,
              provider: activeProvider,
              model: activeModel,
            }),
          });
          if (!isCurrentRun()) return;
          if (resp?.deck) {
            applyFinalResult(resp.deck, resp.summary || 'Presentation updated.', resp.summary || '', true);
            return;
          }
        } catch {
          // Fall through to unified error reporting below
        }
      }

      if (!isCurrentRun()) return;
      preAgentDeckRef.current = null;
      const msg = err instanceof Error ? err.message : 'Unable to update slides right now.';
      setLastAgentSummary(msg);
      setStreamReply(msg);
      onNotify?.('Slide Agent error', msg, 'error');
    } finally {
      if (watchdogTimer) clearTimeout(watchdogTimer);
      if (isCurrentRun()) {
        abortControllerRef.current = null;
        setStreamStatus(null);
        setIsAgentBusy(false);
      }
    }
  };

  const handleGenerateNewDeck = async (params: {
    prompt: string;
    slideCount: number;
    templateId: SlideTemplateId;
    outline?: SlideOutlineItem[];
  }) => {
    setIsAgentBusy(true);
    try {
      const resp = await apiJson<{ deck: SlideDeckDocument; engine: string }>('/api/slides/generate', {
        method: 'POST',
        body: JSON.stringify({
          prompt: params.prompt,
          slideCount: params.slideCount,
          templateId: params.templateId,
          outline: params.outline,
          provider: activeProvider,
          model: activeModel,
        }),
      });
      if (resp?.deck) {
        const sanitized = sanitizeSlideDeck(resp.deck, params.prompt);
        commitDeck(sanitized);
        setActiveIndex(0);
        setGenerateModalState({ open: false, mode: 'prompt' });
        setCanRevertAgentEdit(false);
        setLastAgentSummary(`Created "${sanitized.title}" (${sanitized.slides.length} slides).`);
        onVaultSaved?.();
        void syncDeckToWorkspace(sanitized).catch(() => {
          // Non-fatal workspace mirror fallback
        });
      } else {
        onNotify?.('Slide Agent', 'No changes were returned. Please try again.', 'info');
      }
    } catch (err) {
      onNotify?.(
        'Deck generation failed',
        err instanceof Error ? err.message : 'Could not generate presentation.',
        'error'
      );
    } finally {
      setIsAgentBusy(false);
    }
  };

  const handleImportExternalPresentation = async (params: {
    fileName: string;
    contentBase64?: string;
    rawText?: string;
    templateId: SlideTemplateId;
    restyleWithAi: boolean;
  }) => {
    setIsAgentBusy(true);
    try {
      const resp = await apiJson<{ deck: SlideDeckDocument; importedSlidesCount: number }>(
        '/api/slides/import',
        {
          method: 'POST',
          body: JSON.stringify({
            fileName: params.fileName,
            contentBase64: params.contentBase64,
            rawText: params.rawText,
            templateId: params.templateId,
            restyleWithAi: params.restyleWithAi,
            provider: activeProvider,
            model: activeModel,
          }),
        }
      );
      if (resp?.deck) {
        const sanitized = sanitizeSlideDeck(resp.deck, params.fileName);
        commitDeck(sanitized);
        setActiveIndex(0);
        setGenerateModalState({ open: false, mode: 'prompt' });
        setCanRevertAgentEdit(false);
        onVaultSaved?.();
        void syncDeckToWorkspace(sanitized).catch(() => {
          // Non-fatal workspace mirror fallback
        });
        setLastAgentSummary(`Imported "${sanitized.title}" (${sanitized.slides.length} slides).`);
        onNotify?.(
          'Presentation imported',
          `Loaded "${sanitized.title}" with ${sanitized.slides.length} slides.`,
          'success'
        );
      }
    } catch (err) {
      onNotify?.(
        'Import failed',
        err instanceof Error ? err.message : 'Could not import presentation file.',
        'error'
      );
    } finally {
      setIsAgentBusy(false);
    }
  };

  return {
    streamStatus,
    streamSteps,
    streamThinking,
    streamReply,
    streamSlideCount,
    streamStartedAt,
    handleStopAgentStream,
    handleClearAgentStream,
    handleUploadImageFile,
    handleGenerateAiSlideImage,
    handleRevertLastAiEdit,
    handleAgentUpdate,
    handleGenerateNewDeck,
    handleImportExternalPresentation,
  };
}
