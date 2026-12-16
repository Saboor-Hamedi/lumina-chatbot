import React from 'react';
import { Layers } from 'lucide-react';
import { getFontCss, resolveStrokeForTheme } from '../constants/defaults';
import { STARTER_TEMPLATES, type DiagramTemplate } from '../templates/starterDiagrams';
import type { DrawElement } from '../types/draw';

interface DrawEmptyStateProps {
  boardName: string;
  onInsertTemplate: (tpl: DiagramTemplate) => void;
}

export function DrawEmptyState({ boardName, onInsertTemplate }: DrawEmptyStateProps) {
  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center p-6 text-center">
      <div className="max-w-md space-y-3">
        <h2 className="font-display text-lg font-semibold text-[#181B20]/75 dark:text-[#ECEFF4]/75">
          {boardName}
        </h2>
        <p className="text-xs text-[#64748B] dark:text-[#94A3B8] leading-relaxed">
          Draw with mouse, touchscreen, or stylus. Two-finger pinch zooms &amp; pans, drag or paste images anywhere, or start from a template.
        </p>
        <div className="pointer-events-auto flex items-center justify-center gap-2 pt-1">
          {STARTER_TEMPLATES.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              onClick={() => onInsertTemplate(tpl)}
              className="px-3 py-1.5 rounded-lg border border-black/[0.09] dark:border-white/[0.1] bg-white/90 dark:bg-[#191d26]/90 text-xs font-medium text-[#181B20] dark:text-[#ECEFF4] hover:border-[#2563EB]/40 dark:hover:border-[#60A5FA]/40 inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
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
  screenPos: { x: number; y: number };
  zoom: number;
  isDark: boolean;
  draftText: string;
  textAreaRef: React.RefObject<HTMLTextAreaElement | null>;
  onChange: (val: string) => void;
  onCommit: () => void;
}

export function DrawTextOverlay({
  element,
  screenPos,
  zoom,
  isDark,
  draftText,
  textAreaRef,
  onChange,
  onCommit,
}: DrawTextOverlayProps) {
  return (
    <textarea
      ref={textAreaRef}
      value={draftText}
      onChange={(e) => onChange(e.target.value)}
      onBlur={onCommit}
      onKeyDown={(e) => {
        if (e.key === 'Escape' || ((e.ctrlKey || e.metaKey) && e.key === 'Enter')) {
          e.preventDefault();
          onCommit();
        }
      }}
      placeholder="Type..."
      style={{
        left: screenPos.x,
        top: screenPos.y,
        width: Math.max(120, element.width * zoom),
        height: Math.max(36, element.height * zoom),
        font: getFontCss(
          element.fontFamily,
          (element.type === 'text' ? element.fontSize : Math.min(element.fontSize, 22)) * zoom
        ),
        color: resolveStrokeForTheme(element.strokeColor, isDark),
        textAlign: element.type === 'text' ? element.textAlign : 'center',
      }}
      className="absolute z-30 bg-transparent outline-none border border-dashed border-[#2563EB]/60 dark:border-[#60A5FA]/60 rounded px-1 resize-none overflow-hidden leading-[1.28]"
    />
  );
}
