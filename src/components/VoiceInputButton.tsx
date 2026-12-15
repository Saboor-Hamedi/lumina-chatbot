import { memo, useEffect, useRef } from 'react';
import { Check, Loader2, Mic, X } from 'lucide-react';
import { useShortcuts } from '../contexts/ShortcutsContext';
import { useVoiceInput } from '../hooks/useVoiceInput';
import type { AIProviderId } from '../types/lumina';

interface VoiceInputButtonProps {
  provider: AIProviderId;
  disabled?: boolean;
  onTranscribed: (polishedText: string) => void;
}

function formatSeconds(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

/**
 * Clean, round Antigravity-style Voice Input button:
 *  - Idle: small round mic button (no border, zero layout shift)
 *  - Listening: compact reactive waveform + timer; press Enter, click the waveform,
 *    or click ✓ to stop, transcribe, auto-correct grammar, and insert into the composer.
 *  - Polishing: subtle spinner while Lumina Agent transcribes & corrects grammar.
 */
export const VoiceInputButton = memo(function VoiceInputButton({
  provider,
  disabled = false,
  onTranscribed,
}: VoiceInputButtonProps) {
  const { getShortcutLabel } = useShortcuts();
  const voice = useVoiceInput({ provider, onTranscribed });

  // Keep latest callbacks in refs so global listeners are NOT re-attached at 60fps
  const confirmRef = useRef(voice.confirmAndPolish);
  const cancelRef = useRef(voice.cancelListening);
  const startRef = useRef(voice.startListening);
  const stateRef = useRef(voice.state);
  const disabledRef = useRef(disabled);
  useEffect(() => {
    confirmRef.current = voice.confirmAndPolish;
    cancelRef.current = voice.cancelListening;
    startRef.current = voice.startListening;
    stateRef.current = voice.state;
    disabledRef.current = disabled;
  }, [voice.confirmAndPolish, voice.cancelListening, voice.startListening, voice.state, disabled]);

  useEffect(() => {
    const onGlobalToggleVoice = () => {
      if (disabledRef.current) return;
      if (stateRef.current === 'listening') {
        void confirmRef.current();
      } else if (stateRef.current === 'idle' || stateRef.current === 'error') {
        void startRef.current();
      }
    };
    window.addEventListener('lumina:toggle-voice', onGlobalToggleVoice);
    return () => window.removeEventListener('lumina:toggle-voice', onGlobalToggleVoice);
  }, []);

  useEffect(() => {
    if (voice.state !== 'listening') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        e.stopPropagation();
        void confirmRef.current();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        cancelRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [voice.state]);

  if (!voice.supported) return null;

  if (voice.state === 'listening') {
    return (
      <div className="inline-flex items-center gap-1.5 pl-1.5 pr-1 py-1 rounded-full bg-[#2563EB]/[0.1] dark:bg-[#60A5FA]/[0.16]">
        {/* Clicking the waveform pill itself stops & inserts transcript into composer */}
        <button
          type="button"
          onClick={() => void voice.confirmAndPolish()}
          data-lumina-tooltip="Stop & insert into composer"
          data-tooltip-shortcut="Enter"
          aria-label="Stop listening and insert transcript"
          className="inline-flex items-center gap-2 pl-1 pr-1.5 py-0.5 rounded-full hover:bg-[#2563EB]/[0.08] dark:hover:bg-[#60A5FA]/[0.14] transition-colors cursor-pointer"
        >
          <span className="relative flex h-2 w-2 shrink-0">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#38BDF8] opacity-75" />
            <span className="relative inline-flex rounded-full h-2 w-2 bg-[#2563EB] dark:bg-[#60A5FA]" />
          </span>

          <div
            className="flex items-center gap-[2px] h-4 shrink-0"
            aria-label="Listening audio waveform"
          >
            {voice.audioLevels.map((lvl, idx) => (
              <span
                key={idx}
                style={{ height: `${Math.round(lvl * 16)}px` }}
                className="w-[2px] rounded-full bg-gradient-to-t from-[#2563EB] to-[#38BDF8] dark:from-[#60A5FA] dark:to-[#A5B4FC] transition-[height] duration-75"
              />
            ))}
          </div>

          <span className="text-[11px] font-mono tabular-nums text-[#1D4ED8] dark:text-[#93C5FD] shrink-0">
            {formatSeconds(voice.elapsedSec)}
          </span>
        </button>

        <button
          type="button"
          onClick={voice.cancelListening}
          data-lumina-tooltip="Cancel recording"
          data-tooltip-shortcut="Esc"
          aria-label="Cancel voice input"
          className="w-6 h-6 rounded-full flex items-center justify-center text-[#64748B] hover:text-rose-600 dark:text-[#94A3B8] dark:hover:text-rose-400 hover:bg-black/[0.06] dark:hover:bg-white/[0.1] transition-colors cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={() => void voice.confirmAndPolish()}
          data-lumina-tooltip="Transcribe & polish grammar"
          data-tooltip-shortcut="Enter"
          aria-label="Transcribe and polish grammar"
          className="w-6 h-6 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] text-white flex items-center justify-center transition-colors cursor-pointer"
        >
          <Check className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  if (voice.state === 'polishing') {
    return (
      <div
        className="inline-flex items-center gap-1.5 px-2.5 h-8 rounded-full bg-[#2563EB]/[0.1] dark:bg-[#60A5FA]/[0.16] text-[#1D4ED8] dark:text-[#93C5FD]"
        data-lumina-tooltip={voice.statusLabel}
        aria-label={voice.statusLabel}
      >
        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
        <span className="text-[11px] font-medium whitespace-nowrap">{voice.statusLabel}</span>
      </div>
    );
  }

  return (
    <div className="relative inline-flex items-center">
      {voice.state === 'error' && voice.errorMessage && (
        <div className="absolute bottom-10 right-0 z-30 w-64 px-3 py-2 rounded-xl text-[11.5px] leading-snug bg-white/[0.97] text-[#181B20] border border-rose-500/30 shadow-[0_8px_24px_-6px_rgba(15,23,42,0.18)] dark:bg-[#1E2330]/[0.97] dark:text-[#F1F5F9] dark:border-rose-400/30 dark:shadow-[0_10px_28px_-6px_rgba(0,0,0,0.6)] flex items-start gap-2">
          <span className="flex-1">{voice.errorMessage}</span>
          <button
            type="button"
            onClick={voice.clearError}
            aria-label="Dismiss"
            className="shrink-0 p-0.5 rounded hover:bg-black/[0.06] dark:hover:bg-white/10 text-[#64748B] dark:text-[#94A3B8] cursor-pointer"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      )}

      <button
        type="button"
        disabled={disabled}
        onClick={() => void voice.startListening()}
        data-lumina-tooltip="Voice input"
        data-tooltip-shortcut={getShortcutLabel('toggleVoiceInput')}
        aria-label="Voice input"
        className={`w-8 h-8 rounded-full transition-colors inline-flex items-center justify-center cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
          voice.state === 'error'
            ? 'text-rose-600 dark:text-rose-400 bg-rose-500/[0.12]'
            : 'text-[#525A69] dark:text-[#9CA3B4] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.06] dark:hover:bg-white/[0.08]'
        }`}
      >
        <Mic className="w-4 h-4" />
      </button>
    </div>
  );
});
