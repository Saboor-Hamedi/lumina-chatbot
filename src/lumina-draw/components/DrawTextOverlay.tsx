import React from 'react';
import { FileUp, GitBranch, LayoutGrid, Maximize2, Terminal } from 'lucide-react';
import { useShortcuts } from '../../contexts/ShortcutsContext';
import {
  getFontCss,
  resolveBgForTheme,
  resolveLabelColorForFill,
  resolveStrokeForTheme,
} from '../constants/defaults';
import { getConnectorLabelCenter } from '../geometry/arrows';
import { measureTextBlock } from '../geometry/textMetrics';
import type { DrawElement, Point } from '../types/draw';

interface DrawEmptyStateProps {
  boardName: string;
  zenMode?: boolean;
  onOpenCommandPalette: () => void;
  onOpenImportModal: (tab: 'mermaid' | 'papers') => void;
  onImportExcalidraw: () => void;
  onToggleZenMode?: () => void;
  onOpenBoardHub?: () => void;
}

export function DrawEmptyState({
  boardName,
  zenMode = false,
  onOpenCommandPalette,
  onOpenImportModal,
  onImportExcalidraw,
  onToggleZenMode,
  onOpenBoardHub,
}: DrawEmptyStateProps) {
  const { getShortcutTokens } = useShortcuts();
  const zenShortcutBadge = getShortcutTokens('toggleZenMode').join('+');

  if (zenMode) {
    return (
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
        <p className="text-[11px] font-mono tracking-wide text-[#94A3B8]/55 dark:text-[#64748B]/55 select-none">
          Draw anywhere · / commands{zenShortcutBadge ? ` · ${zenShortcutBadge} exit zen` : ''}
        </p>
      </div>
    );
  }

  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center p-6">
      <div className="max-w-md space-y-3 text-center">
        <div className="space-y-1">
          <h2 className="font-display text-base font-medium tracking-[-0.015em] text-[#181B20]/70 dark:text-[#ECEFF4]/70">
            {boardName}
          </h2>
          <p className="text-[11.5px] text-[#64748B]/85 dark:text-[#94A3B8]/80">
            Click or drag to sketch · press{' '}
            <kbd className="px-1 py-0.5 rounded bg-black/[0.05] dark:bg-white/[0.07] font-mono text-[10px]">
              /
            </kbd>{' '}
            for commands
            {zenShortcutBadge && (
              <>
                {' '}
                ·{' '}
                <kbd className="px-1 py-0.5 rounded bg-black/[0.05] dark:bg-white/[0.07] font-mono text-[10px]">
                  {zenShortcutBadge}
                </kbd>{' '}
                for Zen
              </>
            )}
          </p>
        </div>

        <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-3 text-[11.5px] text-[#64748B] dark:text-[#94A3B8]">
          {onOpenBoardHub && (
            <>
              <button
                type="button"
                onClick={onOpenBoardHub}
                className="inline-flex items-center gap-1 hover:text-[#2563EB] dark:hover:text-[#60A5FA] font-medium cursor-pointer transition-colors"
              >
                <LayoutGrid className="w-3 h-3" />
                <span>Board</span>
              </button>
              <span aria-hidden="true" className="text-black/15 dark:text-white/15">
                ·
              </span>
            </>
          )}
          <button
            type="button"
            onClick={onOpenCommandPalette}
            className="inline-flex items-center gap-1 hover:text-[#2563EB] dark:hover:text-[#60A5FA] font-medium cursor-pointer transition-colors"
          >
            <Terminal className="w-3 h-3" />
            <span>Commands &amp; Templates</span>
          </button>
          <span aria-hidden="true" className="text-black/15 dark:text-white/15">
            ·
          </span>
          <button
            type="button"
            onClick={() => onOpenImportModal('mermaid')}
            className="inline-flex items-center gap-1 hover:text-[#2563EB] dark:hover:text-[#60A5FA] font-medium cursor-pointer transition-colors"
          >
            <GitBranch className="w-3 h-3" />
            <span>Mermaid</span>
          </button>
          <span aria-hidden="true" className="text-black/15 dark:text-white/15">
            ·
          </span>
          <button
            type="button"
            onClick={onImportExcalidraw}
            className="inline-flex items-center gap-1 hover:text-violet-600 dark:hover:text-violet-400 font-medium cursor-pointer transition-colors"
          >
            <FileUp className="w-3 h-3" />
            <span>Excalidraw</span>
          </button>
          {onToggleZenMode && (
            <>
              <span aria-hidden="true" className="text-black/15 dark:text-white/15">
                ·
              </span>
              <button
                type="button"
                onClick={onToggleZenMode}
                className="inline-flex items-center gap-1 hover:text-[#2563EB] dark:hover:text-[#60A5FA] font-medium cursor-pointer transition-colors"
              >
                <Maximize2 className="w-3 h-3" />
                <span>Zen</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

interface DrawTextOverlayProps {
  element: DrawElement;
  sceneToScreen: (sx: number, sy: number) => Point;
  zoom: number;
  isDark: boolean;
  draftText: string;
  tableCell?: { row: number; col: number };
  textAreaRef: React.RefObject<HTMLTextAreaElement | null>;
  onChange: (val: string) => void;
  onCommit: () => void;
  onNavigateTableCell?: (nextRow: number, nextCol: number) => void;
}

export function DrawTextOverlay({
  element,
  sceneToScreen,
  zoom,
  isDark,
  draftText,
  tableCell,
  textAreaRef,
  onChange,
  onCommit,
  onNavigateTableCell,
}: DrawTextOverlayProps) {
  const isConnector = element.type === 'arrow' || element.type === 'line';
  const isTable = element.type === 'table' && Boolean(tableCell);
  const isShape =
    element.type === 'rectangle' ||
    element.type === 'diamond' ||
    element.type === 'ellipse' ||
    element.type === 'triangle' ||
    element.type === 'cylinder' ||
    element.type === 'parallelogram' ||
    element.type === 'pill' ||
    element.type === 'cloud' ||
    element.type === 'callout';
  const isFrame = element.type === 'frame';
  const isSticky = element.type === 'sticky';
  const isCard = element.type === 'card';

  const tableRows = Math.max(1, element.tableRows ?? element.tableData?.length ?? 3);
  const tableCols = Math.max(1, element.tableCols ?? element.tableData?.[0]?.length ?? 3);
  const cellW = element.width / tableCols;
  const cellH = element.height / tableRows;
  const isTableHeader = isTable && element.tableHeader !== false && tableCell?.row === 0;

  const baseFontSize = isTable
    ? Math.max(10, Math.min(17, element.fontSize || 14))
    : isFrame
      ? Math.min(15, Math.max(12, element.fontSize - 3))
      : isCard
        ? Math.min(15, Math.max(12.5, element.fontSize - 2))
        : isSticky
          ? Math.min(element.fontSize, 20)
          : isConnector
            ? Math.min(element.fontSize, 18)
            : isShape
              ? Math.min(element.fontSize, 22)
              : element.fontSize;

  const isStandaloneText = !isTable && !isConnector && !isShape && !isSticky && !isCard && !isFrame;
  const horizPad =
    element.type === 'diamond' || element.type === 'triangle'
      ? Math.max(20, element.width * 0.3)
      : element.type === 'parallelogram'
        ? Math.max(24, element.width * 0.28)
        : element.type === 'cloud'
          ? Math.max(24, element.width * 0.24)
          : isSticky
            ? 32
            : isCard
              ? 24
              : 20;
  const maxWrapScene = isTable
    ? Math.max(20, cellW - 10)
    : isConnector
      ? 260
      : isShape || isSticky || isCard || isFrame
        ? Math.max(24, element.width - horizPad)
        : Infinity;
  const sampleText = draftText.length > 0 ? draftText : isConnector ? 'Arrow label…' : 'Type text…';
  const measured = measureTextBlock(sampleText, element.fontFamily, baseFontSize, maxWrapScene);
  const lineHeightPx = baseFontSize * 1.22 * zoom;
  const exactTextHeightPx = Math.max(Math.ceil(lineHeightPx), Math.ceil(measured.lines.length * lineHeightPx));

  const connectorPadX = 16;
  const connectorPadY = 8;
  const editorWidthPx = isTable
    ? Math.max(36, (cellW - 4) * zoom)
    : isConnector
      ? Math.max(88, Math.ceil((measured.width + 8) * zoom) + connectorPadX)
      : isShape || isSticky || isCard || isFrame
        ? Math.max(48, maxWrapScene * zoom)
        : Math.max(84, Math.ceil((measured.width + 18) * zoom));
  const editorHeightPx = isTable
    ? Math.max(24, (cellH - 4) * zoom)
    : isFrame
      ? Math.max(24 * zoom, exactTextHeightPx)
      : isSticky
        ? Math.max((element.height - 32) * zoom, exactTextHeightPx)
        : isCard
          ? Math.max((element.height - 42) * zoom, exactTextHeightPx)
          : isConnector
            ? exactTextHeightPx + connectorPadY
            : exactTextHeightPx;

  let leftPx = 0;
  let topPx = 0;
  let transform = '';

  if (isTable && tableCell) {
    const cxScene = element.x + (tableCell.col + 0.5) * cellW;
    const cyScene = element.y + (tableCell.row + 0.5) * cellH;
    const pos = sceneToScreen(cxScene, cyScene);
    leftPx = pos.x;
    topPx = pos.y;
    transform = element.angle
      ? `translate(-50%, -50%) rotate(${element.angle}rad)`
      : 'translate(-50%, -50%)';
  } else if (isConnector) {
    const pt = getConnectorLabelCenter(element);
    const mid = sceneToScreen(pt.x, pt.y);
    leftPx = mid.x;
    topPx = mid.y;
    transform = 'translate(-50%, -50%)';
  } else if (isFrame) {
    const pos = sceneToScreen(element.x + 14, element.y + 6);
    leftPx = pos.x;
    topPx = pos.y;
  } else if (isSticky) {
    const pos = sceneToScreen(element.x + 16, element.y + 16);
    leftPx = pos.x;
    topPx = pos.y;
    if (element.angle) transform = `rotate(${element.angle}rad)`;
  } else if (isCard) {
    const pos = sceneToScreen(element.x + 12, element.y + 38);
    leftPx = pos.x;
    topPx = pos.y;
    if (element.angle) transform = `rotate(${element.angle}rad)`;
  } else if (isShape) {
    const cyOffset =
      element.type === 'triangle'
        ? element.height * 0.64
        : element.type === 'callout'
          ? (element.height - Math.min(22, Math.max(10, element.height * 0.2))) / 2
          : element.type === 'cylinder'
            ? (() => {
                const ry = Math.min(20, Math.max(6, element.height * 0.14));
                const bodyTop = ry * 1.6;
                const bodyH = Math.max(baseFontSize * 1.22, element.height - ry * 2.2);
                return bodyTop + bodyH / 2;
              })()
            : element.height / 2;
    const center = sceneToScreen(element.x + element.width / 2, element.y + cyOffset);
    leftPx = center.x;
    topPx = center.y;
    transform = element.angle
      ? `translate(-50%, -50%) rotate(${element.angle}rad)`
      : 'translate(-50%, -50%)';
  } else {
    const pos = sceneToScreen(element.x, element.y);
    leftPx = pos.x;
    topPx = pos.y;
    if (element.textAlign === 'center') {
      leftPx = sceneToScreen(element.x + element.width / 2, element.y).x;
      transform = element.angle
        ? `translate(-50%, 0) rotate(${element.angle}rad)`
        : 'translate(-50%, 0)';
    } else if (element.textAlign === 'right') {
      leftPx = sceneToScreen(element.x + element.width, element.y).x;
      transform = element.angle
        ? `translate(-100%, 0) rotate(${element.angle}rad)`
        : 'translate(-100%, 0)';
    } else if (element.angle) {
      transform = `rotate(${element.angle}rad)`;
    }
  }

  const resolvedStroke = resolveStrokeForTheme(element.strokeColor, isDark);
  const resolvedBg = resolveBgForTheme(element.backgroundColor, isDark);
  const textColor = isTable
    ? resolveLabelColorForFill(
        resolvedStroke,
        resolvedBg === 'transparent' ? (isDark ? '#151924' : '#ffffff') : resolvedBg,
        'solid'
      )
    : isSticky
      ? isDark
        ? '#f8fafc'
        : '#1e293b'
      : isCard
        ? isDark
          ? '#f1f5f9'
          : '#0f172a'
        : isShape
          ? resolveLabelColorForFill(resolvedStroke, resolvedBg, element.fillStyle)
          : resolvedStroke;

  return (
    <textarea
      ref={textAreaRef}
      value={draftText}
      onChange={(e) => onChange(e.target.value)}
      onBlur={onCommit}
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (isTable && tableCell && e.key === 'Tab' && onNavigateTableCell) {
          e.preventDefault();
          e.stopPropagation();
          const idx = tableCell.row * tableCols + tableCell.col + (e.shiftKey ? -1 : 1);
          const total = tableRows * tableCols;
          const wrapped = ((idx % total) + total) % total;
          onNavigateTableCell(Math.floor(wrapped / tableCols), wrapped % tableCols);
          return;
        }
        if (
          e.key === 'Escape' ||
          ((e.ctrlKey || e.metaKey) && e.key === 'Enter') ||
          ((isConnector || isTable) && e.key === 'Enter' && !e.shiftKey)
        ) {
          e.preventDefault();
          e.stopPropagation();
          onCommit();
        }
      }}
      placeholder={
        isTable
          ? 'Cell…'
          : isCard
            ? 'Card title on first line\nDetails or findings below…'
            : isFrame
              ? 'Section title…'
              : isSticky
                ? 'Write research note…'
                : isConnector
                  ? 'Arrow label…'
                  : isShape
                    ? 'Label…'
                    : 'Type text…'
      }
      rows={Math.max(1, measured.lines.length)}
      wrap={isStandaloneText ? 'off' : 'soft'}
      style={{
        left: leftPx,
        top: topPx,
        width: editorWidthPx,
        height: editorHeightPx,
        transform: transform || undefined,
        transformOrigin: isShape || isConnector || isTable ? 'center center' : 'top left',
        font: getFontCss(
          isFrame || isCard || isTable ? 'sans' : element.fontFamily,
          baseFontSize * zoom,
          isFrame || isTableHeader ? 600 : 500
        ),
        lineHeight: 1.22,
        whiteSpace: isStandaloneText ? 'pre' : 'pre-wrap',
        overflowWrap: isStandaloneText ? 'normal' : 'anywhere',
        color: textColor,
        textAlign: isConnector || isShape ? 'center' : isFrame || isSticky || isCard ? 'left' : element.textAlign,
      }}
      className={`absolute z-10 outline-none resize-none overflow-hidden m-0 ${
        isConnector
          ? 'rounded-md px-2 py-1 bg-[#f9fafc]/96 dark:bg-[#0f1219]/96 ring-1 ring-[#2563EB]/45 dark:ring-[#60A5FA]/45 shadow-sm'
          : isTable
            ? 'rounded px-1.5 py-1 bg-[#ffffff]/92 dark:bg-[#151924]/92 ring-1.5 ring-[#2563EB] dark:ring-[#60A5FA]'
            : 'p-0 bg-transparent border-0'
      }`}
    />
  );
}
