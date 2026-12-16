import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ConfirmModal } from '../components/ConfirmModal';
import { useTheme } from '../contexts/ThemeContext';
import { DrawBottomBar, DrawStudioHeader } from './components/DrawActionsBar';
import { DrawLuminaImportModal } from './components/DrawLuminaImportModal';
import { DrawMinimap } from './components/DrawMinimap';
import { DrawPropertiesPanel } from './components/DrawPropertiesPanel';
import { DrawSearchOverlay } from './components/DrawSearchOverlay';
import { DrawShortcutsPopover } from './components/DrawShortcutsPopover';
import { DrawEmptyState, DrawTextOverlay } from './components/DrawTextOverlay';
import { DrawToolbar } from './components/DrawToolbar';
import { DEFAULT_STYLE } from './constants/defaults';
import { renderBackgroundAndGrid, renderLaserTrail, renderSelectionAndGuides } from './engine/canvasOverlays';
import {
  buildDiagramChatSummary,
  exportToPngBlob,
  exportToSvgString,
  getAskLuminaPromptHint,
  parseSceneJson,
  serializeScene,
  triggerFileDownload,
} from './engine/exportScene';
import { createImageElementFromBlob } from './engine/imageCache';
import { parseDiagramTextToElements } from './engine/mermaidImport';
import { cloneElementsPreserveBindings } from './engine/pointerHelpers';
import { renderDrawElement } from './engine/roughRenderer';
import { alignElements, groupElements, ungroupElements } from './geometry/align';
import { autoLayoutElements } from './geometry/autoLayout';
import { getElementCenter, getSelectionBounds } from './geometry/math';
import { applyStylePatchToElements, resolveCommittedTextElements } from './geometry/textMetrics';
import { useCanvasViewport } from './hooks/useCanvasViewport';
import { useDrawHistory } from './hooks/useDrawHistory';
import { useDrawInteraction } from './hooks/useDrawInteraction';
import { useDrawKeyboard } from './hooks/useDrawKeyboard';
import { type DiagramTemplate } from './templates/starterDiagrams';
import type { AlignMode, AskLuminaMode, DrawElement, EditingTextState, StyleConfig, ToolId } from './types/draw';

export interface LuminaDrawWorkspaceProps {
  isActive?: boolean;
  onSendToChat?: (payload: { boardName: string; summary: string; promptHint?: string }) => void;
  onNotify?: (title: string, description: string, variant?: 'info' | 'warning' | 'error') => void;
  pendingMermaidImport?: { code: string; id: number } | null;
  onClearPendingMermaid?: () => void;
}

export function LuminaDrawWorkspace({
  isActive = true,
  onSendToChat,
  onNotify,
  pendingMermaidImport,
  onClearPendingMermaid,
}: LuminaDrawWorkspaceProps) {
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
  const [compactPropsOpen, setCompactPropsOpen] = useState(false);
  const [styleConfig, setStyleConfig] = useState<StyleConfig>(DEFAULT_STYLE);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [spacePressed, setSpacePressed] = useState(false);
  const [editingText, setEditingText] = useState<EditingTextState | null>(null);
  const [draftText, setDraftText] = useState('');
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importModalTab, setImportModalTab] = useState<'mermaid' | 'papers'>('mermaid');
  const [searchOpen, setSearchOpen] = useState(false);
  const [minimapOpen, setMinimapOpen] = useState(true);
  const [imageTick, setImageTick] = useState(0);

  const handleSelectTool = useCallback((tool: ToolId) => {
    setActiveTool(tool);
    if (tool !== 'select') {
      setSelectedIds([]);
    }
  }, []);

  const {
    boards,
    activeBoard,
    elements,
    elementsRef,
    gridEnabled,
    setGridEnabled,
    gridStyle,
    setGridStyle,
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
    centerOnPoint,
    zoomAtPoint,
    zoomByFactor,
    resetZoom,
    zoomToFit,
  } = useCanvasViewport();

  const committingTextRef = useRef(false);

  const startEditText = useCallback((state: EditingTextState) => {
    committingTextRef.current = false;
    setEditingText(state);
    setDraftText(state.initialText);
    window.setTimeout(() => {
      textAreaRef.current?.focus();
      textAreaRef.current?.select();
    }, 0);
  }, []);

  const commitEditingText = useCallback(() => {
    if (!editingText || committingTextRef.current) return;
    committingTextRef.current = true;
    const rawText = draftText;
    const targetId = editingText.elementId;
    const isNewText = editingText.isNewTextElement;
    setEditingText(null);

    const res = resolveCommittedTextElements(elementsRef.current, targetId, rawText, isNewText);
    if (!res.changed) {
      if (res.clearedSelection) {
        setLiveElements(res.nextElements);
        setSelectedIds([]);
      }
      return;
    }

    commitSnapshot(res.prevSnapshot, res.nextElements);
    if (res.clearedSelection) setSelectedIds([]);
  }, [commitSnapshot, draftText, editingText, elementsRef, setLiveElements]);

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
    editingTextId: editingText?.elementId ?? null,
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
    renderBackgroundAndGrid(ctx, w, h, camera, isDark, gridEnabled, gridStyle);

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
    const hoveredEl = interaction.hoveredElementId
      ? elements.find((el) => el.id === interaction.hoveredElementId) ?? null
      : null;
    renderSelectionAndGuides(
      ctx,
      selectedEls,
      interaction.marqueeBox,
      interaction.snapBindTarget,
      interaction.alignmentGuides,
      camera.zoom,
      isDark,
      hoveredEl,
      interaction.snapBindPoint,
      interaction.transformHud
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
    gridStyle,
    handleImageReady,
    imageTick,
    interaction.alignmentGuides,
    interaction.eraseHoverIds,
    interaction.hoveredElementId,
    interaction.laserPoints,
    interaction.marqueeBox,
    interaction.snapBindPoint,
    interaction.snapBindTarget,
    interaction.transformHud,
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
    (patch: Partial<StyleConfig> & { curved?: boolean; cardSource?: string }) => {
      const { curved: _curved, cardSource: _cardSource, ...stylePatch } = patch;
      if (Object.keys(stylePatch).length > 0) {
        setStyleConfig((prev) => ({ ...prev, ...stylePatch }));
      }
      if (selectedIds.length === 0) return;
      applyChange((prev) => applyStylePatchToElements(prev, selectedIds, patch));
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
      const cloned = cloneElementsPreserveBindings(elementsRef.current, targets, 24, 24);
      applyChange((prev) => [...prev, ...cloned.cloned]);
      setSelectedIds(cloned.clonedIds);
    },
    [applyChange, elementsRef, selectedElements]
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

  const handleAutoLayout = useCallback(
    (direction: 'LR' | 'TB') => {
      if (elementsRef.current.length < 2) return;
      const next = autoLayoutElements(elementsRef.current, selectedIds, direction);
      commitSnapshot(elementsRef.current, next);
      zoomToFit(next, viewportSize.width, viewportSize.height);
      onNotify?.(
        direction === 'LR' ? 'Arranged left-to-right' : 'Arranged top-to-bottom',
        selectedIds.length >= 2 ? 'Tidied selected nodes and synced arrows' : 'Tidied board layout and synced arrows',
        'info'
      );
    },
    [commitSnapshot, elementsRef, onNotify, selectedIds, viewportSize.height, viewportSize.width, zoomToFit]
  );

  const handleInsertImportedElements = useCallback(
    (incoming: DrawElement[], label: string) => {
      if (incoming.length === 0) return;
      const existing = elementsRef.current;
      let shifted = incoming;

      if (existing.length > 0) {
        const existingBounds = getSelectionBounds(existing);
        const incomingBounds = getSelectionBounds(incoming);
        if (existingBounds && incomingBounds) {
          const dx = Math.round(existingBounds.x + existingBounds.width + 72 - incomingBounds.x);
          const dy = Math.round(existingBounds.y - incomingBounds.y);
          shifted = incoming.map((el) => ({ ...el, x: el.x + dx, y: el.y + dy }));
        }
      }

      const incomingFrames = shifted.filter((el) => el.type === 'frame');
      const incomingOther = shifted.filter((el) => el.type !== 'frame');
      const combined = [...incomingFrames, ...existing, ...incomingOther];
      commitSnapshot(existing, combined);
      setSelectedIds(shifted.map((el) => el.id));
      setActiveTool('select');
      zoomToFit(shifted, viewportSize.width, viewportSize.height);
      onNotify?.('Inserted onto canvas', label, 'info');
    },
    [commitSnapshot, elementsRef, onNotify, viewportSize.height, viewportSize.width, zoomToFit]
  );

  const handledMermaidIdRef = useRef<number | null>(null);
  useEffect(() => {
    if (!pendingMermaidImport) return;
    if (handledMermaidIdRef.current === pendingMermaidImport.id) return;
    handledMermaidIdRef.current = pendingMermaidImport.id;

    const parsed = parseDiagramTextToElements(pendingMermaidImport.code, 100, 90);
    if (parsed.elements.length > 0) {
      handleInsertImportedElements(
        parsed.elements,
        `${parsed.nodeCount} node${parsed.nodeCount === 1 ? '' : 's'} & ${parsed.edgeCount} edge${parsed.edgeCount === 1 ? '' : 's'} from Chat`
      );
    } else {
      onNotify?.('Unable to parse Mermaid diagram', 'Open Build -> Mermaid to paste or adjust the flowchart syntax.', 'warning');
    }
    onClearPendingMermaid?.();
  }, [handleInsertImportedElements, onClearPendingMermaid, onNotify, pendingMermaidImport]);

  useDrawKeyboard({
    enabled: isActive && !editingText && !shortcutsOpen && !confirmClearOpen && !importModalOpen && !searchOpen,
    elementsRef,
    selectedIds,
    selectedElements,
    viewportSize,
    setSelectedIds,
    setActiveTool: handleSelectTool,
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
    onOpenSearch: () => {
      if (elementsRef.current.length > 0) setSearchOpen(true);
    },
    onEditSelectedText: () => {
      const target = selectedElements[0];
      if (!target || target.isLocked) return;
      if (
        target.type === 'text' ||
        target.type === 'rectangle' ||
        target.type === 'diamond' ||
        target.type === 'ellipse' ||
        target.type === 'arrow' ||
        target.type === 'line' ||
        target.type === 'frame' ||
        target.type === 'sticky' ||
        target.type === 'card'
      ) {
        const initialText =
          target.type === 'card'
            ? [target.cardTitle, target.text].filter(Boolean).join('\n')
            : target.text ?? '';
        startEditText({ elementId: target.id, initialText, isNewTextElement: false });
      }
    },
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
      if (editingText || importModalOpen || searchOpen) return;
      const imgItem = Array.from(e.clipboardData?.items ?? []).find((item) => item.type.startsWith('image/'));
      const blob = imgItem?.getAsFile();
      if (!blob) return;
      e.preventDefault();
      void insertImageFileAt(blob, viewportSize.width / 2, viewportSize.height / 2);
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [editingText, importModalOpen, insertImageFileAt, isActive, searchOpen, viewportSize.height, viewportSize.width]);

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
      if (parsed.gridStyle) setGridStyle(parsed.gridStyle);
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
    handleInsertImportedElements(nextEls, `Template: ${tpl.label}`);
  };

  const handleCycleGridMode = useCallback(() => {
    if (!gridEnabled) {
      setGridStyle('dots');
      setGridEnabled(true);
    } else if (gridStyle === 'dots') {
      setGridStyle('lines');
    } else if (gridStyle === 'lines') {
      setGridStyle('blueprint');
    } else {
      setGridEnabled(false);
    }
  }, [gridEnabled, gridStyle, setGridEnabled, setGridStyle]);

  const handleOpenImportModal = useCallback((tab: 'mermaid' | 'papers') => {
    setImportModalTab(tab);
    setImportModalOpen(true);
  }, []);

  const handleSendToChatMode = useCallback(
    (mode: AskLuminaMode) => {
      if (!onSendToChat || elementsRef.current.length === 0) return;
      onSendToChat({
        boardName: activeBoard.name,
        summary: buildDiagramChatSummary(elementsRef.current, activeBoard.name),
        promptHint: getAskLuminaPromptHint(mode),
      });
    },
    [activeBoard.name, elementsRef, onSendToChat]
  );

  const handleFocusElement = useCallback(
    (el: DrawElement) => {
      setSelectedIds([el.id]);
      setActiveTool('select');
      const center = getElementCenter(el);
      centerOnPoint(center.x, center.y, viewportSize.width, viewportSize.height);
    },
    [centerOnPoint, viewportSize.height, viewportSize.width]
  );

  const editingElement = editingText ? elements.find((el) => el.id === editingText.elementId) ?? null : null;
  const hasStyleContext =
    selectedIds.length > 0 ||
    (activeTool !== 'select' && activeTool !== 'hand' && activeTool !== 'eraser' && activeTool !== 'laser');
  const isCompactViewport = viewportSize.width < 840;
  const showProperties = hasStyleContext && (!isCompactViewport || compactPropsOpen);
  const activeStrokeColor = selectedElements[0]?.strokeColor ?? styleConfig.strokeColor;

  return (
    <div
      onDragOver={(e) => {
        if (Array.from(e.dataTransfer.types).includes('Files')) e.preventDefault();
      }}
      onDrop={handleDropImage}
      className="flex flex-col w-full h-full overflow-hidden select-none bg-[#f8fafc] dark:bg-[#10131a]"
    >
      <DrawStudioHeader
        boards={boards}
        activeBoard={activeBoard}
        containerWidth={viewportSize.width}
        gridEnabled={gridEnabled}
        gridStyle={gridStyle}
        snapToGrid={snapToGrid}
        elementCount={elements.length}
        activeStrokeColor={activeStrokeColor}
        showStyleToggle={isCompactViewport && hasStyleContext}
        propertiesOpen={compactPropsOpen}
        onToggleProperties={() => setCompactPropsOpen((v) => !v)}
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
        onCycleGridMode={handleCycleGridMode}
        onToggleSnap={() => setSnapToGrid((v) => !v)}
        onOpenFile={() => fileInputRef.current?.click()}
        onSaveJson={() => {
          const json = serializeScene(elements, gridEnabled, snapToGrid, gridStyle);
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
        onOpenImportModal={handleOpenImportModal}
        onAutoLayoutBoard={handleAutoLayout}
        onSendToChat={onSendToChat ? handleSendToChatMode : undefined}
        onInsertTemplate={handleInsertTemplate}
        onRequestClear={() => setConfirmClearOpen(true)}
      />

      <div ref={containerRef} className="relative flex-1 min-h-0 overflow-hidden">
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
          <DrawEmptyState
            boardName={activeBoard.name}
            onInsertTemplate={handleInsertTemplate}
            onOpenImportModal={handleOpenImportModal}
          />
        )}

        {editingElement && (
          <DrawTextOverlay
            element={editingElement}
            sceneToScreen={sceneToScreen}
            zoom={camera.zoom}
            isDark={isDark}
            draftText={draftText}
            textAreaRef={textAreaRef}
            onChange={setDraftText}
            onCommit={commitEditingText}
          />
        )}

        <div className="pointer-events-none absolute top-3 inset-x-3 z-20 flex justify-center">
          <DrawToolbar
            activeTool={activeTool}
            toolLocked={toolLocked}
            penOnlyDraw={penOnlyDraw}
            onSelectTool={handleSelectTool}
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
          <div className="pointer-events-none absolute top-[62px] left-3 bottom-14 z-20 flex items-start">
            <DrawPropertiesPanel
              activeTool={activeTool}
              styleConfig={styleConfig}
              selectedElements={selectedElements}
              onClose={isCompactViewport ? () => setCompactPropsOpen(false) : undefined}
              onChangeStyle={handleStyleChange}
              onAlign={(mode: AlignMode) => applyChange((prev) => alignElements(prev, selectedIds, mode))}
              onAutoLayout={handleAutoLayout}
              onGroup={handleGroup}
              onUngroup={handleUngroup}
              onToggleLock={handleToggleLockElements}
              onDuplicate={() => duplicateSelection()}
              onDelete={deleteSelection}
              onReorder={reorderSelection}
            />
          </div>
        )}

        <DrawSearchOverlay
          open={searchOpen}
          elements={elements}
          onClose={() => setSearchOpen(false)}
          onFocusElement={handleFocusElement}
        />

        {minimapOpen && elements.length > 0 && viewportSize.width >= 560 && (
          <div className="pointer-events-none absolute bottom-14 right-3 z-20">
            <DrawMinimap
              elements={elements}
              camera={camera}
              viewportWidth={viewportSize.width}
              viewportHeight={viewportSize.height}
              isDark={isDark}
              onNavigateToScene={(sx, sy) => centerOnPoint(sx, sy, viewportSize.width, viewportSize.height)}
            />
          </div>
        )}

        <DrawBottomBar
          zoom={camera.zoom}
          canUndo={canUndo}
          canRedo={canRedo}
          elementCount={elements.length}
          containerWidth={viewportSize.width}
          minimapOpen={minimapOpen}
          onToggleMinimap={() => setMinimapOpen((v) => !v)}
          onOpenSearch={() => setSearchOpen((v) => !v)}
          onUndo={() => undo()}
          onRedo={() => redo()}
          onZoomIn={() => zoomByFactor(1.15, viewportSize.width, viewportSize.height)}
          onZoomOut={() => zoomByFactor(0.87, viewportSize.width, viewportSize.height)}
          onResetZoom={() => resetZoom(viewportSize.width, viewportSize.height)}
          onZoomToFit={() => zoomToFit(elements, viewportSize.width, viewportSize.height)}
          onToggleShortcuts={() => setShortcutsOpen((v) => !v)}
        />
      </div>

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

      <DrawLuminaImportModal
        open={importModalOpen}
        initialTab={importModalTab}
        onClose={() => setImportModalOpen(false)}
        onInsertElements={handleInsertImportedElements}
      />

      <DrawShortcutsPopover open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
    </div>
  );
}
