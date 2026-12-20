import React, { useEffect, useState } from 'react';
import {
  X,
  Search,
  Sparkles,
  Image as ImageIcon,
  Shapes,
  Crop,
  Loader2,
  Star,
  CheckCircle2,
  Lightbulb,
  Target,
  TrendingUp,
  Award,
  BookOpen,
  Zap,
  Shield,
  Globe,
  Cpu,
  Flame,
  ArrowRight,
  Type,
  Tag,
  Square,
  Box,
  PenTool,
  RefreshCw,
} from 'lucide-react';
import { apiJson } from '../../lib/apiClient';
import type { SlideImageRadius, SlideItem, SlideOverlayElement } from '../slideTypes';

interface VaultAssetItem {
  id: string;
  kind: '3d' | 'draw';
  name: string;
  relativePath: string;
  updatedAt: string;
  thumbnail: string;
}

interface StockPhotoItem {
  title: string;
  thumbUrl: string;
  fullUrl: string;
  credit: string;
}

interface SlideMediaPickerModalProps {
  slide: SlideItem;
  accentColor: string;
  onUpdateSlide: (patch: Partial<SlideItem>) => void;
  onGenerateAiVisual: (customPrompt?: string) => Promise<void>;
  onUploadLocalFile: (file: File) => void;
  isGeneratingImage?: boolean;
  onClose: () => void;
}

const VECTOR_ICONS: Array<{ id: string; label: string; Icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'star', label: 'Star', Icon: Star },
  { id: 'check', label: 'Verified', Icon: CheckCircle2 },
  { id: 'lightbulb', label: 'Idea', Icon: Lightbulb },
  { id: 'target', label: 'Goal', Icon: Target },
  { id: 'trending', label: 'Growth', Icon: TrendingUp },
  { id: 'award', label: 'Award', Icon: Award },
  { id: 'book', label: 'Study', Icon: BookOpen },
  { id: 'zap', label: 'Fast', Icon: Zap },
  { id: 'shield', label: 'Trust', Icon: Shield },
  { id: 'globe', label: 'Global', Icon: Globe },
  { id: 'cpu', label: 'Tech', Icon: Cpu },
  { id: 'flame', label: 'Highlight', Icon: Flame },
];

/**
 * On-Canvas Media, Stock Photo, Icons/Shapes & Crop/Reframe Studio (#7).
 * Allows adding royalty-free stock photography, AI visuals, draggable vector
 * icons/badges/arrows/textboxes, and adjusting image focal point & corner radius.
 */
export const SlideMediaPickerModal: React.FC<SlideMediaPickerModalProps> = ({
  slide,
  accentColor,
  onUpdateSlide,
  onGenerateAiVisual,
  onUploadLocalFile,
  isGeneratingImage = false,
  onClose,
}) => {
  const [tab, setTab] = useState<'photos' | 'vault' | 'layers' | 'crop' | 'ai'>('photos');
  const [query, setQuery] = useState(slide.title || '');
  const [photos, setPhotos] = useState<StockPhotoItem[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [aiPrompt, setAiPrompt] = useState(slide.image?.prompt || slide.title || '');
  const [vaultAssets, setVaultAssets] = useState<VaultAssetItem[]>([]);
  const [vaultFilter, setVaultFilter] = useState<'all' | '3d' | 'draw'>('all');
  const [loadingVault, setLoadingVault] = useState(false);
  const [vaultError, setVaultError] = useState<string | null>(null);

  const loadVaultAssets = async () => {
    setLoadingVault(true);
    setVaultError(null);
    try {
      const data = await apiJson<{ assets: VaultAssetItem[] }>('/api/vault/assets?limit=40');
      setVaultAssets(Array.isArray(data.assets) ? data.assets : []);
    } catch (err) {
      setVaultError(err instanceof Error ? err.message : 'Unable to scan local vault assets.');
    } finally {
      setLoadingVault(false);
    }
  };

  useEffect(() => {
    if (tab === 'vault' && vaultAssets.length === 0 && !loadingVault) {
      void loadVaultAssets();
    }
  }, [tab]);

  const runStockSearch = async (q: string) => {
    const clean = q.trim();
    if (!clean) return;
    setSearching(true);
    setSearchError(null);
    try {
      const data = await apiJson<{ items?: StockPhotoItem[] }>(
        `/api/slides/stock-photos?q=${encodeURIComponent(clean)}`
      );
      setPhotos(Array.isArray(data.items) ? data.items : []);
      if (!data.items || data.items.length === 0) {
        setSearchError('No matching royalty-free photos found. Try a broader keyword.');
      }
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Unable to fetch stock photos');
    } finally {
      setSearching(false);
    }
  };

  const applyStockPhoto = (item: StockPhotoItem) => {
    onUpdateSlide({
      layout: slide.layout === 'title' ? 'title' : 'visual',
      image: {
        url: item.thumbUrl,
        alt: item.title,
        caption: item.credit,
        position: slide.image?.position || 'right',
        fit: 'cover',
        focalX: 50,
        focalY: 50,
        radius: slide.image?.radius || 'xl',
      },
    });
    onClose();
  };

  const applyVaultAsset = (item: VaultAssetItem) => {
    const supportsSplit =
      slide.layout === 'title' ||
      slide.layout === 'visual' ||
      slide.layout === 'bullets' ||
      slide.layout === 'closing';
    onUpdateSlide({
      layout: supportsSplit ? slide.layout : 'visual',
      image: {
        url: item.thumbnail,
        alt: item.name,
        position: slide.image?.position || 'right',
        fit: item.kind === '3d' ? 'contain' : 'cover',
        focalX: 50,
        focalY: 50,
        radius: slide.image?.radius || 'md',
      },
    });
    onClose();
  };

  const filteredVaultAssets = vaultAssets.filter(
    (a) => vaultFilter === 'all' || a.kind === vaultFilter
  );

  const appendOverlay = (ov: Omit<SlideOverlayElement, 'id'>) => {
    const existing = slide.overlays ?? [];
    const next: SlideOverlayElement = {
      ...ov,
      id: `ov-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    };
    onUpdateSlide({ overlays: [...existing, next] });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#141824] shadow-2xl overflow-hidden flex flex-col max-h-[82vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-slate-200/80 dark:border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-1 flex-wrap">
            {[
              { id: 'photos' as const, label: 'Stock Photos', Icon: ImageIcon },
              { id: 'vault' as const, label: 'Vault (3D & Draw)', Icon: Box },
              { id: 'layers' as const, label: 'Icons & Layers', Icon: Shapes },
              { id: 'crop' as const, label: 'Crop & Frame', Icon: Crop },
              { id: 'ai' as const, label: 'AI Visual', Icon: Sparkles },
            ].map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  tab === id
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto flex-1 space-y-4">
          {tab === 'photos' && (
            <>
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void runStockSearch(query);
                    }}
                    placeholder="Search Wikimedia Commons royalty-free photography…"
                    className="w-full pl-9 pr-3 py-2 rounded-lg text-xs border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-slate-900 dark:text-slate-100 outline-none focus:border-blue-500"
                  />
                </div>
                <button
                  type="button"
                  disabled={searching || !query.trim()}
                  onClick={() => void runStockSearch(query)}
                  className="px-4 py-2 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 inline-flex items-center gap-1.5"
                >
                  {searching && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Search
                </button>
                <label className="px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/15 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/10 cursor-pointer">
                  Upload File
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        onUploadLocalFile(f);
                        onClose();
                      }
                    }}
                  />
                </label>
              </div>

              {searchError && (
                <div className="text-xs text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/10 px-3 py-2 rounded-lg">
                  {searchError}
                </div>
              )}

              {photos.length > 0 ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {photos.map((item, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => applyStockPhoto(item)}
                      className="group relative aspect-[4/3] rounded-xl overflow-hidden border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-white/5 text-left"
                    >
                      <img
                        src={item.thumbUrl}
                        alt={item.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                      />
                      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent p-2">
                        <div className="text-[10.5px] font-medium text-white truncate">{item.title}</div>
                      </div>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                  Search any topic above (e.g., “London bridge”, “university library”, “solar panels”) to insert crisp open-licensed photography directly onto this slide.
                </div>
              )}
            </>
          )}

          {tab === 'vault' && (
            <div className="space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-white/[0.06]">
                  {[
                    { id: 'all' as const, label: 'All Saved' },
                    { id: '3d' as const, label: '3D Studio' },
                    { id: 'draw' as const, label: 'Drawings' },
                  ].map((chip) => (
                    <button
                      key={chip.id}
                      type="button"
                      onClick={() => setVaultFilter(chip.id)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                        vaultFilter === chip.id
                          ? 'bg-white dark:bg-[#242B3D] text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  disabled={loadingVault}
                  onClick={() => void loadVaultAssets()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingVault ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
              </div>

              {vaultError && (
                <div className="text-xs text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-500/10 px-3 py-2 rounded-lg">
                  {vaultError}
                </div>
              )}

              {loadingVault && vaultAssets.length === 0 ? (
                <div className="py-10 flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Scanning local vault for 3D renders and drawings…</span>
                </div>
              ) : filteredVaultAssets.length > 0 ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {filteredVaultAssets.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => applyVaultAsset(item)}
                      className="group relative aspect-[4/3] rounded-xl overflow-hidden border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-[#1B2030] text-left cursor-pointer hover:border-blue-500 transition-colors"
                    >
                      <img
                        src={item.thumbnail}
                        alt={item.name}
                        className={`w-full h-full ${item.kind === '3d' ? 'object-contain p-2' : 'object-cover'} group-hover:scale-105 transition-transform`}
                      />
                      <span
                        className={`absolute top-2 left-2 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold backdrop-blur-sm ${
                          item.kind === '3d'
                            ? 'bg-violet-600/85 text-white'
                            : 'bg-sky-600/85 text-white'
                        }`}
                      >
                        {item.kind === '3d' ? (
                          <Box className="w-2.5 h-2.5" />
                        ) : (
                          <PenTool className="w-2.5 h-2.5" />
                        )}
                        {item.kind === '3d' ? '3D' : 'Draw'}
                      </span>
                      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent p-2">
                        <div className="text-[11px] font-medium text-white truncate">{item.name}</div>
                      </div>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400 space-y-1">
                  <p>No saved {vaultFilter === '3d' ? '3D Studio' : vaultFilter === 'draw' ? 'Whiteboard' : '3D or Whiteboard'} previews found in your local vault yet.</p>
                  <p className="text-[11px] opacity-80">
                    Save a project in 3D Studio or use the “To Slide” button in 3D Studio to place renders here instantly.
                  </p>
                </div>
              )}
            </div>
          )}

          {tab === 'layers' && (
            <div className="space-y-5">
              <div>
                <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-200 mb-2">
                  Insert Draggable Callout Layers (Snap-Grid Enabled)
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <button
                    type="button"
                    onClick={() =>
                      appendOverlay({
                        kind: 'textbox',
                        x: 65,
                        y: 15,
                        w: 25,
                        h: 10,
                        text: 'Key Callout',
                        fontSize: 13,
                      })
                    }
                    className="p-3 rounded-xl border border-slate-200 dark:border-white/10 hover:border-blue-500 flex flex-col items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200"
                  >
                    <Type className="w-4 h-4 text-blue-500" />
                    Text Box
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      appendOverlay({
                        kind: 'badge',
                        x: 70,
                        y: 10,
                        w: 18,
                        h: 7,
                        text: 'NEW INSIGHT',
                        bgColor: accentColor,
                        color: '#FFFFFF',
                        fontSize: 11,
                      })
                    }
                    className="p-3 rounded-xl border border-slate-200 dark:border-white/10 hover:border-blue-500 flex flex-col items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200"
                  >
                    <Tag className="w-4 h-4 text-emerald-500" />
                    Highlight Pill
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      appendOverlay({
                        kind: 'arrow',
                        x: 45,
                        y: 45,
                        w: 10,
                        h: 8,
                        color: accentColor,
                      })
                    }
                    className="p-3 rounded-xl border border-slate-200 dark:border-white/10 hover:border-blue-500 flex flex-col items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200"
                  >
                    <ArrowRight className="w-4 h-4 text-amber-500" />
                    Arrow Pointer
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      appendOverlay({
                        kind: 'shape',
                        x: 70,
                        y: 65,
                        w: 20,
                        h: 15,
                        bgColor: `${accentColor}33`,
                      })
                    }
                    className="p-3 rounded-xl border border-slate-200 dark:border-white/10 hover:border-blue-500 flex flex-col items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200"
                  >
                    <Square className="w-4 h-4 text-purple-500" />
                    Accent Box
                  </button>
                </div>
              </div>

              <div>
                <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-200 mb-2">
                  Vector Icons (Drag & Resize on Slide)
                </h4>
                <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
                  {VECTOR_ICONS.map(({ id, label, Icon }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() =>
                        appendOverlay({
                          kind: 'icon',
                          iconName: id,
                          x: 80,
                          y: 15,
                          w: 8,
                          h: 12,
                          color: accentColor,
                        })
                      }
                      className="p-2.5 rounded-xl border border-slate-200 dark:border-white/10 hover:border-blue-500 hover:bg-blue-50/40 dark:hover:bg-white/5 flex flex-col items-center gap-1 text-[11px] text-slate-600 dark:text-slate-300"
                    >
                      <Icon className="w-4 h-4" />
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'crop' && (
            slide.image?.url ? (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-200 block mb-1.5">
                      Horizontal Focal Point ({slide.image.focalX ?? 50}%)
                    </label>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={slide.image.focalX ?? 50}
                      onChange={(e) =>
                        onUpdateSlide({
                          image: { ...slide.image!, focalX: Number(e.target.value) },
                        })
                      }
                      className="w-full accent-blue-600"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-200 block mb-1.5">
                      Vertical Focal Point ({slide.image.focalY ?? 50}%)
                    </label>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={slide.image.focalY ?? 50}
                      onChange={(e) =>
                        onUpdateSlide({
                          image: { ...slide.image!, focalY: Number(e.target.value) },
                        })
                      }
                      className="w-full accent-blue-600"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-200 block mb-2">
                    Corner Frame Radius
                  </label>
                  <div className="grid grid-cols-4 gap-2">
                    {([
                      { id: 'none', label: 'Sharp' },
                      { id: 'md', label: 'Subtle' },
                      { id: 'xl', label: 'Rounded' },
                      { id: 'full', label: 'Circle' },
                    ] as Array<{ id: SlideImageRadius; label: string }>).map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() =>
                          onUpdateSlide({
                            image: { ...slide.image!, radius: r.id },
                          })
                        }
                        className={`py-2 rounded-lg text-xs font-medium border transition-colors ${
                          (slide.image?.radius ?? 'xl') === r.id
                            ? 'border-blue-500 bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300'
                            : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {r.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                Add a stock photo, uploaded image, or AI visual to this slide first to adjust its focal point and frame radius.
              </div>
            )
          )}

          {tab === 'ai' && (
            <div className="space-y-3">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-200 block">
                Describe the visual you want for this slide
              </label>
              <textarea
                rows={3}
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                placeholder="e.g., Warm editorial photograph of students conversing in a sunlit London café…"
                className="w-full px-3 py-2 rounded-lg text-xs border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-slate-900 dark:text-slate-100 outline-none focus:border-blue-500"
              />
              <button
                type="button"
                disabled={isGeneratingImage || !aiPrompt.trim()}
                onClick={async () => {
                  await onGenerateAiVisual(aiPrompt.trim());
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50"
              >
                {isGeneratingImage ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                Generate Slide Visual
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
