import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Download,
  Film,
  Image as ImageIcon,
  Loader2,
  Maximize2,
  RefreshCw,
  Sparkles,
  X,
} from 'lucide-react';
import { API_BASE, apiJson } from '../lib/apiClient';
import { encodeVideoElementToGif } from '../lib/gifEncoder';
import { MotionMediaRenderer } from './MotionMediaRenderer';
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
  onRegenerate,
  regenerating,
}: {
  item: GeneratedMediaItem;
  onRegenerate: () => void;
  regenerating: boolean;
}) {
  const [lightbox, setLightbox] = useState(false);
  const src = resolveMediaUrl(item.url);

  const safeFile =
    (item.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'lumina-image') + '.png';

  return (
    <>
      <div className="rounded-[14px] overflow-hidden border border-black/[0.08] dark:border-white/[0.09] bg-[#F8FAFC] dark:bg-[#10141F] shadow-xs max-w-[680px]">
        <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-black/[0.06] dark:border-white/[0.07] bg-white/80 dark:bg-[#141926]/90">
          <div className="flex items-center gap-2 min-w-0">
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[6px] text-[10px] font-semibold tracking-wide bg-[#2563EB]/10 dark:bg-[#60A5FA]/15 text-[#1D4ED8] dark:text-[#93C5FD]">
              <ImageIcon className="w-3 h-3" />
              IMAGE
            </span>
            <span className="text-xs font-medium text-[#181B20] dark:text-[#ECEFF4] truncate">
              {item.title}
            </span>
          </div>
          <span className="text-[10px] font-mono text-[#6B7280] dark:text-[#8E95A5] shrink-0">
            {item.model} · {item.width}×{item.height}
          </span>
        </div>

        <div className="relative bg-[#070B14] flex items-center justify-center max-h-[440px] overflow-hidden">
          <img
            src={src}
            alt={item.title}
            onClick={() => setLightbox(true)}
            className="w-full h-auto max-h-[440px] object-contain cursor-zoom-in block"
          />
        </div>

        <div className="px-3 py-2 flex items-center justify-between gap-2 bg-white/70 dark:bg-[#141926]/80 border-t border-black/[0.06] dark:border-white/[0.07]">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => downloadUrl(src, safeFile)}
              className="px-2.5 py-1 rounded-[8px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[11px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download PNG</span>
            </button>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={regenerating}
              onClick={onRegenerate}
              className="px-2 py-1 rounded-[8px] text-[11px] text-[#525A69] dark:text-[#9CA3B4] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${regenerating ? 'animate-spin' : ''}`} />
              <span>Variation</span>
            </button>
            <button
              type="button"
              onClick={() => setLightbox(true)}
              title="Expand image"
              className="p-1.5 rounded-[8px] text-[#525A69] dark:text-[#9CA3B4] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {lightbox &&
        createPortal(
          <div
            className="fixed inset-0 z-[9999] bg-black/80 backdrop-blur-md flex items-center justify-center p-6"
            onClick={() => setLightbox(false)}
          >
            <div
              className="relative max-w-[92vw] max-h-[90vh] flex flex-col items-center gap-3"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => setLightbox(false)}
                aria-label="Close image preview"
                className="absolute -top-3 -right-3 w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
              <img
                src={src}
                alt={item.title}
                className="max-w-[88vw] max-h-[82vh] rounded-[12px] shadow-2xl object-contain"
              />
              {item.note && <p className="text-xs text-white/80 max-w-xl text-center">{item.note}</p>}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}

function NativeVideoCard({
  item,
  onRegenerate,
  regenerating,
}: {
  item: GeneratedMediaItem;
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
    <div className="rounded-[14px] overflow-hidden border border-black/[0.08] dark:border-white/[0.09] bg-[#F8FAFC] dark:bg-[#10141F] shadow-xs max-w-[680px]">
      <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-black/[0.06] dark:border-white/[0.07] bg-white/80 dark:bg-[#141926]/90">
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[6px] text-[10px] font-semibold tracking-wide bg-[#2563EB]/10 dark:bg-[#60A5FA]/15 text-[#1D4ED8] dark:text-[#93C5FD]">
            <Film className="w-3 h-3" />
            VIDEO
          </span>
          <span className="text-xs font-medium text-[#181B20] dark:text-[#ECEFF4] truncate">
            {item.title}
          </span>
        </div>
        <span className="text-[10px] font-mono text-[#6B7280] dark:text-[#8E95A5] shrink-0">
          {item.model} · {item.width}×{item.height}
        </span>
      </div>

      <div className="bg-[#070B14]">
        <video
          ref={videoRef}
          src={src}
          controls
          loop
          playsInline
          crossOrigin="anonymous"
          className="w-full max-h-[420px] block"
        />
      </div>

      <div className="px-3 py-2 flex items-center justify-between gap-2 bg-white/70 dark:bg-[#141926]/80 border-t border-black/[0.06] dark:border-white/[0.07]">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => downloadUrl(src, `${baseName}.mp4`)}
            className="px-2.5 py-1 rounded-[8px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[11px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download MP4</span>
          </button>
          <button
            type="button"
            disabled={convertingGif}
            onClick={() => void handleConvertToGif()}
            className="px-2.5 py-1 rounded-[8px] border border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#1B2132] text-[#181B20] dark:text-[#ECEFF4] text-[11px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
          >
            {convertingGif ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            <span>{convertingGif ? `GIF ${gifProgress}%` : 'Export GIF'}</span>
          </button>
        </div>

        <button
          type="button"
          disabled={regenerating}
          onClick={onRegenerate}
          className="px-2 py-1 rounded-[8px] text-[11px] text-[#525A69] dark:text-[#9CA3B4] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${regenerating ? 'animate-spin' : ''}`} />
          <span>Variation</span>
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

  if (!items || items.length === 0) return null;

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

  return (
    <div className="space-y-3 my-2.5">
      {items.map((original) => {
        const item = localOverrides[original.id] ?? original;
        const isRegen = regeneratingId === original.id;

        if (item.motionScript) {
          return (
            <MotionMediaRenderer
              key={item.id}
              item={item}
              regenerating={isRegen}
              onRegenerate={() => void handleRegenerate(item)}
            />
          );
        }

        if (item.url && item.kind === 'video') {
          return (
            <NativeVideoCard
              key={item.id}
              item={item}
              regenerating={isRegen}
              onRegenerate={() => void handleRegenerate(item)}
            />
          );
        }

        if (item.url) {
          return (
            <NativeImageCard
              key={item.id}
              item={item}
              regenerating={isRegen}
              onRegenerate={() => void handleRegenerate(item)}
            />
          );
        }

        return null;
      })}
    </div>
  );
}
