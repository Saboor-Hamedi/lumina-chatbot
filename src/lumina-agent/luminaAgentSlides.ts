/**
 * Lumina Slide Agent (Barrel)
 * Re-exports the modular slide agent API from ./slides/ so existing imports stay stable and clean.
 *
 * Module guideline: Keep this file focused and strictly under 700 lines of code
 * (comments excluded). Split into a sibling module under ./slides/ if it grows.
 */

export {
  cleanSlideTopic,
  classifyDeckGenre,
  extractPromptProfile,
  detectRequestedOutputFormat,
  detectSlideDeckIntent,
  detectSlideEditIntent,
  type SlideDeckGenre,
  type PromptDeckProfile,
  type DetectedSlideDeckIntent,
  type DetectedSlideEditIntent,
} from './slides/slideIntentParser.ts';

export { generateSlideImageWithAgent } from './slides/slideMediaAndQuality.ts';

export {
  generateSlideOutlineWithAgent,
  generateSlideDeckWithAgent,
  generateDeckFromSourceWithAgent,
  importPresentationWithAgent,
  type GeneratedSlideOutline,
} from './slides/slideDeckGenerator.ts';

export {
  updateSlideDeckWithAgent,
  reviewSlideDeckWithAgent,
} from './slides/slideDeckEditorAndReviewer.ts';
