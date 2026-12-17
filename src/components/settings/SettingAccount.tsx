import type { ReactNode } from 'react';
import { Check, Monitor, Moon, RotateCcw, Sun } from 'lucide-react';
import { useTheme } from '../../contexts/ThemeContext';
import type { FontScale, ShellAccent, ThemeMode, UiDensity } from '../../types/lumina';

const ACCENT_PRESETS: {
  id: ShellAccent;
  label: string;
  lightPreview: string;
  darkPreview: string;
}[] = [
  {
    id: 'ocean',
    label: 'Ocean',
    lightPreview: 'linear-gradient(135deg, #e9eef6 0%, #c8dcf9 100%)',
    darkPreview: 'linear-gradient(135deg, #0d111a 0%, #172744 100%)',
  },
  {
    id: 'indigo',
    label: 'Indigo',
    lightPreview: 'linear-gradient(135deg, #eef0fb 0%, #d4d6fa 100%)',
    darkPreview: 'linear-gradient(135deg, #0e0e18 0%, #231e44 100%)',
  },
  {
    id: 'emerald',
    label: 'Emerald',
    lightPreview: 'linear-gradient(135deg, #ecf5f1 0%, #c5e8da 100%)',
    darkPreview: 'linear-gradient(135deg, #0b1210 0%, #123128 100%)',
  },
  {
    id: 'amber',
    label: 'Warm Sand',
    lightPreview: 'linear-gradient(135deg, #f6f2eb 0%, #ecd9bf 100%)',
    darkPreview: 'linear-gradient(135deg, #120f0b 0%, #2e2214 100%)',
  },
  {
    id: 'slate',
    label: 'Neutral',
    lightPreview: 'linear-gradient(135deg, #f2f4f7 0%, #dfe3ea 100%)',
    darkPreview: 'linear-gradient(135deg, #0e1015 0%, #1c2029 100%)',
  },
];

const DENSITY_OPTIONS: { id: UiDensity; label: string; desc: string }[] = [
  { id: 'comfortable', label: 'Comfortable', desc: 'Balanced breathing room across panels and lists.' },
  { id: 'compact', label: 'Compact', desc: 'Tighter rows and margins to fit more on screen.' },
];

const FONT_SCALE_OPTIONS: { id: FontScale; label: string; sample: string }[] = [
  { id: 'sm', label: 'Small', sample: '13.5px' },
  { id: 'md', label: 'Default', sample: '15px' },
  { id: 'lg', label: 'Large', sample: '16.5px' },
];

/** Settings → Appearance: theme, shell backdrop, density, and reading text scale. */
export function SettingAccount() {
  const {
    theme,
    resolvedTheme,
    uiDensity,
    fontScale,
    shellAccent,
    setTheme,
    setUiDensity,
    setFontScale,
    setShellAccent,
    resetAppearance,
  } = useTheme();

  const themeOptions: { id: ThemeMode; label: string; desc: string; icon: ReactNode }[] = [
    {
      id: 'system',
      label: 'System',
      desc: 'Follows your operating system light or dark appearance automatically.',
      icon: <Monitor className="w-4 h-4" />,
    },
    {
      id: 'light',
      label: 'Light',
      desc: 'Crisp white floating islands over a bright atmospheric backdrop.',
      icon: <Sun className="w-4 h-4" />,
    },
    {
      id: 'dark',
      label: 'Dark',
      desc: 'Deep obsidian floating islands over a twilight backdrop.',
      icon: <Moon className="w-4 h-4" />,
    },
  ];

  const isDefault =
    theme === 'system' &&
    uiDensity === 'comfortable' &&
    fontScale === 'md' &&
    shellAccent === 'ocean';

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-display font-semibold text-sm text-[#181B20] dark:text-[#ECEFF4]">
            Appearance
          </h2>
          <p className="text-xs text-[#6B7280] dark:text-[#8E95A5] mt-0.5">
            Personalize your island theme, shell backdrop, layout density, and reading scale. Saved locally in app data.
          </p>
        </div>
        {!isDefault && (
          <button
            type="button"
            onClick={resetAppearance}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium text-[#525A69] dark:text-[#9CA3B4] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Reset defaults</span>
          </button>
        )}
      </div>

      {/* Color Mode */}
      <section className="space-y-2">
        <h3 className="text-xs font-semibold text-[#181B20] dark:text-[#ECEFF4]">Color Mode</h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {themeOptions.map((opt) => {
            const active = theme === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTheme(opt.id)}
                className={`p-3.5 rounded-xl border text-left space-y-2 transition-colors cursor-pointer ${
                  active
                    ? 'border-[#2563EB]/60 dark:border-[#60A5FA]/60 bg-[#2563EB]/[0.06] dark:bg-[#3B82F6]/[0.14]'
                    : 'border-black/[0.07] dark:border-white/[0.07] hover:bg-[#F8F9FB] dark:hover:bg-[#15171C]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[#181B20] dark:text-[#ECEFF4]">{opt.icon}</span>
                  {active && (
                    <span className="text-[11px] font-mono text-[#2563EB] dark:text-[#60A5FA]">
                      Active
                    </span>
                  )}
                </div>
                <p className="text-xs font-semibold text-[#181B20] dark:text-[#ECEFF4]">
                  {opt.label}
                </p>
                <p className="text-[11px] text-[#6B7280] dark:text-[#8E95A5] leading-relaxed">
                  {opt.desc}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Shell Backdrop Preset */}
      <section className="space-y-2 pt-2 border-t border-black/[0.06] dark:border-white/[0.06]">
        <div>
          <h3 className="text-xs font-semibold text-[#181B20] dark:text-[#ECEFF4]">Shell Backdrop</h3>
          <p className="text-[11px] text-[#6B7280] dark:text-[#8E95A5]">
            Atmospheric gradient framing your floating islands.
          </p>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {ACCENT_PRESETS.map((preset) => {
            const active = shellAccent === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => setShellAccent(preset.id)}
                className={`p-2 rounded-xl border text-left transition-colors cursor-pointer ${
                  active
                    ? 'border-[#2563EB]/65 dark:border-[#60A5FA]/65 bg-[#2563EB]/[0.06] dark:bg-[#3B82F6]/[0.12]'
                    : 'border-black/[0.07] dark:border-white/[0.07] hover:bg-[#F8F9FB] dark:hover:bg-[#15171C]'
                }`}
              >
                <div
                  className="h-9 w-full rounded-lg border border-black/[0.08] dark:border-white/[0.08] flex items-center justify-end p-1.5"
                  style={{
                    background: resolvedTheme === 'dark' ? preset.darkPreview : preset.lightPreview,
                  }}
                >
                  {active && (
                    <span className="w-4 h-4 rounded-full bg-[#2563EB] text-white flex items-center justify-center">
                      <Check className="w-2.5 h-2.5" strokeWidth={2.5} />
                    </span>
                  )}
                </div>
                <p className="mt-1.5 text-[11px] font-medium text-[#181B20] dark:text-[#ECEFF4] truncate">
                  {preset.label}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Density & Reading Scale */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-black/[0.06] dark:border-white/[0.06]">
        <div className="space-y-2">
          <h3 className="text-xs font-semibold text-[#181B20] dark:text-[#ECEFF4]">Interface Density</h3>
          <div className="grid grid-cols-2 gap-2">
            {DENSITY_OPTIONS.map((opt) => {
              const active = uiDensity === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setUiDensity(opt.id)}
                  className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                    active
                      ? 'border-[#2563EB]/60 dark:border-[#60A5FA]/60 bg-[#2563EB]/[0.06] dark:bg-[#3B82F6]/[0.14]'
                      : 'border-black/[0.07] dark:border-white/[0.07] hover:bg-[#F8F9FB] dark:hover:bg-[#15171C]'
                  }`}
                >
                  <p className="text-xs font-semibold text-[#181B20] dark:text-[#ECEFF4]">{opt.label}</p>
                  <p className="text-[11px] text-[#6B7280] dark:text-[#8E95A5] mt-0.5 leading-snug">
                    {opt.desc}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-2">
          <h3 className="text-xs font-semibold text-[#181B20] dark:text-[#ECEFF4]">Chat Reading Scale</h3>
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#F4F6FA] dark:bg-[#101218] border border-black/[0.06] dark:border-white/[0.06]">
            {FONT_SCALE_OPTIONS.map((opt) => {
              const active = fontScale === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setFontScale(opt.id)}
                  className={`flex-1 py-2 px-2 rounded-lg text-center transition-colors cursor-pointer ${
                    active
                      ? 'bg-white dark:bg-[#1C202B] text-[#1D4ED8] dark:text-[#93C5FD] shadow-xs font-semibold'
                      : 'text-[#525A69] dark:text-[#9CA3B4] hover:text-[#181B20] dark:hover:text-[#ECEFF4]'
                  }`}
                >
                  <span className="block text-xs">{opt.label}</span>
                  <span className="block text-[10px] font-mono tabular-nums opacity-70">{opt.sample}</span>
                </button>
              );
            })}
          </div>
          <div className="p-3 rounded-xl bg-[#F8F9FB] dark:bg-[#101218] border border-black/[0.06] dark:border-white/[0.06]">
            <div className="lumina-prose">
              <p className="!mb-0 !text-left">
                Preview: Grounded answers and paper citations scale cleanly to your preferred reading size.
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
