import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { computeCameraOrientationDeg } from './engineCamera';
import { CAMERA_VIEWS, type Canvas3DEngineCallbacks } from './engineTypes';

export interface TelemetryEmitState {
  lastAnchor: { x: number; y: number; visible: boolean };
  lastCamOrient: { yaw: number; pitch: number };
}

export function createTelemetryEmitState(): TelemetryEmitState {
  return {
    lastAnchor: { x: -9999, y: -9999, visible: false },
    lastCamOrient: { yaw: -999, pitch: -999 },
  };
}

/**
 * Creates the core Three.js scene, perspective camera, WebGLRenderer, OrbitControls,
 * and TransformControls mounted cleanly inside the viewport container.
 */
export function createEngineCoreRig(
  container: HTMLElement,
  isSoftwareGl: boolean,
  gizmoSpace: 'world' | 'local',
  onOrbitStart: () => void,
  onOrbitChange: () => void
) {
  const width = Math.max(320, container.clientWidth || 800);
  const height = Math.max(240, container.clientHeight || 520);

  const scene = new THREE.Scene();
  const aspect = width / height;
  const camera = new THREE.PerspectiveCamera(38, aspect, 0.1, 140);
  camera.position.set(...CAMERA_VIEWS.hero.pos);

  const halfH = 3.2;
  const orthoCamera = new THREE.OrthographicCamera(
    -halfH * aspect,
    halfH * aspect,
    halfH,
    -halfH,
    -80,
    180
  );
  orthoCamera.position.set(...CAMERA_VIEWS.hero.pos);

  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl,
    alpha: true,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height, false);
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const canvas = renderer.domElement;
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  canvas.style.display = 'block';
  container.innerHTML = '';
  container.appendChild(canvas);

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = !isSoftwareGl;
  controls.dampingFactor = 0.07;
  controls.rotateSpeed = 0.85;
  controls.zoomSpeed = 0.9;
  controls.panSpeed = 0.85;
  controls.minDistance = 1.8;
  controls.maxDistance = 30;
  controls.maxPolarAngle = Math.PI * 0.85;
  controls.target.set(...CAMERA_VIEWS.hero.target);
  controls.addEventListener('start', onOrbitStart);
  controls.addEventListener('change', onOrbitChange);

  const transformControls = new TransformControls(camera, canvas);
  transformControls.setSize(1.08);
  transformControls.setSpace(gizmoSpace);
  const transformHelper = transformControls.getHelper();
  transformHelper.visible = false;
  scene.add(transformHelper);

  return {
    scene,
    camera,
    orthoCamera,
    renderer,
    canvas,
    controls,
    transformControls,
    transformHelper,
  };
}

/**
 * Generates a studio PMREM environment texture for physically based reflections.
 */
export function buildRoomEnvironmentTexture(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const roomEnv = new RoomEnvironment();
  const tex = pmrem.fromScene(roomEnv, 0.04).texture;
  roomEnv.dispose();
  pmrem.dispose();
  return tex;
}

/**
 * Waits for the GPU command fence on software WebGL (SwiftShader) so UI input
 * stays responsive between rendered frames.
 */
export function scheduleAfterSoftwareDraw(
  renderer: THREE.WebGLRenderer,
  isDisposed: () => boolean,
  setTimerId: (id: number) => void,
  onDone: () => void
): void {
  const gl = renderer.getContext() as WebGL2RenderingContext;
  if (!gl || typeof gl.fenceSync !== 'function') {
    setTimerId(window.setTimeout(onDone, 80));
    return;
  }
  const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  const poll = () => {
    if (isDisposed()) {
      if (sync) gl.deleteSync(sync);
      return;
    }
    const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
    if (state === gl.UNSIGNALED) {
      setTimerId(window.setTimeout(poll, 5));
    } else {
      if (sync) gl.deleteSync(sync);
      setTimerId(window.setTimeout(onDone, 80));
    }
  };
  setTimerId(window.setTimeout(poll, 5));
}

/**
 * Emits throttled selection screen-anchor coordinates and camera orientation
 * angles for the floating quick bar and ViewCube.
 */
export function emitViewportTelemetry(
  callbacks: Canvas3DEngineCallbacks,
  camera: THREE.PerspectiveCamera | THREE.OrthographicCamera,
  controls: OrbitControls,
  state: TelemetryEmitState,
  getSelectionAnchor: () => { x: number; y: number; visible: boolean } | null
): void {
  if (callbacks.onSelectionScreenChange) {
    const anchor = getSelectionAnchor();
    const prev = state.lastAnchor;
    if (!anchor) {
      if (prev.visible) {
        state.lastAnchor = { x: -9999, y: -9999, visible: false };
        callbacks.onSelectionScreenChange(null);
      }
    } else if (
      anchor.visible !== prev.visible ||
      Math.abs(anchor.x - prev.x) > 1.5 ||
      Math.abs(anchor.y - prev.y) > 1.5
    ) {
      state.lastAnchor = { x: anchor.x, y: anchor.y, visible: anchor.visible };
      callbacks.onSelectionScreenChange(anchor);
    }
  }

  if (callbacks.onCameraOrientationChange) {
    const { yawDeg, pitchDeg } = computeCameraOrientationDeg(camera, controls);
    if (
      Math.abs(yawDeg - state.lastCamOrient.yaw) >= 2 ||
      Math.abs(pitchDeg - state.lastCamOrient.pitch) >= 2
    ) {
      state.lastCamOrient = { yaw: yawDeg, pitch: pitchDeg };
      callbacks.onCameraOrientationChange(yawDeg, pitchDeg);
    }
  }
}
