import * as THREE from 'three';
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import type { SceneEnvConfig, TransformToolMode } from '../sceneTypes';
import type { StudioCamera } from './engineCamera';
import { computeMeshOnlyBounds } from './engineShapes';
import { computeSmartObjectSnap } from './engineSmartSnap';
import type { StudioStage } from './engineStage';
import { snapshotNodeTransform } from './engineTransforms';
import {
  DEG2RAD,
  RAD2DEG,
  type Canvas3DEngineCallbacks,
  type DirectDragState,
  type MarqueeRect,
  type NodeRecord,
  type ObjectTransformSnapshot,
} from './engineTypes';

const _raycaster = new THREE.Raycaster();
const _pointerNdc = new THREE.Vector2();
const _floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _dragPlane = new THREE.Plane();
const _dragNormal = new THREE.Vector3();
const _dragHit = new THREE.Vector3();
const _dragDelta = new THREE.Vector3();
const _floorDragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _floorDragHit = new THREE.Vector3();
const _localForward = new THREE.Vector3();
const _worldUp = new THREE.Vector3(0, 1, 0);
const _camRight = new THREE.Vector3();
const _qStart = new THREE.Quaternion();
const _qYaw = new THREE.Quaternion();
const _qPitch = new THREE.Quaternion();
const _qRoll = new THREE.Quaternion();
const _rotQuat = new THREE.Quaternion();
const _rotEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _tmpVec = new THREE.Vector3();
const _pivotInv = new THREE.Matrix4();
const _childWorldMat = new THREE.Matrix4();
const _decompPos = new THREE.Vector3();
const _decompQuat = new THREE.Quaternion();
const _decompScale = new THREE.Vector3();
const _decompEuler = new THREE.Euler(0, 0, 0, 'YXZ');

const _marqueeBox = new THREE.Box3();
const _marqueePt = new THREE.Vector3();

export interface EngineInteractionHost {
  renderer: THREE.WebGLRenderer;
  getCamera: () => StudioCamera;
  controls: OrbitControls;
  transformControls: TransformControls;
  stage: StudioStage;
  nodes: Map<string, NodeRecord>;
  multiPivot: THREE.Group;
  multiDragStart: Map<string, THREE.Matrix4>;
  selectionBox: THREE.Box3;
  callbacks: Canvas3DEngineCallbacks;
  getSelectedIds: () => string[];
  setSelectedIds: (ids: string[]) => void;
  getToolMode: () => TransformToolMode;
  getBoxSelectMode: () => boolean;
  getLastEnv: () => SceneEnvConfig;
  getIsDraggingGizmo: () => boolean;
  setIsDraggingGizmo: (v: boolean) => void;
  setIsMultiPivotActive: (v: boolean) => void;
  syncSelectionGizmo: () => void;
  updateSelectionHelper: () => void;
  getObjectTopScreenPos: (id: string) => { x: number; y: number } | null;
  requestRender: () => void;
}

/**
 * Handles direct pointer interactions on the 3D viewport:
 * 1-motion drag, camera-relative arcball rotation, symmetric exponential scale,
 * Ctrl+Drag floor slide, Alt+Drag/Wheel depth push, and Figma-style Smart Object Snap.
 */
export class EngineInteractionController {
  private host: EngineInteractionHost;
  private pointerDownPos = { x: 0, y: 0 };
  private pointerDownOnGizmo = false;
  public suppressNextClick = false;
  public directDrag: DirectDragState | null = null;
  private marqueeDrag: {
    startClientX: number;
    startClientY: number;
    curClientX: number;
    curClientY: number;
    additive: boolean;
    moved: boolean;
  } | null = null;
  private lastHoverCheck = 0;

  constructor(host: EngineInteractionHost) {
    this.host = host;
    const canvas = host.renderer.domElement;
    canvas.addEventListener('pointerdown', this.handlePointerDown, true);
    canvas.addEventListener('pointermove', this.handleCanvasHoverMove);
    canvas.addEventListener('pointerup', this.handlePointerUp);
    canvas.addEventListener('wheel', this.handleWheel, { capture: true, passive: false });
    canvas.addEventListener('dblclick', this.handleDoubleClick);
    canvas.addEventListener('contextmenu', this.handleContextMenu);
  }

  public isActivelyDirectDragging(): boolean {
    return Boolean(this.directDrag?.moved);
  }

  public raycastObjectId(clientX: number, clientY: number): string | null {
    const rect = this.host.renderer.domElement.getBoundingClientRect();
    _pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    _pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    _raycaster.setFromCamera(_pointerNdc, this.host.getCamera());

    const targets: THREE.Object3D[] = [];
    this.host.nodes.forEach((rec) => {
      if (rec.group.visible) targets.push(rec.group);
    });
    const hits = _raycaster
      .intersectObjects(targets, true)
      .filter((h) => !h.object.userData.isLightAura && !(h.object instanceof THREE.Sprite));
    if (hits.length === 0) return null;
    let cur: THREE.Object3D | null = hits[0].object;
    while (cur && !cur.userData.objectId) cur = cur.parent;
    return (cur?.userData.objectId as string | undefined) ?? null;
  }

  private raycastCameraPlane(clientX: number, clientY: number, out: THREE.Vector3): boolean {
    const rect = this.host.renderer.domElement.getBoundingClientRect();
    _pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    _pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    _raycaster.setFromCamera(_pointerNdc, this.host.getCamera());
    return _raycaster.ray.intersectPlane(_dragPlane, out) !== null;
  }

  private raycastFloorPoint(clientX: number, clientY: number): [number, number, number] {
    const rect = this.host.renderer.domElement.getBoundingClientRect();
    _pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    _pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    _raycaster.setFromCamera(_pointerNdc, this.host.getCamera());
    const hit = _raycaster.ray.intersectPlane(_floorPlane, _tmpVec);
    if (!hit) return [0, 0.9, 0];
    return [
      Number(Math.max(-6.5, Math.min(6.5, hit.x)).toFixed(2)),
      0.9,
      Number(Math.max(-6.5, Math.min(6.5, hit.z)).toFixed(2)),
    ];
  }

  private handleCanvasHoverMove = (e: PointerEvent): void => {
    const canvas = this.host.renderer.domElement;
    const mode = this.host.getToolMode();
    if (this.host.getIsDraggingGizmo() || this.directDrag) {
      canvas.style.cursor = 'grabbing';
      return;
    }
    if (mode === 'orbit') {
      canvas.style.cursor = 'grab';
      return;
    }
    if (this.host.transformControls.axis !== null) {
      canvas.style.cursor = mode === 'scale' ? 'nesw-resize' : 'move';
      return;
    }
    const now = performance.now();
    if (now - this.lastHoverCheck < 45) return;
    this.lastHoverCheck = now;
    const hitId = this.raycastObjectId(e.clientX, e.clientY);
    if (!hitId) {
      canvas.style.cursor = this.host.getBoxSelectMode() ? 'crosshair' : 'default';
      return;
    }
    const rec = this.host.nodes.get(hitId);
    if (rec?.group.userData.locked) {
      canvas.style.cursor = 'not-allowed';
      return;
    }
    canvas.style.cursor = mode === 'scale' ? 'nesw-resize' : 'grab';
  };

  private handleWheel = (e: WheelEvent): void => {
    if (!e.altKey || this.host.getSelectedIds().length === 0) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const dir = e.deltaY > 0 ? 1 : -1;
    const step = e.shiftKey ? 0.35 : 0.14;
    this.host.callbacks.onWheelDepthNudge?.(dir * step);
  };

  private handlePointerDown = (e: PointerEvent): void => {
    if (e.button !== 0) return;
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
    this.pointerDownOnGizmo = this.host.transformControls.axis !== null;
    if (this.pointerDownOnGizmo) return;

    const toolMode = this.host.getToolMode();
    if (toolMode !== 'orbit') {
      const hitId = this.raycastObjectId(e.clientX, e.clientY);
      if (!hitId) {
        if (e.shiftKey || this.host.getBoxSelectMode()) {
          e.stopImmediatePropagation();
          this.host.controls.enabled = false;
          this.marqueeDrag = {
            startClientX: e.clientX,
            startClientY: e.clientY,
            curClientX: e.clientX,
            curClientY: e.clientY,
            additive: e.shiftKey,
            moved: false,
          };
          window.addEventListener('pointermove', this.handleMarqueePointerMove);
          window.addEventListener('pointerup', this.handleMarqueePointerUp);
          window.addEventListener('pointercancel', this.handleMarqueePointerUp);
        }
        return;
      }
      if (e.shiftKey) return;
      const hitRec = this.host.nodes.get(hitId);
      if (!hitRec || !hitRec.group.visible || hitRec.group.userData.locked) return;

      let activeIds = this.host.getSelectedIds();
      if (!activeIds.includes(hitId)) {
        const clickedGroupId = hitRec.group.userData.groupId as string | null | undefined;
        let expandedIds = [hitId];
        if (clickedGroupId && !e.altKey) {
          const members: string[] = [];
          this.host.nodes.forEach((rec, id) => {
            if (
              rec.group.visible &&
              !rec.group.userData.locked &&
              rec.group.userData.groupId === clickedGroupId
            ) {
              members.push(id);
            }
          });
          if (members.length > 0) expandedIds = members;
        }
        this.host.setSelectedIds(expandedIds);
        activeIds = expandedIds;
        this.host.syncSelectionGizmo();
        this.host.callbacks.onSelectObject?.(hitId, false);
      }

      const isMulti = activeIds.length > 1;
      const movableIds = activeIds.filter((id) => {
        const r = this.host.nodes.get(id);
        return r && r.group.visible && !r.group.userData.locked;
      });
      if (movableIds.length === 0) return;

      const target = isMulti ? this.host.multiPivot : this.host.nodes.get(movableIds[0])?.group ?? null;
      if (!target) return;

      if (isMulti) {
        this.host.updateSelectionHelper();
        this.host.selectionBox.getCenter(_tmpVec);
        this.host.multiPivot.position.copy(_tmpVec);
        this.host.multiPivot.rotation.set(0, 0, 0, 'YXZ');
        this.host.multiPivot.scale.set(1, 1, 1);
        this.host.multiPivot.updateMatrixWorld(true);
        _pivotInv.copy(this.host.multiPivot.matrixWorld).invert();
        this.host.multiDragStart.clear();
        for (const id of movableIds) {
          const rec = this.host.nodes.get(id);
          if (!rec) continue;
          rec.group.updateMatrixWorld(true);
          this.host.multiDragStart.set(
            id,
            new THREE.Matrix4().multiplyMatrices(_pivotInv, rec.group.matrixWorld)
          );
        }
        this.host.setIsMultiPivotActive(true);
      }

      e.stopImmediatePropagation();
      this.host.controls.enabled = false;

      const cam = this.host.getCamera();
      cam.getWorldDirection(_dragNormal);
      _dragPlane.setFromNormalAndCoplanarPoint(_dragNormal, target.position);
      const startHit = new THREE.Vector3();
      if (!this.raycastCameraPlane(e.clientX, e.clientY, startHit)) {
        startHit.copy(target.position);
      }

      _floorDragPlane.setFromNormalAndCoplanarPoint(_worldUp, target.position);
      const startFloorHit = new THREE.Vector3();
      const rect = this.host.renderer.domElement.getBoundingClientRect();
      _pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      _pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      _raycaster.setFromCamera(_pointerNdc, cam);
      if (!_raycaster.ray.intersectPlane(_floorDragPlane, startFloorHit)) {
        startFloorHit.copy(target.position);
      }

      const mode: 'translate' | 'rotate' | 'scale' =
        toolMode === 'rotate' ? 'rotate' : toolMode === 'scale' ? 'scale' : 'translate';

      this.directDrag = {
        moved: false,
        mode,
        startClientX: e.clientX,
        startClientY: e.clientY,
        startHitWorld: startHit,
        startFloorHit,
        pivotStartPos: target.position.clone(),
        pivotStartRot: target.rotation.clone(),
        pivotStartScale: target.scale.clone(),
        singleId: isMulti ? null : movableIds[0],
        isMulti,
      };

      window.addEventListener('pointermove', this.handleWindowPointerMove);
      window.addEventListener('pointerup', this.handleWindowPointerUp);
      window.addEventListener('pointercancel', this.handleWindowPointerUp);
    }
  };

  private handleWindowPointerMove = (e: PointerEvent): void => {
    const drag = this.directDrag;
    if (!drag) return;
    const dx = e.clientX - drag.startClientX;
    const dy = e.clientY - drag.startClientY;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    drag.moved = true;
    this.host.setIsDraggingGizmo(true);
    this.suppressNextClick = true;
    this.host.renderer.domElement.style.cursor =
      drag.mode === 'scale' ? 'nesw-resize' : 'grabbing';

    const target = drag.isMulti
      ? this.host.multiPivot
      : drag.singleId
        ? this.host.nodes.get(drag.singleId)?.group ?? null
        : null;
    if (!target) return;

    const snap = e.shiftKey || this.host.getLastEnv().snapToGrid;
    const draggedIds = drag.isMulti
      ? Array.from(this.host.multiDragStart.keys())
      : drag.singleId
        ? [drag.singleId]
        : [];

    if (drag.mode === 'rotate') {
      _qStart.setFromEuler(drag.pivotStartRot);
      this.host.getCamera().getWorldDirection(_localForward);
      _camRight.crossVectors(_localForward, _worldUp).normalize();
      if (_camRight.lengthSq() < 0.01) _camRight.set(1, 0, 0);

      if (e.altKey) {
        let rollDeg = -dx * 0.55;
        if (snap) rollDeg = Math.round(rollDeg / 15) * 15;
        _qRoll.setFromAxisAngle(_localForward, rollDeg * DEG2RAD);
        _rotQuat.multiplyQuaternions(_qRoll, _qStart);
        _rotEuler.setFromQuaternion(_rotQuat, 'YXZ');
        target.rotation.copy(_rotEuler);
        this.host.callbacks.onGizmoHudChange?.(
          `Roll ${Math.round(_rotEuler.z * RAD2DEG)}°${snap ? ' · 15° Snap' : ''}`
        );
      } else {
        let yawDeg = dx * 0.6;
        let pitchDeg = dy * 0.52;
        if (snap) {
          yawDeg = Math.round(yawDeg / 15) * 15;
          pitchDeg = Math.round(pitchDeg / 15) * 15;
        }
        _qYaw.setFromAxisAngle(_worldUp, yawDeg * DEG2RAD);
        _qPitch.setFromAxisAngle(_camRight, pitchDeg * DEG2RAD);
        _rotQuat.multiplyQuaternions(_qYaw, _qPitch).multiply(_qStart);
        _rotEuler.setFromQuaternion(_rotQuat, 'YXZ');
        if (snap) {
          _rotEuler.x = Math.round((_rotEuler.x * RAD2DEG) / 15) * 15 * DEG2RAD;
          _rotEuler.y = Math.round((_rotEuler.y * RAD2DEG) / 15) * 15 * DEG2RAD;
          _rotEuler.z = Math.round((_rotEuler.z * RAD2DEG) / 15) * 15 * DEG2RAD;
        }
        target.rotation.copy(_rotEuler);
        this.host.callbacks.onGizmoHudChange?.(
          `Turn ${Math.round(_rotEuler.y * RAD2DEG)}° · Tilt ${Math.round(_rotEuler.x * RAD2DEG)}°${snap ? ' · 15° Snap' : ''}`
        );
      }
      this.host.stage.hideDragGuides();
    } else if (drag.mode === 'scale') {
      let factor = Math.max(0.15, Math.min(5.0, Math.exp((dx - dy) * 0.0052)));
      if (snap) factor = Math.max(0.2, Math.round(factor * 10) / 10);
      target.scale.set(
        Math.max(0.08, drag.pivotStartScale.x * factor),
        Math.max(0.08, drag.pivotStartScale.y * factor),
        Math.max(0.08, drag.pivotStartScale.z * factor)
      );
      this.host.callbacks.onGizmoHudChange?.(
        `Size ${Math.round(target.scale.x * 100)}%${snap ? ' · Snap' : ''}`
      );
      this.host.stage.hideDragGuides();
    } else if (e.altKey) {
      let depthDelta = dy * 0.018;
      if (snap) depthDelta = Math.round(depthDelta * 4) / 4;
      this.host.getCamera().getWorldDirection(_localForward);
      _localForward.y = 0;
      if (_localForward.lengthSq() < 0.01) _localForward.set(0, 0, -1);
      _localForward.normalize();
      target.position.copy(drag.pivotStartPos).addScaledVector(_localForward, -depthDelta);
      if (!e.ctrlKey && Math.abs(target.position.z) < 0.07) target.position.z = 0;
      const z = target.position.z;
      this.host.callbacks.onGizmoHudChange?.(`Push Front / Back · Z ${z >= 0 ? '+' : ''}${z.toFixed(2)}`);
      this.host.stage.updateDragGuides(target.position);
    } else if (e.ctrlKey || e.metaKey) {
      const rect = this.host.renderer.domElement.getBoundingClientRect();
      _pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      _pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      _raycaster.setFromCamera(_pointerNdc, this.host.getCamera());
      if (_raycaster.ray.intersectPlane(_floorDragPlane, _floorDragHit)) {
        _dragDelta.subVectors(_floorDragHit, drag.startFloorHit);
        let nx = Math.max(-14, Math.min(14, drag.pivotStartPos.x + _dragDelta.x));
        const ny = drag.pivotStartPos.y;
        let nz = Math.max(-14, Math.min(14, drag.pivotStartPos.z + _dragDelta.z));
        let snapLineX: number | null = null;
        let snapLineZ: number | null = null;
        let snapTag = '';
        if (snap) {
          nx = Math.round(nx * 4) / 4;
          nz = Math.round(nz * 4) / 4;
        } else {
          const smart = computeSmartObjectSnap(
            this.host.nodes,
            draggedIds,
            nx,
            nz,
            target.position.x,
            target.position.z
          );
          nx += smart.dx;
          nz += smart.dz;
          snapLineX = smart.snapLineX;
          snapLineZ = smart.snapLineZ;
          if (smart.snapLabel) snapTag = ` · ${smart.snapLabel}`;
        }
        target.position.set(nx, ny, nz);
        this.host.callbacks.onGizmoHudChange?.(
          `Floor Slide · X ${nx.toFixed(2)} · Z ${nz >= 0 ? '+' : ''}${nz.toFixed(2)}${snapTag}`
        );
        this.host.stage.updateDragGuides(target.position, snapLineX, snapLineZ);
      }
    } else if (this.raycastCameraPlane(e.clientX, e.clientY, _dragHit)) {
      _dragDelta.subVectors(_dragHit, drag.startHitWorld);
      let nx = drag.pivotStartPos.x + _dragDelta.x;
      let ny = drag.pivotStartPos.y + _dragDelta.y;
      let nz = drag.pivotStartPos.z + _dragDelta.z;
      let snapLineX: number | null = null;
      let snapLineZ: number | null = null;
      let snapTag = '';
      if (snap) {
        nx = Math.round(nx * 4) / 4;
        ny = Math.round(ny * 4) / 4;
        nz = Math.round(nz * 4) / 4;
      } else {
        const smart = computeSmartObjectSnap(
          this.host.nodes,
          draggedIds,
          nx,
          nz,
          target.position.x,
          target.position.z
        );
        nx += smart.dx;
        nz += smart.dz;
        snapLineX = smart.snapLineX;
        snapLineZ = smart.snapLineZ;
        if (smart.snapLabel) snapTag = ` · ${smart.snapLabel}`;
      }
      target.position.set(nx, ny, nz);
      this.host.callbacks.onGizmoHudChange?.(
        `X ${nx.toFixed(2)} · Y ${ny.toFixed(2)} · Z ${nz >= 0 ? '+' : ''}${nz.toFixed(2)}${snapTag}`
      );
      this.host.stage.updateDragGuides(target.position, snapLineX, snapLineZ);
    }

    if (drag.isMulti && this.host.multiDragStart.size > 0) {
      this.host.multiPivot.updateMatrixWorld(true);
      for (const [id, relMat] of this.host.multiDragStart.entries()) {
        const rec = this.host.nodes.get(id);
        if (!rec) continue;
        _childWorldMat.multiplyMatrices(this.host.multiPivot.matrixWorld, relMat);
        _childWorldMat.decompose(_decompPos, _decompQuat, _decompScale);
        _decompEuler.setFromQuaternion(_decompQuat, 'YXZ');
        rec.group.position.copy(_decompPos);
        rec.group.rotation.copy(_decompEuler);
        rec.group.scale.copy(_decompScale);
      }
    }

    this.host.updateSelectionHelper();
    this.host.requestRender();
  };

  private handleWindowPointerUp = (): void => {
    window.removeEventListener('pointermove', this.handleWindowPointerMove);
    window.removeEventListener('pointerup', this.handleWindowPointerUp);
    window.removeEventListener('pointercancel', this.handleWindowPointerUp);
    const drag = this.directDrag;
    this.directDrag = null;
    this.host.setIsDraggingGizmo(false);
    this.host.controls.enabled = true;
    this.host.renderer.domElement.style.cursor = 'default';
    this.host.stage.hideDragGuides();
    this.host.callbacks.onGizmoHudChange?.(null);

    if (!drag || !drag.moved) return;

    if (drag.isMulti && this.host.multiDragStart.size > 0) {
      const updates: ObjectTransformSnapshot[] = [];
      for (const id of this.host.multiDragStart.keys()) {
        const rec = this.host.nodes.get(id);
        if (!rec) continue;
        updates.push(snapshotNodeTransform(id, rec.group));
      }
      this.host.multiDragStart.clear();
      this.host.updateSelectionHelper();
      if (updates.length > 0) this.host.callbacks.onMultiTransformCommit?.(updates);
    } else if (drag.singleId) {
      const rec = this.host.nodes.get(drag.singleId);
      if (rec) {
        this.host.updateSelectionHelper();
        const snap = snapshotNodeTransform(drag.singleId, rec.group);
        this.host.callbacks.onTransformCommit?.(drag.singleId, {
          position: snap.position,
          rotation: snap.rotation,
          scale: snap.scale,
        });
      }
    }
    this.host.requestRender();
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (e.button !== 0) return;
    if (this.pointerDownOnGizmo || this.suppressNextClick || this.host.getIsDraggingGizmo()) {
      this.pointerDownOnGizmo = false;
      this.suppressNextClick = false;
      return;
    }
    if (this.host.getToolMode() === 'orbit') return;
    if (Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y) > 5) return;
    const hitId = this.raycastObjectId(e.clientX, e.clientY);
    this.host.callbacks.onSelectObject?.(hitId, e.shiftKey);
  };

  private handleDoubleClick = (e: MouseEvent): void => {
    const hitId = this.raycastObjectId(e.clientX, e.clientY);
    const rect = this.host.renderer.domElement.getBoundingClientRect();
    const localPt = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    if (!hitId) {
      const worldPt = this.raycastFloorPoint(e.clientX, e.clientY);
      this.host.callbacks.onDoubleClickEmpty?.(worldPt, localPt);
      return;
    }
    const screenPos = this.host.getObjectTopScreenPos(hitId);
    this.host.callbacks.onDoubleClickObject?.(hitId, screenPos ?? localPt);
  };

  private handleContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
    const hitId = this.raycastObjectId(e.clientX, e.clientY);
    this.host.callbacks.onContextMenuObject?.(hitId, e.clientX, e.clientY);
  };

  private computeMarqueeLocalRect(
    startClientX: number,
    startClientY: number,
    endClientX: number,
    endClientY: number
  ): MarqueeRect {
    const bounds = this.host.renderer.domElement.getBoundingClientRect();
    const x1 = Math.max(0, Math.min(bounds.width, startClientX - bounds.left));
    const y1 = Math.max(0, Math.min(bounds.height, startClientY - bounds.top));
    const x2 = Math.max(0, Math.min(bounds.width, endClientX - bounds.left));
    const y2 = Math.max(0, Math.min(bounds.height, endClientY - bounds.top));
    return {
      x: Math.min(x1, x2),
      y: Math.min(y1, y2),
      width: Math.abs(x2 - x1),
      height: Math.abs(y2 - y1),
    };
  }

  private handleMarqueePointerMove = (e: PointerEvent): void => {
    const m = this.marqueeDrag;
    if (!m) return;
    m.curClientX = e.clientX;
    m.curClientY = e.clientY;
    if (!m.moved && Math.hypot(e.clientX - m.startClientX, e.clientY - m.startClientY) < 5) return;
    m.moved = true;
    this.suppressNextClick = true;
    this.host.callbacks.onMarqueeChange?.(
      this.computeMarqueeLocalRect(m.startClientX, m.startClientY, m.curClientX, m.curClientY)
    );
  };

  private handleMarqueePointerUp = (): void => {
    window.removeEventListener('pointermove', this.handleMarqueePointerMove);
    window.removeEventListener('pointerup', this.handleMarqueePointerUp);
    window.removeEventListener('pointercancel', this.handleMarqueePointerUp);
    const m = this.marqueeDrag;
    this.marqueeDrag = null;
    this.host.controls.enabled = true;
    this.host.callbacks.onMarqueeChange?.(null);

    if (!m) return;
    if (!m.moved) {
      if (!m.additive) this.host.callbacks.onSelectObject?.(null, false);
      return;
    }

    const rect = this.computeMarqueeLocalRect(
      m.startClientX,
      m.startClientY,
      m.curClientX,
      m.curClientY
    );
    if (rect.width < 6 && rect.height < 6) return;

    const bounds = this.host.renderer.domElement.getBoundingClientRect();
    const w = Math.max(1, bounds.width);
    const h = Math.max(1, bounds.height);
    const cam = this.host.getCamera();
    const minRx = rect.x;
    const maxRx = rect.x + rect.width;
    const minRy = rect.y;
    const maxRy = rect.y + rect.height;

    const matched: string[] = [];
    this.host.nodes.forEach((rec, id) => {
      if (!rec.group.visible || rec.group.userData.locked) return;
      computeMeshOnlyBounds(rec.group, _marqueeBox);
      if (_marqueeBox.isEmpty()) return;

      let objMinX = Infinity;
      let objMaxX = -Infinity;
      let objMinY = Infinity;
      let objMaxY = -Infinity;
      let anyInFront = false;

      const xs = [_marqueeBox.min.x, _marqueeBox.max.x];
      const ys = [_marqueeBox.min.y, _marqueeBox.max.y];
      const zs = [_marqueeBox.min.z, _marqueeBox.max.z];
      for (let ix = 0; ix < 2; ix++) {
        for (let iy = 0; iy < 2; iy++) {
          for (let iz = 0; iz < 2; iz++) {
            _marqueePt.set(xs[ix], ys[iy], zs[iz]).project(cam);
            if (_marqueePt.z >= -1 && _marqueePt.z <= 1) anyInFront = true;
            const sx = (_marqueePt.x * 0.5 + 0.5) * w;
            const sy = (-_marqueePt.y * 0.5 + 0.5) * h;
            if (sx < objMinX) objMinX = sx;
            if (sx > objMaxX) objMaxX = sx;
            if (sy < objMinY) objMinY = sy;
            if (sy > objMaxY) objMaxY = sy;
          }
        }
      }

      if (
        anyInFront &&
        objMaxX >= minRx &&
        objMinX <= maxRx &&
        objMaxY >= minRy &&
        objMinY <= maxRy
      ) {
        matched.push(id);
      }
    });

    this.host.callbacks.onMarqueeSelect?.(matched, m.additive);
  };

  public dispose(): void {
    window.removeEventListener('pointermove', this.handleWindowPointerMove);
    window.removeEventListener('pointerup', this.handleWindowPointerUp);
    window.removeEventListener('pointercancel', this.handleWindowPointerUp);
    window.removeEventListener('pointermove', this.handleMarqueePointerMove);
    window.removeEventListener('pointerup', this.handleMarqueePointerUp);
    window.removeEventListener('pointercancel', this.handleMarqueePointerUp);
    const canvas = this.host.renderer.domElement;
    canvas.removeEventListener('pointerdown', this.handlePointerDown, true);
    canvas.removeEventListener('pointermove', this.handleCanvasHoverMove);
    canvas.removeEventListener('pointerup', this.handlePointerUp);
    canvas.removeEventListener('wheel', this.handleWheel, { capture: true });
    canvas.removeEventListener('dblclick', this.handleDoubleClick);
    canvas.removeEventListener('contextmenu', this.handleContextMenu);
  }
}
