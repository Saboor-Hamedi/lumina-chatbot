import * as THREE from 'three';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import type { SceneEnvConfig, SceneObject3D } from '../sceneTypes';
import { disposeObjectTree } from './engineTextures';
import { DEG2RAD, LIGHTING_CONFIGS, type NodeRecord } from './engineTypes';

/**
 * Manages studio lighting rigs, stage floors (shadow/mirror/podium), grid,
 * atmospheric depth fog, dedicated movable 3D light pools, and smart-snap guides.
 */
export class StudioStage {
  public keyLight: THREE.DirectionalLight;
  public hemiLight: THREE.HemisphereLight;
  public rimLight: THREE.DirectionalLight;
  public lightPool: THREE.PointLight[] = [];
  public spotPool: THREE.SpotLight[] = [];
  public areaPool: THREE.RectAreaLight[] = [];
  public softboxA: THREE.RectAreaLight | null = null;
  public softboxB: THREE.RectAreaLight | null = null;

  public gridHelper: THREE.GridHelper;
  public shadowFloor: THREE.Mesh;
  public mirrorFloor: THREE.Mesh;
  public reflectorFloor: Reflector | null = null;
  public podiumGroup: THREE.Group;

  public dragGuideGroup: THREE.Group;
  private dragDropLine: THREE.Line;
  private dragFloorRing: THREE.Mesh;
  private snapLineX: THREE.Line;
  private snapLineZ: THREE.Line;

  private scene: THREE.Scene;
  private renderer: THREE.WebGLRenderer;
  private isSoftwareGl: boolean;
  private lastEnvKey = '';
  private lastGridColorsKey = '';
  private shadowBoundsBox = new THREE.Box3();
  private shadowCenter = new THREE.Vector3();
  private shadowSize = new THREE.Vector3();
  private lastKeyDir = new THREE.Vector3(5.5, 8.5, 6.5);
  private tmpLightPos = new THREE.Vector3();
  private tmpLightQuat = new THREE.Quaternion();
  private tmpLightDir = new THREE.Vector3();
  private tmpLightScale = new THREE.Vector3();

  constructor(scene: THREE.Scene, renderer: THREE.WebGLRenderer, isSoftwareGl: boolean) {
    this.scene = scene;
    this.renderer = renderer;
    this.isSoftwareGl = isSoftwareGl;

    // 3-point studio lighting + softboxes
    this.keyLight = new THREE.DirectionalLight(0xffffff, 2.2);
    this.keyLight.position.set(5.5, 8.5, 6.5);
    this.keyLight.castShadow = !isSoftwareGl;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.near = 1;
    this.keyLight.shadow.camera.far = 30;
    const d = 8.5;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0004;
    this.keyLight.shadow.normalBias = 0.025;
    scene.add(this.keyLight);
    scene.add(this.keyLight.target);

    this.hemiLight = new THREE.HemisphereLight(0xf8fafc, 0xcbd5e1, 0.95);
    scene.add(this.hemiLight);

    this.rimLight = new THREE.DirectionalLight(0x93c5fd, 0.9);
    this.rimLight.position.set(-5.5, 4.5, -5.5);
    scene.add(this.rimLight);

    // Pre-allocated PointLight, SpotLight, and AreaLight pools avoid shader recompilation
    for (let i = 0; i < 4; i++) {
      const pl = new THREE.PointLight(0xffffff, 0, 14, 1.45);
      pl.castShadow = false;
      scene.add(pl);
      this.lightPool.push(pl);
    }
    for (let i = 0; i < 2; i++) {
      const sl = new THREE.SpotLight(0xffffff, 0, 22, Math.PI / 5, 0.5, 1.4);
      sl.castShadow = false;
      scene.add(sl);
      scene.add(sl.target);
      this.spotPool.push(sl);
    }

    if (!isSoftwareGl) {
      RectAreaLightUniformsLib.init();
      this.softboxA = new THREE.RectAreaLight(0xffffff, 1.4, 7, 3.2);
      this.softboxA.position.set(-4.5, 5.2, 4.2);
      this.softboxA.lookAt(0, 1.0, 0);
      scene.add(this.softboxA);

      this.softboxB = new THREE.RectAreaLight(0xdbeafe, 1.15, 6, 3.0);
      this.softboxB.position.set(4.8, 3.6, -4.4);
      this.softboxB.lookAt(0, 1.0, 0);
      scene.add(this.softboxB);

      for (let i = 0; i < 2; i++) {
        const al = new THREE.RectAreaLight(0xffffff, 0, 2.4, 1.5);
        scene.add(al);
        this.areaPool.push(al);
      }
    }

    // Architectural grid & shadow floor
    this.gridHelper = new THREE.GridHelper(24, 24, 0xcbd5e1, 0xe2e8f0);
    this.gridHelper.position.y = 0.002;
    scene.add(this.gridHelper);

    const floorGeo = new THREE.PlaneGeometry(36, 36);
    floorGeo.rotateX(-Math.PI / 2);
    this.shadowFloor = new THREE.Mesh(floorGeo, new THREE.ShadowMaterial({ opacity: 0.14 }));
    this.shadowFloor.receiveShadow = true;
    scene.add(this.shadowFloor);

    // Glossy mirror studio tabletop + real GPU planar Reflector underneath
    if (!isSoftwareGl) {
      const reflectorGeo = new THREE.CircleGeometry(11.35, 64);
      reflectorGeo.rotateX(-Math.PI / 2);
      this.reflectorFloor = new Reflector(reflectorGeo, {
        clipBias: 0.004,
        textureWidth: 1024,
        textureHeight: 1024,
        color: 0x9aa4b4,
      });
      this.reflectorFloor.position.y = -0.012;
      this.reflectorFloor.visible = false;
      scene.add(this.reflectorFloor);
    }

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
      depthWrite: false,
    });
    this.mirrorFloor = new THREE.Mesh(mirrorGeo, mirrorMat);
    this.mirrorFloor.position.y = -0.005;
    this.mirrorFloor.receiveShadow = true;
    this.mirrorFloor.visible = false;
    scene.add(this.mirrorFloor);

    // Architectural 3-part circular podium pedestal
    this.podiumGroup = new THREE.Group();
    const deckMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(2.85, 2.95, 0.24, 64),
      new THREE.MeshPhysicalMaterial({
        color: 0xf1f5f9,
        metalness: 0.08,
        roughness: 0.42,
        clearcoat: 0.45,
        clearcoatRoughness: 0.18,
      })
    );
    deckMesh.position.y = -0.12;
    deckMesh.receiveShadow = true;
    deckMesh.castShadow = !isSoftwareGl;
    this.podiumGroup.add(deckMesh);

    const trimGeo = new THREE.TorusGeometry(2.9, 0.04, 18, 72);
    trimGeo.rotateX(Math.PI / 2);
    const trimMesh = new THREE.Mesh(
      trimGeo,
      new THREE.MeshPhysicalMaterial({
        color: 0x3b82f6,
        metalness: 0.88,
        roughness: 0.18,
        clearcoat: 0.9,
        envMapIntensity: 1.4,
      })
    );
    trimMesh.position.y = -0.035;
    this.podiumGroup.add(trimMesh);

    const baseMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(3.25, 3.45, 0.26, 64),
      new THREE.MeshPhysicalMaterial({ color: 0xcbd5e1, metalness: 0.25, roughness: 0.55 })
    );
    baseMesh.position.y = -0.37;
    baseMesh.receiveShadow = true;
    this.podiumGroup.add(baseMesh);
    this.podiumGroup.visible = false;
    scene.add(this.podiumGroup);

    // Drag guides + Figma-style dynamic Smart Snap lines
    this.dragGuideGroup = new THREE.Group();
    this.dragGuideGroup.visible = false;
    const dropGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 1, 0),
    ]);
    this.dragDropLine = new THREE.Line(
      dropGeo,
      new THREE.LineBasicMaterial({ color: 0x3b82f6, transparent: true, opacity: 0.72 })
    );
    this.dragGuideGroup.add(this.dragDropLine);

    const ringGeo = new THREE.RingGeometry(0.16, 0.24, 32);
    ringGeo.rotateX(-Math.PI / 2);
    this.dragFloorRing = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({
        color: 0x3b82f6,
        transparent: true,
        opacity: 0.65,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.dragFloorRing.position.y = 0.008;
    this.dragGuideGroup.add(this.dragFloorRing);

    const snapXGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0.015, -10),
      new THREE.Vector3(0, 0.015, 10),
    ]);
    this.snapLineX = new THREE.Line(
      snapXGeo,
      new THREE.LineBasicMaterial({ color: 0xec4899, transparent: true, opacity: 0.82 })
    );
    this.snapLineX.visible = false;
    this.dragGuideGroup.add(this.snapLineX);

    const snapZGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-10, 0.015, 0),
      new THREE.Vector3(10, 0.015, 0),
    ]);
    this.snapLineZ = new THREE.Line(
      snapZGeo,
      new THREE.LineBasicMaterial({ color: 0x06b6d4, transparent: true, opacity: 0.82 })
    );
    this.snapLineZ.visible = false;
    this.dragGuideGroup.add(this.snapLineZ);
    scene.add(this.dragGuideGroup);
  }

  public resetCache(): void {
    this.lastEnvKey = '';
    this.lastGridColorsKey = '';
  }

  /**
   * Dynamically fits the directional key-light shadow frustum around the visible scene
   * so shadows stay crisp on tight logo close-ups and unclipped on large layouts.
   */
  public fitShadowBounds(sceneRoot: THREE.Object3D): void {
    if (this.isSoftwareGl || !this.keyLight.castShadow) return;
    this.shadowBoundsBox.makeEmpty();
    sceneRoot.updateMatrixWorld(true);
    for (const child of sceneRoot.children) {
      if (!child.visible || child.userData.isHelperHandle) continue;
      this.shadowBoundsBox.expandByObject(child);
    }
    if (this.shadowBoundsBox.isEmpty()) {
      this.shadowCenter.set(0, 1.0, 0);
      const d = 6.5;
      this.keyLight.shadow.camera.left = -d;
      this.keyLight.shadow.camera.right = d;
      this.keyLight.shadow.camera.top = d;
      this.keyLight.shadow.camera.bottom = -d;
      this.keyLight.shadow.camera.near = 0.5;
      this.keyLight.shadow.camera.far = 30;
      this.keyLight.target.position.copy(this.shadowCenter);
      this.keyLight.target.updateMatrixWorld();
      this.keyLight.shadow.camera.updateProjectionMatrix();
      return;
    }

    this.shadowBoundsBox.getCenter(this.shadowCenter);
    this.shadowBoundsBox.getSize(this.shadowSize);
    const radius = Math.max(
      3.4,
      Math.min(22, Math.hypot(this.shadowSize.x, this.shadowSize.y, this.shadowSize.z) * 0.72 + 1.6)
    );
    const cam = this.keyLight.shadow.camera;
    cam.left = -radius;
    cam.right = radius;
    cam.top = radius;
    cam.bottom = -radius;
    cam.near = 0.5;
    cam.far = Math.max(30, radius * 4.5);

    this.keyLight.target.position.copy(this.shadowCenter);
    this.keyLight.target.updateMatrixWorld();
    const lightDist = Math.max(11, radius * 1.65);
    const dirLen = this.lastKeyDir.length() || 1;
    this.keyLight.position.set(
      this.shadowCenter.x + (this.lastKeyDir.x / dirLen) * lightDist,
      this.shadowCenter.y + (this.lastKeyDir.y / dirLen) * lightDist,
      this.shadowCenter.z + (this.lastKeyDir.z / dirLen) * lightDist
    );
    cam.updateProjectionMatrix();
  }

  public updateDragGuides(
    pos: THREE.Vector3,
    snapX: number | null = null,
    snapZ: number | null = null
  ): void {
    this.dragGuideGroup.visible = true;
    const arr = this.dragDropLine.geometry.attributes.position as THREE.BufferAttribute;
    arr.setXYZ(0, pos.x, 0.008, pos.z);
    arr.setXYZ(1, pos.x, pos.y, pos.z);
    arr.needsUpdate = true;
    this.dragFloorRing.position.set(pos.x, 0.008, pos.z);

    const activeX = snapX !== null ? snapX : Math.abs(pos.x) < 0.06 ? 0 : null;
    if (activeX !== null) {
      this.snapLineX.position.x = activeX;
      (this.snapLineX.material as THREE.LineBasicMaterial).color.setHex(
        Math.abs(activeX) < 0.005 ? 0xef4444 : 0xec4899
      );
      this.snapLineX.visible = true;
    } else {
      this.snapLineX.visible = false;
    }

    const activeZ = snapZ !== null ? snapZ : Math.abs(pos.z) < 0.06 ? 0 : null;
    if (activeZ !== null) {
      this.snapLineZ.position.z = activeZ;
      (this.snapLineZ.material as THREE.LineBasicMaterial).color.setHex(
        Math.abs(activeZ) < 0.005 ? 0x3b82f6 : 0x06b6d4
      );
      this.snapLineZ.visible = true;
    } else {
      this.snapLineZ.visible = false;
    }
  }

  public hideDragGuides(): void {
    this.dragGuideGroup.visible = false;
    this.snapLineX.visible = false;
    this.snapLineZ.visible = false;
  }

  public syncLightPool(objects: SceneObject3D[], nodes?: Map<string, NodeRecord>): void {
    let pointSlot = 0;
    let spotSlot = 0;
    let areaSlot = 0;

    for (const obj of objects) {
      if (!obj.visible) continue;
      const isDedicatedLight = obj.kind === 'light';
      const active = isDedicatedLight ? obj.lightOn !== false : Boolean(obj.lightOn);
      if (!active) continue;

      const rec = nodes?.get(obj.id);
      if (rec) {
        rec.group.updateMatrixWorld(true);
        rec.group.matrixWorld.decompose(this.tmpLightPos, this.tmpLightQuat, this.tmpLightScale);
      } else {
        this.tmpLightPos.set(obj.position[0], obj.position[1], obj.position[2]);
        this.tmpLightQuat.setFromEuler(
          new THREE.Euler(
            obj.rotation[0] * DEG2RAD,
            obj.rotation[1] * DEG2RAD,
            obj.rotation[2] * DEG2RAD,
            'YXZ'
          )
        );
        this.tmpLightScale.set(obj.scale[0], obj.scale[1], obj.scale[2]);
      }

      const lType = isDedicatedLight ? (obj.studioLightType ?? 'point') : 'point';
      const intensity = Math.max(0.4, Math.min(12, obj.lightIntensity ?? 3.6));
      const distance = Math.max(4, Math.min(30, obj.lightRadius ?? 14));

      if (lType === 'spot' && spotSlot < this.spotPool.length) {
        const sl = this.spotPool[spotSlot++];
        sl.color.set(obj.color);
        sl.intensity = intensity * 1.45;
        sl.distance = distance;
        sl.angle = THREE.MathUtils.degToRad(Math.max(12, Math.min(80, obj.studioLightAngle ?? 38)));
        sl.penumbra = Math.max(0, Math.min(1, obj.studioLightPenumbra ?? 0.5));
        sl.position.copy(this.tmpLightPos);
        this.tmpLightDir.set(0, 0, -1).applyQuaternion(this.tmpLightQuat).normalize();
        sl.target.position.copy(this.tmpLightPos).addScaledVector(this.tmpLightDir, 4.5);
        sl.target.updateMatrixWorld();
      } else if (lType === 'area' && areaSlot < this.areaPool.length) {
        const al = this.areaPool[areaSlot++];
        al.color.set(obj.color);
        al.intensity = intensity * 0.9;
        al.width = Math.max(0.6, 2.2 * Math.abs(this.tmpLightScale.x));
        al.height = Math.max(0.4, 1.4 * Math.abs(this.tmpLightScale.y));
        al.position.copy(this.tmpLightPos);
        al.quaternion.copy(this.tmpLightQuat);
      } else if (pointSlot < this.lightPool.length) {
        const pl = this.lightPool[pointSlot++];
        pl.color.set(obj.color);
        pl.intensity = intensity;
        pl.distance = distance;
        pl.position.set(
          this.tmpLightPos.x,
          this.tmpLightPos.y,
          this.tmpLightPos.z + (isDedicatedLight ? 0 : 0.42)
        );
      }
    }

    for (let i = pointSlot; i < this.lightPool.length; i++) this.lightPool[i].intensity = 0;
    for (let i = spotSlot; i < this.spotPool.length; i++) this.spotPool[i].intensity = 0;
    for (let i = areaSlot; i < this.areaPool.length; i++) this.areaPool[i].intensity = 0;
  }

  public applyEnvironment(env: SceneEnvConfig, isDarkTheme: boolean): boolean {
    const stageStyle = env.stageStyle ?? (env.showFloor ? 'shadow' : 'none');
    const lightAngle = env.lightAngle ?? 0;
    const shadowSoftness = env.shadowSoftness ?? 1.0;
    const floorReflection = env.floorReflection ?? 0.65;
    const fogEnabled = Boolean(env.fogEnabled);
    const fogDensity = env.fogDensity ?? 0.045;
    const fogColor = env.fogColor ?? '';
    const envKey = `${isDarkTheme}|${env.backdrop}|${env.customBackdropColor ?? ''}|${env.lighting}|${env.exposure ?? 1}|${lightAngle}|${shadowSoftness}|${floorReflection}|${stageStyle}|${env.showGrid}|${env.showFloor}|${env.snapToGrid}|${env.autoSpin}|${env.motionPlaying !== false}|${fogEnabled}|${fogDensity}|${fogColor}`;
    if (envKey === this.lastEnvKey) return false;
    this.lastEnvKey = envKey;

    const effectiveMode =
      env.backdrop === 'auto' ? (isDarkTheme ? 'dark' : 'light') : env.backdrop;

    let bgColor: THREE.Color | null = new THREE.Color(0xf4f6fa);
    let gridCenter = 0xcbd5e1;
    let gridLines = 0xe2e8f0;
    let shadowOpacity = 0.13;
    let isDarkSurface = false;

    if (effectiveMode === 'dark') {
      bgColor = new THREE.Color(0x1c202b);
      gridCenter = 0x3b4559;
      gridLines = 0x262d3d;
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
      gridCenter = isDarkTheme ? 0x334155 : 0xcbd5e1;
      gridLines = isDarkTheme ? 0x1e293b : 0xe2e8f0;
      shadowOpacity = 0.12;
      isDarkSurface = isDarkTheme;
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
      this.scene.fog = null;
      this.renderer.setClearColor(0x000000, 0);
    } else {
      this.scene.background = bgColor;
      if (fogEnabled) {
        const activeFogColor = fogColor ? new THREE.Color(fogColor) : bgColor.clone();
        const clampedDensity = Math.max(0.01, Math.min(0.18, fogDensity));
        this.scene.fog = new THREE.FogExp2(activeFogColor.getHex(), clampedDensity);
      } else {
        this.scene.fog = null;
      }
    }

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
    this.shadowFloor.visible =
      showStageGeometry && (stageStyle === 'shadow' || stageStyle === 'mirror');

    const refl = Math.max(0, Math.min(1, floorReflection));
    const mirrorMat = this.mirrorFloor.material as THREE.MeshPhysicalMaterial;
    const mirrorActive = showStageGeometry && stageStyle === 'mirror';
    const hasRealReflector = Boolean(this.reflectorFloor);
    mirrorMat.color.setHex(isDarkSurface ? 0x1c2230 : 0xe8edf5);
    // When the real GPU Reflector is active underneath, mirrorFloor acts as a subtle tinted specular gloss layer
    mirrorMat.opacity = hasRealReflector
      ? Math.max(0.14, (isDarkSurface ? 0.62 : 0.54) - refl * 0.42)
      : (isDarkSurface ? 0.45 : 0.32) + refl * 0.42;
    mirrorMat.roughness = Math.max(0.03, 0.38 - refl * 0.34);
    mirrorMat.metalness = 0.15 + refl * 0.65;
    mirrorMat.clearcoat = 0.4 + refl * 0.6;
    mirrorMat.clearcoatRoughness = Math.max(0.02, 0.22 - refl * 0.18);
    mirrorMat.envMapIntensity = 0.9 + refl * 1.4;
    mirrorMat.needsUpdate = true;
    this.mirrorFloor.visible = mirrorActive;
    if (this.reflectorFloor) {
      this.reflectorFloor.visible = mirrorActive && refl > 0.04;
      const rMat = this.reflectorFloor.material as THREE.ShaderMaterial;
      if (rMat?.uniforms?.color?.value instanceof THREE.Color) {
        const shade = isDarkSurface ? 0.42 + refl * 0.42 : 0.62 + refl * 0.32;
        rMat.uniforms.color.value.setRGB(shade, shade, shade);
      }
    }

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

    const keyPos = rotXZ(rig.keyPos);
    this.lastKeyDir.set(keyPos[0], keyPos[1], keyPos[2]);
    this.keyLight.color.setHex(rig.keyColor);
    this.keyLight.intensity = rig.keyInt;
    this.keyLight.position.set(keyPos[0], keyPos[1], keyPos[2]);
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
    return true;
  }

  public dispose(): void {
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
    if (this.reflectorFloor) {
      this.reflectorFloor.getRenderTarget?.()?.dispose();
      this.reflectorFloor.geometry.dispose();
      if (Array.isArray(this.reflectorFloor.material)) {
        this.reflectorFloor.material.forEach((m) => m.dispose());
      } else {
        this.reflectorFloor.material.dispose();
      }
    }
    disposeObjectTree(this.podiumGroup);
    disposeObjectTree(this.dragGuideGroup);
  }
}
