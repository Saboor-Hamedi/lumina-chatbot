import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Box,
  Check,
  ChevronDown,
  Circle,
  Copy,
  Cylinder,
  Download,
  Eye,
  EyeOff,
  FolderOpen,
  Grid,
  Hand,
  Hexagon,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  Lock,
  LockOpen,
  Menu,
  MousePointer,
  Move,
  PenTool,
  Plus,
  Redo2,
  RotateCcw,
  RotateCw,
  Save,
  Scale3d,
  Shapes,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Square,
  Sun,
  Trash2,
  Triangle,
  Type,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import { useTheme } from '../contexts/ThemeContext';
import { Lumina3DCanvasEngine } from './canvas3dEngine';
import { FINISH_PRESETS, QUICK_PALETTE, STUDIO3D_EMBLEMS, STUDIO3D_FONTS } from './emblems3d';
import {
  createDefaultScene,
  createEmblemObject,
  createObject3D,
  createShapeObject,
  createTextObject,
  DEFAULT_SCENE_ENV,
  next3DId,
  SCENE_3D_TEMPLATES,
} from './sceneTemplates';
import type {
  CameraViewId,
  MaterialFinishId,
  Scene3DDocument,
  SceneBackdropMode,
  SceneEnvConfig,
  SceneLightingMode,
  SceneObject3D,
  Shape3DPrimitive,
  TemplateCategory,
  TransformToolMode,
} from './sceneTypes';

const MAX_HISTORY = 40;

const SHAPE_FLYOUT_ITEMS: { id: Shape3DPrimitive; label: string; group: '3D Solids' | 'Logo Badges' }[] = [
  { id: 'box', label: 'Rounded Cube', group: '3D Solids' },
  { id: 'sphere', label: 'Sphere', group: '3D Solids' },
  { id: 'cylinder', label: 'Cylinder', group: '3D Solids' },
  { id: 'cone', label: 'Cone', group: '3D Solids' },
  { id: 'torus', label: 'Ring / Torus', group: '3D Solids' },
  { id: 'torusKnot', label: 'Sculpt Knot', group: '3D Solids' },
  { id: 'octahedron', label: 'Crystal', group: '3D Solids' },
  { id: 'prism', label: 'Hex Prism', group: '3D Solids' },
  { id: 'capsule', label: 'Capsule', group: '3D Solids' },
  { id: 'plate-square', label: 'Square Badge', group: 'Logo Badges' },
  { id: 'plate-circle', label: 'Coin Badge', group: 'Logo Badges' },
  { id: 'plate-hex', label: 'Hex Badge', group: 'Logo Badges' },
  { id: 'plate-shield', label: 'Shield Crest', group: 'Logo Badges' },
];

const CAMERA_BUTTONS: { id: CameraViewId; label: string }[] = [
  { id: 'hero', label: 'Hero' },
  { id: 'front', label: 'Front' },
  { id: 'top', label: 'Top' },
  { id: 'side', label: 'Side' },
  { id: 'iso', label: 'Iso' },
];

const TEMPLATE_CATEGORIES: TemplateCategory[] = ['All', 'Logos', 'Tech', 'Badges', 'Abstract'];

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function slugify(raw: string): string {
  const s = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return s || 'lumina-3d-scene';
}

function shapeIcon(shape: Shape3DPrimitive): React.ReactNode {
  switch (shape) {
    case 'sphere':
    case 'torus':
    case 'plate-circle':
      return <Circle className="w-3.5 h-3.5" strokeWidth={1.8} />;
    case 'cylinder':
    case 'capsule':
      return <Cylinder className="w-3.5 h-3.5" strokeWidth={1.8} />;
    case 'cone':
    case 'octahedron':
      return <Triangle className="w-3.5 h-3.5" strokeWidth={1.8} />;
    case 'prism':
    case 'plate-hex':
      return <Hexagon className="w-3.5 h-3.5" strokeWidth={1.8} />;
    case 'plate-shield':
      return <Shield className="w-3.5 h-3.5" strokeWidth={1.8} />;
    case 'plate-square':
      return <Square className="w-3.5 h-3.5" strokeWidth={1.8} />;
    default:
      return <Box className="w-3.5 h-3.5" strokeWidth={1.8} />;
  }
}

export interface Lumina3DWorkspaceProps {
  isActive: boolean;
  onSendToDraw?: (blob: Blob, label: string) => void;
  onNotify?: (title: string, description: string, variant?: 'info' | 'warning' | 'error') => void;
}

export const Lumina3DWorkspace: React.FC<Lumina3DWorkspaceProps> = ({
  isActive,
  onSendToDraw,
  onNotify,
}) => {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';

  const [doc, setDoc] = useState<Scene3DDocument>(() => createDefaultScene());
  const [history, setHistory] = useState<Scene3DDocument[]>([]);
  const [future, setFuture] = useState<Scene3DDocument[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [toolMode, setToolMode] = useState<TransformToolMode>('select');
  const [cameraView, setCameraView] = useState<CameraViewId>('hero');

  // Floating canvas panels (identical ergonomics to Lumina Draw)
  const [inspectorOpen, setInspectorOpen] = useState<boolean>(true);
  const [leftDrawer, setLeftDrawer] = useState<'none' | 'templates' | 'layers'>('none');
  const [templateCategory, setTemplateCategory] = useState<TemplateCategory>('All');
  const [openMenu, setOpenMenu] = useState<
    null | 'canvas' | 'export' | 'shapes' | 'emblems' | 'color'
  >(null);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const [renamingScene, setRenamingScene] = useState<boolean>(false);
  const [sceneNameDraft, setSceneNameDraft] = useState<string>('');
  const [contextLost, setContextLost] = useState<boolean>(false);
  const [exportBusy, setExportBusy] = useState<string | null>(null);

  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<Lumina3DCanvasEngine | null>(null);
  const docRef = useRef<Scene3DDocument>(doc);
  docRef.current = doc;
  const lastHistoryAtRef = useRef<number>(0);

  const menuBtnRef = useRef<HTMLButtonElement | null>(null);
  const exportBtnRef = useRef<HTMLButtonElement | null>(null);
  const shapesBtnRef = useRef<HTMLButtonElement | null>(null);
  const emblemsBtnRef = useRef<HTMLButtonElement | null>(null);
  const colorBtnRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const svgInputRef = useRef<HTMLInputElement | null>(null);
  const projectInputRef = useRef<HTMLInputElement | null>(null);

  const selectedObj = useMemo(
    () => doc.objects.find((o) => o.id === selectedId) ?? null,
    [doc.objects, selectedId]
  );

  const commitDoc = useCallback(
    (updater: (prev: Scene3DDocument) => Scene3DDocument, coalesce = false) => {
      setDoc((prev) => {
        const next = updater(prev);
        const now = Date.now();
        if (!coalesce || now - lastHistoryAtRef.current > 450) {
          setHistory((h) => [...h.slice(-(MAX_HISTORY - 1)), prev]);
          setFuture([]);
          lastHistoryAtRef.current = now;
        }
        return next;
      });
    },
    []
  );

  const updateSelected = useCallback(
    (patch: Partial<SceneObject3D>, coalesce = true) => {
      if (!selectedId) return;
      commitDoc(
        (prev) => ({
          ...prev,
          objects: prev.objects.map((o) => (o.id === selectedId ? { ...o, ...patch } : o)),
        }),
        coalesce
      );
    },
    [commitDoc, selectedId]
  );

  const updateEnv = useCallback(
    (patch: Partial<SceneEnvConfig>) => {
      commitDoc((prev) => ({ ...prev, env: { ...prev.env, ...patch } }), false);
    },
    [commitDoc]
  );

  const handleUndo = useCallback(() => {
    setHistory((h) => {
      if (h.length === 0) return h;
      const prevDoc = h[h.length - 1];
      setFuture((f) => [docRef.current, ...f.slice(0, MAX_HISTORY - 1)]);
      setDoc(prevDoc);
      return h.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setFuture((f) => {
      if (f.length === 0) return f;
      const nextDoc = f[0];
      setHistory((h) => [...h.slice(-(MAX_HISTORY - 1)), docRef.current]);
      setDoc(nextDoc);
      return f.slice(1);
    });
  }, []);

  const handleAddObject = useCallback(
    (obj: SceneObject3D) => {
      commitDoc((prev) => ({ ...prev, objects: [...prev.objects, obj] }), false);
      setSelectedId(obj.id);
      setToolMode('select');
      setInspectorOpen(true);
    },
    [commitDoc]
  );

  const handleDuplicateSelected = useCallback(() => {
    if (!selectedObj) return;
    const copy: SceneObject3D = {
      ...selectedObj,
      id: next3DId(selectedObj.kind),
      name: `${selectedObj.name} Copy`,
      position: [
        Number((selectedObj.position[0] + 0.5).toFixed(2)),
        selectedObj.position[1],
        Number((selectedObj.position[2] + 0.25).toFixed(2)),
      ],
      rotation: [...selectedObj.rotation],
      scale: [...selectedObj.scale],
    };
    handleAddObject(copy);
  }, [handleAddObject, selectedObj]);

  const handleDeleteSelected = useCallback(() => {
    if (!selectedId) return;
    commitDoc(
      (prev) => ({
        ...prev,
        objects: prev.objects.filter((o) => o.id !== selectedId),
      }),
      false
    );
    setSelectedId(null);
  }, [commitDoc, selectedId]);

  // Mount Three.js engine ONLY while tab is active (lightweight memory footprint!)
  useEffect(() => {
    if (!isActive) return;
    const mount = canvasMountRef.current;
    if (!mount) return;

    const engine = new Lumina3DCanvasEngine(mount, {
      onSelectObject: (id) => {
        setSelectedId(id);
        if (id) setInspectorOpen(true);
      },
      onTransformCommit: (id, tr) => {
        setDoc((prev) => {
          setHistory((h) => [...h.slice(-(MAX_HISTORY - 1)), prev]);
          setFuture([]);
          return {
            ...prev,
            objects: prev.objects.map((o) =>
              o.id === id
                ? {
                    ...o,
                    position: tr.position,
                    rotation: tr.rotation,
                    scale: tr.scale,
                  }
                : o
            ),
          };
        });
      },
      onContextLost: () => setContextLost(true),
      onContextRestored: () => {
        setContextLost(false);
        engine.setTheme(isDark);
        engine.syncScene(docRef.current.objects, docRef.current.env);
      },
    });
    engineRef.current = engine;
    engine.setTheme(isDark);
    engine.syncScene(docRef.current.objects, docRef.current.env);
    engine.setToolMode(toolMode);
    engine.setSelectedObject(selectedId);

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActive]);

  // Sync Lumina Light/Dark theme directly into the 3D Canvas
  useEffect(() => {
    engineRef.current?.setTheme(isDark);
  }, [isDark, isActive]);

  // Sync scene objects & env incrementally
  useEffect(() => {
    if (!isActive) return;
    engineRef.current?.syncScene(doc.objects, doc.env);
  }, [doc.objects, doc.env, isActive]);

  // Sync active tool & selection
  useEffect(() => {
    if (!isActive) return;
    engineRef.current?.setToolMode(toolMode);
  }, [toolMode, isActive]);

  useEffect(() => {
    if (!isActive) return;
    engineRef.current?.setSelectedObject(selectedId);
  }, [selectedId, isActive]);

  // Close popovers on outside pointerdown or Escape
  useEffect(() => {
    if (!openMenu) return;
    const anchor =
      openMenu === 'canvas'
        ? menuBtnRef.current
        : openMenu === 'export'
          ? exportBtnRef.current
          : openMenu === 'shapes'
            ? shapesBtnRef.current
            : openMenu === 'emblems'
              ? emblemsBtnRef.current
              : colorBtnRef.current;

    if (anchor) {
      const rect = anchor.getBoundingClientRect();
      const popW =
        openMenu === 'emblems'
          ? 276
          : openMenu === 'shapes'
            ? 248
            : openMenu === 'color'
              ? 204
              : 224;
      const desiredLeft =
        openMenu === 'export'
          ? rect.right - popW
          : openMenu === 'canvas'
            ? rect.left
            : rect.left + rect.width / 2 - popW / 2;
      setMenuPos({
        top: rect.bottom + 8,
        left: Math.max(8, Math.min(window.innerWidth - popW - 8, desiredLeft)),
      });
    }

    const onDown = (e: PointerEvent) => {
      const t = e.target as Node | null;
      if (
        popoverRef.current?.contains(t) ||
        menuBtnRef.current?.contains(t) ||
        exportBtnRef.current?.contains(t) ||
        shapesBtnRef.current?.contains(t) ||
        emblemsBtnRef.current?.contains(t) ||
        colorBtnRef.current?.contains(t)
      ) {
        return;
      }
      setOpenMenu(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [openMenu]);

  // Scoped Lumina Draw-style canvas shortcuts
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
      if (mod && k === 'd' && selectedId) {
        e.preventDefault();
        handleDuplicateSelected();
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId) {
        e.preventDefault();
        handleDeleteSelected();
        return;
      }
      if (mod || e.altKey) return;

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
      } else if (k === 'i') {
        e.preventDefault();
        setInspectorOpen((v) => !v);
      } else if (k === 't') {
        e.preventDefault();
        handleAddObject(createTextObject('TEXT', 0.9));
      } else if (k === 'b') {
        e.preventDefault();
        handleAddObject(createShapeObject('box', docRef.current.objects.length));
      } else if (k === 'o') {
        e.preventDefault();
        handleAddObject(createShapeObject('sphere', docRef.current.objects.length));
      } else if (e.key === 'Escape') {
        setSelectedId(null);
        setOpenMenu(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    isActive,
    selectedId,
    handleUndo,
    handleRedo,
    handleDuplicateSelected,
    handleDeleteSelected,
    handleAddObject,
  ]);

  const handleUploadSvg = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const text = typeof reader.result === 'string' ? reader.result : '';
        if (!text.includes('<svg')) {
          onNotify?.('Invalid SVG', 'Please choose a valid .svg vector file.', 'warning');
          return;
        }
        const obj = createObject3D({
          kind: 'svg',
          name: file.name.replace(/\.svg$/i, '') || 'SVG Logo',
          customSvg: text,
          color: '#2563EB',
          sideColor: '#1E293B',
          finish: 'gloss',
          position: [0, 1.0, 0],
          depth: 0.34,
        });
        handleAddObject(obj);
      };
      reader.readAsText(file);
      e.target.value = '';
    },
    [handleAddObject, onNotify]
  );

  const handleSaveProject = useCallback(() => {
    const payload = JSON.stringify({ format: 'lumina-3d-canvas', version: 2, scene: doc }, null, 2);
    downloadBlob(new Blob([payload], { type: 'application/json' }), `${slugify(doc.name)}.lumina3d.json`);
  }, [doc]);

  const handleLoadProject = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result ?? '{}'));
          const scene: Scene3DDocument | undefined = parsed?.scene ?? parsed;
          if (!scene || !Array.isArray(scene.objects)) throw new Error('Invalid scene');
          commitDoc(
            () => ({
              name: scene.name || file.name.replace(/\.lumina3d\.json$/i, ''),
              objects: scene.objects,
              env: { ...DEFAULT_SCENE_ENV, ...(scene.env ?? {}) },
            }),
            false
          );
          setSelectedId(null);
          onNotify?.('3D Scene loaded', file.name, 'info');
        } catch {
          onNotify?.('Failed to open file', 'Not a valid .lumina3d.json 3D canvas file.', 'error');
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    },
    [commitDoc, onNotify]
  );

  const handleExportPng = useCallback(
    async (transparent: boolean) => {
      const engine = engineRef.current;
      if (!engine || exportBusy) return;
      setOpenMenu(null);
      setExportBusy(transparent ? 'png-alpha' : 'png-full');
      try {
        const blob = await engine.capturePngBlob({ transparent });
        downloadBlob(
          blob,
          `${slugify(doc.name)}-${transparent ? 'transparent' : 'canvas'}.png`
        );
      } catch (err) {
        onNotify?.('Export failed', err instanceof Error ? err.message : 'PNG render error', 'error');
      } finally {
        setExportBusy(null);
      }
    },
    [doc.name, exportBusy, onNotify]
  );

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
  }, [doc.name, exportBusy, onNotify]);

  const handleSendToWhiteboard = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine || !onSendToDraw || exportBusy) return;
    setExportBusy('draw');
    try {
      const blob = await engine.capturePngBlob({ transparent: true });
      onSendToDraw(blob, doc.name || '3D Scene');
    } catch (err) {
      onNotify?.('Send failed', err instanceof Error ? err.message : 'Unable to capture 3D PNG', 'error');
    } finally {
      setExportBusy(null);
    }
  }, [doc.name, exportBusy, onNotify, onSendToDraw]);

  const filteredTemplates = useMemo(() => {
    if (templateCategory === 'All') return SCENE_3D_TEMPLATES;
    return SCENE_3D_TEMPLATES.filter((t) => t.category === templateCategory);
  }, [templateCategory]);

  const emblemMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const em of STUDIO3D_EMBLEMS) map.set(em.id, em.svg);
    return map;
  }, []);

  // Exact Lumina Draw native theme classes (opaque over WebGL, zero backdrop-blur lag)
  const floatingCardCls =
    'bg-white dark:bg-[#151923] border border-black/[0.09] dark:border-white/[0.11] text-[#181B20] dark:text-[#ECEFF4] shadow-[0_12px_32px_-8px_rgba(15,23,42,0.14),0_2px_8px_-2px_rgba(15,23,42,0.06)] dark:shadow-[0_16px_38px_-8px_rgba(0,0,0,0.62)]';
  const headerBtnCls =
    'h-[30px] px-2.5 rounded-[8px] border border-black/[0.08] dark:border-white/[0.09] bg-white dark:bg-[#1B1F2A] hover:border-black/[0.16] dark:hover:border-white/[0.18] text-xs font-medium text-[#181B20] dark:text-[#ECEFF4] shadow-[0_1px_2px_rgba(15,23,42,0.035)] dark:shadow-[0_1px_2px_rgba(0,0,0,0.28)] inline-flex items-center gap-1.5 cursor-pointer transition-all duration-150 active:scale-[0.97] whitespace-nowrap shrink-0';
  const iconOnlyBtnCls =
    'h-[30px] w-[30px] rounded-[8px] border border-black/[0.08] dark:border-white/[0.09] bg-white dark:bg-[#1B1F2A] hover:border-black/[0.16] dark:hover:border-white/[0.18] text-[#475569] dark:text-[#CBD5E1] hover:text-[#181B20] dark:hover:text-[#ECEFF4] shadow-[0_1px_2px_rgba(15,23,42,0.035)] dark:shadow-[0_1px_2px_rgba(0,0,0,0.28)] inline-flex items-center justify-center cursor-pointer transition-all duration-150 active:scale-[0.95] shrink-0';
  const menuItemCls =
    'w-full px-2.5 py-1.5 rounded-[8px] flex items-center gap-2 text-xs text-[#181B20] dark:text-[#ECEFF4] hover:bg-black/[0.045] dark:hover:bg-white/[0.065] cursor-pointer text-left transition-colors';
  const toolBtnCls = (active: boolean) =>
    `relative w-8 h-8 shrink-0 rounded-[9px] flex items-center justify-center transition-[background-color,color,transform] duration-150 active:scale-[0.94] cursor-pointer ${
      active
        ? 'bg-[#2563EB] text-white dark:bg-[#3B82F6] shadow-xs ring-1 ring-inset ring-white/20'
        : 'text-[#475569] dark:text-[#CBD5E1] hover:text-[#181B20] dark:hover:text-[#F3F5FA] hover:bg-black/[0.05] dark:hover:bg-white/[0.07]'
    }`;
  const miniSegCls = (active: boolean) =>
    `h-[22px] px-1.5 rounded-[5px] text-[10px] font-medium whitespace-nowrap transition-colors inline-flex items-center justify-center cursor-pointer ${
      active
        ? 'bg-[#2563EB] text-white dark:bg-[#3B82F6] shadow-2xs'
        : 'text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.06] dark:hover:bg-white/[0.08]'
    }`;
  const numInputCls =
    'w-full h-[22px] pl-4 pr-1 rounded-[5px] border border-black/[0.08] dark:border-white/[0.1] bg-black/[0.025] dark:bg-white/[0.04] text-[10px] font-mono tabular-nums text-[#181B20] dark:text-[#ECEFF4] outline-none focus:border-[#2563EB] dark:focus:border-[#60A5FA]';

  const effectiveBackdrop =
    doc.env.backdrop === 'auto' ? (isDark ? 'dark' : 'light') : doc.env.backdrop;

  return (
    <div className="relative w-full h-full flex flex-col overflow-hidden select-none bg-[#F4F6FA] dark:bg-[#131620]">
      <input
        ref={svgInputRef}
        type="file"
        accept=".svg,image/svg+xml"
        onChange={handleUploadSvg}
        className="hidden"
      />
      <input
        ref={projectInputRef}
        type="file"
        accept=".json,.lumina3d.json,application/json"
        onChange={handleLoadProject}
        className="hidden"
      />

      {/* 1. Lumina-Native Top Studio Header (1:1 visual match with DrawStudioHeader) */}
      <header className="relative z-30 shrink-0 h-11 px-2.5 sm:px-3 flex items-center justify-between gap-2 border-b border-black/[0.055] dark:border-white/[0.065] bg-[#F9FAFC] dark:bg-[#151821]">
        {/* Left: Menu + Editable Scene Title */}
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          <button
            ref={menuBtnRef}
            type="button"
            onClick={() => setOpenMenu((m) => (m === 'canvas' ? null : 'canvas'))}
            data-lumina-tooltip="3D Canvas menu (open, save, grid, clear)"
            aria-label="3D Canvas menu"
            className={`${iconOnlyBtnCls} ${
              openMenu === 'canvas'
                ? 'border-[#2563EB]/60 dark:border-[#60A5FA]/60 text-[#2563EB] dark:text-[#60A5FA]'
                : ''
            }`}
          >
            <Menu className="w-3.5 h-3.5" />
          </button>

          {renamingScene ? (
            <form
              className="flex items-center gap-1 min-w-0 max-w-[220px]"
              onSubmit={(e) => {
                e.preventDefault();
                const clean = sceneNameDraft.trim();
                if (clean) commitDoc((p) => ({ ...p, name: clean }), false);
                setRenamingScene(false);
              }}
            >
              <input
                autoFocus
                value={sceneNameDraft}
                onChange={(e) => setSceneNameDraft(e.target.value)}
                onBlur={() => {
                  const clean = sceneNameDraft.trim();
                  if (clean) commitDoc((p) => ({ ...p, name: clean }), false);
                  setRenamingScene(false);
                }}
                className="h-[28px] px-2 rounded-[7px] border border-[#2563EB] bg-white dark:bg-[#10131A] text-xs font-medium text-[#181B20] dark:text-[#ECEFF4] outline-none w-full"
              />
              <button type="submit" className="p-1 text-emerald-600 cursor-pointer">
                <Check className="w-3.5 h-3.5" />
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => {
                setSceneNameDraft(doc.name);
                setRenamingScene(true);
              }}
              data-lumina-tooltip="Click to rename 3D scene"
              className="h-[30px] px-2 rounded-[8px] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] flex items-center gap-1.5 min-w-0 max-w-[220px] cursor-pointer transition-colors"
            >
              <Box className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA] shrink-0" />
              <span className="text-xs font-semibold tracking-[-0.01em] text-[#181B20] dark:text-[#ECEFF4] truncate">
                {doc.name}
              </span>
            </button>
          )}
        </div>

        {/* Right: Inspector, Templates, Layers, Export, Send to Whiteboard */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setLeftDrawer((d) => (d === 'templates' ? 'none' : 'templates'))}
            data-lumina-tooltip="3D Logo & Scene Templates"
            className={`${headerBtnCls} ${
              leftDrawer === 'templates'
                ? 'border-[#2563EB]/50 bg-[#2563EB]/10 text-[#2563EB] dark:text-[#60A5FA]'
                : ''
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Templates</span>
          </button>

          <button
            type="button"
            onClick={() => setLeftDrawer((d) => (d === 'layers' ? 'none' : 'layers'))}
            data-lumina-tooltip="Scene Objects & Layers"
            className={`${iconOnlyBtnCls} ${
              leftDrawer === 'layers'
                ? 'border-[#2563EB]/50 bg-[#2563EB]/10 text-[#2563EB] dark:text-[#60A5FA]'
                : ''
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setInspectorOpen((v) => !v)}
            data-lumina-tooltip={inspectorOpen ? 'Hide inspector (I)' : 'Show inspector (I)'}
            className={`${iconOnlyBtnCls} ${
              inspectorOpen
                ? 'border-[#2563EB]/50 bg-[#2563EB]/10 text-[#2563EB] dark:text-[#60A5FA]'
                : ''
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
          </button>

          <button
            ref={exportBtnRef}
            type="button"
            onClick={() => setOpenMenu((m) => (m === 'export' ? null : 'export'))}
            disabled={exportBusy !== null}
            className={headerBtnCls}
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden md:inline">{exportBusy ? 'Exporting…' : 'Export'}</span>
            <ChevronDown className="w-3 h-3 opacity-65" />
          </button>

          {onSendToDraw && (
            <button
              type="button"
              onClick={handleSendToWhiteboard}
              disabled={exportBusy !== null || doc.objects.length === 0}
              data-lumina-tooltip="Render transparent 3D PNG and place onto Whiteboard"
              className="h-[30px] px-2.5 rounded-[8px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-all duration-150 active:scale-[0.97] disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <PenTool className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Send to Canvas</span>
            </button>
          )}
        </div>
      </header>

      {/* 2. Main Interactive 3D Canvas Stage */}
      <div
        className="relative flex-1 min-h-0 w-full overflow-hidden"
        style={{
          background:
            effectiveBackdrop === 'transparent'
              ? isDark
                ? 'repeating-conic-gradient(#1E2534 0% 25%, #141923 0% 50%) 50% / 20px 20px'
                : 'repeating-conic-gradient(#E2E8F0 0% 25%, #F8FAFC 0% 50%) 50% / 20px 20px'
              : undefined,
        }}
      >
        {/* Dedicated empty WebGL canvas mount */}
        <div
          ref={canvasMountRef}
          className={`absolute inset-0 w-full h-full ${
            toolMode === 'orbit' ? 'cursor-grab active:cursor-grabbing' : 'cursor-default'
          }`}
        />

        {/* Context lost fallback */}
        {contextLost && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/50">
            <div className={`max-w-xs rounded-[14px] p-4 text-center ${floatingCardCls}`}>
              <p className="text-xs font-semibold">3D Graphics Context Restoring…</p>
              <p className="mt-1 text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                Your 3D canvas objects are preserved safely.
              </p>
            </div>
          </div>
        )}

        {/* Empty canvas prompt (just like DrawEmptyState) */}
        {doc.objects.length === 0 && (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
            <div className={`pointer-events-auto rounded-[14px] px-4 py-3 text-center ${floatingCardCls}`}>
              <p className="text-xs font-semibold">Empty 3D Canvas</p>
              <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8] mt-0.5">
                Pick a shape or 3D Text from the top toolbar, or start from a template.
              </p>
              <div className="mt-2.5 flex items-center justify-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleAddObject(createTextObject('LUMINA', 0.9))}
                  className={headerBtnCls}
                >
                  <Type className="w-3.5 h-3.5 text-[#2563EB]" />
                  <span>Add 3D Text</span>
                </button>
                <button
                  type="button"
                  onClick={() => setLeftDrawer('templates')}
                  className={headerBtnCls}
                >
                  <LayoutGrid className="w-3.5 h-3.5 text-[#2563EB]" />
                  <span>Templates</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 3. Floating Top-Center Toolbar (1:1 Lumina Draw Toolbar ergonomics) */}
        <div className="pointer-events-none absolute top-3 inset-x-3 z-20 flex justify-center">
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className={`pointer-events-auto flex items-center gap-0.5 px-1.5 py-1 rounded-[14px] overflow-x-auto max-w-full [scrollbar-width:none] ${floatingCardCls}`}
            role="toolbar"
            aria-label="3D Canvas tools"
          >
            {/* Select & Orbit */}
            <button
              type="button"
              onClick={() => setToolMode('select')}
              data-lumina-tooltip="Select & Click Object"
              data-tooltip-shortcut="V"
              aria-label="Select"
              className={toolBtnCls(toolMode === 'select')}
            >
              <MousePointer className="w-4 h-4" strokeWidth={1.8} />
            </button>
            <button
              type="button"
              onClick={() => setToolMode('orbit')}
              data-lumina-tooltip="Orbit Camera Hand"
              data-tooltip-shortcut="H"
              aria-label="Orbit Hand"
              className={toolBtnCls(toolMode === 'orbit')}
            >
              <Hand className="w-4 h-4" strokeWidth={1.8} />
            </button>

            <div className="w-px h-5 shrink-0 bg-black/[0.08] dark:bg-white/[0.08] mx-0.5" />

            {/* 3D Transform Gizmos: Move, Rotate, Scale */}
            <button
              type="button"
              onClick={() => setToolMode('translate')}
              data-lumina-tooltip="Move 3D Gizmo"
              data-tooltip-shortcut="G"
              aria-label="Move"
              className={toolBtnCls(toolMode === 'translate')}
            >
              <Move className="w-4 h-4" strokeWidth={1.8} />
            </button>
            <button
              type="button"
              onClick={() => setToolMode('rotate')}
              data-lumina-tooltip="Rotate 3D Gizmo"
              data-tooltip-shortcut="R"
              aria-label="Rotate"
              className={toolBtnCls(toolMode === 'rotate')}
            >
              <RotateCw className="w-4 h-4" strokeWidth={1.8} />
            </button>
            <button
              type="button"
              onClick={() => setToolMode('scale')}
              data-lumina-tooltip="Scale 3D Gizmo"
              data-tooltip-shortcut="S"
              aria-label="Scale"
              className={toolBtnCls(toolMode === 'scale')}
            >
              <Scale3d className="w-4 h-4" strokeWidth={1.8} />
            </button>

            <div className="w-px h-5 shrink-0 bg-black/[0.08] dark:bg-white/[0.08] mx-0.5" />

            {/* Direct 3D Shape Creation */}
            <button
              type="button"
              onClick={() => handleAddObject(createShapeObject('box', doc.objects.length))}
              data-lumina-tooltip="Add 3D Cube"
              data-tooltip-shortcut="B"
              aria-label="Add 3D Cube"
              className={toolBtnCls(false)}
            >
              <Box className="w-4 h-4" strokeWidth={1.8} />
            </button>
            <button
              type="button"
              onClick={() => handleAddObject(createShapeObject('sphere', doc.objects.length))}
              data-lumina-tooltip="Add 3D Sphere"
              data-tooltip-shortcut="O"
              aria-label="Add 3D Sphere"
              className={toolBtnCls(false)}
            >
              <Circle className="w-4 h-4" strokeWidth={1.8} />
            </button>

            <button
              ref={shapesBtnRef}
              type="button"
              onClick={() => setOpenMenu((m) => (m === 'shapes' ? null : 'shapes'))}
              data-lumina-tooltip="More 3D Shapes & Logo Badges"
              aria-label="More 3D shapes"
              className={`h-8 px-1.5 shrink-0 rounded-lg flex items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                openMenu === 'shapes'
                  ? 'bg-black/[0.07] dark:bg-white/[0.1] text-[#181B20] dark:text-[#ECEFF4]'
                  : 'text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.05] dark:hover:bg-white/[0.07]'
              }`}
            >
              <Shapes className="w-4 h-4" strokeWidth={1.8} />
              <ChevronDown className="w-2.5 h-2.5 opacity-75" />
            </button>

            <div className="w-px h-5 shrink-0 bg-black/[0.08] dark:bg-white/[0.08] mx-0.5" />

            {/* 3D Text & Vector Emblems / SVG */}
            <button
              type="button"
              onClick={() => handleAddObject(createTextObject('LUMINA', 0.9))}
              data-lumina-tooltip="Add 3D Text"
              data-tooltip-shortcut="T"
              aria-label="Add 3D Text"
              className={toolBtnCls(false)}
            >
              <Type className="w-4 h-4" strokeWidth={1.8} />
            </button>

            <button
              ref={emblemsBtnRef}
              type="button"
              onClick={() => setOpenMenu((m) => (m === 'emblems' ? null : 'emblems'))}
              data-lumina-tooltip="Add 3D Vector Emblem or Upload SVG"
              aria-label="Add 3D emblem or SVG"
              className={`h-8 px-1.5 shrink-0 rounded-lg flex items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                openMenu === 'emblems'
                  ? 'bg-black/[0.07] dark:bg-white/[0.1] text-[#181B20] dark:text-[#ECEFF4]'
                  : 'text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.05] dark:hover:bg-white/[0.07]'
              }`}
            >
              <Sparkles className="w-4 h-4" strokeWidth={1.8} />
              <ChevronDown className="w-2.5 h-2.5 opacity-75" />
            </button>

            <div className="w-px h-5 shrink-0 bg-black/[0.08] dark:bg-white/[0.08] mx-0.5" />

            {/* Quick Color Swatch */}
            <button
              ref={colorBtnRef}
              type="button"
              disabled={!selectedObj}
              onClick={() => setOpenMenu((m) => (m === 'color' ? null : 'color'))}
              data-lumina-tooltip={selectedObj ? 'Selected object color' : 'Select an object to recolor'}
              aria-label="Object color"
              className="w-8 h-8 shrink-0 rounded-[9px] flex items-center justify-center hover:bg-black/[0.05] dark:hover:bg-white/[0.07] disabled:opacity-40 cursor-pointer"
            >
              <span
                className="w-4 h-4 rounded-[5px] border border-black/20 dark:border-white/25"
                style={{ backgroundColor: selectedObj?.color ?? '#2563EB' }}
              />
            </button>
          </div>
        </div>

        {/* 4. Floating Left Drawer (Templates OR Layers — closed by default so canvas breathes!) */}
        {leftDrawer !== 'none' && (
          <aside
            onPointerDown={(e) => e.stopPropagation()}
            onWheel={(e) => e.stopPropagation()}
            className={`absolute left-3 top-[58px] bottom-[56px] z-20 w-[236px] max-w-[calc(100vw-24px)] rounded-[14px] flex flex-col overflow-hidden ${floatingCardCls}`}
          >
            <div className="px-3 py-2 border-b border-black/[0.06] dark:border-white/[0.07] flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-1.5 min-w-0">
                {leftDrawer === 'templates' ? (
                  <LayoutGrid className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA] shrink-0" />
                ) : (
                  <Layers className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA] shrink-0" />
                )}
                <span className="text-xs font-semibold truncate">
                  {leftDrawer === 'templates' ? '3D Templates' : `Objects (${doc.objects.length})`}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setLeftDrawer('none')}
                className="h-6 w-6 rounded-md inline-flex items-center justify-center text-[#64748B] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {leftDrawer === 'templates' && (
              <div className="flex-1 min-h-0 flex flex-col">
                <div className="px-2.5 pt-2 pb-1.5 flex items-center gap-1 flex-wrap border-b border-black/[0.05] dark:border-white/[0.06]">
                  {TEMPLATE_CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setTemplateCategory(cat)}
                      className={miniSegCls(templateCategory === cat)}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
                <div className="flex-1 overflow-y-auto island-scroll p-2 space-y-1.5">
                  {filteredTemplates.map((tpl) => {
                    const emSvg = tpl.emblemId ? emblemMap.get(tpl.emblemId) : undefined;
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => {
                          const nextScene = tpl.build();
                          commitDoc(() => nextScene, false);
                          setSelectedId(nextScene.objects[0]?.id ?? null);
                          if (tpl.camera) {
                            setCameraView(tpl.camera);
                            engineRef.current?.setCameraView(tpl.camera);
                          }
                        }}
                        className="w-full p-2 rounded-[10px] border border-black/[0.06] dark:border-white/[0.07] bg-black/[0.015] dark:bg-white/[0.02] hover:border-[#2563EB]/45 hover:bg-[#2563EB]/[0.04] flex items-center gap-2.5 text-left transition-colors cursor-pointer"
                      >
                        <div
                          className="w-9 h-9 rounded-[8px] shrink-0 flex items-center justify-center border border-black/10 dark:border-white/10"
                          style={{ background: tpl.secondary }}
                        >
                          {emSvg ? (
                            <span
                              className="w-5 h-5 block [&>svg]:w-full [&>svg]:h-full [&>svg]:fill-current"
                              style={{ color: tpl.accent }}
                              dangerouslySetInnerHTML={{ __html: emSvg }}
                            />
                          ) : (
                            <Box className="w-4 h-4" style={{ color: tpl.accent }} />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-[11.5px] font-semibold truncate">{tpl.name}</div>
                          <div className="text-[10px] text-[#64748B] dark:text-[#94A3B8] truncate">
                            {tpl.subtitle}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {leftDrawer === 'layers' && (
              <div className="flex-1 overflow-y-auto island-scroll p-2 space-y-1">
                {doc.objects.length === 0 ? (
                  <p className="text-[11px] text-[#64748B] text-center py-6">No objects on canvas yet</p>
                ) : (
                  doc.objects.map((obj) => {
                    const isSel = obj.id === selectedId;
                    return (
                      <div
                        key={obj.id}
                        className={`group px-2 py-1.5 rounded-[8px] flex items-center gap-1.5 text-xs transition-colors ${
                          isSel
                            ? 'bg-[#2563EB]/12 text-[#2563EB] dark:text-[#60A5FA]'
                            : 'hover:bg-black/[0.04] dark:hover:bg-white/[0.05]'
                        }`}
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/15 dark:border-white/20"
                          style={{ backgroundColor: obj.color }}
                        />
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedId(obj.id);
                            setInspectorOpen(true);
                          }}
                          className="flex-1 min-w-0 text-left truncate font-medium text-[11.5px] cursor-pointer"
                        >
                          {obj.name}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            commitDoc(
                              (p) => ({
                                ...p,
                                objects: p.objects.map((o) =>
                                  o.id === obj.id ? { ...o, visible: !o.visible } : o
                                ),
                              }),
                              false
                            )
                          }
                          className="p-0.5 opacity-70 hover:opacity-100 cursor-pointer"
                          title={obj.visible ? 'Hide' : 'Show'}
                        >
                          {obj.visible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            commitDoc(
                              (p) => ({
                                ...p,
                                objects: p.objects.map((o) =>
                                  o.id === obj.id ? { ...o, locked: !o.locked } : o
                                ),
                              }),
                              false
                            )
                          }
                          className="p-0.5 opacity-70 hover:opacity-100 cursor-pointer"
                          title={obj.locked ? 'Unlock' : 'Lock'}
                        >
                          {obj.locked ? <Lock className="w-3 h-3" /> : <LockOpen className="w-3 h-3" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            commitDoc(
                              (p) => ({ ...p, objects: p.objects.filter((o) => o.id !== obj.id) }),
                              false
                            );
                            if (selectedId === obj.id) setSelectedId(null);
                          }}
                          className="p-0.5 text-rose-500 opacity-0 group-hover:opacity-100 cursor-pointer"
                          title="Delete"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </aside>
        )}

        {/* 5. Compact Floating Right Inspector (1:1 visual match with DrawPropertiesPanel) */}
        {inspectorOpen && (
          <aside
            aria-label="3D Properties"
            onPointerDown={(e) => e.stopPropagation()}
            onWheel={(e) => e.stopPropagation()}
            className={`absolute right-3 top-[58px] max-h-[calc(100%-74px)] z-20 w-[216px] max-w-[calc(100vw-24px)] overflow-y-auto island-scroll rounded-[14px] p-2.5 space-y-2.5 ${floatingCardCls}`}
          >
            {selectedObj ? (
              <>
                {/* Object Header */}
                <div className="flex items-center justify-between gap-1 pb-1.5 border-b border-black/[0.06] dark:border-white/[0.07]">
                  <input
                    value={selectedObj.name}
                    onChange={(e) => updateSelected({ name: e.target.value })}
                    className="flex-1 min-w-0 bg-transparent text-[11.5px] font-semibold tracking-[-0.01em] outline-none truncate"
                  />
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={handleDuplicateSelected}
                      title="Duplicate (Ctrl+D)"
                      className="h-6 w-6 rounded-md hover:bg-black/[0.06] dark:hover:bg-white/[0.09] text-[#475569] dark:text-[#CBD5E1] inline-flex items-center justify-center cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={handleDeleteSelected}
                      title="Delete (Del)"
                      className="h-6 w-6 rounded-md hover:bg-rose-500/15 text-rose-500 inline-flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setInspectorOpen(false)}
                      title="Close inspector (I)"
                      className="h-6 w-6 rounded-md hover:bg-black/[0.06] dark:hover:bg-white/[0.09] text-[#64748B] inline-flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                {/* Text-Specific Controls */}
                {selectedObj.kind === 'text' && (
                  <div className="space-y-2 pb-2 border-b border-black/[0.06] dark:border-white/[0.07]">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
                      3D Text
                    </div>
                    <input
                      type="text"
                      value={selectedObj.text ?? ''}
                      maxLength={24}
                      onChange={(e) =>
                        updateSelected({ text: e.target.value, name: `Text "${e.target.value || '3D'}"` })
                      }
                      placeholder="Type 3D text…"
                      className="w-full h-7 px-2 rounded-[7px] border border-black/[0.09] dark:border-white/[0.11] bg-black/[0.02] dark:bg-white/[0.04] text-xs outline-none focus:border-[#2563EB]"
                    />
                    <div className="grid grid-cols-3 gap-0.5 p-0.5 rounded-[7px] bg-black/[0.04] dark:bg-white/[0.05]">
                      {STUDIO3D_FONTS.map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => updateSelected({ fontId: f.id }, false)}
                          className={miniSegCls(selectedObj.fontId === f.id)}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                    <label className="block space-y-0.5">
                      <div className="flex justify-between text-[10px] text-[#64748B] dark:text-[#94A3B8]">
                        <span>Depth</span>
                        <span className="font-mono tabular-nums">{(selectedObj.depth ?? 0.36).toFixed(2)}</span>
                      </div>
                      <input
                        type="range"
                        min={0.08}
                        max={1.1}
                        step={0.02}
                        value={selectedObj.depth ?? 0.36}
                        onChange={(e) => updateSelected({ depth: parseFloat(e.target.value) })}
                        className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
                      />
                    </label>
                    <label className="block space-y-0.5">
                      <div className="flex justify-between text-[10px] text-[#64748B] dark:text-[#94A3B8]">
                        <span>Curve Arc</span>
                        <span className="font-mono tabular-nums">{(selectedObj.curveArc ?? 0).toFixed(2)}</span>
                      </div>
                      <input
                        type="range"
                        min={-0.5}
                        max={0.5}
                        step={0.02}
                        value={selectedObj.curveArc ?? 0}
                        onChange={(e) => updateSelected({ curveArc: parseFloat(e.target.value) })}
                        className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
                      />
                    </label>
                  </div>
                )}

                {/* Emblem / SVG Controls */}
                {(selectedObj.kind === 'emblem' || selectedObj.kind === 'svg') && (
                  <div className="space-y-2 pb-2 border-b border-black/[0.06] dark:border-white/[0.07]">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
                      Extrusion
                    </div>
                    <label className="block space-y-0.5">
                      <div className="flex justify-between text-[10px] text-[#64748B] dark:text-[#94A3B8]">
                        <span>Depth</span>
                        <span className="font-mono tabular-nums">{(selectedObj.depth ?? 0.32).toFixed(2)}</span>
                      </div>
                      <input
                        type="range"
                        min={0.08}
                        max={1.0}
                        step={0.02}
                        value={selectedObj.depth ?? 0.32}
                        onChange={(e) => updateSelected({ depth: parseFloat(e.target.value) })}
                        className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
                      />
                    </label>
                    <label className="block space-y-0.5">
                      <div className="flex justify-between text-[10px] text-[#64748B] dark:text-[#94A3B8]">
                        <span>Bevel</span>
                        <span className="font-mono tabular-nums">
                          {(selectedObj.bevelThickness ?? 0.045).toFixed(3)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={0.12}
                        step={0.005}
                        value={selectedObj.bevelThickness ?? 0.045}
                        onChange={(e) => {
                          const v = parseFloat(e.target.value);
                          updateSelected({ bevelThickness: v, bevelSize: v * 0.65 });
                        }}
                        className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
                      />
                    </label>
                  </div>
                )}

                {/* Shape Quick-Swap */}
                {selectedObj.kind === 'shape' && (
                  <div className="space-y-1.5 pb-2 border-b border-black/[0.06] dark:border-white/[0.07]">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
                      Shape
                    </div>
                    <div className="grid grid-cols-3 gap-0.5 p-0.5 rounded-[7px] bg-black/[0.04] dark:bg-white/[0.05]">
                      {(
                        [
                          { id: 'box', label: 'Cube' },
                          { id: 'sphere', label: 'Sphere' },
                          { id: 'cylinder', label: 'Cyl' },
                          { id: 'torus', label: 'Ring' },
                          { id: 'octahedron', label: 'Crystal' },
                          { id: 'plate-hex', label: 'Badge' },
                        ] as { id: Shape3DPrimitive; label: string }[]
                      ).map((sh) => (
                        <button
                          key={sh.id}
                          type="button"
                          onClick={() => updateSelected({ shape: sh.id }, false)}
                          className={miniSegCls(selectedObj.shape === sh.id)}
                        >
                          {sh.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Color & Material */}
                <div className="space-y-2 pb-2 border-b border-black/[0.06] dark:border-white/[0.07]">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
                      Material
                    </span>
                    <div className="flex items-center gap-1.5">
                      <label className="inline-flex items-center gap-1 text-[10px] text-[#64748B] cursor-pointer">
                        <span>Face</span>
                        <input
                          type="color"
                          value={selectedObj.color}
                          onChange={(e) => updateSelected({ color: e.target.value })}
                          className="w-4 h-4 rounded border border-black/20 bg-transparent cursor-pointer"
                        />
                      </label>
                      {(selectedObj.kind === 'text' || selectedObj.kind === 'emblem') && (
                        <label className="inline-flex items-center gap-1 text-[10px] text-[#64748B] cursor-pointer">
                          <span>Side</span>
                          <input
                            type="color"
                            value={selectedObj.sideColor ?? selectedObj.color}
                            onChange={(e) => updateSelected({ sideColor: e.target.value })}
                            className="w-4 h-4 rounded border border-black/20 bg-transparent cursor-pointer"
                          />
                        </label>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-5 gap-1">
                    {QUICK_PALETTE.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => updateSelected({ color: hex }, false)}
                        className={`h-5 rounded-[5px] border transition-transform cursor-pointer ${
                          selectedObj.color.toLowerCase() === hex.toLowerCase()
                            ? 'ring-2 ring-[#2563EB] scale-95 border-white'
                            : 'border-black/15 dark:border-white/20 hover:scale-105'
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>

                  <div className="grid grid-cols-4 gap-0.5 p-0.5 rounded-[7px] bg-black/[0.04] dark:bg-white/[0.05]">
                    {(Object.keys(FINISH_PRESETS) as MaterialFinishId[]).map((fid) => {
                      const fp = FINISH_PRESETS[fid];
                      return (
                        <button
                          key={fid}
                          type="button"
                          onClick={() =>
                            updateSelected(
                              {
                                finish: fid,
                                metalness: fp.metalness,
                                roughness: fp.roughness,
                                clearcoat: fp.clearcoat,
                                emissiveIntensity: fp.emissiveIntensity,
                                ...(fp.defaultColor ? { color: fp.defaultColor } : {}),
                              },
                              false
                            )
                          }
                          className={miniSegCls(selectedObj.finish === fid)}
                        >
                          {fp.label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="block space-y-0.5">
                      <div className="flex justify-between text-[10px] text-[#64748B]">
                        <span>Metal</span>
                        <span className="font-mono">{Math.round(selectedObj.metalness * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={selectedObj.metalness}
                        onChange={(e) => updateSelected({ metalness: parseFloat(e.target.value) })}
                        className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
                      />
                    </label>
                    <label className="block space-y-0.5">
                      <div className="flex justify-between text-[10px] text-[#64748B]">
                        <span>Rough</span>
                        <span className="font-mono">{Math.round(selectedObj.roughness * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min={0.04}
                        max={0.95}
                        step={0.02}
                        value={selectedObj.roughness}
                        onChange={(e) => updateSelected({ roughness: parseFloat(e.target.value) })}
                        className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
                      />
                    </label>
                  </div>
                </div>

                {/* Transform X / Y / Z */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
                      Transform
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        updateSelected(
                          { position: [0, 1.0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
                          false
                        )
                      }
                      className="text-[10px] font-medium text-[#2563EB] dark:text-[#60A5FA] hover:underline cursor-pointer"
                    >
                      Reset
                    </button>
                  </div>

                  {(['position', 'rotation', 'scale'] as const).map((field) => {
                    const label = field === 'position' ? 'Pos' : field === 'rotation' ? 'Rot°' : 'Scale';
                    const step = field === 'rotation' ? 5 : 0.1;
                    const vec = selectedObj[field];
                    return (
                      <div key={field} className="space-y-0.5">
                        <div className="text-[10px] text-[#64748B] dark:text-[#94A3B8]">{label}</div>
                        <div className="grid grid-cols-3 gap-1">
                          {(['X', 'Y', 'Z'] as const).map((axis, idx) => (
                            <div key={axis} className="relative">
                              <span className="pointer-events-none absolute left-1.5 top-1/2 -translate-y-1/2 text-[9px] font-mono text-[#64748B]">
                                {axis}
                              </span>
                              <input
                                type="number"
                                step={step}
                                value={vec[idx]}
                                onChange={(e) => {
                                  const val = parseFloat(e.target.value);
                                  if (Number.isNaN(val)) return;
                                  const next: [number, number, number] = [...vec];
                                  next[idx] = val;
                                  updateSelected({ [field]: next });
                                }}
                                className={numInputCls}
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            ) : (
              /* Scene & Lighting Inspector when nothing is selected */
              <>
                <div className="flex items-center justify-between gap-1 pb-1.5 border-b border-black/[0.06] dark:border-white/[0.07]">
                  <div className="flex items-center gap-1.5">
                    <Sun className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                    <span className="text-[11.5px] font-semibold">Canvas &amp; Stage</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setInspectorOpen(false)}
                    className="h-6 w-6 rounded-md hover:bg-black/[0.06] dark:hover:bg-white/[0.09] text-[#64748B] inline-flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
                    Canvas Backdrop
                  </div>
                  <div className="grid grid-cols-2 gap-0.5 p-0.5 rounded-[7px] bg-black/[0.04] dark:bg-white/[0.05]">
                    {(
                      [
                        { id: 'auto', label: 'Match Theme' },
                        { id: 'light', label: 'Light' },
                        { id: 'dark', label: 'Dark' },
                        { id: 'transparent', label: 'Transparent' },
                      ] as { id: SceneBackdropMode; label: string }[]
                    ).map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => updateEnv({ backdrop: b.id })}
                        className={miniSegCls(doc.env.backdrop === b.id)}
                      >
                        {b.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
                    Studio Lighting
                  </div>
                  <div className="grid grid-cols-2 gap-0.5 p-0.5 rounded-[7px] bg-black/[0.04] dark:bg-white/[0.05]">
                    {(
                      [
                        { id: 'studio', label: 'Clean Studio' },
                        { id: 'warm', label: 'Warm Gold' },
                        { id: 'cool', label: 'Cool Rim' },
                        { id: 'dramatic', label: 'Dramatic' },
                      ] as { id: SceneLightingMode; label: string }[]
                    ).map((l) => (
                      <button
                        key={l.id}
                        type="button"
                        onClick={() => updateEnv({ lighting: l.id })}
                        className={miniSegCls(doc.env.lighting === l.id)}
                      >
                        {l.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1 pt-1 border-t border-black/[0.06] dark:border-white/[0.07]">
                  <button
                    type="button"
                    onClick={() => updateEnv({ showGrid: !doc.env.showGrid })}
                    className={menuItemCls}
                  >
                    <Grid className="w-3.5 h-3.5 text-[#64748B]" />
                    <span className="flex-1">Canvas Grid</span>
                    <span className="text-[10.5px] font-mono text-[#2563EB] dark:text-[#60A5FA]">
                      {doc.env.showGrid ? 'ON' : 'OFF'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => updateEnv({ showFloor: !doc.env.showFloor })}
                    className={menuItemCls}
                  >
                    <Square className="w-3.5 h-3.5 text-[#64748B]" />
                    <span className="flex-1">Ground Shadow</span>
                    <span className="text-[10.5px] font-mono text-[#2563EB] dark:text-[#60A5FA]">
                      {doc.env.showFloor ? 'ON' : 'OFF'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => updateEnv({ autoSpin: !doc.env.autoSpin })}
                    className={menuItemCls}
                  >
                    <RotateCw className="w-3.5 h-3.5 text-[#64748B]" />
                    <span className="flex-1">Turntable Spin</span>
                    <span className="text-[10.5px] font-mono text-[#2563EB] dark:text-[#60A5FA]">
                      {doc.env.autoSpin ? 'ON' : 'OFF'}
                    </span>
                  </button>
                </div>

                <p className="text-[10.5px] leading-relaxed text-[#64748B] dark:text-[#94A3B8] pt-1 border-t border-black/[0.06] dark:border-white/[0.07]">
                  Click any 3D object on the canvas to select, move, rotate, resize, or change its text and material.
                </p>
              </>
            )}
          </aside>
        )}

        {/* 6. Floating Bottom-Left Dock (1:1 visual match with DrawBottomControls) */}
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="pointer-events-none absolute bottom-3 left-3 right-3 z-20 flex items-center justify-between gap-2"
        >
          <div className={`pointer-events-auto flex items-center gap-0.5 px-1.5 py-1 rounded-[12px] ${floatingCardCls}`}>
            <button
              type="button"
              disabled={history.length === 0}
              onClick={handleUndo}
              data-lumina-tooltip="Undo (Ctrl+Z)"
              className="w-7 h-7 rounded-[7px] flex items-center justify-center text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] disabled:opacity-35 cursor-pointer"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={future.length === 0}
              onClick={handleRedo}
              data-lumina-tooltip="Redo (Ctrl+Y)"
              className="w-7 h-7 rounded-[7px] flex items-center justify-center text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] disabled:opacity-35 cursor-pointer"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>

            <div className="w-px h-4 bg-black/[0.08] dark:bg-white/[0.08] mx-1" />

            {CAMERA_BUTTONS.map((cam) => (
              <button
                key={cam.id}
                type="button"
                onClick={() => {
                  setCameraView(cam.id);
                  engineRef.current?.setCameraView(cam.id);
                }}
                className={`h-7 px-2 rounded-[7px] text-[11px] font-medium transition-colors cursor-pointer ${
                  cameraView === cam.id
                    ? 'bg-[#2563EB] text-white'
                    : 'text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.05] dark:hover:bg-white/[0.07]'
                }`}
              >
                {cam.label}
              </button>
            ))}

            <button
              type="button"
              onClick={() => {
                setCameraView('hero');
                engineRef.current?.setCameraView('hero');
              }}
              data-lumina-tooltip="Reset camera view"
              className="w-7 h-7 rounded-[7px] flex items-center justify-center text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="hidden sm:block text-[11px] text-[#64748B] dark:text-[#94A3B8] pr-1">
            {doc.objects.length} {doc.objects.length === 1 ? 'object' : 'objects'} · Drag canvas to orbit · Click object to edit
          </div>
        </div>
      </div>

      {/* Portal Flyout Popovers (never clipped!) */}
      {openMenu &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverRef}
            onPointerDown={(e) => e.stopPropagation()}
            style={{
              position: 'fixed',
              top: menuPos.top,
              left: menuPos.left,
              zIndex: 9999,
              width:
                openMenu === 'emblems'
                  ? 276
                  : openMenu === 'shapes'
                    ? 248
                    : openMenu === 'color'
                      ? 204
                      : 224,
            }}
            className={`rounded-[12px] p-1.5 ${floatingCardCls}`}
          >
            {/* Canvas Menu */}
            {openMenu === 'canvas' && (
              <div className="space-y-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    projectInputRef.current?.click();
                  }}
                  className={menuItemCls}
                >
                  <FolderOpen className="w-3.5 h-3.5 text-[#64748B]" />
                  <span>Open (.lumina3d.json)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    handleSaveProject();
                  }}
                  className={menuItemCls}
                >
                  <Save className="w-3.5 h-3.5 text-[#64748B]" />
                  <span>Save 3D Scene</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    svgInputRef.current?.click();
                  }}
                  className={menuItemCls}
                >
                  <Upload className="w-3.5 h-3.5 text-[#2563EB]" />
                  <span>Import Custom .SVG</span>
                </button>
                <div className="my-1 border-t border-black/[0.06] dark:border-white/[0.07]" />
                <button
                  type="button"
                  onClick={() => updateEnv({ showGrid: !doc.env.showGrid })}
                  className={menuItemCls}
                >
                  <Grid className="w-3.5 h-3.5 text-[#64748B]" />
                  <span className="flex-1">Show Grid</span>
                  <span className="text-[10.5px] font-mono text-[#2563EB]">
                    {doc.env.showGrid ? 'ON' : 'OFF'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    commitDoc((p) => ({ ...p, objects: [] }), false);
                    setSelectedId(null);
                  }}
                  className={`${menuItemCls} text-rose-600 dark:text-rose-400`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear 3D Canvas</span>
                </button>
              </div>
            )}

            {/* Export Menu */}
            {openMenu === 'export' && (
              <div className="space-y-0.5">
                <button
                  type="button"
                  onClick={() => void handleExportPng(true)}
                  className={menuItemCls}
                >
                  <ImageIcon className="w-3.5 h-3.5 text-[#2563EB]" />
                  <span>Transparent PNG (Logo)</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleExportPng(false)}
                  className={menuItemCls}
                >
                  <Download className="w-3.5 h-3.5 text-[#64748B]" />
                  <span>Full Canvas PNG</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleExportGlb()}
                  className={menuItemCls}
                >
                  <Box className="w-3.5 h-3.5 text-[#2563EB]" />
                  <span>Export 3D Model (.GLB)</span>
                </button>
              </div>
            )}

            {/* More Shapes Flyout */}
            {openMenu === 'shapes' && (
              <div className="space-y-2 p-1">
                {(['3D Solids', 'Logo Badges'] as const).map((group) => (
                  <div key={group}>
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] px-1 mb-1">
                      {group}
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      {SHAPE_FLYOUT_ITEMS.filter((i) => i.group === group).map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            setOpenMenu(null);
                            handleAddObject(createShapeObject(item.id, doc.objects.length));
                          }}
                          className="px-2 py-1.5 rounded-[7px] flex items-center gap-1.5 text-[11px] font-medium hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer text-left"
                        >
                          <span className="text-[#2563EB] dark:text-[#60A5FA]">{shapeIcon(item.id)}</span>
                          <span className="truncate">{item.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* 3D Emblems & SVG Flyout */}
            {openMenu === 'emblems' && (
              <div className="space-y-2 p-1">
                <div className="flex items-center justify-between px-1">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
                    3D Vector Emblems
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      svgInputRef.current?.click();
                    }}
                    className="text-[10.5px] font-medium text-[#2563EB] dark:text-[#60A5FA] hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Upload .SVG</span>
                  </button>
                </div>
                <div className="grid grid-cols-4 gap-1">
                  {STUDIO3D_EMBLEMS.map((em) => (
                    <button
                      key={em.id}
                      type="button"
                      onClick={() => {
                        setOpenMenu(null);
                        handleAddObject(createEmblemObject(em.id, em.label));
                      }}
                      className="h-12 rounded-[8px] border border-black/[0.06] dark:border-white/[0.08] hover:border-[#2563EB]/50 hover:bg-[#2563EB]/[0.06] flex flex-col items-center justify-center gap-1 cursor-pointer transition-colors"
                    >
                      <span
                        className="w-4 h-4 text-[#181B20] dark:text-[#ECEFF4] [&>svg]:w-full [&>svg]:h-full [&>svg]:fill-current"
                        dangerouslySetInnerHTML={{ __html: em.svg }}
                      />
                      <span className="text-[9.5px] text-[#64748B] dark:text-[#94A3B8] truncate max-w-[90%]">
                        {em.label}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Quick Color Flyout */}
            {openMenu === 'color' && selectedObj && (
              <div className="p-1 space-y-2">
                <div className="grid grid-cols-5 gap-1.5">
                  {QUICK_PALETTE.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => {
                        updateSelected({ color: hex }, false);
                        setOpenMenu(null);
                      }}
                      className="h-6 rounded-[6px] border border-black/15 dark:border-white/20 cursor-pointer hover:scale-105 transition-transform"
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
                <label className="flex items-center justify-between text-[11px] px-0.5 cursor-pointer">
                  <span className="text-[#64748B]">Custom Color</span>
                  <input
                    type="color"
                    value={selectedObj.color}
                    onChange={(e) => updateSelected({ color: e.target.value })}
                    className="w-6 h-6 rounded border border-black/15 bg-transparent cursor-pointer"
                  />
                </label>
              </div>
            )}
          </div>,
          document.body
        )}
    </div>
  );
};

export default Lumina3DWorkspace;
