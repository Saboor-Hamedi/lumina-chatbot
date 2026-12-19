import { useCallback } from 'react';
import { Euler, MathUtils, Quaternion, Vector3 } from 'three';
import {
  createEmblemObject,
  createLabelBadgeCombo,
  createObject3D,
  createTextObject,
  next3DId,
  offsetObjectsForInsert,
} from '../data/sceneTemplates';
import {
  applySceneTemplateLookToScene,
  applyStyleLookToScene,
  type StyleLookTemplate,
} from '../data/styleLooks';
import { STUDIO3D_EMBLEMS } from '../emblems3d';
import type { Lumina3DCanvasEngine } from '../engine/canvas3dEngine';
import { computeClonerTransforms } from '../engine/engineMeshBuilder';
import type {
  CameraViewId,
  KeyframeEasing,
  Scene3DDocument,
  Scene3DTemplate,
  SceneObject3D,
  TransformToolMode,
} from '../sceneTypes';
import type { InlineTextEditState } from '../utils/workspaceHelpers';
import { useStudio3DArrangeActions } from './useStudio3DArrangeActions';
import { useStudio3DLayerActions } from './useStudio3DLayerActions';

export interface UseStudio3DSceneActionsArgs {
  docRef: React.MutableRefObject<Scene3DDocument>;
  selectedIdsRef: React.MutableRefObject<string[]>;
  engineRef: React.MutableRefObject<Lumina3DCanvasEngine | null>;
  gizmoSpaceRef: React.MutableRefObject<'world' | 'local'>;
  isNarrowStage: boolean;
  templateInsertMode: 'add' | 'replace';
  styleLookScope: 'all' | 'selected';
  styleLookIncludeStage: boolean;
  styleLookKeepShape: boolean;
  commitDoc: (updater: (prev: Scene3DDocument) => Scene3DDocument, coalesce?: boolean) => void;
  updateObjectsByIds: (ids: string[], patch: Partial<SceneObject3D>, coalesce?: boolean) => void;
  updateSelected: (patch: Partial<SceneObject3D>, coalesce?: boolean) => void;
  setSelectedIds: React.Dispatch<React.SetStateAction<string[]>>;
  setToolMode: React.Dispatch<React.SetStateAction<TransformToolMode>>;
  setInspectorOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setInspectorTab: React.Dispatch<React.SetStateAction<'style' | 'edge' | 'move'>>;
  setLeftDrawer: React.Dispatch<React.SetStateAction<'none' | 'templates' | 'layers'>>;
  setCameraView: React.Dispatch<React.SetStateAction<CameraViewId>>;
  setActiveBookmarkId: React.Dispatch<React.SetStateAction<string | null>>;
  setActiveStyleLookId: React.Dispatch<React.SetStateAction<string | null>>;
  setInlineTextEdit: React.Dispatch<React.SetStateAction<InlineTextEditState | null>>;
  setGizmoHud: React.Dispatch<React.SetStateAction<string | null>>;
  openInlineTextEditorFor: (objectId: string, screenPt?: { x: number; y: number }) => void;
  onNotify?: (title: string, description: string, variant?: 'info' | 'warning' | 'error') => void;
}

export function useStudio3DSceneActions(args: UseStudio3DSceneActionsArgs) {
  const {
    docRef,
    selectedIdsRef,
    engineRef,
    gizmoSpaceRef,
    isNarrowStage,
    templateInsertMode,
    styleLookScope,
    styleLookIncludeStage,
    styleLookKeepShape,
    commitDoc,
    updateObjectsByIds,
    updateSelected,
    setSelectedIds,
    setToolMode,
    setInspectorOpen,
    setInspectorTab,
    setLeftDrawer,
    setCameraView,
    setActiveBookmarkId,
    setActiveStyleLookId,
    setInlineTextEdit,
    setGizmoHud,
    openInlineTextEditorFor,
    onNotify,
  } = args;

  const flashHud = useCallback(
    (msg: string) => {
      setGizmoHud(msg);
      window.setTimeout(() => setGizmoHud(null), 1100);
    },
    [setGizmoHud]
  );

  const arrange = useStudio3DArrangeActions({
    docRef,
    selectedIdsRef,
    engineRef,
    gizmoSpaceRef,
    commitDoc,
    updateObjectsByIds,
    updateSelected,
    flashHud,
    onNotify,
  });

  const layers = useStudio3DLayerActions({
    docRef,
    selectedIdsRef,
    engineRef,
    commitDoc,
    setSelectedIds,
    setActiveBookmarkId,
    flashHud,
    onNotify,
  });

  const getSmartInsertOrigin = useCallback(
    (extraGap = 1.65): [number, number, number] => {
      if (docRef.current.objects.length === 0) return [0, 0.95, 0];
      const bounds = engineRef.current?.getSceneWorldBounds();
      if (!bounds) return [0, 0.95, 0];
      const x = Number(Math.min(5.5, bounds.maxX + extraGap).toFixed(2));
      return [x, 0.95, 0];
    },
    [docRef, engineRef]
  );

  const expandGroupIds = useCallback(
    (id: string, bypassGroup = false): string[] => {
      const objs = docRef.current.objects;
      const clicked = objs.find((o) => o.id === id);
      if (!clicked || !clicked.groupId || bypassGroup) return [id];
      const members = objs
        .filter((o) => o.visible && !o.locked && o.groupId === clicked.groupId)
        .map((o) => o.id);
      return members.length > 0 ? members : [id];
    },
    [docRef]
  );

  const handleAddObject = useCallback(
    (obj: SceneObject3D, autoEditText = false, keepExactPosition = false) => {
      let placed = obj;
      if (!keepExactPosition && docRef.current.objects.length > 0) {
        const origin = getSmartInsertOrigin(1.45);
        placed = { ...obj, position: [origin[0], obj.position[1], obj.position[2]] };
      }
      commitDoc((prev) => ({ ...prev, objects: [...prev.objects, placed] }), false);
      setSelectedIds([placed.id]);
      setToolMode('select');
      if (!isNarrowStage) setInspectorOpen(true);
      if (autoEditText && placed.kind === 'text') {
        window.setTimeout(() => openInlineTextEditorFor(placed.id), 32);
      }
    },
    [
      commitDoc,
      docRef,
      getSmartInsertOrigin,
      isNarrowStage,
      openInlineTextEditorFor,
      setInspectorOpen,
      setSelectedIds,
      setToolMode,
    ]
  );

  const handleAddLabelBadge = useCallback(
    (origin?: [number, number, number]) => {
      const pos = origin ?? getSmartInsertOrigin(2.2);
      const combo = createLabelBadgeCombo('BRAND', [pos[0], 1.15, pos[2]]);
      commitDoc((prev) => ({ ...prev, objects: [...prev.objects, ...combo] }), false);
      const textObj = combo[0];
      setSelectedIds(combo.map((o) => o.id));
      setToolMode('select');
      window.setTimeout(() => {
        engineRef.current?.focusObjects(combo.map((o) => o.id));
        openInlineTextEditorFor(textObj.id);
      }, 40);
    },
    [commitDoc, engineRef, getSmartInsertOrigin, openInlineTextEditorFor, setSelectedIds, setToolMode]
  );

  const handleApplyTemplate = useCallback(
    (tpl: Scene3DTemplate, modeOverride?: 'add' | 'replace') => {
      const mode = modeOverride ?? templateInsertMode;
      const built = tpl.build();
      setInlineTextEdit(null);
      layers.resetSoloState();

      if (mode === 'replace' || docRef.current.objects.length === 0) {
        commitDoc(() => built, false);
        const firstText = built.objects.find((o) => o.kind === 'text') ?? built.objects[0];
        setSelectedIds(firstText ? [firstText.id] : []);
        if (tpl.camera) {
          setActiveBookmarkId(null);
          setCameraView(tpl.camera);
          engineRef.current?.setCameraView(tpl.camera);
        }
        if (isNarrowStage) setLeftDrawer('none');
        return;
      }

      const bounds = engineRef.current?.getSceneWorldBounds();
      const offsetX = bounds ? Number((bounds.maxX + 2.65).toFixed(2)) : 2.6;
      const inserted = offsetObjectsForInsert(built.objects, offsetX, 0);
      const insertedIds = inserted.map((o) => o.id);
      commitDoc((prev) => ({ ...prev, objects: [...prev.objects, ...inserted] }), false);
      setSelectedIds(insertedIds);
      setToolMode('translate');
      window.setTimeout(() => engineRef.current?.focusObjects(insertedIds), 35);
      onNotify?.(
        `Added "${tpl.name}"`,
        'Inserted beside your project. Drag the gizmo to move it together, or Ctrl+Z to undo.',
        'info'
      );
      if (isNarrowStage) setLeftDrawer('none');
    },
    [
      commitDoc,
      docRef,
      engineRef,
      isNarrowStage,
      layers,
      onNotify,
      setActiveBookmarkId,
      setCameraView,
      setInlineTextEdit,
      setLeftDrawer,
      setSelectedIds,
      setToolMode,
      templateInsertMode,
    ]
  );

  const handleApplyStyleLook = useCallback(
    (look: StyleLookTemplate) => {
      if (docRef.current.objects.length === 0) {
        onNotify?.('No objects yet', 'Add a logo, text, or shape first to apply a Style Template.', 'info');
        return;
      }
      const effectiveScope =
        styleLookScope === 'selected' && selectedIdsRef.current.length > 0 ? 'selected' : 'all';
      commitDoc(
        (prev) =>
          applyStyleLookToScene(prev, look, {
            scope: effectiveScope,
            selectedIds: selectedIdsRef.current,
            includeStage: styleLookIncludeStage,
            keepShape: styleLookKeepShape,
          }),
        false
      );
      setActiveStyleLookId(look.id);
    },
    [
      commitDoc,
      docRef,
      onNotify,
      selectedIdsRef,
      setActiveStyleLookId,
      styleLookIncludeStage,
      styleLookKeepShape,
      styleLookScope,
    ]
  );

  const handleApplySceneTemplateLook = useCallback(
    (tpl: Scene3DTemplate) => {
      if (docRef.current.objects.length === 0) {
        handleApplyTemplate(tpl, 'replace');
        return;
      }
      const effectiveScope =
        styleLookScope === 'selected' && selectedIdsRef.current.length > 0 ? 'selected' : 'all';
      commitDoc(
        (prev) =>
          applySceneTemplateLookToScene(prev, tpl, {
            scope: effectiveScope,
            selectedIds: selectedIdsRef.current,
            includeStage: styleLookIncludeStage,
            keepShape: styleLookKeepShape,
          }),
        false
      );
      setActiveStyleLookId(`tpl-look-${tpl.id}`);
      onNotify?.(
        `Applied "${tpl.name}" style`,
        'Transformed style, depth, bevel & lighting while keeping your design.',
        'info'
      );
    },
    [
      commitDoc,
      docRef,
      handleApplyTemplate,
      onNotify,
      selectedIdsRef,
      setActiveStyleLookId,
      styleLookIncludeStage,
      styleLookKeepShape,
      styleLookScope,
    ]
  );

  const handleDuplicateSelected = useCallback(() => {
    const targets = docRef.current.objects.filter((o) => selectedIdsRef.current.includes(o.id));
    if (targets.length === 0) return;
    const copies: SceneObject3D[] = targets.map((t) => ({
      ...t,
      id: next3DId(t.kind),
      name: `${t.name} Copy`,
      position: [
        Number((t.position[0] + 0.55).toFixed(2)),
        t.position[1],
        Number((t.position[2] + 0.25).toFixed(2)),
      ],
      rotation: [...t.rotation],
      scale: [...t.scale],
    }));
    commitDoc((prev) => ({ ...prev, objects: [...prev.objects, ...copies] }), false);
    setSelectedIds(copies.map((c) => c.id));
  }, [commitDoc, docRef, selectedIdsRef, setSelectedIds]);

  const handleDeleteSelected = useCallback(() => {
    const ids = selectedIdsRef.current;
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    commitDoc(
      (prev) => ({ ...prev, objects: prev.objects.filter((o) => !idSet.has(o.id)) }),
      false
    );
    setSelectedIds([]);
    setInlineTextEdit(null);
  }, [commitDoc, selectedIdsRef, setInlineTextEdit, setSelectedIds]);

  const handleAddLogoLockup = useCallback(() => {
    const emblem = createEmblemObject('prism', 'Logo Icon');
    emblem.position = [0, 2.02, 0.06];
    emblem.scale = [0.95, 0.95, 1];
    emblem.color = '#2563EB';
    emblem.sideColor = '#60A5FA';
    const wordmark = createTextObject('BRAND', 0.72);
    wordmark.name = 'Brand Name';
    wordmark.color = '#0F172A';
    wordmark.sideColor = '#2563EB';
    const shifted = offsetObjectsForInsert([wordmark, emblem], docRef.current.objects.length);
    commitDoc((prev) => ({ ...prev, objects: [...prev.objects, ...shifted] }), false);
    setSelectedIds(shifted.map((o) => o.id));
    setInspectorOpen(true);
    setInspectorTab('style');
    flashHud('Added Logo Lockup');
  }, [commitDoc, docRef, flashHud, setInspectorOpen, setInspectorTab, setSelectedIds]);

  const handleApplyQuickCreate = useCallback(
    (built: Scene3DDocument, mode: 'insert' | 'replace') => {
      setInlineTextEdit(null);
      if (mode === 'replace' || docRef.current.objects.length === 0) {
        commitDoc(() => built, false);
        const ids = built.objects.map((o) => o.id);
        setSelectedIds(ids.length > 0 ? [ids[0]] : []);
        setActiveBookmarkId(null);
        setCameraView('hero');
        engineRef.current?.setCameraView('hero');
        return;
      }
      const bounds = engineRef.current?.getSceneWorldBounds();
      const offsetX = bounds ? Number((bounds.maxX + 2.4).toFixed(2)) : 0;
      const inserted = offsetObjectsForInsert(built.objects, offsetX, 0);
      const insertedIds = inserted.map((o) => o.id);
      commitDoc((prev) => ({ ...prev, objects: [...prev.objects, ...inserted] }), false);
      setSelectedIds(insertedIds);
      setToolMode('translate');
      window.setTimeout(() => engineRef.current?.focusObjects(insertedIds), 35);
    },
    [
      commitDoc,
      docRef,
      engineRef,
      setActiveBookmarkId,
      setCameraView,
      setInlineTextEdit,
      setSelectedIds,
      setToolMode,
    ]
  );

  const handleToggleLight = useCallback(
    (targetIds?: string[]) => {
      const ids = targetIds ?? selectedIdsRef.current;
      if (ids.length === 0) return;
      const targets = docRef.current.objects.filter((o) => ids.includes(o.id));
      const nextOn = !targets.some((o) => Boolean(o.lightOn));
      updateObjectsByIds(
        ids,
        nextOn
          ? { lightOn: true, lightIntensity: targets[0]?.lightIntensity ?? 3.4, lightRadius: 12 }
          : { lightOn: false },
        false
      );
    },
    [docRef, selectedIdsRef, updateObjectsByIds]
  );

  const handleTurnBlobIntoIcon = useCallback(
    (emblemId: string, mode: 'convert' | 'mount') => {
      const target = docRef.current.objects.find((o) => o.id === selectedIdsRef.current[0]);
      const em = STUDIO3D_EMBLEMS.find((e) => e.id === emblemId);
      if (!target || !em) return;

      if (mode === 'convert') {
        updateObjectsByIds(
          [target.id],
          {
            kind: 'emblem',
            emblemId: em.id,
            shape: undefined,
            customSvg: undefined,
            name: em.label,
            depth: target.depth ?? 0.32,
            bevelThickness: target.bevelThickness ?? 0.045,
            bevelSize: target.bevelSize ?? 0.028,
            bevelSegments: target.bevelSegments ?? 4,
            ...(em.defaultLight
              ? { lightOn: true, lightIntensity: target.lightIntensity ?? 3.4, lightRadius: 12 }
              : {}),
          },
          false
        );
        return;
      }

      const isLightIcon = Boolean(em.defaultLight);
      const mounted = createObject3D({
        kind: 'emblem',
        emblemId: em.id,
        name: em.label,
        color: isLightIcon ? em.defaultColor ?? '#FBBF24' : '#F8FAFC',
        sideColor: target.color,
        finish: isLightIcon ? 'gloss' : 'ceramic',
        lightOn: isLightIcon ? true : undefined,
        lightIntensity: isLightIcon ? 3.2 : undefined,
        lightRadius: isLightIcon ? 12 : undefined,
        position: [
          target.position[0],
          target.position[1],
          Number((target.position[2] + Math.max(0.55, target.scale[2] * 0.74)).toFixed(2)),
        ],
        rotation: [...target.rotation],
        scale: [
          Number((target.scale[0] * 0.62).toFixed(2)),
          Number((target.scale[1] * 0.62).toFixed(2)),
          1,
        ],
        depth: 0.22,
      });
      commitDoc((prev) => ({ ...prev, objects: [...prev.objects, mounted] }), false);
      setSelectedIds([mounted.id]);
    },
    [commitDoc, docRef, selectedIdsRef, setSelectedIds, updateObjectsByIds]
  );

  const handleWrapIconInBlob = useCallback(() => {
    const target = docRef.current.objects.find((o) => o.id === selectedIdsRef.current[0]);
    if (!target) return;
    const blobBg = createObject3D({
      kind: 'shape',
      shape: 'blob',
      name: 'Blob Badge',
      color: target.color === '#F8FAFC' ? '#7C3AED' : '#1E293B',
      finish: 'pearl',
      blobMorph: 0.26,
      blobSeed: Math.floor(Math.random() * 80) + 5,
      position: [
        target.position[0],
        target.position[1],
        Number((target.position[2] - 0.56).toFixed(2)),
      ],
      rotation: [...target.rotation],
      scale: [
        Number((target.scale[0] * 1.25).toFixed(2)),
        Number((target.scale[1] * 1.22).toFixed(2)),
        0.58,
      ],
    });
    commitDoc((prev) => ({ ...prev, objects: [...prev.objects, blobBg] }), false);
    setSelectedIds([blobBg.id, target.id]);
  }, [commitDoc, docRef, selectedIdsRef, setSelectedIds]);

  const handleBakeCloner = useCallback(() => {
    const targetId = selectedIdsRef.current[0];
    const target = docRef.current.objects.find((o) => o.id === targetId);
    if (!target || !target.cloner || target.cloner.mode === 'none') return;

    const transforms = computeClonerTransforms(target.cloner);
    if (transforms.length <= 1) return;

    const parentPos = new Vector3(target.position[0], target.position[1], target.position[2]);
    const parentEuler = new Euler(
      MathUtils.degToRad(target.rotation[0]),
      MathUtils.degToRad(target.rotation[1]),
      MathUtils.degToRad(target.rotation[2]),
      'XYZ'
    );
    const parentQuat = new Quaternion().setFromEuler(parentEuler);
    const parentScale = new Vector3(target.scale[0], target.scale[1], target.scale[2]);

    const baked: SceneObject3D[] = transforms.map((tf, idx) => {
      const localOffset = new Vector3(tf.position[0], tf.position[1], tf.position[2])
        .multiply(parentScale)
        .applyQuaternion(parentQuat)
        .add(parentPos);
      const localEuler = new Euler(
        MathUtils.degToRad(tf.rotationDeg[0]),
        MathUtils.degToRad(tf.rotationDeg[1]),
        MathUtils.degToRad(tf.rotationDeg[2]),
        'XYZ'
      );
      const localQuat = new Quaternion().setFromEuler(localEuler);
      const finalQuat = parentQuat.clone().multiply(localQuat);
      const finalEuler = new Euler().setFromQuaternion(finalQuat, 'XYZ');
      const s = tf.scale;
      return {
        ...target,
        id: idx === 0 ? target.id : next3DId(target.kind),
        name: `${target.name} ${idx + 1}`,
        cloner: undefined,
        position: [
          Number(localOffset.x.toFixed(2)),
          Number(localOffset.y.toFixed(2)),
          Number(localOffset.z.toFixed(2)),
        ],
        rotation: [
          Math.round(MathUtils.radToDeg(finalEuler.x)),
          Math.round(MathUtils.radToDeg(finalEuler.y)),
          Math.round(MathUtils.radToDeg(finalEuler.z)),
        ],
        scale: [
          Number((parentScale.x * s).toFixed(2)),
          Number((parentScale.y * s).toFixed(2)),
          Number((parentScale.z * s).toFixed(2)),
        ],
      };
    });

    commitDoc(
      (prev) => ({
        ...prev,
        objects: prev.objects.flatMap((o) => (o.id === target.id ? baked : [o])),
      }),
      false
    );
    setSelectedIds(baked.map((b) => b.id));
    flashHud(`Baked ${baked.length} objects`);
  }, [commitDoc, docRef, flashHud, selectedIdsRef, setSelectedIds]);

  const handleAddKeyframe = useCallback(
    (timeSec: number, easing: KeyframeEasing = 'easeInOut') => {
      const ids = selectedIdsRef.current;
      if (ids.length === 0) {
        onNotify?.('No object selected', 'Select a 3D object or light to record a keyframe.', 'info');
        return;
      }
      const snappedTime = Number((Math.round(Math.max(0, timeSec) * 20) / 20).toFixed(2));
      const idSet = new Set(ids);
      commitDoc(
        (prev) => ({
          ...prev,
          objects: prev.objects.map((o) => {
            if (!idSet.has(o.id)) return o;
            const prevKfs = (o.keyframes ?? []).filter((kf) => Math.abs(kf.time - snappedTime) > 0.04);
            const nextKf = {
              time: snappedTime,
              position: [...o.position] as [number, number, number],
              rotation: [...o.rotation] as [number, number, number],
              scale: [...o.scale] as [number, number, number],
              easing,
            };
            const merged = [...prevKfs, nextKf].sort((a, b) => a.time - b.time);
            return { ...o, keyframes: merged };
          }),
        }),
        false
      );
      flashHud(`Keyframe @ ${snappedTime.toFixed(2)}s`);
    },
    [commitDoc, flashHud, onNotify, selectedIdsRef]
  );

  const handleDeleteKeyframe = useCallback(
    (objectId: string, timeSec: number) => {
      commitDoc(
        (prev) => ({
          ...prev,
          objects: prev.objects.map((o) => {
            if (o.id !== objectId || !o.keyframes) return o;
            const filtered = o.keyframes.filter((kf) => Math.abs(kf.time - timeSec) > 0.04);
            return { ...o, keyframes: filtered.length > 0 ? filtered : undefined };
          }),
        }),
        false
      );
    },
    [commitDoc]
  );

  const handleClearObjectKeyframes = useCallback(
    (objectId: string) => {
      commitDoc(
        (prev) => ({
          ...prev,
          objects: prev.objects.map((o) => (o.id === objectId ? { ...o, keyframes: undefined } : o)),
        }),
        false
      );
    },
    [commitDoc]
  );

  return {
    ...arrange,
    ...layers,
    expandGroupIds,
    handleAddObject,
    handleAddLabelBadge,
    handleApplyTemplate,
    handleApplyStyleLook,
    handleApplySceneTemplateLook,
    handleDuplicateSelected,
    handleDeleteSelected,
    handleAddLogoLockup,
    handleApplyQuickCreate,
    handleToggleLight,
    handleTurnBlobIntoIcon,
    handleWrapIconInBlob,
    handleBakeCloner,
    handleAddKeyframe,
    handleDeleteKeyframe,
    handleClearObjectKeyframes,
  };
}
