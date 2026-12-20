import type { SlideDeckDocument } from '../slideTypes';
import { renderSlideToCanvas } from './slidePdfExporter';

/**
 * Narrated Slide-to-Video Exporter (.webm) (#3).
 * Renders each slide into a 1280x720 HD stream with smooth crossfade transitions,
 * optionally synthesizes real AI Neural Voice narration per slide via POST /api/slides/tts
 * mixed into Web Audio -> MediaStreamDestination, and downloads a ready-to-share .webm video.
 */

export interface SlideVideoExportOptions {
  narrate?: boolean;
  voiceProvider?: 'auto' | 'gemini' | 'openai' | 'elevenlabs' | 'deepseek' | 'anthropic';
  voiceName?: string;
  secondsPerSilentSlide?: number;
  onProgress?: (status: string, current: number, total: number) => void;
}

const VIDEO_W = 1280;
const VIDEO_H = 720;

function pickVideoMimeType(): string {
  const candidates = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
  ];
  for (const m of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)) {
      return m;
    }
  }
  return 'video/webm';
}

function buildNarrationScript(deck: SlideDeckDocument, idx: number): string {
  const s = deck.slides[idx];
  if (!s) return '';
  if (s.notes?.trim()) return s.notes.trim().slice(0, 700);
  const parts = [s.title];
  if (s.subtitle) parts.push(s.subtitle);
  if (s.bullets?.length) parts.push(s.bullets.slice(0, 3).join('. '));
  if (s.callout) parts.push(s.callout);
  return parts.join('. ').slice(0, 600);
}

async function fetchSlideAudioBuffer(
  audioCtx: AudioContext,
  text: string,
  provider: string,
  voiceId?: string
): Promise<AudioBuffer | null> {
  if (!text.trim()) return null;
  try {
    const res = await fetch('/api/slides/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, provider, voiceId: voiceId || 'gemini-kore' }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { audioBase64?: string };
    if (!data?.audioBase64) return null;
    const bin = atob(data.audioBase64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    if (bytes.byteLength < 64) return null;
    return await audioCtx.decodeAudioData(bytes.buffer.slice(0));
  } catch {
    return null;
  }
}

export async function exportSlideDeckToVideo(
  deck: SlideDeckDocument,
  options: SlideVideoExportOptions = {}
): Promise<void> {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Video recording is not supported in this browser runtime.');
  }

  const total = deck.slides.length;
  const narrate = options.narrate ?? true;
  const silentDurationMs = Math.max(2000, Math.round((options.secondsPerSilentSlide ?? 4.2) * 1000));

  // Step 1: Pre-render all slides to canvases
  const slideCanvases: HTMLCanvasElement[] = [];
  for (let i = 0; i < total; i++) {
    options.onProgress?.(`Rendering slide ${i + 1} of ${total}…`, i + 1, total);
    slideCanvases.push(await renderSlideToCanvas(deck, deck.slides[i], i, total));
  }

  // Step 2: Optional AI Neural Voice synthesis per slide
  let audioCtx: AudioContext | null = null;
  let audioDest: MediaStreamAudioDestinationNode | null = null;
  const slideAudioBuffers: Array<AudioBuffer | null> = new Array(total).fill(null);

  if (narrate && typeof AudioContext !== 'undefined') {
    try {
      audioCtx = new AudioContext();
      audioDest = audioCtx.createMediaStreamDestination();
      for (let i = 0; i < total; i++) {
        options.onProgress?.(`Synthesizing voiceover ${i + 1} of ${total}…`, i + 1, total);
        const script = buildNarrationScript(deck, i);
        slideAudioBuffers[i] = await fetchSlideAudioBuffer(
          audioCtx,
          script,
          options.voiceProvider || 'auto',
          options.voiceName
        );
      }
    } catch {
      // Fall back cleanly to silent video if audio context or TTS is unavailable
    }
  }

  // Step 3: Record HD canvas + mixed audio via MediaRecorder
  const outCanvas = document.createElement('canvas');
  outCanvas.width = VIDEO_W;
  outCanvas.height = VIDEO_H;
  const outCtx = outCanvas.getContext('2d');
  if (!outCtx) throw new Error('Unable to initialize 2D canvas for video export.');

  const videoStream = outCanvas.captureStream(30);
  const tracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];
  if (audioDest && slideAudioBuffers.some(Boolean)) {
    tracks.push(...audioDest.stream.getAudioTracks());
  }
  const combinedStream = new MediaStream(tracks);

  const mimeType = pickVideoMimeType();
  const recorder = new MediaRecorder(combinedStream, {
    mimeType,
    videoBitsPerSecond: 3_500_000,
  });

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  const recordingDone = new Promise<Blob>((resolve) => {
    recorder.onstop = () => {
      resolve(new Blob(chunks, { type: 'video/webm' }));
    };
  });

  recorder.start(250);

  const wait = (ms: number) => new Promise((r) => window.setTimeout(r, ms));

  for (let i = 0; i < total; i++) {
    options.onProgress?.(`Recording slide ${i + 1} of ${total}…`, i + 1, total);
    const cur = slideCanvases[i];
    const prev = i > 0 ? slideCanvases[i - 1] : null;

    // Smooth 360ms crossfade transition between slides
    if (prev) {
      const steps = 10;
      for (let s = 1; s <= steps; s++) {
        const alpha = s / steps;
        outCtx.globalAlpha = 1;
        outCtx.drawImage(prev, 0, 0, VIDEO_W, VIDEO_H);
        outCtx.globalAlpha = alpha;
        outCtx.drawImage(cur, 0, 0, VIDEO_W, VIDEO_H);
        await wait(36);
      }
      outCtx.globalAlpha = 1;
    } else {
      outCtx.drawImage(cur, 0, 0, VIDEO_W, VIDEO_H);
    }

    const buf = slideAudioBuffers[i];
    if (buf && audioCtx && audioDest) {
      const src = audioCtx.createBufferSource();
      src.buffer = buf;
      src.connect(audioDest);
      src.start();
      const durMs = Math.max(1800, Math.ceil(buf.duration * 1000) + 450);
      await wait(durMs);
    } else {
      await wait(silentDurationMs);
    }
  }

  recorder.stop();
  const webmBlob = await recordingDone;

  if (audioCtx) {
    try {
      await audioCtx.close();
    } catch {
      // ignore close error
    }
  }

  const slug =
    deck.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 52) || 'lumina-presentation';
  const url = URL.createObjectURL(webmBlob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${slug}.webm`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}
