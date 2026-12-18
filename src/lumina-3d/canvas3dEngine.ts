import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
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
const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

const CAMERA_VIEWS: Record<
  CameraViewId,
  { pos: [number, number, number]; target: [number, number, number] }
> = {
  hero: { pos: [2.6, 2.35, 6.8], target: [0, 1.0, 0] },
  front: { pos: [0, 1.1, 7.2], target: [0, 1.0, 0] },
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
    exposure: 1.08,
  },
  warm: {
    keyColor: 0xfff1dc,
    keyInt: 2.4,
    keyPos: [6.0, 7.5, 5.5] as [number, number, number],
    hemiSky: 0xfef3c7,
    hemiGround: 0x94a3b8,
    hemiInt: 0.85,
    rimColor: 0xfde68a,
    rimInt: 1.05,
    rimPos: [-5.0, 4.0, -5.5] as [number, number, number],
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
    rimInt: 1.25,
    rimPos: [-5.5, 4.5, -5.0] as [number, number, number],
    exposure: 1.1,
  },
  dramatic: {
    keyColor: 0xffffff,
    keyInt: 2.8,
    keyPos: [6.5, 6.0, 4.2] as [number, number, number],
    hemiSky: 0x94a3b8,
    hemiGround: 0x1e293b,
    hemiInt: 0.5,
    rimColor: 0x38bdf8,
    rimInt: 1.65,
    rimPos: [-6.0, 4.5, -4.5] as [number, number, number],
    exposure: 1.15,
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

function applyCurveArc(geo: THREE.BufferGeometry, arcStrength: number): void {
  if (Math.abs(arcStrength) < 0.004) return;
  const pos = geo.attributes.position;
  if (!pos) return;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const angle = x * arcStrength * 0.35;
    const radius = 1 / (Math.abs(arcStrength * 0.35) + 1e-4);
    const sign = Math.sign(arcStrength);
    const r = radius + sign * z;
    pos.setX(i, Math.sin(angle) * r * sign);
    pos.setZ(i, (Math.cos(angle) * r - radius) * sign);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
}

function disposeObjectTree(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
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
  return 'shield-crest';
}

interface NodeRecord {
  group: THREE.Group;
  geoKey: string;
  matKey: string;
}

export interface Canvas3DEngineCallbacks {
  onSelectObject?: (id: string | null) => void;
  onTransformCommit?: (
    id: string,
    transform: {
      position: [number, number, number];
      rotation: [number, number, number];
      scale: [number, number, number];
    }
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
  private isSoftwareGl: boolean;
  private reducedMotion: boolean;

  private sceneRoot: THREE.Group;
  private nodes = new Map<string, NodeRecord>();

  private keyLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private rimLight: THREE.DirectionalLight;

  private gridHelper: THREE.GridHelper;
  private shadowFloor: THREE.Mesh;
  private selectionHelper: THREE.Box3Helper;

  private selectedId: string | null = null;
  private toolMode: TransformToolMode = 'select';
  private isDarkTheme = false;
  private lastEnv: SceneEnvConfig = {
    backdrop: 'auto',
    lighting: 'studio',
    showGrid: true,
    showFloor: true,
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

    // OrbitControls
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 2.0;
    this.controls.maxDistance = 28;
    this.controls.maxPolarAngle = Math.PI * 0.85;
    this.controls.target.set(...CAMERA_VIEWS.hero.target);
    this.controls.addEventListener('start', () => {
      this.cameraTransitionActive = false;
    });
    this.controls.addEventListener('change', () => this.requestRender());

    // 3D TransformControls gizmo (Three.js r187 uses .getHelper())
    this.transformControls = new TransformControls(this.camera, canvas);
    this.transformControls.setSize(0.72);
    this.transformHelper = this.transformControls.getHelper();
    this.transformHelper.visible = false;
    this.scene.add(this.transformHelper);

    this.transformControls.addEventListener('dragging-changed', (event) => {
      const dragging = Boolean((event as { value?: unknown }).value);
      this.isDraggingGizmo = dragging;
      this.controls.enabled = !dragging;
      if (!dragging && this.selectedId) {
        const rec = this.nodes.get(this.selectedId);
        if (rec) {
          this.updateSelectionHelper();
          this.callbacks.onTransformCommit?.(this.selectedId, {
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
      this.requestRender();
    });
    this.transformControls.addEventListener('change', () => {
      this.updateSelectionHelper();
      this.requestRender();
    });

    // Studio 3-point lights
    this.keyLight = new THREE.DirectionalLight(0xffffff, 2.2);
    this.keyLight.position.set(5.5, 8.5, 6.5);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.near = 1;
    this.keyLight.shadow.camera.far = 30;
    const d = 8;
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

    // Architectural canvas floor & subtle grid (rebuilt when theme changes)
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

    // Pointer listeners for click-to-select
    canvas.addEventListener('pointerdown', this.handlePointerDown);
    canvas.addEventListener('pointerup', this.handlePointerUp);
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

  private handlePointerDown = (e: PointerEvent): void => {
    if (e.button !== 0) return;
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (e.button !== 0) return;
    if (this.isDraggingGizmo || this.toolMode === 'orbit') return;
    const dx = e.clientX - this.pointerDownPos.x;
    const dy = e.clientY - this.pointerDownPos.y;
    if (Math.hypot(dx, dy) > 5) return; // Was an orbit drag, not a click

    const rect = this.renderer.domElement.getBoundingClientRect();
    _pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    _pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    _raycaster.setFromCamera(_pointerNdc, this.camera);

    const targets: THREE.Object3D[] = [];
    this.nodes.forEach((rec) => {
      if (rec.group.visible) targets.push(rec.group);
    });
    const hits = _raycaster.intersectObjects(targets, true);
    if (hits.length > 0) {
      let cur: THREE.Object3D | null = hits[0].object;
      while (cur && !cur.userData.objectId) {
        cur = cur.parent;
      }
      const hitId = (cur?.userData.objectId as string | undefined) ?? null;
      this.callbacks.onSelectObject?.(hitId);
    } else {
      this.callbacks.onSelectObject?.(null);
    }
  };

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

  public setSelectedObject(id: string | null): void {
    this.selectedId = id;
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
    if (!this.selectedId || this.toolMode === 'orbit') {
      this.transformControls.detach();
      this.transformHelper.visible = false;
      this.selectionHelper.visible = false;
      return;
    }
    const rec = this.nodes.get(this.selectedId);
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
      const gizmoMode: 'translate' | 'rotate' | 'scale' =
        this.toolMode === 'rotate'
          ? 'rotate'
          : this.toolMode === 'scale'
            ? 'scale'
            : 'translate';
      this.transformControls.setMode(gizmoMode);
      this.transformControls.attach(rec.group);
      this.transformHelper.visible = true;
    }
    this.updateSelectionHelper();
  }

  private updateSelectionHelper(): void {
    if (!this.selectedId) {
      this.selectionHelper.visible = false;
      return;
    }
    const rec = this.nodes.get(this.selectedId);
    if (!rec || !rec.group.visible) {
      this.selectionHelper.visible = false;
      return;
    }
    rec.group.updateMatrixWorld(true);
    _selBox.setFromObject(rec.group);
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
    this.autoSpin = env.autoSpin && !this.isSoftwareGl && !this.reducedMotion;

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

    // Update grid colors cleanly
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

    // Lighting rig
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
    this.renderer.toneMappingExposure = rig.exposure;
  }

  private buildMaterial(obj: SceneObject3D, overrideHex?: string): THREE.MeshPhysicalMaterial {
    const preset = FINISH_PRESETS[obj.finish] ?? FINISH_PRESETS.ceramic;
    const hex = overrideHex || obj.color;
    const isGlass = obj.finish === 'glass';
    const isNeon = obj.finish === 'neon' || obj.emissiveIntensity > 0.05;
    return new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(hex),
      metalness: obj.metalness,
      roughness: Math.max(0.04, obj.roughness),
      clearcoat: obj.clearcoat,
      clearcoatRoughness: 0.1,
      transmission: isGlass ? preset.transmission ?? 0.78 : 0,
      ior: isGlass ? 1.55 : 1.5,
      thickness: isGlass ? 0.65 : 0,
      emissive: isNeon ? new THREE.Color(hex) : new THREE.Color(0x000000),
      emissiveIntensity: obj.emissiveIntensity,
      envMapIntensity: 1.05,
    });
  }

  private buildObjectGeometry(obj: SceneObject3D): THREE.BufferGeometry {
    const depth = obj.depth ?? 0.36;
    const bevelThickness = obj.bevelThickness ?? 0.045;
    const bevelSize = obj.bevelSize ?? 0.03;
    const bevelSegments = obj.bevelSegments ?? 4;

    if (obj.kind === 'text') {
      const font = STUDIO3D_FONTS.find((f) => f.id === obj.fontId) ?? STUDIO3D_FONTS[0];
      const textVal = (obj.text ?? 'LUMINA').trim() || '3D';
      const traced = textLinesToShapes(
        [textVal],
        { id: font.id, canvasFont: font.canvasFont },
        obj.letterSpacing ?? 0.04,
        1.05
      );
      if (traced.shapes.length > 0) {
        const geo = new THREE.ExtrudeGeometry(traced.shapes, {
          depth,
          bevelEnabled: bevelThickness > 0.004 && bevelSize > 0.004,
          bevelThickness,
          bevelSize,
          bevelSegments,
          curveSegments: 10,
        });
        geo.center();
        if (obj.curveArc) applyCurveArc(geo, obj.curveArc);
        return geo;
      }
      return new RoundedBoxGeometry(1.4, 0.8, depth, 4, 0.08);
    }

    if (obj.kind === 'emblem' || obj.kind === 'svg') {
      const svgText =
        obj.kind === 'svg' && obj.customSvg
          ? obj.customSvg
          : STUDIO3D_EMBLEMS.find((e) => e.id === obj.emblemId)?.svg ?? STUDIO3D_EMBLEMS[0].svg;
      const traced = svgStringToShapes(svgText, 1.45);
      if (traced.shapes.length > 0) {
        const geo = new THREE.ExtrudeGeometry(traced.shapes, {
          depth,
          bevelEnabled: bevelThickness > 0.004 && bevelSize > 0.004,
          bevelThickness,
          bevelSize,
          bevelSegments,
          curveSegments: 12,
        });
        geo.center();
        return geo;
      }
      return new RoundedBoxGeometry(1.2, 1.2, depth, 4, 0.08);
    }

    // 3D Shapes
    const s = obj.shape ?? 'box';
    switch (s) {
      case 'sphere':
        return new THREE.SphereGeometry(0.75, 36, 28);
      case 'cylinder':
        return new THREE.CylinderGeometry(0.68, 0.68, 1.35, 36);
      case 'cone':
        return new THREE.ConeGeometry(0.75, 1.45, 36);
      case 'torus':
        return new THREE.TorusGeometry(0.82, 0.22, 24, 56);
      case 'torusKnot':
        return new THREE.TorusKnotGeometry(0.62, 0.2, 96, 20);
      case 'octahedron':
        return new THREE.OctahedronGeometry(0.85, 0);
      case 'prism':
        return new THREE.CylinderGeometry(0.76, 0.76, 1.25, 6);
      case 'capsule':
        return new THREE.CapsuleGeometry(0.48, 0.72, 12, 24);
      case 'plate-square':
      case 'plate-circle':
      case 'plate-hex':
      case 'plate-shield': {
        const built = buildBackingPlateGeometryShapes(plateShapeMap(s), 1.0, 1.0);
        if (built) {
          const geo = new THREE.ExtrudeGeometry(built.body, {
            depth: Math.max(0.14, depth),
            bevelEnabled: true,
            bevelThickness: 0.04,
            bevelSize: 0.035,
            bevelSegments: 4,
            curveSegments: 24,
          });
          geo.center();
          geo.scale(0.52, 0.52, 1);
          return geo;
        }
        return new RoundedBoxGeometry(1.8, 1.8, 0.24, 4, 0.14);
      }
      case 'box':
      default:
        return new RoundedBoxGeometry(1.18, 1.18, 1.18, 4, 0.14);
    }
  }

  public syncScene(objects: SceneObject3D[], env: SceneEnvConfig): void {
    this.applyEnvironment(env);

    const aliveIds = new Set(objects.map((o) => o.id));
    for (const [id, rec] of this.nodes.entries()) {
      if (!aliveIds.has(id)) {
        if (this.selectedId === id) {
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
        fontId: obj.fontId,
        letterSpacing: obj.letterSpacing,
        curveArc: obj.curveArc,
        emblemId: obj.emblemId,
        customSvgLen: obj.customSvg?.length ?? 0,
        shape: obj.shape,
        depth: obj.depth,
        bevelThickness: obj.bevelThickness,
        bevelSize: obj.bevelSize,
        bevelSegments: obj.bevelSegments,
      });
      const matKey = JSON.stringify({
        color: obj.color,
        sideColor: obj.sideColor,
        finish: obj.finish,
        metalness: obj.metalness,
        roughness: obj.roughness,
        clearcoat: obj.clearcoat,
        emissiveIntensity: obj.emissiveIntensity,
      });

      let rec = this.nodes.get(obj.id);
      if (!rec) {
        const group = new THREE.Group();
        group.userData.objectId = obj.id;
        this.sceneRoot.add(group);
        rec = { group, geoKey: '', matKey: '' };
        this.nodes.set(obj.id, rec);
      }

      rec.group.userData.locked = obj.locked;
      rec.group.visible = obj.visible;

      // Update geometry or material incrementally
      if (rec.geoKey !== geoKey) {
        disposeObjectTree(rec.group);
        rec.group.clear();

        const geo = this.buildObjectGeometry(obj);
        const frontMat = this.buildMaterial(obj);
        const useDual =
          (obj.kind === 'text' || obj.kind === 'emblem' || obj.kind === 'svg') &&
          Boolean(obj.sideColor);
        const meshMat = useDual ? [frontMat, this.buildMaterial(obj, obj.sideColor)] : frontMat;
        const mesh = new THREE.Mesh(geo, meshMat);
        mesh.castShadow = !this.isSoftwareGl;
        mesh.receiveShadow = !this.isSoftwareGl;
        mesh.userData.objectId = obj.id;
        rec.group.add(mesh);
        rec.geoKey = geoKey;
        rec.matKey = matKey;
      } else if (rec.matKey !== matKey) {
        const mesh = rec.group.children[0] as THREE.Mesh | undefined;
        if (mesh) {
          if (Array.isArray(mesh.material)) mesh.material.forEach((m) => m.dispose());
          else mesh.material?.dispose();
          const frontMat = this.buildMaterial(obj);
          const useDual =
            (obj.kind === 'text' || obj.kind === 'emblem' || obj.kind === 'svg') &&
            Boolean(obj.sideColor);
          mesh.material = useDual ? [frontMat, this.buildMaterial(obj, obj.sideColor)] : frontMat;
        }
        rec.matKey = matKey;
      }

      // Apply transform unless user is actively dragging this exact object's gizmo
      if (!(this.isDraggingGizmo && this.selectedId === obj.id)) {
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

  public async capturePngBlob(options: { transparent: boolean }): Promise<Blob> {
    const prevBg = this.scene.background;
    const prevGrid = this.gridHelper.visible;
    const prevFloor = this.shadowFloor.visible;
    const prevSel = this.selectionHelper.visible;
    const prevGizmo = this.transformHelper.visible;

    this.selectionHelper.visible = false;
    this.transformHelper.visible = false;
    if (options.transparent) {
      this.scene.background = null;
      this.gridHelper.visible = false;
      this.shadowFloor.visible = false;
      this.renderer.setClearColor(0x000000, 0);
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
    canvas.removeEventListener('webglcontextlost', this.handleContextLost);
    canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);

    this.nodes.forEach((rec) => disposeObjectTree(rec.group));
    this.nodes.clear();
    this.gridHelper.geometry.dispose();
    this.shadowFloor.geometry.dispose();
    (this.shadowFloor.material as THREE.Material).dispose();
    this.selectionHelper.dispose();
    this.envTexture?.dispose();
    this.renderer.dispose();
  }
}
