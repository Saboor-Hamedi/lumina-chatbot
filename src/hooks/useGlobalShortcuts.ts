import { useEffect, useRef } from 'react';
import { useShortcuts } from '../contexts/ShortcutsContext';
import {
  matchesShortcutEvent,
  parseBinding,
  SHORTCUT_DEFINITIONS,
  type ShortcutCommandId,
} from '../shortcuts/shortcutRegistry';

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

/**
 * Global VS Code-style keyboard shortcut dispatcher.
 * Reads live bindings from ShortcutsContext so rebinding in Settings
 * takes effect immediately without reloads.
 */
export function useGlobalShortcuts(
  handlers: Partial<Record<ShortcutCommandId, () => void>>
) {
  const { shortcuts, isRecording } = useShortcuts();
  const handlersRef = useRef(handlers);
  const shortcutsRef = useRef(shortcuts);
  const recordingRef = useRef(isRecording);

  useEffect(() => {
    handlersRef.current = handlers;
  }, [handlers]);

  useEffect(() => {
    shortcutsRef.current = shortcuts;
  }, [shortcuts]);

  useEffect(() => {
    recordingRef.current = isRecording;
  }, [isRecording]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // Never intercept keystrokes while the user is recording a new keybinding
      if (recordingRef.current) return;

      const hasModifier = event.ctrlKey || event.metaKey || event.altKey;
      const keyLower = event.key.toLowerCase();

      // Always suppress WebView2 print & save-page hotkeys unless specifically rebound
      if ((event.ctrlKey || event.metaKey) && (keyLower === 'p' || keyLower === 's')) {
        event.preventDefault();
      }

      const inInput = isEditableTarget(event.target);

      for (const def of SHORTCUT_DEFINITIONS) {
        const binding = shortcutsRef.current[def.id];
        if (!binding) continue;

        const parsed = parseBinding(binding);
        if (!parsed) continue;

        const bindingHasMod = parsed.mod || parsed.ctrl || parsed.alt;
        // Plain keys (no Ctrl/Cmd/Alt) must never hijack typing inside inputs/textareas
        if (inInput && !bindingHasMod) {
          continue;
        }
        if (inInput && def.allowInInputs === false && !hasModifier) {
          continue;
        }

        if (matchesShortcutEvent(event, binding)) {
          const handler = handlersRef.current[def.id];
          if (!handler) continue;
          event.preventDefault();
          event.stopPropagation();
          handler();
          return;
        }
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);
}
