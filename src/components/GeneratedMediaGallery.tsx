import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Loader2,
  Maximize2,
  RefreshCw,
  Sparkles,
  X,
} from 'lucide-react';
import { API_BASE, apiJson } from '../lib/apiClient';
import { encodeVideoElementToGif } from '../lib/gifEncoder';
import { MotionMediaRenderer } from './MotionMediaRenderer';
import { StoryboardVideoPlayer } from './StoryboardVideoPlayer';
import type { AIProviderId, GeneratedMediaItem } from '../types/lumina';

interface GeneratedMediaGalleryProps {
  items: GeneratedMediaItem[];
  activeProvider?: AIProviderId;
  activeModel?: string;
  onReplaceItem?: (oldId: string, nextItem: GeneratedMediaItem) => void;
}

function resolveMediaUrl(url?: string): string {
  if (!url) return '';
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('data:')) return url;
  return `${API_BASE}${url}`;
}

function downloadUrl(url: string, filename: string) {
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function NativeImageCard({
  item,
  compact,
  onRegenerate,
  onOpenLightbox,
  regenerating,
}: {
  item: GeneratedMediaItem;
  compact: boolean;
  onRegenerate: () => void;
  onOpenLightbox: () => void;
  regenerating: boolean;
}) {
  const src = resolveMediaUrl(item.url);

  const safeFile =
    (item.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'lumina-image') + '.png';

  return (
    <div
      className={`group/img relative mx-auto w-full rounded-[16px] overflow-hidden bg-[#050811] shadow-[0_14px_38px_-14px_rgba(0,0,0,0.42)] select-none ${
        compact ? '' : 'max-w-[660px]'
      }`}
    >
      <img
        src={src}
        alt="Generated image"
        onClick={onOpenLightbox}
        className={`w-full block cursor-zoom-in ${
          compact ? 'aspect-square object-cover' : 'h-auto max-h-[480px] object-contain mx-auto'
        }`}
      />

      {/* Minimal floating glass pill on hover — zero prompt bar or chrome border */}
      <div className="absolute bottom-2.5 right-2.5 flex items-center gap-1 p-1 rounded-full bg-black/55 backdrop-blur-md text-white opacity-0 group-hover/img:opacity-100 focus-within:opacity-100 transition-opacity duration-150">
        <button
          type="button"
          onClick={() => downloadUrl(src, safeFile)}
          title="Download PNG"
          className="px-2 py-1 rounded-full hover:bg-white/18 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
        >
          <Download className="w-3 h-3" />
          <span>PNG</span>
        </button>
        <button
          type="button"
          disabled={regenerating}
          onClick={onRegenerate}
          title="Generate variation"
          className="p-1.5 rounded-full hover:bg-white/18 cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3 h-3 ${regenerating ? 'animate-spin' : ''}`} />
        </button>
        <button
          type="button"
          onClick={onOpenLightbox}
          title="Expand"
          className="p-1.5 rounded-full hover:bg-white/18 cursor-pointer"
        >
          <Maximize2 className="w-3 h-3" />
        </button>
      </div>
    </div>
  );
}

function NativeVideoCard({
  item,
  compact,
  onRegenerate,
  regenerating,
}: {
  item: GeneratedMediaItem;
  compact: boolean;
  onRegenerate: () => void;
  regenerating: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [convertingGif, setConvertingGif] = useState(false);
  const [gifProgress, setGifProgress] = useState(0);
  const src = resolveMediaUrl(item.url);

  const baseName =
    item.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'lumina-video';

  const handleConvertToGif = async () => {
    if (!videoRef.current || convertingGif) return;
    setConvertingGif(true);
    setGifProgress(0);
    try {
      const blob = await encodeVideoElementToGif(videoRef.current, {
        maxWidth: 460,
        fps: 12,
        onProgress: setGifProgress,
      });
      const blobUrl = URL.createObjectURL(blob);
      downloadUrl(blobUrl, `${baseName}.gif`);
      setTimeout(() => URL.revokeObjectURL(blobUrl), 4000);
    } finally {
      setConvertingGif(false);
    }
  };

  return (
    <div
      className={`group/vid relative mx-auto w-full rounded-[16px] overflow-hidden bg-[#050811] shadow-[0_14px_38px_-14px_rgba(0,0,0,0.45)] ${
        compact ? '' : 'max-w-[660px]'
      }`}
    >
      <video
        ref={videoRef}
        src={src}
        controls
        autoPlay
        loop
        muted
        playsInline
        crossOrigin="anonymous"
        className="w-full max-h-[440px] block object-cover"
      />

      {/* Minimal top-right hover glass pill for downloads & variation (no prompt overlay) */}
      <div className="absolute top-2.5 right-2.5 flex items-center gap-1 p-1 rounded-full bg-black/55 backdrop-blur-md text-white opacity-0 group-hover/vid:opacity-100 focus-within:opacity-100 transition-opacity duration-150">
        <button
          type="button"
          onClick={() => downloadUrl(src, `${baseName}.mp4`)}
          title="Download MP4"
          className="px-2 py-1 rounded-full hover:bg-white/18 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
        >
          <Download className="w-3 h-3" />
          <span>MP4</span>
        </button>
        <button
          type="button"
          disabled={convertingGif}
          onClick={() => void handleConvertToGif()}
          title="Export GIF"
          className="px-2 py-1 rounded-full hover:bg-white/18 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
        >
          {convertingGif ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
          <span>{convertingGif ? `${gifProgress}%` : 'GIF'}</span>
        </button>
        <button
          type="button"
          disabled={regenerating}
          onClick={onRegenerate}
          title="Generate variation"
          className="p-1.5 rounded-full hover:bg-white/18 cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3 h-3 ${regenerating ? 'animate-spin' : ''}`} />
        </button>
      </div>
    </div>
  );
}

export function GeneratedMediaGallery({
  items,
  activeProvider,
  activeModel,
  onReplaceItem,
}: GeneratedMediaGalleryProps) {
  const [localOverrides, setLocalOverrides] = useState<Record<string, GeneratedMediaItem>>({});
  const [regeneratingId, setRegeneratingId] = useState<string | null>(null);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [standaloneLightboxSrc, setStandaloneLightboxSrc] = useState<string | null>(null);

  const resolvedItems = (items ?? []).map((orig) => localOverrides[orig.id] ?? orig);
  const nativeImages = resolvedItems.filter((it) => Boolean(it.url) && it.kind === 'image');

  useEffect(() => {
    if (lightboxIndex === null && !standaloneLightboxSrc) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxIndex(null);
        setStandaloneLightboxSrc(null);
      } else if (lightboxIndex !== null && nativeImages.length > 1) {
        if (e.key === 'ArrowRight') {
          setLightboxIndex((i) => (i === null ? null : (i + 1) % nativeImages.length));
        } else if (e.key === 'ArrowLeft') {
          setLightboxIndex((i) => (i === null ? null : (i - 1 + nativeImages.length) % nativeImages.length));
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxIndex, standaloneLightboxSrc, nativeImages.length]);

  if (!items || items.length === 0) return null;

  const isMultiGrid = resolvedItems.length >= 2;

  const handleRegenerate = async (item: GeneratedMediaItem) => {
    setRegeneratingId(item.id);
    try {
      const res = await apiJson<{ item: GeneratedMediaItem }>('/api/media/generate', {
        method: 'POST',
        body: JSON.stringify({
          prompt: item.prompt,
          kind: item.kind,
          aspectRatio: item.aspectRatio,
          provider: activeProvider ?? item.provider,
          model: activeModel ?? item.model,
        }),
      });
      if (res.item) {
        setLocalOverrides((prev) => ({ ...prev, [item.id]: res.item }));
        onReplaceItem?.(item.id, res.item);
      }
    } catch {
      // Ignore transient regeneration failure
    } finally {
      setRegeneratingId(null);
    }
  };

  const activeLightboxItem = lightboxIndex !== null ? nativeImages[lightboxIndex] : null;
  const activeLightboxSrc = activeLightboxItem ? resolveMediaUrl(activeLightboxItem.url) : standaloneLightboxSrc;

  return (
    <>
      <div className="w-full flex flex-col items-center my-3">
        <div
          className={
            isMultiGrid
              ? 'grid grid-cols-1 sm:grid-cols-2 gap-3 w-full max-w-[720px] mx-auto place-items-center'
              : 'w-full flex flex-col items-center'
          }
        >
          {items.map((original) => {
            const item = localOverrides[original.id] ?? original;
            const isRegen = regeneratingId === original.id;

            if (item.storyboardUrls && item.storyboardUrls.length > 0) {
              return (
                <StoryboardVideoPlayer
                  key={item.id}
                  item={item}
                  compact={isMultiGrid}
                  regenerating={isRegen}
                  onRegenerate={() => void handleRegenerate(item)}
                />
              );
            }

            if (item.motionScript) {
              return (
                <MotionMediaRenderer
                  key={item.id}
                  item={item}
                  compact={isMultiGrid}
                  regenerating={isRegen}
                  onRegenerate={() => void handleRegenerate(item)}
                  onOpenLightbox={(src) => {
                    setLightboxIndex(null);
                    setStandaloneLightboxSrc(src);
                  }}
                />
              );
            }

            if (item.url && item.kind === 'video') {
              return (
                <NativeVideoCard
                  key={item.id}
                  item={item}
                  compact={isMultiGrid}
                  regenerating={isRegen}
                  onRegenerate={() => void handleRegenerate(item)}
                />
              );
            }

            if (item.url) {
              const imgIdx = nativeImages.findIndex((x) => x.id === item.id);
              return (
                <NativeImageCard
                  key={item.id}
                  item={item}
                  compact={isMultiGrid}
                  regenerating={isRegen}
                  onRegenerate={() => void handleRegenerate(item)}
                  onOpenLightbox={() => {
                    setStandaloneLightboxSrc(null);
                    setLightboxIndex(imgIdx >= 0 ? imgIdx : 0);
                  }}
                />
              );
            }

            return null;
          })}
        </div>
      </div>

      {/* Unified Centered Fullscreen Lightbox with multi-image prev/next arrows (no prompt clutter) */}
      {activeLightboxSrc &&
        createPortal(
          <div
            className="fixed inset-0 z-[9999] bg-black/88 backdrop-blur-md flex items-center justify-center p-6"
            onClick={() => {
              setLightboxIndex(null);
              setStandaloneLightboxSrc(null);
            }}
          >
            <div
              className="relative max-w-[92vw] max-h-[90vh] flex items-center justify-center"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => {
                  setLightboxIndex(null);
                  setStandaloneLightboxSrc(null);
                }}
                aria-label="Close preview"
                className="fixed top-5 right-5 w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>

              {lightboxIndex !== null && nativeImages.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      setLightboxIndex((i) =>
                        i === null ? null : (i - 1 + nativeImages.length) % nativeImages.length
                      )
                    }
                    aria-label="Previous image"
                    className="fixed left-5 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setLightboxIndex((i) => (i === null ? null : (i + 1) % nativeImages.length))
                    }
                    aria-label="Next image"
                    className="fixed right-5 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </>
              )}

              <img
                src={activeLightboxSrc}
                alt="Expanded media"
                className="max-w-[88vw] max-h-[86vh] rounded-[14px] shadow-2xl object-contain"
              />

              <div className="fixed bottom-5 left-1/2 -translate-x-1/2 flex items-center gap-2 px-3 py-1.5 rounded-full bg-black/60 backdrop-blur-md text-white text-xs">
                {lightboxIndex !== null && nativeImages.length > 1 && (
                  <span className="font-mono text-white/75 pr-1">
                    {lightboxIndex + 1} / {nativeImages.length}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => downloadUrl(activeLightboxSrc, 'lumina-media.png')}
                  className="inline-flex items-center gap-1.5 hover:text-[#93C5FD] cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download</span>
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
