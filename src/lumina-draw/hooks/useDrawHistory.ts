import { useCallback, useEffect, useRef, useState } from 'react';
import type { DrawElement } from '../types/draw';

const DB_NAME = 'lumina_draw_db';
const STORE_NAME = 'scenes';
const SCENE_KEY = 'active_scene_v1';
const MAX_HISTORY = 80;

interface StoredSceneData {
  elements: DrawElement[];
  gridEnabled: boolean;
  snapToGrid: boolean;
}

function openDrawDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

async function loadPersistedScene(): Promise<StoredSceneData | null> {
  try {
    const db = await openDrawDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const getReq = store.get(SCENE_KEY);
      getReq.onsuccess = () => resolve((getReq.result as StoredSceneData | undefined) ?? null);
      getReq.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

async function savePersistedScene(data: StoredSceneData): Promise<void> {
  try {
    const db = await openDrawDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(data, SCENE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Non-fatal in restricted webviews
  }
}

export function useDrawHistory() {
  const [elements, setElements] = useState<DrawElement[]>([]);
  const [gridEnabled, setGridEnabled] = useState<boolean>(true);
  const [snapToGrid, setSnapToGrid] = useState<boolean>(false);
  const [hydrated, setHydrated] = useState(false);

  const pastRef = useRef<DrawElement[][]>([]);
  const futureRef = useRef<DrawElement[][]>([]);
  const [, setHistoryTick] = useState(0);
  const elementsRef = useRef<DrawElement[]>(elements);
  elementsRef.current = elements;

  useEffect(() => {
    let active = true;
    void loadPersistedScene().then((saved) => {
      if (!active) return;
      if (saved && Array.isArray(saved.elements)) {
        setElements(saved.elements);
        setGridEnabled(Boolean(saved.gridEnabled));
        setSnapToGrid(Boolean(saved.snapToGrid));
      }
      setHydrated(true);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    const timer = window.setTimeout(() => {
      void savePersistedScene({ elements, gridEnabled, snapToGrid });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [elements, gridEnabled, snapToGrid, hydrated]);

  /** Live mutation during drag without pushing to undo stack yet. */
  const setLiveElements = useCallback(
    (updater: DrawElement[] | ((prev: DrawElement[]) => DrawElement[])) => {
      setElements(updater);
    },
    []
  );

  /** Push an explicit checkpoint snapshot to undo stack and update current elements. */
  const commitSnapshot = useCallback(
    (previousElements: DrawElement[], nextElements: DrawElement[]) => {
      pastRef.current = [...pastRef.current.slice(-(MAX_HISTORY - 1)), previousElements];
      futureRef.current = [];
      setElements(nextElements);
      setHistoryTick((t) => t + 1);
    },
    []
  );

  /** Convenience update from current state that automatically records undo step. */
  const applyChange = useCallback(
    (updater: (prev: DrawElement[]) => DrawElement[]) => {
      const prev = elementsRef.current;
      const next = updater(prev);
      if (next === prev) return;
      commitSnapshot(prev, next);
    },
    [commitSnapshot]
  );

  const undo = useCallback(() => {
    if (pastRef.current.length === 0) return false;
    const prev = pastRef.current[pastRef.current.length - 1];
    pastRef.current = pastRef.current.slice(0, -1);
    futureRef.current = [elementsRef.current, ...futureRef.current.slice(0, MAX_HISTORY - 1)];
    setElements(prev);
    setHistoryTick((t) => t + 1);
    return true;
  }, []);

  const redo = useCallback(() => {
    if (futureRef.current.length === 0) return false;
    const [next, ...rest] = futureRef.current;
    futureRef.current = rest;
    pastRef.current = [...pastRef.current.slice(-(MAX_HISTORY - 1)), elementsRef.current];
    setElements(next);
    setHistoryTick((t) => t + 1);
    return true;
  }, []);

  return {
    elements,
    elementsRef,
    gridEnabled,
    setGridEnabled,
    snapToGrid,
    setSnapToGrid,
    canUndo: pastRef.current.length > 0,
    canRedo: futureRef.current.length > 0,
    setLiveElements,
    commitSnapshot,
    applyChange,
    undo,
    redo,
  };
}
