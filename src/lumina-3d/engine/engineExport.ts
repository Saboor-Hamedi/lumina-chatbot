import * as THREE from 'three';
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { encodeAnimatedGifBlob, type GifFrameInput } from '../gifEncoder';
import { loadPhotoImage, renderGradedPhotoCanvas } from '../photoProcessor';
import type { ExportMotionMode, ExportResolutionId, SavedCameraBookmark } from '../sceneTypes';
import { buildStoreZipBlob, type ZipFileInput } from '../utils/zipBuilder';
import type { StudioCamera } from './engineCamera';
import type { StudioStage } from './engineStage';
import {
  CAMERA_VIEWS,
  type BrandPackOptions,
  type NodeRecord,
  type StudioExportOptions,
  type StudioExportResult,
} from './engineTypes';

export interface EngineExportContext {
  container: HTMLElement;
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  getCamera: () => StudioCamera;
  controls: OrbitControls;
  sceneRoot: THREE.Group;
  stage: StudioStage;
  selectionHelper: THREE.Box3Helper;
  transformHelper: THREE.Object3D;
  nodes: Map<string, NodeRecord>;
  isSoftwareGl: boolean;
  isDarkTheme: () => boolean;
  isDisposed: () => boolean;
  isContextLost: () => boolean;
  isExporting: () => boolean;
  setExporting: (v: boolean) => void;
  hasActiveMotion: () => boolean;
  applyMotionAtTime: (tSec: number) => void;
  getMotionClockSec: () => number;
  renderFrame: (allowBloom: boolean) => void;
  resizePipeline: (w: number, h: number) => void;
  requestRender: () => void;
}

function hideHelperHandles(sceneRoot: THREE.Group): () => void {
  const hidden: THREE.Object3D[] = [];
  for (const child of sceneRoot.children) {
    if (child.visible && child.userData.isHelperHandle) {
      child.visible = false;
      hidden.push(child);
    }
  }
  return () => {
    for (const h of hidden) h.visible = true;
  };
}

function buildReelSplines(bookmarks?: SavedCameraBookmark[]) {
  if (!bookmarks || bookmarks.length < 2) return null;
  const posPts = bookmarks.map((b) => new THREE.Vector3(...b.position));
  const targetPts = bookmarks.map((b) => new THREE.Vector3(...b.target));
  return {
    posCurve: new THREE.CatmullRomCurve3(posPts, false, 'centripetal', 0.5),
    targetCurve: new THREE.CatmullRomCurve3(targetPts, false, 'centripetal', 0.5),
  };
}

function setCameraAspectForExport(cam: StudioCamera, aspect: number): () => void {
  if (cam instanceof THREE.PerspectiveCamera) {
    const prev = cam.aspect;
    cam.aspect = aspect;
    cam.updateProjectionMatrix();
    return () => {
      cam.aspect = prev;
      cam.updateProjectionMatrix();
    };
  }
  const prevLeft = cam.left;
  const prevRight = cam.right;
  const halfH = Math.max(0.5, (cam.top - cam.bottom) * 0.5);
  cam.left = -halfH * aspect;
  cam.right = halfH * aspect;
  cam.updateProjectionMatrix();
  return () => {
    cam.left = prevLeft;
    cam.right = prevRight;
    cam.updateProjectionMatrix();
  };
}

export function getExportDimensions(
  ctx: EngineExportContext,
  resolution: ExportResolutionId
): { width: number; height: number } {
  const vw = Math.max(320, ctx.container.clientWidth || 1280);
  const vh = Math.max(240, ctx.container.clientHeight || 720);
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
    default:
      w = Math.round(vw * 3);
      h = Math.round(vh * 3);
      break;
  }

  const gl = ctx.renderer.getContext();
  const maxRb = Number(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) || 4096);
  const maxVp = gl.getParameter(gl.MAX_VIEWPORT_DIMS) as Int32Array | number[] | null;
  const hardCap = Math.min(
    ctx.isSoftwareGl ? 2560 : 4096,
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

export function captureThumbnailDataUrl(
  ctx: EngineExportContext,
  width = 160,
  height = 100
): string | null {
  if (ctx.isDisposed() || ctx.isContextLost() || ctx.isExporting()) return null;
  const prevSel = ctx.selectionHelper.visible;
  const prevGizmo = ctx.transformHelper.visible;
  const prevGuide = ctx.stage.dragGuideGroup.visible;
  const restoreHandles = hideHelperHandles(ctx.sceneRoot);
  try {
    ctx.selectionHelper.visible = false;
    ctx.transformHelper.visible = false;
    ctx.stage.dragGuideGroup.visible = false;
    ctx.renderFrame(true);

    const src = ctx.renderer.domElement;
    if (!src || src.width < 8 || src.height < 8) return null;
    const out = document.createElement('canvas');
    out.width = width;
    out.height = height;
    const c2d = out.getContext('2d');
    if (!c2d) return null;

    c2d.fillStyle = ctx.isDarkTheme() ? '#1C202B' : '#F4F6FA';
    c2d.fillRect(0, 0, width, height);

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
    c2d.drawImage(src, sx, sy, sw, sh, 0, 0, width, height);
    const webp = out.toDataURL('image/webp', 0.74);
    if (webp.startsWith('data:image/webp') && webp.length < 24_000) return webp;
    return out.toDataURL('image/jpeg', 0.72);
  } catch {
    return null;
  } finally {
    restoreHandles();
    ctx.selectionHelper.visible = prevSel;
    ctx.transformHelper.visible = prevGizmo;
    ctx.stage.dragGuideGroup.visible = prevGuide;
    ctx.renderFrame(true);
  }
}

export async function exportStudioImage(
  ctx: EngineExportContext,
  options: StudioExportOptions
): Promise<StudioExportResult> {
  if (ctx.isDisposed() || ctx.isContextLost()) {
    throw new Error('3D viewport is currently unavailable. Please wait a moment and try again.');
  }

  ctx.setExporting(true);
  const prevBg = ctx.scene.background;
  const prevClearColor = ctx.renderer.getClearColor(new THREE.Color());
  const prevClearAlpha = ctx.renderer.getClearAlpha();
  const prevGrid = ctx.stage.gridHelper.visible;
  const prevFloor = ctx.stage.shadowFloor.visible;
  const prevMirror = ctx.stage.mirrorFloor.visible;
  const prevReflector = ctx.stage.reflectorFloor?.visible ?? false;
  const prevPodium = ctx.stage.podiumGroup.visible;
  const prevSel = ctx.selectionHelper.visible;
  const prevGizmo = ctx.transformHelper.visible;
  const prevDpr = ctx.renderer.getPixelRatio();
  const activeCam = ctx.getCamera();
  let restoreAspect: (() => void) | null = null;
  const prevW = Math.max(100, ctx.container.clientWidth);
  const prevH = Math.max(100, ctx.container.clientHeight);
  const prevShadowW = ctx.stage.keyLight.shadow.mapSize.width;
  const prevShadowH = ctx.stage.keyLight.shadow.mapSize.height;

  const wantAlpha = options.transparent && options.format !== 'jpeg';
  const shouldTrimAlpha = wantAlpha && options.trimAlpha !== false;
  const { width: targetW, height: targetH } = getExportDimensions(ctx, options.resolution);
  const promotedRecs: NodeRecord[] = [];
  const swappedGlassMats: {
    mat: THREE.MeshPhysicalMaterial;
    transmission: number;
    transparent: boolean;
    opacity: number;
  }[] = [];

  try {
    await new Promise<void>((r) => requestAnimationFrame(() => r()));
    if (ctx.isDisposed()) throw new Error('Export cancelled.');

    for (const rec of ctx.nodes.values()) {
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

    const restoreHandles = hideHelperHandles(ctx.sceneRoot);
    try {
      ctx.selectionHelper.visible = false;
      ctx.transformHelper.visible = false;
      ctx.stage.dragGuideGroup.visible = false;
      ctx.stage.gridHelper.visible = false;

    if (wantAlpha) {
      ctx.scene.background = null;
      ctx.stage.shadowFloor.visible = false;
      ctx.stage.mirrorFloor.visible = false;
      if (ctx.stage.reflectorFloor) ctx.stage.reflectorFloor.visible = false;
      ctx.stage.podiumGroup.visible = false;
      ctx.renderer.setClearColor(0x000000, 0);

      ctx.sceneRoot.traverse((obj) => {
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
    } else if (ctx.scene.background === null) {
      ctx.scene.background = new THREE.Color(ctx.isDarkTheme() ? 0x1c202b : 0xf4f6fa);
    }

    if (!ctx.isSoftwareGl && Math.max(targetW, targetH) >= 2048) {
      ctx.stage.keyLight.shadow.mapSize.set(2048, 2048);
      ctx.stage.keyLight.shadow.map?.dispose();
      ctx.stage.keyLight.shadow.map = null;
    }

    restoreAspect = setCameraAspectForExport(activeCam, targetW / targetH);
    ctx.renderer.setPixelRatio(1);
    ctx.renderer.setSize(targetW, targetH, false);
    ctx.resizePipeline(targetW, targetH);
    if (wantAlpha) ctx.renderer.clear(true, true, true);
    ctx.renderFrame(!wantAlpha);

    const src = ctx.renderer.domElement;
    let outCanvas: HTMLCanvasElement = src;

    if (shouldTrimAlpha) {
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
    if (!blob && mime === 'image/webp') blob = await encode('image/png');
    if (!blob) throw new Error('Failed to encode high-resolution image.');
    return { blob, width: finalW, height: finalH };
    } finally {
      restoreHandles();
    }
  } finally {
    for (const s of swappedGlassMats) {
      s.mat.transmission = s.transmission;
      s.mat.transparent = s.transparent;
      s.mat.opacity = s.opacity;
      s.mat.needsUpdate = true;
    }
    for (const rec of promotedRecs) {
      if (rec.photoImg && rec.photoCanvas && rec.photoTexture) {
        renderGradedPhotoCanvas(rec.photoImg, rec.photoAdjust, rec.photoCanvas, 1280);
        rec.photoTexture.needsUpdate = true;
      }
    }
    if (ctx.stage.keyLight.shadow.mapSize.width !== prevShadowW) {
      ctx.stage.keyLight.shadow.mapSize.set(prevShadowW, prevShadowH);
      ctx.stage.keyLight.shadow.map?.dispose();
      ctx.stage.keyLight.shadow.map = null;
    }
    restoreAspect?.();
    ctx.renderer.setClearColor(prevClearColor, prevClearAlpha);
    ctx.renderer.setPixelRatio(prevDpr);
    ctx.renderer.setSize(prevW, prevH, false);
    ctx.resizePipeline(prevW, prevH);
    ctx.scene.background = prevBg;
    ctx.stage.gridHelper.visible = prevGrid;
    ctx.stage.shadowFloor.visible = prevFloor;
    ctx.stage.mirrorFloor.visible = prevMirror;
    if (ctx.stage.reflectorFloor) ctx.stage.reflectorFloor.visible = prevReflector;
    ctx.stage.podiumGroup.visible = prevPodium;
    ctx.selectionHelper.visible = prevSel;
    ctx.transformHelper.visible = prevGizmo;
    ctx.setExporting(false);
    ctx.requestRender();
  }
}

/**
 * 1-Click Brand Pack (.ZIP) Exporter:
 * Captures 4 studio renders (up to 3 saved camera bookmarks or Hero + Front + Iso,
 * plus a 4th Transparent Cutout PNG) and packages them into a single Store-mode ZIP.
 */
export async function exportBrandPackZip(
  ctx: EngineExportContext,
  options: BrandPackOptions
): Promise<Blob> {
  if (ctx.isDisposed() || ctx.isContextLost()) {
    throw new Error('3D viewport is unavailable right now.');
  }
  const cam = ctx.getCamera();
  const prevCamPos = cam.position.clone();
  const prevCamTarget = ctx.controls.target.clone();
  const prevRootRotY = ctx.sceneRoot.rotation.y;
  const slug = options.projectSlug || 'lumina-3d';
  const resolution: ExportResolutionId = options.resolution ?? 'hd';

  interface ShotSpec {
    filename: string;
    label: string;
    pos: [number, number, number];
    target: [number, number, number];
    transparent: boolean;
  }

  const saved = (options.bookmarks ?? []).slice(0, 3);
  const shots: ShotSpec[] = [];

  if (saved.length > 0) {
    saved.forEach((bm, idx) => {
      const cleanName = bm.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || `view-${idx + 1}`;
      shots.push({
        filename: `${slug}-0${idx + 1}-${cleanName}.png`,
        label: bm.name,
        pos: bm.position,
        target: bm.target,
        transparent: false,
      });
    });
    const fallbackOrder: Array<{ id: 'hero' | 'front' | 'iso'; label: string }> = [
      { id: 'hero', label: 'Hero' },
      { id: 'front', label: 'Front' },
      { id: 'iso', label: 'Isometric' },
    ];
    for (const fb of fallbackOrder) {
      if (shots.length >= 3) break;
      const v = CAMERA_VIEWS[fb.id];
      shots.push({
        filename: `${slug}-0${shots.length + 1}-${fb.id}.png`,
        label: fb.label,
        pos: v.pos,
        target: v.target,
        transparent: false,
      });
    }
  } else {
    shots.push(
      {
        filename: `${slug}-01-hero.png`,
        label: 'Hero Shot',
        pos: CAMERA_VIEWS.hero.pos,
        target: CAMERA_VIEWS.hero.target,
        transparent: false,
      },
      {
        filename: `${slug}-02-front.png`,
        label: 'Front View',
        pos: CAMERA_VIEWS.front.pos,
        target: CAMERA_VIEWS.front.target,
        transparent: false,
      },
      {
        filename: `${slug}-03-isometric.png`,
        label: 'Isometric',
        pos: CAMERA_VIEWS.iso.pos,
        target: CAMERA_VIEWS.iso.target,
        transparent: false,
      }
    );
  }

  // Always include a crisp 4th transparent PNG cutout from the first hero/bookmark angle
  shots.push({
    filename: `${slug}-04-cutout-transparent.png`,
    label: 'Transparent Cutout',
    pos: shots[0].pos,
    target: shots[0].target,
    transparent: true,
  });

  const files: ZipFileInput[] = [];
  try {
    ctx.sceneRoot.rotation.y = 0;
    for (let i = 0; i < shots.length; i++) {
      if (ctx.isDisposed()) throw new Error('Brand Pack export cancelled.');
      const shot = shots[i];
      options.onProgress?.(i, shots.length, shot.label);
      cam.position.set(...shot.pos);
      ctx.controls.target.set(...shot.target);
      cam.lookAt(ctx.controls.target);
      ctx.controls.update();

      const res = await exportStudioImage(ctx, {
        resolution,
        format: 'png',
        transparent: shot.transparent,
        trimAlpha: shot.transparent,
      });
      const bytes = new Uint8Array(await res.blob.arrayBuffer());
      files.push({ name: shot.filename, data: bytes });
      options.onProgress?.(i + 1, shots.length, shot.label);
    }
    return buildStoreZipBlob(files);
  } finally {
    ctx.sceneRoot.rotation.y = prevRootRotY;
    cam.position.copy(prevCamPos);
    ctx.controls.target.copy(prevCamTarget);
    cam.lookAt(ctx.controls.target);
    ctx.controls.update();
    ctx.requestRender();
  }
}

export async function exportTurntableVideo(
  ctx: EngineExportContext,
  options?: {
    durationSec?: number;
    mode?: ExportMotionMode;
    bookmarks?: SavedCameraBookmark[];
    onProgress?: (pct: number) => void;
  }
): Promise<Blob> {
  if (ctx.isDisposed() || ctx.isContextLost()) {
    throw new Error('3D viewport is unavailable right now.');
  }
  const canvas = ctx.renderer.domElement;
  if (typeof canvas.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
    throw new Error('Video recording is not supported in this browser.');
  }

  const durationSec = Math.max(2, Math.min(12, options?.durationSec ?? 4));
  const durationMs = durationSec * 1000;
  const requestedMode = options?.mode ?? 'turntable';
  const reelSplines = requestedMode === 'reel' ? buildReelSplines(options?.bookmarks) : null;
  const mode: ExportMotionMode = requestedMode === 'reel' && !reelSplines ? 'turntable' : requestedMode;

  const mimeCandidates = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  const mimeType = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || 'video/webm';

  ctx.setExporting(true);
  const cam = ctx.getCamera();
  const prevCamPos = cam.position.clone();
  const prevCamTarget = ctx.controls.target.clone();
  const prevSel = ctx.selectionHelper.visible;
  const prevGizmo = ctx.transformHelper.visible;
  const prevGrid = ctx.stage.gridHelper.visible;
  const prevRotY = ctx.sceneRoot.rotation.y;
  const prevBg = ctx.scene.background;

  const restoreHandles = hideHelperHandles(ctx.sceneRoot);
  try {
    ctx.selectionHelper.visible = false;
    ctx.transformHelper.visible = false;
    ctx.stage.dragGuideGroup.visible = false;
    ctx.stage.gridHelper.visible = false;
    if (ctx.scene.background === null) {
      ctx.scene.background = new THREE.Color(ctx.isDarkTheme() ? 0x1c202b : 0xf4f6fa);
    }

    const stream = canvas.captureStream(60);
    const chunks: BlobPart[] = [];
    const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 10_000_000 });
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
        if (ctx.isDisposed()) {
          resolve();
          return;
        }
        const elapsed = performance.now() - startTime;
        const t = Math.min(1, elapsed / durationMs);
        if (mode === 'reel' && reelSplines) {
          const u = t * t * (3 - 2 * t);
          reelSplines.posCurve.getPoint(u, cam.position);
          reelSplines.targetCurve.getPoint(u, ctx.controls.target);
          cam.lookAt(ctx.controls.target);
          ctx.controls.update();
        } else if (mode === 'turntable') {
          ctx.sceneRoot.rotation.y = prevRotY + t * Math.PI * 2;
        }
        if (ctx.hasActiveMotion()) ctx.applyMotionAtTime(t * durationSec);
        ctx.renderFrame(true);
        options?.onProgress?.(Math.round(t * 100));
        if (t < 1) requestAnimationFrame(step);
        else resolve();
      };
      requestAnimationFrame(step);
    });

    recorder.stop();
    return await stopped;
  } finally {
    restoreHandles();
    ctx.sceneRoot.rotation.y = prevRotY;
    cam.position.copy(prevCamPos);
    ctx.controls.target.copy(prevCamTarget);
    cam.lookAt(ctx.controls.target);
    ctx.controls.update();
    ctx.applyMotionAtTime(ctx.getMotionClockSec());
    ctx.scene.background = prevBg;
    ctx.selectionHelper.visible = prevSel;
    ctx.transformHelper.visible = prevGizmo;
    ctx.stage.gridHelper.visible = prevGrid;
    ctx.setExporting(false);
    ctx.requestRender();
  }
}

export async function exportAnimatedGif(
  ctx: EngineExportContext,
  options?: {
    durationSec?: number;
    width?: number;
    fps?: number;
    mode?: ExportMotionMode;
    bookmarks?: SavedCameraBookmark[];
    onProgress?: (pct: number) => void;
  }
): Promise<Blob> {
  if (ctx.isDisposed() || ctx.isContextLost()) {
    throw new Error('3D viewport is unavailable right now.');
  }
  const durationSec = Math.max(2, Math.min(8, options?.durationSec ?? 3.2));
  const fps = Math.max(10, Math.min(20, options?.fps ?? 15));
  const totalFrames = Math.round(durationSec * fps);
  const delayMs = Math.round(1000 / fps);
  const requestedMode = options?.mode ?? (ctx.hasActiveMotion() ? 'motion' : 'turntable');
  const reelSplines = requestedMode === 'reel' ? buildReelSplines(options?.bookmarks) : null;
  const mode: ExportMotionMode = requestedMode === 'reel' && !reelSplines ? 'turntable' : requestedMode;

  const prevW = Math.max(100, ctx.container.clientWidth);
  const prevH = Math.max(100, ctx.container.clientHeight);
  const aspect = prevW / prevH;
  const outW = Math.max(240, Math.min(640, Math.round(options?.width ?? 480)));
  const outH = Math.max(180, Math.round(outW / aspect));

  ctx.setExporting(true);
  const cam = ctx.getCamera();
  const prevCamPos = cam.position.clone();
  const prevCamTarget = ctx.controls.target.clone();
  const prevSel = ctx.selectionHelper.visible;
  const prevGizmo = ctx.transformHelper.visible;
  const prevGrid = ctx.stage.gridHelper.visible;
  const prevRotY = ctx.sceneRoot.rotation.y;
  const prevBg = ctx.scene.background;

  const restoreHandles = hideHelperHandles(ctx.sceneRoot);
  try {
    ctx.selectionHelper.visible = false;
    ctx.transformHelper.visible = false;
    ctx.stage.dragGuideGroup.visible = false;
    ctx.stage.gridHelper.visible = false;
    if (ctx.scene.background === null) {
      ctx.scene.background = new THREE.Color(ctx.isDarkTheme() ? 0x1c202b : 0xf4f6fa);
    }

    const captureCanvas = document.createElement('canvas');
    captureCanvas.width = outW;
    captureCanvas.height = outH;
    const c2d = captureCanvas.getContext('2d', { willReadFrequently: true });
    if (!c2d) throw new Error('Unable to create GIF capture context.');

    const frames: GifFrameInput[] = [];
    const delayCs = Math.max(2, Math.round(delayMs / 10));
    for (let i = 0; i < totalFrames; i++) {
      if (ctx.isDisposed()) break;
      const t = i / Math.max(1, totalFrames - 1);
      if (mode === 'reel' && reelSplines) {
        const u = t * t * (3 - 2 * t);
        reelSplines.posCurve.getPoint(u, cam.position);
        reelSplines.targetCurve.getPoint(u, ctx.controls.target);
        cam.lookAt(ctx.controls.target);
        ctx.controls.update();
      } else if (mode === 'turntable') {
        ctx.sceneRoot.rotation.y = prevRotY + (i / totalFrames) * Math.PI * 2;
      }
      if (ctx.hasActiveMotion()) ctx.applyMotionAtTime((i / totalFrames) * 4);
      ctx.renderFrame(true);
      c2d.drawImage(ctx.renderer.domElement, 0, 0, outW, outH);
      const imgData = c2d.getImageData(0, 0, outW, outH);
      frames.push({ rgba: new Uint8ClampedArray(imgData.data), delayCs });
      options?.onProgress?.(Math.round(((i + 1) / totalFrames) * 85));
      if (i % 6 === 5) await new Promise((r) => setTimeout(r, 0));
    }

    const blob = encodeAnimatedGifBlob(outW, outH, frames);
    options?.onProgress?.(100);
    return blob;
  } finally {
    restoreHandles();
    ctx.sceneRoot.rotation.y = prevRotY;
    cam.position.copy(prevCamPos);
    ctx.controls.target.copy(prevCamTarget);
    cam.lookAt(ctx.controls.target);
    ctx.controls.update();
    ctx.applyMotionAtTime(ctx.getMotionClockSec());
    ctx.scene.background = prevBg;
    ctx.selectionHelper.visible = prevSel;
    ctx.transformHelper.visible = prevGizmo;
    ctx.stage.gridHelper.visible = prevGrid;
    ctx.setExporting(false);
    ctx.requestRender();
  }
}

export function exportGlbBlob(sceneRoot: THREE.Group): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const restoreHandles = hideHelperHandles(sceneRoot);
    const exporter = new GLTFExporter();
    exporter.parse(
      sceneRoot,
      (result) => {
        restoreHandles();
        if (result instanceof ArrayBuffer) {
          resolve(new Blob([result], { type: 'model/gltf-binary' }));
        } else {
          resolve(new Blob([JSON.stringify(result)], { type: 'application/json' }));
        }
      },
      (err) => {
        restoreHandles();
        reject(err instanceof Error ? err : new Error('GLB export failed'));
      },
      { binary: true, onlyVisible: true }
    );
  });
}
