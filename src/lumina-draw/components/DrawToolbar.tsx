import { memo, type ReactNode, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowRight,
  BookMarked,
  Box,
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
  Plus,
  Shapes,
  Sparkles,
  Square,
  StickyNote,
  Table2,
  Triangle,
  Type,
} from 'lucide-react';
import type { FillStyle, StyleConfig, ToolId } from '../types/draw';
import { DrawColorPicker } from './DrawColorPicker';

const ParallelogramIcon = (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path
      d="M4.2 3.2H14L11.8 12.8H2L4.2 3.2Z"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinejoin="round"
    />
  </svg>
);

const PillIcon = (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <rect
      x="1.8"
      y="4.2"
      width="12.4"
      height="7.6"
      rx="3.8"
      stroke="currentColor"
      strokeWidth="1.5"
    />
  </svg>
);

interface PrimaryToolDef {
  id: ToolId;
  label: string;
  shortcut: string;
  icon: ReactNode;
}

const PRIMARY_NAV_TOOLS: PrimaryToolDef[] = [
  { id: 'hand', label: 'Hand (Pan)', shortcut: 'H', icon: <Hand className="w-4 h-4" strokeWidth={1.8} /> },
  { id: 'select', label: 'Selection', shortcut: 'V', icon: <MousePointer className="w-4 h-4" strokeWidth={1.8} /> },
];

const PRIMARY_DRAW_TOOLS: PrimaryToolDef[] = [
  { id: 'arrow', label: 'Arrow', shortcut: 'A', icon: <ArrowRight className="w-4 h-4" strokeWidth={1.8} /> },
  { id: 'line', label: 'Line', shortcut: 'L', icon: <Minus className="w-4 h-4" strokeWidth={1.8} /> },
  { id: 'freedraw', label: 'Calligraphy Ink', shortcut: 'P', icon: <Pencil className="w-4 h-4" strokeWidth={1.8} /> },
  { id: 'text', label: 'Text', shortcut: 'T', icon: <Type className="w-4 h-4" strokeWidth={1.8} /> },
  { id: 'eraser', label: 'Eraser', shortcut: 'E', icon: <Eraser className="w-4 h-4" strokeWidth={1.8} /> },
];

const EXTRA_SHAPE_TOOLS: Array<{ id: ToolId; label: string; hint: string; icon: ReactNode }> = [
  { id: 'diamond', label: 'Diamond', hint: 'Decision (D)', icon: <Diamond className="w-4 h-4" strokeWidth={1.8} /> },
  { id: 'triangle', label: 'Triangle', hint: 'Pyramid / Delta', icon: <Triangle className="w-4 h-4" strokeWidth={1.8} /> },
  { id: 'cylinder', label: 'Database', hint: 'Cylinder Store', icon: <Database className="w-4 h-4" strokeWidth={1.8} /> },
  { id: 'parallelogram', label: 'Data I/O', hint: 'Parallelogram', icon: ParallelogramIcon },
  { id: 'pill', label: 'Terminator', hint: 'Pill / Start-End', icon: PillIcon },
  { id: 'cloud', label: 'Cloud', hint: 'Service / Idea', icon: <Cloud className="w-4 h-4" strokeWidth={1.8} /> },
  { id: 'callout', label: 'Callout', hint: 'Speech Bubble', icon: <MessageSquare className="w-4 h-4" strokeWidth={1.8} /> },
  { id: 'table', label: 'Table Grid', hint: 'Editable 3×3', icon: <Table2 className="w-4 h-4" strokeWidth={1.8} /> },
];

const INSERT_EXTRA_TOOLS: Array<{ id: ToolId; label: string; shortcut: string; icon: ReactNode }> = [
  { id: 'frame', label: 'Section Frame', shortcut: 'F', icon: <Frame className="w-4 h-4" strokeWidth={1.8} /> },
  { id: 'sticky', label: 'Sticky Note', shortcut: 'N', icon: <StickyNote className="w-4 h-4" strokeWidth={1.8} /> },
  { id: 'card', label: 'Knowledge Card', shortcut: 'C', icon: <BookMarked className="w-4 h-4" strokeWidth={1.8} /> },
  { id: 'laser', label: 'Laser Pointer', shortcut: 'K', icon: <Sparkles className="w-4 h-4" strokeWidth={1.8} /> },
];

const EXTRA_SHAPE_IDS = new Set<ToolId>(EXTRA_SHAPE_TOOLS.map((t) => t.id));
const INSERT_TOOL_IDS = new Set<ToolId>(INSERT_EXTRA_TOOLS.map((t) => t.id));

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
  onOpen3DStudio?: () => void;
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
  onOpen3DStudio,
}: DrawToolbarProps) {
  const [openMenu, setOpenMenu] = useState<'shapes' | 'insert' | null>(null);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const shapesBtnRef = useRef<HTMLButtonElement | null>(null);
  const insertBtnRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const activeExtraShape = EXTRA_SHAPE_TOOLS.find((t) => t.id === activeTool) ?? null;
  const activeInsertTool = INSERT_EXTRA_TOOLS.find((t) => t.id === activeTool) ?? null;

  useEffect(() => {
    if (!openMenu) return;
    const btn = openMenu === 'shapes' ? shapesBtnRef.current : insertBtnRef.current;
    if (btn) {
      const rect = btn.getBoundingClientRect();
      const popW = openMenu === 'shapes' ? 248 : 216;
      const left = Math.max(
        8,
        Math.min(window.innerWidth - popW - 8, rect.left + rect.width / 2 - popW / 2)
      );
      setMenuPos({ top: rect.bottom + 8, left });
    }
    const onPointerDown = (e: PointerEvent) => {
      const t = e.target as Node | null;
      if (
        shapesBtnRef.current?.contains(t) ||
        insertBtnRef.current?.contains(t) ||
        popoverRef.current?.contains(t)
      ) {
        return;
      }
      setOpenMenu(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [openMenu]);

  const renderToolBtn = (tool: PrimaryToolDef) => {
    const isActive = activeTool === tool.id;
    return (
      <button
        key={tool.id}
        type="button"
        onClick={() => onSelectTool(tool.id)}
        data-lumina-tooltip={tool.label}
        data-tooltip-shortcut={tool.shortcut}
        aria-label={tool.label}
        aria-pressed={isActive}
        className={`relative w-8 h-8 shrink-0 rounded-[9px] flex items-center justify-center transition-[background-color,color,transform] duration-150 active:scale-[0.94] cursor-pointer ${
          isActive
            ? 'bg-[#2563EB] text-white dark:bg-[#3B82F6] shadow-xs ring-1 ring-inset ring-white/20'
            : 'text-[#475569] dark:text-[#CBD5E1] hover:text-[#181B20] dark:hover:text-[#F3F5FA] hover:bg-black/[0.05] dark:hover:bg-white/[0.07]'
        }`}
      >
        {tool.icon}
      </button>
    );
  };

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      className="pointer-events-auto lumina-popover flex items-center gap-0.5 px-1.5 py-1 rounded-[14px] select-none overflow-x-auto touch-pan-x max-w-full [scrollbar-width:none] opacity-100"
      role="toolbar"
      aria-label="Drawing tools"
    >
      {PRIMARY_NAV_TOOLS.map(renderToolBtn)}

      <div className="w-px h-5 shrink-0 bg-black/[0.08] dark:bg-white/[0.08] mx-0.5" />

      {renderToolBtn({
        id: 'rectangle',
        label: 'Rectangle',
        shortcut: 'R',
        icon: <Square className="w-4 h-4" strokeWidth={1.8} />,
      })}
      {renderToolBtn({
        id: 'ellipse',
        label: 'Ellipse',
        shortcut: 'O',
        icon: <Circle className="w-4 h-4" strokeWidth={1.8} />,
      })}

      {/* Compact Shapes & Table Flyout */}
      <button
        ref={shapesBtnRef}
        type="button"
        onClick={() => setOpenMenu((m) => (m === 'shapes' ? null : 'shapes'))}
        data-lumina-tooltip={
          activeExtraShape ? `${activeExtraShape.label} · Shapes & Table` : 'More Shapes & Table'
        }
        aria-label="More diagram shapes and table"
        aria-expanded={openMenu === 'shapes'}
        aria-pressed={EXTRA_SHAPE_IDS.has(activeTool)}
        className={`relative h-8 px-1.5 shrink-0 rounded-lg flex items-center justify-center gap-0.5 transition-[background-color,color,transform] duration-150 active:scale-[0.94] cursor-pointer ${
          EXTRA_SHAPE_IDS.has(activeTool)
            ? 'bg-[#2563EB] text-white dark:bg-[#3B82F6] shadow-sm ring-1 ring-inset ring-white/20'
            : openMenu === 'shapes'
              ? 'bg-black/[0.07] dark:bg-white/[0.1] text-[#181B20] dark:text-[#ECEFF4]'
              : 'text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.05] dark:hover:bg-white/[0.07]'
        }`}
      >
        {activeExtraShape ? activeExtraShape.icon : <Shapes className="w-4 h-4" strokeWidth={1.8} />}
        <ChevronDown className="w-2.5 h-2.5 opacity-75" />
      </button>

      <div className="w-px h-5 shrink-0 bg-black/[0.08] dark:bg-white/[0.08] mx-0.5" />

      {PRIMARY_DRAW_TOOLS.map(renderToolBtn)}

      {/* Compact Insert & More Flyout (Frames, Notes, Cards, Image, Laser, Tool Lock, Palm Rejection) */}
      <button
        ref={insertBtnRef}
        type="button"
        onClick={() => setOpenMenu((m) => (m === 'insert' ? null : 'insert'))}
        data-lumina-tooltip={
          activeInsertTool
            ? `${activeInsertTool.label} · Insert & More`
            : 'Insert Frame, Note, Card, Image & Options'
        }
        aria-label="Insert elements and tool options"
        aria-expanded={openMenu === 'insert'}
        aria-pressed={INSERT_TOOL_IDS.has(activeTool)}
        className={`relative h-8 px-1.5 shrink-0 rounded-lg flex items-center justify-center gap-0.5 transition-[background-color,color,transform] duration-150 active:scale-[0.94] cursor-pointer ${
          INSERT_TOOL_IDS.has(activeTool)
            ? 'bg-[#2563EB] text-white dark:bg-[#3B82F6] shadow-sm ring-1 ring-inset ring-white/20'
            : openMenu === 'insert'
              ? 'bg-black/[0.07] dark:bg-white/[0.1] text-[#181B20] dark:text-[#ECEFF4]'
              : 'text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.05] dark:hover:bg-white/[0.07]'
        }`}
      >
        {activeInsertTool ? activeInsertTool.icon : <Plus className="w-4 h-4" strokeWidth={2} />}
        <ChevronDown className="w-2.5 h-2.5 opacity-75" />
        {(toolLocked || penOnlyDraw) && !INSERT_TOOL_IDS.has(activeTool) && (
          <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-[#2563EB] dark:bg-[#60A5FA]" />
        )}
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

      {openMenu === 'shapes' &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverRef}
            data-placement="bottom"
            style={{ top: menuPos.top, left: menuPos.left }}
            onPointerDown={(e) => e.stopPropagation()}
            className="lumina-select-menu lumina-popover fixed z-[9999] w-[248px] p-2 rounded-[13px] select-none"
          >
            <div className="px-1.5 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.07em] text-[#8A92A2] dark:text-[#667084]">
              Shapes &amp; Table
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
                      setOpenMenu(null);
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

      {openMenu === 'insert' &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverRef}
            data-placement="bottom"
            style={{ top: menuPos.top, left: menuPos.left }}
            onPointerDown={(e) => e.stopPropagation()}
            className="lumina-select-menu lumina-popover fixed z-[9999] w-[216px] p-1.5 rounded-[13px] select-none space-y-0.5"
          >
            {INSERT_EXTRA_TOOLS.map((item) => {
              const isSelected = activeTool === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onSelectTool(item.id);
                    setOpenMenu(null);
                  }}
                  className={`w-full px-2 py-1.5 rounded-lg flex items-center justify-between text-xs cursor-pointer transition-colors ${
                    isSelected
                      ? 'bg-[#2563EB] text-white dark:bg-[#3B82F6]'
                      : 'text-[#1E293B] dark:text-[#E2E8F0] hover:bg-black/[0.05] dark:hover:bg-white/[0.07]'
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    {item.icon}
                    <span>{item.label}</span>
                  </span>
                  <kbd
                    className={`text-[10px] font-mono ${
                      isSelected ? 'text-white/80' : 'text-[#64748B]'
                    }`}
                  >
                    {item.shortcut}
                  </kbd>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => {
                setOpenMenu(null);
                onInsertImage();
              }}
              className="w-full px-2 py-1.5 rounded-lg flex items-center justify-between text-xs text-[#1E293B] dark:text-[#E2E8F0] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer transition-colors"
            >
              <span className="inline-flex items-center gap-2">
                <ImagePlus className="w-4 h-4 text-[#64748B]" strokeWidth={1.8} />
                <span>Insert Image</span>
              </span>
            </button>
            {onOpen3DStudio && (
              <button
                type="button"
                onClick={() => {
                  setOpenMenu(null);
                  onOpen3DStudio();
                }}
                className="w-full px-2 py-1.5 rounded-lg flex items-center justify-between text-xs text-[#1E293B] dark:text-[#E2E8F0] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer transition-colors"
              >
                <span className="inline-flex items-center gap-2">
                  <Box className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA]" strokeWidth={1.8} />
                  <span>3D Logo &amp; Text Studio</span>
                </span>
              </button>
            )}
            <div className="my-1 border-t border-black/[0.06] dark:border-white/[0.08]" />
            <button
              type="button"
              onClick={onToggleLock}
              className="w-full px-2 py-1.5 rounded-lg flex items-center justify-between text-xs text-[#1E293B] dark:text-[#E2E8F0] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer transition-colors"
            >
              <span className="inline-flex items-center gap-2">
                {toolLocked ? (
                  <Lock className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                ) : (
                  <LockOpen className="w-3.5 h-3.5 text-[#64748B]" />
                )}
                <span>Keep tool active</span>
              </span>
              <span className="text-[10px] font-mono text-[#64748B]">{toolLocked ? 'On' : 'Q'}</span>
            </button>
            <button
              type="button"
              onClick={onTogglePenOnly}
              className="w-full px-2 py-1.5 rounded-lg flex items-center justify-between text-xs text-[#1E293B] dark:text-[#E2E8F0] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer transition-colors"
            >
              <span className="inline-flex items-center gap-2">
                <PenTool
                  className={`w-3.5 h-3.5 ${
                    penOnlyDraw ? 'text-[#2563EB] dark:text-[#60A5FA]' : 'text-[#64748B]'
                  }`}
                />
                <span>Stylus palm rejection</span>
              </span>
              <span className="text-[10px] font-mono text-[#64748B]">
                {penOnlyDraw ? 'On' : 'Off'}
              </span>
            </button>
          </div>,
          document.body
        )}
    </div>
  );
});
