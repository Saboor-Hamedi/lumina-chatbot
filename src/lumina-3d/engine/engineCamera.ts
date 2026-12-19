import * as THREE from 'three';
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { CameraViewId } from '../sceneTypes';
import { computeMeshOnlyBounds } from './engineShapes';
import { CAMERA_VIEWS, RAD2DEG, type NodeRecord } from './engineTypes';

const _camDir = new THREE.Vector3();
const _tmpBox = new THREE.Box3();
const _selBoxTmp = new THREE.Box3();
const _tmpVec = new THREE.Vector3();
const _tmpSize = new THREE.Vector3();

export type StudioCamera = THREE.PerspectiveCamera | THREE.OrthographicCamera;

export interface CameraGoalState {
  active: boolean;
  pos: THREE.Vector3;
  target: THREE.Vector3;
}

export function createCameraGoalState(): CameraGoalState {
  return {
    active: false,
    pos: new THREE.Vector3(...CAMERA_VIEWS.hero.pos),
    target: new THREE.Vector3(...CAMERA_VIEWS.hero.target),
  };
}

/**
 * Keeps the orthographic frustum half-height matched to the perspective framing
 * at the current camera-to-target distance so switching Persp <-> Ortho never jumps.
 */
export function syncOrthoFrustum(
  ortho: THREE.OrthographicCamera,
  persp: THREE.PerspectiveCamera,
  target: THREE.Vector3,
  aspect: number,
  resetZoom = false
): void {
  const dist = Math.max(1.2, persp.position.distanceTo(target));
  const halfH = Math.max(0.8, dist * Math.tan(THREE.MathUtils.degToRad(persp.fov * 0.5)));
  ortho.left = -halfH * aspect;
  ortho.right = halfH * aspect;
  ortho.top = halfH;
  ortho.bottom = -halfH;
  if (resetZoom) ortho.zoom = 1;
  ortho.updateProjectionMatrix();
}

export function readCameraState(
  camera: StudioCamera,
  controls: OrbitControls
): { position: [number, number, number]; target: [number, number, number] } {
  return {
    position: [
      Number(camera.position.x.toFixed(2)),
      Number(camera.position.y.toFixed(2)),
      Number(camera.position.z.toFixed(2)),
    ],
    target: [
      Number(controls.target.x.toFixed(2)),
      Number(controls.target.y.toFixed(2)),
      Number(controls.target.z.toFixed(2)),
    ],
  };
}

export function applyCustomCameraGoal(
  camera: StudioCamera,
  controls: OrbitControls,
  sceneRoot: THREE.Group,
  goal: CameraGoalState,
  position: [number, number, number],
  target: [number, number, number],
  instant: boolean
): void {
  sceneRoot.rotation.set(0, 0, 0);
  goal.pos.set(...position);
  goal.target.set(...target);
  if (instant) {
    camera.position.copy(goal.pos);
    controls.target.copy(goal.target);
    controls.update();
    goal.active = false;
  } else {
    goal.active = true;
  }
}

export function applyPresetCameraGoal(
  camera: StudioCamera,
  controls: OrbitControls,
  sceneRoot: THREE.Group,
  goal: CameraGoalState,
  view: CameraViewId,
  instant: boolean
): void {
  const def = CAMERA_VIEWS[view];
  if (!def) return;
  applyCustomCameraGoal(camera, controls, sceneRoot, goal, def.pos, def.target, instant);
}

export function glideCameraToBox(
  camera: StudioCamera,
  controls: OrbitControls,
  goal: CameraGoalState,
  box: THREE.Box3,
  mult: number,
  minD: number,
  maxD: number,
  instant: boolean
): void {
  box.getCenter(goal.target);
  box.getSize(_tmpSize);
  const radius = Math.max(0.9, Math.hypot(_tmpSize.x, _tmpSize.y, _tmpSize.z) * 0.5);
  const dist = Math.min(maxD, Math.max(minD, radius * mult));
  _camDir.subVectors(camera.position, controls.target);
  if (_camDir.lengthSq() < 0.01) _camDir.set(0.35, 0.3, 1);
  _camDir.normalize();
  goal.pos.copy(goal.target).addScaledVector(_camDir, dist);
  if (camera instanceof THREE.OrthographicCamera) {
    const curHalfH = Math.max(0.5, (camera.top - camera.bottom) * 0.5);
    camera.zoom = Math.max(0.35, Math.min(4, curHalfH / Math.max(0.9, radius * 1.45)));
    camera.updateProjectionMatrix();
  }
  if (instant) {
    camera.position.copy(goal.pos);
    controls.target.copy(goal.target);
    controls.update();
    goal.active = false;
  } else {
    goal.active = true;
  }
}

export function focusCameraOnObject(
  camera: StudioCamera,
  controls: OrbitControls,
  sceneRoot: THREE.Group,
  nodes: Map<string, NodeRecord>,
  goal: CameraGoalState,
  id: string | null,
  instant: boolean
): void {
  const targetObj = id ? nodes.get(id)?.group ?? sceneRoot : sceneRoot;
  targetObj.updateMatrixWorld(true);
  _tmpBox.setFromObject(targetObj);
  if (_tmpBox.isEmpty()) {
    applyPresetCameraGoal(camera, controls, sceneRoot, goal, 'hero', instant);
    return;
  }
  glideCameraToBox(camera, controls, goal, _tmpBox, 2.8, 3.2, 18, instant);
}

export function focusCameraOnObjects(
  camera: StudioCamera,
  controls: OrbitControls,
  sceneRoot: THREE.Group,
  nodes: Map<string, NodeRecord>,
  goal: CameraGoalState,
  ids: string[],
  instant: boolean
): void {
  if (ids.length === 0) {
    focusCameraOnObject(camera, controls, sceneRoot, nodes, goal, null, instant);
    return;
  }
  if (ids.length === 1) {
    focusCameraOnObject(camera, controls, sceneRoot, nodes, goal, ids[0], instant);
    return;
  }
  _tmpBox.makeEmpty();
  for (const id of ids) {
    const rec = nodes.get(id);
    if (!rec || !rec.group.visible) continue;
    rec.group.updateMatrixWorld(true);
    _selBoxTmp.setFromObject(rec.group);
    if (!_selBoxTmp.isEmpty()) _tmpBox.union(_selBoxTmp);
  }
  if (_tmpBox.isEmpty()) {
    applyPresetCameraGoal(camera, controls, sceneRoot, goal, 'hero', instant);
    return;
  }
  glideCameraToBox(camera, controls, goal, _tmpBox, 2.75, 4.0, 20, instant);
}

export function stepCameraTransition(
  camera: StudioCamera,
  controls: OrbitControls,
  goal: CameraGoalState,
  dt: number
): boolean {
  if (!goal.active) return false;
  camera.position.x = THREE.MathUtils.damp(camera.position.x, goal.pos.x, 8, dt);
  camera.position.y = THREE.MathUtils.damp(camera.position.y, goal.pos.y, 8, dt);
  camera.position.z = THREE.MathUtils.damp(camera.position.z, goal.pos.z, 8, dt);
  controls.target.x = THREE.MathUtils.damp(controls.target.x, goal.target.x, 8, dt);
  controls.target.y = THREE.MathUtils.damp(controls.target.y, goal.target.y, 8, dt);
  controls.target.z = THREE.MathUtils.damp(controls.target.z, goal.target.z, 8, dt);
  if (
    camera.position.distanceToSquared(goal.pos) < 0.0004 &&
    controls.target.distanceToSquared(goal.target) < 0.0004
  ) {
    camera.position.copy(goal.pos);
    controls.target.copy(goal.target);
    goal.active = false;
    return false;
  }
  return true;
}

export function projectObjectTopScreen(
  container: HTMLElement,
  camera: StudioCamera,
  nodes: Map<string, NodeRecord>,
  id: string
): { x: number; y: number } | null {
  const rec = nodes.get(id);
  if (!rec) return null;
  computeMeshOnlyBounds(rec.group, _tmpBox);
  if (_tmpBox.isEmpty()) {
    _tmpVec.copy(rec.group.position);
  } else {
    _tmpBox.getCenter(_tmpVec);
    _tmpVec.y = _tmpBox.max.y + 0.12;
  }
  _tmpVec.project(camera);
  const w = container.clientWidth || 800;
  const h = container.clientHeight || 520;
  return { x: (_tmpVec.x * 0.5 + 0.5) * w, y: (-_tmpVec.y * 0.5 + 0.5) * h };
}

export function projectSelectionAnchor(
  container: HTMLElement,
  camera: StudioCamera,
  selBox: THREE.Box3,
  selectedCount: number,
  helperVisible: boolean,
  isDraggingGizmo: boolean
): { x: number; y: number; visible: boolean } | null {
  if (selectedCount === 0 || !helperVisible) return null;
  selBox.getCenter(_tmpVec);
  _tmpVec.y = selBox.max.y + 0.14;
  _tmpVec.project(camera);
  const w = container.clientWidth || 800;
  const h = container.clientHeight || 520;
  const x = (_tmpVec.x * 0.5 + 0.5) * w;
  const y = (-_tmpVec.y * 0.5 + 0.5) * h;
  const inFront = _tmpVec.z >= -1 && _tmpVec.z <= 1;
  return { x, y, visible: inFront && !isDraggingGizmo };
}

export function computeSceneWorldBounds(sceneRoot: THREE.Group) {
  computeMeshOnlyBounds(sceneRoot, _tmpBox);
  if (_tmpBox.isEmpty()) return null;
  return {
    minX: _tmpBox.min.x,
    maxX: _tmpBox.max.x,
    minY: _tmpBox.min.y,
    maxY: _tmpBox.max.y,
    minZ: _tmpBox.min.z,
    maxZ: _tmpBox.max.z,
  };
}

export function computeCameraOrientationDeg(
  camera: StudioCamera,
  controls: OrbitControls
): { yawDeg: number; pitchDeg: number } {
  _camDir.subVectors(camera.position, controls.target);
  const radiusXZ = Math.hypot(_camDir.x, _camDir.z);
  return {
    yawDeg: Math.round(Math.atan2(_camDir.x, _camDir.z) * RAD2DEG),
    pitchDeg: Math.round(Math.atan2(_camDir.y, Math.max(0.0001, radiusXZ)) * RAD2DEG),
  };
}
