import * as THREE from 'three';
import type { SceneObject3D, Shape3DPrimitive } from '../sceneTypes';
import type { BackingPlateKind } from '../utils/contourShapes';

export function applySculptDeform(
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

export function buildStarShape(outerR = 0.82, innerR = 0.36, points = 5): THREE.Shape {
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

export function buildArchShape(innerRatio = 0.61): THREE.Shape {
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

export function buildOrganicBlobGeometry(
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

export function computeMeshOnlyBounds(root: THREE.Object3D, out: THREE.Box3): THREE.Box3 {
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

export function buildRoundedRectShape(w: number, h: number, r: number): THREE.Shape {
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

export function buildRoundedPhotoPlaneGeo(
  w: number,
  h: number,
  cornerRadius: number,
  isCircle: boolean,
  curveArc: number
): THREE.BufferGeometry {
  if (Math.abs(curveArc) >= 0.008 && !isCircle) {
    const geo = new THREE.PlaneGeometry(w, h, 36, 4);
    applySculptDeform(geo, curveArc, 0);
    return geo;
  }

  if (isCircle) {
    const r = Math.min(w, h) * 0.5;
    const geo = new THREE.CircleGeometry(r, 56);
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
  const geo = new THREE.ShapeGeometry(shape, 12);
  const pos = geo.attributes.position;
  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uvs[i * 2] = (pos.getX(i) + w * 0.5) / w;
    uvs[i * 2 + 1] = (pos.getY(i) + h * 0.5) / h;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return geo;
}

export function plateShapeMap(shape: Shape3DPrimitive): BackingPlateKind {
  if (shape === 'plate-square') return 'rounded-square';
  if (shape === 'plate-circle') return 'circle-coin';
  if (shape === 'plate-hex') return 'hex-badge';
  if (shape === 'plate-octagon') return 'octagon';
  if (shape === 'plate-pill') return 'pill-bar';
  return 'shield-crest';
}

export function resolveExtrudeBevel(obj: SceneObject3D): {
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
