import { useCallback, useEffect, useRef, useState } from 'react';
import { uid } from '../geometry/math';
import type { DrawBoard, DrawElement, GridStyleMode } from '../types/draw';

const DB_NAME = 'lumina_draw_db';
const LEGACY_STORE = 'scenes';
const LEGACY_KEY = 'active_scene_v1';
const BOARDS_STORE = 'boards_v2';
const BOARDS_KEY = 'workspace_boards';
const MAX_HISTORY = 150;
const COALESCE_WINDOW_MS = 450;

function cloneDrawElements(list: DrawElement[]): DrawElement[] {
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

interface PersistedWorkspace {
  boards: DrawBoard[];
  activeBoardId: string;
}

function makeDefaultBoard(name = 'Research Board 1', elements: DrawElement[] = []): DrawBoard {
  return {
    id: `brd_${uid()}`,
    name,
    elements,
    gridEnabled: true,
    snapToGrid: false,
    gridStyle: 'dots',
    updatedAt: Date.now(),
  };
}

function openDrawDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 2);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(LEGACY_STORE)) db.createObjectStore(LEGACY_STORE);
      if (!db.objectStoreNames.contains(BOARDS_STORE)) db.createObjectStore(BOARDS_STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

async function loadWorkspaceFromDb(): Promise<PersistedWorkspace | null> {
  try {
    const db = await openDrawDb();
    const modern = await new Promise<PersistedWorkspace | null>((resolve) => {
      const tx = db.transaction(BOARDS_STORE, 'readonly');
      const req = tx.objectStore(BOARDS_STORE).get(BOARDS_KEY);
      req.onsuccess = () => resolve((req.result as PersistedWorkspace | undefined) ?? null);
      req.onerror = () => resolve(null);
    });
    if (modern && Array.isArray(modern.boards) && modern.boards.length > 0) {
      return modern;
    }

    // Migrate legacy single-board storage automatically if present
    const legacy = await new Promise<{ elements?: DrawElement[]; gridEnabled?: boolean; snapToGrid?: boolean } | null>(
      (resolve) => {
        if (!db.objectStoreNames.contains(LEGACY_STORE)) {
          resolve(null);
          return;
        }
        const tx = db.transaction(LEGACY_STORE, 'readonly');
        const req = tx.objectStore(LEGACY_STORE).get(LEGACY_KEY);
        req.onsuccess = () => resolve((req.result as { elements?: DrawElement[]; gridEnabled?: boolean; snapToGrid?: boolean } | undefined) ?? null);
        req.onerror = () => resolve(null);
      }
    );
    if (legacy && Array.isArray(legacy.elements)) {
      const b = makeDefaultBoard('Board 1', legacy.elements);
      b.gridEnabled = legacy.gridEnabled ?? true;
      b.snapToGrid = legacy.snapToGrid ?? false;
      return { boards: [b], activeBoardId: b.id };
    }
    return null;
  } catch {
    return null;
  }
}

async function saveWorkspaceToDb(data: PersistedWorkspace): Promise<void> {
  try {
    const db = await openDrawDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(BOARDS_STORE, 'readwrite');
      tx.objectStore(BOARDS_STORE).put(data, BOARDS_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Non-fatal in restricted environments
  }
}

export function useDrawHistory() {
  const initialBoard = useRef<DrawBoard>(makeDefaultBoard('Board 1'));
  const [boards, setBoards] = useState<DrawBoard[]>(() => [initialBoard.current]);
  const [activeBoardId, setActiveBoardId] = useState<string>(() => initialBoard.current.id);
  const [hydrated, setHydrated] = useState(false);

  const pastRef = useRef<DrawElement[][]>([]);
  const futureRef = useRef<DrawElement[][]>([]);
  const lastCoalesceRef = useRef<{ key: string; at: number } | null>(null);
  const [, setHistoryTick] = useState(0);

  const activeBoard = boards.find((b) => b.id === activeBoardId) ?? boards[0];
  const elements = activeBoard.elements;
  const elementsRef = useRef<DrawElement[]>(elements);
  elementsRef.current = elements;

  useEffect(() => {
    let mounted = true;
    void loadWorkspaceFromDb().then((saved) => {
      if (!mounted) return;
      if (saved && saved.boards.length > 0) {
        setBoards(saved.boards);
        const validId = saved.boards.some((b) => b.id === saved.activeBoardId)
          ? saved.activeBoardId
          : saved.boards[0].id;
        setActiveBoardId(validId);
      }
      setHydrated(true);
    });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    const timer = window.setTimeout(() => {
      void saveWorkspaceToDb({ boards, activeBoardId });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [boards, activeBoardId, hydrated]);

  const setLiveElements = useCallback(
    (updater: DrawElement[] | ((prev: DrawElement[]) => DrawElement[])) => {
      if (typeof updater !== 'function') {
        elementsRef.current = updater;
      }
      setBoards((prevBoards) =>
        prevBoards.map((b) => {
          if (b.id !== activeBoardId) return b;
          const nextEls = typeof updater === 'function' ? updater(b.elements) : updater;
          elementsRef.current = nextEls;
          return { ...b, elements: nextEls, updatedAt: Date.now() };
        })
      );
    },
    [activeBoardId]
  );

  const clearHistory = useCallback(() => {
    pastRef.current = [];
    futureRef.current = [];
    lastCoalesceRef.current = null;
    setHistoryTick((t) => t + 1);
  }, []);

  const commitSnapshot = useCallback(
    (previousElements: DrawElement[], nextElements: DrawElement[]) => {
      lastCoalesceRef.current = null;
      pastRef.current = [
        ...pastRef.current.slice(-(MAX_HISTORY - 1)),
        cloneDrawElements(previousElements),
      ];
      futureRef.current = [];
      setLiveElements(cloneDrawElements(nextElements));
      setHistoryTick((t) => t + 1);
    },
    [setLiveElements]
  );

  const applyChange = useCallback(
    (updater: (prev: DrawElement[]) => DrawElement[], coalesceKey?: string) => {
      const prev = elementsRef.current;
      const next = updater(prev);
      if (next === prev) return;
      const now = Date.now();
      if (
        coalesceKey &&
        pastRef.current.length > 0 &&
        lastCoalesceRef.current &&
        lastCoalesceRef.current.key === coalesceKey &&
        now - lastCoalesceRef.current.at <= COALESCE_WINDOW_MS
      ) {
        // Collapse rapid consecutive edits (nudges, slider drags) into a single clean undo step
        lastCoalesceRef.current = { key: coalesceKey, at: now };
        futureRef.current = [];
        setLiveElements(cloneDrawElements(next));
        setHistoryTick((t) => t + 1);
        return;
      }
      pastRef.current = [...pastRef.current.slice(-(MAX_HISTORY - 1)), cloneDrawElements(prev)];
      futureRef.current = [];
      lastCoalesceRef.current = coalesceKey ? { key: coalesceKey, at: now } : null;
      setLiveElements(cloneDrawElements(next));
      setHistoryTick((t) => t + 1);
    },
    [setLiveElements]
  );

  const undo = useCallback(() => {
    if (pastRef.current.length === 0) return false;
    lastCoalesceRef.current = null;
    const prev = pastRef.current[pastRef.current.length - 1];
    pastRef.current = pastRef.current.slice(0, -1);
    futureRef.current = [
      cloneDrawElements(elementsRef.current),
      ...futureRef.current.slice(0, MAX_HISTORY - 1),
    ];
    setLiveElements(cloneDrawElements(prev));
    setHistoryTick((t) => t + 1);
    return true;
  }, [setLiveElements]);

  const redo = useCallback(() => {
    if (futureRef.current.length === 0) return false;
    lastCoalesceRef.current = null;
    const [next, ...rest] = futureRef.current;
    futureRef.current = rest;
    pastRef.current = [
      ...pastRef.current.slice(-(MAX_HISTORY - 1)),
      cloneDrawElements(elementsRef.current),
    ];
    setLiveElements(cloneDrawElements(next));
    setHistoryTick((t) => t + 1);
    return true;
  }, [setLiveElements]);

  const setGridEnabled = useCallback(
    (val: boolean | ((prev: boolean) => boolean)) => {
      setBoards((prevBoards) =>
        prevBoards.map((b) =>
          b.id === activeBoardId
            ? { ...b, gridEnabled: typeof val === 'function' ? val(b.gridEnabled) : val }
            : b
        )
      );
    },
    [activeBoardId]
  );

  const setGridStyle = useCallback(
    (val: GridStyleMode | ((prev: GridStyleMode) => GridStyleMode)) => {
      setBoards((prevBoards) =>
        prevBoards.map((b) =>
          b.id === activeBoardId
            ? {
                ...b,
                gridStyle: typeof val === 'function' ? val(b.gridStyle ?? 'dots') : val,
              }
            : b
        )
      );
    },
    [activeBoardId]
  );

  const setSnapToGrid = useCallback(
    (val: boolean | ((prev: boolean) => boolean)) => {
      setBoards((prevBoards) =>
        prevBoards.map((b) =>
          b.id === activeBoardId
            ? { ...b, snapToGrid: typeof val === 'function' ? val(b.snapToGrid) : val }
            : b
        )
      );
    },
    [activeBoardId]
  );

  const switchBoard = useCallback((boardId: string) => {
    pastRef.current = [];
    futureRef.current = [];
    setActiveBoardId(boardId);
    setHistoryTick((t) => t + 1);
  }, []);

  const createBoard = useCallback(
    (name?: string) => {
      const nextNum = boards.length + 1;
      const nb = makeDefaultBoard(name?.trim() || `Board ${nextNum}`);
      pastRef.current = [];
      futureRef.current = [];
      setBoards((prev) => [...prev, nb]);
      setActiveBoardId(nb.id);
      setHistoryTick((t) => t + 1);
      return nb;
    },
    [boards.length]
  );

  const renameBoard = useCallback((boardId: string, name: string) => {
    const clean = name.trim();
    if (!clean) return;
    setBoards((prev) => prev.map((b) => (b.id === boardId ? { ...b, name: clean } : b)));
  }, []);

  const setGroupName = useCallback(
    (groupId: string, name: string) => {
      const clean = name.trim();
      setBoards((prev) =>
        prev.map((b) => {
          if (b.id !== activeBoardId) return b;
          const nextNames = { ...(b.groupNames ?? {}) };
          if (clean) nextNames[groupId] = clean;
          else delete nextNames[groupId];
          return { ...b, groupNames: nextNames, updatedAt: Date.now() };
        })
      );
    },
    [activeBoardId]
  );

  const setBoardGroupNames = useCallback(
    (names: Record<string, string>) => {
      setBoards((prev) =>
        prev.map((b) =>
          b.id === activeBoardId ? { ...b, groupNames: names, updatedAt: Date.now() } : b
        )
      );
    },
    [activeBoardId]
  );

  const duplicateBoard = useCallback(
    (boardId: string) => {
      const src = boards.find((b) => b.id === boardId);
      if (!src) return;
      const copy: DrawBoard = {
        ...src,
        id: `brd_${uid()}`,
        name: `${src.name} (Copy)`,
        groupNames: src.groupNames ? { ...src.groupNames } : undefined,
        elements: cloneDrawElements(src.elements),
        updatedAt: Date.now(),
      };
      pastRef.current = [];
      futureRef.current = [];
      lastCoalesceRef.current = null;
      setBoards((prev) => [...prev, copy]);
      setActiveBoardId(copy.id);
      setHistoryTick((t) => t + 1);
    },
    [boards]
  );

  const deleteBoard = useCallback(
    (boardId: string) => {
      if (boards.length <= 1) return;
      const remaining = boards.filter((b) => b.id !== boardId);
      setBoards(remaining);
      if (activeBoardId === boardId) {
        pastRef.current = [];
        futureRef.current = [];
        lastCoalesceRef.current = null;
        setActiveBoardId(remaining[0].id);
        setHistoryTick((t) => t + 1);
      }
    },
    [activeBoardId, boards]
  );

  return {
    boards,
    activeBoard,
    activeBoardId,
    elements,
    elementsRef,
    groupNames: activeBoard.groupNames ?? {},
    setGroupName,
    setBoardGroupNames,
    gridEnabled: activeBoard.gridEnabled,
    setGridEnabled,
    gridStyle: activeBoard.gridStyle ?? 'dots',
    setGridStyle,
    snapToGrid: activeBoard.snapToGrid,
    setSnapToGrid,
    canUndo: pastRef.current.length > 0,
    canRedo: futureRef.current.length > 0,
    setLiveElements,
    clearHistory,
    commitSnapshot,
    applyChange,
    undo,
    redo,
    switchBoard,
    createBoard,
    renameBoard,
    duplicateBoard,
    deleteBoard,
  };
}
