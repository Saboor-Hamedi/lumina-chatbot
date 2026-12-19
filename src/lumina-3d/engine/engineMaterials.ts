import * as THREE from 'three';
import { FINISH_PRESETS } from '../emblems3d';
import type { SceneObject3D } from '../sceneTypes';
import { createLinearGradientTexture } from './engineTextures';

export class EngineMaterialFactory {
  private gradientTexCache = new Map<string, THREE.CanvasTexture>();
  private brushedBumpTex: THREE.CanvasTexture;
  private isSoftwareGl: boolean;

  constructor(brushedBumpTex: THREE.CanvasTexture, isSoftwareGl: boolean) {
    this.brushedBumpTex = brushedBumpTex;
    this.isSoftwareGl = isSoftwareGl;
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
    const tex = createLinearGradientTexture(fromHex, toHex, angleDeg);
    this.gradientTexCache.set(key, tex);
    return tex;
  }

  public patchMaterialInPlace(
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

  public buildMaterial(obj: SceneObject3D, overrideHex?: string): THREE.MeshPhysicalMaterial {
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
      transmission:
        isGlass && !this.isSoftwareGl ? preset.transmission ?? (isFrosted ? 0.72 : 0.84) : 0,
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
        },
        hex
      );
    }
    return this.buildMaterial(obj, hex);
  }

  public dispose(): void {
    this.gradientTexCache.forEach((tex) => tex.dispose());
    this.gradientTexCache.clear();
  }
}
