import * as THREE from 'three';
import type {
  CameraViewId,
  ExportFormatId,
  ExportResolutionId,
  ObjectKeyframe,
  ObjectMotionId,
  PhotoAdjustments,
  SavedCameraBookmark,
} from '../sceneTypes';

export const DEG2RAD = Math.PI / 180;
export const RAD2DEG = 180 / Math.PI;

export const CAMERA_VIEWS: Record<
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

export const LIGHTING_CONFIGS = {
  studio: {
    keyColor: 0xffffff,
    keyInt: 2.65,
    keyPos: [5.5, 8.5, 6.5] as [number, number, number],
    hemiSky: 0xffffff,
    hemiGround: 0xdbe2ec,
    hemiInt: 1.25,
    rimColor: 0xf1f5f9,
    rimInt: 1.15,
    rimPos: [-5.5, 4.5, -5.5] as [number, number, number],
    softA: 0xffffff,
    softB: 0xf8fafc,
    exposure: 1.18,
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

export interface NodeRecord {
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
  modelSrc?: string;
  modelOverrideMaterial?: boolean;
  modelLoadSeq?: number;
  basePos: THREE.Vector3;
  baseRot: THREE.Euler;
  baseScale: THREE.Vector3;
  motion: ObjectMotionId;
  motionSpeed: number;
  keyframes?: ObjectKeyframe[];
}

export interface SceneStats {
  objects: number;
  meshes: number;
  triangles: number;
}

export interface MarqueeRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface StudioExportOptions {
  resolution: ExportResolutionId;
  format: ExportFormatId;
  transparent: boolean;
  trimAlpha?: boolean;
  quality?: number;
}

export interface StudioExportResult {
  blob: Blob;
  width: number;
  height: number;
}

export interface BrandPackOptions {
  projectSlug: string;
  resolution?: ExportResolutionId;
  bookmarks?: SavedCameraBookmark[];
  onProgress?: (completed: number, total: number, label: string) => void;
}

export interface ObjectTransformSnapshot {
  id: string;
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
}

export interface DirectDragState {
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
}

export interface SmartSnapResult {
  dx: number;
  dz: number;
  snapLineX: number | null;
  snapLineZ: number | null;
  snapLabel: string | null;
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
  onMarqueeChange?: (rect: MarqueeRect | null) => void;
  onMarqueeSelect?: (ids: string[], additive: boolean) => void;
  onTimelineTick?: (timeSec: number) => void;
  onSceneStatsChange?: (stats: SceneStats) => void;
  onContextLost?: () => void;
  onContextRestored?: () => void;
}
