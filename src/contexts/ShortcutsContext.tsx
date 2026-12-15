import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { apiJson } from '../lib/apiClient';
import {
  DEFAULT_SHORTCUTS,
  findShortcutConflicts,
  formatShortcutForDisplay,
  formatShortcutTokens,
  normalizeBinding,
  resolveShortcutMap,
  sanitizeShortcutMap,
  type ShortcutCommandId,
  type ShortcutOverrideMap,
  type ShortcutResolvedMap,
} from '../shortcuts/shortcutRegistry';

interface ShortcutsContextValue {
  /** Resolved active keybindings for every command ("" = unbound). */
  shortcuts: ShortcutResolvedMap;
  /** Only user-customized overrides stored in settings.json. */
  overrides: ShortcutOverrideMap;
  /** Map from commandId -> list of other commandIds sharing the same non-empty binding. */
  conflicts: Record<ShortcutCommandId, ShortcutCommandId[]>;
  /** True while the shortcut recorder is capturing keystrokes (pauses global dispatch). */
  isRecording: boolean;
  setIsRecording: (recording: boolean) => void;
  /** Returns true if the command currently differs from its default binding. */
  isCustomized: (id: ShortcutCommandId) => boolean;
  /** Assign a new keybinding (or "" to unbind). Takes effect immediately and persists to app-data. */
  setShortcut: (
    id: ShortcutCommandId,
    rawBinding: string,
    options?: { unbindConflicts?: boolean }
  ) => void;
  /** Reset a single command back to its built-in default binding. */
  resetShortcut: (id: ShortcutCommandId) => void;
  /** Reset all shortcuts back to built-in defaults. */
  resetAllShortcuts: () => void;
  /** Replace all overrides from an imported JSON map. */
  importShortcuts: (raw: unknown) => number;
  /** Human-readable platform-aware shortcut string for dynamic tooltips (e.g. "Ctrl + ,"), or undefined if unbound. */
  getShortcutLabel: (id: ShortcutCommandId) => string | undefined;
  /** Keycap tokens for rendering individual <kbd> chips (e.g. ["Ctrl", ","]). */
  getShortcutTokens: (id: ShortcutCommandId) => string[];
}

const DEFAULT_CONFLICTS = findShortcutConflicts(DEFAULT_SHORTCUTS);

const ShortcutsContext = createContext<ShortcutsContextValue>({
  shortcuts: DEFAULT_SHORTCUTS,
  overrides: {},
  conflicts: DEFAULT_CONFLICTS,
  isRecording: false,
  setIsRecording: () => {},
  isCustomized: () => false,
  setShortcut: () => {},
  resetShortcut: () => {},
  resetAllShortcuts: () => {},
  importShortcuts: () => 0,
  getShortcutLabel: (id) => formatShortcutForDisplay(DEFAULT_SHORTCUTS[id]),
  getShortcutTokens: (id) => formatShortcutTokens(DEFAULT_SHORTCUTS[id]),
});

export function ShortcutsProvider({ children }: { children: React.ReactNode }) {
  const [overrides, setOverrides] = useState<ShortcutOverrideMap>({});
  const [isRecording, setIsRecording] = useState(false);

  // Hydrate saved custom shortcuts from OS app-data settings.json
  useEffect(() => {
    void (async () => {
      try {
        const res = await apiJson<{ settings?: { shortcuts?: ShortcutOverrideMap } }>('/api/settings');
        if (res.settings?.shortcuts) {
          setOverrides(sanitizeShortcutMap(res.settings.shortcuts));
        }
      } catch {
        // Built-in defaults stay active until API responds
      }
    })();
  }, []);

  const shortcuts = useMemo(() => resolveShortcutMap(overrides), [overrides]);
  const conflicts = useMemo(() => findShortcutConflicts(shortcuts), [shortcuts]);

  const persistOverrides = useCallback((next: ShortcutOverrideMap) => {
    void apiJson('/api/settings', {
      method: 'PATCH',
      keepalive: true,
      body: JSON.stringify({ shortcuts: next }),
    }).catch(() => {});
  }, []);

  const setShortcut = useCallback(
    (id: ShortcutCommandId, rawBinding: string, options?: { unbindConflicts?: boolean }) => {
      const normalized = normalizeBinding(rawBinding);
      if (normalized === null) return;

      setOverrides((prev) => {
        const next: ShortcutOverrideMap = { ...prev };
        if (options?.unbindConflicts && normalized) {
          const currentResolved = resolveShortcutMap(prev);
          for (const [otherId, otherBinding] of Object.entries(currentResolved) as [
            ShortcutCommandId,
            string,
          ][]) {
            if (otherId !== id && otherBinding === normalized) {
              next[otherId] = '';
            }
          }
        }
        if (normalized === DEFAULT_SHORTCUTS[id]) {
          delete next[id];
        } else {
          next[id] = normalized;
        }
        const clean = sanitizeShortcutMap(next);
        persistOverrides(clean);
        return clean;
      });
    },
    [persistOverrides]
  );

  const resetShortcut = useCallback(
    (id: ShortcutCommandId) => {
      setOverrides((prev) => {
        if (!(id in prev)) return prev;
        const next = { ...prev };
        delete next[id];
        persistOverrides(next);
        return next;
      });
    },
    [persistOverrides]
  );

  const resetAllShortcuts = useCallback(() => {
    setOverrides({});
    persistOverrides({});
  }, [persistOverrides]);

  const importShortcuts = useCallback(
    (raw: unknown) => {
      const clean = sanitizeShortcutMap(raw);
      setOverrides(clean);
      persistOverrides(clean);
      return Object.keys(clean).length;
    },
    [persistOverrides]
  );

  const isCustomized = useCallback(
    (id: ShortcutCommandId) => shortcuts[id] !== DEFAULT_SHORTCUTS[id],
    [shortcuts]
  );

  const getShortcutLabel = useCallback(
    (id: ShortcutCommandId) => formatShortcutForDisplay(shortcuts[id]),
    [shortcuts]
  );

  const getShortcutTokens = useCallback(
    (id: ShortcutCommandId) => formatShortcutTokens(shortcuts[id]),
    [shortcuts]
  );

  const value = useMemo<ShortcutsContextValue>(
    () => ({
      shortcuts,
      overrides,
      conflicts,
      isRecording,
      setIsRecording,
      isCustomized,
      setShortcut,
      resetShortcut,
      resetAllShortcuts,
      importShortcuts,
      getShortcutLabel,
      getShortcutTokens,
    }),
    [
      shortcuts,
      overrides,
      conflicts,
      isRecording,
      isCustomized,
      setShortcut,
      resetShortcut,
      resetAllShortcuts,
      importShortcuts,
      getShortcutLabel,
      getShortcutTokens,
    ]
  );

  return <ShortcutsContext.Provider value={value}>{children}</ShortcutsContext.Provider>;
}

export function useShortcuts() {
  return useContext(ShortcutsContext);
}
