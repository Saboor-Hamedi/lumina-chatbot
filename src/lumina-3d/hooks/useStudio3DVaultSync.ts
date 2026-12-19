import { useCallback, useEffect, useRef } from 'react';
import type { Lumina3DCanvasEngine } from '../engine/canvas3dEngine';
import type { Scene3DDocument } from '../sceneTypes';
import { sanitizeSceneDocument } from '../sceneValidation';
import { downloadBlob, type InlineTextEditState, slugify } from '../utils/workspaceHelpers';
import type { LoadedVaultScene, VaultFileEntry } from '../../types/vault';

export interface UseStudio3DVaultSyncArgs {
  doc: Scene3DDocument;
  docRef: React.MutableRefObject<Scene3DDocument>;
  engineRef: React.MutableRefObject<Lumina3DCanvasEngine | null>;
  activeVaultFile: VaultFileEntry | null;
  loadedVaultScene: LoadedVaultScene | null;
  onMarkVaultDirty?: () => void;
  onSaveToVault?: (
    content: string,
    fallbackName?: string,
    targetAbsPath?: string
  ) => Promise<void> | void;
  flushVaultSaveRef?: React.MutableRefObject<(() => Promise<void>) | null>;
  onNotify?: (title: string, description: string, variant?: 'info' | 'warning' | 'error') => void;
  setDoc: React.Dispatch<React.SetStateAction<Scene3DDocument>>;
  setHistory: React.Dispatch<React.SetStateAction<Scene3DDocument[]>>;
  setFuture: React.Dispatch<React.SetStateAction<Scene3DDocument[]>>;
  setSelectedIds: React.Dispatch<React.SetStateAction<string[]>>;
  setInlineTextEdit: React.Dispatch<React.SetStateAction<InlineTextEditState | null>>;
  setRenamingScene: React.Dispatch<React.SetStateAction<boolean>>;
  scheduleVaultAutoSaveRef: React.MutableRefObject<() => void>;
}

export function useStudio3DVaultSync({
  doc,
  docRef,
  engineRef,
  activeVaultFile,
  loadedVaultScene,
  onMarkVaultDirty,
  onSaveToVault,
  flushVaultSaveRef,
  onNotify,
  setDoc,
  setHistory,
  setFuture,
  setSelectedIds,
  setInlineTextEdit,
  setRenamingScene,
  scheduleVaultAutoSaveRef,
}: UseStudio3DVaultSyncArgs) {
  const loadedFontFamiliesRef = useRef<Set<string>>(new Set());
  const vaultSaveTimerRef = useRef<number | null>(null);
  const pendingVaultSaveRef = useRef<boolean>(false);
  const isHydratingVaultRef = useRef<boolean>(false);
  const activeVaultFileRef = useRef<VaultFileEntry | null>(activeVaultFile);
  activeVaultFileRef.current = activeVaultFile;
  const lastLoadedVaultVersionRef = useRef<number>(0);

  const serializeScenePayload = useCallback(
    (scene: Scene3DDocument): string => {
      const liveThumb = engineRef.current?.captureThumbnailDataUrl(160, 100);
      const sceneWithThumb: Scene3DDocument = liveThumb
        ? { ...scene, thumbnail: liveThumb }
        : scene;
      return JSON.stringify(
        { format: 'lumina-3d-canvas', version: 3, scene: sceneWithThumb },
        null,
        2
      );
    },
    [engineRef]
  );

  const flushVaultSaveNow = useCallback(async () => {
    if (vaultSaveTimerRef.current !== null) {
      window.clearTimeout(vaultSaveTimerRef.current);
      vaultSaveTimerRef.current = null;
    }
    if (!pendingVaultSaveRef.current || !onSaveToVault || !activeVaultFileRef.current) return;
    pendingVaultSaveRef.current = false;
    const targetAbs = activeVaultFileRef.current.absPath;
    const current = docRef.current;
    await onSaveToVault(serializeScenePayload(current), current.name, targetAbs);
  }, [docRef, onSaveToVault, serializeScenePayload]);

  useEffect(() => {
    if (!flushVaultSaveRef) return;
    flushVaultSaveRef.current = flushVaultSaveNow;
    return () => {
      if (flushVaultSaveRef.current === flushVaultSaveNow) {
        flushVaultSaveRef.current = null;
      }
    };
  }, [flushVaultSaveNow, flushVaultSaveRef]);

  useEffect(() => {
    return () => {
      if (vaultSaveTimerRef.current !== null) {
        window.clearTimeout(vaultSaveTimerRef.current);
      }
    };
  }, []);

  const scheduleVaultAutoSave = useCallback(() => {
    if (isHydratingVaultRef.current || !onSaveToVault || !activeVaultFileRef.current) return;
    pendingVaultSaveRef.current = true;
    onMarkVaultDirty?.();
    if (vaultSaveTimerRef.current !== null) {
      window.clearTimeout(vaultSaveTimerRef.current);
    }
    const targetAbs = activeVaultFileRef.current.absPath;
    vaultSaveTimerRef.current = window.setTimeout(() => {
      vaultSaveTimerRef.current = null;
      if (!pendingVaultSaveRef.current) return;
      pendingVaultSaveRef.current = false;
      const current = docRef.current;
      void onSaveToVault(serializeScenePayload(current), current.name, targetAbs);
    }, 850);
  }, [docRef, onMarkVaultDirty, onSaveToVault, serializeScenePayload]);

  scheduleVaultAutoSaveRef.current = scheduleVaultAutoSave;

  const handleSaveToVaultNow = useCallback(async () => {
    if (!onSaveToVault) {
      const payload = serializeScenePayload(docRef.current);
      downloadBlob(
        new Blob([payload], { type: 'application/json' }),
        `${slugify(docRef.current.name)}.lumina3d.json`
      );
      return;
    }
    if (vaultSaveTimerRef.current !== null) {
      window.clearTimeout(vaultSaveTimerRef.current);
      vaultSaveTimerRef.current = null;
    }
    pendingVaultSaveRef.current = false;
    const current = docRef.current;
    const hadFile = Boolean(activeVaultFileRef.current);
    await onSaveToVault(
      serializeScenePayload(current),
      current.name,
      activeVaultFileRef.current?.absPath
    );
    if (!hadFile) {
      onNotify?.('Saved to Vault', `${current.name} added to 3D Studio vault`, 'info');
    }
  }, [docRef, onNotify, onSaveToVault, serializeScenePayload]);

  useEffect(() => {
    if (!loadedVaultScene) return;
    if (loadedVaultScene.version === lastLoadedVaultVersionRef.current) return;
    lastLoadedVaultVersionRef.current = loadedVaultScene.version;

    if (vaultSaveTimerRef.current !== null) {
      window.clearTimeout(vaultSaveTimerRef.current);
      vaultSaveTimerRef.current = null;
    }
    pendingVaultSaveRef.current = false;
    isHydratingVaultRef.current = true;
    try {
      const parsed = JSON.parse(loadedVaultScene.content);
      const fallbackName =
        loadedVaultScene.file.displayName ||
        loadedVaultScene.file.name.replace(/\.lumina3d\.json$/i, '') ||
        '3D Scene';
      const cleanDoc = sanitizeSceneDocument(parsed, fallbackName);
      cleanDoc.name = fallbackName;
      docRef.current = cleanDoc;
      setDoc(cleanDoc);
      setHistory([]);
      setFuture([]);
      setInlineTextEdit(null);
      setRenamingScene(false);
      const first =
        cleanDoc.objects.find((o) => o.kind === 'photo' || o.kind === 'text') ??
        cleanDoc.objects[0];
      setSelectedIds(first ? [first.id] : []);
      window.requestAnimationFrame(() => engineRef.current?.focusObject(null));
    } catch (err) {
      onNotify?.(
        'Unable to open 3D project',
        err instanceof Error ? err.message : 'Invalid .lumina3d.json file.',
        'error'
      );
    } finally {
      window.setTimeout(() => {
        isHydratingVaultRef.current = false;
      }, 60);
    }
  }, [
    docRef,
    engineRef,
    loadedVaultScene,
    onNotify,
    setDoc,
    setFuture,
    setHistory,
    setInlineTextEdit,
    setRenamingScene,
    setSelectedIds,
  ]);

  useEffect(() => {
    if (!activeVaultFile?.displayName) return;
    if (docRef.current.name === activeVaultFile.displayName) return;
    const next = { ...docRef.current, name: activeVaultFile.displayName };
    docRef.current = next;
    setDoc(next);
  }, [activeVaultFile?.displayName, docRef, setDoc]);

  useEffect(() => {
    const fonts = doc.customFonts;
    if (!fonts || fonts.length === 0 || typeof FontFace === 'undefined') return;
    let cancelled = false;
    const pending = fonts.filter((f) => !loadedFontFamiliesRef.current.has(f.family));
    if (pending.length === 0) return;
    void (async () => {
      let loadedAny = false;
      for (const f of pending) {
        try {
          const face = new FontFace(f.family, `url(${f.dataUrl})`);
          await face.load();
          if (cancelled) return;
          document.fonts.add(face);
          loadedFontFamiliesRef.current.add(f.family);
          loadedAny = true;
        } catch {
          // Ignore malformed font
        }
      }
      if (loadedAny && !cancelled && engineRef.current) {
        engineRef.current.invalidateTextGeometries();
        engineRef.current.syncScene(docRef.current.objects, docRef.current.env);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [doc.customFonts, docRef, engineRef]);

  return {
    loadedFontFamiliesRef,
    handleSaveToVaultNow,
  };
}
