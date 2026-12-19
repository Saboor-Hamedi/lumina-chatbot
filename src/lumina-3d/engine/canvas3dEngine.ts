import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import type {
  CameraViewId,
  ExportResolutionId,
  SceneEnvConfig,
  SceneObject3D,
  TransformToolMode,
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
} from './engineCamera';
import {
  buildRoomEnvironmentTexture,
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
import { applyNodeMotionsAtTime } from './engineMeshBuilder';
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
  type NodeRecord,
  type ObjectTransformSnapshot,
  type StudioExportOptions,
  type StudioExportResult,
} from './engineTypes';

export type {
  BrandPackOptions,
  Canvas3DEngineCallbacks,
  ObjectTransformSnapshot,
  StudioExportOptions,
  StudioExportResult,
} from './engineTypes';

const _selBox = new THREE.Box3();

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
  private materials: EngineMaterialFactory;
  private stage: StudioStage;
  private interaction: EngineInteractionController;
  private isSoftwareGl: boolean;
  private reducedMotion: boolean;
  private camGoal = createCameraGoalState();

  private sceneRoot: THREE.Group;
  private nodes = new Map<string, NodeRecord>();
  private selectionHelper: THREE.Box3Helper;
  private multiPivot: THREE.Group;
  private multiDragStart = new Map<string, THREE.Matrix4>();
  private isMultiPivotActive = false;

  private selectedIds: string[] = [];
  private toolMode: TransformToolMode = 'select';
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
  };

  private isDraggingGizmo = false;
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
      },
      () => this.requestRender()
    );
    this.scene = rig.scene;
    this.camera = rig.camera;
    this.renderer = rig.renderer;
    this.controls = rig.controls;
    this.transformControls = rig.transformControls;
    this.transformHelper = rig.transformHelper;
    const canvas = rig.canvas;

    this.rebuildEnvironmentTexture();

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.brushedBumpTex = createBrushedBumpTexture(maxAniso);
    this.lightGlowTex = createLightGlowTexture();
    this.laptopKeyboardTex = createLaptopKeyboardTexture(maxAniso);
    this.materials = new EngineMaterialFactory(this.brushedBumpTex, this.isSoftwareGl);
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
      camera: this.camera,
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

  private rebuildEnvironmentTexture(): void {
    this.envTexture?.dispose();
    this.envTexture = buildRoomEnvironmentTexture(this.renderer);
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

  public getCameraState() {
    return readCameraState(this.camera, this.controls);
  }

  public setCustomCameraView(
    position: [number, number, number],
    target: [number, number, number]
  ): void {
    applyCustomCameraGoal(
      this.camera,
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
    applyPresetCameraGoal(
      this.camera,
      this.controls,
      this.sceneRoot,
      this.camGoal,
      view,
      this.instantCamera
    );
    this.requestRender();
  }

  public getObjectTopScreenPos(id: string) {
    return projectObjectTopScreen(this.container, this.camera, this.nodes, id);
  }

  public getObjectScreenPos(id: string) {
    return this.getObjectTopScreenPos(id);
  }

  public getSelectionTopAnchor() {
    return projectSelectionAnchor(
      this.container,
      this.camera,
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
    return computeCameraNudge(this.nodes, this.camera.position, this.controls.target, ids, dir, step);
  }

  public previewColor(ids: string[], field: 'color' | 'sideColor' | 'gradientColor', hex: string): void {
    if (previewNodeColor(this.nodes, ids, field, hex)) this.requestRender();
  }

  public computeRotateSelection(ids: string[], deltaDeg: [number, number, number]): ObjectTransformSnapshot[] {
    return computeRotateSelection(this.nodes, ids, deltaDeg);
  }

  public focusObjects(ids: string[]): void {
    focusCameraOnObjects(
      this.camera,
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
      this.camera,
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
    if (!this.stage.applyEnvironment(env, this.isDarkTheme)) return;
    this.autoSpin = env.autoSpin && !this.isSoftwareGl && !this.reducedMotion;
    this.motionPlaying = env.motionPlaying !== false && !this.reducedMotion;
    this.transformControls.setTranslationSnap(env.snapToGrid ? 0.25 : null);
    this.transformControls.setRotationSnap(env.snapToGrid ? 15 * DEG2RAD : null);
    this.transformControls.setScaleSnap(env.snapToGrid ? 0.1 : null);
  }

  public invalidateTextGeometries(): void {
    clearTextShapeCache();
    for (const rec of this.nodes.values()) {
      if (rec.geoKey.includes('"kind":"text"')) rec.geoKey = '';
    }
  }

  public syncScene(objects: SceneObject3D[], env: SceneEnvConfig): void {
    this.applyEnvironment(env);
    syncSceneNodes(this.getSceneSyncHost(), objects, env);
    this.stage.syncLightPool(objects);
    if (this.motionPlaying) this.applyMotionAtTime(this.motionClockSec);
    syncSelectionTransformGizmo(this.getGizmoHost());
    this.requestRender();
  }

  private hasActiveMotion(): boolean {
    for (const rec of this.nodes.values()) {
      if (rec.motion !== 'none' && rec.group.visible) return true;
    }
    return false;
  }

  private applyMotionAtTime(tSec: number): void {
    const dragged =
      this.isDraggingGizmo || this.interaction.isActivelyDirectDragging()
        ? new Set(this.selectedIds)
        : new Set<string>();
    applyNodeMotionsAtTime(this.nodes, tSec, dragged);
  }

  private getExportContext(): EngineExportContext {
    return {
      container: this.container,
      renderer: this.renderer,
      scene: this.scene,
      camera: this.camera,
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
    mode?: 'turntable' | 'motion';
    onProgress?: (pct: number) => void;
  }): Promise<Blob> {
    return exportTurntableVideo(this.getExportContext(), options);
  }

  public exportAnimatedGif(options?: {
    durationSec?: number;
    width?: number;
    fps?: number;
    mode?: 'turntable' | 'motion';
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
      this.camera.aspect = width / height;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(width, height, false);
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

      let needsMore = stepCameraTransition(this.camera, this.controls, this.camGoal, dt);

      if (this.autoSpin && !this.isDraggingGizmo && !this.interaction.isActivelyDirectDragging()) {
        this.sceneRoot.rotation.y += dt * 0.45;
        needsMore = true;
      }

      if (this.motionPlaying && this.hasActiveMotion()) {
        this.motionClockSec += dt;
        this.applyMotionAtTime(this.motionClockSec);
        if (
          this.selectedIds.length > 0 &&
          !this.isDraggingGizmo &&
          !this.interaction.isActivelyDirectDragging()
        ) {
          updateSelectionBoxHelper(this.getGizmoHost());
        }
        needsMore = true;
      }

      const controlsChanged = this.controls.update();
      if (controlsChanged && this.controls.enableDamping) needsMore = true;

      this.renderer.render(this.scene, this.camera);

      emitViewportTelemetry(
        this.callbacks,
        this.camera,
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
    this.stage.dispose();
    this.materials.dispose();
    this.selectionHelper.dispose();
    this.envTexture?.dispose();
    this.brushedBumpTex.dispose();
    this.lightGlowTex.dispose();
    this.laptopKeyboardTex.dispose();
    this.renderer.dispose();
  }
}
