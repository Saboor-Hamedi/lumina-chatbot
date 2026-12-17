import { Fragment, memo, type ReactNode } from 'react';
import {
  ArrowRight,
  BookMarked,
  Circle,
  Diamond,
  Eraser,
  Frame,
  Hand,
  ImagePlus,
  Lock,
  LockOpen,
  Minus,
  MousePointer,
  Pencil,
  PenTool,
  Sparkles,
  Square,
  StickyNote,
  Type,
} from 'lucide-react';
import { TOOL_LIST } from '../constants/defaults';
import type { FillStyle, StyleConfig, ToolId } from '../types/draw';
import { DrawColorPicker } from './DrawColorPicker';

const TOOL_ICONS: Record<ToolId, ReactNode> = {
  hand: <Hand className="w-4 h-4" strokeWidth={1.8} />,
  select: <MousePointer className="w-4 h-4" strokeWidth={1.8} />,
  rectangle: <Square className="w-4 h-4" strokeWidth={1.8} />,
  diamond: <Diamond className="w-4 h-4" strokeWidth={1.8} />,
  ellipse: <Circle className="w-4 h-4" strokeWidth={1.8} />,
  arrow: <ArrowRight className="w-4 h-4" strokeWidth={1.8} />,
  line: <Minus className="w-4 h-4" strokeWidth={1.8} />,
  frame: <Frame className="w-4 h-4" strokeWidth={1.8} />,
  sticky: <StickyNote className="w-4 h-4" strokeWidth={1.8} />,
  card: <BookMarked className="w-4 h-4" strokeWidth={1.8} />,
  freedraw: <Pencil className="w-4 h-4" strokeWidth={1.8} />,
  text: <Type className="w-4 h-4" strokeWidth={1.8} />,
  eraser: <Eraser className="w-4 h-4" strokeWidth={1.8} />,
  laser: <Sparkles className="w-4 h-4" strokeWidth={1.8} />,
};

interface DrawToolbarProps {
  activeTool: ToolId;
  toolLocked: boolean;
  penOnlyDraw: boolean;
  zenMode?: boolean;
  isDark?: boolean;
  strokeColor?: string;
  backgroundColor?: string;
  fillStyle?: FillStyle;
  onChangeStyle?: (patch: Partial<StyleConfig>) => void;
  onSelectTool: (tool: ToolId) => void;
  onToggleLock: () => void;
  onTogglePenOnly: () => void;
  onInsertImage: () => void;
}

export const DrawToolbar = memo(function DrawToolbar({
  activeTool,
  toolLocked,
  penOnlyDraw,
  isDark = false,
  strokeColor = '#181b20',
  backgroundColor = 'transparent',
  fillStyle = 'tint',
  onChangeStyle,
  onSelectTool,
  onToggleLock,
  onTogglePenOnly,
  onInsertImage,
}: DrawToolbarProps) {
  return (
    <div
      className="pointer-events-auto flex items-center gap-0.5 px-1.5 py-1 rounded-2xl bg-white/95 dark:bg-[#161a23]/95 border border-black/[0.08] dark:border-white/[0.1] shadow-[0_10px_28px_-8px_rgba(15,23,42,0.14),0_2px_6px_-1px_rgba(15,23,42,0.05)] dark:shadow-[0_12px_32px_-8px_rgba(0,0,0,0.58)] backdrop-blur-md select-none overflow-x-auto max-w-full [scrollbar-width:none] opacity-100"
      role="toolbar"
      aria-label="Drawing tools"
    >
      <button
        type="button"
        onClick={onToggleLock}
        data-lumina-tooltip={toolLocked ? 'Unlock active tool' : 'Keep selected tool active after drawing'}
        data-tooltip-shortcut="Q"
        aria-label="Keep selected tool active"
        aria-pressed={toolLocked}
        className={`w-8 h-8 shrink-0 rounded-lg flex items-center justify-center transition-[background-color,color,transform] duration-150 active:scale-[0.94] cursor-pointer ${
          toolLocked
            ? 'bg-[#2563EB]/14 text-[#2563EB] dark:bg-[#60A5FA]/18 dark:text-[#60A5FA]'
            : 'text-[#64748B] dark:text-[#94A3B8] hover:bg-black/[0.05] dark:hover:bg-white/[0.06] hover:text-[#181B20] dark:hover:text-[#ECEFF4]'
        }`}
      >
        {toolLocked ? <Lock className="w-3.5 h-3.5" /> : <LockOpen className="w-3.5 h-3.5" />}
      </button>

      <div className="w-px h-5 shrink-0 bg-black/[0.08] dark:bg-white/[0.08] mx-0.5" />

      {TOOL_LIST.map((tool, idx) => {
        const isActive = activeTool === tool.id;
        const prevGroup = idx > 0 ? TOOL_LIST[idx - 1].group : tool.group;
        const showDivider = idx > 0 && prevGroup !== tool.group && (tool.group === 'lumina' || prevGroup === 'lumina');
        return (
          <Fragment key={tool.id}>
            {showDivider && (
              <div className="w-px h-5 shrink-0 bg-black/[0.08] dark:bg-white/[0.08] mx-0.5" />
            )}
            <button
              type="button"
              onClick={() => onSelectTool(tool.id)}
              data-lumina-tooltip={tool.label}
              data-tooltip-shortcut={tool.numericKey ? `${tool.numericKey} / ${tool.shortcut}` : tool.shortcut}
              aria-label={tool.label}
              aria-pressed={isActive}
              className={`relative w-8 h-8 shrink-0 rounded-lg flex items-center justify-center transition-[background-color,color,transform] duration-150 active:scale-[0.94] cursor-pointer ${
                isActive
                  ? 'bg-[#2563EB] text-white dark:bg-[#3B82F6] shadow-sm ring-1 ring-inset ring-white/20'
                  : tool.group === 'lumina'
                    ? 'text-[#2563EB] dark:text-[#60A5FA] hover:bg-[#2563EB]/[0.08] dark:hover:bg-[#60A5FA]/[0.12]'
                    : 'text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.05] dark:hover:bg-white/[0.07]'
              }`}
            >
              {TOOL_ICONS[tool.id]}
              <span
                className={`absolute bottom-0.5 right-0.5 text-[8.5px] leading-none font-mono ${
                  isActive ? 'text-white/85' : 'text-[#94A3B8] dark:text-[#64748B]'
                }`}
              >
                {tool.numericKey ?? tool.shortcut}
              </span>
            </button>
          </Fragment>
        );
      })}

      <div className="w-px h-5 shrink-0 bg-black/[0.08] dark:bg-white/[0.08] mx-0.5" />

      <button
        type="button"
        onClick={onInsertImage}
        data-lumina-tooltip="Insert image (or paste/drop PNG, JPG, SVG)"
        aria-label="Insert image"
        className="w-8 h-8 shrink-0 rounded-lg flex items-center justify-center text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer transition-[background-color,color,transform] duration-150 active:scale-[0.94]"
      >
        <ImagePlus className="w-4 h-4" strokeWidth={1.8} />
      </button>

      <button
        type="button"
        onClick={onTogglePenOnly}
        data-lumina-tooltip={
          penOnlyDraw
            ? 'Palm Rejection ON: Stylus draws, fingers pan & pinch'
            : 'Touch & Stylus both draw (click for Stylus-only palm rejection)'
        }
        aria-label="Toggle stylus palm rejection"
        aria-pressed={penOnlyDraw}
        className={`w-8 h-8 shrink-0 rounded-lg flex items-center justify-center transition-[background-color,color,transform] duration-150 active:scale-[0.94] cursor-pointer ${
          penOnlyDraw
            ? 'bg-[#2563EB]/14 text-[#2563EB] dark:bg-[#60A5FA]/18 dark:text-[#60A5FA]'
            : 'text-[#64748B] dark:text-[#94A3B8] hover:bg-black/[0.05] dark:hover:bg-white/[0.06]'
        }`}
      >
        <PenTool className="w-3.5 h-3.5" strokeWidth={1.8} />
      </button>

      {onChangeStyle && (
        <>
          <div className="w-px h-5 shrink-0 bg-black/[0.08] dark:bg-white/[0.08] mx-0.5" />
          <DrawColorPicker
            mode="stroke"
            variant="icon"
            value={strokeColor}
            isDark={isDark}
            onChange={(hex) => onChangeStyle({ strokeColor: hex })}
            className="w-8 h-8"
          />
          <DrawColorPicker
            mode="fill"
            variant="icon"
            value={backgroundColor}
            isDark={isDark}
            fillStyle={fillStyle}
            showFillStyles
            onChangeFillStyle={(fill) => onChangeStyle({ fillStyle: fill })}
            onChange={(color, meta) => {
              const patch: Partial<StyleConfig> = { backgroundColor: color };
              if (
                (meta?.kind === 'solid' || meta?.kind === 'custom') &&
                backgroundColor === 'transparent' &&
                fillStyle === 'tint'
              ) {
                patch.fillStyle = 'solid';
              }
              onChangeStyle(patch);
            }}
            className="h-8"
          />
        </>
      )}
    </div>
  );
});
