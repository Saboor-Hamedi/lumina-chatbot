import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { disposeObjectTree } from './engineTextures';

const loader = new GLTFLoader();
const templateCache = new Map<string, Promise<THREE.Group>>();
const MAX_CACHED_MODELS = 10;

async function decodeModelSrcToBuffer(src: string): Promise<ArrayBuffer> {
  if (src.startsWith('data:')) {
    const commaIdx = src.indexOf(',');
    if (commaIdx === -1) throw new Error('Invalid model data URL.');
    const meta = src.slice(0, commaIdx);
    const payload = src.slice(commaIdx + 1);
    if (meta.includes(';base64')) {
      const bin = atob(payload);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return bytes.buffer;
    }
    const decoded = decodeURIComponent(payload);
    return new TextEncoder().encode(decoded).buffer;
  }
  if (src.startsWith('blob:')) {
    const res = await fetch(src);
    if (!res.ok) throw new Error('Could not read imported 3D model.');
    return res.arrayBuffer();
  }
  throw new Error('Unsupported 3D model source.');
}

function normalizeModelGroup(rawScene: THREE.Group): THREE.Group {
  const wrapper = new THREE.Group();
  rawScene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(rawScene);
  if (!box.isEmpty()) {
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);
    const maxDim = Math.max(size.x, size.y, size.z, 0.001);
    const normScale = 2.2 / maxDim;
    rawScene.scale.multiplyScalar(normScale);
    rawScene.position.set(
      -center.x * normScale,
      -box.min.y * normScale,
      -center.z * normScale
    );
  }
  wrapper.add(rawScene);
  return wrapper;
}

function loadTemplate(src: string): Promise<THREE.Group> {
  const existing = templateCache.get(src);
  if (existing) return existing;

  if (templateCache.size >= MAX_CACHED_MODELS) {
    const oldestKey = templateCache.keys().next().value;
    if (oldestKey) {
      void templateCache.get(oldestKey)?.then((g) => disposeObjectTree(g)).catch(() => {});
      templateCache.delete(oldestKey);
    }
  }

  const promise = decodeModelSrcToBuffer(src).then(
    (buffer) =>
      new Promise<THREE.Group>((resolve, reject) => {
        loader.parse(
          buffer,
          '',
          (gltf) => {
            const root = gltf.scene || gltf.scenes?.[0];
            if (!root) {
              reject(new Error('GLTF file contained no visible 3D scene.'));
              return;
            }
            resolve(normalizeModelGroup(root));
          },
          (err) => reject(err instanceof Error ? err : new Error('Failed to parse 3D model.'))
        );
      })
  );

  promise.catch(() => {
    templateCache.delete(src);
  });

  templateCache.set(src, promise);
  return promise;
}

/**
 * Clones a cached normalized GLB/GLTF scene for a specific SceneObject3D node,
 * cloning geometries/materials safely so each node can dispose independently.
 */
export async function buildImportedModelInstance(options: {
  src: string;
  objectId: string;
  isSoftwareGl: boolean;
  showWireframe: boolean;
  overrideMaterial?: THREE.Material | null;
}): Promise<THREE.Group> {
  const template = await loadTemplate(options.src);
  const instance = template.clone(true);
  const wireOverlays: { parent: THREE.Object3D; lines: THREE.LineSegments }[] = [];

  instance.traverse((child) => {
    child.userData.objectId = options.objectId;
    if (child instanceof THREE.Mesh) {
      child.geometry = child.geometry.clone();
      child.castShadow = !options.isSoftwareGl;
      child.receiveShadow = !options.isSoftwareGl;
      if (options.overrideMaterial) {
        child.material = options.overrideMaterial.clone();
      } else if (Array.isArray(child.material)) {
        child.material = child.material.map((m) => m.clone());
      } else if (child.material) {
        child.material = child.material.clone();
      }
      if (options.showWireframe) {
        const wireGeo = new THREE.EdgesGeometry(child.geometry, 26);
        const wireMat = new THREE.LineBasicMaterial({
          color: 0x3b82f6,
          transparent: true,
          opacity: 0.55,
        });
        const lines = new THREE.LineSegments(wireGeo, wireMat);
        lines.position.copy(child.position);
        lines.rotation.copy(child.rotation);
        lines.scale.copy(child.scale);
        wireOverlays.push({ parent: child.parent ?? instance, lines });
      }
    }
  });

  for (const ov of wireOverlays) {
    ov.parent.add(ov.lines);
  }
  return instance;
}

export function buildModelLoadingPlaceholder(objectId: string): THREE.Object3D {
  const geo = new THREE.BoxGeometry(1.1, 1.1, 1.1);
  const edges = new THREE.EdgesGeometry(geo);
  geo.dispose();
  const mat = new THREE.LineBasicMaterial({
    color: 0x60a5fa,
    transparent: true,
    opacity: 0.7,
  });
  const lines = new THREE.LineSegments(edges, mat);
  lines.position.y = 0.55;
  lines.userData.objectId = objectId;
  lines.userData.isModelPlaceholder = true;
  return lines;
}
