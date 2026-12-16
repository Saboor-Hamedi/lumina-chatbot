import React from 'react';
import { BookOpen, GitBranch } from 'lucide-react';
import { getFontCss, resolveStrokeForTheme } from '../constants/defaults';
import { getConnectorLabelCenter } from '../geometry/arrows';
import { measureTextBlock } from '../geometry/textMetrics';
import { STARTER_TEMPLATES, type DiagramTemplate } from '../templates/starterDiagrams';
import type { DrawElement, Point } from '../types/draw';

interface DrawEmptyStateProps {
  boardName: string;
  onInsertTemplate: (tpl: DiagramTemplate) => void;
  onOpenImportModal: (tab: 'mermaid' | 'papers') => void;
}

export function DrawEmptyState({ boardName, onInsertTemplate, onOpenImportModal }: DrawEmptyStateProps) {
  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center p-6">
      <div className="w-full max-w-xl space-y-5 text-center">
        <div className="space-y-1.5">
          <h2 className="font-display text-xl font-semibold tracking-[-0.02em] text-[#181B20] dark:text-[#ECEFF4]">
            {boardName}
          </h2>
          <p className="text-xs text-[#64748B] dark:text-[#94A3B8] max-w-md mx-auto leading-relaxed">
            Sketch architectures, drop Knowledge Cards from arXiv, or paste Mermaid flows directly into an editable Lumina research canvas.
          </p>
        </div>

        <div className="pointer-events-auto grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-left">
          {STARTER_TEMPLATES.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              onClick={() => onInsertTemplate(tpl)}
              className="group p-3.5 rounded-xl border border-black/[0.08] dark:border-white/[0.09] bg-white/92 dark:bg-[#161a23]/92 hover:border-[#2563EB]/45 dark:hover:border-[#60A5FA]/45 hover:bg-white dark:hover:bg-[#1b202b] transition-colors cursor-pointer space-y-1"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-xs font-semibold text-[#181B20] dark:text-[#ECEFF4] group-hover:text-[#2563EB] dark:group-hover:text-[#60A5FA] transition-colors">
                  {tpl.label}
                </span>
                <span className="text-[10.5px] font-mono text-[#64748B] dark:text-[#94A3B8] shrink-0">
                  {tpl.category}
                </span>
              </div>
              <p className="text-[11.5px] text-[#64748B] dark:text-[#94A3B8] leading-snug">
                {tpl.description}
              </p>
            </button>
          ))}
        </div>

        <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-4 text-xs text-[#475569] dark:text-[#94A3B8]">
          <button
            type="button"
            onClick={() => onOpenImportModal('mermaid')}
            className="inline-flex items-center gap-1.5 hover:text-[#2563EB] dark:hover:text-[#60A5FA] font-medium cursor-pointer transition-colors"
          >
            <GitBranch className="w-3.5 h-3.5" />
            <span>Build from Mermaid or quick flow</span>
          </button>
          <span aria-hidden="true" className="text-black/15 dark:text-white/15">·</span>
          <button
            type="button"
            onClick={() => onOpenImportModal('papers')}
            className="inline-flex items-center gap-1.5 hover:text-[#2563EB] dark:hover:text-[#60A5FA] font-medium cursor-pointer transition-colors"
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Insert paper from Lumina / arXiv</span>
          </button>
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
        if (e.key === 'Escape' || ((e.ctrlKey || e.metaKey) && e.key === 'Enter')) {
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
              : isConnector || isShape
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
          ? 'rounded-md px-1.5 py-0.5 bg-[#f8fafc]/95 dark:bg-[#10131a]/95 ring-1 ring-[#2563EB]/35 dark:ring-[#60A5FA]/35'
          : 'bg-transparent border-0'
      }`}
    />
  );
}
