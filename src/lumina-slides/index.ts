export { LuminaSlidesWorkspace } from './LuminaSlidesWorkspace';
export { SlideDeckChatCard } from './components/SlideDeckChatCard';
export {
  SLIDE_TEMPLATES,
  SLIDE_TEMPLATE_CATEGORIES,
  getSlideTemplate,
  resolveSlideTemplate,
} from './data/slideTemplates';
export {
  createStarterSlideDeck,
  createSlideForLayout,
  sanitizeSlideDeck,
  sanitizeSlideItem,
  SLIDE_LAYOUT_OPTIONS,
} from './slideTypes';
export type {
  SlideAgentScope,
  SlideBrandKit,
  SlideChartDatum,
  SlideChartSpec,
  SlideChartType,
  SlideDeckDocument,
  SlideDeckSnapshot,
  SlideItem,
  SlideLayoutId,
  SlideReviewReport,
  SlideReviewSuggestion,
  SlideTemplateCategory,
  SlideTemplateId,
  SlideTemplateSpec,
  SlideTransitionId,
  SlideVaultSummary,
} from './slideTypes';
export {
  exportSlideDeckToPdf,
  exportSingleSlideToPng,
  exportSlideDeckToJson,
} from './utils/slidePdfExporter';
export { exportSlideDeckToPptx } from './utils/slidePptxExporter';
