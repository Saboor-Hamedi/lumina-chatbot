export { LuminaSlidesWorkspace } from './LuminaSlidesWorkspace';
export { SlideDeckChatCard } from './components/SlideDeckChatCard';
export { SLIDE_TEMPLATES, SLIDE_TEMPLATE_CATEGORIES, getSlideTemplate } from './data/slideTemplates';
export {
  createStarterSlideDeck,
  createSlideForLayout,
  sanitizeSlideDeck,
  sanitizeSlideItem,
  SLIDE_LAYOUT_OPTIONS,
} from './slideTypes';
export type {
  SlideAgentScope,
  SlideDeckDocument,
  SlideItem,
  SlideLayoutId,
  SlideTemplateCategory,
  SlideTemplateId,
  SlideTemplateSpec,
} from './slideTypes';
export {
  exportSlideDeckToPdf,
  exportSingleSlideToPng,
  exportSlideDeckToJson,
} from './utils/slidePdfExporter';
