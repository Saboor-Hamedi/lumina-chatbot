import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ConfirmModal } from '../components/ConfirmModal';
import { useTheme } from '../contexts/ThemeContext';
import { DrawActionsBar } from './components/DrawActionsBar';
import { DrawPropertiesPanel } from './components/DrawPropertiesPanel';
import { DrawShortcutsPopover } from './components/DrawShortcutsPopover';
import { DrawEmptyState, DrawTextOverlay } from './components/DrawTextOverlay';
import { DrawToolbar } from './components/DrawToolbar';
import { DEFAULT_STYLE } from './constants/defaults';
import { renderBackgroundAndGrid, renderLaserTrail, renderSelectionAndGuides } from './engine/canvasOverlays';
import {
  buildDiagramChatSummary,
  exportToPngBlob,
  exportToSvgString,
  parseSceneJson,
  serializeScene,
  triggerFileDownload,
} from './engine/exportScene';
import { createImageElementFromBlob } from './engine/imageCache';
import { renderDrawElement } from './engine/roughRenderer';
import { alignElements, groupElements, ungroupElements } from './geometry/align';
import { buildConnectorPoints } from './geometry/arrows';
import { randomSeed, uid } from './geometry/math';
import { useCanvasViewport } from './hooks/useCanvasViewport';
import { useDrawHistory } from './hooks/useDrawHistory';
import { useDrawInteraction } from './hooks/useDrawInteraction';
import { useDrawKeyboard } from './hooks/useDrawKeyboard';
import { type DiagramTemplate } from './templates/starterDiagrams';
import type { AlignMode, DrawElement, EditingTextState, StyleConfig, ToolId } from './types/draw';

export interface LuminaDrawWorkspaceProps {
  isActive?: boolean;
  onSendToChat?: (payload: { boardName: string; summary: string }) => void;
  onNotify?: (title: string, description: string, variant?: 'info' | 'warning' | 'error') => void;
}

export function LuminaDrawWorkspace({ isActive = true, onSendToChat, onNotify }: LuminaDrawWorkspaceProps) {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';

  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const textAreaRef = useRef<HTMLTextAreaElement>(null);

  const [viewportSize, setViewportSize] = useState({ width: 960, height: 640 });
  const [activeTool, setActiveTool] = useState<ToolId>('select');
  const [toolLocked, setToolLocked] = useState(false);
  const [penOnlyDraw, setPenOnlyDraw] = useState(false);
  const [styleConfig, setStyleConfig] = useState<StyleConfig>(DEFAULT_STYLE);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [spacePressed, setSpacePressed] = useState(false);
  const [editingText, setEditingText] = useState<EditingTextState | null>(null);
  const [draftText, setDraftText] = useState('');
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [imageTick, setImageTick] = useState(0);

  const {
    boards,
    activeBoard,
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
    switchBoard,
    createBoard,
    renameBoard,
    duplicateBoard,
    deleteBoard,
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
    penOnlyDraw,
    styleConfig,
    snapToGrid,
    spacePressed,
    cameraRef,
    screenToScene,
    panBy,
    zoomAtPoint,
    setLiveElements,
    commitSnapshot,
    onStartEditText: startEditText,
  });

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      const nextW = Math.floor(rect.width);
      const nextH = Math.floor(rect.height);
      if (nextW > 0 && nextH > 0) {
        setViewportSize((prev) =>
          prev.width === nextW && prev.height === nextH ? prev : { width: nextW, height: nextH }
        );
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const handleImageReady = useCallback(() => {
    setImageTick((t) => t + 1);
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
      renderDrawElement(
        ctx,
        el,
        isDark,
        interaction.eraseHoverIds.has(el.id),
        editingText?.elementId === el.id,
        handleImageReady
      );
    }

    const selectedEls = elements.filter((el) => selectedIds.includes(el.id));
    renderSelectionAndGuides(
      ctx,
      selectedEls,
      interaction.marqueeBox,
      interaction.snapBindTarget,
      interaction.alignmentGuides,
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
    handleImageReady,
    imageTick,
    interaction.alignmentGuides,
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

  const laserPointsRef = useRef(interaction.laserPoints);
  laserPointsRef.current = interaction.laserPoints;
  const paintCanvasRef = useRef(paintCanvas);
  paintCanvasRef.current = paintCanvas;
  const setLaserPoints = interaction.setLaserPoints;
  const hasLaserPoints = interaction.laserPoints.length > 0;

  useEffect(() => {
    if (!hasLaserPoints) return;
    let rafId = 0;
    const tick = () => {
      const now = Date.now();
      const pts = laserPointsRef.current;
      if (pts.length === 0 || pts.every((p) => now - p.createdAt >= 650)) {
        setLaserPoints((prev) => (prev.length === 0 ? prev : []));
        return;
      }
      paintCanvasRef.current();
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [hasLaserPoints, setLaserPoints]);

  const selectedElements = useMemo(
    () => elements.filter((el) => selectedIds.includes(el.id)),
    [elements, selectedIds]
  );

  const handleStyleChange = useCallback(
    (patch: Partial<StyleConfig> & { curved?: boolean }) => {
      const { curved, ...stylePatch } = patch;
      setStyleConfig((prev) => ({ ...prev, ...stylePatch }));
      if (selectedIds.length === 0) return;
      const selSet = new Set(selectedIds);
      applyChange((prev) =>
        prev.map((el) => {
          if (!selSet.has(el.id) || el.isLocked) return el;
          const next: DrawElement = { ...el, ...stylePatch, updatedAt: Date.now() };
          if ((el.type === 'arrow' || el.type === 'line') && el.points && el.points.length >= 2) {
            const p0 = { x: el.x + el.points[0].x, y: el.y + el.points[0].y };
            const p1 = { x: el.x + el.points[el.points.length - 1].x, y: el.y + el.points[el.points.length - 1].y };
            if (curved === true) {
              const dx = p1.x - p0.x;
              const dy = p1.y - p0.y;
              const len = Math.max(1, Math.hypot(dx, dy));
              const offset = Math.min(80, Math.max(24, len * 0.2));
              next.elbowed = false;
              next.points = [{ x: 0, y: 0 }, { x: dx, y: dy }];
              next.curvePoint = { x: dx / 2 - (dy / len) * offset, y: dy / 2 + (dx / len) * offset };
            } else if (curved === false || 'elbowed' in stylePatch) {
              const routed = buildConnectorPoints(p0, p1, Boolean(next.elbowed));
              next.x = routed.x;
              next.y = routed.y;
              next.points = routed.points;
              next.curvePoint = null;
            }
          }
          return next;
        })
      );
    },
    [applyChange, selectedIds]
  );

  const deleteSelection = useCallback(() => {
    const del = new Set(elementsRef.current.filter((e) => selectedIds.includes(e.id) && !e.isLocked).map((e) => e.id));
    if (del.size === 0) return;
    applyChange((prev) =>
      prev
        .filter((el) => !del.has(el.id))
        .map((el) => ({
          ...el,
          startBinding: el.startBinding && del.has(el.startBinding.elementId) ? null : el.startBinding,
          endBinding: el.endBinding && del.has(el.endBinding.elementId) ? null : el.endBinding,
        }))
    );
    setSelectedIds((prev) => prev.filter((id) => !del.has(id)));
  }, [applyChange, elementsRef, selectedIds]);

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
        isLocked: false,
        groupIds: undefined,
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
        if (direction === 'front') return [...next.filter((e) => !selSet.has(e.id)), ...next.filter((e) => selSet.has(e.id))];
        if (direction === 'back') return [...next.filter((e) => selSet.has(e.id)), ...next.filter((e) => !selSet.has(e.id))];
        if (direction === 'forward') {
          for (let i = next.length - 2; i >= 0; i -= 1) {
            if (selSet.has(next[i].id) && !selSet.has(next[i + 1].id)) [next[i], next[i + 1]] = [next[i + 1], next[i]];
          }
          return next;
        }
        for (let i = 1; i < next.length; i += 1) {
          if (selSet.has(next[i].id) && !selSet.has(next[i - 1].id)) [next[i], next[i - 1]] = [next[i - 1], next[i]];
        }
        return next;
      });
    },
    [applyChange, selectedIds]
  );

  const handleGroup = useCallback(() => applyChange((prev) => groupElements(prev, selectedIds)), [applyChange, selectedIds]);
  const handleUngroup = useCallback(() => applyChange((prev) => ungroupElements(prev, selectedIds)), [applyChange, selectedIds]);
  const handleToggleLockElements = useCallback(() => {
    if (selectedIds.length === 0) return;
    const selSet = new Set(selectedIds);
    const shouldLock = !selectedElements.some((el) => el.isLocked);
    applyChange((prev) => prev.map((el) => (selSet.has(el.id) ? { ...el, isLocked: shouldLock, updatedAt: Date.now() } : el)));
  }, [applyChange, selectedElements, selectedIds]);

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
    onGroup: handleGroup,
    onUngroup: handleUngroup,
    onToggleLockElements: handleToggleLockElements,
    applyChange,
    resetZoom,
    zoomToFit,
    onNotify,
  });

  const insertImageFileAt = useCallback(
    async (file: Blob, screenX: number, screenY: number) => {
      try {
        const pt = screenToScene(screenX, screenY);
        const imgEl = await createImageElementFromBlob(file, pt.x, pt.y);
        applyChange((prev) => [...prev, imgEl]);
        setSelectedIds([imgEl.id]);
        setActiveTool('select');
      } catch (err) {
        onNotify?.('Image failed', err instanceof Error ? err.message : 'Unable to insert image', 'error');
      }
    },
    [applyChange, onNotify, screenToScene]
  );

  useEffect(() => {
    if (!isActive) return;
    const onPaste = (e: ClipboardEvent) => {
      if (editingText) return;
      const imgItem = Array.from(e.clipboardData?.items ?? []).find((item) => item.type.startsWith('image/'));
      const blob = imgItem?.getAsFile();
      if (!blob) return;
      e.preventDefault();
      void insertImageFileAt(blob, viewportSize.width / 2, viewportSize.height / 2);
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [editingText, insertImageFileAt, isActive, viewportSize.height, viewportSize.width]);

  const handleWheel = useCallback(
    (e: React.WheelEvent<HTMLCanvasElement>) => {
      const rect = canvasRef.current?.getBoundingClientRect();
      if (!rect) return;
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        zoomAtPoint(e.clientX - rect.left, e.clientY - rect.top, cameraRef.current.zoom * (e.deltaY < 0 ? 1.1 : 0.91));
      } else {
        panBy(-e.deltaX, -e.deltaY);
      }
    },
    [cameraRef, panBy, zoomAtPoint]
  );

  const handleDropImage = (e: React.DragEvent<HTMLDivElement>) => {
    const file = Array.from(e.dataTransfer.files).find((f) => f.type.startsWith('image/'));
    if (!file) return;
    e.preventDefault();
    const rect = canvasRef.current?.getBoundingClientRect();
    void insertImageFileAt(file, rect ? e.clientX - rect.left : viewportSize.width / 2, rect ? e.clientY - rect.top : viewportSize.height / 2);
  };

  const handleOpenFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const parsed = parseSceneJson(await file.text());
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
      triggerFileDownload(blob, `${activeBoard.name.toLowerCase().replace(/\s+/g, '-')}.png`);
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
        triggerFileDownload(blob, `${activeBoard.name}.png`);
      }
    } catch {
      void handleExportPng();
    }
  };

  const handleInsertTemplate = (tpl: DiagramTemplate) => {
    const nextEls = tpl.createElements();
    const combined = [...elementsRef.current, ...nextEls];
    commitSnapshot(elementsRef.current, combined);
    setSelectedIds(nextEls.map((el) => el.id));
    zoomToFit(combined, viewportSize.width, viewportSize.height);
  };

  const editingElement = editingText ? elements.find((el) => el.id === editingText.elementId) ?? null : null;
  const editorPos = editingElement ? sceneToScreen(editingElement.x, editingElement.y) : null;
  const showProperties =
    selectedIds.length > 0 ||
    (activeTool !== 'select' && activeTool !== 'hand' && activeTool !== 'eraser' && activeTool !== 'laser');

  return (
    <div
      ref={containerRef}
      onDragOver={(e) => {
        if (Array.from(e.dataTransfer.types).includes('Files')) e.preventDefault();
      }}
      onDrop={handleDropImage}
      className="relative w-full h-full overflow-hidden select-none bg-[#fcfcfd] dark:bg-[#12151c]"
    >
      <canvas
        ref={canvasRef}
        onPointerDown={interaction.handlePointerDown}
        onPointerMove={interaction.handlePointerMove}
        onPointerUp={interaction.handlePointerUp}
        onPointerCancel={interaction.handlePointerUp}
        onDoubleClick={interaction.handleDoubleClick}
        onWheel={handleWheel}
        style={{ cursor: interaction.cursorStyle, touchAction: 'none' }}
        className="block w-full h-full"
      />

      {elements.length === 0 && !editingText && (
        <DrawEmptyState boardName={activeBoard.name} onInsertTemplate={handleInsertTemplate} />
      )}

      {editingElement && editorPos && (
        <DrawTextOverlay
          element={editingElement}
          screenPos={editorPos}
          zoom={camera.zoom}
          isDark={isDark}
          draftText={draftText}
          textAreaRef={textAreaRef}
          onChange={setDraftText}
          onCommit={commitEditingText}
        />
      )}

      <div className="pointer-events-none absolute top-3 inset-x-0 z-20 flex justify-center px-16">
        <DrawToolbar
          activeTool={activeTool}
          toolLocked={toolLocked}
          penOnlyDraw={penOnlyDraw}
          onSelectTool={setActiveTool}
          onToggleLock={() => setToolLocked((v) => !v)}
          onTogglePenOnly={() => {
            const next = !penOnlyDraw;
            setPenOnlyDraw(next);
            onNotify?.(
              next ? 'Stylus Palm Rejection ON' : 'Touch & Stylus Drawing ON',
              next ? 'Touch gestures now pan; stylus pen draws' : 'Finger touch and stylus both draw',
              'info'
            );
          }}
          onInsertImage={() => imageInputRef.current?.click()}
        />
      </div>

      {showProperties && (
        <div className="pointer-events-none absolute top-14 left-3 z-20 bottom-14 flex items-start">
          <DrawPropertiesPanel
            styleConfig={styleConfig}
            selectedElements={selectedElements}
            onChangeStyle={handleStyleChange}
            onAlign={(mode: AlignMode) => applyChange((prev) => alignElements(prev, selectedIds, mode))}
            onGroup={handleGroup}
            onUngroup={handleUngroup}
            onToggleLock={handleToggleLockElements}
            onDuplicate={() => duplicateSelection()}
            onDelete={deleteSelection}
            onReorder={reorderSelection}
          />
        </div>
      )}

      <DrawActionsBar
        boards={boards}
        activeBoard={activeBoard}
        zoom={camera.zoom}
        canUndo={canUndo}
        canRedo={canRedo}
        gridEnabled={gridEnabled}
        snapToGrid={snapToGrid}
        elementCount={elements.length}
        onSelectBoard={(id) => {
          switchBoard(id);
          setSelectedIds([]);
        }}
        onCreateBoard={() => {
          createBoard();
          setSelectedIds([]);
        }}
        onRenameBoard={renameBoard}
        onDuplicateBoard={(id) => {
          duplicateBoard(id);
          setSelectedIds([]);
        }}
        onDeleteBoard={(id) => {
          deleteBoard(id);
          setSelectedIds([]);
        }}
        onUndo={() => undo()}
        onRedo={() => redo()}
        onZoomIn={() => zoomByFactor(1.15, viewportSize.width, viewportSize.height)}
        onZoomOut={() => zoomByFactor(0.87, viewportSize.width, viewportSize.height)}
        onResetZoom={() => resetZoom(viewportSize.width, viewportSize.height)}
        onZoomToFit={() => zoomToFit(elements, viewportSize.width, viewportSize.height)}
        onToggleGrid={() => setGridEnabled((v) => !v)}
        onToggleSnap={() => setSnapToGrid((v) => !v)}
        onOpenFile={() => fileInputRef.current?.click()}
        onSaveJson={() => {
          const json = serializeScene(elements, gridEnabled, snapToGrid);
          triggerFileDownload(new Blob([json], { type: 'application/json' }), `${activeBoard.name}.lumina-draw.json`);
          onNotify?.('Scene saved', 'Downloaded .lumina-draw.json file', 'info');
        }}
        onExportPng={() => void handleExportPng()}
        onCopyPng={() => void handleCopyPng()}
        onExportSvg={() => {
          const svg = exportToSvgString(elements, isDark, true);
          triggerFileDownload(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), `${activeBoard.name}.svg`);
          onNotify?.('SVG exported', 'Downloaded clean vector SVG', 'info');
        }}
        onSendToChat={
          onSendToChat
            ? () => {
                if (elements.length > 0) {
                  onSendToChat({ boardName: activeBoard.name, summary: buildDiagramChatSummary(elements, activeBoard.name) });
                }
              }
            : undefined
        }
        onInsertTemplate={handleInsertTemplate}
        onRequestClear={() => setConfirmClearOpen(true)}
        onToggleShortcuts={() => setShortcutsOpen((v) => !v)}
      />

      <input ref={fileInputRef} type="file" accept=".json,.excalidraw" onChange={(e) => void handleOpenFileChange(e)} className="hidden" />
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void insertImageFileAt(f, viewportSize.width / 2, viewportSize.height / 2);
        }}
        className="hidden"
      />

      <ConfirmModal
        open={confirmClearOpen}
        title={`Clear "${activeBoard.name}"?`}
        description="This removes all elements from this board. You can still undo right after clearing."
        confirmLabel="Clear board"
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
