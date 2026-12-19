import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import {
  buildBackingPlateGeometryShapes,
  clearTextShapeCache,
  svgStringToShapes,
  textLinesToShapes,
  type BackingPlateKind,
} from './contourTracer';
import { FINISH_PRESETS, STUDIO3D_EMBLEMS, STUDIO3D_FONTS } from './emblems3d';
import { encodeAnimatedGifBlob, type GifFrameInput } from './gifEncoder';
import {
  DEFAULT_PHOTO_ADJUSTMENTS,
  loadPhotoImage,
  renderGradedPhotoCanvas,
  resolvePhotoDisplayAspect,
} from './photoProcessor';
import type {
  CameraViewId,
  ExportFormatId,
  ExportResolutionId,
  ObjectMotionId,
  PhotoAdjustments,
  SceneEnvConfig,
  SceneObject3D,
  Shape3DPrimitive,
  TransformToolMode,
} from './sceneTypes';

const _camGoalPos = new THREE.Vector3();
const _camGoalTarget = new THREE.Vector3();
const _camDir = new THREE.Vector3();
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
const _decompEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _dragPlane = new THREE.Plane();
const _dragNormal = new THREE.Vector3();
const _dragHit = new THREE.Vector3();
const _dragDelta = new THREE.Vector3();
const _othersBox = new THREE.Box3();
const _localForward = new THREE.Vector3();
const _worldUp = new THREE.Vector3(0, 1, 0);
const _camRight = new THREE.Vector3();
const _qStart = new THREE.Quaternion();
const _qYaw = new THREE.Quaternion();
const _qPitch = new THREE.Quaternion();
const _qRoll = new THREE.Quaternion();
const _floorDragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _floorDragHit = new THREE.Vector3();
const _pivotMat = new THREE.Matrix4();
const _rotQuat = new THREE.Quaternion();
const _rotEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

const CAMERA_VIEWS: Record<
  CameraViewId,
  { pos: [number, number, number]; target: [number, number, number] }
> = {
  hero: { pos: [2.5, 2.3, 6.8], target: [0, 1.0, 0] },
  front: { pos: [0, 1.15, 7.2], target: [0, 1.05, 0] },
  back: { pos: [0, 1.15, -7.2], target: [0, 1.05, 0] },
  top: { pos: [0, 8.2, 0.01], target: [0, 0.4, 0] },
  side: { pos: [7.2, 1.35, 0], target: [0, 1.0, 0] },
  left: { pos: [-7.2, 1.35, 0], target: [0, 1.0, 0] },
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
  product: {
    keyColor: 0xffffff,
    keyInt: 2.05,
    keyPos: [3.2, 9.2, 6.8] as [number, number, number],
    hemiSky: 0xffffff,
    hemiGround: 0xe2e8f0,
    hemiInt: 1.28,
    rimColor: 0xf8fafc,
    rimInt: 1.15,
    rimPos: [-4.5, 5.5, -4.5] as [number, number, number],
    softA: 0xffffff,
    softB: 0xf1f5f9,
    exposure: 1.12,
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
  rim: {
    keyColor: 0xe2e8f0,
    keyInt: 1.65,
    keyPos: [4.2, 6.5, 5.2] as [number, number, number],
    hemiSky: 0x94a3b8,
    hemiGround: 0x0f172a,
    hemiInt: 0.52,
    rimColor: 0x22d3ee,
    rimInt: 2.65,
    rimPos: [-6.2, 4.2, -5.2] as [number, number, number],
    softA: 0x38bdf8,
    softB: 0xe879f9,
    exposure: 1.16,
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

function createLightGlowTexture(): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, 'rgba(255,255,255,0.78)');
    g.addColorStop(0.28, 'rgba(255,255,255,0.34)');
    g.addColorStop(0.62, 'rgba(255,255,255,0.08)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function normalizeGeometryUvsToBounds(geo: THREE.BufferGeometry): void {
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  const pos = geo.attributes.position;
  if (!bb || !pos) return;
  const spanX = Math.max(1e-4, bb.max.x - bb.min.x);
  const spanY = Math.max(1e-4, bb.max.y - bb.min.y);
  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uvs[i * 2] = (pos.getX(i) - bb.min.x) / spanX;
    uvs[i * 2 + 1] = (pos.getY(i) - bb.min.y) / spanY;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
}

function createLinearGradientTexture(
  fromHex: string,
  toHex: string,
  angleDeg = 135,
  maxAniso = 4
): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    const rad = (angleDeg * Math.PI) / 180;
    const dx = Math.cos(rad) * size * 0.5;
    const dy = Math.sin(rad) * size * 0.5;
    const grad = ctx.createLinearGradient(
      size * 0.5 - dx,
      size * 0.5 - dy,
      size * 0.5 + dx,
      size * 0.5 + dy
    );
    grad.addColorStop(0, fromHex);
    grad.addColorStop(1, toHex);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAniso);
  tex.needsUpdate = true;
  return tex;
}

function createLaptopKeyboardTexture(maxAniso = 4): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(0, 0, w, h);
    const rows = 5;
    const cols = 14;
    const padX = 18;
    const padY = 18;
    const gap = 6;
    const keyW = (w - padX * 2 - gap * (cols - 1)) / cols;
    const keyH = (h - padY * 2 - gap * (rows - 1)) / rows;
    ctx.fillStyle = '#1E293B';
    for (let r = 0; r < rows; r++) {
      for (let col = 0; col < cols; col++) {
        // Spacebar in bottom row
        if (r === rows - 1 && col >= 4 && col <= 9) {
          if (col === 4) {
            ctx.fillRect(padX + col * (keyW + gap), padY + r * (keyH + gap), keyW * 6 + gap * 5, keyH);
          }
          continue;
        }
        ctx.fillRect(padX + col * (keyW + gap), padY + r * (keyH + gap), keyW, keyH);
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAniso);
  tex.needsUpdate = true;
  return tex;
}

function applySculptDeform(
  geo: THREE.BufferGeometry,
  arcStrength: number,
  verticalArch: number,
  waveStrength = 0
): void {
  if (
    Math.abs(arcStrength) < 0.004 &&
    Math.abs(verticalArch) < 0.004 &&
    Math.abs(waveStrength) < 0.004
  ) {
    return;
  }
  const pos = geo.attributes.position;
  if (!pos) return;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    if (Math.abs(verticalArch) >= 0.004) {
      y += verticalArch * (1 - Math.min(1.5, x * x * 0.16)) * 0.85;
    }
    if (Math.abs(waveStrength) >= 0.004) {
      y += Math.sin(x * 1.45) * waveStrength * 0.38;
      z += Math.cos(x * 1.45) * waveStrength * 0.14;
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

function buildOrganicBlobGeometry(
  morph = 0.28,
  seed = 12,
  detail = 5
): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(0.84, detail);
  const pos = geo.attributes.position;
  const s = seed * 0.73;
  const amp = Math.max(0.04, Math.min(0.65, morph));
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const len = Math.hypot(x, y, z) || 1;
    const nx = x / len;
    const ny = y / len;
    const nz = z / len;
    const w1 =
      Math.sin(nx * 2.4 + s) *
      Math.cos(ny * 2.2 - s * 0.6) *
      Math.sin(nz * 2.1 + s * 0.4);
    const w2 = Math.sin(nx * 3.1 - ny * 2.7 + s * 1.3) * 0.52;
    const w3 = Math.cos(ny * 3.6 + nz * 2.9 - s * 0.9) * 0.34;
    const scale = 1 + amp * (w1 * 0.85 + w2 * 0.48 + w3 * 0.32);
    pos.setXYZ(i, x * scale, y * scale, z * scale);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

function computeMeshOnlyBounds(root: THREE.Object3D, out: THREE.Box3): THREE.Box3 {
  out.makeEmpty();
  root.updateMatrixWorld(true);
  root.traverse((child) => {
    if (child instanceof THREE.Mesh && !child.userData.isLightAura) {
      const box = new THREE.Box3().setFromObject(child);
      if (!box.isEmpty()) out.union(box);
    }
  });
  return out;
}

function buildRoundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const hw = w * 0.5;
  const hh = h * 0.5;
  const cr = Math.max(0.005, Math.min(r, hw * 0.96, hh * 0.96));
  const s = new THREE.Shape();
  s.moveTo(-hw + cr, -hh);
  s.lineTo(hw - cr, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + cr);
  s.lineTo(hw, hh - cr);
  s.quadraticCurveTo(hw, hh, hw - cr, hh);
  s.lineTo(-hw + cr, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - cr);
  s.lineTo(-hw, -hh + cr);
  s.quadraticCurveTo(-hw, -hh, -hw + cr, -hh);
  return s;
}

function buildRoundedPhotoPlaneGeo(
  w: number,
  h: number,
  cornerRadius: number,
  isCircle: boolean,
  curveArc: number
): THREE.BufferGeometry {
  if (Math.abs(curveArc) >= 0.008 && !isCircle) {
    // Subdivided curved plane so photos bend smoothly like an IMAX cinema display
    const geo = new THREE.PlaneGeometry(w, h, 36, 4);
    applySculptDeform(geo, curveArc, 0);
    return geo;
  }

  let geo: THREE.BufferGeometry;
  if (isCircle) {
    const r = Math.min(w, h) * 0.5;
    geo = new THREE.CircleGeometry(r, 56);
    const pos = geo.attributes.position;
    const uv = geo.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      uv.setXY(i, pos.getX(i) / (r * 2) + 0.5, pos.getY(i) / (r * 2) + 0.5);
    }
    uv.needsUpdate = true;
    return geo;
  }

  if (cornerRadius <= 0.008) {
    return new THREE.PlaneGeometry(w, h, 1, 1);
  }

  const shape = buildRoundedRectShape(w, h, cornerRadius);
  geo = new THREE.ShapeGeometry(shape, 12);
  const pos = geo.attributes.position;
  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uvs[i * 2] = (pos.getX(i) + w * 0.5) / w;
    uvs[i * 2 + 1] = (pos.getY(i) + h * 0.5) / h;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return geo;
}

function disposeObjectTree(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments) {
      obj.geometry?.dispose();
      if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
      else obj.material?.dispose();
    } else if (obj instanceof THREE.Sprite) {
      obj.material?.dispose();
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
  pointLight?: THREE.PointLight;
  glowSprite?: THREE.Sprite;
  photoSrc?: string;
  photoAdjKey?: string;
  photoCanvas?: HTMLCanvasElement;
  photoTexture?: THREE.CanvasTexture;
  photoImg?: HTMLImageElement;
  photoAdjust?: PhotoAdjustments;
  // Base transform + non-destructive motion state
  basePos: THREE.Vector3;
  baseRot: THREE.Euler;
  baseScale: THREE.Vector3;
  motion: ObjectMotionId;
  motionSpeed: number;
}

export interface StudioExportOptions {
  resolution: ExportResolutionId;
  format: ExportFormatId;
  transparent: boolean;
  trimAlpha?: boolean;
  quality?: number; // 0.8 .. 1.0 for jpeg/webp
}

export interface StudioExportResult {
  blob: Blob;
  width: number;
  height: number;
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
  onGizmoHudChange?: (label: string | null) => void;
  onCameraOrientationChange?: (yawDeg: number, pitchDeg: number) => void;
  onWheelDepthNudge?: (deltaZ: number) => void;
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
  private lightGlowTex: THREE.CanvasTexture;
  private laptopKeyboardTex: THREE.CanvasTexture;
  private gradientTexCache = new Map<string, THREE.CanvasTexture>();
  private isSoftwareGl: boolean;
  private reducedMotion: boolean;

  private sceneRoot: THREE.Group;
  private nodes = new Map<string, NodeRecord>();

  private keyLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private rimLight: THREE.DirectionalLight;
  private lightPool: THREE.PointLight[] = [];
  private softboxA: THREE.RectAreaLight | null = null;
  private softboxB: THREE.RectAreaLight | null = null;

  private gridHelper: THREE.GridHelper;
  private shadowFloor: THREE.Mesh;
  private mirrorFloor: THREE.Mesh;
  private podiumGroup: THREE.Group;
  private selectionHelper: THREE.Box3Helper;
  private dragGuideGroup: THREE.Group;
  private dragDropLine: THREE.Line;
  private dragFloorRing: THREE.Mesh;
  private centerSnapLineX: THREE.Line;
  private centerSnapLineZ: THREE.Line;
  private multiPivot: THREE.Group;
  private multiDragStart = new Map<string, THREE.Matrix4>();
  private isMultiPivotActive = false;

  private selectedIds: string[] = [];
  private toolMode: TransformToolMode = 'select';
  private gizmoSpace: 'world' | 'local' = 'world';
  private isDarkTheme = false;
  private lastEnvKey = '';
  private lastGridColorsKey = '';
  private lastEnv: SceneEnvConfig = {
    backdrop: 'auto',
    lighting: 'studio',
    exposure: 1,
    showGrid: true,
    showFloor: true,
    showWireframe: false,
    snapToGrid: false,
    autoSpin: false,
    motionPlaying: true,
  };

  private pointerDownPos = { x: 0, y: 0 };
  private pointerDownOnGizmo = false;
  private suppressNextClick = false;
  private isDraggingGizmo = false;
  private directDrag: {
    moved: boolean;
    mode: 'translate' | 'rotate' | 'scale';
    startClientX: number;
    startClientY: number;
    startHitWorld: THREE.Vector3;
    startFloorHit: THREE.Vector3;
    pivotStartPos: THREE.Vector3;
    pivotStartRot: THREE.Euler;
    pivotStartScale: THREE.Vector3;
    singleId: string | null;
    isMulti: boolean;
  } | null = null;
  private cameraTransitionActive = false;
  private autoSpin = false;
  private motionPlaying = true;
  private motionClockSec = 0;
  private frameId = 0;
  private resizeRafId = 0;
  private lastViewportW = 0;
  private lastViewportH = 0;
  private renderBusy = false;
  private renderDirty = false;
  private contextLost = false;
  private isExporting = false;
  private compareOriginalId: string | null = null;
  private disposed = false;
  private lastFrameTime = performance.now();
  private lastHoverCheck = 0;
  private lastAnchorEmit = { x: -9999, y: -9999, visible: false };
  private lastCamOrientEmit = { yaw: -999, pitch: -999 };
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
    this.lightGlowTex = createLightGlowTexture();
    this.laptopKeyboardTex = createLaptopKeyboardTexture(maxAniso);

    // OrbitControls — silky inertia & balanced desktop responsiveness
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.07;
    this.controls.rotateSpeed = 0.85;
    this.controls.zoomSpeed = 0.9;
    this.controls.panSpeed = 0.85;
    this.controls.minDistance = 1.8;
    this.controls.maxDistance = 30;
    this.controls.maxPolarAngle = Math.PI * 0.85;
    this.controls.target.set(...CAMERA_VIEWS.hero.target);
    this.controls.addEventListener('start', () => {
      this.cameraTransitionActive = false;
    });
    this.controls.addEventListener('change', () => this.requestRender());

    // 3D TransformControls gizmo (generous, friendly handle scale for effortless grabbing)
    this.transformControls = new TransformControls(this.camera, canvas);
    this.transformControls.setSize(1.08);
    this.transformControls.setSpace(this.gizmoSpace);
    this.transformHelper = this.transformControls.getHelper();
    this.transformHelper.visible = false;
    this.scene.add(this.transformHelper);

    this.multiPivot = new THREE.Group();
    this.multiPivot.rotation.order = 'YXZ';
    this.scene.add(this.multiPivot);

    this.transformControls.addEventListener('dragging-changed', (event) => {
      const dragging = Boolean((event as { value?: unknown }).value);
      this.isDraggingGizmo = dragging;
      if (dragging) this.suppressNextClick = true;
      else this.callbacks.onGizmoHudChange?.(null);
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
          _decompEuler.setFromQuaternion(_decompQuat, 'YXZ');
          rec.group.position.copy(_decompPos);
          rec.group.rotation.copy(_decompEuler);
          rec.group.scale.copy(_decompScale);
        }
      }
      if (this.isDraggingGizmo) {
        const target = this.isMultiPivotActive
          ? this.multiPivot
          : this.selectedIds[0]
            ? this.nodes.get(this.selectedIds[0])?.group ?? null
            : null;
        if (target) {
          const mode = this.transformControls.getMode();
          const axis = this.transformControls.axis;
          if (mode === 'rotate') {
            const rx = Math.round(target.rotation.x * RAD2DEG);
            const ry = Math.round(target.rotation.y * RAD2DEG);
            const rz = Math.round(target.rotation.z * RAD2DEG);
            this.callbacks.onGizmoHudChange?.(`Turn ${ry}° · Tilt ${rx}° · Roll ${rz}°`);
            this.hideDragGuides();
          } else if (mode === 'scale') {
            // Clamp scale >= 0.08 so dragging past zero never inverts geometry inside-out
            target.scale.set(
              Math.max(0.08, Math.min(8, target.scale.x)),
              Math.max(0.08, Math.min(8, target.scale.y)),
              Math.max(0.08, Math.min(8, target.scale.z))
            );
            const sx = Math.round(target.scale.x * 100);
            const sy = Math.round(target.scale.y * 100);
            const sz = Math.round(target.scale.z * 100);
            this.callbacks.onGizmoHudChange?.(
              sx === sy && sy === sz ? `Size ${sx}%` : `Scale X ${sx}% · Y ${sy}% · Z ${sz}%`
            );
            this.hideDragGuides();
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
            this.callbacks.onGizmoHudChange?.(
              `${axisTag}X ${target.position.x.toFixed(2)} · Y ${target.position.y.toFixed(2)} · Z ${z >= 0 ? '+' : ''}${z.toFixed(2)}`
            );
            this.updateDragGuides(target.position);
          }
        }
      } else {
        this.hideDragGuides();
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

    // Pre-allocated fixed PointLight pool so toggling object lights or templates NEVER triggers WebGL shader recompilation!
    for (let i = 0; i < 3; i++) {
      const pl = new THREE.PointLight(0xffffff, 0, 12, 1.45);
      pl.castShadow = false;
      this.scene.add(pl);
      this.lightPool.push(pl);
    }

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

    // Glossy Mirror Studio Tabletop (subtle clearcoat sheen floor)
    const mirrorGeo = new THREE.CircleGeometry(11.5, 64);
    mirrorGeo.rotateX(-Math.PI / 2);
    const mirrorMat = new THREE.MeshPhysicalMaterial({
      color: 0xe2e8f0,
      metalness: 0.35,
      roughness: 0.12,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.25,
      transparent: true,
      opacity: 0.62,
    });
    this.mirrorFloor = new THREE.Mesh(mirrorGeo, mirrorMat);
    this.mirrorFloor.position.y = -0.006;
    this.mirrorFloor.receiveShadow = true;
    this.mirrorFloor.visible = false;
    this.scene.add(this.mirrorFloor);

    // Architectural 3-Part Circular Studio Podium Pedestal (top sits flush at y = 0)
    this.podiumGroup = new THREE.Group();
    const deckGeo = new THREE.CylinderGeometry(2.85, 2.95, 0.24, 64);
    const deckMat = new THREE.MeshPhysicalMaterial({
      color: 0xf1f5f9,
      metalness: 0.08,
      roughness: 0.42,
      clearcoat: 0.45,
      clearcoatRoughness: 0.18,
    });
    const deckMesh = new THREE.Mesh(deckGeo, deckMat);
    deckMesh.position.y = -0.12;
    deckMesh.receiveShadow = true;
    deckMesh.castShadow = !this.isSoftwareGl;
    this.podiumGroup.add(deckMesh);

    const trimGeo = new THREE.TorusGeometry(2.9, 0.04, 18, 72);
    trimGeo.rotateX(Math.PI / 2);
    const trimMat = new THREE.MeshPhysicalMaterial({
      color: 0x3b82f6,
      metalness: 0.88,
      roughness: 0.18,
      clearcoat: 0.9,
      envMapIntensity: 1.4,
    });
    const trimMesh = new THREE.Mesh(trimGeo, trimMat);
    trimMesh.position.y = -0.035;
    this.podiumGroup.add(trimMesh);

    const baseGeo = new THREE.CylinderGeometry(3.25, 3.45, 0.26, 64);
    const baseMat = new THREE.MeshPhysicalMaterial({
      color: 0xcbd5e1,
      metalness: 0.25,
      roughness: 0.55,
    });
    const baseMesh = new THREE.Mesh(baseGeo, baseMat);
    baseMesh.position.y = -0.37;
    baseMesh.receiveShadow = true;
    this.podiumGroup.add(baseMesh);

    this.podiumGroup.visible = false;
    this.scene.add(this.podiumGroup);

    // Root container for user objects
    this.sceneRoot = new THREE.Group();
    this.scene.add(this.sceneRoot);

    // Selection bounding box helper (Lumina Blue)
    this.selectionHelper = new THREE.Box3Helper(_selBox, 0x2563eb);
    this.selectionHelper.visible = false;
    this.scene.add(this.selectionHelper);

    // Friendly 3D Drag Guides (floor drop-line, floor target ring, and center X/Z alignment snap lines)
    this.dragGuideGroup = new THREE.Group();
    this.dragGuideGroup.visible = false;
    const dropGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 1, 0),
    ]);
    const dropMat = new THREE.LineBasicMaterial({
      color: 0x3b82f6,
      transparent: true,
      opacity: 0.72,
    });
    this.dragDropLine = new THREE.Line(dropGeo, dropMat);
    this.dragGuideGroup.add(this.dragDropLine);

    const ringGeo = new THREE.RingGeometry(0.16, 0.24, 32);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x3b82f6,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.dragFloorRing = new THREE.Mesh(ringGeo, ringMat);
    this.dragFloorRing.position.y = 0.008;
    this.dragGuideGroup.add(this.dragFloorRing);

    const snapXGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0.01, -9),
      new THREE.Vector3(0, 0.01, 9),
    ]);
    this.centerSnapLineX = new THREE.Line(
      snapXGeo,
      new THREE.LineBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.65 })
    );
    this.centerSnapLineX.visible = false;
    this.dragGuideGroup.add(this.centerSnapLineX);

    const snapZGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-9, 0.01, 0),
      new THREE.Vector3(9, 0.01, 0),
    ]);
    this.centerSnapLineZ = new THREE.Line(
      snapZGeo,
      new THREE.LineBasicMaterial({ color: 0x3b82f6, transparent: true, opacity: 0.65 })
    );
    this.centerSnapLineZ.visible = false;
    this.dragGuideGroup.add(this.centerSnapLineZ);
    this.scene.add(this.dragGuideGroup);

    // Pointer & wheel listeners (capture phase for direct-drag & Alt+Wheel depth push)
    canvas.addEventListener('pointerdown', this.handlePointerDown, true);
    canvas.addEventListener('pointermove', this.handleCanvasHoverMove);
    canvas.addEventListener('pointerup', this.handlePointerUp);
    canvas.addEventListener('wheel', this.handleWheel, { capture: true, passive: false });
    canvas.addEventListener('dblclick', this.handleDoubleClick);
    canvas.addEventListener('contextmenu', this.handleContextMenu);
    canvas.addEventListener('webglcontextlost', this.handleContextLost, false);
    canvas.addEventListener('webglcontextrestored', this.handleContextRestored, false);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.requestRender();
  }

  private updateDragGuides(pos: THREE.Vector3): void {
    this.dragGuideGroup.visible = true;
    const arr = this.dragDropLine.geometry.attributes.position as THREE.BufferAttribute;
    arr.setXYZ(0, pos.x, 0.008, pos.z);
    arr.setXYZ(1, pos.x, pos.y, pos.z);
    arr.needsUpdate = true;
    this.dragFloorRing.position.set(pos.x, 0.008, pos.z);
    this.centerSnapLineX.visible = Math.abs(pos.x) < 0.06;
    this.centerSnapLineZ.visible = Math.abs(pos.z) < 0.06;
  }

  private hideDragGuides(): void {
    this.dragGuideGroup.visible = false;
    this.centerSnapLineX.visible = false;
    this.centerSnapLineZ.visible = false;
  }

  private handleCanvasHoverMove = (e: PointerEvent): void => {
    if (this.isDraggingGizmo || this.directDrag) {
      this.renderer.domElement.style.cursor = 'grabbing';
      return;
    }
    if (this.toolMode === 'orbit') {
      this.renderer.domElement.style.cursor = 'grab';
      return;
    }
    if (this.transformControls.axis !== null) {
      this.renderer.domElement.style.cursor =
        this.toolMode === 'scale' ? 'nesw-resize' : 'move';
      return;
    }
    const now = performance.now();
    if (now - this.lastHoverCheck < 45) return;
    this.lastHoverCheck = now;
    const hitId = this.raycastObjectId(e.clientX, e.clientY);
    if (!hitId) {
      this.renderer.domElement.style.cursor = 'default';
      return;
    }
    const rec = this.nodes.get(hitId);
    if (rec?.group.userData.locked) {
      this.renderer.domElement.style.cursor = 'not-allowed';
      return;
    }
    this.renderer.domElement.style.cursor =
      this.toolMode === 'scale' ? 'nesw-resize' : 'grab';
  };

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.contextLost = true;
    this.renderBusy = false;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.callbacks.onContextLost?.();
  };

  private handleContextRestored = (): void => {
    this.contextLost = false;
    try {
      this.envTexture?.dispose();
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const room = new RoomEnvironment();
      this.envTexture = pmrem.fromScene(room, 0.04).texture;
      this.scene.environment = this.envTexture;
      room.dispose();
      pmrem.dispose();
    } catch {
      // Safe fallback if PMREM fails during early restore
    }
    this.brushedBumpTex.needsUpdate = true;
    this.lightGlowTex.needsUpdate = true;
    for (const rec of this.nodes.values()) {
      rec.geoKey = '';
      rec.matKey = '';
      if (rec.photoTexture) {
        rec.photoTexture.needsUpdate = true;
      }
    }
    this.lastEnvKey = '';
    this.lastGridColorsKey = '';
    this.callbacks.onContextRestored?.();
    this.requestRender();
  };

  /**
   * Temporarily shows the ungraded original photo on a 3D photo node (for Hold-to-Compare).
   */
  public setPhotoCompareOriginal(id: string | null): void {
    const prevId = this.compareOriginalId;
    if (prevId === id) return;
    this.compareOriginalId = id;
    const touched = new Set<string>();
    if (prevId) touched.add(prevId);
    if (id) touched.add(id);
    for (const nodeId of touched) {
      const rec = this.nodes.get(nodeId);
      if (rec?.photoImg && rec.photoCanvas && rec.photoTexture) {
        const useRaw = nodeId === id;
        const rawAdj: PhotoAdjustments = {
          ...DEFAULT_PHOTO_ADJUSTMENTS,
          flipX: Boolean(rec.photoAdjust?.flipX),
          flipY: Boolean(rec.photoAdjust?.flipY),
          rotate90: rec.photoAdjust?.rotate90 ?? 0,
          cropAspect: rec.photoAdjust?.cropAspect ?? 'original',
        };
        renderGradedPhotoCanvas(rec.photoImg, useRaw ? rawAdj : rec.photoAdjust, rec.photoCanvas, 1280);
        rec.photoTexture.needsUpdate = true;
      }
    }
    this.requestRender();
  }

  private raycastObjectId(clientX: number, clientY: number): string | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    _pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    _pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    _raycaster.setFromCamera(_pointerNdc, this.camera);

    const targets: THREE.Object3D[] = [];
    this.nodes.forEach((rec) => {
      if (rec.group.visible) targets.push(rec.group);
    });
    const hits = _raycaster
      .intersectObjects(targets, true)
      .filter((h) => !h.object.userData.isLightAura && !(h.object instanceof THREE.Sprite));
    if (hits.length === 0) return null;
    let cur: THREE.Object3D | null = hits[0].object;
    while (cur && !cur.userData.objectId) {
      cur = cur.parent;
    }
    return (cur?.userData.objectId as string | undefined) ?? null;
  }

  private raycastCameraPlane(clientX: number, clientY: number, out: THREE.Vector3): boolean {
    const rect = this.renderer.domElement.getBoundingClientRect();
    _pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    _pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    _raycaster.setFromCamera(_pointerNdc, this.camera);
    return _raycaster.ray.intersectPlane(_dragPlane, out) !== null;
  }

  private handleWheel = (e: WheelEvent): void => {
    if (!e.altKey || this.selectedIds.length === 0) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const dir = e.deltaY > 0 ? 1 : -1;
    const step = e.shiftKey ? 0.35 : 0.14;
    this.callbacks.onWheelDepthNudge?.(dir * step);
  };

  private handlePointerDown = (e: PointerEvent): void => {
    if (e.button !== 0) return;
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
    this.pointerDownOnGizmo = this.transformControls.axis !== null;
    if (this.pointerDownOnGizmo) return;

    // Friendly 1-Motion Direct Drag: clicking & dragging ANY unlocked shape selects and moves it smoothly!
    if (this.toolMode !== 'orbit' && !e.shiftKey) {
      const hitId = this.raycastObjectId(e.clientX, e.clientY);
      if (hitId) {
        const hitRec = this.nodes.get(hitId);
        if (!hitRec || !hitRec.group.visible || hitRec.group.userData.locked) return;

        let activeIds = this.selectedIds;
        if (!this.selectedIds.includes(hitId)) {
          // Immediately select the clicked shape (or its whole group unless Alt is held) for 1-motion dragging
          const clickedGroupId = hitRec.group.userData.groupId as string | null | undefined;
          let expandedIds = [hitId];
          if (clickedGroupId && !e.altKey) {
            const members: string[] = [];
            this.nodes.forEach((rec, id) => {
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
          this.selectedIds = expandedIds;
          activeIds = expandedIds;
          this.syncSelectionGizmo();
          this.callbacks.onSelectObject?.(hitId, false);
        }

        const isMulti = activeIds.length > 1;
        const movableIds = activeIds.filter((id) => {
          const r = this.nodes.get(id);
          return r && r.group.visible && !r.group.userData.locked;
        });
        if (movableIds.length === 0) return;

        const target = isMulti ? this.multiPivot : this.nodes.get(movableIds[0])?.group ?? null;
        if (!target) return;

        if (isMulti) {
          this.updateSelectionHelper();
          _selBox.getCenter(_tmpVec);
          this.multiPivot.position.copy(_tmpVec);
          this.multiPivot.rotation.set(0, 0, 0, 'YXZ');
          this.multiPivot.scale.set(1, 1, 1);
          this.multiPivot.updateMatrixWorld(true);
          _pivotInv.copy(this.multiPivot.matrixWorld).invert();
          this.multiDragStart.clear();
          for (const id of movableIds) {
            const rec = this.nodes.get(id);
            if (!rec) continue;
            rec.group.updateMatrixWorld(true);
            this.multiDragStart.set(
              id,
              new THREE.Matrix4().multiplyMatrices(_pivotInv, rec.group.matrixWorld)
            );
          }
          this.isMultiPivotActive = true;
        }

        // Prevent OrbitControls from orbiting while dragging directly on the shape
        e.stopImmediatePropagation();
        this.controls.enabled = false;

        this.camera.getWorldDirection(_dragNormal);
        _dragPlane.setFromNormalAndCoplanarPoint(_dragNormal, target.position);
        const startHit = new THREE.Vector3();
        if (!this.raycastCameraPlane(e.clientX, e.clientY, startHit)) {
          startHit.copy(target.position);
        }

        // Prepare horizontal floor-slide plane at target's Y height (for Ctrl+Drag flat floor slide)
        _floorDragPlane.setFromNormalAndCoplanarPoint(_worldUp, target.position);
        const startFloorHit = new THREE.Vector3();
        const rect = this.renderer.domElement.getBoundingClientRect();
        _pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        _pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        _raycaster.setFromCamera(_pointerNdc, this.camera);
        if (!_raycaster.ray.intersectPlane(_floorDragPlane, startFloorHit)) {
          startFloorHit.copy(target.position);
        }

        const mode: 'translate' | 'rotate' | 'scale' =
          this.toolMode === 'rotate'
            ? 'rotate'
            : this.toolMode === 'scale'
              ? 'scale'
              : 'translate';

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
    }
  };

  private handleWindowPointerMove = (e: PointerEvent): void => {
    const drag = this.directDrag;
    if (!drag) return;
    const dx = e.clientX - drag.startClientX;
    const dy = e.clientY - drag.startClientY;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    drag.moved = true;
    this.isDraggingGizmo = true;
    this.suppressNextClick = true;
    this.renderer.domElement.style.cursor =
      drag.mode === 'scale' ? 'nesw-resize' : 'grabbing';

    const target = drag.isMulti
      ? this.multiPivot
      : drag.singleId
        ? this.nodes.get(drag.singleId)?.group ?? null
        : null;
    if (!target) return;

    const snap = e.shiftKey || this.lastEnv.snapToGrid;

    if (drag.mode === 'rotate') {
      // Silky camera-relative quaternion arcball rotation (zero gimbal confusion from any angle!)
      _qStart.setFromEuler(drag.pivotStartRot);
      this.camera.getWorldDirection(_localForward);
      _camRight.crossVectors(_localForward, _worldUp).normalize();
      if (_camRight.lengthSq() < 0.01) _camRight.set(1, 0, 0);

      if (e.altKey) {
        let rollDeg = -dx * 0.55;
        if (snap) rollDeg = Math.round(rollDeg / 15) * 15;
        _qRoll.setFromAxisAngle(_localForward, rollDeg * DEG2RAD);
        _rotQuat.multiplyQuaternions(_qRoll, _qStart);
        _rotEuler.setFromQuaternion(_rotQuat, 'YXZ');
        target.rotation.copy(_rotEuler);
        this.callbacks.onGizmoHudChange?.(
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
        this.callbacks.onGizmoHudChange?.(
          `Turn ${Math.round(_rotEuler.y * RAD2DEG)}° · Tilt ${Math.round(_rotEuler.x * RAD2DEG)}°${snap ? ' · 15° Snap' : ''}`
        );
      }
      this.hideDragGuides();
    } else if (drag.mode === 'scale') {
      // Smooth symmetric exponential scaling (feels equally fluid shrinking or enlarging!)
      let factor = Math.max(0.15, Math.min(5.0, Math.exp((dx - dy) * 0.0052)));
      if (snap) factor = Math.max(0.2, Math.round(factor * 10) / 10);
      target.scale.set(
        Math.max(0.08, drag.pivotStartScale.x * factor),
        Math.max(0.08, drag.pivotStartScale.y * factor),
        Math.max(0.08, drag.pivotStartScale.z * factor)
      );
      this.callbacks.onGizmoHudChange?.(
        `Size ${Math.round(target.scale.x * 100)}%${snap ? ' · Snap' : ''}`
      );
      this.hideDragGuides();
    } else if (e.altKey) {
      // Alt + Drag pushes object smoothly toward/away from camera (Front / Back)
      let depthDelta = dy * 0.018;
      if (snap) depthDelta = Math.round(depthDelta * 4) / 4;
      this.camera.getWorldDirection(_localForward);
      _localForward.y = 0;
      if (_localForward.lengthSq() < 0.01) _localForward.set(0, 0, -1);
      _localForward.normalize();
      target.position.copy(drag.pivotStartPos).addScaledVector(_localForward, -depthDelta);
      if (!e.ctrlKey && Math.abs(target.position.z) < 0.07) target.position.z = 0;
      const z = target.position.z;
      this.callbacks.onGizmoHudChange?.(`Push Front / Back · Z ${z >= 0 ? '+' : ''}${z.toFixed(2)}`);
      this.updateDragGuides(target.position);
    } else if (e.ctrlKey || e.metaKey) {
      // Ctrl/Cmd + Drag slides smoothly flat along the floor plane (XZ locked Y)
      const rect = this.renderer.domElement.getBoundingClientRect();
      _pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      _pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      _raycaster.setFromCamera(_pointerNdc, this.camera);
      if (_raycaster.ray.intersectPlane(_floorDragPlane, _floorDragHit)) {
        _dragDelta.subVectors(_floorDragHit, drag.startFloorHit);
        let nx = Math.max(-14, Math.min(14, drag.pivotStartPos.x + _dragDelta.x));
        const ny = drag.pivotStartPos.y;
        let nz = Math.max(-14, Math.min(14, drag.pivotStartPos.z + _dragDelta.z));
        if (snap) {
          nx = Math.round(nx * 4) / 4;
          nz = Math.round(nz * 4) / 4;
        } else {
          if (Math.abs(nx) < 0.07) nx = 0;
          if (Math.abs(nz) < 0.07) nz = 0;
        }
        target.position.set(nx, ny, nz);
        this.callbacks.onGizmoHudChange?.(
          `Floor Slide · X ${nx.toFixed(2)} · Z ${nz >= 0 ? '+' : ''}${nz.toFixed(2)}`
        );
        this.updateDragGuides(target.position);
      }
    } else {
      if (this.raycastCameraPlane(e.clientX, e.clientY, _dragHit)) {
        _dragDelta.subVectors(_dragHit, drag.startHitWorld);
        let nx = drag.pivotStartPos.x + _dragDelta.x;
        let ny = drag.pivotStartPos.y + _dragDelta.y;
        let nz = drag.pivotStartPos.z + _dragDelta.z;
        if (snap) {
          nx = Math.round(nx * 4) / 4;
          ny = Math.round(ny * 4) / 4;
          nz = Math.round(nz * 4) / 4;
        } else {
          // Soft magnetic snap to world center axes X=0 / Z=0 for effortless alignment
          if (Math.abs(nx) < 0.07) nx = 0;
          if (Math.abs(nz) < 0.07) nz = 0;
        }
        target.position.set(nx, ny, nz);
        this.callbacks.onGizmoHudChange?.(
          `X ${nx.toFixed(2)} · Y ${ny.toFixed(2)} · Z ${nz >= 0 ? '+' : ''}${nz.toFixed(2)}`
        );
        this.updateDragGuides(target.position);
      }
    }

    if (drag.isMulti && this.multiDragStart.size > 0) {
      this.multiPivot.updateMatrixWorld(true);
      for (const [id, relMat] of this.multiDragStart.entries()) {
        const rec = this.nodes.get(id);
        if (!rec) continue;
        _childWorldMat.multiplyMatrices(this.multiPivot.matrixWorld, relMat);
        _childWorldMat.decompose(_decompPos, _decompQuat, _decompScale);
        _decompEuler.setFromQuaternion(_decompQuat, 'YXZ');
        rec.group.position.copy(_decompPos);
        rec.group.rotation.copy(_decompEuler);
        rec.group.scale.copy(_decompScale);
      }
    }

    this.updateSelectionHelper();
    this.requestRender();
  };

  private handleWindowPointerUp = (): void => {
    window.removeEventListener('pointermove', this.handleWindowPointerMove);
    window.removeEventListener('pointerup', this.handleWindowPointerUp);
    window.removeEventListener('pointercancel', this.handleWindowPointerUp);
    const drag = this.directDrag;
    this.directDrag = null;
    this.isDraggingGizmo = false;
    this.controls.enabled = true;
    this.renderer.domElement.style.cursor = 'default';
    this.hideDragGuides();
    this.callbacks.onGizmoHudChange?.(null);

    if (!drag || !drag.moved) return;

    if (drag.isMulti && this.multiDragStart.size > 0) {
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
    } else if (drag.singleId) {
      const rec = this.nodes.get(drag.singleId);
      if (rec) {
        this.updateSelectionHelper();
        this.callbacks.onTransformCommit?.(drag.singleId, {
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
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (e.button !== 0) return;
    if (this.pointerDownOnGizmo || this.suppressNextClick || this.isDraggingGizmo) {
      this.pointerDownOnGizmo = false;
      this.suppressNextClick = false;
      return;
    }
    if (this.toolMode === 'orbit') return;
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
    computeMeshOnlyBounds(rec.group, _tmpBox);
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
    computeMeshOnlyBounds(this.sceneRoot, _tmpBox);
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
    computeMeshOnlyBounds(rec.group, _tmpBox);
    if (_tmpBox.isEmpty()) return 0;
    const deltaY = -_tmpBox.min.y;
    return Number((rec.group.position.y + deltaY).toFixed(2));
  }

  /**
   * Smart depth stacking: slides selected object(s) cleanly in front of or behind
   * all other visible objects in the scene using exact 3D bounding-box clearance.
   */
  public computeDepthStackZ(
    ids: string[],
    direction: 'front' | 'back'
  ): ObjectTransformSnapshot[] {
    if (ids.length === 0) return [];
    const idSet = new Set(ids);
    _selBox.makeEmpty();
    _othersBox.makeEmpty();
    this.nodes.forEach((rec, id) => {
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
      // If already in front/behind, give a gentle extra nudge so repeated clicks still respond
      if (direction === 'front' && deltaZ < 0.01) deltaZ = 0.18;
      if (direction === 'back' && deltaZ > -0.01) deltaZ = -0.18;
    }

    const out: ObjectTransformSnapshot[] = [];
    for (const id of ids) {
      const rec = this.nodes.get(id);
      if (!rec || rec.group.userData.locked) continue;
      out.push({
        id,
        position: [
          Number(rec.group.position.x.toFixed(2)),
          Number(rec.group.position.y.toFixed(2)),
          Number((rec.group.position.z + deltaZ).toFixed(2)),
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
    return out;
  }

  /**
   * Push selected object(s) forward (+delta) or back (-delta) along World Z or Local facing vector.
   */
  public computeNudgeDepth(
    ids: string[],
    delta: number,
    useLocalForward = false
  ): ObjectTransformSnapshot[] {
    const out: ObjectTransformSnapshot[] = [];
    for (const id of ids) {
      const rec = this.nodes.get(id);
      if (!rec || rec.group.userData.locked) continue;
      _localForward.set(0, 0, 1);
      if (useLocalForward) {
        _localForward.applyEuler(rec.baseRot).normalize();
      }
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

  /**
   * Camera-relative 6-direction nudge so Left/Right/Up/Down/Front/Back always matches the user's screen view!
   */
  public computeCameraNudge(
    ids: string[],
    dir: 'left' | 'right' | 'up' | 'down' | 'front' | 'back',
    step = 0.25
  ): ObjectTransformSnapshot[] {
    const towardCam = new THREE.Vector3().subVectors(this.camera.position, this.controls.target);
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
      const rec = this.nodes.get(id);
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

  /**
   * Instant zero-re-render GPU color preview while dragging the color picker.
   */
  public previewColor(
    ids: string[],
    field: 'color' | 'sideColor' | 'gradientColor',
    hex: string
  ): void {
    if (!hex || hex === 'transparent') return;
    let dirty = false;
    for (const id of ids) {
      const rec = this.nodes.get(id);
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
    if (dirty) this.requestRender();
  }

  /**
   * Rotate single or multi-selected objects cleanly around their shared bounding-box center!
   */
  public computeRotateSelection(
    ids: string[],
    deltaDeg: [number, number, number]
  ): ObjectTransformSnapshot[] {
    const valid = ids
      .map((id) => ({ id, rec: this.nodes.get(id) }))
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
      return [
        {
          id,
          position: [
            Number(rec.group.position.x.toFixed(2)),
            Number(rec.group.position.y.toFixed(2)),
            Number(rec.group.position.z.toFixed(2)),
          ],
          rotation: [
            wrap(rec.group.rotation.x * RAD2DEG + deltaDeg[0]),
            wrap(rec.group.rotation.y * RAD2DEG + deltaDeg[1]),
            wrap(rec.group.rotation.z * RAD2DEG + deltaDeg[2]),
          ],
          scale: [
            Number(rec.group.scale.x.toFixed(2)),
            Number(rec.group.scale.y.toFixed(2)),
            Number(rec.group.scale.z.toFixed(2)),
          ],
        },
      ];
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
    _camDir.subVectors(this.camera.position, this.controls.target);
    if (_camDir.lengthSq() < 0.01) _camDir.set(0.35, 0.3, 1);
    _camDir.normalize();
    _camGoalPos.copy(_camGoalTarget).addScaledVector(_camDir, dist);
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
    _camDir.subVectors(this.camera.position, this.controls.target);
    if (_camDir.lengthSq() < 0.01) _camDir.set(0.35, 0.3, 1);
    _camDir.normalize();
    _camGoalPos.copy(_camGoalTarget).addScaledVector(_camDir, dist);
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
    this.transformControls.setSize(mode === 'rotate' ? 1.14 : 1.08);
    this.syncSelectionGizmo();
    this.requestRender();
  }

  public setGizmoSpace(space: 'world' | 'local'): void {
    this.gizmoSpace = space;
    this.transformControls.setSpace(space);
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
      computeMeshOnlyBounds(rec.group, _tmpBox);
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
    const stageStyle = env.stageStyle ?? (env.showFloor ? 'shadow' : 'none');
    const lightAngle = env.lightAngle ?? 0;
    const shadowSoftness = env.shadowSoftness ?? 1.0;
    const floorReflection = env.floorReflection ?? 0.65;
    const envKey = `${this.isDarkTheme}|${env.backdrop}|${env.customBackdropColor ?? ''}|${env.lighting}|${env.exposure ?? 1}|${lightAngle}|${shadowSoftness}|${floorReflection}|${stageStyle}|${env.showGrid}|${env.showFloor}|${env.snapToGrid}|${env.autoSpin}|${env.motionPlaying !== false}`;
    if (envKey === this.lastEnvKey) return;
    this.lastEnvKey = envKey;

    this.autoSpin = env.autoSpin && !this.isSoftwareGl && !this.reducedMotion;
    this.motionPlaying = env.motionPlaying !== false && !this.reducedMotion;

    // Snap-to-grid on TransformControls
    this.transformControls.setTranslationSnap(env.snapToGrid ? 0.25 : null);
    this.transformControls.setRotationSnap(env.snapToGrid ? 15 * DEG2RAD : null);
    this.transformControls.setScaleSnap(env.snapToGrid ? 0.1 : null);

    const effectiveMode =
      env.backdrop === 'auto' ? (this.isDarkTheme ? 'dark' : 'light') : env.backdrop;

    let bgColor: THREE.Color | null = new THREE.Color(0xf4f6fa);
    let gridCenter = 0xcbd5e1;
    let gridLines = 0xe2e8f0;
    let shadowOpacity = 0.13;
    let isDarkSurface = false;

    if (effectiveMode === 'dark') {
      bgColor = new THREE.Color(0x131620);
      gridCenter = 0x2d3748;
      gridLines = 0x1e2536;
      shadowOpacity = 0.34;
      isDarkSurface = true;
    } else if (effectiveMode === 'midnight') {
      bgColor = new THREE.Color(0x0b1120);
      gridCenter = 0x1e3a5f;
      gridLines = 0x13223a;
      shadowOpacity = 0.38;
      isDarkSurface = true;
    } else if (effectiveMode === 'transparent') {
      bgColor = null;
      gridCenter = this.isDarkTheme ? 0x334155 : 0xcbd5e1;
      gridLines = this.isDarkTheme ? 0x1e293b : 0xe2e8f0;
      shadowOpacity = 0.12;
      isDarkSurface = this.isDarkTheme;
    } else if (effectiveMode === 'custom') {
      bgColor = new THREE.Color(env.customBackdropColor || '#1E293B');
      const luma = bgColor.r * 0.299 + bgColor.g * 0.587 + bgColor.b * 0.114;
      isDarkSurface = luma < 0.45;
      gridCenter = isDarkSurface ? 0x334155 : 0xcbd5e1;
      gridLines = isDarkSurface ? 0x1e293b : 0xe2e8f0;
      shadowOpacity = isDarkSurface ? 0.32 : 0.14;
    }

    if (bgColor === null) {
      this.scene.background = null;
      this.renderer.setClearColor(0x000000, 0);
    } else {
      this.scene.background = bgColor;
    }

    // Only rebuild GridHelper when its color scheme actually changes (huge perf win!)
    const gridColorKey = `${gridCenter}|${gridLines}`;
    if (gridColorKey !== this.lastGridColorsKey) {
      this.lastGridColorsKey = gridColorKey;
      this.scene.remove(this.gridHelper);
      this.gridHelper.geometry.dispose();
      if (Array.isArray(this.gridHelper.material)) {
        this.gridHelper.material.forEach((m) => m.dispose());
      } else {
        this.gridHelper.material.dispose();
      }
      this.gridHelper = new THREE.GridHelper(24, 24, gridCenter, gridLines);
      this.gridHelper.position.y = 0.002;
      this.scene.add(this.gridHelper);
    }
    this.gridHelper.visible = env.showGrid && effectiveMode !== 'transparent';

    const showStageGeometry = effectiveMode !== 'transparent';
    const softnessFactor = Math.max(0.2, Math.min(2.0, shadowSoftness));
    this.keyLight.shadow.radius = 1.5 + softnessFactor * 4.5;
    (this.shadowFloor.material as THREE.ShadowMaterial).opacity = Math.min(
      0.55,
      shadowOpacity * (1.28 - softnessFactor * 0.24)
    );
    this.shadowFloor.visible = showStageGeometry && (stageStyle === 'shadow' || stageStyle === 'mirror');

    const refl = Math.max(0, Math.min(1, floorReflection));
    const mirrorMat = this.mirrorFloor.material as THREE.MeshPhysicalMaterial;
    mirrorMat.color.setHex(isDarkSurface ? 0x181f2e : 0xe8edf5);
    mirrorMat.opacity = (isDarkSurface ? 0.45 : 0.32) + refl * 0.42;
    mirrorMat.roughness = Math.max(0.03, 0.38 - refl * 0.34);
    mirrorMat.metalness = 0.15 + refl * 0.65;
    mirrorMat.clearcoat = 0.4 + refl * 0.6;
    mirrorMat.clearcoatRoughness = Math.max(0.02, 0.22 - refl * 0.18);
    mirrorMat.envMapIntensity = 0.9 + refl * 1.4;
    mirrorMat.needsUpdate = true;
    this.mirrorFloor.visible = showStageGeometry && stageStyle === 'mirror';

    const podiumDeck = this.podiumGroup.children[0] as THREE.Mesh | undefined;
    const podiumTrim = this.podiumGroup.children[1] as THREE.Mesh | undefined;
    const podiumBase = this.podiumGroup.children[2] as THREE.Mesh | undefined;
    if (podiumDeck?.material instanceof THREE.MeshPhysicalMaterial) {
      podiumDeck.material.color.setHex(isDarkSurface ? 0x1e2536 : 0xf1f5f9);
      podiumDeck.material.roughness = Math.max(0.08, 0.36 - refl * 0.24);
      podiumDeck.material.clearcoat = 0.25 + refl * 0.65;
    }
    if (podiumTrim?.material instanceof THREE.MeshPhysicalMaterial) {
      podiumTrim.material.color.setHex(
        env.lighting === 'warm' || env.lighting === 'sunset'
          ? 0xf59e0b
          : env.lighting === 'rim'
            ? 0x22d3ee
            : 0x3b82f6
      );
    }
    if (podiumBase?.material instanceof THREE.MeshPhysicalMaterial) {
      podiumBase.material.color.setHex(isDarkSurface ? 0x111622 : 0xcbd5e1);
    }
    this.podiumGroup.visible = showStageGeometry && stageStyle === 'podium';

    const rig = LIGHTING_CONFIGS[env.lighting] ?? LIGHTING_CONFIGS.studio;
    const rad = lightAngle * DEG2RAD;
    const cosA = Math.cos(rad);
    const sinA = Math.sin(rad);
    const rotXZ = (pos: [number, number, number]): [number, number, number] => [
      pos[0] * cosA - pos[2] * sinA,
      pos[1],
      pos[0] * sinA + pos[2] * cosA,
    ];

    this.keyLight.color.setHex(rig.keyColor);
    this.keyLight.intensity = rig.keyInt;
    this.keyLight.position.set(...rotXZ(rig.keyPos));
    this.hemiLight.color.setHex(rig.hemiSky);
    this.hemiLight.groundColor.setHex(rig.hemiGround);
    this.hemiLight.intensity = rig.hemiInt;
    this.rimLight.color.setHex(rig.rimColor);
    this.rimLight.intensity = rig.rimInt;
    this.rimLight.position.set(...rotXZ(rig.rimPos));
    if (this.softboxA) {
      this.softboxA.color.setHex(rig.softA);
      this.softboxA.position.set(...rotXZ([-4.5, 5.2, 4.2]));
      this.softboxA.lookAt(0, 1.0, 0);
    }
    if (this.softboxB) {
      this.softboxB.color.setHex(rig.softB);
      this.softboxB.position.set(...rotXZ([4.8, 3.6, -4.4]));
      this.softboxB.lookAt(0, 1.0, 0);
    }
    this.renderer.toneMappingExposure = rig.exposure * (env.exposure ?? 1);
  }

  private getGradientTexture(fromHex: string, toHex: string, angleDeg: number): THREE.CanvasTexture {
    const key = `${fromHex.toUpperCase()}|${toHex.toUpperCase()}|${Math.round(angleDeg)}`;
    const cached = this.gradientTexCache.get(key);
    if (cached) return cached;
    if (this.gradientTexCache.size >= 36) {
      const oldestKey = this.gradientTexCache.keys().next().value;
      if (oldestKey) {
        this.gradientTexCache.get(oldestKey)?.dispose();
        this.gradientTexCache.delete(oldestKey);
      }
    }
    const tex = createLinearGradientTexture(fromHex, toHex, angleDeg);
    this.gradientTexCache.set(key, tex);
    return tex;
  }

  private patchMaterialInPlace(
    mat: THREE.MeshPhysicalMaterial,
    obj: SceneObject3D,
    overrideHex?: string
  ): void {
    const preset = FINISH_PRESETS[obj.finish] ?? FINISH_PRESETS.ceramic;
    const hex = overrideHex || obj.color;
    const useGrad = Boolean(!overrideHex && obj.gradientColor);
    const isHolo = obj.finish === 'hologram';
    const lightActive = Boolean(obj.lightOn);
    const effectiveEmissive = lightActive
      ? Math.max(obj.emissiveIntensity, 0.95 + (obj.lightIntensity ?? 3.2) * 0.25)
      : obj.emissiveIntensity;
    const isLit = lightActive || obj.finish === 'neon' || effectiveEmissive > 0.05;

    if (useGrad && obj.gradientColor) {
      const gradTex = this.getGradientTexture(hex, obj.gradientColor, obj.gradientAngle ?? 45);
      if (mat.map !== gradTex) {
        mat.map = gradTex;
        mat.needsUpdate = true;
      }
      mat.color.set('#ffffff');
    } else {
      if (mat.map) {
        mat.map = null;
        mat.needsUpdate = true;
      }
      mat.color.set(hex);
    }

    mat.metalness = obj.metalness;
    mat.roughness = Math.max(0.04, obj.roughness);
    mat.clearcoat = obj.clearcoat;
    mat.iridescence = obj.iridescence ?? preset.iridescence;
    mat.iridescenceIOR = isHolo ? 1.72 : 1.35;
    mat.iridescenceThicknessRange = isHolo ? [160, 680] : [100, 400];
    mat.emissive.set(isLit ? hex : '#000000');
    mat.emissiveIntensity = effectiveEmissive;
  }

  private buildMaterial(obj: SceneObject3D, overrideHex?: string): THREE.MeshPhysicalMaterial {
    const preset = FINISH_PRESETS[obj.finish] ?? FINISH_PRESETS.ceramic;
    const hex = overrideHex || obj.color;
    const useGrad = Boolean(!overrideHex && obj.gradientColor);
    const isGlass = obj.finish === 'glass' || obj.finish === 'frosted';
    const isFrosted = obj.finish === 'frosted';
    const isHolo = obj.finish === 'hologram';
    const lightActive = Boolean(obj.lightOn);
    const effectiveEmissive = lightActive
      ? Math.max(obj.emissiveIntensity, 0.95 + (obj.lightIntensity ?? 3.2) * 0.25)
      : obj.emissiveIntensity;
    const isLit = lightActive || obj.finish === 'neon' || effectiveEmissive > 0.05;
    const useBrushed = Boolean(obj.brushed && obj.metalness >= 0.45 && !isGlass);
    const gradTex =
      useGrad && obj.gradientColor
        ? this.getGradientTexture(hex, obj.gradientColor, obj.gradientAngle ?? 45)
        : null;

    return new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(gradTex ? '#ffffff' : hex),
      map: gradTex,
      metalness: obj.metalness,
      roughness: Math.max(0.04, obj.roughness),
      clearcoat: obj.clearcoat,
      clearcoatRoughness: isFrosted ? 0.28 : 0.08,
      iridescence: obj.iridescence ?? preset.iridescence,
      iridescenceIOR: isHolo ? 1.72 : 1.35,
      iridescenceThicknessRange: isHolo ? [160, 680] : [100, 400],
      transmission: isGlass && !this.isSoftwareGl ? preset.transmission ?? (isFrosted ? 0.72 : 0.84) : 0,
      transparent: isGlass && this.isSoftwareGl,
      opacity: isGlass && this.isSoftwareGl ? (isFrosted ? 0.72 : 0.48) : 1,
      ior: isGlass ? (isFrosted ? 1.48 : 1.56) : 1.5,
      thickness: isGlass ? (isFrosted ? 0.95 : 0.68) : 0,
      emissive: isLit ? new THREE.Color(hex) : new THREE.Color(0x000000),
      emissiveIntensity: effectiveEmissive,
      bumpMap: useBrushed ? this.brushedBumpTex : null,
      bumpScale: useBrushed ? 0.008 : 0,
      envMapIntensity: isHolo ? 1.35 : 1.08,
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
          gradientColor: undefined,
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
      bevelSegments: Math.min(3, Math.max(2, segs)),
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
      applySculptDeform(geo, obj.curveArc ?? 0, obj.verticalArch ?? 0, obj.textWave ?? 0);
      normalizeGeometryUvsToBounds(geo);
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
        applySculptDeform(stepGeo, obj.curveArc ?? 0, obj.verticalArch ?? 0, obj.textWave ?? 0);
        normalizeGeometryUvsToBounds(stepGeo);
        addMesh(stepGeo, frontMat, depth * 0.44 + bevel.bevelThickness * 0.55);
      }
    };

    if (obj.kind === 'text') {
      const font = STUDIO3D_FONTS.find((f) => f.id === obj.fontId) ?? STUDIO3D_FONTS[0];
      const fontSpec = obj.customFontFamily
        ? { id: `custom:${obj.customFontFamily}`, canvasFont: `700 180px "${obj.customFontFamily}", sans-serif` }
        : { id: font.id, canvasFont: font.canvasFont };
      const rawText = (obj.text ?? '').replace(/\r/g, '');
      const processed = obj.uppercase ? rawText.toUpperCase() : rawText;
      const lines = processed
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l.length > 0);
      const effectiveLines = lines.length > 0 ? lines.slice(0, 3) : ['3D'];
      const traced = textLinesToShapes(
        effectiveLines,
        fontSpec,
        obj.letterSpacing ?? 0.04,
        1.02,
        Boolean(obj.textOutline)
      );
      buildExtrudedLogoMeshes(traced.shapes, 7);
      return out;
    }

    if (obj.kind === 'emblem' || obj.kind === 'svg') {
      const svgText =
        obj.kind === 'svg' && obj.customSvg
          ? obj.customSvg
          : STUDIO3D_EMBLEMS.find((e) => e.id === obj.emblemId)?.svg ?? STUDIO3D_EMBLEMS[0].svg;
      const traced = svgStringToShapes(svgText, 1.45);
      buildExtrudedLogoMeshes(traced.shapes, 9);
      return out;
    }

    if (obj.kind === 'photo') {
      return this.buildPhotoMeshes(obj, showWireframe, frontMat);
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
        normalizeGeometryUvsToBounds(bodyGeo);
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
          normalizeGeometryUvsToBounds(rimGeo);
          const rimMat = obj.sideFinish
            ? this.buildSideMaterial(obj, '#E5B84B')
            : this.buildMaterial(
                {
                  ...obj,
                  gradientColor: undefined,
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
      case 'blob':
        geo = buildOrganicBlobGeometry(
          obj.blobMorph ?? 0.28,
          obj.blobSeed ?? 12,
          this.isSoftwareGl ? 3 : 5
        );
        normalizeGeometryUvsToBounds(geo);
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
        normalizeGeometryUvsToBounds(geo);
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
        normalizeGeometryUvsToBounds(geo);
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

  private ensurePhotoTexture(rec: NodeRecord, obj: SceneObject3D): THREE.CanvasTexture {
    if (!rec.photoCanvas) {
      rec.photoCanvas = document.createElement('canvas');
      rec.photoCanvas.width = 512;
      rec.photoCanvas.height = 512;
      const ctx = rec.photoCanvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#1E293B';
        ctx.fillRect(0, 0, 512, 512);
      }
    }
    if (!rec.photoTexture) {
      const tex = new THREE.CanvasTexture(rec.photoCanvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = Math.min(16, this.renderer.capabilities.getMaxAnisotropy());
      tex.generateMipmaps = true;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      rec.photoTexture = tex;
    }

    const src = obj.photoSrc ?? '';
    const adj = obj.photoAdjust ?? DEFAULT_PHOTO_ADJUSTMENTS;
    const adjKey = JSON.stringify(adj);
    rec.photoAdjust = adj;

    if (src && (rec.photoSrc !== src || !rec.photoImg)) {
      rec.photoSrc = src;
      rec.photoAdjKey = adjKey;
      void loadPhotoImage(src)
        .then((img) => {
          if (this.disposed || rec.photoSrc !== src) return;
          rec.photoImg = img;
          if (rec.photoCanvas && rec.photoTexture) {
            renderGradedPhotoCanvas(img, rec.photoAdjust, rec.photoCanvas, 1280);
            rec.photoTexture.needsUpdate = true;
            this.requestRender();
          }
        })
        .catch(() => {
          // Keep clean dark backing if image cannot be decoded
        });
    } else if (rec.photoImg && rec.photoAdjKey !== adjKey) {
      rec.photoAdjKey = adjKey;
      renderGradedPhotoCanvas(rec.photoImg, adj, rec.photoCanvas, 1280);
      rec.photoTexture.needsUpdate = true;
    }

    return rec.photoTexture;
  }

  private buildPhotoMeshes(
    obj: SceneObject3D,
    showWireframe: boolean,
    frameMat: THREE.MeshPhysicalMaterial,
    photoTexture?: THREE.CanvasTexture
  ): THREE.Object3D[] {
    const out: THREE.Object3D[] = [];
    const frameStyle = obj.photoFrame ?? 'card';
    const aspect = resolvePhotoDisplayAspect(obj.photoAspect ?? 1.33, obj.photoAdjust);
    const curveArc = obj.curveArc ?? 0;

    // Fit nicely inside ~2.2 world units max span
    let photoW: number;
    let photoH: number;
    if (frameStyle === 'circle') {
      photoW = 2.0;
      photoH = 2.0;
    } else if (aspect >= 1) {
      photoW = 2.4;
      photoH = Math.max(0.85, 2.4 / aspect);
    } else {
      photoH = 2.25;
      photoW = Math.max(0.85, 2.25 * aspect);
    }

    const thickness = Math.max(0.03, Math.min(0.6, obj.depth ?? 0.12));
    const border = Math.max(0.04, Math.min(0.42, obj.photoBorder ?? 0.14));
    const radius = Math.max(0, Math.min(0.45, obj.cornerRadius ?? 0.12));
    const gloss = Math.max(0, Math.min(1, obj.photoGloss ?? 0.35));

    const addPart = (
      geo: THREE.BufferGeometry,
      mat: THREE.Material | THREE.Material[],
      x = 0,
      y = 0,
      z = 0
    ) => {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, y, z);
      mesh.castShadow = !this.isSoftwareGl;
      mesh.receiveShadow = !this.isSoftwareGl;
      mesh.userData.objectId = obj.id;
      out.push(mesh);
      if (showWireframe) {
        const lines = new THREE.LineSegments(
          new THREE.EdgesGeometry(geo, 22),
          new THREE.LineBasicMaterial({ color: 0x3b82f6, transparent: true, opacity: 0.65 })
        );
        lines.position.set(x, y, z);
        out.push(lines);
      }
    };

    // Backing / Frame geometry
    const sideMat = obj.sideColor || obj.sideFinish ? this.buildSideMaterial(obj) : frameMat;
    let photoOffsetY = 0;
    let photoZ = thickness * 0.5 + 0.008;

    const makePhotoMat = (extra?: { side?: THREE.Side; emissiveIntensity?: number }) =>
      new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        map: photoTexture ?? null,
        roughness: Math.max(0.08, 0.58 - gloss * 0.48),
        metalness: 0.02,
        clearcoat: gloss,
        clearcoatRoughness: 0.07,
        envMapIntensity: 0.42 + gloss * 0.45,
        emissive: extra?.emissiveIntensity ? new THREE.Color(0xffffff) : new THREE.Color(0x000000),
        emissiveMap: extra?.emissiveIntensity ? photoTexture ?? null : null,
        emissiveIntensity: extra?.emissiveIntensity ?? 0,
        side: extra?.side ?? THREE.FrontSide,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });

    // Procedural 3D Product & Device Mockups (Laptop, Tablet, Mug, Poster)
    if (frameStyle === 'laptop') {
      const scrW = 2.55;
      const scrH = 1.62;
      const lidW = scrW + 0.16;
      const lidH = scrH + 0.2;
      const baseD = 1.72;
      const baseH = 0.085;
      const deckY = -0.62;
      const hingeZ = -baseD * 0.5 + 0.06;

      // Aluminum unibody base deck
      const baseGeo = new RoundedBoxGeometry(lidW + 0.04, baseH, baseD, 3, 0.035);
      addPart(baseGeo, frameMat, 0, deckY, 0);

      // Subtle dark hinge barrel
      const hingeGeo = new THREE.CylinderGeometry(0.038, 0.038, lidW * 0.72, 16);
      hingeGeo.rotateZ(Math.PI * 0.5);
      const darkBezelMat = new THREE.MeshPhysicalMaterial({
        color: 0x0b0f19,
        metalness: 0.35,
        roughness: 0.28,
        clearcoat: 0.85,
      });
      addPart(hingeGeo, darkBezelMat, 0, deckY + baseH * 0.5, hingeZ);

      // Procedural keyboard + glass trackpad plane
      const kbPlane = new THREE.PlaneGeometry(lidW - 0.14, baseD - 0.16);
      kbPlane.rotateX(-Math.PI * 0.5);
      const kbMat = new THREE.MeshPhysicalMaterial({
        map: this.laptopKeyboardTex,
        roughness: 0.42,
        metalness: 0.15,
        clearcoat: 0.25,
      });
      addPart(kbPlane, kbMat, 0, deckY + baseH * 0.5 + 0.004, 0.02);

      // Hinged display lid group (tilted back naturally at -14°)
      const lidPivot = new THREE.Group();
      lidPivot.position.set(0, deckY + baseH * 0.5, hingeZ);
      lidPivot.rotation.x = -0.22;
      lidPivot.userData.objectId = obj.id;

      const lidBody = new THREE.Mesh(
        new RoundedBoxGeometry(lidW, lidH, 0.055, 3, 0.028),
        sideMat
      );
      lidBody.position.set(0, lidH * 0.5, 0);
      lidBody.castShadow = !this.isSoftwareGl;
      lidBody.receiveShadow = !this.isSoftwareGl;
      lidBody.userData.objectId = obj.id;
      lidPivot.add(lidBody);

      const bezelMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(lidW - 0.05, lidH - 0.05),
        darkBezelMat
      );
      bezelMesh.position.set(0, lidH * 0.5, 0.029);
      bezelMesh.userData.objectId = obj.id;
      lidPivot.add(bezelMesh);

      const scrMesh = new THREE.Mesh(
        buildRoundedPhotoPlaneGeo(scrW, scrH, 0.03, false, 0),
        makePhotoMat({ emissiveIntensity: 0.14 })
      );
      scrMesh.position.set(0, lidH * 0.5 - 0.015, 0.033);
      scrMesh.userData.objectId = obj.id;
      scrMesh.userData.isPhotoFace = true;
      lidPivot.add(scrMesh);

      out.push(lidPivot);
      return out;
    }

    if (frameStyle === 'tablet') {
      const tabW = aspect >= 1 ? 2.45 : 1.78;
      const tabH = aspect >= 1 ? 1.78 : 2.45;
      const frameW = tabW + 0.18;
      const frameH = tabH + 0.18;
      const tDepth = Math.max(0.06, Math.min(0.16, thickness));

      const chassisGeo = new RoundedBoxGeometry(frameW, frameH, tDepth, 4, 0.14);
      addPart(chassisGeo, sideMat, 0, 0, 0);

      const bezelMat = new THREE.MeshPhysicalMaterial({
        color: 0x090d16,
        metalness: 0.25,
        roughness: 0.16,
        clearcoat: 1,
      });
      const glassGeo = new THREE.ExtrudeGeometry(
        buildRoundedRectShape(frameW - 0.04, frameH - 0.04, 0.12),
        { depth: 0.012, bevelEnabled: false, curveSegments: 16 }
      );
      glassGeo.center();
      addPart(glassGeo, bezelMat, 0, 0, tDepth * 0.5 + 0.002);

      // Subtle camera dot on top bezel
      const camGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.01, 16);
      camGeo.rotateX(Math.PI * 0.5);
      addPart(camGeo, new THREE.MeshBasicMaterial({ color: 0x1e293b }), 0, frameH * 0.5 - 0.048, tDepth * 0.5 + 0.009);

      const scrMesh = new THREE.Mesh(
        buildRoundedPhotoPlaneGeo(tabW, tabH, 0.075, false, 0),
        makePhotoMat({ emissiveIntensity: 0.12 })
      );
      scrMesh.position.set(0, 0, tDepth * 0.5 + 0.012);
      scrMesh.userData.objectId = obj.id;
      scrMesh.userData.isPhotoFace = true;
      out.push(scrMesh);
      return out;
    }

    if (frameStyle === 'mug') {
      const mugR = 0.78;
      const mugH = 1.62;
      const wall = 0.085;

      // Outer glazed ceramic wall
      const outerGeo = new THREE.CylinderGeometry(mugR, mugR * 0.96, mugH, 48, 1, true);
      addPart(outerGeo, frameMat, 0, 0, 0);

      // Inner hollow wall + interior bottom
      const innerGeo = new THREE.CylinderGeometry(mugR - wall, mugR * 0.96 - wall, mugH - 0.08, 40, 1, true);
      const innerMat = frameMat.clone();
      innerMat.side = THREE.BackSide;
      addPart(innerGeo, innerMat, 0, 0.04, 0);

      const innerFloorGeo = new THREE.CircleGeometry(mugR * 0.96 - wall, 36);
      innerFloorGeo.rotateX(-Math.PI * 0.5);
      addPart(innerFloorGeo, frameMat, 0, -mugH * 0.5 + 0.1, 0);

      // Smooth lip torus rim + base disc
      const rimGeo = new THREE.TorusGeometry(mugR - wall * 0.5, wall * 0.52, 16, 48);
      rimGeo.rotateX(Math.PI * 0.5);
      addPart(rimGeo, sideMat, 0, mugH * 0.5, 0);

      const bottomGeo = new THREE.CylinderGeometry(mugR * 0.96, mugR * 0.92, 0.1, 40);
      addPart(bottomGeo, frameMat, 0, -mugH * 0.5 + 0.04, 0);

      // Ergonomic C-handle on right side
      const handleGeo = new THREE.TorusGeometry(0.42, 0.088, 18, 32, Math.PI * 1.12);
      const handleMesh = new THREE.Mesh(handleGeo, sideMat);
      handleMesh.position.set(mugR - 0.05, 0.02, 0);
      handleMesh.rotation.z = -Math.PI * 0.56;
      handleMesh.castShadow = !this.isSoftwareGl;
      handleMesh.receiveShadow = !this.isSoftwareGl;
      handleMesh.userData.objectId = obj.id;
      out.push(handleMesh);

      // Curved wrap artwork around the front 210° of the mug
      const wrapArc = Math.PI * 1.18;
      const wrapGeo = new THREE.CylinderGeometry(
        mugR + 0.008,
        mugR * 0.96 + 0.008,
        mugH * 0.74,
        48,
        1,
        true,
        -wrapArc * 0.5,
        wrapArc
      );
      const wrapMesh = new THREE.Mesh(wrapGeo, makePhotoMat());
      wrapMesh.position.set(0, 0.02, 0);
      wrapMesh.userData.objectId = obj.id;
      wrapMesh.userData.isPhotoFace = true;
      out.push(wrapMesh);
      return out;
    }

    if (frameStyle === 'poster') {
      const pW = aspect >= 1 ? 2.2 : 1.72;
      const pH = aspect >= 1 ? Math.max(1.25, 2.2 / aspect) : 2.38;
      const borderW = Math.max(0.06, border * 0.75);
      const totalW = pW + borderW * 2;
      const totalH = pH + borderW * 2;

      // Slim gallery frame backing + perimeter rim
      const backGeo = new RoundedBoxGeometry(totalW, totalH, 0.065, 3, 0.02);
      addPart(backGeo, frameMat, 0, 0, 0);

      // Sleek matte studio easel kickstand behind the poster
      const standGeo = new RoundedBoxGeometry(totalW * 0.52, totalH * 0.62, 0.035, 2, 0.01);
      const standMesh = new THREE.Mesh(standGeo, sideMat);
      standMesh.position.set(0, -totalH * 0.16, -0.28);
      standMesh.rotation.x = 0.26;
      standMesh.castShadow = !this.isSoftwareGl;
      standMesh.userData.objectId = obj.id;
      out.push(standMesh);

      const photoMesh = new THREE.Mesh(
        buildRoundedPhotoPlaneGeo(pW, pH, 0.01, false, 0),
        makePhotoMat()
      );
      photoMesh.position.set(0, 0, 0.038);
      photoMesh.userData.objectId = obj.id;
      photoMesh.userData.isPhotoFace = true;
      out.push(photoMesh);
      return out;
    }

    if (frameStyle === 'circle') {
      const r = photoW * 0.5;
      const outerR = r + border * 0.72;
      const bodyShape = new THREE.Shape();
      bodyShape.absarc(0, 0, outerR, 0, Math.PI * 2, false);
      const bodyGeo = new THREE.ExtrudeGeometry(bodyShape, {
        depth: thickness,
        bevelEnabled: true,
        bevelThickness: Math.min(0.03, thickness * 0.25),
        bevelSize: 0.02,
        bevelSegments: 3,
        curveSegments: 48,
      });
      bodyGeo.center();
      addPart(bodyGeo, frameMat);

      // Raised outer metallic ring rim
      const rimShape = new THREE.Shape();
      rimShape.absarc(0, 0, outerR + 0.02, 0, Math.PI * 2, false);
      const hole = new THREE.Path();
      hole.absarc(0, 0, r - 0.01, 0, Math.PI * 2, true);
      rimShape.holes.push(hole);
      const rimGeo = new THREE.ExtrudeGeometry(rimShape, {
        depth: thickness + 0.045,
        bevelEnabled: true,
        bevelThickness: 0.014,
        bevelSize: 0.012,
        bevelSegments: 2,
        curveSegments: 48,
      });
      rimGeo.center();
      addPart(rimGeo, sideMat, 0, 0, 0.018);
      photoZ = thickness * 0.5 + 0.026;
    } else if (Math.abs(curveArc) >= 0.008) {
      // Curved cinema slab backing
      const padX = frameStyle === 'frameless' ? 0 : border;
      const padTop = frameStyle === 'frameless' ? 0 : border;
      const padBot = frameStyle === 'polaroid' ? border * 2.8 : padTop;
      const backW = photoW + padX * 2;
      const backH = photoH + padTop + padBot;
      photoOffsetY = (padBot - padTop) * 0.5;

      const backGeo = new THREE.BoxGeometry(backW, backH, thickness, 36, 4, 1);
      applySculptDeform(backGeo, curveArc, 0);
      addPart(backGeo, frameMat);
      photoZ = thickness * 0.5 + 0.008;
    } else {
      const padX =
        frameStyle === 'frameless'
          ? 0.01
          : frameStyle === 'device'
            ? Math.max(0.09, border * 0.72)
            : border;
      const padTop =
        frameStyle === 'frameless'
          ? 0.01
          : frameStyle === 'device'
            ? Math.max(0.18, border * 1.15)
            : border;
      const padBot =
        frameStyle === 'polaroid'
          ? Math.max(0.42, border * 2.95)
          : frameStyle === 'device'
            ? Math.max(0.18, border * 1.15)
            : padTop;

      const frameW = photoW + padX * 2;
      const frameH = photoH + padTop + padBot;
      const outerRadius =
        frameStyle === 'device'
          ? Math.max(0.16, radius + 0.08)
          : frameStyle === 'polaroid' || frameStyle === 'gallery'
            ? Math.min(0.08, radius * 0.5)
            : radius;
      photoOffsetY = (padBot - padTop) * 0.5;

      const bevelT = frameStyle === 'frameless' ? 0.012 : Math.min(0.028, thickness * 0.24);
      const bodyShape = buildRoundedRectShape(frameW, frameH, Math.max(0.01, outerRadius));
      const bodyGeo = new THREE.ExtrudeGeometry(bodyShape, {
        depth: thickness,
        bevelEnabled: true,
        bevelThickness: bevelT,
        bevelSize: bevelT * 0.75,
        bevelSegments: 3,
        curveSegments: 16,
      });
      bodyGeo.center();
      addPart(bodyGeo, [frameMat, sideMat]);
      photoZ = thickness * 0.5 + bevelT + 0.006;

      // Gallery museum raised perimeter lip OR sleek Device frame accents
      if (frameStyle === 'gallery') {
        const outerLip = buildRoundedRectShape(frameW + 0.03, frameH + 0.03, Math.max(0.02, outerRadius));
        const innerCut = buildRoundedRectShape(photoW - 0.01, photoH - 0.01, 0.01);
        const holePts = innerCut.getPoints(16);
        if (THREE.ShapeUtils.area(holePts) > 0) holePts.reverse();
        outerLip.holes.push(new THREE.Path(holePts));
        const lipGeo = new THREE.ExtrudeGeometry(outerLip, {
          depth: thickness + 0.075,
          bevelEnabled: true,
          bevelThickness: 0.018,
          bevelSize: 0.014,
          bevelSegments: 2,
          curveSegments: 14,
        });
        lipGeo.center();
        addPart(lipGeo, sideMat, 0, 0, 0.034);
      } else if (frameStyle === 'device') {
        // Subtle pill speaker/camera island on top bezel
        const pillGeo = new RoundedBoxGeometry(
          Math.min(0.46, photoW * 0.24),
          0.065,
          0.02,
          2,
          0.025
        );
        const pillMat = new THREE.MeshPhysicalMaterial({
          color: 0x090d16,
          metalness: 0.5,
          roughness: 0.2,
          clearcoat: 1,
        });
        addPart(pillGeo, pillMat, 0, frameH * 0.5 - padTop * 0.5, photoZ + 0.002);
      }
    }

    // Crisp Photo Front Mesh (sRGB texture + optional clearcoat glass glaze)
    const innerRadius =
      frameStyle === 'card' || frameStyle === 'device'
        ? Math.max(0.02, radius * 0.72)
        : frameStyle === 'frameless'
          ? radius * 0.65
          : 0.005;

    const photoGeo = buildRoundedPhotoPlaneGeo(
      photoW,
      photoH,
      innerRadius,
      frameStyle === 'circle',
      curveArc
    );
    const photoMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: photoTexture ?? null,
      roughness: Math.max(0.08, 0.58 - gloss * 0.48),
      metalness: 0.02,
      clearcoat: gloss,
      clearcoatRoughness: 0.07,
      envMapIntensity: 0.42 + gloss * 0.45,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const photoMesh = new THREE.Mesh(photoGeo, photoMat);
    photoMesh.position.set(0, photoOffsetY, photoZ);
    photoMesh.castShadow = false;
    photoMesh.receiveShadow = !this.isSoftwareGl;
    photoMesh.userData.objectId = obj.id;
    photoMesh.userData.isPhotoFace = true;
    out.push(photoMesh);

    return out;
  }

  private syncNodeLight(rec: NodeRecord, obj: SceneObject3D): void {
    const enabled = Boolean(obj.lightOn) && obj.visible;
    if (!enabled) {
      if (rec.glowSprite) {
        rec.group.remove(rec.glowSprite);
        rec.glowSprite.material.dispose();
        rec.glowSprite = undefined;
      }
      return;
    }

    const intensity = Math.max(0.4, Math.min(8, obj.lightIntensity ?? 3.2));

    if (!rec.glowSprite) {
      const spriteMat = new THREE.SpriteMaterial({
        map: this.lightGlowTex,
        color: new THREE.Color(obj.color),
        transparent: true,
        opacity: Math.min(0.72, 0.22 + intensity * 0.08),
        depthWrite: false,
        blending: THREE.NormalBlending,
      });
      const sprite = new THREE.Sprite(spriteMat);
      sprite.position.set(0, 0, -0.06);
      sprite.userData.isLightAura = true;
      rec.glowSprite = sprite;
      rec.group.add(sprite);
    } else {
      rec.glowSprite.material.color.set(obj.color);
      rec.glowSprite.material.opacity = Math.min(0.72, 0.22 + intensity * 0.08);
      if (rec.glowSprite.parent !== rec.group) rec.group.add(rec.glowSprite);
    }
    const auraSpan = 2.25 + intensity * 0.28;
    rec.glowSprite.scale.set(auraSpan, auraSpan, 1);
  }

  private syncLightPool(objects: SceneObject3D[]): void {
    let slot = 0;
    for (const obj of objects) {
      if (slot >= this.lightPool.length) break;
      if (!obj.lightOn || !obj.visible) continue;
      const pl = this.lightPool[slot++];
      pl.color.set(obj.color);
      pl.intensity = Math.max(0.4, Math.min(8, obj.lightIntensity ?? 3.2));
      pl.distance = Math.max(4, Math.min(24, obj.lightRadius ?? 12));
      pl.position.set(obj.position[0], obj.position[1], obj.position[2] + 0.42);
    }
    for (let i = slot; i < this.lightPool.length; i++) {
      this.lightPool[i].intensity = 0;
    }
  }

  /**
   * Invalidates cached 3D text geometry so freshly loaded custom FontFace assets rebuild cleanly.
   */
  public invalidateTextGeometries(): void {
    clearTextShapeCache();
    for (const rec of this.nodes.values()) {
      if (rec.geoKey.includes('"kind":"text"')) {
        rec.geoKey = '';
      }
    }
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
        rec.photoTexture?.dispose();
        this.nodes.delete(id);
      }
    }

    for (const obj of objects) {
      const photoRot = (((obj.photoAdjust?.rotate90 ?? 0) % 360) + 360) % 360;
      const geoKey = JSON.stringify({
        kind: obj.kind,
        text: obj.text,
        uppercase: obj.uppercase,
        fontId: obj.fontId,
        customFontFamily: obj.customFontFamily ?? '',
        letterSpacing: obj.letterSpacing,
        curveArc: obj.curveArc,
        verticalArch: obj.verticalArch,
        textWave: obj.textWave ?? 0,
        textOutline: Boolean(obj.textOutline),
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
        blobMorph: obj.blobMorph,
        blobSeed: obj.blobSeed,
        photoAspect: obj.photoAspect,
        photoFrame: obj.photoFrame,
        photoBorder: obj.photoBorder,
        photoRotSwapped: photoRot === 90 || photoRot === 270,
        photoCropAspect: obj.photoAdjust?.cropAspect ?? 'original',
        wire: env.showWireframe,
      });
      const matKey = JSON.stringify({
        color: obj.color,
        gradientColor: obj.gradientColor ?? '',
        gradientAngle: obj.gradientAngle ?? 45,
        sideColor: obj.sideColor,
        sideFinish: obj.sideFinish,
        finish: obj.finish,
        metalness: obj.metalness,
        roughness: obj.roughness,
        clearcoat: obj.clearcoat,
        iridescence: obj.iridescence,
        emissiveIntensity: obj.emissiveIntensity,
        brushed: obj.brushed,
        lightOn: Boolean(obj.lightOn),
        lightIntensity: obj.lightIntensity,
        photoGloss: obj.photoGloss,
      });

      const isGlassLike = obj.finish === 'glass' || obj.finish === 'frosted';
      const matTopoKey = JSON.stringify({
        isGlass: isGlassLike,
        isFrosted: obj.finish === 'frosted',
        hasGrad: Boolean(obj.gradientColor),
        useBrushed: Boolean(obj.brushed && obj.metalness >= 0.45 && !isGlassLike),
        hasSide: Boolean(obj.sideColor || obj.sideFinish),
        sideFinish: obj.sideFinish ?? '',
      });

      let rec = this.nodes.get(obj.id);
      if (!rec) {
        const group = new THREE.Group();
        group.rotation.order = 'YXZ';
        group.userData.objectId = obj.id;
        this.sceneRoot.add(group);
        rec = {
          group,
          geoKey: '',
          matKey: '',
          matTopoKey: '',
          basePos: new THREE.Vector3(),
          baseRot: new THREE.Euler(0, 0, 0, 'YXZ'),
          baseScale: new THREE.Vector3(1, 1, 1),
          motion: 'none',
          motionSpeed: 1,
        };
        this.nodes.set(obj.id, rec);
      }

      rec.group.userData.locked = obj.locked;
      rec.group.userData.groupId = obj.groupId ?? null;
      rec.group.visible = obj.visible;
      rec.motion = obj.motion ?? 'none';
      rec.motionSpeed = obj.motionSpeed ?? 1;

      // Update graded photo texture IN-PLACE without rebuilding geometry (60fps sliders!)
      let activePhotoTex: THREE.CanvasTexture | undefined;
      if (obj.kind === 'photo') {
        activePhotoTex = this.ensurePhotoTexture(rec, obj);
      }

      if (rec.geoKey !== geoKey || rec.matKey !== matKey) {
        const isPlate = obj.kind === 'shape' && Boolean(obj.shape?.startsWith('plate-'));
        const isPhoto = obj.kind === 'photo';
        const isStepped = obj.bevelProfile === 'stepped';
        const primaryMesh = rec.group.children.find(
          (c): c is THREE.Mesh => c instanceof THREE.Mesh && !c.userData.isLightAura
        );
        const canPatchInPlace =
          rec.geoKey === geoKey &&
          rec.matTopoKey === matTopoKey &&
          !isPlate &&
          !isPhoto &&
          !isStepped &&
          !obj.sideFinish &&
          Boolean(primaryMesh);

        if (canPatchInPlace && primaryMesh) {
          if (Array.isArray(primaryMesh.material) && primaryMesh.material.length >= 2) {
            this.patchMaterialInPlace(primaryMesh.material[0] as THREE.MeshPhysicalMaterial, obj);
            this.patchMaterialInPlace(
              primaryMesh.material[1] as THREE.MeshPhysicalMaterial,
              obj,
              obj.sideColor
            );
          } else if (primaryMesh.material instanceof THREE.MeshPhysicalMaterial) {
            this.patchMaterialInPlace(primaryMesh.material, obj);
          }
          rec.matKey = matKey;
        } else if (
          rec.geoKey === geoKey &&
          !isPlate &&
          !isPhoto &&
          !isStepped &&
          Boolean(primaryMesh)
        ) {
          const mesh = primaryMesh!;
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
          // Detach reusable PointLight before clearing meshes so we don't lose its reference
          if (rec.pointLight) rec.group.remove(rec.pointLight);
          if (rec.glowSprite) {
            rec.group.remove(rec.glowSprite);
            rec.glowSprite.material.dispose();
            rec.glowSprite = undefined;
          }
          disposeObjectTree(rec.group);
          rec.group.clear();
          let meshes: THREE.Object3D[];
          try {
            meshes = isPhoto
              ? this.buildPhotoMeshes(obj, env.showWireframe, this.buildMaterial(obj), activePhotoTex)
              : this.buildObjectMeshes(obj, env.showWireframe);
          } catch {
            // Safe fallback mesh if malformed SVG or degenerate geometry parameters occur
            const fallback = new THREE.Mesh(
              new RoundedBoxGeometry(1.1, 1.1, 0.35, 3, 0.08),
              this.buildMaterial(obj)
            );
            fallback.userData.objectId = obj.id;
            meshes = [fallback];
          }
          for (const m of meshes) rec.group.add(m);
          rec.geoKey = geoKey;
          rec.matKey = matKey;
          rec.matTopoKey = matTopoKey;
        }
      }

      // Sync interactive per-object PointLight & soft glow aura
      this.syncNodeLight(rec, obj);

      const isActivelyDragged =
        (this.isDraggingGizmo || Boolean(this.directDrag?.moved)) &&
        this.selectedIds.includes(obj.id);
      if (!isActivelyDragged) {
        rec.basePos.set(obj.position[0], obj.position[1], obj.position[2]);
        rec.baseRot.set(
          obj.rotation[0] * DEG2RAD,
          obj.rotation[1] * DEG2RAD,
          obj.rotation[2] * DEG2RAD,
          'YXZ'
        );
        rec.baseScale.set(obj.scale[0], obj.scale[1], obj.scale[2]);
        rec.group.position.copy(rec.basePos);
        rec.group.rotation.copy(rec.baseRot);
        rec.group.scale.copy(rec.baseScale);
      }
    }

    this.syncLightPool(objects);

    if (this.motionPlaying) {
      this.applyMotionAtTime(this.motionClockSec);
    }

    this.syncSelectionGizmo();
    this.requestRender();
  }

  private hasActiveMotion(): boolean {
    for (const rec of this.nodes.values()) {
      if (rec.motion !== 'none' && rec.group.visible) return true;
    }
    return false;
  }

  private applyMotionAtTime(tSec: number): void {
    for (const [id, rec] of this.nodes.entries()) {
      if (rec.motion === 'none') continue;
      if (
        (this.isDraggingGizmo || Boolean(this.directDrag?.moved)) &&
        this.selectedIds.includes(id)
      ) {
        continue;
      }
      const speed = Math.max(0.25, Math.min(3, rec.motionSpeed || 1));
      // Period = 4 / speed seconds so 4s Video & GIF exports loop seamlessly
      const w = tSec * speed * (Math.PI * 0.5);
      rec.group.position.copy(rec.basePos);
      rec.group.rotation.copy(rec.baseRot);
      rec.group.scale.copy(rec.baseScale);

      switch (rec.motion) {
        case 'spin':
          rec.group.rotation.y = rec.baseRot.y + w;
          break;
        case 'float':
          rec.group.position.y = rec.basePos.y + Math.sin(w) * 0.22;
          rec.group.rotation.z = rec.baseRot.z + Math.sin(w * 0.5) * 0.045;
          break;
        case 'pulse': {
          const factor = 1 + Math.sin(w) * 0.09;
          rec.group.scale.multiplyScalar(factor);
          break;
        }
        case 'orbit':
          rec.group.position.x = rec.basePos.x + Math.cos(w) * 0.36;
          rec.group.position.z = rec.basePos.z + Math.sin(w) * 0.36;
          rec.group.rotation.y = rec.baseRot.y + Math.sin(w) * 0.18;
          break;
        case 'bounce': {
          const b = Math.abs(Math.sin(w));
          rec.group.position.y = rec.basePos.y + b * 0.38;
          const squash = b < 0.15 ? 1 - (0.15 - b) * 0.65 : 1;
          rec.group.scale.set(
            rec.baseScale.x / Math.sqrt(squash),
            rec.baseScale.y * squash,
            rec.baseScale.z / Math.sqrt(squash)
          );
          break;
        }
        case 'sway':
          rec.group.rotation.y = rec.baseRot.y + Math.sin(w) * 0.36;
          rec.group.rotation.x = rec.baseRot.x + Math.cos(w) * 0.06;
          break;
      }
    }
  }

  public getExportDimensions(resolution: ExportResolutionId): { width: number; height: number } {
    const vw = Math.max(320, this.container.clientWidth || 1280);
    const vh = Math.max(240, this.container.clientHeight || 720);
    let w = 1920;
    let h = 1080;

    switch (resolution) {
      case 'hd':
        w = 1920;
        h = 1080;
        break;
      case '2k':
        w = 2560;
        h = 1440;
        break;
      case '4k':
        w = 3840;
        h = 2160;
        break;
      case '4k-square':
        w = 4096;
        h = 4096;
        break;
      case '4k-portrait':
        w = 2160;
        h = 3840;
        break;
      case 'social-avatar':
        w = 1080;
        h = 1080;
        break;
      case 'social-banner':
        w = 2560;
        h = 1440;
        break;
      case 'social-reel':
        w = 1080;
        h = 1920;
        break;
      case 'social-post':
        w = 1440;
        h = 1800;
        break;
      case 'app-icon':
        w = 1024;
        h = 1024;
        break;
      case 'viewport-3x':
      default: {
        const factor = 3;
        w = Math.round(vw * factor);
        h = Math.round(vh * factor);
        break;
      }
    }

    // Respect GPU max renderbuffer / viewport limits safely
    const gl = this.renderer.getContext();
    const maxRb = Number(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) || 4096);
    const maxVp = gl.getParameter(gl.MAX_VIEWPORT_DIMS) as Int32Array | number[] | null;
    const hardCap = Math.min(
      this.isSoftwareGl ? 2560 : 4096,
      maxRb,
      maxVp ? Math.min(maxVp[0] || 4096, maxVp[1] || 4096) : 4096
    );
    if (Math.max(w, h) > hardCap) {
      const s = hardCap / Math.max(w, h);
      w = Math.max(256, Math.round(w * s));
      h = Math.max(256, Math.round(h * s));
    }
    return { width: w, height: h };
  }

  /**
   * Ultra-fast (<2ms) micro thumbnail capture for local vault sidebar previews.
   * Temporarily hides gizmo & selection helper for 1 clean frame and restores immediately.
   */
  public captureThumbnailDataUrl(width = 160, height = 100): string | null {
    if (this.disposed || this.contextLost || this.isExporting) return null;
    const prevSel = this.selectionHelper.visible;
    const prevGizmo = this.transformHelper.visible;
    const prevGuide = this.dragGuideGroup.visible;
    try {
      this.selectionHelper.visible = false;
      this.transformHelper.visible = false;
      this.dragGuideGroup.visible = false;
      this.renderer.render(this.scene, this.camera);

      const src = this.renderer.domElement;
      if (!src || src.width < 8 || src.height < 8) return null;
      const out = document.createElement('canvas');
      out.width = width;
      out.height = height;
      const ctx = out.getContext('2d');
      if (!ctx) return null;

      ctx.fillStyle = this.isDarkTheme ? '#131620' : '#F4F6FA';
      ctx.fillRect(0, 0, width, height);

      const srcAspect = src.width / src.height;
      const dstAspect = width / height;
      let sx = 0;
      let sy = 0;
      let sw = src.width;
      let sh = src.height;
      if (srcAspect > dstAspect) {
        sw = src.height * dstAspect;
        sx = (src.width - sw) * 0.5;
      } else {
        sh = src.width / dstAspect;
        sy = (src.height - sh) * 0.5;
      }
      ctx.drawImage(src, sx, sy, sw, sh, 0, 0, width, height);
      const webp = out.toDataURL('image/webp', 0.74);
      if (webp.startsWith('data:image/webp') && webp.length < 24_000) return webp;
      return out.toDataURL('image/jpeg', 0.72);
    } catch {
      return null;
    } finally {
      this.selectionHelper.visible = prevSel;
      this.transformHelper.visible = prevGizmo;
      this.dragGuideGroup.visible = prevGuide;
      this.renderer.render(this.scene, this.camera);
    }
  }

  /**
   * Studio Ultra High-Resolution Exporter (up to 4K / 4096×4096 px, PNG / JPG / WebP).
   * Promotes all 3D photo textures to 2048px+ before capture and cleanly restores viewport state.
   */
  public async exportStudioImage(options: StudioExportOptions): Promise<StudioExportResult> {
    if (this.disposed || this.contextLost) {
      throw new Error('3D viewport is currently unavailable. Please wait a moment and try again.');
    }

    this.isExporting = true;
    const prevBg = this.scene.background;
    const prevClearColor = this.renderer.getClearColor(new THREE.Color());
    const prevClearAlpha = this.renderer.getClearAlpha();
    const prevGrid = this.gridHelper.visible;
    const prevFloor = this.shadowFloor.visible;
    const prevMirror = this.mirrorFloor.visible;
    const prevPodium = this.podiumGroup.visible;
    const prevSel = this.selectionHelper.visible;
    const prevGizmo = this.transformHelper.visible;
    const prevDpr = this.renderer.getPixelRatio();
    const prevAspect = this.camera.aspect;
    const prevW = Math.max(100, this.container.clientWidth);
    const prevH = Math.max(100, this.container.clientHeight);
    const prevShadowW = this.keyLight.shadow.mapSize.width;
    const prevShadowH = this.keyLight.shadow.mapSize.height;

    const wantAlpha = options.transparent && options.format !== 'jpeg';
    const shouldTrimAlpha = wantAlpha && options.trimAlpha !== false;
    const { width: targetW, height: targetH } = this.getExportDimensions(options.resolution);
    const promotedRecs: NodeRecord[] = [];
    // Track glass/frosted transmission materials swapped for crystal-clear alpha export
    const swappedGlassMats: {
      mat: THREE.MeshPhysicalMaterial;
      transmission: number;
      transparent: boolean;
      opacity: number;
    }[] = [];

    try {
      // Yield 1 frame so React paints "Rendering…" smoothly before 4K GPU capture
      await new Promise<void>((r) => requestAnimationFrame(() => r()));
      if (this.disposed) {
        throw new Error('Export cancelled.');
      }

      // Ensure every photo node finishes decoding and promotes to 2048px for razor-sharp 4K output
      for (const rec of this.nodes.values()) {
        if (rec.photoSrc && !rec.photoImg) {
          try {
            rec.photoImg = await loadPhotoImage(rec.photoSrc);
          } catch {
            // Keep fallback texture if source is invalid
          }
        }
        if (rec.photoImg && rec.photoCanvas && rec.photoTexture) {
          renderGradedPhotoCanvas(rec.photoImg, rec.photoAdjust, rec.photoCanvas, 2048);
          rec.photoTexture.needsUpdate = true;
          promotedRecs.push(rec);
        }
      }

      this.selectionHelper.visible = false;
      this.transformHelper.visible = false;
      this.dragGuideGroup.visible = false;
      this.gridHelper.visible = false;

      if (wantAlpha) {
        // Hide ALL studio stage backdrops/floors/podiums for a 100% clean alpha cutout
        this.scene.background = null;
        this.shadowFloor.visible = false;
        this.mirrorFloor.visible = false;
        this.podiumGroup.visible = false;
        this.renderer.setClearColor(0x000000, 0);

        // Three.js physical transmission pass renders against an opaque internal buffer;
        // swap to luminous physical translucency during alpha export so glass/frosted logos stay crisp!
        this.sceneRoot.traverse((obj) => {
          if (!(obj instanceof THREE.Mesh)) return;
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) {
            if (m instanceof THREE.MeshPhysicalMaterial && m.transmission > 0.05) {
              swappedGlassMats.push({
                mat: m,
                transmission: m.transmission,
                transparent: m.transparent,
                opacity: m.opacity,
              });
              m.transmission = 0;
              m.transparent = true;
              m.opacity = m.roughness > 0.2 ? 0.82 : 0.72;
              m.needsUpdate = true;
            }
          }
        });
      } else if (this.scene.background === null) {
        this.scene.background = new THREE.Color(this.isDarkTheme ? 0x131620 : 0xf4f6fa);
      }

      // Upgrade shadow map crisply for 4K exports on hardware GPUs
      if (!this.isSoftwareGl && Math.max(targetW, targetH) >= 2048) {
        this.keyLight.shadow.mapSize.set(2048, 2048);
        this.keyLight.shadow.map?.dispose();
        this.keyLight.shadow.map = null;
      }

      this.camera.aspect = targetW / targetH;
      this.camera.updateProjectionMatrix();
      this.renderer.setPixelRatio(1);
      this.renderer.setSize(targetW, targetH, false);
      if (wantAlpha) {
        this.renderer.clear(true, true, true);
      }
      this.renderer.render(this.scene, this.camera);

      const src = this.renderer.domElement;
      let outCanvas: HTMLCanvasElement = src;

      if (shouldTrimAlpha) {
        // Fast <= 1024px alpha-bounds probe (runs in <3ms instead of allocating a 67MB 4K ImageData!)
        const probeScale = Math.min(1, 1024 / Math.max(src.width, src.height));
        const probeW = Math.max(64, Math.round(src.width * probeScale));
        const probeH = Math.max(64, Math.round(src.height * probeScale));
        const probe = document.createElement('canvas');
        probe.width = probeW;
        probe.height = probeH;
        const pCtx = probe.getContext('2d', { willReadFrequently: true });
        if (pCtx) {
          pCtx.clearRect(0, 0, probeW, probeH);
          pCtx.drawImage(src, 0, 0, probeW, probeH);
          const data = pCtx.getImageData(0, 0, probeW, probeH).data;
          let minX = probeW;
          let minY = probeH;
          let maxX = 0;
          let maxY = 0;
          for (let y = 0; y < probeH; y++) {
            const row = y * probeW;
            for (let x = 0; x < probeW; x++) {
              if (data[(row + x) * 4 + 3] > 8) {
                if (x < minX) minX = x;
                if (y < minY) minY = y;
                if (x > maxX) maxX = x;
                if (y > maxY) maxY = y;
              }
            }
          }
          if (maxX > minX && maxY > minY) {
            const invScaleX = src.width / probeW;
            const invScaleY = src.height / probeH;
            const fullMinX = Math.floor(minX * invScaleX);
            const fullMinY = Math.floor(minY * invScaleY);
            const fullMaxX = Math.ceil((maxX + 1) * invScaleX);
            const fullMaxY = Math.ceil((maxY + 1) * invScaleY);
            const pad = Math.round(Math.min(src.width, src.height) * 0.045);
            const sx = Math.max(0, fullMinX - pad);
            const sy = Math.max(0, fullMinY - pad);
            const sw = Math.min(src.width - sx, fullMaxX - fullMinX + pad * 2);
            const sh = Math.min(src.height - sy, fullMaxY - fullMinY + pad * 2);
            const trimmed = document.createElement('canvas');
            trimmed.width = sw;
            trimmed.height = sh;
            const tCtx = trimmed.getContext('2d');
            if (tCtx) {
              tCtx.clearRect(0, 0, sw, sh);
              tCtx.drawImage(src, sx, sy, sw, sh, 0, 0, sw, sh);
              outCanvas = trimmed;
            }
          }
        }
      }

      const mime =
        options.format === 'jpeg'
          ? 'image/jpeg'
          : options.format === 'webp'
            ? 'image/webp'
            : 'image/png';
      const quality =
        options.format === 'png'
          ? undefined
          : Math.max(0.75, Math.min(1, options.quality ?? 0.98));

      const finalW = outCanvas.width;
      const finalH = outCanvas.height;
      const encode = (targetMime: string, q?: number) =>
        new Promise<Blob | null>((resolve) => {
          outCanvas.toBlob((b) => resolve(b), targetMime, q);
        });

      let blob = await encode(mime, quality);
      // Graceful fallback to lossless PNG if WebView lacks WebP encoder
      if (!blob && mime === 'image/webp') {
        blob = await encode('image/png');
      }
      if (!blob) {
        throw new Error('Failed to encode high-resolution image.');
      }

      return { blob, width: finalW, height: finalH };
    } finally {
      // Restore swapped glass materials
      for (const s of swappedGlassMats) {
        s.mat.transmission = s.transmission;
        s.mat.transparent = s.transparent;
        s.mat.opacity = s.opacity;
        s.mat.needsUpdate = true;
      }
      // Restore preview photo resolution, shadow map, clear color, renderer size & helpers
      for (const rec of promotedRecs) {
        if (rec.photoImg && rec.photoCanvas && rec.photoTexture) {
          renderGradedPhotoCanvas(rec.photoImg, rec.photoAdjust, rec.photoCanvas, 1280);
          rec.photoTexture.needsUpdate = true;
        }
      }
      if (this.keyLight.shadow.mapSize.width !== prevShadowW) {
        this.keyLight.shadow.mapSize.set(prevShadowW, prevShadowH);
        this.keyLight.shadow.map?.dispose();
        this.keyLight.shadow.map = null;
      }
      this.camera.aspect = prevAspect;
      this.camera.updateProjectionMatrix();
      this.renderer.setClearColor(prevClearColor, prevClearAlpha);
      this.renderer.setPixelRatio(prevDpr);
      this.renderer.setSize(prevW, prevH, false);
      this.scene.background = prevBg;
      this.gridHelper.visible = prevGrid;
      this.shadowFloor.visible = prevFloor;
      this.mirrorFloor.visible = prevMirror;
      this.podiumGroup.visible = prevPodium;
      this.selectionHelper.visible = prevSel;
      this.transformHelper.visible = prevGizmo;
      this.isExporting = false;
      this.requestRender();
    }
  }

  public async capturePngBlob(options: { transparent: boolean; scale?: number }): Promise<Blob> {
    const res = await this.exportStudioImage({
      resolution: options.scale && options.scale >= 2 ? '2k' : 'hd',
      format: 'png',
      transparent: options.transparent,
    });
    return res.blob;
  }

  /**
   * Records a smooth, loopable 360° turntable OR live scene-motion showcase video (.webm, up to 60fps).
   */
  public async exportTurntableVideo(options?: {
    durationSec?: number;
    mode?: 'turntable' | 'motion';
    onProgress?: (pct: number) => void;
  }): Promise<Blob> {
    if (this.disposed || this.contextLost) {
      throw new Error('3D viewport is unavailable right now.');
    }
    const canvas = this.renderer.domElement;
    if (typeof canvas.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
      throw new Error('Video recording is not supported in this browser.');
    }

    const durationSec = Math.max(2, Math.min(10, options?.durationSec ?? 4));
    const durationMs = durationSec * 1000;
    const mode = options?.mode ?? 'turntable';
    const mimeCandidates = [
      'video/webm;codecs=vp9',
      'video/webm;codecs=vp8',
      'video/webm',
    ];
    const mimeType = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || 'video/webm';

    this.isExporting = true;
    const prevSel = this.selectionHelper.visible;
    const prevGizmo = this.transformHelper.visible;
    const prevGrid = this.gridHelper.visible;
    const prevRotY = this.sceneRoot.rotation.y;
    const prevBg = this.scene.background;

    try {
      this.selectionHelper.visible = false;
      this.transformHelper.visible = false;
      this.dragGuideGroup.visible = false;
      this.gridHelper.visible = false;
      if (this.scene.background === null) {
        this.scene.background = new THREE.Color(this.isDarkTheme ? 0x131620 : 0xf4f6fa);
      }

      const stream = canvas.captureStream(60);
      const chunks: BlobPart[] = [];
      const recorder = new MediaRecorder(stream, {
        mimeType,
        videoBitsPerSecond: 10_000_000,
      });
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      const stopped = new Promise<Blob>((resolve, reject) => {
        recorder.onstop = () => {
          stream.getTracks().forEach((t) => t.stop());
          resolve(new Blob(chunks, { type: mimeType }));
        };
        recorder.onerror = () => {
          stream.getTracks().forEach((t) => t.stop());
          reject(new Error('3D video encoding failed.'));
        };
      });

      recorder.start();
      const startTime = performance.now();

      await new Promise<void>((resolve) => {
        const step = () => {
          if (this.disposed) {
            resolve();
            return;
          }
          const elapsed = performance.now() - startTime;
          const t = Math.min(1, elapsed / durationMs);
          if (mode === 'turntable') {
            this.sceneRoot.rotation.y = prevRotY + t * Math.PI * 2;
          }
          if (this.hasActiveMotion()) {
            this.applyMotionAtTime(t * durationSec);
          }
          this.renderer.render(this.scene, this.camera);
          options?.onProgress?.(Math.round(t * 100));
          if (t < 1) {
            requestAnimationFrame(step);
          } else {
            resolve();
          }
        };
        requestAnimationFrame(step);
      });

      recorder.stop();
      return await stopped;
    } finally {
      this.sceneRoot.rotation.y = prevRotY;
      this.applyMotionAtTime(this.motionClockSec);
      this.scene.background = prevBg;
      this.selectionHelper.visible = prevSel;
      this.transformHelper.visible = prevGizmo;
      this.gridHelper.visible = prevGrid;
      this.isExporting = false;
      this.requestRender();
    }
  }

  /**
   * Encodes a smooth infinite-loop animated GIF (.gif) of either a 360° turntable or live scene motion.
   */
  public async exportAnimatedGif(options?: {
    durationSec?: number;
    width?: number;
    fps?: number;
    mode?: 'turntable' | 'motion';
    onProgress?: (pct: number) => void;
  }): Promise<Blob> {
    if (this.disposed || this.contextLost) {
      throw new Error('3D viewport is unavailable right now.');
    }
    const durationSec = Math.max(2, Math.min(6, options?.durationSec ?? 3.2));
    const fps = Math.max(10, Math.min(20, options?.fps ?? 15));
    const totalFrames = Math.round(durationSec * fps);
    const delayMs = Math.round(1000 / fps);
    const mode = options?.mode ?? (this.hasActiveMotion() ? 'motion' : 'turntable');

    const prevW = Math.max(100, this.container.clientWidth);
    const prevH = Math.max(100, this.container.clientHeight);
    const aspect = prevW / prevH;
    const outW = Math.max(240, Math.min(640, Math.round(options?.width ?? 480)));
    const outH = Math.max(180, Math.round(outW / aspect));

    this.isExporting = true;
    const prevSel = this.selectionHelper.visible;
    const prevGizmo = this.transformHelper.visible;
    const prevGrid = this.gridHelper.visible;
    const prevRotY = this.sceneRoot.rotation.y;
    const prevBg = this.scene.background;

    try {
      this.selectionHelper.visible = false;
      this.transformHelper.visible = false;
      this.dragGuideGroup.visible = false;
      this.gridHelper.visible = false;
      if (this.scene.background === null) {
        this.scene.background = new THREE.Color(this.isDarkTheme ? 0x131620 : 0xf4f6fa);
      }

      const captureCanvas = document.createElement('canvas');
      captureCanvas.width = outW;
      captureCanvas.height = outH;
      const ctx = captureCanvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('Unable to create GIF capture context.');

      const frames: GifFrameInput[] = [];
      const delayCs = Math.max(2, Math.round(delayMs / 10));
      for (let i = 0; i < totalFrames; i++) {
        if (this.disposed) break;
        const t = i / totalFrames;
        if (mode === 'turntable') {
          this.sceneRoot.rotation.y = prevRotY + t * Math.PI * 2;
        }
        if (this.hasActiveMotion()) {
          // Always span a full 4s motion cycle for seamless loop
          this.applyMotionAtTime(t * 4);
        }
        this.renderer.render(this.scene, this.camera);
        ctx.drawImage(this.renderer.domElement, 0, 0, outW, outH);
        const imgData = ctx.getImageData(0, 0, outW, outH);
        frames.push({ rgba: new Uint8ClampedArray(imgData.data), delayCs });
        options?.onProgress?.(Math.round(((i + 1) / totalFrames) * 85));
        // Yield every 6 frames so UI stays responsive
        if (i % 6 === 5) {
          await new Promise((r) => setTimeout(r, 0));
        }
      }

      const blob = encodeAnimatedGifBlob(outW, outH, frames);
      options?.onProgress?.(100);
      return blob;
    } finally {
      this.sceneRoot.rotation.y = prevRotY;
      this.applyMotionAtTime(this.motionClockSec);
      this.scene.background = prevBg;
      this.selectionHelper.visible = prevSel;
      this.transformHelper.visible = prevGizmo;
      this.gridHelper.visible = prevGrid;
      this.isExporting = false;
      this.requestRender();
    }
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
    if (this.disposed || this.isExporting) return;
    if (this.resizeRafId) return;
    this.resizeRafId = requestAnimationFrame(() => {
      this.resizeRafId = 0;
      if (this.disposed || this.isExporting) return;
      const width = Math.max(100, this.container.clientWidth);
      const height = Math.max(100, this.container.clientHeight);
      if (width === this.lastViewportW && height === this.lastViewportH) return;
      this.lastViewportW = width;
      this.lastViewportH = height;
      this.camera.aspect = width / height;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(width, height, false);
      this.requestRender();
    });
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
    if (this.disposed || this.contextLost || this.isExporting) return;
    if (this.renderBusy) {
      this.renderDirty = true;
      return;
    }
    this.renderBusy = true;
    this.frameId = requestAnimationFrame(() => {
      if (this.disposed || this.contextLost || this.isExporting) {
        this.renderBusy = false;
        return;
      }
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

      if (this.autoSpin && !this.isDraggingGizmo && !this.directDrag?.moved) {
        this.sceneRoot.rotation.y += dt * 0.45;
        needsMore = true;
      }

      if (this.motionPlaying && this.hasActiveMotion()) {
        this.motionClockSec += dt;
        this.applyMotionAtTime(this.motionClockSec);
        if (this.selectedIds.length > 0 && !this.isDraggingGizmo && !this.directDrag?.moved) {
          this.updateSelectionHelper();
        }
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

      // Emit live camera yaw/pitch for the interactive 3D ViewCube (>1.5° deadzone)
      if (this.callbacks.onCameraOrientationChange) {
        _camDir.subVectors(this.camera.position, this.controls.target);
        const radiusXZ = Math.hypot(_camDir.x, _camDir.z);
        const yawDeg = Math.round(Math.atan2(_camDir.x, _camDir.z) * RAD2DEG);
        const pitchDeg = Math.round(Math.atan2(_camDir.y, Math.max(0.0001, radiusXZ)) * RAD2DEG);
        if (
          Math.abs(yawDeg - this.lastCamOrientEmit.yaw) >= 2 ||
          Math.abs(pitchDeg - this.lastCamOrientEmit.pitch) >= 2
        ) {
          this.lastCamOrientEmit = { yaw: yawDeg, pitch: pitchDeg };
          this.callbacks.onCameraOrientationChange(yawDeg, pitchDeg);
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
    cancelAnimationFrame(this.resizeRafId);
    clearTimeout(this.frameId);
    this.resizeObserver.disconnect();
    this.transformControls.detach();
    this.transformControls.dispose();
    this.controls.dispose();

    window.removeEventListener('pointermove', this.handleWindowPointerMove);
    window.removeEventListener('pointerup', this.handleWindowPointerUp);
    window.removeEventListener('pointercancel', this.handleWindowPointerUp);
    const canvas = this.renderer.domElement;
    canvas.removeEventListener('pointerdown', this.handlePointerDown, true);
    canvas.removeEventListener('pointermove', this.handleCanvasHoverMove);
    canvas.removeEventListener('pointerup', this.handlePointerUp);
    canvas.removeEventListener('wheel', this.handleWheel, { capture: true });
    canvas.removeEventListener('dblclick', this.handleDoubleClick);
    canvas.removeEventListener('contextmenu', this.handleContextMenu);
    canvas.removeEventListener('webglcontextlost', this.handleContextLost);
    canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);

    this.nodes.forEach((rec) => {
      disposeObjectTree(rec.group);
      rec.photoTexture?.dispose();
    });
    this.nodes.clear();
    this.gridHelper.geometry.dispose();
    if (Array.isArray(this.gridHelper.material)) {
      this.gridHelper.material.forEach((m) => m.dispose());
    } else {
      this.gridHelper.material.dispose();
    }
    this.shadowFloor.geometry.dispose();
    (this.shadowFloor.material as THREE.Material).dispose();
    this.mirrorFloor.geometry.dispose();
    (this.mirrorFloor.material as THREE.Material).dispose();
    disposeObjectTree(this.podiumGroup);
    disposeObjectTree(this.dragGuideGroup);
    this.selectionHelper.dispose();
    this.envTexture?.dispose();
    this.brushedBumpTex.dispose();
    this.lightGlowTex.dispose();
    this.laptopKeyboardTex.dispose();
    this.gradientTexCache.forEach((tex) => tex.dispose());
    this.gradientTexCache.clear();
    this.renderer.dispose();
  }
}
