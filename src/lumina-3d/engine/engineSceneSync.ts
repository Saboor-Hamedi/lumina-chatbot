import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {
  DEFAULT_PHOTO_ADJUSTMENTS,
  loadPhotoImage,
  renderGradedPhotoCanvas,
} from '../photoProcessor';
import type { PhotoAdjustments, SceneEnvConfig, SceneObject3D } from '../sceneTypes';
import type { EngineMaterialFactory } from './engineMaterials';
import { buildObjectMeshes, syncNodeLightAura } from './engineMeshBuilder';
import { buildImportedModelInstance, buildModelLoadingPlaceholder } from './engineModelLoader';
import { disposeObjectTree } from './engineTextures';
import { DEG2RAD, type NodeRecord } from './engineTypes';

export interface SceneSyncHost {
  renderer: THREE.WebGLRenderer;
  sceneRoot: THREE.Group;
  nodes: Map<string, NodeRecord>;
  materials: EngineMaterialFactory;
  lightGlowTex: THREE.CanvasTexture;
  laptopKeyboardTex: THREE.CanvasTexture;
  isSoftwareGl: boolean;
  isDisposed: () => boolean;
  getSelectedIds: () => string[];
  isActivelyDragging: () => boolean;
  detachSelectionGizmo: () => void;
  onSceneGeometryChanged?: () => void;
  requestRender: () => void;
}

export function ensureNodePhotoTexture(
  host: SceneSyncHost,
  rec: NodeRecord,
  obj: SceneObject3D
): THREE.CanvasTexture {
  if (!rec.photoCanvas) {
    rec.photoCanvas = document.createElement('canvas');
    rec.photoCanvas.width = 512;
    rec.photoCanvas.height = 512;
    const ctx = rec.photoCanvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#1E293B';
      ctx.fillRect(0, 0, 512, 512);
    }
  }
  if (!rec.photoTexture) {
    const tex = new THREE.CanvasTexture(rec.photoCanvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(16, host.renderer.capabilities.getMaxAnisotropy());
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    rec.photoTexture = tex;
  }

  const src = obj.photoSrc ?? '';
  const adj = obj.photoAdjust ?? DEFAULT_PHOTO_ADJUSTMENTS;
  const adjKey = JSON.stringify(adj);
  rec.photoAdjust = adj;

  if (src && (rec.photoSrc !== src || !rec.photoImg)) {
    rec.photoSrc = src;
    rec.photoAdjKey = adjKey;
    void loadPhotoImage(src)
      .then((img) => {
        if (host.isDisposed() || rec.photoSrc !== src) return;
        rec.photoImg = img;
        if (rec.photoCanvas && rec.photoTexture) {
          renderGradedPhotoCanvas(img, rec.photoAdjust, rec.photoCanvas, 1280);
          rec.photoTexture.needsUpdate = true;
          host.requestRender();
        }
      })
      .catch(() => {});
  } else if (rec.photoImg && rec.photoAdjKey !== adjKey) {
    rec.photoAdjKey = adjKey;
    renderGradedPhotoCanvas(rec.photoImg, adj, rec.photoCanvas, 1280);
    rec.photoTexture.needsUpdate = true;
  }
  return rec.photoTexture;
}

export function applyPhotoCompareOriginal(
  nodes: Map<string, NodeRecord>,
  prevId: string | null,
  nextId: string | null
): void {
  const touched = new Set<string>();
  if (prevId) touched.add(prevId);
  if (nextId) touched.add(nextId);
  for (const nodeId of touched) {
    const rec = nodes.get(nodeId);
    if (rec?.photoImg && rec.photoCanvas && rec.photoTexture) {
      const useRaw = nodeId === nextId;
      const rawAdj: PhotoAdjustments = {
        ...DEFAULT_PHOTO_ADJUSTMENTS,
        flipX: Boolean(rec.photoAdjust?.flipX),
        flipY: Boolean(rec.photoAdjust?.flipY),
        rotate90: rec.photoAdjust?.rotate90 ?? 0,
        cropAspect: rec.photoAdjust?.cropAspect ?? 'original',
      };
      renderGradedPhotoCanvas(
        rec.photoImg,
        useRaw ? rawAdj : rec.photoAdjust,
        rec.photoCanvas,
        1280
      );
      rec.photoTexture.needsUpdate = true;
    }
  }
}

export function syncSceneNodes(
  host: SceneSyncHost,
  objects: SceneObject3D[],
  env: SceneEnvConfig
): void {
  const selectedIds = host.getSelectedIds();
  const aliveIds = new Set(objects.map((o) => o.id));

  for (const [id, rec] of host.nodes.entries()) {
    if (!aliveIds.has(id)) {
      if (selectedIds.includes(id)) host.detachSelectionGizmo();
      host.sceneRoot.remove(rec.group);
      disposeObjectTree(rec.group);
      rec.photoTexture?.dispose();
      host.nodes.delete(id);
    }
  }

  const meshCtx = {
    isSoftwareGl: host.isSoftwareGl,
    laptopKeyboardTex: host.laptopKeyboardTex,
    materials: host.materials,
  };
  const activelyDragging = host.isActivelyDragging();

  for (const obj of objects) {
    const photoRot = (((obj.photoAdjust?.rotate90 ?? 0) % 360) + 360) % 360;
    const geoKey = JSON.stringify({
      kind: obj.kind,
      text: obj.text,
      uppercase: obj.uppercase,
      fontId: obj.fontId,
      customFontFamily: obj.customFontFamily ?? '',
      letterSpacing: obj.letterSpacing,
      curveArc: obj.curveArc,
      verticalArch: obj.verticalArch,
      textWave: obj.textWave ?? 0,
      textOutline: Boolean(obj.textOutline),
      emblemId: obj.emblemId,
      customSvgLen: obj.customSvg?.length ?? 0,
      shape: obj.shape,
      depth: obj.depth,
      bevelProfile: obj.bevelProfile,
      bevelThickness: obj.bevelThickness,
      bevelSize: obj.bevelSize,
      bevelSegments: obj.bevelSegments,
      cornerRadius: obj.cornerRadius,
      rimWidth: obj.rimWidth,
      rimRaise: obj.rimRaise,
      tubeThickness: obj.tubeThickness,
      radialSegments: obj.radialSegments,
      starPoints: obj.starPoints,
      innerRadius: obj.innerRadius,
      blobMorph: obj.blobMorph,
      blobSeed: obj.blobSeed,
      photoAspect: obj.photoAspect,
      photoFrame: obj.photoFrame,
      photoBorder: obj.photoBorder,
      photoRotSwapped: photoRot === 90 || photoRot === 270,
      photoCropAspect: obj.photoAdjust?.cropAspect ?? 'original',
      modelSrcLen: obj.modelSrc?.length ?? 0,
      modelSrcHead: obj.modelSrc ? obj.modelSrc.slice(0, 64) : '',
      modelOverrideMaterial: Boolean(obj.modelOverrideMaterial),
      studioLightType: obj.studioLightType ?? '',
      studioLightAngle: obj.studioLightAngle ?? 38,
      cloner: obj.cloner ?? null,
      wire: env.showWireframe,
    });
    const matKey = JSON.stringify({
      color: obj.color,
      gradientColor: obj.gradientColor ?? '',
      gradientAngle: obj.gradientAngle ?? 45,
      sideColor: obj.sideColor,
      sideFinish: obj.sideFinish,
      finish: obj.finish,
      metalness: obj.metalness,
      roughness: obj.roughness,
      clearcoat: obj.clearcoat,
      iridescence: obj.iridescence,
      opacity: obj.opacity ?? 1,
      emissiveIntensity: obj.emissiveIntensity,
      brushed: obj.brushed,
      surfaceTexture: obj.surfaceTexture ?? 'none',
      customTexHead: obj.customTextureSrc ? obj.customTextureSrc.slice(0, 64) : '',
      lightOn: Boolean(obj.lightOn),
      lightIntensity: obj.lightIntensity,
      photoGloss: obj.photoGloss,
      modelOverrideMaterial: Boolean(obj.modelOverrideMaterial),
    });
    const isGlassLike = obj.finish === 'glass' || obj.finish === 'frosted';
    const matTopoKey = JSON.stringify({
      isGlass: isGlassLike,
      isFrosted: obj.finish === 'frosted',
      hasGrad: Boolean(obj.gradientColor),
      useBrushed: Boolean(obj.brushed && obj.metalness >= 0.45 && !isGlassLike),
      surfaceTexture: obj.surfaceTexture ?? 'none',
      hasSide: Boolean(obj.sideColor || obj.sideFinish),
      sideFinish: obj.sideFinish ?? '',
    });

    let rec = host.nodes.get(obj.id);
    if (!rec) {
      const group = new THREE.Group();
      group.rotation.order = 'YXZ';
      group.userData.objectId = obj.id;
      host.sceneRoot.add(group);
      rec = {
        group,
        geoKey: '',
        matKey: '',
        matTopoKey: '',
        basePos: new THREE.Vector3(),
        baseRot: new THREE.Euler(0, 0, 0, 'YXZ'),
        baseScale: new THREE.Vector3(1, 1, 1),
        motion: 'none',
        motionSpeed: 1,
      };
      host.nodes.set(obj.id, rec);
    }

    rec.group.userData.locked = obj.locked;
    rec.group.userData.groupId = obj.groupId ?? null;
    rec.group.userData.isHelperHandle = obj.kind === 'light';
    rec.group.visible = obj.visible;
    rec.motion = obj.motion ?? 'none';
    rec.motionSpeed = obj.motionSpeed ?? 1;
    rec.keyframes = obj.keyframes && obj.keyframes.length > 0 ? obj.keyframes : undefined;

    const activePhotoTex =
      obj.kind === 'photo' ? ensureNodePhotoTexture(host, rec, obj) : undefined;

    if (obj.kind === 'model') {
      const needsModelReload = rec.geoKey !== geoKey;
      const needsMaterialPatch = !needsModelReload && rec.matKey !== matKey && Boolean(obj.modelOverrideMaterial);
      if (needsModelReload) {
        if (rec.pointLight) rec.group.remove(rec.pointLight);
        if (rec.glowSprite) {
          rec.group.remove(rec.glowSprite);
          rec.glowSprite.material.dispose();
          rec.glowSprite = undefined;
        }
        disposeObjectTree(rec.group);
        rec.group.clear();
        rec.geoKey = geoKey;
        rec.matKey = matKey;
        rec.matTopoKey = matTopoKey;
        rec.modelSrc = obj.modelSrc;
        rec.modelOverrideMaterial = Boolean(obj.modelOverrideMaterial);
        const seq = (rec.modelLoadSeq ?? 0) + 1;
        rec.modelLoadSeq = seq;

        if (obj.modelSrc) {
          rec.group.add(buildModelLoadingPlaceholder(obj.id));
          const overrideMat = obj.modelOverrideMaterial ? host.materials.buildMaterial(obj) : null;
          void buildImportedModelInstance({
            src: obj.modelSrc,
            objectId: obj.id,
            isSoftwareGl: host.isSoftwareGl,
            showWireframe: env.showWireframe,
            overrideMaterial: overrideMat,
          })
            .then((modelGroup) => {
              overrideMat?.dispose();
              if (host.isDisposed() || rec!.modelLoadSeq !== seq) {
                disposeObjectTree(modelGroup);
                return;
              }
              if (rec!.glowSprite) rec!.group.remove(rec!.glowSprite);
              disposeObjectTree(rec!.group);
              rec!.group.clear();
              rec!.group.add(modelGroup);
              if (rec!.glowSprite) rec!.group.add(rec!.glowSprite);
              host.onSceneGeometryChanged?.();
              host.requestRender();
            })
            .catch(() => {
              overrideMat?.dispose();
              if (host.isDisposed() || rec!.modelLoadSeq !== seq) return;
              disposeObjectTree(rec!.group);
              rec!.group.clear();
              const fallback = new THREE.Mesh(
                new RoundedBoxGeometry(1.1, 1.1, 1.1, 3, 0.08),
                host.materials.buildMaterial(obj)
              );
              fallback.position.y = 0.55;
              fallback.userData.objectId = obj.id;
              rec!.group.add(fallback);
              host.requestRender();
            });
        } else {
          const placeholder = new THREE.Mesh(
            new RoundedBoxGeometry(1.1, 1.1, 1.1, 3, 0.08),
            host.materials.buildMaterial(obj)
          );
          placeholder.position.y = 0.55;
          placeholder.userData.objectId = obj.id;
          rec.group.add(placeholder);
        }
      } else if (needsMaterialPatch) {
        rec.group.traverse((child) => {
          if (child instanceof THREE.Mesh && !child.userData.isLightAura) {
            if (child.material instanceof THREE.MeshPhysicalMaterial) {
              host.materials.patchMaterialInPlace(child.material, obj);
            } else {
              if (Array.isArray(child.material)) child.material.forEach((m) => m.dispose());
              else child.material?.dispose();
              child.material = host.materials.buildMaterial(obj);
            }
          }
        });
        rec.matKey = matKey;
        rec.matTopoKey = matTopoKey;
      }
    } else if (rec.geoKey !== geoKey || rec.matKey !== matKey) {
      const isPlate = obj.kind === 'shape' && Boolean(obj.shape?.startsWith('plate-'));
      const isPhoto = obj.kind === 'photo';
      const isLight = obj.kind === 'light';
      const isStepped = obj.bevelProfile === 'stepped';
      const hasCloner = Boolean(obj.cloner && obj.cloner.mode !== 'none');
      const primaryMesh = rec.group.children.find(
        (c): c is THREE.Mesh => c instanceof THREE.Mesh && !c.userData.isLightAura
      );
      const canPatchInPlace =
        rec.geoKey === geoKey &&
        rec.matTopoKey === matTopoKey &&
        !isPlate &&
        !isPhoto &&
        !isLight &&
        !isStepped &&
        !hasCloner &&
        !obj.sideFinish &&
        Boolean(primaryMesh);

      if (canPatchInPlace && primaryMesh) {
        if (Array.isArray(primaryMesh.material) && primaryMesh.material.length >= 2) {
          host.materials.patchMaterialInPlace(
            primaryMesh.material[0] as THREE.MeshPhysicalMaterial,
            obj
          );
          host.materials.patchMaterialInPlace(
            primaryMesh.material[1] as THREE.MeshPhysicalMaterial,
            obj,
            obj.sideColor
          );
        } else if (primaryMesh.material instanceof THREE.MeshPhysicalMaterial) {
          host.materials.patchMaterialInPlace(primaryMesh.material, obj);
        }
        rec.matKey = matKey;
      } else if (
        rec.geoKey === geoKey &&
        !isPlate &&
        !isPhoto &&
        !isLight &&
        !isStepped &&
        !hasCloner &&
        Boolean(primaryMesh)
      ) {
        const mesh = primaryMesh!;
        if (Array.isArray(mesh.material)) mesh.material.forEach((m) => m.dispose());
        else mesh.material?.dispose();
        const frontMat = host.materials.buildMaterial(obj);
        const supportsDual =
          obj.kind === 'text' ||
          obj.kind === 'emblem' ||
          obj.kind === 'svg' ||
          obj.shape === 'star3d' ||
          obj.shape === 'arch';
        const useDual = supportsDual && Boolean(obj.sideColor || obj.sideFinish);
        mesh.material = useDual ? [frontMat, host.materials.buildSideMaterial(obj)] : frontMat;
        rec.matKey = matKey;
        rec.matTopoKey = matTopoKey;
      } else {
        if (rec.pointLight) rec.group.remove(rec.pointLight);
        if (rec.glowSprite) {
          rec.group.remove(rec.glowSprite);
          rec.glowSprite.material.dispose();
          rec.glowSprite = undefined;
        }
        disposeObjectTree(rec.group);
        rec.group.clear();
        let meshes: THREE.Object3D[];
        try {
          meshes = buildObjectMeshes(meshCtx, obj, env.showWireframe, activePhotoTex);
        } catch {
          const fallback = new THREE.Mesh(
            new RoundedBoxGeometry(1.1, 1.1, 0.35, 3, 0.08),
            host.materials.buildMaterial(obj)
          );
          fallback.userData.objectId = obj.id;
          meshes = [fallback];
        }
        for (const m of meshes) rec.group.add(m);
        rec.geoKey = geoKey;
        rec.matKey = matKey;
        rec.matTopoKey = matTopoKey;
      }
    }

    if (obj.kind !== 'light') {
      syncNodeLightAura(rec, obj, host.lightGlowTex);
    } else if (rec.glowSprite) {
      rec.group.remove(rec.glowSprite);
      rec.glowSprite.material.dispose();
      rec.glowSprite = undefined;
    }

    const isActivelyDragged = activelyDragging && selectedIds.includes(obj.id);
    if (!isActivelyDragged) {
      rec.basePos.set(obj.position[0], obj.position[1], obj.position[2]);
      rec.baseRot.set(
        obj.rotation[0] * DEG2RAD,
        obj.rotation[1] * DEG2RAD,
        obj.rotation[2] * DEG2RAD,
        'YXZ'
      );
      rec.baseScale.set(obj.scale[0], obj.scale[1], obj.scale[2]);
      rec.group.position.copy(rec.basePos);
      rec.group.rotation.copy(rec.baseRot);
      rec.group.scale.copy(rec.baseScale);
    }
  }
}
