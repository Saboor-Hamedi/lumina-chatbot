/**
 * Slide3DOverlayRenderer
 * Lightweight, GPU-accelerated procedural 3D renderer for slide overlays.
 * Supports:
 * - '3d-text': true multi-layer extruded perspective typography with finish shaders
 *   (metallic, glossy, matte, neon, glass), tilt, depth, and crisp drop shadow.
 * - '3d-shape': shaded isometric/3D vector geometry (cube, sphere, cylinder, pyramid,
 *   torus, diamond, star, hex-logo, shield-logo, ring) with optional embossed monogram.
 *
 * Works identically across Windows, macOS, and Linux with zero WebGL context limits.
 *
 * Module guideline: Keep this file focused and strictly under 700 lines of code.
 */

import type { Slide3DFinish, Slide3DShapeKind, SlideOverlayElement } from '../slideTypes';

interface Slide3DOverlayRendererProps {
  overlay: SlideOverlayElement;
  fallbackColor: string;
  editable?: boolean;
}

/** Shifts a hex color lighter (amount > 0) or darker (amount < 0) by 0..1 ratio. */
function shadeHex(hex: string, amount: number): string {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  if (!Number.isFinite(num)) return hex;
  const r = (num >> 16) & 0xff;
  const g = (num >> 8) & 0xff;
  const b = num & 0xff;
  const target = amount >= 0 ? 255 : 0;
  const t = Math.min(1, Math.abs(amount));
  const mix = (ch: number) => Math.round(ch + (target - ch) * t);
  return `rgb(${mix(r)}, ${mix(g)}, ${mix(b)})`;
}

function build3DTextShadow(
  baseColor: string,
  depth: number,
  finish: Slide3DFinish
): string {
  const layers: string[] = [];
  const count = Math.max(2, Math.min(18, Math.round(depth)));
  for (let i = 1; i <= count; i++) {
    const shade = -0.18 - (i / count) * 0.42;
    layers.push(`${i}px ${i}px 0 ${shadeHex(baseColor, shade)}`);
  }
  if (finish === 'neon') {
    layers.push(`0 0 10px ${baseColor}`);
    layers.push(`0 0 22px ${shadeHex(baseColor, 0.2)}`);
  }
  layers.push(`${count + 2}px ${count + 5}px ${count + 10}px rgba(15, 23, 42, 0.36)`);
  return layers.join(', ');
}

function render3DShapeSvg(
  shape: Slide3DShapeKind,
  base: string,
  accent: string,
  finish: Slide3DFinish,
  monogram: string | undefined,
  gradId: string
) {
  const light = shadeHex(base, finish === 'metallic' ? 0.55 : 0.38);
  const dark = shadeHex(base, -0.35);
  const deep = shadeHex(base, -0.58);
  const rim = finish === 'glass' ? 'rgba(255,255,255,0.65)' : shadeHex(accent, 0.35);
  const fillOpacity = finish === 'glass' ? 0.72 : 1;

  const glowFilter =
    finish === 'neon' ? (
      <filter id={`${gradId}-glow`} x="-40%" y="-40%" width="180%" height="180%">
        <feGaussianBlur stdDeviation="3.5" result="b" />
        <feMerge>
          <feMergeNode in="b" />
          <feMergeNode in="SourceGraphic" />
        </feMerge>
      </filter>
    ) : null;

  const svgFilter = finish === 'neon' ? `url(#${gradId}-glow)` : undefined;

  const monogramNode = monogram ? (
    <text
      x="50"
      y="56"
      textAnchor="middle"
      dominantBaseline="middle"
      fill="#FFFFFF"
      fontWeight="800"
      fontSize={monogram.length > 2 ? 17 : monogram.length === 2 ? 23 : 28}
      style={{
        fontFamily: 'Inter, system-ui, sans-serif',
        textShadow: '0 2px 6px rgba(0,0,0,0.45)',
        letterSpacing: '0.02em',
      }}
    >
      {monogram}
    </text>
  ) : null;

  switch (shape) {
    case 'sphere':
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full overflow-visible" style={{ filter: svgFilter }}>
          <defs>
            {glowFilter}
            <radialGradient id={`${gradId}-sph`} cx="34%" cy="30%" r="68%">
              <stop offset="0%" stopColor={finish === 'matte' ? light : '#FFFFFF'} stopOpacity={finish === 'glossy' || finish === 'metallic' ? 0.95 : 0.65} />
              <stop offset="28%" stopColor={light} />
              <stop offset="72%" stopColor={base} />
              <stop offset="100%" stopColor={deep} />
            </radialGradient>
          </defs>
          <ellipse cx="50" cy="91" rx="28" ry="6" fill="rgba(15,23,42,0.28)" />
          <circle cx="50" cy="48" r="38" fill={`url(#${gradId}-sph)`} fillOpacity={fillOpacity} stroke={finish === 'glass' ? rim : 'none'} strokeWidth="1.5" />
          {(finish === 'glossy' || finish === 'glass') && (
            <ellipse cx="36" cy="30" rx="11" ry="6" transform="rotate(-28 36 30)" fill="rgba(255,255,255,0.48)" />
          )}
          {monogramNode}
        </svg>
      );

    case 'pyramid':
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full overflow-visible" style={{ filter: svgFilter }}>
          <defs>
            {glowFilter}
            <linearGradient id={`${gradId}-pl`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor={light} />
              <stop offset="100%" stopColor={base} />
            </linearGradient>
            <linearGradient id={`${gradId}-pr`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor={dark} />
              <stop offset="100%" stopColor={deep} />
            </linearGradient>
          </defs>
          <ellipse cx="50" cy="88" rx="34" ry="7" fill="rgba(15,23,42,0.28)" />
          <polygon points="50,12 14,80 50,86" fill={`url(#${gradId}-pl)`} fillOpacity={fillOpacity} />
          <polygon points="50,12 86,80 50,86" fill={`url(#${gradId}-pr)`} fillOpacity={fillOpacity} />
          <line x1="50" y1="12" x2="50" y2="86" stroke="rgba(255,255,255,0.4)" strokeWidth="1" />
          {monogramNode}
        </svg>
      );

    case 'cylinder':
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full overflow-visible" style={{ filter: svgFilter }}>
          <defs>
            {glowFilter}
            <linearGradient id={`${gradId}-cyl`} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor={dark} />
              <stop offset="32%" stopColor={light} />
              <stop offset="70%" stopColor={base} />
              <stop offset="100%" stopColor={deep} />
            </linearGradient>
          </defs>
          <ellipse cx="50" cy="88" rx="32" ry="7" fill="rgba(15,23,42,0.28)" />
          <path d="M18,26 L18,74 A32,12 0 0,0 82,74 L82,26 Z" fill={`url(#${gradId}-cyl)`} fillOpacity={fillOpacity} />
          <ellipse cx="50" cy="26" rx="32" ry="12" fill={light} fillOpacity={fillOpacity} stroke="rgba(255,255,255,0.45)" strokeWidth="1.2" />
          {monogramNode}
        </svg>
      );

    case 'torus':
    case 'ring':
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full overflow-visible" style={{ filter: svgFilter }}>
          <defs>
            {glowFilter}
            <linearGradient id={`${gradId}-tor`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor={light} />
              <stop offset="50%" stopColor={base} />
              <stop offset="100%" stopColor={deep} />
            </linearGradient>
          </defs>
          <ellipse cx="50" cy="88" rx="30" ry="6" fill="rgba(15,23,42,0.26)" />
          <circle cx="50" cy="52" r="32" fill="none" stroke={deep} strokeWidth={shape === 'torus' ? '18' : '11'} />
          <circle cx="50" cy="48" r="32" fill="none" stroke={`url(#${gradId}-tor)`} strokeWidth={shape === 'torus' ? '18' : '11'} strokeOpacity={fillOpacity} />
          <path d="M26,34 A28,28 0 0,1 66,24" fill="none" stroke="rgba(255,255,255,0.52)" strokeWidth="3.5" strokeLinecap="round" />
          {monogramNode}
        </svg>
      );

    case 'diamond':
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full overflow-visible" style={{ filter: svgFilter }}>
          <defs>{glowFilter}</defs>
          <ellipse cx="50" cy="91" rx="22" ry="5" fill="rgba(15,23,42,0.25)" />
          <polygon points="50,8 84,36 50,88 16,36" fill={dark} fillOpacity={fillOpacity} />
          <polygon points="50,8 30,36 16,36" fill={light} fillOpacity={fillOpacity} />
          <polygon points="50,8 70,36 30,36" fill={shadeHex(base, 0.5)} fillOpacity={fillOpacity} />
          <polygon points="50,8 84,36 70,36" fill={base} fillOpacity={fillOpacity} />
          <polygon points="30,36 50,88 16,36" fill={base} fillOpacity={fillOpacity} />
          <polygon points="70,36 50,88 30,36" fill={dark} fillOpacity={fillOpacity} />
          <polygon points="84,36 50,88 70,36" fill={deep} fillOpacity={fillOpacity} />
          {monogramNode}
        </svg>
      );

    case 'star':
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full overflow-visible" style={{ filter: svgFilter }}>
          <defs>
            {glowFilter}
            <linearGradient id={`${gradId}-st`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor={light} />
              <stop offset="55%" stopColor={base} />
              <stop offset="100%" stopColor={dark} />
            </linearGradient>
          </defs>
          <polygon
            points="50,14 61,40 88,43 67,61 73,88 50,74 27,88 33,61 12,43 39,40"
            fill={deep}
          />
          <polygon
            points="50,9 61,35 88,38 67,56 73,83 50,69 27,83 33,56 12,38 39,35"
            fill={`url(#${gradId}-st)`}
            fillOpacity={fillOpacity}
            stroke="rgba(255,255,255,0.4)"
            strokeWidth="1.2"
          />
          {monogramNode}
        </svg>
      );

    case 'hex-logo':
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full overflow-visible" style={{ filter: svgFilter }}>
          <defs>
            {glowFilter}
            <linearGradient id={`${gradId}-hex`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor={light} />
              <stop offset="55%" stopColor={base} />
              <stop offset="100%" stopColor={accent} />
            </linearGradient>
          </defs>
          <polygon points="50,14 86,34 86,74 50,94 14,74 14,34" fill={deep} />
          <polygon
            points="50,8 86,28 86,68 50,88 14,68 14,28"
            fill={`url(#${gradId}-hex)`}
            fillOpacity={fillOpacity}
            stroke="rgba(255,255,255,0.55)"
            strokeWidth="2"
          />
          <polygon points="50,18 76,33 76,63 50,78 24,63 24,33" fill="none" stroke="rgba(255,255,255,0.28)" strokeWidth="1.2" />
          {monogramNode}
        </svg>
      );

    case 'shield-logo':
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full overflow-visible" style={{ filter: svgFilter }}>
          <defs>
            {glowFilter}
            <linearGradient id={`${gradId}-sh`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor={light} />
              <stop offset="50%" stopColor={base} />
              <stop offset="100%" stopColor={accent} />
            </linearGradient>
          </defs>
          <path d="M50,13 L84,26 L84,54 C84,74 68,87 50,94 C32,87 16,74 16,54 L16,26 Z" fill={deep} />
          <path
            d="M50,8 L84,21 L84,49 C84,69 68,82 50,89 C32,82 16,69 16,49 L16,21 Z"
            fill={`url(#${gradId}-sh)`}
            fillOpacity={fillOpacity}
            stroke="rgba(255,255,255,0.55)"
            strokeWidth="2"
          />
          <path d="M50,16 L76,26 L76,48 C76,64 64,74 50,80" fill="none" stroke="rgba(255,255,255,0.26)" strokeWidth="1.5" />
          {monogramNode}
        </svg>
      );

    case 'cube':
    default:
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full overflow-visible" style={{ filter: svgFilter }}>
          <defs>
            {glowFilter}
            <linearGradient id={`${gradId}-ct`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor={shadeHex(base, 0.52)} />
              <stop offset="100%" stopColor={light} />
            </linearGradient>
            <linearGradient id={`${gradId}-cl`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={base} />
              <stop offset="100%" stopColor={dark} />
            </linearGradient>
            <linearGradient id={`${gradId}-cr`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={dark} />
              <stop offset="100%" stopColor={deep} />
            </linearGradient>
          </defs>
          <ellipse cx="50" cy="91" rx="30" ry="6" fill="rgba(15,23,42,0.28)" />
          <polygon points="50,11 86,31 50,51 14,31" fill={`url(#${gradId}-ct)`} fillOpacity={fillOpacity} stroke="rgba(255,255,255,0.4)" strokeWidth="1" />
          <polygon points="14,31 50,51 50,88 14,68" fill={`url(#${gradId}-cl)`} fillOpacity={fillOpacity} stroke="rgba(255,255,255,0.22)" strokeWidth="1" />
          <polygon points="86,31 50,51 50,88 86,68" fill={`url(#${gradId}-cr)`} fillOpacity={fillOpacity} stroke="rgba(255,255,255,0.14)" strokeWidth="1" />
          {monogramNode}
        </svg>
      );
  }
}

export function Slide3DOverlayRenderer({
  overlay,
  fallbackColor,
  editable,
}: Slide3DOverlayRendererProps) {
  const s3 = overlay.style3d ?? {};
  const baseColor = overlay.color || fallbackColor || '#2563EB';
  const accentColor = s3.accentColor || shadeHex(baseColor, -0.22);
  const finish: Slide3DFinish = s3.finish ?? 'metallic';
  const depth = s3.depth ?? 8;
  const rotateX = s3.rotateX ?? (overlay.kind === '3d-text' ? 12 : 0);
  const rotateY = s3.rotateY ?? (overlay.kind === '3d-text' ? -14 : 0);

  if (overlay.kind === '3d-text') {
    const label = (overlay.text || '3D Title').trim();
    const fontSize = overlay.fontSize ?? Math.max(22, Math.min(54, Math.round(420 / Math.max(6, label.length * 0.85))));
    const frontColor =
      finish === 'neon'
        ? '#FFFFFF'
        : finish === 'metallic'
          ? shadeHex(baseColor, 0.35)
          : finish === 'glossy'
            ? shadeHex(baseColor, 0.18)
            : baseColor;

    return (
      <div className="relative w-full h-full flex items-center justify-center px-2 select-none group/td">
        <div
          className="text-center font-extrabold leading-[1.08] tracking-tight break-words w-full"
          style={{
            fontSize: `${fontSize}px`,
            color: frontColor,
            transform: `perspective(680px) rotateX(${rotateX}deg) rotateY(${rotateY}deg)`,
            transformStyle: 'preserve-3d',
            textShadow: build3DTextShadow(baseColor, depth, finish),
          }}
        >
          {label}
        </div>
        {editable && (
          <span className="absolute -bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/60 text-white text-[9px] font-semibold opacity-0 group-hover/td:opacity-100 transition-opacity pointer-events-none">
            3D Text
          </span>
        )}
      </div>
    );
  }

  // '3d-shape' (cube, sphere, cylinder, pyramid, torus, diamond, star, hex-logo, shield-logo, ring)
  const shape = s3.shape3d ?? 'cube';
  const monogram = s3.monogram || (shape === 'hex-logo' || shape === 'shield-logo' ? overlay.text?.slice(0, 3) : undefined);

  return (
    <div className="relative w-full h-full flex flex-col items-center justify-center p-1 select-none group/td">
      <div
        className="w-full h-full flex items-center justify-center"
        style={{
          transform: rotateX || rotateY ? `perspective(680px) rotateX(${rotateX}deg) rotateY(${rotateY}deg)` : undefined,
        }}
      >
        {render3DShapeSvg(shape, baseColor, accentColor, finish, monogram, `s3d-${overlay.id}`)}
      </div>
      {editable && (
        <span className="absolute bottom-0.5 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded bg-black/60 text-white text-[9px] font-semibold opacity-0 group-hover/td:opacity-100 transition-opacity pointer-events-none whitespace-nowrap">
          3D · {shape}
        </span>
      )}
    </div>
  );
}
