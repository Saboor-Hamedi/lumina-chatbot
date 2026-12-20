import { useCallback, useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Eraser,
  LayoutGrid,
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
import { resolveSlideTemplate } from '../data/slideTemplates';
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

function defaultVoiceForProvider(provider?: AIProviderId): string {
  if (provider === 'anthropic') return 'claude-studio';
  if (provider === 'openai') return 'openai-nova';
  if (provider === 'gemini') return 'gemini-kore';
  return 'deepseek-studio';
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
  onClose,
}: SlidePresentModalProps) {
  const total = deck.slides.length;
  const safeIdx = Math.max(0, Math.min(total - 1, activeIndex));
  const slide = deck.slides[safeIdx];
  const nextSlide = safeIdx + 1 < total ? deck.slides[safeIdx + 1] : null;

  const transition: SlideTransitionId = deck.transition ?? 'fade';
  const [showHud, setShowHud] = useState(false);
  const [showOverview, setShowOverview] = useState(false);
  const [blackout, setBlackout] = useState(false);
  const [dockAwake, setDockAwake] = useState(true);
  const dockIdleTimerRef = useRef<number | null>(null);
  const activeTemplate = resolveSlideTemplate(deck.templateId, deck.brand, deck.master);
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

  // Narrated Auto-Play (defaults silently to DeepSeek / active provider)
  const selectedVoice = defaultVoiceForProvider(activeProvider);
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
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsLoadingAudio(false);
    setIsSpeaking(false);
  }, []);

  const speakWithLocalVoice = useCallback(
    (script: string, targetIdx: number, autoAdvance: boolean) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        setVoiceError('Audio narration is unavailable on this device.');
        setIsSpeaking(false);
        return;
      }
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(script);
      const voices = window.speechSynthesis.getVoices();
      const preferred =
        voices.find((v) => /natural|online|enhanced|neural/i.test(v.name) && v.lang.startsWith('en')) ||
        voices.find((v) => /google|samantha|aria|jenny|zira/i.test(v.name) && v.lang.startsWith('en')) ||
        voices.find((v) => v.lang.startsWith('en'));
      if (preferred) utter.voice = preferred;
      utter.rate = 0.98;
      utter.pitch = 1.0;
      utter.onstart = () => setIsSpeaking(true);
      utter.onend = () => {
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
      utter.onerror = () => {
        setIsSpeaking(false);
      };
      window.speechSynthesis.speak(utter);
    },
    [onChangeIndex, total]
  );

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
      let spokenScript = spoken;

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
            spokenScript?: string;
            fallbackSpeech?: boolean;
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
          if (resp?.spokenScript) spokenScript = resp.spokenScript;
          if (resp?.fallbackSpeech || !resp?.audioBase64) {
            setIsLoadingAudio(false);
            speakWithLocalVoice(spokenScript, targetIdx, autoAdvance);
            return;
          }
          dataUrl = `data:${resp.mimeType || 'audio/wav'};base64,${resp.audioBase64}`;
          audioCacheRef.current.set(cacheKey, dataUrl);
        } catch {
          if (controller.signal.aborted) return;
          setIsLoadingAudio(false);
          speakWithLocalVoice(spokenScript, targetIdx, autoAdvance);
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
    [activeProvider, deck.language, deck.slides, onChangeIndex, selectedVoice, speakWithLocalVoice, stopSpeech, total]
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

  const wakeDock = useCallback(() => {
    setDockAwake(true);
    if (dockIdleTimerRef.current) window.clearTimeout(dockIdleTimerRef.current);
    dockIdleTimerRef.current = window.setTimeout(() => setDockAwake(false), 2800);
  }, []);

  useEffect(() => {
    wakeDock();
    return () => {
      if (dockIdleTimerRef.current) window.clearTimeout(dockIdleTimerRef.current);
    };
  }, [wakeDock, safeIdx]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      wakeDock();
      if (e.key === 'Escape') {
        e.preventDefault();
        if (blackout) {
          setBlackout(false);
          return;
        }
        if (showOverview) {
          setShowOverview(false);
          return;
        }
        stopSpeech(true);
        onClose();
      } else if (e.key.toLowerCase() === 'g') {
        e.preventDefault();
        setBlackout(false);
        setShowOverview((v) => !v);
      } else if (e.key.toLowerCase() === 'b') {
        e.preventDefault();
        setBlackout((v) => !v);
      } else if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'PageDown') {
        if (blackout) {
          e.preventDefault();
          setBlackout(false);
          return;
        }
        if (showOverview) return;
        e.preventDefault();
        stopSpeech(true);
        onChangeIndex(Math.min(total - 1, safeIdx + 1));
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        if (showOverview) return;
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
  }, [blackout, onChangeIndex, onClose, safeIdx, showOverview, stopSpeech, total, wakeDock]);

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
      onMouseMove={wakeDock}
      className="fixed inset-0 z-[140] bg-[#06080D] flex flex-col items-center justify-center px-5 pt-4 pb-3 gap-3 select-none overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Presentation mode"
    >
      {/* Subtle ambient stage glow harmonized with the active slide template */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 opacity-35 transition-all duration-700"
        style={{
          background: `radial-gradient(ellipse 68% 58% at 50% 48%, ${activeTemplate.accent}24 0%, transparent 72%)`,
        }}
      />

      {/* Template-accented top progress hairline */}
      <div className="fixed top-0 left-0 right-0 h-[2.5px] bg-white/10 z-50">
        <div
          className="h-full transition-all duration-500 ease-out"
          style={{
            width: `${((safeIdx + 1) / Math.max(1, total)) * 100}%`,
            backgroundColor: activeTemplate.accent,
          }}
        />
      </div>

      {/* Blackout Pause Overlay (press B or click to resume) */}
      {blackout && (
        <button
          type="button"
          onClick={() => setBlackout(false)}
          className="fixed inset-0 z-[155] bg-black flex items-end justify-center pb-8 cursor-pointer"
          aria-label="Resume presentation"
        >
          <span className="text-[11px] font-medium tracking-wide text-white/30">
            Press B, Space, or click to resume
          </span>
        </button>
      )}

      {/* Slide Overview Grid Overlay (G key) */}
      {showOverview && (
        <div
          className="fixed inset-0 z-[150] bg-[#06080D]/92 backdrop-blur-xl flex flex-col p-6 overflow-hidden"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowOverview(false);
          }}
        >
          <div className="flex items-center justify-between max-w-6xl w-full mx-auto mb-5">
            <div>
              <h2 className="text-[16px] font-semibold text-white tracking-tight">{deck.title}</h2>
              <p className="text-[12px] text-white/50">{total} slides · Click any slide to jump</p>
            </div>
            <button
              type="button"
              onClick={() => setShowOverview(false)}
              className="h-8 px-3 rounded-full bg-white/10 hover:bg-white/20 text-white text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Close</span>
            </button>
          </div>
          <div className="flex-1 overflow-y-auto island-scroll max-w-6xl w-full mx-auto">
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 pb-6">
              {deck.slides.map((item, idx) => {
                const isCurrent = idx === safeIdx;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      stopSpeech(true);
                      onChangeIndex(idx);
                      setShowOverview(false);
                    }}
                    className={`group text-left rounded-[12px] p-1.5 transition-all cursor-pointer ${
                      isCurrent
                        ? 'bg-white/12 ring-2 ring-sky-400 shadow-lg'
                        : 'bg-white/[0.04] hover:bg-white/[0.09]'
                    }`}
                  >
                    <div className="relative rounded-[8px] overflow-hidden border border-white/10 pointer-events-none">
                      <SlideCanvas
                        slide={item}
                        deckTitle={deck.title}
                        deckAuthor={deck.author}
                        deckUpdatedAt={deck.updatedAt}
                        templateId={deck.templateId}
                        brand={deck.brand}
                        master={deck.master}
                        direction={deck.direction}
                        slideIndex={idx}
                        totalSlides={total}
                      />
                    </div>
                    <div className="mt-1.5 px-1 flex items-center gap-1.5">
                      <span className="text-[10.5px] font-mono tabular-nums text-white/45">{idx + 1}</span>
                      <span className="text-[11.5px] font-medium text-white/85 truncate">{item.title}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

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
                  <span>{isLoadingAudio ? 'Loading…' : isSpeaking ? 'Stop' : 'Narrate'}</span>
                </button>
              </div>
              <div className="flex-1 overflow-y-auto rounded-[8px] bg-black/30 border border-white/8 p-3 text-[13px] leading-relaxed text-white/85">
                {slide.notes?.trim() ? (
                  slide.notes
                ) : (
                  <span className="text-white/40">
                    No speaker notes on this slide yet. Narrate will read the slide points automatically.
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

      {/* Compact Glassmorphic Presenter Dock — sits cleanly UNDER the slide, never overlapping */}
      <div
        onMouseEnter={() => {
          if (dockIdleTimerRef.current) window.clearTimeout(dockIdleTimerRef.current);
          setDockAwake(true);
        }}
        onMouseLeave={wakeDock}
        className={`relative shrink-0 z-30 px-1.5 py-1 rounded-full bg-[#10141E]/85 backdrop-blur-xl border border-white/10 shadow-[0_8px_28px_rgba(0,0,0,0.45)] flex items-center justify-center gap-0.5 text-white/90 transition-opacity duration-300 ${
          dockAwake || showHud || drawEnabled || laserEnabled || narratedAutoPlay
            ? 'opacity-100'
            : 'opacity-40 hover:opacity-100'
        }`}
      >
        <button
          type="button"
          disabled={safeIdx <= 0}
          onClick={() => {
            stopSpeech(true);
            onChangeIndex(Math.max(0, safeIdx - 1));
          }}
          title="Previous slide (←)"
          aria-label="Previous slide"
          className="h-7 w-7 rounded-full hover:bg-white/12 disabled:opacity-30 inline-flex items-center justify-center transition-colors cursor-pointer"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
        </button>

        <span className="px-1.5 text-[11px] font-mono tabular-nums text-white/70">
          {safeIdx + 1}/{total}
        </span>

        <button
          type="button"
          disabled={safeIdx >= total - 1}
          onClick={() => {
            stopSpeech(true);
            onChangeIndex(Math.min(total - 1, safeIdx + 1));
          }}
          title="Next slide (→)"
          aria-label="Next slide"
          className="h-7 w-7 rounded-full hover:bg-white/12 disabled:opacity-30 inline-flex items-center justify-center transition-colors cursor-pointer"
        >
          <ChevronRight className="w-3.5 h-3.5" />
        </button>

        <span aria-hidden="true" className="w-px h-3.5 bg-white/12 mx-1" />

        {/* Narrate slide deck (uses active/default provider silently) */}
        <button
          type="button"
          onClick={() => {
            if (narratedAutoPlay || isSpeaking || isLoadingAudio) {
              stopSpeech(true);
            } else {
              setNarratedAutoPlay(true);
            }
          }}
          title="Read slides aloud and advance automatically"
          className={`h-7 px-2 rounded-full text-[11px] font-medium inline-flex items-center gap-1 transition-colors cursor-pointer ${
            narratedAutoPlay ? 'bg-emerald-600 text-white' : 'hover:bg-white/12 text-white/85'
          }`}
        >
          {isLoadingAudio ? (
            <Loader2 className="w-3 h-3 animate-spin" />
          ) : narratedAutoPlay ? (
            <VolumeX className="w-3 h-3" />
          ) : (
            <Volume2 className="w-3 h-3" />
          )}
          <span>{isLoadingAudio ? '…' : narratedAutoPlay ? 'Stop' : 'Narrate'}</span>
        </button>

        {/* Live Annotation Pen toggle */}
        <button
          type="button"
          onClick={() => {
            setLaserEnabled(false);
            setDrawEnabled((v) => !v);
          }}
          title="Draw Pen (D)"
          aria-label="Draw Pen"
          className={`h-7 w-7 rounded-full inline-flex items-center justify-center transition-colors cursor-pointer ${
            drawEnabled ? 'bg-[#2563EB] text-white' : 'hover:bg-white/12 text-white/80'
          }`}
        >
          <PenLine className="w-3 h-3" />
        </button>

        {/* Color swatches + Clear (visible only when Draw Pen is active) */}
        {drawEnabled && (
          <div className="inline-flex items-center gap-1 px-1.5 h-7 rounded-full bg-white/10">
            {PEN_COLORS.map((c) => (
              <button
                key={c.hex}
                type="button"
                title={c.label}
                onClick={() => setPenColor(c.hex)}
                className={`w-3 h-3 rounded-full cursor-pointer transition-transform ${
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
                className="ml-0.5 w-5 h-5 rounded-full hover:bg-white/15 flex items-center justify-center text-white/80 cursor-pointer"
              >
                <Eraser className="w-3 h-3" />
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
          title="Laser Pointer (L)"
          aria-label="Laser Pointer"
          className={`h-7 w-7 rounded-full inline-flex items-center justify-center transition-colors cursor-pointer ${
            laserEnabled ? 'bg-rose-600 text-white' : 'hover:bg-white/12 text-white/80'
          }`}
        >
          <Crosshair className="w-3 h-3" />
        </button>

        {/* Slide Overview Grid toggle */}
        <button
          type="button"
          onClick={() => setShowOverview((v) => !v)}
          title="Slide Overview (G)"
          aria-label="Slide Overview"
          className={`h-7 w-7 rounded-full inline-flex items-center justify-center transition-colors cursor-pointer ${
            showOverview ? 'bg-[#2563EB] text-white' : 'hover:bg-white/12 text-white/80'
          }`}
        >
          <LayoutGrid className="w-3 h-3" />
        </button>

        {/* Presenter Notes toggle */}
        <button
          type="button"
          onClick={() => setShowHud((v) => !v)}
          title="Speaker Notes & Timer (P)"
          aria-label="Speaker Notes"
          className={`h-7 w-7 rounded-full inline-flex items-center justify-center transition-colors cursor-pointer ${
            showHud ? 'bg-[#2563EB] text-white' : 'hover:bg-white/12 text-white/80'
          }`}
        >
          <StickyNote className="w-3 h-3" />
        </button>

        {/* Export Narrated HD Video (.webm) */}
        <button
          type="button"
          disabled={isExportingVideo}
          onClick={() => void handleExportVideo()}
          title="Download narrated video"
          aria-label="Download video"
          className="h-7 px-2 rounded-full hover:bg-white/12 disabled:opacity-60 inline-flex items-center gap-1 text-[11px] font-medium text-white/85 transition-colors cursor-pointer"
        >
          {isExportingVideo ? (
            <Loader2 className="w-3 h-3 animate-spin text-sky-400" />
          ) : (
            <Video className="w-3 h-3 text-sky-400" />
          )}
          {videoExportStatus ? <span>{videoExportStatus}</span> : null}
        </button>

        <span aria-hidden="true" className="w-px h-3.5 bg-white/12 mx-0.5" />

        <button
          type="button"
          onClick={() => {
            stopSpeech(true);
            onClose();
          }}
          title="Exit (Esc)"
          aria-label="Exit presentation mode"
          className="h-7 w-7 rounded-full hover:bg-white/15 inline-flex items-center justify-center text-white/80 hover:text-white transition-colors cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
