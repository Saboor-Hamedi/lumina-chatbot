/**
 * Shared Streaming Contract for Lumina Slides Inline Agent
 * Single source of truth for SSE events shared between the backend agent
 * (`src/lumina-agent/slides/slideStreamAgent.ts`) and frontend hook
 * (`src/lumina-slides/hooks/useSlideAgentActions.ts`).
 */

import type { SlideDeckDocument, SlideItem } from './slideTypes';

export interface SlideAgentStep {
  id: string;
  label: string;
  detail?: string;
  status: 'running' | 'done' | 'error';
}

export type SlideStreamEvent =
  | { type: 'step'; step: SlideAgentStep }
  | { type: 'thinking'; text: string }
  | { type: 'status'; label: string }
  | { type: 'message_delta'; text: string }
  | {
      type: 'preview_slide';
      slide: SlideItem;
      index: number;
      action?: 'insert' | 'replace';
      totalHint?: number;
    }
  | {
      type: 'done';
      deck: SlideDeckDocument;
      summary: string;
      reply: string;
      modified: boolean;
      focusIndex?: number;
      engine: string;
    }
  | { type: 'error'; message: string };

/** Alias used on the frontend SSE consumer side. */
export type SlideStreamSseEvent = SlideStreamEvent;
