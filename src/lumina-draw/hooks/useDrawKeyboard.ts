import { useEffect, useRef } from 'react';
import { TOOL_LIST } from '../constants/defaults';
import { getContainedFrameElementIds } from '../geometry/align';
import { syncBoundConnectors } from '../geometry/arrows';
import type { DrawElement, ToolId } from '../types/draw';

export const DRAW_CLIPBOARD_PREFIX = '__LUMINA_DRAW_CLIPBOARD_V1__:';

let sharedDrawClipboard: DrawElement[] = [];

function deepCloneClipboardElements(list: DrawElement[]): DrawElement[] {
  return list.map((el) => ({
    ...el,
    points: el.points ? el.points.map((p) => ({ ...p })) : undefined,
    waypoints: el.waypoints ? el.waypoints.map((p) => ({ ...p })) : undefined,
    pressures: el.pressures ? [...el.pressures] : undefined,
    curvePoint: el.curvePoint ? { ...el.curvePoint } : el.curvePoint,
    startBinding: el.startBinding ? { ...el.startBinding } : el.startBinding,
    endBinding: el.endBinding ? { ...el.endBinding } : el.endBinding,
    groupIds: el.groupIds ? [...el.groupIds] : undefined,
  }));
}

export function setSharedDrawClipboard(list: DrawElement[]): void {
  sharedDrawClipboard = deepCloneClipboardElements(list);
}

export function getSharedDrawClipboard(): DrawElement[] {
  return deepCloneClipboardElements(sharedDrawClipboard);
}

export function serializeDrawClipboardText(list: DrawElement[]): string {
  return `${DRAW_CLIPBOARD_PREFIX}${JSON.stringify({
    type: 'lumina-draw-clipboard',
    version: 1,
    elements: deepCloneClipboardElements(list),
  })}`;
}

export function parseDrawClipboardText(raw: string): DrawElement[] | null {
  if (!raw || !raw.startsWith(DRAW_CLIPBOARD_PREFIX)) return null;
  try {
    const parsed = JSON.parse(raw.slice(DRAW_CLIPBOARD_PREFIX.length)) as {
      type?: string;
      elements?: unknown;
    };
    if (parsed?.type !== 'lumina-draw-clipboard' || !Array.isArray(parsed.elements)) return null;
    const valid = parsed.elements.filter(
      (item): item is DrawElement =>
        Boolean(item) && typeof item === 'object' && typeof (item as DrawElement).id === 'string'
    );
    return valid.length > 0 ? deepCloneClipboardElements(valid) : null;
  } catch {
    return null;
  }
}

interface UseDrawKeyboardArgs {
  enabled: boolean;
  elementsRef: React.MutableRefObject<DrawElement[]>;
  selectedIds: string[];
  selectedElements: DrawElement[];
  editingGroupId: string | null;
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
  onExitGroup: () => void;
  onToggleLockElements: () => void;
  onToggleLayers?: () => void;
  onToggleLibrary?: () => void;
  onStartPresent?: () => void;
  onRenameSelected?: () => void;
  onEditSelectedText?: () => void;
  onOpenSearch?: () => void;
  onOpenCommandPalette?: () => void;
  onToggleInspector?: () => void;
  onToggleMinimap?: () => void;
  onCycleGridMode?: () => void;
  onCopyStyle?: () => void;
  onPasteStyle?: () => void;
  onFlipSelection?: (axis: 'h' | 'v') => void;
  onZoomToSelection?: () => void;
  onQuickSpawnNode?: (direction: 'e' | 's' | 'w' | 'n') => void;
  applyChange: (updater: (prev: DrawElement[]) => DrawElement[], coalesceKey?: string) => void;
  stepZoomCenter?: (deltaPct: number, w: number, h: number) => void;
  zoomByFactor?: (factor: number, w: number, h: number) => void;
  resetZoom: (w: number, h: number) => void;
  zoomToFit: (elements: DrawElement[], w: number, h: number) => void;
  onNotify?: (title: string, description: string, variant?: 'info' | 'warning' | 'error') => void;
}

export function useDrawKeyboard(args: UseDrawKeyboardArgs) {
  const argsRef = useRef(args);
  argsRef.current = args;

  useEffect(() => {
    if (!args.enabled) return;

    const onKeyDown = (e: KeyboardEvent) => {
      const a = argsRef.current;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }

      if (e.code === 'Space' && !e.repeat) {
        a.setSpacePressed(true);
        return;
      }

      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      if (mod && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) a.redo();
        else a.undo();
        return;
      }
      if (mod && key === 'y') {
        e.preventDefault();
        a.redo();
        return;
      }
      if (mod && key === 'g') {
        e.preventDefault();
        if (e.shiftKey) a.onUngroup();
        else a.onGroup();
        return;
      }
      if (mod && e.shiftKey && key === 'l') {
        e.preventDefault();
        a.onToggleLockElements();
        return;
      }
      if (mod && e.shiftKey && key === 'o') {
        if (a.onToggleLayers) {
          e.preventDefault();
          a.onToggleLayers();
        }
        return;
      }
      if (mod && key === 'a') {
        e.preventDefault();
        a.setSelectedIds(a.elementsRef.current.filter((el) => !el.isHidden).map((el) => el.id));
        return;
      }
      if (mod && e.altKey && key === 'c') {
        if (a.onCopyStyle && a.selectedElements.length > 0) {
          e.preventDefault();
          a.onCopyStyle();
        }
        return;
      }
      if (mod && e.altKey && key === 'v') {
        if (a.onPasteStyle && a.selectedElements.length > 0) {
          e.preventDefault();
          a.onPasteStyle();
        }
        return;
      }
      if (mod && e.shiftKey && key === 'k') {
        if (a.onOpenCommandPalette) {
          e.preventDefault();
          a.onOpenCommandPalette();
        }
        return;
      }
      if (mod && key === 'c') {
        if (a.selectedElements.length > 0) {
          e.preventDefault();
          setSharedDrawClipboard(a.selectedElements);
          const payload = serializeDrawClipboardText(a.selectedElements);
          if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
            void navigator.clipboard.writeText(payload).catch(() => {});
          }
          a.onNotify?.('Copied', `${a.selectedElements.length} element(s) copied`, 'info');
        }
        return;
      }
      if (mod && key === 'v') {
        // Let the native `paste` event in LuminaDrawWorkspace handle images and serialized
        // Lumina Draw clipboard payloads first so screenshots from outside apps still paste.
        return;
      }
      if (mod && key === 'd') {
        if (a.selectedElements.length > 0) {
          e.preventDefault();
          a.duplicateSelection();
        }
        return;
      }
      if (mod && key === 'f') {
        if (a.onOpenSearch) {
          e.preventDefault();
          a.onOpenSearch();
        }
        return;
      }
      if (mod && key === '0') {
        e.preventDefault();
        a.resetZoom(a.viewportSize.width, a.viewportSize.height);
        return;
      }
      if (mod && (e.key === '=' || e.key === '+')) {
        if (a.stepZoomCenter) {
          e.preventDefault();
          a.stepZoomCenter(10, a.viewportSize.width, a.viewportSize.height);
        } else if (a.zoomByFactor) {
          e.preventDefault();
          a.zoomByFactor(1.1, a.viewportSize.width, a.viewportSize.height);
        }
        return;
      }
      if (mod && (e.key === '-' || e.key === '_')) {
        if (a.stepZoomCenter) {
          e.preventDefault();
          a.stepZoomCenter(-10, a.viewportSize.width, a.viewportSize.height);
        } else if (a.zoomByFactor) {
          e.preventDefault();
          a.zoomByFactor(0.9, a.viewportSize.width, a.viewportSize.height);
        }
        return;
      }
      if (mod && e.key === ']') {
        e.preventDefault();
        a.reorderSelection('front');
        return;
      }
      if (mod && e.key === '[') {
        e.preventDefault();
        a.reorderSelection('back');
        return;
      }
      if (e.shiftKey && (e.key === '!' || e.code === 'Digit1')) {
        e.preventDefault();
        a.zoomToFit(a.elementsRef.current, a.viewportSize.width, a.viewportSize.height);
        return;
      }
      if (e.shiftKey && (e.key === '@' || e.code === 'Digit2')) {
        if (a.onZoomToSelection && a.selectedElements.length > 0) {
          e.preventDefault();
          a.onZoomToSelection();
        }
        return;
      }
      if (mod) return;

      if ((e.key === '=' || e.key === '+') && a.zoomByFactor) {
        e.preventDefault();
        a.zoomByFactor(1.15, a.viewportSize.width, a.viewportSize.height);
        return;
      }
      if (e.key === '-' && !e.shiftKey && a.zoomByFactor) {
        e.preventDefault();
        a.zoomByFactor(0.87, a.viewportSize.width, a.viewportSize.height);
        return;
      }

      if (e.key === '/' && !e.shiftKey && a.onOpenCommandPalette) {
        e.preventDefault();
        a.onOpenCommandPalette();
        return;
      }
      if (e.key === "'" && !e.shiftKey && a.onCycleGridMode) {
        e.preventDefault();
        a.onCycleGridMode();
        return;
      }
      if (e.shiftKey && key === 'h' && a.selectedElements.length > 0 && a.onFlipSelection) {
        e.preventDefault();
        a.onFlipSelection('h');
        return;
      }
      if (e.shiftKey && key === 'v' && a.selectedElements.length > 0 && a.onFlipSelection) {
        e.preventDefault();
        a.onFlipSelection('v');
        return;
      }
      if (e.shiftKey && key === 'm' && a.onToggleMinimap) {
        e.preventDefault();
        a.onToggleMinimap();
        return;
      }
      if (e.shiftKey && key === 'l' && a.onToggleLibrary) {
        e.preventDefault();
        a.onToggleLibrary();
        return;
      }
      if (e.shiftKey && key === 'p' && a.onStartPresent) {
        e.preventDefault();
        a.onStartPresent();
        return;
      }
      if (!e.shiftKey && key === 'i' && a.onToggleInspector) {
        e.preventDefault();
        a.onToggleInspector();
        return;
      }
      if (e.key === 'F2' && a.selectedIds.length > 0 && a.onRenameSelected) {
        e.preventDefault();
        a.onRenameSelected();
        return;
      }
      if (e.key === '?' || (e.shiftKey && e.key === '/')) {
        e.preventDefault();
        a.setShortcutsOpen(true);
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (a.selectedIds.length > 0) {
          e.preventDefault();
          a.deleteSelection();
        }
        return;
      }
      if (e.key === 'Escape') {
        if (a.editingGroupId) {
          a.onExitGroup();
          return;
        }
        a.setSelectedIds([]);
        a.setActiveTool('select');
        return;
      }
      if (
        e.key === 'Tab' &&
        !e.altKey &&
        a.selectedElements.length === 1 &&
        !a.selectedElements[0].isLocked &&
        a.onQuickSpawnNode
      ) {
        e.preventDefault();
        a.onQuickSpawnNode(e.shiftKey ? 'w' : 'e');
        return;
      }
      if (
        e.key === 'Enter' &&
        e.shiftKey &&
        !e.altKey &&
        a.selectedElements.length === 1 &&
        !a.selectedElements[0].isLocked &&
        a.onQuickSpawnNode
      ) {
        e.preventDefault();
        a.onQuickSpawnNode('s');
        return;
      }
      if (
        e.key === 'Enter' &&
        !e.shiftKey &&
        a.selectedElements.length === 1 &&
        !a.selectedElements[0].isLocked &&
        a.onEditSelectedText
      ) {
        e.preventDefault();
        a.onEditSelectedText();
        return;
      }
      if (e.key === ']') {
        a.reorderSelection('forward');
        return;
      }
      if (e.key === '[') {
        a.reorderSelection('backward');
        return;
      }
      if (key === 'q') {
        a.setToolLocked((v) => !v);
        return;
      }
      if (
        ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key) &&
        a.selectedIds.length > 0
      ) {
        if (a.selectedElements.some((el) => el.isLocked)) return;
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        a.applyChange((prev) => {
          const frameIds = new Set(
            prev
              .filter((el) => a.selectedIds.includes(el.id) && el.type === 'frame' && !el.isLocked)
              .map((el) => el.id)
          );
          const contained =
            frameIds.size > 0 ? getContainedFrameElementIds(prev, frameIds) : [];
          const moveSet = new Set([...a.selectedIds, ...contained]);
          return syncBoundConnectors(
            prev.map((el) =>
              moveSet.has(el.id) && !el.isLocked ? { ...el, x: el.x + dx, y: el.y + dy } : el
            ),
            moveSet
          );
        }, 'nudge');
        return;
      }

      const matchedTool = TOOL_LIST.find(
        (t) => t.shortcut.toLowerCase() === key || t.numericKey === key
      );
      if (matchedTool) {
        a.setActiveTool(matchedTool.id);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') argsRef.current.setSpacePressed(false);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [args.enabled]);
}
