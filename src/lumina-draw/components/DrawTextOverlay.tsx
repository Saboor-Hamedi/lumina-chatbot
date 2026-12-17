import React from 'react';
import { FileUp, GitBranch, LayoutGrid, Maximize2, Monitor, Terminal } from 'lucide-react';
import { useShortcuts } from '../../contexts/ShortcutsContext';
import { getFontCss, resolveStrokeForTheme } from '../constants/defaults';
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
  onAddDisplayFrame?: (preset: '16:9' | '4:3' | 'board') => void;
}

export function DrawEmptyState({
  boardName,
  zenMode = false,
  onOpenCommandPalette,
  onOpenImportModal,
  onImportExcalidraw,
  onToggleZenMode,
  onOpenBoardHub,
  onAddDisplayFrame,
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
      <div className="max-w-lg space-y-3.5 text-center">
        <div className="space-y-1">
          <h2 className="font-display text-base font-medium tracking-[-0.015em] text-[#181B20]/75 dark:text-[#ECEFF4]/75">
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

        <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 text-[11.5px] text-[#64748B] dark:text-[#94A3B8]">
          {onAddDisplayFrame && (
            <>
              <button
                type="button"
                onClick={() => onAddDisplayFrame('16:9')}
                className="inline-flex items-center gap-1 text-[#2563EB] dark:text-[#60A5FA] hover:opacity-80 font-medium cursor-pointer transition-opacity"
              >
                <Monitor className="w-3 h-3" />
                <span>Add 16:9 Display Frame</span>
              </button>
              <span aria-hidden="true" className="text-black/15 dark:text-white/15">
                ·
              </span>
            </>
          )}
          {onOpenBoardHub && (
            <>
              <button
                type="button"
                onClick={onOpenBoardHub}
                className="inline-flex items-center gap-1 hover:text-[#2563EB] dark:hover:text-[#60A5FA] font-medium cursor-pointer transition-colors"
              >
                <LayoutGrid className="w-3 h-3" />
                <span>Project Board</span>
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
  textAreaRef: React.RefObject<HTMLTextAreaElement | null>;
  onChange: (val: string) => void;
  onCommit: () => void;
}

export function DrawTextOverlay({
  element,
  sceneToScreen,
  zoom,
  isDark,
  draftText,
  textAreaRef,
  onChange,
  onCommit,
}: DrawTextOverlayProps) {
  const isConnector = element.type === 'arrow' || element.type === 'line';
  const isShape = element.type === 'rectangle' || element.type === 'diamond' || element.type === 'ellipse';
  const isFrame = element.type === 'frame';
  const isSticky = element.type === 'sticky';
  const isCard = element.type === 'card';

  const baseFontSize = isFrame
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

  const horizPad = element.type === 'diamond' ? Math.max(20, element.width * 0.28) : isSticky ? 32 : isCard ? 24 : 20;
  const maxWrapScene = isConnector
    ? 220
    : isShape || isSticky || isCard || isFrame
      ? Math.max(24, element.width - horizPad)
      : Infinity;
  const sampleText = draftText.length > 0 ? draftText : 'Label';
  const measured = measureTextBlock(sampleText, element.fontFamily, baseFontSize, maxWrapScene);

  const editorWidthPx = isConnector
    ? Math.max(76, (measured.width + 14) * zoom)
    : isShape || isSticky || isCard || isFrame
      ? Math.max(64, maxWrapScene * zoom)
      : Math.max(84, (measured.width + 12) * zoom);
  const editorHeightPx = isFrame
    ? Math.max(24 * zoom, baseFontSize * 1.4 * zoom)
    : isSticky
      ? Math.max((element.height - 32) * zoom, measured.height * zoom)
      : isCard
        ? Math.max((element.height - 42) * zoom, measured.height * zoom)
        : Math.max(baseFontSize * 1.35 * zoom, measured.height * zoom + (isConnector ? 6 : 2));

  let leftPx = 0;
  let topPx = 0;
  let transform = '';

  if (isConnector) {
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
    const center = sceneToScreen(element.x + element.width / 2, element.y + element.height / 2);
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

  const textColor = isSticky
    ? isDark
      ? '#f8fafc'
      : '#1e293b'
    : isCard
      ? isDark
        ? '#f1f5f9'
        : '#0f172a'
      : resolveStrokeForTheme(element.strokeColor, isDark);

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
        if (
          e.key === 'Escape' ||
          ((e.ctrlKey || e.metaKey) && e.key === 'Enter') ||
          (isConnector && e.key === 'Enter' && !e.shiftKey)
        ) {
          e.preventDefault();
          e.stopPropagation();
          onCommit();
        }
      }}
      placeholder={
        isCard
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
      style={{
        left: leftPx,
        top: topPx,
        width: editorWidthPx,
        height: editorHeightPx,
        transform: transform || undefined,
        transformOrigin: isShape || isConnector ? 'center center' : 'top left',
        font: getFontCss(
          isFrame || isCard ? 'sans' : element.fontFamily,
          baseFontSize * zoom,
          isFrame ? 600 : 500
        ),
        lineHeight: 1.32,
        color: textColor,
        textAlign: isConnector || isShape ? 'center' : isFrame || isSticky || isCard ? 'left' : element.textAlign,
      }}
      className={`absolute z-30 outline-none resize-none overflow-hidden p-0 m-0 ${
        isConnector
          ? 'rounded-md px-1.5 py-0.5 bg-[#f9fafc]/96 dark:bg-[#0f1219]/96 ring-1 ring-[#2563EB]/45 dark:ring-[#60A5FA]/45 shadow-sm'
          : 'bg-transparent border-0'
      }`}
    />
  );
}
