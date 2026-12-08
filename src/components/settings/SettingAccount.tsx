import type { ReactNode } from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';
import { useTheme } from '../../contexts/ThemeContext';
import type { ThemeMode } from '../../types/lumina';

/** Settings → Appearance: theme selection (System, Light, Dark). */
export function SettingAccount() {
  const { theme, setTheme } = useTheme();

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
      desc: 'Crisp white floating islands over a cool atmospheric gradient.',
      icon: <Sun className="w-4 h-4" />,
    },
    {
      id: 'dark',
      label: 'Dark',
      desc: 'Deep obsidian floating islands over a twilight gradient.',
      icon: <Moon className="w-4 h-4" />,
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display font-semibold text-sm text-[#181B20] dark:text-[#ECEFF4]">
          Appearance
        </h2>
        <p className="text-xs text-[#6B7280] dark:text-[#8E95A5] mt-0.5">
          Choose between System, Light, and Dark island themes. All data stays 100% local in PostgreSQL.
        </p>
      </div>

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
    </div>
  );
}
