import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { STUDIO3D_EMBLEMS, STUDIO3D_FONTS } from '../emblems3d';
import type { ObjectClonerConfig, ObjectKeyframe, SceneObject3D } from '../sceneTypes';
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
import { DEG2RAD, type NodeRecord } from './engineTypes';

export interface ClonerInstanceTransform {
  position: [number, number, number];
  rotationDeg: [number, number, number];
  scale: number;
}

export function computeClonerTransforms(cloner?: ObjectClonerConfig): ClonerInstanceTransform[] {
  if (!cloner || cloner.mode === 'none') return [];
  const count = Math.max(2, Math.min(24, Math.round(cloner.count || 4)));
  const spacing = Math.max(0.2, Math.min(6, cloner.spacing || 1.5));
  const twistDeg = Math.max(-90, Math.min(90, cloner.twistDeg ?? 0));
  const scaleStep = Math.max(-0.15, Math.min(0.25, cloner.scaleStep ?? 0));
  const out: ClonerInstanceTransform[] = [];

  if (cloner.mode === 'linear') {
    for (let i = 0; i < count; i++) {
      const s = Math.max(0.15, 1 + i * scaleStep);
      out.push({
        position: [Number((i * spacing).toFixed(3)), 0, 0],
        rotationDeg: [0, Number((i * twistDeg).toFixed(2)), 0],
        scale: Number(s.toFixed(3)),
      });
    }
    return out;
  }

  if (cloner.mode === 'radial') {
    const radius = Math.max(0.5, Math.min(8, cloner.radius ?? 2.2));
    for (let i = 0; i < count; i++) {
      const theta = (i / count) * Math.PI * 2;
      const x = Math.cos(theta) * radius;
      const z = Math.sin(theta) * radius;
      const rotY = (-theta * 180) / Math.PI + 90 + i * twistDeg;
      const s = Math.max(0.15, 1 + i * scaleStep);
      out.push({
        position: [Number(x.toFixed(3)), 0, Number(z.toFixed(3))],
        rotationDeg: [0, Number(rotY.toFixed(2)), 0],
        scale: Number(s.toFixed(3)),
      });
    }
    return out;
  }

  // grid (X x Z)
  const cols = Math.max(2, Math.min(8, count));
  const rows = Math.max(1, Math.min(6, Math.round(cloner.countY ?? 2)));
  const cx = ((cols - 1) * spacing) * 0.5;
  const cz = ((rows - 1) * spacing) * 0.5;
  let idx = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const s = Math.max(0.15, 1 + idx * scaleStep * 0.35);
      out.push({
        position: [Number((c * spacing - cx).toFixed(3)), 0, Number((r * spacing - cz).toFixed(3))],
        rotationDeg: [0, Number((idx * twistDeg).toFixed(2)), 0],
        scale: Number(s.toFixed(3)),
      });
      idx++;
    }
  }
  return out;
}

function buildStudioLightHandleMeshes(obj: SceneObject3D): THREE.Object3D[] {
  const handleRoot = new THREE.Group();
  handleRoot.userData.isHelperHandle = true;
  handleRoot.userData.objectId = obj.id;
  const isOn = obj.lightOn !== false;
  const lightColor = new THREE.Color(obj.color);
  const type = obj.studioLightType ?? 'point';

  const coreMat = new THREE.MeshBasicMaterial({
    color: isOn ? lightColor : new THREE.Color(0x64748b),
  });
  const wireMat = new THREE.LineBasicMaterial({
    color: isOn ? lightColor : new THREE.Color(0x94a3b8),
    transparent: true,
    opacity: isOn ? 0.78 : 0.4,
  });

  if (type === 'spot') {
    const housingGeo = new THREE.ConeGeometry(0.24, 0.44, 18, 1, false);
    housingGeo.rotateX(Math.PI / 2);
    const housing = new THREE.Mesh(
      housingGeo,
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.65 })
    );
    housing.userData.objectId = obj.id;
    housing.userData.isHelperHandle = true;
    handleRoot.add(housing);

    const lensGeo = new THREE.CircleGeometry(0.21, 20);
    const lens = new THREE.Mesh(lensGeo, coreMat);
    lens.position.z = -0.225;
    lens.rotation.y = Math.PI;
    lens.userData.objectId = obj.id;
    lens.userData.isHelperHandle = true;
    handleRoot.add(lens);

    const angleRad = THREE.MathUtils.degToRad(Math.max(12, Math.min(80, obj.studioLightAngle ?? 38)));
    const coneLen = 1.65;
    const coneRadius = Math.tan(angleRad) * coneLen;
    const beamGeo = new THREE.ConeGeometry(coneRadius, coneLen, 16, 1, true);
    beamGeo.translate(0, -coneLen * 0.5, 0);
    beamGeo.rotateX(Math.PI / 2);
    const beamLines = new THREE.LineSegments(new THREE.EdgesGeometry(beamGeo, 18), wireMat);
    beamGeo.dispose();
    beamLines.position.z = -0.22;
    beamLines.userData.isHelperHandle = true;
    handleRoot.add(beamLines);
  } else if (type === 'area') {
    const frameGeo = new THREE.BoxGeometry(2.2, 1.4, 0.08);
    const backMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.6 });
    const frame = new THREE.Mesh(frameGeo, [backMat, backMat, backMat, backMat, backMat, coreMat]);
    frame.userData.objectId = obj.id;
    frame.userData.isHelperHandle = true;
    handleRoot.add(frame);

    const borderLines = new THREE.LineSegments(new THREE.EdgesGeometry(frameGeo, 15), wireMat);
    borderLines.userData.isHelperHandle = true;
    handleRoot.add(borderLines);

    const rayGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, -0.05),
      new THREE.Vector3(0, 0, -1.2),
    ]);
    const rayLine = new THREE.Line(rayGeo, wireMat);
    rayLine.userData.isHelperHandle = true;
    handleRoot.add(rayLine);
  } else {
    const bulbGeo = new THREE.SphereGeometry(0.2, 18, 14);
    const bulb = new THREE.Mesh(bulbGeo, coreMat);
    bulb.userData.objectId = obj.id;
    bulb.userData.isHelperHandle = true;
    handleRoot.add(bulb);

    const cageGeo = new THREE.IcosahedronGeometry(0.36, 1);
    const cage = new THREE.LineSegments(new THREE.EdgesGeometry(cageGeo, 10), wireMat);
    cageGeo.dispose();
    cage.userData.isHelperHandle = true;
    handleRoot.add(cage);
  }

  return [handleRoot];
}

export function wrapClonerInstances(
  baseMeshes: THREE.Object3D[],
  obj: SceneObject3D
): THREE.Object3D[] {
  const transforms = computeClonerTransforms(obj.cloner);
  if (transforms.length < 2) return baseMeshes;

  const out: THREE.Object3D[] = [];
  for (let i = 0; i < transforms.length; i++) {
    const tf = transforms[i];
    const slotGroup = new THREE.Group();
    slotGroup.position.set(tf.position[0], tf.position[1], tf.position[2]);
    slotGroup.rotation.set(
      tf.rotationDeg[0] * DEG2RAD,
      tf.rotationDeg[1] * DEG2RAD,
      tf.rotationDeg[2] * DEG2RAD,
      'YXZ'
    );
    slotGroup.scale.setScalar(tf.scale);
    slotGroup.userData.objectId = obj.id;

    for (const item of baseMeshes) {
      const child = i === 0 ? item : item.clone(true);
      child.traverse((n) => {
        n.userData.objectId = obj.id;
      });
      slotGroup.add(child);
    }
    out.push(slotGroup);
  }
  return out;
}

export interface ObjectMeshBuildContext extends PhotoMeshBuildContext {
  materials: EngineMaterialFactory;
}

export function buildObjectMeshes(
  ctx: ObjectMeshBuildContext,
  obj: SceneObject3D,
  showWireframe: boolean,
  photoTexture?: THREE.CanvasTexture
): THREE.Object3D[] {
  if (obj.kind === 'light') {
    return buildStudioLightHandleMeshes(obj);
  }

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
    return wrapClonerInstances(out, obj);
  }

  if (obj.kind === 'emblem' || obj.kind === 'svg') {
    const svgText =
      obj.kind === 'svg' && obj.customSvg
        ? obj.customSvg
        : STUDIO3D_EMBLEMS.find((e) => e.id === obj.emblemId)?.svg ?? STUDIO3D_EMBLEMS[0].svg;
    const traced = svgStringToShapes(svgText, 1.45);
    buildExtrudedLogoMeshes(traced.shapes, 9);
    return wrapClonerInstances(out, obj);
  }

  if (obj.kind === 'photo') {
    return wrapClonerInstances(buildPhotoMeshes(ctx, obj, showWireframe, frontMat, photoTexture), obj);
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
      return wrapClonerInstances(out, obj);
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
  return wrapClonerInstances(out, obj);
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

function evalEasing(u: number, easing?: ObjectKeyframe['easing']): number {
  const t = Math.max(0, Math.min(1, u));
  if (easing === 'linear') return t;
  if (easing === 'spring') {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    return 1 - Math.exp(-6.2 * t) * Math.cos(t * Math.PI * 2.5);
  }
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export function applyNodeKeyframesAtTime(
  nodes: Map<string, NodeRecord>,
  tSec: number,
  activeDragIds: Set<string>
): boolean {
  let appliedAny = false;
  for (const [id, rec] of nodes.entries()) {
    const kfs = rec.keyframes;
    if (!kfs || kfs.length < 2 || activeDragIds.has(id)) continue;
    appliedAny = true;

    let a = kfs[0];
    let b = kfs[kfs.length - 1];
    if (tSec <= a.time) {
      rec.group.position.set(a.position[0], a.position[1], a.position[2]);
      rec.group.rotation.set(a.rotation[0] * DEG2RAD, a.rotation[1] * DEG2RAD, a.rotation[2] * DEG2RAD, 'YXZ');
      rec.group.scale.set(a.scale[0], a.scale[1], a.scale[2]);
      continue;
    }
    if (tSec >= b.time) {
      rec.group.position.set(b.position[0], b.position[1], b.position[2]);
      rec.group.rotation.set(b.rotation[0] * DEG2RAD, b.rotation[1] * DEG2RAD, b.rotation[2] * DEG2RAD, 'YXZ');
      rec.group.scale.set(b.scale[0], b.scale[1], b.scale[2]);
      continue;
    }

    for (let i = 0; i < kfs.length - 1; i++) {
      if (tSec >= kfs[i].time && tSec <= kfs[i + 1].time) {
        a = kfs[i];
        b = kfs[i + 1];
        break;
      }
    }

    const span = Math.max(0.0001, b.time - a.time);
    const e = evalEasing((tSec - a.time) / span, b.easing ?? a.easing);
    rec.group.position.set(
      a.position[0] + (b.position[0] - a.position[0]) * e,
      a.position[1] + (b.position[1] - a.position[1]) * e,
      a.position[2] + (b.position[2] - a.position[2]) * e
    );
    rec.group.rotation.set(
      (a.rotation[0] + (b.rotation[0] - a.rotation[0]) * e) * DEG2RAD,
      (a.rotation[1] + (b.rotation[1] - a.rotation[1]) * e) * DEG2RAD,
      (a.rotation[2] + (b.rotation[2] - a.rotation[2]) * e) * DEG2RAD,
      'YXZ'
    );
    rec.group.scale.set(
      Math.max(0.05, a.scale[0] + (b.scale[0] - a.scale[0]) * e),
      Math.max(0.05, a.scale[1] + (b.scale[1] - a.scale[1]) * e),
      Math.max(0.05, a.scale[2] + (b.scale[2] - a.scale[2]) * e)
    );
  }
  return appliedAny;
}

export function applyNodeMotionsAtTime(
  nodes: Map<string, NodeRecord>,
  tSec: number,
  activeDragIds: Set<string>
): void {
  for (const [id, rec] of nodes.entries()) {
    if (rec.motion === 'none' || activeDragIds.has(id)) continue;
    if (rec.keyframes && rec.keyframes.length >= 2) continue;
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
