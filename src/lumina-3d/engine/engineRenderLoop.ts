import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { EnvMapPresetId } from '../sceneTypes';
import { computeCameraOrientationDeg } from './engineCamera';
import { CAMERA_VIEWS, type Canvas3DEngineCallbacks } from './engineTypes';
import { disposeObjectTree } from './engineTextures';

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

interface EnvLightPanelSpec {
  color: number;
  intensity: number;
  pos: [number, number, number];
  scale: [number, number, number];
  rot?: [number, number, number];
}

/**
 * Generates procedural HDR-like studio reflection environments via PMREMGenerator
 * with zero external network assets. Each mood creates distinct specular reflections
 * on chrome, glass, metallic, and clearcoat surfaces.
 */
export function buildStudioEnvironmentTexture(
  renderer: THREE.WebGLRenderer,
  preset: EnvMapPresetId = 'studio'
): THREE.Texture {
  if (preset === 'studio') {
    return buildRoomEnvironmentTexture(renderer);
  }

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();

  const configs: Record<
    Exclude<EnvMapPresetId, 'studio'>,
    { bg: number; panels: EnvLightPanelSpec[] }
  > = {
    sunset: {
      bg: 0x1c1224,
      panels: [
        { color: 0xffb36b, intensity: 4.6, pos: [6, 3.2, 4], scale: [6, 4.5, 0.2], rot: [0, -0.7, 0] },
        { color: 0xf472b6, intensity: 3.4, pos: [-6, 2.8, -3.5], scale: [6.5, 3.8, 0.2], rot: [0, 0.85, 0] },
        { color: 0x7c3aed, intensity: 2.2, pos: [0, 7.5, -2], scale: [10, 6, 0.2], rot: [Math.PI / 2, 0, 0] },
        { color: 0xfde68a, intensity: 3.2, pos: [0, 2.2, 7.5], scale: [7, 2.2, 0.2] },
        { color: 0x2e1a36, intensity: 0.7, pos: [0, -5, 0], scale: [16, 16, 0.2], rot: [-Math.PI / 2, 0, 0] },
      ],
    },
    cyber: {
      bg: 0x050814,
      panels: [
        { color: 0x22d3ee, intensity: 5.5, pos: [-6.5, 2.6, 2.5], scale: [1.4, 7.5, 0.2], rot: [0, 1.15, 0] },
        { color: 0xe879f9, intensity: 5.2, pos: [6.5, 2.8, 2.0], scale: [1.4, 7.5, 0.2], rot: [0, -1.15, 0] },
        { color: 0x60a5fa, intensity: 4.0, pos: [0, 7.2, 0], scale: [9, 1.2, 0.2], rot: [Math.PI / 2, 0, 0] },
        { color: 0x818cf8, intensity: 3.0, pos: [0, 3.5, -7], scale: [8, 1.4, 0.2] },
        { color: 0x0f172a, intensity: 0.5, pos: [0, -5, 0], scale: [16, 16, 0.2], rot: [-Math.PI / 2, 0, 0] },
      ],
    },
    loft: {
      bg: 0x272420,
      panels: [
        { color: 0xf0f9ff, intensity: 4.8, pos: [-7, 3.4, 3], scale: [5.5, 6.5, 0.2], rot: [0, 1.2, 0] },
        { color: 0xfff7ed, intensity: 3.8, pos: [0, 7.5, 1], scale: [8.5, 5.5, 0.2], rot: [Math.PI / 2, 0, 0] },
        { color: 0xfdba74, intensity: 2.5, pos: [6.5, 2.2, -3], scale: [4.5, 3.5, 0.2], rot: [0, -1.0, 0] },
        { color: 0x57483b, intensity: 1.0, pos: [0, -5, 0], scale: [16, 16, 0.2], rot: [-Math.PI / 2, 0, 0] },
      ],
    },
    chrome: {
      bg: 0x07090e,
      panels: [
        { color: 0xffffff, intensity: 7.0, pos: [0, 7.6, 0], scale: [10, 1.8, 0.2], rot: [Math.PI / 2, 0, 0] },
        { color: 0xf8fafc, intensity: 6.2, pos: [-6.8, 2.8, 3.2], scale: [1.3, 8.2, 0.2], rot: [0, 1.1, 0] },
        { color: 0xe2e8f0, intensity: 5.8, pos: [6.8, 2.8, 3.2], scale: [1.3, 8.2, 0.2], rot: [0, -1.1, 0] },
        { color: 0x93c5fd, intensity: 3.4, pos: [0, 1.8, -7.2], scale: [10, 1.1, 0.2] },
        { color: 0xffffff, intensity: 4.5, pos: [0, 4.2, 7.2], scale: [8, 0.9, 0.2] },
      ],
    },
  };

  const cfg = configs[preset];
  envScene.background = new THREE.Color(cfg.bg);

  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  for (const p of cfg.panels) {
    const c = new THREE.Color(p.color).multiplyScalar(p.intensity);
    const mat = new THREE.MeshBasicMaterial({ color: c });
    const mesh = new THREE.Mesh(unitBox, mat);
    mesh.position.set(...p.pos);
    mesh.scale.set(...p.scale);
    if (p.rot) mesh.rotation.set(...p.rot);
    else mesh.lookAt(0, 0, 0);
    envScene.add(mesh);
  }

  const tex = pmrem.fromScene(envScene, 0.045).texture;
  disposeObjectTree(envScene);
  unitBox.dispose();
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
