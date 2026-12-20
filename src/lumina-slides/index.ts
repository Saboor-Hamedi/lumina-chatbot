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
  makeSlideId,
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
  SlideImageRadius,
  SlideItem,
  SlideLayoutId,
  SlideMasterTheme,
  SlideMathSpec,
  SlideOutlineItem,
  SlideOutputFormat,
  SlideOverlayElement,
  SlideReviewReport,
  SlideReviewSuggestion,
  SlideTableSpec,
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
export { exportSlideDeckToDocx } from './utils/slideDocxExporter';
export { exportSlideDeckToXlsx } from './utils/slideSpreadsheetUtils';
export { exportSlideHandoutPdf } from './utils/slideHandoutExporter';
export { exportSlideDeckToVideo } from './utils/slideVideoExporter';
