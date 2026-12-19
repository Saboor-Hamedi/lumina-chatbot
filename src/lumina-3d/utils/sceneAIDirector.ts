import { createObject3D, createTextObject } from '../data/sceneFactories';
import { FINISH_PRESETS } from '../emblems3d';
import type {
  CameraProjectionMode,
  CameraViewId,
  MaterialFinishId,
  ObjectMotionId,
  Scene3DDocument,
  SceneBackdropMode,
  SceneEnvConfig,
  SceneLightingMode,
  SceneObject3D,
  Shape3DPrimitive,
  StageFloorStyle,
  SurfaceTextureId,
} from '../sceneTypes';
import { sanitizeSceneDocument } from '../sceneValidation';

export interface DirectorObjectPatch {
  color?: string;
  finish?: MaterialFinishId;
  surfaceTexture?: SurfaceTextureId;
  metalness?: number;
  roughness?: number;
  motion?: ObjectMotionId;
  lightOn?: boolean;
  lightIntensity?: number;
}

export interface DirectorAddItem {
  kind: 'shape' | 'text';
  shape?: Shape3DPrimitive;
  text?: string;
  name?: string;
  color?: string;
  finish?: MaterialFinishId;
  surfaceTexture?: SurfaceTextureId;
  position?: [number, number, number];
}

export interface DirectorPlan {
  summary: string;
  envPatch?: Partial<SceneEnvConfig>;
  applyTo?: 'selected' | 'all' | 'none';
  objectPatch?: DirectorObjectPatch;
  addObjects?: DirectorAddItem[];
  cameraPreset?: CameraViewId;
}

const VALID_LIGHTING = new Set<SceneLightingMode>([
  'studio',
  'product',
  'warm',
  'cool',
  'rim',
  'dramatic',
  'sunset',
]);
const VALID_BACKDROP = new Set<SceneBackdropMode>([
  'auto',
  'light',
  'dark',
  'midnight',
  'transparent',
  'custom',
]);
const VALID_STAGE = new Set<StageFloorStyle>(['shadow', 'mirror', 'podium', 'none']);
const VALID_FINISH = new Set<MaterialFinishId>([
  'matte',
  'ceramic',
  'gloss',
  'metal',
  'gold',
  'chrome',
  'copper',
  'glass',
  'frosted',
  'pearl',
  'hologram',
  'neon',
]);
const VALID_TEXTURE = new Set<SurfaceTextureId>([
  'none',
  'brushed',
  'marble',
  'carbon',
  'wood',
  'frosted',
]);
const VALID_MOTION = new Set<ObjectMotionId>([
  'none',
  'spin',
  'float',
  'pulse',
  'orbit',
  'bounce',
  'sway',
]);
const VALID_SHAPES = new Set<Shape3DPrimitive>([
  'box',
  'sphere',
  'blob',
  'cylinder',
  'cone',
  'torus',
  'torusKnot',
  'octahedron',
  'prism',
  'capsule',
  'star3d',
  'arch',
  'pedestal',
  'plate-square',
  'plate-circle',
  'plate-hex',
  'plate-shield',
  'plate-octagon',
  'plate-pill',
]);
const VALID_CAM_PRESETS = new Set<CameraViewId>([
  'hero',
  'front',
  'back',
  'top',
  'side',
  'left',
  'iso',
]);
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

const clampNum = (v: unknown, min: number, max: number): number | undefined => {
  const n = Number(v);
  if (!Number.isFinite(n)) return undefined;
  return Math.max(min, Math.min(max, n));
};

export function sanitizeDirectorPlan(raw: unknown): DirectorPlan | null {
  if (!raw || typeof raw !== 'object') return null;
  const src = raw as Record<string, unknown>;
  const summary =
    typeof src.summary === 'string' && src.summary.trim()
      ? src.summary.trim().slice(0, 180)
      : 'Applied AI scene direction.';

  const envPatch: Partial<SceneEnvConfig> = {};
  if (src.envPatch && typeof src.envPatch === 'object') {
    const e = src.envPatch as Record<string, unknown>;
    if (typeof e.lighting === 'string' && VALID_LIGHTING.has(e.lighting as SceneLightingMode)) {
      envPatch.lighting = e.lighting as SceneLightingMode;
    }
    if (typeof e.backdrop === 'string' && VALID_BACKDROP.has(e.backdrop as SceneBackdropMode)) {
      envPatch.backdrop = e.backdrop as SceneBackdropMode;
    }
    if (typeof e.customBackdropColor === 'string' && HEX_COLOR_RE.test(e.customBackdropColor.trim())) {
      envPatch.customBackdropColor = e.customBackdropColor.trim();
    }
    if (typeof e.stageStyle === 'string' && VALID_STAGE.has(e.stageStyle as StageFloorStyle)) {
      envPatch.stageStyle = e.stageStyle as StageFloorStyle;
      envPatch.showFloor = e.stageStyle !== 'none';
    }
    if (e.cameraMode === 'perspective' || e.cameraMode === 'orthographic') {
      envPatch.cameraMode = e.cameraMode as CameraProjectionMode;
    }
    if (typeof e.bloomEnabled === 'boolean') envPatch.bloomEnabled = e.bloomEnabled;
    const bloomStrength = clampNum(e.bloomStrength, 0, 2);
    if (bloomStrength !== undefined) envPatch.bloomStrength = bloomStrength;
    const bloomThreshold = clampNum(e.bloomThreshold, 0.2, 1.5);
    if (bloomThreshold !== undefined) envPatch.bloomThreshold = bloomThreshold;
    const exposure = clampNum(e.exposure, 0.6, 1.8);
    if (exposure !== undefined) envPatch.exposure = exposure;
    const lightAngle = clampNum(e.lightAngle, 0, 360);
    if (lightAngle !== undefined) envPatch.lightAngle = lightAngle;
    const floorReflection = clampNum(e.floorReflection, 0, 1);
    if (floorReflection !== undefined) envPatch.floorReflection = floorReflection;
    if (typeof e.showGrid === 'boolean') envPatch.showGrid = e.showGrid;
    if (typeof e.showFloor === 'boolean') envPatch.showFloor = e.showFloor;
  }

  let objectPatch: DirectorObjectPatch | undefined;
  if (src.objectPatch && typeof src.objectPatch === 'object') {
    const o = src.objectPatch as Record<string, unknown>;
    const patch: DirectorObjectPatch = {};
    if (typeof o.color === 'string' && HEX_COLOR_RE.test(o.color.trim())) {
      patch.color = o.color.trim();
    }
    if (typeof o.finish === 'string' && VALID_FINISH.has(o.finish as MaterialFinishId)) {
      patch.finish = o.finish as MaterialFinishId;
    }
    if (
      typeof o.surfaceTexture === 'string' &&
      VALID_TEXTURE.has(o.surfaceTexture as SurfaceTextureId)
    ) {
      patch.surfaceTexture = o.surfaceTexture as SurfaceTextureId;
    }
    const metalness = clampNum(o.metalness, 0, 1);
    if (metalness !== undefined) patch.metalness = metalness;
    const roughness = clampNum(o.roughness, 0.02, 1);
    if (roughness !== undefined) patch.roughness = roughness;
    if (typeof o.motion === 'string' && VALID_MOTION.has(o.motion as ObjectMotionId)) {
      patch.motion = o.motion as ObjectMotionId;
    }
    if (typeof o.lightOn === 'boolean') patch.lightOn = o.lightOn;
    const objLightIntensity = clampNum(o.lightIntensity, 0.5, 8);
    if (objLightIntensity !== undefined) patch.lightIntensity = objLightIntensity;
    if (Object.keys(patch).length > 0) objectPatch = patch;
  }

  const addObjects: DirectorAddItem[] = [];
  if (Array.isArray(src.addObjects)) {
    for (const item of src.addObjects.slice(0, 3)) {
      if (!item || typeof item !== 'object') continue;
      const it = item as Record<string, unknown>;
      const kind = it.kind === 'text' ? 'text' : 'shape';
      const entry: DirectorAddItem = { kind };
      if (kind === 'shape') {
        entry.shape =
          typeof it.shape === 'string' && VALID_SHAPES.has(it.shape as Shape3DPrimitive)
            ? (it.shape as Shape3DPrimitive)
            : 'sphere';
      } else {
        entry.text =
          typeof it.text === 'string' && it.text.trim()
            ? it.text.trim().slice(0, 32)
            : 'LUMINA';
      }
      if (typeof it.name === 'string' && it.name.trim()) entry.name = it.name.trim().slice(0, 40);
      if (typeof it.color === 'string' && HEX_COLOR_RE.test(it.color.trim())) {
        entry.color = it.color.trim();
      }
      if (typeof it.finish === 'string' && VALID_FINISH.has(it.finish as MaterialFinishId)) {
        entry.finish = it.finish as MaterialFinishId;
      }
      if (
        typeof it.surfaceTexture === 'string' &&
        VALID_TEXTURE.has(it.surfaceTexture as SurfaceTextureId)
      ) {
        entry.surfaceTexture = it.surfaceTexture as SurfaceTextureId;
      }
      if (Array.isArray(it.position) && it.position.length === 3) {
        const px = clampNum(it.position[0], -10, 10) ?? 0;
        const py = clampNum(it.position[1], 0.2, 8) ?? 1.2;
        const pz = clampNum(it.position[2], -10, 10) ?? 0;
        entry.position = [px, py, pz];
      }
      addObjects.push(entry);
    }
  }

  const applyTo =
    src.applyTo === 'selected' || src.applyTo === 'all' || src.applyTo === 'none'
      ? src.applyTo
      : objectPatch
        ? 'selected'
        : 'none';

  const cameraPreset =
    typeof src.cameraPreset === 'string' && VALID_CAM_PRESETS.has(src.cameraPreset as CameraViewId)
      ? (src.cameraPreset as CameraViewId)
      : undefined;

  if (
    Object.keys(envPatch).length === 0 &&
    !objectPatch &&
    addObjects.length === 0 &&
    !cameraPreset
  ) {
    return null;
  }

  return {
    summary,
    envPatch: Object.keys(envPatch).length > 0 ? envPatch : undefined,
    applyTo,
    objectPatch,
    addObjects: addObjects.length > 0 ? addObjects : undefined,
    cameraPreset,
  };
}

/**
 * Rich local/offline Scene & Lighting Director parser so every prompt works
 * instantaneously even when no cloud AI key is configured.
 */
export function applyLocalAIDirectorPrompt(
  prompt: string,
  _doc: Scene3DDocument,
  selectedIds: string[]
): DirectorPlan {
  const q = prompt.toLowerCase();
  const envPatch: Partial<SceneEnvConfig> = {};
  const objectPatch: DirectorObjectPatch = {};
  const addObjects: DirectorAddItem[] = [];
  let cameraPreset: CameraViewId | undefined;
  const notes: string[] = [];

  if (/\b(cyberpunk|neon|synthwave|vaporwave|blade runner)\b/.test(q)) {
    envPatch.lighting = 'rim';
    envPatch.backdrop = 'midnight';
    envPatch.stageStyle = 'mirror';
    envPatch.showFloor = true;
    envPatch.floorReflection = 0.72;
    envPatch.bloomEnabled = true;
    envPatch.bloomStrength = 0.72;
    envPatch.bloomThreshold = 0.75;
    notes.push('Neon rim lighting, mirror floor & HDR bloom');
  } else if (/\b(apple|clean|minimal|keynote|white studio|product shot)\b/.test(q)) {
    envPatch.lighting = 'product';
    envPatch.backdrop = 'light';
    envPatch.stageStyle = 'shadow';
    envPatch.showFloor = true;
    envPatch.bloomEnabled = false;
    envPatch.exposure = 1.15;
    notes.push('Bright clean product studio');
  } else if (/\b(sunset|golden hour|warm|amber|cinematic warm)\b/.test(q)) {
    envPatch.lighting = 'sunset';
    envPatch.backdrop = 'dark';
    envPatch.stageStyle = 'podium';
    envPatch.showFloor = true;
    envPatch.bloomEnabled = true;
    envPatch.bloomStrength = 0.45;
    notes.push('Golden hour sunset lighting & warm bloom');
  } else if (/\b(dramatic|dark|obsidian|noir|moody|luxury)\b/.test(q)) {
    envPatch.lighting = 'dramatic';
    envPatch.backdrop = 'midnight';
    envPatch.stageStyle = 'mirror';
    envPatch.showFloor = true;
    envPatch.floorReflection = 0.65;
    envPatch.bloomEnabled = true;
    envPatch.bloomStrength = 0.42;
    notes.push('Dramatic midnight studio with mirror reflection');
  } else if (/\b(blueprint|cad|ortho|orthographic|technical|architectural|isometric)\b/.test(q)) {
    envPatch.cameraMode = 'orthographic';
    envPatch.showGrid = true;
    cameraPreset = 'iso';
    notes.push('Orthographic isometric CAD view');
  } else if (/\b(cool|ice|arctic|ocean|aqua)\b/.test(q)) {
    envPatch.lighting = 'cool';
    envPatch.backdrop = 'midnight';
    notes.push('Cool studio lighting');
  }

  if (/\b(mirror|reflect|reflective|glossy floor)\b/.test(q)) {
    envPatch.stageStyle = 'mirror';
    envPatch.showFloor = true;
    envPatch.floorReflection = 0.72;
    notes.push('Planar mirror floor');
  } else if (/\b(pedestal|podium|plinth)\b/.test(q)) {
    envPatch.stageStyle = 'podium';
    envPatch.showFloor = true;
    notes.push('Studio podium');
  }

  if (/\b(disable bloom|no bloom|bloom off|turn off glow)\b/.test(q)) {
    envPatch.bloomEnabled = false;
    notes.push('Bloom OFF');
  } else if (/\b(bloom|hdr glow|extra glow|glow)\b/.test(q)) {
    envPatch.bloomEnabled = true;
    envPatch.bloomStrength = 0.6;
    notes.push('HDR Bloom ON');
  }

  if (/\b(perspective)\b/.test(q)) {
    envPatch.cameraMode = 'perspective';
    notes.push('Perspective lens');
  } else if (/\b(ortho|orthographic)\b/.test(q)) {
    envPatch.cameraMode = 'orthographic';
    notes.push('Orthographic lens');
  }

  if (/\b(marble|stone)\b/.test(q)) {
    objectPatch.surfaceTexture = 'marble';
    objectPatch.finish = 'gloss';
    notes.push('Marble surface');
  } else if (/\b(carbon|carbon fiber|kevlar)\b/.test(q)) {
    objectPatch.surfaceTexture = 'carbon';
    objectPatch.finish = 'metal';
    objectPatch.color = '#1E293B';
    notes.push('Carbon fiber weave');
  } else if (/\b(wood|oak|walnut|timber)\b/.test(q)) {
    objectPatch.surfaceTexture = 'wood';
    objectPatch.finish = 'matte';
    objectPatch.color = '#C68B59';
    notes.push('Wood grain');
  } else if (/\b(brushed|titanium|aluminum|aluminium|steel)\b/.test(q)) {
    objectPatch.surfaceTexture = 'brushed';
    objectPatch.finish = 'metal';
    notes.push('Brushed metal');
  } else if (/\b(frosted|frost|ice)\b/.test(q)) {
    objectPatch.surfaceTexture = 'frosted';
    objectPatch.finish = 'frosted';
    notes.push('Frosted glass');
  }

  if (/\b(gold|golden)\b/.test(q)) {
    objectPatch.color = '#F59E0B';
    objectPatch.finish = 'gold';
    notes.push('Polished gold');
  } else if (/\b(chrome|silver|mirror metal)\b/.test(q)) {
    objectPatch.color = '#E2E8F0';
    objectPatch.finish = 'chrome';
    notes.push('Chrome finish');
  } else if (/\b(copper|bronze|rose gold)\b/.test(q)) {
    objectPatch.color = '#D97757';
    objectPatch.finish = 'copper';
    notes.push('Copper finish');
  } else if (/\b(glass|crystal|transparent)\b/.test(q)) {
    objectPatch.finish = 'glass';
    notes.push('Optical glass');
  } else if (/\b(hologram|iridescent|holo)\b/.test(q)) {
    objectPatch.finish = 'hologram';
    notes.push('Holographic finish');
  } else if (/\b(ceramic|clay|matte)\b/.test(q)) {
    objectPatch.finish = 'ceramic';
    notes.push('Ceramic matte finish');
  } else if (/\b(neon material|glowing object|emissive)\b/.test(q)) {
    objectPatch.finish = 'neon';
    envPatch.bloomEnabled = true;
    notes.push('Neon emissive finish');
  }

  if (/\b(spin|rotate|turntable)\b/.test(q) && /\b(object|all|model|it|logo)\b/.test(q)) {
    objectPatch.motion = 'spin';
    notes.push('Spin motion');
  } else if (/\b(float|hover|levitate)\b/.test(q)) {
    objectPatch.motion = 'float';
    notes.push('Floating motion');
  } else if (/\b(stop motion|freeze|no animation)\b/.test(q)) {
    objectPatch.motion = 'none';
    notes.push('Motion stopped');
  }

  if (/\b(add|place|create)\b/.test(q)) {
    if (/\b(sphere|orb|ball)\b/.test(q)) {
      addObjects.push({
        kind: 'shape',
        shape: 'sphere',
        name: 'Studio Orb',
        color: objectPatch.color ?? '#38BDF8',
        finish: objectPatch.finish ?? 'chrome',
        position: [1.8, 1.0, 0],
      });
      notes.push('Added 3D Sphere');
    } else if (/\b(torus|ring|donut)\b/.test(q)) {
      addObjects.push({
        kind: 'shape',
        shape: 'torus',
        name: 'Accent Ring',
        color: objectPatch.color ?? '#A855F7',
        finish: objectPatch.finish ?? 'neon',
        position: [-1.8, 1.2, 0],
      });
      notes.push('Added 3D Torus');
    } else if (/\b(cube|box)\b/.test(q)) {
      addObjects.push({
        kind: 'shape',
        shape: 'box',
        name: 'Studio Block',
        color: objectPatch.color ?? '#2563EB',
        finish: objectPatch.finish ?? 'gloss',
        position: [1.8, 0.9, 0],
      });
      notes.push('Added 3D Cube');
    }
  }

  if (notes.length === 0) {
    envPatch.lighting = 'dramatic';
    envPatch.stageStyle = 'mirror';
    envPatch.showFloor = true;
    envPatch.bloomEnabled = true;
    envPatch.bloomStrength = 0.45;
    notes.push('Cinematic studio polish (dramatic key light, mirror stage & subtle bloom)');
  }

  const applyAll = /\b(all|everything|entire scene|whole scene)\b/.test(q) || selectedIds.length === 0;

  return {
    summary: notes.join(' · '),
    envPatch: Object.keys(envPatch).length > 0 ? envPatch : undefined,
    applyTo: Object.keys(objectPatch).length > 0 ? (applyAll ? 'all' : 'selected') : 'none',
    objectPatch: Object.keys(objectPatch).length > 0 ? objectPatch : undefined,
    addObjects: addObjects.length > 0 ? addObjects : undefined,
    cameraPreset,
  };
}

export function applyDirectorPlanToScene(
  plan: DirectorPlan,
  doc: Scene3DDocument,
  selectedIds: string[]
): Scene3DDocument {
  const nextEnv: SceneEnvConfig = plan.envPatch ? { ...doc.env, ...plan.envPatch } : doc.env;
  const targetSet =
    plan.applyTo === 'all'
      ? new Set(doc.objects.map((o) => o.id))
      : plan.applyTo === 'selected'
        ? new Set(selectedIds.length > 0 ? selectedIds : doc.objects.map((o) => o.id))
        : new Set<string>();

  const nextObjects: SceneObject3D[] = doc.objects.map((obj) => {
    if (!plan.objectPatch || !targetSet.has(obj.id)) return obj;
    const p = plan.objectPatch;
    const fp = p.finish ? FINISH_PRESETS[p.finish] : undefined;
    return {
      ...obj,
      ...(p.color !== undefined ? { color: p.color } : {}),
      ...(p.finish !== undefined ? { finish: p.finish } : {}),
      ...(fp
        ? {
            metalness: fp.metalness,
            roughness: fp.roughness,
            clearcoat: fp.clearcoat,
            iridescence: fp.iridescence,
            emissiveIntensity: fp.emissiveIntensity,
            brushed: Boolean(fp.brushed),
          }
        : {}),
      ...(p.surfaceTexture !== undefined ? { surfaceTexture: p.surfaceTexture } : {}),
      ...(p.metalness !== undefined ? { metalness: p.metalness } : {}),
      ...(p.roughness !== undefined ? { roughness: p.roughness } : {}),
      ...(p.motion !== undefined ? { motion: p.motion } : {}),
      ...(p.lightOn !== undefined ? { lightOn: p.lightOn } : {}),
      ...(p.lightIntensity !== undefined ? { lightIntensity: p.lightIntensity } : {}),
      ...(obj.kind === 'model' &&
      (p.finish !== undefined || p.surfaceTexture !== undefined || p.color !== undefined)
        ? { modelOverrideMaterial: true }
        : {}),
    };
  });

  if (plan.addObjects && plan.addObjects.length > 0) {
    for (const item of plan.addObjects) {
      if (item.kind === 'text') {
        const txt = createTextObject(item.text ?? 'LUMINA', 0.85);
        if (item.name) txt.name = item.name;
        if (item.color) txt.color = item.color;
        if (item.finish) {
          const fp = FINISH_PRESETS[item.finish];
          txt.finish = item.finish;
          txt.metalness = fp.metalness;
          txt.roughness = fp.roughness;
          txt.clearcoat = fp.clearcoat;
          txt.emissiveIntensity = fp.emissiveIntensity;
        }
        if (item.surfaceTexture) txt.surfaceTexture = item.surfaceTexture;
        if (item.position) txt.position = item.position;
        nextObjects.push(txt);
      } else {
        const fp = item.finish ? FINISH_PRESETS[item.finish] : undefined;
        const obj = createObject3D({
          kind: 'shape',
          shape: item.shape ?? 'sphere',
          name: item.name ?? 'AI Accent',
          color: item.color ?? '#38BDF8',
          finish: item.finish ?? 'gloss',
          ...(fp
            ? {
                metalness: fp.metalness,
                roughness: fp.roughness,
                clearcoat: fp.clearcoat,
                emissiveIntensity: fp.emissiveIntensity,
              }
            : {}),
          surfaceTexture: item.surfaceTexture ?? 'none',
          position: item.position ?? [1.6, 1.0, 0],
        });
        nextObjects.push(obj);
      }
    }
  }

  return {
    ...doc,
    env: nextEnv,
    objects: nextObjects,
  };
}

/**
 * Concise Markdown summary of a 3D Studio scene used for AI Director context,
 * "Send to Chat", and `@` mentions of `.lumina3d.json` vault scenes.
 */
export function summarizeScene3DForChat(doc: Scene3DDocument): string {
  const lines: string[] = [
    `### 3D Studio Scene: ${doc.name}`,
    `- **Environment**: Lighting \`${doc.env.lighting}\`, Backdrop \`${doc.env.backdrop}\`, Stage \`${doc.env.stageStyle ?? 'shadow'}\`, Lens \`${doc.env.cameraMode ?? 'perspective'}\`, HDR Bloom \`${doc.env.bloomEnabled ? `ON (${(doc.env.bloomStrength ?? 0.45).toFixed(2)})` : 'OFF'}\``,
    `- **Objects (${doc.objects.length})**:`,
  ];

  for (const obj of doc.objects.slice(0, 20)) {
    const kindDetail =
      obj.kind === 'text'
        ? `3D Text "${obj.text ?? ''}"`
        : obj.kind === 'photo'
          ? '3D Photo Card'
          : obj.kind === 'model'
            ? `Imported .GLB Model (${obj.modelOverrideMaterial ? 'Studio Finish' : 'Original PBR'})`
            : obj.kind === 'svg' || obj.kind === 'emblem'
              ? '3D Vector Emblem'
              : `Shape (${obj.shape ?? 'box'})`;
    const texNote =
      obj.surfaceTexture && obj.surfaceTexture !== 'none'
        ? `, texture: ${obj.surfaceTexture}`
        : '';
    const animNote = obj.motion && obj.motion !== 'none' ? `, motion: ${obj.motion}` : '';
    lines.push(
      `  - **${obj.name}** — ${kindDetail}, finish: \`${obj.finish}\`${texNote}, color \`${obj.color}\`${animNote}`
    );
  }
  if (doc.objects.length > 20) {
    lines.push(`  - *…and ${doc.objects.length - 20} more objects*`);
  }
  if ((doc.cameraBookmarks?.length ?? 0) > 0) {
    lines.push(
      `- **Camera Bookmarks (${doc.cameraBookmarks!.length})**: ${doc.cameraBookmarks!
        .map((b) => b.name)
        .join(', ')}`
    );
  }
  return lines.join('\n');
}

export function summarizeVault3DJson(name: string, rawJson: string): string {
  try {
    const parsed = JSON.parse(rawJson);
    const clean = sanitizeSceneDocument(parsed, name.replace(/\.lumina3d\.json$/i, ''));
    return summarizeScene3DForChat(clean);
  } catch {
    return `### 3D Studio Scene: ${name}\n*(Saved Lumina 3D Studio scene file)*`;
  }
}
