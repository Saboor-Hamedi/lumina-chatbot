import * as THREE from 'three';
import { computeMeshOnlyBounds } from './engineShapes';
import type { NodeRecord, SmartSnapResult } from './engineTypes';

const _boxA = new THREE.Box3();
const _boxB = new THREE.Box3();
const _dragBox = new THREE.Box3();

const SNAP_THRESHOLD = 0.1;

/**
 * Figma-style Smart Object Snap:
 * Computes magnetic X and Z alignment between the dragged object(s) and every other
 * visible object's center & edges (plus stage origin X=0, Z=0).
 */
export function computeSmartObjectSnap(
  nodes: Map<string, NodeRecord>,
  draggedIds: string[],
  candidateX: number,
  candidateZ: number,
  currentPivotX: number,
  currentPivotZ: number
): SmartSnapResult {
  const draggedSet = new Set(draggedIds);

  // Measure the dragged selection's current bounding box and offset by candidate delta
  _dragBox.makeEmpty();
  for (const id of draggedIds) {
    const rec = nodes.get(id);
    if (!rec || !rec.group.visible) continue;
    computeMeshOnlyBounds(rec.group, _boxA);
    if (!_boxA.isEmpty()) _dragBox.union(_boxA);
  }

  const moveX = candidateX - currentPivotX;
  const moveZ = candidateZ - currentPivotZ;

  // Source anchor points on the dragged selection (center, min edge, max edge)
  let srcCenterX = candidateX;
  let srcMinX = candidateX;
  let srcMaxX = candidateX;
  let srcCenterZ = candidateZ;
  let srcMinZ = candidateZ;
  let srcMaxZ = candidateZ;

  if (!_dragBox.isEmpty()) {
    srcMinX = _dragBox.min.x + moveX;
    srcMaxX = _dragBox.max.x + moveX;
    srcCenterX = (srcMinX + srcMaxX) * 0.5;
    srcMinZ = _dragBox.min.z + moveZ;
    srcMaxZ = _dragBox.max.z + moveZ;
    srcCenterZ = (srcMinZ + srcMaxZ) * 0.5;
  }

  const targetXs: { val: number; isOrigin?: boolean }[] = [{ val: 0, isOrigin: true }];
  const targetZs: { val: number; isOrigin?: boolean }[] = [{ val: 0, isOrigin: true }];

  nodes.forEach((rec, id) => {
    if (draggedSet.has(id) || !rec.group.visible) return;
    computeMeshOnlyBounds(rec.group, _boxB);
    if (_boxB.isEmpty()) {
      targetXs.push({ val: rec.group.position.x });
      targetZs.push({ val: rec.group.position.z });
      return;
    }
    targetXs.push(
      { val: (_boxB.min.x + _boxB.max.x) * 0.5 },
      { val: _boxB.min.x },
      { val: _boxB.max.x }
    );
    targetZs.push(
      { val: (_boxB.min.z + _boxB.max.z) * 0.5 },
      { val: _boxB.min.z },
      { val: _boxB.max.z }
    );
  });

  const srcXs = [srcCenterX, srcMinX, srcMaxX];
  const srcZs = [srcCenterZ, srcMinZ, srcMaxZ];

  let bestAbsX = SNAP_THRESHOLD;
  let dx = 0;
  let snapLineX: number | null = null;
  let snappedOriginX = false;

  for (const sx of srcXs) {
    for (const t of targetXs) {
      const diff = t.val - sx;
      const abs = Math.abs(diff);
      if (abs < bestAbsX) {
        bestAbsX = abs;
        dx = diff;
        snapLineX = t.val;
        snappedOriginX = Boolean(t.isOrigin);
      }
    }
  }

  let bestAbsZ = SNAP_THRESHOLD;
  let dz = 0;
  let snapLineZ: number | null = null;
  let snappedOriginZ = false;

  for (const sz of srcZs) {
    for (const t of targetZs) {
      const diff = t.val - sz;
      const abs = Math.abs(diff);
      if (abs < bestAbsZ) {
        bestAbsZ = abs;
        dz = diff;
        snapLineZ = t.val;
        snappedOriginZ = Boolean(t.isOrigin);
      }
    }
  }

  let snapLabel: string | null = null;
  if (snapLineX !== null && snapLineZ !== null) {
    snapLabel = snappedOriginX && snappedOriginZ ? 'Center Snap' : 'Aligned X & Z';
  } else if (snapLineX !== null) {
    snapLabel = snappedOriginX ? 'Center X' : 'Aligned X';
  } else if (snapLineZ !== null) {
    snapLabel = snappedOriginZ ? 'Center Z' : 'Aligned Z';
  }

  return { dx, dz, snapLineX, snapLineZ, snapLabel };
}
