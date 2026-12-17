import React, { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

interface HsvColor {
  h: number; // 0..360
  s: number; // 0..1
  v: number; // 0..1
}

function clamp01(n: number): number {
  return n < 0 ? 0 : n > 1 ? 1 : n;
}

export function hexToHsv(hex: string): HsvColor {
  const clean = hex.trim().replace(/^#/, '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) {
    return { h: 217, s: 0.84, v: 0.92 };
  }
  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;

  let h = 0;
  if (d > 1e-6) {
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
    else if (max === g) h = ((b - r) / d + 2) * 60;
    else h = ((r - g) / d + 4) * 60;
  }
  const s = max <= 1e-6 ? 0 : d / max;
  return { h, s, v: max };
}

export function hsvToHex(h: number, s: number, v: number): string {
  const hh = ((h % 360) + 360) % 360;
  const ss = clamp01(s);
  const vv = clamp01(v);
  const c = vv * ss;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = vv - c;

  let r = 0;
  let g = 0;
  let b = 0;
  if (hh < 60) {
    r = c;
    g = x;
  } else if (hh < 120) {
    r = x;
    g = c;
  } else if (hh < 180) {
    g = c;
    b = x;
  } else if (hh < 240) {
    g = x;
    b = c;
  } else if (hh < 300) {
    r = x;
    b = c;
  } else {
    r = c;
    b = x;
  }

  const toHex = (ch: number) =>
    Math.round(clamp01(ch + m) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

const RAINBOW_CONIC =
  'conic-gradient(from 0deg, #ef4444, #f59e0b, #22c55e, #06b6d4, #3b82f6, #8b5cf6, #ec4899, #ef4444)';
const HUE_LINEAR =
  'linear-gradient(to right, #ff0000 0%, #ffff00 17%, #00ff00 33%, #00ffff 50%, #0000ff 67%, #ff00ff 83%, #ff0000 100%)';

interface DrawColorPadProps {
  value: string;
  onChange: (hex: string) => void;
}

/**
 * Ultra-lightweight pure-visual 2D Saturation/Value pad + Hue slider.
 * Zero native OS dialog, zero number inputs, rAF-throttled 60fps dragging.
 */
export const DrawColorPad = memo(function DrawColorPad({ value, onChange }: DrawColorPadProps) {
  const [hsv, setHsv] = useState<HsvColor>(() =>
    value && value.startsWith('#') ? hexToHsv(value) : { h: 217, s: 0.84, v: 0.92 }
  );
  const draggingRef = useRef<'sv' | 'hue' | null>(null);
  const hsvRef = useRef(hsv);
  hsvRef.current = hsv;
  const padRef = useRef<HTMLDivElement>(null);
  const hueRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);
  const pendingHexRef = useRef<string | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    if (draggingRef.current) return;
    if (!value || !value.startsWith('#')) return;
    const parsed = hexToHsv(value);
    setHsv((prev) => {
      // Preserve hue when incoming color is grayscale (white/black/gray) so hue slider doesn't snap to red
      if (parsed.s < 0.01) {
        return { h: prev.h, s: parsed.s, v: parsed.v };
      }
      return parsed;
    });
  }, [value]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const emitHex = useCallback((hex: string) => {
    pendingHexRef.current = hex;
    if (rafRef.current === null) {
      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = null;
        if (pendingHexRef.current) {
          onChangeRef.current(pendingHexRef.current);
          pendingHexRef.current = null;
        }
      });
    }
  }, []);

  const updateSvFromClient = useCallback(
    (clientX: number, clientY: number) => {
      const el = padRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const s = clamp01((clientX - rect.left) / Math.max(1, rect.width));
      const v = clamp01(1 - (clientY - rect.top) / Math.max(1, rect.height));
      const next: HsvColor = { h: hsvRef.current.h, s, v };
      hsvRef.current = next;
      setHsv(next);
      emitHex(hsvToHex(next.h, next.s, next.v));
    },
    [emitHex]
  );

  const updateHueFromClient = useCallback(
    (clientX: number) => {
      const el = hueRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const ratio = clamp01((clientX - rect.left) / Math.max(1, rect.width));
      const h = ratio * 360;
      const s = hsvRef.current.s < 0.02 && hsvRef.current.v > 0.95 ? 0.78 : hsvRef.current.s;
      const v = hsvRef.current.v < 0.02 ? 0.85 : hsvRef.current.v;
      const next: HsvColor = { h, s, v };
      hsvRef.current = next;
      setHsv(next);
      emitHex(hsvToHex(next.h, next.s, next.v));
    },
    [emitHex]
  );

  const pureHueHex = hsvToHex(hsv.h, 1, 1);
  const currentHex = hsvToHex(hsv.h, hsv.s, hsv.v);

  return (
    <div className="space-y-2 select-none">
      {/* 2D Saturation / Brightness Gradient Pad */}
      <div
        ref={padRef}
        role="slider"
        aria-label="Color saturation and brightness"
        aria-valuetext={currentHex}
        tabIndex={0}
        onPointerDown={(e) => {
          e.stopPropagation();
          e.currentTarget.setPointerCapture(e.pointerId);
          draggingRef.current = 'sv';
          updateSvFromClient(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (draggingRef.current !== 'sv') return;
          updateSvFromClient(e.clientX, e.clientY);
        }}
        onPointerUp={(e) => {
          if (draggingRef.current === 'sv') {
            draggingRef.current = null;
            if (e.currentTarget.hasPointerCapture(e.pointerId)) {
              e.currentTarget.releasePointerCapture(e.pointerId);
            }
          }
        }}
        onPointerCancel={() => {
          draggingRef.current = null;
        }}
        style={{
          backgroundColor: pureHueHex,
          backgroundImage:
            'linear-gradient(to top, #000000, transparent), linear-gradient(to right, #ffffff, transparent)',
        }}
        className="relative w-full h-[104px] rounded-lg overflow-hidden cursor-crosshair ring-1 ring-inset ring-black/12 dark:ring-white/15 touch-none"
      >
        <span
          style={{
            left: `${hsv.s * 100}%`,
            top: `${(1 - hsv.v) * 100}%`,
            backgroundColor: currentHex,
          }}
          className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 w-3.5 h-3.5 rounded-full border-2 border-white shadow-[0_1px_4px_rgba(0,0,0,0.45)]"
        />
      </div>

      {/* Slim Rainbow Hue Strip */}
      <div
        ref={hueRef}
        role="slider"
        aria-label="Color hue"
        aria-valuemin={0}
        aria-valuemax={360}
        aria-valuenow={Math.round(hsv.h)}
        tabIndex={0}
        onPointerDown={(e) => {
          e.stopPropagation();
          e.currentTarget.setPointerCapture(e.pointerId);
          draggingRef.current = 'hue';
          updateHueFromClient(e.clientX);
        }}
        onPointerMove={(e) => {
          if (draggingRef.current !== 'hue') return;
          updateHueFromClient(e.clientX);
        }}
        onPointerUp={(e) => {
          if (draggingRef.current === 'hue') {
            draggingRef.current = null;
            if (e.currentTarget.hasPointerCapture(e.pointerId)) {
              e.currentTarget.releasePointerCapture(e.pointerId);
            }
          }
        }}
        onPointerCancel={() => {
          draggingRef.current = null;
        }}
        style={{ background: HUE_LINEAR }}
        className="relative w-full h-3 rounded-full cursor-pointer ring-1 ring-inset ring-black/12 dark:ring-white/15 touch-none"
      >
        <span
          style={{
            left: `${(hsv.h / 360) * 100}%`,
            backgroundColor: pureHueHex,
          }}
          className="pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-3.5 h-3.5 rounded-full border-2 border-white shadow-[0_1px_3px_rgba(0,0,0,0.45)]"
        />
      </div>
    </div>
  );
});

interface DrawColorPopoverButtonProps {
  value: string;
  onChange: (hex: string) => void;
  title?: string;
  ariaLabel?: string;
  isCustomActive?: boolean;
  size?: 'xs' | 'sm';
  shape?: 'rounded' | 'circle';
}

/**
 * Lightweight rainbow swatch trigger that opens a tiny viewport-clamped
 * portal popover containing ONLY the visual 2D color pad + hue strip (zero number inputs).
 */
export const DrawColorPopoverButton = memo(function DrawColorPopoverButton({
  value,
  onChange,
  title = 'Custom color',
  ariaLabel = 'Custom color',
  isCustomActive = false,
  size = 'xs',
  shape = 'rounded',
}: DrawColorPopoverButtonProps) {
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number; flipUp: boolean } | null>(null);

  useLayoutEffect(() => {
    if (!open || !btnRef.current) {
      setPos(null);
      return;
    }
    const update = () => {
      const btn = btnRef.current;
      if (!btn) return;
      const rect = btn.getBoundingClientRect();
      const popW = 186;
      const popH = 148;
      const margin = 10;
      const left = Math.max(
        margin,
        Math.min(window.innerWidth - popW - margin, rect.left + rect.width / 2 - popW / 2)
      );
      const spaceBelow = window.innerHeight - rect.bottom;
      const flipUp = spaceBelow < popH + 12 && rect.top > popH + 12;
      const top = flipUp ? Math.max(margin, rect.top - 8) : rect.bottom + 8;
      setPos({ left, top, flipUp });
    };
    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (btnRef.current?.contains(t) || popRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const dimCls = size === 'sm' ? 'w-4 h-4' : 'w-[18px] h-[18px]';
  const radiusCls = shape === 'circle' ? 'rounded-full' : 'rounded-[5px]';

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        title={title}
        aria-label={ariaLabel}
        aria-expanded={open}
        style={{ background: RAINBOW_CONIC }}
        className={`${dimCls} ${radiusCls} relative inline-flex items-center justify-center border cursor-pointer transition-transform shrink-0 ${
          open || isCustomActive
            ? 'ring-2 ring-[#2563EB] dark:ring-[#60A5FA] ring-offset-1 dark:ring-offset-[#151923] scale-105 border-white/60'
            : 'border-black/15 dark:border-white/20 hover:scale-105'
        }`}
      >
        {isCustomActive && value.startsWith('#') && (
          <span
            style={{ backgroundColor: value }}
            className={`w-2 h-2 ${shape === 'circle' ? 'rounded-full' : 'rounded-[2px]'} ring-1 ring-white`}
          />
        )}
      </button>

      {open &&
        pos &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popRef}
            onPointerDown={(e) => e.stopPropagation()}
            style={{
              position: 'fixed',
              left: `${Math.round(pos.left)}px`,
              top: `${Math.round(pos.top)}px`,
              transform: pos.flipUp ? 'translateY(-100%)' : undefined,
              width: 186,
            }}
            className="z-[10000] rounded-xl bg-white/98 dark:bg-[#171b25]/98 border border-black/[0.09] dark:border-white/[0.11] shadow-[0_12px_28px_-6px_rgba(15,23,42,0.22)] dark:shadow-[0_14px_32px_-6px_rgba(0,0,0,0.65)] backdrop-blur-xl p-2.5 select-none"
          >
            <DrawColorPad value={value} onChange={onChange} />
          </div>,
          document.body
        )}
    </>
  );
});
