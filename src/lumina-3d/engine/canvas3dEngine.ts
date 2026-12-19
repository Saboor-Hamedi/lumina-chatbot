import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import type {
  CameraProjectionMode,
  CameraViewId,
  EnvMapPresetId,
  ExportMotionMode,
  ExportResolutionId,
  SavedCameraBookmark,
  SceneEnvConfig,
  SceneObject3D,
  TransformToolMode,
  ViewportShadingMode,
} from '../sceneTypes';
import { clearTextShapeCache } from '../utils/contourShapes';
import {
  applyCustomCameraGoal,
  applyPresetCameraGoal,
  computeSceneWorldBounds,
  createCameraGoalState,
  focusCameraOnObject,
  focusCameraOnObjects,
  projectObjectTopScreen,
  projectSelectionAnchor,
  readCameraState,
  stepCameraTransition,
  syncOrthoFrustum,
  type StudioCamera,
} from './engineCamera';
import {
  buildStudioEnvironmentTexture,
  createEngineCoreRig,
  createTelemetryEmitState,
  emitViewportTelemetry,
  scheduleAfterSoftwareDraw,
} from './engineRenderLoop';
import {
  captureThumbnailDataUrl,
  exportAnimatedGif,
  exportBrandPackZip,
  exportGlbBlob,
  exportStudioImage,
  exportTurntableVideo,
  getExportDimensions,
  type EngineExportContext,
} from './engineExport';
import {
  bindTransformGizmoEvents,
  syncSelectionTransformGizmo,
  updateSelectionBoxHelper,
  type GizmoHost,
} from './engineGizmo';
import { EngineInteractionController } from './engineInteraction';
import { EngineMaterialFactory } from './engineMaterials';
import { applyNodeKeyframesAtTime, applyNodeMotionsAtTime } from './engineMeshBuilder';
import {
  applyPhotoCompareOriginal,
  syncSceneNodes,
  type SceneSyncHost,
} from './engineSceneSync';
import { StudioStage } from './engineStage';
import {
  createBrushedBumpTexture,
  createLaptopKeyboardTexture,
  createLightGlowTexture,
  detectSoftwareGl,
  disposeObjectTree,
} from './engineTextures';
import {
  computeCameraNudge,
  computeDepthStackZ,
  computeNudgeDepth,
  computeRotateSelection,
  computeSitOnFloorY,
  previewNodeColor,
} from './engineTransforms';
import {
  DEG2RAD,
  type BrandPackOptions,
  type Canvas3DEngineCallbacks,
  type MarqueeRect,
  type NodeRecord,
  type ObjectTransformSnapshot,
  type SceneStats,
  type StudioExportOptions,
  type StudioExportResult,
} from './engineTypes';

export type {
  BrandPackOptions,
  Canvas3DEngineCallbacks,
  MarqueeRect,
  ObjectTransformSnapshot,
  SceneStats,
  StudioExportOptions,
  StudioExportResult,
} from './engineTypes';

const _selBox = new THREE.Box3();

interface LiveReelPlayback {
  posCurve: THREE.CatmullRomCurve3;
  targetCurve: THREE.CatmullRomCurve3;
  elapsed: number;
  durationSec: number;
  onFinish?: () => void;
}

export class Lumina3DCanvasEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private orthoCamera: THREE.OrthographicCamera;
  private cameraMode: CameraProjectionMode = 'perspective';
  private controls: OrbitControls;
  private transformControls: TransformControls;
  private transformHelper: THREE.Object3D;

  // GPU-only Selective HDR Bloom Pipeline
  private composer: EffectComposer | null = null;
  private renderPass: RenderPass | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private outputPass: OutputPass | null = null;

  private envTexture: THREE.Texture | null = null;
  private activeEnvPreset: EnvMapPresetId = 'studio';
  private shadingMode: ViewportShadingMode = 'rendered';
  private clayOverrideMat: THREE.MeshStandardMaterial;
  private wireOverrideMat: THREE.MeshBasicMaterial;
  private normalOverrideMat: THREE.MeshNormalMaterial;
  private brushedBumpTex: THREE.CanvasTexture;
  private lightGlowTex: THREE.CanvasTexture;
  private laptopKeyboardTex: THREE.CanvasTexture;
  private materials: EngineMaterialFactory;
  private stage: StudioStage;
  private interaction: EngineInteractionController;
  private isSoftwareGl: boolean;
  private reducedMotion: boolean;
  private camGoal = createCameraGoalState();
  private liveReel: LiveReelPlayback | null = null;

  private sceneRoot: THREE.Group;
  private nodes = new Map<string, NodeRecord>();
  private lastObjects: SceneObject3D[] = [];
  private selectionHelper: THREE.Box3Helper;
  private multiPivot: THREE.Group;
  private multiDragStart = new Map<string, THREE.Matrix4>();
  private isMultiPivotActive = false;

  private selectedIds: string[] = [];
  private toolMode: TransformToolMode = 'select';
  private boxSelectMode = false;
  private gizmoSpace: 'world' | 'local' = 'world';
  private isDarkTheme = false;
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
    bloomEnabled: true,
    bloomStrength: 0.32,
    bloomThreshold: 1.05,
    cameraMode: 'perspective',
    cameraFov: 38,
    fogEnabled: false,
    fogDensity: 0.045,
    envMapPreset: 'studio',
    shadingMode: 'rendered',
    timelineDuration: 5,
  };

  private isDraggingGizmo = false;
  private autoSpin = false;
  private motionPlaying = true;
  private motionClockSec = 0;
  private timelineTimeSec = 0;
  private timelinePlaying = false;
  private timelineLoop = true;
  private timelineDuration = 5;
  private lastTimelineEmitMs = 0;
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
  private telemetryState = createTelemetryEmitState();
  private resizeObserver: ResizeObserver;
  private callbacks: Canvas3DEngineCallbacks;

  constructor(container: HTMLElement, callbacks: Canvas3DEngineCallbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareGl();
    this.reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const rig = createEngineCoreRig(
      container,
      this.isSoftwareGl,
      this.gizmoSpace,
      () => {
        this.camGoal.active = false;
        if (this.liveReel) this.stopCameraReel();
      },
      () => this.requestRender()
    );
    this.scene = rig.scene;
    this.camera = rig.camera;
    this.orthoCamera = rig.orthoCamera;
    this.renderer = rig.renderer;
    this.controls = rig.controls;
    this.transformControls = rig.transformControls;
    this.transformHelper = rig.transformHelper;
    const canvas = rig.canvas;

    this.clayOverrideMat = new THREE.MeshStandardMaterial({
      color: 0xd8dce6,
      roughness: 0.72,
      metalness: 0.04,
    });
    this.wireOverrideMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      wireframe: true,
    });
    this.normalOverrideMat = new THREE.MeshNormalMaterial({
      flatShading: false,
    });

    this.initPostProcessing(
      Math.max(320, container.clientWidth || 800),
      Math.max(240, container.clientHeight || 520)
    );

    this.rebuildEnvironmentTexture('studio');

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.brushedBumpTex = createBrushedBumpTexture(maxAniso);
    this.lightGlowTex = createLightGlowTexture();
    this.laptopKeyboardTex = createLaptopKeyboardTexture(maxAniso);
    this.materials = new EngineMaterialFactory(
      this.brushedBumpTex,
      this.isSoftwareGl,
      maxAniso,
      () => this.requestRender()
    );
    this.stage = new StudioStage(this.scene, this.renderer, this.isSoftwareGl);

    this.multiPivot = new THREE.Group();
    this.multiPivot.rotation.order = 'YXZ';
    this.scene.add(this.multiPivot);

    this.sceneRoot = new THREE.Group();
    this.scene.add(this.sceneRoot);

    this.selectionHelper = new THREE.Box3Helper(_selBox, 0x2563eb);
    this.selectionHelper.visible = false;
    this.scene.add(this.selectionHelper);

    bindTransformGizmoEvents(this.getGizmoHost());

    this.interaction = new EngineInteractionController({
      renderer: this.renderer,
      getCamera: () => this.activeCamera,
      controls: this.controls,
      transformControls: this.transformControls,
      stage: this.stage,
      nodes: this.nodes,
      multiPivot: this.multiPivot,
      multiDragStart: this.multiDragStart,
      selectionBox: _selBox,
      callbacks: this.callbacks,
      getSelectedIds: () => this.selectedIds,
      setSelectedIds: (ids) => {
        this.selectedIds = ids;
      },
      getToolMode: () => this.toolMode,
      getBoxSelectMode: () => this.boxSelectMode,
      getLastEnv: () => this.lastEnv,
      getIsDraggingGizmo: () => this.isDraggingGizmo,
      setIsDraggingGizmo: (v) => {
        this.isDraggingGizmo = v;
      },
      setIsMultiPivotActive: (v) => {
        this.isMultiPivotActive = v;
      },
      syncSelectionGizmo: () => syncSelectionTransformGizmo(this.getGizmoHost()),
      updateSelectionHelper: () => updateSelectionBoxHelper(this.getGizmoHost()),
      getObjectTopScreenPos: (id) => this.getObjectTopScreenPos(id),
      requestRender: () => this.requestRender(),
    });

    canvas.addEventListener('webglcontextlost', this.handleContextLost, false);
    canvas.addEventListener('webglcontextrestored', this.handleContextRestored, false);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.requestRender();
  }

  private get activeCamera(): StudioCamera {
    return this.cameraMode === 'orthographic' ? this.orthoCamera : this.camera;
  }

  private initPostProcessing(width: number, height: number): void {
    if (this.isSoftwareGl) return;
    try {
      const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
      const rtWidth = Math.max(1, Math.round(width * pixelRatio));
      const rtHeight = Math.max(1, Math.round(height * pixelRatio));
      let renderTarget: THREE.WebGLRenderTarget;
      try {
        renderTarget = new THREE.WebGLRenderTarget(rtWidth, rtHeight, {
          type: THREE.HalfFloatType,
          samples: 4,
        });
      } catch {
        renderTarget = new THREE.WebGLRenderTarget(rtWidth, rtHeight, {
          type: THREE.HalfFloatType,
        });
      }
      const composer = new EffectComposer(this.renderer, renderTarget);
      composer.setPixelRatio(pixelRatio);
      composer.setSize(width, height);
      const renderPass = new RenderPass(this.scene, this.activeCamera);
      const bloomPass = new UnrealBloomPass(
        new THREE.Vector2(width, height),
        this.lastEnv.bloomStrength ?? 0.32,
        0.48,
        this.lastEnv.bloomThreshold ?? 1.05
      );
      const outputPass = new OutputPass();
      composer.addPass(renderPass);
      composer.addPass(bloomPass);
      composer.addPass(outputPass);
      this.composer = composer;
      this.renderPass = renderPass;
      this.bloomPass = bloomPass;
      this.outputPass = outputPass;
    } catch {
      this.composer = null;
      this.renderPass = null;
      this.bloomPass = null;
      this.outputPass = null;
    }
  }

  private resizePipeline(width: number, height: number): void {
    if (!this.composer || !this.bloomPass) return;
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(width, height);
    this.bloomPass.resolution.set(width, height);
  }

  private renderCurrentFrame(allowBloom = true): void {
    const useBloom =
      allowBloom &&
      this.shadingMode === 'rendered' &&
      !this.isSoftwareGl &&
      Boolean(this.composer) &&
      this.lastEnv.bloomEnabled !== false &&
      (this.lastEnv.bloomStrength ?? 0.32) > 0.01 &&
      this.scene.background !== null;

    const overrideMat =
      this.shadingMode === 'clay'
        ? this.clayOverrideMat
        : this.shadingMode === 'wireframe'
          ? this.wireOverrideMat
          : this.shadingMode === 'normals'
            ? this.normalOverrideMat
            : null;

    const savedMats: Array<{ mesh: THREE.Mesh; mat: THREE.Material | THREE.Material[] }> = [];
    if (overrideMat) {
      this.sceneRoot.traverse((obj) => {
        if (
          obj instanceof THREE.Mesh &&
          !obj.userData.isHelperHandle &&
          !obj.userData.isLightAura
        ) {
          savedMats.push({ mesh: obj, mat: obj.material });
          obj.material = overrideMat;
        }
      });
    }

    try {
      if (useBloom && this.composer && this.renderPass) {
        this.renderPass.camera = this.activeCamera;
        this.composer.render();
      } else {
        this.renderer.render(this.scene, this.activeCamera);
      }
    } finally {
      for (const entry of savedMats) {
        entry.mesh.material = entry.mat;
      }
    }
  }

  private rebuildEnvironmentTexture(preset: EnvMapPresetId = this.activeEnvPreset): void {
    this.activeEnvPreset = preset;
    this.envTexture?.dispose();
    this.envTexture = buildStudioEnvironmentTexture(this.renderer, preset);
    this.scene.environment = this.envTexture;
  }

  private get instantCamera(): boolean {
    return this.isSoftwareGl || this.reducedMotion;
  }

  private getGizmoHost(): GizmoHost {
    return {
      transformControls: this.transformControls,
      transformHelper: this.transformHelper,
      controls: this.controls,
      stage: this.stage,
      nodes: this.nodes,
      selectionHelper: this.selectionHelper,
      selectionBox: _selBox,
      multiPivot: this.multiPivot,
      multiDragStart: this.multiDragStart,
      callbacks: this.callbacks,
      getSelectedIds: () => this.selectedIds,
      getToolMode: () => this.toolMode,
      getIsDraggingGizmo: () => this.isDraggingGizmo,
      setIsDraggingGizmo: (v) => {
        this.isDraggingGizmo = v;
      },
      getIsMultiPivotActive: () => this.isMultiPivotActive,
      setIsMultiPivotActive: (v) => {
        this.isMultiPivotActive = v;
      },
      onSuppressNextClick: () => {
        this.interaction.suppressNextClick = true;
      },
      requestRender: () => this.requestRender(),
    };
  }

  private getSceneSyncHost(): SceneSyncHost {
    return {
      renderer: this.renderer,
      sceneRoot: this.sceneRoot,
      nodes: this.nodes,
      materials: this.materials,
      lightGlowTex: this.lightGlowTex,
      laptopKeyboardTex: this.laptopKeyboardTex,
      isSoftwareGl: this.isSoftwareGl,
      isDisposed: () => this.disposed,
      getSelectedIds: () => this.selectedIds,
      isActivelyDragging: () =>
        this.isDraggingGizmo || this.interaction.isActivelyDirectDragging(),
      detachSelectionGizmo: () => {
        this.transformControls.detach();
        this.transformHelper.visible = false;
        this.selectionHelper.visible = false;
      },
      onSceneGeometryChanged: () => {
        this.stage.fitShadowBounds(this.sceneRoot);
        syncSelectionTransformGizmo(this.getGizmoHost());
        this.callbacks.onSceneStatsChange?.(this.getSceneStats());
      },
      requestRender: () => this.requestRender(),
    };
  }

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
      this.rebuildEnvironmentTexture();
    } catch {
      // Safe fallback during early restore
    }
    this.brushedBumpTex.needsUpdate = true;
    this.lightGlowTex.needsUpdate = true;
    for (const rec of this.nodes.values()) {
      rec.geoKey = '';
      rec.matKey = '';
      if (rec.photoTexture) rec.photoTexture.needsUpdate = true;
    }
    this.stage.resetCache();
    this.callbacks.onContextRestored?.();
    this.requestRender();
  };

  public setPhotoCompareOriginal(id: string | null): void {
    const prevId = this.compareOriginalId;
    if (prevId === id) return;
    this.compareOriginalId = id;
    applyPhotoCompareOriginal(this.nodes, prevId, id);
    this.requestRender();
  }

  public setBoxSelectMode(enabled: boolean): void {
    this.boxSelectMode = enabled;
    const canvas = this.renderer.domElement;
    if (canvas) canvas.style.cursor = enabled ? 'crosshair' : 'default';
  }

  public setCameraMode(mode: CameraProjectionMode): void {
    if (this.cameraMode === mode) return;
    const width = Math.max(100, this.container.clientWidth || 800);
    const height = Math.max(100, this.container.clientHeight || 520);
    const aspect = width / height;

    const prevCam = this.activeCamera;
    this.cameraMode = mode;
    const nextCam = this.activeCamera;

    nextCam.position.copy(prevCam.position);
    nextCam.quaternion.copy(prevCam.quaternion);
    if (mode === 'orthographic') {
      syncOrthoFrustum(this.orthoCamera, this.camera, this.controls.target, aspect, true);
    } else {
      // Match perspective distance if the user zoomed while in Orthographic mode
      const curHalfH = (this.orthoCamera.top - this.orthoCamera.bottom) * 0.5 / Math.max(0.1, this.orthoCamera.zoom);
      const desiredDist = Math.max(
        1.8,
        Math.min(30, curHalfH / Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5)))
      );
      const dir = new THREE.Vector3().subVectors(this.orthoCamera.position, this.controls.target);
      if (dir.lengthSq() < 0.001) dir.set(0.35, 0.3, 1);
      dir.normalize();
      this.camera.position.copy(this.controls.target).addScaledVector(dir, desiredDist);
      this.camera.aspect = aspect;
      this.camera.updateProjectionMatrix();
    }

    this.controls.object = nextCam;
    this.transformControls.camera = nextCam;
    if (this.renderPass) this.renderPass.camera = nextCam;
    nextCam.lookAt(this.controls.target);
    this.controls.update();
    this.requestRender();
  }

  public getCameraMode(): CameraProjectionMode {
    return this.cameraMode;
  }

  public setCameraFov(fovDeg: number): void {
    const clamped = Math.max(20, Math.min(75, fovDeg));
    if (Math.abs(this.camera.fov - clamped) < 0.05) return;
    this.camera.fov = clamped;
    this.camera.updateProjectionMatrix();
    this.requestRender();
  }

  public setTimelineTime(tSec: number): void {
    const clamped = Math.max(0, Math.min(this.timelineDuration, tSec));
    this.timelineTimeSec = clamped;
    this.applyMotionAtTime(clamped, true);
    if (this.selectedIds.length > 0 && !this.isDraggingGizmo) {
      updateSelectionBoxHelper(this.getGizmoHost());
    }
    this.requestRender();
  }

  public getTimelineTime(): number {
    return this.timelineTimeSec;
  }

  public setTimelinePlaying(playing: boolean): void {
    this.timelinePlaying = playing;
    if (playing) {
      if (this.timelineTimeSec >= this.timelineDuration - 0.02) {
        this.timelineTimeSec = 0;
      }
      this.lastFrameTime = performance.now();
      this.requestRender();
    }
  }

  public setTimelineLoop(loop: boolean): void {
    this.timelineLoop = loop;
  }

  public getSceneStats(): SceneStats {
    let meshes = 0;
    let triangles = 0;
    this.sceneRoot.traverse((obj) => {
      if (
        obj instanceof THREE.Mesh &&
        obj.visible &&
        !obj.userData.isHelperHandle &&
        !obj.userData.isLightAura
      ) {
        meshes += 1;
        const geo = obj.geometry;
        if (geo) {
          if (geo.index) triangles += Math.floor(geo.index.count / 3);
          else if (geo.attributes.position) triangles += Math.floor(geo.attributes.position.count / 3);
        }
      }
    });
    return { objects: this.nodes.size, meshes, triangles };
  }

  public getCameraState() {
    return readCameraState(this.activeCamera, this.controls);
  }

  public setCustomCameraView(
    position: [number, number, number],
    target: [number, number, number]
  ): void {
    this.stopCameraReel();
    applyCustomCameraGoal(
      this.activeCamera,
      this.controls,
      this.sceneRoot,
      this.camGoal,
      position,
      target,
      this.instantCamera
    );
    this.requestRender();
  }

  public setCameraView(view: CameraViewId): void {
    this.stopCameraReel();
    applyPresetCameraGoal(
      this.activeCamera,
      this.controls,
      this.sceneRoot,
      this.camGoal,
      view,
      this.instantCamera
    );
    this.requestRender();
  }

  public previewCameraReel(
    bookmarks: SavedCameraBookmark[],
    durationSec = 4.5,
    onFinish?: () => void
  ): boolean {
    if (bookmarks.length < 2) return false;
    this.camGoal.active = false;
    const posPts = bookmarks.map((b) => new THREE.Vector3(...b.position));
    const targetPts = bookmarks.map((b) => new THREE.Vector3(...b.target));
    this.liveReel = {
      posCurve: new THREE.CatmullRomCurve3(posPts, false, 'centripetal', 0.5),
      targetCurve: new THREE.CatmullRomCurve3(targetPts, false, 'centripetal', 0.5),
      elapsed: 0,
      durationSec: Math.max(2, Math.min(12, durationSec)),
      onFinish,
    };
    this.lastFrameTime = performance.now();
    this.requestRender();
    return true;
  }

  public stopCameraReel(): void {
    if (!this.liveReel) return;
    const cb = this.liveReel.onFinish;
    this.liveReel = null;
    cb?.();
  }

  public getObjectTopScreenPos(id: string) {
    return projectObjectTopScreen(this.container, this.activeCamera, this.nodes, id);
  }

  public getObjectScreenPos(id: string) {
    return this.getObjectTopScreenPos(id);
  }

  public getSelectionTopAnchor() {
    return projectSelectionAnchor(
      this.container,
      this.activeCamera,
      _selBox,
      this.selectedIds.length,
      this.selectionHelper.visible,
      this.isDraggingGizmo
    );
  }

  public getSceneWorldBounds() {
    return computeSceneWorldBounds(this.sceneRoot);
  }

  public computeSitOnFloorY(id: string): number | null {
    return computeSitOnFloorY(this.nodes, id);
  }

  public computeDepthStackZ(ids: string[], direction: 'front' | 'back'): ObjectTransformSnapshot[] {
    return computeDepthStackZ(this.nodes, ids, direction);
  }

  public computeNudgeDepth(ids: string[], delta: number, useLocalForward = false): ObjectTransformSnapshot[] {
    return computeNudgeDepth(this.nodes, ids, delta, useLocalForward);
  }

  public computeCameraNudge(
    ids: string[],
    dir: 'left' | 'right' | 'up' | 'down' | 'front' | 'back',
    step = 0.25
  ): ObjectTransformSnapshot[] {
    return computeCameraNudge(
      this.nodes,
      this.activeCamera.position,
      this.controls.target,
      ids,
      dir,
      step
    );
  }

  public previewColor(ids: string[], field: 'color' | 'sideColor' | 'gradientColor', hex: string): void {
    if (previewNodeColor(this.nodes, ids, field, hex)) this.requestRender();
  }

  public computeRotateSelection(ids: string[], deltaDeg: [number, number, number]): ObjectTransformSnapshot[] {
    return computeRotateSelection(this.nodes, ids, deltaDeg);
  }

  public focusObjects(ids: string[]): void {
    focusCameraOnObjects(
      this.activeCamera,
      this.controls,
      this.sceneRoot,
      this.nodes,
      this.camGoal,
      ids,
      this.instantCamera
    );
    this.requestRender();
  }

  public focusObject(id: string | null): void {
    focusCameraOnObject(
      this.activeCamera,
      this.controls,
      this.sceneRoot,
      this.nodes,
      this.camGoal,
      id,
      this.instantCamera
    );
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
    syncSelectionTransformGizmo(this.getGizmoHost());
    this.requestRender();
  }

  public setGizmoSpace(space: 'world' | 'local'): void {
    this.gizmoSpace = space;
    this.transformControls.setSpace(space);
    this.requestRender();
  }

  public setSelectedObjects(ids: string[]): void {
    this.selectedIds = ids;
    syncSelectionTransformGizmo(this.getGizmoHost());
    this.requestRender();
  }

  private applyEnvironment(env: SceneEnvConfig): void {
    this.lastEnv = env;
    if (env.cameraMode && env.cameraMode !== this.cameraMode) {
      this.setCameraMode(env.cameraMode);
    }
    const nextFov = Math.max(20, Math.min(75, env.cameraFov ?? 38));
    if (Math.abs(this.camera.fov - nextFov) >= 0.05) {
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
    }
    const nextPreset: EnvMapPresetId = env.envMapPreset ?? 'studio';
    if (nextPreset !== this.activeEnvPreset) {
      this.rebuildEnvironmentTexture(nextPreset);
    }
    this.shadingMode = env.shadingMode ?? 'rendered';
    this.timelineDuration = Math.max(2, Math.min(15, env.timelineDuration ?? 5));
    if (this.timelineTimeSec > this.timelineDuration) {
      this.timelineTimeSec = this.timelineDuration;
    }

    if (this.bloomPass) {
      this.bloomPass.strength = env.bloomEnabled === false ? 0 : (env.bloomStrength ?? 0.32);
      this.bloomPass.threshold = env.bloomThreshold ?? 1.05;
    }
    if (!this.stage.applyEnvironment(env, this.isDarkTheme)) return;
    this.autoSpin = env.autoSpin && !this.isSoftwareGl && !this.reducedMotion;
    this.motionPlaying = env.motionPlaying !== false && !this.reducedMotion;
    this.transformControls.setTranslationSnap(env.snapToGrid ? 0.25 : null);
    this.transformControls.setRotationSnap(env.snapToGrid ? 15 * DEG2RAD : null);
    this.transformControls.setScaleSnap(env.snapToGrid ? 0.1 : null);
    this.stage.fitShadowBounds(this.sceneRoot);
  }

  public invalidateTextGeometries(): void {
    clearTextShapeCache();
    for (const rec of this.nodes.values()) {
      if (rec.geoKey.includes('"kind":"text"')) rec.geoKey = '';
    }
  }

  public syncScene(objects: SceneObject3D[], env: SceneEnvConfig): void {
    this.lastObjects = objects;
    this.applyEnvironment(env);
    syncSceneNodes(this.getSceneSyncHost(), objects, env);
    if (this.timelinePlaying || this.hasKeyframedObjects()) {
      this.applyMotionAtTime(this.timelineTimeSec, this.timelinePlaying);
    } else if (this.motionPlaying) {
      this.applyMotionAtTime(this.motionClockSec, false);
    }
    this.stage.syncLightPool(objects, this.nodes);
    this.stage.fitShadowBounds(this.sceneRoot);
    syncSelectionTransformGizmo(this.getGizmoHost());
    this.callbacks.onSceneStatsChange?.(this.getSceneStats());
    this.requestRender();
  }

  private hasKeyframedObjects(): boolean {
    for (const rec of this.nodes.values()) {
      if (rec.group.visible && rec.keyframes && rec.keyframes.length >= 2) return true;
    }
    return false;
  }

  private hasActiveMotion(): boolean {
    for (const rec of this.nodes.values()) {
      if (!rec.group.visible) continue;
      if (rec.motion !== 'none') return true;
      if (rec.keyframes && rec.keyframes.length >= 2) return true;
    }
    return false;
  }

  private applyMotionAtTime(tSec: number, evaluateKeyframes = true): void {
    const dragged =
      this.isDraggingGizmo || this.interaction.isActivelyDirectDragging()
        ? new Set(this.selectedIds)
        : new Set<string>();
    if (evaluateKeyframes) {
      applyNodeKeyframesAtTime(this.nodes, tSec, dragged);
    }
    applyNodeMotionsAtTime(this.nodes, tSec, dragged);
    if (this.lastObjects.length > 0) {
      this.stage.syncLightPool(this.lastObjects, this.nodes);
    }
  }

  private getExportContext(): EngineExportContext {
    return {
      container: this.container,
      renderer: this.renderer,
      scene: this.scene,
      getCamera: () => this.activeCamera,
      controls: this.controls,
      sceneRoot: this.sceneRoot,
      stage: this.stage,
      selectionHelper: this.selectionHelper,
      transformHelper: this.transformHelper,
      nodes: this.nodes,
      isSoftwareGl: this.isSoftwareGl,
      isDarkTheme: () => this.isDarkTheme,
      isDisposed: () => this.disposed,
      isContextLost: () => this.contextLost,
      isExporting: () => this.isExporting,
      setExporting: (v) => {
        this.isExporting = v;
      },
      hasActiveMotion: () => this.hasActiveMotion(),
      applyMotionAtTime: (t) => this.applyMotionAtTime(t),
      getMotionClockSec: () => this.motionClockSec,
      renderFrame: (allowBloom) => this.renderCurrentFrame(allowBloom),
      resizePipeline: (w, h) => this.resizePipeline(w, h),
      requestRender: () => this.requestRender(),
    };
  }

  public getExportDimensions(resolution: ExportResolutionId) {
    return getExportDimensions(this.getExportContext(), resolution);
  }

  public captureThumbnailDataUrl(width = 160, height = 100): string | null {
    return captureThumbnailDataUrl(this.getExportContext(), width, height);
  }

  public exportStudioImage(options: StudioExportOptions): Promise<StudioExportResult> {
    return exportStudioImage(this.getExportContext(), options);
  }

  public exportBrandPackZip(options: BrandPackOptions): Promise<Blob> {
    return exportBrandPackZip(this.getExportContext(), options);
  }

  public async capturePngBlob(options: { transparent: boolean; scale?: number }): Promise<Blob> {
    const res = await this.exportStudioImage({
      resolution: options.scale && options.scale >= 2 ? '2k' : 'hd',
      format: 'png',
      transparent: options.transparent,
    });
    return res.blob;
  }

  public exportTurntableVideo(options?: {
    durationSec?: number;
    mode?: ExportMotionMode;
    bookmarks?: SavedCameraBookmark[];
    onProgress?: (pct: number) => void;
  }): Promise<Blob> {
    return exportTurntableVideo(this.getExportContext(), options);
  }

  public exportAnimatedGif(options?: {
    durationSec?: number;
    width?: number;
    fps?: number;
    mode?: ExportMotionMode;
    bookmarks?: SavedCameraBookmark[];
    onProgress?: (pct: number) => void;
  }): Promise<Blob> {
    return exportAnimatedGif(this.getExportContext(), options);
  }

  public exportGlbBlob(): Promise<Blob> {
    return exportGlbBlob(this.sceneRoot);
  }

  private handleResize(): void {
    if (this.disposed || this.isExporting || this.resizeRafId) return;
    this.resizeRafId = requestAnimationFrame(() => {
      this.resizeRafId = 0;
      if (this.disposed || this.isExporting) return;
      const width = Math.max(100, this.container.clientWidth);
      const height = Math.max(100, this.container.clientHeight);
      if (width === this.lastViewportW && height === this.lastViewportH) return;
      this.lastViewportW = width;
      this.lastViewportH = height;
      const aspect = width / height;
      this.camera.aspect = aspect;
      this.camera.updateProjectionMatrix();
      const halfH = Math.max(0.5, (this.orthoCamera.top - this.orthoCamera.bottom) * 0.5);
      this.orthoCamera.left = -halfH * aspect;
      this.orthoCamera.right = halfH * aspect;
      this.orthoCamera.updateProjectionMatrix();
      this.renderer.setSize(width, height, false);
      this.resizePipeline(width, height);
      this.requestRender();
    });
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
      if (this.liveReel) {
        this.liveReel.elapsed += dt;
        const t = Math.min(1, this.liveReel.elapsed / this.liveReel.durationSec);
        const u = t * t * (3 - 2 * t);
        this.liveReel.posCurve.getPoint(u, this.activeCamera.position);
        this.liveReel.targetCurve.getPoint(u, this.controls.target);
        this.activeCamera.lookAt(this.controls.target);
        if (t >= 1) {
          const cb = this.liveReel.onFinish;
          this.liveReel = null;
          cb?.();
        } else {
          needsMore = true;
        }
      } else {
        needsMore = stepCameraTransition(this.activeCamera, this.controls, this.camGoal, dt);
      }

      if (this.autoSpin && !this.isDraggingGizmo && !this.interaction.isActivelyDirectDragging()) {
        this.sceneRoot.rotation.y += dt * 0.45;
        needsMore = true;
      }

      if (this.timelinePlaying) {
        this.timelineTimeSec += dt;
        if (this.timelineTimeSec >= this.timelineDuration) {
          if (this.timelineLoop) {
            this.timelineTimeSec = this.timelineTimeSec % this.timelineDuration;
          } else {
            this.timelineTimeSec = this.timelineDuration;
            this.timelinePlaying = false;
          }
        }
        this.applyMotionAtTime(this.timelineTimeSec, true);
        if (
          this.selectedIds.length > 0 &&
          !this.isDraggingGizmo &&
          !this.interaction.isActivelyDirectDragging()
        ) {
          updateSelectionBoxHelper(this.getGizmoHost());
        }
        if (now - this.lastTimelineEmitMs >= 32 || !this.timelinePlaying) {
          this.lastTimelineEmitMs = now;
          this.callbacks.onTimelineTick?.(Number(this.timelineTimeSec.toFixed(2)));
        }
        if (this.timelinePlaying) needsMore = true;
      } else if (this.motionPlaying && this.hasActiveMotion()) {
        this.motionClockSec += dt;
        this.applyMotionAtTime(this.motionClockSec, false);
        if (
          this.selectedIds.length > 0 &&
          !this.isDraggingGizmo &&
          !this.interaction.isActivelyDirectDragging()
        ) {
          updateSelectionBoxHelper(this.getGizmoHost());
        }
        needsMore = true;
      }

      if (this.isDraggingGizmo || this.interaction.isActivelyDirectDragging()) {
        this.stage.syncLightPool(this.lastObjects, this.nodes);
      }

      const controlsChanged = this.controls.update();
      if (controlsChanged && this.controls.enableDamping) needsMore = true;

      this.renderCurrentFrame(true);

      emitViewportTelemetry(
        this.callbacks,
        this.activeCamera,
        this.controls,
        this.telemetryState,
        () => this.getSelectionTopAnchor()
      );

      const finish = () => {
        this.renderBusy = false;
        if (this.disposed) return;
        if (this.renderDirty || needsMore) this.requestRender();
      };
      if (this.isSoftwareGl) {
        scheduleAfterSoftwareDraw(
          this.renderer,
          () => this.disposed,
          (id) => {
            this.frameId = id;
          },
          finish
        );
      } else {
        finish();
      }
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    cancelAnimationFrame(this.resizeRafId);
    clearTimeout(this.frameId);
    this.resizeObserver.disconnect();
    this.interaction.dispose();
    this.transformControls.detach();
    this.transformControls.dispose();
    this.controls.dispose();

    const canvas = this.renderer.domElement;
    canvas.removeEventListener('webglcontextlost', this.handleContextLost);
    canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);

    this.nodes.forEach((rec) => {
      disposeObjectTree(rec.group);
      rec.photoTexture?.dispose();
    });
    this.nodes.clear();
    this.bloomPass?.dispose();
    this.outputPass?.dispose();
    this.composer?.dispose();
    this.stage.dispose();
    this.materials.dispose();
    this.clayOverrideMat.dispose();
    this.wireOverrideMat.dispose();
    this.normalOverrideMat.dispose();
    this.selectionHelper.dispose();
    this.envTexture?.dispose();
    this.brushedBumpTex.dispose();
    this.lightGlowTex.dispose();
    this.laptopKeyboardTex.dispose();
    this.renderer.dispose();
  }
}
