import { useCallback, useEffect, useRef, useState } from 'react';
import { apiJson } from '../lib/apiClient';
import type {
  BrowseDirPayload,
  LoadedVaultScene,
  VaultFileEntry,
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

export function useDrawingVault(onError?: (msg: string) => void) {
  const [vaultTree, setVaultTree] = useState<VaultTreePayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [activeFile, setActiveFile] = useState<VaultFileEntry | null>(null);
  const [loadedScene, setLoadedScene] = useState<LoadedVaultScene | null>(null);
  const [saveStatus, setSaveStatus] = useState<VaultSaveStatus>('unsaved');
  const loadCounterRef = useRef(0);

  const reportErr = useCallback(
    (err: unknown, fallback: string) => {
      const message = err instanceof Error ? err.message : fallback;
      onError?.(message);
      return message;
    },
    [onError]
  );

  const refreshTree = useCallback(async (): Promise<VaultTreePayload | null> => {
    setLoading(true);
    try {
      const tree = await apiJson<VaultTreePayload>('/api/vault/tree');
      setVaultTree(tree);
      return tree;
    } catch (err) {
      reportErr(err, 'Unable to read drawing vault.');
      return null;
    } finally {
      setLoading(false);
    }
  }, [reportErr]);

  useEffect(() => {
    void refreshTree();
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
        // Refresh tree silently so recentFiles updates immediately
        void apiJson<VaultTreePayload>('/api/vault/tree')
          .then((t) => setVaultTree(t))
          .catch(() => {});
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
      setSaveStatus('saving');
      try {
        const res = await apiJson<{ file: VaultFileEntry; tree: VaultTreePayload }>(
          '/api/vault/file',
          {
            method: 'POST',
            body: JSON.stringify({
              relativePath: params.relativePath,
              absPath: params.absPath,
              folder: params.folder,
              name: params.name,
              content: params.content,
              overwrite: params.overwrite ?? false,
            }),
          }
        );
        setVaultTree(res.tree);
        if (params.makeActive !== false) {
          setActiveFile(res.file);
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
    async (name = 'Untitled Diagram', folder = '', initialContent = EMPTY_LUMINA_SCENE): Promise<LoadedVaultScene | null> => {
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
      return payload;
    },
    [saveFile]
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
        setActiveFile((prev) => {
          if (!prev) return prev;
          if (prev.relativePath === fromPath) {
            const matched = res.tree.files.find((f) => f.relativePath === res.newRelativePath);
            return matched ?? { ...prev, relativePath: res.newRelativePath, absPath: res.newAbsPath };
          }
          // If a parent folder was renamed, update activeFile path seamlessly
          if (prev.relativePath.startsWith(`${fromPath}/`)) {
            const updatedRel = `${res.newRelativePath}${prev.relativePath.slice(fromPath.length)}`;
            const matched = res.tree.files.find((f) => f.relativePath === updatedRel);
            return matched ?? prev;
          }
          return prev;
        });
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
    } | null> => {
      try {
        const res = await apiJson<{
          newRelativePath: string | null;
          newAbsPath: string;
          inActiveVault: boolean;
          tree: VaultTreePayload;
        }>('/api/vault/move', {
          method: 'POST',
          body: JSON.stringify(params),
        });
        setVaultTree(res.tree);
        if (params.mode !== 'copy') {
          setActiveFile((prev) => {
            if (!prev) return prev;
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
        };
      } catch (err) {
        reportErr(err, 'Unable to move drawing.');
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
        setActiveFile((prev) => {
          if (!prev) return prev;
          if (prev.relativePath === relativePath || prev.relativePath.startsWith(`${relativePath}/`)) {
            return null;
          }
          return prev;
        });
        return res.deleted;
      } catch (err) {
        reportErr(err, 'Unable to delete item.');
        return false;
      }
    },
    [reportErr]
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

  const markDirty = useCallback(() => {
    setSaveStatus((prev) => (prev === 'saving' ? prev : 'dirty'));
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
    refreshTree,
    openFile,
    saveFile,
    createNewDrawing,
    importExcalidrawContent,
    createFolder,
    renameEntry,
    moveEntry,
    deleteEntry,
    switchVaultRoot,
    browseDirectories,
  };
}
