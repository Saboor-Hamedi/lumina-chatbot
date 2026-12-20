/**
 * OoxmlSlideRenderer
 * Renders an exact-position OoxmlSlideScene faithfully at its true PowerPoint
 * aspect ratio with real linear gradients, alpha transparency, drop shadows,
 * bullet characters, line spacing, underline, exact text padding, tables,
 * embedded images, and inline video playback.
 * When `editable` is true, every element supports:
 * - Smooth drag with magnetic Smart Snap Guides (hold Alt to bypass, Shift for 5% grid)
 * - 4-corner resize handles
 * - Double-click inline text editing on shapes (commits to undo history)
 * - Floating selection toolbar: Edit Text, Duplicate, Layer Up/Down, Delete (+ Delete key)
 *
 * Module guideline: Keep this file focused and strictly under 700 lines of code.
 */

import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { ArrowDown, ArrowUp, Copy, Trash2, Type } from 'lucide-react';
import type { OoxmlParagraph, OoxmlShapeElement, OoxmlSlideScene } from '../ooxmlTypes';
import { computeSlideSnap, type SnapGuideLine } from '../utils/slideSnapGuides';

interface OoxmlSlideRendererProps {
  scene: OoxmlSlideScene;
  editable?: boolean;
  selectedIndex?: number | null;
  onSelectIndex?: (idx: number | null) => void;
  onChangeScene?: (next: OoxmlSlideScene, pushUndo?: boolean) => void;
}

type DragMode = 'move' | 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

const ptToCqw = (pt: number) => `${(pt / 960) * 100}cqw`;
const snap5 = (v: number) => Math.round(v / 5) * 5;

function paragraphsToPlainText(paragraphs?: OoxmlParagraph[]): string {
  if (!paragraphs || paragraphs.length === 0) return '';
  return paragraphs.map((p) => p.runs.map((r) => r.text).join('')).join('\n');
}

function plainTextToParagraphs(text: string, existing?: OoxmlParagraph[]): OoxmlParagraph[] {
  const lines = text.split('\n');
  const templatePara = existing?.[0];
  const templateRun = templatePara?.runs?.[0] ?? {
    text: '',
    color: '#111827',
    fontSizePt: 16,
  };
  return lines.map((line, i) => {
    const prevPara = existing?.[i] ?? templatePara;
    const prevRun = prevPara?.runs?.[0] ?? templateRun;
    return {
      align: prevPara?.align,
      bullet: prevPara?.bullet,
      bulletChar: prevPara?.bulletChar,
      lineHeight: prevPara?.lineHeight,
      spaceAfterPt: prevPara?.spaceAfterPt,
      runs: [
        {
          color: prevRun.color,
          fontSizePt: prevRun.fontSizePt,
          bold: prevRun.bold,
          italic: prevRun.italic,
          underline: prevRun.underline,
          fontFamily: prevRun.fontFamily,
          text: line,
        },
      ],
    };
  });
}

export function OoxmlSlideRenderer({
  scene,
  editable = false,
  selectedIndex,
  onSelectIndex,
  onChangeScene,
}: OoxmlSlideRendererProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [internalSelectedIdx, setInternalSelectedIdx] = useState<number | null>(null);
  const selectedIdx = selectedIndex !== undefined ? selectedIndex : internalSelectedIdx;
  const setSelectedIdx = (idx: number | null) => {
    setInternalSelectedIdx(idx);
    onSelectIndex?.(idx);
  };
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [draftText, setDraftText] = useState<string>('');
  const [snapGuides, setSnapGuides] = useState<SnapGuideLine[]>([]);
  const [resizeHud, setResizeHud] = useState<{ idx: number; w: number; h: number } | null>(null);

  // Keep selection bounds valid if scene elements shrink or slide changes
  useEffect(() => {
    if (selectedIdx !== null && selectedIdx >= scene.elements.length) {
      setSelectedIdx(null);
      setEditingIdx(null);
    }
  }, [scene.elements.length, selectedIdx]);

  const adjustSingleElementFontPt = (idx: number, deltaPt: number) => {
    if (!editable || !onChangeScene) return;
    const target = scene.elements[idx];
    if (!target || target.kind !== 'shape' || !target.paragraphs?.length) return;
    const nextElements = scene.elements.map((item, i) => {
      if (i !== idx || item.kind !== 'shape' || !item.paragraphs) return item;
      return {
        ...item,
        paragraphs: item.paragraphs.map((p) => ({
          ...p,
          runs: p.runs.map((r) => {
            const curPt = r.fontSizePt ?? 16;
            return {
              ...r,
              fontSizePt: Math.max(8, Math.min(96, Math.round((curPt + deltaPt) * 10) / 10)),
            };
          }),
        })),
      };
    });
    onChangeScene({ ...scene, elements: nextElements }, true);
  };

  const commitInlineEdit = (idx: number, value: string) => {
    setEditingIdx(null);
    if (!onChangeScene) return;
    const target = scene.elements[idx];
    if (!target || target.kind !== 'shape') return;
    const prevText = paragraphsToPlainText(target.paragraphs);
    if (prevText === value) return;
    const nextElements = scene.elements.map((item, i) =>
      i === idx && item.kind === 'shape'
        ? { ...item, paragraphs: plainTextToParagraphs(value, item.paragraphs) }
        : item
    );
    onChangeScene({ ...scene, elements: nextElements }, true);
  };

  const beginInlineEdit = (idx: number) => {
    if (!editable) return;
    const target = scene.elements[idx];
    if (!target || target.kind !== 'shape') return;
    setSelectedIdx(idx);
    setEditingIdx(idx);
    setDraftText(paragraphsToPlainText(target.paragraphs));
  };

  const handleDeleteSelected = (idx: number) => {
    if (!editable || !onChangeScene) return;
    const nextElements = scene.elements.filter((_, i) => i !== idx);
    setSelectedIdx(null);
    setEditingIdx(null);
    onChangeScene({ ...scene, elements: nextElements }, true);
  };

  const handleDuplicateSelected = (idx: number) => {
    if (!editable || !onChangeScene) return;
    const orig = scene.elements[idx];
    if (!orig) return;
    const cloned = structuredClone(orig);
    cloned.x = Math.min(94, Math.round((orig.x + 2.2) * 10) / 10);
    cloned.y = Math.min(94, Math.round((orig.y + 2.2) * 10) / 10);
    const nextElements = [...scene.elements, cloned];
    onChangeScene({ ...scene, elements: nextElements }, true);
    setSelectedIdx(nextElements.length - 1);
    setEditingIdx(null);
  };

  const handleReorderLayer = (idx: number, delta: -1 | 1) => {
    if (!editable || !onChangeScene) return;
    const targetIdx = idx + delta;
    if (targetIdx < 0 || targetIdx >= scene.elements.length) return;
    const nextElements = [...scene.elements];
    const [moved] = nextElements.splice(idx, 1);
    nextElements.splice(targetIdx, 0, moved);
    onChangeScene({ ...scene, elements: nextElements }, true);
    setSelectedIdx(targetIdx);
  };

  // Keyboard Delete/Backspace & Escape when an OOXML element is selected
  useEffect(() => {
    if (!editable || selectedIdx === null || editingIdx !== null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const active = document.activeElement;
      const isTyping =
        active &&
        (active.tagName === 'INPUT' ||
          active.tagName === 'TEXTAREA' ||
          (active as HTMLElement).isContentEditable);
      if (isTyping) return;
      if (e.key === 'Escape') {
        setSelectedIdx(null);
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        handleDeleteSelected(selectedIdx);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editable, selectedIdx, editingIdx, scene]);

  const ratio =
    scene.widthEmu && scene.heightEmu ? `${scene.widthEmu} / ${scene.heightEmu}` : '16 / 9';
  const bg = scene.backgroundColor || '#FFFFFF';
  const isGradient = bg.startsWith('linear-gradient');

  const startDrag = (e: ReactPointerEvent<HTMLElement>, idx: number, mode: DragMode) => {
    if (!editable || !onChangeScene || editingIdx === idx) return;
    e.preventDefault();
    e.stopPropagation();
    setSelectedIdx(idx);
    const rect = hostRef.current?.getBoundingClientRect();
    const orig = scene.elements[idx];
    if (!rect || !orig || rect.width === 0 || rect.height === 0) return;

    const startX = e.clientX;
    const startY = e.clientY;
    const { x: ox, y: oy, w: ow, h: oh } = orig;
    const siblings = scene.elements
      .filter((_, i) => i !== idx)
      .map((s) => ({ x: s.x, y: s.y, w: s.w, h: s.h }));

    let latestScene: OoxmlSlideScene | null = null;
    let pendingScene: OoxmlSlideScene | null = null;
    let rafId = 0;
    let didMove = false;

    const flush = () => {
      rafId = 0;
      if (pendingScene) {
        onChangeScene(pendingScene, false);
        pendingScene = null;
      }
    };

    const onMove = (ev: PointerEvent) => {
      const dx = ((ev.clientX - startX) / rect.width) * 100;
      const dy = ((ev.clientY - startY) / rect.height) * 100;
      if (Math.abs(dx) > 0.15 || Math.abs(dy) > 0.15) didMove = true;

      let x = ox;
      let y = oy;
      let w = ow;
      let h = oh;
      const minW = 3;
      const minH = 2.5;

      if (mode === 'move') {
        const rawX = Math.max(-5, Math.min(100 - Math.min(ow, 5), ox + dx));
        const rawY = Math.max(-5, Math.min(100 - Math.min(oh, 5), oy + dy));

        if (ev.shiftKey) {
          x = snap5(rawX);
          y = snap5(rawY);
          setSnapGuides([]);
        } else {
          const snapped = computeSlideSnap(
            { x: rawX, y: rawY, w: ow, h: oh },
            siblings,
            { threshold: 1.25, disabled: ev.altKey }
          );
          x = snapped.x;
          y = snapped.y;
          setSnapGuides(snapped.guides);
        }
      } else {
        setSnapGuides([]);
        const roundFn = ev.shiftKey ? snap5 : (v: number) => Math.round(v * 10) / 10;
        if (mode.includes('e')) w = Math.max(minW, Math.min(105 - ox, roundFn(ow + dx)));
        if (mode.includes('s')) h = Math.max(minH, Math.min(105 - oy, roundFn(oh + dy)));
        if (mode.includes('w')) {
          const nx = Math.max(-5, Math.min(ox + ow - minW, roundFn(ox + dx)));
          w = ow + (ox - nx);
          x = nx;
        }
        if (mode.includes('n')) {
          const ny = Math.max(-5, Math.min(oy + oh - minH, roundFn(oy + dy)));
          h = oh + (oy - ny);
          y = ny;
        }
        setResizeHud({
          idx,
          w: Math.round((w / 100) * 960),
          h: Math.round((h / 100) * 540),
        });
      }

      const nextElements = scene.elements.map((item, i) =>
        i === idx
          ? {
              ...item,
              x: Math.round(x * 10) / 10,
              y: Math.round(y * 10) / 10,
              w: Math.round(w * 10) / 10,
              h: Math.round(h * 10) / 10,
            }
          : item
      );
      latestScene = { ...scene, elements: nextElements };
      pendingScene = latestScene;
      if (!rafId) {
        rafId = window.requestAnimationFrame(flush);
      }
    };

    const onUp = () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      setSnapGuides([]);
      setResizeHud(null);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (didMove && latestScene) {
        // Commit final move/resize to undo stack
        onChangeScene(latestScene, true);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const renderSelectionChrome = (idx: number, el: OoxmlSlideScene['elements'][number]) => {
    if (!editable || selectedIdx !== idx || editingIdx === idx) return null;
    const placeBelow = el.y < 11;
    const hasTextRuns = el.kind === 'shape' && Boolean(el.paragraphs?.some((p) => p.runs.length > 0));
    const currentPt =
      el.kind === 'shape'
        ? Math.round(el.paragraphs?.[0]?.runs?.[0]?.fontSizePt ?? 16)
        : 16;

    return (
      <>
        {/* Floating Element Micro-Toolbar with Scoped Font Sizing */}
        <div
          onPointerDown={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => e.stopPropagation()}
          className={`absolute left-1/2 -translate-x-1/2 z-40 flex items-center gap-0.5 px-1.5 py-1 rounded-full bg-[#0F172A]/94 text-white shadow-lg ring-1 ring-white/15 backdrop-blur-md whitespace-nowrap select-none ${
            placeBelow ? '-bottom-9' : '-top-9'
          }`}
        >
          {el.kind === 'shape' && (
            <button
              type="button"
              onClick={() => beginInlineEdit(idx)}
              title="Edit text (double-click)"
              className="p-1 rounded-full hover:bg-white/15 transition-colors cursor-pointer"
            >
              <Type className="w-3 h-3" />
            </button>
          )}
          {hasTextRuns && (
            <div className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded-full bg-white/10">
              <button
                type="button"
                onClick={() => adjustSingleElementFontPt(idx, -2)}
                title="Decrease font size for this label only"
                className="px-1 py-0.5 rounded-full text-[10px] font-bold hover:bg-white/15 transition-colors cursor-pointer"
              >
                A-
              </button>
              <span className="text-[10px] tabular-nums text-white/80 min-w-[22px] text-center">
                {currentPt}
              </span>
              <button
                type="button"
                onClick={() => adjustSingleElementFontPt(idx, 2)}
                title="Increase font size for this label only"
                className="px-1 py-0.5 rounded-full text-[10px] font-bold hover:bg-white/15 transition-colors cursor-pointer"
              >
                A+
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={() => handleDuplicateSelected(idx)}
            title="Duplicate"
            className="p-1 rounded-full hover:bg-white/15 transition-colors cursor-pointer"
          >
            <Copy className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => handleReorderLayer(idx, 1)}
            disabled={idx >= scene.elements.length - 1}
            title="Bring forward"
            className="p-1 rounded-full hover:bg-white/15 disabled:opacity-35 transition-colors cursor-pointer"
          >
            <ArrowUp className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => handleReorderLayer(idx, -1)}
            disabled={idx <= 0}
            title="Send backward"
            className="p-1 rounded-full hover:bg-white/15 disabled:opacity-35 transition-colors cursor-pointer"
          >
            <ArrowDown className="w-3 h-3" />
          </button>
          <div className="w-px h-3 bg-white/20 mx-0.5" />
          <button
            type="button"
            onClick={() => handleDeleteSelected(idx)}
            title="Delete element (Del)"
            className="p-1 rounded-full text-rose-300 hover:bg-rose-500/25 hover:text-rose-200 transition-colors cursor-pointer"
          >
            <Trash2 className="w-3 h-3" />
          </button>
        </div>

        {/* 8-Way Smooth Resize Handles (4 corner dots + 4 side pills with generous hit zones) */}
        {(
          [
            { dir: 'nw', cls: '-top-1.5 -left-1.5 w-3 h-3 cursor-nwse-resize' },
            { dir: 'n', cls: '-top-1.5 left-1/2 -translate-x-1/2 w-5 h-2 cursor-ns-resize' },
            { dir: 'ne', cls: '-top-1.5 -right-1.5 w-3 h-3 cursor-nesw-resize' },
            { dir: 'e', cls: 'top-1/2 -right-1.5 -translate-y-1/2 w-2 h-5 cursor-ew-resize' },
            { dir: 'se', cls: '-bottom-1.5 -right-1.5 w-3 h-3 cursor-nwse-resize' },
            { dir: 's', cls: '-bottom-1.5 left-1/2 -translate-x-1/2 w-5 h-2 cursor-ns-resize' },
            { dir: 'sw', cls: '-bottom-1.5 -left-1.5 w-3 h-3 cursor-nesw-resize' },
            { dir: 'w', cls: 'top-1/2 -left-1.5 -translate-y-1/2 w-2 h-5 cursor-ew-resize' },
          ] as const
        ).map(({ dir, cls }) => (
          <div
            key={dir}
            onPointerDown={(e) => startDrag(e, idx, dir)}
            title="Drag to resize (hold Shift to snap)"
            className={`absolute z-30 rounded-full bg-white border-2 border-[#2563EB] shadow-sm hover:scale-120 transition-transform after:content-[''] after:absolute after:-inset-2 ${cls}`}
          />
        ))}

        {resizeHud && resizeHud.idx === idx && (
          <div className="absolute -bottom-7 right-0 z-50 px-1.5 py-0.5 rounded bg-[#0F172A]/90 text-white text-[9.5px] font-mono tabular-nums pointer-events-none shadow-sm">
            {resizeHud.w} × {resizeHud.h}
          </div>
        )}
      </>
    );
  };

  return (
    <div
      ref={hostRef}
      onClick={() => {
        if (!editable) return;
        if (editingIdx !== null) commitInlineEdit(editingIdx, draftText);
        setSelectedIdx(null);
      }}
      className="relative w-full overflow-hidden select-text"
      style={{
        aspectRatio: ratio,
        ...(isGradient ? { background: bg } : { backgroundColor: bg }),
        containerType: 'inline-size',
      }}
    >
      {scene.backgroundImage && (
        <img
          src={scene.backgroundImage}
          alt=""
          draggable={false}
          className="absolute inset-0 w-full h-full object-cover pointer-events-none"
        />
      )}

      {scene.elements.map((el, idx) => {
        const isSelected = editable && selectedIdx === idx;
        const isEditing = editable && editingIdx === idx;
        const baseStyle: CSSProperties = {
          position: 'absolute',
          left: `${el.x}%`,
          top: `${el.y}%`,
          width: `${el.w}%`,
          height: `${el.h}%`,
          ...(el.rotationDeg ? { transform: `rotate(${el.rotationDeg}deg)` } : {}),
          ...(isSelected
            ? {
                outline: isEditing ? '2px solid #0EA5E9' : '2px solid #2563EB',
                outlineOffset: '1px',
                zIndex: 25,
              }
            : {}),
          cursor: editable ? (isEditing ? 'text' : 'move') : undefined,
        };

        if (el.kind === 'image') {
          const isVideo =
            /^data:video\//i.test(el.src) || /\.(mp4|webm|mov|ogg)(\?|#|$)/i.test(el.src);
          return (
            <div
              key={idx}
              style={baseStyle}
              onPointerDown={(e) => startDrag(e, idx, 'move')}
              onClick={(e) => {
                e.stopPropagation();
                if (editable) setSelectedIdx(idx);
              }}
            >
              {isVideo ? (
                <video
                  src={el.src}
                  controls
                  playsInline
                  loop
                  onPointerDown={(e) => e.stopPropagation()}
                  className="w-full h-full bg-black"
                  style={{ objectFit: el.fit ?? 'contain' }}
                />
              ) : (
                <img
                  src={el.src}
                  alt={el.alt || ''}
                  draggable={false}
                  className="w-full h-full pointer-events-none"
                  style={{ objectFit: el.fit ?? 'contain' }}
                />
              )}
              {renderSelectionChrome(idx, el)}
            </div>
          );
        }

        if (el.kind === 'table') {
          return (
            <div
              key={idx}
              style={{ ...baseStyle, overflow: isSelected ? 'visible' : 'hidden' }}
              onPointerDown={(e) => startDrag(e, idx, 'move')}
              onClick={(e) => {
                e.stopPropagation();
                if (editable) setSelectedIdx(idx);
              }}
            >
              <table
                className="w-full h-full border-collapse table-fixed"
                style={{ fontSize: '1.22cqw' }}
              >
                <tbody>
                  {el.rows.map((row, ri) => (
                    <tr key={ri}>
                      {row.map((cell, ci) => (
                        <td
                          key={ci}
                          className="border border-black/10 px-[0.6cqw] py-[0.35cqw] align-middle truncate"
                          style={{
                            backgroundColor:
                              cell.fill || (ri === 0 ? 'rgba(15,23,42,0.08)' : 'transparent'),
                            color: cell.color || '#111827',
                            fontWeight: cell.bold || ri === 0 ? 600 : 400,
                          }}
                        >
                          {cell.text}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              {renderSelectionChrome(idx, el)}
            </div>
          );
        }

        const shapeEl: OoxmlShapeElement = el;
        const justifyMap = { top: 'flex-start', middle: 'center', bottom: 'flex-end' } as const;
        const fillIsGrad = Boolean(shapeEl.fill?.startsWith('linear-gradient'));
        const isLineShape = shapeEl.geom === 'line' && !shapeEl.paragraphs?.length;
        const isVerticalLine = isLineShape && shapeEl.h > shapeEl.w * 2;
        const firstPara = shapeEl.paragraphs?.[0];
        const firstRun = firstPara?.runs?.[0];

        return (
          <div
            key={idx}
            onPointerDown={(e) => startDrag(e, idx, 'move')}
            onClick={(e) => {
              e.stopPropagation();
              if (editable && editingIdx !== idx) {
                if (editingIdx !== null) commitInlineEdit(editingIdx, draftText);
                setSelectedIdx(idx);
              }
            }}
            onDoubleClick={(e) => {
              e.stopPropagation();
              beginInlineEdit(idx);
            }}
            style={{
              ...baseStyle,
              ...(isLineShape
                ? isVerticalLine
                  ? {
                      borderLeft: `${shapeEl.borderWidthPx ?? 1.5}px solid ${shapeEl.borderColor || shapeEl.fill || '#94A3B8'}`,
                    }
                  : {
                      borderTop: `${shapeEl.borderWidthPx ?? 1.5}px solid ${shapeEl.borderColor || shapeEl.fill || '#94A3B8'}`,
                    }
                : {
                    ...(shapeEl.fill
                      ? fillIsGrad
                        ? { background: shapeEl.fill }
                        : { backgroundColor: shapeEl.fill }
                      : {}),
                    border: shapeEl.borderColor
                      ? `${shapeEl.borderWidthPx ?? 1}px solid ${shapeEl.borderColor}`
                      : undefined,
                    borderRadius:
                      shapeEl.geom === 'ellipse'
                        ? '9999px'
                        : shapeEl.geom === 'roundRect'
                          ? '0.9cqw'
                          : undefined,
                  }),
              boxShadow: shapeEl.shadowCss || undefined,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: justifyMap[shapeEl.valign ?? 'top'],
              paddingLeft:
                shapeEl.padLeftPt !== undefined
                  ? ptToCqw(shapeEl.padLeftPt)
                  : shapeEl.paragraphs?.length
                    ? '0.5cqw'
                    : undefined,
              paddingRight:
                shapeEl.padRightPt !== undefined
                  ? ptToCqw(shapeEl.padRightPt)
                  : shapeEl.paragraphs?.length
                    ? '0.5cqw'
                    : undefined,
              paddingTop:
                shapeEl.padTopPt !== undefined
                  ? ptToCqw(shapeEl.padTopPt)
                  : shapeEl.paragraphs?.length
                    ? '0.25cqw'
                    : undefined,
              paddingBottom:
                shapeEl.padBottomPt !== undefined
                  ? ptToCqw(shapeEl.padBottomPt)
                  : shapeEl.paragraphs?.length
                    ? '0.25cqw'
                    : undefined,
              overflow: isSelected ? 'visible' : 'hidden',
              boxSizing: 'border-box',
            }}
          >
            {isEditing ? (
              <textarea
                autoFocus
                value={draftText}
                onChange={(e) => setDraftText(e.target.value)}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
                onBlur={() => commitInlineEdit(idx, draftText)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.stopPropagation();
                    setEditingIdx(null);
                  } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                    e.preventDefault();
                    commitInlineEdit(idx, draftText);
                  }
                }}
                className="w-full h-full bg-transparent resize-none focus:outline-none"
                style={{
                  color: firstRun?.color || '#111827',
                  fontSize: firstRun?.fontSizePt ? ptToCqw(firstRun.fontSizePt) : '1.45cqw',
                  fontWeight: firstRun?.bold ? 700 : 400,
                  fontStyle: firstRun?.italic ? 'italic' : 'normal',
                  fontFamily: firstRun?.fontFamily || undefined,
                  textAlign: firstPara?.align ?? 'left',
                  lineHeight: firstPara?.lineHeight ?? 1.24,
                }}
              />
            ) : (
              shapeEl.paragraphs?.map((para, pi) => (
                <p
                  key={pi}
                  style={{
                    margin: 0,
                    marginBottom: para.spaceAfterPt ? ptToCqw(para.spaceAfterPt) : undefined,
                    lineHeight: para.lineHeight ?? 1.24,
                    textAlign: para.align ?? 'left',
                  }}
                >
                  {para.bullet && (
                    <span style={{ marginRight: '0.45cqw', opacity: 0.78 }}>
                      {para.bulletChar || '•'}
                    </span>
                  )}
                  {para.runs.map((run, ri) => (
                    <span
                      key={ri}
                      style={{
                        color: run.color || '#111827',
                        fontSize: run.fontSizePt ? ptToCqw(run.fontSizePt) : '1.45cqw',
                        fontWeight: run.bold ? 700 : 400,
                        fontStyle: run.italic ? 'italic' : 'normal',
                        textDecoration: run.underline ? 'underline' : undefined,
                        fontFamily: run.fontFamily || undefined,
                        whiteSpace: 'pre-wrap',
                      }}
                    >
                      {run.text}
                    </span>
                  ))}
                </p>
              ))
            )}
            {renderSelectionChrome(idx, shapeEl)}
          </div>
        );
      })}

      {/* Live Magnetic Smart Snap Guide Hairlines */}
      {snapGuides.map((g, i) =>
        g.axis === 'x' ? (
          <div
            key={`gx-${i}`}
            className="absolute top-0 bottom-0 w-px pointer-events-none z-40"
            style={{
              left: `${g.pos}%`,
              backgroundColor: g.kind === 'sibling' ? '#06B6D4' : '#EC4899',
              boxShadow:
                g.kind === 'sibling'
                  ? '0 0 4px rgba(6,182,212,0.55)'
                  : '0 0 4px rgba(236,72,153,0.55)',
            }}
          />
        ) : (
          <div
            key={`gy-${i}`}
            className="absolute left-0 right-0 h-px pointer-events-none z-40"
            style={{
              top: `${g.pos}%`,
              backgroundColor: g.kind === 'sibling' ? '#06B6D4' : '#EC4899',
              boxShadow:
                g.kind === 'sibling'
                  ? '0 0 4px rgba(6,182,212,0.55)'
                  : '0 0 4px rgba(236,72,153,0.55)',
            }}
          />
        )
      )}
    </div>
  );
}
