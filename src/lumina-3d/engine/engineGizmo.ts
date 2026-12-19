import * as THREE from 'three';
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import type { TransformToolMode } from '../sceneTypes';
import { computeMeshOnlyBounds } from './engineShapes';
import type { StudioStage } from './engineStage';
import { snapshotNodeTransform } from './engineTransforms';
import {
  RAD2DEG,
  type Canvas3DEngineCallbacks,
  type NodeRecord,
  type ObjectTransformSnapshot,
} from './engineTypes';

const _pivotInv = new THREE.Matrix4();
const _childWorldMat = new THREE.Matrix4();
const _decompPos = new THREE.Vector3();
const _decompQuat = new THREE.Quaternion();
const _decompScale = new THREE.Vector3();
const _decompEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _tmpBox = new THREE.Box3();
const _tmpVec = new THREE.Vector3();

export interface GizmoHost {
  transformControls: TransformControls;
  transformHelper: THREE.Object3D;
  controls: OrbitControls;
  stage: StudioStage;
  nodes: Map<string, NodeRecord>;
  selectionHelper: THREE.Box3Helper;
  selectionBox: THREE.Box3;
  multiPivot: THREE.Group;
  multiDragStart: Map<string, THREE.Matrix4>;
  callbacks: Canvas3DEngineCallbacks;
  getSelectedIds: () => string[];
  getToolMode: () => TransformToolMode;
  getIsDraggingGizmo: () => boolean;
  setIsDraggingGizmo: (v: boolean) => void;
  getIsMultiPivotActive: () => boolean;
  setIsMultiPivotActive: (v: boolean) => void;
  onSuppressNextClick: () => void;
  requestRender: () => void;
}

export function updateSelectionBoxHelper(host: GizmoHost): void {
  const selectedIds = host.getSelectedIds();
  if (selectedIds.length === 0) {
    host.selectionHelper.visible = false;
    return;
  }
  host.selectionBox.makeEmpty();
  for (const id of selectedIds) {
    const rec = host.nodes.get(id);
    if (!rec || !rec.group.visible) continue;
    computeMeshOnlyBounds(rec.group, _tmpBox);
    if (!_tmpBox.isEmpty()) host.selectionBox.union(_tmpBox);
  }
  if (host.selectionBox.isEmpty()) {
    host.selectionHelper.visible = false;
    return;
  }
  host.selectionBox.expandByScalar(0.06);
  host.selectionHelper.box.copy(host.selectionBox);
  host.selectionHelper.visible = true;
}

export function syncSelectionTransformGizmo(host: GizmoHost): void {
  host.setIsMultiPivotActive(false);
  const selectedIds = host.getSelectedIds();
  const toolMode = host.getToolMode();

  if (selectedIds.length === 0 || toolMode === 'orbit') {
    host.transformControls.detach();
    host.transformHelper.visible = false;
    host.selectionHelper.visible = false;
    return;
  }

  const gizmoMode: 'translate' | 'rotate' | 'scale' =
    toolMode === 'rotate' ? 'rotate' : toolMode === 'scale' ? 'scale' : 'translate';

  if (selectedIds.length > 1) {
    const movable = selectedIds
      .map((id) => host.nodes.get(id))
      .filter((rec): rec is NodeRecord => Boolean(rec && rec.group.visible && !rec.group.userData.locked));
    updateSelectionBoxHelper(host);
    if (movable.length === 0) {
      host.transformControls.detach();
      host.transformHelper.visible = false;
      return;
    }
    if (!host.getIsDraggingGizmo()) {
      host.selectionBox.getCenter(_tmpVec);
      host.multiPivot.position.copy(_tmpVec);
      host.multiPivot.rotation.set(0, 0, 0);
      host.multiPivot.scale.set(1, 1, 1);
      host.multiPivot.updateMatrixWorld(true);
    }
    host.setIsMultiPivotActive(true);
    host.transformControls.setMode(gizmoMode);
    host.transformControls.attach(host.multiPivot);
    host.transformHelper.visible = true;
    return;
  }

  const rec = host.nodes.get(selectedIds[0]);
  if (!rec || !rec.group.visible) {
    host.transformControls.detach();
    host.transformHelper.visible = false;
    host.selectionHelper.visible = false;
    return;
  }
  if (rec.group.userData.locked) {
    host.transformControls.detach();
    host.transformHelper.visible = false;
  } else {
    host.transformControls.setMode(gizmoMode);
    host.transformControls.attach(rec.group);
    host.transformHelper.visible = true;
  }
  updateSelectionBoxHelper(host);
}

export function bindTransformGizmoEvents(host: GizmoHost): void {
  host.transformControls.addEventListener('dragging-changed', (event) => {
    const dragging = Boolean((event as { value?: unknown }).value);
    host.setIsDraggingGizmo(dragging);
    if (dragging) host.onSuppressNextClick();
    else host.callbacks.onGizmoHudChange?.(null);
    host.controls.enabled = !dragging;

    const selectedIds = host.getSelectedIds();
    const isMulti = host.getIsMultiPivotActive();

    if (dragging && isMulti) {
      host.multiPivot.updateMatrixWorld(true);
      _pivotInv.copy(host.multiPivot.matrixWorld).invert();
      host.multiDragStart.clear();
      for (const id of selectedIds) {
        const rec = host.nodes.get(id);
        if (!rec || rec.group.userData.locked) continue;
        rec.group.updateMatrixWorld(true);
        host.multiDragStart.set(
          id,
          new THREE.Matrix4().multiplyMatrices(_pivotInv, rec.group.matrixWorld)
        );
      }
    }

    if (!dragging) {
      if (isMulti && host.multiDragStart.size > 0) {
        const updates: ObjectTransformSnapshot[] = [];
        for (const id of host.multiDragStart.keys()) {
          const rec = host.nodes.get(id);
          if (rec) updates.push(snapshotNodeTransform(id, rec.group));
        }
        host.multiDragStart.clear();
        updateSelectionBoxHelper(host);
        if (updates.length > 0) host.callbacks.onMultiTransformCommit?.(updates);
      } else {
        const primaryId = selectedIds[0] ?? null;
        const rec = primaryId ? host.nodes.get(primaryId) : null;
        if (primaryId && rec) {
          updateSelectionBoxHelper(host);
          const snap = snapshotNodeTransform(primaryId, rec.group);
          host.callbacks.onTransformCommit?.(primaryId, {
            position: snap.position,
            rotation: snap.rotation,
            scale: snap.scale,
          });
        }
      }
    }
    host.requestRender();
  });

  host.transformControls.addEventListener('change', () => {
    const isDragging = host.getIsDraggingGizmo();
    const isMulti = host.getIsMultiPivotActive();
    const selectedIds = host.getSelectedIds();

    if (isDragging && isMulti && host.multiDragStart.size > 0) {
      host.multiPivot.updateMatrixWorld(true);
      for (const [id, relMat] of host.multiDragStart.entries()) {
        const rec = host.nodes.get(id);
        if (!rec) continue;
        _childWorldMat.multiplyMatrices(host.multiPivot.matrixWorld, relMat);
        _childWorldMat.decompose(_decompPos, _decompQuat, _decompScale);
        _decompEuler.setFromQuaternion(_decompQuat, 'YXZ');
        rec.group.position.copy(_decompPos);
        rec.group.rotation.copy(_decompEuler);
        rec.group.scale.copy(_decompScale);
      }
    }

    if (isDragging) {
      const target = isMulti
        ? host.multiPivot
        : selectedIds[0]
          ? host.nodes.get(selectedIds[0])?.group ?? null
          : null;
      if (target) {
        const mode = host.transformControls.getMode();
        const axis = host.transformControls.axis;
        if (mode === 'rotate') {
          host.callbacks.onGizmoHudChange?.(
            `Turn ${Math.round(target.rotation.y * RAD2DEG)}° · Tilt ${Math.round(target.rotation.x * RAD2DEG)}° · Roll ${Math.round(target.rotation.z * RAD2DEG)}°`
          );
          host.stage.hideDragGuides();
        } else if (mode === 'scale') {
          target.scale.set(
            Math.max(0.08, Math.min(8, target.scale.x)),
            Math.max(0.08, Math.min(8, target.scale.y)),
            Math.max(0.08, Math.min(8, target.scale.z))
          );
          const sx = Math.round(target.scale.x * 100);
          const sy = Math.round(target.scale.y * 100);
          const sz = Math.round(target.scale.z * 100);
          host.callbacks.onGizmoHudChange?.(
            sx === sy && sy === sz ? `Size ${sx}%` : `Scale X ${sx}% · Y ${sy}% · Z ${sz}%`
          );
          host.stage.hideDragGuides();
        } else {
          const axisTag =
            axis === 'X'
              ? 'Left / Right · '
              : axis === 'Y'
                ? 'Up / Down · '
                : axis === 'Z'
                  ? 'Front / Back · '
                  : '';
          const z = target.position.z;
          host.callbacks.onGizmoHudChange?.(
            `${axisTag}X ${target.position.x.toFixed(2)} · Y ${target.position.y.toFixed(2)} · Z ${z >= 0 ? '+' : ''}${z.toFixed(2)}`
          );
          host.stage.updateDragGuides(target.position);
        }
      }
    } else {
      host.stage.hideDragGuides();
    }

    updateSelectionBoxHelper(host);
    host.requestRender();
  });
}
