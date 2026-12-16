import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Layers } from 'lucide-react';
import { ConfirmModal } from '../components/ConfirmModal';
import { useTheme } from '../contexts/ThemeContext';
import { DrawActionsBar } from './components/DrawActionsBar';
import { DrawPropertiesPanel } from './components/DrawPropertiesPanel';
import { DrawShortcutsPopover } from './components/DrawShortcutsPopover';
import { DrawToolbar } from './components/DrawToolbar';
import { DEFAULT_STYLE, getFontCss, resolveStrokeForTheme } from './constants/defaults';
import { renderBackgroundAndGrid, renderLaserTrail, renderSelectionAndGuides } from './engine/canvasOverlays';
import {
  exportToPngBlob,
  exportToSvgString,
  parseSceneJson,
  serializeScene,
  triggerFileDownload,
} from './engine/exportScene';
import { renderDrawElement } from './engine/roughRenderer';
import { buildConnectorPoints } from './geometry/arrows';
import { randomSeed, uid } from './geometry/math';
import { useCanvasViewport } from './hooks/useCanvasViewport';
import { useDrawHistory } from './hooks/useDrawHistory';
import { useDrawInteraction } from './hooks/useDrawInteraction';
import { useDrawKeyboard } from './hooks/useDrawKeyboard';
import { STARTER_TEMPLATES, type DiagramTemplate } from './templates/starterDiagrams';
import type {
  DrawElement,
  EditingTextState,
  StyleConfig,
  ToolId,
} from './types/draw';

export interface LuminaDrawWorkspaceProps {
  isActive?: boolean;
  onNotify?: (title: string, description: string, variant?: 'info' | 'warning' | 'error') => void;
}

export function LuminaDrawWorkspace({ isActive = true, onNotify }: LuminaDrawWorkspaceProps) {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';

  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textAreaRef = useRef<HTMLTextAreaElement>(null);

  const [viewportSize, setViewportSize] = useState({ width: 960, height: 640 });
  const [activeTool, setActiveTool] = useState<ToolId>('select');
  const [toolLocked, setToolLocked] = useState(false);
  const [styleConfig, setStyleConfig] = useState<StyleConfig>(DEFAULT_STYLE);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [spacePressed, setSpacePressed] = useState(false);
  const [editingText, setEditingText] = useState<EditingTextState | null>(null);
  const [draftText, setDraftText] = useState('');
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  const {
    elements,
    elementsRef,
    gridEnabled,
    setGridEnabled,
    snapToGrid,
    setSnapToGrid,
    canUndo,
    canRedo,
    setLiveElements,
    commitSnapshot,
    applyChange,
    undo,
    redo,
  } = useDrawHistory();

  const {
    camera,
    cameraRef,
    screenToScene,
    sceneToScreen,
    panBy,
    zoomAtPoint,
    zoomByFactor,
    resetZoom,
    zoomToFit,
  } = useCanvasViewport();

  const startEditText = useCallback((state: EditingTextState) => {
    setEditingText(state);
    setDraftText(state.initialText);
    window.setTimeout(() => {
      textAreaRef.current?.focus();
      textAreaRef.current?.select();
    }, 0);
  }, []);

  const commitEditingText = useCallback(() => {
    if (!editingText) return;
    const trimmed = draftText;
    const targetId = editingText.elementId;
    const isNewText = editingText.isNewTextElement;
    setEditingText(null);

    if (isNewText && !trimmed.trim()) {
      setLiveElements((prev) => prev.filter((el) => el.id !== targetId));
      setSelectedIds([]);
      return;
    }

    applyChange((prev) =>
      prev.map((el) => {
        if (el.id !== targetId) return el;
        if (el.type === 'text') {
          const lines = trimmed.split('\n');
          const longest = Math.max(1, ...lines.map((l) => l.length));
          return {
            ...el,
            text: trimmed,
            width: Math.max(40, longest * el.fontSize * 0.6),
            height: Math.max(el.fontSize * 1.4, lines.length * el.fontSize * 1.28),
            updatedAt: Date.now(),
          };
        }
        return { ...el, text: trimmed, updatedAt: Date.now() };
      })
    );
  }, [applyChange, draftText, editingText, setLiveElements]);

  const interaction = useDrawInteraction({
    canvasRef,
    elementsRef,
    selectedIds,
    setSelectedIds,
    activeTool,
    setActiveTool,
    toolLocked,
    styleConfig,
    snapToGrid,
    spacePressed,
    cameraRef,
    screenToScene,
    panBy,
    setLiveElements,
    commitSnapshot,
    onStartEditText: startEditText,
  });

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setViewportSize({ width: Math.floor(rect.width), height: Math.floor(rect.height) });
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const paintCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const w = viewportSize.width;
    const h = viewportSize.height;
    if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
    }

    ctx.save();
    ctx.scale(dpr, dpr);

    renderBackgroundAndGrid(ctx, w, h, camera, isDark, gridEnabled);

    ctx.save();
    ctx.translate(camera.x, camera.y);
    ctx.scale(camera.zoom, camera.zoom);

    for (const el of elements) {
      const dimmed = interaction.eraseHoverIds.has(el.id);
      const hideText = editingText?.elementId === el.id;
      renderDrawElement(ctx, el, isDark, dimmed, hideText);
    }

    const selectedEls = elements.filter((el) => selectedIds.includes(el.id));
    renderSelectionAndGuides(
      ctx,
      selectedEls,
      interaction.marqueeBox,
      interaction.snapBindTarget,
      camera.zoom,
      isDark
    );

    if (interaction.laserPoints.length > 0) {
      renderLaserTrail(ctx, interaction.laserPoints, Date.now(), camera.zoom);
    }

    ctx.restore();
    ctx.restore();
  }, [
    camera,
    editingText?.elementId,
    elements,
    gridEnabled,
    interaction.eraseHoverIds,
    interaction.laserPoints,
    interaction.marqueeBox,
    interaction.snapBindTarget,
    isDark,
    selectedIds,
    viewportSize.height,
    viewportSize.width,
  ]);

  useEffect(() => {
    paintCanvas();
  }, [paintCanvas]);

  useEffect(() => {
    if (interaction.laserPoints.length === 0) return;
    let rafId = 0;
    const tick = () => {
      const now = Date.now();
      const fresh = interaction.laserPoints.filter((p) => now - p.createdAt < 650);
      if (fresh.length === 0) {
        interaction.setLaserPoints([]);
        return;
      }
      paintCanvas();
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [interaction, paintCanvas]);

  const selectedElements = useMemo(
    () => elements.filter((el) => selectedIds.includes(el.id)),
    [elements, selectedIds]
  );

  const handleStyleChange = useCallback(
    (patch: Partial<StyleConfig>) => {
      setStyleConfig((prev) => ({ ...prev, ...patch }));
      if (selectedIds.length === 0) return;
      const selSet = new Set(selectedIds);
      applyChange((prev) =>
        prev.map((el) => {
          if (!selSet.has(el.id)) return el;
          const next = { ...el, ...patch, updatedAt: Date.now() };
          if (
            'elbowed' in patch &&
            (el.type === 'arrow' || el.type === 'line') &&
            el.points &&
            el.points.length >= 2
          ) {
            const p0 = { x: el.x + el.points[0].x, y: el.y + el.points[0].y };
            const p1 = {
              x: el.x + el.points[el.points.length - 1].x,
              y: el.y + el.points[el.points.length - 1].y,
            };
            const routed = buildConnectorPoints(p0, p1, Boolean(patch.elbowed));
            next.x = routed.x;
            next.y = routed.y;
            next.points = routed.points;
          }
          return next;
        })
      );
    },
    [applyChange, selectedIds]
  );

  const deleteSelection = useCallback(() => {
    if (selectedIds.length === 0) return;
    const del = new Set(selectedIds);
    applyChange((prev) =>
      prev
        .filter((el) => !del.has(el.id))
        .map((el) => ({
          ...el,
          startBinding: el.startBinding && del.has(el.startBinding.elementId) ? null : el.startBinding,
          endBinding: el.endBinding && del.has(el.endBinding.elementId) ? null : el.endBinding,
        }))
    );
    setSelectedIds([]);
  }, [applyChange, selectedIds]);

  const duplicateSelection = useCallback(
    (sourceList?: DrawElement[]) => {
      const targets = sourceList ?? selectedElements;
      if (targets.length === 0) return;
      const clones = targets.map((el) => ({
        ...el,
        id: uid(),
        x: el.x + 24,
        y: el.y + 24,
        seed: randomSeed(),
        points: el.points ? el.points.map((p) => ({ ...p })) : undefined,
        startBinding: null,
        endBinding: null,
        updatedAt: Date.now(),
      }));
      applyChange((prev) => [...prev, ...clones]);
      setSelectedIds(clones.map((c) => c.id));
    },
    [applyChange, selectedElements]
  );

  const reorderSelection = useCallback(
    (direction: 'front' | 'forward' | 'backward' | 'back') => {
      if (selectedIds.length === 0) return;
      const selSet = new Set(selectedIds);
      applyChange((prev) => {
        const next = [...prev];
        if (direction === 'front') {
          return [...next.filter((e) => !selSet.has(e.id)), ...next.filter((e) => selSet.has(e.id))];
        }
        if (direction === 'back') {
          return [...next.filter((e) => selSet.has(e.id)), ...next.filter((e) => !selSet.has(e.id))];
        }
        if (direction === 'forward') {
          for (let i = next.length - 2; i >= 0; i -= 1) {
            if (selSet.has(next[i].id) && !selSet.has(next[i + 1].id)) {
              [next[i], next[i + 1]] = [next[i + 1], next[i]];
            }
          }
          return next;
        }
        for (let i = 1; i < next.length; i += 1) {
          if (selSet.has(next[i].id) && !selSet.has(next[i - 1].id)) {
            [next[i], next[i - 1]] = [next[i - 1], next[i]];
          }
        }
        return next;
      });
    },
    [applyChange, selectedIds]
  );

  useDrawKeyboard({
    enabled: isActive && !editingText && !shortcutsOpen && !confirmClearOpen,
    elementsRef,
    selectedIds,
    selectedElements,
    viewportSize,
    setSelectedIds,
    setActiveTool,
    setToolLocked,
    setSpacePressed,
    setShortcutsOpen,
    undo,
    redo,
    deleteSelection,
    duplicateSelection,
    reorderSelection,
    applyChange,
    resetZoom,
    zoomToFit,
    onNotify,
  });

  const handleWheel = useCallback(
    (e: React.WheelEvent<HTMLCanvasElement>) => {
      const rect = canvasRef.current?.getBoundingClientRect();
      if (!rect) return;
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.1 : 0.91;
        zoomAtPoint(e.clientX - rect.left, e.clientY - rect.top, cameraRef.current.zoom * factor);
      } else {
        panBy(-e.deltaX, -e.deltaY);
      }
    },
    [cameraRef, panBy, zoomAtPoint]
  );

  const handleSaveJson = () => {
    const json = serializeScene(elements, gridEnabled, snapToGrid);
    triggerFileDownload(new Blob([json], { type: 'application/json' }), 'lumina-whiteboard.lumina-draw.json');
    onNotify?.('Scene saved', 'Downloaded .lumina-draw.json file', 'info');
  };

  const handleOpenFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseSceneJson(text);
      commitSnapshot(elementsRef.current, parsed.elements);
      if (typeof parsed.gridEnabled === 'boolean') setGridEnabled(parsed.gridEnabled);
      if (typeof parsed.snapToGrid === 'boolean') setSnapToGrid(parsed.snapToGrid);
      setSelectedIds([]);
      zoomToFit(parsed.elements, viewportSize.width, viewportSize.height);
      onNotify?.('Scene imported', `Loaded ${parsed.elements.length} element(s) from ${file.name}`, 'info');
    } catch (err) {
      onNotify?.('Import failed', err instanceof Error ? err.message : 'Invalid drawing file', 'error');
    }
  };

  const handleExportPng = async () => {
    try {
      const blob = await exportToPngBlob(elements, isDark, true);
      triggerFileDownload(blob, 'lumina-whiteboard.png');
      onNotify?.('PNG exported', 'Downloaded 2x high-resolution PNG', 'info');
    } catch (err) {
      onNotify?.('Export failed', err instanceof Error ? err.message : 'Could not export PNG', 'error');
    }
  };

  const handleCopyPng = async () => {
    try {
      const blob = await exportToPngBlob(elements, isDark, true);
      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        onNotify?.('Copied PNG', 'Diagram copied to clipboard', 'info');
      } else {
        triggerFileDownload(blob, 'lumina-whiteboard.png');
      }
    } catch {
      onNotify?.('Clipboard unavailable', 'Saved PNG download instead', 'warning');
      void handleExportPng();
    }
  };

  const handleExportSvg = () => {
    const svg = exportToSvgString(elements, isDark, true);
    triggerFileDownload(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), 'lumina-whiteboard.svg');
    onNotify?.('SVG exported', 'Downloaded clean vector SVG', 'info');
  };

  const handleInsertTemplate = (tpl: DiagramTemplate) => {
    const nextEls = tpl.createElements();
    const combined = [...elementsRef.current, ...nextEls];
    commitSnapshot(elementsRef.current, combined);
    setSelectedIds(nextEls.map((el) => el.id));
    zoomToFit(combined, viewportSize.width, viewportSize.height);
  };

  const editingElement = editingText
    ? elements.find((el) => el.id === editingText.elementId) ?? null
    : null;
  const editorPos = editingElement ? sceneToScreen(editingElement.x, editingElement.y) : null;

  const showProperties =
    selectedIds.length > 0 ||
    (activeTool !== 'select' && activeTool !== 'hand' && activeTool !== 'eraser' && activeTool !== 'laser');

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full overflow-hidden select-none bg-[#fcfcfd] dark:bg-[#12151c]"
    >
      <canvas
        ref={canvasRef}
        onPointerDown={interaction.handlePointerDown}
        onPointerMove={interaction.handlePointerMove}
        onPointerUp={interaction.handlePointerUp}
        onDoubleClick={interaction.handleDoubleClick}
        onWheel={handleWheel}
        style={{ cursor: interaction.cursorStyle, touchAction: 'none' }}
        className="block w-full h-full"
      />

      {elements.length === 0 && !editingText && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center p-6 text-center">
          <div className="max-w-md space-y-3">
            <h2 className="font-display text-lg font-semibold text-[#181B20]/75 dark:text-[#ECEFF4]/75">
              Lumina Whiteboard
            </h2>
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8] leading-relaxed">
              Pick a shape from the top toolbar or double-click anywhere to add text. Drag shapes, bind arrows automatically, or import an <code className="font-mono">.excalidraw</code> scene.
            </p>
            <div className="pointer-events-auto flex items-center justify-center gap-2 pt-1">
              {STARTER_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => handleInsertTemplate(tpl)}
                  className="px-3 py-1.5 rounded-lg border border-black/[0.09] dark:border-white/[0.1] bg-white/90 dark:bg-[#191d26]/90 text-xs font-medium text-[#181B20] dark:text-[#ECEFF4] hover:border-[#2563EB]/40 dark:hover:border-[#60A5FA]/40 inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <Layers className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                  <span>{tpl.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {editingElement && editorPos && (
        <textarea
          ref={textAreaRef}
          value={draftText}
          onChange={(e) => setDraftText(e.target.value)}
          onBlur={commitEditingText}
          onKeyDown={(e) => {
            if (e.key === 'Escape' || ((e.ctrlKey || e.metaKey) && e.key === 'Enter')) {
              e.preventDefault();
              commitEditingText();
            }
          }}
          placeholder="Type..."
          style={{
            left: editorPos.x,
            top: editorPos.y,
            width: Math.max(120, editingElement.width * camera.zoom),
            height: Math.max(36, editingElement.height * camera.zoom),
            font: getFontCss(
              editingElement.fontFamily,
              (editingElement.type === 'text' ? editingElement.fontSize : Math.min(editingElement.fontSize, 22)) *
                camera.zoom
            ),
            color: resolveStrokeForTheme(editingElement.strokeColor, isDark),
            textAlign: editingElement.type === 'text' ? editingElement.textAlign : 'center',
          }}
          className="absolute z-30 bg-transparent outline-none border border-dashed border-[#2563EB]/60 dark:border-[#60A5FA]/60 rounded px-1 resize-none overflow-hidden leading-[1.28]"
        />
      )}

      <div className="pointer-events-none absolute top-3 inset-x-0 z-20 flex justify-center px-16">
        <DrawToolbar
          activeTool={activeTool}
          toolLocked={toolLocked}
          onSelectTool={setActiveTool}
          onToggleLock={() => setToolLocked((v) => !v)}
        />
      </div>

      {showProperties && (
        <div className="pointer-events-none absolute top-14 left-3 z-20 bottom-14 flex items-start">
          <DrawPropertiesPanel
            styleConfig={styleConfig}
            selectedElements={selectedElements}
            onChangeStyle={handleStyleChange}
            onDuplicate={() => duplicateSelection()}
            onDelete={deleteSelection}
            onReorder={reorderSelection}
          />
        </div>
      )}

      <DrawActionsBar
        zoom={camera.zoom}
        canUndo={canUndo}
        canRedo={canRedo}
        gridEnabled={gridEnabled}
        snapToGrid={snapToGrid}
        elementCount={elements.length}
        onUndo={() => undo()}
        onRedo={() => redo()}
        onZoomIn={() => zoomByFactor(1.15, viewportSize.width, viewportSize.height)}
        onZoomOut={() => zoomByFactor(0.87, viewportSize.width, viewportSize.height)}
        onResetZoom={() => resetZoom(viewportSize.width, viewportSize.height)}
        onZoomToFit={() => zoomToFit(elements, viewportSize.width, viewportSize.height)}
        onToggleGrid={() => setGridEnabled((v) => !v)}
        onToggleSnap={() => setSnapToGrid((v) => !v)}
        onOpenFile={() => fileInputRef.current?.click()}
        onSaveJson={handleSaveJson}
        onExportPng={() => void handleExportPng()}
        onCopyPng={() => void handleCopyPng()}
        onExportSvg={handleExportSvg}
        onInsertTemplate={handleInsertTemplate}
        onRequestClear={() => setConfirmClearOpen(true)}
        onToggleShortcuts={() => setShortcutsOpen((v) => !v)}
      />

      <input
        ref={fileInputRef}
        type="file"
        accept=".json,.excalidraw"
        onChange={(e) => void handleOpenFileChange(e)}
        className="hidden"
      />

      <ConfirmModal
        open={confirmClearOpen}
        title="Clear whiteboard canvas?"
        description="This removes all drawings from the current canvas. You can still undo right after clearing if needed."
        confirmLabel="Clear canvas"
        variant="danger"
        onConfirm={() => {
          commitSnapshot(elementsRef.current, []);
          setSelectedIds([]);
          setConfirmClearOpen(false);
        }}
        onCancel={() => setConfirmClearOpen(false)}
      />

      <DrawShortcutsPopover open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
    </div>
  );
}
