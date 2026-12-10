import { useCallback, useEffect, useRef, useState } from 'react';
import { apiJson } from '../lib/apiClient';
import type { AIProviderId } from '../types/lumina';

export type VoiceInputState = 'idle' | 'listening' | 'polishing' | 'error';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/**
 * Merge and downsample raw Float32 PCM chunks to a 16 kHz mono Float32Array.
 */
function downsampleTo16k(chunks: Float32Array[], inputSampleRate: number): Float32Array {
  let totalLen = 0;
  for (const c of chunks) totalLen += c.length;
  if (totalLen === 0) return new Float32Array(0);

  const merged = new Float32Array(totalLen);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.length;
  }

  const targetRate = 16000;
  if (inputSampleRate <= targetRate) return merged;

  const ratio = inputSampleRate / targetRate;
  const outLen = Math.max(1, Math.floor(merged.length / ratio));
  const out = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(merged.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = start; j < end; j++) sum += merged[j];
    out[i] = sum / Math.max(1, end - start);
  }
  return out;
}

/**
 * Encode 16 kHz mono Float32 PCM into a standard 16-bit PCM WAV base64 string.
 */
function encode16kPcmToWavBase64(samples: Float32Array, rate = 16000): string {
  if (samples.length === 0) return '';
  const dataSize = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (pos: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(pos + i, str.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let p = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(p, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    p += 2;
  }

  const bytes = new Uint8Array(buffer);
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, Math.min(i + step, bytes.length)));
  }
  return btoa(binary);
}

const BAR_COUNT = 12;
const ZERO_BARS = Array.from({ length: BAR_COUNT }, () => 0.16);

export interface UseVoiceInputOptions {
  provider: AIProviderId;
  onTranscribed: (polishedText: string) => void;
}

/**
 * Universal Desktop + Browser Voice Input Hook:
 *  - Records 16 kHz mono PCM audio + reactive 12-bar waveform natively inside Tauri WebView2.
 *  - On stop (Enter, clicking waveform, or clicking ✓):
 *    1) Uses SpeechRecognition text if captured, OR
 *    2) Uses fast cloud transcription if available, OR
 *    3) Runs built-in on-device Whisper directly on the 16 kHz PCM audio (works for ALL models,
 *       with zero extra keys and zero technical jargon!), then auto-polishes grammar via Lumina Agent.
 */
export function useVoiceInput({ provider, onTranscribed }: UseVoiceInputOptions) {
  const [state, setState] = useState<VoiceInputState>('idle');
  const [statusLabel, setStatusLabel] = useState('Transcribing…');
  const [audioLevels, setAudioLevels] = useState<number[]>(ZERO_BARS);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const supported =
    typeof navigator !== 'undefined' &&
    (Boolean(navigator.mediaDevices?.getUserMedia) || getSpeechRecognitionCtor() !== null);

  const onTranscribedRef = useRef(onTranscribed);
  useEffect(() => {
    onTranscribedRef.current = onTranscribed;
  }, [onTranscribed]);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const pcmChunksRef = useRef<Float32Array[]>([]);
  const sampleRateRef = useRef<number>(48000);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const finalTextRef = useRef('');
  const interimTextRef = useRef('');
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);
  const activeSessionRef = useRef(false);
  const confirmingRef = useRef(false);

  const cleanupMedia = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
        processorRef.current.onaudioprocess = null;
      } catch {}
      processorRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setAudioLevels(ZERO_BARS);
  }, []);

  const stopSpeechHelper = useCallback((abort = false) => {
    const rec = recognitionRef.current;
    recognitionRef.current = null;
    if (rec) {
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try {
        if (abort) rec.abort();
        else rec.stop();
      } catch {}
    }
  }, []);

  const stopAll = useCallback(
    (abort = false) => {
      activeSessionRef.current = false;
      stopSpeechHelper(abort);
      cleanupMedia();
    },
    [cleanupMedia, stopSpeechHelper]
  );

  useEffect(() => {
    return () => stopAll(true);
  }, [stopAll]);

  const clearError = useCallback(() => {
    setErrorMessage(null);
    setState((prev) => (prev === 'error' ? 'idle' : prev));
  }, []);

  const startListening = useCallback(async () => {
    if (!supported) {
      setErrorMessage('Microphone is unavailable on this device.');
      setState('error');
      return;
    }

    stopAll(true);
    confirmingRef.current = false;
    finalTextRef.current = '';
    interimTextRef.current = '';
    pcmChunksRef.current = [];
    setElapsedSec(0);
    setErrorMessage(null);
    activeSessionRef.current = true;
    setState('listening');

    if (navigator.mediaDevices?.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (!activeSessionRef.current) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;

        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          if (ctx.state === 'suspended') {
            await ctx.resume().catch(() => {});
          }
          audioCtxRef.current = ctx;
          sampleRateRef.current = ctx.sampleRate || 48000;

          const source = ctx.createMediaStreamSource(stream);

          const processor = ctx.createScriptProcessor(4096, 1, 1);
          const maxSamples = sampleRateRef.current * 90;
          let collected = 0;
          processor.onaudioprocess = (ev) => {
            if (!activeSessionRef.current || collected >= maxSamples) return;
            const channel = ev.inputBuffer.getChannelData(0);
            pcmChunksRef.current.push(new Float32Array(channel));
            collected += channel.length;
          };
          source.connect(processor);
          const silentGain = ctx.createGain();
          silentGain.gain.value = 0;
          processor.connect(silentGain);
          silentGain.connect(ctx.destination);
          processorRef.current = processor;

          const analyser = ctx.createAnalyser();
          analyser.fftSize = 64;
          analyser.smoothingTimeConstant = 0.72;
          source.connect(analyser);

          const bins = new Uint8Array(analyser.frequencyBinCount);
          const tick = () => {
            if (!activeSessionRef.current) return;
            analyser.getByteFrequencyData(bins);
            const step = Math.max(1, Math.floor(bins.length / BAR_COUNT));
            const nextLevels: number[] = [];
            for (let i = 0; i < BAR_COUNT; i++) {
              const val = bins[Math.min(bins.length - 1, i * step)] / 255;
              nextLevels.push(Math.max(0.14, Math.min(1, val * 1.45)));
            }
            setAudioLevels(nextLevels);
            rafRef.current = requestAnimationFrame(tick);
          };
          rafRef.current = requestAnimationFrame(tick);
        }
      } catch {
        stopAll(true);
        setErrorMessage('Please allow microphone access to use voice input.');
        setState('error');
        return;
      }
    }

    timerRef.current = window.setInterval(() => {
      setElapsedSec((s) => s + 1);
    }, 1000);

    // Optional browser SpeechRecognition helper (silently ignored if unavailable)
    const Ctor = getSpeechRecognitionCtor();
    if (Ctor) {
      try {
        const rec = new Ctor();
        rec.continuous = true;
        rec.interimResults = true;
        rec.lang = navigator.language || 'en-US';
        recognitionRef.current = rec;

        rec.onresult = (ev) => {
          let interim = '';
          for (let i = ev.resultIndex; i < ev.results.length; i++) {
            const res = ev.results[i];
            const piece = res[0]?.transcript ?? '';
            if (res.isFinal) {
              finalTextRef.current = `${finalTextRef.current} ${piece}`.trim();
            } else {
              interim += piece;
            }
          }
          interimTextRef.current = interim.trim();
        };

        rec.onerror = () => {
          stopSpeechHelper(true);
        };

        rec.onend = () => {
          if (activeSessionRef.current && recognitionRef.current === rec) {
            try {
              rec.start();
            } catch {}
          }
        };

        rec.start();
      } catch {}
    }
  }, [stopAll, stopSpeechHelper, supported]);

  const cancelListening = useCallback(() => {
    confirmingRef.current = false;
    stopAll(true);
    finalTextRef.current = '';
    interimTextRef.current = '';
    pcmChunksRef.current = [];
    setErrorMessage(null);
    setState('idle');
  }, [stopAll]);

  const confirmAndPolish = useCallback(async () => {
    if (confirmingRef.current) return;
    confirmingRef.current = true;

    const speechText = `${finalTextRef.current} ${interimTextRef.current}`.trim();
    const pcmChunks = pcmChunksRef.current.slice();
    const sampleRate = sampleRateRef.current;

    activeSessionRef.current = false;
    stopSpeechHelper(false);
    cleanupMedia();
    pcmChunksRef.current = [];

    if (!speechText && pcmChunks.length === 0) {
      confirmingRef.current = false;
      setState('idle');
      return;
    }

    setState('polishing');
    setStatusLabel('Transcribing…');

    const polishAndInsert = async (rawText: string) => {
      setStatusLabel('Polishing grammar…');
      try {
        const res = await apiJson<{ polished: string }>('/api/voice/polish', {
          method: 'POST',
          body: JSON.stringify({ text: rawText, provider }),
        });
        onTranscribedRef.current((res.polished || rawText).trim());
      } catch {
        onTranscribedRef.current(rawText.trim());
      }
      setState('idle');
    };

    try {
      // Path 1: Browser SpeechRecognition already captured text
      if (speechText) {
        await polishAndInsert(speechText);
        return;
      }

      const pcm16k = downsampleTo16k(pcmChunks, sampleRate);
      if (pcm16k.length < 1600) {
        setState('idle');
        return;
      }

      const wavBase64 = encode16kPcmToWavBase64(pcm16k, Math.min(16000, sampleRate));
      const res = await apiJson<{ text: string; error?: string }>('/api/voice/transcribe', {
        method: 'POST',
        body: JSON.stringify({
          audioBase64: wavBase64,
          mimeType: 'audio/wav',
          provider,
        }),
      });
      if (res.text && res.text.trim()) {
        onTranscribedRef.current(res.text.trim());
        setState('idle');
      } else {
        setErrorMessage(res.error || 'Could not hear clearly — try speaking again.');
        setState('error');
      }
    } catch {
      if (speechText) {
        onTranscribedRef.current(speechText);
        setState('idle');
      } else {
        setErrorMessage('Could not transcribe right now — please try again.');
        setState('error');
      }
    } finally {
      confirmingRef.current = false;
      finalTextRef.current = '';
      interimTextRef.current = '';
    }
  }, [cleanupMedia, provider, stopSpeechHelper]);

  return {
    supported,
    state,
    statusLabel,
    audioLevels,
    elapsedSec,
    errorMessage,
    clearError,
    startListening,
    cancelListening,
    confirmAndPolish,
  };
}
