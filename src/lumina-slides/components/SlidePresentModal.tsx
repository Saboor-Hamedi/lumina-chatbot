import { useCallback, useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react';
import { Timer, X } from 'lucide-react';
import { apiJson } from '../../lib/apiClient';
import type { AIProviderId } from '../../types/lumina';
import { resolveSlideTemplate } from '../data/slideTemplates';
import type { SlideDeckDocument, SlideTransitionId } from '../slideTypes';
import { exportSlideDeckToVideo } from '../utils/slideVideoExporter';
import { SlideCanvas } from './SlideCanvas';
import { SlidePresentDock } from './present/SlidePresentDock';
import { SlidePresentHud } from './present/SlidePresentHud';
import { SlidePresentOverview } from './present/SlidePresentOverview';

interface SlidePresentModalProps {
  /** Active presentation deck to show on stage. */
  deck: SlideDeckDocument;
  /** Zero-based index of the active slide. */
  activeIndex: number;
  /** Active AI provider used silently for narration scripting & neural voice routing. */
  activeProvider?: AIProviderId;
  /** Updates the active slide index in the parent workspace. */
  onChangeIndex: (index: number) => void;
  /** Optional callback for transition changes (kept for prop compatibility). */
  onChangeTransition?: (transition: SlideTransitionId) => void;
  /** Exits Presentation Mode. */
  onClose: () => void;
}

interface InkStroke {
  color: string;
  width: number;
  points: Array<{ x: number; y: number }>;
}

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
 * Full-screen Keynote-grade Presentation Mode shell.
 * Coordinates slide stage transitions, ink annotations, laser pointer,
 * blackout mode (`B`), overview grid (`G`), presenter HUD (`P`), and
 * studio neural audio narration (zero local robotic browser speechSynthesis).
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

  // Pause any background editor <video> elements the moment Present Mode opens so audio never plays behind a dark slide
  useEffect(() => {
    window.dispatchEvent(new CustomEvent('lumina-pause-editor-videos'));
  }, []);
  const activeTemplate = resolveSlideTemplate(slide?.templateId ?? deck.templateId, deck.brand, deck.master);

  // UI overlay states
  const [showHud, setShowHud] = useState(false);
  const [showOverview, setShowOverview] = useState(false);
  const [blackout, setBlackout] = useState(false);
  const [dockAwake, setDockAwake] = useState(true);
  const dockIdleTimerRef = useRef<number | null>(null);

  // Laser pointer & annotation ink state
  const [laserEnabled, setLaserEnabled] = useState(false);
  const [laserPos, setLaserPos] = useState({ x: 0, y: 0, visible: false });
  const [drawEnabled, setDrawEnabled] = useState(false);
  const [penColor, setPenColor] = useState('#F43F5E');
  const [strokesBySlide, setStrokesBySlide] = useState<Record<string, InkStroke[]>>({});
  const activeStrokeRef = useRef<InkStroke | null>(null);
  const inkCanvasRef = useRef<HTMLCanvasElement>(null);

  // Presenter timers
  const [elapsedSec, setElapsedSec] = useState(0);
  const [countdownSec, setCountdownSec] = useState(0);
  const [countdownRunning, setCountdownRunning] = useState(false);

  // Studio neural audio narration (defaults silently to DeepSeek + neural cloud voice)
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

  const currentSlideKey = slide?.id ?? `idx-${safeIdx}`;
  const currentStrokes = strokesBySlide[currentSlideKey] ?? [];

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

  const handleExportVideo = async () => {
    if (isExportingVideo) return;
    stopSpeech(true);
    setVoiceError(null);
    setIsExportingVideo(true);
    setVideoExportStatus('Preparing…');
    try {
      const result = await exportSlideDeckToVideo(deck, {
        narrate: true,
        voiceProvider: (activeProvider as 'gemini' | 'openai' | 'deepseek' | 'anthropic') || 'auto',
        voiceName: selectedVoice,
        onProgress: (label) => setVideoExportStatus(label),
      });
      if (!result.canceled && !result.hasAudio) {
        setVoiceError('Video saved, but voice narration was unavailable for this export.');
      }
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

  useEffect(() => {
    const id = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, []);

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
            throw new Error('Natural voice audio was unavailable. Please check your connection and try again.');
          }
          dataUrl = `data:${resp.mimeType || 'audio/mpeg'};base64,${resp.audioBase64}`;
          audioCacheRef.current.set(cacheKey, dataUrl);
        } catch (err) {
          if (controller.signal.aborted) return;
          setVoiceError(err instanceof Error ? err.message : 'Unable to start narration right now.');
          setIsLoadingAudio(false);
          setIsSpeaking(false);
          if (autoAdvance) {
            narratedRef.current = false;
            setNarratedAutoPlay(false);
          }
          return;
        } finally {
          if (ttsAbortRef.current === controller) ttsAbortRef.current = null;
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
          setVoiceError('Could not play narration audio.');
        };
        await audio.play();
      } catch (err) {
        setIsSpeaking(false);
        setVoiceError(err instanceof Error ? err.message : 'Audio playback was blocked.');
      }
    },
    [activeProvider, deck.language, deck.slides, onChangeIndex, selectedVoice, stopSpeech, total]
  );

  useEffect(() => {
    if (!narratedAutoPlay) return;
    const t = window.setTimeout(() => {
      void speakSlideAt(safeIdx, true);
    }, 240);
    return () => window.clearTimeout(t);
  }, [safeIdx, narratedAutoPlay, speakSlideAt]);

  useEffect(() => () => stopSpeech(true), [stopSpeech]);

  // Redraw ink strokes overlay whenever slide or viewport changes
  const redrawInkCanvas = useCallback(
    (activeStroke?: InkStroke | null) => {
      const canvas = inkCanvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, rect.width, rect.height);
      const all = activeStroke ? [...currentStrokes, activeStroke] : currentStrokes;
      for (const stroke of all) {
        if (stroke.points.length < 2) continue;
        ctx.beginPath();
        ctx.strokeStyle = stroke.color;
        ctx.lineWidth = stroke.width;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.moveTo(stroke.points[0].x * rect.width, stroke.points[0].y * rect.height);
        for (let i = 1; i < stroke.points.length; i += 1) {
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
  }, [redrawInkCanvas]);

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
        if (blackout) return setBlackout(false);
        if (showOverview) return setShowOverview(false);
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
          return setBlackout(false);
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
            ? 'opacity-0 scale-[0.95]'
            : transition === '3d-flip'
              ? 'opacity-0 scale-[0.94] [transform:perspective(1200px)_rotateY(-14deg)]'
              : 'opacity-0'
        : 'opacity-100 translate-x-0 scale-100 [transform:perspective(1200px)_rotateY(0deg)] transition-all duration-350 ease-out';

  return (
    <div
      onMouseMove={wakeDock}
      className="fixed inset-0 z-[140] bg-[#06080D] flex flex-col items-center justify-center px-5 pt-4 pb-3 gap-3 select-none overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Presentation mode"
    >
      {/* Subtle ambient glow harmonized with active deck template */}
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

      {/* Blackout Pause Overlay (B key) */}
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
        <SlidePresentOverview
          deck={deck}
          activeIndex={safeIdx}
          onJumpToSlide={(idx) => {
            stopSpeech(true);
            onChangeIndex(idx);
            setShowOverview(false);
          }}
          onClose={() => setShowOverview(false)}
        />
      )}

      {/* Compact narration error banner */}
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

      {/* Main Slide Stage + Optional Presenter HUD */}
      <div className="w-full max-w-[1360px] flex-1 min-h-0 flex items-center justify-center gap-5">
        <div
          ref={stageRef}
          onMouseMove={handleStageMouseMove}
          onMouseLeave={() => setLaserPos((p) => ({ ...p, visible: false }))}
          className={`relative w-full ${
            showHud ? 'max-w-[980px]' : 'max-w-[1220px]'
          } ${
            deck.master?.cornerRadius === 'lg'
              ? 'rounded-[16px]'
              : deck.master?.cornerRadius === 'md'
                ? 'rounded-[10px]'
                : deck.master?.cornerRadius === 'sm'
                  ? 'rounded-[4px]'
                  : 'rounded-none'
          } overflow-hidden shadow-[0_24px_80px_rgba(0,0,0,0.65)] ring-1 ring-white/10 ${
            laserEnabled ? 'cursor-none' : ''
          }`}
        >
          <div className={transitionClass}>
            <SlideCanvas
              slide={slide}
              deckTitle={deck.title}
              deckAuthor={deck.author}
              deckUpdatedAt={deck.updatedAt}
              templateId={slide.templateId ?? deck.templateId}
              brand={deck.brand}
              master={deck.master}
              direction={deck.direction}
              presentMode
              slideIndex={safeIdx}
              totalSlides={total}
            />
          </div>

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

          {laserEnabled && laserPos.visible && (
            <div
              className="pointer-events-none absolute z-30 -translate-x-1/2 -translate-y-1/2"
              style={{ left: laserPos.x, top: laserPos.y }}
            >
              <div className="w-3.5 h-3.5 rounded-full bg-rose-500 shadow-[0_0_16px_6px_rgba(244,63,94,0.85)] ring-2 ring-white/80" />
            </div>
          )}
        </div>

        {showHud && (
          <SlidePresentHud
            deck={deck}
            slide={slide}
            nextSlide={nextSlide}
            safeIdx={safeIdx}
            total={total}
            elapsedSec={elapsedSec}
            onResetElapsed={() => setElapsedSec(0)}
            countdownSec={countdownSec}
            countdownRunning={countdownRunning}
            onStartCountdown={(sec) => {
              setCountdownSec(sec);
              setCountdownRunning(true);
            }}
            onToggleCountdown={() => setCountdownRunning((r) => !r)}
            isLoadingAudio={isLoadingAudio}
            isSpeaking={isSpeaking}
            onToggleSpeak={() => (isSpeaking ? stopSpeech(true) : void speakSlideAt(safeIdx, false))}
          />
        )}
      </div>

      {/* Compact single-row presenter dock sitting cleanly under the slide */}
      <SlidePresentDock
        safeIdx={safeIdx}
        total={total}
        dockAwake={dockAwake}
        onMouseEnter={() => {
          if (dockIdleTimerRef.current) window.clearTimeout(dockIdleTimerRef.current);
          setDockAwake(true);
        }}
        onMouseLeave={wakeDock}
        onPrev={() => {
          stopSpeech(true);
          onChangeIndex(Math.max(0, safeIdx - 1));
        }}
        onNext={() => {
          stopSpeech(true);
          onChangeIndex(Math.min(total - 1, safeIdx + 1));
        }}
        narratedAutoPlay={narratedAutoPlay}
        isLoadingAudio={isLoadingAudio}
        onToggleNarrate={() => {
          if (narratedAutoPlay || isSpeaking || isLoadingAudio) {
            stopSpeech(true);
          } else {
            setNarratedAutoPlay(true);
          }
        }}
        drawEnabled={drawEnabled}
        penColor={penColor}
        strokeCount={currentStrokes.length}
        onToggleDraw={() => {
          setLaserEnabled(false);
          setDrawEnabled((v) => !v);
        }}
        onSelectPenColor={setPenColor}
        onClearStrokes={() =>
          setStrokesBySlide((prev) => ({ ...prev, [currentSlideKey]: [] }))
        }
        laserEnabled={laserEnabled}
        onToggleLaser={() => {
          setDrawEnabled(false);
          setLaserEnabled((v) => !v);
        }}
        showOverview={showOverview}
        onToggleOverview={() => setShowOverview((v) => !v)}
        showHud={showHud}
        onToggleHud={() => setShowHud((v) => !v)}
        isExportingVideo={isExportingVideo}
        videoExportStatus={videoExportStatus}
        onExportVideo={() => void handleExportVideo()}
        onExit={() => {
          stopSpeech(true);
          onClose();
        }}
      />
    </div>
  );
}
