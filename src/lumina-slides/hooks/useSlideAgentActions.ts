/**
 * useSlideAgentActions
 * Handles AI deck generation, inline single/range/all edits, revert,
 * presentation import, AI image generation, and local image upload compression.
 *
 * Module guideline: Keep this file focused and strictly under 700 lines of code
 * (comments excluded). Split into a sibling hook if it grows.
 */

import { useCallback, type MutableRefObject } from 'react';
import { apiJson } from '../../lib/apiClient';
import { syncDeckToWorkspace } from '../../services/slideWorkspaceClient';
import type { AIProviderId } from '../../types/lumina';
import {
  sanitizeSlideDeck,
  type SlideAgentScope,
  type SlideDeckDocument,
  type SlideItem,
  type SlideLayoutId,
  type SlideOutlineItem,
  type SlideTemplateId,
} from '../slideTypes';
import { compressImageFileToDataUrl } from '../utils/slideWorkspaceMedia';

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
    [activeSlide, handleUpdateActiveSlide, onNotify, safeIndex]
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
  }, [commitDeck]);

  const handleAgentUpdate = async (
    instruction: string,
    scope: SlideAgentScope,
    targetIndexOverride?: number,
    range?: { start: number; end: number }
  ) => {
    if (isAgentBusy) return;
    const targetIdx = targetIndexOverride ?? safeIndex;
    preAgentDeckRef.current = deck;
    setCanRevertAgentEdit(false);
    setIsAgentBusy(true);
    setLastAgentSummary(
      scope === 'range' && range
        ? `Updating Slides ${range.start}–${range.end}…`
        : scope === 'single'
          ? `Updating Slide ${targetIdx + 1}…`
          : `Updating all ${deck.slides.length} slides…`
    );
    try {
      const resp = await apiJson<{
        deck: SlideDeckDocument;
        summary: string;
        engine: string;
      }>('/api/slides/update', {
        method: 'POST',
        body: JSON.stringify({
          deck,
          instruction,
          scope,
          activeSlideIndex: targetIdx,
          rangeStart: range?.start,
          rangeEnd: range?.end,
          provider: activeProvider,
          model: activeModel,
        }),
      });
      if (resp?.deck) {
        const sanitized = sanitizeSlideDeck(resp.deck, deck.title);
        commitDeck(sanitized);
        if (sanitized.slides.length > deck.slides.length) {
          // Focus the first newly inserted slide so users immediately see what was created.
          const oldIds = new Set(deck.slides.map((s) => s.id));
          const insertedIdx = sanitized.slides.findIndex((s) => !oldIds.has(s.id));
          if (insertedIdx >= 0) {
            setActiveIndex(insertedIdx);
          }
        } else if (targetIdx >= sanitized.slides.length) {
          setActiveIndex(Math.max(0, sanitized.slides.length - 1));
        }
        setCanRevertAgentEdit(true);
        const summary = resp.summary || 'Presentation updated.';
        setLastAgentSummary(summary);
        onNotify?.('Slide Agent', summary, 'success');
        onVaultSaved?.();
        void syncDeckToWorkspace(sanitized).catch(() => {
          // Non-fatal workspace mirror fallback
        });
      } else {
        onNotify?.('Slide Agent', 'No changes were returned. Please try again.', 'info');
      }
    } catch (err) {
      preAgentDeckRef.current = null;
      const msg = err instanceof Error ? err.message : 'Unable to update slides right now.';
      setLastAgentSummary(msg);
      onNotify?.('Slide Agent error', msg, 'error');
    } finally {
      setIsAgentBusy(false);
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
    handleUploadImageFile,
    handleGenerateAiSlideImage,
    handleRevertLastAiEdit,
    handleAgentUpdate,
    handleGenerateNewDeck,
    handleImportExternalPresentation,
  };
}
