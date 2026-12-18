import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Box,
  ChevronDown,
  ChevronUp,
  Download,
  Eye,
  GraduationCap,
  Grid,
  ImagePlus,
  Layers,
  Lightbulb,
  Palette,
  RotateCcw,
  Sliders,
  Sun,
  Upload,
} from 'lucide-react';
import type { DrawElement } from '../types/draw';
import {
  DEFAULT_STUDIO3D_CONFIG,
  LEARN_3D_LESSONS,
  LIGHTING_PRESETS,
  LOGO_3D_PRESETS,
  MATERIAL_PRESETS,
  STUDIO3D_EMBLEMS,
  STUDIO3D_FONTS,
} from './emblems3d';
import { Lumina3DStudioEngine, type Studio3DEngineStats } from './studioEngine';
import type {
  Learn3DLesson,
  Studio3DBackdropId,
  Studio3DBackingPlate,
  Studio3DCameraPresetId,
  Studio3DConfig,
  Studio3DLayout,
  Studio3DLightingPresetId,
  Studio3DMaterialPresetId,
  Studio3DMode,
} from './types3d';

type DockTab = 'design' | 'shape' | 'materials' | 'lighting' | 'learn';
type MaterialSlot = 'front' | 'side' | 'emblem' | 'plate';

export interface Studio3DModalProps {
  open: boolean;
  isDark?: boolean;
  /** Selected elements on the 2D canvas (or all visible elements if none selected) */
  canvasElements: DrawElement[];
  selectedElementCount: number;
  onClose: () => void;
  onPlaceOnCanvas: (pngBlob: Blob, label: string) => Promise<void> | void;
  onNotify?: (title: string, description: string, variant?: 'info' | 'warning' | 'error') => void;
}

const MATERIAL_SWATCH_ORDER: Studio3DMaterialPresetId[] = [
  'brushed-gold',
  'liquid-chrome',
  'obsidian-gloss',
  'anodized-cobalt',
  'emerald-glass',
  'rose-copper',
  'matte-ceramic',
  'neon-plasma',
  'iridescent-pearl',
  'carbon-slate',
];

const CAMERA_VIEWS: Array<{ id: Studio3DCameraPresetId; label: string }> = [
  { id: 'hero', label: 'Hero' },
  { id: 'front', label: 'Front' },
  { id: 'bevel', label: 'Bevel' },
  { id: 'top-iso', label: 'Top' },
  { id: 'low-angle', label: 'Low' },
];

const BACKING_PLATES: Array<{ id: Studio3DBackingPlate; label: string }> = [
  { id: 'none', label: 'None' },
  { id: 'rounded-square', label: 'Square' },
  { id: 'circle-coin', label: 'Coin' },
  { id: 'hex-badge', label: 'Hexagon' },
  { id: 'pill-bar', label: 'Capsule' },
];

const BACKDROP_OPTIONS: Array<{ id: Studio3DBackdropId; label: string; swatch: string }> = [
  { id: 'obsidian', label: 'Obsidian', swatch: '#0B0E14' },
  { id: 'slate', label: 'Slate', swatch: '#181E2C' },
  { id: 'midnight', label: 'Midnight', swatch: '#081124' },
  { id: 'studio-light', label: 'Gallery', swatch: '#EDF1F7' },
  {
    id: 'transparent',
    label: 'Alpha',
    swatch:
      'repeating-conic-gradient(#334155 0% 25%, #1e293b 0% 50%) 50% / 10px 10px',
  },
];

export function Studio3DModal({
  open,
  canvasElements,
  selectedElementCount,
  onClose,
  onPlaceOnCanvas,
  onNotify,
}: Studio3DModalProps) {
  const [config, setConfig] = useState<Studio3DConfig>(DEFAULT_STUDIO3D_CONFIG);
  const [activeTab, setActiveTab] = useState<DockTab>('design');
  const [materialSlot, setMaterialSlot] = useState<MaterialSlot>('front');
  const [dockExpanded, setDockExpanded] = useState(true);
  const [activeCamera, setActiveCamera] = useState<Studio3DCameraPresetId>('hero');
  const [activeLessonId, setActiveLessonId] = useState<string>(LEARN_3D_LESSONS[0].id);
  const [stats, setStats] = useState<Studio3DEngineStats>({
    triangles: 0,
    parts: 0,
    isSoftwareGl: false,
  });
  const [webglError, setWebglError] = useState<string | null>(null);
  const [exporting, setExporting] = useState<'canvas' | 'png' | 'glb' | null>(null);

  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<Lumina3DStudioEngine | null>(null);
  const svgInputRef = useRef<HTMLInputElement | null>(null);
  const configRef = useRef(config);
  configRef.current = config;

  const hasExtrudableCanvas = useMemo(
    () => canvasElements.some((el) => !el.isHidden && el.type !== 'frame' && el.type !== 'image'),
    [canvasElements]
  );

  const patchConfig = useCallback((patch: Partial<Studio3DConfig>) => {
    setConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  // Mount Three.js studio engine once while modal is open
  useEffect(() => {
    if (!open) return;
    const mount = canvasMountRef.current;
    if (!mount) return;
    setWebglError(null);

    try {
      const engine = new Lumina3DStudioEngine(mount, {
        onContextLost: () => setWebglError('3D graphics context paused. Click reload to restore.'),
        onContextRestored: () => setWebglError(null),
      });
      engineRef.current = engine;
      engine.setCanvasElements(canvasElements);
      const nextStats = engine.applyConfig(configRef.current);
      setStats(nextStats);
      return () => {
        engine.dispose();
        engineRef.current = null;
      };
    } catch (err) {
      setWebglError(err instanceof Error ? err.message : 'Unable to initialize 3D WebGL viewport.');
      return undefined;
    }
    // Intentionally mount engine once per modal open lifecycle
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Keep canvas elements synced when open
  useEffect(() => {
    if (!open || !engineRef.current) return;
    engineRef.current.setCanvasElements(canvasElements);
    if (configRef.current.mode === 'canvas-extrude') {
      setStats(engineRef.current.applyConfig(configRef.current));
    }
  }, [open, canvasElements]);

  // Push config changes to Three.js engine without remounting WebGL
  useEffect(() => {
    if (!open || !engineRef.current) return;
    const nextStats = engineRef.current.applyConfig(config);
    setStats(nextStats);
  }, [open, config]);

  // Keyboard shortcuts: Escape closes studio, H toggles dock visibility
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing =
        t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
      if (e.key === 'Escape') {
        if (typing) {
          (t as HTMLInputElement).blur();
        } else {
          e.preventDefault();
          onClose();
        }
        return;
      }
      if (!typing && (e.key === 'h' || e.key === 'H')) {
        e.preventDefault();
        setDockExpanded((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const handleCameraPreset = useCallback((preset: Studio3DCameraPresetId) => {
    setActiveCamera(preset);
    engineRef.current?.setCameraPreset(preset);
  }, []);

  const handleApplyMaterialSwatch = useCallback(
    (presetId: Studio3DMaterialPresetId) => {
      const spec = MATERIAL_PRESETS[presetId];
      if (!spec) return;
      if (materialSlot === 'front') {
        patchConfig({
          frontFinish: presetId,
          frontColor: spec.color,
          metalness: spec.metalness,
          roughness: spec.roughness,
          clearcoat: spec.clearcoat,
          emissiveIntensity: spec.emissiveIntensity,
        });
      } else if (materialSlot === 'side') {
        patchConfig({ sideFinish: presetId, sideColor: spec.color });
      } else if (materialSlot === 'emblem') {
        patchConfig({ emblemFinish: presetId, emblemColor: spec.color });
      } else {
        patchConfig({ plateFinish: presetId });
      }
    },
    [materialSlot, patchConfig]
  );

  const handleUploadSvg = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const text = typeof reader.result === 'string' ? reader.result : '';
        if (!text.includes('<svg')) {
          onNotify?.('Invalid SVG', 'Please choose a standard .svg vector logo file.', 'warning');
          return;
        }
        patchConfig({ customSvg: text, mode: 'svg-extrude' });
        onNotify?.('SVG Extruded', `Loaded "${file.name}" into 3D space.`, 'info');
      };
      reader.readAsText(file);
    },
    [onNotify, patchConfig]
  );

  const handlePlaceOnCanvas = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine) return;
    setExporting('canvas');
    try {
      const blob = await engine.captureTransparentPngBlob();
      const label = config.text.trim() || '3D Logo';
      await onPlaceOnCanvas(blob, label);
      onClose();
    } catch (err) {
      onNotify?.(
        '3D capture failed',
        err instanceof Error ? err.message : 'Could not render transparent PNG.',
        'error'
      );
    } finally {
      setExporting(null);
    }
  }, [config.text, onClose, onNotify, onPlaceOnCanvas]);

  const handleDownloadPng = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine) return;
    setExporting('png');
    try {
      const blob = await engine.captureTransparentPngBlob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${(config.text.trim() || 'lumina-3d-logo').toLowerCase().replace(/\s+/g, '-')}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      onNotify?.('Transparent PNG saved', 'Exported crisp alpha-cropped 3D logo PNG.', 'info');
    } catch (err) {
      onNotify?.(
        'PNG export failed',
        err instanceof Error ? err.message : 'Unable to export PNG.',
        'error'
      );
    } finally {
      setExporting(null);
    }
  }, [config.text, onNotify]);

  const handleExportGlb = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine) return;
    setExporting('glb');
    try {
      const blob = await engine.exportGlbBlob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${(config.text.trim() || 'lumina-3d-logo').toLowerCase().replace(/\s+/g, '-')}.glb`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      onNotify?.(
        '3D .GLB exported',
        'Compatible with Blender, VoxaGame, Unity, Unreal, and Three.js.',
        'info'
      );
    } catch (err) {
      onNotify?.(
        'GLB export failed',
        err instanceof Error ? err.message : 'Unable to export .GLB 3D model.',
        'error'
      );
    } finally {
      setExporting(null);
    }
  }, [config.text, onNotify]);

  const handleRunLesson = useCallback(
    (lesson: Learn3DLesson) => {
      setActiveLessonId(lesson.id);
      patchConfig(lesson.demoPatch);
      handleCameraPreset(lesson.cameraPreset);
    },
    [handleCameraPreset, patchConfig]
  );

  if (!open) return null;

  const isLightStage = config.backdrop === 'studio-light';
  const activeLesson =
    LEARN_3D_LESSONS.find((l) => l.id === activeLessonId) ?? LEARN_3D_LESSONS[0];
  const currentSlotFinish =
    materialSlot === 'front'
      ? config.frontFinish
      : materialSlot === 'side'
        ? config.sideFinish
        : materialSlot === 'emblem'
          ? config.emblemFinish
          : config.plateFinish;
  const currentSlotColor =
    materialSlot === 'front'
      ? config.frontColor
      : materialSlot === 'side'
        ? config.sideColor
        : materialSlot === 'emblem'
          ? config.emblemColor
          : MATERIAL_PRESETS[config.plateFinish]?.color ?? '#1E293B';

  const stageBgStyle: React.CSSProperties =
    config.backdrop === 'transparent'
      ? {
          backgroundImage:
            'repeating-conic-gradient(#1f2736 0% 25%, #141925 0% 50%)',
          backgroundSize: '20px 20px',
        }
      : config.backdrop === 'studio-light'
        ? { backgroundColor: '#EDF1F7' }
        : config.backdrop === 'midnight'
          ? { backgroundColor: '#081124' }
          : config.backdrop === 'slate'
            ? { backgroundColor: '#181E2C' }
            : { backgroundColor: '#0B0E14' };

  return (
    <div
      className="absolute inset-0 z-40 overflow-hidden select-none"
      style={stageBgStyle}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {/* Dedicated Empty WebGL Viewport Container (100% Unobstructed Center) */}
      <div
        ref={canvasMountRef}
        className="absolute inset-0 w-full h-full cursor-grab active:cursor-grabbing"
      />

      {/* Graceful WebGL Fallback */}
      {webglError && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#0B0E14] p-6">
          <div className="max-w-sm rounded-xl border border-white/10 bg-[#141824] p-5 text-center">
            <Box className="w-8 h-8 text-blue-400 mx-auto mb-2.5" />
            <h3 className="text-sm font-semibold text-white">3D Viewport Unavailable</h3>
            <p className="mt-1 text-xs text-slate-400">{webglError}</p>
            <button
              type="button"
              onClick={onClose}
              className="mt-4 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white cursor-pointer"
            >
              Return to Drawing
            </button>
          </div>
        </div>
      )}

      {/* Minimal Top Bar — 3 Clean Zones, No Backdrop Blur over WebGL, No Pills */}
      <header
        className={`absolute top-3 left-3 right-3 z-10 h-11 px-3 rounded-xl border flex items-center justify-between gap-4 ${
          isLightStage
            ? 'bg-white/95 border-slate-200 text-slate-900 shadow-sm'
            : 'bg-[#121621]/95 border-white/10 text-slate-100 shadow-lg'
        }`}
      >
        {/* Zone 1: Back + Title + Unboxed Tabular Metadata */}
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onClose}
            className={`h-8 px-2.5 rounded-lg inline-flex items-center gap-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              isLightStage
                ? 'hover:bg-slate-100 text-slate-700'
                : 'hover:bg-white/10 text-slate-200'
            }`}
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Canvas</span>
          </button>
          <div
            className={`w-px h-4 shrink-0 ${isLightStage ? 'bg-slate-200' : 'bg-white/10'}`}
          />
          <span className="text-sm font-semibold tracking-tight whitespace-nowrap shrink-0">
            3D Logo Studio
          </span>
          <span
            className={`hidden md:inline-flex items-center gap-1.5 text-[11px] font-mono tabular-nums whitespace-nowrap ${
              isLightStage ? 'text-slate-500' : 'text-slate-400'
            }`}
          >
            <span>{stats.triangles.toLocaleString()} tris</span>
            <span aria-hidden="true">·</span>
            <span>{stats.parts} parts</span>
          </span>
        </div>

        {/* Zone 2: Camera Presets + Quick Orbit Reset */}
        <div className="hidden sm:flex items-center gap-1">
          {CAMERA_VIEWS.map((view) => {
            const active = activeCamera === view.id;
            return (
              <button
                key={view.id}
                type="button"
                onClick={() => handleCameraPreset(view.id)}
                className={`h-7 px-2.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-blue-600 text-white'
                    : isLightStage
                      ? 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                      : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                {view.label}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => {
              setActiveCamera('hero');
              engineRef.current?.resetRotation();
            }}
            title="Reset 3D angle"
            aria-label="Reset 3D angle"
            className={`h-7 w-7 rounded-md inline-flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
              isLightStage
                ? 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'
                : 'text-slate-400 hover:bg-white/10 hover:text-white'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Zone 3: Export & Primary Action */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={exporting !== null}
            onClick={() => void handleExportGlb()}
            title="Download 3D .GLB model for Blender, VoxaGame, Unity or Three.js"
            className={`h-8 px-2.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50 ${
              isLightStage
                ? 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                : 'border-white/12 bg-[#1A2030] hover:bg-[#232B3E] text-slate-200'
            }`}
          >
            <Box className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">{exporting === 'glb' ? 'Saving…' : '.GLB'}</span>
          </button>
          <button
            type="button"
            disabled={exporting !== null}
            onClick={() => void handleDownloadPng()}
            title="Download transparent 3D PNG"
            className={`h-8 px-2.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50 ${
              isLightStage
                ? 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                : 'border-white/12 bg-[#1A2030] hover:bg-[#232B3E] text-slate-200'
            }`}
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">{exporting === 'png' ? 'Saving…' : 'PNG'}</span>
          </button>
          <button
            type="button"
            disabled={exporting !== null}
            onClick={() => void handlePlaceOnCanvas()}
            className="h-8 px-3.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <ImagePlus className="w-3.5 h-3.5" />
            <span>{exporting === 'canvas' ? 'Rendering…' : 'Place on Canvas'}</span>
          </button>
        </div>
      </header>

      {/* Subtle Orbit Hint when Controls are Collapsed */}
      {!dockExpanded && (
        <div
          className={`pointer-events-none absolute bottom-14 left-1/2 -translate-x-1/2 z-10 text-[11px] font-medium ${
            isLightStage ? 'text-slate-500' : 'text-slate-400'
          }`}
        >
          Drag to orbit · Scroll to zoom · Right-drag to pan
        </div>
      )}

      {/* Unified Collapsible Bottom Control Dock (Zero Side-Panel Occlusion) */}
      <div
        className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 w-[min(960px,96vw)] flex flex-col items-center transition-transform duration-200 ease-out"
        style={{
          transform: dockExpanded ? 'translateX(-50%) translateY(0)' : 'translateX(-50%) translateY(calc(100% - 34px))',
        }}
      >
        {/* Collapse / Expand Handle */}
        <button
          type="button"
          onClick={() => setDockExpanded((v) => !v)}
          className={`h-[30px] px-3.5 rounded-t-xl border border-b-0 inline-flex items-center gap-1.5 text-[11px] font-medium cursor-pointer transition-colors ${
            isLightStage
              ? 'bg-white border-slate-200 text-slate-600 hover:text-slate-900'
              : 'bg-[#121621] border-white/10 text-slate-300 hover:text-white'
          }`}
        >
          {dockExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
          <span>{dockExpanded ? 'Hide Controls (H)' : 'Show Controls (H)'}</span>
        </button>

        {/* Main Dock Panel (Solid Surface — No backdrop-filter over WebGL) */}
        <div
          className={`w-full rounded-2xl border overflow-hidden ${
            isLightStage
              ? 'bg-white border-slate-200 text-slate-900 shadow-xl'
              : 'bg-[#121621] border-white/10 text-slate-100 shadow-2xl'
          }`}
        >
          {/* Dock Navigation Tabs */}
          <div
            className={`px-3 h-10 border-b flex items-center justify-between gap-2 ${
              isLightStage ? 'border-slate-200 bg-slate-50/80' : 'border-white/10 bg-[#0E121B]'
            }`}
          >
            <div className="flex items-center gap-1 overflow-x-auto [scrollbar-width:none]">
              {(
                [
                  { id: 'design', label: 'Design', icon: <Layers className="w-3.5 h-3.5" /> },
                  { id: 'shape', label: 'Shape & Bevel', icon: <Sliders className="w-3.5 h-3.5" /> },
                  { id: 'materials', label: 'Materials', icon: <Palette className="w-3.5 h-3.5" /> },
                  { id: 'lighting', label: 'Lighting', icon: <Sun className="w-3.5 h-3.5" /> },
                  { id: 'learn', label: 'Learn 3D', icon: <GraduationCap className="w-3.5 h-3.5" /> },
                ] as const
              ).map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`h-7 px-3 rounded-lg inline-flex items-center gap-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-blue-600 text-white'
                        : isLightStage
                          ? 'text-slate-600 hover:bg-slate-200/70 hover:text-slate-900'
                          : 'text-slate-400 hover:bg-white/8 hover:text-slate-100'
                    }`}
                  >
                    {tab.icon}
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Quick Inspect Toggles right inside tab bar */}
            <div className="hidden md:flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => patchConfig({ showWireframe: !config.showWireframe })}
                className={`h-7 px-2.5 rounded-lg text-[11px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  config.showWireframe
                    ? 'bg-blue-600/20 text-blue-400 border border-blue-500/40'
                    : isLightStage
                      ? 'text-slate-600 hover:bg-slate-200/70'
                      : 'text-slate-400 hover:bg-white/8 hover:text-slate-200'
                }`}
              >
                <Grid className="w-3 h-3" />
                <span>Wireframe</span>
              </button>
              <button
                type="button"
                onClick={() => patchConfig({ showLightRig: !config.showLightRig })}
                className={`h-7 px-2.5 rounded-lg text-[11px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  config.showLightRig
                    ? 'bg-amber-500/20 text-amber-400 border border-amber-500/40'
                    : isLightStage
                      ? 'text-slate-600 hover:bg-slate-200/70'
                      : 'text-slate-400 hover:bg-white/8 hover:text-slate-200'
                }`}
              >
                <Lightbulb className="w-3 h-3" />
                <span>Light Rig</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  patchConfig({ explodedOffset: config.explodedOffset > 0.1 ? 0 : 0.72 })
                }
                className={`h-7 px-2.5 rounded-lg text-[11px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  config.explodedOffset > 0.1
                    ? 'bg-blue-600/20 text-blue-400 border border-blue-500/40'
                    : isLightStage
                      ? 'text-slate-600 hover:bg-slate-200/70'
                      : 'text-slate-400 hover:bg-white/8 hover:text-slate-200'
                }`}
              >
                <Eye className="w-3 h-3" />
                <span>Explode</span>
              </button>
            </div>
          </div>

          {/* Dock Tab Body — Compact 190px-220px Horizontal Layout */}
          <div className="p-3.5 max-h-[230px] overflow-y-auto island-scroll">
            {/* TAB 1: DESIGN */}
            {activeTab === 'design' && (
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 items-start">
                {/* Left Column: Text, Font, Source Mode */}
                <div className="md:col-span-5 space-y-2.5">
                  <div className="flex items-center gap-1 flex-wrap">
                    {(
                      [
                        { id: 'logo-text', label: 'Logo + Text' },
                        { id: 'text-only', label: 'Text' },
                        { id: 'emblem-only', label: 'Emblem' },
                        {
                          id: 'canvas-extrude',
                          label:
                            selectedElementCount > 0
                              ? `Canvas (${selectedElementCount})`
                              : 'From Canvas',
                        },
                      ] as Array<{ id: Studio3DMode; label: string }>
                    ).map((m) => {
                      const disabled = m.id === 'canvas-extrude' && !hasExtrudableCanvas;
                      const active = config.mode === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          disabled={disabled}
                          onClick={() => patchConfig({ mode: m.id })}
                          title={
                            disabled
                              ? 'Draw shapes or ink on the 2D canvas first to extrude them in 3D'
                              : undefined
                          }
                          className={`h-7 px-2.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed ${
                            active
                              ? 'bg-blue-600 text-white'
                              : isLightStage
                                ? 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                                : 'bg-white/6 text-slate-300 hover:bg-white/12'
                          }`}
                        >
                          {m.label}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => svgInputRef.current?.click()}
                      className={`h-7 px-2.5 rounded-md text-[11px] font-medium inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
                        config.mode === 'svg-extrude'
                          ? 'bg-blue-600 text-white'
                          : isLightStage
                            ? 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                            : 'bg-white/6 text-slate-300 hover:bg-white/12'
                      }`}
                    >
                      <Upload className="w-3 h-3" />
                      <span>SVG</span>
                    </button>
                  </div>

                  {(config.mode === 'logo-text' || config.mode === 'text-only') && (
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label
                          className={`block text-[10.5px] font-medium mb-1 ${
                            isLightStage ? 'text-slate-500' : 'text-slate-400'
                          }`}
                        >
                          Primary 3D Text
                        </label>
                        <input
                          type="text"
                          value={config.text}
                          maxLength={24}
                          placeholder="YOUR BRAND"
                          onChange={(e) => patchConfig({ text: e.target.value })}
                          className={`w-full h-8 px-2.5 rounded-lg border text-xs font-medium outline-none focus:border-blue-500 ${
                            isLightStage
                              ? 'bg-slate-50 border-slate-200 text-slate-900'
                              : 'bg-[#0B0E14] border-white/12 text-white'
                          }`}
                        />
                      </div>
                      <div>
                        <label
                          className={`block text-[10.5px] font-medium mb-1 ${
                            isLightStage ? 'text-slate-500' : 'text-slate-400'
                          }`}
                        >
                          Subtitle (Optional)
                        </label>
                        <input
                          type="text"
                          value={config.subtitle}
                          maxLength={28}
                          placeholder="EST. 2026"
                          onChange={(e) => patchConfig({ subtitle: e.target.value })}
                          className={`w-full h-8 px-2.5 rounded-lg border text-xs outline-none focus:border-blue-500 ${
                            isLightStage
                              ? 'bg-slate-50 border-slate-200 text-slate-900'
                              : 'bg-[#0B0E14] border-white/12 text-white'
                          }`}
                        />
                      </div>
                    </div>
                  )}

                  {/* Font Style & Layout Row */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {STUDIO3D_FONTS.map((f) => {
                      const active = config.fontId === f.id;
                      return (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => patchConfig({ fontId: f.id })}
                          className={`h-6 px-2 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                            active
                              ? 'bg-blue-600 text-white'
                              : isLightStage
                                ? 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                                : 'bg-white/6 text-slate-300 hover:bg-white/12'
                          }`}
                        >
                          {f.label}
                        </button>
                      );
                    })}
                  </div>

                  {/* Layout & Backing Plate */}
                  <div className="flex flex-wrap items-center gap-3 pt-0.5">
                    {config.mode === 'logo-text' && (
                      <div className="flex items-center gap-1">
                        <span
                          className={`text-[10.5px] mr-1 ${
                            isLightStage ? 'text-slate-500' : 'text-slate-400'
                          }`}
                        >
                          Lockup
                        </span>
                        {(
                          [
                            { id: 'emblem-top', label: 'Top' },
                            { id: 'emblem-left', label: 'Left' },
                            { id: 'emblem-behind', label: 'Layer' },
                          ] as Array<{ id: Studio3DLayout; label: string }>
                        ).map((lay) => (
                          <button
                            key={lay.id}
                            type="button"
                            onClick={() => patchConfig({ layout: lay.id })}
                            className={`h-6 px-2 rounded text-[11px] font-medium cursor-pointer ${
                              config.layout === lay.id
                                ? 'bg-blue-600 text-white'
                                : isLightStage
                                  ? 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                                  : 'bg-white/6 text-slate-300 hover:bg-white/12'
                            }`}
                          >
                            {lay.label}
                          </button>
                        ))}
                      </div>
                    )}
                    <div className="flex items-center gap-1">
                      <span
                        className={`text-[10.5px] mr-1 ${
                          isLightStage ? 'text-slate-500' : 'text-slate-400'
                        }`}
                      >
                        Badge
                      </span>
                      {BACKING_PLATES.map((bp) => (
                        <button
                          key={bp.id}
                          type="button"
                          onClick={() => patchConfig({ backingPlate: bp.id })}
                          className={`h-6 px-2 rounded text-[11px] font-medium cursor-pointer ${
                            config.backingPlate === bp.id
                              ? 'bg-blue-600 text-white'
                              : isLightStage
                                ? 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                                : 'bg-white/6 text-slate-300 hover:bg-white/12'
                          }`}
                        >
                          {bp.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Middle Column: 14 Crisp Vector Emblems */}
                <div className="md:col-span-4">
                  <div
                    className={`text-[10.5px] font-medium mb-1.5 ${
                      isLightStage ? 'text-slate-500' : 'text-slate-400'
                    }`}
                  >
                    3D Vector Emblem
                  </div>
                  <div className="grid grid-cols-7 gap-1.5">
                    {STUDIO3D_EMBLEMS.map((emb) => {
                      const active =
                        config.emblemId === emb.id &&
                        (config.mode === 'logo-text' || config.mode === 'emblem-only');
                      return (
                        <button
                          key={emb.id}
                          type="button"
                          title={emb.label}
                          onClick={() =>
                            patchConfig({
                              emblemId: emb.id,
                              mode:
                                config.mode === 'text-only' ||
                                config.mode === 'canvas-extrude' ||
                                config.mode === 'svg-extrude'
                                  ? 'logo-text'
                                  : config.mode,
                            })
                          }
                          className={`h-9 rounded-lg border flex items-center justify-center p-1.5 transition-colors cursor-pointer ${
                            active
                              ? 'border-blue-500 bg-blue-600/20 text-blue-400'
                              : isLightStage
                                ? 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300'
                                : 'border-white/10 bg-[#0B0E14] text-slate-300 hover:border-white/25 hover:text-white'
                          }`}
                        >
                          <span
                            className="w-5 h-5 block [&>svg]:w-full [&>svg]:h-full [&>svg]:fill-current"
                            dangerouslySetInnerHTML={{ __html: emb.svg }}
                          />
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Right Column: Curated 1-Click Starter Styles */}
                <div className="md:col-span-3">
                  <div
                    className={`text-[10.5px] font-medium mb-1.5 ${
                      isLightStage ? 'text-slate-500' : 'text-slate-400'
                    }`}
                  >
                    Studio Presets
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {LOGO_3D_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => patchConfig(preset.patch)}
                        title={preset.tagline}
                        className={`px-2 py-1.5 rounded-lg border text-left transition-colors cursor-pointer flex items-center gap-1.5 ${
                          isLightStage
                            ? 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800'
                            : 'border-white/10 bg-[#0B0E14] hover:border-white/25 text-slate-200'
                        }`}
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-sm shrink-0"
                          style={{ backgroundColor: preset.accentHex }}
                        />
                        <span className="text-[11px] font-medium truncate">{preset.name}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: SHAPE & BEVEL */}
            {activeTab === 'shape' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-x-5 gap-y-3">
                <SliderControl
                  label="Extrusion Depth"
                  hint="How far the 2D shape pushes out along the Z-axis."
                  value={config.depth}
                  min={0.08}
                  max={1.25}
                  step={0.02}
                  display={`${config.depth.toFixed(2)}u`}
                  isLight={isLightStage}
                  onChange={(v) => patchConfig({ depth: v })}
                />
                <SliderControl
                  label="Bevel Thickness"
                  hint="Forward height of the angled edge rim."
                  value={config.bevelThickness}
                  min={0}
                  max={0.18}
                  step={0.005}
                  display={`${config.bevelThickness.toFixed(3)}`}
                  isLight={isLightStage}
                  onChange={(v) => patchConfig({ bevelThickness: v, bevelEnabled: v > 0.002 })}
                />
                <SliderControl
                  label="Bevel Width"
                  hint="Outward spread of the sculpted chamfer."
                  value={config.bevelSize}
                  min={0}
                  max={0.14}
                  step={0.004}
                  display={`${config.bevelSize.toFixed(3)}`}
                  isLight={isLightStage}
                  onChange={(v) => patchConfig({ bevelSize: v, bevelEnabled: v > 0.002 })}
                />
                <SliderControl
                  label="Bevel Smoothness"
                  hint="1 = sharp geometric chamfer · 6+ = smooth rounded fillet."
                  value={config.bevelSegments}
                  min={1}
                  max={8}
                  step={1}
                  display={`${Math.round(config.bevelSegments)} seg`}
                  isLight={isLightStage}
                  onChange={(v) => patchConfig({ bevelSegments: Math.round(v) })}
                />
                <SliderControl
                  label="Curved Arc Bend"
                  hint="Wraps your 3D wordmark around a smooth studio cylinder."
                  value={config.curveArc}
                  min={-0.55}
                  max={0.55}
                  step={0.02}
                  display={`${Math.round(config.curveArc * 100)}%`}
                  isLight={isLightStage}
                  onChange={(v) => patchConfig({ curveArc: v })}
                />
                <SliderControl
                  label="Exploded View"
                  hint="Separates Backing Plate, Text, and Emblem layers in Z-space."
                  value={config.explodedOffset}
                  min={0}
                  max={1}
                  step={0.02}
                  display={`${Math.round(config.explodedOffset * 100)}%`}
                  isLight={isLightStage}
                  onChange={(v) => patchConfig({ explodedOffset: v })}
                />
              </div>
            )}

            {/* TAB 3: MATERIALS (PBR) */}
            {activeTab === 'materials' && (
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
                {/* Slot Picker + Swatches */}
                <div className="md:col-span-7 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1">
                      {(
                        [
                          { id: 'front', label: 'Front Face' },
                          { id: 'side', label: 'Bevel & Sides' },
                          { id: 'emblem', label: 'Emblem' },
                          { id: 'plate', label: 'Badge Plate' },
                        ] as Array<{ id: MaterialSlot; label: string }>
                      ).map((slot) => (
                        <button
                          key={slot.id}
                          type="button"
                          onClick={() => setMaterialSlot(slot.id)}
                          className={`h-7 px-2.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                            materialSlot === slot.id
                              ? 'bg-blue-600 text-white'
                              : isLightStage
                                ? 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                                : 'bg-white/6 text-slate-300 hover:bg-white/12'
                          }`}
                        >
                          {slot.label}
                        </button>
                      ))}
                    </div>
                    <label className="inline-flex items-center gap-1.5 text-[11px] cursor-pointer">
                      <span className={isLightStage ? 'text-slate-500' : 'text-slate-400'}>
                        Tint
                      </span>
                      <input
                        type="color"
                        value={currentSlotColor}
                        onChange={(e) => {
                          const hex = e.target.value;
                          if (materialSlot === 'front') patchConfig({ frontColor: hex });
                          else if (materialSlot === 'side') patchConfig({ sideColor: hex });
                          else if (materialSlot === 'emblem') patchConfig({ emblemColor: hex });
                        }}
                        className="w-6 h-6 rounded border-0 bg-transparent cursor-pointer"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-5 gap-1.5">
                    {MATERIAL_SWATCH_ORDER.map((id) => {
                      const spec = MATERIAL_PRESETS[id];
                      const active = currentSlotFinish === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => handleApplyMaterialSwatch(id)}
                          className={`px-2 py-1.5 rounded-lg border text-left transition-colors cursor-pointer flex items-center gap-1.5 ${
                            active
                              ? 'border-blue-500 bg-blue-600/15'
                              : isLightStage
                                ? 'border-slate-200 bg-slate-50 hover:border-slate-300'
                                : 'border-white/10 bg-[#0B0E14] hover:border-white/25'
                          }`}
                        >
                          <span
                            className="w-4 h-4 rounded-full shrink-0 border border-white/20"
                            style={{ background: spec.swatchGradient }}
                          />
                          <span className="text-[10.5px] font-medium truncate">{spec.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  <p
                    className={`text-[11px] leading-snug ${
                      isLightStage ? 'text-slate-500' : 'text-slate-400'
                    }`}
                  >
                    {MATERIAL_PRESETS[currentSlotFinish]?.learnNote}
                  </p>
                </div>

                {/* Live PBR Sliders for Front Face */}
                <div className="md:col-span-5 grid grid-cols-2 gap-x-4 gap-y-2.5">
                  <SliderControl
                    label="Metalness"
                    hint="0 = ceramic/plastic · 1 = raw metal"
                    value={config.metalness}
                    min={0}
                    max={1}
                    step={0.02}
                    display={`${Math.round(config.metalness * 100)}%`}
                    isLight={isLightStage}
                    onChange={(v) => patchConfig({ metalness: v })}
                  />
                  <SliderControl
                    label="Roughness"
                    hint="0 = mirror · 0.6+ = soft matte"
                    value={config.roughness}
                    min={0.04}
                    max={0.95}
                    step={0.02}
                    display={`${Math.round(config.roughness * 100)}%`}
                    isLight={isLightStage}
                    onChange={(v) => patchConfig({ roughness: v })}
                  />
                  <SliderControl
                    label="Clearcoat"
                    hint="Adds glossy car-paint lacquer layer"
                    value={config.clearcoat}
                    min={0}
                    max={1}
                    step={0.02}
                    display={`${Math.round(config.clearcoat * 100)}%`}
                    isLight={isLightStage}
                    onChange={(v) => patchConfig({ clearcoat: v })}
                  />
                  <SliderControl
                    label="Self Glow"
                    hint="Emissive radiance for neon logos"
                    value={config.emissiveIntensity}
                    min={0}
                    max={2}
                    step={0.05}
                    display={`${config.emissiveIntensity.toFixed(2)}`}
                    isLight={isLightStage}
                    onChange={(v) => patchConfig({ emissiveIntensity: v })}
                  />
                </div>
              </div>
            )}

            {/* TAB 4: LIGHTING & STAGE */}
            {activeTab === 'lighting' && (
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
                <div className="md:col-span-6">
                  <div
                    className={`text-[10.5px] font-medium mb-1.5 ${
                      isLightStage ? 'text-slate-500' : 'text-slate-400'
                    }`}
                  >
                    3-Point Studio Lighting Rig
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                    {(Object.keys(LIGHTING_PRESETS) as Studio3DLightingPresetId[]).map((id) => {
                      const lp = LIGHTING_PRESETS[id];
                      const active = config.lightingPreset === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => patchConfig({ lightingPreset: id })}
                          className={`p-2 rounded-lg border text-left transition-colors cursor-pointer ${
                            active
                              ? 'border-blue-500 bg-blue-600/15'
                              : isLightStage
                                ? 'border-slate-200 bg-slate-50 hover:border-slate-300'
                                : 'border-white/10 bg-[#0B0E14] hover:border-white/25'
                          }`}
                        >
                          <div className="flex items-center gap-1.5">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: lp.keyColor }}
                            />
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: lp.rimColor }}
                            />
                            <span className="text-[11px] font-semibold truncate">{lp.label}</span>
                          </div>
                          <p
                            className={`mt-0.5 text-[10px] leading-tight line-clamp-1 ${
                              isLightStage ? 'text-slate-500' : 'text-slate-400'
                            }`}
                          >
                            {lp.description}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="md:col-span-6 space-y-2.5">
                  <div>
                    <div
                      className={`text-[10.5px] font-medium mb-1.5 ${
                        isLightStage ? 'text-slate-500' : 'text-slate-400'
                      }`}
                    >
                      Stage Backdrop
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {BACKDROP_OPTIONS.map((bd) => {
                        const active = config.backdrop === bd.id;
                        return (
                          <button
                            key={bd.id}
                            type="button"
                            onClick={() => patchConfig({ backdrop: bd.id })}
                            className={`h-8 px-2.5 rounded-lg border inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer ${
                              active
                                ? 'border-blue-500 bg-blue-600/15'
                                : isLightStage
                                  ? 'border-slate-200 bg-slate-50 hover:border-slate-300'
                                  : 'border-white/10 bg-[#0B0E14] hover:border-white/25'
                            }`}
                          >
                            <span
                              className="w-3.5 h-3.5 rounded border border-white/20 shrink-0"
                              style={{ background: bd.swatch }}
                            />
                            <span>{bd.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap pt-1">
                    <ToggleChip
                      label="Studio Floor & Shadow"
                      active={config.showFloor}
                      isLight={isLightStage}
                      onClick={() => patchConfig({ showFloor: !config.showFloor })}
                    />
                    <ToggleChip
                      label="Show 3-Point Light Rig"
                      active={config.showLightRig}
                      isLight={isLightStage}
                      onClick={() => patchConfig({ showLightRig: !config.showLightRig })}
                    />
                    <ToggleChip
                      label="Turntable Spin"
                      active={config.autoTurntable}
                      isLight={isLightStage}
                      onClick={() => patchConfig({ autoTurntable: !config.autoTurntable })}
                    />
                  </div>
                </div>
              </div>
            )}

            {/* TAB 5: INTERACTIVE LEARN 3D WORKBENCH */}
            {activeTab === 'learn' && (
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 items-start">
                <div className="md:col-span-5 grid grid-cols-2 gap-1.5">
                  {LEARN_3D_LESSONS.map((lesson) => {
                    const active = activeLesson.id === lesson.id;
                    return (
                      <button
                        key={lesson.id}
                        type="button"
                        onClick={() => handleRunLesson(lesson)}
                        className={`p-2 rounded-lg border text-left transition-colors cursor-pointer ${
                          active
                            ? 'border-blue-500 bg-blue-600/15'
                            : isLightStage
                              ? 'border-slate-200 bg-slate-50 hover:border-slate-300'
                              : 'border-white/10 bg-[#0B0E14] hover:border-white/25'
                        }`}
                      >
                        <div className="text-[10px] font-mono tabular-nums text-blue-400">
                          {lesson.number}. {lesson.concept}
                        </div>
                        <div className="text-xs font-semibold truncate mt-0.5">{lesson.title}</div>
                      </button>
                    );
                  })}
                </div>

                <div
                  className={`md:col-span-7 p-3 rounded-xl border ${
                    isLightStage
                      ? 'border-slate-200 bg-slate-50'
                      : 'border-white/10 bg-[#0B0E14]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-sm font-semibold">
                      {activeLesson.number}. {activeLesson.title}
                    </h4>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleRunLesson(activeLesson)}
                        className="h-7 px-2.5 rounded-md bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-medium cursor-pointer whitespace-nowrap"
                      >
                        Demonstrate Live
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveTab(activeLesson.targetTab)}
                        className={`h-7 px-2.5 rounded-md border text-[11px] font-medium cursor-pointer whitespace-nowrap ${
                          isLightStage
                            ? 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                            : 'border-white/15 bg-white/5 text-slate-200 hover:bg-white/10'
                        }`}
                      >
                        Practice in Tab
                      </button>
                    </div>
                  </div>
                  <p
                    className={`mt-1.5 text-xs leading-relaxed ${
                      isLightStage ? 'text-slate-600' : 'text-slate-300'
                    }`}
                  >
                    {activeLesson.explanation}
                  </p>
                  <p
                    className={`mt-2 text-[11px] font-medium ${
                      isLightStage ? 'text-blue-700' : 'text-blue-300'
                    }`}
                  >
                    Tip: {activeLesson.proTip}
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Hidden SVG Upload Input */}
      <input
        ref={svgInputRef}
        type="file"
        accept=".svg,image/svg+xml"
        onChange={handleUploadSvg}
        className="hidden"
      />
    </div>
  );
}

interface SliderControlProps {
  label: string;
  hint: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  isLight: boolean;
  onChange: (value: number) => void;
}

function SliderControl({
  label,
  hint,
  value,
  min,
  max,
  step,
  display,
  isLight,
  onChange,
}: SliderControlProps) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2">
        <span className={`text-[11px] font-medium ${isLight ? 'text-slate-700' : 'text-slate-200'}`}>
          {label}
        </span>
        <span
          className={`text-[11px] font-mono tabular-nums ${
            isLight ? 'text-blue-700' : 'text-blue-400'
          }`}
        >
          {display}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="w-full h-1.5 accent-blue-600 cursor-pointer"
      />
      <p className={`text-[10px] leading-tight ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
        {hint}
      </p>
    </div>
  );
}

function ToggleChip({
  label,
  active,
  isLight,
  onClick,
}: {
  label: string;
  active: boolean;
  isLight: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`h-7 px-2.5 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
        active
          ? 'border-blue-500 bg-blue-600 text-white'
          : isLight
            ? 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300'
            : 'border-white/10 bg-[#0B0E14] text-slate-300 hover:border-white/25'
      }`}
    >
      {label}
    </button>
  );
}
