import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Camera,
  Download,
  Loader2,
  Maximize2,
  Pause,
  Play,
  RefreshCw,
  Repeat,
  Sparkles,
  X,
} from 'lucide-react';
import { API_BASE } from '../lib/apiClient';
import { encodeRgbaFramesToGif } from '../lib/gifEncoder';
import type { GeneratedMediaItem } from '../types/lumina';

interface StoryboardVideoPlayerProps {
  item: GeneratedMediaItem;
  compact?: boolean;
  regenerating?: boolean;
  onRegenerate?: () => void;
}

function resolveMediaUrl(url: string): string {
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('data:')) return url;
  return `${API_BASE}${url}`;
}

function formatTimecode(sec: number): string {
  const s = Math.max(0, sec);
  const mins = Math.floor(s / 60);
  const rem = s - mins * 60;
  return `${String(mins).padStart(2, '0')}:${rem < 10 ? '0' : ''}${rem.toFixed(1)}`;
}

function triggerDownload(blobOrUrl: Blob | string, filename: string) {
  const url = typeof blobOrUrl === 'string' ? blobOrUrl : URL.createObjectURL(blobOrUrl);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  if (typeof blobOrUrl !== 'string') {
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
}

function slugify(title: string, ext: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return `${base || 'lumina-video'}.${ext}`;
}

/**
 * Renders 2..4 real AI-generated photorealistic keyframes as a borderless 60fps
 * Ken Burns multi-shot cinema video with smooth cross-dissolves, subtle floating
 * atmospheric motes, interactive timeline, and real WebM / GIF / PNG export.
 */
function drawStoryboardFrame(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  images: HTMLImageElement[],
  t: number
) {
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#050811';
  ctx.fillRect(0, 0, w, h);

  if (images.length === 0) {
    ctx.restore();
    return;
  }

  const n = images.length;
  const clamped = ((t % 1) + 1) % 1;
  const scaled = clamped * n;
  const idx = Math.min(n - 1, Math.floor(scaled));
  const localT = scaled - idx;
  const nextIdx = (idx + 1) % n;

  // Distinct cinematic camera choreography per shot
  const drawShot = (img: HTMLImageElement, shotIdx: number, lt: number, alpha: number) => {
    if (!img.complete || img.naturalWidth === 0 || alpha <= 0.002) return;
    const ease = lt < 0.5 ? 2 * lt * lt : 1 - Math.pow(-2 * lt + 2, 2) / 2;
    const mode = shotIdx % 4;
    let zoom = 1.06 + 0.1 * ease;
    let panX = 0;
    let panY = 0;
    if (mode === 0) {
      zoom = 1.04 + 0.11 * ease;
      panX = (ease - 0.5) * -w * 0.04;
      panY = (ease - 0.5) * -h * 0.02;
    } else if (mode === 1) {
      zoom = 1.13 - 0.09 * ease;
      panX = (ease - 0.5) * w * 0.055;
      panY = (0.5 - ease) * h * 0.02;
    } else if (mode === 2) {
      zoom = 1.05 + 0.1 * ease;
      panX = (0.5 - ease) * w * 0.045;
      panY = (ease - 0.5) * -h * 0.025;
    } else {
      zoom = 1.12 - 0.08 * ease;
      panX = (ease - 0.5) * -w * 0.04;
      panY = (ease - 0.5) * h * 0.02;
    }

    const imgRatio = img.naturalWidth / img.naturalHeight;
    const canvasRatio = w / h;
    let drawW = w;
    let drawH = h;
    if (imgRatio > canvasRatio) {
      drawH = h;
      drawW = h * imgRatio;
    } else {
      drawW = w;
      drawH = w / imgRatio;
    }

    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.translate(w * 0.5 + panX, h * 0.5 + panY);
    ctx.scale(zoom, zoom);
    ctx.drawImage(img, -drawW * 0.5, -drawH * 0.5, drawW, drawH);
    ctx.restore();
  };

  // Smooth cross-dissolve during final 22% of each shot
  const fadeStart = 0.78;
  if (n > 1 && localT > fadeStart) {
    const fadeProgress = (localT - fadeStart) / (1 - fadeStart);
    const smoothFade = fadeProgress * fadeProgress * (3 - 2 * fadeProgress);
    drawShot(images[idx], idx, localT, 1);
    drawShot(images[nextIdx], nextIdx, fadeProgress * 0.18, smoothFade);
  } else {
    drawShot(images[idx], idx, localT, 1);
  }

  // Subtle floating cinematic light motes for living depth
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const TAU = Math.PI * 2;
  for (let i = 0; i < 18; i++) {
    const h1 = Math.sin(i * 127.1 + 311.7) * 43758.5453;
    const f1 = h1 - Math.floor(h1);
    const h2 = Math.sin(i * 269.5 + 183.3) * 43758.5453;
    const f2 = h2 - Math.floor(h2);
    const px = ((f1 * w + clamped * 45 * (0.6 + f2)) % w + w) % w;
    const py = ((f2 * h - clamped * 28 * (0.5 + f1)) % h + h) % h;
    const a = 0.08 + 0.14 * (0.5 + 0.5 * Math.sin(clamped * TAU * 2 + i * 1.9));
    ctx.fillStyle = `rgba(255, 248, 224, ${a.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(px, py, 1.4 + f1 * 1.8, 0, TAU);
    ctx.fill();
  }
  ctx.restore();

  // Gentle cinema vignette
  const vg = ctx.createRadialGradient(
    w * 0.5,
    h * 0.5,
    Math.min(w, h) * 0.36,
    w * 0.5,
    h * 0.5,
    Math.max(w, h) * 0.76
  );
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(2,5,14,0.38)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

export function StoryboardVideoPlayer({
  item,
  compact = false,
  regenerating = false,
  onRegenerate,
}: StoryboardVideoPlayerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fullCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const imagesRef = useRef<HTMLImageElement[]>([]);
  const progressRef = useRef(0);
  const playingRef = useRef(true);
  const loopRef = useRef(true);
  const speedRef = useRef<0.5 | 1 | 1.5>(1);

  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(true);
  const [loop, setLoop] = useState(true);
  const [speed, setSpeed] = useState<0.5 | 1 | 1.5>(1);
  const [progress, setProgress] = useState(0);
  const [recordingWebm, setRecordingWebm] = useState(false);
  const [encodingGif, setEncodingGif] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  const durationSec = item.durationSec ?? 8;
  const width = item.width || 960;
  const height = item.height || 540;
  const urls = useMemo(
    () => (item.storyboardUrls ?? []).map(resolveMediaUrl),
    [item.storyboardUrls]
  );
  const aspectStyle = useMemo(() => ({ aspectRatio: `${width} / ${height}` }), [width, height]);

  useEffect(() => {
    playingRef.current = playing;
  }, [playing]);
  useEffect(() => {
    loopRef.current = loop;
  }, [loop]);
  useEffect(() => {
    speedRef.current = speed;
  }, [speed]);

  useEffect(() => {
    let cancelled = false;
    setReady(false);
    imagesRef.current = [];
    progressRef.current = 0;
    setProgress(0);

    const loadAll = async () => {
      const loaded: HTMLImageElement[] = [];
      for (const u of urls) {
        const img = await new Promise<HTMLImageElement | null>((resolve) => {
          const el = new Image();
          el.crossOrigin = 'anonymous';
          el.onload = () => resolve(el);
          el.onerror = () => resolve(null);
          el.src = u;
        });
        if (img) loaded.push(img);
      }
      if (!cancelled && loaded.length > 0) {
        imagesRef.current = loaded;
        setReady(true);
      }
    };
    void loadAll();
    return () => {
      cancelled = true;
    };
  }, [urls]);

  useEffect(() => {
    if (!ready) return;
    let rafId = 0;
    let lastTs = 0;
    let lastUiReport = 0;

    const tick = (ts: number) => {
      if (!lastTs) lastTs = ts;
      const dt = Math.min(0.1, (ts - lastTs) / 1000);
      lastTs = ts;

      if (playingRef.current) {
        let next = progressRef.current + (dt * speedRef.current) / Math.max(1, durationSec);
        if (next >= 1) {
          if (loopRef.current) {
            next = next % 1;
          } else {
            next = 0.9999;
            playingRef.current = false;
            setPlaying(false);
          }
        }
        progressRef.current = next;
        if (ts - lastUiReport > 70) {
          lastUiReport = ts;
          setProgress(next);
        }
      }

      const mainCanvas = canvasRef.current;
      if (mainCanvas) {
        const ctx = mainCanvas.getContext('2d');
        if (ctx) drawStoryboardFrame(ctx, width, height, imagesRef.current, progressRef.current);
      }

      const fsCanvas = fullCanvasRef.current;
      if (fsCanvas) {
        const fctx = fsCanvas.getContext('2d');
        if (fctx) drawStoryboardFrame(fctx, width, height, imagesRef.current, progressRef.current);
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [ready, durationSec, width, height]);

  const handleTogglePlay = useCallback(() => {
    setPlaying((prev) => {
      if (!prev && progressRef.current >= 0.995) {
        progressRef.current = 0;
        setProgress(0);
      }
      playingRef.current = !prev;
      return !prev;
    });
  }, []);

  const handleExportPng = () => {
    const c = canvasRef.current;
    if (!c) return;
    triggerDownload(c.toDataURL('image/png'), slugify(item.title, 'png'));
  };

  const handleExportGif = async () => {
    if (encodingGif || imagesRef.current.length === 0) return;
    setEncodingGif(true);
    try {
      const gw = Math.min(460, width);
      const gh = Math.max(64, Math.round((gw * height) / width / 2) * 2);
      const off = document.createElement('canvas');
      off.width = gw;
      off.height = gh;
      const octx = off.getContext('2d', { willReadFrequently: true });
      if (!octx) return;
      const frameCount = 36;
      const frames: Uint8ClampedArray[] = [];
      for (let i = 0; i < frameCount; i++) {
        drawStoryboardFrame(octx, gw, gh, imagesRef.current, i / frameCount);
        frames.push(new Uint8ClampedArray(octx.getImageData(0, 0, gw, gh).data));
      }
      const blob = encodeRgbaFramesToGif({
        width: gw,
        height: gh,
        frames,
        delayCs: Math.max(4, Math.round((durationSec * 100) / frameCount)),
        loopCount: 0,
      });
      triggerDownload(blob, slugify(item.title, 'gif'));
    } finally {
      setEncodingGif(false);
    }
  };

  const handleExportWebm = () => {
    const c = canvasRef.current;
    if (!c || recordingWebm || typeof c.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
      return;
    }
    setRecordingWebm(true);
    const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
      ? 'video/webm;codecs=vp9'
      : 'video/webm';
    const stream = c.captureStream(30);
    const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 5_000_000 });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) chunks.push(ev.data);
    };
    const wasPlaying = playingRef.current;
    playingRef.current = false;
    recorder.onstop = () => {
      playingRef.current = wasPlaying;
      setRecordingWebm(false);
      triggerDownload(new Blob(chunks, { type: mime }), slugify(item.title, 'webm'));
    };
    recorder.start(100);
    const ctx = c.getContext('2d');
    const recMs = Math.min(9000, Math.max(4000, durationSec * 1000));
    const start = performance.now();
    const step = (now: number) => {
      const elapsed = now - start;
      if (ctx) drawStoryboardFrame(ctx, width, height, imagesRef.current, Math.min(0.9999, elapsed / recMs));
      if (elapsed < recMs) requestAnimationFrame(step);
      else recorder.stop();
    };
    requestAnimationFrame(step);
  };

  const showControlsAlways = !playing;

  return (
    <>
      <div
        className={`group/media relative mx-auto w-full rounded-[16px] overflow-hidden bg-[#050811] shadow-[0_14px_38px_-14px_rgba(0,0,0,0.45)] select-none ${
          compact ? '' : 'max-w-[660px]'
        }`}
        style={{ ...aspectStyle, maxHeight: compact ? '340px' : '440px' }}
      >
        <canvas
          ref={canvasRef}
          width={width}
          height={height}
          className="w-full h-full object-cover block"
        />

        {ready && (
          <button
            type="button"
            onClick={handleTogglePlay}
            aria-label={playing ? 'Pause video' : 'Play video'}
            className="absolute inset-0 cursor-pointer bg-transparent focus:outline-none"
          />
        )}

        {ready && !playing && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="w-12 h-12 rounded-full bg-black/50 backdrop-blur-md text-white flex items-center justify-center shadow-lg">
              <Play className="w-5 h-5 ml-0.5 fill-current" />
            </div>
          </div>
        )}

        {!ready && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#050811]/75 text-white/80">
            <Loader2 className="w-4 h-4 animate-spin text-[#60A5FA]" />
          </div>
        )}

        {ready && (
          <div
            onClick={(e) => e.stopPropagation()}
            className={`absolute inset-x-0 bottom-0 pt-10 pb-2.5 px-3 bg-gradient-to-t from-black/80 via-black/40 to-transparent transition-opacity duration-200 ${
              showControlsAlways
                ? 'opacity-100'
                : 'opacity-0 group-hover/media:opacity-100 focus-within:opacity-100'
            }`}
          >
            <div className="flex items-center gap-2 text-white">
              <button
                type="button"
                onClick={handleTogglePlay}
                aria-label={playing ? 'Pause' : 'Play'}
                className="w-7 h-7 rounded-full bg-white/15 hover:bg-white/25 backdrop-blur-md flex items-center justify-center transition-colors cursor-pointer shrink-0"
              >
                {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
              </button>

              <input
                type="range"
                min={0}
                max={1000}
                value={Math.round(progress * 1000)}
                onChange={(e) => {
                  const nextT = Number(e.target.value) / 1000;
                  progressRef.current = nextT;
                  setProgress(nextT);
                }}
                aria-label="Timeline"
                className="flex-1 h-1 accent-white cursor-pointer"
              />

              <span className="text-[10.5px] font-mono tabular-nums text-white/80 shrink-0 hidden sm:inline">
                {formatTimecode(progress * durationSec)} / {formatTimecode(durationSec)}
              </span>

              <button
                type="button"
                onClick={() => setSpeed((s) => (s === 1 ? 1.5 : s === 1.5 ? 0.5 : 1))}
                title="Playback speed"
                className="px-1.5 py-0.5 rounded-md bg-white/12 hover:bg-white/22 text-[10px] font-mono cursor-pointer transition-colors"
              >
                {speed}×
              </button>

              <button
                type="button"
                onClick={() => setLoop((l) => !l)}
                title={loop ? 'Loop ON' : 'Loop OFF'}
                className={`p-1.5 rounded-full transition-colors cursor-pointer ${
                  loop ? 'bg-[#2563EB]/85 text-white' : 'bg-white/12 text-white/70 hover:text-white'
                }`}
              >
                <Repeat className="w-3 h-3" />
              </button>

              <button
                type="button"
                disabled={recordingWebm}
                onClick={handleExportWebm}
                title="Download WebM video"
                className="px-2 py-1 rounded-full bg-white/15 hover:bg-white/25 backdrop-blur-md text-[10.5px] font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                {recordingWebm ? <Loader2 className="w-3 h-3 animate-spin" /> : <Download className="w-3 h-3" />}
                <span className="hidden sm:inline">{recordingWebm ? 'Saving…' : 'WebM'}</span>
              </button>

              <button
                type="button"
                disabled={encodingGif}
                onClick={() => void handleExportGif()}
                title="Export as GIF"
                className="p-1.5 rounded-full bg-white/15 hover:bg-white/25 backdrop-blur-md cursor-pointer disabled:opacity-50"
              >
                {encodingGif ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
              </button>

              <button
                type="button"
                onClick={handleExportPng}
                title="Save frame as PNG"
                className="p-1.5 rounded-full bg-white/15 hover:bg-white/25 backdrop-blur-md cursor-pointer"
              >
                <Camera className="w-3 h-3" />
              </button>

              {onRegenerate && (
                <button
                  type="button"
                  disabled={regenerating}
                  onClick={onRegenerate}
                  title="Generate variation"
                  className="p-1.5 rounded-full bg-white/15 hover:bg-white/25 backdrop-blur-md cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3 h-3 ${regenerating ? 'animate-spin' : ''}`} />
                </button>
              )}

              <button
                type="button"
                onClick={() => setLightboxOpen(true)}
                title="Fullscreen"
                className="p-1.5 rounded-full bg-white/15 hover:bg-white/25 backdrop-blur-md cursor-pointer"
              >
                <Maximize2 className="w-3 h-3" />
              </button>
            </div>
          </div>
        )}
      </div>

      {lightboxOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[9999] bg-black/88 backdrop-blur-md flex items-center justify-center p-6"
            onClick={() => setLightboxOpen(false)}
          >
            <div
              className="relative max-w-[92vw] max-h-[90vh] w-full flex items-center justify-center"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => setLightboxOpen(false)}
                aria-label="Close fullscreen"
                className="fixed top-5 right-5 w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
              <div
                className="w-full max-w-[1100px] rounded-[16px] overflow-hidden bg-[#050811] shadow-2xl"
                style={aspectStyle}
              >
                <canvas
                  ref={fullCanvasRef}
                  width={width}
                  height={height}
                  className="w-full h-full object-cover block"
                />
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
