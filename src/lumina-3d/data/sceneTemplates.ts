import type { Scene3DDocument, Scene3DTemplate } from '../sceneTypes';
import { TEMPLATES_CORE } from './templatesCore';
import { TEMPLATES_SHOWCASE } from './templatesShowcase';
import { TEMPLATES_STUDIO } from './templatesStudio';

export {
  createEmblemObject,
  createLabelBadgeCombo,
  createMockupObject,
  createObject3D,
  createPhotoObject,
  createShapeObject,
  createStudioLightObject,
  createTextObject,
  DEFAULT_SCENE_ENV,
  next3DId,
  offsetObjectsForInsert,
} from './sceneFactories';

export const SCENE_3D_TEMPLATES: Scene3DTemplate[] = [
  ...TEMPLATES_CORE,
  ...TEMPLATES_STUDIO,
  ...TEMPLATES_SHOWCASE,
];

export function createDefaultScene(): Scene3DDocument {
  return SCENE_3D_TEMPLATES[0].build();
}
