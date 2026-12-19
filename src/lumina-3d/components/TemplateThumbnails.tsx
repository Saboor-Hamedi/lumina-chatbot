import React from 'react';
import type { Scene3DTemplate } from '../sceneTypes';
import type { StyleThumbnailVariant } from '../data/styleLooks';

/**
 * Ultra-lightweight pure-SVG 3D Style Thumbnails (< 1KB each, zero WebGL, instant render).
 * Visually depicts the actual 3D sculptural style: hollow neon, puffy clay, arched chrome,
 * serif podium gold, frosted glass, curved hologram, deep monolith, script ribbon, etc.
 */
export const StyleLookThumbnail: React.FC<{ variant: StyleThumbnailVariant }> = React.memo(
  ({ variant }) => {
    switch (variant) {
      case 'neon-tube':
        return (
          <svg viewBox="0 0 160 88" className="w-full h-full block" aria-hidden="true">
            <defs>
              <linearGradient id="st-neon-bg" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#070B16" />
                <stop offset="100%" stopColor="#161435" />
              </linearGradient>
              <linearGradient id="st-neon-stroke" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#22D3EE" />
                <stop offset="55%" stopColor="#A855F7" />
                <stop offset="100%" stopColor="#EC4899" />
              </linearGradient>
            </defs>
            <rect width="160" height="88" fill="url(#st-neon-bg)" />
            {/* Mirror reflection line */}
            <line x1="16" y1="67" x2="144" y2="67" stroke="#22D3EE" strokeOpacity="0.22" strokeWidth="1" />
            <ellipse cx="80" cy="70" rx="46" ry="6" fill="#22D3EE" fillOpacity="0.16" />
            {/* Hollow neon 3D outline letters */}
            <text
              x="80"
              y="55"
              textAnchor="middle"
              fontFamily="ui-sans-serif, system-ui, sans-serif"
              fontWeight="900"
              fontSize="38"
              letterSpacing="4"
              fill="none"
              stroke="#EC4899"
              strokeWidth="4"
              strokeOpacity="0.35"
              transform="translate(2.5,2.5)"
            >
              3D
            </text>
            <text
              x="80"
              y="55"
              textAnchor="middle"
              fontFamily="ui-sans-serif, system-ui, sans-serif"
              fontWeight="900"
              fontSize="38"
              letterSpacing="4"
              fill="none"
              stroke="url(#st-neon-stroke)"
              strokeWidth="2.4"
            >
              3D
            </text>
          </svg>
        );

      case 'puffy-toy':
        return (
          <svg viewBox="0 0 160 88" className="w-full h-full block" aria-hidden="true">
            <defs>
              <linearGradient id="st-puffy-bg" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#F5F3FF" />
                <stop offset="100%" stopColor="#FCE7F3" />
              </linearGradient>
              <linearGradient id="st-puffy-face" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#A78BFA" />
                <stop offset="100%" stopColor="#FB7185" />
              </linearGradient>
            </defs>
            <rect width="160" height="88" fill="url(#st-puffy-bg)" />
            <ellipse cx="80" cy="72" rx="46" ry="7" fill="#7C3AED" fillOpacity="0.14" />
            {/* Deep chunky rounded pillow extrusion */}
            <text
              x="80"
              y="58"
              textAnchor="middle"
              fontFamily="'Arial Rounded MT Bold', ui-rounded, system-ui, sans-serif"
              fontWeight="900"
              fontSize="40"
              fill="#6D28D9"
              stroke="#6D28D9"
              strokeWidth="7"
              strokeLinejoin="round"
              transform="translate(4,5)"
            >
              Aa
            </text>
            <text
              x="80"
              y="58"
              textAnchor="middle"
              fontFamily="'Arial Rounded MT Bold', ui-rounded, system-ui, sans-serif"
              fontWeight="900"
              fontSize="40"
              fill="url(#st-puffy-face)"
              stroke="#DDD6FE"
              strokeWidth="2.5"
              strokeLinejoin="round"
            >
              Aa
            </text>
          </svg>
        );

      case 'retro-arch':
        return (
          <svg viewBox="0 0 160 88" className="w-full h-full block" aria-hidden="true">
            <defs>
              <linearGradient id="st-retro-bg" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#120E24" />
                <stop offset="100%" stopColor="#2B1438" />
              </linearGradient>
              <linearGradient id="st-retro-chrome" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#FFFFFF" />
                <stop offset="48%" stopColor="#CBD5E1" />
                <stop offset="52%" stopColor="#475569" />
                <stop offset="100%" stopColor="#F8FAFC" />
              </linearGradient>
              <path id="st-arch-path" d="M 22 62 Q 80 28 138 62" />
            </defs>
            <rect width="160" height="88" fill="url(#st-retro-bg)" />
            <line x1="12" y1="70" x2="148" y2="70" stroke="#EC4899" strokeOpacity="0.45" strokeWidth="1" />
            {/* Stepped magenta 3D extrude under arch */}
            <text
              fontFamily="Impact, ui-sans-serif, system-ui, sans-serif"
              fontWeight="900"
              fontSize="26"
              letterSpacing="2"
              fill="#EC4899"
              transform="translate(2,4)"
            >
              <textPath href="#st-arch-path" startOffset="50%" textAnchor="middle">
                RETRO
              </textPath>
            </text>
            <text
              fontFamily="Impact, ui-sans-serif, system-ui, sans-serif"
              fontWeight="900"
              fontSize="26"
              letterSpacing="2"
              fill="url(#st-retro-chrome)"
              stroke="#F472B6"
              strokeWidth="0.6"
            >
              <textPath href="#st-arch-path" startOffset="50%" textAnchor="middle">
                RETRO
              </textPath>
            </text>
          </svg>
        );

      case 'luxury-crest':
        return (
          <svg viewBox="0 0 160 88" className="w-full h-full block" aria-hidden="true">
            <defs>
              <linearGradient id="st-lux-bg" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#0D0F16" />
                <stop offset="100%" stopColor="#1D1A16" />
              </linearGradient>
              <linearGradient id="st-lux-gold" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#FEF08A" />
                <stop offset="50%" stopColor="#EAB308" />
                <stop offset="100%" stopColor="#A16207" />
              </linearGradient>
            </defs>
            <rect width="160" height="88" fill="url(#st-lux-bg)" />
            {/* Sleek 3D Podium */}
            <ellipse cx="80" cy="70" rx="50" ry="9" fill="#26221E" stroke="#CA8A04" strokeOpacity="0.45" strokeWidth="1" />
            <path d="M30 70 L30 79 A50 9 0 0 0 130 79 L130 70" fill="#141312" />
            {/* Sculpted gold serif */}
            <text
              x="80"
              y="54"
              textAnchor="middle"
              fontFamily="Georgia, 'Times New Roman', serif"
              fontWeight="700"
              fontSize="36"
              letterSpacing="4"
              fill="#78350F"
              transform="translate(2.5,2.5)"
            >
              LUX
            </text>
            <text
              x="80"
              y="54"
              textAnchor="middle"
              fontFamily="Georgia, 'Times New Roman', serif"
              fontWeight="700"
              fontSize="36"
              letterSpacing="4"
              fill="url(#st-lux-gold)"
            >
              LUX
            </text>
          </svg>
        );

      case 'frosted-glass':
        return (
          <svg viewBox="0 0 160 88" className="w-full h-full block" aria-hidden="true">
            <defs>
              <linearGradient id="st-ice-bg" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#EFF6FF" />
                <stop offset="100%" stopColor="#DBEAFE" />
              </linearGradient>
              <linearGradient id="st-ice-fill" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.9" />
                <stop offset="55%" stopColor="#BAE6FD" stopOpacity="0.72" />
                <stop offset="100%" stopColor="#60A5FA" stopOpacity="0.65" />
              </linearGradient>
            </defs>
            <rect width="160" height="88" fill="url(#st-ice-bg)" />
            <rect x="26" y="18" width="108" height="48" rx="12" fill="url(#st-ice-fill)" stroke="#FFFFFF" strokeWidth="1.5" />
            <line x1="38" y1="18" x2="68" y2="66" stroke="#FFFFFF" strokeOpacity="0.45" strokeWidth="7" />
            <text
              x="80"
              y="52"
              textAnchor="middle"
              fontFamily="ui-sans-serif, system-ui, sans-serif"
              fontWeight="800"
              fontSize="26"
              letterSpacing="3"
              fill="#0284C7"
              fillOpacity="0.78"
            >
              ICE
            </text>
            <ellipse cx="80" cy="74" rx="44" ry="4" fill="#3B82F6" fillOpacity="0.14" />
          </svg>
        );

      case 'hologram-curve':
        return (
          <svg viewBox="0 0 160 88" className="w-full h-full block" aria-hidden="true">
            <defs>
              <linearGradient id="st-holo-bg" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#0E1326" />
                <stop offset="100%" stopColor="#271F54" />
              </linearGradient>
              <linearGradient id="st-holo-prism" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#67E8F9" />
                <stop offset="45%" stopColor="#E0E7FF" />
                <stop offset="75%" stopColor="#E879F9" />
                <stop offset="100%" stopColor="#FDE68A" />
              </linearGradient>
            </defs>
            <rect width="160" height="88" fill="url(#st-holo-bg)" />
            {/* Curved ribbon + floating waves */}
            <path d="M22 50 C52 28, 108 28, 138 50 L134 62 C106 42, 54 42, 26 62 Z" fill="#6366F1" fillOpacity="0.45" />
            <path d="M22 44 C52 22, 108 22, 138 44 L134 56 C106 36, 54 36, 26 56 Z" fill="url(#st-holo-prism)" />
            <path d="M54 72 Q80 66 106 72" fill="none" stroke="#A5F3FC" strokeOpacity="0.45" strokeWidth="1.4" strokeDasharray="3 3" />
          </svg>
        );

      case 'monolith-slab':
        return (
          <svg viewBox="0 0 160 88" className="w-full h-full block" aria-hidden="true">
            <defs>
              <linearGradient id="st-mono-bg" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#090C12" />
                <stop offset="100%" stopColor="#1B2230" />
              </linearGradient>
            </defs>
            <rect width="160" height="88" fill="url(#st-mono-bg)" />
            {/* Deep sharp architectural block extrusion */}
            <polygon points="44,24 108,24 124,38 124,68 60,68 44,54" fill="#1E293B" stroke="#334155" strokeWidth="1" />
            <polygon points="108,24 124,38 124,68 108,54" fill="#0F172A" />
            <rect x="44" y="24" width="64" height="30" fill="#E2E8F0" />
            <text
              x="76"
              y="46"
              textAnchor="middle"
              fontFamily="ui-sans-serif, system-ui, sans-serif"
              fontWeight="900"
              fontSize="19"
              letterSpacing="3"
              fill="#0F172A"
            >
              SLAB
            </text>
          </svg>
        );

      case 'script-ribbon':
        return (
          <svg viewBox="0 0 160 88" className="w-full h-full block" aria-hidden="true">
            <defs>
              <linearGradient id="st-scr-bg" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#1B101C" />
                <stop offset="100%" stopColor="#35182F" />
              </linearGradient>
              <linearGradient id="st-scr-fill" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#FBCFE8" />
                <stop offset="55%" stopColor="#F472B6" />
                <stop offset="100%" stopColor="#FDE68A" />
              </linearGradient>
            </defs>
            <rect width="160" height="88" fill="url(#st-scr-bg)" />
            <text
              x="80"
              y="56"
              textAnchor="middle"
              fontFamily="'Brush Script MT', 'Segoe Script', cursive"
              fontStyle="italic"
              fontSize="40"
              fill="#831843"
              transform="translate(2.5,3)"
            >
              Studio
            </text>
            <text
              x="80"
              y="56"
              textAnchor="middle"
              fontFamily="'Brush Script MT', 'Segoe Script', cursive"
              fontStyle="italic"
              fontSize="40"
              fill="url(#st-scr-fill)"
            >
              Studio
            </text>
          </svg>
        );

      case 'sport-badge':
        return (
          <svg viewBox="0 0 160 88" className="w-full h-full block" aria-hidden="true">
            <defs>
              <linearGradient id="st-sp-bg" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#F8FAFC" />
                <stop offset="100%" stopColor="#E0F2FE" />
              </linearGradient>
              <linearGradient id="st-sp-face" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#1D4ED8" />
                <stop offset="100%" stopColor="#0EA5E9" />
              </linearGradient>
            </defs>
            <rect width="160" height="88" fill="url(#st-sp-bg)" />
            <g transform="skewX(-12) translate(12,0)">
              <text
                x="78"
                y="56"
                textAnchor="middle"
                fontFamily="ui-sans-serif, system-ui, sans-serif"
                fontWeight="900"
                fontSize="30"
                letterSpacing="1"
                fill="#CBD5E1"
                stroke="#94A3B8"
                strokeWidth="3"
                transform="translate(3,3.5)"
              >
                PRO
              </text>
              <text
                x="78"
                y="56"
                textAnchor="middle"
                fontFamily="ui-sans-serif, system-ui, sans-serif"
                fontWeight="900"
                fontSize="30"
                letterSpacing="1"
                fill="url(#st-sp-face)"
              >
                PRO
              </text>
            </g>
            <line x1="26" y1="68" x2="134" y2="68" stroke="#F97316" strokeWidth="2.5" strokeLinecap="round" />
          </svg>
        );

      case 'emerald-vault':
        return (
          <svg viewBox="0 0 160 88" className="w-full h-full block" aria-hidden="true">
            <defs>
              <linearGradient id="st-em-bg" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#061A14" />
                <stop offset="100%" stopColor="#0D2F24" />
              </linearGradient>
            </defs>
            <rect width="160" height="88" fill="url(#st-em-bg)" />
            <ellipse cx="80" cy="70" rx="46" ry="7" fill="#0B271E" stroke="#F5C451" strokeOpacity="0.5" strokeWidth="1" />
            <text
              x="80"
              y="54"
              textAnchor="middle"
              fontFamily="Georgia, serif"
              fontWeight="700"
              fontSize="34"
              letterSpacing="3"
              fill="#F5C451"
              transform="translate(2.5,2.5)"
            >
              VLT
            </text>
            <text
              x="80"
              y="54"
              textAnchor="middle"
              fontFamily="Georgia, serif"
              fontWeight="700"
              fontSize="34"
              letterSpacing="3"
              fill="#10B981"
              stroke="#FDE68A"
              strokeWidth="0.7"
            >
              VLT
            </text>
          </svg>
        );

      case 'acid-cyber':
        return (
          <svg viewBox="0 0 160 88" className="w-full h-full block" aria-hidden="true">
            <rect width="160" height="88" fill="#0A0E0B" />
            <path d="M14 68 L146 68 M34 68 L22 86 M126 68 L138 86 M80 68 L80 86" stroke="#84CC16" strokeOpacity="0.24" strokeWidth="1" />
            <text
              x="80"
              y="53"
              textAnchor="middle"
              fontFamily="ui-monospace, SFMono-Regular, monospace"
              fontWeight="800"
              fontSize="30"
              letterSpacing="3"
              fill="none"
              stroke="#A3E635"
              strokeWidth="2.2"
            >
              &lt;3D&gt;
            </text>
          </svg>
        );

      case 'ceramic-gallery':
      default:
        return (
          <svg viewBox="0 0 160 88" className="w-full h-full block" aria-hidden="true">
            <defs>
              <linearGradient id="st-cer-bg" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#F8FAFC" />
                <stop offset="100%" stopColor="#E2E8F0" />
              </linearGradient>
            </defs>
            <rect width="160" height="88" fill="url(#st-cer-bg)" />
            <ellipse cx="80" cy="70" rx="48" ry="8" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1" />
            <text
              x="80"
              y="54"
              textAnchor="middle"
              fontFamily="ui-sans-serif, system-ui, sans-serif"
              fontWeight="800"
              fontSize="34"
              letterSpacing="2"
              fill="#94A3B8"
              transform="translate(2.5,2.5)"
            >
              MIN
            </text>
            <text
              x="80"
              y="54"
              textAnchor="middle"
              fontFamily="ui-sans-serif, system-ui, sans-serif"
              fontWeight="800"
              fontSize="34"
              letterSpacing="2"
              fill="#1E293B"
            >
              MIN
            </text>
          </svg>
        );
    }
  }
);
StyleLookThumbnail.displayName = 'StyleLookThumbnail';

/**
 * Ultra-lightweight procedural SVG thumbnail for Scene Templates.
 * Shows the actual composition archetype (Laptop, Mug, Photo Frame, Badge/Crest, Glow Lamp,
 * Blob, or 3D Wordmark) using the template's real colors & emblem SVG!
 */
export const SceneTemplateThumbnail: React.FC<{
  tpl: Scene3DTemplate;
  emblemSvg?: string;
}> = React.memo(({ tpl, emblemSvg }) => {
  const id = tpl.id.toLowerCase();
  const isLaptop = id.includes('laptop');
  const isMug = id.includes('mug');
  const isPhoto = tpl.category === 'Photo' || id.includes('photo') || id.includes('polaroid') || id.includes('frame');
  const isLight = id.includes('lamp') || id.includes('bulb') || id.includes('glow') || id.includes('neon');
  const isBlob = id.includes('blob');
  const isBadge = tpl.category === 'Badges' || id.includes('badge') || id.includes('coin') || id.includes('crest') || id.includes('shield');

  return (
    <div
      className="relative w-full h-[60px] rounded-[7px] overflow-hidden border border-black/10 dark:border-white/10 flex items-center justify-center"
      style={{ background: tpl.secondary }}
    >
      <svg viewBox="0 0 160 76" className="absolute inset-0 w-full h-full block" aria-hidden="true">
        {/* Subtle studio floor horizon */}
        <ellipse cx="80" cy="64" rx="54" ry="7" fill="#000000" fillOpacity="0.22" />

        {isLaptop ? (
          <>
            {/* 3D Laptop silhouette */}
            <rect x="44" y="14" width="72" height="40" rx="5" fill="#1E293B" stroke="#94A3B8" strokeWidth="1.5" />
            <rect x="49" y="19" width="62" height="30" rx="2.5" fill={tpl.accent} fillOpacity="0.88" />
            <polygon points="34,56 126,56 134,63 26,63" fill="#CBD5E1" stroke="#64748B" strokeWidth="1" />
          </>
        ) : isMug ? (
          <>
            {/* 3D Brand Mug silhouette */}
            <path d="M100 26 C116 26, 116 48, 100 48" fill="none" stroke="#E2E8F0" strokeWidth="5" strokeLinecap="round" />
            <rect x="58" y="18" width="44" height="42" rx="6" fill="#F8FAFC" stroke="#CBD5E1" strokeWidth="1.2" />
            <rect x="61" y="25" width="38" height="24" rx="3" fill={tpl.accent} />
            <ellipse cx="80" cy="18" rx="22" ry="4.5" fill="#E2E8F0" />
          </>
        ) : isPhoto ? (
          <>
            {/* Tilted 3D Photo Card */}
            <g transform="rotate(-6 80 38)">
              <rect x="46" y="13" width="68" height="50" rx="6" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1.5" />
              <rect x="52" y="18" width="56" height="34" rx="3" fill={tpl.accent} fillOpacity="0.82" />
              <circle cx="66" cy="29" r="5" fill="#FFFFFF" fillOpacity="0.7" />
              <polygon points="52,52 72,34 88,46 98,38 108,52" fill="#0F172A" fillOpacity="0.32" />
            </g>
          </>
        ) : isBlob ? (
          <>
            {/* Organic 3D Blob */}
            <path
              d="M52 24 C66 10, 100 12, 110 28 C122 44, 106 64, 82 62 C56 64, 38 42, 52 24 Z"
              fill={tpl.accent}
              fillOpacity="0.92"
              stroke="#FFFFFF"
              strokeOpacity="0.28"
              strokeWidth="1.5"
            />
          </>
        ) : isBadge ? (
          <>
            {/* 3D Beveled Crest / Coin Plate */}
            <rect x="52" y="12" width="56" height="52" rx="14" fill="#000000" fillOpacity="0.35" transform="translate(3,3)" />
            <rect x="52" y="12" width="56" height="52" rx="14" fill={tpl.accent} fillOpacity="0.22" stroke={tpl.accent} strokeWidth="2.2" />
          </>
        ) : (
          <>
            {/* 3D Studio Wordmark / Hero Composition */}
            {isLight && <circle cx="80" cy="36" r="26" fill={tpl.accent} fillOpacity="0.24" />}
            <rect x="28" y="26" width="104" height="24" rx="6" fill={tpl.accent} fillOpacity="0.16" stroke={tpl.accent} strokeOpacity="0.55" strokeWidth="1.2" />
            <rect x="44" y="54" width="72" height="4" rx="2" fill={tpl.accent} fillOpacity="0.5" />
          </>
        )}
      </svg>

      {/* Crisp real emblem SVG overlay when template has one */}
      {emblemSvg && !isLaptop && !isMug && !isPhoto && (
        <span
          className="relative z-10 w-7 h-7 block [&>svg]:w-full [&>svg]:h-full [&>svg]:fill-current"
          style={{ color: isBlob ? '#FFFFFF' : tpl.accent }}
          dangerouslySetInnerHTML={{ __html: emblemSvg }}
        />
      )}
    </div>
  );
});
SceneTemplateThumbnail.displayName = 'SceneTemplateThumbnail';
