import { useCallback, useRef, useState } from 'react';
import type { Lumina3DCanvasEngine } from '../engine/canvas3dEngine';
import type { SavedCameraBookmark, Scene3DDocument } from '../sceneTypes';

export interface UseStudio3DLayerActionsArgs {
  docRef: React.MutableRefObject<Scene3DDocument>;
  selectedIdsRef: React.MutableRefObject<string[]>;
  engineRef: React.MutableRefObject<Lumina3DCanvasEngine | null>;
  commitDoc: (updater: (prev: Scene3DDocument) => Scene3DDocument, coalesce?: boolean) => void;
  setSelectedIds: React.Dispatch<React.SetStateAction<string[]>>;
  setActiveBookmarkId: React.Dispatch<React.SetStateAction<string | null>>;
  flashHud: (msg: string) => void;
  onNotify?: (title: string, description: string, variant?: 'info' | 'warning' | 'error') => void;
}

export function useStudio3DLayerActions({
  docRef,
  selectedIdsRef,
  engineRef,
  commitDoc,
  setSelectedIds,
  setActiveBookmarkId,
  flashHud,
  onNotify,
}: UseStudio3DLayerActionsArgs) {
  const [soloId, setSoloId] = useState<string | null>(null);
  const soloPrevVisRef = useRef<Map<string, boolean> | null>(null);

  const resetSoloState = useCallback(() => {
    setSoloId(null);
    soloPrevVisRef.current = null;
  }, []);

  const handleGroupSelection = useCallback(() => {
    const ids = selectedIdsRef.current;
    if (ids.length < 2) return;
    const idSet = new Set(ids);
    const gid = `grp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
    commitDoc(
      (prev) => ({
        ...prev,
        objects: prev.objects.map((o) => (idSet.has(o.id) ? { ...o, groupId: gid } : o)),
      }),
      false
    );
    onNotify?.('Grouped', `${ids.length} objects linked. Alt+Click to pick a single part.`, 'info');
  }, [commitDoc, onNotify, selectedIdsRef]);

  const handleUngroupSelection = useCallback(() => {
    const ids = selectedIdsRef.current;
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    const targetGroups = new Set<string>();
    for (const o of docRef.current.objects) {
      if (idSet.has(o.id) && o.groupId) targetGroups.add(o.groupId);
    }
    if (targetGroups.size === 0) return;
    commitDoc(
      (prev) => ({
        ...prev,
        objects: prev.objects.map((o) =>
          o.groupId && targetGroups.has(o.groupId) ? { ...o, groupId: undefined } : o
        ),
      }),
      false
    );
    onNotify?.('Ungrouped', 'Objects can now be selected individually.', 'info');
  }, [commitDoc, docRef, onNotify, selectedIdsRef]);

  const handleReorderLayer = useCallback(
    (sourceId: string, targetId: string, place: 'before' | 'after') => {
      if (sourceId === targetId) return;
      commitDoc((prev) => {
        const srcIdx = prev.objects.findIndex((o) => o.id === sourceId);
        const tgtIdx = prev.objects.findIndex((o) => o.id === targetId);
        if (srcIdx === -1 || tgtIdx === -1) return prev;
        const next = [...prev.objects];
        const [moved] = next.splice(srcIdx, 1);
        const newTgtIdx = next.findIndex((o) => o.id === targetId);
        if (newTgtIdx === -1) return prev;
        next.splice(place === 'before' ? newTgtIdx : newTgtIdx + 1, 0, moved);
        return { ...prev, objects: next };
      }, false);
    },
    [commitDoc]
  );

  const handleDragGroupLayers = useCallback(
    (sourceId: string, targetId: string) => {
      if (sourceId === targetId) return;
      const target = docRef.current.objects.find((o) => o.id === targetId);
      const source = docRef.current.objects.find((o) => o.id === sourceId);
      if (!target || !source) return;
      const gid =
        target.groupId ||
        source.groupId ||
        `grp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
      const mergeOldGid = source.groupId && source.groupId !== gid ? source.groupId : null;
      commitDoc(
        (prev) => ({
          ...prev,
          objects: prev.objects.map((o) =>
            o.id === sourceId || o.id === targetId || (mergeOldGid && o.groupId === mergeOldGid)
              ? { ...o, groupId: gid }
              : o
          ),
        }),
        false
      );
      const groupMembers = docRef.current.objects
        .filter((o) => o.id === sourceId || o.id === targetId || o.groupId === gid)
        .map((o) => o.id);
      setSelectedIds(groupMembers);
      flashHud('Grouped layers');
    },
    [commitDoc, docRef, flashHud, setSelectedIds]
  );

  const handleToggleSolo = useCallback(
    (id: string) => {
      if (soloId === id) {
        const saved = soloPrevVisRef.current;
        soloPrevVisRef.current = null;
        setSoloId(null);
        commitDoc(
          (prev) => ({
            ...prev,
            objects: prev.objects.map((o) => ({
              ...o,
              visible: saved ? saved.get(o.id) ?? true : true,
            })),
          }),
          false
        );
        return;
      }

      if (!soloPrevVisRef.current) {
        const snap = new Map<string, boolean>();
        for (const o of docRef.current.objects) snap.set(o.id, o.visible);
        soloPrevVisRef.current = snap;
      }
      setSoloId(id);
      commitDoc(
        (prev) => ({
          ...prev,
          objects: prev.objects.map((o) => ({ ...o, visible: o.id === id })),
        }),
        false
      );
      setSelectedIds([id]);
    },
    [commitDoc, docRef, setSelectedIds, soloId]
  );

  const handleSaveCameraBookmark = useCallback(() => {
    const cam = engineRef.current?.getCameraState();
    if (!cam) return;
    const existing = docRef.current.cameraBookmarks ?? [];
    if (existing.length >= 6) {
      onNotify?.('Bookmark Limit', 'Up to 6 saved camera angles per project.', 'warning');
      return;
    }
    const usedNums = new Set(
      existing
        .map((b) => {
          const m = /^View\s+(\d+)$/i.exec(b.name);
          return m ? Number(m[1]) : 0;
        })
        .filter((n) => n > 0)
    );
    let nextNum = 1;
    while (usedNums.has(nextNum)) nextNum++;
    const bm: SavedCameraBookmark = {
      id: `cam-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      name: `View ${nextNum}`,
      position: cam.position,
      target: cam.target,
    };
    commitDoc(
      (prev) => ({ ...prev, cameraBookmarks: [...(prev.cameraBookmarks ?? []), bm].slice(0, 6) }),
      false
    );
    setActiveBookmarkId(bm.id);
    flashHud(`Saved ${bm.name}`);
  }, [commitDoc, docRef, engineRef, flashHud, onNotify, setActiveBookmarkId]);

  const handleSelectCameraBookmark = useCallback(
    (bm: SavedCameraBookmark) => {
      setActiveBookmarkId(bm.id);
      engineRef.current?.setCustomCameraView(bm.position, bm.target);
    },
    [engineRef, setActiveBookmarkId]
  );

  const handleDeleteCameraBookmark = useCallback(
    (id: string) => {
      commitDoc(
        (prev) => ({
          ...prev,
          cameraBookmarks: (prev.cameraBookmarks ?? []).filter((b) => b.id !== id),
        }),
        false
      );
      setActiveBookmarkId((cur) => (cur === id ? null : cur));
    },
    [commitDoc, setActiveBookmarkId]
  );

  return {
    soloId,
    setSoloId,
    resetSoloState,
    handleGroupSelection,
    handleUngroupSelection,
    handleReorderLayer,
    handleDragGroupLayers,
    handleToggleSolo,
    handleSaveCameraBookmark,
    handleSelectCameraBookmark,
    handleDeleteCameraBookmark,
  };
}
