import { useCallback, useEffect, useRef, useState } from 'react';
import { createObject3D, createTextObject } from '../data/sceneTemplates';
import { Lumina3DCanvasEngine } from '../engine/canvas3dEngine';
import type { MarqueeRect, SceneStats } from '../engine/engineTypes';
import type { Scene3DDocument, SceneObject3D, TransformToolMode } from '../sceneTypes';
import type { ContextMenuState, InlineTextEditState } from '../utils/workspaceHelpers';

export interface UseStudio3DViewportArgs {
  isActive: boolean;
  doc: Scene3DDocument;
  docRef: React.MutableRefObject<Scene3DDocument>;
  selectedIds: string[];
  selectedIdsRef: React.MutableRefObject<string[]>;
  toolMode: TransformToolMode;
  boxSelectMode: boolean;
  gizmoSpace: 'world' | 'local';
  gizmoSpaceRef: React.MutableRefObject<'world' | 'local'>;
  engineRef: React.MutableRefObject<Lumina3DCanvasEngine | null>;
  mountRef: React.RefObject<HTMLDivElement | null>;
  stageRef: React.RefObject<HTMLDivElement | null>;
  popoverRef: React.RefObject<HTMLDivElement | null>;
  contextMenuRef: React.RefObject<HTMLDivElement | null>;
  menuBtnRef: React.RefObject<HTMLButtonElement | null>;
  exportBtnRef: React.RefObject<HTMLButtonElement | null>;
  shapesBtnRef: React.RefObject<HTMLButtonElement | null>;
  emblemsBtnRef: React.RefObject<HTMLButtonElement | null>;
  openMenu: null | 'canvas' | 'export' | 'shapes' | 'emblems';
  contextMenu: ContextMenuState | null;
  setOpenMenu: React.Dispatch<
    React.SetStateAction<null | 'canvas' | 'export' | 'shapes' | 'emblems'>
  >;
  setContextMenu: React.Dispatch<React.SetStateAction<ContextMenuState | null>>;
  setSelectedIds: React.Dispatch<React.SetStateAction<string[]>>;
  setGizmoHud: React.Dispatch<React.SetStateAction<string | null>>;
  setMarqueeRect: React.Dispatch<React.SetStateAction<MarqueeRect | null>>;
  setTimelineTime?: React.Dispatch<React.SetStateAction<number>>;
  setSceneStats?: React.Dispatch<React.SetStateAction<SceneStats | null>>;
  commitDoc: (updater: (prev: Scene3DDocument) => Scene3DDocument, coalesce?: boolean) => void;
  updateObjectsByIds: (ids: string[], patch: Partial<SceneObject3D>, coalesce?: boolean) => void;
  expandGroupIds: (id: string, bypassGroup?: boolean) => string[];
  handleAddObject: (obj: SceneObject3D, autoEditText?: boolean, keepExactPosition?: boolean) => void;
  handleNudgeDepth: (delta: number, coalesce?: boolean) => void;
  importPhotoBlob: (
    file: Blob,
    fileName?: string,
    replaceTargetId?: string | null,
    offsetX?: number,
    focusAfter?: boolean
  ) => Promise<void>;
  importModelFile: (file: File, replaceTargetId?: string | null) => Promise<void>;
  loadProjectFromText: (rawText: string, fileName: string) => void;
}

export function useStudio3DViewport(args: UseStudio3DViewportArgs) {
  const {
    isActive,
    doc,
    docRef,
    selectedIds,
    selectedIdsRef,
    toolMode,
    boxSelectMode,
    gizmoSpace,
    gizmoSpaceRef,
    engineRef,
    mountRef,
    stageRef,
    popoverRef,
    contextMenuRef,
    menuBtnRef,
    exportBtnRef,
    shapesBtnRef,
    emblemsBtnRef,
    openMenu,
    contextMenu,
    setOpenMenu,
    setContextMenu,
    setSelectedIds,
    setGizmoHud,
    setMarqueeRect,
    setTimelineTime,
    setSceneStats,
    commitDoc,
    updateObjectsByIds,
    expandGroupIds,
    handleAddObject,
    handleNudgeDepth,
    importPhotoBlob,
    importModelFile,
    loadProjectFromText,
  } = args;

  const [isDark, setIsDark] = useState<boolean>(
    () => typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
  );
  const [stageSize, setStageSize] = useState<{ width: number; height: number }>({
    width: 960,
    height: 600,
  });
  const [selectionAnchor, setSelectionAnchor] = useState<{
    x: number;
    y: number;
    visible: boolean;
  } | null>(null);
  const [camOrient, setCamOrient] = useState<{ yaw: number; pitch: number }>({ yaw: 20, pitch: 18 });
  const [menuPos, setMenuPos] = useState<{ top: number; left: number } | null>(null);
  const [inlineTextEdit, setInlineTextEdit] = useState<InlineTextEditState | null>(null);
  const [inlineDraft, setInlineDraft] = useState<string>('');
  const [inlineMultiline, setInlineMultiline] = useState<boolean>(false);
  const [dragOverCanvas, setDragOverCanvas] = useState<boolean>(false);
  const [contextLost, setContextLost] = useState<boolean>(false);
  const [viewportSeed, setViewportSeed] = useState<number>(0);

  const inlineInputRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const inlineTextSyncTimerRef = useRef<number | null>(null);
  const inlineDraftRef = useRef<string>('');
  const inlineTextEditRef = useRef<InlineTextEditState | null>(inlineTextEdit);
  inlineTextEditRef.current = inlineTextEdit;
  const openMenuRef = useRef(openMenu);
  openMenuRef.current = openMenu;
  const dragDepthRef = useRef<number>(0);

  const expandGroupRef = useRef(expandGroupIds);
  expandGroupRef.current = expandGroupIds;
  const addObjectRef = useRef(handleAddObject);
  addObjectRef.current = handleAddObject;
  const nudgeDepthRef = useRef(handleNudgeDepth);
  nudgeDepthRef.current = handleNudgeDepth;

  const flushInlineTextDraft = useCallback(
    (objectId: string, val: string, coalesce = true) => {
      const firstLine = val.split('\n')[0]?.trim() || '3D';
      updateObjectsByIds(
        [objectId],
        { text: val, name: `Text "${firstLine.slice(0, 18)}"` },
        coalesce
      );
    },
    [updateObjectsByIds]
  );

  const closeInlineTextEditor = useCallback(() => {
    if (inlineTextSyncTimerRef.current !== null) {
      window.clearTimeout(inlineTextSyncTimerRef.current);
      inlineTextSyncTimerRef.current = null;
    }
    const cur = inlineTextEditRef.current;
    if (!cur) return;
    inlineTextEditRef.current = null;
    setInlineTextEdit(null);
    flushInlineTextDraft(cur.objectId, inlineDraftRef.current, false);
  }, [flushInlineTextDraft]);

  const openInlineTextEditorFor = useCallback(
    (objectId: string, screenPt?: { x: number; y: number }) => {
      const obj = docRef.current.objects.find((o) => o.id === objectId);
      if (!obj || obj.kind !== 'text') return;
      const pt = screenPt ?? engineRef.current?.getObjectTopScreenPos(objectId) ?? { x: 420, y: 180 };
      const textVal = obj.text ?? '';
      inlineDraftRef.current = textVal;
      setInlineDraft(textVal);
      setInlineMultiline(textVal.includes('\n'));
      setInlineTextEdit({ objectId, x: pt.x, y: pt.y });
      window.setTimeout(() => {
        inlineInputRef.current?.focus();
        inlineInputRef.current?.select();
      }, 16);
    },
    [docRef, engineRef]
  );

  const openInlineTextRef = useRef(openInlineTextEditorFor);
  openInlineTextRef.current = openInlineTextEditorFor;

  const handleChangeInlineDraft = useCallback(
    (val: string) => {
      inlineDraftRef.current = val;
      setInlineDraft(val);
      if (inlineTextSyncTimerRef.current !== null) {
        window.clearTimeout(inlineTextSyncTimerRef.current);
      }
      if (inlineTextEdit) {
        const objId = inlineTextEdit.objectId;
        inlineTextSyncTimerRef.current = window.setTimeout(() => {
          inlineTextSyncTimerRef.current = null;
          flushInlineTextDraft(objId, val, true);
        }, 85);
      }
    },
    [flushInlineTextDraft, inlineTextEdit]
  );

  useEffect(() => {
    const syncTheme = () => setIsDark(document.documentElement.classList.contains('dark'));
    syncTheme();
    const obs = new MutationObserver(syncTheme);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const update = () => setStageSize({ width: el.clientWidth || 960, height: el.clientHeight || 600 });
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [stageRef]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const engine = new Lumina3DCanvasEngine(mount, {
      onSelectObject: (id, additive) => {
        setContextMenu(null);
        if (!id) {
          setSelectedIds([]);
          closeInlineTextEditor();
          return;
        }
        const ids = expandGroupRef.current(id, false);
        setSelectedIds((prev) => {
          if (!additive) return ids;
          const allIn = ids.every((i) => prev.includes(i));
          return allIn ? prev.filter((i) => !ids.includes(i)) : Array.from(new Set([...prev, ...ids]));
        });
      },
      onDoubleClickObject: (id, screenPos) => {
        const obj = docRef.current.objects.find((o) => o.id === id);
        if (!obj) return;
        setSelectedIds([id]);
        if (obj.kind === 'text') openInlineTextRef.current(id, screenPos);
        else engineRef.current?.focusObject(id);
      },
      onDoubleClickEmpty: (worldPos) => {
        const t = createTextObject('3D TEXT', 0.85);
        t.position = [worldPos[0], Math.max(0.75, worldPos[1]), worldPos[2]];
        addObjectRef.current(t, true, true);
      },
      onContextMenuObject: (id, clientX, clientY) => {
        if (id && !selectedIdsRef.current.includes(id)) {
          setSelectedIds(expandGroupRef.current(id, false));
        }
        setContextMenu({ objectId: id, clientX, clientY });
      },
      onTransformCommit: (id, tf) => {
        updateObjectsByIds([id], { position: tf.position, rotation: tf.rotation, scale: tf.scale }, false);
      },
      onMultiTransformCommit: (updates) => {
        const map = new Map(updates.map((u) => [u.id, u]));
        commitDoc(
          (prev) => ({
            ...prev,
            objects: prev.objects.map((o) => {
              const u = map.get(o.id);
              return u ? { ...o, position: u.position, rotation: u.rotation, scale: u.scale } : o;
            }),
          }),
          false
        );
      },
      onSelectionScreenChange: (anchor) => setSelectionAnchor(anchor),
      onGizmoHudChange: (label) => setGizmoHud(label),
      onCameraOrientationChange: (yaw, pitch) => setCamOrient({ yaw, pitch }),
      onWheelDepthNudge: (dz) => nudgeDepthRef.current(dz, true),
      onMarqueeChange: (rect) => setMarqueeRect(rect),
      onMarqueeSelect: (ids, additive) => {
        setContextMenu(null);
        const expanded = Array.from(new Set(ids.flatMap((id) => expandGroupRef.current(id, false))));
        setSelectedIds((prev) =>
          additive ? Array.from(new Set([...prev, ...expanded])) : expanded
        );
      },
      onTimelineTick: (t) => setTimelineTime?.(t),
      onSceneStatsChange: (stats) => setSceneStats?.(stats),
      onContextLost: () => setContextLost(true),
      onContextRestored: () => setContextLost(false),
    });

    engineRef.current = engine;
    engine.setTheme(document.documentElement.classList.contains('dark'));
    engine.syncScene(docRef.current.objects, docRef.current.env);
    engine.setSelectedObjects(selectedIdsRef.current);
    engine.setToolMode('select');
    engine.setGizmoSpace(gizmoSpaceRef.current);

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [
    closeInlineTextEditor,
    commitDoc,
    docRef,
    engineRef,
    gizmoSpaceRef,
    mountRef,
    selectedIdsRef,
    setContextMenu,
    setGizmoHud,
    setMarqueeRect,
    setSceneStats,
    setSelectedIds,
    setTimelineTime,
    updateObjectsByIds,
    viewportSeed,
  ]);

  useEffect(() => {
    engineRef.current?.syncScene(doc.objects, doc.env);
  }, [doc.objects, doc.env, engineRef]);

  useEffect(() => {
    engineRef.current?.setCameraMode(doc.env.cameraMode ?? 'perspective');
  }, [doc.env.cameraMode, engineRef]);

  useEffect(() => {
    engineRef.current?.setTheme(isDark);
  }, [engineRef, isDark]);

  useEffect(() => {
    engineRef.current?.setSelectedObjects(selectedIds);
  }, [engineRef, selectedIds]);

  useEffect(() => {
    engineRef.current?.setToolMode(toolMode);
  }, [engineRef, toolMode]);

  useEffect(() => {
    engineRef.current?.setBoxSelectMode(boxSelectMode);
  }, [boxSelectMode, engineRef]);

  useEffect(() => {
    engineRef.current?.setGizmoSpace(gizmoSpace);
  }, [engineRef, gizmoSpace]);

  useEffect(() => {
    if (isActive) engineRef.current?.requestRender();
  }, [engineRef, isActive]);

  const computeMenuPosition = useCallback(
    (menu: 'canvas' | 'export' | 'shapes' | 'emblems') => {
      const btn =
        menu === 'canvas'
          ? menuBtnRef.current
          : menu === 'export'
            ? exportBtnRef.current
            : menu === 'shapes'
              ? shapesBtnRef.current
              : emblemsBtnRef.current;
      if (!btn) return null;
      const r = btn.getBoundingClientRect();
      const width = menu === 'emblems' ? 284 : menu === 'shapes' ? 262 : menu === 'export' ? 268 : 228;
      const left =
        menu === 'export'
          ? Math.max(8, r.right - width)
          : Math.min(window.innerWidth - width - 8, Math.max(8, r.left));
      return { top: Math.round(r.bottom + 6), left: Math.round(left) };
    },
    [emblemsBtnRef, exportBtnRef, menuBtnRef, shapesBtnRef]
  );

  const toggleMenu = useCallback(
    (menu: 'canvas' | 'export' | 'shapes' | 'emblems') => {
      setContextMenu(null);
      if (openMenuRef.current === menu) {
        openMenuRef.current = null;
        setMenuPos(null);
        setOpenMenu(null);
      } else {
        openMenuRef.current = menu;
        setMenuPos(computeMenuPosition(menu));
        setOpenMenu(menu);
      }
    },
    [computeMenuPosition, setContextMenu, setOpenMenu]
  );

  useEffect(() => {
    if (!openMenu && !contextMenu) return;
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        popoverRef.current?.contains(target) ||
        contextMenuRef.current?.contains(target) ||
        menuBtnRef.current?.contains(target) ||
        exportBtnRef.current?.contains(target) ||
        shapesBtnRef.current?.contains(target) ||
        emblemsBtnRef.current?.contains(target)
      ) {
        return;
      }
      setOpenMenu(null);
      setContextMenu(null);
    };
    window.addEventListener('pointerdown', onDown, true);
    return () => window.removeEventListener('pointerdown', onDown, true);
  }, [
    contextMenu,
    contextMenuRef,
    emblemsBtnRef,
    exportBtnRef,
    menuBtnRef,
    openMenu,
    popoverRef,
    setContextMenu,
    setOpenMenu,
    shapesBtnRef,
  ]);

  const handleStageDragEnter = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragDepthRef.current += 1;
    setDragOverCanvas(true);
  }, []);

  const handleStageDragLeave = useCallback(() => {
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setDragOverCanvas(false);
  }, []);

  const handleStageDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      dragDepthRef.current = 0;
      setDragOverCanvas(false);
      const files = Array.from(e.dataTransfer.files || []);
      let imgOffset = 0;
      for (const f of files) {
        if (f.type.startsWith('image/') && !f.name.toLowerCase().endsWith('.svg')) {
          void importPhotoBlob(f, f.name, null, imgOffset, imgOffset === 0);
          imgOffset += 1.4;
        } else if (f.name.toLowerCase().endsWith('.svg')) {
          const r = new FileReader();
          r.onload = () => {
            const text = String(r.result ?? '');
            if (text.includes('<svg')) {
              handleAddObject(
                createObject3D({
                  kind: 'svg',
                  name: f.name.replace(/\.svg$/i, '') || 'SVG Logo',
                  customSvg: text,
                  color: '#2563EB',
                  sideColor: '#1E293B',
                  finish: 'gloss',
                  position: [0, 1.0, 0],
                  depth: 0.34,
                })
              );
            }
          };
          r.readAsText(f);
        } else if (/\.(glb|gltf)$/i.test(f.name)) {
          void importModelFile(f, null);
        } else if (f.name.toLowerCase().endsWith('.json')) {
          const r = new FileReader();
          r.onload = () => loadProjectFromText(String(r.result ?? '{}'), f.name);
          r.readAsText(f);
        }
      }
    },
    [handleAddObject, importModelFile, importPhotoBlob, loadProjectFromText]
  );

  const handleReloadViewport = useCallback(() => {
    setContextLost(false);
    setViewportSeed((s) => s + 1);
  }, []);

  return {
    isDark,
    stageSize,
    selectionAnchor,
    camOrient,
    menuPos,
    inlineTextEdit,
    setInlineTextEdit,
    inlineDraft,
    inlineMultiline,
    setInlineMultiline,
    inlineInputRef,
    dragOverCanvas,
    contextLost,
    toggleMenu,
    openInlineTextEditorFor,
    closeInlineTextEditor,
    handleChangeInlineDraft,
    handleStageDragEnter,
    handleStageDragLeave,
    handleStageDrop,
    handleReloadViewport,
  };
}
