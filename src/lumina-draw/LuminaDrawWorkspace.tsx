import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { FileText, RotateCcw } from 'lucide-react';
import type { PaperCanvasCardPayload } from '../components/ArxivLibrary';
import { ConfirmModal } from '../components/ConfirmModal';
import { useTheme } from '../contexts/ThemeContext';
import { apiJson } from '../lib/apiClient';
import { DrawBottomBar, DrawStudioHeader } from './components/DrawActionsBar';
import { DrawBoardHub } from './components/DrawBoardHub';
import { registerCanvasEyedropperHandler } from './components/DrawColorPicker';
import { DrawCommandPalette } from './components/DrawCommandPalette';
import { DrawContextMenu, type CanvasContextMenuState } from './components/DrawContextMenu';
import { DrawHistoryPanel } from './components/DrawHistoryPanel';
import { DrawLayersPanel } from './components/DrawLayersPanel';
import {
  DrawLibraryPanel,
  loadSavedComponents,
  normalizeSelectionToStamp,
  saveSavedComponents,
  type SavedComponentStamp,
} from './components/DrawLibraryPanel';
import { DrawLuminaImportModal } from './components/DrawLuminaImportModal';
import { DrawMinimap } from './components/DrawMinimap';
import { DrawPresentationHud } from './components/DrawPresentationHud';
import { DrawPropertiesPanel } from './components/DrawPropertiesPanel';
import { DrawSearchOverlay } from './components/DrawSearchOverlay';
import { DrawShortcutsPopover } from './components/DrawShortcutsPopover';
import { DrawEmptyState, DrawTextOverlay } from './components/DrawTextOverlay';
import { DrawThemesPanel } from './components/DrawThemesPanel';
import { DrawToolbar } from './components/DrawToolbar';
import { createArchIconElement, type ArchIconPreset } from './constants/archIcons';
import { DEFAULT_STYLE } from './constants/defaults';
import {
  renderBackgroundAndGrid,
  renderLaserTrail,
  renderSelectionAndGuides,
} from './engine/canvasOverlays';
import {
  applyDiagramThemeToElements,
  getDiagramTheme,
  replaceAllMatchesInElements,
  replaceSingleMatchInElements,
  resetElementsToDefaultStyle,
  type CanvasTextMatch,
  type DiagramThemeId,
  type DrawStylePreset,
} from './engine/diagramThemes';
import {
  applyRotateTransform,
  applyTableStructureAction,
  spawnConnectedNodeFromPort,
  type TableStructureAction,
} from './engine/dragTransforms';
import {
  buildDiagramChatSummary,
  collectScopedDiagramElements,
  exportSlidesToPdfBlob,
  exportToMermaidCode,
  exportToPngBlob,
  exportToSvgString,
  getAskLuminaPromptHint,
  parseSceneJson,
  serializeExcalidrawScene,
  serializeScene,
  triggerFileDownload,
  type PdfDeckSlideInput,
} from './engine/exportScene';
import { createImageElementFromBlob } from './engine/imageCache';
import { parseDiagramTextToElements } from './engine/mermaidImport';
import { cloneElementsPreserveBindings } from './engine/pointerHelpers';
import { renderDrawElement } from './engine/roughRenderer';
import { parseSmartPasteText } from './engine/smartPaste';
import {
  alignElements,
  expandGroupSelection,
  getOutermostGroupId,
  getParentGroupId,
  groupElements,
  reverseConnectors,
  swapShapeType,
  ungroupElements,
  type SwappableShapeType,
} from './geometry/align';
import { syncBoundConnectors } from './geometry/arrows';
import { autoLayoutElements } from './geometry/autoLayout';
import { getTableCellAtScenePoint, pickElementAtPoint } from './geometry/hitTest';
import { getElementCenter, getSelectionBounds, randomSeed, uid } from './geometry/math';
import { applyStylePatchToElements, measureTextBlock, resolveCommittedTextElements } from './geometry/textMetrics';
import { useCanvasViewport } from './hooks/useCanvasViewport';
import { useDrawHistory } from './hooks/useDrawHistory';
import { useDrawInteraction } from './hooks/useDrawInteraction';
import {
  getSharedDrawClipboard,
  parseDrawClipboardText,
  useDrawKeyboard,
} from './hooks/useDrawKeyboard';
import { createDisplaySlideFrame, type DiagramTemplate } from './templates/starterDiagrams';
import type {
  LoadedVaultScene,
  VaultFileEntry,
  VaultSaveStatus,
  VaultSnapshotMeta,
  VaultTreePayload,
} from '../types/vault';
import type {
  AlignMode,
  AskLuminaMode,
  DrawElement,
  EditingTextState,
  Point,
  StyleConfig,
  ToolId,
} from './types/draw';

export interface LuminaDrawWorkspaceProps {
  isActive?: boolean;
  zenMode?: boolean;
  onToggleZenMode?: () => void;
  onSendToChat?: (payload: { boardName: string; summary: string; promptHint?: string }) => void;
  onNotify?: (title: string, description: string, variant?: 'info' | 'warning' | 'error') => void;
  pendingMermaidImport?: { code: string; id: number } | null;
  onClearPendingMermaid?: () => void;
  pendingPaperCardImport?: { paper: PaperCanvasCardPayload; id: number } | null;
  onClearPendingPaperCard?: () => void;
  pendingElementsImport?: { elements: DrawElement[]; label: string; id: number } | null;
  onClearPendingElementsImport?: () => void;
  pendingImageImport?: { blob: Blob; label: string; id: number } | null;
  onClearPendingImageImport?: () => void;
  onOpenPaperPdf?: (arxivId: string, pageNumber?: number) => void;
  // Local Drawing Vault integration
  vaultTree?: VaultTreePayload | null;
  activeVaultFile?: VaultFileEntry | null;
  vaultSaveStatus?: VaultSaveStatus;
  loadedVaultScene?: LoadedVaultScene | null;
  onMarkVaultDirty?: () => void;
  onOpenVaultFile?: (target: { relativePath?: string; absPath?: string }) => void;
  onSaveToVault?: (content: string, fallbackName?: string, targetAbsPath?: string) => Promise<void> | void;
  flushVaultSaveRef?: React.MutableRefObject<(() => Promise<void>) | null>;
  onCreateVaultDrawing?: (options?: {
    name?: string;
    folder?: string;
    initialContent?: string;
  }) => Promise<void> | void;
  onCreateVaultFolder?: (folderPath: string) => Promise<string | null> | void;
  onRenameActiveVaultFile?: (newName: string) => void;
  onRenameVaultFile?: (fromPath: string, newName: string) => void;
  onDuplicateVaultFile?: (file: VaultFileEntry) => void;
  onMoveVaultFileToFolder?: (file: VaultFileEntry, targetFolder: string) => void;
  onMoveVaultFolder?: (fromFolderPath: string, targetFolder: string) => void;
  onDeleteVaultFile?: (relativePath: string) => void;
  onBulkDeleteVaultEntries?: (paths: string[]) => Promise<number> | void;
  onBulkMoveVaultEntries?: (
    paths: string[],
    targetFolder: string,
    mode?: 'move' | 'copy'
  ) => Promise<number> | void;
  onRequestMoveVaultFile?: (file: VaultFileEntry) => void;
  onSwitchVaultRoot?: (vaultPath: string) => void;
  onOpenChangeVaultDir?: () => void;
  onImportExcalidrawToVault?: (fileName: string, rawContent: string) => Promise<void> | void;
}

interface ProjectDisplaySlide {
  id: string;
  title: string;
  file: VaultFileEntry;
}

interface ProjectDisplaySession {
  projectTitle: string;
  folderPath?: string;
  totalCount: number;
  slides: ProjectDisplaySlide[];
}

function cloneElementsSnapshot(list: DrawElement[]): DrawElement[] {
  return list.map((el) => ({
    ...el,
    points: el.points ? el.points.map((p) => ({ ...p })) : undefined,
    waypoints: el.waypoints ? el.waypoints.map((p) => ({ ...p })) : undefined,
    pressures: el.pressures ? [...el.pressures] : undefined,
    curvePoint: el.curvePoint ? { ...el.curvePoint } : el.curvePoint,
    startBinding: el.startBinding ? { ...el.startBinding } : el.startBinding,
    endBinding: el.endBinding ? { ...el.endBinding } : el.endBinding,
    groupIds: el.groupIds ? [...el.groupIds] : undefined,
    tableData: el.tableData ? el.tableData.map((row) => [...row]) : undefined,
  }));
}

export function LuminaDrawWorkspace({
  isActive = true,
  zenMode: externalZenMode,
  onToggleZenMode: externalToggleZenMode,
  onSendToChat,
  onNotify,
  pendingMermaidImport,
  onClearPendingMermaid,
  pendingPaperCardImport,
  onClearPendingPaperCard,
  pendingElementsImport,
  onClearPendingElementsImport,
  pendingImageImport,
  onClearPendingImageImport,
  onOpenPaperPdf,
  vaultTree,
  activeVaultFile,
  vaultSaveStatus = 'unsaved',
  loadedVaultScene,
  onMarkVaultDirty,
  onOpenVaultFile,
  onSaveToVault,
  flushVaultSaveRef,
  onCreateVaultDrawing,
  onCreateVaultFolder,
  onRenameActiveVaultFile,
  onRenameVaultFile,
  onDuplicateVaultFile,
  onMoveVaultFileToFolder,
  onMoveVaultFolder,
  onDeleteVaultFile,
  onBulkDeleteVaultEntries,
  onBulkMoveVaultEntries,
  onRequestMoveVaultFile,
  onSwitchVaultRoot,
  onOpenChangeVaultDir,
  onImportExcalidrawToVault,
}: LuminaDrawWorkspaceProps) {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';

  const workspaceRootRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const excalidrawInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const textAreaRef = useRef<HTMLTextAreaElement>(null);

  // Stabilize external callback refs to guarantee zero unnecessary effect re-runs
  const onNotifyRef = useRef(onNotify);
  onNotifyRef.current = onNotify;
  const onSendToChatRef = useRef(onSendToChat);
  onSendToChatRef.current = onSendToChat;
  const onClearPendingMermaidRef = useRef(onClearPendingMermaid);
  onClearPendingMermaidRef.current = onClearPendingMermaid;
  const onClearPendingPaperCardRef = useRef(onClearPendingPaperCard);
  onClearPendingPaperCardRef.current = onClearPendingPaperCard;
  const onClearPendingElementsImportRef = useRef(onClearPendingElementsImport);
  onClearPendingElementsImportRef.current = onClearPendingElementsImport;
  const onClearPendingImageImportRef = useRef(onClearPendingImageImport);
  onClearPendingImageImportRef.current = onClearPendingImageImport;
  const onSaveToVaultRef = useRef(onSaveToVault);
  onSaveToVaultRef.current = onSaveToVault;
  const onMarkVaultDirtyRef = useRef(onMarkVaultDirty);
  onMarkVaultDirtyRef.current = onMarkVaultDirty;
  const onImportExcalidrawToVaultRef = useRef(onImportExcalidrawToVault);
  onImportExcalidrawToVaultRef.current = onImportExcalidrawToVault;

  const [localZenMode, setLocalZenMode] = useState(false);
  const effectiveZen = externalZenMode ?? localZenMode;
  const handleToggleZenMode = useCallback(() => {
    if (externalToggleZenMode) {
      externalToggleZenMode();
    } else {
      setLocalZenMode((v) => !v);
    }
  }, [externalToggleZenMode]);

  const [viewportSize, setViewportSize] = useState({ width: 960, height: 640 });
  const [activeTool, setActiveTool] = useState<ToolId>('select');
  const [toolLocked, setToolLocked] = useState(false);
  const [penOnlyDraw, setPenOnlyDraw] = useState(false);
  const [compactPropsOpen, setCompactPropsOpen] = useState(false);
  const [inspectorDismissed, setInspectorDismissed] = useState(false);
  const [styleConfig, setStyleConfig] = useState<StyleConfig>(DEFAULT_STYLE);
  const styleConfigRef = useRef(styleConfig);
  styleConfigRef.current = styleConfig;
  const [exportWithBackground, setExportWithBackground] = useState(true);
  const [copiedStyle, setCopiedStyle] = useState<Partial<StyleConfig> | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [spacePressed, setSpacePressed] = useState(false);
  const [editingText, setEditingText] = useState<EditingTextState | null>(null);
  const [draftText, setDraftText] = useState('');
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importModalTab, setImportModalTab] = useState<'mermaid' | 'papers'>('mermaid');
  const [searchOpen, setSearchOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [layersOpen, setLayersOpen] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [themesOpen, setThemesOpen] = useState(false);
  const [activeThemeId, setActiveThemeId] = useState<DiagramThemeId | null>(null);
  const [canRevertTheme, setCanRevertTheme] = useState(false);
  const themeResetBaselineRef = useRef<{ elements: DrawElement[]; styleConfig: StyleConfig } | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [stylePresets, setStylePresets] = useState<DrawStylePreset[]>([]);
  const [snapshots, setSnapshots] = useState<VaultSnapshotMeta[]>([]);
  const [snapshotsLoading, setSnapshotsLoading] = useState(false);
  const [savingSnapshot, setSavingSnapshot] = useState(false);
  const [restoringSnapshotId, setRestoringSnapshotId] = useState<string | null>(null);
  const [savedComponents, setSavedComponents] = useState<SavedComponentStamp[]>(() =>
    typeof window !== 'undefined' ? loadSavedComponents() : []
  );
  const dropCascadeRef = useRef(0);
  const [viewMode, setViewMode] = useState<'canvas' | 'board'>('canvas');
  const [presentMode, setPresentMode] = useState(false);
  const [presentSlideIndex, setPresentSlideIndex] = useState(0);
  const [presentOverview, setPresentOverview] = useState(false);
  const [presentAutoPlay, setPresentAutoPlay] = useState(false);
  const [presentAutoPlayIntervalSec, setPresentAutoPlayIntervalSec] = useState(5);
  const [presentLoop, setPresentLoop] = useState(true);
  const [presentFilmstripOpen, setPresentFilmstripOpen] = useState(false);
  const [presentShowGrid, setPresentShowGrid] = useState(false);
  const [presentAnnotateActive, setPresentAnnotateActive] = useState(false);
  const [presentInkColor, setPresentInkColor] = useState('#ef4444');
  const [presentAnnotations, setPresentAnnotations] = useState<
    Record<number, { points: Point[]; color: string }[]>
  >({});
  const [exportingPdfDeck, setExportingPdfDeck] = useState(false);
  const [slideTransitionAnim, setSlideTransitionAnim] = useState<{
    dir: 1 | -1;
    active: boolean;
  }>({ dir: 1, active: false });
  const prevPresentSlideIdxRef = useRef(0);
  const activePresentStrokeRef = useRef<{
    slideIndex: number;
    color: string;
    points: Point[];
  } | null>(null);
  const presentTouchSwipeRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    time: number;
  } | null>(null);
  const eyedropperTouchActiveRef = useRef<number | null>(null);
  const openContextMenuAtRef = useRef<
    ((clientX: number, clientY: number, touchScale: number) => void) | null
  >(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [projectDisplaySession, setProjectDisplaySession] = useState<ProjectDisplaySession | null>(null);
  const projectSlideCacheRef = useRef<Map<string, DrawElement[]>>(new Map());
  const projectSlideInflightRef = useRef<Set<string>>(new Set());
  const projectSlideLoadingPageRef = useRef(false);
  const [projectSlideCacheTick, setProjectSlideCacheTick] = useState(0);
  const presentEnteredZenRef = useRef(false);
  const wheelZoomAccumRef = useRef(0);
  const wheelZoomResetTimerRef = useRef<number | null>(null);
  const presentWheelCooldownRef = useRef(0);
  const [minimapOpen, setMinimapOpen] = useState(false);
  const [imageTick, setImageTick] = useState(0);
  const [renameRequestTick, setRenameRequestTick] = useState(0);
  const [contextMenu, setContextMenu] = useState<CanvasContextMenuState | null>(null);
  const [eyedropperState, setEyedropperState] = useState<{
    callback: (hex: string) => void;
    hoverHex: string | null;
    clientX: number;
    clientY: number;
  } | null>(null);
  const showingBoardHub = viewMode === 'board' && !presentMode;

  // Baseline snapshot captured BEFORE the first Align / Distribute / Pack / Match / Flow operation
  // so the user can experiment freely and click Reset once to restore the exact normal state.
  const layoutResetBaselineRef = useRef<DrawElement[] | null>(null);
  const layoutResetScopeKeyRef = useRef<string>('');
  const [canResetLayout, setCanResetLayout] = useState(false);

  const clearLayoutResetBaseline = useCallback(() => {
    if (layoutResetBaselineRef.current !== null) {
      layoutResetBaselineRef.current = null;
      layoutResetScopeKeyRef.current = '';
      setCanResetLayout(false);
    }
  }, []);

  const handleSelectTool = useCallback((tool: ToolId) => {
    setActiveTool(tool);
    if (tool !== 'select') {
      setSelectedIds([]);
      setEditingGroupId(null);
    }
  }, []);

  const {
    boards,
    activeBoard,
    elements,
    elementsRef,
    groupNames,
    setGroupName,
    setBoardGroupNames,
    gridEnabled,
    setGridEnabled,
    gridStyle,
    setGridStyle,
    snapToGrid,
    setSnapToGrid,
    canUndo,
    canRedo,
    setLiveElements,
    clearHistory,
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

  useEffect(() => {
    themeResetBaselineRef.current = null;
    setCanRevertTheme(false);
    setActiveThemeId(null);
  }, [activeBoard.id, activeVaultFile?.absPath]);

  // Hydrate saved canvas grid mode (Dots / Lines / Clean) from OS app-data settings.json
  useEffect(() => {
    let cancelled = false;
    void apiJson<{ settings?: { drawGridMode?: 'dots' | 'lines' | 'clean' } }>('/api/settings')
      .then((res) => {
        if (cancelled) return;
        const mode = res.settings?.drawGridMode;
        if (mode === 'clean') {
          setGridEnabled(false);
        } else if (mode === 'dots' || mode === 'lines') {
          setGridStyle(mode);
          setGridEnabled(true);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [setGridEnabled, setGridStyle]);

  const {
    camera,
    cameraRef,
    screenToScene,
    sceneToScreen,
    panBy,
    pinchTransform,
    centerOnPoint,
    zoomAtPoint,
    zoomByFactor,
    stepZoom,
    stepZoomCenter,
    resetZoom,
    zoomToFit,
    animateToBounds,
  } = useCanvasViewport();

  const committingTextRef = useRef(false);
  const preEditSnapshotRef = useRef<DrawElement[] | null>(null);

  const startEditText = useCallback(
    (state: EditingTextState) => {
      committingTextRef.current = false;
      preEditSnapshotRef.current = state.isNewTextElement
        ? cloneElementsSnapshot(elementsRef.current.filter((el) => el.id !== state.elementId))
        : cloneElementsSnapshot(elementsRef.current);
      setEditingText(state);
      setDraftText(state.initialText);
      window.setTimeout(() => {
        textAreaRef.current?.focus();
        textAreaRef.current?.select();
      }, 0);
    },
    [elementsRef]
  );

  const handleDraftTextChange = useCallback(
    (val: string) => {
      setDraftText(val);
      if (!editingText || editingText.tableCell) return;
      const targetId = editingText.elementId;
      const current = elementsRef.current;
      const target = current.find((el) => el.id === targetId);
      if (!target) return;

      if (target.type === 'text') {
        const measured = measureTextBlock(val.length > 0 ? val : 'Type text…', target.fontFamily, target.fontSize);
        const nextW = Math.max(48, measured.width);
        const nextH = measured.height;
        if (nextW === target.width && nextH === target.height) return;
        let nextX = target.x;
        if (target.textAlign === 'center') {
          nextX = target.x + (target.width - nextW) / 2;
        } else if (target.textAlign === 'right') {
          nextX = target.x + (target.width - nextW);
        }
        setLiveElements(
          current.map((el) =>
            el.id === targetId ? { ...el, x: nextX, width: nextW, height: nextH } : el
          )
        );
      } else if (
        target.type === 'rectangle' ||
        target.type === 'pill' ||
        target.type === 'diamond' ||
        target.type === 'ellipse' ||
        target.type === 'triangle' ||
        target.type === 'cylinder' ||
        target.type === 'parallelogram' ||
        target.type === 'cloud' ||
        target.type === 'callout'
      ) {
        const fontSize = Math.min(target.fontSize, 22);
        const horizPad =
          target.type === 'diamond' || target.type === 'triangle'
            ? Math.max(20, target.width * 0.3)
            : target.type === 'parallelogram'
              ? Math.max(24, target.width * 0.28)
              : target.type === 'cloud'
                ? Math.max(24, target.width * 0.24)
                : 20;
        const maxWrap = Math.max(24, target.width - horizPad);
        const measured = measureTextBlock(val || ' ', target.fontFamily, fontSize, maxWrap);
        const neededH = Math.ceil(measured.height + (target.type === 'callout' ? 32 : 20));
        // Auto-grow shape height gently when multi-line label exceeds interior height
        if (neededH > target.height) {
          const updated = current.map((el) =>
            el.id === targetId ? { ...el, height: neededH } : el
          );
          setLiveElements(syncBoundConnectors(updated, new Set([targetId])));
        }
      }
    },
    [editingText, elementsRef, setLiveElements]
  );

  const applyTableCellCommit = useCallback(
    (targetId: string, cell: { row: number; col: number }, rawText: string) => {
      const prev = elementsRef.current;
      const target = prev.find((el) => el.id === targetId && el.type === 'table');
      if (!target) return;
      const rows = Math.max(1, target.tableRows ?? target.tableData?.length ?? 3);
      const cols = Math.max(1, target.tableCols ?? target.tableData?.[0]?.length ?? 3);
      const currentVal = target.tableData?.[cell.row]?.[cell.col] ?? '';
      if (currentVal === rawText) return;
      const nextData: string[][] = Array.from({ length: rows }, (_, r) =>
        Array.from({ length: cols }, (_, c) =>
          r === cell.row && c === cell.col ? rawText : target.tableData?.[r]?.[c] ?? ''
        )
      );
      const nextElements = prev.map((el) =>
        el.id === targetId ? { ...el, tableRows: rows, tableCols: cols, tableData: nextData } : el
      );
      commitSnapshot(cloneElementsSnapshot(prev), nextElements);
    },
    [commitSnapshot, elementsRef]
  );

  const commitEditingText = useCallback(() => {
    if (!editingText || committingTextRef.current) return;
    committingTextRef.current = true;
    const rawText = draftText;
    const targetId = editingText.elementId;
    const isNewText = editingText.isNewTextElement;
    const tableCell = editingText.tableCell;
    const preSnapshot = preEditSnapshotRef.current;
    preEditSnapshotRef.current = null;
    setEditingText(null);

    if (tableCell) {
      applyTableCellCommit(targetId, tableCell, rawText);
      return;
    }

    const res = resolveCommittedTextElements(elementsRef.current, targetId, rawText, isNewText);
    if (!res.changed) {
      if (res.clearedSelection) {
        setLiveElements(res.nextElements);
        setSelectedIds([]);
      } else if (preSnapshot) {
        setLiveElements(preSnapshot);
      }
      return;
    }

    commitSnapshot(preSnapshot ?? res.prevSnapshot, res.nextElements);
    if (res.clearedSelection) setSelectedIds([]);
  }, [applyTableCellCommit, commitSnapshot, draftText, editingText, elementsRef, setLiveElements]);

  const handleNavigateTableCell = useCallback(
    (nextRow: number, nextCol: number) => {
      if (!editingText || !editingText.tableCell) return;
      const targetId = editingText.elementId;
      applyTableCellCommit(targetId, editingText.tableCell, draftText);
      const latest = elementsRef.current.find((el) => el.id === targetId && el.type === 'table');
      const nextVal =
        editingText.tableCell.row === nextRow && editingText.tableCell.col === nextCol
          ? draftText
          : latest?.tableData?.[nextRow]?.[nextCol] ?? '';
      startEditText({
        elementId: targetId,
        initialText: nextVal,
        isNewTextElement: false,
        tableCell: { row: nextRow, col: nextCol },
      });
    },
    [applyTableCellCommit, draftText, editingText, elementsRef, startEditText]
  );

  const handleUpdateTableStructure = useCallback(
    (elementId: string, action: TableStructureAction, index?: number) => {
      clearLayoutResetBaseline();
      const prev = elementsRef.current;
      const target = prev.find((el) => el.id === elementId && el.type === 'table');
      if (!target || target.isLocked) return;
      const mutated = applyTableStructureAction(target, action, index);
      if (mutated === target) return;
      const updated = prev.map((el) => (el.id === elementId ? mutated : el));
      const synced = syncBoundConnectors(updated, new Set([elementId]));
      commitSnapshot(cloneElementsSnapshot(prev), synced);
    },
    [clearLayoutResetBaseline, commitSnapshot, elementsRef]
  );

  const handleEditTableCell = useCallback(
    (elementId: string, cell: { row: number; col: number }) => {
      const target = elementsRef.current.find((el) => el.id === elementId && el.type === 'table');
      if (!target || target.isLocked) return;
      startEditText({
        elementId,
        initialText: target.tableData?.[cell.row]?.[cell.col] ?? '',
        isNewTextElement: false,
        tableCell: cell,
      });
    },
    [elementsRef, startEditText]
  );

  // Register canvas pixel sampler so every DrawColorPicker instance gets 1-click Eyedropper
  useEffect(() => {
    registerCanvasEyedropperHandler((onPick) => {
      setEyedropperState({
        callback: onPick,
        hoverHex: null,
        clientX: -120,
        clientY: -120,
      });
    });
    return () => {
      registerCanvasEyedropperHandler(null);
    };
  }, []);

  useEffect(() => {
    if (!eyedropperState) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setEyedropperState(null);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [eyedropperState]);

  const sampleCanvasPixelHex = useCallback((clientX: number, clientY: number): string | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const dpr = canvas.width / rect.width;
    const px = Math.max(0, Math.min(canvas.width - 1, Math.floor((clientX - rect.left) * dpr)));
    const py = Math.max(0, Math.min(canvas.height - 1, Math.floor((clientY - rect.top) * dpr)));
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    try {
      const data = ctx.getImageData(px, py, 1, 1).data;
      const toHex = (n: number) => n.toString(16).padStart(2, '0');
      return `#${toHex(data[0])}${toHex(data[1])}${toHex(data[2])}`;
    } catch {
      return null;
    }
  }, []);

  const closeContextMenu = useCallback(() => setContextMenu(null), []);
  const closeConfirmClear = useCallback(() => setConfirmClearOpen(false), []);
  const closeImportModal = useCallback(() => setImportModalOpen(false), []);
  const closeShortcuts = useCallback(() => setShortcutsOpen(false), []);
  const closeSearch = useCallback(() => setSearchOpen(false), []);
  const closeCommandPalette = useCallback(() => setCommandPaletteOpen(false), []);
  const closeLayers = useCallback(() => setLayersOpen(false), []);
  const closeLibrary = useCallback(() => setLibraryOpen(false), []);
  const closeThemes = useCallback(() => setThemesOpen(false), []);
  const closeHistory = useCallback(() => setHistoryOpen(false), []);

  const handleLongPressContextMenu = useCallback(
    (clientX: number, clientY: number, touchScale: number) => {
      openContextMenuAtRef.current?.(clientX, clientY, touchScale);
    },
    []
  );

  const interaction = useDrawInteraction({
    canvasRef,
    elementsRef,
    selectedIds,
    setSelectedIds,
    editingGroupId,
    setEditingGroupId,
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
    pinchTransform,
    zoomAtPoint,
    setLiveElements,
    commitSnapshot,
    editingTextId: editingText?.elementId ?? null,
    onStartEditText: startEditText,
    onManualEdit: clearLayoutResetBaseline,
    onCloseContextMenu: closeContextMenu,
    onOpenContextMenuAt: handleLongPressContextMenu,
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
    const effectiveGridEnabled = presentMode ? presentShowGrid && gridEnabled : gridEnabled;
    renderBackgroundAndGrid(ctx, w, h, camera, isDark, effectiveGridEnabled, gridStyle);

    ctx.save();
    ctx.translate(camera.x, camera.y);
    ctx.scale(camera.zoom, camera.zoom);

    const activeProjectSlide =
      presentMode && projectDisplaySession
        ? projectDisplaySession.slides[
            Math.max(0, Math.min(projectDisplaySession.slides.length - 1, presentSlideIndex))
          ]
        : null;
    const activeProjectSlideElements = activeProjectSlide
      ? activeVaultFile && activeVaultFile.relativePath === activeProjectSlide.file.relativePath
        ? elements
        : projectSlideCacheRef.current.get(activeProjectSlide.id) ?? []
      : null;
    const renderList = activeProjectSlideElements ?? elements;

    for (const el of renderList) {
      const isEditingEl = !activeProjectSlide && editingText?.elementId === el.id;
      renderDrawElement(
        ctx,
        el,
        isDark,
        activeProjectSlide ? false : interaction.eraseHoverIds.has(el.id),
        isEditingEl && !editingText?.tableCell,
        handleImageReady,
        isEditingEl ? editingText?.tableCell ?? null : null
      );
    }

    if (!activeProjectSlide) {
      const selectedEls = elements.filter((el) => selectedIds.includes(el.id) && !el.isHidden);
      const hoveredEl = interaction.hoveredElementId
        ? elements.find((el) => el.id === interaction.hoveredElementId && !el.isHidden) ?? null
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
        interaction.transformHud,
        elements,
        editingGroupId,
        groupNames,
        interaction.isInteracting,
        interaction.hoveredQuickPort,
        interaction.rotationPivot
      );
    }

    if (presentMode) {
      const slideStrokes = presentAnnotations[presentSlideIndex] ?? [];
      const liveStroke =
        activePresentStrokeRef.current &&
        activePresentStrokeRef.current.slideIndex === presentSlideIndex
          ? activePresentStrokeRef.current
          : null;
      const allStrokes = liveStroke ? [...slideStrokes, liveStroke] : slideStrokes;
      if (allStrokes.length > 0) {
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (const stroke of allStrokes) {
          if (stroke.points.length < 2) continue;
          ctx.beginPath();
          ctx.moveTo(stroke.points[0].x, stroke.points[0].y);
          for (let i = 1; i < stroke.points.length; i += 1) {
            ctx.lineTo(stroke.points[i].x, stroke.points[i].y);
          }
          ctx.strokeStyle = stroke.color;
          ctx.globalAlpha = 0.88;
          ctx.lineWidth = Math.max(2.5, 4 / Math.max(0.25, camera.zoom));
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    if (interaction.laserPoints.length > 0) {
      renderLaserTrail(ctx, interaction.laserPoints, Date.now(), camera.zoom);
    }
    ctx.restore();
    ctx.restore();
  }, [
    camera,
    editingGroupId,
    editingText?.elementId,
    editingText?.tableCell,
    elements,
    gridEnabled,
    gridStyle,
    groupNames,
    handleImageReady,
    imageTick,
    interaction.alignmentGuides,
    interaction.eraseHoverIds,
    interaction.hoveredElementId,
    interaction.hoveredQuickPort,
    interaction.isInteracting,
    interaction.laserPoints,
    interaction.marqueeBox,
    interaction.rotationPivot,
    interaction.snapBindPoint,
    interaction.snapBindTarget,
    interaction.transformHud,
    isDark,
    activeVaultFile,
    presentAnnotations,
    presentMode,
    presentShowGrid,
    presentSlideIndex,
    projectDisplaySession,
    projectSlideCacheTick,
    selectedIds,
    showingBoardHub,
    viewportSize.height,
    viewportSize.width,
  ]);

  useLayoutEffect(() => {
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
    () => elements.filter((el) => selectedIds.includes(el.id) && !el.isHidden),
    [elements, selectedIds]
  );

  // Clear layout reset baseline if user switches to a completely different selection set
  const selectionScopeKey = useMemo(() => [...selectedIds].sort().join(','), [selectedIds]);
  useEffect(() => {
    if (
      layoutResetBaselineRef.current !== null &&
      layoutResetScopeKeyRef.current !== 'board' &&
      layoutResetScopeKeyRef.current !== selectionScopeKey
    ) {
      clearLayoutResetBaseline();
    }
  }, [clearLayoutResetBaseline, selectionScopeKey]);

  const handleStyleChange = useCallback(
    (patch: Partial<StyleConfig> & { curved?: boolean; cardSource?: string }) => {
      const { curved: _curved, cardSource: _cardSource, ...stylePatch } = patch;
      if (Object.keys(stylePatch).length > 0) {
        setStyleConfig((prev) => ({ ...prev, ...stylePatch }));
      }
      if (selectedIds.length === 0) return;
      const keys = Object.keys(patch);
      const coalesceKey =
        keys.length === 1 &&
        (keys[0] === 'opacity' ||
          keys[0] === 'strokeWidth' ||
          keys[0] === 'fontSize' ||
          keys[0] === 'strokeColor' ||
          keys[0] === 'backgroundColor')
          ? `style:${keys[0]}`
          : undefined;
      applyChange((prev) => applyStylePatchToElements(prev, selectedIds, patch), coalesceKey);
    },
    [applyChange, selectedIds]
  );

  const handleChangeElementStyle = useCallback(
    (elementId: string, patch: Partial<StyleConfig>) => {
      const keys = Object.keys(patch);
      const coalesceKey =
        keys.length === 1 && (keys[0] === 'strokeColor' || keys[0] === 'backgroundColor')
          ? `layerStyle:${elementId}:${keys[0]}`
          : undefined;
      applyChange((prev) => applyStylePatchToElements(prev, [elementId], patch), coalesceKey);
    },
    [applyChange]
  );

  const handleSwapShapeType = useCallback(
    (targetType: SwappableShapeType) => {
      if (selectedIds.length === 0) return;
      clearLayoutResetBaseline();
      applyChange((prev) => swapShapeType(prev, selectedIds, targetType));
    },
    [applyChange, clearLayoutResetBaseline, selectedIds]
  );

  const handleReverseConnectors = useCallback(() => {
    if (selectedIds.length === 0) return;
    clearLayoutResetBaseline();
    applyChange((prev) => reverseConnectors(prev, selectedIds));
  }, [applyChange, clearLayoutResetBaseline, selectedIds]);

  const handleRenameElement = useCallback(
    (elementId: string, name: string) => {
      const clean = name.trim();
      applyChange((prev) =>
        prev.map((el) =>
          el.id === elementId
            ? { ...el, name: clean || undefined, updatedAt: Date.now() }
            : el
        )
      );
    },
    [applyChange]
  );

  const handleUpdateGeometry = useCallback(
    (
      elementId: string,
      patch: Partial<{ x: number; y: number; width: number; height: number; angleDeg: number }>
    ) => {
      clearLayoutResetBaseline();
      applyChange((prev) => {
        const next = prev.map((el) => {
          if (el.id !== elementId || el.isLocked) return el;
          return {
            ...el,
            x: patch.x ?? el.x,
            y: patch.y ?? el.y,
            width: patch.width !== undefined ? Math.max(8, patch.width) : el.width,
            height: patch.height !== undefined ? Math.max(8, patch.height) : el.height,
            angle:
              patch.angleDeg !== undefined ? (patch.angleDeg * Math.PI) / 180 : el.angle,
            updatedAt: Date.now(),
          };
        });
        return syncBoundConnectors(next, new Set([elementId]));
      });
    },
    [applyChange, clearLayoutResetBaseline]
  );

  const deleteSelection = useCallback(() => {
    const del = new Set(
      elementsRef.current
        .filter((e) => selectedIds.includes(e.id) && !e.isLocked)
        .map((e) => e.id)
    );
    if (del.size === 0) return;
    clearLayoutResetBaseline();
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
  }, [applyChange, clearLayoutResetBaseline, elementsRef, selectedIds]);

  const duplicateSelection = useCallback(
    (sourceList?: DrawElement[]) => {
      const targets = sourceList ?? selectedElements;
      if (targets.length === 0) return;
      clearLayoutResetBaseline();
      const cloned = cloneElementsPreserveBindings(elementsRef.current, targets, 24, 24);
      applyChange((prev) => [...prev, ...cloned.cloned]);
      setSelectedIds(cloned.clonedIds);
    },
    [applyChange, clearLayoutResetBaseline, elementsRef, selectedElements]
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

  const handleGroup = useCallback(() => {
    const res = groupElements(elementsRef.current, selectedIds);
    if (res.nextElements === elementsRef.current) return;
    commitSnapshot(elementsRef.current, res.nextElements);
    if (res.groupId) {
      const existingCount = Object.keys(groupNames).length;
      setGroupName(res.groupId, `Group ${existingCount + 1}`);
    }
    onNotifyRef.current?.('Grouped', `${selectedIds.length} elements grouped`, 'info');
  }, [commitSnapshot, elementsRef, groupNames, selectedIds, setGroupName]);

  const handleUngroup = useCallback(() => {
    const next = ungroupElements(elementsRef.current, selectedIds);
    if (next === elementsRef.current) return;
    commitSnapshot(elementsRef.current, next);
    setEditingGroupId(null);
    onNotifyRef.current?.('Ungrouped', 'Selection ungrouped', 'info');
  }, [commitSnapshot, elementsRef, selectedIds]);

  const handleEnterGroup = useCallback(
    (groupId: string) => {
      setEditingGroupId(groupId);
      const firstMember = elementsRef.current.find(
        (el) => !el.isHidden && el.groupIds?.includes(groupId)
      );
      if (firstMember) {
        setSelectedIds(expandGroupSelection(elementsRef.current, [firstMember.id], groupId));
      }
    },
    [elementsRef]
  );

  const handleExitGroup = useCallback(() => {
    if (!editingGroupId) return;
    const parent = getParentGroupId(elementsRef.current, editingGroupId);
    setEditingGroupId(parent);
    const groupMembers = elementsRef.current
      .filter((el) => !el.isHidden && el.groupIds?.includes(editingGroupId))
      .map((el) => el.id);
    if (groupMembers.length > 0) {
      setSelectedIds(groupMembers);
    }
  }, [editingGroupId, elementsRef]);

  const handleToggleLockIds = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      const targets = elementsRef.current.filter((el) => idSet.has(el.id));
      const shouldLock = !targets.some((el) => el.isLocked);
      applyChange((prev) =>
        prev.map((el) =>
          idSet.has(el.id) ? { ...el, isLocked: shouldLock, updatedAt: Date.now() } : el
        )
      );
    },
    [applyChange, elementsRef]
  );

  const handleToggleLockElements = useCallback(() => {
    handleToggleLockIds(selectedIds);
  }, [handleToggleLockIds, selectedIds]);

  const handleToggleHideIds = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      const targets = elementsRef.current.filter((el) => idSet.has(el.id));
      const shouldHide = !targets.every((el) => el.isHidden);
      applyChange((prev) =>
        prev.map((el) =>
          idSet.has(el.id) ? { ...el, isHidden: shouldHide, updatedAt: Date.now() } : el
        )
      );
      if (shouldHide) {
        setSelectedIds((prev) => prev.filter((id) => !idSet.has(id)));
      }
    },
    [applyChange, elementsRef]
  );

  const handleAlign = useCallback(
    (mode: AlignMode) => {
      const current = elementsRef.current;
      const next = alignElements(current, selectedIds, mode, editingGroupId);
      if (next === current) return;
      if (layoutResetBaselineRef.current === null) {
        layoutResetBaselineRef.current = cloneElementsSnapshot(current);
        layoutResetScopeKeyRef.current = selectionScopeKey;
        setCanResetLayout(true);
      }
      commitSnapshot(current, next);
    },
    [commitSnapshot, editingGroupId, elementsRef, selectedIds, selectionScopeKey]
  );

  const handleAutoLayout = useCallback(
    (direction: 'LR' | 'TB') => {
      const current = elementsRef.current;
      if (current.length < 2) return;
      const next = autoLayoutElements(current, selectedIds, direction);
      if (next === current) return;
      if (layoutResetBaselineRef.current === null) {
        layoutResetBaselineRef.current = cloneElementsSnapshot(current);
        layoutResetScopeKeyRef.current = selectedIds.length >= 2 ? selectionScopeKey : 'board';
        setCanResetLayout(true);
      }
      commitSnapshot(current, next);
      zoomToFit(next, viewportSize.width, viewportSize.height);
      onNotifyRef.current?.(
        direction === 'LR' ? 'Arranged left-to-right' : 'Arranged top-to-bottom',
        'Click Reset anytime to restore original positions',
        'info'
      );
    },
    [
      commitSnapshot,
      elementsRef,
      selectedIds,
      selectionScopeKey,
      viewportSize.height,
      viewportSize.width,
      zoomToFit,
    ]
  );

  const handleResetLayout = useCallback(() => {
    const baseline = layoutResetBaselineRef.current;
    if (!baseline) return;
    commitSnapshot(elementsRef.current, cloneElementsSnapshot(baseline));
    clearLayoutResetBaseline();
    onNotifyRef.current?.('Layout reset', 'Restored elements to their original positions', 'info');
  }, [clearLayoutResetBaseline, commitSnapshot, elementsRef]);

  const pruneSelectionAfterHistoryStep = useCallback(() => {
    const validIds = new Set(elementsRef.current.map((e) => e.id));
    setSelectedIds((prev) => prev.filter((id) => validIds.has(id)));
    setEditingGroupId((prev) => {
      if (!prev) return null;
      return elementsRef.current.some((e) => e.groupIds?.includes(prev)) ? prev : null;
    });
  }, [elementsRef]);

  const handleUndo = useCallback(() => {
    clearLayoutResetBaseline();
    const ok = undo();
    if (ok) pruneSelectionAfterHistoryStep();
    return ok;
  }, [clearLayoutResetBaseline, pruneSelectionAfterHistoryStep, undo]);

  const handleRedo = useCallback(() => {
    clearLayoutResetBaseline();
    const ok = redo();
    if (ok) pruneSelectionAfterHistoryStep();
    return ok;
  }, [clearLayoutResetBaseline, pruneSelectionAfterHistoryStep, redo]);

  const handleInsertImportedElements = useCallback(
    (incoming: DrawElement[], label: string) => {
      if (incoming.length === 0) return;
      clearLayoutResetBaseline();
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
      setEditingGroupId(null);
      setActiveTool('select');
      zoomToFit(shifted, viewportSize.width, viewportSize.height);
      onNotifyRef.current?.('Inserted onto canvas', label, 'info');
    },
    [
      clearLayoutResetBaseline,
      commitSnapshot,
      elementsRef,
      viewportSize.height,
      viewportSize.width,
      zoomToFit,
    ]
  );

  const handledMermaidIdRef = useRef<number | null>(null);
  useEffect(() => {
    if (!pendingMermaidImport) return;
    if (handledMermaidIdRef.current === pendingMermaidImport.id) return;
    handledMermaidIdRef.current = pendingMermaidImport.id;
    setViewMode('canvas');

    const raw = pendingMermaidImport.code.trim();
    const fencedMatch = raw.match(/```mermaid\s*([\s\S]*?)```/i);
    const mermaidCandidate = fencedMatch?.[1]?.trim() || raw;
    const parsed = parseDiagramTextToElements(mermaidCandidate, 100, 90);
    if (parsed.elements.length > 0) {
      handleInsertImportedElements(
        parsed.elements,
        `${parsed.nodeCount} node${parsed.nodeCount === 1 ? '' : 's'} & ${parsed.edgeCount} edge${parsed.edgeCount === 1 ? '' : 's'} from Chat`
      );
    } else {
      const smart = parseSmartPasteText(raw, { x: 420, y: 260 }, styleConfigRef.current);
      if (smart && smart.elements.length > 0) {
        handleInsertImportedElements(smart.elements, `${smart.label} from Chat`);
      } else {
        onNotifyRef.current?.(
          'Unable to convert to diagram',
          'Ask Lumina for a Mermaid flowchart or structured step list, or open Build → Mermaid.',
          'warning'
        );
      }
    }
    onClearPendingMermaidRef.current?.();
  }, [handleInsertImportedElements, pendingMermaidImport]);

  const handledPaperCardIdRef = useRef<number | null>(null);
  useEffect(() => {
    if (!pendingPaperCardImport) return;
    if (handledPaperCardIdRef.current === pendingPaperCardImport.id) return;
    handledPaperCardIdRef.current = pendingPaperCardImport.id;
    setViewMode('canvas');

    const p = pendingPaperCardImport.paper;
    const cleanAbstract = (p.quote || p.abstract || '').replace(/\s+/g, ' ').trim();
    const snippet = cleanAbstract.length > 220 ? `${cleanAbstract.slice(0, 217)}…` : cleanAbstract;
    const baseSource = p.arxivId
      ? p.arxivId.startsWith('localpdf-')
        ? 'Local PDF'
        : p.arxivId.startsWith('local')
          ? 'Local Note'
          : `arXiv:${p.arxivId}`
      : 'Local Corpus';
    const sourceTag =
      p.pageNumber && p.pageNumber > 0 ? `${baseSource} · p.${p.pageNumber}` : baseSource;
    const kind = p.cardKind || 'paper';
    const kindStroke =
      kind === 'claim'
        ? '#7c3aed'
        : kind === 'metric'
          ? '#059669'
          : kind === 'code'
            ? '#0284c7'
            : '#2563eb';

    const card: DrawElement = {
      id: uid(),
      type: 'card',
      x: 120,
      y: 120,
      width: 320,
      height: p.quote ? 182 : 164,
      angle: 0,
      seed: randomSeed(),
      strokeColor: kindStroke,
      backgroundColor: 'transparent',
      fillStyle: 'tint',
      strokeWidth: 1.5,
      strokeStyle: 'solid',
      roughness: 0,
      roundness: 'round',
      opacity: 100,
      cardKind: kind,
      cardTitle: p.title.trim(),
      cardSource: sourceTag,
      cardRefId: p.arxivId || (p.paperId ? String(p.paperId) : undefined),
      cardPageNumber: p.pageNumber && p.pageNumber > 0 ? p.pageNumber : undefined,
      text: snippet || (p.authors ? `Authors: ${p.authors}` : p.faculty),
      fontFamily: 'sans',
      fontSize: 15,
      textAlign: 'left',
      updatedAt: Date.now(),
    };
    handleInsertImportedElements(
      [card],
      p.pageNumber
        ? `Clipped evidence (p.${p.pageNumber}) from "${p.title.slice(0, 34)}"`
        : `Added paper card "${p.title.slice(0, 40)}"`
    );
    onClearPendingPaperCardRef.current?.();
  }, [handleInsertImportedElements, pendingPaperCardImport]);

  const handledElementsImportIdRef = useRef<number | null>(null);
  useEffect(() => {
    if (!pendingElementsImport) return;
    if (handledElementsImportIdRef.current === pendingElementsImport.id) return;
    handledElementsImportIdRef.current = pendingElementsImport.id;
    setViewMode('canvas');
    if (pendingElementsImport.elements.length > 0) {
      handleInsertImportedElements(pendingElementsImport.elements, pendingElementsImport.label);
    }
    onClearPendingElementsImportRef.current?.();
  }, [handleInsertImportedElements, pendingElementsImport]);

  // Load saved custom style presets from OS app-data settings.json
  useEffect(() => {
    let cancelled = false;
    void apiJson<{ drawStylePresets?: DrawStylePreset[] }>('/api/settings')
      .then((res) => {
        if (!cancelled && Array.isArray(res.drawStylePresets)) {
          setStylePresets(res.drawStylePresets);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const snapshotKey = activeVaultFile?.relativePath
    ? `vault:${activeVaultFile.relativePath}`
    : `board:${activeBoard.id}`;

  const refreshSnapshots = useCallback(async () => {
    setSnapshotsLoading(true);
    try {
      const qs = new URLSearchParams({ key: snapshotKey });
      const res = await apiJson<{ snapshots: VaultSnapshotMeta[] }>(`/api/vault/snapshots?${qs.toString()}`);
      setSnapshots(Array.isArray(res.snapshots) ? res.snapshots : []);
    } catch {
      setSnapshots([]);
    } finally {
      setSnapshotsLoading(false);
    }
  }, [snapshotKey]);

  useEffect(() => {
    if (!historyOpen) return;
    void refreshSnapshots();
  }, [historyOpen, refreshSnapshots]);

  const handleApplyDiagramTheme = useCallback(
    (themeId: DiagramThemeId, scope: 'selection' | 'board') => {
      const targetIds = new Set(selectedIds);
      const effectiveScope: 'selection' | 'board' =
        scope === 'selection' && targetIds.size > 0 ? 'selection' : 'board';
      const theme = getDiagramTheme(themeId);
      const hasElements = elementsRef.current.length > 0;
      if (!themeResetBaselineRef.current) {
        themeResetBaselineRef.current = {
          elements: elementsRef.current.map((el) => ({ ...el })),
          styleConfig: { ...styleConfigRef.current },
        };
        setCanRevertTheme(true);
      }
      if (hasElements) {
        applyChange((prev) => applyDiagramThemeToElements(prev, targetIds, themeId, effectiveScope));
      }
      setStyleConfig((prev) => ({
        ...prev,
        strokeColor: theme.shapeStroke,
        backgroundColor: theme.shapeFills[0] ?? prev.backgroundColor,
        fillStyle: theme.fillStyle,
        strokeWidth: theme.strokeWidth,
        roughness: theme.roughness,
        roundness: theme.roundness,
        fontFamily: theme.fontFamily,
      }));
      setActiveThemeId(themeId);
      onNotifyRef.current?.(
        `Applied ${theme.name}`,
        !hasElements
          ? 'Active palette ready for new shapes'
          : effectiveScope === 'selection'
            ? `Restyled ${targetIds.size} selected element(s)`
            : 'Restyled entire board (Reset or Ctrl+Z to revert)',
        'info'
      );
    },
    [applyChange, selectedIds]
  );

  const handleRevertTheme = useCallback(() => {
    const baseline = themeResetBaselineRef.current;
    if (!baseline) return;
    if (baseline.elements.length > 0 || elementsRef.current.length > 0) {
      applyChange(() => baseline.elements.map((el) => ({ ...el })));
    }
    setStyleConfig({ ...baseline.styleConfig });
    themeResetBaselineRef.current = null;
    setCanRevertTheme(false);
    setActiveThemeId(null);
    onNotifyRef.current?.('Theme reverted', 'Restored original styles before theming', 'info');
  }, [applyChange]);

  const handleResetToDefaultStyle = useCallback(
    (scope: 'selection' | 'board') => {
      const targetIds = new Set(selectedIds);
      const effectiveScope: 'selection' | 'board' =
        scope === 'selection' && targetIds.size > 0 ? 'selection' : 'board';
      const hasElements = elementsRef.current.length > 0;
      if (hasElements) {
        applyChange((prev) => resetElementsToDefaultStyle(prev, targetIds, effectiveScope));
      }
      setStyleConfig({ ...DEFAULT_STYLE });
      themeResetBaselineRef.current = null;
      setCanRevertTheme(false);
      setActiveThemeId(null);
      onNotifyRef.current?.(
        'Reset to default',
        !hasElements
          ? 'Drawing style restored to Lumina default'
          : effectiveScope === 'selection'
            ? `Reset ${targetIds.size} selected element(s) to default`
            : 'Restored entire board to Lumina default',
        'info'
      );
    },
    [applyChange, selectedIds]
  );

  const persistStylePresets = useCallback((nextPresets: DrawStylePreset[]) => {
    setStylePresets(nextPresets);
    void apiJson('/api/settings', {
      method: 'PATCH',
      body: JSON.stringify({ drawStylePresets: nextPresets }),
    }).catch(() => {});
  }, []);

  const handleSaveStylePreset = useCallback(
    (name: string) => {
      const src = selectedElements[0];
      const style: Partial<StyleConfig> = src
        ? {
            strokeColor: src.strokeColor,
            backgroundColor: src.backgroundColor,
            fillStyle: src.fillStyle,
            strokeWidth: src.strokeWidth,
            strokeStyle: src.strokeStyle,
            roughness: src.roughness,
            roundness: src.roundness,
            opacity: src.opacity,
            fontFamily: src.fontFamily,
            fontSize: src.fontSize,
            textAlign: src.textAlign,
          }
        : {
            strokeColor: styleConfigRef.current.strokeColor,
            backgroundColor: styleConfigRef.current.backgroundColor,
            fillStyle: styleConfigRef.current.fillStyle,
            strokeWidth: styleConfigRef.current.strokeWidth,
            strokeStyle: styleConfigRef.current.strokeStyle,
            roughness: styleConfigRef.current.roughness,
            roundness: styleConfigRef.current.roundness,
            opacity: styleConfigRef.current.opacity,
            fontFamily: styleConfigRef.current.fontFamily,
            fontSize: styleConfigRef.current.fontSize,
            textAlign: styleConfigRef.current.textAlign,
          };
      const next: DrawStylePreset = {
        id: `preset_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        name: name.trim().slice(0, 48),
        style,
        createdAt: Date.now(),
      };
      persistStylePresets([next, ...stylePresets].slice(0, 24));
      onNotifyRef.current?.('Style preset saved', `"${next.name}" saved to app settings`, 'info');
    },
    [persistStylePresets, selectedElements, stylePresets]
  );

  const handleApplyStylePreset = useCallback(
    (preset: DrawStylePreset) => {
      setStyleConfig((prev) => ({ ...prev, ...preset.style }));
      if (selectedIds.length > 0) {
        applyChange((prev) => applyStylePatchToElements(prev, selectedIds, preset.style));
        onNotifyRef.current?.('Preset applied', `"${preset.name}" applied to ${selectedIds.length} item(s)`, 'info');
      } else {
        onNotifyRef.current?.('Tool style updated', `"${preset.name}" active for new shapes`, 'info');
      }
    },
    [applyChange, selectedIds]
  );

  const handleDeleteStylePreset = useCallback(
    (presetId: string) => {
      persistStylePresets(stylePresets.filter((p) => p.id !== presetId));
    },
    [persistStylePresets, stylePresets]
  );

  const handleReplaceSearchMatch = useCallback(
    (match: CanvasTextMatch, query: string, replacement: string, caseSensitive: boolean) => {
      let didReplace = false;
      applyChange((prev) => {
        const res = replaceSingleMatchInElements(prev, match, query, replacement, caseSensitive);
        didReplace = res.replaced;
        return res.elements;
      });
      if (didReplace) {
        onNotifyRef.current?.('Replaced match', 'Updated canvas text (Ctrl+Z to undo)', 'info');
      }
    },
    [applyChange]
  );

  const handleReplaceAllSearchMatches = useCallback(
    (query: string, replacement: string, caseSensitive: boolean) => {
      let count = 0;
      applyChange((prev) => {
        const res = replaceAllMatchesInElements(prev, query, replacement, caseSensitive);
        count = res.replacedCount;
        return res.elements;
      });
      if (count > 0) {
        onNotifyRef.current?.(
          'Replace All complete',
          `Replaced ${count} occurrence${count === 1 ? '' : 's'} (Ctrl+Z to undo)`,
          'info'
        );
      }
    },
    [applyChange]
  );

  const handleSaveSnapshot = useCallback(
    async (label: string) => {
      if (elementsRef.current.length === 0) return;
      setSavingSnapshot(true);
      try {
        const content = serializeScene(
          elementsRef.current,
          gridEnabled,
          snapToGrid,
          gridStyle,
          groupNames
        );
        const res = await apiJson<{ snapshot: VaultSnapshotMeta; snapshots: VaultSnapshotMeta[] }>(
          '/api/vault/snapshots',
          {
            method: 'POST',
            body: JSON.stringify({
              key: snapshotKey,
              label,
              source: 'manual',
              content,
            }),
          }
        );
        setSnapshots(res.snapshots);
        onNotifyRef.current?.('Checkpoint saved', `"${res.snapshot.label}" saved to version history`, 'info');
      } catch (err) {
        onNotifyRef.current?.(
          'Snapshot failed',
          err instanceof Error ? err.message : 'Unable to save checkpoint.',
          'error'
        );
      } finally {
        setSavingSnapshot(false);
      }
    },
    [elementsRef, gridEnabled, gridStyle, groupNames, snapToGrid, snapshotKey]
  );

  const handleRestoreSnapshot = useCallback(
    async (snapshot: VaultSnapshotMeta) => {
      setRestoringSnapshotId(snapshot.id);
      try {
        // Save an automatic safety backup of the current canvas before restoring
        if (elementsRef.current.length > 0) {
          const currentContent = serializeScene(
            elementsRef.current,
            gridEnabled,
            snapToGrid,
            gridStyle,
            groupNames
          );
          await apiJson('/api/vault/snapshots', {
            method: 'POST',
            body: JSON.stringify({
              key: snapshotKey,
              label: `Backup before "${snapshot.label}"`,
              source: 'restore-backup',
              content: currentContent,
            }),
          }).catch(() => {});
        }

        const qs = new URLSearchParams({ key: snapshotKey });
        const loaded = await apiJson<{ snapshot: VaultSnapshotMeta; content: string }>(
          `/api/vault/snapshots/${encodeURIComponent(snapshot.id)}?${qs.toString()}`
        );
        const scene = parseSceneJson(loaded.content);
        if (!scene) {
          throw new Error('Saved snapshot could not be parsed.');
        }
        clearLayoutResetBaseline();
        applyChange(() => cloneElementsSnapshot(scene.elements));
        setSelectedIds([]);
        setEditingGroupId(null);
        zoomToFit(scene.elements, viewportSize.width, viewportSize.height);
        await refreshSnapshots();
        onNotifyRef.current?.(
          'Version restored',
          `Restored "${snapshot.label}" (backup created · Ctrl+Z to undo)`,
          'info'
        );
      } catch (err) {
        onNotifyRef.current?.(
          'Restore failed',
          err instanceof Error ? err.message : 'Unable to restore snapshot.',
          'error'
        );
      } finally {
        setRestoringSnapshotId(null);
      }
    },
    [
      applyChange,
      clearLayoutResetBaseline,
      elementsRef,
      gridEnabled,
      gridStyle,
      groupNames,
      refreshSnapshots,
      snapToGrid,
      snapshotKey,
      viewportSize.height,
      viewportSize.width,
      zoomToFit,
    ]
  );

  const handleDeleteSnapshot = useCallback(
    async (snapshotId: string) => {
      try {
        const qs = new URLSearchParams({ key: snapshotKey });
        const res = await apiJson<{ snapshots: VaultSnapshotMeta[] }>(
          `/api/vault/snapshots/${encodeURIComponent(snapshotId)}?${qs.toString()}`,
          { method: 'DELETE' }
        );
        setSnapshots(res.snapshots);
      } catch {
        // Non-blocking
      }
    },
    [snapshotKey]
  );

  const handleTriggerRename = useCallback(() => {
    if (selectedElements.length === 0) return;
    setLayersOpen(false);
    setLibraryOpen(false);
    setThemesOpen(false);
    setHistoryOpen(false);
    setInspectorDismissed(false);
    if (viewportSize.width < 520) {
      setCompactPropsOpen(true);
    }
    setRenameRequestTick((t) => t + 1);
  }, [selectedElements.length, viewportSize.width]);

  const handleEditSelectedText = useCallback(() => {
    const target = selectedElements[0];
    if (!target || target.isLocked) return;
    if (target.type === 'table') {
      const cellVal = target.tableData?.[0]?.[0] ?? '';
      startEditText({
        elementId: target.id,
        initialText: cellVal,
        isNewTextElement: false,
        tableCell: { row: 0, col: 0 },
      });
      return;
    }
    if (
      target.type === 'text' ||
      target.type === 'rectangle' ||
      target.type === 'diamond' ||
      target.type === 'ellipse' ||
      target.type === 'triangle' ||
      target.type === 'cylinder' ||
      target.type === 'parallelogram' ||
      target.type === 'pill' ||
      target.type === 'cloud' ||
      target.type === 'callout' ||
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
  }, [selectedElements, startEditText]);

  const handleQuickSpawnNode = useCallback(
    (direction: 'n' | 'e' | 's' | 'w') => {
      if (selectedElements.length !== 1) return;
      const source = selectedElements[0];
      if (!source || source.isLocked) return;
      const prev = elementsRef.current;
      const spawned = spawnConnectedNodeFromPort(prev, source.id, direction, styleConfigRef.current);
      if (!spawned) return;
      clearLayoutResetBaseline();
      commitSnapshot(cloneElementsSnapshot(prev), spawned.nextElements);
      setSelectedIds([spawned.newNode.id]);
      setEditingGroupId(null);
      startEditText({
        elementId: spawned.newNode.id,
        initialText: '',
        isNewTextElement: false,
      });
    },
    [clearLayoutResetBaseline, commitSnapshot, elementsRef, selectedElements, startEditText]
  );

  const handleOpenSearch = useCallback(() => {
    if (elementsRef.current.length > 0) setSearchOpen(true);
  }, [elementsRef]);

  const handleToggleLayers = useCallback(() => {
    setLayersOpen((v) => {
      if (!v) {
        setLibraryOpen(false);
        setThemesOpen(false);
        setHistoryOpen(false);
      }
      return !v;
    });
  }, []);
  const handleToggleLibrary = useCallback(() => {
    setLibraryOpen((v) => {
      if (!v) {
        setLayersOpen(false);
        setThemesOpen(false);
        setHistoryOpen(false);
      }
      return !v;
    });
  }, []);
  const handleToggleThemes = useCallback(() => {
    setThemesOpen((v) => {
      if (!v) {
        setLayersOpen(false);
        setLibraryOpen(false);
        setHistoryOpen(false);
      }
      return !v;
    });
  }, []);
  const handleToggleHistory = useCallback(() => {
    setHistoryOpen((v) => {
      if (!v) {
        setLayersOpen(false);
        setLibraryOpen(false);
        setThemesOpen(false);
      }
      return !v;
    });
  }, []);
  const handleToggleMinimap = useCallback(() => setMinimapOpen((v) => !v), []);
  const handleOpenCommandPalette = useCallback(() => setCommandPaletteOpen((v) => !v), []);

  const handleInsertArchIcon = useCallback(
    (preset: ArchIconPreset) => {
      clearLayoutResetBaseline();
      const step = (dropCascadeRef.current % 5) * 22;
      dropCascadeRef.current += 1;
      const center = screenToScene(viewportSize.width / 2, viewportSize.height / 2);
      const node = createArchIconElement(preset, center.x + step, center.y + step);
      applyChange((prev) => [...prev, node]);
      setSelectedIds([node.id]);
      setEditingGroupId(null);
      setActiveTool('select');
    },
    [applyChange, clearLayoutResetBaseline, screenToScene, viewportSize.height, viewportSize.width]
  );

  const handleSaveSelectionAsComponent = useCallback(
    (customName?: string) => {
      const { elements: scoped } = collectScopedDiagramElements(elementsRef.current, selectedIds);
      if (selectedIds.length === 0 || scoped.length === 0) {
        onNotifyRef.current?.('Nothing selected', 'Select one or more shapes to save as a reusable stamp.', 'warning');
        return;
      }
      const fallbackName =
        customName?.trim() ||
        selectedElements[0]?.name ||
        selectedElements[0]?.text?.trim().slice(0, 24) ||
        `Stamp ${savedComponents.length + 1}`;
      const stamp = normalizeSelectionToStamp(scoped, fallbackName);
      if (!stamp) return;
      setSavedComponents((prev) => {
        const next = [stamp, ...prev];
        saveSavedComponents(next);
        return next;
      });
      onNotifyRef.current?.(
        'Saved reusable stamp',
        `"${stamp.name}" (${stamp.elementCount} item${stamp.elementCount === 1 ? '' : 's'}) added to Library`,
        'info'
      );
    },
    [elementsRef, savedComponents.length, selectedElements, selectedIds]
  );

  const handleInsertComponent = useCallback(
    (stamp: SavedComponentStamp) => {
      if (stamp.elements.length === 0) return;
      clearLayoutResetBaseline();
      const step = (dropCascadeRef.current % 4) * 20;
      dropCascadeRef.current += 1;
      const center = screenToScene(viewportSize.width / 2, viewportSize.height / 2);
      const stampBounds = getSelectionBounds(stamp.elements) ?? { x: 0, y: 0, width: 120, height: 80 };
      const offsetX = Math.round(center.x - stampBounds.width / 2 + step);
      const offsetY = Math.round(center.y - stampBounds.height / 2 + step);
      const cloned = cloneElementsPreserveBindings(elementsRef.current, stamp.elements, offsetX, offsetY);
      applyChange((prev) => [...prev, ...cloned.cloned]);
      setSelectedIds(cloned.clonedIds);
      setEditingGroupId(null);
      setActiveTool('select');
    },
    [applyChange, clearLayoutResetBaseline, elementsRef, screenToScene, viewportSize.height, viewportSize.width]
  );

  const handleDeleteComponent = useCallback((id: string) => {
    setSavedComponents((prev) => {
      const next = prev.filter((c) => c.id !== id);
      saveSavedComponents(next);
      return next;
    });
  }, []);

  // Interactive Presentation Mode slides: ordered Section Frames (reading order), or full board fallback
  const presentationSlides = useMemo(() => {
    const visibleFrames = elements
      .filter((el) => el.type === 'frame' && !el.isHidden)
      .sort((a, b) => {
        const rowA = Math.floor(a.y / 160);
        const rowB = Math.floor(b.y / 160);
        if (rowA !== rowB) return rowA - rowB;
        return a.x - b.x;
      });

    if (visibleFrames.length > 0) {
      return visibleFrames.map((f, idx) => ({
        id: f.id,
        title: f.text?.trim() || f.name || `Frame ${idx + 1}`,
        bounds: { x: f.x, y: f.y, width: f.width, height: f.height },
      }));
    }

    const visible = elements.filter((el) => !el.isHidden);
    const boardBounds = getSelectionBounds(visible);
    if (!boardBounds) return [];
    return [
      {
        id: 'board-overview',
        title: activeVaultFile?.displayName || activeBoard.name,
        bounds: boardBounds,
      },
    ];
  }, [activeBoard.name, activeVaultFile?.displayName, elements]);

  const handleAddDisplayFrame = useCallback(
    (preset: '16:9' | '4:3' | 'board') => {
      clearLayoutResetBaseline();
      const existing = elementsRef.current;
      const existingFrames = existing.filter((el) => el.type === 'frame' && !el.isHidden);
      const nextNum = existingFrames.length + 1;

      let x = 80;
      let y = 60;
      if (existingFrames.length > 0) {
        const rightmost = existingFrames.reduce((best, f) =>
          f.x + f.width > best.x + best.width ? f : best
        );
        x = Math.round(rightmost.x + rightmost.width + 80);
        y = Math.round(rightmost.y);
      } else if (existing.length > 0) {
        const bounds = getSelectionBounds(existing);
        if (bounds) {
          x = Math.round(bounds.x + bounds.width + 80);
          y = Math.round(bounds.y);
        }
      }

      const frame = createDisplaySlideFrame(x, y, preset, nextNum);
      const framesOnly = existing.filter((el) => el.type === 'frame');
      const nonFrames = existing.filter((el) => el.type !== 'frame');
      commitSnapshot(existing, [...framesOnly, frame, ...nonFrames]);
      setSelectedIds([frame.id]);
      setEditingGroupId(null);
      setActiveTool('select');
      setViewMode('canvas');
      animateToBounds(
        { x: frame.x, y: frame.y, width: frame.width, height: frame.height },
        viewportSize.width,
        viewportSize.height,
        48,
        360
      );
      onNotifyRef.current?.(
        'Display frame added',
        `"${frame.text}" (${frame.width}×${frame.height}) ready for Display Mode`,
        'info'
      );
    },
    [animateToBounds, clearLayoutResetBaseline, commitSnapshot, elementsRef, viewportSize.height, viewportSize.width]
  );

  // Sync browser/WebView fullscreen state for Display Mode
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const handleToggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    } else {
      const target = workspaceRootRef.current ?? document.documentElement;
      void target.requestFullscreen?.().catch(() => {});
    }
  }, []);

  const activeDisplaySlideCount = projectDisplaySession
    ? projectDisplaySession.slides.length
    : presentationSlides.length;

  const handleStartPresent = useCallback(() => {
    if (presentationSlides.length === 0) {
      onNotifyRef.current?.('Canvas is empty', 'Add shapes or frames before displaying.', 'warning');
      return;
    }
    setProjectDisplaySession(null);
    setViewMode('canvas');
    setSelectedIds([]);
    setEditingGroupId(null);
    setLibraryOpen(false);
    setLayersOpen(false);
    setCommandPaletteOpen(false);
    setPresentSlideIndex(0);
    setPresentOverview(false);
    setPresentAutoPlay(false);
    setPresentMode(true);
    setActiveTool('hand');
    if (!effectiveZen) {
      presentEnteredZenRef.current = true;
      handleToggleZenMode();
    } else {
      presentEnteredZenRef.current = false;
    }
  }, [effectiveZen, handleToggleZenMode, presentationSlides.length]);

  const loadProjectSlideElements = useCallback(
    async (slide: ProjectDisplaySlide) => {
      if (activeVaultFile && activeVaultFile.relativePath === slide.file.relativePath) {
        projectSlideCacheRef.current.set(slide.id, elementsRef.current);
        return elementsRef.current;
      }
      const cached = projectSlideCacheRef.current.get(slide.id);
      if (cached) return cached;
      if (projectSlideInflightRef.current.has(slide.id)) return null;

      projectSlideInflightRef.current.add(slide.id);
      try {
        const params = new URLSearchParams({ path: slide.file.relativePath });
        const res = await apiJson<{ file: VaultFileEntry; content: string }>(
          `/api/vault/file?${params.toString()}`
        );
        const parsed = parseSceneJson(res.content);
        const cache = projectSlideCacheRef.current;
        if (cache.size >= 28) {
          const oldestKey = cache.keys().next().value;
          if (oldestKey !== undefined) cache.delete(oldestKey);
        }
        cache.set(slide.id, parsed.elements);
        setProjectSlideCacheTick((t) => t + 1);
        return parsed.elements;
      } catch {
        return null;
      } finally {
        projectSlideInflightRef.current.delete(slide.id);
      }
    },
    [activeVaultFile, elementsRef]
  );

  const handleDisplayProject = useCallback(
    async (
      projectTitle: string,
      files: VaultFileEntry[],
      startIndex = 0,
      folderPath?: string,
      totalCount?: number
    ) => {
      if (files.length === 0) {
        onNotifyRef.current?.('Empty project', `Add a drawing to "${projectTitle}" first.`, 'warning');
        return;
      }
      const ordered = [...files].sort((a, b) =>
        (a.displayName || a.name).localeCompare(b.displayName || b.name, undefined, {
          numeric: true,
          sensitivity: 'base',
        })
      );

      // Instant startup with lazy LRU slide loading — scales seamlessly to 1,000,000+ drawings!
      projectSlideCacheRef.current.clear();
      projectSlideInflightRef.current.clear();
      const slides: ProjectDisplaySlide[] = ordered.map((file) => ({
        id: file.relativePath,
        title: file.displayName || file.name,
        file,
      }));

      const clampedStart = Math.max(0, Math.min(slides.length - 1, startIndex));
      const initialSlide = slides[clampedStart];
      if (initialSlide) {
        await loadProjectSlideElements(initialSlide);
      }

      setProjectDisplaySession({
        projectTitle,
        folderPath,
        totalCount: Math.max(slides.length, totalCount ?? slides.length),
        slides,
      });
      setViewMode('canvas');
      setSelectedIds([]);
      setEditingGroupId(null);
      setLibraryOpen(false);
      setLayersOpen(false);
      setCommandPaletteOpen(false);
      setPresentSlideIndex(clampedStart);
      setPresentOverview(false);
      setPresentAutoPlay(false);
      setPresentMode(true);
      setActiveTool('hand');
      if (!effectiveZen) {
        presentEnteredZenRef.current = true;
        handleToggleZenMode();
      } else {
        presentEnteredZenRef.current = false;
      }
    },
    [effectiveZen, handleToggleZenMode, loadProjectSlideElements]
  );

  const handleExitPresent = useCallback(() => {
    setPresentMode(false);
    setProjectDisplaySession(null);
    projectSlideCacheRef.current.clear();
    projectSlideInflightRef.current.clear();
    setPresentAutoPlay(false);
    setPresentOverview(false);
    setPresentAnnotateActive(false);
    setPresentAnnotations({});
    activePresentStrokeRef.current = null;
    setActiveTool('select');
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    }
    if (presentEnteredZenRef.current) {
      presentEnteredZenRef.current = false;
      if (effectiveZen) handleToggleZenMode();
    }
  }, [effectiveZen, handleToggleZenMode]);

  const handleClearPresentAnnotations = useCallback(() => {
    activePresentStrokeRef.current = null;
    setPresentAnnotations((prev) => {
      if (!prev[presentSlideIndex]?.length) return prev;
      const next = { ...prev };
      delete next[presentSlideIndex];
      return next;
    });
  }, [presentSlideIndex]);

  const handleExportPresentationPdf = useCallback(async () => {
    if (exportingPdfDeck) return;
    setExportingPdfDeck(true);
    try {
      const deckSlides: PdfDeckSlideInput[] = [];
      if (projectDisplaySession) {
        const slidesToExport = projectDisplaySession.slides.slice(0, 60);
        for (const slide of slidesToExport) {
          let els =
            activeVaultFile && activeVaultFile.relativePath === slide.file.relativePath
              ? elementsRef.current
              : projectSlideCacheRef.current.get(slide.id);
          if (!els) {
            els = (await loadProjectSlideElements(slide)) ?? [];
          }
          deckSlides.push({ title: slide.title, elements: els });
        }
      } else {
        for (const slide of presentationSlides) {
          deckSlides.push({
            title: slide.title,
            elements: elementsRef.current,
            bounds: slide.bounds,
          });
        }
      }

      if (deckSlides.length === 0) {
        onNotifyRef.current?.('Nothing to export', 'No presentation slides available.', 'warning');
        return;
      }

      const blob = exportSlidesToPdfBlob(deckSlides, isDark, presentAnnotations);
      const rawTitle =
        projectDisplaySession?.projectTitle ||
        activeVaultFile?.displayName ||
        activeBoard.name ||
        'lumina-deck';
      const safeName = rawTitle.trim().toLowerCase().replace(/[^a-z0-9-_]+/gi, '-') || 'lumina-deck';
      triggerFileDownload(blob, `${safeName}.pdf`);
      onNotifyRef.current?.(
        'PDF Deck exported',
        `Saved ${deckSlides.length} ${deckSlides.length === 1 ? 'slide' : 'slides'} to ${safeName}.pdf`,
        'info'
      );
    } catch {
      onNotifyRef.current?.('PDF export failed', 'Unable to build the presentation PDF.', 'error');
    } finally {
      setExportingPdfDeck(false);
    }
  }, [
    activeBoard.name,
    activeVaultFile,
    elementsRef,
    exportingPdfDeck,
    isDark,
    loadProjectSlideElements,
    presentAnnotations,
    presentationSlides,
    projectDisplaySession,
  ]);

  const handleEditCurrentProjectSlide = useCallback(() => {
    if (!projectDisplaySession) return;
    const targetSlide = projectDisplaySession.slides[presentSlideIndex];
    handleExitPresent();
    if (targetSlide) {
      setViewMode('canvas');
      onOpenVaultFile?.({ relativePath: targetSlide.file.relativePath });
    }
  }, [handleExitPresent, onOpenVaultFile, presentSlideIndex, projectDisplaySession]);

  useEffect(() => {
    if (!presentMode) return;

    if (projectDisplaySession) {
      const total = projectDisplaySession.slides.length;
      if (total === 0) return;
      const clampedIdx = Math.max(0, Math.min(total - 1, presentSlideIndex));
      if (clampedIdx !== presentSlideIndex) {
        setPresentSlideIndex(clampedIdx);
        return;
      }
      const slide = projectDisplaySession.slides[clampedIdx];
      const slideElements =
        activeVaultFile && activeVaultFile.relativePath === slide.file.relativePath
          ? elements
          : projectSlideCacheRef.current.get(slide.id);

      if (!slideElements) {
        void loadProjectSlideElements(slide);
      } else {
        const visible = slideElements.filter((el) => !el.isHidden);
        const bounds = getSelectionBounds(visible);
        if (bounds) {
          animateToBounds(bounds, viewportSize.width, viewportSize.height, 56, 360);
        } else {
          resetZoom(viewportSize.width, viewportSize.height);
        }
      }

      // Prefetch neighbor slides so stepping left/right is instantaneous
      const nextSlide = projectDisplaySession.slides[clampedIdx + 1];
      const prevSlide = projectDisplaySession.slides[clampedIdx - 1];
      if (nextSlide && !projectSlideCacheRef.current.has(nextSlide.id)) {
        void loadProjectSlideElements(nextSlide);
      }
      if (prevSlide && !projectSlideCacheRef.current.has(prevSlide.id)) {
        void loadProjectSlideElements(prevSlide);
      }

      // Stream next page of slides when approaching the end of a huge project
      if (
        projectDisplaySession.folderPath !== undefined &&
        projectDisplaySession.slides.length < projectDisplaySession.totalCount &&
        clampedIdx >= projectDisplaySession.slides.length - 8 &&
        !projectSlideLoadingPageRef.current
      ) {
        projectSlideLoadingPageRef.current = true;
        const offset = projectDisplaySession.slides.length;
        const qs = new URLSearchParams({
          folder: projectDisplaySession.folderPath,
          offset: String(offset),
          limit: '60',
          withPreviews: '0',
        });
        void apiJson<{ files: VaultFileEntry[]; total: number }>(`/api/vault/files?${qs.toString()}`)
          .then((page) => {
            setProjectDisplaySession((prev) => {
              if (!prev) return prev;
              const seen = new Set(prev.slides.map((s) => s.id));
              const appended: ProjectDisplaySlide[] = [];
              for (const f of page.files) {
                if (!seen.has(f.relativePath)) {
                  seen.add(f.relativePath);
                  appended.push({ id: f.relativePath, title: f.displayName || f.name, file: f });
                }
              }
              if (appended.length === 0) return prev;
              return {
                ...prev,
                totalCount: Math.max(prev.totalCount, page.total),
                slides: [...prev.slides, ...appended],
              };
            });
          })
          .catch(() => {})
          .finally(() => {
            projectSlideLoadingPageRef.current = false;
          });
      }
      return;
    }

    if (presentOverview) {
      const visible = elements.filter((el) => !el.isHidden);
      const allBounds = getSelectionBounds(visible);
      if (allBounds) {
        animateToBounds(allBounds, viewportSize.width, viewportSize.height, 56, 420);
      }
      return;
    }
    const clampedIdx = Math.max(0, Math.min(presentationSlides.length - 1, presentSlideIndex));
    if (clampedIdx !== presentSlideIndex) {
      setPresentSlideIndex(clampedIdx);
      return;
    }
    const slide = presentationSlides[clampedIdx];
    if (!slide) return;
    animateToBounds(slide.bounds, viewportSize.width, viewportSize.height, 56, 420);
  }, [
    activeVaultFile,
    animateToBounds,
    elements,
    loadProjectSlideElements,
    presentMode,
    presentOverview,
    presentSlideIndex,
    presentationSlides,
    projectDisplaySession,
    projectSlideCacheTick,
    resetZoom,
    viewportSize.height,
    viewportSize.width,
  ]);

  useEffect(() => {
    if (!presentMode || !presentAutoPlay || activeDisplaySlideCount <= 1) return;
    const timer = window.setInterval(() => {
      setPresentOverview(false);
      setPresentSlideIndex((i) => {
        if (i + 1 < activeDisplaySlideCount) return i + 1;
        if (presentLoop) return 0;
        setPresentAutoPlay(false);
        return i;
      });
    }, Math.max(1000, presentAutoPlayIntervalSec * 1000));
    return () => window.clearInterval(timer);
  }, [activeDisplaySlideCount, presentAutoPlay, presentAutoPlayIntervalSec, presentLoop, presentMode]);

  useEffect(() => {
    if (!presentMode) {
      setPresentFilmstripOpen(false);
      setPresentAnnotateActive(false);
      setPresentAnnotations({});
      activePresentStrokeRef.current = null;
      return;
    }
    const prevIdx = prevPresentSlideIdxRef.current;
    if (prevIdx !== presentSlideIndex) {
      const dir: 1 | -1 = presentSlideIndex > prevIdx ? 1 : -1;
      prevPresentSlideIdxRef.current = presentSlideIndex;
      if (projectDisplaySession) {
        setSlideTransitionAnim({ dir, active: true });
        const raf = window.requestAnimationFrame(() => {
          setSlideTransitionAnim((curr) => ({ ...curr, active: false }));
        });
        return () => window.cancelAnimationFrame(raf);
      }
    }
  }, [presentMode, presentSlideIndex, projectDisplaySession]);

  useEffect(() => {
    if (!presentMode || !isActive) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        if (e.key === 'Escape') {
          e.preventDefault();
          setPresentFilmstripOpen(false);
        }
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (presentFilmstripOpen) {
          setPresentFilmstripOpen(false);
        } else {
          handleExitPresent();
        }
      } else if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') {
        e.preventDefault();
        setPresentOverview(false);
        setPresentSlideIndex((i) =>
          i + 1 < activeDisplaySlideCount ? i + 1 : presentLoop ? 0 : i
        );
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        setPresentOverview(false);
        setPresentSlideIndex((i) =>
          i > 0 ? i - 1 : presentLoop ? Math.max(0, activeDisplaySlideCount - 1) : 0
        );
      } else if (e.key === 'Home') {
        e.preventDefault();
        setPresentOverview(false);
        setPresentSlideIndex(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        setPresentOverview(false);
        setPresentSlideIndex(Math.max(0, activeDisplaySlideCount - 1));
      } else if (/^[1-9]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const targetIdx = Number(e.key) - 1;
        if (targetIdx < activeDisplaySlideCount) {
          e.preventDefault();
          setPresentOverview(false);
          setPresentSlideIndex(targetIdx);
        }
      } else if (e.key.toLowerCase() === 'p' && activeDisplaySlideCount > 1) {
        e.preventDefault();
        setPresentAutoPlay((v) => !v);
      } else if (e.key.toLowerCase() === 'l' && activeDisplaySlideCount > 1) {
        e.preventDefault();
        setPresentLoop((v) => !v);
      } else if (e.key.toLowerCase() === 't') {
        e.preventDefault();
        setPresentFilmstripOpen((v) => !v);
      } else if (e.key.toLowerCase() === 'o' && !projectDisplaySession) {
        e.preventDefault();
        setPresentOverview((v) => !v);
      } else if (e.key.toLowerCase() === 'g') {
        e.preventDefault();
        setPresentShowGrid((v) => !v);
      } else if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        handleToggleFullscreen();
      } else if (e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPresentAnnotateActive(false);
        setActiveTool((t) => (t === 'laser' ? 'hand' : 'laser'));
      } else if (e.key.toLowerCase() === 'a') {
        e.preventDefault();
        setPresentAnnotateActive((v) => {
          const next = !v;
          if (next) setActiveTool('hand');
          return next;
        });
      } else if (e.key.toLowerCase() === 'c') {
        e.preventDefault();
        handleClearPresentAnnotations();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [
    activeDisplaySlideCount,
    handleClearPresentAnnotations,
    handleExitPresent,
    handleToggleFullscreen,
    isActive,
    presentFilmstripOpen,
    presentLoop,
    presentMode,
    projectDisplaySession,
  ]);

  const handleToggleInspector = useCallback(() => {
    if (viewportSize.width < 520) {
      setCompactPropsOpen((v) => {
        const next = !v;
        if (next) {
          setLayersOpen(false);
          setLibraryOpen(false);
          setThemesOpen(false);
          setHistoryOpen(false);
        }
        return next;
      });
    } else if (layersOpen || libraryOpen || themesOpen || historyOpen) {
      setLayersOpen(false);
      setLibraryOpen(false);
      setThemesOpen(false);
      setHistoryOpen(false);
      setInspectorDismissed(false);
    } else {
      setInspectorDismissed((v) => !v);
    }
  }, [historyOpen, layersOpen, libraryOpen, themesOpen, viewportSize.width]);

  const handleCopyStyle = useCallback(() => {
    const src = selectedElements[0];
    if (!src) return;
    setCopiedStyle({
      strokeColor: src.strokeColor,
      backgroundColor: src.backgroundColor,
      fillStyle: src.fillStyle,
      strokeWidth: src.strokeWidth,
      strokeStyle: src.strokeStyle,
      roughness: src.roughness,
      roundness: src.roundness,
      opacity: src.opacity,
      fontFamily: src.fontFamily,
      fontSize: src.fontSize,
      textAlign: src.textAlign,
      startArrowhead: src.startArrowhead ?? 'none',
      endArrowhead: src.endArrowhead ?? (src.type === 'arrow' ? 'arrow' : 'none'),
      elbowed: Boolean(src.elbowed),
    });
    onNotifyRef.current?.('Style copied', 'Select shapes and press Ctrl+Alt+V to apply', 'info');
  }, [selectedElements]);

  const handlePasteStyle = useCallback(() => {
    if (!copiedStyle || selectedIds.length === 0) return;
    applyChange((prev) => applyStylePatchToElements(prev, selectedIds, copiedStyle));
    onNotifyRef.current?.('Style applied', `Updated ${selectedIds.length} element(s)`, 'info');
  }, [applyChange, copiedStyle, selectedIds]);

  const handleFlipSelection = useCallback(
    (axis: 'h' | 'v') => {
      if (selectedIds.length === 0) return;
      const unlocked = elementsRef.current.filter(
        (el) => selectedIds.includes(el.id) && !el.isLocked && !el.isHidden
      );
      if (unlocked.length === 0) return;
      const bounds = getSelectionBounds(unlocked);
      if (!bounds) return;
      const cx = bounds.x + bounds.width / 2;
      const cy = bounds.y + bounds.height / 2;
      const moveSet = new Set(unlocked.map((el) => el.id));

      applyChange((prev) => {
        const flipped = prev.map((el) => {
          if (!moveSet.has(el.id)) return el;
          if (el.points && el.points.length > 0) {
            const absPoints = el.points.map((p) => {
              const ax = el.x + p.x;
              const ay = el.y + p.y;
              return {
                x: axis === 'h' ? 2 * cx - ax : ax,
                y: axis === 'v' ? 2 * cy - ay : ay,
              };
            });
            const origin = absPoints[0];
            const relPoints = absPoints.map((p) => ({ x: p.x - origin.x, y: p.y - origin.y }));
            const nextCurve = el.curvePoint
              ? {
                  x: (axis === 'h' ? 2 * cx - (el.x + el.curvePoint.x) : el.x + el.curvePoint.x) - origin.x,
                  y: (axis === 'v' ? 2 * cy - (el.y + el.curvePoint.y) : el.y + el.curvePoint.y) - origin.y,
                }
              : el.curvePoint;
            const xs = relPoints.map((p) => p.x);
            const ys = relPoints.map((p) => p.y);
            return {
              ...el,
              x: origin.x,
              y: origin.y,
              width: Math.max(1, Math.max(...xs) - Math.min(...xs)),
              height: Math.max(1, Math.max(...ys) - Math.min(...ys)),
              points: relPoints,
              curvePoint: nextCurve,
              startBinding: null,
              endBinding: null,
            };
          }

          const nextX = axis === 'h' ? 2 * cx - (el.x + el.width) : el.x;
          const nextY = axis === 'v' ? 2 * cy - (el.y + el.height) : el.y;
          const nextAngle = el.angle ? -el.angle : 0;
          return { ...el, x: nextX, y: nextY, angle: nextAngle };
        });
        return syncBoundConnectors(flipped, moveSet);
      });
    },
    [applyChange, elementsRef, selectedIds]
  );

  const handleRotateSelection = useCallback(
    (deltaDeg: number) => {
      const unlocked = elementsRef.current.filter(
        (el) => selectedIds.includes(el.id) && !el.isLocked && !el.isHidden
      );
      if (unlocked.length === 0) return;
      const center =
        unlocked.length === 1
          ? getElementCenter(unlocked[0])
          : (() => {
              const bounds = getSelectionBounds(unlocked);
              return bounds
                ? { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 }
                : null;
            })();
      if (!center) return;
      const targetIds = unlocked.map((el) => el.id);
      const origMap = new Map(unlocked.map((el) => [el.id, el]));
      const deltaRad = (deltaDeg * Math.PI) / 180;
      clearLayoutResetBaseline();
      applyChange((prev) => applyRotateTransform(prev, origMap, targetIds, center, deltaRad));
    },
    [applyChange, clearLayoutResetBaseline, elementsRef, selectedIds]
  );

  const handleSelectSameType = useCallback(() => {
    const first = selectedElements[0];
    if (!first) return;
    const ids = elementsRef.current
      .filter((el) => !el.isHidden && el.type === first.type)
      .map((el) => el.id);
    setSelectedIds(ids);
  }, [elementsRef, selectedElements]);

  const handleSelectSameColor = useCallback(() => {
    const first = selectedElements[0];
    if (!first) return;
    const target = first.strokeColor.toLowerCase();
    const ids = elementsRef.current
      .filter((el) => !el.isHidden && el.strokeColor.toLowerCase() === target)
      .map((el) => el.id);
    setSelectedIds(ids);
  }, [elementsRef, selectedElements]);

  const handleInvertSelection = useCallback(() => {
    const currentSet = new Set(selectedIds);
    const ids = elementsRef.current
      .filter((el) => !el.isHidden && !currentSet.has(el.id))
      .map((el) => el.id);
    setSelectedIds(ids);
  }, [elementsRef, selectedIds]);

  const handleZoomToSelection = useCallback(() => {
    if (selectedElements.length === 0) return;
    zoomToFit(selectedElements, viewportSize.width, viewportSize.height);
  }, [selectedElements, viewportSize.height, viewportSize.width, zoomToFit]);

  const handleCycleGridMode = useCallback(() => {
    let nextMode: 'dots' | 'lines' | 'clean';
    if (!gridEnabled) {
      nextMode = 'dots';
      setGridStyle('dots');
      setGridEnabled(true);
    } else if (gridStyle === 'dots') {
      nextMode = 'lines';
      setGridStyle('lines');
    } else {
      nextMode = 'clean';
      setGridEnabled(false);
    }
    void apiJson('/api/settings', {
      method: 'PATCH',
      body: JSON.stringify({ drawGridMode: nextMode }),
    }).catch(() => {});
  }, [gridEnabled, gridStyle, setGridEnabled, setGridStyle]);

  useDrawKeyboard({
    enabled:
      isActive &&
      !showingBoardHub &&
      !presentMode &&
      !editingText &&
      !shortcutsOpen &&
      !confirmClearOpen &&
      !importModalOpen &&
      !searchOpen &&
      !commandPaletteOpen &&
      !contextMenu,
    elementsRef,
    selectedIds,
    selectedElements,
    editingGroupId,
    viewportSize,
    setSelectedIds,
    setActiveTool: handleSelectTool,
    setToolLocked,
    setSpacePressed,
    setShortcutsOpen,
    undo: handleUndo,
    redo: handleRedo,
    deleteSelection,
    duplicateSelection,
    reorderSelection,
    onGroup: handleGroup,
    onUngroup: handleUngroup,
    onExitGroup: handleExitGroup,
    onToggleLockElements: handleToggleLockElements,
    onToggleLayers: handleToggleLayers,
    onToggleLibrary: handleToggleLibrary,
    onStartPresent: handleStartPresent,
    onToggleMinimap: handleToggleMinimap,
    onToggleInspector: handleToggleInspector,
    onOpenCommandPalette: handleOpenCommandPalette,
    onCycleGridMode: handleCycleGridMode,
    onCopyStyle: handleCopyStyle,
    onPasteStyle: handlePasteStyle,
    onFlipSelection: handleFlipSelection,
    onZoomToSelection: handleZoomToSelection,
    onRenameSelected: handleTriggerRename,
    onOpenSearch: handleOpenSearch,
    onEditSelectedText: handleEditSelectedText,
    onQuickSpawnNode: handleQuickSpawnNode,
    applyChange,
    zoomByFactor,
    stepZoomCenter,
    resetZoom,
    zoomToFit,
    onNotify: onNotifyRef.current,
  });

  const openContextMenuAt = useCallback(
    (clientX: number, clientY: number, touchScale = 1) => {
      if (editingText) return;

      const rect = canvasRef.current?.getBoundingClientRect();
      const sx = rect ? clientX - rect.left : clientX;
      const sy = rect ? clientY - rect.top : clientY;
      const scenePt = screenToScene(sx, sy);
      const tol = (8 * touchScale) / cameraRef.current.zoom;
      const hit = pickElementAtPoint(elementsRef.current, scenePt, tol, selectedIds);

      let activeSelIds = selectedIds;
      if (hit && !selectedIds.includes(hit.id)) {
        const nextEditing =
          editingGroupId && !hit.groupIds?.includes(editingGroupId) ? null : editingGroupId;
        if (nextEditing !== editingGroupId) setEditingGroupId(nextEditing);
        activeSelIds = expandGroupSelection(elementsRef.current, [hit.id], nextEditing);
        setSelectedIds(activeSelIds);
      } else if (!hit) {
        activeSelIds = [];
        setSelectedIds([]);
      }

      const selEls = elementsRef.current.filter(
        (el) => activeSelIds.includes(el.id) && !el.isHidden
      );
      const outerGroups = new Set(selEls.map((el) => getOutermostGroupId(el)));
      const singleOuterGroup =
        selEls.length >= 2 && outerGroups.size === 1 ? Array.from(outerGroups)[0] : null;
      const singleEl = selEls.length === 1 ? selEls[0] : null;
      const canEditText = Boolean(
        singleEl &&
          !singleEl.isLocked &&
          singleEl.type !== 'freedraw' &&
          singleEl.type !== 'image'
      );
      const canSwapShape = selEls.some(
        (el) =>
          !el.isLocked &&
          (el.type === 'rectangle' ||
            el.type === 'diamond' ||
            el.type === 'ellipse' ||
            el.type === 'triangle' ||
            el.type === 'cylinder' ||
            el.type === 'parallelogram' ||
            el.type === 'pill' ||
            el.type === 'cloud' ||
            el.type === 'callout')
      );
      const canReverseConnector = selEls.some(
        (el) => !el.isLocked && (el.type === 'arrow' || el.type === 'line')
      );

      let tableTarget: CanvasContextMenuState['tableTarget'] = null;
      if (singleEl && singleEl.type === 'table' && !singleEl.isLocked) {
        const hitCell = getTableCellAtScenePoint(singleEl, scenePt) ?? { row: 0, col: 0 };
        tableTarget = {
          elementId: singleEl.id,
          row: hitCell.row,
          col: hitCell.col,
          rows: Math.max(1, singleEl.tableRows ?? singleEl.tableData?.length ?? 3),
          cols: Math.max(1, singleEl.tableCols ?? singleEl.tableData?.[0]?.length ?? 3),
          hasHeader: singleEl.tableHeader !== false,
        };
      }

      const singleSelectedCard =
        selEls.length === 1 && selEls[0].type === 'card' ? selEls[0] : null;
      const cardRef =
        singleSelectedCard?.cardRefId?.trim() ||
        singleSelectedCard?.cardSource?.trim().replace(/^arxiv:/i, '') ||
        '';
      const paperRefId =
        cardRef &&
        !cardRef.startsWith('local-') &&
        !cardRef.startsWith('localdoc-') &&
        cardRef !== 'Local Corpus' &&
        cardRef !== 'Local Note'
          ? cardRef
          : null;

      setContextMenu({
        x: clientX,
        y: clientY,
        hasSelection: selEls.length > 0,
        selectionCount: selEls.length,
        canEditText,
        canSwapShape,
        canReverseConnector,
        canGroup: selEls.length >= 2 && !singleOuterGroup,
        canUngroup: selEls.some((el) => (el.groupIds?.length ?? 0) > 0),
        canEnterGroup: Boolean(singleOuterGroup && editingGroupId !== singleOuterGroup),
        isInGroup: Boolean(editingGroupId),
        anyLocked: selEls.some((el) => el.isLocked),
        canResetLayout,
        paperRefId,
        paperPageNumber: singleSelectedCard?.cardPageNumber ?? null,
        tableTarget,
      });
    },
    [
      cameraRef,
      canResetLayout,
      editingGroupId,
      editingText,
      elementsRef,
      screenToScene,
      selectedIds,
    ]
  );

  openContextMenuAtRef.current = openContextMenuAt;

  const handleCanvasContextMenu = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      e.preventDefault();
      e.stopPropagation();
      openContextMenuAt(e.clientX, e.clientY, 1);
    },
    [openContextMenuAt]
  );

  const insertImageFileAt = useCallback(
    async (file: Blob, screenX: number, screenY: number) => {
      try {
        clearLayoutResetBaseline();
        const pt = screenToScene(screenX, screenY);
        const imgEl = await createImageElementFromBlob(file, pt.x, pt.y);
        applyChange((prev) => [...prev, imgEl]);
        setSelectedIds([imgEl.id]);
        setActiveTool('select');
      } catch (err) {
        onNotifyRef.current?.(
          'Image failed',
          err instanceof Error ? err.message : 'Unable to insert image',
          'error'
        );
      }
    },
    [applyChange, clearLayoutResetBaseline, screenToScene]
  );

  const handledImageImportIdRef = useRef<number | null>(null);
  useEffect(() => {
    if (!pendingImageImport) return;
    if (handledImageImportIdRef.current === pendingImageImport.id) return;
    handledImageImportIdRef.current = pendingImageImport.id;
    setViewMode('canvas');
    void insertImageFileAt(
      pendingImageImport.blob,
      viewportSize.width / 2,
      viewportSize.height / 2
    ).then(() => {
      onNotifyRef.current?.(
        '3D Logo placed on canvas',
        `Inserted "${pendingImageImport.label}" with transparent background.`,
        'info'
      );
    });
    onClearPendingImageImportRef.current?.();
  }, [insertImageFileAt, pendingImageImport, viewportSize.height, viewportSize.width]);

  useEffect(() => {
    if (!isActive || showingBoardHub) return;
    let lastPasteAt = 0;

    const onPaste = (e: ClipboardEvent) => {
      if (editingText || importModalOpen || searchOpen || commandPaletteOpen) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }

      lastPasteAt = Date.now();
      const imgItem = Array.from(e.clipboardData?.items ?? []).find((item) =>
        item.type.startsWith('image/')
      );
      const blob = imgItem?.getAsFile();
      if (blob) {
        e.preventDefault();
        void insertImageFileAt(blob, viewportSize.width / 2, viewportSize.height / 2);
        return;
      }

      const plainText = e.clipboardData?.getData('text/plain') ?? '';
      const fromSystemClipboard = parseDrawClipboardText(plainText);
      if (fromSystemClipboard && fromSystemClipboard.length > 0) {
        e.preventDefault();
        duplicateSelection(fromSystemClipboard);
        return;
      }

      if (plainText.trim()) {
        const centerPt = screenToScene(viewportSize.width / 2, viewportSize.height / 2);
        const smart = parseSmartPasteText(plainText, centerPt, styleConfigRef.current);
        if (smart && smart.elements.length > 0) {
          e.preventDefault();
          clearLayoutResetBaseline();
          const existing = elementsRef.current;
          const frames = smart.elements.filter((el) => el.type === 'frame');
          const others = smart.elements.filter((el) => el.type !== 'frame');
          commitSnapshot(existing, [...frames, ...existing, ...others]);
          setSelectedIds(smart.elements.map((el) => el.id));
          setEditingGroupId(null);
          setActiveTool('select');
          onNotifyRef.current?.('Smart Paste', smart.label, 'info');
          return;
        }
      }

      if (!plainText) {
        const fallback = getSharedDrawClipboard();
        if (fallback.length > 0) {
          e.preventDefault();
          duplicateSelection(fallback);
        }
      }
    };

    // Fallback for environments where Ctrl+V on non-editable canvas doesn't dispatch a native paste event
    const onPasteShortcutFallback = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'v') return;
      if (editingText || importModalOpen || searchOpen || commandPaletteOpen || presentMode) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }
      const triggeredAt = Date.now();
      window.setTimeout(() => {
        if (lastPasteAt >= triggeredAt - 10) return;
        const fallback = getSharedDrawClipboard();
        if (fallback.length > 0) {
          duplicateSelection(fallback);
        }
      }, 45);
    };

    window.addEventListener('paste', onPaste);
    window.addEventListener('keydown', onPasteShortcutFallback);
    return () => {
      window.removeEventListener('paste', onPaste);
      window.removeEventListener('keydown', onPasteShortcutFallback);
    };
  }, [
    clearLayoutResetBaseline,
    commandPaletteOpen,
    commitSnapshot,
    duplicateSelection,
    editingText,
    elementsRef,
    importModalOpen,
    insertImageFileAt,
    isActive,
    presentMode,
    screenToScene,
    searchOpen,
    showingBoardHub,
    viewportSize.height,
    viewportSize.width,
  ]);

  const handleWheel = useCallback(
    (e: React.WheelEvent<HTMLCanvasElement>) => {
      const rect = canvasRef.current?.getBoundingClientRect();
      if (!rect) return;
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const rawDelta = e.deltaMode === 1 ? e.deltaY * 28 : e.deltaY;
        if (rawDelta === 0) return;
        const mouseX = e.clientX - rect.left;
        const mouseY = e.clientY - rect.top;

        // Discrete mouse wheel notch -> exact ±10% step immediately
        if (Math.abs(rawDelta) >= 24) {
          wheelZoomAccumRef.current = 0;
          stepZoom(rawDelta < 0 ? 10 : -10, mouseX, mouseY);
          return;
        }

        // Smooth trackpad pinch -> accumulate small deltas and step cleanly by ±10%
        wheelZoomAccumRef.current += rawDelta;
        if (wheelZoomResetTimerRef.current !== null) {
          window.clearTimeout(wheelZoomResetTimerRef.current);
        }
        wheelZoomResetTimerRef.current = window.setTimeout(() => {
          wheelZoomAccumRef.current = 0;
          wheelZoomResetTimerRef.current = null;
        }, 140);

        if (Math.abs(wheelZoomAccumRef.current) >= 24) {
          const dir = wheelZoomAccumRef.current < 0 ? 10 : -10;
          wheelZoomAccumRef.current = 0;
          stepZoom(dir, mouseX, mouseY);
        }
        return;
      }

      // In Display Mode, allow wheel / horizontal swipe to smoothly advance slides
      if (presentMode && activeDisplaySlideCount > 1) {
        const primaryDelta =
          Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
        if (Math.abs(primaryDelta) >= 18) {
          const now = Date.now();
          if (now - presentWheelCooldownRef.current >= 320) {
            presentWheelCooldownRef.current = now;
            setPresentOverview(false);
            if (primaryDelta > 0) {
              setPresentSlideIndex((i) => Math.min(activeDisplaySlideCount - 1, i + 1));
            } else {
              setPresentSlideIndex((i) => Math.max(0, i - 1));
            }
          }
        }
        return;
      }

      if (e.shiftKey && Math.abs(e.deltaX) < Math.abs(e.deltaY)) {
        panBy(-e.deltaY, 0);
      } else {
        panBy(-e.deltaX, -e.deltaY);
      }
    },
    [activeDisplaySlideCount, panBy, presentMode, stepZoom]
  );

  // Keep volatile refs so auto-save ONLY fires when actual drawing content changes
  const activeVaultFileRef = useRef(activeVaultFile);
  activeVaultFileRef.current = activeVaultFile;
  const gridEnabledRef = useRef(gridEnabled);
  gridEnabledRef.current = gridEnabled;
  const gridStyleRef = useRef(gridStyle);
  gridStyleRef.current = gridStyle;
  const groupNamesRef = useRef(groupNames);
  groupNamesRef.current = groupNames;
  const snapToGridRef = useRef(snapToGrid);
  snapToGridRef.current = snapToGrid;

  const serializeCurrentForVault = useCallback(
    (
      targetFile?: VaultFileEntry | null,
      override?: {
        elements?: DrawElement[];
        groupNames?: Record<string, string>;
        snapToGrid?: boolean;
      }
    ): string => {
      const els = override?.elements ?? elementsRef.current;
      if (targetFile?.format === 'excalidraw' || targetFile?.extension === '.excalidraw') {
        return serializeExcalidrawScene(els);
      }
      return serializeScene(
        els,
        gridEnabledRef.current,
        override?.snapToGrid ?? snapToGridRef.current,
        gridStyleRef.current,
        override?.groupNames ?? groupNamesRef.current
      );
    },
    [elementsRef]
  );

  // Sync canvas whenever a vault file is loaded from Sidebar, Project Board, or Vault Dropdown
  const lastLoadedVaultVersionRef = useRef<number>(0);
  const pendingVaultDirtyRef = useRef<boolean>(false);
  const autosaveTimerRef = useRef<number | null>(null);
  const lastPersistedRef = useRef<{ absPath: string; content: string } | null>(null);
  const inFlightSaveRef = useRef<{ absPath: string; content: string } | null>(null);

  useEffect(() => {
    if (!loadedVaultScene) return;
    if (loadedVaultScene.version === lastLoadedVaultVersionRef.current) return;
    lastLoadedVaultVersionRef.current = loadedVaultScene.version;

    try {
      clearLayoutResetBaseline();
      const parsed = parseSceneJson(loadedVaultScene.content);
      pendingVaultDirtyRef.current = false;
      inFlightSaveRef.current = null;
      if (autosaveTimerRef.current !== null) {
        window.clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
      const nextGroupNames = parsed.groupNames ?? {};
      const nextSnap = typeof parsed.snapToGrid === 'boolean' ? parsed.snapToGrid : snapToGridRef.current;
      clearHistory();
      setLiveElements(parsed.elements);
      if (parsed.groupNames) setBoardGroupNames(parsed.groupNames);
      if (typeof parsed.snapToGrid === 'boolean') setSnapToGrid(parsed.snapToGrid);
      setSelectedIds([]);
      setEditingGroupId(null);
      setActiveTool('select');
      setViewMode('canvas');
      if (parsed.elements.length > 0) {
        zoomToFit(parsed.elements, viewportSize.width, viewportSize.height);
      } else {
        resetZoom(viewportSize.width, viewportSize.height);
      }
      // Record exact canonical snapshot so loading NEVER triggers a false dirty/auto-save loop!
      const canonical = serializeCurrentForVault(loadedVaultScene.file, {
        elements: parsed.elements,
        groupNames: nextGroupNames,
        snapToGrid: nextSnap,
      });
      lastPersistedRef.current = {
        absPath: loadedVaultScene.file.absPath,
        content: canonical,
      };
    } catch (err) {
      onNotifyRef.current?.(
        'Unable to open diagram',
        err instanceof Error ? err.message : 'Invalid drawing JSON',
        'error'
      );
    }
  }, [
    clearHistory,
    clearLayoutResetBaseline,
    loadedVaultScene,
    resetZoom,
    serializeCurrentForVault,
    setBoardGroupNames,
    setLiveElements,
    setSnapToGrid,
    viewportSize.height,
    viewportSize.width,
    zoomToFit,
  ]);

  const activeVaultAbsPath = activeVaultFile?.absPath ?? null;

  // Auto-save active vault drawing ONLY when serialized scene content genuinely differs from disk
  useEffect(() => {
    const file = activeVaultFileRef.current;
    if (!activeVaultAbsPath || !file || !onSaveToVaultRef.current) return;
    if (interaction.isInteracting || editingText) return;
    // Skip transient render right after loadedVaultScene calls setLiveElements() before React commits the new elements
    if (elements !== elementsRef.current) return;
    if (
      loadedVaultScene &&
      loadedVaultScene.file.absPath === activeVaultAbsPath &&
      loadedVaultScene.version !== lastLoadedVaultVersionRef.current
    ) {
      return;
    }

    const nextContent = serializeCurrentForVault(file, {
      elements,
      groupNames,
      snapToGrid,
    });

    // Already persisted (or identical save in-flight) -> ZERO dirty flip, ZERO redundant write!
    if (
      lastPersistedRef.current &&
      lastPersistedRef.current.absPath === activeVaultAbsPath &&
      lastPersistedRef.current.content === nextContent
    ) {
      pendingVaultDirtyRef.current = false;
      return;
    }
    if (
      inFlightSaveRef.current &&
      inFlightSaveRef.current.absPath === activeVaultAbsPath &&
      inFlightSaveRef.current.content === nextContent
    ) {
      return;
    }

    pendingVaultDirtyRef.current = true;
    onMarkVaultDirtyRef.current?.();
    if (autosaveTimerRef.current !== null) {
      window.clearTimeout(autosaveTimerRef.current);
    }
    const targetAbs = activeVaultAbsPath;
    const targetName = file.displayName;
    autosaveTimerRef.current = window.setTimeout(() => {
      autosaveTimerRef.current = null;
      pendingVaultDirtyRef.current = false;
      inFlightSaveRef.current = { absPath: targetAbs, content: nextContent };
      void Promise.resolve(onSaveToVaultRef.current?.(nextContent, targetName, targetAbs))
        .then(() => {
          lastPersistedRef.current = { absPath: targetAbs, content: nextContent };
        })
        .finally(() => {
          if (
            inFlightSaveRef.current?.absPath === targetAbs &&
            inFlightSaveRef.current?.content === nextContent
          ) {
            inFlightSaveRef.current = null;
          }
        });
    }, 800);
    return () => {
      if (autosaveTimerRef.current !== null) {
        window.clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
    };
  }, [
    activeVaultAbsPath,
    editingText,
    elements,
    elementsRef,
    groupNames,
    interaction.isInteracting,
    loadedVaultScene,
    serializeCurrentForVault,
    snapToGrid,
  ]);

  const handleSaveNowToVault = useCallback(async () => {
    if (!onSaveToVaultRef.current) return;
    if (autosaveTimerRef.current !== null) {
      window.clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
    pendingVaultDirtyRef.current = false;
    const file = activeVaultFileRef.current;
    const payload = serializeCurrentForVault(file);
    const fallbackName = file?.displayName || activeBoard.name || 'Untitled Diagram';
    const targetAbs = file?.absPath;
    if (targetAbs) {
      inFlightSaveRef.current = { absPath: targetAbs, content: payload };
    }
    try {
      await onSaveToVaultRef.current(payload, fallbackName, targetAbs);
      if (targetAbs) {
        lastPersistedRef.current = { absPath: targetAbs, content: payload };
      }
    } finally {
      if (targetAbs && inFlightSaveRef.current?.absPath === targetAbs) {
        inFlightSaveRef.current = null;
      }
    }
  }, [activeBoard.name, serializeCurrentForVault]);

  // Register immediate dirty-flush callback so switching vault files or creating a new drawing never drops edits
  useEffect(() => {
    if (!flushVaultSaveRef) return;
    flushVaultSaveRef.current = async () => {
      const file = activeVaultFileRef.current;
      if (!pendingVaultDirtyRef.current || !file || !onSaveToVaultRef.current) return;
      if (autosaveTimerRef.current !== null) {
        window.clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
      pendingVaultDirtyRef.current = false;
      const payload = serializeCurrentForVault(file);
      if (
        lastPersistedRef.current?.absPath === file.absPath &&
        lastPersistedRef.current?.content === payload
      ) {
        return;
      }
      await onSaveToVaultRef.current(payload, file.displayName, file.absPath);
      lastPersistedRef.current = { absPath: file.absPath, content: payload };
    };
    return () => {
      flushVaultSaveRef.current = null;
    };
  }, [flushVaultSaveRef, serializeCurrentForVault]);

  // Ctrl+S / Cmd+S saves directly into the local Drawing Vault (never triggers browser save-page)
  useEffect(() => {
    if (!isActive || showingBoardHub) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (onSaveToVaultRef.current) {
          handleSaveNowToVault();
          onNotifyRef.current?.(
            'Saved to Vault',
            activeVaultFile?.displayName || activeBoard.name,
            'info'
          );
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeBoard.name, activeVaultFile?.displayName, handleSaveNowToVault, isActive, showingBoardHub]);

  const importDiagramTextFile = useCallback(
    async (fileName: string, rawText: string, saveToVaultIfConnected: boolean) => {
      try {
        clearLayoutResetBaseline();
        const parsed = parseSceneJson(rawText);
        if (saveToVaultIfConnected && onImportExcalidrawToVaultRef.current) {
          await onImportExcalidrawToVaultRef.current(fileName, rawText);
          onNotifyRef.current?.(
            parsed.sourceFormat === 'excalidraw' ? 'Excalidraw imported to Vault' : 'Diagram imported to Vault',
            `Loaded ${parsed.elements.length} element(s) from ${fileName}`,
            'info'
          );
          return;
        }

        commitSnapshot(elementsRef.current, parsed.elements);
        if (parsed.groupNames) setBoardGroupNames(parsed.groupNames);
        if (typeof parsed.snapToGrid === 'boolean') setSnapToGrid(parsed.snapToGrid);
        setSelectedIds([]);
        setEditingGroupId(null);
        zoomToFit(parsed.elements, viewportSize.width, viewportSize.height);
        onNotifyRef.current?.(
          parsed.sourceFormat === 'excalidraw' ? 'Excalidraw imported' : 'Scene imported',
          `Loaded ${parsed.elements.length} element(s) from ${fileName}`,
          'info'
        );
      } catch (err) {
        onNotifyRef.current?.(
          'Import failed',
          err instanceof Error ? err.message : 'Invalid drawing file',
          'error'
        );
      }
    },
    [
      clearLayoutResetBaseline,
      commitSnapshot,
      elementsRef,
      setBoardGroupNames,
      setSnapToGrid,
      viewportSize.height,
      viewportSize.width,
      zoomToFit,
    ]
  );

  const handleDropFiles = (e: React.DragEvent<HTMLDivElement>) => {
    const files = Array.from(e.dataTransfer.files);
    if (files.length === 0) return;

    const diagramFile = files.find((f) =>
      /\.(excalidraw|json)$/i.test(f.name)
    );
    if (diagramFile) {
      e.preventDefault();
      void diagramFile.text().then((raw) => importDiagramTextFile(diagramFile.name, raw, true));
      return;
    }

    const imgFile = files.find((f) => f.type.startsWith('image/'));
    if (!imgFile) return;
    e.preventDefault();
    const rect = canvasRef.current?.getBoundingClientRect();
    void insertImageFileAt(
      imgFile,
      rect ? e.clientX - rect.left : viewportSize.width / 2,
      rect ? e.clientY - rect.top : viewportSize.height / 2
    );
  };

  const handleOpenFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>,
    saveToVaultIfConnected = true
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await importDiagramTextFile(file.name, await file.text(), saveToVaultIfConnected);
  };

  const getExportScope = (selectionOnly: boolean) => {
    const targetEls = selectionOnly
      ? collectScopedDiagramElements(elements, selectedIds).elements
      : elements;
    const baseName = (activeVaultFile?.displayName || activeBoard.name || 'diagram')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, '-');
    const fileStem = selectionOnly ? `${baseName}-selection` : baseName;
    return { targetEls, fileStem };
  };

  const handleExportPng = async (selectionOnly = false) => {
    try {
      const { targetEls, fileStem } = getExportScope(selectionOnly);
      if (targetEls.length === 0) return;
      const blob = await exportToPngBlob(targetEls, isDark, exportWithBackground);
      triggerFileDownload(blob, `${fileStem}.png`);
      onNotifyRef.current?.(
        selectionOnly ? 'Selection PNG exported' : 'PNG exported',
        exportWithBackground
          ? 'Downloaded 2x high-resolution PNG'
          : 'Downloaded 2x PNG with transparent background',
        'info'
      );
    } catch (err) {
      onNotifyRef.current?.(
        'Export failed',
        err instanceof Error ? err.message : 'Could not export PNG',
        'error'
      );
    }
  };

  const handleCopyPng = async (selectionOnly = false) => {
    try {
      const { targetEls, fileStem } = getExportScope(selectionOnly);
      if (targetEls.length === 0) return;
      const blob = await exportToPngBlob(targetEls, isDark, exportWithBackground);
      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        onNotifyRef.current?.(
          selectionOnly ? 'Copied selection PNG' : 'Copied PNG',
          exportWithBackground
            ? selectionOnly
              ? 'Selected shapes copied to clipboard'
              : 'Diagram copied to clipboard'
            : 'Copied transparent PNG to clipboard',
          'info'
        );
      } else {
        triggerFileDownload(blob, `${fileStem}.png`);
      }
    } catch {
      void handleExportPng(selectionOnly);
    }
  };

  const handleExportSvg = (selectionOnly = false) => {
    const { targetEls, fileStem } = getExportScope(selectionOnly);
    if (targetEls.length === 0) return;
    const svg = exportToSvgString(targetEls, isDark, exportWithBackground);
    triggerFileDownload(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), `${fileStem}.svg`);
    onNotifyRef.current?.(
      selectionOnly ? 'Selection SVG exported' : 'SVG exported',
      exportWithBackground
        ? 'Downloaded clean vector SVG'
        : 'Downloaded vector SVG with transparent background',
      'info'
    );
  };

  const handleCopyMermaid = async (selectionOnly = false) => {
    const { targetEls } = getExportScope(selectionOnly);
    const mermaid = exportToMermaidCode(targetEls);
    if (!mermaid) {
      onNotifyRef.current?.(
        'Nothing to export',
        'Add shapes, notes, or cards to copy as Mermaid syntax.',
        'warning'
      );
      return;
    }
    try {
      await navigator.clipboard.writeText(mermaid);
      onNotifyRef.current?.(
        selectionOnly ? 'Copied selection Mermaid' : 'Copied Mermaid code',
        'Ready to paste into Markdown, GitHub, or docs',
        'info'
      );
    } catch {
      triggerFileDownload(
        new Blob([mermaid], { type: 'text/plain;charset=utf-8' }),
        `${(activeVaultFile?.displayName || activeBoard.name || 'diagram').trim().toLowerCase().replace(/\s+/g, '-')}.mmd`
      );
      onNotifyRef.current?.('Downloaded Mermaid', 'Saved .mmd flowchart file', 'info');
    }
  };

  const handleInsertTemplate = (tpl: DiagramTemplate) => {
    const nextEls = tpl.createElements();
    handleInsertImportedElements(nextEls, `Template: ${tpl.label}`);
  };

  const handleOpenImportModal = useCallback((tab: 'mermaid' | 'papers') => {
    setViewMode('canvas');
    setImportModalTab(tab);
    setImportModalOpen(true);
  }, []);

  // Active project folder (if current drawing belongs to a project folder in vault)
  const activeProjectInfo = useMemo(() => {
    if (!activeVaultFile || !vaultTree?.files) return null;
    const folder = activeVaultFile.folder || '';
    const siblingFiles = vaultTree.files
      .filter((f) => f.format !== 'lumina3d' && (f.folder || '') === folder)
      .sort((a, b) =>
        (a.displayName || a.name).localeCompare(b.displayName || b.name, undefined, {
          numeric: true,
          sensitivity: 'base',
        })
      );
    if (!folder && siblingFiles.length <= 1) return null;
    const name = folder ? folder.split('/').pop() || folder : 'General';
    const currentIndex = Math.max(
      0,
      siblingFiles.findIndex((f) => f.relativePath === activeVaultFile.relativePath)
    );
    return { name, folder, files: siblingFiles, currentIndex };
  }, [activeVaultFile, vaultTree?.files]);

  const handleOpenDrawingFromBoard = useCallback(
    (file: VaultFileEntry) => {
      setViewMode('canvas');
      if (activeVaultFile?.relativePath === file.relativePath) return;
      onOpenVaultFile?.({ relativePath: file.relativePath });
    },
    [activeVaultFile?.relativePath, onOpenVaultFile]
  );

  const handleCreateDrawingInProject = useCallback(
    async (folder: string, name: string) => {
      const emptyScene = serializeScene([], true, false, 'dots');
      setViewMode('canvas');
      if (onCreateVaultDrawing) {
        await onCreateVaultDrawing({ name, folder, initialContent: emptyScene });
        return;
      }
      clearLayoutResetBaseline();
      createBoard();
      setLiveElements([]);
      setSelectedIds([]);
      setEditingGroupId(null);
    },
    [clearLayoutResetBaseline, createBoard, onCreateVaultDrawing, setLiveElements]
  );

  const handleSendToChatMode = useCallback(
    (mode: AskLuminaMode) => {
      if (!onSendToChatRef.current || elementsRef.current.length === 0) return;
      const { elements: scopedElements, isSelectionScope } = collectScopedDiagramElements(
        elementsRef.current,
        selectedIds
      );
      const baseTitle = activeVaultFile?.displayName || activeBoard.name;
      const boardLabel = isSelectionScope ? `${baseTitle} · Selection` : baseTitle;
      onSendToChatRef.current({
        boardName: boardLabel,
        summary: buildDiagramChatSummary(scopedElements, boardLabel),
        promptHint: getAskLuminaPromptHint(mode, isSelectionScope),
      });
    },
    [activeBoard.name, activeVaultFile?.displayName, elementsRef, selectedIds]
  );

  const handleFocusElement = useCallback(
    (el: DrawElement) => {
      if (el.isHidden) {
        handleToggleHideIds([el.id]);
      }
      setSelectedIds([el.id]);
      setActiveTool('select');
      const center = getElementCenter(el);
      centerOnPoint(center.x, center.y, viewportSize.width, viewportSize.height);
    },
    [centerOnPoint, handleToggleHideIds, viewportSize.height, viewportSize.width]
  );

  const handleLayersSelect = useCallback(
    (ids: string[], nextEditingGroup?: string | null) => {
      setSelectedIds(ids);
      setActiveTool('select');
      if (nextEditingGroup !== undefined) {
        setEditingGroupId(nextEditingGroup);
      }
    },
    []
  );

  const editingElement = editingText
    ? elements.find((el) => el.id === editingText.elementId) ?? null
    : null;
  const hasStyleContext =
    selectedIds.length > 0 ||
    (activeTool !== 'select' &&
      activeTool !== 'hand' &&
      activeTool !== 'eraser' &&
      activeTool !== 'laser');
  const isCompactViewport = viewportSize.width < 520;
  const showProperties =
    hasStyleContext &&
    !inspectorDismissed &&
    (!isCompactViewport || compactPropsOpen) &&
    !layersOpen &&
    !libraryOpen &&
    !themesOpen &&
    !historyOpen;
  const activeStrokeColor = selectedElements[0]?.strokeColor ?? styleConfig.strokeColor;

  const singleOuterGroupIdForCtx = useMemo(() => {
    if (selectedElements.length < 2) return null;
    const gids = new Set(selectedElements.map((el) => getOutermostGroupId(el)));
    return gids.size === 1 ? Array.from(gids)[0] ?? null : null;
  }, [selectedElements]);

  const activeDisplayName = activeVaultFile?.displayName || activeBoard.name;

  return (
    <div
      ref={workspaceRootRef}
      onDragOver={(e) => {
        if (Array.from(e.dataTransfer.types).includes('Files')) e.preventDefault();
      }}
      onDrop={handleDropFiles}
      className="flex flex-col w-full h-full overflow-hidden select-none bg-[#f9fafc] dark:bg-[#0f1219]"
    >
      {!presentMode && !showingBoardHub && (
      <DrawStudioHeader
        boards={boards}
        activeBoard={activeBoard}
        containerWidth={viewportSize.width}
        gridEnabled={gridEnabled}
        gridStyle={gridStyle}
        snapToGrid={snapToGrid}
        elementCount={elements.length}
        selectedCount={selectedElements.length}
        frameCount={elements.filter((el) => el.type === 'frame' && !el.isHidden).length}
        activeStrokeColor={activeStrokeColor}
        showStyleToggle={(isCompactViewport || inspectorDismissed || layersOpen || libraryOpen || themesOpen || historyOpen) && hasStyleContext}
        propertiesOpen={showProperties}
        libraryOpen={libraryOpen}
        themesOpen={themesOpen}
        historyOpen={historyOpen}
        zenMode={effectiveZen}
        onToggleProperties={handleToggleInspector}
        onToggleLibrary={handleToggleLibrary}
        onToggleThemes={handleToggleThemes}
        onToggleHistory={handleToggleHistory}
        onOpenBoardHub={() => setViewMode('board')}
        onStartPresent={handleStartPresent}
        activeProjectName={activeProjectInfo?.name ?? null}
        activeProjectCount={activeProjectInfo?.files.length ?? 0}
        onDisplayActiveProject={
          activeProjectInfo
            ? () =>
                void handleDisplayProject(
                  activeProjectInfo.name,
                  activeProjectInfo.files,
                  activeProjectInfo.currentIndex,
                  activeProjectInfo.folder,
                  activeProjectInfo.files.length
                )
            : undefined
        }
        onAddDisplayFrame={handleAddDisplayFrame}
        onToggleZenMode={handleToggleZenMode}
        onOpenCommandPalette={handleOpenCommandPalette}
        onSelectBoard={(id) => {
          clearLayoutResetBaseline();
          switchBoard(id);
          setSelectedIds([]);
          setEditingGroupId(null);
        }}
        onCreateBoard={() => {
          clearLayoutResetBaseline();
          createBoard();
          setSelectedIds([]);
          setEditingGroupId(null);
        }}
        onRenameBoard={renameBoard}
        onDuplicateBoard={(id) => {
          clearLayoutResetBaseline();
          duplicateBoard(id);
          setSelectedIds([]);
          setEditingGroupId(null);
        }}
        onDeleteBoard={(id) => {
          clearLayoutResetBaseline();
          deleteBoard(id);
          setSelectedIds([]);
          setEditingGroupId(null);
        }}
        onCycleGridMode={handleCycleGridMode}
        onToggleSnap={() => setSnapToGrid((v) => !v)}
        onOpenFile={() => fileInputRef.current?.click()}
        onImportExcalidraw={() => excalidrawInputRef.current?.click()}
        onSaveJson={() => {
          const json = serializeScene(elements, gridEnabled, snapToGrid, gridStyle, groupNames);
          triggerFileDownload(
            new Blob([json], { type: 'application/json' }),
            `${activeDisplayName}.lumina.json`
          );
          onNotifyRef.current?.('Scene downloaded', `Downloaded ${activeDisplayName}.lumina.json`, 'info');
        }}
        onExportExcalidraw={() => {
          const json = serializeExcalidrawScene(elements);
          triggerFileDownload(
            new Blob([json], { type: 'application/json' }),
            `${activeDisplayName}.excalidraw`
          );
          onNotifyRef.current?.('Excalidraw exported', `Downloaded ${activeDisplayName}.excalidraw`, 'info');
        }}
        onExportPng={() => void handleExportPng(false)}
        onCopyPng={() => void handleCopyPng(false)}
        onExportSvg={() => handleExportSvg(false)}
        onCopyMermaid={() => void handleCopyMermaid(false)}
        onExportSelectionPng={() => void handleExportPng(true)}
        onCopySelectionPng={() => void handleCopyPng(true)}
        onExportSelectionSvg={() => handleExportSvg(true)}
        onCopySelectionMermaid={() => void handleCopyMermaid(true)}
        exportWithBackground={exportWithBackground}
        onToggleExportBackground={() => setExportWithBackground((v) => !v)}
        onOpenImportModal={handleOpenImportModal}
        onAutoLayoutBoard={handleAutoLayout}
        canResetLayout={canResetLayout}
        onResetLayout={handleResetLayout}
        onSendToChat={onSendToChat ? handleSendToChatMode : undefined}
        onInsertTemplate={handleInsertTemplate}
        onRequestClear={() => setConfirmClearOpen(true)}
        vaultTree={vaultTree}
        activeVaultFile={activeVaultFile}
        vaultSaveStatus={vaultSaveStatus}
        onOpenVaultFile={onOpenVaultFile}
        onSaveToVault={onSaveToVault ? handleSaveNowToVault : undefined}
        onCreateVaultDrawing={onCreateVaultDrawing ? () => void onCreateVaultDrawing() : undefined}
        onCreateVaultFolder={onCreateVaultFolder}
        onRenameActiveVaultFile={onRenameActiveVaultFile}
        onRequestMoveVaultFile={onRequestMoveVaultFile}
        onSwitchVaultRoot={onSwitchVaultRoot}
        onOpenChangeVaultDir={onOpenChangeVaultDir}
      />
      )}

      {showingBoardHub && (
        <DrawBoardHub
          vaultTree={vaultTree ?? null}
          activeVaultFile={activeVaultFile ?? null}
          isDark={isDark}
          onReturnToCanvas={() => setViewMode('canvas')}
          onOpenDrawing={handleOpenDrawingFromBoard}
          onCreateDrawingInProject={handleCreateDrawingInProject}
          onDisplayProject={(projectTitle, files, startIndex, folderPath, totalCount) =>
            void handleDisplayProject(projectTitle, files, startIndex ?? 0, folderPath, totalCount)
          }
          onCreateProject={(projectName) => onCreateVaultFolder?.(projectName)}
          onRenameEntry={(fromPath, newName) => onRenameVaultFile?.(fromPath, newName)}
          onDuplicateDrawing={onDuplicateVaultFile}
          onMoveDrawing={onMoveVaultFileToFolder}
          onMoveFolder={onMoveVaultFolder}
          onDeleteEntry={(relPath) => onDeleteVaultFile?.(relPath)}
          onBulkDelete={onBulkDeleteVaultEntries}
          onBulkMove={onBulkMoveVaultEntries}
        />
      )}

      <div
        ref={containerRef}
        className={showingBoardHub ? 'hidden' : 'relative flex-1 min-h-0 overflow-hidden'}
      >
        <canvas
          ref={canvasRef}
          onPointerDown={(e) => {
            if (
              presentMode &&
              presentAnnotateActive &&
              (e.pointerType !== 'mouse' || e.button === 0)
            ) {
              e.preventDefault();
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // Ignore uncapturable pointer
              }
              const rect = e.currentTarget.getBoundingClientRect();
              const pt = screenToScene(e.clientX - rect.left, e.clientY - rect.top);
              activePresentStrokeRef.current = {
                slideIndex: presentSlideIndex,
                color: presentInkColor,
                points: [pt],
              };
              paintCanvasRef.current();
              return;
            }
            if (
              presentMode &&
              !presentAnnotateActive &&
              activeTool !== 'laser' &&
              e.pointerType === 'touch' &&
              activeDisplaySlideCount > 1
            ) {
              presentTouchSwipeRef.current = {
                pointerId: e.pointerId,
                startX: e.clientX,
                startY: e.clientY,
                time: Date.now(),
              };
            }
            interaction.handlePointerDown(e);
          }}
          onPointerMove={(e) => {
            if (presentMode && presentAnnotateActive && activePresentStrokeRef.current) {
              const rect = e.currentTarget.getBoundingClientRect();
              const pt = screenToScene(e.clientX - rect.left, e.clientY - rect.top);
              const pts = activePresentStrokeRef.current.points;
              const last = pts[pts.length - 1];
              if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) >= 2 / Math.max(0.25, camera.zoom)) {
                pts.push(pt);
                paintCanvasRef.current();
              }
              return;
            }
            interaction.handlePointerMove(e);
          }}
          onPointerUp={(e) => {
            if (activePresentStrokeRef.current) {
              const finished = activePresentStrokeRef.current;
              activePresentStrokeRef.current = null;
              if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                e.currentTarget.releasePointerCapture(e.pointerId);
              }
              if (finished.points.length >= 2) {
                setPresentAnnotations((prev) => ({
                  ...prev,
                  [finished.slideIndex]: [
                    ...(prev[finished.slideIndex] ?? []),
                    { points: finished.points, color: finished.color },
                  ],
                }));
              }
              return;
            }
            const swipe = presentTouchSwipeRef.current;
            if (swipe && swipe.pointerId === e.pointerId) {
              presentTouchSwipeRef.current = null;
              const dx = e.clientX - swipe.startX;
              const dy = e.clientY - swipe.startY;
              const dt = Date.now() - swipe.time;
              if (
                presentMode &&
                !presentOverview &&
                dt < 600 &&
                Math.abs(dx) >= 56 &&
                Math.abs(dx) > Math.abs(dy) * 1.4
              ) {
                interaction.handlePointerCancel(e);
                setPresentSlideIndex((i) =>
                  dx < 0
                    ? i + 1 < activeDisplaySlideCount
                      ? i + 1
                      : presentLoop
                        ? 0
                        : i
                    : i > 0
                      ? i - 1
                      : presentLoop
                        ? Math.max(0, activeDisplaySlideCount - 1)
                        : 0
                );
                return;
              }
            }
            interaction.handlePointerUp(e);
          }}
          onPointerCancel={(e) => {
            presentTouchSwipeRef.current = null;
            if (activePresentStrokeRef.current) {
              activePresentStrokeRef.current = null;
              paintCanvasRef.current();
              return;
            }
            interaction.handlePointerCancel(e);
          }}
          onDoubleClick={interaction.handleDoubleClick}
          onContextMenu={handleCanvasContextMenu}
          onWheel={handleWheel}
          style={{
            cursor:
              presentMode && presentAnnotateActive ? 'crosshair' : interaction.cursorStyle,
            touchAction: 'none',
            transform:
              presentMode && slideTransitionAnim.active
                ? `translateX(${slideTransitionAnim.dir * 22}px)`
                : 'translateX(0px)',
            opacity: presentMode && slideTransitionAnim.active ? 0.65 : 1,
            transition:
              presentMode && !slideTransitionAnim.active
                ? 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease-out'
                : 'none',
          }}
          className="absolute inset-0 block w-full h-full touch-none"
        />

        {eyedropperState && (
          <div
            onPointerMove={(e) => {
              const hex = sampleCanvasPixelHex(e.clientX, e.clientY);
              setEyedropperState((prev) =>
                prev ? { ...prev, hoverHex: hex, clientX: e.clientX, clientY: e.clientY } : null
              );
            }}
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (e.button === 2) {
                eyedropperTouchActiveRef.current = null;
                setEyedropperState(null);
                return;
              }
              const hex = sampleCanvasPixelHex(e.clientX, e.clientY) ?? eyedropperState.hoverHex;
              if (e.pointerType === 'touch') {
                // Touch slide-to-preview: hold & drag finger to inspect color, lift to pick
                try {
                  e.currentTarget.setPointerCapture(e.pointerId);
                } catch {
                  // Ignore uncapturable pointer
                }
                eyedropperTouchActiveRef.current = e.pointerId;
                setEyedropperState((prev) =>
                  prev ? { ...prev, hoverHex: hex, clientX: e.clientX, clientY: e.clientY } : null
                );
                return;
              }
              const cb = eyedropperState.callback;
              setEyedropperState(null);
              if (hex) cb(hex);
            }}
            onPointerUp={(e) => {
              if (eyedropperTouchActiveRef.current !== e.pointerId) return;
              eyedropperTouchActiveRef.current = null;
              if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                e.currentTarget.releasePointerCapture(e.pointerId);
              }
              const hex = sampleCanvasPixelHex(e.clientX, e.clientY) ?? eyedropperState.hoverHex;
              const cb = eyedropperState.callback;
              setEyedropperState(null);
              if (hex) cb(hex);
            }}
            onPointerCancel={() => {
              eyedropperTouchActiveRef.current = null;
              setEyedropperState(null);
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              eyedropperTouchActiveRef.current = null;
              setEyedropperState(null);
            }}
            style={{ cursor: 'crosshair', touchAction: 'none' }}
            className="absolute inset-0 z-50 bg-transparent touch-none"
          >
            {eyedropperState.hoverHex && eyedropperState.clientX >= 0 && (
              <div
                style={{
                  position: 'fixed',
                  left: Math.min(window.innerWidth - 68, Math.max(12, eyedropperState.clientX - 20)),
                  top: Math.max(12, eyedropperState.clientY - 62),
                }}
                className="pointer-events-none flex items-center gap-1.5 px-2 py-1 rounded-full bg-white/95 dark:bg-[#141822]/95 border border-black/15 dark:border-white/20 shadow-lg backdrop-blur-md"
              >
                <span
                  className="w-5 h-5 rounded-full border-2 border-white shadow-sm"
                  style={{ backgroundColor: eyedropperState.hoverHex }}
                />
              </div>
            )}
          </div>
        )}

        {!presentMode && elements.length === 0 && !editingText && (
          <DrawEmptyState
            boardName={activeDisplayName}
            zenMode={effectiveZen}
            onOpenCommandPalette={handleOpenCommandPalette}
            onOpenImportModal={handleOpenImportModal}
            onImportExcalidraw={() => excalidrawInputRef.current?.click()}
            onToggleZenMode={handleToggleZenMode}
            onOpenBoardHub={() => setViewMode('board')}
          />
        )}

        {presentMode &&
          projectDisplaySession &&
          (() => {
            const activeSlide = projectDisplaySession.slides[presentSlideIndex];
            if (!activeSlide) return null;
            const slideEls =
              activeVaultFile && activeVaultFile.relativePath === activeSlide.file.relativePath
                ? elements
                : projectSlideCacheRef.current.get(activeSlide.id);
            if (slideEls === undefined) {
              return (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
                  <p className="text-xs font-medium text-[#94A3B8] dark:text-[#64748B]">
                    Loading {activeSlide.title}…
                  </p>
                </div>
              );
            }
            if (slideEls.length === 0) {
              return (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
                  <p className="text-xs font-medium text-[#94A3B8] dark:text-[#64748B]">
                    {activeSlide.title} · Blank drawing
                  </p>
                </div>
              );
            }
            return null;
          })()}

        {editingElement && !commandPaletteOpen && !importModalOpen && !shortcutsOpen && !confirmClearOpen && (
          <DrawTextOverlay
            element={editingElement}
            sceneToScreen={sceneToScreen}
            zoom={camera.zoom}
            isDark={isDark}
            draftText={draftText}
            textAreaRef={textAreaRef}
            tableCell={editingText?.tableCell}
            onChange={handleDraftTextChange}
            onCommit={commitEditingText}
            onNavigateTableCell={handleNavigateTableCell}
          />
        )}

        {!presentMode && (
          <div className="pointer-events-none absolute top-3 inset-x-3 z-20 flex justify-center">
            <DrawToolbar
              activeTool={activeTool}
              toolLocked={toolLocked}
              penOnlyDraw={penOnlyDraw}
              zenMode={effectiveZen}
              isDark={isDark}
              strokeColor={selectedElements[0]?.strokeColor ?? styleConfig.strokeColor}
              backgroundColor={selectedElements[0]?.backgroundColor ?? styleConfig.backgroundColor}
              fillStyle={selectedElements[0]?.fillStyle ?? styleConfig.fillStyle}
              onChangeStyle={handleStyleChange}
              onSelectTool={handleSelectTool}
              onToggleLock={() => setToolLocked((v) => !v)}
              onTogglePenOnly={() => {
                const next = !penOnlyDraw;
                setPenOnlyDraw(next);
                onNotifyRef.current?.(
                  next ? 'Stylus Palm Rejection ON' : 'Touch & Stylus Drawing ON',
                  next
                    ? 'Touch gestures now pan; stylus pen draws'
                    : 'Finger touch and stylus both draw',
                  'info'
                );
              }}
              onInsertImage={() => imageInputRef.current?.click()}
            />
          </div>
        )}

        {presentMode && activeDisplaySlideCount > 0 && (
          <DrawPresentationHud
            projectTitle={projectDisplaySession?.projectTitle}
            slides={
              projectDisplaySession
                ? projectDisplaySession.slides.map((s) => ({
                    id: s.id,
                    title: s.title,
                    preview: s.file.preview,
                    elementCount: s.file.elementCount,
                  }))
                : presentationSlides.map((s) => ({ id: s.id, title: s.title }))
            }
            slideIndex={presentSlideIndex}
            containerWidth={viewportSize.width}
            overviewMode={projectDisplaySession ? false : presentOverview}
            autoPlay={presentAutoPlay}
            autoPlayIntervalSec={presentAutoPlayIntervalSec}
            loop={presentLoop}
            showGrid={presentShowGrid}
            isFullscreen={isFullscreen}
            laserActive={activeTool === 'laser'}
            annotateActive={presentAnnotateActive}
            inkColor={presentInkColor}
            hasAnnotations={(presentAnnotations[presentSlideIndex]?.length ?? 0) > 0}
            exportingPdf={exportingPdfDeck}
            filmstripOpen={presentFilmstripOpen}
            onToggleFilmstrip={() => setPresentFilmstripOpen((v) => !v)}
            onPrev={() => {
              setPresentOverview(false);
              setPresentSlideIndex((i) =>
                i > 0 ? i - 1 : presentLoop ? Math.max(0, activeDisplaySlideCount - 1) : 0
              );
            }}
            onNext={() => {
              setPresentOverview(false);
              setPresentSlideIndex((i) =>
                i + 1 < activeDisplaySlideCount ? i + 1 : presentLoop ? 0 : i
              );
            }}
            onSelectSlide={(idx) => {
              setPresentOverview(false);
              setPresentSlideIndex(idx);
            }}
            onToggleOverview={
              projectDisplaySession ? undefined : () => setPresentOverview((v) => !v)
            }
            onToggleAutoPlay={() => setPresentAutoPlay((v) => !v)}
            onChangeAutoPlayInterval={(sec) => setPresentAutoPlayIntervalSec(sec)}
            onToggleLoop={() => setPresentLoop((v) => !v)}
            onToggleGrid={() => setPresentShowGrid((v) => !v)}
            onToggleFullscreen={handleToggleFullscreen}
            onToggleLaser={() => {
              setPresentAnnotateActive(false);
              setActiveTool((t) => (t === 'laser' ? 'hand' : 'laser'));
            }}
            onToggleAnnotate={() => {
              setPresentAnnotateActive((v) => {
                const next = !v;
                if (next) setActiveTool('hand');
                return next;
              });
            }}
            onChangeInkColor={setPresentInkColor}
            onClearAnnotations={handleClearPresentAnnotations}
            onExportPdfDeck={() => void handleExportPresentationPdf()}
            onEditCurrentSlide={projectDisplaySession ? handleEditCurrentProjectSlide : undefined}
            onExit={handleExitPresent}
          />
        )}

        {showProperties && !presentMode && (
          <div className="pointer-events-none absolute top-[62px] right-3 bottom-14 z-20 flex items-start">
            <DrawPropertiesPanel
              activeTool={activeTool}
              styleConfig={styleConfig}
              selectedElements={selectedElements}
              editingGroupId={editingGroupId}
              groupNames={groupNames}
              canResetLayout={canResetLayout}
              isDark={isDark}
              renameRequestTick={renameRequestTick}
              onClose={handleToggleInspector}
              onChangeStyle={handleStyleChange}
              onRenameElement={handleRenameElement}
              onRenameGroup={setGroupName}
              onUpdateGeometry={handleUpdateGeometry}
              onUpdateTableStructure={handleUpdateTableStructure}
              onRotateSelection={handleRotateSelection}
              onSwapShapeType={handleSwapShapeType}
              onReverseConnectors={handleReverseConnectors}
              onAlign={handleAlign}
              onAutoLayout={handleAutoLayout}
              onResetLayout={handleResetLayout}
              onGroup={handleGroup}
              onUngroup={handleUngroup}
              onEnterGroup={handleEnterGroup}
              onExitGroup={handleExitGroup}
              onToggleLock={handleToggleLockElements}
              onDuplicate={() => duplicateSelection()}
              onDelete={deleteSelection}
              onReorder={reorderSelection}
              onOpenPaperPdf={onOpenPaperPdf}
            />
          </div>
        )}

        {layersOpen && !presentMode && (
          <div className="pointer-events-none absolute top-[62px] right-3 bottom-14 z-20 flex items-start">
            <DrawLayersPanel
              open={layersOpen}
              isDark={isDark}
              elements={elements}
              selectedIds={selectedIds}
              editingGroupId={editingGroupId}
              groupNames={groupNames}
              onClose={closeLayers}
              onSelectIds={handleLayersSelect}
              onFocusElement={handleFocusElement}
              onRenameElement={handleRenameElement}
              onRenameGroup={setGroupName}
              onChangeElementStyle={handleChangeElementStyle}
              onToggleLockIds={handleToggleLockIds}
              onToggleHideIds={handleToggleHideIds}
              onReorder={reorderSelection}
              onGroup={handleGroup}
              onUngroup={handleUngroup}
              onDelete={deleteSelection}
            />
          </div>
        )}

        {libraryOpen && !presentMode && (
          <div className="pointer-events-none absolute top-[62px] right-3 bottom-14 z-20 flex items-start">
            <DrawLibraryPanel
              open={libraryOpen}
              selectedCount={selectedElements.length}
              components={savedComponents}
              onClose={closeLibrary}
              onInsertArchIcon={handleInsertArchIcon}
              onInsertComponent={handleInsertComponent}
              onSaveSelectionAsComponent={handleSaveSelectionAsComponent}
              onDeleteComponent={handleDeleteComponent}
            />
          </div>
        )}

        {themesOpen && !presentMode && (
          <div className="pointer-events-none absolute top-[62px] right-3 bottom-14 z-20 flex items-start">
            <DrawThemesPanel
              open={themesOpen}
              selectedCount={selectedElements.length}
              elementCount={elements.length}
              activeThemeId={activeThemeId}
              canRevertTheme={canRevertTheme}
              presets={stylePresets}
              onClose={closeThemes}
              onApplyTheme={handleApplyDiagramTheme}
              onRevertTheme={handleRevertTheme}
              onResetToDefault={handleResetToDefaultStyle}
              onSavePreset={handleSaveStylePreset}
              onApplyPreset={handleApplyStylePreset}
              onDeletePreset={handleDeleteStylePreset}
            />
          </div>
        )}

        {historyOpen && !presentMode && (
          <div className="pointer-events-none absolute top-[62px] right-3 bottom-14 z-20 flex items-start">
            <DrawHistoryPanel
              open={historyOpen}
              snapshots={snapshots}
              loading={snapshotsLoading}
              saving={savingSnapshot}
              restoringId={restoringSnapshotId}
              elementCount={elements.length}
              onClose={closeHistory}
              onSaveCheckpoint={(label) => void handleSaveSnapshot(label)}
              onRestoreSnapshot={(snap) => void handleRestoreSnapshot(snap)}
              onDeleteSnapshot={(id) => void handleDeleteSnapshot(id)}
            />
          </div>
        )}

        <DrawSearchOverlay
          open={searchOpen}
          elements={elements}
          onClose={closeSearch}
          onFocusElement={handleFocusElement}
          onReplaceMatch={handleReplaceSearchMatch}
          onReplaceAll={handleReplaceAllSearchMatches}
        />

        {/* Floating 1-click Open PDF chip when a linked paper Knowledge Card is selected */}
        {onOpenPaperPdf &&
          !presentMode &&
          selectedElements.length === 1 &&
          selectedElements[0].type === 'card' &&
          (() => {
            const card = selectedElements[0];
            const ref =
              card.cardRefId?.trim() ||
              card.cardSource?.trim().replace(/^arxiv:/i, '') ||
              '';
            const validRef =
              Boolean(ref) &&
              !ref.startsWith('local-') &&
              !ref.startsWith('localdoc-') &&
              ref !== 'Local Corpus' &&
              ref !== 'Local Note';
            if (!validRef) return null;
            return (
              <div className="pointer-events-none absolute bottom-14 inset-x-0 z-20 flex justify-center">
                <button
                  type="button"
                  onClick={() => onOpenPaperPdf(ref, card.cardPageNumber)}
                  className="pointer-events-auto h-8 px-3.5 rounded-xl bg-white/95 dark:bg-[#171b25]/95 border border-[#2563EB]/35 shadow-lg backdrop-blur-md text-xs font-medium text-[#1D4ED8] dark:text-[#93C5FD] hover:bg-[#2563EB]/10 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>
                    {card.cardPageNumber && card.cardPageNumber > 0
                      ? `Open Linked PDF · p.${card.cardPageNumber}`
                      : 'Open Linked PDF'}
                  </span>
                </button>
              </div>
            );
          })()}

        {/* Floating 1-click Reset bar when a layout change is active and Properties panel isn't visible */}
        {canResetLayout && !showProperties && !presentMode && (
          <div className="pointer-events-none absolute bottom-14 inset-x-0 z-20 flex justify-center">
            <button
              type="button"
              onClick={handleResetLayout}
              className="pointer-events-auto h-8 px-3 rounded-xl bg-white/95 dark:bg-[#171b25]/95 border border-amber-500/35 shadow-lg backdrop-blur-md text-xs font-medium text-amber-700 dark:text-amber-300 hover:bg-amber-500/10 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset align &amp; tidy</span>
            </button>
          </div>
        )}

        {!presentMode && minimapOpen && !layersOpen && !libraryOpen && !themesOpen && !historyOpen && !showProperties && elements.length > 0 && viewportSize.width >= 560 && (
          <div className="pointer-events-none absolute bottom-14 right-3 z-20">
            <DrawMinimap
              elements={elements}
              camera={camera}
              viewportWidth={viewportSize.width}
              viewportHeight={viewportSize.height}
              isDark={isDark}
              onNavigateToScene={(sx, sy) =>
                centerOnPoint(sx, sy, viewportSize.width, viewportSize.height)
              }
            />
          </div>
        )}

        {!presentMode && (
          <DrawBottomBar
            zoom={camera.zoom}
            canUndo={canUndo}
            canRedo={canRedo}
            elementCount={elements.length}
            containerWidth={viewportSize.width}
            gridEnabled={gridEnabled}
            gridStyle={gridStyle}
            minimapOpen={minimapOpen}
            layersOpen={layersOpen}
            zenMode={effectiveZen}
            projectNav={
              activeProjectInfo
                ? {
                    projectName: activeProjectInfo.name,
                    currentIndex: activeProjectInfo.currentIndex,
                    totalCount: activeProjectInfo.files.length,
                    onPrev: () => {
                      const prevFile = activeProjectInfo.files[activeProjectInfo.currentIndex - 1];
                      if (prevFile) onOpenVaultFile?.({ relativePath: prevFile.relativePath });
                    },
                    onNext: () => {
                      const nextFile = activeProjectInfo.files[activeProjectInfo.currentIndex + 1];
                      if (nextFile) onOpenVaultFile?.({ relativePath: nextFile.relativePath });
                    },
                    onAddDrawing: () =>
                      void handleCreateDrawingInProject(
                        activeProjectInfo.folder,
                        `Drawing ${activeProjectInfo.files.length + 1}`
                      ),
                    onOpenBoard: () => setViewMode('board'),
                  }
                : null
            }
            onCycleGridMode={handleCycleGridMode}
            onToggleLayers={handleToggleLayers}
            onToggleMinimap={handleToggleMinimap}
            onToggleZenMode={handleToggleZenMode}
            onUndo={() => handleUndo()}
            onRedo={() => handleRedo()}
            onZoomIn={() => stepZoomCenter(10, viewportSize.width, viewportSize.height)}
            onZoomOut={() => stepZoomCenter(-10, viewportSize.width, viewportSize.height)}
            onResetZoom={() => resetZoom(viewportSize.width, viewportSize.height)}
            onZoomToFit={() => zoomToFit(elements, viewportSize.width, viewportSize.height)}
            onToggleShortcuts={() => setShortcutsOpen((v) => !v)}
          />
        )}
      </div>

      <DrawContextMenu
        menu={contextMenu}
        zenMode={effectiveZen}
        hasCopiedStyle={Boolean(copiedStyle)}
        onClose={closeContextMenu}
        onRename={handleTriggerRename}
        onEditText={handleEditSelectedText}
        onEditTableCell={handleEditTableCell}
        onUpdateTableStructure={handleUpdateTableStructure}
        onSwapShapeType={handleSwapShapeType}
        onReverseConnectors={handleReverseConnectors}
        onDuplicate={() => duplicateSelection()}
        onCopyStyle={handleCopyStyle}
        onPasteStyle={handlePasteStyle}
        onFlipSelection={handleFlipSelection}
        onRotateSelection={handleRotateSelection}
        onSelectSameType={handleSelectSameType}
        onGroup={handleGroup}
        onUngroup={handleUngroup}
        onEnterGroup={() => {
          if (singleOuterGroupIdForCtx) handleEnterGroup(singleOuterGroupIdForCtx);
        }}
        onExitGroup={handleExitGroup}
        onReorder={reorderSelection}
        onToggleLock={handleToggleLockElements}
        onHideSelection={() => handleToggleHideIds(selectedIds)}
        onResetLayout={handleResetLayout}
        onDelete={deleteSelection}
        onSelectAll={() =>
          setSelectedIds(elementsRef.current.filter((el) => !el.isHidden).map((el) => el.id))
        }
        onZoomToFit={() => zoomToFit(elementsRef.current, viewportSize.width, viewportSize.height)}
        onToggleLayers={handleToggleLayers}
        onToggleLibrary={handleToggleLibrary}
        onSaveAsComponent={() => handleSaveSelectionAsComponent()}
        onExportSelectionPng={() => void handleExportPng(true)}
        onCopySelectionPng={() => void handleCopyPng(true)}
        onExportSelectionSvg={() => handleExportSvg(true)}
        onCopySelectionMermaid={() => void handleCopyMermaid(true)}
        onStartPresent={handleStartPresent}
        onSendSelectionToChat={onSendToChat ? handleSendToChatMode : undefined}
        onToggleZenMode={handleToggleZenMode}
        onOpenCommandPalette={handleOpenCommandPalette}
        onOpenPaperPdf={onOpenPaperPdf}
      />

      <DrawCommandPalette
        open={commandPaletteOpen}
        elements={elements}
        selectedCount={selectedElements.length}
        hasCopiedStyle={Boolean(copiedStyle)}
        zenMode={effectiveZen}
        gridEnabled={gridEnabled}
        gridStyle={gridStyle}
        snapToGrid={snapToGrid}
        minimapOpen={minimapOpen}
        layersOpen={layersOpen}
        libraryOpen={libraryOpen}
        themesOpen={themesOpen}
        historyOpen={historyOpen}
        canResetLayout={canResetLayout}
        onClose={closeCommandPalette}
        onSelectTool={handleSelectTool}
        onFocusElement={handleFocusElement}
        onToggleZenMode={handleToggleZenMode}
        onStartPresent={handleStartPresent}
        onToggleLibrary={handleToggleLibrary}
        onToggleThemes={handleToggleThemes}
        onToggleHistory={handleToggleHistory}
        onInsertArchIcon={handleInsertArchIcon}
        onSaveSelectionAsComponent={() => handleSaveSelectionAsComponent()}
        onSendToChat={onSendToChat ? handleSendToChatMode : undefined}
        onToggleInspector={handleToggleInspector}
        onCycleGridMode={handleCycleGridMode}
        onToggleSnap={() => setSnapToGrid((v) => !v)}
        onToggleLayers={handleToggleLayers}
        onToggleMinimap={handleToggleMinimap}
        onZoomToFit={() => zoomToFit(elementsRef.current, viewportSize.width, viewportSize.height)}
        onZoomToSelection={handleZoomToSelection}
        onResetZoom={() => resetZoom(viewportSize.width, viewportSize.height)}
        onCopyStyle={handleCopyStyle}
        onPasteStyle={handlePasteStyle}
        onFlipSelection={handleFlipSelection}
        onSelectSameType={handleSelectSameType}
        onSelectSameColor={handleSelectSameColor}
        onInvertSelection={handleInvertSelection}
        onAutoLayout={handleAutoLayout}
        onResetLayout={handleResetLayout}
        onInsertTemplate={handleInsertTemplate}
        onOpenImportModal={handleOpenImportModal}
        onImportExcalidraw={() => excalidrawInputRef.current?.click()}
        onExportPng={() => void handleExportPng(false)}
        onCopyPng={() => void handleCopyPng(false)}
        onExportSvg={() => handleExportSvg(false)}
        onCopyMermaid={() => void handleCopyMermaid(false)}
        onCopySelectionMermaid={() => void handleCopyMermaid(true)}
        exportWithBackground={exportWithBackground}
        onToggleExportBackground={() => setExportWithBackground((v) => !v)}
        onRequestClear={() => setConfirmClearOpen(true)}
      />

      <input
        ref={fileInputRef}
        type="file"
        accept=".json,.excalidraw"
        onChange={(e) => void handleOpenFileChange(e, true)}
        className="hidden"
      />
      <input
        ref={excalidrawInputRef}
        type="file"
        accept=".excalidraw,.json"
        onChange={(e) => void handleOpenFileChange(e, true)}
        className="hidden"
      />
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
        title={`Clear "${activeDisplayName}"?`}
        description="This removes all elements from this board. You can still undo right after clearing."
        confirmLabel="Clear board"
        variant="danger"
        onConfirm={() => {
          clearLayoutResetBaseline();
          commitSnapshot(elementsRef.current, []);
          setSelectedIds([]);
          setEditingGroupId(null);
          setConfirmClearOpen(false);
        }}
        onCancel={closeConfirmClear}
      />

      <DrawLuminaImportModal
        open={importModalOpen}
        initialTab={importModalTab}
        onClose={closeImportModal}
        onInsertElements={handleInsertImportedElements}
      />

      <DrawShortcutsPopover open={shortcutsOpen} onClose={closeShortcuts} />
    </div>
  );
}
