import React, { memo, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BookOpen,
  Box,
  Code2,
  Eraser,
  FileText,
  Film,
  GitCompare,
  Image as ImageIcon,
  Lightbulb,
  PenTool,
  Presentation,
  ShieldAlert,
  Sparkles,
  Workflow,
} from 'lucide-react';
import type { PaperRecord } from '../types/lumina';
import type { VaultFileEntry } from '../types/vault';
import type { SlideVaultSummary } from '../lumina-slides/slideTypes';

export interface SlashCommandDef {
  id: string;
  command: string;
  label: string;
  description: string;
  template: string;
  icon: React.ReactNode;
  action?: 'clear';
}

export const SLASH_COMMANDS: SlashCommandDef[] = [
  {
    id: 'image',
    command: '/image',
    label: 'Generate image',
    description: 'Create high-res artwork or photorealistic images with any AI model',
    template: '/image ',
    icon: <ImageIcon className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />,
  },
  {
    id: 'gif',
    command: '/gif',
    label: 'Generate animated GIF',
    description: 'Direct a seamless looping GIF89a animation with 1-click .gif download',
    template: '/gif ',
    icon: <Sparkles className="w-3.5 h-3.5 text-fuchsia-600 dark:text-fuchsia-400" />,
  },
  {
    id: 'video',
    command: '/video',
    label: 'Generate motion video',
    description: 'Direct a cinematic video clip with timeline playback, WebM & GIF export',
    template: '/video ',
    icon: <Film className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />,
  },
  {
    id: 'diagram',
    command: '/diagram',
    label: 'Architecture diagram',
    description: 'Generate an editable Mermaid diagram ready for Canvas',
    template: 'Create a clear Mermaid architecture diagram (```mermaid) for: ',
    icon: <Workflow className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />,
  },
  {
    id: 'summarize',
    command: '/summarize',
    label: 'Executive summary',
    description: 'Distill key takeaways, core insights, and next steps',
    template: 'Summarize the key insights, core trade-offs, and actionable next steps for: ',
    icon: <Sparkles className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />,
  },
  {
    id: 'compare',
    command: '/compare',
    label: 'Compare & trade-offs',
    description: 'Structured side-by-side comparison table with recommendations',
    template: 'Compare the following in a concise Markdown table with pros, cons, and when to choose each: ',
    icon: <GitCompare className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />,
  },
  {
    id: 'explain',
    command: '/explain',
    label: 'Deep explanation',
    description: 'Step-by-step mental model with a concrete example',
    template: 'Explain step-by-step with a clear mental model and a concrete example: ',
    icon: <Lightbulb className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />,
  },
  {
    id: 'critique',
    command: '/critique',
    label: 'Technical critique',
    description: 'Find blind spots, edge cases, and high-impact improvements',
    template: 'Critique the following for blind spots, failure modes, and high-leverage improvements: ',
    icon: <ShieldAlert className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />,
  },
  {
    id: 'sql',
    command: '/sql',
    label: 'Analytical SQL',
    description: 'Write a clean DuckDB / PostgreSQL query block',
    template: 'Write a clean, well-indexed SQL query (```sql) to answer: ',
    icon: <Code2 className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />,
  },
  {
    id: 'clear',
    command: '/clear',
    label: 'Clear composer',
    description: 'Reset current draft and remove attached context chips',
    template: '',
    icon: <Eraser className="w-3.5 h-3.5 text-[#64748B] dark:text-[#94A3B8]" />,
    action: 'clear',
  },
];

export type ComposerQuickItem =
  | { kind: 'slash'; command: SlashCommandDef }
  | { kind: 'ppt'; deck: SlideVaultSummary }
  | { kind: 'canvas'; file: VaultFileEntry }
  | { kind: 'paper'; paper: PaperRecord };

/**
 * Pure local parser that distills a saved .canvas / .lumina.json drawing into a
 * concise, LLM-friendly architecture summary (zero tokens spent until sent).
 */
export function summarizeVaultCanvasJson(displayName: string, rawJson: string): string {
  try {
    const parsed = JSON.parse(rawJson) as Record<string, unknown>;
    const rawElements: Array<Record<string, unknown>> = Array.isArray(parsed.elements)
      ? (parsed.elements as Array<Record<string, unknown>>)
      : Array.isArray((parsed.board as Record<string, unknown> | undefined)?.elements)
        ? ((parsed.board as Record<string, unknown>).elements as Array<Record<string, unknown>>)
        : [];

    const nodes: Array<{ id: string; type: string; label: string }> = [];
    const edges: Array<{ from?: string; to?: string; label?: string }> = [];
    const frames: string[] = [];
    const labelById = new Map<string, string>();

    for (const el of rawElements) {
      if (!el || typeof el !== 'object') continue;
      const type = String(el.type || 'shape');
      const id = String(el.id || '');
      const text = typeof el.text === 'string' ? el.text.trim() : '';
      const title = typeof el.title === 'string' ? el.title.trim() : '';
      const label = text || title;

      if (type === 'frame') {
        if (label) frames.push(label);
        if (id && label) labelById.set(id, label);
        continue;
      }

      if (type === 'arrow' || type === 'line') {
        const startBinding = el.startBinding as { elementId?: string } | undefined;
        const endBinding = el.endBinding as { elementId?: string } | undefined;
        edges.push({
          from: startBinding?.elementId,
          to: endBinding?.elementId,
          label: label || undefined,
        });
        continue;
      }

      if (label) {
        if (id) labelById.set(id, label);
        nodes.push({ id, type, label: label.replace(/\s+/g, ' ').slice(0, 140) });
      }
    }

    const lines: string[] = [
      `# Canvas: ${displayName}`,
      `Elements: ${rawElements.length} total · ${nodes.length} labeled nodes · ${edges.length} connectors`,
    ];

    if (frames.length > 0) {
      lines.push('', '## Frames / Sections', ...frames.slice(0, 20).map((f) => `- ${f}`));
    }

    if (nodes.length > 0) {
      lines.push(
        '',
        '## Nodes & Notes',
        ...nodes.slice(0, 45).map((n) => `- [${n.type}] ${n.label}`)
      );
    }

    const resolvedEdges = edges
      .map((e) => {
        const src = e.from ? labelById.get(e.from) : undefined;
        const dst = e.to ? labelById.get(e.to) : undefined;
        if (!src && !dst) return null;
        const rel = e.label ? ` --(${e.label})--> ` : ' --> ';
        return `- ${src || 'Node'}${rel}${dst || 'Node'}`;
      })
      .filter(Boolean) as string[];

    if (resolvedEdges.length > 0) {
      lines.push('', '## Connections', ...resolvedEdges.slice(0, 40));
    }

    return lines.join('\n');
  } catch {
    return `# Canvas: ${displayName}\n\n${rawJson.slice(0, 2000)}`;
  }
}

export function formatPaperContextBlock(paper: PaperRecord): string {
  const meta = [
    paper.arxivId ? `arXiv: ${paper.arxivId}` : null,
    paper.publishedAt ? `Published: ${paper.publishedAt}` : null,
    paper.authors ? `Authors: ${paper.authors}` : null,
    paper.faculty ? `Field: ${paper.faculty}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return [
    `# Paper: ${paper.title}`,
    meta,
    paper.abstract ? `\n## Abstract\n${paper.abstract.trim()}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

interface ComposerQuickMenuProps {
  open: boolean;
  mode: 'slash' | 'mention';
  query: string;
  items: ComposerQuickItem[];
  activeIndex: number;
  anchorRef: React.RefObject<HTMLFormElement | null>;
  onHoverIndex: (index: number) => void;
  onSelect: (item: ComposerQuickItem) => void;
  onClose: () => void;
}

export const ComposerQuickMenu = memo(function ComposerQuickMenu({
  open,
  mode,
  query,
  items,
  activeIndex,
  anchorRef,
  onHoverIndex,
  onSelect,
  onClose,
}: ComposerQuickMenuProps) {
  const [style, setStyle] = useState<React.CSSProperties>({});
  const listRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useLayoutEffect(() => {
    if (!open) return;
    const sync = () => {
      const rect = anchorRef.current?.getBoundingClientRect();
      if (!rect) return;
      const width = Math.min(440, Math.max(280, rect.width));
      const left = Math.max(10, Math.min(Math.round(rect.left), window.innerWidth - width - 10));
      const bottom = Math.max(12, Math.round(window.innerHeight - rect.top + 8));
      setStyle({
        position: 'fixed',
        left,
        bottom,
        width,
        zIndex: 9997,
      });
    };
    sync();
    window.addEventListener('resize', sync);
    return () => window.removeEventListener('resize', sync);
  }, [open, anchorRef]);

  useLayoutEffect(() => {
    const el = itemRefs.current[activeIndex];
    const container = listRef.current;
    if (!el || !container) return;
    const top = el.offsetTop;
    const bottom = top + el.offsetHeight;
    if (top < container.scrollTop) {
      container.scrollTop = Math.max(0, top - 6);
    } else if (bottom > container.scrollTop + container.clientHeight) {
      container.scrollTop = bottom - container.clientHeight + 6;
    }
  }, [activeIndex]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      style={style}
      onMouseDown={(e) => e.preventDefault()}
      role="listbox"
      aria-label={mode === 'slash' ? 'Slash commands' : 'Workspace context mentions'}
      className="lumina-modal-enter lumina-popover rounded-[14px] overflow-hidden flex flex-col max-h-[300px] select-none"
    >
      <div className="px-3 py-2 border-b border-black/[0.06] dark:border-white/[0.07] flex items-center justify-between gap-2 bg-[#F8F9FC]/90 dark:bg-white/[0.025]">
        <span className="text-[11.5px] font-medium text-[#525A69] dark:text-[#9CA3B4]">
          {mode === 'slash' ? 'Commands' : 'Attach workspace context'}
        </span>
        <span className="inline-flex items-center gap-1.5 text-[10px] text-[#7A8291] dark:text-[#7D8596]">
          <kbd className="px-1 py-[1px] rounded-[4px] bg-black/[0.05] dark:bg-white/[0.08] border border-black/[0.06] dark:border-white/[0.08] font-mono text-[9.5px]">
            Tab
          </kbd>
          <span>or</span>
          <kbd className="px-1 py-[1px] rounded-[4px] bg-black/[0.05] dark:bg-white/[0.08] border border-black/[0.06] dark:border-white/[0.08] font-mono text-[9.5px]">
            ↵
          </kbd>
        </span>
      </div>

      <div ref={listRef} className="overflow-y-auto island-scroll p-1.5 space-y-0.5 relative">
        {items.length === 0 ? (
          <div className="px-3 py-6 text-center text-[12px] text-[#7A8291] dark:text-[#8E95A5]">
            {mode === 'slash'
              ? `No command matching "/${query}"`
              : query
                ? `No canvases or PDFs matching "@${query}"`
                : 'No canvases or offline PDFs available yet.'}
          </div>
        ) : (
          items.map((item, idx) => {
            const isActive = idx === activeIndex;
            const prevKind = idx > 0 ? items[idx - 1].kind : null;
            const showGroupHeader =
              mode === 'mention' && item.kind !== prevKind;

            return (
              <React.Fragment key={item.kind === 'slash' ? item.command.id : item.kind === 'ppt' ? `ppt-${item.deck.id}` : item.kind === 'canvas' ? `c-${item.file.relativePath}` : `p-${item.paper.id}`}>
                {showGroupHeader && (
                  <div className="px-2.5 pt-1.5 pb-0.5 text-[10.5px] font-medium text-[#7A8291] dark:text-[#6E778B]">
                    {item.kind === 'ppt' ? 'Presentations' : item.kind === 'canvas' ? 'Canvases & 3D' : 'Offline PDFs'}
                  </div>
                )}
                <button
                  ref={(el) => {
                    itemRefs.current[idx] = el;
                  }}
                  type="button"
                  role="option"
                  aria-selected={isActive}
                  onMouseEnter={() => onHoverIndex(idx)}
                  onClick={() => onSelect(item)}
                  className={`w-full px-2.5 py-2 rounded-[9px] flex items-center justify-between gap-2.5 text-left cursor-pointer border transition-all duration-100 ${
                    isActive
                      ? 'bg-white dark:bg-[#222736] border-black/[0.07] dark:border-white/[0.09] text-[#111318] dark:text-[#F5F7FC] shadow-[0_1px_3px_rgba(15,23,42,0.06),inset_0_1px_0_rgba(255,255,255,0.85)] dark:shadow-[0_2px_6px_rgba(0,0,0,0.38),inset_0_1px_0_rgba(255,255,255,0.05)]'
                      : 'border-transparent text-[#333845] dark:text-[#D5DAE5] hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
                  }`}
                >
                  {item.kind === 'slash' ? (
                    <>
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`w-7 h-7 rounded-[8px] flex items-center justify-center shrink-0 ${
                            isActive
                              ? 'bg-[#2563EB]/[0.09] dark:bg-[#60A5FA]/[0.15]'
                              : 'bg-black/[0.04] dark:bg-white/[0.05]'
                          }`}
                        >
                          {item.command.icon}
                        </span>
                        <div className="min-w-0">
                          <div className="text-[12.5px] font-medium truncate leading-tight">
                            {item.command.label}
                          </div>
                          <div className="text-[11px] text-[#6B7280] dark:text-[#8E95A5] truncate mt-0.5">
                            {item.command.description}
                          </div>
                        </div>
                      </div>
                      <span className="font-mono text-[10.5px] text-[#2563EB] dark:text-[#60A5FA] shrink-0">
                        {item.command.command}
                      </span>
                    </>
                  ) : item.kind === 'ppt' ? (
                    <>
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-7 h-7 rounded-[8px] bg-orange-500/[0.11] dark:bg-orange-400/[0.15] text-orange-600 dark:text-orange-300 flex items-center justify-center shrink-0">
                          <Presentation className="w-3.5 h-3.5" />
                        </span>
                        <div className="min-w-0">
                          <div className="text-[12.5px] font-medium truncate leading-tight">
                            {item.deck.title}
                          </div>
                          <div className="text-[11px] text-[#6B7280] dark:text-[#8E95A5] truncate mt-0.5">
                            {item.deck.slideCount} slide{item.deck.slideCount === 1 ? '' : 's'} · Presentation
                          </div>
                        </div>
                      </div>
                      <span className="font-mono text-[10px] text-orange-600 dark:text-orange-300 shrink-0">
                        .pptx
                      </span>
                    </>
                  ) : item.kind === 'canvas' ? (
                    (() => {
                      const is3D = item.file.relativePath.toLowerCase().endsWith('.lumina3d.json');
                      return (
                        <>
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={`w-7 h-7 rounded-[8px] flex items-center justify-center shrink-0 ${
                                is3D
                                  ? 'bg-violet-500/[0.11] dark:bg-violet-400/[0.15] text-violet-600 dark:text-violet-300'
                                  : 'bg-[#2563EB]/[0.09] dark:bg-[#60A5FA]/[0.14] text-[#2563EB] dark:text-[#60A5FA]'
                              }`}
                            >
                              {is3D ? (
                                <Box className="w-3.5 h-3.5" />
                              ) : (
                                <PenTool className="w-3.5 h-3.5" />
                              )}
                            </span>
                            <div className="min-w-0">
                              <div className="text-[12.5px] font-medium truncate leading-tight">
                                {item.file.displayName}
                              </div>
                              <div className="text-[11px] text-[#6B7280] dark:text-[#8E95A5] truncate mt-0.5">
                                {item.file.folder ? `${item.file.folder} · ` : ''}
                                {is3D
                                  ? `${item.file.elementCount} 3D objects`
                                  : `${item.file.elementCount} elements`}
                              </div>
                            </div>
                          </div>
                          <span className="font-mono text-[10px] text-[#7A8291] dark:text-[#8E95A5] shrink-0">
                            {is3D ? '.3d' : '.canvas'}
                          </span>
                        </>
                      );
                    })()
                  ) : (
                    <>
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-7 h-7 rounded-[8px] bg-amber-500/[0.1] dark:bg-amber-400/[0.14] text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                          <BookOpen className="w-3.5 h-3.5" />
                        </span>
                        <div className="min-w-0">
                          <div className="text-[12.5px] font-medium truncate leading-tight">
                            {item.paper.title}
                          </div>
                          <div className="text-[11px] text-[#6B7280] dark:text-[#8E95A5] truncate mt-0.5">
                            {item.paper.authors || item.paper.arxivId || 'Offline library paper'}
                          </div>
                        </div>
                      </div>
                      <span className="inline-flex items-center gap-1 font-mono text-[10px] text-[#7A8291] dark:text-[#8E95A5] shrink-0">
                        <FileText className="w-3 h-3" />
                        <span>PDF</span>
                      </span>
                    </>
                  )}
                </button>
              </React.Fragment>
            );
          })
        )}
      </div>

      <div className="px-3 py-1.5 border-t border-black/[0.05] dark:border-white/[0.06] flex items-center justify-between text-[10.5px] text-[#7A8291] dark:text-[#7D8596] bg-[#F8F9FC]/70 dark:bg-white/[0.02]">
        <span>
          {mode === 'slash'
            ? 'Type / for prompt workflows'
            : 'Type @ to mention a Presentation, Canvas, 3D Scene, or PDF'}
        </span>
        <button
          type="button"
          onClick={onClose}
          className="hover:text-[#181B20] dark:hover:text-[#ECEFF4] cursor-pointer"
        >
          Esc
        </button>
      </div>
    </div>,
    document.body
  );
});
