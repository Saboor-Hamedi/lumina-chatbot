import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { STUDIO3D_EMBLEMS, STUDIO3D_FONTS } from '../emblems3d';
import type { SceneObject3D } from '../sceneTypes';
import {
  buildBackingPlateGeometryShapes,
  svgStringToShapes,
  textLinesToShapes,
} from '../utils/contourShapes';
import type { EngineMaterialFactory } from './engineMaterials';
import { buildPhotoMeshes, type PhotoMeshBuildContext } from './enginePhotoMesh';
import {
  applySculptDeform,
  buildArchShape,
  buildOrganicBlobGeometry,
  buildStarShape,
  plateShapeMap,
  resolveExtrudeBevel,
} from './engineShapes';
import { normalizeGeometryUvsToBounds } from './engineTextures';
import type { NodeRecord } from './engineTypes';

export interface ObjectMeshBuildContext extends PhotoMeshBuildContext {
  materials: EngineMaterialFactory;
}

export function buildObjectMeshes(
  ctx: ObjectMeshBuildContext,
  obj: SceneObject3D,
  showWireframe: boolean,
  photoTexture?: THREE.CanvasTexture
): THREE.Object3D[] {
  const depth = obj.depth ?? 0.36;
  const bevel = resolveExtrudeBevel(obj);
  const frontMat = ctx.materials.buildMaterial(obj);
  const hasSideOverride = Boolean(obj.sideColor || obj.sideFinish);
  const out: THREE.Object3D[] = [];

  const addMesh = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material | THREE.Material[],
    zOffset = 0
  ) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.z = zOffset;
    m.castShadow = !ctx.isSoftwareGl;
    m.receiveShadow = !ctx.isSoftwareGl;
    m.userData.objectId = obj.id;
    out.push(m);
    if (showWireframe) {
      const wireGeo = new THREE.EdgesGeometry(geo, 22);
      const wireMat = new THREE.LineBasicMaterial({
        color: 0x3b82f6,
        transparent: true,
        opacity: 0.65,
      });
      const lines = new THREE.LineSegments(wireGeo, wireMat);
      lines.position.z = zOffset;
      out.push(lines);
    }
  };

  const buildExtrudedLogoMeshes = (shapes: THREE.Shape[], curveSegments: number) => {
    const geo =
      shapes.length > 0
        ? new THREE.ExtrudeGeometry(shapes, {
            depth,
            bevelEnabled: bevel.bevelEnabled,
            bevelThickness: bevel.bevelThickness,
            bevelSize: bevel.bevelSize,
            bevelSegments: bevel.bevelSegments,
            bevelOffset: bevel.bevelOffset,
            curveSegments,
          })
        : new RoundedBoxGeometry(1.4, 0.8, depth, 4, 0.08);
    geo.center();
    applySculptDeform(geo, obj.curveArc ?? 0, obj.verticalArch ?? 0, obj.textWave ?? 0);
    normalizeGeometryUvsToBounds(geo);
    const meshMat = hasSideOverride ? [frontMat, ctx.materials.buildSideMaterial(obj)] : frontMat;
    addMesh(geo, meshMat);

    if (obj.bevelProfile === 'stepped' && shapes.length > 0) {
      const stepGeo = new THREE.ExtrudeGeometry(shapes, {
        depth: Math.max(0.03, depth * 0.22),
        bevelEnabled: true,
        bevelThickness: Math.max(0.008, bevel.bevelThickness * 0.35),
        bevelSize: Math.max(0.004, bevel.bevelSize * 0.25),
        bevelSegments: 2,
        curveSegments,
      });
      stepGeo.center();
      applySculptDeform(stepGeo, obj.curveArc ?? 0, obj.verticalArch ?? 0, obj.textWave ?? 0);
      normalizeGeometryUvsToBounds(stepGeo);
      addMesh(stepGeo, frontMat, depth * 0.44 + bevel.bevelThickness * 0.55);
    }
  };

  if (obj.kind === 'text') {
    const font = STUDIO3D_FONTS.find((f) => f.id === obj.fontId) ?? STUDIO3D_FONTS[0];
    const fontSpec = obj.customFontFamily
      ? { id: `custom:${obj.customFontFamily}`, canvasFont: `700 180px "${obj.customFontFamily}", sans-serif` }
      : { id: font.id, canvasFont: font.canvasFont };
    const rawText = (obj.text ?? '').replace(/\r/g, '');
    const processed = obj.uppercase ? rawText.toUpperCase() : rawText;
    const lines = processed
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 0);
    const effectiveLines = lines.length > 0 ? lines.slice(0, 3) : ['3D'];
    const traced = textLinesToShapes(
      effectiveLines,
      fontSpec,
      obj.letterSpacing ?? 0.04,
      1.02,
      Boolean(obj.textOutline)
    );
    buildExtrudedLogoMeshes(traced.shapes, 7);
    return out;
  }

  if (obj.kind === 'emblem' || obj.kind === 'svg') {
    const svgText =
      obj.kind === 'svg' && obj.customSvg
        ? obj.customSvg
        : STUDIO3D_EMBLEMS.find((e) => e.id === obj.emblemId)?.svg ?? STUDIO3D_EMBLEMS[0].svg;
    const traced = svgStringToShapes(svgText, 1.45);
    buildExtrudedLogoMeshes(traced.shapes, 9);
    return out;
  }

  if (obj.kind === 'photo') {
    return buildPhotoMeshes(ctx, obj, showWireframe, frontMat, photoTexture);
  }

  const s = obj.shape ?? 'box';

  if (s.startsWith('plate-')) {
    const built = buildBackingPlateGeometryShapes(plateShapeMap(s), 1.0, 1.0, {
      rimWidth: obj.rimWidth,
      cornerRadius: obj.cornerRadius,
    });
    if (built) {
      const plateDepth = Math.max(0.1, depth);
      const bodyGeo = new THREE.ExtrudeGeometry(built.body, {
        depth: plateDepth,
        bevelEnabled: bevel.bevelEnabled,
        bevelThickness: bevel.bevelThickness,
        bevelSize: bevel.bevelSize,
        bevelSegments: bevel.bevelSegments,
        curveSegments: 24,
      });
      bodyGeo.center();
      bodyGeo.scale(0.52, 0.52, 1);
      normalizeGeometryUvsToBounds(bodyGeo);
      addMesh(bodyGeo, frontMat);

      if (built.rimRing) {
        const rimRaise = obj.rimRaise ?? 0.07;
        const rimGeo = new THREE.ExtrudeGeometry(built.rimRing, {
          depth: plateDepth + rimRaise,
          bevelEnabled: bevel.bevelEnabled,
          bevelThickness: Math.max(0.01, bevel.bevelThickness * 0.72),
          bevelSize: Math.max(0.008, bevel.bevelSize * 0.72),
          bevelSegments: Math.max(1, bevel.bevelSegments),
          curveSegments: 24,
        });
        rimGeo.center();
        rimGeo.scale(0.52, 0.52, 1);
        normalizeGeometryUvsToBounds(rimGeo);
        const rimMat = obj.sideFinish
          ? ctx.materials.buildSideMaterial(obj, '#E5B84B')
          : ctx.materials.buildMaterial(
              {
                ...obj,
                gradientColor: undefined,
                metalness: Math.max(0.82, obj.metalness),
                roughness: Math.min(0.24, obj.roughness),
              },
              obj.sideColor || '#E5B84B'
            );
        addMesh(rimGeo, rimMat, rimRaise * 0.28);
      }
      return out;
    }
  }

  const segs = Math.max(3, Math.round(obj.radialSegments ?? (s === 'prism' ? 6 : 36)));
  const tube = Math.max(0.05, Math.min(0.45, obj.tubeThickness ?? 0.22));
  let geo: THREE.BufferGeometry;
  let useDualMat = false;

  switch (s) {
    case 'sphere':
      geo = new THREE.SphereGeometry(0.75, Math.max(8, segs), Math.max(6, Math.round(segs * 0.75)));
      break;
    case 'blob':
      geo = buildOrganicBlobGeometry(
        obj.blobMorph ?? 0.28,
        obj.blobSeed ?? 12,
        ctx.isSoftwareGl ? 3 : 5
      );
      normalizeGeometryUvsToBounds(geo);
      break;
    case 'cylinder':
      geo = new THREE.CylinderGeometry(0.68, 0.68, Math.max(0.3, depth * 3.4), segs);
      break;
    case 'cone':
      geo = new THREE.ConeGeometry(0.75, Math.max(0.4, depth * 3.6), segs);
      break;
    case 'torus':
      geo = new THREE.TorusGeometry(0.82, tube, Math.max(10, Math.round(segs * 0.65)), Math.max(16, segs));
      break;
    case 'torusKnot':
      geo = new THREE.TorusKnotGeometry(0.62, tube, 96, Math.max(10, Math.round(segs * 0.55)));
      break;
    case 'octahedron':
      geo = new THREE.OctahedronGeometry(
        0.85,
        Math.max(0, Math.min(3, Math.round((obj.radialSegments ?? 0) / 12)))
      );
      break;
    case 'prism':
      geo = new THREE.CylinderGeometry(0.76, 0.76, Math.max(0.3, depth * 3.2), Math.max(3, Math.min(16, segs)));
      break;
    case 'capsule':
      geo = new THREE.CapsuleGeometry(Math.max(0.22, tube * 2.1), 0.72, 10, Math.max(12, segs));
      break;
    case 'star3d': {
      const pts = Math.max(4, Math.min(12, Math.round(obj.starPoints ?? 5)));
      const innerR = Math.max(0.18, Math.min(0.68, obj.innerRadius ?? 0.36));
      geo = new THREE.ExtrudeGeometry(buildStarShape(0.82, innerR, pts), {
        depth: Math.max(0.12, depth),
        bevelEnabled: bevel.bevelEnabled,
        bevelThickness: bevel.bevelThickness,
        bevelSize: bevel.bevelSize,
        bevelSegments: bevel.bevelSegments,
      });
      geo.center();
      normalizeGeometryUvsToBounds(geo);
      useDualMat = hasSideOverride;
      break;
    }
    case 'arch': {
      geo = new THREE.ExtrudeGeometry(buildArchShape(obj.innerRadius ?? 0.61), {
        depth: Math.max(0.12, depth),
        bevelEnabled: bevel.bevelEnabled,
        bevelThickness: bevel.bevelThickness,
        bevelSize: bevel.bevelSize,
        bevelSegments: bevel.bevelSegments,
        curveSegments: 24,
      });
      geo.center();
      normalizeGeometryUvsToBounds(geo);
      useDualMat = hasSideOverride;
      break;
    }
    case 'pedestal': {
      geo = new THREE.CylinderGeometry(1.38, 1.5, Math.max(0.14, depth), Math.max(6, segs));
      break;
    }
    case 'box':
    default: {
      const cr = obj.cornerRadius !== undefined ? Math.max(0, Math.min(0.5, obj.cornerRadius)) : 0.14;
      const boxSegs = obj.bevelProfile === 'sharp' || cr <= 0.008 ? 1 : Math.max(1, obj.bevelSegments ?? 4);
      geo =
        cr <= 0.008 || obj.bevelProfile === 'sharp'
          ? new THREE.BoxGeometry(1.18, 1.18, 1.18)
          : new RoundedBoxGeometry(1.18, 1.18, 1.18, boxSegs, cr);
      break;
    }
  }
  const finalMat = useDualMat ? [frontMat, ctx.materials.buildSideMaterial(obj)] : frontMat;
  addMesh(geo, finalMat);
  return out;
}

export function syncNodeLightAura(
  rec: NodeRecord,
  obj: SceneObject3D,
  lightGlowTex: THREE.CanvasTexture
): void {
  const enabled = Boolean(obj.lightOn) && obj.visible;
  if (!enabled) {
    if (rec.glowSprite) {
      rec.group.remove(rec.glowSprite);
      rec.glowSprite.material.dispose();
      rec.glowSprite = undefined;
    }
    return;
  }

  const intensity = Math.max(0.4, Math.min(8, obj.lightIntensity ?? 3.2));
  if (!rec.glowSprite) {
    const spriteMat = new THREE.SpriteMaterial({
      map: lightGlowTex,
      color: new THREE.Color(obj.color),
      transparent: true,
      opacity: Math.min(0.72, 0.22 + intensity * 0.08),
      depthWrite: false,
      blending: THREE.NormalBlending,
    });
    const sprite = new THREE.Sprite(spriteMat);
    sprite.position.set(0, 0, -0.06);
    sprite.userData.isLightAura = true;
    rec.glowSprite = sprite;
    rec.group.add(sprite);
  } else {
    rec.glowSprite.material.color.set(obj.color);
    rec.glowSprite.material.opacity = Math.min(0.72, 0.22 + intensity * 0.08);
    if (rec.glowSprite.parent !== rec.group) rec.group.add(rec.glowSprite);
  }
  const auraSpan = 2.25 + intensity * 0.28;
  rec.glowSprite.scale.set(auraSpan, auraSpan, 1);
}

export function applyNodeMotionsAtTime(
  nodes: Map<string, NodeRecord>,
  tSec: number,
  activeDragIds: Set<string>
): void {
  for (const [id, rec] of nodes.entries()) {
    if (rec.motion === 'none' || activeDragIds.has(id)) continue;
    const speed = Math.max(0.25, Math.min(3, rec.motionSpeed || 1));
    const w = tSec * speed * (Math.PI * 0.5);
    rec.group.position.copy(rec.basePos);
    rec.group.rotation.copy(rec.baseRot);
    rec.group.scale.copy(rec.baseScale);

    switch (rec.motion) {
      case 'spin':
        rec.group.rotation.y = rec.baseRot.y + w;
        break;
      case 'float':
        rec.group.position.y = rec.basePos.y + Math.sin(w) * 0.22;
        rec.group.rotation.z = rec.baseRot.z + Math.sin(w * 0.5) * 0.045;
        break;
      case 'pulse': {
        const factor = 1 + Math.sin(w) * 0.09;
        rec.group.scale.multiplyScalar(factor);
        break;
      }
      case 'orbit':
        rec.group.position.x = rec.basePos.x + Math.cos(w) * 0.36;
        rec.group.position.z = rec.basePos.z + Math.sin(w) * 0.36;
        rec.group.rotation.y = rec.baseRot.y + Math.sin(w) * 0.18;
        break;
      case 'bounce': {
        const b = Math.abs(Math.sin(w));
        rec.group.position.y = rec.basePos.y + b * 0.38;
        const squash = b < 0.15 ? 1 - (0.15 - b) * 0.65 : 1;
        rec.group.scale.set(
          rec.baseScale.x / Math.sqrt(squash),
          rec.baseScale.y * squash,
          rec.baseScale.z / Math.sqrt(squash)
        );
        break;
      }
      case 'sway':
        rec.group.rotation.y = rec.baseRot.y + Math.sin(w) * 0.36;
        rec.group.rotation.x = rec.baseRot.x + Math.cos(w) * 0.06;
        break;
    }
  }
}
