import React, { useState } from 'react';
import { X, Palette, Type, Grid, Hash, RotateCcw } from 'lucide-react';
import type { SlideMasterTheme } from '../slideTypes';

interface SlideMasterModalProps {
  master?: SlideMasterTheme;
  defaultAccent: string;
  onSave: (nextMaster: SlideMasterTheme | undefined) => void;
  onClose: () => void;
}

const FONT_PAIRS: Array<{
  id: string;
  label: string;
  vibe: string;
  displayFont: string;
  bodyFont: string;
}> = [
  {
    id: 'default',
    label: 'Template Default',
    vibe: 'Match active theme typography',
    displayFont: '',
    bodyFont: '',
  },
  {
    id: 'modern-sans',
    label: 'Plus Jakarta + DM Sans',
    vibe: 'Clean executive & product',
    displayFont: '"Plus Jakarta Sans", system-ui, sans-serif',
    bodyFont: '"DM Sans", system-ui, sans-serif',
  },
  {
    id: 'editorial-serif',
    label: 'Playfair Display + Sans',
    vibe: 'Editorial, academic & luxury',
    displayFont: '"Playfair Display", Georgia, serif',
    bodyFont: '"Plus Jakarta Sans", system-ui, sans-serif',
  },
  {
    id: 'geometric-studio',
    label: 'Outfit + Manrope',
    vibe: 'Bold keynote & architecture',
    displayFont: '"Outfit", system-ui, sans-serif',
    bodyFont: '"Manrope", system-ui, sans-serif',
  },
  {
    id: 'academic-classic',
    label: 'Georgia + System Sans',
    vibe: 'Classic monograph & thesis',
    displayFont: 'Georgia, "Times New Roman", serif',
    bodyFont: '"Segoe UI", system-ui, sans-serif',
  },
];

const ACCENT_PRESETS = [
  '#2563EB',
  '#0EA5E9',
  '#10B981',
  '#D97706',
  '#DC2626',
  '#7C3AED',
  '#DB2777',
  '#0F766E',
];

/**
 * Slide Master & Typography/Color Studio (#8).
 * Lets users customize font pairings, accent color, subtle backdrop texture,
 * slide numbering style, and running header text across every slide at once.
 */
export const SlideMasterModal: React.FC<SlideMasterModalProps> = ({
  master,
  defaultAccent,
  onSave,
  onClose,
}) => {
  const [displayFont, setDisplayFont] = useState(master?.displayFont || '');
  const [bodyFont, setBodyFont] = useState(master?.bodyFont || '');
  const [accentColor, setAccentColor] = useState(master?.accentColor || '');
  const [texture, setTexture] = useState<'none' | 'mesh' | 'dots' | 'grid'>(
    master?.texture || 'none'
  );
  const [slideNumberStyle, setSlideNumberStyle] = useState<'fraction' | 'number' | 'hidden'>(
    master?.slideNumberStyle || 'fraction'
  );
  const [headerText, setHeaderText] = useState(master?.headerText || '');

  const handleApply = () => {
    const next: SlideMasterTheme = {
      ...(displayFont ? { displayFont } : {}),
      ...(bodyFont ? { bodyFont } : {}),
      ...(accentColor && /^#[0-9a-fA-F]{6}$/.test(accentColor) ? { accentColor } : {}),
      ...(texture !== 'none' ? { texture } : {}),
      slideNumberStyle,
      ...(headerText.trim() ? { headerText: headerText.trim() } : {}),
    };
    onSave(next);
    onClose();
  };

  const handleReset = () => {
    onSave(undefined);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#141824] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200/80 dark:border-white/10 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Palette className="w-4 h-4 text-blue-500" />
              Slide Master & Typography Studio
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Customize global typography, accent color, textures, and headers across every slide.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5 max-h-[70vh] overflow-y-auto">
          {/* Font Pairings */}
          <div>
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 mb-2">
              <Type className="w-3.5 h-3.5 text-slate-400" /> Font Pairing
            </label>
            <div className="grid grid-cols-1 gap-1.5">
              {FONT_PAIRS.map((fp) => {
                const active = displayFont === fp.displayFont && bodyFont === fp.bodyFont;
                return (
                  <button
                    key={fp.id}
                    type="button"
                    onClick={() => {
                      setDisplayFont(fp.displayFont);
                      setBodyFont(fp.bodyFont);
                    }}
                    className={`text-left px-3 py-2 rounded-lg border transition-colors flex items-center justify-between ${
                      active
                        ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-500/10'
                        : 'border-slate-200 dark:border-white/10 hover:bg-slate-50 dark:hover:bg-white/5'
                    }`}
                  >
                    <div>
                      <div
                        className="text-xs font-semibold text-slate-900 dark:text-slate-100"
                        style={fp.displayFont ? { fontFamily: fp.displayFont } : undefined}
                      >
                        {fp.label}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">{fp.vibe}</div>
                    </div>
                    {active && <span className="text-[10px] font-semibold text-blue-600 dark:text-blue-400">Active</span>}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Accent Color Override */}
          <div>
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-200 block mb-2">
              Accent Color Override
            </label>
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => setAccentColor('')}
                className={`px-2.5 py-1 rounded-md text-xs border ${
                  !accentColor
                    ? 'border-blue-500 bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300 font-medium'
                    : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300'
                }`}
              >
                Theme ({defaultAccent})
              </button>
              {ACCENT_PRESETS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => setAccentColor(hex)}
                  className={`w-6 h-6 rounded-full border-2 transition-transform ${
                    accentColor.toUpperCase() === hex
                      ? 'scale-110 border-slate-900 dark:border-white'
                      : 'border-transparent hover:scale-105'
                  }`}
                  style={{ backgroundColor: hex }}
                  title={hex}
                />
              ))}
              <input
                type="color"
                value={accentColor || defaultAccent}
                onChange={(e) => setAccentColor(e.target.value.toUpperCase())}
                className="w-7 h-7 rounded cursor-pointer border-0 bg-transparent"
                title="Custom accent hex"
              />
            </div>
          </div>

          {/* Background Texture */}
          <div>
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 mb-2">
              <Grid className="w-3.5 h-3.5 text-slate-400" /> Canvas Texture
            </label>
            <div className="grid grid-cols-4 gap-2">
              {(['none', 'mesh', 'dots', 'grid'] as const).map((tx) => (
                <button
                  key={tx}
                  type="button"
                  onClick={() => setTexture(tx)}
                  className={`py-2 rounded-lg text-xs font-medium border capitalize transition-colors ${
                    texture === tx
                      ? 'border-blue-500 bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300'
                      : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/5'
                  }`}
                >
                  {tx}
                </button>
              ))}
            </div>
          </div>

          {/* Slide Numbers + Running Header */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 mb-2">
                <Hash className="w-3.5 h-3.5 text-slate-400" /> Slide Numbers
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { id: 'fraction' as const, label: '01 / 10' },
                  { id: 'number' as const, label: '1' },
                  { id: 'hidden' as const, label: 'Hidden' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSlideNumberStyle(opt.id)}
                    className={`py-1.5 rounded-md text-[11px] font-medium border transition-colors ${
                      slideNumberStyle === opt.id
                        ? 'border-blue-500 bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300'
                        : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-200 block mb-2">
                Running Header Text
              </label>
              <input
                type="text"
                value={headerText}
                onChange={(e) => setHeaderText(e.target.value)}
                placeholder="e.g., Q4 Strategy · Confidential"
                className="w-full px-2.5 py-1.5 rounded-lg text-xs border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-slate-800 dark:text-slate-100 outline-none focus:border-blue-500"
              />
            </div>
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200/80 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.02] flex items-center justify-between">
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/10 transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Reset to Theme
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/10"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleApply}
              className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white transition-colors"
            >
              Apply to All Slides
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
