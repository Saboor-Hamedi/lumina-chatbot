import { useCallback, useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Eraser,
  Loader2,
  Pause,
  PenLine,
  Play,
  RotateCcw,
  StickyNote,
  Timer,
  Video,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { apiJson } from '../../lib/apiClient';
import type { AIProviderId } from '../../types/lumina';
import type { SlideDeckDocument, SlideTransitionId } from '../slideTypes';
import { exportSlideDeckToVideo } from '../utils/slideVideoExporter';
import { SlideCanvas } from './SlideCanvas';

interface SlidePresentModalProps {
  deck: SlideDeckDocument;
  activeIndex: number;
  activeProvider?: AIProviderId;
  onChangeIndex: (index: number) => void;
  onChangeTransition?: (transition: SlideTransitionId) => void;
  onClose: () => void;
}

interface InkStroke {
  color: string;
  width: number;
  points: Array<{ x: number; y: number }>;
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

const PEN_COLORS = [
  { hex: '#F43F5E', label: 'Rose' },
  { hex: '#3B82F6', label: 'Blue' },
  { hex: '#F59E0B', label: 'Amber' },
  { hex: '#10B981', label: 'Emerald' },
  { hex: '#FFFFFF', label: 'White' },
];

const COUNTDOWN_PRESETS = [
  { sec: 60, label: '1m' },
  { sec: 120, label: '2m' },
  { sec: 300, label: '5m' },
];

const AI_VOICE_OPTIONS = [
  { id: 'deepseek-studio', label: 'DeepSeek Narrator' },
  { id: 'claude-studio', label: 'Claude Narrator' },
  { id: 'gemini-kore', label: 'Kore · Gemini' },
  { id: 'gemini-puck', label: 'Puck · Gemini' },
  { id: 'gemini-fenrir', label: 'Fenrir · Gemini' },
  { id: 'gemini-charon', label: 'Charon · Gemini' },
  { id: 'gemini-zephyr', label: 'Zephyr · Gemini' },
  { id: 'openai-nova', label: 'Nova · OpenAI' },
  { id: 'openai-onyx', label: 'Onyx · OpenAI' },
  { id: 'openai-alloy', label: 'Alloy · OpenAI' },
];

function defaultVoiceForProvider(provider?: AIProviderId): string {
  if (provider === 'deepseek') return 'deepseek-studio';
  if (provider === 'anthropic') return 'claude-studio';
  if (provider === 'openai') return 'openai-nova';
  return 'gemini-kore';
}

function formatTimer(totalSec: number): string {
  const safe = Math.max(0, totalSec);
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/**
 * Pro Presenter Mode with cinematic slide transitions, interactive Quiz Reveal,
 * live Annotation Pen overlay, Exercise Countdown Timer, Laser Pointer,
 * Presenter HUD, Auto-Play kiosk mode, and studio AI Neural Voice narration
 * (Gemini Neural TTS, OpenAI Neural TTS, DeepSeek & Claude AI-scripted narrators).
 */
export function SlidePresentModal({
  deck,
  activeIndex,
  activeProvider,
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

  // Live Teaching Draw Pen overlay (per-slide normalized strokes)
  const [drawEnabled, setDrawEnabled] = useState(false);
  const [penColor, setPenColor] = useState('#F43F5E');
  const [strokesBySlide, setStrokesBySlide] = useState<Record<string, InkStroke[]>>({});
  const activeStrokeRef = useRef<InkStroke | null>(null);
  const inkCanvasRef = useRef<HTMLCanvasElement>(null);

  // Elapsed presenter clock + Exercise Countdown timer
  const [elapsedSec, setElapsedSec] = useState(0);
  const [countdownSec, setCountdownSec] = useState(0);
  const [countdownRunning, setCountdownRunning] = useState(false);

  // Auto-play & Real AI Neural Voice Narration (ZERO browser robotic speechSynthesis)
  const [autoPlaySec, setAutoPlaySec] = useState(0);
  const [selectedVoice, setSelectedVoice] = useState<string>(() =>
    defaultVoiceForProvider(activeProvider)
  );
  const [isLoadingAudio, setIsLoadingAudio] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [narratedAutoPlay, setNarratedAutoPlay] = useState(false);
  const [isExportingVideo, setIsExportingVideo] = useState(false);
  const [videoExportStatus, setVideoExportStatus] = useState<string | null>(null);
  const narratedRef = useRef(false);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const ttsAbortRef = useRef<AbortController | null>(null);
  const audioCacheRef = useRef<Map<string, string>>(new Map());
  const [animPhase, setAnimPhase] = useState<'enter' | 'idle'>('idle');
  const stageRef = useRef<HTMLDivElement>(null);

  const handleExportVideo = async () => {
    if (isExportingVideo) return;
    stopSpeech(true);
    setVoiceError(null);
    setIsExportingVideo(true);
    setVideoExportStatus('Preparing HD video…');
    try {
      await exportSlideDeckToVideo(deck, {
        narrate: true,
        voiceProvider: (activeProvider as 'gemini' | 'openai' | 'deepseek' | 'anthropic') || 'auto',
        voiceName: selectedVoice,
        onProgress: (label) => setVideoExportStatus(label),
      });
    } catch (err) {
      setVoiceError(err instanceof Error ? err.message : 'Unable to export narrated video.');
    } finally {
      setIsExportingVideo(false);
      setVideoExportStatus(null);
    }
  };

  useEffect(() => {
    narratedRef.current = narratedAutoPlay;
  }, [narratedAutoPlay]);

  // Elapsed presenter timer
  useEffect(() => {
    const id = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Exercise Countdown timer
  useEffect(() => {
    if (!countdownRunning || countdownSec <= 0) return;
    const id = window.setInterval(() => {
      setCountdownSec((prev) => {
        if (prev <= 1) {
          setCountdownRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [countdownRunning, countdownSec]);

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

  // Auto-play kiosk advance (disabled while narrated auto-play is active)
  useEffect(() => {
    if (!autoPlaySec || narratedAutoPlay) return;
    const id = window.setInterval(() => {
      onChangeIndex(safeIdx + 1 < total ? safeIdx + 1 : 0);
    }, autoPlaySec * 1000);
    return () => window.clearInterval(id);
  }, [autoPlaySec, narratedAutoPlay, safeIdx, total, onChangeIndex]);

  const stopSpeech = useCallback((stopNarratedMode = false) => {
    if (stopNarratedMode) {
      narratedRef.current = false;
      setNarratedAutoPlay(false);
    }
    if (ttsAbortRef.current) {
      ttsAbortRef.current.abort();
      ttsAbortRef.current = null;
    }
    if (audioElRef.current) {
      audioElRef.current.onended = null;
      audioElRef.current.onerror = null;
      audioElRef.current.pause();
      audioElRef.current.src = '';
      audioElRef.current = null;
    }
    setIsLoadingAudio(false);
    setIsSpeaking(false);
  }, []);

  const speakSlideAt = useCallback(
    async (targetIdx: number, autoAdvance: boolean) => {
      const targetSlide = deck.slides[targetIdx];
      if (!targetSlide) return;

      stopSpeech(false);
      setVoiceError(null);

      const spoken =
        targetSlide.notes?.trim() ||
        [
          targetSlide.title,
          targetSlide.subtitle,
          ...(targetSlide.bullets ?? []).slice(0, 4),
          targetSlide.callout,
        ]
          .filter(Boolean)
          .join('. ');

      if (!spoken) {
        if (autoAdvance && narratedRef.current && targetIdx + 1 < total) {
          onChangeIndex(targetIdx + 1);
        }
        return;
      }

      const cacheKey = `${targetSlide.id}::${selectedVoice}::${spoken.slice(0, 120)}`;
      let dataUrl = audioCacheRef.current.get(cacheKey);

      if (!dataUrl) {
        const controller = new AbortController();
        ttsAbortRef.current = controller;
        setIsLoadingAudio(true);
        try {
          const resp = await apiJson<{
            audioBase64: string;
            mimeType: string;
            engine: string;
            voiceLabel: string;
          }>('/api/slides/tts', {
            method: 'POST',
            signal: controller.signal,
            body: JSON.stringify({
              text: spoken,
              voiceId: selectedVoice,
              provider: activeProvider,
              slideTitle: targetSlide.title,
              language: deck.language,
            }),
          });
          if (controller.signal.aborted) return;
          if (!resp?.audioBase64) {
            throw new Error('AI voice service returned empty audio.');
          }
          dataUrl = `data:${resp.mimeType || 'audio/wav'};base64,${resp.audioBase64}`;
          audioCacheRef.current.set(cacheKey, dataUrl);
        } catch (err) {
          if (controller.signal.aborted) return;
          const msg =
            err instanceof Error
              ? err.message
              : 'Unable to generate AI voice narration. Check your Gemini or OpenAI key in Settings.';
          setVoiceError(msg);
          setIsLoadingAudio(false);
          setIsSpeaking(false);
          if (autoAdvance) {
            narratedRef.current = false;
            setNarratedAutoPlay(false);
          }
          return;
        } finally {
          if (ttsAbortRef.current === controller) {
            ttsAbortRef.current = null;
          }
          setIsLoadingAudio(false);
        }
      }

      try {
        const audio = new Audio(dataUrl);
        audioElRef.current = audio;
        audio.onplay = () => setIsSpeaking(true);
        audio.onended = () => {
          setIsSpeaking(false);
          if (autoAdvance && narratedRef.current) {
            if (targetIdx + 1 < total) {
              onChangeIndex(targetIdx + 1);
            } else {
              narratedRef.current = false;
              setNarratedAutoPlay(false);
            }
          }
        };
        audio.onerror = () => {
          setIsSpeaking(false);
          setVoiceError('Could not play AI narration audio.');
        };
        await audio.play();
      } catch (err) {
        setIsSpeaking(false);
        setVoiceError(err instanceof Error ? err.message : 'Audio playback was blocked.');
      }
    },
    [activeProvider, deck.language, deck.slides, onChangeIndex, selectedVoice, stopSpeech, total]
  );

  // Trigger AI narration automatically on slide advance when Narrated Auto-Play is on
  useEffect(() => {
    if (narratedAutoPlay) {
      const t = window.setTimeout(() => {
        void speakSlideAt(safeIdx, true);
      }, 240);
      return () => {
        window.clearTimeout(t);
        stopSpeech(false);
      };
    }
    return () => stopSpeech(false);
  }, [safeIdx, narratedAutoPlay, speakSlideAt, stopSpeech]);

  // Clean up audio on unmount
  useEffect(() => {
    return () => stopSpeech(true);
  }, [stopSpeech]);

  // Redraw ink strokes whenever current slide or strokes change
  const currentSlideKey = slide?.id ?? String(safeIdx);
  const currentStrokes = strokesBySlide[currentSlideKey] ?? [];

  const redrawInkCanvas = useCallback(
    (extraStroke?: InkStroke | null) => {
      const canvas = inkCanvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const targetW = Math.round(rect.width * dpr);
      const targetH = Math.round(rect.height * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, rect.width, rect.height);
      const all = extraStroke ? [...currentStrokes, extraStroke] : currentStrokes;
      for (const stroke of all) {
        if (stroke.points.length < 2) continue;
        ctx.strokeStyle = stroke.color;
        ctx.lineWidth = stroke.width;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(stroke.points[0].x * rect.width, stroke.points[0].y * rect.height);
        for (let i = 1; i < stroke.points.length; i++) {
          ctx.lineTo(stroke.points[i].x * rect.width, stroke.points[i].y * rect.height);
        }
        ctx.stroke();
      }
    },
    [currentStrokes]
  );

  useEffect(() => {
    redrawInkCanvas();
    const onResize = () => redrawInkCanvas();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [redrawInkCanvas, showHud]);

  const handleInkPointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!drawEnabled) return;
    const canvas = inkCanvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    const rect = canvas.getBoundingClientRect();
    const pt = {
      x: (e.clientX - rect.left) / Math.max(1, rect.width),
      y: (e.clientY - rect.top) / Math.max(1, rect.height),
    };
    activeStrokeRef.current = { color: penColor, width: 3.5, points: [pt, pt] };
    redrawInkCanvas(activeStrokeRef.current);
  };

  const handleInkPointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!drawEnabled || !activeStrokeRef.current) return;
    const canvas = inkCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    activeStrokeRef.current.points.push({
      x: (e.clientX - rect.left) / Math.max(1, rect.width),
      y: (e.clientY - rect.top) / Math.max(1, rect.height),
    });
    redrawInkCanvas(activeStrokeRef.current);
  };

  const handleInkPointerUp = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!activeStrokeRef.current) return;
    const finished = activeStrokeRef.current;
    activeStrokeRef.current = null;
    try {
      inkCanvasRef.current?.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    setStrokesBySlide((prev) => ({
      ...prev,
      [currentSlideKey]: [...(prev[currentSlideKey] ?? []), finished],
    }));
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        stopSpeech(true);
        onClose();
      } else if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'PageDown') {
        e.preventDefault();
        stopSpeech(true);
        onChangeIndex(Math.min(total - 1, safeIdx + 1));
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        stopSpeech(true);
        onChangeIndex(Math.max(0, safeIdx - 1));
      } else if (e.key.toLowerCase() === 'p') {
        e.preventDefault();
        setShowHud((v) => !v);
      } else if (e.key.toLowerCase() === 'l') {
        e.preventDefault();
        setDrawEnabled(false);
        setLaserEnabled((v) => !v);
      } else if (e.key.toLowerCase() === 'd') {
        e.preventDefault();
        setLaserEnabled(false);
        setDrawEnabled((v) => !v);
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

      {/* Optional compact AI Voice error toast */}
      {voiceError && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 max-w-lg px-3.5 py-2 rounded-[9px] bg-[#171B26] border border-rose-500/40 text-white text-[12px] shadow-xl flex items-center gap-2.5">
          <span className="text-rose-300">{voiceError}</span>
          <button
            type="button"
            onClick={() => setVoiceError(null)}
            className="text-white/50 hover:text-white cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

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
              master={deck.master}
              direction={deck.direction}
              presentMode
              slideIndex={safeIdx}
              totalSlides={total}
            />
          </div>

          {/* Live Teaching Annotation Pen Overlay */}
          <canvas
            ref={inkCanvasRef}
            onPointerDown={handleInkPointerDown}
            onPointerMove={handleInkPointerMove}
            onPointerUp={handleInkPointerUp}
            onPointerCancel={handleInkPointerUp}
            className={`absolute inset-0 w-full h-full z-20 touch-none ${
              drawEnabled ? 'pointer-events-auto cursor-crosshair' : 'pointer-events-none'
            }`}
          />

          {/* Compact Corner Countdown Timer Pill (only visible when active) */}
          {(countdownRunning || countdownSec > 0) && (
            <div className="absolute top-3 right-3 z-30 px-3 py-1 rounded-[8px] bg-[#0B0F19]/85 backdrop-blur-md border border-white/15 text-white flex items-center gap-2 shadow-lg">
              <Timer className={`w-3.5 h-3.5 ${countdownSec <= 15 ? 'text-rose-400' : 'text-sky-400'}`} />
              <span className="text-[14px] font-bold font-mono tabular-nums">
                {formatTimer(countdownSec)}
              </span>
              <button
                type="button"
                onClick={() => setCountdownRunning((r) => !r)}
                className="text-[11px] text-white/75 hover:text-white cursor-pointer"
              >
                {countdownRunning ? 'Pause' : 'Resume'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setCountdownRunning(false);
                  setCountdownSec(0);
                }}
                title="Dismiss countdown"
                className="text-white/50 hover:text-white cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          )}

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

        {/* Presenter HUD Sidebar (Timers + Speaker Notes + Next Slide) */}
        {showHud && (
          <aside className="w-[310px] shrink-0 h-full max-h-[640px] rounded-[12px] bg-[#11151E] border border-white/10 p-4 flex flex-col gap-4 text-white">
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
                  onClick={() => setElapsedSec(0)}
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
                      onClick={() => {
                        setCountdownSec(preset.sec);
                        setCountdownRunning(true);
                      }}
                      className="h-6 px-2 rounded-[6px] bg-white/10 hover:bg-white/20 text-[11px] font-medium tabular-nums cursor-pointer"
                    >
                      {preset.label}
                    </button>
                  ))}
                  {countdownSec > 0 && (
                    <button
                      type="button"
                      onClick={() => setCountdownRunning((r) => !r)}
                      className="h-6 px-2 rounded-[6px] bg-[#2563EB] text-[11px] font-medium cursor-pointer"
                    >
                      {countdownRunning ? 'Pause' : 'Go'}
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Speaker Notes + Real AI Voice Read-Aloud */}
            <div className="flex-1 min-h-0 flex flex-col">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[11px] font-medium text-white/55">Speaker Notes</span>
                <button
                  type="button"
                  disabled={isLoadingAudio}
                  onClick={() =>
                    isSpeaking ? stopSpeech(true) : void speakSlideAt(safeIdx, false)
                  }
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
                  <span>{isLoadingAudio ? 'Loading…' : isSpeaking ? 'Stop' : 'AI Voice'}</span>
                </button>
              </div>
              <div className="flex-1 overflow-y-auto rounded-[8px] bg-black/30 border border-white/8 p-3 text-[13px] leading-relaxed text-white/85">
                {slide.notes?.trim() ? (
                  slide.notes
                ) : (
                  <span className="text-white/40">
                    No speaker notes on this slide yet. AI Voice will narrate the slide points automatically.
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
        )}
      </div>

      {/* Clean Floating Presenter Control Bar */}
      <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-white/85">
        <button
          type="button"
          disabled={safeIdx <= 0}
          onClick={() => {
            stopSpeech(true);
            onChangeIndex(Math.max(0, safeIdx - 1));
          }}
          className="h-8 px-2.5 rounded-[8px] bg-white/10 hover:bg-white/15 disabled:opacity-30 inline-flex items-center gap-1 text-[12px] font-medium transition-colors cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" />
          <span>Prev</span>
        </button>

        <span className="px-2 text-[12px] font-medium tabular-nums text-white/75">
          {safeIdx + 1} / {total}
        </span>

        <button
          type="button"
          disabled={safeIdx >= total - 1}
          onClick={() => {
            stopSpeech(true);
            onChangeIndex(Math.min(total - 1, safeIdx + 1));
          }}
          className="h-8 px-2.5 rounded-[8px] bg-white/10 hover:bg-white/15 disabled:opacity-30 inline-flex items-center gap-1 text-[12px] font-medium transition-colors cursor-pointer"
        >
          <span>Next</span>
          <ChevronRight className="w-4 h-4" />
        </button>

        <span aria-hidden="true" className="w-px h-4 bg-white/15 mx-0.5" />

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
            stopSpeech(true);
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

        {/* AI Neural Voice Picker (DeepSeek / Claude / Gemini / OpenAI) */}
        <select
          aria-label="AI narration voice"
          value={selectedVoice}
          onChange={(e) => {
            setSelectedVoice(e.target.value);
            setVoiceError(null);
            if (isSpeaking) stopSpeech(false);
          }}
          className="h-8 px-2 rounded-[8px] bg-white/10 hover:bg-white/15 text-[11.5px] font-medium text-white focus:outline-none cursor-pointer"
        >
          {AI_VOICE_OPTIONS.map((v) => (
            <option key={v.id} value={v.id} className="bg-[#11151E] text-white">
              {v.label}
            </option>
          ))}
        </select>

        {/* AI Narrated Auto-Play (uses real AI neural voices, never Microsoft browser voice) */}
        <button
          type="button"
          onClick={() => {
            if (narratedAutoPlay || isSpeaking || isLoadingAudio) {
              stopSpeech(true);
            } else {
              setAutoPlaySec(0);
              setNarratedAutoPlay(true);
            }
          }}
          title="AI Narrated Auto-Play: speaks each slide with neural AI voice and advances automatically"
          className={`h-8 px-2.5 rounded-[8px] text-[11.5px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
            narratedAutoPlay ? 'bg-emerald-600 text-white' : 'bg-white/10 hover:bg-white/15'
          }`}
        >
          {isLoadingAudio ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : narratedAutoPlay ? (
            <VolumeX className="w-3.5 h-3.5" />
          ) : (
            <Volume2 className="w-3.5 h-3.5" />
          )}
          <span>
            {isLoadingAudio ? 'Synthesizing…' : narratedAutoPlay ? 'Stop AI Voice' : 'AI Narrate'}
          </span>
        </button>

        {/* Live Annotation Pen toggle */}
        <button
          type="button"
          onClick={() => {
            setLaserEnabled(false);
            setDrawEnabled((v) => !v);
          }}
          title="Live Draw Pen (D)"
          className={`h-8 px-2.5 rounded-[8px] text-[11.5px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
            drawEnabled ? 'bg-[#2563EB] text-white' : 'bg-white/10 hover:bg-white/15'
          }`}
        >
          <PenLine className="w-3.5 h-3.5" />
          <span>Draw</span>
        </button>

        {/* Color swatches + Clear (visible only when Draw Pen is active) */}
        {drawEnabled && (
          <div className="inline-flex items-center gap-1 px-2 h-8 rounded-[8px] bg-white/10">
            {PEN_COLORS.map((c) => (
              <button
                key={c.hex}
                type="button"
                title={c.label}
                onClick={() => setPenColor(c.hex)}
                className={`w-4 h-4 rounded-full cursor-pointer transition-transform ${
                  penColor === c.hex ? 'scale-125 ring-2 ring-white' : 'opacity-75 hover:opacity-100'
                }`}
                style={{ backgroundColor: c.hex }}
              />
            ))}
            {currentStrokes.length > 0 && (
              <button
                type="button"
                title="Clear drawings on this slide"
                onClick={() =>
                  setStrokesBySlide((prev) => ({
                    ...prev,
                    [currentSlideKey]: [],
                  }))
                }
                className="ml-1 w-6 h-6 rounded-[5px] hover:bg-white/15 flex items-center justify-center text-white/80 cursor-pointer"
              >
                <Eraser className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}

        {/* Laser Pointer toggle */}
        <button
          type="button"
          onClick={() => {
            setDrawEnabled(false);
            setLaserEnabled((v) => !v);
          }}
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
          title="Toggle Presenter HUD, Notes & Exercise Timer (P)"
          className={`h-8 px-2.5 rounded-[8px] text-[11.5px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
            showHud ? 'bg-[#2563EB] text-white' : 'bg-white/10 hover:bg-white/15'
          }`}
        >
          <StickyNote className="w-3.5 h-3.5" />
          <span>Presenter</span>
        </button>

        {/* Export Narrated HD Video (.webm) (#3) */}
        <button
          type="button"
          disabled={isExportingVideo}
          onClick={() => void handleExportVideo()}
          title="Record and download a narrated HD .webm video of this presentation"
          className="h-8 px-2.5 rounded-[8px] bg-white/10 hover:bg-white/20 disabled:opacity-60 inline-flex items-center gap-1.5 text-[11.5px] font-medium transition-colors cursor-pointer"
        >
          {isExportingVideo ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-400" />
          ) : (
            <Video className="w-3.5 h-3.5 text-sky-400" />
          )}
          <span>{videoExportStatus || 'Export Video'}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            stopSpeech(true);
            onClose();
          }}
          className="ml-1 h-8 px-2.5 rounded-[8px] bg-white/10 hover:bg-white/20 inline-flex items-center gap-1 text-[12px] font-medium transition-colors cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
          <span>Exit</span>
        </button>
      </div>
    </div>
  );
}
