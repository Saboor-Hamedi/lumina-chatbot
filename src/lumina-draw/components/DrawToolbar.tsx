import { Fragment, memo, type ReactNode, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowRight,
  BookMarked,
  ChevronDown,
  Circle,
  Cloud,
  Database,
  Diamond,
  Eraser,
  Frame,
  Hand,
  ImagePlus,
  Lock,
  LockOpen,
  MessageSquare,
  Minus,
  MousePointer,
  Pencil,
  PenTool,
  Shapes,
  Sparkles,
  Square,
  StickyNote,
  Table2,
  Triangle,
  Type,
} from 'lucide-react';
import { TOOL_LIST } from '../constants/defaults';
import type { FillStyle, StyleConfig, ToolId } from '../types/draw';
import { DrawColorPicker } from './DrawColorPicker';

const ParallelogramIcon = (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M4.2 3.2H14L11.8 12.8H2L4.2 3.2Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
  </svg>
);

const PillIcon = (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <rect x="1.8" y="4.2" width="12.4" height="7.6" rx="3.8" stroke="currentColor" strokeWidth="1.5" />
  </svg>
);

const EXTRA_SHAPE_TOOLS: Array<{ id: ToolId; label: string; hint: string; icon: ReactNode }> = [
  { id: 'triangle', label: 'Triangle', hint: 'Pyramid / Delta', icon: <Triangle className="w-4 h-4" strokeWidth={1.8} /> },
  { id: 'cylinder', label: 'Database', hint: 'Cylinder Store', icon: <Database className="w-4 h-4" strokeWidth={1.8} /> },
  { id: 'parallelogram', label: 'Data I/O', hint: 'Parallelogram', icon: ParallelogramIcon },
  { id: 'pill', label: 'Terminator', hint: 'Pill / Start-End', icon: PillIcon },
  { id: 'cloud', label: 'Cloud', hint: 'Service / Idea', icon: <Cloud className="w-4 h-4" strokeWidth={1.8} /> },
  { id: 'callout', label: 'Callout', hint: 'Speech Bubble', icon: <MessageSquare className="w-4 h-4" strokeWidth={1.8} /> },
  { id: 'table', label: 'Table Grid', hint: 'Editable 3×3', icon: <Table2 className="w-4 h-4" strokeWidth={1.8} /> },
];

const EXTRA_SHAPE_IDS = new Set<ToolId>(EXTRA_SHAPE_TOOLS.map((t) => t.id));

const TOOL_ICONS: Record<ToolId, ReactNode> = {
  hand: <Hand className="w-4 h-4" strokeWidth={1.8} />,
  select: <MousePointer className="w-4 h-4" strokeWidth={1.8} />,
  rectangle: <Square className="w-4 h-4" strokeWidth={1.8} />,
  diamond: <Diamond className="w-4 h-4" strokeWidth={1.8} />,
  ellipse: <Circle className="w-4 h-4" strokeWidth={1.8} />,
  triangle: <Triangle className="w-4 h-4" strokeWidth={1.8} />,
  cylinder: <Database className="w-4 h-4" strokeWidth={1.8} />,
  parallelogram: ParallelogramIcon,
  pill: PillIcon,
  cloud: <Cloud className="w-4 h-4" strokeWidth={1.8} />,
  callout: <MessageSquare className="w-4 h-4" strokeWidth={1.8} />,
  table: <Table2 className="w-4 h-4" strokeWidth={1.8} />,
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
  const [shapesMenuOpen, setShapesMenuOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const shapesBtnRef = useRef<HTMLButtonElement | null>(null);
  const shapesPopoverRef = useRef<HTMLDivElement | null>(null);
  const activeExtra = EXTRA_SHAPE_TOOLS.find((t) => t.id === activeTool) ?? null;

  useEffect(() => {
    if (!shapesMenuOpen) return;
    const btn = shapesBtnRef.current;
    if (btn) {
      const rect = btn.getBoundingClientRect();
      const popW = 248;
      const left = Math.max(8, Math.min(window.innerWidth - popW - 8, rect.left + rect.width / 2 - popW / 2));
      setMenuPos({ top: rect.bottom + 8, left });
    }
    const onPointerDown = (e: PointerEvent) => {
      const t = e.target as Node | null;
      if (shapesBtnRef.current?.contains(t) || shapesPopoverRef.current?.contains(t)) return;
      setShapesMenuOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShapesMenuOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [shapesMenuOpen]);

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

            {tool.id === 'ellipse' && (
              <button
                ref={shapesBtnRef}
                type="button"
                onClick={() => setShapesMenuOpen((v) => !v)}
                data-lumina-tooltip={activeExtra ? `${activeExtra.label} · More Shapes & Table` : 'More Shapes & Table'}
                aria-label="More diagram shapes and table"
                aria-expanded={shapesMenuOpen}
                aria-pressed={EXTRA_SHAPE_IDS.has(activeTool)}
                className={`relative h-8 px-1.5 shrink-0 rounded-lg flex items-center justify-center gap-0.5 transition-[background-color,color,transform] duration-150 active:scale-[0.94] cursor-pointer ${
                  EXTRA_SHAPE_IDS.has(activeTool)
                    ? 'bg-[#2563EB] text-white dark:bg-[#3B82F6] shadow-sm ring-1 ring-inset ring-white/20'
                    : shapesMenuOpen
                      ? 'bg-black/[0.07] dark:bg-white/[0.1] text-[#181B20] dark:text-[#ECEFF4]'
                      : 'text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.05] dark:hover:bg-white/[0.07]'
                }`}
              >
                {activeExtra ? activeExtra.icon : <Shapes className="w-4 h-4" strokeWidth={1.8} />}
                <ChevronDown className="w-2.5 h-2.5 opacity-75" />
              </button>
            )}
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

      {shapesMenuOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={shapesPopoverRef}
            style={{ top: menuPos.top, left: menuPos.left }}
            onPointerDown={(e) => e.stopPropagation()}
            className="fixed z-[9999] w-[248px] p-2 rounded-xl bg-white/98 dark:bg-[#171b25]/98 border border-black/[0.08] dark:border-white/[0.12] shadow-[0_14px_34px_-6px_rgba(15,23,42,0.22)] dark:shadow-[0_16px_38px_-6px_rgba(0,0,0,0.65)] backdrop-blur-xl select-none"
          >
            <div className="px-1.5 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
              Diagram Shapes &amp; Table
            </div>
            <div className="grid grid-cols-2 gap-1">
              {EXTRA_SHAPE_TOOLS.map((item) => {
                const isSelected = activeTool === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelectTool(item.id);
                      setShapesMenuOpen(false);
                    }}
                    className={`flex items-center gap-2 px-2 py-1.5 rounded-lg text-left transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#2563EB] text-white dark:bg-[#3B82F6]'
                        : 'text-[#1E293B] dark:text-[#E2E8F0] hover:bg-black/[0.05] dark:hover:bg-white/[0.07]'
                    }`}
                  >
                    <span className="shrink-0">{item.icon}</span>
                    <span className="min-w-0 leading-tight">
                      <span className="block text-[11px] font-medium truncate">{item.label}</span>
                      <span
                        className={`block text-[9.5px] truncate ${
                          isSelected ? 'text-white/80' : 'text-[#64748B] dark:text-[#94A3B8]'
                        }`}
                      >
                        {item.hint}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
});
