import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Pause,
  Play,
  RotateCcw,
  StickyNote,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { SlideDeckDocument, SlideTransitionId } from '../slideTypes';
import { SlideCanvas } from './SlideCanvas';

interface SlidePresentModalProps {
  deck: SlideDeckDocument;
  activeIndex: number;
  onChangeIndex: (index: number) => void;
  onChangeTransition?: (transition: SlideTransitionId) => void;
  onClose: () => void;
}

const TRANSITIONS: Array<{ id: SlideTransitionId; label: string }> = [
  { id: 'fade', label: 'Fade' },
  { id: 'slide', label: 'Slide' },
  { id: 'zoom', label: 'Zoom' },
  { id: 'none', label: 'None' },
];

const AUTOPLAY_INTERVALS = [
  { seconds: 0, label: 'Auto Off' },
  { seconds: 5, label: '5s' },
  { seconds: 8, label: '8s' },
  { seconds: 12, label: '12s' },
];

function formatTimer(totalSec: number): string {
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/**
 * Pro Presenter Mode with cinematic slide transitions, Auto-Play kiosk mode,
 * live elapsed timer, Speaker Notes & Next-Slide HUD, interactive laser pointer,
 * and local Web Speech API voice rehearsal.
 */
export function SlidePresentModal({
  deck,
  activeIndex,
  onChangeIndex,
  onChangeTransition,
  onClose,
}: SlidePresentModalProps) {
  const total = deck.slides.length;
  const safeIdx = Math.max(0, Math.min(total - 1, activeIndex));
  const slide = deck.slides[safeIdx];
  const nextSlide = safeIdx + 1 < total ? deck.slides[safeIdx + 1] : null;

  const [transition, setTransition] = useState<SlideTransitionId>(deck.transition ?? 'fade');
  const [showHud, setShowHud] = useState(false);
  const [laserEnabled, setLaserEnabled] = useState(false);
  const [laserPos, setLaserPos] = useState<{ x: number; y: number; visible: boolean }>({
    x: 0,
    y: 0,
    visible: false,
  });
  const [elapsedSec, setElapsedSec] = useState(0);
  const [autoPlaySec, setAutoPlaySec] = useState(0);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [animPhase, setAnimPhase] = useState<'enter' | 'idle'>('idle');
  const stageRef = useRef<HTMLDivElement>(null);

  // Elapsed presenter timer
  useEffect(() => {
    const id = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Trigger clean entrance animation whenever slide changes
  useEffect(() => {
    if (transition === 'none') {
      setAnimPhase('idle');
      return;
    }
    setAnimPhase('enter');
    const raf = window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => setAnimPhase('idle'));
    });
    return () => window.cancelAnimationFrame(raf);
  }, [safeIdx, transition]);

  // Auto-play kiosk advance
  useEffect(() => {
    if (!autoPlaySec) return;
    const id = window.setInterval(() => {
      onChangeIndex(safeIdx + 1 < total ? safeIdx + 1 : 0);
    }, autoPlaySec * 1000);
    return () => window.clearInterval(id);
  }, [autoPlaySec, safeIdx, total, onChangeIndex]);

  const stopSpeech = useCallback(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  }, []);

  const speakCurrentSlide = useCallback(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window) || !slide) return;
    window.speechSynthesis.cancel();
    const spoken =
      slide.notes?.trim() ||
      [slide.title, slide.subtitle, ...(slide.bullets ?? []).slice(0, 3)]
        .filter(Boolean)
        .join('. ');
    if (!spoken) return;
    const utt = new SpeechSynthesisUtterance(spoken);
    utt.rate = 1.0;
    utt.onstart = () => setIsSpeaking(true);
    utt.onend = () => setIsSpeaking(false);
    utt.onerror = () => setIsSpeaking(false);
    window.speechSynthesis.speak(utt);
  }, [slide]);

  // Cancel TTS when closing or switching slides manually
  useEffect(() => {
    return () => stopSpeech();
  }, [safeIdx, stopSpeech]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        stopSpeech();
        onClose();
      } else if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'PageDown') {
        e.preventDefault();
        onChangeIndex(Math.min(total - 1, safeIdx + 1));
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        onChangeIndex(Math.max(0, safeIdx - 1));
      } else if (e.key.toLowerCase() === 'p') {
        e.preventDefault();
        setShowHud((v) => !v);
      } else if (e.key.toLowerCase() === 'l') {
        e.preventDefault();
        setLaserEnabled((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [safeIdx, total, onChangeIndex, onClose, stopSpeech]);

  const handleStageMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    if (!laserEnabled || !stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    setLaserPos({
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
      visible: true,
    });
  };

  if (!slide) return null;

  const transitionClass =
    transition === 'none'
      ? ''
      : animPhase === 'enter'
        ? transition === 'slide'
          ? 'opacity-0 translate-x-6'
          : transition === 'zoom'
            ? 'opacity-0 scale-[0.97]'
            : 'opacity-0'
        : 'opacity-100 translate-x-0 scale-100 transition-all duration-300 ease-out';

  return (
    <div
      className="fixed inset-0 z-[140] bg-[#07090E] flex flex-col items-center justify-center p-5 select-none overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Presentation mode"
    >
      {/* Subtle top progress strip */}
      <div className="fixed top-0 left-0 right-0 h-[2px] bg-white/10">
        <div
          className="h-full bg-[#3B82F6] transition-all duration-300"
          style={{ width: `${((safeIdx + 1) / Math.max(1, total)) * 100}%` }}
        />
      </div>

      {/* Main Presentation Stage + Optional Presenter HUD */}
      <div className="w-full max-w-[1360px] flex-1 min-h-0 flex items-center justify-center gap-5">
        <div
          ref={stageRef}
          onMouseMove={handleStageMouseMove}
          onMouseLeave={() => setLaserPos((p) => ({ ...p, visible: false }))}
          className={`relative w-full ${
            showHud ? 'max-w-[980px]' : 'max-w-[1220px]'
          } rounded-[12px] overflow-hidden shadow-[0_24px_80px_rgba(0,0,0,0.65)] ring-1 ring-white/10 ${
            laserEnabled ? 'cursor-none' : ''
          }`}
        >
          <div className={transitionClass}>
            <SlideCanvas
              slide={slide}
              deckTitle={deck.title}
              deckAuthor={deck.author}
              deckUpdatedAt={deck.updatedAt}
              templateId={deck.templateId}
              brand={deck.brand}
              slideIndex={safeIdx}
              totalSlides={total}
            />
          </div>

          {/* Interactive Laser Pointer */}
          {laserEnabled && laserPos.visible && (
            <div
              className="pointer-events-none absolute z-30 -translate-x-1/2 -translate-y-1/2"
              style={{ left: laserPos.x, top: laserPos.y }}
            >
              <div className="w-3.5 h-3.5 rounded-full bg-rose-500 shadow-[0_0_16px_6px_rgba(244,63,94,0.85)] ring-2 ring-white/80" />
            </div>
          )}
        </div>

        {/* Presenter HUD Sidebar (Timer + Speaker Notes + Next Slide) */}
        {showHud && (
          <aside className="w-[310px] shrink-0 h-full max-h-[640px] rounded-[12px] bg-[#11151E] border border-white/10 p-4 flex flex-col gap-4 text-white">
            {/* Timer */}
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <div>
                <div className="text-[11px] text-white/50">Elapsed Time</div>
                <div className="text-[26px] font-bold tabular-nums tracking-tight leading-tight">
                  {formatTimer(elapsedSec)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setElapsedSec(0)}
                title="Reset timer"
                className="w-8 h-8 rounded-[8px] bg-white/8 hover:bg-white/15 flex items-center justify-center text-white/75 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Speaker Notes */}
            <div className="flex-1 min-h-0 flex flex-col">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[11px] font-medium text-white/55">Speaker Notes</span>
                <button
                  type="button"
                  onClick={() => (isSpeaking ? stopSpeech() : speakCurrentSlide())}
                  className={`h-6 px-2 rounded-[6px] text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer ${
                    isSpeaking
                      ? 'bg-[#2563EB] text-white'
                      : 'bg-white/10 hover:bg-white/15 text-white/80'
                  }`}
                >
                  {isSpeaking ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                  <span>{isSpeaking ? 'Stop' : 'Read aloud'}</span>
                </button>
              </div>
              <div className="flex-1 overflow-y-auto rounded-[8px] bg-black/30 border border-white/8 p-3 text-[13px] leading-relaxed text-white/85">
                {slide.notes?.trim() ? (
                  slide.notes
                ) : (
                  <span className="text-white/40">
                    No speaker notes on this slide yet. Generate notes anytime via AI Pitch Coach.
                  </span>
                )}
              </div>
            </div>

            {/* Next Slide Mini-Preview */}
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
        )}
      </div>

      {/* Clean Floating Presenter Control Bar */}
      <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-white/85">
        <button
          type="button"
          disabled={safeIdx <= 0}
          onClick={() => onChangeIndex(Math.max(0, safeIdx - 1))}
          className="h-8 px-2.5 rounded-[8px] bg-white/10 hover:bg-white/15 disabled:opacity-30 inline-flex items-center gap-1 text-[12px] font-medium transition-colors cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" />
          <span>Prev</span>
        </button>

        <span className="px-2.5 text-[12px] font-medium tabular-nums text-white/75">
          {safeIdx + 1} / {total}
        </span>

        <button
          type="button"
          disabled={safeIdx >= total - 1}
          onClick={() => onChangeIndex(Math.min(total - 1, safeIdx + 1))}
          className="h-8 px-2.5 rounded-[8px] bg-white/10 hover:bg-white/15 disabled:opacity-30 inline-flex items-center gap-1 text-[12px] font-medium transition-colors cursor-pointer"
        >
          <span>Next</span>
          <ChevronRight className="w-4 h-4" />
        </button>

        <span aria-hidden="true" className="w-px h-4 bg-white/15 mx-1" />

        {/* Transition selector */}
        <select
          aria-label="Slide transition"
          value={transition}
          onChange={(e) => {
            const next = e.target.value as SlideTransitionId;
            setTransition(next);
            onChangeTransition?.(next);
          }}
          className="h-8 px-2 rounded-[8px] bg-white/10 hover:bg-white/15 text-[11.5px] font-medium text-white focus:outline-none cursor-pointer"
        >
          {TRANSITIONS.map((t) => (
            <option key={t.id} value={t.id} className="bg-[#11151E] text-white">
              {t.label}
            </option>
          ))}
        </select>

        {/* Auto-Play kiosk mode */}
        <button
          type="button"
          onClick={() => {
            const idx = AUTOPLAY_INTERVALS.findIndex((i) => i.seconds === autoPlaySec);
            const next = AUTOPLAY_INTERVALS[(idx + 1) % AUTOPLAY_INTERVALS.length];
            setAutoPlaySec(next.seconds);
          }}
          title="Cycle auto-play interval"
          className={`h-8 px-2.5 rounded-[8px] text-[11.5px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
            autoPlaySec > 0 ? 'bg-[#2563EB] text-white' : 'bg-white/10 hover:bg-white/15'
          }`}
        >
          {autoPlaySec > 0 ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          <span>{AUTOPLAY_INTERVALS.find((i) => i.seconds === autoPlaySec)?.label ?? 'Auto Off'}</span>
        </button>

        {/* Laser Pointer toggle */}
        <button
          type="button"
          onClick={() => setLaserEnabled((v) => !v)}
          title="Toggle Laser Pointer (L)"
          className={`h-8 px-2.5 rounded-[8px] text-[11.5px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
            laserEnabled ? 'bg-rose-600 text-white' : 'bg-white/10 hover:bg-white/15'
          }`}
        >
          <Crosshair className="w-3.5 h-3.5" />
          <span>Laser</span>
        </button>

        {/* Presenter HUD toggle */}
        <button
          type="button"
          onClick={() => setShowHud((v) => !v)}
          title="Toggle Presenter HUD (P)"
          className={`h-8 px-2.5 rounded-[8px] text-[11.5px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
            showHud ? 'bg-[#2563EB] text-white' : 'bg-white/10 hover:bg-white/15'
          }`}
        >
          <StickyNote className="w-3.5 h-3.5" />
          <span>Presenter</span>
        </button>

        {/* Voice Rehearsal */}
        <button
          type="button"
          onClick={() => (isSpeaking ? stopSpeech() : speakCurrentSlide())}
          title="Rehearse slide notes aloud"
          className={`h-8 px-2.5 rounded-[8px] text-[11.5px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
            isSpeaking ? 'bg-[#2563EB] text-white' : 'bg-white/10 hover:bg-white/15'
          }`}
        >
          {isSpeaking ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
          <span>Voice</span>
        </button>

        <button
          type="button"
          onClick={() => {
            stopSpeech();
            onClose();
          }}
          className="ml-2 h-8 px-2.5 rounded-[8px] bg-white/10 hover:bg-white/20 inline-flex items-center gap-1 text-[12px] font-medium transition-colors cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
          <span>Exit</span>
        </button>
      </div>
    </div>
  );
}
