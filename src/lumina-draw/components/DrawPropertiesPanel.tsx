import { memo, useEffect, useRef, useState } from 'react';
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignStartHorizontal,
  AlignStartVertical,
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowUpToLine,
  Check,
  ChevronDown,
  ChevronUp,
  Circle,
  Cloud,
  Copy,
  Database,
  Diamond,
  FileText,
  FolderInput,
  FolderOutput,
  Group,
  Lock,
  LockOpen,
  MessageSquare,
  Pencil,
  RectangleHorizontal,
  RotateCcw,
  RotateCw,
  Square,
  Trash2,
  Triangle,
  Ungroup,
  Workflow,
  X,
} from 'lucide-react';
import { LuminaSelect, type LuminaSelectOption } from '../../components/LuminaSelect';
import { RESEARCH_CARD_META } from '../constants/defaults';
import type { TableStructureAction } from '../engine/dragTransforms';
import {
  getElementDisplayName,
  getOutermostGroupId,
  type SwappableShapeType,
} from '../geometry/align';
import { DrawColorPicker } from './DrawColorPicker';
import type {
  AlignMode,
  ArrowheadType,
  DrawElement,
  FillStyle,
  FontFamilyType,
  ResearchCardKind,
  RoughnessLevel,
  RoundnessType,
  StrokeStyle,
  StyleConfig,
  TextAlignType,
  ToolId,
} from '../types/draw';

interface DrawPropertiesPanelProps {
  activeTool: ToolId;
  styleConfig: StyleConfig;
  selectedElements: DrawElement[];
  editingGroupId: string | null;
  groupNames: Record<string, string>;
  canResetLayout: boolean;
  isDark?: boolean;
  renameRequestTick?: number;
  onClose?: () => void;
  onChangeStyle: (patch: Partial<StyleConfig> & { curved?: boolean; cardSource?: string }) => void;
  onRenameElement: (elementId: string, name: string) => void;
  onRenameGroup: (groupId: string, name: string) => void;
  onUpdateGeometry?: (
    elementId: string,
    patch: Partial<{ x: number; y: number; width: number; height: number; angleDeg: number }>
  ) => void;
  onRotateSelection?: (deltaDeg: number) => void;
  onSwapShapeType?: (targetType: SwappableShapeType) => void;
  onReverseConnectors?: () => void;
  onUpdateTableStructure?: (
    elementId: string,
    action: TableStructureAction,
    index?: number
  ) => void;
  onAlign: (mode: AlignMode) => void;
  onAutoLayout?: (direction: 'LR' | 'TB') => void;
  onResetLayout?: () => void;
  onGroup: () => void;
  onUngroup: () => void;
  onEnterGroup?: (groupId: string) => void;
  onExitGroup?: () => void;
  onToggleLock: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onReorder: (direction: 'front' | 'forward' | 'backward' | 'back') => void;
  onOpenPaperPdf?: (arxivId: string, pageNumber?: number) => void;
}

function MiniSeg({
  active,
  onClick,
  children,
  title,
  className = '',
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
  title?: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={`h-[22px] px-1.5 rounded-[5px] text-[10px] font-medium whitespace-nowrap transition-colors inline-flex items-center justify-center cursor-pointer ${
        active
          ? 'bg-[#2563EB] text-white dark:bg-[#3B82F6] shadow-2xs'
          : 'text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.06] dark:hover:bg-white/[0.08]'
      } ${className}`}
    >
      {children}
    </button>
  );
}

function ArrowheadGlyph({ type, side }: { type: ArrowheadType; side: 'start' | 'end' }) {
  return (
    <svg
      width="32"
      height="12"
      viewBox="0 0 32 12"
      fill="none"
      aria-hidden="true"
      className="block shrink-0"
    >
      {side === 'start' ? (
        <>
          <line
            x1={type === 'none' ? 2 : type === 'dot' ? 7 : 4}
            y1="6"
            x2="30"
            y2="6"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          {type === 'arrow' && (
            <path
              d="M9.5 2.2L3.2 6L9.5 9.8"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
          {type === 'triangle' && <path d="M2.5 6L10 2V10L2.5 6Z" fill="currentColor" />}
          {type === 'dot' && <circle cx="5.5" cy="6" r="2.75" fill="currentColor" />}
        </>
      ) : (
        <>
          <line
            x1="2"
            y1="6"
            x2={type === 'none' ? 30 : type === 'dot' ? 25 : 28}
            y2="6"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          {type === 'arrow' && (
            <path
              d="M22.5 2.2L28.8 6L22.5 9.8"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
          {type === 'triangle' && <path d="M29.5 6L22 2V10L29.5 6Z" fill="currentColor" />}
          {type === 'dot' && <circle cx="26.5" cy="6" r="2.75" fill="currentColor" />}
        </>
      )}
    </svg>
  );
}

const ARROWHEAD_META: { value: ArrowheadType; label: string }[] = [
  { value: 'none', label: 'Plain line' },
  { value: 'arrow', label: 'Open arrow' },
  { value: 'triangle', label: 'Solid arrow' },
  { value: 'dot', label: 'Dot' },
];

const START_ARROWHEAD_OPTIONS: LuminaSelectOption<ArrowheadType>[] = ARROWHEAD_META.map((opt) => ({
  value: opt.value,
  label: `Start: ${opt.label}`,
  icon: <ArrowheadGlyph type={opt.value} side="start" />,
}));

const END_ARROWHEAD_OPTIONS: LuminaSelectOption<ArrowheadType>[] = ARROWHEAD_META.map((opt) => ({
  value: opt.value,
  label: `End: ${opt.label}`,
  icon: <ArrowheadGlyph type={opt.value} side="end" />,
}));

const CARD_KINDS: ResearchCardKind[] = ['paper', 'claim', 'query', 'metric', 'code'];

const PRIMARY_SHAPE_SWAP_OPTIONS: Array<{
  type: SwappableShapeType;
  label: string;
  icon: React.ReactNode;
}> = [
  { type: 'rectangle', label: 'Rectangle', icon: <Square className="w-3 h-3" /> },
  { type: 'diamond', label: 'Diamond', icon: <Diamond className="w-3 h-3" /> },
  { type: 'ellipse', label: 'Ellipse', icon: <Circle className="w-3 h-3" /> },
  { type: 'triangle', label: 'Triangle', icon: <Triangle className="w-3 h-3" /> },
  { type: 'pill', label: 'Terminator', icon: <RectangleHorizontal className="w-3 h-3" /> },
];

const EXTRA_SHAPE_SWAP_OPTIONS: Array<{
  type: SwappableShapeType;
  label: string;
  icon: React.ReactNode;
}> = [
  { type: 'cylinder', label: 'Database', icon: <Database className="w-3 h-3" /> },
  {
    type: 'parallelogram',
    label: 'Data I/O',
    icon: <Square className="w-3 h-3 -skew-x-12" />,
  },
  { type: 'cloud', label: 'Cloud', icon: <Cloud className="w-3 h-3" /> },
  { type: 'callout', label: 'Callout', icon: <MessageSquare className="w-3 h-3" /> },
];

export const DrawPropertiesPanel = memo(function DrawPropertiesPanel({
  activeTool,
  styleConfig,
  selectedElements,
  editingGroupId,
  groupNames,
  canResetLayout,
  isDark = false,
  renameRequestTick = 0,
  onClose,
  onChangeStyle,
  onRenameElement,
  onRenameGroup,
  onUpdateGeometry,
  onRotateSelection,
  onSwapShapeType,
  onReverseConnectors,
  onUpdateTableStructure,
  onAlign,
  onAutoLayout,
  onResetLayout,
  onGroup,
  onUngroup,
  onEnterGroup,
  onExitGroup,
  onToggleLock,
  onDuplicate,
  onDelete,
  onReorder,
  onOpenPaperPdf,
}: DrawPropertiesPanelProps) {
  const first = selectedElements[0];
  const single = selectedElements.length === 1 ? selectedElements[0] : null;

  const sharedOuterGroupId = (() => {
    if (selectedElements.length < 2) return null;
    const gids = new Set(selectedElements.map((el) => getOutermostGroupId(el)));
    if (gids.size === 1) {
      const only = Array.from(gids)[0];
      return only ?? null;
    }
    return null;
  })();

  const [isRenamingHeader, setIsRenamingHeader] = useState(false);
  const [headerNameDraft, setHeaderNameDraft] = useState('');
  const [geomExpanded, setGeomExpanded] = useState(false);
  const [moreShapesOpen, setMoreShapesOpen] = useState(false);
  const renameInputRef = useRef<HTMLInputElement>(null);
  const lastRenameTickRef = useRef(renameRequestTick);

  const renameTarget = single
    ? { kind: 'element' as const, id: single.id, current: single.name || getElementDisplayName(single) }
    : sharedOuterGroupId
      ? { kind: 'group' as const, id: sharedOuterGroupId, current: groupNames[sharedOuterGroupId] || 'Group' }
      : null;

  useEffect(() => {
    if (renameRequestTick !== lastRenameTickRef.current) {
      lastRenameTickRef.current = renameRequestTick;
      if (renameTarget) {
        setHeaderNameDraft(renameTarget.current);
        setIsRenamingHeader(true);
        window.setTimeout(() => {
          renameInputRef.current?.focus();
          renameInputRef.current?.select();
        }, 0);
      }
    }
  }, [renameRequestTick, renameTarget]);

  const renameTargetKey = renameTarget ? `${renameTarget.kind}:${renameTarget.id}` : '';
  useEffect(() => {
    setIsRenamingHeader(false);
  }, [renameTargetKey]);

  const commitHeaderRename = () => {
    if (renameTarget) {
      const val = headerNameDraft.trim();
      if (renameTarget.kind === 'element') onRenameElement(renameTarget.id, val);
      else onRenameGroup(renameTarget.id, val);
    }
    setIsRenamingHeader(false);
  };

  const selectedConnectors = selectedElements.filter(
    (e) => e.type === 'arrow' || e.type === 'line'
  );
  const unlockedConnectors = selectedConnectors.filter((e) => !e.isLocked);
  const connectorRef = selectedConnectors[0];

  const current: StyleConfig = first
    ? {
        strokeColor: first.strokeColor,
        backgroundColor: first.backgroundColor,
        fillStyle: first.fillStyle,
        strokeWidth: first.strokeWidth,
        strokeStyle: first.strokeStyle,
        roughness: first.roughness,
        roundness: first.roundness,
        opacity: first.opacity,
        fontFamily: first.fontFamily,
        fontSize: first.fontSize,
        textAlign: first.textAlign,
        startArrowhead: connectorRef
          ? (connectorRef.startArrowhead ?? 'none')
          : styleConfig.startArrowhead,
        endArrowhead: connectorRef
          ? (connectorRef.endArrowhead ?? (connectorRef.type === 'arrow' ? 'arrow' : 'none'))
          : styleConfig.endArrowhead,
        elbowed: connectorRef ? Boolean(connectorRef.elbowed) : styleConfig.elbowed,
        cardKind: first.cardKind ?? 'paper',
      }
    : styleConfig;

  const isConnectorCurved = (el: DrawElement) => Boolean(el.curvePoint && !el.elbowed);
  const allConnectorsDirect =
    selectedConnectors.length > 0
      ? selectedConnectors.every((el) => !el.elbowed && !isConnectorCurved(el))
      : !current.elbowed;
  const allConnectorsCurved =
    selectedConnectors.length > 0
      ? selectedConnectors.every((el) => isConnectorCurved(el))
      : false;
  const allConnectorsElbow =
    selectedConnectors.length > 0
      ? selectedConnectors.every((el) => Boolean(el.elbowed))
      : Boolean(current.elbowed);

  const anyLocked = selectedElements.some((el) => el.isLocked);
  const anyGrouped = selectedElements.some((el) => (el.groupIds?.length ?? 0) > 0);
  const hasSelection = selectedElements.length > 0;
  const isOnlyCards = hasSelection && selectedElements.every((e) => e.type === 'card');
  const isGeoShape = (t: string) =>
    t === 'rectangle' ||
    t === 'diamond' ||
    t === 'ellipse' ||
    t === 'triangle' ||
    t === 'cylinder' ||
    t === 'parallelogram' ||
    t === 'pill' ||
    t === 'cloud' ||
    t === 'callout';

  const isShapeTool = isGeoShape(activeTool);
  const isTableTool = activeTool === 'table';
  const isConnectorTool = activeTool === 'arrow' || activeTool === 'line';
  const isTextTool = activeTool === 'text';
  const isCardTool = activeTool === 'card';
  const isStickyTool = activeTool === 'sticky';
  const isFrameTool = activeTool === 'frame';

  const hasCards = hasSelection ? selectedElements.some((e) => e.type === 'card') : isCardTool;
  const hasFillBg = hasSelection
    ? selectedElements.some(
        (e) =>
          isGeoShape(e.type) ||
          e.type === 'sticky' ||
          e.type === 'frame' ||
          e.type === 'table'
      )
    : isShapeTool || isStickyTool || isFrameTool || isTableTool;
  const hasShapes = hasSelection
    ? selectedElements.some((e) => isGeoShape(e.type))
    : isShapeTool;
  const hasConnectors = hasSelection
    ? selectedElements.some((e) => e.type === 'arrow' || e.type === 'line')
    : isConnectorTool;
  const hasStrokeControls = hasSelection
    ? selectedElements.some((e) => e.type !== 'text' && e.type !== 'image' && e.type !== 'sticky')
    : !isTextTool && !isStickyTool;
  const hasTextOrShape = hasSelection
    ? selectedElements.some(
        (e) =>
          e.type === 'text' ||
          isGeoShape(e.type) ||
          e.type === 'table' ||
          e.type === 'sticky' ||
          e.type === 'card' ||
          e.type === 'frame' ||
          e.type === 'arrow' ||
          e.type === 'line'
      )
    : isShapeTool || isTableTool || isConnectorTool || isTextTool || isStickyTool || isCardTool || isFrameTool;

  const typeLabelMap: Record<string, string> = {
    card: 'Card',
    sticky: 'Note',
    frame: 'Frame',
    freedraw: 'Ink',
    text: 'Text',
    cylinder: 'Database',
    parallelogram: 'Data I/O',
    pill: 'Terminator',
    callout: 'Callout',
    table: 'Table',
  };

  const panelTitle = renameTarget
    ? renameTarget.current
    : hasSelection
      ? `${selectedElements.length} selected`
      : typeLabelMap[activeTool] ?? `${activeTool[0].toUpperCase()}${activeTool.slice(1)}`;

  const canShowGeometry =
    Boolean(single) &&
    !single!.isLocked &&
    single!.type !== 'arrow' &&
    single!.type !== 'line' &&
    single!.type !== 'freedraw' &&
    Boolean(onUpdateGeometry);

  const trackCls =
    'p-0.5 rounded-[7px] bg-black/[0.04] dark:bg-white/[0.05] grid gap-0.5';
  const iconBtnCls =
    'h-6 w-6 rounded-md hover:bg-black/[0.06] dark:hover:bg-white/[0.09] text-[#475569] dark:text-[#CBD5E1] inline-flex items-center justify-center cursor-pointer transition-colors';
  const geomInputCls =
    'w-full h-[22px] pl-4 pr-1 rounded-[5px] border border-black/[0.08] dark:border-white/[0.1] bg-black/[0.025] dark:bg-white/[0.04] text-[10px] font-mono tabular-nums text-[#181B20] dark:text-[#ECEFF4] outline-none focus:border-[#2563EB] dark:focus:border-[#60A5FA]';

  return (
    <aside
      aria-label="Shape properties"
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      className="pointer-events-auto lumina-popover w-[196px] sm:w-[206px] max-w-[calc(100vw-24px)] max-h-full overflow-y-auto island-scroll rounded-[14px] p-2.5 space-y-2 select-none"
    >
      {/* Compact Header with Inline Rename + Dimensions Chip */}
      <div className="flex items-center justify-between gap-1 pb-1.5 border-b border-black/[0.06] dark:border-white/[0.07]">
        {isRenamingHeader && renameTarget ? (
          <form
            className="flex-1 min-w-0 flex items-center gap-1"
            onSubmit={(e) => {
              e.preventDefault();
              commitHeaderRename();
            }}
          >
            <input
              ref={renameInputRef}
              autoFocus
              value={headerNameDraft}
              onChange={(e) => setHeaderNameDraft(e.target.value)}
              onBlur={commitHeaderRename}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  setIsRenamingHeader(false);
                }
              }}
              className="flex-1 min-w-0 h-5 px-1.5 rounded border border-[#2563EB] bg-white dark:bg-[#10131a] text-[11px] font-medium text-[#181B20] dark:text-[#ECEFF4] outline-none"
            />
            <button type="submit" aria-label="Save name" className="p-0.5 text-emerald-600 cursor-pointer">
              <Check className="w-3 h-3" />
            </button>
          </form>
        ) : (
          <div className="flex items-center gap-1 min-w-0 flex-1">
            <span
              onDoubleClick={() => {
                if (!renameTarget) return;
                setHeaderNameDraft(renameTarget.current);
                setIsRenamingHeader(true);
              }}
              title={renameTarget ? 'Double-click or press F2 to rename' : panelTitle}
              className={`text-[11px] font-semibold tracking-[-0.01em] truncate ${
                sharedOuterGroupId
                  ? 'text-violet-700 dark:text-violet-300'
                  : 'text-[#181B20] dark:text-[#ECEFF4]'
              } ${renameTarget ? 'cursor-text' : ''}`}
            >
              {panelTitle}
            </span>
            {renameTarget && (
              <button
                type="button"
                onClick={() => {
                  setHeaderNameDraft(renameTarget.current);
                  setIsRenamingHeader(true);
                  window.setTimeout(() => {
                    renameInputRef.current?.focus();
                    renameInputRef.current?.select();
                  }, 0);
                }}
                title="Rename (F2)"
                aria-label="Rename selection"
                className="p-0.5 rounded text-[#94A3B8] hover:text-[#181B20] dark:hover:text-[#ECEFF4] cursor-pointer shrink-0"
              >
                <Pencil className="w-2.5 h-2.5" />
              </button>
            )}
          </div>
        )}

        {canShowGeometry && single && (
          <button
            type="button"
            onClick={() => setGeomExpanded((v) => !v)}
            title="Toggle X / Y / W / H inputs"
            className={`px-1 py-0.5 rounded text-[9.5px] font-mono tabular-nums transition-colors cursor-pointer shrink-0 ${
              geomExpanded
                ? 'bg-[#2563EB]/12 text-[#2563EB] dark:text-[#60A5FA]'
                : 'text-[#64748B] dark:text-[#8E95A5] hover:bg-black/[0.05] dark:hover:bg-white/[0.07]'
            }`}
          >
            {Math.round(single.width)}×{Math.round(single.height)}
          </button>
        )}

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close style inspector"
            className="p-0.5 rounded text-[#64748B] hover:text-[#181B20] dark:hover:text-[#ECEFF4] cursor-pointer shrink-0"
          >
            <X className="w-3 h-3" />
          </button>
        )}
      </div>

      {/* Collapsible Precision Geometry */}
      {geomExpanded && canShowGeometry && single && onUpdateGeometry && (
        <div className="grid grid-cols-2 gap-1">
          <label className="relative block">
            <span className="pointer-events-none absolute left-1.5 top-1/2 -translate-y-1/2 text-[9px] font-mono text-[#8E95A5]">
              X
            </span>
            <input
              type="number"
              value={Math.round(single.x)}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v)) onUpdateGeometry(single.id, { x: v });
              }}
              className={geomInputCls}
            />
          </label>
          <label className="relative block">
            <span className="pointer-events-none absolute left-1.5 top-1/2 -translate-y-1/2 text-[9px] font-mono text-[#8E95A5]">
              Y
            </span>
            <input
              type="number"
              value={Math.round(single.y)}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v)) onUpdateGeometry(single.id, { y: v });
              }}
              className={geomInputCls}
            />
          </label>
          <label className="relative block">
            <span className="pointer-events-none absolute left-1.5 top-1/2 -translate-y-1/2 text-[9px] font-mono text-[#8E95A5]">
              W
            </span>
            <input
              type="number"
              min={8}
              value={Math.round(single.width)}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v) && v >= 8) onUpdateGeometry(single.id, { width: v });
              }}
              className={geomInputCls}
            />
          </label>
          <label className="relative block">
            <span className="pointer-events-none absolute left-1.5 top-1/2 -translate-y-1/2 text-[9px] font-mono text-[#8E95A5]">
              H
            </span>
            <input
              type="number"
              min={8}
              value={Math.round(single.height)}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v) && v >= 8) onUpdateGeometry(single.id, { height: v });
              }}
              className={geomInputCls}
            />
          </label>
          <label className="relative block col-span-2">
            <span className="pointer-events-none absolute left-1.5 top-1/2 -translate-y-1/2 text-[9px] font-mono text-[#8E95A5]">
              ∠°
            </span>
            <input
              type="number"
              value={Math.round(((((single.angle * 180) / Math.PI) % 360) + 360) % 360)}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v)) onUpdateGeometry(single.id, { angleDeg: v });
              }}
              className={`${geomInputCls} pl-5`}
            />
          </label>
        </div>
      )}

      {/* Card Type */}
      {hasCards && (
        <div className="space-y-1">
          <div className="flex items-center gap-0.5 flex-wrap">
            {CARD_KINDS.map((kind) => (
              <MiniSeg
                key={kind}
                active={current.cardKind === kind}
                onClick={() => onChangeStyle({ cardKind: kind })}
                title={RESEARCH_CARD_META[kind].label}
              >
                {RESEARCH_CARD_META[kind].label}
              </MiniSeg>
            ))}
          </div>
          {first?.type === 'card' && (
            <>
              <input
                type="text"
                value={first.cardSource ?? ''}
                onChange={(e) => onChangeStyle({ cardSource: e.target.value })}
                placeholder="Source (e.g. arXiv:2501…)"
                className="w-full h-6 px-2 rounded-md border border-black/[0.08] dark:border-white/[0.1] bg-black/[0.025] dark:bg-white/[0.04] text-[10px] font-mono text-[#181B20] dark:text-[#ECEFF4] outline-none focus:border-[#2563EB]"
              />
              {onOpenPaperPdf &&
                (() => {
                  const ref =
                    first.cardRefId?.trim() ||
                    first.cardSource?.trim().replace(/^arxiv:/i, '') ||
                    '';
                  const isReadableRef =
                    Boolean(ref) &&
                    !ref.startsWith('local-') &&
                    !ref.startsWith('localdoc-') &&
                    ref !== 'Local Corpus' &&
                    ref !== 'Local Note';
                  if (!isReadableRef) return null;
                  return (
                    <button
                      type="button"
                      onClick={() => onOpenPaperPdf(ref, first.cardPageNumber)}
                      className="w-full h-6 px-2 rounded-md bg-[#2563EB]/10 hover:bg-[#2563EB]/18 dark:bg-[#2563EB]/20 dark:hover:bg-[#2563EB]/30 text-[#1D4ED8] dark:text-[#93C5FD] text-[10.5px] font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <FileText className="w-3 h-3" />
                      <span>
                        {first.cardPageNumber && first.cardPageNumber > 0
                          ? `Open PDF · p.${first.cardPageNumber}`
                          : 'Open Offline PDF'}
                      </span>
                    </button>
                  );
                })()}
            </>
          )}
        </div>
      )}

      {/* Table Structure Controls (targeted per-row / per-column delete + append) */}
      {single && single.type === 'table' && !single.isLocked && onUpdateTableStructure && (() => {
        const rows = Math.max(1, single.tableRows ?? single.tableData?.length ?? 3);
        const cols = Math.max(1, single.tableCols ?? single.tableData?.[0]?.length ?? 3);
        return (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-1 text-[10px] text-[#64748B] dark:text-[#94A3B8]">
              <span>
                Table ({rows}×{cols})
              </span>
              <MiniSeg
                active={single.tableHeader !== false}
                onClick={() => onUpdateTableStructure(single.id, 'toggleHeader')}
                title="Toggle tinted header row"
              >
                Header
              </MiniSeg>
            </div>
            <div className="space-y-1">
              <div className="flex items-center gap-1 flex-wrap">
                <span className="text-[9.5px] font-medium text-[#64748B] dark:text-[#94A3B8] w-7 shrink-0">
                  Rows
                </span>
                {Array.from({ length: rows }, (_, r) => (
                  <button
                    key={r}
                    type="button"
                    disabled={rows <= 1}
                    onClick={() => onUpdateTableStructure(single.id, 'deleteRowAt', r)}
                    title={rows <= 1 ? 'At least 1 row required' : `Delete Row ${r + 1}`}
                    className="h-5 px-1.5 rounded bg-black/[0.04] dark:bg-white/[0.06] hover:bg-rose-500/14 hover:text-rose-600 dark:hover:text-rose-400 text-[10px] font-mono tabular-nums text-[#334155] dark:text-[#CBD5E1] disabled:opacity-40 disabled:pointer-events-none cursor-pointer transition-colors"
                  >
                    R{r + 1}×
                  </button>
                ))}
                <button
                  type="button"
                  disabled={rows >= 20}
                  onClick={() => onUpdateTableStructure(single.id, 'addRow')}
                  title="Add row"
                  className="h-5 px-1.5 rounded bg-[#2563EB]/10 hover:bg-[#2563EB]/18 text-[#2563EB] dark:text-[#60A5FA] text-[10px] font-semibold disabled:opacity-35 cursor-pointer transition-colors"
                >
                  +
                </button>
              </div>
              <div className="flex items-center gap-1 flex-wrap">
                <span className="text-[9.5px] font-medium text-[#64748B] dark:text-[#94A3B8] w-7 shrink-0">
                  Cols
                </span>
                {Array.from({ length: cols }, (_, c) => (
                  <button
                    key={c}
                    type="button"
                    disabled={cols <= 1}
                    onClick={() => onUpdateTableStructure(single.id, 'deleteColAt', c)}
                    title={cols <= 1 ? 'At least 1 column required' : `Delete Column ${c + 1}`}
                    className="h-5 px-1.5 rounded bg-black/[0.04] dark:bg-white/[0.06] hover:bg-rose-500/14 hover:text-rose-600 dark:hover:text-rose-400 text-[10px] font-mono tabular-nums text-[#334155] dark:text-[#CBD5E1] disabled:opacity-40 disabled:pointer-events-none cursor-pointer transition-colors"
                  >
                    C{c + 1}×
                  </button>
                ))}
                <button
                  type="button"
                  disabled={cols >= 12}
                  onClick={() => onUpdateTableStructure(single.id, 'addCol')}
                  title="Add column"
                  className="h-5 px-1.5 rounded bg-[#2563EB]/10 hover:bg-[#2563EB]/18 text-[#2563EB] dark:text-[#60A5FA] text-[10px] font-semibold disabled:opacity-35 cursor-pointer transition-colors"
                >
                  +
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Shape Swapper (1-row quick switcher + expandable flowchart shapes) */}
      {hasSelection && hasShapes && !anyLocked && onSwapShapeType && (() => {
        const hasExtraSelected = selectedElements.some((el) =>
          EXTRA_SHAPE_SWAP_OPTIONS.some((opt) => opt.type === el.type)
        );
        const showExtra = moreShapesOpen || hasExtraSelected;
        return (
          <div className="space-y-1">
            <div className={`${trackCls} grid-cols-6`} title="Swap shape">
              {PRIMARY_SHAPE_SWAP_OPTIONS.map((opt) => (
                <MiniSeg
                  key={opt.type}
                  active={
                    selectedElements.every((el) => !isGeoShape(el.type) || el.type === opt.type) &&
                    selectedElements.some((el) => el.type === opt.type)
                  }
                  onClick={() => onSwapShapeType(opt.type)}
                  title={`Switch to ${opt.label}`}
                  className="px-0"
                >
                  {opt.icon}
                </MiniSeg>
              ))}
              <MiniSeg
                active={showExtra}
                onClick={() => setMoreShapesOpen((v) => !v)}
                title={showExtra ? 'Hide extra shapes' : 'More flowchart shapes'}
                className="px-0"
              >
                {showExtra ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
              </MiniSeg>
            </div>
            {showExtra && (
              <div className={`${trackCls} grid-cols-4`} title="Flowchart shapes">
                {EXTRA_SHAPE_SWAP_OPTIONS.map((opt) => (
                  <MiniSeg
                    key={opt.type}
                    active={
                      selectedElements.every((el) => !isGeoShape(el.type) || el.type === opt.type) &&
                      selectedElements.some((el) => el.type === opt.type)
                    }
                    onClick={() => onSwapShapeType(opt.type)}
                    title={`Switch to ${opt.label}`}
                    className="px-0"
                  >
                    {opt.icon}
                  </MiniSeg>
                ))}
              </div>
            )}
          </div>
        );
      })()}

      {/* Unified Standalone Stroke & Fill Color Pickers */}
      {(() => {
        const isOnlySticky =
          isStickyTool || (hasSelection && selectedElements.every((e) => e.type === 'sticky'));
        const showStroke = !isOnlySticky;
        if (!showStroke && !hasFillBg) return null;
        return (
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5">
              {showStroke && (
                <DrawColorPicker
                  mode="stroke"
                  variant="field"
                  label="Stroke"
                  value={current.strokeColor}
                  isDark={isDark}
                  onChange={(hex) => onChangeStyle({ strokeColor: hex })}
                />
              )}
              {hasFillBg && (
                <DrawColorPicker
                  mode="fill"
                  variant="field"
                  label={isOnlySticky ? 'Paper' : 'Fill'}
                  value={current.backgroundColor}
                  isDark={isDark}
                  fillStyle={current.fillStyle}
                  showFillStyles={hasShapes}
                  onChangeFillStyle={(fill) => onChangeStyle({ fillStyle: fill })}
                  onChange={(color, meta) => {
                    const patch: Partial<StyleConfig> = { backgroundColor: color };
                    if (
                      (meta?.kind === 'solid' || meta?.kind === 'custom') &&
                      current.backgroundColor === 'transparent' &&
                      current.fillStyle === 'tint'
                    ) {
                      patch.fillStyle = 'solid';
                    }
                    onChangeStyle(patch);
                  }}
                />
              )}
            </div>

            {hasFillBg && hasShapes && current.backgroundColor !== 'transparent' && (
              <div className={`${trackCls} grid-cols-4`}>
                {(['solid', 'tint', 'hachure', 'cross-hatch'] as FillStyle[]).map((fill) => (
                  <MiniSeg
                    key={fill}
                    active={current.fillStyle === fill}
                    onClick={() => onChangeStyle({ fillStyle: fill })}
                    title={fill}
                  >
                    {fill === 'tint'
                      ? 'Glass'
                      : fill === 'cross-hatch'
                        ? 'Cross'
                        : fill === 'hachure'
                          ? 'Hatch'
                          : 'Solid'}
                  </MiniSeg>
                ))}
              </div>
            )}
          </div>
        );
      })()}

      {/* Compact Visual Stroke Width + Dash Row */}
      {hasStrokeControls && !isOnlyCards && (
        <div className="space-y-1">
          <div className="grid grid-cols-2 gap-1">
            <div className={`${trackCls} grid-cols-3`} title="Stroke width">
              {[1.5, 2.5, 4.5].map((w, idx) => {
                const active = Math.abs(current.strokeWidth - w) < 0.6;
                return (
                  <MiniSeg
                    key={w}
                    active={active}
                    onClick={() => onChangeStyle({ strokeWidth: w })}
                    title={idx === 0 ? 'Thin' : idx === 1 ? 'Medium' : 'Bold'}
                  >
                    <span
                      className="block w-3.5 rounded-full bg-current"
                      style={{ height: idx === 0 ? 1.5 : idx === 1 ? 2.5 : 4 }}
                    />
                  </MiniSeg>
                );
              })}
            </div>

            <div className={`${trackCls} grid-cols-3`} title="Stroke style">
              {(['solid', 'dashed', 'dotted'] as StrokeStyle[]).map((st) => (
                <MiniSeg
                  key={st}
                  active={current.strokeStyle === st}
                  onClick={() => onChangeStyle({ strokeStyle: st })}
                  title={st[0].toUpperCase() + st.slice(1)}
                >
                  <span
                    className="block w-3.5 border-t-[1.75px] border-current"
                    style={{ borderTopStyle: st }}
                  />
                </MiniSeg>
              ))}
            </div>
          </div>

          {/* Compact Finish + Edges */}
          {(hasShapes || hasConnectors || activeTool === 'freedraw') && (
            <div className="flex items-center gap-1">
              <div className={`${trackCls} grid-cols-3 flex-1`}>
                {([0, 1, 2] as RoughnessLevel[]).map((r) => (
                  <MiniSeg
                    key={r}
                    active={current.roughness === r}
                    onClick={() => onChangeStyle({ roughness: r })}
                    title={r === 0 ? 'Crisp vector' : r === 1 ? 'Sketch' : 'Loose hand-drawn'}
                  >
                    {r === 0 ? 'Crisp' : r === 1 ? 'Sketch' : 'Loose'}
                  </MiniSeg>
                ))}
              </div>
              {hasShapes && (
                <div className={`${trackCls} grid-cols-2 shrink-0`}>
                  {(['sharp', 'round'] as RoundnessType[]).map((rnd) => (
                    <MiniSeg
                      key={rnd}
                      active={current.roundness === rnd}
                      onClick={() => onChangeStyle({ roundness: rnd })}
                      title={rnd === 'sharp' ? 'Sharp corners' : 'Rounded corners'}
                      className="px-1.5"
                    >
                      <span
                        className={`block w-2.5 h-2.5 border-[1.4px] border-current ${
                          rnd === 'round' ? 'rounded-[3px]' : 'rounded-[0.5px]'
                        }`}
                      />
                    </MiniSeg>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Connectors: Routing, Flip Direction & Arrowheads */}
      {hasConnectors && (
        <div className="space-y-1">
          {selectedConnectors.length > 1 && selectedElements.length > selectedConnectors.length && (
            <div className="flex items-center justify-between text-[9.5px] font-medium text-[#64748B] dark:text-[#8E95A5] px-0.5">
              <span>Lines ({unlockedConnectors.length})</span>
              <span>Apply to all</span>
            </div>
          )}
          <div className="flex items-center gap-1">
            <div className={`${trackCls} grid-cols-3 flex-1`}>
              <MiniSeg
                active={allConnectorsDirect}
                onClick={() => onChangeStyle({ elbowed: false, curved: false })}
                title="Straight line"
              >
                Direct
              </MiniSeg>
              <MiniSeg
                active={allConnectorsCurved}
                onClick={() => onChangeStyle({ elbowed: false, curved: true })}
                title="Curved Bezier"
              >
                Curved
              </MiniSeg>
              <MiniSeg
                active={allConnectorsElbow}
                onClick={() => onChangeStyle({ elbowed: true, curved: false })}
                title="Orthogonal elbow"
              >
                Elbow
              </MiniSeg>
            </div>
            {hasSelection && unlockedConnectors.length > 0 && onReverseConnectors && (
              <button
                type="button"
                onClick={onReverseConnectors}
                title="Flip arrow direction"
                aria-label="Flip arrow direction"
                className="h-[26px] w-[26px] shrink-0 rounded-[7px] bg-black/[0.04] dark:bg-white/[0.05] hover:bg-black/[0.08] dark:hover:bg-white/[0.11] text-[#475569] dark:text-[#CBD5E1] inline-flex items-center justify-center cursor-pointer transition-colors"
              >
                <ArrowLeftRight className="w-3 h-3" />
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-1">
            <LuminaSelect
              value={current.startArrowhead}
              options={START_ARROWHEAD_OPTIONS}
              onChange={(val) => onChangeStyle({ startArrowhead: val })}
              ariaLabel="Start arrowhead"
              size="xs"
              iconOnly
              menuColumns={2}
              minMenuWidth={112}
              align="right"
              className="w-full"
            />
            <LuminaSelect
              value={current.endArrowhead}
              options={END_ARROWHEAD_OPTIONS}
              onChange={(val) => onChangeStyle({ endArrowhead: val })}
              ariaLabel="End arrowhead"
              size="xs"
              iconOnly
              menuColumns={2}
              minMenuWidth={112}
              align="right"
              className="w-full"
            />
          </div>
        </div>
      )}

      {/* Typography (Compact 2-row block) */}
      {hasTextOrShape && (
        <div className="space-y-1">
          <div className="flex items-center gap-1">
            <div className={`${trackCls} grid-cols-3 flex-1`}>
              {(['sans', 'hand', 'mono'] as FontFamilyType[]).map((ff) => (
                <MiniSeg
                  key={ff}
                  active={current.fontFamily === ff}
                  onClick={() => onChangeStyle({ fontFamily: ff })}
                  title={`Font: ${ff}`}
                >
                  {ff === 'hand' ? 'Hand' : ff === 'sans' ? 'Sans' : 'Mono'}
                </MiniSeg>
              ))}
            </div>
          </div>
          <div className="flex items-center gap-1">
            <div className={`${trackCls} grid-cols-4 flex-1`}>
              {[14, 18, 26, 34].map((sz, idx) => (
                <MiniSeg
                  key={sz}
                  active={Math.abs(current.fontSize - sz) <= 2}
                  onClick={() => onChangeStyle({ fontSize: sz })}
                  title={`Size ${sz}px`}
                >
                  {idx === 0 ? 'S' : idx === 1 ? 'M' : idx === 2 ? 'L' : 'XL'}
                </MiniSeg>
              ))}
            </div>
            {selectedElements.some((e) => e.type === 'text') && (
              <div className={`${trackCls} grid-cols-3 shrink-0`}>
                {(['left', 'center', 'right'] as TextAlignType[]).map((al) => (
                  <MiniSeg
                    key={al}
                    active={current.textAlign === al}
                    onClick={() => onChangeStyle({ textAlign: al })}
                    title={`Align ${al}`}
                    className="px-1"
                  >
                    {al[0].toUpperCase()}
                  </MiniSeg>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Single-Row Inline Opacity Slider */}
      <div className="flex items-center gap-2 pt-0.5">
        <span className="text-[10px] font-medium text-[#64748B] dark:text-[#8E95A5] shrink-0">
          Opacity
        </span>
        <input
          type="range"
          min={10}
          max={100}
          step={5}
          value={current.opacity}
          onChange={(e) => onChangeStyle({ opacity: Number(e.target.value) })}
          aria-label="Opacity"
          className="flex-1 min-w-0 accent-[#2563EB] cursor-pointer h-1"
        />
        <span className="text-[10px] font-mono tabular-nums text-[#64748B] dark:text-[#8E95A5] w-7 text-right shrink-0">
          {current.opacity}%
        </span>
      </div>

      {/* Align & Tidy (2+ elements) */}
      {selectedElements.length >= 2 && (
        <div className="pt-1.5 border-t border-black/[0.06] dark:border-white/[0.07] space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-medium text-[#64748B] dark:text-[#8E95A5]">
              Align &amp; tidy
            </span>
            {canResetLayout && onResetLayout && (
              <button
                type="button"
                onClick={onResetLayout}
                title="Restore original positions"
                className="px-1.5 py-0.5 rounded bg-amber-500/15 hover:bg-amber-500/25 text-amber-700 dark:text-amber-300 text-[9.5px] font-medium inline-flex items-center gap-0.5 cursor-pointer"
              >
                <RotateCcw className="w-2.5 h-2.5" />
                <span>Reset</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-6 gap-0.5">
            <button type="button" onClick={() => onAlign('left')} title="Align left" className={iconBtnCls}>
              <AlignStartVertical className="w-3 h-3" />
            </button>
            <button type="button" onClick={() => onAlign('centerX')} title="Align center X" className={iconBtnCls}>
              <AlignCenterVertical className="w-3 h-3" />
            </button>
            <button type="button" onClick={() => onAlign('right')} title="Align right" className={iconBtnCls}>
              <AlignEndVertical className="w-3 h-3" />
            </button>
            <button type="button" onClick={() => onAlign('top')} title="Align top" className={iconBtnCls}>
              <AlignStartHorizontal className="w-3 h-3" />
            </button>
            <button type="button" onClick={() => onAlign('centerY')} title="Align middle Y" className={iconBtnCls}>
              <AlignCenterHorizontal className="w-3 h-3" />
            </button>
            <button type="button" onClick={() => onAlign('bottom')} title="Align bottom" className={iconBtnCls}>
              <AlignEndHorizontal className="w-3 h-3" />
            </button>
          </div>

          <div className="flex items-center gap-1 flex-wrap">
            {selectedElements.length >= 3 && (
              <>
                <MiniSeg active={false} onClick={() => onAlign('distH')} title="Distribute horizontally" className="bg-black/[0.04] dark:bg-white/[0.06]">
                  Dist H
                </MiniSeg>
                <MiniSeg active={false} onClick={() => onAlign('distV')} title="Distribute vertically" className="bg-black/[0.04] dark:bg-white/[0.06]">
                  Dist V
                </MiniSeg>
              </>
            )}
            <MiniSeg active={false} onClick={() => onAlign('packH')} title="Pack horizontally" className="bg-black/[0.04] dark:bg-white/[0.06]">
              Pack H
            </MiniSeg>
            <MiniSeg active={false} onClick={() => onAlign('packV')} title="Pack vertically" className="bg-black/[0.04] dark:bg-white/[0.06]">
              Pack V
            </MiniSeg>
            <MiniSeg active={false} onClick={() => onAlign('matchWidth')} title="Match width" className="bg-black/[0.04] dark:bg-white/[0.06]">
              =W
            </MiniSeg>
            <MiniSeg active={false} onClick={() => onAlign('matchHeight')} title="Match height" className="bg-black/[0.04] dark:bg-white/[0.06]">
              =H
            </MiniSeg>
            {onAutoLayout && (
              <>
                <MiniSeg active={false} onClick={() => onAutoLayout('LR')} title="Auto-flow left to right" className="bg-black/[0.04] dark:bg-white/[0.06] gap-0.5">
                  <Workflow className="w-2.5 h-2.5" />
                  LR
                </MiniSeg>
                <MiniSeg active={false} onClick={() => onAutoLayout('TB')} title="Auto-flow top to bottom" className="bg-black/[0.04] dark:bg-white/[0.06] gap-0.5">
                  <Workflow className="w-2.5 h-2.5 rotate-90" />
                  TB
                </MiniSeg>
              </>
            )}
          </div>
        </div>
      )}

      {/* Compact Single-Row Actions Bar (Order, Duplicate, Lock, Delete + Group) */}
      {selectedElements.length > 0 && (
        <div className="pt-1.5 border-t border-black/[0.06] dark:border-white/[0.07] space-y-1">
          <div className="flex items-center justify-between">
            <button type="button" onClick={() => onReorder('back')} title="Send to back (Ctrl+[)" className={iconBtnCls}>
              <ArrowDownToLine className="w-3 h-3" />
            </button>
            <button type="button" onClick={() => onReorder('backward')} title="Send backward ([)" className={iconBtnCls}>
              <ChevronDown className="w-3 h-3" />
            </button>
            <button type="button" onClick={() => onReorder('forward')} title="Bring forward (])" className={iconBtnCls}>
              <ChevronUp className="w-3 h-3" />
            </button>
            <button type="button" onClick={() => onReorder('front')} title="Bring to front (Ctrl+])" className={iconBtnCls}>
              <ArrowUpToLine className="w-3 h-3" />
            </button>
            <button type="button" onClick={onDuplicate} title="Duplicate (Ctrl+D)" className={iconBtnCls}>
              <Copy className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={onToggleLock}
              title={anyLocked ? 'Unlock (Ctrl+Shift+L)' : 'Lock (Ctrl+Shift+L)'}
              className={`${iconBtnCls} ${
                anyLocked ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300' : ''
              }`}
            >
              {anyLocked ? <LockOpen className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
            </button>
            <button
              type="button"
              disabled={anyLocked}
              onClick={onDelete}
              title="Delete (Del)"
              className="h-6 w-6 rounded-md hover:bg-rose-500/15 text-rose-600 dark:text-rose-400 inline-flex items-center justify-center cursor-pointer disabled:opacity-35 transition-colors"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>

          {!anyLocked && onRotateSelection && (
            <div className="grid grid-cols-2 gap-1">
              <button
                type="button"
                onClick={() => onRotateSelection(-90)}
                title="Rotate 90° counter-clockwise"
                className="h-6 px-1.5 rounded-md bg-black/[0.045] dark:bg-white/[0.06] hover:bg-black/[0.08] dark:hover:bg-white/[0.11] text-[10px] font-medium text-[#334155] dark:text-[#CBD5E1] inline-flex items-center justify-center gap-1 cursor-pointer transition-colors"
              >
                <RotateCcw className="w-3 h-3" />
                <span>-90°</span>
              </button>
              <button
                type="button"
                onClick={() => onRotateSelection(90)}
                title="Rotate 90° clockwise"
                className="h-6 px-1.5 rounded-md bg-black/[0.045] dark:bg-white/[0.06] hover:bg-black/[0.08] dark:hover:bg-white/[0.11] text-[10px] font-medium text-[#334155] dark:text-[#CBD5E1] inline-flex items-center justify-center gap-1 cursor-pointer transition-colors"
              >
                <RotateCw className="w-3 h-3" />
                <span>+90°</span>
              </button>
            </div>
          )}

          {(selectedElements.length >= 2 || anyGrouped || editingGroupId) && (
            <div className="flex items-center gap-1 flex-wrap">
              {selectedElements.length >= 2 && !sharedOuterGroupId && (
                <button
                  type="button"
                  onClick={onGroup}
                  title="Group (Ctrl+G)"
                  className="flex-1 h-6 px-1.5 rounded-md bg-black/[0.045] dark:bg-white/[0.06] hover:bg-black/[0.08] dark:hover:bg-white/[0.11] text-[10px] font-medium text-[#334155] dark:text-[#CBD5E1] inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Group className="w-3 h-3" />
                  <span>Group</span>
                </button>
              )}
              {sharedOuterGroupId && onEnterGroup && editingGroupId !== sharedOuterGroupId && (
                <button
                  type="button"
                  onClick={() => onEnterGroup(sharedOuterGroupId)}
                  title="Edit inside group (Double-click)"
                  className="flex-1 h-6 px-1.5 rounded-md bg-violet-500/10 hover:bg-violet-500/18 text-[10px] font-medium text-violet-700 dark:text-violet-300 inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  <FolderInput className="w-3 h-3" />
                  <span>Edit inside</span>
                </button>
              )}
              {editingGroupId && onExitGroup && (
                <button
                  type="button"
                  onClick={onExitGroup}
                  title="Exit group (Esc)"
                  className="flex-1 h-6 px-1.5 rounded-md bg-violet-500/10 hover:bg-violet-500/18 text-[10px] font-medium text-violet-700 dark:text-violet-300 inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  <FolderOutput className="w-3 h-3" />
                  <span>Exit group</span>
                </button>
              )}
              {anyGrouped && (
                <button
                  type="button"
                  onClick={onUngroup}
                  title="Ungroup (Ctrl+Shift+G)"
                  className="flex-1 h-6 px-1.5 rounded-md bg-black/[0.045] dark:bg-white/[0.06] hover:bg-black/[0.08] dark:hover:bg-white/[0.11] text-[10px] font-medium text-[#334155] dark:text-[#CBD5E1] inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Ungroup className="w-3 h-3" />
                  <span>Ungroup</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </aside>
  );
});
