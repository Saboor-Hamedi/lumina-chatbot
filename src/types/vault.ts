export interface VaultFolderEntry {
  relativePath: string;
  name: string;
  parentFolder: string;
  fileCount: number;
}

export interface VaultPreviewPrimitive {
  type: 'rect' | 'ellipse' | 'diamond' | 'frame' | 'sticky' | 'card' | 'line' | 'text';
  x: number;
  y: number;
  w: number;
  h: number;
  stroke?: string;
  bg?: string;
  pts?: [number, number][];
}

export interface VaultScenePreview {
  minX: number;
  minY: number;
  width: number;
  height: number;
  items: VaultPreviewPrimitive[];
}

export interface VaultFileEntry {
  relativePath: string;
  absPath: string;
  name: string;
  displayName: string;
  folder: string;
  extension: string;
  format: 'lumina' | 'excalidraw' | 'lumina3d';
  sizeBytes: number;
  updatedAt: number;
  elementCount?: number;
  frameCount?: number;
  preview?: VaultScenePreview;
  thumbnail?: string;
}

export interface VaultRecentEntry {
  absPath: string;
  relativePath: string | null;
  name: string;
  displayName: string;
  folderLabel: string;
  format: 'lumina' | 'excalidraw' | 'lumina3d';
  openedAt: number;
  inActiveVault: boolean;
}

export interface VaultTreePayload {
  vaultRoot: string;
  defaultVaultRoot: string;
  displayRoot: string;
  recentVaults: string[];
  recentFiles: VaultRecentEntry[];
  folders: VaultFolderEntry[];
  files: VaultFileEntry[];
  totalFiles?: number;
  truncated?: boolean;
}

export interface VaultFilesPagePayload {
  folder: string | null;
  query: string;
  offset: number;
  limit: number;
  total: number;
  hasMore: boolean;
  files: VaultFileEntry[];
}

export interface VaultPreviewItemPayload {
  elementCount?: number;
  frameCount?: number;
  preview?: VaultScenePreview;
}

export interface BrowseDirPayload {
  currentPath: string;
  parentPath: string | null;
  shortcuts: { label: string; path: string }[];
  directories: { name: string; path: string }[];
}

export interface LoadedVaultScene {
  file: VaultFileEntry;
  content: string;
  version: number;
}

export type VaultSaveStatus = 'saved' | 'saving' | 'dirty' | 'unsaved';

export interface VaultSnapshotMeta {
  id: string;
  label: string;
  source: 'manual' | 'auto' | 'restore-backup';
  createdAt: number;
  elementCount: number;
  frameCount: number;
  preview?: VaultScenePreview;
}

