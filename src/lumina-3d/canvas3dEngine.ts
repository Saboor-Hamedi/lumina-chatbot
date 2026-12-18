import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import {
  buildBackingPlateGeometryShapes,
  svgStringToShapes,
  textLinesToShapes,
  type BackingPlateKind,
} from './contourTracer';
import { FINISH_PRESETS, STUDIO3D_EMBLEMS, STUDIO3D_FONTS } from './emblems3d';
import type {
  CameraViewId,
  SceneEnvConfig,
  SceneObject3D,
  Shape3DPrimitive,
  TransformToolMode,
} from './sceneTypes';

const _camGoalPos = new THREE.Vector3();
const _camGoalTarget = new THREE.Vector3();
const _raycaster = new THREE.Raycaster();
const _pointerNdc = new THREE.Vector2();
const _selBox = new THREE.Box3();
const _tmpBox = new THREE.Box3();
const _tmpVec = new THREE.Vector3();
const _tmpSize = new THREE.Vector3();
const _floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _pivotInv = new THREE.Matrix4();
const _childWorldMat = new THREE.Matrix4();
const _decompPos = new THREE.Vector3();
const _decompQuat = new THREE.Quaternion();
const _decompScale = new THREE.Vector3();
const _decompEuler = new THREE.Euler();
const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

const CAMERA_VIEWS: Record<
  CameraViewId,
  { pos: [number, number, number]; target: [number, number, number] }
> = {
  hero: { pos: [2.5, 2.3, 6.8], target: [0, 1.0, 0] },
  front: { pos: [0, 1.15, 7.2], target: [0, 1.05, 0] },
  top: { pos: [0, 8.2, 0.01], target: [0, 0.4, 0] },
  side: { pos: [7.2, 1.35, 0], target: [0, 1.0, 0] },
  iso: { pos: [4.8, 4.4, 5.6], target: [0, 0.9, 0] },
};

const LIGHTING_CONFIGS = {
  studio: {
    keyColor: 0xffffff,
    keyInt: 2.2,
    keyPos: [5.5, 8.5, 6.5] as [number, number, number],
    hemiSky: 0xf8fafc,
    hemiGround: 0xcbd5e1,
    hemiInt: 0.95,
    rimColor: 0x93c5fd,
    rimInt: 0.9,
    rimPos: [-5.5, 4.5, -5.5] as [number, number, number],
    softA: 0xffffff,
    softB: 0xdbeafe,
    exposure: 1.08,
  },
  warm: {
    keyColor: 0xfff1dc,
    keyInt: 2.45,
    keyPos: [6.0, 7.5, 5.5] as [number, number, number],
    hemiSky: 0xfef3c7,
    hemiGround: 0x94a3b8,
    hemiInt: 0.85,
    rimColor: 0xfde68a,
    rimInt: 1.1,
    rimPos: [-5.0, 4.0, -5.5] as [number, number, number],
    softA: 0xfff3d6,
    softB: 0xfde68a,
    exposure: 1.12,
  },
  cool: {
    keyColor: 0xe0f2fe,
    keyInt: 2.25,
    keyPos: [4.5, 8.0, 6.0] as [number, number, number],
    hemiSky: 0xbae6fd,
    hemiGround: 0x64748b,
    hemiInt: 0.9,
    rimColor: 0x818cf8,
    rimInt: 1.3,
    rimPos: [-5.5, 4.5, -5.0] as [number, number, number],
    softA: 0xe0f2fe,
    softB: 0xc7d2fe,
    exposure: 1.1,
  },
  dramatic: {
    keyColor: 0xffffff,
    keyInt: 2.85,
    keyPos: [6.5, 6.0, 4.2] as [number, number, number],
    hemiSky: 0x94a3b8,
    hemiGround: 0x1e293b,
    hemiInt: 0.48,
    rimColor: 0x38bdf8,
    rimInt: 1.7,
    rimPos: [-6.0, 4.5, -4.5] as [number, number, number],
    softA: 0xf8fafc,
    softB: 0x38bdf8,
    exposure: 1.14,
  },
  sunset: {
    keyColor: 0xffd1b3,
    keyInt: 2.5,
    keyPos: [6.5, 5.2, 5.5] as [number, number, number],
    hemiSky: 0xfbcfe8,
    hemiGround: 0x64748b,
    hemiInt: 0.85,
    rimColor: 0xc084fc,
    rimInt: 1.4,
    rimPos: [-5.5, 4.2, -5.0] as [number, number, number],
    softA: 0xfed7aa,
    softB: 0xf472b6,
    exposure: 1.12,
  },
};

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createBrushedBumpTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y++) {
      const shade = 114 + Math.floor((Math.sin(y * 1.6) * 0.5 + 0.5) * 28 + ((y * 31) % 17));
      ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
      ctx.fillRect(0, y, 256, 1);
    }
    for (let i = 0; i < 320; i++) {
      const x = (i * 73) % 256;
      const y = (i * 197) % 256;
      const len = 24 + ((i * 29) % 72);
      const bright = i % 2 === 0 ? 154 : 98;
      ctx.fillStyle = `rgba(${bright},${bright},${bright},0.2)`;
      ctx.fillRect(x, y, len, 1);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = Math.min(8, maxAniso);
  tex.needsUpdate = true;
  return tex;
}

function applySculptDeform(
  geo: THREE.BufferGeometry,
  arcStrength: number,
  verticalArch: number
): void {
  if (Math.abs(arcStrength) < 0.004 && Math.abs(verticalArch) < 0.004) return;
  const pos = geo.attributes.position;
  if (!pos) return;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    if (Math.abs(verticalArch) >= 0.004) {
      y += verticalArch * (1 - Math.min(1.5, x * x * 0.16)) * 0.85;
    }
    if (Math.abs(arcStrength) >= 0.004) {
      const angle = x * arcStrength * 0.35;
      const radius = 1 / (Math.abs(arcStrength * 0.35) + 1e-4);
      const sign = Math.sign(arcStrength);
      const r = radius + sign * z;
      x = Math.sin(angle) * r * sign;
      z = (Math.cos(angle) * r - radius) * sign;
    }

    pos.setXYZ(i, x, y, z);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
}

function buildStarShape(outerR = 0.82, innerR = 0.36, points = 5): THREE.Shape {
  const s = new THREE.Shape();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = (Math.PI / points) * i + Math.PI / 2;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) s.moveTo(x, y);
    else s.lineTo(x, y);
  }
  s.closePath();
  return s;
}

function buildArchShape(innerRatio = 0.61): THREE.Shape {
  const outerR = 1.05;
  const innerR = Math.max(0.22, Math.min(0.88, outerR * innerRatio));
  const legH = 0.72;
  const s = new THREE.Shape();
  s.moveTo(-outerR, -legH);
  s.lineTo(-outerR, 0);
  s.absarc(0, 0, outerR, Math.PI, 0, true);
  s.lineTo(outerR, -legH);
  s.lineTo(innerR, -legH);
  s.lineTo(innerR, 0);
  s.absarc(0, 0, innerR, 0, Math.PI, false);
  s.lineTo(-innerR, -legH);
  s.closePath();
  return s;
}

function disposeObjectTree(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments) {
      obj.geometry?.dispose();
      if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
      else obj.material?.dispose();
    }
  });
}

function plateShapeMap(shape: Shape3DPrimitive): BackingPlateKind {
  if (shape === 'plate-square') return 'rounded-square';
  if (shape === 'plate-circle') return 'circle-coin';
  if (shape === 'plate-hex') return 'hex-badge';
  if (shape === 'plate-octagon') return 'octagon';
  if (shape === 'plate-pill') return 'pill-bar';
  return 'shield-crest';
}

interface NodeRecord {
  group: THREE.Group;
  geoKey: string;
  matKey: string;
  matTopoKey: string;
}

export interface ObjectTransformSnapshot {
  id: string;
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
}

export interface Canvas3DEngineCallbacks {
  onSelectObject?: (id: string | null, additive: boolean) => void;
  onDoubleClickObject?: (id: string, screenPos: { x: number; y: number }) => void;
  onDoubleClickEmpty?: (
    worldPos: [number, number, number],
    screenPos: { x: number; y: number }
  ) => void;
  onContextMenuObject?: (id: string | null, clientX: number, clientY: number) => void;
  onTransformCommit?: (
    id: string,
    transform: {
      position: [number, number, number];
      rotation: [number, number, number];
      scale: [number, number, number];
    }
  ) => void;
  onMultiTransformCommit?: (updates: ObjectTransformSnapshot[]) => void;
  onSelectionScreenChange?: (
    anchor: { x: number; y: number; visible: boolean } | null
  ) => void;
  onContextLost?: () => void;
  onContextRestored?: () => void;
}

export class Lumina3DCanvasEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private transformControls: TransformControls;
  private transformHelper: THREE.Object3D;
  private envTexture: THREE.Texture | null = null;
  private brushedBumpTex: THREE.CanvasTexture;
  private isSoftwareGl: boolean;
  private reducedMotion: boolean;

  private sceneRoot: THREE.Group;
  private nodes = new Map<string, NodeRecord>();

  private keyLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private rimLight: THREE.DirectionalLight;
  private softboxA: THREE.RectAreaLight | null = null;
  private softboxB: THREE.RectAreaLight | null = null;

  private gridHelper: THREE.GridHelper;
  private shadowFloor: THREE.Mesh;
  private selectionHelper: THREE.Box3Helper;
  private multiPivot: THREE.Group;
  private multiDragStart = new Map<string, THREE.Matrix4>();
  private isMultiPivotActive = false;

  private selectedIds: string[] = [];
  private toolMode: TransformToolMode = 'select';
  private isDarkTheme = false;
  private lastEnvKey = '';
  private lastEnv: SceneEnvConfig = {
    backdrop: 'auto',
    lighting: 'studio',
    showGrid: true,
    showFloor: true,
    showWireframe: false,
    snapToGrid: false,
    autoSpin: false,
  };

  private pointerDownPos = { x: 0, y: 0 };
  private isDraggingGizmo = false;
  private cameraTransitionActive = false;
  private autoSpin = false;
  private frameId = 0;
  private renderBusy = false;
  private renderDirty = false;
  private disposed = false;
  private lastFrameTime = performance.now();
  private lastAnchorEmit = { x: -9999, y: -9999, visible: false };
  private resizeObserver: ResizeObserver;
  private callbacks: Canvas3DEngineCallbacks;

  constructor(container: HTMLElement, callbacks: Canvas3DEngineCallbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareGl();
    this.reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const width = Math.max(320, container.clientWidth || 800);
    const height = Math.max(240, container.clientHeight || 520);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 140);
    this.camera.position.set(...CAMERA_VIEWS.hero.pos);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height, false);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const canvas = this.renderer.domElement;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    container.innerHTML = '';
    container.appendChild(canvas);

    // Mandatory studio PMREM reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envTexture = pmrem.fromScene(roomEnv, 0.04).texture;
    this.scene.environment = this.envTexture;
    roomEnv.dispose();
    pmrem.dispose();

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.brushedBumpTex = createBrushedBumpTexture(maxAniso);

    // OrbitControls
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 1.8;
    this.controls.maxDistance = 30;
    this.controls.maxPolarAngle = Math.PI * 0.85;
    this.controls.target.set(...CAMERA_VIEWS.hero.target);
    this.controls.addEventListener('start', () => {
      this.cameraTransitionActive = false;
    });
    this.controls.addEventListener('change', () => this.requestRender());

    // 3D TransformControls gizmo (Three.js r187 uses .getHelper())
    this.transformControls = new TransformControls(this.camera, canvas);
    this.transformControls.setSize(0.7);
    this.transformHelper = this.transformControls.getHelper();
    this.transformHelper.visible = false;
    this.scene.add(this.transformHelper);

    this.multiPivot = new THREE.Group();
    this.scene.add(this.multiPivot);

    this.transformControls.addEventListener('dragging-changed', (event) => {
      const dragging = Boolean((event as { value?: unknown }).value);
      this.isDraggingGizmo = dragging;
      this.controls.enabled = !dragging;

      if (dragging && this.isMultiPivotActive) {
        this.multiPivot.updateMatrixWorld(true);
        _pivotInv.copy(this.multiPivot.matrixWorld).invert();
        this.multiDragStart.clear();
        for (const id of this.selectedIds) {
          const rec = this.nodes.get(id);
          if (!rec || rec.group.userData.locked) continue;
          rec.group.updateMatrixWorld(true);
          const rel = new THREE.Matrix4().multiplyMatrices(_pivotInv, rec.group.matrixWorld);
          this.multiDragStart.set(id, rel);
        }
      }

      if (!dragging) {
        if (this.isMultiPivotActive && this.multiDragStart.size > 0) {
          const updates: ObjectTransformSnapshot[] = [];
          for (const id of this.multiDragStart.keys()) {
            const rec = this.nodes.get(id);
            if (!rec) continue;
            updates.push({
              id,
              position: [
                Number(rec.group.position.x.toFixed(2)),
                Number(rec.group.position.y.toFixed(2)),
                Number(rec.group.position.z.toFixed(2)),
              ],
              rotation: [
                Math.round(rec.group.rotation.x * RAD2DEG),
                Math.round(rec.group.rotation.y * RAD2DEG),
                Math.round(rec.group.rotation.z * RAD2DEG),
              ],
              scale: [
                Number(rec.group.scale.x.toFixed(2)),
                Number(rec.group.scale.y.toFixed(2)),
                Number(rec.group.scale.z.toFixed(2)),
              ],
            });
          }
          this.multiDragStart.clear();
          this.updateSelectionHelper();
          if (updates.length > 0) this.callbacks.onMultiTransformCommit?.(updates);
        } else {
          const primaryId = this.selectedIds[0] ?? null;
          if (primaryId) {
            const rec = this.nodes.get(primaryId);
            if (rec) {
              this.updateSelectionHelper();
              this.callbacks.onTransformCommit?.(primaryId, {
                position: [
                  Number(rec.group.position.x.toFixed(2)),
                  Number(rec.group.position.y.toFixed(2)),
                  Number(rec.group.position.z.toFixed(2)),
                ],
                rotation: [
                  Math.round(rec.group.rotation.x * RAD2DEG),
                  Math.round(rec.group.rotation.y * RAD2DEG),
                  Math.round(rec.group.rotation.z * RAD2DEG),
                ],
                scale: [
                  Number(rec.group.scale.x.toFixed(2)),
                  Number(rec.group.scale.y.toFixed(2)),
                  Number(rec.group.scale.z.toFixed(2)),
                ],
              });
            }
          }
        }
      }
      this.requestRender();
    });
    this.transformControls.addEventListener('change', () => {
      if (this.isDraggingGizmo && this.isMultiPivotActive && this.multiDragStart.size > 0) {
        this.multiPivot.updateMatrixWorld(true);
        for (const [id, relMat] of this.multiDragStart.entries()) {
          const rec = this.nodes.get(id);
          if (!rec) continue;
          _childWorldMat.multiplyMatrices(this.multiPivot.matrixWorld, relMat);
          _childWorldMat.decompose(_decompPos, _decompQuat, _decompScale);
          _decompEuler.setFromQuaternion(_decompQuat);
          rec.group.position.copy(_decompPos);
          rec.group.rotation.copy(_decompEuler);
          rec.group.scale.copy(_decompScale);
        }
      }
      this.updateSelectionHelper();
      this.requestRender();
    });

    // Studio 3-point lighting + GPU RectAreaLight softboxes
    this.keyLight = new THREE.DirectionalLight(0xffffff, 2.2);
    this.keyLight.position.set(5.5, 8.5, 6.5);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.near = 1;
    this.keyLight.shadow.camera.far = 30;
    const d = 8.5;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0004;
    this.scene.add(this.keyLight);

    this.hemiLight = new THREE.HemisphereLight(0xf8fafc, 0xcbd5e1, 0.95);
    this.scene.add(this.hemiLight);

    this.rimLight = new THREE.DirectionalLight(0x93c5fd, 0.9);
    this.rimLight.position.set(-5.5, 4.5, -5.5);
    this.scene.add(this.rimLight);

    if (!this.isSoftwareGl) {
      RectAreaLightUniformsLib.init();
      this.softboxA = new THREE.RectAreaLight(0xffffff, 1.4, 7, 3.2);
      this.softboxA.position.set(-4.5, 5.2, 4.2);
      this.softboxA.lookAt(0, 1.0, 0);
      this.scene.add(this.softboxA);

      this.softboxB = new THREE.RectAreaLight(0xdbeafe, 1.15, 6, 3.0);
      this.softboxB.position.set(4.8, 3.6, -4.4);
      this.softboxB.lookAt(0, 1.0, 0);
      this.scene.add(this.softboxB);
    }

    // Architectural grid & shadow floor
    this.gridHelper = new THREE.GridHelper(24, 24, 0xcbd5e1, 0xe2e8f0);
    this.gridHelper.position.y = 0.002;
    this.scene.add(this.gridHelper);

    const floorGeo = new THREE.PlaneGeometry(36, 36);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = new THREE.ShadowMaterial({ opacity: 0.14 });
    this.shadowFloor = new THREE.Mesh(floorGeo, floorMat);
    this.shadowFloor.receiveShadow = true;
    this.scene.add(this.shadowFloor);

    // Root container for user objects
    this.sceneRoot = new THREE.Group();
    this.scene.add(this.sceneRoot);

    // Selection bounding box helper (Lumina Blue)
    this.selectionHelper = new THREE.Box3Helper(_selBox, 0x2563eb);
    this.selectionHelper.visible = false;
    this.scene.add(this.selectionHelper);

    // Pointer listeners
    canvas.addEventListener('pointerdown', this.handlePointerDown);
    canvas.addEventListener('pointerup', this.handlePointerUp);
    canvas.addEventListener('dblclick', this.handleDoubleClick);
    canvas.addEventListener('contextmenu', this.handleContextMenu);
    canvas.addEventListener('webglcontextlost', this.handleContextLost, false);
    canvas.addEventListener('webglcontextrestored', this.handleContextRestored, false);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.requestRender();
  }

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.callbacks.onContextLost?.();
  };

  private handleContextRestored = (): void => {
    this.callbacks.onContextRestored?.();
    this.requestRender();
  };

  private raycastObjectId(clientX: number, clientY: number): string | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    _pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    _pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    _raycaster.setFromCamera(_pointerNdc, this.camera);

    const targets: THREE.Object3D[] = [];
    this.nodes.forEach((rec) => {
      if (rec.group.visible) targets.push(rec.group);
    });
    const hits = _raycaster.intersectObjects(targets, true);
    if (hits.length === 0) return null;
    let cur: THREE.Object3D | null = hits[0].object;
    while (cur && !cur.userData.objectId) {
      cur = cur.parent;
    }
    return (cur?.userData.objectId as string | undefined) ?? null;
  }

  private handlePointerDown = (e: PointerEvent): void => {
    if (e.button !== 0) return;
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (e.button !== 0) return;
    if (this.isDraggingGizmo || this.toolMode === 'orbit') return;
    const dx = e.clientX - this.pointerDownPos.x;
    const dy = e.clientY - this.pointerDownPos.y;
    if (Math.hypot(dx, dy) > 5) return;

    const hitId = this.raycastObjectId(e.clientX, e.clientY);
    this.callbacks.onSelectObject?.(hitId, e.shiftKey);
  };

  private raycastFloorPoint(clientX: number, clientY: number): [number, number, number] {
    const rect = this.renderer.domElement.getBoundingClientRect();
    _pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    _pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    _raycaster.setFromCamera(_pointerNdc, this.camera);
    const hit = _raycaster.ray.intersectPlane(_floorPlane, _tmpVec);
    if (!hit) return [0, 0.9, 0];
    return [
      Number(Math.max(-6.5, Math.min(6.5, hit.x)).toFixed(2)),
      0.9,
      Number(Math.max(-6.5, Math.min(6.5, hit.z)).toFixed(2)),
    ];
  }

  private handleDoubleClick = (e: MouseEvent): void => {
    const hitId = this.raycastObjectId(e.clientX, e.clientY);
    const rect = this.renderer.domElement.getBoundingClientRect();
    const localPt = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    if (!hitId) {
      const worldPt = this.raycastFloorPoint(e.clientX, e.clientY);
      this.callbacks.onDoubleClickEmpty?.(worldPt, localPt);
      return;
    }
    const screenPos = this.getObjectTopScreenPos(hitId);
    this.callbacks.onDoubleClickObject?.(hitId, screenPos ?? localPt);
  };

  private handleContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
    const hitId = this.raycastObjectId(e.clientX, e.clientY);
    this.callbacks.onContextMenuObject?.(hitId, e.clientX, e.clientY);
  };

  public getObjectTopScreenPos(id: string): { x: number; y: number } | null {
    const rec = this.nodes.get(id);
    if (!rec) return null;
    rec.group.updateMatrixWorld(true);
    _tmpBox.setFromObject(rec.group);
    if (_tmpBox.isEmpty()) {
      _tmpVec.copy(rec.group.position);
    } else {
      _tmpBox.getCenter(_tmpVec);
      _tmpVec.y = _tmpBox.max.y + 0.12;
    }
    _tmpVec.project(this.camera);
    const w = this.container.clientWidth || 800;
    const h = this.container.clientHeight || 520;
    return {
      x: (_tmpVec.x * 0.5 + 0.5) * w,
      y: (-_tmpVec.y * 0.5 + 0.5) * h,
    };
  }

  public getObjectScreenPos(id: string): { x: number; y: number } | null {
    return this.getObjectTopScreenPos(id);
  }

  public getSelectionTopAnchor(): { x: number; y: number; visible: boolean } | null {
    if (this.selectedIds.length === 0 || !this.selectionHelper.visible) return null;
    _selBox.getCenter(_tmpVec);
    _tmpVec.y = _selBox.max.y + 0.14;
    _tmpVec.project(this.camera);
    const w = this.container.clientWidth || 800;
    const h = this.container.clientHeight || 520;
    const x = (_tmpVec.x * 0.5 + 0.5) * w;
    const y = (-_tmpVec.y * 0.5 + 0.5) * h;
    const inFront = _tmpVec.z >= -1 && _tmpVec.z <= 1;
    return { x, y, visible: inFront && !this.isDraggingGizmo };
  }

  public getSceneWorldBounds(): {
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    minZ: number;
    maxZ: number;
  } | null {
    this.sceneRoot.updateMatrixWorld(true);
    _tmpBox.setFromObject(this.sceneRoot);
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

  public computeSitOnFloorY(id: string): number | null {
    const rec = this.nodes.get(id);
    if (!rec) return null;
    rec.group.updateMatrixWorld(true);
    _tmpBox.setFromObject(rec.group);
    if (_tmpBox.isEmpty()) return 0;
    const deltaY = -_tmpBox.min.y;
    return Number((rec.group.position.y + deltaY).toFixed(2));
  }

  public focusObjects(ids: string[]): void {
    if (ids.length === 0) {
      this.focusObject(null);
      return;
    }
    if (ids.length === 1) {
      this.focusObject(ids[0]);
      return;
    }
    _tmpBox.makeEmpty();
    for (const id of ids) {
      const rec = this.nodes.get(id);
      if (!rec || !rec.group.visible) continue;
      rec.group.updateMatrixWorld(true);
      _selBox.setFromObject(rec.group);
      if (!_selBox.isEmpty()) _tmpBox.union(_selBox);
    }
    if (_tmpBox.isEmpty()) {
      this.setCameraView('hero');
      return;
    }
    _tmpBox.getCenter(_camGoalTarget);
    _tmpBox.getSize(_tmpSize);
    const radius = Math.max(1.1, Math.hypot(_tmpSize.x, _tmpSize.y, _tmpSize.z) * 0.5);
    const dist = Math.min(20, Math.max(4.0, radius * 2.75));
    const dir = new THREE.Vector3().subVectors(this.camera.position, this.controls.target);
    if (dir.lengthSq() < 0.01) dir.set(0.35, 0.3, 1);
    dir.normalize();
    _camGoalPos.copy(_camGoalTarget).addScaledVector(dir, dist);
    if (this.isSoftwareGl || this.reducedMotion) {
      this.camera.position.copy(_camGoalPos);
      this.controls.target.copy(_camGoalTarget);
      this.controls.update();
      this.cameraTransitionActive = false;
    } else {
      this.cameraTransitionActive = true;
    }
    this.requestRender();
  }

  public focusObject(id: string | null): void {
    const targetObj = id ? this.nodes.get(id)?.group ?? this.sceneRoot : this.sceneRoot;
    targetObj.updateMatrixWorld(true);
    _tmpBox.setFromObject(targetObj);
    if (_tmpBox.isEmpty()) {
      this.setCameraView('hero');
      return;
    }
    _tmpBox.getCenter(_camGoalTarget);
    _tmpBox.getSize(_tmpSize);
    const radius = Math.max(0.9, Math.hypot(_tmpSize.x, _tmpSize.y, _tmpSize.z) * 0.5);
    const dist = Math.min(18, Math.max(3.2, radius * 2.8));
    const dir = new THREE.Vector3().subVectors(this.camera.position, this.controls.target);
    if (dir.lengthSq() < 0.01) dir.set(0.35, 0.3, 1);
    dir.normalize();
    _camGoalPos.copy(_camGoalTarget).addScaledVector(dir, dist);
    if (this.isSoftwareGl || this.reducedMotion) {
      this.camera.position.copy(_camGoalPos);
      this.controls.target.copy(_camGoalTarget);
      this.controls.update();
      this.cameraTransitionActive = false;
    } else {
      this.cameraTransitionActive = true;
    }
    this.requestRender();
  }

  public setTheme(isDark: boolean): void {
    this.isDarkTheme = isDark;
    this.applyEnvironment(this.lastEnv);
    this.requestRender();
  }

  public setToolMode(mode: TransformToolMode): void {
    this.toolMode = mode;
    this.syncSelectionGizmo();
    this.requestRender();
  }

  public setSelectedObjects(ids: string[]): void {
    this.selectedIds = ids;
    this.syncSelectionGizmo();
    this.requestRender();
  }

  public setCameraView(view: CameraViewId): void {
    const def = CAMERA_VIEWS[view];
    if (!def) return;
    this.sceneRoot.rotation.set(0, 0, 0);
    _camGoalPos.set(...def.pos);
    _camGoalTarget.set(...def.target);
    if (this.isSoftwareGl || this.reducedMotion) {
      this.camera.position.copy(_camGoalPos);
      this.controls.target.copy(_camGoalTarget);
      this.controls.update();
      this.cameraTransitionActive = false;
    } else {
      this.cameraTransitionActive = true;
    }
    this.requestRender();
  }

  private syncSelectionGizmo(): void {
    this.isMultiPivotActive = false;
    if (this.selectedIds.length === 0 || this.toolMode === 'orbit') {
      this.transformControls.detach();
      this.transformHelper.visible = false;
      this.selectionHelper.visible = false;
      return;
    }

    const gizmoMode: 'translate' | 'rotate' | 'scale' =
      this.toolMode === 'rotate'
        ? 'rotate'
        : this.toolMode === 'scale'
          ? 'scale'
          : 'translate';

    if (this.selectedIds.length > 1) {
      const movable: THREE.Group[] = [];
      for (const id of this.selectedIds) {
        const rec = this.nodes.get(id);
        if (rec && rec.group.visible && !rec.group.userData.locked) {
          movable.push(rec.group);
        }
      }
      this.updateSelectionHelper();
      if (movable.length === 0) {
        this.transformControls.detach();
        this.transformHelper.visible = false;
        return;
      }
      if (!this.isDraggingGizmo) {
        _selBox.getCenter(_tmpVec);
        this.multiPivot.position.copy(_tmpVec);
        this.multiPivot.rotation.set(0, 0, 0);
        this.multiPivot.scale.set(1, 1, 1);
        this.multiPivot.updateMatrixWorld(true);
      }
      this.isMultiPivotActive = true;
      this.transformControls.setMode(gizmoMode);
      this.transformControls.attach(this.multiPivot);
      this.transformHelper.visible = true;
      return;
    }

    const primaryId = this.selectedIds[0];
    const rec = this.nodes.get(primaryId);
    if (!rec || !rec.group.visible) {
      this.transformControls.detach();
      this.transformHelper.visible = false;
      this.selectionHelper.visible = false;
      return;
    }
    const isLocked = Boolean(rec.group.userData.locked);
    if (isLocked) {
      this.transformControls.detach();
      this.transformHelper.visible = false;
    } else {
      this.transformControls.setMode(gizmoMode);
      this.transformControls.attach(rec.group);
      this.transformHelper.visible = true;
    }
    this.updateSelectionHelper();
  }

  private updateSelectionHelper(): void {
    if (this.selectedIds.length === 0) {
      this.selectionHelper.visible = false;
      return;
    }
    _selBox.makeEmpty();
    for (const id of this.selectedIds) {
      const rec = this.nodes.get(id);
      if (!rec || !rec.group.visible) continue;
      rec.group.updateMatrixWorld(true);
      _tmpBox.setFromObject(rec.group);
      if (!_tmpBox.isEmpty()) _selBox.union(_tmpBox);
    }
    if (_selBox.isEmpty()) {
      this.selectionHelper.visible = false;
      return;
    }
    _selBox.expandByScalar(0.06);
    this.selectionHelper.box.copy(_selBox);
    this.selectionHelper.visible = true;
  }

  private applyEnvironment(env: SceneEnvConfig): void {
    this.lastEnv = env;
    const envKey = `${this.isDarkTheme}|${env.backdrop}|${env.lighting}|${env.showGrid}|${env.showFloor}|${env.snapToGrid}|${env.autoSpin}`;
    if (envKey === this.lastEnvKey) return;
    this.lastEnvKey = envKey;

    this.autoSpin = env.autoSpin && !this.isSoftwareGl && !this.reducedMotion;

    // Snap-to-grid on TransformControls
    this.transformControls.setTranslationSnap(env.snapToGrid ? 0.25 : null);
    this.transformControls.setRotationSnap(env.snapToGrid ? 15 * DEG2RAD : null);
    this.transformControls.setScaleSnap(env.snapToGrid ? 0.1 : null);

    const effectiveMode =
      env.backdrop === 'auto' ? (this.isDarkTheme ? 'dark' : 'light') : env.backdrop;

    let bgHex: number | null = 0xf4f6fa;
    let gridCenter = 0xcbd5e1;
    let gridLines = 0xe2e8f0;
    let shadowOpacity = 0.13;

    if (effectiveMode === 'dark') {
      bgHex = 0x131620;
      gridCenter = 0x2d3748;
      gridLines = 0x1e2536;
      shadowOpacity = 0.34;
    } else if (effectiveMode === 'midnight') {
      bgHex = 0x0b1120;
      gridCenter = 0x1e3a5f;
      gridLines = 0x13223a;
      shadowOpacity = 0.38;
    } else if (effectiveMode === 'transparent') {
      bgHex = null;
      gridCenter = this.isDarkTheme ? 0x334155 : 0xcbd5e1;
      gridLines = this.isDarkTheme ? 0x1e293b : 0xe2e8f0;
      shadowOpacity = 0.12;
    }

    if (bgHex === null) {
      this.scene.background = null;
      this.renderer.setClearColor(0x000000, 0);
    } else {
      this.scene.background = new THREE.Color(bgHex);
    }

    this.scene.remove(this.gridHelper);
    this.gridHelper.geometry.dispose();
    if (Array.isArray(this.gridHelper.material)) {
      this.gridHelper.material.forEach((m) => m.dispose());
    } else {
      this.gridHelper.material.dispose();
    }
    this.gridHelper = new THREE.GridHelper(24, 24, gridCenter, gridLines);
    this.gridHelper.position.y = 0.002;
    this.gridHelper.visible = env.showGrid && effectiveMode !== 'transparent';
    this.scene.add(this.gridHelper);

    (this.shadowFloor.material as THREE.ShadowMaterial).opacity = shadowOpacity;
    this.shadowFloor.visible = env.showFloor && effectiveMode !== 'transparent';

    const rig = LIGHTING_CONFIGS[env.lighting] ?? LIGHTING_CONFIGS.studio;
    this.keyLight.color.setHex(rig.keyColor);
    this.keyLight.intensity = rig.keyInt;
    this.keyLight.position.set(...rig.keyPos);
    this.hemiLight.color.setHex(rig.hemiSky);
    this.hemiLight.groundColor.setHex(rig.hemiGround);
    this.hemiLight.intensity = rig.hemiInt;
    this.rimLight.color.setHex(rig.rimColor);
    this.rimLight.intensity = rig.rimInt;
    this.rimLight.position.set(...rig.rimPos);
    if (this.softboxA) this.softboxA.color.setHex(rig.softA);
    if (this.softboxB) this.softboxB.color.setHex(rig.softB);
    this.renderer.toneMappingExposure = rig.exposure;
  }

  private patchMaterialInPlace(
    mat: THREE.MeshPhysicalMaterial,
    obj: SceneObject3D,
    overrideHex?: string
  ): void {
    const preset = FINISH_PRESETS[obj.finish] ?? FINISH_PRESETS.ceramic;
    const hex = overrideHex || obj.color;
    const isNeon = obj.finish === 'neon' || obj.emissiveIntensity > 0.05;
    mat.color.set(hex);
    mat.metalness = obj.metalness;
    mat.roughness = Math.max(0.04, obj.roughness);
    mat.clearcoat = obj.clearcoat;
    mat.iridescence = obj.iridescence ?? preset.iridescence;
    mat.emissive.set(isNeon ? hex : '#000000');
    mat.emissiveIntensity = obj.emissiveIntensity;
  }

  private buildMaterial(obj: SceneObject3D, overrideHex?: string): THREE.MeshPhysicalMaterial {
    const preset = FINISH_PRESETS[obj.finish] ?? FINISH_PRESETS.ceramic;
    const hex = overrideHex || obj.color;
    const isGlass = obj.finish === 'glass';
    const isNeon = obj.finish === 'neon' || obj.emissiveIntensity > 0.05;
    const useBrushed = Boolean(obj.brushed && obj.metalness >= 0.45 && !isGlass);
    return new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(hex),
      metalness: obj.metalness,
      roughness: Math.max(0.04, obj.roughness),
      clearcoat: obj.clearcoat,
      clearcoatRoughness: 0.08,
      iridescence: obj.iridescence ?? preset.iridescence,
      iridescenceIOR: 1.35,
      transmission: isGlass ? preset.transmission ?? 0.82 : 0,
      ior: isGlass ? 1.56 : 1.5,
      thickness: isGlass ? 0.68 : 0,
      emissive: isNeon ? new THREE.Color(hex) : new THREE.Color(0x000000),
      emissiveIntensity: obj.emissiveIntensity,
      bumpMap: useBrushed ? this.brushedBumpTex : null,
      bumpScale: useBrushed ? 0.008 : 0,
      envMapIntensity: 1.08,
    });
  }

  private buildSideMaterial(obj: SceneObject3D, fallbackHex?: string): THREE.MeshPhysicalMaterial {
    const hex = obj.sideColor || fallbackHex || obj.color;
    if (obj.sideFinish && FINISH_PRESETS[obj.sideFinish]) {
      const fp = FINISH_PRESETS[obj.sideFinish];
      return this.buildMaterial(
        {
          ...obj,
          color: hex,
          finish: obj.sideFinish,
          metalness: fp.metalness,
          roughness: fp.roughness,
          clearcoat: fp.clearcoat,
          iridescence: fp.iridescence,
          emissiveIntensity: fp.emissiveIntensity,
          brushed: Boolean(fp.brushed),
        },
        hex
      );
    }
    return this.buildMaterial(obj, hex);
  }

  private resolveExtrudeBevel(obj: SceneObject3D): {
    bevelEnabled: boolean;
    bevelThickness: number;
    bevelSize: number;
    bevelSegments: number;
    bevelOffset: number;
  } {
    const profile = obj.bevelProfile ?? 'round';
    const thickness = obj.bevelThickness ?? 0.045;
    const size = obj.bevelSize ?? 0.03;
    const segs = obj.bevelSegments ?? 4;
    if (profile === 'sharp' || (thickness <= 0.003 && size <= 0.003)) {
      return {
        bevelEnabled: false,
        bevelThickness: 0,
        bevelSize: 0,
        bevelSegments: 1,
        bevelOffset: 0,
      };
    }
    if (profile === 'chamfer') {
      return {
        bevelEnabled: true,
        bevelThickness: Math.max(0.01, thickness),
        bevelSize: Math.max(0.01, size),
        bevelSegments: 1,
        bevelOffset: 0,
      };
    }
    if (profile === 'stepped') {
      return {
        bevelEnabled: true,
        bevelThickness: Math.max(0.018, thickness * 1.15),
        bevelSize: Math.max(0.015, size * 1.2),
        bevelSegments: 2,
        bevelOffset: Math.max(0.008, size * 0.45),
      };
    }
    return {
      bevelEnabled: true,
      bevelThickness: Math.max(0.006, thickness),
      bevelSize: Math.max(0.006, size),
      bevelSegments: Math.max(2, segs),
      bevelOffset: 0,
    };
  }

  private buildObjectMeshes(
    obj: SceneObject3D,
    showWireframe: boolean
  ): THREE.Object3D[] {
    const depth = obj.depth ?? 0.36;
    const bevel = this.resolveExtrudeBevel(obj);
    const frontMat = this.buildMaterial(obj);
    const hasSideOverride = Boolean(obj.sideColor || obj.sideFinish);
    const out: THREE.Object3D[] = [];

    const addMesh = (geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], zOffset = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.z = zOffset;
      m.castShadow = !this.isSoftwareGl;
      m.receiveShadow = !this.isSoftwareGl;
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
      applySculptDeform(geo, obj.curveArc ?? 0, obj.verticalArch ?? 0);
      const meshMat = hasSideOverride ? [frontMat, this.buildSideMaterial(obj)] : frontMat;
      addMesh(geo, meshMat);

      // Stepped profile adds a crisp raised inner ridge cap on the front face for luxury sculpted logos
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
        applySculptDeform(stepGeo, obj.curveArc ?? 0, obj.verticalArch ?? 0);
        addMesh(stepGeo, frontMat, depth * 0.44 + bevel.bevelThickness * 0.55);
      }
    };

    if (obj.kind === 'text') {
      const font = STUDIO3D_FONTS.find((f) => f.id === obj.fontId) ?? STUDIO3D_FONTS[0];
      const rawText = (obj.text ?? '').replace(/\r/g, '');
      const processed = obj.uppercase ? rawText.toUpperCase() : rawText;
      const lines = processed
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l.length > 0);
      const effectiveLines = lines.length > 0 ? lines.slice(0, 3) : ['3D'];
      const traced = textLinesToShapes(
        effectiveLines,
        { id: font.id, canvasFont: font.canvasFont },
        obj.letterSpacing ?? 0.04,
        1.02
      );
      buildExtrudedLogoMeshes(traced.shapes, 10);
      return out;
    }

    if (obj.kind === 'emblem' || obj.kind === 'svg') {
      const svgText =
        obj.kind === 'svg' && obj.customSvg
          ? obj.customSvg
          : STUDIO3D_EMBLEMS.find((e) => e.id === obj.emblemId)?.svg ?? STUDIO3D_EMBLEMS[0].svg;
      const traced = svgStringToShapes(svgText, 1.45);
      buildExtrudedLogoMeshes(traced.shapes, 12);
      return out;
    }

    const s = obj.shape ?? 'box';

    // Dual-material Logo Backing Plates (Solid Core + Parametric Metallic Outer Bezel Rim!)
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
          const rimMat = obj.sideFinish
            ? this.buildSideMaterial(obj, '#E5B84B')
            : this.buildMaterial(
                {
                  ...obj,
                  metalness: Math.max(0.82, obj.metalness),
                  roughness: Math.min(0.24, obj.roughness),
                },
                obj.sideColor || '#E5B84B'
              );
          addMesh(rimGeo, rimMat, rimRaise * 0.28);
        }
        return out;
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
        geo = new THREE.OctahedronGeometry(0.85, Math.max(0, Math.min(3, Math.round((obj.radialSegments ?? 0) / 12))));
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
    const finalMat = useDualMat ? [frontMat, this.buildSideMaterial(obj)] : frontMat;
    addMesh(geo, finalMat);
    return out;
  }

  public syncScene(objects: SceneObject3D[], env: SceneEnvConfig): void {
    this.applyEnvironment(env);

    const aliveIds = new Set(objects.map((o) => o.id));
    for (const [id, rec] of this.nodes.entries()) {
      if (!aliveIds.has(id)) {
        if (this.selectedIds.includes(id)) {
          this.transformControls.detach();
          this.transformHelper.visible = false;
          this.selectionHelper.visible = false;
        }
        this.sceneRoot.remove(rec.group);
        disposeObjectTree(rec.group);
        this.nodes.delete(id);
      }
    }

    for (const obj of objects) {
      const geoKey = JSON.stringify({
        kind: obj.kind,
        text: obj.text,
        uppercase: obj.uppercase,
        fontId: obj.fontId,
        letterSpacing: obj.letterSpacing,
        curveArc: obj.curveArc,
        verticalArch: obj.verticalArch,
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
        wire: env.showWireframe,
      });
      const matKey = JSON.stringify({
        color: obj.color,
        sideColor: obj.sideColor,
        sideFinish: obj.sideFinish,
        finish: obj.finish,
        metalness: obj.metalness,
        roughness: obj.roughness,
        clearcoat: obj.clearcoat,
        iridescence: obj.iridescence,
        emissiveIntensity: obj.emissiveIntensity,
        brushed: obj.brushed,
      });

      const matTopoKey = JSON.stringify({
        isGlass: obj.finish === 'glass',
        useBrushed: Boolean(obj.brushed && obj.metalness >= 0.45 && obj.finish !== 'glass'),
        hasSide: Boolean(obj.sideColor || obj.sideFinish),
        sideFinish: obj.sideFinish ?? '',
      });

      let rec = this.nodes.get(obj.id);
      if (!rec) {
        const group = new THREE.Group();
        group.userData.objectId = obj.id;
        this.sceneRoot.add(group);
        rec = { group, geoKey: '', matKey: '', matTopoKey: '' };
        this.nodes.set(obj.id, rec);
      }

      rec.group.userData.locked = obj.locked;
      rec.group.visible = obj.visible;

      if (rec.geoKey !== geoKey || rec.matKey !== matKey) {
        const isPlate = obj.kind === 'shape' && Boolean(obj.shape?.startsWith('plate-'));
        const isStepped = obj.bevelProfile === 'stepped';
        const firstChild = rec.group.children[0];
        const canPatchInPlace =
          rec.geoKey === geoKey &&
          rec.matTopoKey === matTopoKey &&
          !isPlate &&
          !isStepped &&
          !obj.sideFinish &&
          firstChild instanceof THREE.Mesh;

        if (canPatchInPlace) {
          const mesh = firstChild as THREE.Mesh;
          if (Array.isArray(mesh.material) && mesh.material.length >= 2) {
            this.patchMaterialInPlace(mesh.material[0] as THREE.MeshPhysicalMaterial, obj);
            this.patchMaterialInPlace(
              mesh.material[1] as THREE.MeshPhysicalMaterial,
              obj,
              obj.sideColor
            );
          } else if (mesh.material instanceof THREE.MeshPhysicalMaterial) {
            this.patchMaterialInPlace(mesh.material, obj);
          }
          rec.matKey = matKey;
        } else if (
          rec.geoKey === geoKey &&
          !isPlate &&
          !isStepped &&
          firstChild instanceof THREE.Mesh
        ) {
          const mesh = firstChild as THREE.Mesh;
          if (Array.isArray(mesh.material)) mesh.material.forEach((m) => m.dispose());
          else mesh.material?.dispose();
          const frontMat = this.buildMaterial(obj);
          const supportsDual =
            obj.kind === 'text' ||
            obj.kind === 'emblem' ||
            obj.kind === 'svg' ||
            obj.shape === 'star3d' ||
            obj.shape === 'arch';
          const useDual = supportsDual && Boolean(obj.sideColor || obj.sideFinish);
          mesh.material = useDual ? [frontMat, this.buildSideMaterial(obj)] : frontMat;
          rec.matKey = matKey;
          rec.matTopoKey = matTopoKey;
        } else {
          disposeObjectTree(rec.group);
          rec.group.clear();
          const meshes = this.buildObjectMeshes(obj, env.showWireframe);
          for (const m of meshes) rec.group.add(m);
          rec.geoKey = geoKey;
          rec.matKey = matKey;
          rec.matTopoKey = matTopoKey;
        }
      }

      if (!(this.isDraggingGizmo && this.selectedIds.includes(obj.id))) {
        rec.group.position.set(obj.position[0], obj.position[1], obj.position[2]);
        rec.group.rotation.set(
          obj.rotation[0] * DEG2RAD,
          obj.rotation[1] * DEG2RAD,
          obj.rotation[2] * DEG2RAD
        );
        rec.group.scale.set(obj.scale[0], obj.scale[1], obj.scale[2]);
      }
    }

    this.syncSelectionGizmo();
    this.requestRender();
  }

  public async capturePngBlob(options: { transparent: boolean; scale?: number }): Promise<Blob> {
    const prevBg = this.scene.background;
    const prevGrid = this.gridHelper.visible;
    const prevFloor = this.shadowFloor.visible;
    const prevSel = this.selectionHelper.visible;
    const prevGizmo = this.transformHelper.visible;
    const prevDpr = this.renderer.getPixelRatio();

    this.selectionHelper.visible = false;
    this.transformHelper.visible = false;
    if (options.transparent) {
      this.scene.background = null;
      this.gridHelper.visible = false;
      this.shadowFloor.visible = false;
      this.renderer.setClearColor(0x000000, 0);
    }

    if (options.scale && !this.isSoftwareGl) {
      this.renderer.setPixelRatio(Math.min(2.5, options.scale));
      this.renderer.setSize(
        Math.max(100, this.container.clientWidth),
        Math.max(100, this.container.clientHeight),
        false
      );
    }

    this.renderer.render(this.scene, this.camera);
    const src = this.renderer.domElement;
    let outCanvas: HTMLCanvasElement = src;

    if (options.transparent) {
      const crop = document.createElement('canvas');
      crop.width = src.width;
      crop.height = src.height;
      const ctx = crop.getContext('2d', { willReadFrequently: true });
      if (ctx) {
        ctx.drawImage(src, 0, 0);
        const data = ctx.getImageData(0, 0, src.width, src.height).data;
        let minX = src.width;
        let minY = src.height;
        let maxX = 0;
        let maxY = 0;
        for (let y = 0; y < src.height; y += 2) {
          for (let x = 0; x < src.width; x += 2) {
            if (data[(y * src.width + x) * 4 + 3] > 10) {
              if (x < minX) minX = x;
              if (y < minY) minY = y;
              if (x > maxX) maxX = x;
              if (y > maxY) maxY = y;
            }
          }
        }
        if (maxX > minX && maxY > minY) {
          const pad = Math.round(Math.min(src.width, src.height) * 0.045);
          const sx = Math.max(0, minX - pad);
          const sy = Math.max(0, minY - pad);
          const sw = Math.min(src.width - sx, maxX - minX + pad * 2);
          const sh = Math.min(src.height - sy, maxY - minY + pad * 2);
          const trimmed = document.createElement('canvas');
          trimmed.width = sw;
          trimmed.height = sh;
          const tCtx = trimmed.getContext('2d');
          if (tCtx) {
            tCtx.drawImage(crop, sx, sy, sw, sh, 0, 0, sw, sh);
            outCanvas = trimmed;
          }
        }
      }
    }

    if (options.scale && !this.isSoftwareGl) {
      this.renderer.setPixelRatio(prevDpr);
      this.renderer.setSize(
        Math.max(100, this.container.clientWidth),
        Math.max(100, this.container.clientHeight),
        false
      );
    }

    this.scene.background = prevBg;
    this.gridHelper.visible = prevGrid;
    this.shadowFloor.visible = prevFloor;
    this.selectionHelper.visible = prevSel;
    this.transformHelper.visible = prevGizmo;
    this.requestRender();

    return new Promise<Blob>((resolve, reject) => {
      outCanvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Failed to render 3D PNG'));
      }, 'image/png');
    });
  }

  public exportGlbBlob(): Promise<Blob> {
    return new Promise((resolve, reject) => {
      const exporter = new GLTFExporter();
      exporter.parse(
        this.sceneRoot,
        (result) => {
          if (result instanceof ArrayBuffer) {
            resolve(new Blob([result], { type: 'model/gltf-binary' }));
          } else {
            resolve(new Blob([JSON.stringify(result)], { type: 'application/json' }));
          }
        },
        (err) => reject(err instanceof Error ? err : new Error('GLB export failed')),
        { binary: true }
      );
    });
  }

  private handleResize(): void {
    if (this.disposed) return;
    const width = Math.max(100, this.container.clientWidth);
    const height = Math.max(100, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    this.requestRender();
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  public requestRender(): void {
    if (this.disposed) return;
    if (this.renderBusy) {
      this.renderDirty = true;
      return;
    }
    this.renderBusy = true;
    this.frameId = requestAnimationFrame(() => {
      if (this.disposed) return;
      this.renderDirty = false;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTime) / 1000));
      this.lastFrameTime = now;

      let needsMore = false;

      if (this.cameraTransitionActive) {
        this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _camGoalPos.x, 8, dt);
        this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _camGoalPos.y, 8, dt);
        this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _camGoalPos.z, 8, dt);
        this.controls.target.x = THREE.MathUtils.damp(this.controls.target.x, _camGoalTarget.x, 8, dt);
        this.controls.target.y = THREE.MathUtils.damp(this.controls.target.y, _camGoalTarget.y, 8, dt);
        this.controls.target.z = THREE.MathUtils.damp(this.controls.target.z, _camGoalTarget.z, 8, dt);
        if (
          this.camera.position.distanceToSquared(_camGoalPos) < 0.0004 &&
          this.controls.target.distanceToSquared(_camGoalTarget) < 0.0004
        ) {
          this.camera.position.copy(_camGoalPos);
          this.controls.target.copy(_camGoalTarget);
          this.cameraTransitionActive = false;
        } else {
          needsMore = true;
        }
      }

      if (this.autoSpin && !this.isDraggingGizmo) {
        this.sceneRoot.rotation.y += dt * 0.45;
        needsMore = true;
      }

      const controlsChanged = this.controls.update();
      if (controlsChanged && this.controls.enableDamping) {
        needsMore = true;
      }

      this.renderer.render(this.scene, this.camera);

      // Update floating quick-bar anchor only when it moved noticeably (>1.5px) or toggled visibility
      if (this.callbacks.onSelectionScreenChange) {
        const anchor = this.getSelectionTopAnchor();
        const prev = this.lastAnchorEmit;
        if (!anchor) {
          if (prev.visible) {
            this.lastAnchorEmit = { x: -9999, y: -9999, visible: false };
            this.callbacks.onSelectionScreenChange(null);
          }
        } else if (
          anchor.visible !== prev.visible ||
          Math.abs(anchor.x - prev.x) > 1.5 ||
          Math.abs(anchor.y - prev.y) > 1.5
        ) {
          this.lastAnchorEmit = { x: anchor.x, y: anchor.y, visible: anchor.visible };
          this.callbacks.onSelectionScreenChange(anchor);
        }
      }

      const finish = () => {
        this.renderBusy = false;
        if (this.disposed) return;
        if (this.renderDirty || needsMore) this.requestRender();
      };

      if (this.isSoftwareGl) this.afterDraw(finish);
      else finish();
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.resizeObserver.disconnect();
    this.transformControls.detach();
    this.transformControls.dispose();
    this.controls.dispose();

    const canvas = this.renderer.domElement;
    canvas.removeEventListener('pointerdown', this.handlePointerDown);
    canvas.removeEventListener('pointerup', this.handlePointerUp);
    canvas.removeEventListener('dblclick', this.handleDoubleClick);
    canvas.removeEventListener('contextmenu', this.handleContextMenu);
    canvas.removeEventListener('webglcontextlost', this.handleContextLost);
    canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);

    this.nodes.forEach((rec) => disposeObjectTree(rec.group));
    this.nodes.clear();
    this.gridHelper.geometry.dispose();
    this.shadowFloor.geometry.dispose();
    (this.shadowFloor.material as THREE.Material).dispose();
    this.selectionHelper.dispose();
    this.envTexture?.dispose();
    this.brushedBumpTex.dispose();
    this.renderer.dispose();
  }
}
