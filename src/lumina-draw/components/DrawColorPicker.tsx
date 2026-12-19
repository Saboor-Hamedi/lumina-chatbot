import React, { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { PaintBucket, Pipette } from 'lucide-react';
import {
  FILL_SWATCHES,
  resolveBgForTheme,
  resolveStrokeForTheme,
  STROKE_SWATCHES,
} from '../constants/defaults';
import type { FillStyle } from '../types/draw';

const MAX_RECENT_COLORS = 7;
let recentColorsStore: string[] = [];
const recentColorListeners = new Set<() => void>();

function normalizeHex6(raw: string): string | null {
  const clean = raw.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    return `#${clean
      .split('')
      .map((c) => c + c)
      .join('')
      .toLowerCase()}`;
  }
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return `#${clean.toLowerCase()}`;
  }
  return null;
}

/** Record a non-transparent hex color into the shared in-memory Recent Colors strip (max 7). */
export function recordRecentColor(hex: string): string[] {
  const normalized = normalizeHex6(hex);
  if (!normalized) return recentColorsStore;
  const next = [normalized, ...recentColorsStore.filter((c) => c !== normalized)].slice(
    0,
    MAX_RECENT_COLORS
  );
  if (
    next.length === recentColorsStore.length &&
    next.every((c, idx) => c === recentColorsStore[idx])
  ) {
    return recentColorsStore;
  }
  recentColorsStore = next;
  recentColorListeners.forEach((fn) => fn());
  return recentColorsStore;
}

export function getRecentColors(): string[] {
  return recentColorsStore;
}

export function clearRecentColorsForTest(): void {
  recentColorsStore = [];
  recentColorListeners.forEach((fn) => fn());
}

type CanvasEyedropperLauncher = (onPick: (hex: string) => void) => void;
let registeredEyedropperLauncher: CanvasEyedropperLauncher | null = null;
const eyedropperAvailabilityListeners = new Set<() => void>();

/** Register the workspace canvas pixel-sampler so every DrawColorPicker gets 1-click Eyedropper. */
export function registerCanvasEyedropperHandler(handler: CanvasEyedropperLauncher | null): void {
  registeredEyedropperLauncher = handler;
  eyedropperAvailabilityListeners.forEach((fn) => fn());
}

function useRecentColors(): string[] {
  const [colors, setColors] = useState<string[]>(() => recentColorsStore);
  useEffect(() => {
    const sync = () => setColors(recentColorsStore);
    recentColorListeners.add(sync);
    sync();
    return () => {
      recentColorListeners.delete(sync);
    };
  }, []);
  return colors;
}

function useHasEyedropper(): boolean {
  const [available, setAvailable] = useState<boolean>(
    () =>
      registeredEyedropperLauncher !== null ||
      (typeof window !== 'undefined' && 'EyeDropper' in window)
  );
  useEffect(() => {
    const sync = () =>
      setAvailable(
        registeredEyedropperLauncher !== null ||
          (typeof window !== 'undefined' && 'EyeDropper' in window)
      );
    eyedropperAvailabilityListeners.add(sync);
    sync();
    return () => {
      eyedropperAvailabilityListeners.delete(sync);
    };
  }, []);
  return available;
}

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

const HUE_LINEAR =
  'linear-gradient(to right, #ff0000 0%, #ffff00 17%, #00ff00 33%, #00ffff 50%, #0000ff 67%, #ff00ff 83%, #ff0000 100%)';

const CHECKER_BG =
  'repeating-conic-gradient(#cbd5e1 0% 25%, transparent 0% 50%) 50% / 7px 7px';

const FILL_STYLE_OPTIONS: Array<{ value: FillStyle; label: string }> = [
  { value: 'solid', label: 'Solid' },
  { value: 'tint', label: 'Glass' },
  { value: 'hachure', label: 'Hatch' },
  { value: 'cross-hatch', label: 'Cross' },
];

export interface DrawColorSwatch {
  value: string;
  label: string;
  kind?: 'clear' | 'tint' | 'solid';
}

interface DrawColorPadProps {
  value: string;
  onChange: (hex: string) => void;
  onCommitHex?: (hex: string) => void;
  onPickEyedropper?: () => void;
}

/**
 * Ultra-lightweight pure-visual 2D Saturation/Value pad + Hue slider (+ optional Eyedropper trigger).
 * Zero native OS dialog, zero number inputs, rAF-throttled 60fps dragging.
 */
export const DrawColorPad = memo(function DrawColorPad({
  value,
  onChange,
  onCommitHex,
  onPickEyedropper,
}: DrawColorPadProps) {
  const [hsv, setHsv] = useState<HsvColor>(() =>
    value && value.startsWith('#') ? hexToHsv(value) : { h: 217, s: 0.84, v: 0.92 }
  );
  const draggingRef = useRef<'sv' | 'hue' | null>(null);
  const hsvRef = useRef(hsv);
  hsvRef.current = hsv;
  const padRef = useRef<HTMLDivElement>(null);
  const hueRef = useRef<HTMLDivElement>(null);
  const svThumbRef = useRef<HTMLSpanElement>(null);
  const hueThumbRef = useRef<HTMLSpanElement>(null);
  const dragRectRef = useRef<DOMRect | null>(null);
  const rafRef = useRef<number | null>(null);
  const pendingHexRef = useRef<string | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    if (draggingRef.current) return;
    if (!value || !value.startsWith('#')) return;
    const parsed = hexToHsv(value);
    setHsv((prev) => {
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

  const syncDomDirect = useCallback((next: HsvColor) => {
    const pureHue = hsvToHex(next.h, 1, 1);
    const curHex = hsvToHex(next.h, next.s, next.v);
    if (padRef.current) {
      padRef.current.style.backgroundColor = pureHue;
    }
    if (svThumbRef.current) {
      svThumbRef.current.style.left = `${next.s * 100}%`;
      svThumbRef.current.style.top = `${(1 - next.v) * 100}%`;
      svThumbRef.current.style.backgroundColor = curHex;
    }
    if (hueThumbRef.current) {
      hueThumbRef.current.style.left = `${(next.h / 360) * 100}%`;
      hueThumbRef.current.style.backgroundColor = pureHue;
    }
    return curHex;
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
      const rect = dragRectRef.current ?? padRef.current?.getBoundingClientRect();
      if (!rect) return;
      const s = clamp01((clientX - rect.left) / Math.max(1, rect.width));
      const v = clamp01(1 - (clientY - rect.top) / Math.max(1, rect.height));
      const next: HsvColor = { h: hsvRef.current.h, s, v };
      hsvRef.current = next;
      const curHex = syncDomDirect(next);
      emitHex(curHex);
    },
    [emitHex, syncDomDirect]
  );

  const updateHueFromClient = useCallback(
    (clientX: number) => {
      const rect = dragRectRef.current ?? hueRef.current?.getBoundingClientRect();
      if (!rect) return;
      const ratio = clamp01((clientX - rect.left) / Math.max(1, rect.width));
      const h = ratio * 360;
      const s = hsvRef.current.s < 0.02 && hsvRef.current.v > 0.95 ? 0.78 : hsvRef.current.s;
      const v = hsvRef.current.v < 0.02 ? 0.85 : hsvRef.current.v;
      const next: HsvColor = { h, s, v };
      hsvRef.current = next;
      const curHex = syncDomDirect(next);
      emitHex(curHex);
    },
    [emitHex, syncDomDirect]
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
          dragRectRef.current = e.currentTarget.getBoundingClientRect();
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
            dragRectRef.current = null;
            if (e.currentTarget.hasPointerCapture(e.pointerId)) {
              e.currentTarget.releasePointerCapture(e.pointerId);
            }
            setHsv({ ...hsvRef.current });
            const finalHex = hsvToHex(hsvRef.current.h, hsvRef.current.s, hsvRef.current.v);
            onChangeRef.current(finalHex);
            onCommitHex?.(finalHex);
          }
        }}
        onPointerCancel={() => {
          draggingRef.current = null;
          dragRectRef.current = null;
          setHsv({ ...hsvRef.current });
        }}
        style={{
          backgroundColor: pureHueHex,
          backgroundImage:
            'linear-gradient(to top, #000000, transparent), linear-gradient(to right, #ffffff, transparent)',
        }}
        className="relative w-full h-[96px] rounded-lg overflow-hidden cursor-crosshair ring-1 ring-inset ring-black/12 dark:ring-white/15 touch-none"
      >
        <span
          ref={svThumbRef}
          style={{
            left: `${hsv.s * 100}%`,
            top: `${(1 - hsv.v) * 100}%`,
            backgroundColor: currentHex,
            willChange: 'left, top',
          }}
          className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 w-3.5 h-3.5 rounded-full border-2 border-white shadow-[0_1px_4px_rgba(0,0,0,0.45)]"
        />
      </div>

      {/* Slim Rainbow Hue Strip + 1-click Canvas Eyedropper */}
      <div className="flex items-center gap-2">
        {onPickEyedropper && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onPickEyedropper();
            }}
            title="Pick color from canvas"
            aria-label="Pick color from canvas"
            className="w-6 h-6 rounded-md shrink-0 flex items-center justify-center bg-black/[0.04] dark:bg-white/[0.06] text-[#475569] dark:text-[#CBD5E1] hover:bg-[#2563EB]/14 hover:text-[#2563EB] dark:hover:bg-[#3B82F6]/22 dark:hover:text-[#60A5FA] transition-colors cursor-pointer"
          >
            <Pipette className="w-3.5 h-3.5" />
          </button>
        )}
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
            dragRectRef.current = e.currentTarget.getBoundingClientRect();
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
              dragRectRef.current = null;
              if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                e.currentTarget.releasePointerCapture(e.pointerId);
              }
              setHsv({ ...hsvRef.current });
              const finalHex = hsvToHex(hsvRef.current.h, hsvRef.current.s, hsvRef.current.v);
              onChangeRef.current(finalHex);
              onCommitHex?.(finalHex);
            }
          }}
          onPointerCancel={() => {
            draggingRef.current = null;
            dragRectRef.current = null;
            setHsv({ ...hsvRef.current });
          }}
          style={{ background: HUE_LINEAR }}
          className="relative flex-1 h-3 rounded-full cursor-pointer ring-1 ring-inset ring-black/12 dark:ring-white/15 touch-none"
        >
          <span
            ref={hueThumbRef}
            style={{
              left: `${(hsv.h / 360) * 100}%`,
              backgroundColor: pureHueHex,
              willChange: 'left',
            }}
            className="pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-3.5 h-3.5 rounded-full border-2 border-white shadow-[0_1px_3px_rgba(0,0,0,0.45)]"
          />
        </div>
      </div>
    </div>
  );
});

export interface DrawColorPickerProps {
  mode: 'stroke' | 'fill';
  value: string;
  onChange: (color: string, meta?: { kind?: 'clear' | 'tint' | 'solid' | 'custom' }) => void;
  isDark?: boolean;
  label?: string;
  tooltip?: string;
  variant?: 'field' | 'icon' | 'dot';
  swatches?: DrawColorSwatch[];
  fillStyle?: FillStyle;
  showFillStyles?: boolean;
  onChangeFillStyle?: (style: FillStyle) => void;
  closeTriggerKey?: string;
  disabled?: boolean;
  className?: string;
}

/**
 * Standalone, lightweight, pure-visual color picker shared across every canvas panel
 * (Toolbar, Floating Selection Bar, Properties Inspector, and Layers).
 * Opens a viewport-clamped portal popover with quick swatches + 2D color pad + hue strip
 * (plus optional Fill Style controls) with zero number inputs and zero OS dialogs.
 */
export const DrawColorPicker = memo(function DrawColorPicker({
  mode,
  value,
  onChange,
  isDark = false,
  label,
  tooltip,
  variant = 'icon',
  swatches,
  fillStyle = 'solid',
  showFillStyles = false,
  onChangeFillStyle,
  closeTriggerKey,
  disabled = false,
  className = '',
}: DrawColorPickerProps) {
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number; flipUp: boolean } | null>(null);
  const recentColors = useRecentColors();
  const hasEyedropper = useHasEyedropper();

  const palette: DrawColorSwatch[] = swatches ?? (mode === 'fill' ? FILL_SWATCHES : STROKE_SWATCHES);
  const isTransparent = !value || value === 'transparent';
  const displayColor = isTransparent
    ? 'transparent'
    : mode === 'fill'
      ? resolveBgForTheme(value, isDark)
      : resolveStrokeForTheme(value, isDark);

  const effectiveLabel = label ?? (mode === 'fill' ? 'Fill' : 'Stroke');
  const effectiveTooltip = tooltip ?? `${effectiveLabel} color`;

  const handleLaunchEyedropper = useCallback(() => {
    setOpen(false);
    const applySampled = (hex: string) => {
      recordRecentColor(hex);
      onChange(hex, { kind: 'custom' });
    };
    if (registeredEyedropperLauncher) {
      registeredEyedropperLauncher(applySampled);
      return;
    }
    const WinEyeDropper = (
      window as unknown as { EyeDropper?: new () => { open: () => Promise<{ sRGBHex: string }> } }
    ).EyeDropper;
    if (WinEyeDropper) {
      void new WinEyeDropper()
        .open()
        .then((res) => {
          if (res?.sRGBHex) applySampled(res.sRGBHex);
        })
        .catch(() => {});
    }
  }, [onChange]);

  useEffect(() => {
    setOpen(false);
  }, [closeTriggerKey]);

  useLayoutEffect(() => {
    if (!open || !btnRef.current) {
      setPos(null);
      return;
    }
    const update = () => {
      const btn = btnRef.current;
      if (!btn) return;
      const rect = btn.getBoundingClientRect();
      const popW = 208;
      const hasFillBar = mode === 'fill' && showFillStyles && !isTransparent && Boolean(onChangeFillStyle);
      const swatchRows = Math.ceil(palette.length / 7);
      const recentExtra = recentColors.length > 0 ? 40 : 0;
      const popH = 156 + swatchRows * 28 + recentExtra + (hasFillBar ? 34 : 0);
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
  }, [open, mode, palette.length, recentColors.length, showFillStyles, isTransparent, onChangeFillStyle]);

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

  const handleToggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (disabled) return;
    setOpen((v) => !v);
  };

  const swatchPreviewStyle: React.CSSProperties =
    displayColor === 'transparent' ? { background: CHECKER_BG } : { backgroundColor: displayColor };

  return (
    <>
      {variant === 'field' ? (
        <button
          ref={btnRef}
          type="button"
          disabled={disabled}
          onClick={handleToggle}
          onPointerDown={(e) => e.stopPropagation()}
          title={effectiveTooltip}
          aria-label={effectiveTooltip}
          aria-expanded={open}
          className={`flex-1 min-w-0 h-7 px-2 rounded-lg border flex items-center gap-1.5 text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-40 ${
            open
              ? 'border-[#2563EB] dark:border-[#60A5FA] bg-[#2563EB]/8 dark:bg-[#3B82F6]/16 text-[#181B20] dark:text-[#ECEFF4]'
              : 'border-black/[0.08] dark:border-white/[0.1] bg-black/[0.025] dark:bg-white/[0.04] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] text-[#334155] dark:text-[#CBD5E1]'
          } ${className}`}
        >
          {mode === 'stroke' ? (
            <span
              className="w-3.5 h-3.5 rounded-full shrink-0 border-[2.5px] bg-transparent shadow-2xs"
              style={{ borderColor: displayColor === 'transparent' ? '#64748B' : displayColor }}
            />
          ) : (
            <span
              className="w-3.5 h-3.5 rounded-[4px] shrink-0 border border-black/20 dark:border-white/25"
              style={swatchPreviewStyle}
            />
          )}
          <span className="truncate">{effectiveLabel}</span>
        </button>
      ) : variant === 'dot' ? (
        <button
          ref={btnRef}
          type="button"
          disabled={disabled}
          onClick={handleToggle}
          onPointerDown={(e) => e.stopPropagation()}
          title={effectiveTooltip}
          aria-label={effectiveTooltip}
          aria-expanded={open}
          className={`w-3.5 h-3.5 rounded-full shrink-0 border transition-transform cursor-pointer disabled:opacity-40 ${
            open
              ? 'ring-2 ring-[#2563EB] dark:ring-[#60A5FA] ring-offset-1 dark:ring-offset-[#151923] scale-110 border-white/60'
              : 'border-black/20 dark:border-white/25 hover:scale-115'
          } ${className}`}
          style={swatchPreviewStyle}
        />
      ) : (
        <button
          ref={btnRef}
          type="button"
          disabled={disabled}
          onClick={handleToggle}
          onPointerDown={(e) => e.stopPropagation()}
          data-lumina-tooltip={effectiveTooltip}
          aria-label={effectiveTooltip}
          aria-expanded={open}
          className={`h-7 px-1.5 rounded-lg shrink-0 flex items-center justify-center gap-1 transition-all duration-100 active:scale-[0.94] cursor-pointer disabled:opacity-40 ${
            open
              ? 'bg-[#2563EB]/14 dark:bg-[#3B82F6]/22 text-[#2563EB] dark:text-[#60A5FA]'
              : 'text-[#4B5563] dark:text-[#CBD5E1] hover:bg-black/[0.06] dark:hover:bg-white/[0.08]'
          } ${className}`}
        >
          {mode === 'fill' ? (
            <>
              <PaintBucket className="w-3.5 h-3.5 shrink-0" />
              <span
                className="w-3.5 h-3.5 rounded-[4px] border border-black/20 dark:border-white/25 shrink-0"
                style={swatchPreviewStyle}
              />
            </>
          ) : (
            <span
              className="w-4 h-4 rounded-full border-[2.5px] shrink-0 shadow-2xs ring-1 ring-black/10 dark:ring-white/15"
              style={{
                borderColor: displayColor === 'transparent' ? '#64748B' : displayColor,
                backgroundColor:
                  displayColor === 'transparent' ? 'transparent' : `${displayColor}22`,
              }}
            />
          )}
        </button>
      )}

      {open &&
        pos &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popRef}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'fixed',
              left: `${Math.round(pos.left)}px`,
              top: `${Math.round(pos.top)}px`,
              transform: pos.flipUp ? 'translateY(-100%)' : undefined,
              width: 208,
            }}
            className="z-[10000] rounded-xl bg-white dark:bg-[#171b25] border border-black/[0.09] dark:border-white/[0.11] shadow-[0_12px_28px_-6px_rgba(15,23,42,0.18)] dark:shadow-[0_14px_32px_-6px_rgba(0,0,0,0.62)] p-2.5 space-y-2.5 select-none"
          >
            {/* Quick Curated Swatches */}
            <div className="grid grid-cols-7 gap-1.5">
              {palette.map((swatch) => {
                const isSelected = value.toLowerCase() === swatch.value.toLowerCase();
                const swDisplay =
                  swatch.value === 'transparent'
                    ? 'transparent'
                    : mode === 'stroke'
                      ? resolveStrokeForTheme(swatch.value, isDark)
                      : swatch.value;
                return (
                  <button
                    key={swatch.value}
                    type="button"
                    onClick={() => {
                      if (swatch.value !== 'transparent') recordRecentColor(swatch.value);
                      onChange(swatch.value, { kind: swatch.kind });
                    }}
                    title={swatch.label}
                    aria-label={`${effectiveLabel}: ${swatch.label}`}
                    className={`w-[22px] h-[22px] rounded-md border cursor-pointer transition-transform ${
                      isSelected
                        ? 'ring-2 ring-[#2563EB] dark:ring-[#60A5FA] ring-offset-1 dark:ring-offset-[#171b25] scale-105'
                        : 'border-black/15 dark:border-white/15 hover:scale-105'
                    }`}
                    style={
                      swDisplay === 'transparent'
                        ? { background: CHECKER_BG }
                        : { backgroundColor: swDisplay }
                    }
                  />
                );
              })}
            </div>

            {/* Recent Colors Strip (in-memory, max 7) */}
            {recentColors.length > 0 && (
              <div className="space-y-1">
                <div className="text-[9.5px] font-medium uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
                  Recent
                </div>
                <div className="grid grid-cols-7 gap-1.5">
                  {recentColors.map((hex) => {
                    const isSelected = value.toLowerCase() === hex.toLowerCase();
                    return (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => {
                          recordRecentColor(hex);
                          onChange(hex, { kind: 'custom' });
                        }}
                        title={hex}
                        aria-label={`Recent color ${hex}`}
                        className={`w-[22px] h-[22px] rounded-md border cursor-pointer transition-transform ${
                          isSelected
                            ? 'ring-2 ring-[#2563EB] dark:ring-[#60A5FA] ring-offset-1 dark:ring-offset-[#171b25] scale-105'
                            : 'border-black/15 dark:border-white/15 hover:scale-105'
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    );
                  })}
                </div>
              </div>
            )}

            {/* Always-ready Lightweight Visual 2D Color Pad + Hue Strip + Eyedropper (zero number inputs) */}
            <DrawColorPad
              value={value.startsWith('#') ? value : mode === 'fill' ? '#2563eb' : '#181b20'}
              onChange={(hex) => onChange(hex, { kind: 'custom' })}
              onCommitHex={(hex) => recordRecentColor(hex)}
              onPickEyedropper={hasEyedropper ? handleLaunchEyedropper : undefined}
            />

            {/* Optional Fill Style Toggle Bar (Solid / Glass / Hatch / Cross) */}
            {mode === 'fill' && showFillStyles && !isTransparent && onChangeFillStyle && (
              <div className="pt-1 border-t border-black/[0.06] dark:border-white/[0.07]">
                <div className="p-0.5 rounded-[7px] bg-black/[0.04] dark:bg-white/[0.06] grid grid-cols-4 gap-0.5">
                  {FILL_STYLE_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => onChangeFillStyle(opt.value)}
                      className={`h-[22px] rounded-[5px] text-[10px] font-medium transition-colors cursor-pointer ${
                        fillStyle === opt.value
                          ? 'bg-[#2563EB] text-white dark:bg-[#3B82F6] shadow-2xs'
                          : 'text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.06] dark:hover:bg-white/[0.08]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>,
          document.body
        )}
    </>
  );
});
