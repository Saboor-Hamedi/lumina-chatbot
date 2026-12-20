/**
 * TemplateThumbnailPreview
 * Accurate, lightweight miniature slide preview used in both the Slides Design
 * ribbon and the Template Gallery panel. Mirrors each template's exact
 * background gradient, geometric motif, display typography, surface cards, and
 * accent palette from `SlideCanvas.tsx`.
 */

import { memo } from 'react';
import { Check } from 'lucide-react';
import type { SlideTemplateSpec } from '../slideTypes';

interface TemplateThumbnailPreviewProps {
  tpl: SlideTemplateSpec;
  size: 'ribbon' | 'menu' | 'card';
  active?: boolean;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const num = parseInt(full, 16);
  if (!Number.isFinite(num)) return `rgba(59,130,246,${alpha})`;
  return `rgba(${(num >> 16) & 255},${(num >> 8) & 255},${num & 255},${alpha})`;
}

function MiniMotifSvg({ tpl, uid }: { tpl: SlideTemplateSpec; uid: string }) {
  switch (tpl.motif) {
    case 'architectural-grid':
      return (
        <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 160 90" aria-hidden="true">
          {[32, 64, 96, 128].map((x) => (
            <line
              key={`v-${x}`}
              x1={x}
              y1="0"
              x2={x}
              y2="90"
              stroke={hexToRgba(tpl.accent, tpl.isDark ? 0.16 : 0.12)}
              strokeWidth="0.7"
            />
          ))}
          {[30, 60].map((y) => (
            <line
              key={`h-${y}`}
              x1="0"
              y1={y}
              x2="160"
              y2={y}
              stroke={hexToRgba(tpl.accent, tpl.isDark ? 0.16 : 0.12)}
              strokeWidth="0.7"
            />
          ))}
          <rect x="0" y="0" width="160" height="3.5" fill={tpl.accent} />
        </svg>
      );
    case 'split-rail':
      return (
        <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 160 90" aria-hidden="true">
          <rect x="0" y="0" width="11" height="90" fill={hexToRgba(tpl.accent, tpl.isDark ? 0.24 : 0.16)} />
          <rect x="0" y="0" width="3.5" height="90" fill={tpl.accent} />
        </svg>
      );
    case 'editorial-rule':
      return (
        <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 160 90" aria-hidden="true">
          <line x1="10" y1="10" x2="150" y2="10" stroke={hexToRgba(tpl.titleColor, 0.24)} strokeWidth="0.8" />
          <line x1="10" y1="80" x2="150" y2="80" stroke={hexToRgba(tpl.titleColor, 0.24)} strokeWidth="0.8" />
          <rect x="10" y="9" width="22" height="2.4" fill={tpl.accent} />
        </svg>
      );
    case 'swiss-blocks':
      return (
        <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 160 90" aria-hidden="true">
          <rect x="10" y="0" width="4" height="14" fill={tpl.accent} />
          <rect x="132" y="0" width="28" height="90" fill={hexToRgba(tpl.accentSecondary, 0.14)} />
        </svg>
      );
    case 'corner-frame':
      return (
        <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 160 90" aria-hidden="true">
          <rect
            x="6"
            y="6"
            width="148"
            height="78"
            fill="none"
            stroke={hexToRgba(tpl.accent, 0.45)}
            strokeWidth="0.8"
          />
          <rect x="6" y="6" width="12" height="2" fill={tpl.accent} />
          <rect x="6" y="6" width="2" height="12" fill={tpl.accent} />
          <rect x="142" y="82" width="12" height="2" fill={tpl.accent} />
          <rect x="152" y="72" width="2" height="12" fill={tpl.accent} />
        </svg>
      );
    case 'subtle-orb':
      return (
        <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 160 90" aria-hidden="true">
          <defs>
            <radialGradient id={`mOrbA-${uid}`} cx="86%" cy="18%" r="54%">
              <stop offset="0%" stopColor={tpl.accent} stopOpacity="0.42" />
              <stop offset="100%" stopColor={tpl.accent} stopOpacity="0" />
            </radialGradient>
            <radialGradient id={`mOrbB-${uid}`} cx="14%" cy="86%" r="48%">
              <stop offset="0%" stopColor={tpl.accentSecondary} stopOpacity="0.32" />
              <stop offset="100%" stopColor={tpl.accentSecondary} stopOpacity="0" />
            </radialGradient>
          </defs>
          <rect width="160" height="90" fill={`url(#mOrbA-${uid})`} />
          <rect width="160" height="90" fill={`url(#mOrbB-${uid})`} />
        </svg>
      );
    case 'diagonal-band':
      return (
        <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 160 90" aria-hidden="true">
          <polygon
            points="118,0 160,0 160,90 136,90"
            fill={hexToRgba(tpl.accent, tpl.isDark ? 0.24 : 0.16)}
          />
          <polygon
            points="114,0 119,0 137,90 132,90"
            fill={hexToRgba(tpl.accentSecondary, 0.35)}
          />
        </svg>
      );
    case 'dot-matrix':
      return (
        <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 160 90" aria-hidden="true">
          <defs>
            <pattern id={`mDots-${uid}`} width="12" height="12" patternUnits="userSpaceOnUse">
              <circle cx="6" cy="6" r="0.9" fill={hexToRgba(tpl.accent, 0.34)} />
            </pattern>
          </defs>
          <rect width="160" height="90" fill={`url(#mDots-${uid})`} />
        </svg>
      );
    case 'monolith-bar':
      return (
        <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 160 90" aria-hidden="true">
          <rect x="10" y="10" width="16" height="2.6" fill={tpl.accent} />
          <rect x="0" y="76" width="160" height="14" fill={hexToRgba(tpl.accent, 0.16)} />
        </svg>
      );
    case 'blueprint':
      return (
        <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 160 90" aria-hidden="true">
          <defs>
            <pattern id={`mBp-${uid}`} width="12" height="12" patternUnits="userSpaceOnUse">
              <path d="M 12 0 L 0 0 0 12" fill="none" stroke={hexToRgba(tpl.accent, 0.24)} strokeWidth="0.6" />
            </pattern>
          </defs>
          <rect width="160" height="90" fill={`url(#mBp-${uid})`} />
          <rect x="6" y="6" width="148" height="78" fill="none" stroke={hexToRgba(tpl.accent, 0.45)} strokeWidth="0.8" />
        </svg>
      );
  }
}

export const TemplateThumbnailPreview = memo(function TemplateThumbnailPreview({
  tpl,
  size,
  active = false,
}: TemplateThumbnailPreviewProps) {
  const uid = `${size}-${tpl.id}`;

  if (size === 'ribbon') {
    return (
      <div
        className="relative w-[68px] h-[36px] rounded-[4px] overflow-hidden border flex flex-col justify-between p-1"
        style={{
          background: `linear-gradient(135deg, ${tpl.bg} 0%, ${tpl.bgSecondary} 100%)`,
          borderColor: tpl.surfaceBorder,
        }}
      >
        <MiniMotifSvg tpl={tpl} uid={uid} />

        {/* Miniature headline + accent bar */}
        <div className="relative z-10 flex items-start justify-between gap-1 pl-0.5">
          <div className="min-w-0">
            <div
              className="text-[9.5px] font-bold leading-none tracking-[-0.02em]"
              style={{ color: tpl.titleColor, fontFamily: tpl.displayFont }}
            >
              Aa
            </div>
            <div
              className="w-5 h-[1.5px] rounded-full mt-0.5"
              style={{ backgroundColor: tpl.accent }}
            />
          </div>
          {active && (
            <span
              className="w-3 h-3 rounded-full flex items-center justify-center shrink-0"
              style={{ backgroundColor: tpl.accent, color: tpl.accentText }}
            >
              <Check className="w-2 h-2" strokeWidth={3} />
            </span>
          )}
        </div>

        {/* Miniature two-card surface row */}
        <div className="relative z-10 grid grid-cols-2 gap-0.5 px-0.5">
          <div
            className="h-2.5 rounded-[2px] p-[1.5px] flex flex-col justify-center gap-[1px]"
            style={{ backgroundColor: tpl.surface, border: `0.75px solid ${tpl.surfaceBorder}` }}
          >
            <span className="block w-3.5 h-[1px] rounded-full" style={{ backgroundColor: tpl.titleColor, opacity: 0.72 }} />
            <span className="block w-4 h-[1px] rounded-full" style={{ backgroundColor: tpl.textColor, opacity: 0.4 }} />
          </div>
          <div
            className="h-2.5 rounded-[2px] p-[1.5px] flex flex-col justify-center gap-[1px]"
            style={{ backgroundColor: tpl.surface, border: `0.75px solid ${tpl.surfaceBorder}` }}
          >
            <span className="block w-3 h-[1px] rounded-full" style={{ backgroundColor: tpl.accentSecondary, opacity: 0.9 }} />
            <span className="block w-4 h-[1px] rounded-full" style={{ backgroundColor: tpl.textColor, opacity: 0.4 }} />
          </div>
        </div>
      </div>
    );
  }

  if (size === 'menu') {
    return (
      <div
        className="relative w-[54px] h-[32px] rounded-[4px] overflow-hidden border flex flex-col justify-between p-1 shrink-0"
        style={{
          background: `linear-gradient(135deg, ${tpl.bg} 0%, ${tpl.bgSecondary} 100%)`,
          borderColor: tpl.surfaceBorder,
        }}
      >
        <MiniMotifSvg tpl={tpl} uid={uid} />
        <div className="relative z-10 flex items-start justify-between">
          <span
            className="text-[8.5px] font-bold leading-none"
            style={{ color: tpl.titleColor, fontFamily: tpl.displayFont }}
          >
            Aa
          </span>
          <span className="w-2.5 h-[2px] rounded-full mt-0.5" style={{ backgroundColor: tpl.accent }} />
        </div>
        <div className="relative z-10 grid grid-cols-2 gap-0.5">
          <div
            className="h-2 rounded-[1.5px]"
            style={{ backgroundColor: tpl.surface, border: `0.5px solid ${tpl.surfaceBorder}` }}
          />
          <div
            className="h-2 rounded-[1.5px]"
            style={{ backgroundColor: tpl.surface, border: `0.5px solid ${tpl.surfaceBorder}` }}
          />
        </div>
      </div>
    );
  }

  return (
    <div
      className="relative w-full aspect-video rounded-[7px] overflow-hidden border p-2.5 flex flex-col justify-between shadow-[0_1px_4px_rgba(15,23,42,0.06)] group-hover:shadow-[0_4px_12px_rgba(15,23,42,0.12)] transition-shadow"
      style={{
        background: `linear-gradient(135deg, ${tpl.bg} 0%, ${tpl.bgSecondary} 100%)`,
        borderColor: tpl.surfaceBorder,
      }}
    >
      <MiniMotifSvg tpl={tpl} uid={uid} />

      <div className="relative z-10 flex items-center justify-between">
        <span className="w-6 h-[2.5px] rounded-full" style={{ backgroundColor: tpl.accent }} />
        {active && (
          <span
            className="w-4 h-4 rounded-full flex items-center justify-center shadow-xs"
            style={{ backgroundColor: tpl.accent, color: tpl.accentText }}
          >
            <Check className="w-2.5 h-2.5" strokeWidth={2.75} />
          </span>
        )}
      </div>

      <div className="relative z-10 space-y-1">
        <div
          className="text-[11px] font-bold leading-tight truncate"
          style={{ color: tpl.titleColor, fontFamily: tpl.displayFont }}
        >
          {tpl.name}
        </div>
        <div className="flex items-center gap-1">
          <div className="h-1 rounded-full w-9" style={{ backgroundColor: tpl.accent, opacity: 0.92 }} />
          <div className="h-1 rounded-full flex-1" style={{ backgroundColor: tpl.mutedColor, opacity: 0.35 }} />
        </div>
      </div>

      <div className="relative z-10 grid grid-cols-3 gap-1">
        <div
          className="h-2.5 rounded-[3px]"
          style={{ backgroundColor: tpl.surface, border: `1px solid ${tpl.surfaceBorder}` }}
        />
        <div
          className="h-2.5 rounded-[3px]"
          style={{ backgroundColor: tpl.surface, border: `1px solid ${tpl.surfaceBorder}` }}
        />
        <div
          className="h-2.5 rounded-[3px]"
          style={{ backgroundColor: tpl.surface, border: `1px solid ${tpl.surfaceBorder}` }}
        />
      </div>
    </div>
  );
});
