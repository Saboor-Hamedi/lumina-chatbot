import * as THREE from 'three';
import { FINISH_PRESETS } from '../emblems3d';
import type { SceneObject3D, SurfaceTextureId } from '../sceneTypes';
import {
  createCarbonFiberTextures,
  createFrostedNoiseBumpTexture,
  createLinearGradientTexture,
  createMarbleTextures,
  createWoodGrainTextures,
  type ProceduralTexturePair,
} from './engineTextures';

export class EngineMaterialFactory {
  private gradientTexCache = new Map<string, THREE.CanvasTexture>();
  private customTexCache = new Map<string, THREE.Texture>();
  private brushedBumpTex: THREE.CanvasTexture;
  private marblePair: ProceduralTexturePair | null = null;
  private carbonPair: ProceduralTexturePair | null = null;
  private woodPair: ProceduralTexturePair | null = null;
  private frostedBumpTex: THREE.CanvasTexture | null = null;
  private isSoftwareGl: boolean;
  private maxAniso: number;
  private onAsyncTextureReady?: () => void;

  constructor(
    brushedBumpTex: THREE.CanvasTexture,
    isSoftwareGl: boolean,
    maxAniso = 4,
    onAsyncTextureReady?: () => void
  ) {
    this.brushedBumpTex = brushedBumpTex;
    this.isSoftwareGl = isSoftwareGl;
    this.maxAniso = maxAniso;
    this.onAsyncTextureReady = onAsyncTextureReady;
  }

  public getGradientTexture(fromHex: string, toHex: string, angleDeg: number): THREE.CanvasTexture {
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
    const tex = createLinearGradientTexture(fromHex, toHex, angleDeg, this.maxAniso);
    this.gradientTexCache.set(key, tex);
    return tex;
  }

  private getCustomTexture(src: string): THREE.Texture {
    const cached = this.customTexCache.get(src);
    if (cached) return cached;
    if (this.customTexCache.size >= 16) {
      const oldest = this.customTexCache.keys().next().value;
      if (oldest) {
        this.customTexCache.get(oldest)?.dispose();
        this.customTexCache.delete(oldest);
      }
    }
    const loader = new THREE.TextureLoader();
    const tex = loader.load(src, () => {
      tex.needsUpdate = true;
      this.onAsyncTextureReady?.();
    });
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = Math.min(8, this.maxAniso);
    this.customTexCache.set(src, tex);
    return tex;
  }

  private resolveSurfaceMaps(
    obj: SceneObject3D,
    overrideHex?: string
  ): {
    colorMap: THREE.Texture | null;
    bumpMap: THREE.Texture | null;
    bumpScale: number;
    multiplyTint: boolean;
  } {
    const isGlass = obj.finish === 'glass' || obj.finish === 'frosted';
    const texId: SurfaceTextureId =
      obj.surfaceTexture && obj.surfaceTexture !== 'none'
        ? obj.surfaceTexture
        : obj.brushed && obj.metalness >= 0.45 && !isGlass
          ? 'brushed'
          : 'none';

    if (!overrideHex && texId === 'custom' && obj.customTextureSrc) {
      return {
        colorMap: this.getCustomTexture(obj.customTextureSrc),
        bumpMap: null,
        bumpScale: 0,
        multiplyTint: false,
      };
    }
    if (!overrideHex && obj.gradientColor) {
      const gradTex = this.getGradientTexture(obj.color, obj.gradientColor, obj.gradientAngle ?? 45);
      const bump =
        texId === 'brushed'
          ? { map: this.brushedBumpTex, scale: 0.008 }
          : texId === 'frosted'
            ? { map: this.getFrostedBump(), scale: 0.01 }
            : { map: null, scale: 0 };
      return {
        colorMap: gradTex,
        bumpMap: bump.map,
        bumpScale: bump.scale,
        multiplyTint: false,
      };
    }

    switch (texId) {
      case 'brushed':
        return {
          colorMap: null,
          bumpMap: this.brushedBumpTex,
          bumpScale: 0.009,
          multiplyTint: true,
        };
      case 'marble': {
        if (!this.marblePair) this.marblePair = createMarbleTextures(this.maxAniso);
        return {
          colorMap: this.marblePair.map,
          bumpMap: this.marblePair.bumpMap,
          bumpScale: 0.006,
          multiplyTint: true,
        };
      }
      case 'carbon': {
        if (!this.carbonPair) this.carbonPair = createCarbonFiberTextures(this.maxAniso);
        return {
          colorMap: this.carbonPair.map,
          bumpMap: this.carbonPair.bumpMap,
          bumpScale: 0.014,
          multiplyTint: true,
        };
      }
      case 'wood': {
        if (!this.woodPair) this.woodPair = createWoodGrainTextures(this.maxAniso);
        return {
          colorMap: this.woodPair.map,
          bumpMap: this.woodPair.bumpMap,
          bumpScale: 0.011,
          multiplyTint: true,
        };
      }
      case 'frosted':
        return {
          colorMap: null,
          bumpMap: this.getFrostedBump(),
          bumpScale: 0.012,
          multiplyTint: true,
        };
      default:
        return {
          colorMap: null,
          bumpMap: null,
          bumpScale: 0,
          multiplyTint: true,
        };
    }
  }

  private getFrostedBump(): THREE.CanvasTexture {
    if (!this.frostedBumpTex) {
      this.frostedBumpTex = createFrostedNoiseBumpTexture(this.maxAniso);
    }
    return this.frostedBumpTex;
  }

  public patchMaterialInPlace(
    mat: THREE.MeshPhysicalMaterial,
    obj: SceneObject3D,
    overrideHex?: string
  ): void {
    const preset = FINISH_PRESETS[obj.finish] ?? FINISH_PRESETS.ceramic;
    const hex = overrideHex || obj.color;
    const isHolo = obj.finish === 'hologram';
    const lightActive = Boolean(obj.lightOn);
    const effectiveEmissive = lightActive
      ? Math.max(obj.emissiveIntensity, 0.95 + (obj.lightIntensity ?? 3.2) * 0.25)
      : obj.emissiveIntensity;
    const isLit = lightActive || obj.finish === 'neon' || effectiveEmissive > 0.05;

    const maps = this.resolveSurfaceMaps(obj, overrideHex);
    let dirty = false;
    if (mat.map !== maps.colorMap) {
      mat.map = maps.colorMap;
      dirty = true;
    }
    if (mat.bumpMap !== maps.bumpMap) {
      mat.bumpMap = maps.bumpMap;
      dirty = true;
    }
    mat.bumpScale = maps.bumpScale;
    mat.color.set(maps.colorMap && !maps.multiplyTint ? '#ffffff' : hex);
    if (dirty) mat.needsUpdate = true;

    mat.metalness = obj.metalness;
    mat.roughness = Math.max(0.04, obj.roughness);
    mat.clearcoat = obj.clearcoat;
    mat.iridescence = obj.iridescence ?? preset.iridescence;
    mat.iridescenceIOR = isHolo ? 1.72 : 1.35;
    mat.iridescenceThicknessRange = isHolo ? [160, 680] : [100, 400];
    mat.emissive.set(isLit ? hex : '#000000');
    mat.emissiveIntensity = effectiveEmissive;

    const isGlass = obj.finish === 'glass' || obj.finish === 'frosted';
    const userOpacity = Math.max(0.1, Math.min(1, obj.opacity ?? 1));
    if (!isGlass) {
      const wantTransparent = userOpacity < 0.99;
      if (mat.transparent !== wantTransparent) {
        mat.transparent = wantTransparent;
        mat.needsUpdate = true;
      }
      mat.opacity = userOpacity;
      mat.depthWrite = userOpacity > 0.88;
    } else if (this.isSoftwareGl) {
      mat.opacity = Math.min(userOpacity, obj.finish === 'frosted' ? 0.72 : 0.48);
    }
  }

  public buildMaterial(obj: SceneObject3D, overrideHex?: string): THREE.MeshPhysicalMaterial {
    const preset = FINISH_PRESETS[obj.finish] ?? FINISH_PRESETS.ceramic;
    const hex = overrideHex || obj.color;
    const isGlass = obj.finish === 'glass' || obj.finish === 'frosted';
    const isFrosted = obj.finish === 'frosted';
    const isHolo = obj.finish === 'hologram';
    const lightActive = Boolean(obj.lightOn);
    const effectiveEmissive = lightActive
      ? Math.max(obj.emissiveIntensity, 0.95 + (obj.lightIntensity ?? 3.2) * 0.25)
      : obj.emissiveIntensity;
    const isLit = lightActive || obj.finish === 'neon' || effectiveEmissive > 0.05;
    const maps = this.resolveSurfaceMaps(obj, overrideHex);

    return new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(maps.colorMap && !maps.multiplyTint ? '#ffffff' : hex),
      map: maps.colorMap,
      metalness: obj.metalness,
      roughness: Math.max(0.04, obj.roughness),
      clearcoat: obj.clearcoat,
      clearcoatRoughness: isFrosted ? 0.28 : 0.08,
      iridescence: obj.iridescence ?? preset.iridescence,
      iridescenceIOR: isHolo ? 1.72 : 1.35,
      iridescenceThicknessRange: isHolo ? [160, 680] : [100, 400],
      transmission:
        isGlass && !this.isSoftwareGl ? preset.transmission ?? (isFrosted ? 0.72 : 0.84) : 0,
      transparent: (isGlass && this.isSoftwareGl) || (!isGlass && (obj.opacity ?? 1) < 0.99),
      opacity:
        isGlass && this.isSoftwareGl
          ? Math.min(obj.opacity ?? 1, isFrosted ? 0.72 : 0.48)
          : isGlass
            ? 1
            : Math.max(0.1, Math.min(1, obj.opacity ?? 1)),
      depthWrite: isGlass ? true : (obj.opacity ?? 1) > 0.88,
      ior: isGlass ? (isFrosted ? 1.48 : 1.56) : 1.5,
      thickness: isGlass ? (isFrosted ? 0.95 : 0.68) : 0,
      emissive: isLit ? new THREE.Color(hex) : new THREE.Color(0x000000),
      emissiveIntensity: effectiveEmissive,
      bumpMap: maps.bumpMap,
      bumpScale: maps.bumpScale,
      envMapIntensity: isHolo ? 1.35 : 1.08,
    });
  }

  public buildSideMaterial(obj: SceneObject3D, fallbackHex?: string): THREE.MeshPhysicalMaterial {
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
          surfaceTexture: fp.brushed ? 'brushed' : 'none',
        },
        hex
      );
    }
    return this.buildMaterial(obj, hex);
  }

  public dispose(): void {
    this.gradientTexCache.forEach((tex) => tex.dispose());
    this.gradientTexCache.clear();
    this.customTexCache.forEach((tex) => tex.dispose());
    this.customTexCache.clear();
    this.marblePair?.map.dispose();
    this.marblePair?.bumpMap.dispose();
    this.carbonPair?.map.dispose();
    this.carbonPair?.bumpMap.dispose();
    this.woodPair?.map.dispose();
    this.woodPair?.bumpMap.dispose();
    this.frostedBumpTex?.dispose();
  }
}
