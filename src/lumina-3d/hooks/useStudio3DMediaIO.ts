import { useCallback, useEffect, useRef, useState } from 'react';
import { createModelObject } from '../data/sceneFactories';
import { createObject3D, createPhotoObject } from '../data/sceneTemplates';
import type { Lumina3DCanvasEngine } from '../engine/canvas3dEngine';
import { readPhotoFileToDataUrl } from '../photoProcessor';
import type {
  CustomFontAsset,
  ExportFormatId,
  ExportMotionMode,
  ExportResolutionId,
  Scene3DDocument,
  SceneObject3D,
} from '../sceneTypes';
import { sanitizeSceneDocument } from '../sceneValidation';
import { summarizeScene3DForChat } from '../utils/sceneAIDirector';
import {
  downloadBlob,
  type InlineTextEditState,
  type SendToChat3DPayload,
  slugify,
} from '../utils/workspaceHelpers';
import type { LoadedVaultScene, VaultFileEntry } from '../../types/vault';
import { useStudio3DVaultSync } from './useStudio3DVaultSync';

export interface UseStudio3DMediaIOArgs {
  isActive: boolean;
  doc: Scene3DDocument;
  docRef: React.MutableRefObject<Scene3DDocument>;
  selectedIdsRef: React.MutableRefObject<string[]>;
  engineRef: React.MutableRefObject<Lumina3DCanvasEngine | null>;
  activeVaultFile: VaultFileEntry | null;
  loadedVaultScene: LoadedVaultScene | null;
  exportResolution: ExportResolutionId;
  exportFormat: ExportFormatId;
  exportTransparent: boolean;
  exportTrimAlpha: boolean;
  exportMotionMode: ExportMotionMode;
  hasSceneMotion: boolean;
  onMarkVaultDirty?: () => void;
  onSaveToVault?: (
    content: string,
    fallbackName?: string,
    targetAbsPath?: string
  ) => Promise<void> | void;
  flushVaultSaveRef?: React.MutableRefObject<(() => Promise<void>) | null>;
  onSendToDraw?: (blob: Blob, label: string) => void;
  onSendToChat?: (payload: SendToChat3DPayload) => void;
  onNotify?: (title: string, description: string, variant?: 'info' | 'warning' | 'error') => void;
  setDoc: React.Dispatch<React.SetStateAction<Scene3DDocument>>;
  setHistory: React.Dispatch<React.SetStateAction<Scene3DDocument[]>>;
  setFuture: React.Dispatch<React.SetStateAction<Scene3DDocument[]>>;
  setSelectedIds: React.Dispatch<React.SetStateAction<string[]>>;
  setInlineTextEdit: React.Dispatch<React.SetStateAction<InlineTextEditState | null>>;
  setRenamingScene: React.Dispatch<React.SetStateAction<boolean>>;
  setInspectorTab: React.Dispatch<React.SetStateAction<'style' | 'edge' | 'move'>>;
  setInspectorOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setOpenMenu: React.Dispatch<
    React.SetStateAction<null | 'canvas' | 'export' | 'shapes' | 'emblems'>
  >;
  commitDoc: (updater: (prev: Scene3DDocument) => Scene3DDocument, coalesce?: boolean) => void;
  updateObjectsByIds: (ids: string[], patch: Partial<SceneObject3D>, coalesce?: boolean) => void;
  handleAddObject: (obj: SceneObject3D, autoEditText?: boolean, keepExactPosition?: boolean) => void;
  scheduleVaultAutoSaveRef: React.MutableRefObject<() => void>;
}

export function useStudio3DMediaIO(args: UseStudio3DMediaIOArgs) {
  const {
    isActive,
    doc,
    docRef,
    selectedIdsRef,
    engineRef,
    activeVaultFile,
    loadedVaultScene,
    exportResolution,
    exportFormat,
    exportTransparent,
    exportTrimAlpha,
    exportMotionMode,
    hasSceneMotion,
    onMarkVaultDirty,
    onSaveToVault,
    flushVaultSaveRef,
    onSendToDraw,
    onSendToChat,
    onNotify,
    setDoc,
    setHistory,
    setFuture,
    setSelectedIds,
    setInlineTextEdit,
    setRenamingScene,
    setInspectorTab,
    setInspectorOpen,
    setOpenMenu,
    commitDoc,
    updateObjectsByIds,
    handleAddObject,
    scheduleVaultAutoSaveRef,
  } = args;

  const [exportBusy, setExportBusy] = useState<string | null>(null);
  const [copiedExportOk, setCopiedExportOk] = useState(false);
  const [videoProgress, setVideoProgress] = useState(0);
  const [brandPackLabel, setBrandPackLabel] = useState<string | null>(null);

  const svgInputRef = useRef<HTMLInputElement | null>(null);
  const replaceSvgTargetIdRef = useRef<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const replacePhotoTargetIdRef = useRef<string | null>(null);
  const modelInputRef = useRef<HTMLInputElement | null>(null);
  const replaceModelTargetIdRef = useRef<string | null>(null);
  const textureInputRef = useRef<HTMLInputElement | null>(null);
  const projectInputRef = useRef<HTMLInputElement | null>(null);
  const fontInputRef = useRef<HTMLInputElement | null>(null);

  const { loadedFontFamiliesRef, handleSaveToVaultNow } = useStudio3DVaultSync({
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
  });

  const handleUploadCustomFont = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      if (!/\.(ttf|otf|woff2?|TTF|OTF|WOFF2?)$/.test(file.name)) {
        onNotify?.('Unsupported font', 'Upload a .ttf, .otf, .woff, or .woff2 font file.', 'error');
        return;
      }
      if (file.size > 2_500_000) {
        onNotify?.('Font too large', 'Keep custom font files under 2.5 MB.', 'error');
        return;
      }
      const reader = new FileReader();
      reader.onload = async () => {
        const dataUrl = typeof reader.result === 'string' ? reader.result : '';
        if (!dataUrl.startsWith('data:')) return;
        const cleanLabel =
          file.name
            .replace(/\.(ttf|otf|woff2?)$/i, '')
            .replace(/[_-]+/g, ' ')
            .trim()
            .slice(0, 22) || 'Custom Font';
        const familySlug = cleanLabel.replace(/[^a-zA-Z0-9]/g, '').slice(0, 14) || 'Font';
        const family = `LuminaFont_${familySlug}_${Date.now().toString(36).slice(-4)}`;
        try {
          if (typeof FontFace !== 'undefined') {
            const face = new FontFace(family, `url(${dataUrl})`);
            await face.load();
            document.fonts.add(face);
            loadedFontFamiliesRef.current.add(family);
          }
          const newFont: CustomFontAsset = { family, name: cleanLabel, dataUrl };
          const activeSel = new Set(selectedIdsRef.current);
          commitDoc((prev) => {
            const existing = (prev.customFonts ?? []).filter((f) => f.name !== cleanLabel);
            const customFonts = [...existing, newFont].slice(-6);
            const objects = prev.objects.map((o) =>
              activeSel.has(o.id) && o.kind === 'text' ? { ...o, customFontFamily: family } : o
            );
            return { ...prev, customFonts, objects };
          }, false);
          engineRef.current?.invalidateTextGeometries();
          onNotify?.('Custom Font Loaded', `"${cleanLabel}" applied to 3D text.`, 'info');
        } catch {
          onNotify?.('Invalid font file', 'Browser could not parse this font file.', 'error');
        }
      };
      reader.readAsDataURL(file);
    },
    [commitDoc, engineRef, loadedFontFamiliesRef, onNotify, selectedIdsRef]
  );

  const handleUploadSvg = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      const replaceTargetId = replaceSvgTargetIdRef.current;
      replaceSvgTargetIdRef.current = null;
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const text = typeof reader.result === 'string' ? reader.result : '';
        if (!text.includes('<svg')) {
          onNotify?.('Invalid SVG', 'Please choose a valid .svg vector file.', 'warning');
          return;
        }
        const cleanName = file.name.replace(/\.svg$/i, '') || 'SVG Logo';
        if (replaceTargetId) {
          updateObjectsByIds(
            [replaceTargetId],
            { kind: 'svg', customSvg: text, emblemId: undefined, name: cleanName },
            false
          );
          return;
        }
        handleAddObject(
          createObject3D({
            kind: 'svg',
            name: cleanName,
            customSvg: text,
            color: '#2563EB',
            sideColor: '#1E293B',
            finish: 'gloss',
            position: [0, 1.0, 0],
            depth: 0.34,
          })
        );
      };
      reader.readAsText(file);
      e.target.value = '';
    },
    [handleAddObject, onNotify, updateObjectsByIds]
  );

  const importPhotoBlob = useCallback(
    async (
      file: Blob,
      fileName?: string,
      replaceTargetId?: string | null,
      offsetX = 0,
      focusAfter = true
    ) => {
      try {
        const { dataUrl, aspect } = await readPhotoFileToDataUrl(file, 2560);
        const cleanName =
          (fileName || '3D Photo').replace(/\.(png|jpe?g|webp|gif|bmp|avif)$/i, '').slice(0, 26) ||
          '3D Photo';
        if (replaceTargetId) {
          updateObjectsByIds(
            [replaceTargetId],
            { photoSrc: dataUrl, photoAspect: Number(aspect.toFixed(3)), name: cleanName },
            false
          );
          return;
        }
        const photoObj = createPhotoObject({
          src: dataUrl,
          name: cleanName,
          aspect,
          frame: 'card',
          position: [Number(offsetX.toFixed(2)), 1.38, 0],
        });
        handleAddObject(photoObj);
        setInspectorTab('style');
        setInspectorOpen(true);
        if (focusAfter) {
          window.setTimeout(() => engineRef.current?.focusObject(photoObj.id), 45);
        }
      } catch (err) {
        onNotify?.(
          'Photo import failed',
          err instanceof Error ? err.message : 'Please choose a valid PNG, JPG, or WebP image.',
          'warning'
        );
      }
    },
    [engineRef, handleAddObject, onNotify, setInspectorOpen, setInspectorTab, updateObjectsByIds]
  );

  const handleUploadPhoto = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      const replaceTargetId = replacePhotoTargetIdRef.current;
      replacePhotoTargetIdRef.current = null;
      if (file) void importPhotoBlob(file, file.name, replaceTargetId);
      e.target.value = '';
    },
    [importPhotoBlob]
  );

  const importModelFile = useCallback(
    async (file: File, replaceTargetId?: string | null) => {
      if (!/\.(glb|gltf)$/i.test(file.name)) {
        onNotify?.('Unsupported 3D model', 'Please choose a .glb or .gltf file.', 'warning');
        return;
      }
      if (file.size > 25_000_000) {
        onNotify?.('Model too large', 'Keep imported .glb / .gltf models under 25 MB.', 'error');
        return;
      }
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result ?? ''));
        reader.onerror = () => reject(new Error('Could not read 3D model file'));
        reader.readAsDataURL(file);
      }).catch(() => '');
      if (!dataUrl.startsWith('data:')) {
        onNotify?.('Model import failed', 'Unable to read the selected 3D model file.', 'error');
        return;
      }
      const cleanName = file.name.replace(/\.(glb|gltf)$/i, '').slice(0, 28) || '3D Model';
      if (replaceTargetId) {
        updateObjectsByIds([replaceTargetId], { modelSrc: dataUrl, name: cleanName }, false);
        onNotify?.('3D Model Replaced', `"${cleanName}" updated on stage.`, 'info');
        return;
      }
      const modelObj = createModelObject({ src: dataUrl, name: cleanName, position: [0, 0, 0] });
      handleAddObject(modelObj, false, true);
      setInspectorTab('style');
      setInspectorOpen(true);
      window.setTimeout(() => engineRef.current?.focusObject(modelObj.id), 120);
      onNotify?.('3D Model Imported', `"${cleanName}" placed & normalized on stage.`, 'info');
    },
    [engineRef, handleAddObject, onNotify, setInspectorOpen, setInspectorTab, updateObjectsByIds]
  );

  const handleUploadModel = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      const replaceTargetId = replaceModelTargetIdRef.current;
      replaceModelTargetIdRef.current = null;
      if (file) void importModelFile(file, replaceTargetId);
      e.target.value = '';
    },
    [importModelFile]
  );

  const handleUploadCustomTexture = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      const ids = selectedIdsRef.current;
      if (ids.length === 0) {
        onNotify?.('Select an object first', 'Select a 3D object to apply a custom surface texture.', 'info');
        return;
      }
      try {
        const { dataUrl } = await readPhotoFileToDataUrl(file, 1024);
        updateObjectsByIds(ids, { surfaceTexture: 'custom', customTextureSrc: dataUrl }, false);
        onNotify?.('Custom Texture Applied', `Mapped "${file.name}" onto selection.`, 'info');
      } catch (err) {
        onNotify?.(
          'Texture load failed',
          err instanceof Error ? err.message : 'Please choose a valid PNG, JPG, or WebP image.',
          'warning'
        );
      }
    },
    [onNotify, selectedIdsRef, updateObjectsByIds]
  );

  useEffect(() => {
    if (!isActive) return;
    const onPaste = (e: ClipboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      const items = e.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        if (items[i].type.startsWith('image/')) {
          const blob = items[i].getAsFile();
          if (blob) {
            e.preventDefault();
            void importPhotoBlob(blob, 'Pasted Photo', null);
            return;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [importPhotoBlob, isActive]);

  const handleSaveProject = useCallback(() => {
    const payload = JSON.stringify({ format: 'lumina-3d-canvas', version: 3, scene: doc }, null, 2);
    downloadBlob(
      new Blob([payload], { type: 'application/json' }),
      `${slugify(doc.name)}.lumina3d.json`
    );
  }, [doc]);

  const loadProjectFromText = useCallback(
    (rawText: string, fileName: string) => {
      try {
        const parsed = JSON.parse(rawText);
        const fallbackName = fileName.replace(/\.lumina3d\.json$/i, '').replace(/\.json$/i, '');
        const cleanDoc = sanitizeSceneDocument(parsed, fallbackName || '3D Scene');
        commitDoc(() => cleanDoc, false);
        const first =
          cleanDoc.objects.find((o) => o.kind === 'photo' || o.kind === 'text') ??
          cleanDoc.objects[0];
        setSelectedIds(first ? [first.id] : []);
        onNotify?.('3D Scene loaded', fileName, 'info');
      } catch (err) {
        onNotify?.(
          'Failed to open file',
          err instanceof Error ? err.message : 'Not a valid .lumina3d.json 3D canvas file.',
          'error'
        );
      }
    },
    [commitDoc, onNotify, setSelectedIds]
  );

  const handleLoadProject = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => loadProjectFromText(String(reader.result ?? '{}'), file.name);
      reader.readAsText(file);
      e.target.value = '';
    },
    [loadProjectFromText]
  );

  const handleSaveStudioImage = useCallback(
    async (override?: { transparent?: boolean; format?: ExportFormatId }) => {
      const engine = engineRef.current;
      if (!engine || exportBusy) return;
      const fmt = override?.format ?? exportFormat;
      const wantAlpha = (override?.transparent ?? exportTransparent) && fmt !== 'jpeg';
      setExportBusy('image');
      try {
        const res = await engine.exportStudioImage({
          resolution: exportResolution,
          format: fmt,
          transparent: wantAlpha,
          trimAlpha: exportTrimAlpha,
          quality: 0.98,
        });
        const ext = fmt === 'jpeg' ? 'jpg' : fmt;
        const suffix = wantAlpha ? '-transparent' : `-${exportResolution}`;
        downloadBlob(res.blob, `${slugify(doc.name)}${suffix}.${ext}`);
        setOpenMenu(null);
        onNotify?.(
          wantAlpha ? 'Saved Transparent Image' : 'Saved High-Res Image',
          `${res.width} × ${res.height} px (${ext.toUpperCase()})`,
          'info'
        );
      } catch (err) {
        onNotify?.('Export failed', err instanceof Error ? err.message : 'Image render error', 'error');
      } finally {
        setExportBusy(null);
      }
    },
    [
      doc.name,
      engineRef,
      exportBusy,
      exportFormat,
      exportResolution,
      exportTransparent,
      exportTrimAlpha,
      onNotify,
      setOpenMenu,
    ]
  );

  const handleCopyStudioImage = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine || exportBusy) return;
    setExportBusy('copy');
    try {
      const res = await engine.exportStudioImage({
        resolution: exportResolution === '4k-square' ? '2k' : exportResolution,
        format: 'png',
        transparent: exportTransparent,
        trimAlpha: exportTrimAlpha,
      });
      if (navigator.clipboard && typeof ClipboardItem !== 'undefined') {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': res.blob })]);
        setCopiedExportOk(true);
        window.setTimeout(() => setCopiedExportOk(false), 1800);
      } else {
        downloadBlob(res.blob, `${slugify(doc.name)}.png`);
      }
    } catch (err) {
      onNotify?.('Copy failed', err instanceof Error ? err.message : 'Clipboard unavailable', 'warning');
    } finally {
      setExportBusy(null);
    }
  }, [doc.name, engineRef, exportBusy, exportResolution, exportTransparent, exportTrimAlpha, onNotify]);

  // 1-Click Brand Pack (.ZIP): 4 studio PNG shots (saved bookmarks or Hero/Front/Iso + Transparent Cutout)
  const handleExportBrandPack = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine || exportBusy) return;
    setExportBusy('brand-pack');
    setVideoProgress(0);
    setBrandPackLabel('Preparing…');
    try {
      const slug = slugify(docRef.current.name);
      const blob = await engine.exportBrandPackZip({
        projectSlug: slug,
        bookmarks: docRef.current.cameraBookmarks ?? [],
        resolution:
          exportResolution === '4k' || exportResolution === '4k-square' ? '2k' : exportResolution,
        onProgress: (completed, total, label) => {
          setVideoProgress(Math.round((completed / Math.max(1, total)) * 100));
          setBrandPackLabel(label);
        },
      });
      downloadBlob(blob, `${slug}-brand-pack.zip`);
      setOpenMenu(null);
      onNotify?.(
        'Brand Pack Ready (.ZIP)',
        'Downloaded 4-shot studio bundle including transparent cutout.',
        'info'
      );
    } catch (err) {
      onNotify?.(
        'Brand Pack failed',
        err instanceof Error ? err.message : 'Unable to pack 3D brand shots.',
        'error'
      );
    } finally {
      setExportBusy(null);
      setVideoProgress(0);
      setBrandPackLabel(null);
    }
  }, [docRef, engineRef, exportBusy, exportResolution, onNotify, setOpenMenu]);

  const handleExportVideo = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine || exportBusy) return;
    const bookmarks = docRef.current.cameraBookmarks ?? [];
    const effectiveMode: ExportMotionMode =
      exportMotionMode === 'reel'
        ? bookmarks.length >= 2
          ? 'reel'
          : 'turntable'
        : exportMotionMode === 'motion' && hasSceneMotion
          ? 'motion'
          : 'turntable';
    setOpenMenu(null);
    setExportBusy('video');
    setVideoProgress(0);
    try {
      const blob = await engine.exportTurntableVideo({
        durationSec: effectiveMode === 'reel' ? Math.max(4, bookmarks.length * 1.8) : 4,
        mode: effectiveMode,
        bookmarks,
        onProgress: (pct) => setVideoProgress(pct),
      });
      const suffix = effectiveMode === 'reel' ? 'reel' : effectiveMode === 'motion' ? 'motion' : '360';
      downloadBlob(blob, `${slugify(doc.name)}-${suffix}.webm`);
      onNotify?.(
        effectiveMode === 'reel' ? 'Saved Camera Reel Video' : 'Saved 3D Video',
        effectiveMode === 'reel'
          ? `Smooth cinematic fly-through across ${bookmarks.length} views.`
          : 'Smooth 60fps looping showcase ready.',
        'info'
      );
    } catch (err) {
      onNotify?.(
        'Video export failed',
        err instanceof Error ? err.message : 'Unable to record 3D video.',
        'error'
      );
    } finally {
      setExportBusy(null);
      setVideoProgress(0);
    }
  }, [doc.name, docRef, engineRef, exportBusy, exportMotionMode, hasSceneMotion, onNotify, setOpenMenu]);

  const handleExportGif = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine || exportBusy) return;
    const bookmarks = docRef.current.cameraBookmarks ?? [];
    const effectiveMode: ExportMotionMode =
      exportMotionMode === 'reel'
        ? bookmarks.length >= 2
          ? 'reel'
          : 'turntable'
        : exportMotionMode === 'motion' && hasSceneMotion
          ? 'motion'
          : 'turntable';
    setOpenMenu(null);
    setExportBusy('gif');
    setVideoProgress(0);
    try {
      const blob = await engine.exportAnimatedGif({
        durationSec: effectiveMode === 'reel' ? Math.max(3.6, bookmarks.length * 1.4) : 3.2,
        width: 480,
        fps: 15,
        mode: effectiveMode,
        bookmarks,
        onProgress: (pct) => setVideoProgress(pct),
      });
      const suffix = effectiveMode === 'reel' ? 'reel' : 'loop';
      downloadBlob(blob, `${slugify(doc.name)}-${suffix}.gif`);
      onNotify?.('Saved Animated GIF', 'Infinite-loop 3D GIF ready to share.', 'info');
    } catch (err) {
      onNotify?.(
        'GIF export failed',
        err instanceof Error ? err.message : 'Unable to encode animated GIF.',
        'error'
      );
    } finally {
      setExportBusy(null);
      setVideoProgress(0);
    }
  }, [doc.name, docRef, engineRef, exportBusy, exportMotionMode, hasSceneMotion, onNotify, setOpenMenu]);

  const handleExportGlb = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine || exportBusy) return;
    setOpenMenu(null);
    setExportBusy('glb');
    try {
      const blob = await engine.exportGlbBlob();
      downloadBlob(blob, `${slugify(doc.name)}.glb`);
    } catch (err) {
      onNotify?.('Export failed', err instanceof Error ? err.message : 'GLB export error', 'error');
    } finally {
      setExportBusy(null);
    }
  }, [doc.name, engineRef, exportBusy, onNotify, setOpenMenu]);

  const handleSendToWhiteboard = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine || !onSendToDraw || exportBusy) return;
    setExportBusy('draw');
    try {
      const res = await engine.exportStudioImage({
        resolution: '2k',
        format: 'png',
        transparent: true,
      });
      onSendToDraw(res.blob, doc.name || '3D Scene');
    } catch (err) {
      onNotify?.('Send failed', err instanceof Error ? err.message : 'Unable to capture 3D PNG', 'error');
    } finally {
      setExportBusy(null);
    }
  }, [doc.name, engineRef, exportBusy, onNotify, onSendToDraw]);

  const handleSendToChat = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine || !onSendToChat || exportBusy) return;
    setOpenMenu(null);
    setExportBusy('chat');
    try {
      const res = await engine.exportStudioImage({
        resolution: 'hd',
        format: 'png',
        transparent: false,
      });
      const imageDataUrl = await new Promise<string>((resolve) => {
        const r = new FileReader();
        r.onload = () => resolve(typeof r.result === 'string' ? r.result : '');
        r.onerror = () => resolve('');
        r.readAsDataURL(res.blob);
      });
      const currentDoc = docRef.current;
      onSendToChat({
        label: currentDoc.name || '3D Scene',
        content: summarizeScene3DForChat(currentDoc),
        promptHint: 'Review this 3D Studio render and scene setup:',
        imageDataUrl: imageDataUrl || undefined,
        imageName: `${slugify(currentDoc.name || '3d-scene')}.png`,
      });
    } catch (err) {
      onNotify?.('Send to Chat failed', err instanceof Error ? err.message : 'Unable to capture 3D render', 'error');
    } finally {
      setExportBusy(null);
    }
  }, [docRef, engineRef, exportBusy, onNotify, onSendToChat, setOpenMenu]);

  return {
    exportBusy,
    copiedExportOk,
    videoProgress,
    brandPackLabel,
    svgInputRef,
    replaceSvgTargetIdRef,
    photoInputRef,
    replacePhotoTargetIdRef,
    modelInputRef,
    replaceModelTargetIdRef,
    textureInputRef,
    projectInputRef,
    fontInputRef,
    handleSaveToVaultNow,
    handleUploadCustomFont,
    handleUploadSvg,
    importPhotoBlob,
    handleUploadPhoto,
    importModelFile,
    handleUploadModel,
    handleUploadCustomTexture,
    handleSaveProject,
    loadProjectFromText,
    handleLoadProject,
    handleSaveStudioImage,
    handleCopyStudioImage,
    handleExportBrandPack,
    handleExportVideo,
    handleExportGif,
    handleExportGlb,
    handleSendToWhiteboard,
    handleSendToChat,
  };
}
