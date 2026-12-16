import { useEffect, useRef } from 'react';
import { TOOL_LIST } from '../constants/defaults';
import { syncBoundConnectors } from '../geometry/arrows';
import type { DrawElement, ToolId } from '../types/draw';

interface UseDrawKeyboardArgs {
  enabled: boolean;
  elementsRef: React.MutableRefObject<DrawElement[]>;
  selectedIds: string[];
  selectedElements: DrawElement[];
  viewportSize: { width: number; height: number };
  setSelectedIds: React.Dispatch<React.SetStateAction<string[]>>;
  setActiveTool: (tool: ToolId) => void;
  setToolLocked: React.Dispatch<React.SetStateAction<boolean>>;
  setSpacePressed: React.Dispatch<React.SetStateAction<boolean>>;
  setShortcutsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  undo: () => boolean;
  redo: () => boolean;
  deleteSelection: () => void;
  duplicateSelection: (list?: DrawElement[]) => void;
  reorderSelection: (dir: 'front' | 'forward' | 'backward' | 'back') => void;
  onGroup: () => void;
  onUngroup: () => void;
  onToggleLockElements: () => void;
  onEditSelectedText?: () => void;
  onOpenSearch?: () => void;
  applyChange: (updater: (prev: DrawElement[]) => DrawElement[]) => void;
  resetZoom: (w: number, h: number) => void;
  zoomToFit: (elements: DrawElement[], w: number, h: number) => void;
  onNotify?: (title: string, description: string, variant?: 'info' | 'warning' | 'error') => void;
}

export function useDrawKeyboard({
  enabled,
  elementsRef,
  selectedIds,
  selectedElements,
  viewportSize,
  setSelectedIds,
  setActiveTool,
  setToolLocked,
  setSpacePressed,
  setShortcutsOpen,
  undo,
  redo,
  deleteSelection,
  duplicateSelection,
  reorderSelection,
  onGroup,
  onUngroup,
  onToggleLockElements,
  onEditSelectedText,
  onOpenSearch,
  applyChange,
  resetZoom,
  zoomToFit,
  onNotify,
}: UseDrawKeyboardArgs) {
  const clipboardRef = useRef<DrawElement[]>([]);

  useEffect(() => {
    if (!enabled) return;

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }

      if (e.code === 'Space' && !e.repeat) {
        setSpacePressed(true);
        return;
      }

      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      if (mod && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if (mod && key === 'y') {
        e.preventDefault();
        redo();
        return;
      }
      if (mod && key === 'g') {
        e.preventDefault();
        if (e.shiftKey) onUngroup();
        else onGroup();
        return;
      }
      if (mod && e.shiftKey && key === 'l') {
        e.preventDefault();
        onToggleLockElements();
        return;
      }
      if (mod && key === 'a') {
        e.preventDefault();
        setSelectedIds(elementsRef.current.map((el) => el.id));
        return;
      }
      if (mod && key === 'c') {
        if (selectedElements.length > 0) {
          e.preventDefault();
          clipboardRef.current = selectedElements.map((el) => ({
            ...el,
            points: el.points ? el.points.map((p) => ({ ...p })) : undefined,
            curvePoint: el.curvePoint ? { ...el.curvePoint } : el.curvePoint,
          }));
          onNotify?.('Copied', `${selectedElements.length} element(s) copied`, 'info');
        }
        return;
      }
      if (mod && key === 'v') {
        if (clipboardRef.current.length > 0) {
          e.preventDefault();
          duplicateSelection(clipboardRef.current);
        }
        return;
      }
      if (mod && key === 'd') {
        if (selectedElements.length > 0) {
          e.preventDefault();
          duplicateSelection();
        }
        return;
      }
      if (mod && key === 'f') {
        if (onOpenSearch) {
          e.preventDefault();
          onOpenSearch();
        }
        return;
      }
      if (mod && key === '0') {
        e.preventDefault();
        resetZoom(viewportSize.width, viewportSize.height);
        return;
      }
      if (e.shiftKey && e.key === '!') {
        e.preventDefault();
        zoomToFit(elementsRef.current, viewportSize.width, viewportSize.height);
        return;
      }
      if (mod) return;

      if (e.key === '?' || (e.shiftKey && e.key === '/')) {
        e.preventDefault();
        setShortcutsOpen(true);
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedIds.length > 0) {
          e.preventDefault();
          deleteSelection();
        }
        return;
      }
      if (e.key === 'Escape') {
        setSelectedIds([]);
        setActiveTool('select');
        return;
      }
      if (e.key === 'Enter' && selectedElements.length === 1 && !selectedElements[0].isLocked && onEditSelectedText) {
        e.preventDefault();
        onEditSelectedText();
        return;
      }
      if (e.key === ']') {
        reorderSelection('forward');
        return;
      }
      if (e.key === '[') {
        reorderSelection('backward');
        return;
      }
      if (key === 'q') {
        setToolLocked((v) => !v);
        return;
      }
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key) && selectedIds.length > 0) {
        if (selectedElements.some((el) => el.isLocked)) return;
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        const selSet = new Set(selectedIds);
        applyChange((prev) =>
          syncBoundConnectors(
            prev.map((el) => (selSet.has(el.id) && !el.isLocked ? { ...el, x: el.x + dx, y: el.y + dy } : el)),
            selSet
          )
        );
        return;
      }

      const matchedTool = TOOL_LIST.find(
        (t) => t.shortcut.toLowerCase() === key || t.numericKey === key
      );
      if (matchedTool) {
        setActiveTool(matchedTool.id);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpacePressed(false);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [
    applyChange,
    deleteSelection,
    duplicateSelection,
    elementsRef,
    enabled,
    onEditSelectedText,
    onGroup,
    onNotify,
    onOpenSearch,
    onToggleLockElements,
    onUngroup,
    redo,
    reorderSelection,
    resetZoom,
    selectedElements,
    selectedIds,
    setActiveTool,
    setSelectedIds,
    setShortcutsOpen,
    setSpacePressed,
    setToolLocked,
    undo,
    viewportSize.height,
    viewportSize.width,
    zoomToFit,
  ]);
}
