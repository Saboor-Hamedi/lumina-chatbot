import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { resolvePhotoDisplayAspect } from '../photoProcessor';
import type { SceneObject3D } from '../sceneTypes';
import type { EngineMaterialFactory } from './engineMaterials';
import {
  applySculptDeform,
  buildRoundedPhotoPlaneGeo,
  buildRoundedRectShape,
} from './engineShapes';

export interface PhotoMeshBuildContext {
  isSoftwareGl: boolean;
  laptopKeyboardTex: THREE.CanvasTexture;
  materials: EngineMaterialFactory;
}

export function buildPhotoMeshes(
  ctx: PhotoMeshBuildContext,
  obj: SceneObject3D,
  showWireframe: boolean,
  frameMat: THREE.MeshPhysicalMaterial,
  photoTexture?: THREE.CanvasTexture
): THREE.Object3D[] {
  const out: THREE.Object3D[] = [];
  const frameStyle = obj.photoFrame ?? 'card';
  const aspect = resolvePhotoDisplayAspect(obj.photoAspect ?? 1.33, obj.photoAdjust);
  const curveArc = obj.curveArc ?? 0;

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
    mesh.castShadow = !ctx.isSoftwareGl;
    mesh.receiveShadow = !ctx.isSoftwareGl;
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

  const sideMat = obj.sideColor || obj.sideFinish ? ctx.materials.buildSideMaterial(obj) : frameMat;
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

  if (frameStyle === 'laptop') {
    const scrW = 2.55;
    const scrH = 1.62;
    const lidW = scrW + 0.16;
    const lidH = scrH + 0.2;
    const baseD = 1.72;
    const baseH = 0.085;
    const deckY = -0.62;
    const hingeZ = -baseD * 0.5 + 0.06;

    const baseGeo = new RoundedBoxGeometry(lidW + 0.04, baseH, baseD, 3, 0.035);
    addPart(baseGeo, frameMat, 0, deckY, 0);

    const hingeGeo = new THREE.CylinderGeometry(0.038, 0.038, lidW * 0.72, 16);
    hingeGeo.rotateZ(Math.PI * 0.5);
    const darkBezelMat = new THREE.MeshPhysicalMaterial({
      color: 0x0b0f19,
      metalness: 0.35,
      roughness: 0.28,
      clearcoat: 0.85,
    });
    addPart(hingeGeo, darkBezelMat, 0, deckY + baseH * 0.5, hingeZ);

    const kbPlane = new THREE.PlaneGeometry(lidW - 0.14, baseD - 0.16);
    kbPlane.rotateX(-Math.PI * 0.5);
    const kbMat = new THREE.MeshPhysicalMaterial({
      map: ctx.laptopKeyboardTex,
      roughness: 0.42,
      metalness: 0.15,
      clearcoat: 0.25,
    });
    addPart(kbPlane, kbMat, 0, deckY + baseH * 0.5 + 0.004, 0.02);

    const lidPivot = new THREE.Group();
    lidPivot.position.set(0, deckY + baseH * 0.5, hingeZ);
    lidPivot.rotation.x = -0.22;
    lidPivot.userData.objectId = obj.id;

    const lidBody = new THREE.Mesh(
      new RoundedBoxGeometry(lidW, lidH, 0.055, 3, 0.028),
      sideMat
    );
    lidBody.position.set(0, lidH * 0.5, 0);
    lidBody.castShadow = !ctx.isSoftwareGl;
    lidBody.receiveShadow = !ctx.isSoftwareGl;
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

    const camGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.01, 16);
    camGeo.rotateX(Math.PI * 0.5);
    addPart(
      camGeo,
      new THREE.MeshBasicMaterial({ color: 0x1e293b }),
      0,
      frameH * 0.5 - 0.048,
      tDepth * 0.5 + 0.009
    );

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

    const outerGeo = new THREE.CylinderGeometry(mugR, mugR * 0.96, mugH, 48, 1, true);
    addPart(outerGeo, frameMat, 0, 0, 0);

    const innerGeo = new THREE.CylinderGeometry(mugR - wall, mugR * 0.96 - wall, mugH - 0.08, 40, 1, true);
    const innerMat = frameMat.clone();
    innerMat.side = THREE.BackSide;
    addPart(innerGeo, innerMat, 0, 0.04, 0);

    const innerFloorGeo = new THREE.CircleGeometry(mugR * 0.96 - wall, 36);
    innerFloorGeo.rotateX(-Math.PI * 0.5);
    addPart(innerFloorGeo, frameMat, 0, -mugH * 0.5 + 0.1, 0);

    const rimGeo = new THREE.TorusGeometry(mugR - wall * 0.5, wall * 0.52, 16, 48);
    rimGeo.rotateX(Math.PI * 0.5);
    addPart(rimGeo, sideMat, 0, mugH * 0.5, 0);

    const bottomGeo = new THREE.CylinderGeometry(mugR * 0.96, mugR * 0.92, 0.1, 40);
    addPart(bottomGeo, frameMat, 0, -mugH * 0.5 + 0.04, 0);

    const handleGeo = new THREE.TorusGeometry(0.42, 0.088, 18, 32, Math.PI * 1.12);
    const handleMesh = new THREE.Mesh(handleGeo, sideMat);
    handleMesh.position.set(mugR - 0.05, 0.02, 0);
    handleMesh.rotation.z = -Math.PI * 0.56;
    handleMesh.castShadow = !ctx.isSoftwareGl;
    handleMesh.receiveShadow = !ctx.isSoftwareGl;
    handleMesh.userData.objectId = obj.id;
    out.push(handleMesh);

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

    const backGeo = new RoundedBoxGeometry(totalW, totalH, 0.065, 3, 0.02);
    addPart(backGeo, frameMat, 0, 0, 0);

    const standGeo = new RoundedBoxGeometry(totalW * 0.52, totalH * 0.62, 0.035, 2, 0.01);
    const standMesh = new THREE.Mesh(standGeo, sideMat);
    standMesh.position.set(0, -totalH * 0.16, -0.28);
    standMesh.rotation.x = 0.26;
    standMesh.castShadow = !ctx.isSoftwareGl;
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
  photoMesh.receiveShadow = !ctx.isSoftwareGl;
  photoMesh.userData.objectId = obj.id;
  photoMesh.userData.isPhotoFace = true;
  out.push(photoMesh);

  return out;
}
