import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Check, Eraser, Keyboard, RotateCcw, X } from 'lucide-react';
import { useShortcuts } from '../../contexts/ShortcutsContext';
import {
  bindingFromKeyboardEvent,
  isMacPlatform,
  SHORTCUT_DEFINITION_MAP,
  type ShortcutCommandId,
} from '../../shortcuts/shortcutRegistry';
import { ShortcutKeycaps } from './ShortcutKeycaps';

interface ShortcutRecorderModalProps {
  commandId: ShortcutCommandId | null;
  onClose: () => void;
}

/**
 * VS Code-style keybinding capture dialog ("Press desired key combination
 * and then press ENTER"). Pauses global shortcut dispatch while open so
 * pressing Ctrl+, or Ctrl+L binds the key cleanly instead of triggering it.
 */
export function ShortcutRecorderModal({ commandId, onClose }: ShortcutRecorderModalProps) {
  const { shortcuts, setShortcut, resetShortcut, setIsRecording } = useShortcuts();
  const [candidate, setCandidate] = useState<string | null>(null);
  const [heldMods, setHeldMods] = useState<string[]>([]);

  const def = commandId ? SHORTCUT_DEFINITION_MAP[commandId] : null;
  const currentBinding = commandId ? shortcuts[commandId] : '';
  const mac = isMacPlatform();

  useEffect(() => {
    if (!commandId) {
      setIsRecording(false);
      return;
    }
    setCandidate(null);
    setHeldMods([]);
    setIsRecording(true);
    return () => setIsRecording(false);
  }, [commandId, setIsRecording]);

  const conflictingIds = useMemo(() => {
    if (!commandId || !candidate) return [] as ShortcutCommandId[];
    return (Object.entries(shortcuts) as [ShortcutCommandId, string][])
      .filter(([otherId, binding]) => otherId !== commandId && binding && binding === candidate)
      .map(([otherId]) => otherId);
  }, [commandId, candidate, shortcuts]);

  const commitCandidate = (unbindConflicts: boolean) => {
    if (!commandId || candidate === null) return;
    setShortcut(commandId, candidate, { unbindConflicts });
    onClose();
  };

  useEffect(() => {
    if (!commandId) return;

    const updateHeld = (e: KeyboardEvent) => {
      const mods: string[] = [];
      if (e.ctrlKey || e.metaKey) mods.push(mac ? '⌘' : 'Ctrl');
      if (e.altKey) mods.push(mac ? '⌥' : 'Alt');
      if (e.shiftKey) mods.push(mac ? '⇧' : 'Shift');
      setHeldMods(mods);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();

      if (e.key === 'Escape' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
        onClose();
        return;
      }

      if (
        e.key === 'Enter' &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !e.shiftKey &&
        candidate !== null
      ) {
        commitCandidate(false);
        return;
      }

      updateHeld(e);
      const parsed = bindingFromKeyboardEvent(e);
      if (!parsed || parsed.isModifierOnly) return;
      setCandidate(parsed.binding);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      updateHeld(e);
    };

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [commandId, candidate, mac, onClose]);

  if (!commandId || !def) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
      onClick={onClose}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Change shortcut for ${def.label}`}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl bg-white dark:bg-[#171A21] border border-black/[0.1] dark:border-white/[0.12] shadow-2xl p-5 space-y-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-lg bg-[#2563EB]/10 dark:bg-[#3B82F6]/15 text-[#2563EB] dark:text-[#60A5FA] flex items-center justify-center shrink-0">
              <Keyboard className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h3 className="font-display font-semibold text-sm text-[#181B20] dark:text-[#ECEFF4] truncate">
                {def.label}
              </h3>
              <p className="text-[11.5px] text-[#6B7280] dark:text-[#8E95A5] truncate">
                {def.description}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cancel shortcut recording"
            className="p-1 rounded-lg text-[#6B7280] hover:text-[#181B20] dark:text-[#8E95A5] dark:hover:text-[#ECEFF4] hover:bg-black/[0.05] dark:hover:bg-white/[0.06] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="rounded-xl border border-dashed border-[#2563EB]/45 dark:border-[#60A5FA]/45 bg-[#F8FAFC] dark:bg-[#11141B] px-4 py-6 flex flex-col items-center justify-center gap-2.5 text-center">
          <p className="text-[11.5px] text-[#525A69] dark:text-[#9CA3B4]">
            Press desired key combination and then press <kbd className="px-1.5 py-0.5 rounded bg-black/[0.06] dark:bg-white/[0.1] font-mono text-[10.5px]">Enter</kbd>
          </p>

          <div className="min-h-[34px] flex items-center justify-center">
            {candidate !== null ? (
              <ShortcutKeycaps binding={candidate} size="md" />
            ) : heldMods.length > 0 ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-mono text-[#2563EB] dark:text-[#60A5FA]">
                {heldMods.join(' + ')} + …
              </span>
            ) : (
              <ShortcutKeycaps binding={currentBinding} size="md" muted />
            )}
          </div>

          <p className="text-[10.5px] font-mono text-[#8E95A5] dark:text-[#6B7280]">
            Press Esc to cancel
          </p>
        </div>

        {conflictingIds.length > 0 && (
          <div className="rounded-xl border border-amber-500/35 bg-amber-500/[0.08] px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-amber-800 dark:text-amber-200">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
            <div className="space-y-1 min-w-0">
              <p className="font-medium">
                Already assigned to{' '}
                {conflictingIds.map((id) => SHORTCUT_DEFINITION_MAP[id]?.label ?? id).join(', ')}.
              </p>
              <p className="text-[11px] opacity-85">
                Choose &ldquo;Replace &amp; Save&rdquo; to unbind the conflicting command automatically.
              </p>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setShortcut(commandId, '');
                onClose();
              }}
              className="px-2.5 py-1.5 rounded-lg text-[11.5px] font-medium inline-flex items-center gap-1.5 border border-black/[0.08] dark:border-white/[0.1] text-[#525A69] dark:text-[#9CA3B4] hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/[0.06] transition-colors cursor-pointer"
            >
              <Eraser className="w-3.5 h-3.5" />
              <span>Unbind</span>
            </button>

            {currentBinding !== def.defaultBinding && (
              <button
                type="button"
                onClick={() => {
                  resetShortcut(commandId);
                  onClose();
                }}
                className="px-2.5 py-1.5 rounded-lg text-[11.5px] font-medium inline-flex items-center gap-1.5 border border-black/[0.08] dark:border-white/[0.1] text-[#525A69] dark:text-[#9CA3B4] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.04] dark:hover:bg-white/[0.05] transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-lg text-xs font-medium text-[#525A69] dark:text-[#9CA3B4] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] cursor-pointer"
            >
              Cancel
            </button>

            {conflictingIds.length > 0 ? (
              <>
                <button
                  type="button"
                  onClick={() => commitCandidate(false)}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium border border-black/[0.1] dark:border-white/[0.12] text-[#181B20] dark:text-[#ECEFF4] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] cursor-pointer"
                >
                  Keep Both
                </button>
                <button
                  type="button"
                  onClick={() => commitCandidate(true)}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[#2563EB] hover:bg-[#1D4ED8] text-white inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Replace &amp; Save</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={candidate === null}
                onClick={() => commitCandidate(false)}
                className="px-3.5 py-1.5 rounded-lg text-xs font-medium bg-[#2563EB] hover:bg-[#1D4ED8] text-white disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Save Shortcut</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
