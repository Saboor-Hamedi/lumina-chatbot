import { Loader2, RotateCcw, Timer, Volume2, VolumeX } from 'lucide-react';
import type { SlideDeckDocument, SlideItem } from '../../slideTypes';
import { SlideCanvas } from '../SlideCanvas';

const COUNTDOWN_PRESETS = [
  { sec: 60, label: '1m' },
  { sec: 120, label: '2m' },
  { sec: 300, label: '5m' },
];

function formatTimer(totalSec: number): string {
  const safe = Math.max(0, totalSec);
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

interface SlidePresentHudProps {
  /** Active presentation deck metadata. */
  deck: SlideDeckDocument;
  /** Currently visible slide item. */
  slide: SlideItem;
  /** Optional next slide for mini-preview. */
  nextSlide: SlideItem | null;
  /** Zero-based active slide index. */
  safeIdx: number;
  /** Total slide count in deck. */
  total: number;
  /** Elapsed presenter clock in seconds. */
  elapsedSec: number;
  /** Resets the elapsed clock back to 00:00. */
  onResetElapsed: () => void;
  /** Active exercise countdown seconds remaining. */
  countdownSec: number;
  /** Whether the exercise countdown is currently ticking. */
  countdownRunning: boolean;
  /** Starts a new countdown preset in seconds. */
  onStartCountdown: (seconds: number) => void;
  /** Toggles pause/resume on the active countdown timer. */
  onToggleCountdown: () => void;
  /** True while neural audio is being synthesized. */
  isLoadingAudio: boolean;
  /** True while slide narration audio is playing. */
  isSpeaking: boolean;
  /** Toggles single-slide narration playback. */
  onToggleSpeak: () => void;
}

/**
 * Right-hand Presenter HUD panel showing elapsed & exercise timers,
 * speaker notes with 1-click narration trigger, and an "Up Next" preview.
 */
export function SlidePresentHud({
  deck,
  slide,
  nextSlide,
  safeIdx,
  total,
  elapsedSec,
  onResetElapsed,
  countdownSec,
  countdownRunning,
  onStartCountdown,
  onToggleCountdown,
  isLoadingAudio,
  isSpeaking,
  onToggleSpeak,
}: SlidePresentHudProps) {
  return (
    <aside className="w-[290px] shrink-0 h-full max-h-[620px] rounded-[12px] bg-[#11151E] border border-white/10 p-4 flex flex-col gap-4 text-white">
      {/* Elapsed + Exercise Countdown Timers */}
      <div className="space-y-2.5 pb-3 border-b border-white/10">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-[11px] text-white/50">Elapsed Time</div>
            <div className="text-[24px] font-bold tabular-nums tracking-tight leading-tight">
              {formatTimer(elapsedSec)}
            </div>
          </div>
          <button
            type="button"
            onClick={onResetElapsed}
            title="Reset elapsed timer"
            className="w-8 h-8 rounded-[8px] bg-white/8 hover:bg-white/15 flex items-center justify-center text-white/75 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex items-center justify-between gap-1.5">
          <span className="text-[11px] text-white/50 inline-flex items-center gap-1">
            <Timer className="w-3 h-3" />
            <span>Exercise</span>
          </span>
          <div className="flex items-center gap-1">
            {COUNTDOWN_PRESETS.map((preset) => (
              <button
                key={preset.sec}
                type="button"
                onClick={() => onStartCountdown(preset.sec)}
                className="h-6 px-2 rounded-[6px] bg-white/10 hover:bg-white/20 text-[11px] font-medium tabular-nums cursor-pointer"
              >
                {preset.label}
              </button>
            ))}
            {countdownSec > 0 && (
              <button
                type="button"
                onClick={onToggleCountdown}
                className="h-6 px-2 rounded-[6px] bg-[#2563EB] text-[11px] font-medium cursor-pointer"
              >
                {countdownRunning ? 'Pause' : 'Go'}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Speaker Notes + Narration trigger */}
      <div className="flex-1 min-h-0 flex flex-col">
        <div className="flex items-center justify-between mb-1.5">
          <span className="text-[11px] font-medium text-white/55">Speaker Notes</span>
          <button
            type="button"
            disabled={isLoadingAudio}
            onClick={onToggleSpeak}
            className={`h-6 px-2 rounded-[6px] text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer ${
              isSpeaking
                ? 'bg-[#2563EB] text-white'
                : 'bg-white/10 hover:bg-white/15 text-white/80'
            }`}
          >
            {isLoadingAudio ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : isSpeaking ? (
              <VolumeX className="w-3 h-3" />
            ) : (
              <Volume2 className="w-3 h-3" />
            )}
            <span>{isLoadingAudio ? 'Loading…' : isSpeaking ? 'Stop' : 'Narrate'}</span>
          </button>
        </div>
        <div className="flex-1 overflow-y-auto island-scroll rounded-[8px] bg-black/30 border border-white/8 p-3 text-[13px] leading-relaxed text-white/85">
          {slide.notes?.trim() ? (
            slide.notes
          ) : (
            <span className="text-white/40">
              No speaker notes on this slide yet. Narrate will read the slide points automatically.
            </span>
          )}
        </div>
      </div>

      {/* Up Next Mini-Preview */}
      <div className="space-y-1.5">
        <div className="text-[11px] font-medium text-white/55">
          {nextSlide ? `Up Next · Slide ${safeIdx + 2}` : 'Final Slide'}
        </div>
        {nextSlide ? (
          <div className="rounded-[7px] overflow-hidden border border-white/12 opacity-90 pointer-events-none">
            <SlideCanvas
              slide={nextSlide}
              deckTitle={deck.title}
              deckAuthor={deck.author}
              deckUpdatedAt={deck.updatedAt}
              templateId={deck.templateId}
              brand={deck.brand}
              master={deck.master}
              direction={deck.direction}
              slideIndex={safeIdx + 1}
              totalSlides={total}
            />
          </div>
        ) : (
          <div className="h-[118px] rounded-[7px] bg-black/30 border border-white/8 flex items-center justify-center text-[12px] text-white/45">
            End of presentation
          </div>
        )}
      </div>
    </aside>
  );
}
