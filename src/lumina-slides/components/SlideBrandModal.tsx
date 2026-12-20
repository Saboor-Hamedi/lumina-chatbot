import { useRef, useState, type ChangeEvent } from 'react';
import { Palette, RotateCcw, Trash2, Upload, X } from 'lucide-react';
import type { SlideBrandKit } from '../slideTypes';
import { DrawColorPicker, type DrawColorSwatch } from '../../lumina-draw/components/DrawColorPicker';

interface SlideBrandModalProps {
  brand?: SlideBrandKit;
  onSave: (brand: SlideBrandKit | undefined) => void;
  onClose: () => void;
}

const ACCENT_SWATCHES: DrawColorSwatch[] = [
  { value: '#2563EB', label: 'Royal Blue', kind: 'solid' },
  { value: '#0E7A56', label: 'Forest', kind: 'solid' },
  { value: '#D97706', label: 'Amber', kind: 'solid' },
  { value: '#DC2626', label: 'Crimson', kind: 'solid' },
  { value: '#7C3AED', label: 'Violet', kind: 'solid' },
  { value: '#0891B2', label: 'Cyan', kind: 'solid' },
  { value: '#BE185D', label: 'Rose', kind: 'solid' },
  { value: '#111827', label: 'Ink', kind: 'solid' },
  { value: '#10B981', label: 'Emerald', kind: 'solid' },
  { value: '#4F46E5', label: 'Indigo', kind: 'solid' },
  { value: '#EA580C', label: 'Flame', kind: 'solid' },
  { value: '#0284C7', label: 'Ocean', kind: 'solid' },
  { value: '#9333EA', label: 'Purple', kind: 'solid' },
  { value: '#64748B', label: 'Slate', kind: 'solid' },
];

function readLogoAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read logo file.'));
    reader.onload = () => {
      const raw = String(reader.result ?? '');
      if (file.type === 'image/svg+xml') {
        resolve(raw);
        return;
      }
      const img = new Image();
      img.onerror = () => resolve(raw);
      img.onload = () => {
        const maxW = 360;
        const scale = Math.min(1, maxW / Math.max(img.width || 1, img.height || 1));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(raw);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/png'));
      };
      img.src = raw;
    };
    reader.readAsDataURL(file);
  });
}

export function SlideBrandModal({ brand, onSave, onClose }: SlideBrandModalProps) {
  const [companyName, setCompanyName] = useState(brand?.companyName ?? '');
  const [footerText, setFooterText] = useState(brand?.footerText ?? '');
  const [accentOverride, setAccentOverride] = useState(brand?.accentOverride ?? '');
  const [logoUrl, setLogoUrl] = useState(brand?.logoUrl ?? '');
  const logoInputRef = useRef<HTMLInputElement>(null);

  const handleUploadLogo = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await readLogoAsDataUrl(file);
      setLogoUrl(dataUrl);
    } catch {
      // ignore
    }
  };

  const handleApply = () => {
    const clean: SlideBrandKit = {
      companyName: companyName.trim() || undefined,
      footerText: footerText.trim() || undefined,
      accentOverride: /^#[0-9a-fA-F]{6}$/.test(accentOverride.trim())
        ? accentOverride.trim()
        : undefined,
      logoUrl: logoUrl.trim() || undefined,
    };
    const hasAny = Boolean(clean.companyName || clean.footerText || clean.accentOverride || clean.logoUrl);
    onSave(hasAny ? clean : undefined);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[130] bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Brand Kit"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[460px] rounded-[14px] bg-white dark:bg-[#171B26] border border-black/[0.09] dark:border-white/[0.1] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 flex items-center justify-between border-b border-black/[0.06] dark:border-white/[0.08]">
          <div className="flex items-center gap-2">
            <Palette className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA]" />
            <h2 className="text-[15px] font-semibold text-[#181B20] dark:text-[#F8FAFC]">
              Brand Kit
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-[8px] flex items-center justify-center text-[#64748B] hover:text-[#181B20] dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Logo Upload */}
          <div className="space-y-1.5">
            <span className="text-[12px] font-medium text-[#374151] dark:text-[#CBD5E1]">
              Logo Watermark (PNG / SVG)
            </span>
            <div className="flex items-center gap-3">
              <div className="w-24 h-12 rounded-[9px] border border-black/[0.09] dark:border-white/[0.1] bg-[#F8FAFC] dark:bg-[#11151E] flex items-center justify-center p-2 overflow-hidden shrink-0">
                {logoUrl ? (
                  <img src={logoUrl} alt="Brand logo preview" className="max-h-full max-w-full object-contain" />
                ) : (
                  <span className="text-[10.5px] text-[#64748B]">No logo</span>
                )}
              </div>
              <div className="flex items-center gap-2 flex-1">
                <button
                  type="button"
                  onClick={() => logoInputRef.current?.click()}
                  className="h-8 px-3 rounded-[8px] border border-black/[0.1] dark:border-white/[0.12] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload logo</span>
                </button>
                {logoUrl && (
                  <button
                    type="button"
                    onClick={() => setLogoUrl('')}
                    className="h-8 px-2.5 rounded-[8px] text-[12px] text-rose-500 hover:bg-rose-500/10 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Remove</span>
                  </button>
                )}
              </div>
              <input
                ref={logoInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                onChange={(e) => void handleUploadLogo(e)}
                className="hidden"
              />
            </div>
          </div>

          {/* Accent Override */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-medium text-[#374151] dark:text-[#CBD5E1]">
                Brand Accent Color
              </span>
              {accentOverride && (
                <button
                  type="button"
                  onClick={() => setAccentOverride('')}
                  className="text-[11px] text-[#64748B] hover:text-[#181B20] dark:hover:text-white inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Use template default</span>
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <DrawColorPicker
                mode="fill"
                variant="field"
                value={accentOverride || '#2563EB'}
                onChange={(hex) => setAccentOverride(hex)}
                isDark={typeof document !== 'undefined' && document.documentElement.classList.contains('dark')}
                label={accentOverride ? accentOverride.toUpperCase() : 'Use template default'}
                tooltip="Pick brand accent color"
                swatches={ACCENT_SWATCHES}
                className="!h-9 !px-3"
              />
            </div>
          </div>

          {/* Organization & Footer */}
          <label className="block space-y-1">
            <span className="text-[12px] font-medium text-[#374151] dark:text-[#CBD5E1]">
              Organization / Brand Name
            </span>
            <input
              type="text"
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              placeholder="e.g., Lumina Research Labs"
              className="w-full h-9 px-3 rounded-[9px] text-[12.5px] bg-[#F8FAFC] dark:bg-[#11151E] border border-black/[0.09] dark:border-white/[0.1] focus:outline-none focus:border-[#2563EB]"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-[12px] font-medium text-[#374151] dark:text-[#CBD5E1]">
              Custom Slide Footer
            </span>
            <input
              type="text"
              value={footerText}
              onChange={(e) => setFooterText(e.target.value)}
              placeholder="e.g., Confidential · Q4 Executive Review"
              className="w-full h-9 px-3 rounded-[9px] text-[12.5px] bg-[#F8FAFC] dark:bg-[#11151E] border border-black/[0.09] dark:border-white/[0.1] focus:outline-none focus:border-[#2563EB]"
            />
          </label>

          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-[9px] text-[12.5px] font-medium text-[#525A69] dark:text-[#94A3B8] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleApply}
              className="h-9 px-4 rounded-[9px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[12.5px] font-medium cursor-pointer transition-colors"
            >
              Apply Brand Kit
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
