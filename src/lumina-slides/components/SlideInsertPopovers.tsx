/**
 * SlideInsertPopovers
 * Portal-rendered dropdown popovers anchored to the Slides Studio Insert ribbon:
 * 1. SlideShapesPopover — Shapes, Labels, Text Boxes, Lines, Arrows & Callouts
 * 2. Slide3DModelsPopover — Live browser of saved 3D Studio scenes & 3D texts
 *
 * Uses createPortal(..., document.body) with fixed viewport coordinates so
 * popovers never clip inside the ribbon container.
 *
 * Module guideline: Keep this file focused and strictly under 700 lines of code.
 */

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowRight,
  Box,
  Circle,
  Diamond,
  Loader2,
  MessageSquare,
  Minus,
  RefreshCw,
  Square,
  Tag,
  Triangle,
  Type,
} from 'lucide-react';
import { apiJson } from '../../lib/apiClient';
import {
  makeSlideId,
  type SlideOverlayElement,
} from '../slideTypes';

interface Vault3DAssetItem {
  id: string;
  kind: '3d' | 'draw';
  name: string;
  relativePath: string;
  updatedAt: string;
  thumbnail: string;
  objectsSummary?: string;
}

interface PopoverAnchorProps {
  open: boolean;
  anchorEl: HTMLElement | null;
  onClose: () => void;
}

function usePopoverPosition(open: boolean, anchorEl: HTMLElement | null, widthPx: number) {
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  useEffect(() => {
    if (!open || !anchorEl) {
      setPos(null);
      return;
    }
    const update = () => {
      const rect = anchorEl.getBoundingClientRect();
      const left = Math.max(12, Math.min(window.innerWidth - widthPx - 12, rect.left));
      const top = rect.bottom + 6;
      setPos({ top, left });
    };
    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [open, anchorEl, widthPx]);

  return pos;
}

interface SlideShapesPopoverProps extends PopoverAnchorProps {
  accentHex?: string;
  onInsertOverlay: (ov: SlideOverlayElement) => void;
}

export function SlideShapesPopover({
  open,
  anchorEl,
  onClose,
  accentHex = '#2563EB',
  onInsertOverlay,
}: SlideShapesPopoverProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const pos = usePopoverPosition(open, anchorEl, 296);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (menuRef.current?.contains(target) || anchorEl?.contains(target)) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, anchorEl, onClose]);

  if (!open || !pos) return null;

  const presets: Array<{
    id: string;
    label: string;
    icon: typeof Square;
    build: () => SlideOverlayElement;
  }> = [
    {
      id: 'label',
      label: 'Label',
      icon: Tag,
      build: () => ({
        id: makeSlideId('lbl'),
        kind: 'label',
        x: 64,
        y: 12,
        w: 22,
        h: 8,
        text: 'KEY INSIGHT',
        bgColor: accentHex,
        color: '#FFFFFF',
        fontSize: 12,
        fontWeight: 'bold',
      }),
    },
    {
      id: 'textbox',
      label: 'Text Box',
      icon: Type,
      build: () => ({
        id: makeSlideId('txt'),
        kind: 'textbox',
        x: 16,
        y: 66,
        w: 36,
        h: 14,
        text: 'Double-click or type note…',
        bgColor: '#FFFFFF',
        color: '#0F172A',
        borderColor: accentHex,
        fontSize: 14,
      }),
    },
    {
      id: 'rounded',
      label: 'Rounded',
      icon: Square,
      build: () => ({
        id: makeSlideId('shp'),
        kind: 'shape',
        shape: 'rounded',
        x: 58,
        y: 26,
        w: 26,
        h: 22,
        text: '',
        bgColor: accentHex,
        color: '#FFFFFF',
        opacity: 0.9,
      }),
    },
    {
      id: 'rect',
      label: 'Rectangle',
      icon: Square,
      build: () => ({
        id: makeSlideId('shp'),
        kind: 'shape',
        shape: 'rect',
        x: 56,
        y: 30,
        w: 26,
        h: 20,
        text: '',
        bgColor: accentHex,
        color: '#FFFFFF',
        opacity: 0.85,
      }),
    },
    {
      id: 'circle',
      label: 'Circle',
      icon: Circle,
      build: () => ({
        id: makeSlideId('shp'),
        kind: 'shape',
        shape: 'circle',
        x: 64,
        y: 26,
        w: 16,
        h: 28,
        text: '',
        bgColor: accentHex,
        color: '#FFFFFF',
        opacity: 0.9,
      }),
    },
    {
      id: 'triangle',
      label: 'Triangle',
      icon: Triangle,
      build: () => ({
        id: makeSlideId('shp'),
        kind: 'shape',
        shape: 'triangle',
        x: 62,
        y: 28,
        w: 18,
        h: 26,
        text: '',
        bgColor: '#F59E0B',
        color: '#FFFFFF',
      }),
    },
    {
      id: 'diamond',
      label: 'Diamond',
      icon: Diamond,
      build: () => ({
        id: makeSlideId('shp'),
        kind: 'shape',
        shape: 'diamond',
        x: 62,
        y: 28,
        w: 18,
        h: 28,
        text: '',
        bgColor: '#8B5CF6',
        color: '#FFFFFF',
      }),
    },
    {
      id: 'callout',
      label: 'Callout',
      icon: MessageSquare,
      build: () => ({
        id: makeSlideId('shp'),
        kind: 'shape',
        shape: 'callout',
        x: 52,
        y: 20,
        w: 28,
        h: 22,
        text: 'Callout note',
        bgColor: accentHex,
        color: '#FFFFFF',
        fontSize: 13,
      }),
    },
    {
      id: 'line',
      label: 'Line',
      icon: Minus,
      build: () => ({
        id: makeSlideId('ln'),
        kind: 'line',
        x: 20,
        y: 48,
        w: 36,
        h: 5,
        color: accentHex,
        borderWidth: 3,
      }),
    },
    {
      id: 'arrow',
      label: 'Arrow',
      icon: ArrowRight,
      build: () => ({
        id: makeSlideId('arr'),
        kind: 'arrow',
        x: 42,
        y: 44,
        w: 22,
        h: 8,
        color: accentHex,
        borderWidth: 3,
      }),
    },
  ];

  return createPortal(
    <div
      ref={menuRef}
      style={{ top: pos.top, left: pos.left, width: 296 }}
      className="fixed z-[160] rounded-xl bg-white dark:bg-[#161B26] border border-black/[0.09] dark:border-white/[0.11] shadow-[0_16px_40px_rgba(15,23,42,0.18)] dark:shadow-[0_18px_48px_rgba(0,0,0,0.6)] p-2.5"
    >
      <div className="px-1 pb-2 text-[11px] font-semibold text-[#475569] dark:text-[#94A3B8]">
        Insert Shape or Label
      </div>
      <div className="grid grid-cols-5 gap-1.5">
        {presets.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onInsertOverlay(item.build());
                onClose();
              }}
              className="flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-lg hover:bg-black/[0.05] dark:hover:bg-white/[0.08] text-[#1E293B] dark:text-[#E2E8F0] transition-colors cursor-pointer"
            >
              <Icon className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA]" />
              <span className="text-[10px] font-medium leading-none truncate max-w-full">
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </div>,
    document.body
  );
}

interface Slide3DModelsPopoverProps extends PopoverAnchorProps {
  onInsert3DModel: (ov: SlideOverlayElement) => void;
}

export function Slide3DModelsPopover({
  open,
  anchorEl,
  onClose,
  onInsert3DModel,
}: Slide3DModelsPopoverProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const pos = usePopoverPosition(open, anchorEl, 340);
  const [assets, setAssets] = useState<Vault3DAssetItem[]>([]);
  const [loading, setLoading] = useState(false);

  const loadAssets = async () => {
    setLoading(true);
    try {
      const resp = await apiJson<{ assets?: Vault3DAssetItem[] }>('/api/vault/assets?limit=40');
      setAssets((resp?.assets ?? []).filter((a) => a.kind === '3d'));
    } catch {
      setAssets([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) void loadAssets();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (menuRef.current?.contains(target) || anchorEl?.contains(target)) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, anchorEl, onClose]);

  if (!open || !pos) return null;

  return createPortal(
    <div
      ref={menuRef}
      style={{ top: pos.top, left: pos.left, width: 340 }}
      className="fixed z-[160] rounded-xl bg-white dark:bg-[#161B26] border border-black/[0.09] dark:border-white/[0.11] shadow-[0_16px_40px_rgba(15,23,42,0.18)] dark:shadow-[0_18px_48px_rgba(0,0,0,0.6)] p-2.5"
    >
      <div className="flex items-center justify-between gap-2 px-1 pb-2">
        <div className="flex items-center gap-1.5 text-[11.5px] font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
          <Box className="w-3.5 h-3.5 text-indigo-500" />
          <span>3D Studio Models</span>
        </div>
        <button
          type="button"
          onClick={() => void loadAssets()}
          title="Refresh 3D Studio assets"
          className="p-1 rounded-md text-[#64748B] hover:text-[#0F172A] dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.08] cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {loading && assets.length === 0 ? (
        <div className="py-8 flex items-center justify-center gap-2 text-[12px] text-[#64748B]">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Loading 3D scenes…</span>
        </div>
      ) : assets.length === 0 ? (
        <div className="py-6 px-3 text-center space-y-1.5">
          <Box className="w-6 h-6 mx-auto text-[#94A3B8]" />
          <p className="text-[12px] font-medium text-[#1E293B] dark:text-[#E2E8F0]">
            No saved 3D scenes yet
          </p>
          <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8] leading-relaxed">
            Create 3D text or models in 3D Studio and click Save — they will appear here and in the inline Slide Agent.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2 max-h-72 overflow-y-auto pr-0.5">
          {assets.map((asset) => (
            <button
              key={asset.id}
              type="button"
              onClick={() => {
                onInsert3DModel({
                  id: makeSlideId('3d'),
                  kind: '3d-model',
                  x: 56,
                  y: 22,
                  w: 36,
                  h: 46,
                  text: asset.name,
                  imageUrl: asset.thumbnail,
                  vaultPath: asset.relativePath,
                  opacity: 1,
                });
                onClose();
              }}
              className="group flex flex-col rounded-lg overflow-hidden border border-black/[0.08] dark:border-white/[0.09] hover:border-[#2563EB] dark:hover:border-[#60A5FA] bg-[#F8FAFC] dark:bg-[#111520] text-left transition-colors cursor-pointer"
            >
              <div className="aspect-video w-full bg-[#0F172A] overflow-hidden">
                <img
                  src={asset.thumbnail}
                  alt={asset.name}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                />
              </div>
              <div className="px-2 py-1.5">
                <div className="text-[11px] font-semibold text-[#0F172A] dark:text-[#F1F5F9] truncate">
                  {asset.name}
                </div>
                {asset.objectsSummary && (
                  <div className="text-[9.5px] text-[#64748B] dark:text-[#94A3B8] truncate">
                    {asset.objectsSummary}
                  </div>
                )}
              </div>
            </button>
          ))}
        </div>
      )}
    </div>,
    document.body
  );
}
