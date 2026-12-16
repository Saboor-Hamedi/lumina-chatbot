import React from 'react';
import { Layers } from 'lucide-react';
import { getFontCss, resolveStrokeForTheme } from '../constants/defaults';
import { getConnectorLabelCenter } from '../geometry/arrows';
import { measureTextBlock } from '../geometry/textMetrics';
import { STARTER_TEMPLATES, type DiagramTemplate } from '../templates/starterDiagrams';
import type { DrawElement, Point } from '../types/draw';

interface DrawEmptyStateProps {
  boardName: string;
  onInsertTemplate: (tpl: DiagramTemplate) => void;
}

export function DrawEmptyState({ boardName, onInsertTemplate }: DrawEmptyStateProps) {
  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center p-6 text-center">
      <div className="max-w-md space-y-3.5">
        <div className="mx-auto w-11 h-11 rounded-2xl border border-[#2563EB]/20 dark:border-[#60A5FA]/20 bg-white/85 dark:bg-[#161a23]/85 shadow-sm flex items-center justify-center">
          <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" aria-hidden="true">
            <rect x="3.5" y="3.5" width="17" height="17" rx="4.5" className="stroke-[#2563EB] dark:stroke-[#60A5FA]" strokeWidth="1.6" />
            <path d="M7.5 15.5L10.6 8.2L13.3 13.4L16.2 9.5" className="stroke-[#2563EB] dark:stroke-[#60A5FA]" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>
        <div className="space-y-1">
          <h2 className="font-display text-lg font-semibold tracking-[-0.015em] text-[#181B20]/85 dark:text-[#ECEFF4]/90">
            {boardName}
          </h2>
          <p className="text-xs text-[#64748B] dark:text-[#94A3B8] leading-relaxed">
            Sketch freely with mouse, touch, or stylus. Two-finger pinch zooms &amp; pans, drop images anywhere, or start from a diagram template.
          </p>
        </div>
        <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-2 pt-0.5">
          {STARTER_TEMPLATES.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              onClick={() => onInsertTemplate(tpl)}
              className="px-3 py-1.5 rounded-xl border border-black/[0.08] dark:border-white/[0.09] bg-white/90 dark:bg-[#161a23]/90 text-xs font-medium text-[#181B20] dark:text-[#ECEFF4] hover:border-[#2563EB]/45 dark:hover:border-[#60A5FA]/45 hover:bg-white dark:hover:bg-[#1c212c] inline-flex items-center gap-1.5 cursor-pointer shadow-xs transition-colors"
            >
              <Layers className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
              <span>{tpl.label}</span>
            </button>
          ))}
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
  const baseFontSize = isConnector
    ? Math.min(element.fontSize, 20)
    : isShape
      ? Math.min(element.fontSize, 22)
      : element.fontSize;

  const horizPad = element.type === 'diamond' ? Math.max(20, element.width * 0.28) : 20;
  const maxWrapScene = isConnector ? 220 : isShape ? Math.max(24, element.width - horizPad) : Infinity;
  const sampleText = draftText.length > 0 ? draftText : 'Label';
  const measured = measureTextBlock(sampleText, element.fontFamily, baseFontSize, maxWrapScene);

  const editorWidthPx = isConnector
    ? Math.max(76, (measured.width + 14) * zoom)
    : isShape
      ? Math.max(48, maxWrapScene * zoom)
      : Math.max(84, (measured.width + 12) * zoom);
  const editorHeightPx = Math.max(baseFontSize * 1.35 * zoom, measured.height * zoom + (isConnector ? 6 : 2));

  let leftPx = 0;
  let topPx = 0;
  let transform = '';

  if (isConnector) {
    const pt = getConnectorLabelCenter(element);
    const mid = sceneToScreen(pt.x, pt.y);
    leftPx = mid.x;
    topPx = mid.y;
    transform = 'translate(-50%, -50%)';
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
        if (e.key === 'Escape' || ((e.ctrlKey || e.metaKey) && e.key === 'Enter')) {
          e.preventDefault();
          e.stopPropagation();
          onCommit();
        }
      }}
      placeholder={isConnector || isShape ? 'Label...' : 'Type text...'}
      rows={Math.max(1, measured.lines.length)}
      style={{
        left: leftPx,
        top: topPx,
        width: editorWidthPx,
        height: editorHeightPx,
        transform: transform || undefined,
        transformOrigin: isShape || isConnector ? 'center center' : 'top left',
        font: getFontCss(element.fontFamily, baseFontSize * zoom),
        lineHeight: 1.28,
        color: resolveStrokeForTheme(element.strokeColor, isDark),
        textAlign: isConnector || isShape ? 'center' : element.textAlign,
      }}
      className={`absolute z-30 outline-none resize-none overflow-hidden p-0 m-0 ${
        isConnector
          ? 'rounded-md px-1.5 py-0.5 bg-[#f8fafc]/95 dark:bg-[#10131a]/95 ring-1 ring-[#2563EB]/35 dark:ring-[#60A5FA]/35'
          : 'bg-transparent border-0'
      }`}
    />
  );
}
