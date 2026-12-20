/**
 * OoxmlSlideRenderer
 * Renders an exact-position OoxmlSlideScene faithfully at its true PowerPoint
 * aspect ratio with real linear gradients, alpha transparency, drop shadows,
 * bullet characters, line spacing, underline, exact text padding, tables,
 * embedded images, and inline video playback.
 * When `editable` is true, every element can be clicked, dragged smoothly,
 * and resized from all 4 corners.
 *
 * Module guideline: Keep this file focused and strictly under 700 lines of code.
 */

import { useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import type { OoxmlSlideScene } from '../ooxmlTypes';

interface OoxmlSlideRendererProps {
  scene: OoxmlSlideScene;
  editable?: boolean;
  onChangeScene?: (next: OoxmlSlideScene) => void;
}

type DragMode = 'move' | 'nw' | 'ne' | 'sw' | 'se';

const ptToCqw = (pt: number) => `${(pt / 960) * 100}cqw`;

export function OoxmlSlideRenderer({ scene, editable = false, onChangeScene }: OoxmlSlideRendererProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);

  const ratio = scene.widthEmu && scene.heightEmu ? `${scene.widthEmu} / ${scene.heightEmu}` : '16 / 9';
  const bg = scene.backgroundColor || '#FFFFFF';
  const isGradient = bg.startsWith('linear-gradient');

  const startDrag = (e: ReactPointerEvent<HTMLElement>, idx: number, mode: DragMode) => {
    if (!editable || !onChangeScene) return;
    e.stopPropagation();
    setSelectedIdx(idx);
    const rect = hostRef.current?.getBoundingClientRect();
    const orig = scene.elements[idx];
    if (!rect || !orig || rect.width === 0 || rect.height === 0) return;

    const startX = e.clientX;
    const startY = e.clientY;
    const { x: ox, y: oy, w: ow, h: oh } = orig;

    const onMove = (ev: PointerEvent) => {
      const dx = ((ev.clientX - startX) / rect.width) * 100;
      const dy = ((ev.clientY - startY) / rect.height) * 100;
      let x = ox;
      let y = oy;
      let w = ow;
      let h = oh;
      const minW = 3;
      const minH = 2.5;

      if (mode === 'move') {
        x = Math.max(-5, Math.min(100 - Math.min(ow, 5), ox + dx));
        y = Math.max(-5, Math.min(100 - Math.min(oh, 5), oy + dy));
      } else {
        if (mode.includes('e')) w = Math.max(minW, Math.min(105 - ox, ow + dx));
        if (mode.includes('s')) h = Math.max(minH, Math.min(105 - oy, oh + dy));
        if (mode.includes('w')) {
          const nx = Math.max(-5, Math.min(ox + ow - minW, ox + dx));
          w = ow + (ox - nx);
          x = nx;
        }
        if (mode.includes('n')) {
          const ny = Math.max(-5, Math.min(oy + oh - minH, oy + dy));
          h = oh + (oy - ny);
          y = ny;
        }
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
      onChangeScene({ ...scene, elements: nextElements });
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const renderHandles = (idx: number) => {
    if (!editable || selectedIdx !== idx) return null;
    return (['nw', 'ne', 'sw', 'se'] as const).map((dir) => {
      const posCls =
        dir === 'nw'
          ? '-top-1.5 -left-1.5 cursor-nwse-resize'
          : dir === 'ne'
            ? '-top-1.5 -right-1.5 cursor-nesw-resize'
            : dir === 'sw'
              ? '-bottom-1.5 -left-1.5 cursor-nesw-resize'
              : '-bottom-1.5 -right-1.5 cursor-nwse-resize';
      return (
        <div
          key={dir}
          onPointerDown={(e) => startDrag(e, idx, dir)}
          className={`absolute z-30 w-2.5 h-2.5 rounded-full bg-white border-2 border-[#2563EB] shadow-sm hover:scale-125 transition-transform ${posCls}`}
        />
      );
    });
  };

  return (
    <div
      ref={hostRef}
      onClick={() => editable && setSelectedIdx(null)}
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
        const baseStyle: CSSProperties = {
          position: 'absolute',
          left: `${el.x}%`,
          top: `${el.y}%`,
          width: `${el.w}%`,
          height: `${el.h}%`,
          ...(el.rotationDeg ? { transform: `rotate(${el.rotationDeg}deg)` } : {}),
          ...(isSelected ? { outline: '2px solid #2563EB', outlineOffset: '1px', zIndex: 25 } : {}),
          cursor: editable ? 'move' : undefined,
        };

        if (el.kind === 'image') {
          const isVideo = /^data:video\//i.test(el.src) || /\.(mp4|webm|mov|ogg)(\?|#|$)/i.test(el.src);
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
              {renderHandles(idx)}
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
              <table className="w-full h-full border-collapse table-fixed" style={{ fontSize: '1.22cqw' }}>
                <tbody>
                  {el.rows.map((row, ri) => (
                    <tr key={ri}>
                      {row.map((cell, ci) => (
                        <td
                          key={ci}
                          className="border border-black/10 px-[0.6cqw] py-[0.35cqw] align-middle truncate"
                          style={{
                            backgroundColor: cell.fill || (ri === 0 ? 'rgba(15,23,42,0.08)' : 'transparent'),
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
              {renderHandles(idx)}
            </div>
          );
        }

        const justifyMap = { top: 'flex-start', middle: 'center', bottom: 'flex-end' } as const;
        const fillIsGrad = Boolean(el.fill?.startsWith('linear-gradient'));
        return (
          <div
            key={idx}
            onPointerDown={(e) => startDrag(e, idx, 'move')}
            onClick={(e) => {
              e.stopPropagation();
              if (editable) setSelectedIdx(idx);
            }}
            style={{
              ...baseStyle,
              ...(el.fill
                ? fillIsGrad
                  ? { background: el.fill }
                  : { backgroundColor: el.fill }
                : {}),
              border: el.borderColor ? `${el.borderWidthPx ?? 1}px solid ${el.borderColor}` : undefined,
              borderRadius:
                el.geom === 'ellipse'
                  ? '9999px'
                  : el.geom === 'roundRect'
                    ? '0.9cqw'
                    : undefined,
              boxShadow: el.shadowCss || undefined,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: justifyMap[el.valign ?? 'top'],
              paddingLeft: el.padLeftPt !== undefined ? ptToCqw(el.padLeftPt) : el.paragraphs?.length ? '0.5cqw' : undefined,
              paddingRight: el.padRightPt !== undefined ? ptToCqw(el.padRightPt) : el.paragraphs?.length ? '0.5cqw' : undefined,
              paddingTop: el.padTopPt !== undefined ? ptToCqw(el.padTopPt) : el.paragraphs?.length ? '0.25cqw' : undefined,
              paddingBottom: el.padBottomPt !== undefined ? ptToCqw(el.padBottomPt) : el.paragraphs?.length ? '0.25cqw' : undefined,
              overflow: isSelected ? 'visible' : 'hidden',
              boxSizing: 'border-box',
            }}
          >
            {el.paragraphs?.map((para, pi) => (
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
            ))}
            {renderHandles(idx)}
          </div>
        );
      })}
    </div>
  );
}
