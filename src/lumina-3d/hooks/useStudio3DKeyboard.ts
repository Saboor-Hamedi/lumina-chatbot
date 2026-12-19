import { useEffect } from 'react';
import { createShapeObject, createTextObject } from '../data/sceneTemplates';
import type { Lumina3DCanvasEngine } from '../engine/canvas3dEngine';
import type {
  Scene3DDocument,
  SceneEnvConfig,
  SceneObject3D,
  TransformToolMode,
} from '../sceneTypes';
import type { ContextMenuState, InlineTextEditState } from '../utils/workspaceHelpers';

export interface UseStudio3DKeyboardArgs {
  isActive: boolean;
  docRef: React.MutableRefObject<Scene3DDocument>;
  selectedIdsRef: React.MutableRefObject<string[]>;
  engineRef: React.MutableRefObject<Lumina3DCanvasEngine | null>;
  photoInputRef: React.RefObject<HTMLInputElement | null>;
  replacePhotoTargetIdRef: React.MutableRefObject<string | null>;
  setSelectedIds: React.Dispatch<React.SetStateAction<string[]>>;
  setToolMode: React.Dispatch<React.SetStateAction<TransformToolMode>>;
  setBoxSelectMode?: React.Dispatch<React.SetStateAction<boolean>>;
  setAiDirectorOpen?: React.Dispatch<React.SetStateAction<boolean>>;
  setGizmoSpace: React.Dispatch<React.SetStateAction<'world' | 'local'>>;
  setInspectorOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setViewCubeOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setCleanView: React.Dispatch<React.SetStateAction<boolean>>;
  setShortcutsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setCommandPaletteOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setOpenMenu: React.Dispatch<
    React.SetStateAction<null | 'canvas' | 'export' | 'shapes' | 'emblems'>
  >;
  setContextMenu: React.Dispatch<React.SetStateAction<ContextMenuState | null>>;
  setInlineTextEdit: React.Dispatch<React.SetStateAction<InlineTextEditState | null>>;
  handleUndo: () => void;
  handleRedo: () => void;
  handleSaveToVaultNow: () => Promise<void> | void;
  handleAddObject: (obj: SceneObject3D, autoEditText?: boolean, keepExactPosition?: boolean) => void;
  handleDuplicateSelected: () => void;
  handleDeleteSelected: () => void;
  handleGroupSelection: () => void;
  handleUngroupSelection: () => void;
  handleCopyStyle: () => void;
  handlePasteStyle: () => void;
  handleCameraNudge: (
    dir: 'left' | 'right' | 'up' | 'down' | 'front' | 'back',
    step?: number,
    coalesce?: boolean
  ) => void;
  handleDepthStack: (dir: 'front' | 'back') => void;
  handleNudgeDepth: (delta: number, coalesce?: boolean) => void;
  handleRotateDelta: (deltaDeg: [number, number, number]) => void;
  openInlineTextEditorFor: (objectId: string) => void;
  updateEnv: (patch: Partial<SceneEnvConfig>) => void;
  timelineOpen?: boolean;
  handleAddKeyframeNow?: () => void;
  handleToggleTimelinePlay?: () => void;
  handleCycleShadingMode?: () => void;
}

export function useStudio3DKeyboard(args: UseStudio3DKeyboardArgs): void {
  const {
    isActive,
    docRef,
    selectedIdsRef,
    engineRef,
    photoInputRef,
    replacePhotoTargetIdRef,
    setSelectedIds,
    setToolMode,
    setBoxSelectMode,
    setAiDirectorOpen,
    setGizmoSpace,
    setInspectorOpen,
    setViewCubeOpen,
    setCleanView,
    setShortcutsOpen,
    setCommandPaletteOpen,
    setOpenMenu,
    setContextMenu,
    setInlineTextEdit,
    handleUndo,
    handleRedo,
    handleSaveToVaultNow,
    handleAddObject,
    handleDuplicateSelected,
    handleDeleteSelected,
    handleGroupSelection,
    handleUngroupSelection,
    handleCopyStyle,
    handlePasteStyle,
    handleCameraNudge,
    handleDepthStack,
    handleNudgeDepth,
    handleRotateDelta,
    openInlineTextEditorFor,
    updateEnv,
    timelineOpen,
    handleAddKeyframeNow,
    handleToggleTimelinePlay,
    handleCycleShadingMode,
  } = args;

  useEffect(() => {
    if (!isActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;

      const mod = e.metaKey || e.ctrlKey;
      const k = e.key.toLowerCase();

      if (mod && k === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
        return;
      }
      if ((mod && k === 'y') || (mod && e.shiftKey && k === 'z')) {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (mod && k === 's') {
        e.preventDefault();
        void handleSaveToVaultNow();
        return;
      }
      if (mod && k === 'a') {
        e.preventDefault();
        setSelectedIds(docRef.current.objects.filter((o) => o.visible).map((o) => o.id));
        return;
      }
      if (mod && k === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((v) => !v);
        return;
      }
      if (mod && k === 'd' && selectedIdsRef.current.length > 0) {
        e.preventDefault();
        handleDuplicateSelected();
        return;
      }
      if (mod && k === 'g' && !e.shiftKey && selectedIdsRef.current.length >= 2) {
        e.preventDefault();
        handleGroupSelection();
        return;
      }
      if (mod && e.shiftKey && k === 'g' && selectedIdsRef.current.length > 0) {
        e.preventDefault();
        handleUngroupSelection();
        return;
      }
      if (e.altKey && k === 'c') {
        e.preventDefault();
        handleCopyStyle();
        return;
      }
      if (e.altKey && k === 'v') {
        e.preventDefault();
        handlePasteStyle();
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedIdsRef.current.length > 0) {
        e.preventDefault();
        handleDeleteSelected();
        return;
      }
      if (mod || e.altKey) return;

      if (e.key === '?' || (e.shiftKey && e.key === '/')) {
        e.preventDefault();
        setShortcutsOpen((v) => !v);
        return;
      }
      if (e.key === '/' && !e.shiftKey) {
        e.preventDefault();
        setCommandPaletteOpen(true);
        return;
      }
      if (e.shiftKey && k === 'm') {
        e.preventDefault();
        setViewCubeOpen((v) => !v);
        return;
      }

      if (
        selectedIdsRef.current.length > 0 &&
        ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)
      ) {
        e.preventDefault();
        const step = docRef.current.env.snapToGrid ? 0.25 : 0.15;
        let dir: 'left' | 'right' | 'up' | 'down' | 'front' | 'back' = 'right';
        if (e.key === 'ArrowLeft') dir = 'left';
        else if (e.key === 'ArrowRight') dir = 'right';
        else if (e.key === 'ArrowUp') dir = e.shiftKey ? 'back' : 'up';
        else if (e.key === 'ArrowDown') dir = e.shiftKey ? 'front' : 'down';
        handleCameraNudge(dir, step, true);
        return;
      }

      if (e.key === 'Enter' && selectedIdsRef.current.length === 1) {
        const obj = docRef.current.objects.find((o) => o.id === selectedIdsRef.current[0]);
        if (obj?.kind === 'text') {
          e.preventDefault();
          openInlineTextEditorFor(obj.id);
          return;
        }
      }

      if (k === 'v') {
        e.preventDefault();
        setToolMode('select');
      } else if (k === 'h') {
        e.preventDefault();
        setToolMode('orbit');
      } else if (k === 'g') {
        e.preventDefault();
        setToolMode('translate');
      } else if (k === 'r') {
        e.preventDefault();
        setToolMode('rotate');
      } else if (k === 's') {
        e.preventDefault();
        setToolMode('scale');
      } else if (k === 'q' && selectedIdsRef.current.length > 0) {
        e.preventDefault();
        handleRotateDelta([0, -15, 0]);
      } else if (k === 'e' && selectedIdsRef.current.length > 0) {
        e.preventDefault();
        handleRotateDelta([0, 15, 0]);
      } else if (e.key === '[' && selectedIdsRef.current.length > 0) {
        e.preventDefault();
        if (e.shiftKey) handleDepthStack('back');
        else handleNudgeDepth(-0.15, true);
      } else if (e.key === ']' && selectedIdsRef.current.length > 0) {
        e.preventDefault();
        if (e.shiftKey) handleDepthStack('front');
        else handleNudgeDepth(0.15, true);
      } else if (k === 'l') {
        e.preventDefault();
        setGizmoSpace((sp) => (sp === 'world' ? 'local' : 'world'));
      } else if (k === 'i') {
        e.preventDefault();
        setInspectorOpen((v) => !v);
      } else if (k === 'f') {
        e.preventDefault();
        engineRef.current?.focusObject(selectedIdsRef.current[0] ?? null);
      } else if (k === 'm') {
        e.preventDefault();
        updateEnv({ snapToGrid: !docRef.current.env.snapToGrid });
      } else if (k === 'w') {
        e.preventDefault();
        updateEnv({ showWireframe: !docRef.current.env.showWireframe });
      } else if (k === 'z' && handleCycleShadingMode) {
        e.preventDefault();
        handleCycleShadingMode();
      } else if (k === 'k' && handleAddKeyframeNow) {
        e.preventDefault();
        handleAddKeyframeNow();
      } else if (e.code === 'Space' && timelineOpen && handleToggleTimelinePlay) {
        e.preventDefault();
        handleToggleTimelinePlay();
      } else if (k === 't') {
        e.preventDefault();
        handleAddObject(createTextObject('YOUR TEXT', 0.9), true);
      } else if (k === 'p') {
        e.preventDefault();
        replacePhotoTargetIdRef.current = null;
        photoInputRef.current?.click();
      } else if (k === 'u') {
        e.preventDefault();
        setCleanView((v) => !v);
      } else if (k === 'b') {
        e.preventDefault();
        handleAddObject(createShapeObject('box', docRef.current.objects.length));
      } else if (k === 'o') {
        e.preventDefault();
        handleAddObject(createShapeObject('sphere', docRef.current.objects.length));
      } else if (e.key === '5') {
        e.preventDefault();
        const nextMode =
          (docRef.current.env.cameraMode ?? 'perspective') === 'perspective'
            ? 'orthographic'
            : 'perspective';
        updateEnv({ cameraMode: nextMode });
      } else if (e.key === 'Escape') {
        setCleanView(false);
        setShortcutsOpen(false);
        setCommandPaletteOpen(false);
        setAiDirectorOpen?.(false);
        setBoxSelectMode?.(false);
        setSelectedIds([]);
        setOpenMenu(null);
        setContextMenu(null);
        setInlineTextEdit(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    isActive,
    docRef,
    selectedIdsRef,
    engineRef,
    photoInputRef,
    replacePhotoTargetIdRef,
    handleUndo,
    handleRedo,
    handleDuplicateSelected,
    handleDeleteSelected,
    handleGroupSelection,
    handleUngroupSelection,
    handleCopyStyle,
    handlePasteStyle,
    handleAddObject,
    handleCameraNudge,
    handleDepthStack,
    handleNudgeDepth,
    handleRotateDelta,
    handleSaveToVaultNow,
    openInlineTextEditorFor,
    updateEnv,
    setSelectedIds,
    setToolMode,
    setBoxSelectMode,
    setAiDirectorOpen,
    setGizmoSpace,
    setInspectorOpen,
    setViewCubeOpen,
    setCleanView,
    setShortcutsOpen,
    setCommandPaletteOpen,
    setOpenMenu,
    setContextMenu,
    setInlineTextEdit,
    timelineOpen,
    handleAddKeyframeNow,
    handleToggleTimelinePlay,
    handleCycleShadingMode,
  ]);
}
