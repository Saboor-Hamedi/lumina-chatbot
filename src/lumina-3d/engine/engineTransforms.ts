import * as THREE from 'three';
import { computeMeshOnlyBounds } from './engineShapes';
import { DEG2RAD, RAD2DEG, type NodeRecord, type ObjectTransformSnapshot } from './engineTypes';

const _selBox = new THREE.Box3();
const _othersBox = new THREE.Box3();
const _tmpBox = new THREE.Box3();
const _tmpVec = new THREE.Vector3();
const _tmpSize = new THREE.Vector3();
const _localForward = new THREE.Vector3();
const _pivotMat = new THREE.Matrix4();
const _pivotInv = new THREE.Matrix4();
const _childWorldMat = new THREE.Matrix4();
const _decompPos = new THREE.Vector3();
const _decompQuat = new THREE.Quaternion();
const _decompScale = new THREE.Vector3();
const _decompEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _rotQuat = new THREE.Quaternion();
const _rotEuler = new THREE.Euler(0, 0, 0, 'YXZ');

export function snapshotNodeTransform(id: string, group: THREE.Object3D): ObjectTransformSnapshot {
  return {
    id,
    position: [
      Number(group.position.x.toFixed(2)),
      Number(group.position.y.toFixed(2)),
      Number(group.position.z.toFixed(2)),
    ],
    rotation: [
      Math.round(group.rotation.x * RAD2DEG),
      Math.round(group.rotation.y * RAD2DEG),
      Math.round(group.rotation.z * RAD2DEG),
    ],
    scale: [
      Number(group.scale.x.toFixed(2)),
      Number(group.scale.y.toFixed(2)),
      Number(group.scale.z.toFixed(2)),
    ],
  };
}

export function computeSitOnFloorY(nodes: Map<string, NodeRecord>, id: string): number | null {
  const rec = nodes.get(id);
  if (!rec) return null;
  computeMeshOnlyBounds(rec.group, _tmpBox);
  if (_tmpBox.isEmpty()) return 0;
  const deltaY = -_tmpBox.min.y;
  return Number((rec.group.position.y + deltaY).toFixed(2));
}

export function computeDepthStackZ(
  nodes: Map<string, NodeRecord>,
  ids: string[],
  direction: 'front' | 'back'
): ObjectTransformSnapshot[] {
  if (ids.length === 0) return [];
  const idSet = new Set(ids);
  _selBox.makeEmpty();
  _othersBox.makeEmpty();
  nodes.forEach((rec, id) => {
    if (!rec.group.visible) return;
    computeMeshOnlyBounds(rec.group, _tmpBox);
    if (_tmpBox.isEmpty()) return;
    if (idSet.has(id)) _selBox.union(_tmpBox);
    else _othersBox.union(_tmpBox);
  });
  if (_selBox.isEmpty()) return [];

  let deltaZ = direction === 'front' ? 0.35 : -0.35;
  if (!_othersBox.isEmpty()) {
    deltaZ =
      direction === 'front'
        ? _othersBox.max.z - _selBox.min.z + 0.04
        : _othersBox.min.z - _selBox.max.z - 0.04;
    if (direction === 'front' && deltaZ < 0.01) deltaZ = 0.18;
    if (direction === 'back' && deltaZ > -0.01) deltaZ = -0.18;
  }

  const out: ObjectTransformSnapshot[] = [];
  for (const id of ids) {
    const rec = nodes.get(id);
    if (!rec || rec.group.userData.locked) continue;
    const snap = snapshotNodeTransform(id, rec.group);
    snap.position[2] = Number((rec.group.position.z + deltaZ).toFixed(2));
    out.push(snap);
  }
  return out;
}

export function computeNudgeDepth(
  nodes: Map<string, NodeRecord>,
  ids: string[],
  delta: number,
  useLocalForward = false
): ObjectTransformSnapshot[] {
  const out: ObjectTransformSnapshot[] = [];
  for (const id of ids) {
    const rec = nodes.get(id);
    if (!rec || rec.group.userData.locked) continue;
    _localForward.set(0, 0, 1);
    if (useLocalForward) _localForward.applyEuler(rec.baseRot).normalize();
    out.push({
      id,
      position: [
        Number((rec.basePos.x + _localForward.x * delta).toFixed(2)),
        Number((rec.basePos.y + _localForward.y * delta).toFixed(2)),
        Number((rec.basePos.z + _localForward.z * delta).toFixed(2)),
      ],
      rotation: [
        Math.round(rec.baseRot.x * RAD2DEG),
        Math.round(rec.baseRot.y * RAD2DEG),
        Math.round(rec.baseRot.z * RAD2DEG),
      ],
      scale: [
        Number(rec.baseScale.x.toFixed(2)),
        Number(rec.baseScale.y.toFixed(2)),
        Number(rec.baseScale.z.toFixed(2)),
      ],
    });
  }
  return out;
}

export function computeCameraNudge(
  nodes: Map<string, NodeRecord>,
  cameraPos: THREE.Vector3,
  targetPos: THREE.Vector3,
  ids: string[],
  dir: 'left' | 'right' | 'up' | 'down' | 'front' | 'back',
  step = 0.25
): ObjectTransformSnapshot[] {
  const towardCam = new THREE.Vector3().subVectors(cameraPos, targetPos);
  towardCam.y = 0;
  if (towardCam.lengthSq() < 0.0001) towardCam.set(0, 0, 1);
  towardCam.normalize();
  const camRight = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), towardCam).normalize();
  const delta = new THREE.Vector3();
  switch (dir) {
    case 'left':
      delta.copy(camRight).multiplyScalar(-step);
      break;
    case 'right':
      delta.copy(camRight).multiplyScalar(step);
      break;
    case 'up':
      delta.set(0, step, 0);
      break;
    case 'down':
      delta.set(0, -step, 0);
      break;
    case 'front':
      delta.copy(towardCam).multiplyScalar(step);
      break;
    case 'back':
      delta.copy(towardCam).multiplyScalar(-step);
      break;
  }

  const out: ObjectTransformSnapshot[] = [];
  for (const id of ids) {
    const rec = nodes.get(id);
    if (!rec || rec.group.userData.locked) continue;
    out.push({
      id,
      position: [
        Number((rec.basePos.x + delta.x).toFixed(2)),
        Number((rec.basePos.y + delta.y).toFixed(2)),
        Number((rec.basePos.z + delta.z).toFixed(2)),
      ],
      rotation: [
        Math.round(rec.baseRot.x * RAD2DEG),
        Math.round(rec.baseRot.y * RAD2DEG),
        Math.round(rec.baseRot.z * RAD2DEG),
      ],
      scale: [
        Number(rec.baseScale.x.toFixed(2)),
        Number(rec.baseScale.y.toFixed(2)),
        Number(rec.baseScale.z.toFixed(2)),
      ],
    });
  }
  return out;
}

export function previewNodeColor(
  nodes: Map<string, NodeRecord>,
  ids: string[],
  field: 'color' | 'sideColor' | 'gradientColor',
  hex: string
): boolean {
  if (!hex || hex === 'transparent') return false;
  let dirty = false;
  for (const id of ids) {
    const rec = nodes.get(id);
    if (!rec) continue;
    rec.group.traverse((child) => {
      if (!(child instanceof THREE.Mesh) || child.userData.isPhotoFace || child.userData.isLightAura) {
        return;
      }
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      if (field === 'color') {
        const m = mats[0];
        if (m instanceof THREE.MeshPhysicalMaterial) {
          if (!m.map) m.color.set(hex);
          if (m.emissiveIntensity > 0.05) m.emissive.set(hex);
          dirty = true;
        }
      } else if (field === 'sideColor') {
        const m = mats.length > 1 ? mats[1] : mats[0];
        if (m instanceof THREE.MeshPhysicalMaterial && !m.map) {
          m.color.set(hex);
          dirty = true;
        }
      }
    });
    if (field === 'color') {
      if (rec.pointLight) rec.pointLight.color.set(hex);
      if (rec.glowSprite) rec.glowSprite.material.color.set(hex);
    }
  }
  return dirty;
}

export function computeRotateSelection(
  nodes: Map<string, NodeRecord>,
  ids: string[],
  deltaDeg: [number, number, number]
): ObjectTransformSnapshot[] {
  const valid = ids
    .map((id) => ({ id, rec: nodes.get(id) }))
    .filter((x): x is { id: string; rec: NodeRecord } =>
      Boolean(x.rec && !x.rec.group.userData.locked)
    );
  if (valid.length === 0) return [];

  if (valid.length === 1) {
    const { id, rec } = valid[0];
    const wrap = (deg: number) => {
      let v = Math.round(deg) % 360;
      if (v > 180) v -= 360;
      if (v < -180) v += 360;
      return v;
    };
    const snap = snapshotNodeTransform(id, rec.group);
    snap.rotation = [
      wrap(rec.group.rotation.x * RAD2DEG + deltaDeg[0]),
      wrap(rec.group.rotation.y * RAD2DEG + deltaDeg[1]),
      wrap(rec.group.rotation.z * RAD2DEG + deltaDeg[2]),
    ];
    return [snap];
  }

  _selBox.makeEmpty();
  for (const { rec } of valid) {
    rec.group.updateMatrixWorld(true);
    _tmpBox.setFromObject(rec.group);
    if (!_tmpBox.isEmpty()) _selBox.union(_tmpBox);
  }
  _selBox.getCenter(_tmpVec);

  _rotEuler.set(deltaDeg[0] * DEG2RAD, deltaDeg[1] * DEG2RAD, deltaDeg[2] * DEG2RAD, 'YXZ');
  _rotQuat.setFromEuler(_rotEuler);
  _pivotMat.compose(_tmpVec, _rotQuat, _tmpSize.set(1, 1, 1));
  _pivotInv.makeTranslation(-_tmpVec.x, -_tmpVec.y, -_tmpVec.z);

  const out: ObjectTransformSnapshot[] = [];
  for (const { id, rec } of valid) {
    rec.group.updateMatrixWorld(true);
    _childWorldMat.multiplyMatrices(_pivotInv, rec.group.matrixWorld);
    _childWorldMat.premultiply(_pivotMat);
    _childWorldMat.decompose(_decompPos, _decompQuat, _decompScale);
    _decompEuler.setFromQuaternion(_decompQuat, 'YXZ');
    out.push({
      id,
      position: [
        Number(_decompPos.x.toFixed(2)),
        Number(_decompPos.y.toFixed(2)),
        Number(_decompPos.z.toFixed(2)),
      ],
      rotation: [
        Math.round(_decompEuler.x * RAD2DEG),
        Math.round(_decompEuler.y * RAD2DEG),
        Math.round(_decompEuler.z * RAD2DEG),
      ],
      scale: [
        Number(_decompScale.x.toFixed(2)),
        Number(_decompScale.y.toFixed(2)),
        Number(_decompScale.z.toFixed(2)),
      ],
    });
  }
  return out;
}
