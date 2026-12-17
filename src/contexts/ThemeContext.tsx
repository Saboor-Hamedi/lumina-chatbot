import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiJson } from '../lib/apiClient';
import type { FontScale, ShellAccent, ThemeMode, UiDensity } from '../types/lumina';

interface ThemeContextValue {
  theme: ThemeMode;
  resolvedTheme: 'light' | 'dark';
  uiDensity: UiDensity;
  fontScale: FontScale;
  shellAccent: ShellAccent;
  setTheme: (mode: ThemeMode) => void;
  setUiDensity: (density: UiDensity) => void;
  setFontScale: (scale: FontScale) => void;
  setShellAccent: (accent: ShellAccent) => void;
  resetAppearance: () => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: 'system',
  resolvedTheme: 'light',
  uiDensity: 'comfortable',
  fontScale: 'md',
  shellAccent: 'ocean',
  setTheme: () => {},
  setUiDensity: () => {},
  setFontScale: () => {},
  setShellAccent: () => {},
  resetAppearance: () => {},
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<ThemeMode>('system');
  const [resolvedTheme, setResolvedTheme] = useState<'light' | 'dark'>('light');
  const [uiDensity, setUiDensityState] = useState<UiDensity>('comfortable');
  const [fontScale, setFontScaleState] = useState<FontScale>('md');
  const [shellAccent, setShellAccentState] = useState<ShellAccent>('ocean');

  // Hydrate saved appearance preferences from OS app-data settings.json (never localStorage)
  useEffect(() => {
    void (async () => {
      try {
        const res = await apiJson<{
          settings: {
            theme?: ThemeMode;
            uiDensity?: UiDensity;
            fontScale?: FontScale;
            shellAccent?: ShellAccent;
          };
        }>('/api/settings');
        const s = res.settings;
        if (s?.theme === 'light' || s?.theme === 'dark' || s?.theme === 'system') {
          setThemeState(s.theme);
        }
        if (s?.uiDensity === 'compact' || s?.uiDensity === 'comfortable') {
          setUiDensityState(s.uiDensity);
        }
        if (s?.fontScale === 'sm' || s?.fontScale === 'md' || s?.fontScale === 'lg') {
          setFontScaleState(s.fontScale);
        }
        if (
          s?.shellAccent === 'ocean' ||
          s?.shellAccent === 'indigo' ||
          s?.shellAccent === 'emerald' ||
          s?.shellAccent === 'amber' ||
          s?.shellAccent === 'slate'
        ) {
          setShellAccentState(s.shellAccent);
        }
      } catch {
        // Default appearance until local API is reachable
      }
    })();
  }, []);

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');

    const applyTheme = (animate: boolean) => {
      const target: 'light' | 'dark' =
        theme === 'system' ? (media.matches ? 'dark' : 'light') : theme;

      const root = document.documentElement;
      if (animate) {
        root.classList.add('theme-transition');
        window.setTimeout(() => root.classList.remove('theme-transition'), 250);
      }

      if (target === 'dark') {
        root.classList.add('dark');
      } else {
        root.classList.remove('dark');
      }
      setResolvedTheme(target);
    };

    applyTheme(false);

    const onSystemChange = () => {
      if (theme === 'system') applyTheme(true);
    };
    media.addEventListener('change', onSystemChange);
    return () => media.removeEventListener('change', onSystemChange);
  }, [theme]);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.density = uiDensity;
    root.dataset.fontScale = fontScale;
    root.dataset.accent = shellAccent;
  }, [uiDensity, fontScale, shellAccent]);

  const patchSettings = useCallback((patch: Record<string, string>) => {
    void apiJson('/api/settings', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }).catch(() => {});
  }, []);

  const setTheme = useCallback(
    (mode: ThemeMode) => {
      const root = document.documentElement;
      root.classList.add('theme-transition');
      window.setTimeout(() => root.classList.remove('theme-transition'), 260);
      setThemeState(mode);
      patchSettings({ theme: mode });
    },
    [patchSettings]
  );

  const setUiDensity = useCallback(
    (density: UiDensity) => {
      setUiDensityState(density);
      patchSettings({ uiDensity: density });
    },
    [patchSettings]
  );

  const setFontScale = useCallback(
    (scale: FontScale) => {
      setFontScaleState(scale);
      patchSettings({ fontScale: scale });
    },
    [patchSettings]
  );

  const setShellAccent = useCallback(
    (accent: ShellAccent) => {
      const root = document.documentElement;
      root.classList.add('theme-transition');
      window.setTimeout(() => root.classList.remove('theme-transition'), 240);
      setShellAccentState(accent);
      patchSettings({ shellAccent: accent });
    },
    [patchSettings]
  );

  const resetAppearance = useCallback(() => {
    setThemeState('system');
    setUiDensityState('comfortable');
    setFontScaleState('md');
    setShellAccentState('ocean');
    patchSettings({
      theme: 'system',
      uiDensity: 'comfortable',
      fontScale: 'md',
      shellAccent: 'ocean',
    });
  }, [patchSettings]);

  return (
    <ThemeContext.Provider
      value={{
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
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
