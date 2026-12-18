import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import type { DrawElement } from '../types/draw';
import {
  buildBackingPlateGeometryShapes,
  drawElementsToShapes,
  svgStringToShapes,
  textToShapes,
} from './contourTracer';
import {
  LIGHTING_PRESETS,
  MATERIAL_PRESETS,
  STUDIO3D_EMBLEMS,
  STUDIO3D_FONTS,
} from './emblems3d';
import type {
  Studio3DBackdropId,
  Studio3DCameraPresetId,
  Studio3DConfig,
  Studio3DMaterialPresetId,
} from './types3d';

// Pre-allocated math helpers at module scope (zero GC in render loop)
const _camGoalPos = new THREE.Vector3();
const _camGoalTarget = new THREE.Vector3();
const _box3 = new THREE.Box3();
const _sizeVec = new THREE.Vector3();

const CAMERA_PRESETS: Record<
  Studio3DCameraPresetId,
  { pos: [number, number, number]; target: [number, number, number] }
> = {
  hero: { pos: [2.2, 1.35, 6.4], target: [0, 0.15, 0] },
  front: { pos: [0, 0.2, 6.9], target: [0, 0.15, 0] },
  bevel: { pos: [4.6, 1.55, 3.8], target: [0, 0.15, 0.1] },
  'top-iso': { pos: [3.8, 4.9, 5.2], target: [0, 0.05, 0] },
  'low-angle': { pos: [-2.1, -0.55, 5.8], target: [0, 0.35, 0] },
};

const BACKDROP_COLORS: Record<Studio3DBackdropId, { bg: number | null; floor: number; fog: number }> = {
  obsidian: { bg: 0x0b0e14, floor: 0x10141f, fog: 0x0b0e14 },
  slate: { bg: 0x181e2c, floor: 0x1f2738, fog: 0x181e2c },
  midnight: { bg: 0x081124, floor: 0x0d1933, fog: 0x081124 },
  'studio-light': { bg: 0xedf1f7, floor: 0xe3e8f0, fog: 0xedf1f7 },
  transparent: { bg: null, floor: 0x161b26, fog: 0x0b0e14 },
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

/**
 * Generates a procedural anisotropic brushed-metal roughness/bump texture in code (zero 404s).
 */
function createBrushedMetalBumpTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, 256, 256);
    // Fine horizontal brushed grain lines
    for (let y = 0; y < 256; y++) {
      const shade = 112 + Math.floor((Math.sin(y * 1.7) * 0.5 + 0.5) * 32 + ((y * 37) % 19));
      ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
      ctx.fillRect(0, y, 256, 1);
    }
    for (let i = 0; i < 420; i++) {
      const x = (i * 73) % 256;
      const y = (i * 197) % 256;
      const len = 24 + ((i * 29) % 80);
      const bright = i % 2 === 0 ? 158 : 96;
      ctx.fillStyle = `rgba(${bright},${bright},${bright},0.22)`;
      ctx.fillRect(x, y, len, 1);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Soft radial studio contact shadow texture for grounding the 3D logo above the floor.
 */
function createContactShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(128, 128, 10, 128, 128, 124);
    g.addColorStop(0, 'rgba(0, 0, 0, 0.65)');
    g.addColorStop(0.45, 'rgba(0, 0, 0, 0.28)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Gently curves an extruded geometry along a cylindrical arc (horizontal wrap).
 */
function applyCylindricalBend(geo: THREE.BufferGeometry, arcStrength: number): void {
  if (Math.abs(arcStrength) < 0.005) return;
  const pos = geo.attributes.position;
  if (!pos) return;
  const radius = 5.2 / arcStrength;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const theta = x / radius;
    const r = radius - z;
    const nx = Math.sin(theta) * r;
    const nz = radius - Math.cos(theta) * r;
    pos.setXYZ(i, nx, y, nz);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
}

export interface Studio3DEngineStats {
  triangles: number;
  parts: number;
  isSoftwareGl: boolean;
}

export class Lumina3DStudioEngine {
  private container: HTMLElement;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;

  private envTexture: THREE.Texture | null = null;
  private brushedBumpTex: THREE.CanvasTexture;
  private contactShadowTex: THREE.CanvasTexture;

  // Stage & Lights
  private keyLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private rimLight: THREE.DirectionalLight;
  private softboxA: THREE.RectAreaLight | null = null;
  private softboxB: THREE.RectAreaLight | null = null;
  private lightRigGroup: THREE.Group;
  private floorGroup: THREE.Group;
  private floorMesh: THREE.Mesh;
  private contactShadowMesh: THREE.Mesh;

  // Logo composite hierarchy
  private logoRoot: THREE.Group;
  private plateLayer: THREE.Group;
  private emblemLayer: THREE.Group;
  private textLayer: THREE.Group;
  private subtitleLayer: THREE.Group;
  private wireframeOverlayGroup: THREE.Group;

  // Smooth damping targets
  private targetExplode = 0;
  private currentExplode = 0;
  private basePlateZ = -0.35;
  private baseEmblemZ = 0.06;
  private baseTextZ = 0.0;
  private baseSubZ = 0.02;

  private cameraTransitionActive = false;
  private autoTurntable = false;
  private reducedMotion = false;

  // On-demand coalesced rendering + software WebGL fence pacing
  private frameId = 0;
  private renderBusy = false;
  private renderDirty = false;
  private disposed = false;
  private lastFrameTime = performance.now();
  private resizeObserver: ResizeObserver;
  private onContextLostCb?: () => void;
  private onContextRestoredCb?: () => void;

  private lastGeometryKey = '';
  private currentConfig: Studio3DConfig | null = null;
  private canvasElements: DrawElement[] = [];

  constructor(
    container: HTMLElement,
    opts?: { onContextLost?: () => void; onContextRestored?: () => void }
  ) {
    this.container = container;
    this.onContextLostCb = opts?.onContextLost;
    this.onContextRestoredCb = opts?.onContextRestored;
    this.isSoftwareGl = detectSoftwareGl();
    this.reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const width = Math.max(320, container.clientWidth || 800);
    const height = Math.max(240, container.clientHeight || 520);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 120);
    this.camera.position.set(...CAMERA_PRESETS.hero.pos);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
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

    canvas.addEventListener('webglcontextlost', this.handleContextLost, false);
    canvas.addEventListener('webglcontextrestored', this.handleContextRestored, false);

    // Mandatory Studio Environment Reflection on EVERY device
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envTexture = pmrem.fromScene(roomEnv, 0.04).texture;
    this.scene.environment = this.envTexture;
    roomEnv.dispose();
    pmrem.dispose();

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.brushedBumpTex = createBrushedMetalBumpTexture(maxAniso);
    this.contactShadowTex = createContactShadowTexture();

    // OrbitControls
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.07;
    this.controls.minDistance = 2.4;
    this.controls.maxDistance = 16;
    this.controls.maxPolarAngle = Math.PI * 0.82;
    this.controls.target.set(...CAMERA_PRESETS.hero.target);
    this.controls.addEventListener('start', () => {
      this.cameraTransitionActive = false;
    });
    this.controls.addEventListener('change', () => {
      this.requestRender();
    });

    // 3-Point Studio Lighting Rig
    this.keyLight = new THREE.DirectionalLight(0xfff4e4, 2.3);
    this.keyLight.position.set(5.5, 6.5, 6.0);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.near = 1;
    this.keyLight.shadow.camera.far = 26;
    const d = 6.2;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.02;
    this.scene.add(this.keyLight);

    this.hemiLight = new THREE.HemisphereLight(0xb8d4ff, 0x242938, 0.95);
    this.scene.add(this.hemiLight);

    this.rimLight = new THREE.DirectionalLight(0x7cc4fa, 1.8);
    this.rimLight.position.set(-5.5, 4.2, -5.5);
    this.scene.add(this.rimLight);

    // Studio Softboxes (RectAreaLight) for elongated metallic highlights on GPU
    if (!this.isSoftwareGl) {
      RectAreaLightUniformsLib.init();
      this.softboxA = new THREE.RectAreaLight(0xffffff, 4.2, 6.5, 2.4);
      this.softboxA.position.set(0, 5.2, 3.2);
      this.softboxA.lookAt(0, 0.2, 0);
      this.scene.add(this.softboxA);

      this.softboxB = new THREE.RectAreaLight(0xcfe4ff, 2.8, 3.8, 4.5);
      this.softboxB.position.set(-5.2, 2.4, 2.2);
      this.softboxB.lookAt(0, 0.2, 0);
      this.scene.add(this.softboxB);
    }

    // Visual 3-Point Light Rig educational gizmo group (toggleable in Lighting & Learn 3D)
    this.lightRigGroup = this.buildLightRigVisuals();
    this.lightRigGroup.visible = false;
    this.scene.add(this.lightRigGroup);

    // Grounded Reflective Studio Floor + Soft Contact Shadow Plane
    this.floorGroup = new THREE.Group();
    const floorGeo = new THREE.CircleGeometry(28, 64);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x10141f,
      metalness: 0.28,
      roughness: 0.42,
      envMapIntensity: 0.75,
    });
    this.floorMesh = new THREE.Mesh(floorGeo, floorMat);
    this.floorMesh.rotation.x = -Math.PI / 2;
    this.floorMesh.position.y = -1.75;
    this.floorMesh.receiveShadow = !this.isSoftwareGl;
    this.floorGroup.add(this.floorMesh);

    // Subtle concentric studio turntable ring on the floor (offset +0.025 on Y to prevent Z-fighting)
    const ringGeo = new THREE.RingGeometry(2.75, 2.79, 72);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x64748b,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const floorRing = new THREE.Mesh(ringGeo, ringMat);
    floorRing.rotation.x = -Math.PI / 2;
    floorRing.position.y = -1.725;
    this.floorGroup.add(floorRing);

    const shadowGeo = new THREE.PlaneGeometry(7.2, 3.4);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: this.contactShadowTex,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });
    this.contactShadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
    this.contactShadowMesh.rotation.x = -Math.PI / 2;
    this.contactShadowMesh.position.y = -1.71;
    this.floorGroup.add(this.contactShadowMesh);
    this.scene.add(this.floorGroup);

    // Composite 3D Logo Hierarchy
    this.logoRoot = new THREE.Group();
    this.logoRoot.name = 'Lumina3DLogo';
    this.plateLayer = new THREE.Group();
    this.plateLayer.name = 'BackingPlateLayer';
    this.emblemLayer = new THREE.Group();
    this.emblemLayer.name = 'EmblemLayer';
    this.textLayer = new THREE.Group();
    this.textLayer.name = 'PrimaryTextLayer';
    this.subtitleLayer = new THREE.Group();
    this.subtitleLayer.name = 'SubtitleLayer';
    this.wireframeOverlayGroup = new THREE.Group();
    this.wireframeOverlayGroup.name = 'WireframeInspector';

    this.logoRoot.add(
      this.plateLayer,
      this.emblemLayer,
      this.textLayer,
      this.subtitleLayer,
      this.wireframeOverlayGroup
    );
    this.scene.add(this.logoRoot);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);
  }

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    this.onContextLostCb?.();
  };

  private handleContextRestored = () => {
    this.onContextRestoredCb?.();
    this.requestRender();
  };

  private buildLightRigVisuals(): THREE.Group {
    const group = new THREE.Group();
    const makeLightNode = (
      name: string,
      colorHex: number,
      pos: [number, number, number]
    ): THREE.Group => {
      const node = new THREE.Group();
      node.name = name;
      node.position.set(...pos);

      const housing = new THREE.Mesh(
        new THREE.BoxGeometry(0.68, 0.42, 0.16),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.6 })
      );
      const panel = new THREE.Mesh(
        new THREE.PlaneGeometry(0.58, 0.34),
        new THREE.MeshBasicMaterial({ color: colorHex, side: THREE.DoubleSide })
      );
      panel.position.z = 0.09;

      const beam = new THREE.Mesh(
        new THREE.ConeGeometry(0.85, 2.2, 16, 1, true),
        new THREE.MeshBasicMaterial({
          color: colorHex,
          transparent: true,
          opacity: 0.12,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      beam.rotation.x = -Math.PI / 2;
      beam.position.z = 1.2;

      node.add(housing, panel, beam);
      node.lookAt(0, 0.2, 0);
      return node;
    };

    group.add(makeLightNode('KeyLightMarker', 0xfde68a, [4.2, 4.4, 4.2]));
    group.add(makeLightNode('FillLightMarker', 0x93c5fd, [-4.3, 2.8, 3.6]));
    group.add(makeLightNode('RimLightMarker', 0x38bdf8, [-3.8, 3.2, -4.0]));
    return group;
  }

  private buildMaterial(
    presetId: Studio3DMaterialPresetId,
    colorOverride: string,
    customOverrides?: {
      metalness?: number;
      roughness?: number;
      clearcoat?: number;
      emissiveIntensity?: number;
    }
  ): THREE.MeshPhysicalMaterial {
    const spec = MATERIAL_PRESETS[presetId] ?? MATERIAL_PRESETS['brushed-gold'];
    const metalness = customOverrides?.metalness ?? spec.metalness;
    const roughness = customOverrides?.roughness ?? spec.roughness;
    const clearcoat = customOverrides?.clearcoat ?? spec.clearcoat;
    const emissiveIntensity = customOverrides?.emissiveIntensity ?? spec.emissiveIntensity;

    const isGlass = spec.transmission > 0.2;
    const useTransmission = isGlass && !this.isSoftwareGl;

    const mat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(colorOverride || spec.color),
      metalness,
      roughness,
      clearcoat,
      clearcoatRoughness: spec.clearcoatRoughness,
      ior: spec.ior,
      iridescence: spec.iridescence,
      iridescenceIOR: 1.35,
      anisotropy: spec.anisotropy,
      anisotropyRotation: 0.15,
      envMapIntensity: metalness > 0.6 ? 1.45 : 1.05,
      emissive: new THREE.Color(emissiveIntensity > 0.01 ? colorOverride || spec.emissive : '#000000'),
      emissiveIntensity,
      transmission: useTransmission ? spec.transmission : 0,
      thickness: useTransmission ? 1.2 : 0,
      transparent: isGlass,
      opacity: isGlass && this.isSoftwareGl ? 0.45 : 1,
      bumpMap: spec.anisotropy > 0.35 ? this.brushedBumpTex : null,
      bumpScale: spec.anisotropy > 0.35 ? 0.006 : 0,
    });

    return mat;
  }

  private disposeGroupChildren(group: THREE.Group): void {
    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
      child.traverse((obj) => {
        if ((obj as THREE.Mesh).geometry) {
          (obj as THREE.Mesh).geometry.dispose();
        }
        const mat = (obj as THREE.Mesh).material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else if (mat) mat.dispose();
      });
    }
  }

  public setCanvasElements(elements: DrawElement[]): void {
    this.canvasElements = elements;
    this.lastGeometryKey = '';
  }

  public setCameraPreset(preset: Studio3DCameraPresetId): void {
    const def = CAMERA_PRESETS[preset];
    if (!def) return;
    _camGoalPos.set(...def.pos);
    _camGoalTarget.set(...def.target);
    if (this.isSoftwareGl || this.reducedMotion) {
      this.camera.position.copy(_camGoalPos);
      this.controls.target.copy(_camGoalTarget);
      this.controls.update();
      this.cameraTransitionActive = false;
      this.requestRender();
    } else {
      this.cameraTransitionActive = true;
      this.requestRender();
    }
  }

  public applyConfig(config: Studio3DConfig): Studio3DEngineStats {
    this.currentConfig = config;
    this.autoTurntable = config.autoTurntable && !this.isSoftwareGl && !this.reducedMotion;
    this.targetExplode = config.explodedOffset;

    // 1. Apply Stage Backdrop & Fog
    const backdrop = BACKDROP_COLORS[config.backdrop] ?? BACKDROP_COLORS.obsidian;
    if (backdrop.bg === null) {
      this.scene.background = null;
      this.scene.fog = null;
    } else {
      this.scene.background = new THREE.Color(backdrop.bg);
      this.scene.fog = new THREE.FogExp2(backdrop.fog, 0.036);
    }
    (this.floorMesh.material as THREE.MeshStandardMaterial).color.setHex(backdrop.floor);
    this.floorGroup.visible = config.showFloor && config.backdrop !== 'transparent';

    // 2. Apply Lighting Preset
    const lightDef = LIGHTING_PRESETS[config.lightingPreset] ?? LIGHTING_PRESETS['studio-key'];
    this.keyLight.color.set(lightDef.keyColor);
    this.keyLight.intensity = lightDef.keyIntensity;
    this.keyLight.position.set(...lightDef.keyPos);

    this.hemiLight.color.set(lightDef.fillSky);
    this.hemiLight.groundColor.set(lightDef.fillGround);
    this.hemiLight.intensity = lightDef.fillIntensity;

    this.rimLight.color.set(lightDef.rimColor);
    this.rimLight.intensity = lightDef.rimIntensity;
    this.rimLight.position.set(...lightDef.rimPos);

    if (this.softboxA) this.softboxA.color.set(lightDef.softboxColorA);
    if (this.softboxB) this.softboxB.color.set(lightDef.softboxColorB);

    this.renderer.toneMappingExposure = lightDef.exposure;
    this.lightRigGroup.visible = config.showLightRig;

    // 3. Rebuild 3D Geometry when shape parameters change (or update materials in-place)
    const geoKey = JSON.stringify({
      mode: config.mode,
      layout: config.layout,
      text: config.text,
      subtitle: config.subtitle,
      fontId: config.fontId,
      letterSpacing: config.letterSpacing,
      emblemId: config.emblemId,
      customSvgLen: config.customSvg?.length ?? 0,
      backingPlate: config.backingPlate,
      depth: config.depth,
      bevelEnabled: config.bevelEnabled,
      bevelThickness: config.bevelThickness,
      bevelSize: config.bevelSize,
      bevelSegments: config.bevelSegments,
      curveArc: config.curveArc,
      showWireframe: config.showWireframe,
      canvasCount: this.canvasElements.length,
    });

    const frontMat = this.buildMaterial(config.frontFinish, config.frontColor, {
      metalness: config.metalness,
      roughness: config.roughness,
      clearcoat: config.clearcoat,
      emissiveIntensity: config.emissiveIntensity,
    });
    const sideMat = this.buildMaterial(config.sideFinish, config.sideColor);
    const emblemFrontMat = this.buildMaterial(config.emblemFinish, config.emblemColor);
    const emblemSideMat = this.buildMaterial(config.sideFinish, config.sideColor);
    const plateBodyMat = this.buildMaterial(
      config.plateFinish,
      MATERIAL_PRESETS[config.plateFinish]?.color ?? '#1E293B'
    );
    const plateRimMat = this.buildMaterial(config.sideFinish, config.sideColor);

    if (geoKey !== this.lastGeometryKey) {
      this.lastGeometryKey = geoKey;
      this.rebuildLogoMeshes(config, {
        frontMat,
        sideMat,
        emblemFrontMat,
        emblemSideMat,
        plateBodyMat,
        plateRimMat,
      });
      if (!this.isSoftwareGl) {
        this.renderer.compile(this.scene, this.camera);
      }
    } else {
      // Fast material hot-swap without rebuilding geometry!
      const swapMats = (group: THREE.Group, mats: THREE.Material | THREE.Material[]) => {
        group.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            const old = obj.material;
            if (Array.isArray(old)) old.forEach((m) => m.dispose());
            else old?.dispose();
            if (obj.name === 'PlateRimMesh') {
              obj.material = plateRimMat;
            } else {
              obj.material = mats;
            }
          }
        });
      };
      swapMats(this.textLayer, [frontMat, sideMat]);
      swapMats(this.subtitleLayer, [sideMat, frontMat]);
      swapMats(this.emblemLayer, [emblemFrontMat, emblemSideMat]);
      swapMats(this.plateLayer, plateBodyMat);
    }

    // Apply immediate explode on software GL; smooth damp on GPU
    if (this.isSoftwareGl || this.reducedMotion) {
      this.currentExplode = this.targetExplode;
      this.applyExplodePositions(this.currentExplode);
    }

    this.requestRender();
    return this.computeStats();
  }

  private rebuildLogoMeshes(
    config: Studio3DConfig,
    mats: {
      frontMat: THREE.MeshPhysicalMaterial;
      sideMat: THREE.MeshPhysicalMaterial;
      emblemFrontMat: THREE.MeshPhysicalMaterial;
      emblemSideMat: THREE.MeshPhysicalMaterial;
      plateBodyMat: THREE.MeshPhysicalMaterial;
      plateRimMat: THREE.MeshPhysicalMaterial;
    }
  ): void {
    this.disposeGroupChildren(this.plateLayer);
    this.disposeGroupChildren(this.emblemLayer);
    this.disposeGroupChildren(this.textLayer);
    this.disposeGroupChildren(this.subtitleLayer);
    this.disposeGroupChildren(this.wireframeOverlayGroup);

    const extrudeOpts: THREE.ExtrudeGeometryOptions = {
      depth: Math.max(0.05, config.depth),
      bevelEnabled: config.bevelEnabled,
      bevelThickness: config.bevelEnabled ? config.bevelThickness : 0,
      bevelSize: config.bevelEnabled ? config.bevelSize : 0,
      bevelSegments: config.bevelEnabled ? Math.max(1, Math.round(config.bevelSegments)) : 1,
      curveSegments: 10,
      steps: 1,
    };

    const font = STUDIO3D_FONTS.find((f) => f.id === config.fontId) ?? STUDIO3D_FONTS[0];
    const emblemDef = STUDIO3D_EMBLEMS.find((e) => e.id === config.emblemId) ?? STUDIO3D_EMBLEMS[0];

    const addWireframeFor = (geo: THREE.BufferGeometry, pos: THREE.Vector3, targetGroup: THREE.Group) => {
      if (!config.showWireframe) return;
      const edges = new THREE.EdgesGeometry(geo, 16);
      const line = new THREE.LineSegments(
        edges,
        new THREE.LineBasicMaterial({ color: 0x60a5fa, transparent: true, opacity: 0.55 })
      );
      line.position.copy(pos);
      targetGroup.add(line);
    };

    let contentW = 2.6;
    let contentH = 1.6;

    if (config.mode === 'canvas-extrude') {
      const traced = drawElementsToShapes(this.canvasElements, 3.6);
      if (traced.shapes.length > 0) {
        const geo = new THREE.ExtrudeGeometry(traced.shapes, extrudeOpts);
        geo.center();
        applyCylindricalBend(geo, config.curveArc);
        const mesh = new THREE.Mesh(geo, [mats.frontMat, mats.sideMat]);
        mesh.castShadow = !this.isSoftwareGl;
        mesh.receiveShadow = !this.isSoftwareGl;
        this.textLayer.add(mesh);
        addWireframeFor(geo, mesh.position, this.textLayer);
        contentW = traced.width;
        contentH = traced.height;
      }
    } else if (config.mode === 'svg-extrude' && config.customSvg) {
      const traced = svgStringToShapes(config.customSvg, 3.0);
      if (traced.shapes.length > 0) {
        const geo = new THREE.ExtrudeGeometry(traced.shapes, extrudeOpts);
        geo.center();
        applyCylindricalBend(geo, config.curveArc);
        const mesh = new THREE.Mesh(geo, [mats.emblemFrontMat, mats.emblemSideMat]);
        mesh.castShadow = !this.isSoftwareGl;
        mesh.receiveShadow = !this.isSoftwareGl;
        this.emblemLayer.add(mesh);
        addWireframeFor(geo, mesh.position, this.emblemLayer);
        contentW = traced.width;
        contentH = traced.height;
      }
    } else {
      const showEmblem = config.mode === 'logo-text' || config.mode === 'emblem-only';
      const showText = config.mode === 'logo-text' || config.mode === 'text-only';

      const textRes = showText
        ? textToShapes(config.text || 'LUMINA', font, config.letterSpacing, 1.15)
        : { shapes: [], width: 0, height: 0 };

      const subRes =
        showText && config.subtitle.trim()
          ? textToShapes(config.subtitle.trim(), font, config.letterSpacing + 0.14, 0.27)
          : { shapes: [], width: 0, height: 0 };

      const emblemSize = config.mode === 'emblem-only' ? 2.5 : config.layout === 'emblem-behind' ? 2.6 : 1.32;
      const emblemRes = showEmblem
        ? svgStringToShapes(emblemDef.svg, emblemSize)
        : { shapes: [], width: 0, height: 0 };

      // Layout positioning (emblem + primary wordmark + subtitle)
      let emblemPos = new THREE.Vector3(0, 0.92, 0.08);
      let textPos = new THREE.Vector3(0, -0.35, 0);
      let subPos = new THREE.Vector3(0, -1.12, 0.04);

      if (config.mode === 'text-only') {
        textPos.set(0, subRes.shapes.length > 0 ? 0.22 : 0.0, 0);
        subPos.set(0, -0.62, 0.04);
      } else if (config.mode === 'emblem-only') {
        emblemPos.set(0, 0.08, 0);
      } else if (config.layout === 'emblem-left') {
        const gap = 0.42;
        const totalW = emblemRes.width + gap + Math.max(textRes.width, subRes.width);
        const startX = -totalW * 0.5;
        emblemPos.set(startX + emblemRes.width * 0.5, 0.06, 0.08);
        const textCenterX = startX + emblemRes.width + gap + Math.max(textRes.width, subRes.width) * 0.5;
        textPos.set(textCenterX, subRes.shapes.length > 0 ? 0.22 : 0.04, 0);
        subPos.set(textCenterX, -0.58, 0.04);
      } else if (config.layout === 'emblem-behind') {
        emblemPos.set(0, 0.15, -Math.max(0.32, config.depth * 0.85));
        textPos.set(0, 0.12, 0.22);
        subPos.set(0, -0.78, 0.26);
      } else {
        // emblem-top (classic studio lockup)
        emblemPos.set(0, 0.96, 0.06);
        textPos.set(0, -0.28, 0);
        subPos.set(0, -1.04, 0.04);
      }

      this.baseEmblemZ = emblemPos.z;
      this.baseTextZ = textPos.z;
      this.baseSubZ = subPos.z;

      if (emblemRes.shapes.length > 0) {
        const embGeo = new THREE.ExtrudeGeometry(emblemRes.shapes, {
          ...extrudeOpts,
          depth: Math.max(0.08, config.depth * 0.95),
        });
        embGeo.center();
        const embMesh = new THREE.Mesh(embGeo, [mats.emblemFrontMat, mats.emblemSideMat]);
        embMesh.position.set(emblemPos.x, emblemPos.y, 0);
        embMesh.castShadow = !this.isSoftwareGl;
        embMesh.receiveShadow = !this.isSoftwareGl;
        this.emblemLayer.position.set(0, 0, emblemPos.z);
        this.emblemLayer.add(embMesh);
        addWireframeFor(embGeo, embMesh.position, this.emblemLayer);
      }

      if (textRes.shapes.length > 0) {
        const txtGeo = new THREE.ExtrudeGeometry(textRes.shapes, extrudeOpts);
        txtGeo.center();
        applyCylindricalBend(txtGeo, config.curveArc);
        const txtMesh = new THREE.Mesh(txtGeo, [mats.frontMat, mats.sideMat]);
        txtMesh.position.set(textPos.x, textPos.y, 0);
        txtMesh.castShadow = !this.isSoftwareGl;
        txtMesh.receiveShadow = !this.isSoftwareGl;
        this.textLayer.position.set(0, 0, textPos.z);
        this.textLayer.add(txtMesh);
        addWireframeFor(txtGeo, txtMesh.position, this.textLayer);
      }

      if (subRes.shapes.length > 0) {
        const subGeo = new THREE.ExtrudeGeometry(subRes.shapes, {
          depth: Math.max(0.05, config.depth * 0.42),
          bevelEnabled: config.bevelEnabled,
          bevelThickness: config.bevelEnabled ? config.bevelThickness * 0.35 : 0,
          bevelSize: config.bevelEnabled ? config.bevelSize * 0.28 : 0,
          bevelSegments: Math.max(1, Math.min(3, Math.round(config.bevelSegments))),
          curveSegments: 8,
        });
        subGeo.center();
        applyCylindricalBend(subGeo, config.curveArc * 0.8);
        const subMesh = new THREE.Mesh(subGeo, [mats.sideMat, mats.frontMat]);
        subMesh.position.set(subPos.x, subPos.y, 0);
        subMesh.castShadow = !this.isSoftwareGl;
        subMesh.receiveShadow = !this.isSoftwareGl;
        this.subtitleLayer.position.set(0, 0, subPos.z);
        this.subtitleLayer.add(subMesh);
        addWireframeFor(subGeo, subMesh.position, this.subtitleLayer);
      }

      // Compute exact foreground bounding box for backing plate sizing
      _box3.makeEmpty();
      if (this.emblemLayer.children.length > 0) _box3.expandByObject(this.emblemLayer);
      if (this.textLayer.children.length > 0) _box3.expandByObject(this.textLayer);
      if (this.subtitleLayer.children.length > 0) _box3.expandByObject(this.subtitleLayer);
      if (!_box3.isEmpty()) {
        _box3.getSize(_sizeVec);
        contentW = _sizeVec.x;
        contentH = _sizeVec.y;
      }
    }

    // Composite Backing Plate (Solid Slab + Metallic Outer Bevel Rim Ring)
    const plateShapes = buildBackingPlateGeometryShapes(config.backingPlate, contentW, contentH);
    if (plateShapes) {
      const plateDepth = Math.max(0.16, config.depth * 0.45);
      const bodyGeo = new THREE.ExtrudeGeometry(plateShapes.body, {
        depth: plateDepth,
        bevelEnabled: true,
        bevelThickness: 0.04,
        bevelSize: 0.035,
        bevelSegments: 4,
        curveSegments: 24,
      });
      bodyGeo.center();
      const bodyMesh = new THREE.Mesh(bodyGeo, mats.plateBodyMat);
      bodyMesh.castShadow = !this.isSoftwareGl;
      bodyMesh.receiveShadow = !this.isSoftwareGl;

      const rimGeo = new THREE.ExtrudeGeometry(plateShapes.rimRing, {
        depth: plateDepth + 0.08,
        bevelEnabled: true,
        bevelThickness: 0.03,
        bevelSize: 0.02,
        bevelSegments: 3,
        curveSegments: 24,
      });
      rimGeo.center();
      const rimMesh = new THREE.Mesh(rimGeo, mats.plateRimMat);
      rimMesh.name = 'PlateRimMesh';
      rimMesh.position.z = 0.025;
      rimMesh.castShadow = !this.isSoftwareGl;
      rimMesh.receiveShadow = !this.isSoftwareGl;

      this.basePlateZ = -(config.depth * 0.65 + plateDepth * 0.65);
      this.plateLayer.position.set(0, 0.04, this.basePlateZ);
      this.plateLayer.add(bodyMesh, rimMesh);
      addWireframeFor(bodyGeo, bodyMesh.position, this.plateLayer);
    }

    // Center & ground the whole logo neatly above the reflective studio floor
    this.applyExplodePositions(this.currentExplode);
    _box3.setFromObject(this.logoRoot);
    if (!_box3.isEmpty()) {
      _box3.getSize(_sizeVec);
      const maxSpan = Math.max(_sizeVec.x, _sizeVec.y, 1.5);
      const fitScale = Math.min(1.15, 5.4 / maxSpan);
      this.logoRoot.scale.setScalar(fitScale);

      // Recompute bounds post-scale to position contact shadow cleanly underneath
      this.logoRoot.updateMatrixWorld(true);
      _box3.setFromObject(this.logoRoot);
      const floorY = Math.min(-1.65, _box3.min.y - 0.55);
      this.floorMesh.position.y = floorY;
      this.floorGroup.children[1].position.y = floorY + 0.025;
      this.contactShadowMesh.position.y = floorY + 0.04;
      this.contactShadowMesh.scale.set(
        Math.max(0.7, (_box3.max.x - _box3.min.x) * 0.24),
        Math.max(0.7, (_box3.max.z - _box3.min.z + 1.5) * 0.32),
        1
      );
    }
  }

  private applyExplodePositions(t: number): void {
    this.plateLayer.position.z = this.basePlateZ - t * 1.45;
    this.textLayer.position.z = this.baseTextZ + t * 0.15;
    this.emblemLayer.position.z = this.baseEmblemZ + t * 0.95;
    this.subtitleLayer.position.z = this.baseSubZ + t * 1.45;
  }

  private computeStats(): Studio3DEngineStats {
    let triangles = 0;
    let parts = 0;
    this.logoRoot.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        parts++;
        const geo = obj.geometry;
        if (geo.index) triangles += Math.floor(geo.index.count / 3);
        else if (geo.attributes.position) triangles += Math.floor(geo.attributes.position.count / 3);
      }
    });
    return { triangles, parts, isSoftwareGl: this.isSoftwareGl };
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

      let needsMoreFrames = false;

      // Smooth camera preset damping
      if (this.cameraTransitionActive) {
        this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _camGoalPos.x, 7.5, dt);
        this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _camGoalPos.y, 7.5, dt);
        this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _camGoalPos.z, 7.5, dt);
        this.controls.target.x = THREE.MathUtils.damp(this.controls.target.x, _camGoalTarget.x, 7.5, dt);
        this.controls.target.y = THREE.MathUtils.damp(this.controls.target.y, _camGoalTarget.y, 7.5, dt);
        this.controls.target.z = THREE.MathUtils.damp(this.controls.target.z, _camGoalTarget.z, 7.5, dt);

        if (
          this.camera.position.distanceToSquared(_camGoalPos) < 0.0004 &&
          this.controls.target.distanceToSquared(_camGoalTarget) < 0.0004
        ) {
          this.camera.position.copy(_camGoalPos);
          this.controls.target.copy(_camGoalTarget);
          this.cameraTransitionActive = false;
        } else {
          needsMoreFrames = true;
        }
      }

      // Smooth exploded-view layer separation damping
      if (Math.abs(this.currentExplode - this.targetExplode) > 0.0015) {
        this.currentExplode = THREE.MathUtils.damp(this.currentExplode, this.targetExplode, 9.0, dt);
        this.applyExplodePositions(this.currentExplode);
        needsMoreFrames = true;
      } else if (this.currentExplode !== this.targetExplode) {
        this.currentExplode = this.targetExplode;
        this.applyExplodePositions(this.currentExplode);
      }

      // Optional gentle studio turntable spin
      if (this.autoTurntable) {
        this.logoRoot.rotation.y += dt * 0.48;
        needsMoreFrames = true;
      } else if (Math.abs(this.logoRoot.rotation.y) > 0.001 && !this.autoTurntable) {
        // Keep angle where user paused it cleanly
      }

      const controlsChanged = this.controls.update();
      if (controlsChanged && this.controls.enableDamping) {
        needsMoreFrames = true;
      }

      this.renderer.render(this.scene, this.camera);

      const finish = () => {
        this.renderBusy = false;
        if (this.disposed) return;
        if (this.renderDirty || needsMoreFrames) {
          this.requestRender();
        }
      };

      if (this.isSoftwareGl) {
        this.afterDraw(finish);
      } else {
        finish();
      }
    });
  }

  public resetRotation(): void {
    this.logoRoot.rotation.set(0, 0, 0);
    this.setCameraPreset('hero');
  }

  /**
   * Renders a crisp transparent-background PNG of the 3D logo (hiding stage floor & light rig),
   * cropped nicely to the non-transparent bounding box for instant placement onto Lumina Draw!
   */
  public async captureTransparentPngBlob(): Promise<Blob> {
    const prevBg = this.scene.background;
    const prevFog = this.scene.fog;
    const prevFloorVis = this.floorGroup.visible;
    const prevRigVis = this.lightRigGroup.visible;

    this.scene.background = null;
    this.scene.fog = null;
    this.floorGroup.visible = false;
    this.lightRigGroup.visible = false;
    this.renderer.setClearColor(0x000000, 0);

    // Explicit synchronous render right before canvas capture (since preserveDrawingBuffer is false)
    this.renderer.render(this.scene, this.camera);

    const src = this.renderer.domElement;
    const cropCanvas = document.createElement('canvas');
    cropCanvas.width = src.width;
    cropCanvas.height = src.height;
    const ctx = cropCanvas.getContext('2d', { willReadFrequently: true });

    let outCanvas: HTMLCanvasElement = src;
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
          tCtx.drawImage(cropCanvas, sx, sy, sw, sh, 0, 0, sw, sh);
          outCanvas = trimmed;
        }
      }
    }

    // Restore stage immediately
    this.scene.background = prevBg;
    this.scene.fog = prevFog;
    this.floorGroup.visible = prevFloorVis;
    this.lightRigGroup.visible = prevRigVis;
    this.requestRender();

    return new Promise<Blob>((resolve, reject) => {
      outCanvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Failed to encode 3D PNG snapshot.'));
      }, 'image/png');
    });
  }

  /**
   * Exports the current 3D logo assembly as a binary .GLB 3D model file
   * ready for Blender, VoxaGame, Unity, Unreal Engine, or Three.js!
   */
  public exportGlbBlob(): Promise<Blob> {
    return new Promise((resolve, reject) => {
      const exporter = new GLTFExporter();
      // Temporarily exclude wireframe edges from GLB export
      const prevWire = this.wireframeOverlayGroup.visible;
      this.wireframeOverlayGroup.visible = false;
      exporter.parse(
        this.logoRoot,
        (result) => {
          this.wireframeOverlayGroup.visible = prevWire;
          if (result instanceof ArrayBuffer) {
            resolve(new Blob([result], { type: 'model/gltf-binary' }));
          } else {
            resolve(new Blob([JSON.stringify(result)], { type: 'application/json' }));
          }
        },
        (err) => {
          this.wireframeOverlayGroup.visible = prevWire;
          reject(err instanceof Error ? err : new Error('GLB export failed'));
        },
        { binary: true }
      );
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.resizeObserver.disconnect();
    this.controls.dispose();

    const canvas = this.renderer.domElement;
    canvas.removeEventListener('webglcontextlost', this.handleContextLost);
    canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);

    this.disposeGroupChildren(this.plateLayer);
    this.disposeGroupChildren(this.emblemLayer);
    this.disposeGroupChildren(this.textLayer);
    this.disposeGroupChildren(this.subtitleLayer);
    this.disposeGroupChildren(this.wireframeOverlayGroup);
    this.disposeGroupChildren(this.lightRigGroup);
    this.disposeGroupChildren(this.floorGroup);

    this.envTexture?.dispose();
    this.brushedBumpTex.dispose();
    this.contactShadowTex.dispose();
    this.renderer.dispose();
  }
}
