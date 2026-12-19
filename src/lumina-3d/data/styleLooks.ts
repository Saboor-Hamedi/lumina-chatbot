import { FINISH_PRESETS } from '../emblems3d';
import type { Scene3DDocument, Scene3DTemplate, SceneObject3D } from '../sceneTypes';
import { STYLE_LOOK_CATALOG_A } from './styleLookCatalogA';
import { STYLE_LOOK_CATALOG_B } from './styleLookCatalogB';
import type { RoleMaterialStyle, StyleLookTemplate } from './styleLookTypes';

export {
  STYLE_LOOK_CATEGORIES,
  type RoleMaterialStyle,
  type StyleFormSpec,
  type StyleLookCategory,
  type StyleLookTemplate,
  type StyleThumbnailVariant,
} from './styleLookTypes';

export const STYLE_LOOK_TEMPLATES: StyleLookTemplate[] = [
  ...STYLE_LOOK_CATALOG_A,
  ...STYLE_LOOK_CATALOG_B,
];

function buildMaterialPatch(role: RoleMaterialStyle): Partial<SceneObject3D> {
  const preset = FINISH_PRESETS[role.finish] ?? FINISH_PRESETS.ceramic;
  return {
    color: role.color,
    gradientColor: role.gradientColor,
    gradientAngle: role.gradientAngle ?? 40,
    sideColor: role.sideColor,
    sideFinish: role.sideFinish,
    finish: role.finish,
    metalness: role.metalness ?? preset.metalness,
    roughness: role.roughness ?? preset.roughness,
    clearcoat: role.clearcoat ?? preset.clearcoat,
    iridescence: role.iridescence ?? preset.iridescence,
    emissiveIntensity: role.emissiveIntensity ?? preset.emissiveIntensity,
    brushed: role.brushed ?? Boolean(preset.brushed),
    bevelProfile: role.bevelProfile,
    lightOn: role.lightOn ?? false,
    lightIntensity: role.lightOn ? role.lightIntensity ?? 2.4 : undefined,
  };
}

function isBackingOrStageObject(obj: SceneObject3D): boolean {
  return (
    obj.kind === 'shape' &&
    Boolean(obj.shape && (obj.shape.startsWith('plate-') || obj.shape === 'pedestal'))
  );
}

/**
 * Applies a full 3D StyleLookTemplate onto the user's existing design — transforming
 * typography, 3D depth/bevel/outline/arch sculpting, materials, and stage presentation
 * while preserving 100% of the user's exact text, icons, SVGs, photos, positions & scales.
 */
export function applyStyleLookToScene(
  doc: Scene3DDocument,
  look: StyleLookTemplate,
  options?: {
    scope?: 'all' | 'selected';
    selectedIds?: string[];
    includeStage?: boolean;
    /** When true, applies materials/colors only without changing font, depth, arch, or outline */
    keepShape?: boolean;
  }
): Scene3DDocument {
  const scope = options?.scope ?? 'all';
  const includeStage = options?.includeStage ?? true;
  const keepShape = options?.keepShape ?? false;
  const selectedSet = new Set(options?.selectedIds ?? []);

  const targets =
    scope === 'selected' && selectedSet.size > 0
      ? doc.objects.filter((o) => selectedSet.has(o.id))
      : doc.objects;

  const hasTextHero = targets.some((o) => o.kind === 'text');
  const form = look.form;

  const nextObjects = doc.objects.map((obj) => {
    if (scope === 'selected' && selectedSet.size > 0 && !selectedSet.has(obj.id)) {
      return obj;
    }

    // Photo & Device mockups: preserve user's photo untouched — restyle frame/chassis + curve
    if (obj.kind === 'photo') {
      const framePreset = FINISH_PRESETS[look.plate.finish] ?? FINISH_PRESETS.ceramic;
      const isFixedMockup =
        obj.photoFrame === 'laptop' ||
        obj.photoFrame === 'tablet' ||
        obj.photoFrame === 'mug' ||
        obj.photoFrame === 'poster' ||
        obj.photoFrame === 'circle';
      return {
        ...obj,
        color: look.plate.color,
        sideColor: look.plate.sideColor ?? look.primary.color,
        finish: look.plate.finish,
        metalness: look.plate.metalness ?? framePreset.metalness,
        roughness: look.plate.roughness ?? framePreset.roughness,
        clearcoat: look.plate.clearcoat ?? framePreset.clearcoat,
        brushed: look.plate.brushed ?? Boolean(framePreset.brushed),
        ...(!keepShape && !isFixedMockup
          ? { curveArc: Math.min(0.28, form.curveArc) }
          : {}),
        ...(!keepShape && form.motion ? { motion: form.motion } : {}),
      };
    }

    // Backing plates & pedestals
    if (isBackingOrStageObject(obj)) {
      return {
        ...obj,
        ...buildMaterialPatch(look.plate),
        ...(!keepShape
          ? {
              bevelProfile: look.plate.bevelProfile ?? form.bevelProfile,
              bevelThickness: Math.min(0.06, form.bevelThickness),
              bevelSize: Math.min(0.045, form.bevelSize),
            }
          : {}),
      };
    }

    // Main 3D Text — transforms font, thickness, bevel sculpting, hollow outline, curve & arch
    if (obj.kind === 'text') {
      return {
        ...obj,
        ...buildMaterialPatch(look.primary),
        ...(!keepShape
          ? {
              fontId: form.fontId,
              letterSpacing: form.letterSpacing,
              uppercase: form.uppercase ?? obj.uppercase,
              textOutline: form.textOutline,
              depth: form.depth,
              bevelThickness: form.bevelThickness,
              bevelSize: form.bevelSize,
              bevelSegments: form.bevelSegments,
              bevelProfile: form.bevelProfile,
              curveArc: form.curveArc,
              verticalArch: form.verticalArch,
              motion: form.motion ?? 'none',
            }
          : {}),
      };
    }

    // Icons, SVGs, blobs, and 3D shapes — transform extrusion depth, bevel sculpting & curve
    const role = hasTextHero ? look.accent : look.primary;
    const isExtrudedLogo = obj.kind === 'emblem' || obj.kind === 'svg';
    return {
      ...obj,
      ...buildMaterialPatch(role),
      ...(!keepShape
        ? {
            depth: isExtrudedLogo ? Math.min(0.54, form.depth) : obj.depth,
            bevelThickness: form.bevelThickness,
            bevelSize: form.bevelSize,
            bevelSegments: form.bevelSegments,
            bevelProfile: role.bevelProfile ?? form.bevelProfile,
            ...(isExtrudedLogo ? { curveArc: form.curveArc * 0.65 } : {}),
            motion: form.motion ?? 'none',
          }
        : {}),
    };
  });

  // Preserve transparent stage backdrop if the user is actively designing with No Background
  const isTransparentBg = doc.env.backdrop === 'transparent';
  const nextEnv = includeStage
    ? {
        ...doc.env,
        backdrop: isTransparentBg ? 'transparent' : look.env.backdrop,
        lighting: look.env.lighting,
        stageStyle: isTransparentBg ? 'none' : look.env.stageStyle,
        lightAngle: look.env.lightAngle,
        exposure: look.env.exposure,
        showFloor: isTransparentBg ? false : look.env.showFloor,
        motionPlaying: form.motion && form.motion !== 'none' ? true : doc.env.motionPlaying,
      }
    : doc.env;

  return {
    ...doc,
    objects: nextObjects,
    env: nextEnv,
  };
}

/**
 * Extracts the complete 3D design style (font, depth, bevel, arch/curve, outline,
 * materials, stage floor & lighting) from ANY Scene3DTemplate and applies it onto
 * the user's current design without changing their text, icon, or layout.
 */
export function applySceneTemplateLookToScene(
  doc: Scene3DDocument,
  template: Scene3DTemplate,
  options?: {
    scope?: 'all' | 'selected';
    selectedIds?: string[];
    includeStage?: boolean;
    keepShape?: boolean;
  }
): Scene3DDocument {
  const sample = template.build();
  const sampleText = sample.objects.find((o) => o.kind === 'text');
  const sampleAccent = sample.objects.find(
    (o) => o.kind === 'emblem' || o.kind === 'svg' || (o.kind === 'shape' && !isBackingOrStageObject(o))
  );
  const samplePlate = sample.objects.find((o) => isBackingOrStageObject(o));
  const fallbackHero = sampleText ?? sampleAccent ?? sample.objects[0];

  const toRole = (src: SceneObject3D | undefined, fallbackColor: string): RoleMaterialStyle => ({
    color: src?.color ?? fallbackColor,
    gradientColor: src?.gradientColor,
    gradientAngle: src?.gradientAngle,
    sideColor: src?.sideColor,
    sideFinish: src?.sideFinish,
    finish: src?.finish ?? 'gloss',
    metalness: src?.metalness,
    roughness: src?.roughness,
    clearcoat: src?.clearcoat,
    iridescence: src?.iridescence,
    emissiveIntensity: src?.emissiveIntensity,
    brushed: src?.brushed,
    bevelProfile: src?.bevelProfile,
    lightOn: src?.lightOn,
    lightIntensity: src?.lightIntensity,
  });

  const derivedLook: StyleLookTemplate = {
    id: `tpl-look-${template.id}`,
    name: template.name,
    category: 'Studio',
    badge: template.category,
    subtitle: template.subtitle,
    thumbnail: 'ceramic-gallery',
    form: {
      fontId: sampleText?.fontId ?? 'geometric',
      letterSpacing: sampleText?.letterSpacing ?? 0.05,
      uppercase: sampleText?.uppercase,
      textOutline: Boolean(sampleText?.textOutline),
      depth: sampleText?.depth ?? fallbackHero?.depth ?? 0.36,
      bevelThickness: sampleText?.bevelThickness ?? fallbackHero?.bevelThickness ?? 0.045,
      bevelSize: sampleText?.bevelSize ?? fallbackHero?.bevelSize ?? 0.03,
      bevelSegments: Math.min(3, sampleText?.bevelSegments ?? 3),
      bevelProfile: sampleText?.bevelProfile ?? fallbackHero?.bevelProfile ?? 'round',
      curveArc: sampleText?.curveArc ?? 0,
      verticalArch: sampleText?.verticalArch ?? 0,
      motion: sampleText?.motion ?? fallbackHero?.motion ?? 'none',
    },
    primary: toRole(sampleText ?? fallbackHero, template.accent),
    accent: toRole(sampleAccent ?? fallbackHero, template.accent),
    plate: toRole(samplePlate ?? fallbackHero, template.secondary),
    env: {
      backdrop: sample.env.backdrop,
      lighting: sample.env.lighting,
      stageStyle: sample.env.stageStyle ?? (sample.env.showFloor ? 'shadow' : 'none'),
      lightAngle: sample.env.lightAngle ?? 0,
      exposure: sample.env.exposure ?? 1.06,
      showFloor: sample.env.showFloor,
    },
  };

  return applyStyleLookToScene(doc, derivedLook, options);
}
