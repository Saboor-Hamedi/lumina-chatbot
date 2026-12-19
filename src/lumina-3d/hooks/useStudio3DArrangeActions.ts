import { useCallback, useRef, useState } from 'react';
import { FINISH_PRESETS } from '../emblems3d';
import type { Lumina3DCanvasEngine, ObjectTransformSnapshot } from '../engine/canvas3dEngine';
import type { Scene3DDocument, SceneObject3D } from '../sceneTypes';
import {
  type CopiedMaterialStyle,
  SMART_COLOR_HARMONIES,
} from '../utils/workspaceHelpers';

export interface UseStudio3DArrangeArgs {
  docRef: React.MutableRefObject<Scene3DDocument>;
  selectedIdsRef: React.MutableRefObject<string[]>;
  engineRef: React.MutableRefObject<Lumina3DCanvasEngine | null>;
  gizmoSpaceRef: React.MutableRefObject<'world' | 'local'>;
  commitDoc: (updater: (prev: Scene3DDocument) => Scene3DDocument, coalesce?: boolean) => void;
  updateObjectsByIds: (ids: string[], patch: Partial<SceneObject3D>, coalesce?: boolean) => void;
  updateSelected: (patch: Partial<SceneObject3D>, coalesce?: boolean) => void;
  flashHud: (msg: string) => void;
  onNotify?: (title: string, description: string, variant?: 'info' | 'warning' | 'error') => void;
}

export function useStudio3DArrangeActions({
  docRef,
  selectedIdsRef,
  engineRef,
  gizmoSpaceRef,
  commitDoc,
  updateObjectsByIds,
  updateSelected,
  flashHud,
  onNotify,
}: UseStudio3DArrangeArgs) {
  const [copiedStyle, setCopiedStyle] = useState<CopiedMaterialStyle | null>(null);
  const harmonyIndexRef = useRef<number>(0);

  const applyTransformSnapshots = useCallback(
    (updates: ObjectTransformSnapshot[], coalesce = false) => {
      if (updates.length === 0) return;
      const byId = new Map(updates.map((u) => [u.id, u]));
      commitDoc(
        (prev) => ({
          ...prev,
          objects: prev.objects.map((o) => {
            const u = byId.get(o.id);
            return u ? { ...o, position: u.position, rotation: u.rotation, scale: u.scale } : o;
          }),
        }),
        coalesce
      );
    },
    [commitDoc]
  );

  const handleDistributeX = useCallback(() => {
    const targets = docRef.current.objects.filter((o) => selectedIdsRef.current.includes(o.id));
    if (targets.length < 3) return;
    const sorted = [...targets].sort((a, b) => a.position[0] - b.position[0]);
    const minX = sorted[0].position[0];
    const span = sorted[sorted.length - 1].position[0] - minX;
    if (span < 0.05) return;
    const posMap = new Map<string, number>();
    sorted.forEach((o, i) => {
      posMap.set(o.id, Number((minX + (span * i) / (sorted.length - 1)).toFixed(2)));
    });
    commitDoc(
      (prev) => ({
        ...prev,
        objects: prev.objects.map((o) =>
          posMap.has(o.id)
            ? { ...o, position: [posMap.get(o.id)!, o.position[1], o.position[2]] }
            : o
        ),
      }),
      false
    );
  }, [commitDoc, docRef, selectedIdsRef]);

  const handleSitOnFloor = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      commitDoc(
        (prev) => ({
          ...prev,
          objects: prev.objects.map((o) => {
            if (!ids.includes(o.id)) return o;
            const newY = engineRef.current?.computeSitOnFloorY(o.id);
            if (newY === null || newY === undefined) return o;
            return { ...o, position: [o.position[0], newY, o.position[2]] };
          }),
        }),
        false
      );
    },
    [commitDoc, engineRef]
  );

  const handleCopyStyle = useCallback(() => {
    const obj = docRef.current.objects.find((o) => o.id === selectedIdsRef.current[0]);
    if (!obj) return;
    setCopiedStyle({
      color: obj.color,
      gradientColor: obj.gradientColor,
      gradientAngle: obj.gradientAngle,
      sideColor: obj.sideColor,
      sideFinish: obj.sideFinish,
      bevelProfile: obj.bevelProfile,
      finish: obj.finish,
      metalness: obj.metalness,
      roughness: obj.roughness,
      clearcoat: obj.clearcoat,
      iridescence: obj.iridescence,
      emissiveIntensity: obj.emissiveIntensity,
      brushed: obj.brushed,
    });
    onNotify?.('Style copied', `Copied ${obj.finish} material.`, 'info');
  }, [docRef, onNotify, selectedIdsRef]);

  const handlePasteStyle = useCallback(() => {
    if (!copiedStyle || selectedIdsRef.current.length === 0) return;
    updateSelected(copiedStyle, false);
  }, [copiedStyle, selectedIdsRef, updateSelected]);

  const handleAlignSelection = useCallback(
    (axis: 'x' | 'y' | 'z') => {
      const targets = docRef.current.objects.filter((o) => selectedIdsRef.current.includes(o.id));
      if (targets.length === 0) return;
      const idx = axis === 'x' ? 0 : axis === 'y' ? 1 : 2;
      const targetVal =
        targets.length === 1
          ? axis === 'y'
            ? 1.0
            : 0
          : Number(
              (targets.reduce((acc, o) => acc + o.position[idx], 0) / targets.length).toFixed(2)
            );
      commitDoc(
        (prev) => ({
          ...prev,
          objects: prev.objects.map((o) => {
            if (!selectedIdsRef.current.includes(o.id)) return o;
            const pos: [number, number, number] = [...o.position];
            pos[idx] = targetVal;
            return { ...o, position: pos };
          }),
        }),
        false
      );
    },
    [commitDoc, docRef, selectedIdsRef]
  );

  const handleMirrorX = useCallback(() => {
    const targets = docRef.current.objects.filter((o) => selectedIdsRef.current.includes(o.id));
    if (targets.length === 0) return;
    if (targets.length === 1) {
      const t = targets[0];
      updateObjectsByIds(
        [t.id],
        {
          rotation: [t.rotation[0], Number((-t.rotation[1]).toFixed(1)), t.rotation[2]],
          position: [Number((-t.position[0]).toFixed(2)), t.position[1], t.position[2]],
        },
        false
      );
      return;
    }
    const centerX = targets.reduce((acc, o) => acc + o.position[0], 0) / targets.length;
    commitDoc(
      (prev) => ({
        ...prev,
        objects: prev.objects.map((o) =>
          selectedIdsRef.current.includes(o.id)
            ? {
                ...o,
                position: [
                  Number((centerX * 2 - o.position[0]).toFixed(2)),
                  o.position[1],
                  o.position[2],
                ],
              }
            : o
        ),
      }),
      false
    );
  }, [commitDoc, docRef, selectedIdsRef, updateObjectsByIds]);

  const handleSpreadZ = useCallback(
    (factor: number) => {
      const targets = docRef.current.objects.filter((o) => selectedIdsRef.current.includes(o.id));
      if (targets.length < 2) return;
      const centerZ = targets.reduce((acc, o) => acc + o.position[2], 0) / targets.length;
      const sorted = [...targets].sort((a, b) => a.position[2] - b.position[2]);
      const allSameZ = sorted[sorted.length - 1].position[2] - sorted[0].position[2] < 0.04;
      const nextZMap = new Map<string, number>();
      if (allSameZ) {
        const step = factor > 1 ? 0.22 : 0.1;
        sorted.forEach((o, i) => {
          nextZMap.set(o.id, Number((centerZ + (i - (sorted.length - 1) / 2) * step).toFixed(2)));
        });
      } else {
        sorted.forEach((o) => {
          nextZMap.set(o.id, Number((centerZ + (o.position[2] - centerZ) * factor).toFixed(2)));
        });
      }
      commitDoc(
        (prev) => ({
          ...prev,
          objects: prev.objects.map((o) =>
            nextZMap.has(o.id)
              ? { ...o, position: [o.position[0], o.position[1], nextZMap.get(o.id)!] }
              : o
          ),
        }),
        false
      );
    },
    [commitDoc, docRef, selectedIdsRef]
  );

  const handleAutoLayout = useCallback(
    (mode: 'center' | 'stack' | 'row' | 'grid') => {
      const sel = selectedIdsRef.current;
      const allVisible = docRef.current.objects.filter((o) => o.visible && !o.locked);
      const targets = sel.length > 1 ? allVisible.filter((o) => sel.includes(o.id)) : allVisible;
      if (targets.length === 0) return;

      const targetIds = new Set(targets.map((o) => o.id));
      const nextPos = new Map<string, [number, number, number]>();
      const nextRot = new Map<string, [number, number, number]>();

      if (mode === 'center') {
        const avgX = targets.reduce((acc, o) => acc + o.position[0], 0) / targets.length;
        const avgZ = targets.reduce((acc, o) => acc + o.position[2], 0) / targets.length;
        const minY = Math.min(...targets.map((o) => o.position[1]));
        const shiftY = minY < 0.55 ? 0.68 - minY : 0;
        targets.forEach((o) => {
          nextPos.set(o.id, [
            Number((o.position[0] - avgX).toFixed(2)),
            Number((o.position[1] + shiftY).toFixed(2)),
            Number((o.position[2] - avgZ).toFixed(2)),
          ]);
        });
      } else if (mode === 'stack') {
        const icons = targets.filter((o) => o.kind !== 'text');
        const texts = targets.filter((o) => o.kind === 'text');
        [...texts, ...icons].forEach((o, i) => {
          nextPos.set(o.id, [0, Number((0.72 + i * 1.28).toFixed(2)), Number((i * 0.04).toFixed(2))]);
          nextRot.set(o.id, [0, 0, 0]);
        });
      } else if (mode === 'row') {
        const icons = targets.filter((o) => o.kind !== 'text');
        const texts = targets.filter((o) => o.kind === 'text');
        const ordered = [...icons, ...texts];
        const spacing = ordered.length === 2 ? 2.35 : 2.1;
        const startX = -((ordered.length - 1) * spacing) / 2;
        ordered.forEach((o, i) => {
          nextPos.set(o.id, [Number((startX + i * spacing).toFixed(2)), 0.95, 0]);
          nextRot.set(o.id, [0, 0, 0]);
        });
      } else {
        const cols = Math.max(2, Math.ceil(Math.sqrt(targets.length)));
        const rows = Math.ceil(targets.length / cols);
        targets.forEach((o, i) => {
          const col = i % cols;
          const row = Math.floor(i / cols);
          nextPos.set(o.id, [
            Number(((col - (cols - 1) / 2) * 2.25).toFixed(2)),
            Number((0.8 + (rows - 1 - row) * 1.65).toFixed(2)),
            0,
          ]);
          nextRot.set(o.id, [0, 0, 0]);
        });
      }

      commitDoc(
        (prev) => ({
          ...prev,
          objects: prev.objects.map((o) =>
            targetIds.has(o.id)
              ? {
                  ...o,
                  position: nextPos.get(o.id) ?? o.position,
                  rotation: nextRot.get(o.id) ?? o.rotation,
                }
              : o
          ),
        }),
        false
      );
      window.requestAnimationFrame(() => engineRef.current?.focusObject(null));
      const labels = {
        center: 'Centered on stage',
        stack: 'Stacked logo lockup',
        row: 'Side-by-side lockup',
        grid: 'Arranged in tidy grid',
      };
      flashHud(labels[mode]);
    },
    [commitDoc, docRef, engineRef, flashHud, selectedIdsRef]
  );

  const handleCycleColorHarmony = useCallback(() => {
    if (selectedIdsRef.current.length === 0) return;
    const h = SMART_COLOR_HARMONIES[harmonyIndexRef.current % SMART_COLOR_HARMONIES.length];
    harmonyIndexRef.current += 1;
    const fp = FINISH_PRESETS[h.finish];
    updateSelected(
      {
        color: h.color,
        gradientColor: h.gradientColor,
        gradientAngle: h.gradientAngle,
        sideColor: h.sideColor,
        finish: h.finish,
        metalness: fp.metalness,
        roughness: fp.roughness,
        clearcoat: fp.clearcoat,
        iridescence: fp.iridescence,
        emissiveIntensity: fp.emissiveIntensity,
      },
      false
    );
    flashHud(`Palette · ${h.name}`);
  }, [flashHud, selectedIdsRef, updateSelected]);

  const handleDepthStack = useCallback(
    (direction: 'front' | 'back') => {
      const updates =
        engineRef.current?.computeDepthStackZ(selectedIdsRef.current, direction) ?? [];
      applyTransformSnapshots(updates, false);
    },
    [applyTransformSnapshots, engineRef, selectedIdsRef]
  );

  const handleNudgeDepth = useCallback(
    (delta: number, coalesce = true) => {
      const updates =
        engineRef.current?.computeNudgeDepth(
          selectedIdsRef.current,
          delta,
          gizmoSpaceRef.current === 'local'
        ) ?? [];
      applyTransformSnapshots(updates, coalesce);
    },
    [applyTransformSnapshots, engineRef, gizmoSpaceRef, selectedIdsRef]
  );

  const handleCameraNudge = useCallback(
    (dir: 'left' | 'right' | 'up' | 'down' | 'front' | 'back', step?: number, coalesce = false) => {
      const s = step ?? (docRef.current.env.snapToGrid ? 0.25 : 0.2);
      const updates = engineRef.current?.computeCameraNudge(selectedIdsRef.current, dir, s) ?? [];
      applyTransformSnapshots(updates, coalesce);
    },
    [applyTransformSnapshots, docRef, engineRef, selectedIdsRef]
  );

  const handleScaleDelta = useCallback(
    (factor: number) => {
      const ids = selectedIdsRef.current;
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      commitDoc(
        (prev) => ({
          ...prev,
          objects: prev.objects.map((o) =>
            idSet.has(o.id)
              ? {
                  ...o,
                  scale: [
                    Number(Math.max(0.15, Math.min(6, o.scale[0] * factor)).toFixed(2)),
                    Number(Math.max(0.15, Math.min(6, o.scale[1] * factor)).toFixed(2)),
                    Number(Math.max(0.15, Math.min(6, o.scale[2] * factor)).toFixed(2)),
                  ],
                }
              : o
          ),
        }),
        false
      );
    },
    [commitDoc, selectedIdsRef]
  );

  const handleRotateDelta = useCallback(
    (deltaDeg: [number, number, number]) => {
      const updates =
        engineRef.current?.computeRotateSelection(selectedIdsRef.current, deltaDeg) ?? [];
      applyTransformSnapshots(updates, false);
    },
    [applyTransformSnapshots, engineRef, selectedIdsRef]
  );

  return {
    copiedStyle,
    handleDistributeX,
    handleSitOnFloor,
    handleCopyStyle,
    handlePasteStyle,
    handleAlignSelection,
    handleMirrorX,
    handleSpreadZ,
    handleAutoLayout,
    handleCycleColorHarmony,
    handleDepthStack,
    handleNudgeDepth,
    handleCameraNudge,
    handleScaleDelta,
    handleRotateDelta,
  };
}
