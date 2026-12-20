import { useCallback, useEffect, useRef, useState } from 'react';
import { apiJson } from '../lib/apiClient';
import type {
  BrowseDirPayload,
  LoadedVaultScene,
  VaultFileEntry,
  VaultFolderEntry,
  VaultRecentEntry,
  VaultSaveStatus,
  VaultTreePayload,
} from '../types/vault';

const EMPTY_LUMINA_SCENE = JSON.stringify(
  {
    type: 'lumina-draw',
    version: 2,
    elements: [],
  },
  null,
  2
);

export const STUDIO_3D_VAULT_FOLDER = '3D Studio';

function createDefault3DSceneJson(name: string): string {
  return JSON.stringify(
    {
      format: 'lumina-3d-canvas',
      version: 3,
      scene: {
        name,
        env: {
          backdrop: 'auto',
          lighting: 'studio',
          exposure: 1.0,
          stageStyle: 'shadow',
          showGrid: true,
          showFloor: true,
          showWireframe: false,
          snapToGrid: false,
          autoSpin: false,
          motionPlaying: true,
          bloomEnabled: true,
          bloomStrength: 0.32,
          bloomThreshold: 1.05,
          cameraMode: 'perspective',
          cameraFov: 38,
          fogEnabled: false,
          fogDensity: 0.045,
          envMapPreset: 'studio',
          shadingMode: 'rendered',
          timelineDuration: 5,
        },
        objects: [
          {
            id: `obj-${Date.now().toString(36)}-1`,
            kind: 'text',
            name: '3D Title',
            text: 'LUMINA',
            uppercase: true,
            fontId: 'geometric',
            color: '#F8FAFC',
            gradientColor: '#CBD5E1',
            gradientAngle: 165,
            sideColor: '#2563EB',
            finish: 'gloss',
            metalness: 0.14,
            roughness: 0.11,
            clearcoat: 1.0,
            emissiveIntensity: 0,
            position: [0, 0.72, 0],
            rotation: [0, 0, 0],
            scale: [1, 1, 1],
            depth: 0.42,
            bevelThickness: 0.055,
            bevelSize: 0.032,
            bevelSegments: 4,
            letterSpacing: 0.08,
            visible: true,
            locked: false,
          },
          {
            id: `obj-${Date.now().toString(36)}-2`,
            kind: 'emblem',
            name: 'Prism Emblem',
            emblemId: 'prism',
            color: '#38BDF8',
            gradientColor: '#4F46E5',
            gradientAngle: 135,
            sideColor: '#93C5FD',
            finish: 'gloss',
            metalness: 0.14,
            roughness: 0.11,
            clearcoat: 1.0,
            emissiveIntensity: 0,
            position: [0, 2.05, 0.08],
            rotation: [0, 0, 0],
            scale: [0.95, 0.95, 1],
            depth: 0.34,
            bevelThickness: 0.055,
            bevelSize: 0.032,
            bevelSegments: 4,
            visible: true,
            locked: false,
          },
        ],
      },
    },
    null,
    2
  );
}

const NATURAL_COLLATOR = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: 'base',
});

function compareVaultFiles(a: VaultFileEntry, b: VaultFileEntry): number {
  const folderCmp = NATURAL_COLLATOR.compare(a.folder || '', b.folder || '');
  if (folderCmp !== 0) return folderCmp;
  const nameCmp = NATURAL_COLLATOR.compare(a.displayName || a.name, b.displayName || b.name);
  if (nameCmp !== 0) return nameCmp;
  return NATURAL_COLLATOR.compare(a.relativePath, b.relativePath);
}

function buildUpdatedRecentFiles(
  prev: VaultRecentEntry[],
  file: VaultFileEntry,
  vaultRoot: string
): VaultRecentEntry[] {
  const inActiveVault = Boolean(vaultRoot) && file.absPath.startsWith(vaultRoot);
  const folderLabel = file.folder || vaultRoot.split(/[\\/]/).filter(Boolean).pop() || 'Vault';
  const entry: VaultRecentEntry = {
    absPath: file.absPath,
    relativePath: inActiveVault ? file.relativePath : null,
    name: file.name,
    displayName: file.displayName,
    folderLabel,
    format: file.format,
    openedAt: Date.now(),
    inActiveVault,
  };
  return [entry, ...prev.filter((r) => r.absPath !== file.absPath)].slice(0, 18);
}

function patchVaultTreeWithFile(
  prev: VaultTreePayload | null,
  file: VaultFileEntry,
  options?: { isNew?: boolean; totalFiles?: number; folders?: VaultFolderEntry[] }
): VaultTreePayload | null {
  if (!prev) return prev;
  const inActiveVault =
    Boolean(prev.vaultRoot) &&
    (file.absPath === prev.vaultRoot ||
      file.absPath.startsWith(`${prev.vaultRoot}/`) ||
      file.absPath.startsWith(`${prev.vaultRoot}\\`));

  let nextFiles = prev.files;
  if (inActiveVault) {
    const existingIdx = prev.files.findIndex(
      (f) => f.relativePath === file.relativePath || f.absPath === file.absPath
    );
    if (existingIdx >= 0) {
      nextFiles = prev.files.slice();
      nextFiles[existingIdx] = { ...prev.files[existingIdx], ...file };
    } else if (options?.isNew || !prev.truncated) {
      // Binary-insert in stable natural alphanumeric order so the sidebar NEVER jumps!
      nextFiles = prev.files.slice();
      let lo = 0;
      let hi = nextFiles.length;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (compareVaultFiles(nextFiles[mid], file) < 0) lo = mid + 1;
        else hi = mid;
      }
      nextFiles.splice(lo, 0, file);
    }
  }

  return {
    ...prev,
    folders: options?.folders ?? prev.folders,
    files: nextFiles,
    totalFiles: options?.totalFiles ?? prev.totalFiles ?? nextFiles.length,
    recentFiles: buildUpdatedRecentFiles(prev.recentFiles, file, prev.vaultRoot),
  };
}

export function useDrawingVault(onError?: (msg: string) => void) {
  const [vaultTree, setVaultTree] = useState<VaultTreePayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [activeFile, setActiveFile] = useState<VaultFileEntry | null>(null);
  const [loadedScene, setLoadedScene] = useState<LoadedVaultScene | null>(null);
  const [saveStatus, setSaveStatus] = useState<VaultSaveStatus>('unsaved');
  const loadCounterRef = useRef(0);
  const activeFileRef = useRef<VaultFileEntry | null>(null);
  activeFileRef.current = activeFile;

  // Dedicated 3D Studio vault tracking (shares the same vaultTree)
  const [active3DFile, setActive3DFile] = useState<VaultFileEntry | null>(null);
  const [loaded3DScene, setLoaded3DScene] = useState<LoadedVaultScene | null>(null);
  const [save3DStatus, setSave3DStatus] = useState<VaultSaveStatus>('unsaved');
  const load3DCounterRef = useRef(0);
  const active3DFileRef = useRef<VaultFileEntry | null>(null);
  active3DFileRef.current = active3DFile;

  const reportErr = useCallback(
    (err: unknown, fallback: string) => {
      const message = err instanceof Error ? err.message : fallback;
      onError?.(message);
      return message;
    },
    [onError]
  );

  const refreshTree = useCallback(
    async (force = false): Promise<VaultTreePayload | null> => {
      setLoading(true);
      try {
        const url = force ? '/api/vault/tree?force=1' : '/api/vault/tree';
        const tree = await apiJson<VaultTreePayload>(url);
        setVaultTree(tree);
        return tree;
      } catch (err) {
        reportErr(err, 'Unable to read drawing vault.');
        return null;
      } finally {
        setLoading(false);
      }
    },
    [reportErr]
  );

  useEffect(() => {
    void refreshTree(false);
  }, [refreshTree]);

  const openFile = useCallback(
    async (target: { relativePath?: string; absPath?: string }): Promise<LoadedVaultScene | null> => {
      try {
        const params = new URLSearchParams();
        if (target.relativePath) params.set('path', target.relativePath);
        if (target.absPath) params.set('absPath', target.absPath);
        const res = await apiJson<{ file: VaultFileEntry; content: string }>(
          `/api/vault/file?${params.toString()}`
        );
        loadCounterRef.current += 1;
        const payload: LoadedVaultScene = {
          file: res.file,
          content: res.content,
          version: loadCounterRef.current,
        };
        setActiveFile(res.file);
        setLoadedScene(payload);
        setSaveStatus('saved');
        // Update tree & recentFiles in-place (O(1), zero disk rescan, zero sidebar jump)
        setVaultTree((prev) => patchVaultTreeWithFile(prev, res.file));
        return payload;
      } catch (err) {
        reportErr(err, 'Unable to open drawing file.');
        return null;
      }
    },
    [reportErr]
  );

  const saveFile = useCallback(
    async (params: {
      content: string;
      relativePath?: string;
      absPath?: string;
      folder?: string;
      name?: string;
      overwrite?: boolean;
      makeActive?: boolean;
    }): Promise<VaultFileEntry | null> => {
      const targetAbsAtStart = params.absPath ?? activeFileRef.current?.absPath ?? null;
      setSaveStatus('saving');
      try {
        const res = await apiJson<{
          file: VaultFileEntry;
          isNew?: boolean;
          totalFiles?: number;
          folders?: VaultFolderEntry[];
        }>('/api/vault/file', {
          method: 'POST',
          body: JSON.stringify({
            relativePath: params.relativePath,
            absPath: params.absPath,
            folder: params.folder,
            name: params.name,
            content: params.content,
            overwrite: params.overwrite ?? false,
          }),
        });
        // O(1) incremental patch — NEVER replaces the entire tree or re-sorts files!
        setVaultTree((prev) =>
          patchVaultTreeWithFile(prev, res.file, {
            isNew: res.isNew,
            totalFiles: res.totalFiles,
            folders: res.folders,
          })
        );
        const currentAbs = activeFileRef.current?.absPath ?? null;
        if (params.makeActive !== false) {
          // Only update activeFile if this is a brand-new file or still the active file
          if (!targetAbsAtStart || !currentAbs || currentAbs === targetAbsAtStart) {
            setActiveFile((prev) => {
              if (
                prev &&
                prev.absPath === res.file.absPath &&
                prev.relativePath === res.file.relativePath &&
                prev.displayName === res.file.displayName &&
                prev.sizeBytes === res.file.sizeBytes &&
                prev.elementCount === res.file.elementCount &&
                prev.updatedAt === res.file.updatedAt
              ) {
                return prev;
              }
              return res.file;
            });
          }
        }
        setSaveStatus('saved');
        return res.file;
      } catch (err) {
        setSaveStatus('dirty');
        reportErr(err, 'Unable to save drawing.');
        return null;
      }
    },
    [reportErr]
  );

  const createNewDrawing = useCallback(
    async (
      name = 'Untitled Diagram',
      folder = '',
      initialContent = EMPTY_LUMINA_SCENE
    ): Promise<LoadedVaultScene | null> => {
      const saved = await saveFile({
        name,
        folder,
        content: initialContent,
        overwrite: false,
        makeActive: true,
      });
      if (!saved) return null;
      loadCounterRef.current += 1;
      const payload: LoadedVaultScene = {
        file: saved,
        content: initialContent,
        version: loadCounterRef.current,
      };
      setLoadedScene(payload);
      setSaveStatus('saved');
      return payload;
    },
    [saveFile]
  );

  const importExcalidrawContent = useCallback(
    async (fileName: string, rawContent: string, folder = ''): Promise<LoadedVaultScene | null> => {
      const cleanName = fileName.trim() || 'Imported Diagram.excalidraw';
      const saved = await saveFile({
        name: cleanName,
        folder,
        content: rawContent,
        overwrite: false,
        makeActive: true,
      });
      if (!saved) return null;
      loadCounterRef.current += 1;
      const payload: LoadedVaultScene = {
        file: saved,
        content: rawContent,
        version: loadCounterRef.current,
      };
      setLoadedScene(payload);
      setSaveStatus('saved');
      return payload;
    },
    [saveFile]
  );

  // ------------------------------------------------------------------
  // 3D Studio Vault Operations (.lumina3d.json inside local vault)
  // ------------------------------------------------------------------
  const open3DFile = useCallback(
    async (target: { relativePath?: string; absPath?: string }): Promise<LoadedVaultScene | null> => {
      try {
        const params = new URLSearchParams();
        if (target.relativePath) params.set('path', target.relativePath);
        if (target.absPath) params.set('absPath', target.absPath);
        const res = await apiJson<{ file: VaultFileEntry; content: string }>(
          `/api/vault/file?${params.toString()}`
        );
        load3DCounterRef.current += 1;
        const payload: LoadedVaultScene = {
          file: res.file,
          content: res.content,
          version: load3DCounterRef.current,
        };
        setActive3DFile(res.file);
        setLoaded3DScene(payload);
        setSave3DStatus('saved');
        setVaultTree((prev) => patchVaultTreeWithFile(prev, res.file));
        return payload;
      } catch (err) {
        reportErr(err, 'Unable to open 3D Studio project.');
        return null;
      }
    },
    [reportErr]
  );

  const save3DFile = useCallback(
    async (params: {
      content: string;
      relativePath?: string;
      absPath?: string;
      folder?: string;
      name?: string;
      overwrite?: boolean;
      makeActive?: boolean;
    }): Promise<VaultFileEntry | null> => {
      const targetAbsAtStart = params.absPath ?? active3DFileRef.current?.absPath ?? null;
      setSave3DStatus('saving');
      try {
        const res = await apiJson<{
          file: VaultFileEntry;
          isNew?: boolean;
          totalFiles?: number;
          folders?: VaultFolderEntry[];
        }>('/api/vault/file', {
          method: 'POST',
          body: JSON.stringify({
            relativePath: params.relativePath,
            absPath: params.absPath,
            folder: params.folder ?? (params.absPath || params.relativePath ? undefined : STUDIO_3D_VAULT_FOLDER),
            name: params.name,
            content: params.content,
            overwrite: params.overwrite ?? false,
          }),
        });
        setVaultTree((prev) =>
          patchVaultTreeWithFile(prev, res.file, {
            isNew: res.isNew,
            totalFiles: res.totalFiles,
            folders: res.folders,
          })
        );
        const currentAbs = active3DFileRef.current?.absPath ?? null;
        if (params.makeActive !== false) {
          if (!targetAbsAtStart || !currentAbs || currentAbs === targetAbsAtStart) {
            setActive3DFile((prev) => {
              if (
                prev &&
                prev.absPath === res.file.absPath &&
                prev.relativePath === res.file.relativePath &&
                prev.displayName === res.file.displayName &&
                prev.sizeBytes === res.file.sizeBytes &&
                prev.elementCount === res.file.elementCount &&
                prev.updatedAt === res.file.updatedAt &&
                prev.thumbnail === res.file.thumbnail
              ) {
                return prev;
              }
              return res.file;
            });
          }
        }
        setSave3DStatus('saved');
        return res.file;
      } catch (err) {
        setSave3DStatus('dirty');
        reportErr(err, 'Unable to save 3D Studio project.');
        return null;
      }
    },
    [reportErr]
  );

  const createNew3DScene = useCallback(
    async (
      name = 'Untitled 3D Scene',
      folder = STUDIO_3D_VAULT_FOLDER,
      initialContent?: string
    ): Promise<LoadedVaultScene | null> => {
      const cleanName = name.trim() || 'Untitled 3D Scene';
      const content = initialContent ?? createDefault3DSceneJson(cleanName);
      const saved = await save3DFile({
        name: cleanName,
        folder,
        content,
        overwrite: false,
        makeActive: true,
      });
      if (!saved) return null;
      load3DCounterRef.current += 1;
      const payload: LoadedVaultScene = {
        file: saved,
        content,
        version: load3DCounterRef.current,
      };
      setLoaded3DScene(payload);
      setSave3DStatus('saved');
      return payload;
    },
    [save3DFile]
  );

  const import3DContent = useCallback(
    async (
      fileName: string,
      rawContent: string,
      folder = STUDIO_3D_VAULT_FOLDER
    ): Promise<LoadedVaultScene | null> => {
      const base = fileName.trim().replace(/\.lumina3d\.json$/i, '').replace(/\.json$/i, '') || 'Imported 3D Scene';
      const saved = await save3DFile({
        name: `${base}.lumina3d.json`,
        folder,
        content: rawContent,
        overwrite: false,
        makeActive: true,
      });
      if (!saved) return null;
      load3DCounterRef.current += 1;
      const payload: LoadedVaultScene = {
        file: saved,
        content: rawContent,
        version: load3DCounterRef.current,
      };
      setLoaded3DScene(payload);
      setSave3DStatus('saved');
      return payload;
    },
    [save3DFile]
  );

  const createFolder = useCallback(
    async (folderPath: string): Promise<string | null> => {
      try {
        const res = await apiJson<{ relativePath: string; tree: VaultTreePayload }>(
          '/api/vault/folder',
          {
            method: 'POST',
            body: JSON.stringify({ folderPath }),
          }
        );
        setVaultTree(res.tree);
        return res.relativePath;
      } catch (err) {
        reportErr(err, 'Unable to create folder.');
        return null;
      }
    },
    [reportErr]
  );

  const renameEntry = useCallback(
    async (fromPath: string, newName: string): Promise<boolean> => {
      try {
        const res = await apiJson<{
          newRelativePath: string;
          newAbsPath: string;
          tree: VaultTreePayload;
        }>('/api/vault/rename', {
          method: 'POST',
          body: JSON.stringify({ fromPath, newName }),
        });
        setVaultTree(res.tree);
        const syncRenamed = (prev: VaultFileEntry | null): VaultFileEntry | null => {
          if (!prev) return prev;
          if (prev.relativePath === fromPath) {
            const matched = res.tree.files.find((f) => f.relativePath === res.newRelativePath);
            return matched ?? { ...prev, relativePath: res.newRelativePath, absPath: res.newAbsPath };
          }
          if (prev.relativePath.startsWith(`${fromPath}/`)) {
            const updatedRel = `${res.newRelativePath}${prev.relativePath.slice(fromPath.length)}`;
            const matched = res.tree.files.find((f) => f.relativePath === updatedRel);
            return matched ?? prev;
          }
          return prev;
        };
        setActiveFile(syncRenamed);
        setActive3DFile(syncRenamed);
        return true;
      } catch (err) {
        reportErr(err, 'Unable to rename item.');
        return false;
      }
    },
    [reportErr]
  );

  const moveEntry = useCallback(
    async (params: {
      fromPath?: string;
      fromAbsPath?: string;
      targetFolder?: string;
      destinationDir?: string;
      mode?: 'move' | 'copy';
    }): Promise<{
      newRelativePath: string | null;
      newAbsPath: string;
      inActiveVault: boolean;
      isDirectory?: boolean;
    } | null> => {
      try {
        const res = await apiJson<{
          newRelativePath: string | null;
          newAbsPath: string;
          inActiveVault: boolean;
          isDirectory?: boolean;
          tree: VaultTreePayload;
        }>('/api/vault/move', {
          method: 'POST',
          body: JSON.stringify(params),
        });
        setVaultTree(res.tree);
        if (params.mode !== 'copy') {
          setActiveFile((prev) => {
            if (!prev) return prev;
            if (params.fromPath && prev.relativePath.startsWith(`${params.fromPath}/`)) {
              if (res.inActiveVault && res.newRelativePath) {
                const updatedRel = `${res.newRelativePath}${prev.relativePath.slice(params.fromPath.length)}`;
                const matched = res.tree.files.find((f) => f.relativePath === updatedRel);
                return matched ?? { ...prev, relativePath: updatedRel, folder: updatedRel.includes('/') ? updatedRel.slice(0, updatedRel.lastIndexOf('/')) : '' };
              }
              return prev;
            }
            const isSame =
              (params.fromPath && prev.relativePath === params.fromPath) ||
              (params.fromAbsPath && prev.absPath === params.fromAbsPath);
            if (!isSame) return prev;
            if (res.inActiveVault && res.newRelativePath) {
              const matched = res.tree.files.find((f) => f.relativePath === res.newRelativePath);
              return matched ?? { ...prev, relativePath: res.newRelativePath, absPath: res.newAbsPath };
            }
            return {
              ...prev,
              relativePath: prev.name,
              absPath: res.newAbsPath,
              folder: '',
            };
          });
        }
        return {
          newRelativePath: res.newRelativePath,
          newAbsPath: res.newAbsPath,
          inActiveVault: res.inActiveVault,
          isDirectory: res.isDirectory,
        };
      } catch (err) {
        reportErr(err, 'Unable to move item.');
        return null;
      }
    },
    [reportErr]
  );

  const deleteEntry = useCallback(
    async (relativePath: string): Promise<boolean> => {
      try {
        const res = await apiJson<{ deleted: boolean; tree: VaultTreePayload }>(
          '/api/vault/file',
          {
            method: 'DELETE',
            body: JSON.stringify({ relativePath }),
          }
        );
        setVaultTree(res.tree);
        const clearIfDeleted = (prev: VaultFileEntry | null): VaultFileEntry | null => {
          if (!prev) return prev;
          if (prev.relativePath === relativePath || prev.relativePath.startsWith(`${relativePath}/`)) {
            return null;
          }
          return prev;
        };
        setActiveFile(clearIfDeleted);
        setActive3DFile(clearIfDeleted);
        return res.deleted;
      } catch (err) {
        reportErr(err, 'Unable to delete item.');
        return false;
      }
    },
    [reportErr]
  );

  const bulkDeleteEntries = useCallback(
    async (paths: string[]): Promise<number> => {
      if (paths.length === 0) return 0;
      try {
        const res = await apiJson<{
          deletedCount: number;
          deletedPaths: string[];
          errors: string[];
          tree: VaultTreePayload;
        }>('/api/vault/bulk-delete', {
          method: 'POST',
          body: JSON.stringify({ paths }),
        });
        setVaultTree(res.tree);
        const clearBulk = (prev: VaultFileEntry | null): VaultFileEntry | null => {
          if (!prev) return prev;
          const wasDeleted = res.deletedPaths.some(
            (rel) => prev.relativePath === rel || prev.relativePath.startsWith(`${rel}/`)
          );
          return wasDeleted ? null : prev;
        };
        setActiveFile(clearBulk);
        setActive3DFile(clearBulk);
        if (res.errors.length > 0) {
          onError?.(res.errors[0]);
        }
        return res.deletedCount;
      } catch (err) {
        reportErr(err, 'Unable to delete selected items.');
        return 0;
      }
    },
    [onError, reportErr]
  );

  const bulkMoveEntries = useCallback(
    async (params: {
      paths: string[];
      targetFolder?: string;
      destinationDir?: string;
      mode?: 'move' | 'copy';
    }): Promise<number> => {
      if (params.paths.length === 0) return 0;
      try {
        const res = await apiJson<{
          movedCount: number;
          movedItems: Array<{ fromPath: string; newRelativePath: string | null; newAbsPath: string }>;
          errors: string[];
          tree: VaultTreePayload;
        }>('/api/vault/bulk-move', {
          method: 'POST',
          body: JSON.stringify(params),
        });
        setVaultTree(res.tree);
        if (params.mode !== 'copy') {
          setActiveFile((prev) => {
            if (!prev) return prev;
            for (const item of res.movedItems) {
              if (prev.relativePath === item.fromPath && item.newRelativePath) {
                const matched = res.tree.files.find((f) => f.relativePath === item.newRelativePath);
                return matched ?? { ...prev, relativePath: item.newRelativePath, absPath: item.newAbsPath };
              }
              if (prev.relativePath.startsWith(`${item.fromPath}/`) && item.newRelativePath) {
                const updatedRel = `${item.newRelativePath}${prev.relativePath.slice(item.fromPath.length)}`;
                const matched = res.tree.files.find((f) => f.relativePath === updatedRel);
                return matched ?? { ...prev, relativePath: updatedRel };
              }
            }
            return prev;
          });
        }
        if (res.errors.length > 0) {
          onError?.(res.errors[0]);
        }
        return res.movedCount;
      } catch (err) {
        reportErr(err, 'Unable to move selected items.');
        return 0;
      }
    },
    [onError, reportErr]
  );

  const switchVaultRoot = useCallback(
    async (vaultPath: string, createIfMissing = true): Promise<VaultTreePayload | null> => {
      setLoading(true);
      try {
        const tree = await apiJson<VaultTreePayload>('/api/vault/root', {
          method: 'POST',
          body: JSON.stringify({ vaultPath, createIfMissing }),
        });
        setVaultTree(tree);
        return tree;
      } catch (err) {
        reportErr(err, 'Unable to switch vault directory.');
        return null;
      } finally {
        setLoading(false);
      }
    },
    [reportErr]
  );

  const browseDirectories = useCallback(
    async (dirPath?: string): Promise<BrowseDirPayload | null> => {
      try {
        return await apiJson<BrowseDirPayload>('/api/vault/browse-dirs', {
          method: 'POST',
          body: JSON.stringify({ dirPath }),
        });
      } catch (err) {
        reportErr(err, 'Unable to browse folders.');
        return null;
      }
    },
    [reportErr]
  );

  const pickVaultFolder = useCallback(
    async (initialDir?: string): Promise<string | null> => {
      try {
        const res = await apiJson<{ path: string | null; canceled: boolean }>(
          '/api/vault/pick-folder',
          {
            method: 'POST',
            body: JSON.stringify({ initialDir }),
          }
        );
        return res && !res.canceled && res.path ? res.path : null;
      } catch (err) {
        reportErr(err, 'Unable to open folder picker.');
        return null;
      }
    },
    [reportErr]
  );

  const markDirty = useCallback(() => {
    setSaveStatus((prev) => (prev === 'saving' ? prev : 'dirty'));
  }, []);

  const mark3DDirty = useCallback(() => {
    setSave3DStatus((prev) => (prev === 'saving' ? prev : 'dirty'));
  }, []);

  return {
    vaultTree,
    loading,
    activeFile,
    setActiveFile,
    loadedScene,
    saveStatus,
    setSaveStatus,
    markDirty,
    active3DFile,
    setActive3DFile,
    loaded3DScene,
    save3DStatus,
    setSave3DStatus,
    mark3DDirty,
    refreshTree,
    openFile,
    saveFile,
    createNewDrawing,
    importExcalidrawContent,
    open3DFile,
    save3DFile,
    createNew3DScene,
    import3DContent,
    createFolder,
    renameEntry,
    moveEntry,
    deleteEntry,
    bulkDeleteEntries,
    bulkMoveEntries,
    switchVaultRoot,
    browseDirectories,
    pickVaultFolder,
  };
}
