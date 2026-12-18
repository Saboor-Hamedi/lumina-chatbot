import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Camera,
  Code2,
  Download,
  Film,
  Image as ImageIcon,
  Loader2,
  Maximize2,
  Pause,
  Play,
  RefreshCw,
  Repeat,
  Sparkles,
  X,
} from 'lucide-react';
import { encodeRgbaFramesToGif } from '../lib/gifEncoder';
import type { GeneratedMediaItem } from '../types/lumina';

interface MotionMediaRendererProps {
  item: GeneratedMediaItem;
  onRegenerate?: () => void;
  regenerating?: boolean;
}

function escapeInlineScript(script: string): string {
  return script
    .replace(/<\/(script)/gi, '<\\/$1')
    .replace(/<!--/g, '<\\!--');
}

/**
 * Strict CSP-hardened sandbox HTML document (runs inside <iframe sandbox="allow-scripts">
 * WITHOUT allow-same-origin and WITHOUT 'unsafe-eval', blocking network, cookies, DOM parent
 * access, dynamic eval, and Tauri IPC).
 */
function buildSandboxHtml(motionScript: string): string {
  const safeScript = escapeInlineScript(motionScript || '');
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline';" />
<style>
  html, body { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; background: #070B14; display: flex; align-items: center; justify-content: center; }
  canvas { width: 100%; height: 100%; object-fit: contain; display: block; }
</style>
</head>
<body>
<canvas id="stage"></canvas>
<script>
window.__luminaRender = null;
window.__luminaCompileError = null;
window.addEventListener('error', function(ev) {
  var msg = (ev && ev.message) ? String(ev.message) : 'Scene script error';
  window.__luminaCompileError = msg;
  parent.postMessage({ type: 'error', message: msg }, '*');
});
</script>
<script>
window.__luminaRender = function(ctx, w, h, t, frame, totalFrames) {
${safeScript}
};
</script>
<script>
(() => {
  const canvas = document.getElementById('stage');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  let renderFn = null;
  let W = 640, H = 360;
  let kind = 'gif';
  let durationSec = 4;
  let fps = 24;
  let playing = true;
  let loop = true;
  let speed = 1;
  let progress = 0;
  let lastTs = 0;
  let rafId = 0;
  let lastReportTs = 0;

  function drawAt(t) {
    if (!renderFn || !ctx) return;
    const clamped = ((t % 1) + 1) % 1;
    const totalFrames = Math.max(1, Math.round((durationSec || 1) * (fps || 24)));
    const frame = Math.min(totalFrames - 1, Math.floor(clamped * totalFrames));
    try {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      ctx.shadowBlur = 0;
      ctx.shadowColor = 'transparent';
      ctx.clearRect(0, 0, W, H);
      renderFn(ctx, W, H, clamped, frame, totalFrames);
      ctx.restore();
    } catch (err) {
      parent.postMessage({ type: 'error', message: String(err && err.message ? err.message : err) }, '*');
      playing = false;
    }
  }

  function tick(ts) {
    if (!lastTs) lastTs = ts;
    const dt = Math.min(0.1, (ts - lastTs) / 1000);
    lastTs = ts;
    if (playing && kind !== 'image') {
      progress += (dt * speed) / Math.max(0.5, durationSec);
      if (progress >= 1) {
        if (loop) {
          progress = progress % 1;
        } else {
          progress = 0.9999;
          playing = false;
          parent.postMessage({ type: 'time', t: 1, playing: false }, '*');
        }
      }
      drawAt(progress);
      if (ts - lastReportTs > 75) {
        lastReportTs = ts;
        parent.postMessage({ type: 'time', t: progress, playing }, '*');
      }
    }
    rafId = requestAnimationFrame(tick);
  }

  window.addEventListener('message', async (ev) => {
    const msg = ev.data;
    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'init') {
      W = Math.max(120, Math.min(1920, Number(msg.width) || 640));
      H = Math.max(120, Math.min(1920, Number(msg.height) || 360));
      kind = msg.kind || 'gif';
      durationSec = Number(msg.durationSec) || (kind === 'video' ? 6 : 4);
      fps = Number(msg.fps) || (kind === 'video' ? 30 : 16);
      canvas.width = W;
      canvas.height = H;
      playing = kind !== 'image' && msg.autoplay !== false;
      loop = true;
      speed = 1;
      progress = kind === 'image' ? 0.5 : 0;

      if (typeof window.__luminaRender !== 'function') {
        parent.postMessage({ type: 'error', message: window.__luminaCompileError || 'Scene script failed to compile.' }, '*');
        return;
      }

      try {
        renderFn = window.__luminaRender;
        drawAt(progress);
        parent.postMessage({ type: 'ready' }, '*');
        if (kind === 'image') {
          try {
            parent.postMessage({ type: 'png', dataUrl: canvas.toDataURL('image/png') }, '*');
          } catch {}
        }
        if (rafId) cancelAnimationFrame(rafId);
        lastTs = 0;
        rafId = requestAnimationFrame(tick);
      } catch (err) {
        parent.postMessage({ type: 'error', message: String(err && err.message ? err.message : err) }, '*');
      }
    } else if (msg.type === 'play') {
      if (progress >= 0.995) progress = 0;
      playing = true;
      lastTs = 0;
      parent.postMessage({ type: 'time', t: progress, playing: true }, '*');
    } else if (msg.type === 'pause') {
      playing = false;
      parent.postMessage({ type: 'time', t: progress, playing: false }, '*');
    } else if (msg.type === 'seek') {
      progress = Math.max(0, Math.min(0.9999, Number(msg.t) || 0));
      drawAt(progress);
      parent.postMessage({ type: 'time', t: progress, playing }, '*');
    } else if (msg.type === 'setSpeed') {
      speed = Math.max(0.25, Math.min(2, Number(msg.speed) || 1));
    } else if (msg.type === 'setLoop') {
      loop = Boolean(msg.loop);
    } else if (msg.type === 'capturePng') {
      drawAt(progress);
      parent.postMessage({ type: 'png', dataUrl: canvas.toDataURL('image/png'), download: Boolean(msg.download) }, '*');
    } else if (msg.type === 'captureGifFrames') {
      if (!renderFn) return;
      const maxW = Math.max(180, Math.min(640, Number(msg.maxWidth) || 460));
      const scale = W > maxW ? maxW / W : 1;
      const gw = Math.max(64, Math.round((W * scale) / 2) * 2);
      const gh = Math.max(64, Math.round((H * scale) / 2) * 2);
      const frameCount = Math.max(8, Math.min(64, Number(msg.frameCount) || 36));
      const delayCs = Math.max(3, Math.round((durationSec * 100) / frameCount));

      const off = document.createElement('canvas');
      off.width = gw;
      off.height = gh;
      const octx = off.getContext('2d', { willReadFrequently: true });
      const buffers = [];
      const transfers = [];
      for (let i = 0; i < frameCount; i++) {
        const ft = i / frameCount;
        octx.save();
        octx.setTransform(1, 0, 0, 1, 0, 0);
        octx.globalAlpha = 1;
        octx.globalCompositeOperation = 'source-over';
        octx.shadowBlur = 0;
        octx.clearRect(0, 0, gw, gh);
        octx.scale(gw / W, gh / H);
        try {
          renderFn(octx, W, H, ft, i, frameCount);
        } catch {}
        octx.restore();
        const imgData = octx.getImageData(0, 0, gw, gh);
        const ab = imgData.data.buffer.slice(0);
        buffers.push(ab);
        transfers.push(ab);
      }
      parent.postMessage({
        type: 'gifFrames',
        requestId: msg.requestId || 'auto',
        width: gw,
        height: gh,
        delayCs,
        frames: buffers,
      }, '*', transfers);
    } else if (msg.type === 'recordWebm') {
      if (!renderFn || typeof canvas.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
        parent.postMessage({ type: 'webmError', message: 'WebM MediaRecorder is unavailable in this browser.' }, '*');
        return;
      }
      try {
        const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
          ? 'video/webm;codecs=vp9'
          : MediaRecorder.isTypeSupported('video/webm;codecs=vp8')
            ? 'video/webm;codecs=vp8'
            : 'video/webm';
        const stream = canvas.captureStream(30);
        const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 3200000 });
        const chunks = [];
        recorder.ondataavailable = (e) => { if (e.data && e.data.size > 0) chunks.push(e.data); };
        const wasPlaying = playing;
        playing = false;
        recorder.onstop = async () => {
          playing = wasPlaying;
          const blob = new Blob(chunks, { type: mime });
          const ab = await blob.arrayBuffer();
          parent.postMessage({ type: 'webm', mimeType: mime, buffer: ab }, '*', [ab]);
        };
        recorder.start(100);
        const recDurationMs = Math.min(8000, Math.max(2500, durationSec * 1000));
        const recStart = performance.now();
        function stepRecord(now) {
          const elapsed = now - recStart;
          const rt = Math.min(0.9999, elapsed / recDurationMs);
          drawAt(rt);
          if (elapsed < recDurationMs) {
            requestAnimationFrame(stepRecord);
          } else {
            recorder.stop();
          }
        }
        requestAnimationFrame(stepRecord);
      } catch (err) {
        parent.postMessage({ type: 'webmError', message: String(err && err.message ? err.message : err) }, '*');
      }
    }
  });
})();
</script>
</body>
</html>`;
}

function formatTimecode(sec: number): string {
  const s = Math.max(0, sec);
  const mins = Math.floor(s / 60);
  const rem = s - mins * 60;
  return `${String(mins).padStart(2, '0')}:${rem < 10 ? '0' : ''}${rem.toFixed(1)}`;
}

function triggerBlobDownload(blobOrUrl: Blob | string, filename: string) {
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

function slugifyFilename(title: string, ext: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return `${base || 'lumina-media'}.${ext}`;
}

export function MotionMediaRenderer({ item, onRegenerate, regenerating }: MotionMediaRendererProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(item.kind !== 'image');
  const [loop, setLoop] = useState(true);
  const [speed, setSpeed] = useState<0.5 | 1 | 1.5>(1);
  const [progress, setProgress] = useState(0);
  const [pngDataUrl, setPngDataUrl] = useState<string | null>(null);
  const [gifObjectUrl, setGifObjectUrl] = useState<string | null>(null);
  const [gifSizeKb, setGifSizeKb] = useState<number | null>(null);
  const [encodingGif, setEncodingGif] = useState(false);
  const [recordingWebm, setRecordingWebm] = useState(false);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [showScript, setShowScript] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const gifBlobRef = useRef<Blob | null>(null);
  const pendingGifDownloadRef = useRef(false);

  const durationSec = item.durationSec ?? (item.kind === 'video' ? 6 : 4);
  const sandboxHtml = useMemo(
    () => buildSandboxHtml(item.motionScript || ''),
    [item.motionScript]
  );
  const aspectStyle = useMemo(
    () => ({ aspectRatio: `${item.width || 16} / ${item.height || 9}` }),
    [item.width, item.height]
  );

  // Reset rendered artifacts when a fresh variation replaces the script
  useEffect(() => {
    setReady(false);
    setRenderError(null);
    setPngDataUrl(null);
    setGifSizeKb(null);
    gifBlobRef.current = null;
    setGifObjectUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
  }, [item.id, item.motionScript]);

  const postToSandbox = useCallback((payload: Record<string, unknown>) => {
    iframeRef.current?.contentWindow?.postMessage(payload, '*');
  }, []);

  // Initialize sandboxed iframe whenever item changes
  const handleIframeLoad = useCallback(() => {
    if (!item.motionScript) return;
    setRenderError(null);
    postToSandbox({
      type: 'init',
      width: item.width,
      height: item.height,
      kind: item.kind,
      durationSec,
      fps: item.fps ?? (item.kind === 'video' ? 30 : 16),
      autoplay: item.kind !== 'image',
    });
  }, [item.motionScript, item.width, item.height, item.kind, item.fps, durationSec, postToSandbox]);

  // Listen to messages from THIS iframe instance only
  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      if (ev.source !== iframeRef.current?.contentWindow) return;
      const data = ev.data;
      if (!data || typeof data !== 'object') return;

      if (data.type === 'ready') {
        setReady(true);
        // For GIFs, automatically bake a real binary GIF89a in the background right away
        if (item.kind === 'gif' && !gifBlobRef.current) {
          setEncodingGif(true);
          window.setTimeout(() => {
            postToSandbox({
              type: 'captureGifFrames',
              requestId: 'auto',
              maxWidth: Math.min(460, item.width || 460),
              frameCount: 36,
            });
          }, 120);
        }
      } else if (data.type === 'time') {
        setProgress(Number(data.t) || 0);
        setPlaying(Boolean(data.playing));
      } else if (data.type === 'png' && typeof data.dataUrl === 'string') {
        setPngDataUrl(data.dataUrl);
        if (data.download) {
          triggerBlobDownload(data.dataUrl, slugifyFilename(item.title, 'png'));
        }
      } else if (data.type === 'gifFrames' && Array.isArray(data.frames)) {
        try {
          const rgbaFrames = (data.frames as ArrayBuffer[]).map((ab) => new Uint8ClampedArray(ab));
          const blob = encodeRgbaFramesToGif({
            width: Number(data.width),
            height: Number(data.height),
            frames: rgbaFrames,
            delayCs: Number(data.delayCs) || 8,
            loopCount: 0,
          });
          gifBlobRef.current = blob;
          setGifSizeKb(Math.max(1, Math.round(blob.size / 1024)));
          setGifObjectUrl((prev) => {
            if (prev) URL.revokeObjectURL(prev);
            return URL.createObjectURL(blob);
          });
          if (pendingGifDownloadRef.current) {
            pendingGifDownloadRef.current = false;
            triggerBlobDownload(blob, slugifyFilename(item.title, 'gif'));
          }
        } catch (err) {
          setRenderError(err instanceof Error ? err.message : 'GIF encoding failed.');
        } finally {
          setEncodingGif(false);
        }
      } else if (data.type === 'webm' && data.buffer instanceof ArrayBuffer) {
        setRecordingWebm(false);
        const blob = new Blob([data.buffer], { type: String(data.mimeType || 'video/webm') });
        triggerBlobDownload(blob, slugifyFilename(item.title, 'webm'));
      } else if (data.type === 'webmError') {
        setRecordingWebm(false);
        setRenderError(String(data.message || 'WebM export failed.'));
      } else if (data.type === 'error') {
        setRenderError(String(data.message || 'Scene rendering error.'));
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [item.kind, item.title, item.width, postToSandbox]);

  useEffect(() => {
    return () => {
      if (gifObjectUrl) URL.revokeObjectURL(gifObjectUrl);
    };
  }, [gifObjectUrl]);

  const handleTogglePlay = () => {
    if (playing) {
      postToSandbox({ type: 'pause' });
      setPlaying(false);
    } else {
      postToSandbox({ type: 'play' });
      setPlaying(true);
    }
  };

  const handleToggleLoop = () => {
    const next = !loop;
    setLoop(next);
    postToSandbox({ type: 'setLoop', loop: next });
  };

  const handleCycleSpeed = () => {
    const next: 0.5 | 1 | 1.5 = speed === 1 ? 1.5 : speed === 1.5 ? 0.5 : 1;
    setSpeed(next);
    postToSandbox({ type: 'setSpeed', speed: next });
  };

  const handleExportGif = () => {
    if (gifBlobRef.current) {
      triggerBlobDownload(gifBlobRef.current, slugifyFilename(item.title, 'gif'));
      return;
    }
    pendingGifDownloadRef.current = true;
    setEncodingGif(true);
    postToSandbox({
      type: 'captureGifFrames',
      requestId: 'download',
      maxWidth: Math.min(480, item.width || 480),
      frameCount: item.kind === 'video' ? 42 : 36,
    });
  };

  const handleExportWebm = () => {
    if (recordingWebm) return;
    setRecordingWebm(true);
    postToSandbox({ type: 'recordWebm' });
  };

  const handleDownloadPng = () => {
    if (pngDataUrl && item.kind === 'image') {
      triggerBlobDownload(pngDataUrl, slugifyFilename(item.title, 'png'));
    } else {
      postToSandbox({ type: 'capturePng', download: true });
    }
  };

  const providerLabel =
    item.provider === 'anthropic'
      ? 'Claude'
      : item.provider === 'openai'
        ? 'OpenAI'
        : item.provider === 'gemini'
          ? 'Gemini'
          : item.provider === 'openrouter'
            ? 'OpenRouter'
            : item.provider === 'deepseek'
              ? 'DeepSeek'
              : 'Local';

  const KindIcon = item.kind === 'video' ? Film : item.kind === 'gif' ? Sparkles : ImageIcon;
  const kindLabel = item.kind === 'video' ? 'VIDEO' : item.kind === 'gif' ? 'GIF' : 'IMAGE';

  return (
    <>
      <div className="rounded-[14px] overflow-hidden border border-black/[0.08] dark:border-white/[0.09] bg-[#F8FAFC] dark:bg-[#10141F] shadow-xs max-w-[680px]">
        {/* Header Bar */}
        <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-black/[0.06] dark:border-white/[0.07] bg-white/80 dark:bg-[#141926]/90">
          <div className="flex items-center gap-2 min-w-0">
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[6px] text-[10px] font-semibold tracking-wide bg-[#2563EB]/10 dark:bg-[#60A5FA]/15 text-[#1D4ED8] dark:text-[#93C5FD]">
              <KindIcon className="w-3 h-3" />
              {kindLabel}
            </span>
            <span className="text-xs font-medium text-[#181B20] dark:text-[#ECEFF4] truncate">
              {item.title}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0 text-[10px] font-mono text-[#6B7280] dark:text-[#8E95A5]">
            <span>{providerLabel}</span>
            <span>·</span>
            <span>
              {item.width}×{item.height}
            </span>
            {item.kind === 'gif' && gifSizeKb && (
              <>
                <span>·</span>
                <span className="text-emerald-600 dark:text-emerald-400">{gifSizeKb} KB</span>
              </>
            )}
          </div>
        </div>

        {/* Visual Stage */}
        <div
          className="relative w-full bg-[#070B14] overflow-hidden select-none"
          style={{ ...aspectStyle, maxHeight: '420px' }}
        >
          {/* For encoded GIFs, display the genuine looping GIF89a <img> while keeping sandbox hidden for instant re-export */}
          {item.kind === 'gif' && gifObjectUrl ? (
            <img
              src={gifObjectUrl}
              alt={item.title}
              className="w-full h-full object-contain block cursor-zoom-in"
              onClick={() => setLightboxOpen(true)}
            />
          ) : null}

          <iframe
            key={item.id}
            ref={iframeRef}
            title={item.title}
            sandbox="allow-scripts"
            srcDoc={sandboxHtml}
            onLoad={handleIframeLoad}
            className={`w-full h-full border-0 block ${
              item.kind === 'gif' && gifObjectUrl ? 'hidden' : ''
            }`}
          />

          {!ready && !renderError && (
            <div className="absolute inset-0 flex items-center justify-center bg-[#070B14]/75 text-white/80 text-xs gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-[#60A5FA]" />
              <span>Rendering {kindLabel.toLowerCase()}…</span>
            </div>
          )}

          {encodingGif && item.kind === 'gif' && !gifObjectUrl && (
            <div className="absolute bottom-2.5 right-2.5 px-2.5 py-1 rounded-[8px] bg-black/65 backdrop-blur-md text-[11px] text-white/90 inline-flex items-center gap-1.5">
              <Loader2 className="w-3 h-3 animate-spin text-[#60A5FA]" />
              <span>Encoding GIF89a…</span>
            </div>
          )}

          {renderError && (
            <div className="absolute inset-x-3 bottom-3 px-3 py-2 rounded-[9px] bg-red-950/85 border border-red-500/40 text-red-200 text-xs">
              {renderError}
            </div>
          )}
        </div>

        {/* Video Cinema Timeline Bar */}
        {item.kind === 'video' && (
          <div className="px-3 py-2 bg-[#0E1320] text-white/90 border-t border-white/[0.07] flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleTogglePlay}
              aria-label={playing ? 'Pause video' : 'Play video'}
              className="w-7 h-7 rounded-[8px] bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors cursor-pointer shrink-0"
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
                setProgress(nextT);
                postToSandbox({ type: 'seek', t: nextT });
              }}
              aria-label="Video timeline"
              className="flex-1 h-1.5 accent-[#60A5FA] cursor-pointer"
            />

            <span className="text-[11px] font-mono tabular-nums text-white/75 shrink-0">
              {formatTimecode(progress * durationSec)} / {formatTimecode(durationSec)}
            </span>

            <button
              type="button"
              onClick={handleCycleSpeed}
              title="Playback speed"
              className="px-1.5 py-0.5 rounded-[6px] bg-white/10 hover:bg-white/20 text-[10px] font-mono cursor-pointer transition-colors"
            >
              {speed}×
            </button>

            <button
              type="button"
              onClick={handleToggleLoop}
              title={loop ? 'Loop ON' : 'Loop OFF'}
              className={`p-1 rounded-[6px] transition-colors cursor-pointer ${
                loop ? 'bg-[#2563EB]/70 text-white' : 'bg-white/10 text-white/60 hover:text-white'
              }`}
            >
              <Repeat className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Action Toolbar */}
        <div className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 bg-white/70 dark:bg-[#141926]/80 border-t border-black/[0.06] dark:border-white/[0.07]">
          <div className="flex flex-wrap items-center gap-1.5">
            {item.kind === 'image' && (
              <button
                type="button"
                onClick={handleDownloadPng}
                className="px-2.5 py-1 rounded-[8px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[11px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download PNG</span>
              </button>
            )}

            {item.kind === 'gif' && (
              <button
                type="button"
                disabled={encodingGif}
                onClick={handleExportGif}
                className="px-2.5 py-1 rounded-[8px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[11px] font-medium disabled:opacity-50 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                {encodingGif ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                <span>{encodingGif ? 'Encoding GIF…' : 'Download GIF'}</span>
              </button>
            )}

            {item.kind === 'video' && (
              <>
                <button
                  type="button"
                  disabled={recordingWebm}
                  onClick={handleExportWebm}
                  className="px-2.5 py-1 rounded-[8px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[11px] font-medium disabled:opacity-50 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  {recordingWebm ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                  <span>{recordingWebm ? 'Recording WebM…' : 'Export WebM'}</span>
                </button>
                <button
                  type="button"
                  disabled={encodingGif}
                  onClick={handleExportGif}
                  className="px-2.5 py-1 rounded-[8px] border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#1B2132] hover:border-black/[0.2] dark:hover:border-white/[0.24] text-[#181B20] dark:text-[#ECEFF4] text-[11px] font-medium disabled:opacity-50 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  {encodingGif ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                  <span>{encodingGif ? 'Encoding…' : 'Export GIF'}</span>
                </button>
              </>
            )}

            {item.kind !== 'image' && (
              <button
                type="button"
                onClick={handleDownloadPng}
                title="Save current frame as PNG"
                className="px-2 py-1 rounded-[8px] border border-black/[0.09] dark:border-white/[0.1] bg-white dark:bg-[#1B2132] hover:border-black/[0.2] dark:hover:border-white/[0.22] text-[#525A69] dark:text-[#A9B2C3] hover:text-[#181B20] dark:hover:text-[#ECEFF4] text-[11px] inline-flex items-center gap-1 transition-colors cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>Frame</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-1">
            {onRegenerate && (
              <button
                type="button"
                disabled={regenerating}
                onClick={onRegenerate}
                title="Generate a fresh variation"
                className="px-2 py-1 rounded-[8px] text-[11px] text-[#525A69] dark:text-[#9CA3B4] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${regenerating ? 'animate-spin' : ''}`} />
                <span>Variation</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowScript((v) => !v)}
              title="Inspect prompt & motion script"
              className={`p-1.5 rounded-[8px] transition-colors cursor-pointer ${
                showScript
                  ? 'bg-[#2563EB]/12 text-[#2563EB] dark:text-[#60A5FA]'
                  : 'text-[#525A69] dark:text-[#9CA3B4] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
              }`}
            >
              <Code2 className="w-3.5 h-3.5" />
            </button>

            {(gifObjectUrl || pngDataUrl) && (
              <button
                type="button"
                onClick={() => setLightboxOpen(true)}
                title="Expand preview"
                className="p-1.5 rounded-[8px] text-[#525A69] dark:text-[#9CA3B4] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Collapsible Script / Art Direction Inspector */}
        {showScript && (
          <div className="px-3 py-2.5 border-t border-black/[0.06] dark:border-white/[0.07] bg-[#F3F5FA] dark:bg-[#0B0E17] space-y-1.5 text-[11px]">
            {item.note && (
              <p className="text-[#525A69] dark:text-[#9CA3B4]">{item.note}</p>
            )}
            <pre className="p-2.5 rounded-[8px] bg-white dark:bg-[#111522] border border-black/[0.06] dark:border-white/[0.07] text-[10.5px] font-mono text-[#272D38] dark:text-[#CBD5E1] overflow-x-auto max-h-48">
              {item.motionScript}
            </pre>
          </div>
        )}
      </div>

      {/* Fullscreen Lightbox */}
      {lightboxOpen &&
        (gifObjectUrl || pngDataUrl) &&
        createPortal(
          <div
            className="fixed inset-0 z-[9999] bg-black/80 backdrop-blur-md flex items-center justify-center p-6"
            onClick={() => setLightboxOpen(false)}
          >
            <div
              className="relative max-w-[92vw] max-h-[90vh] flex flex-col items-center gap-3"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => setLightboxOpen(false)}
                aria-label="Close preview"
                className="absolute -top-3 -right-3 w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
              <img
                src={gifObjectUrl || pngDataUrl || ''}
                alt={item.title}
                className="max-w-[88vw] max-h-[82vh] rounded-[12px] shadow-2xl object-contain"
              />
              <p className="text-xs text-white/80 font-medium">{item.title}</p>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
