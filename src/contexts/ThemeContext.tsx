import React, { createContext, useContext, useEffect, useState } from 'react';
import { apiJson } from '../lib/apiClient';
import type { ThemeMode } from '../types/lumina';

interface ThemeContextValue {
  theme: ThemeMode;
  resolvedTheme: 'light' | 'dark';
  setTheme: (mode: ThemeMode) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: 'system',
  resolvedTheme: 'light',
  setTheme: () => {},
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<ThemeMode>('system');
  const [resolvedTheme, setResolvedTheme] = useState<'light' | 'dark'>('light');

  // Hydrate saved theme from app-data settings.json (no localStorage)
  useEffect(() => {
    void (async () => {
      try {
        const res = await apiJson<{ settings: { theme?: ThemeMode } }>('/api/settings');
        const saved = res.settings?.theme;
        if (saved === 'light' || saved === 'dark' || saved === 'system') {
          setThemeState(saved);
        }
      } catch {
        // Default to system until API is reachable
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

  const setTheme = (mode: ThemeMode) => {
    const root = document.documentElement;
    root.classList.add('theme-transition');
    window.setTimeout(() => root.classList.remove('theme-transition'), 260);
    setThemeState(mode);
    void apiJson('/api/settings', {
      method: 'PATCH',
      body: JSON.stringify({ theme: mode }),
    }).catch(() => {});
  };

  return (
    <ThemeContext.Provider value={{ theme, resolvedTheme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
