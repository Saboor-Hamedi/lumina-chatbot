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

  const sections: Array<{
    title: string;
    items: Array<{
      id: string;
      label: string;
      icon: typeof Square;
      tint?: string;
      build: () => SlideOverlayElement;
    }>;
  }> = [
    {
      title: 'Text & Labels',
      items: [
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
          id: 'badge',
          label: 'Pill Badge',
          icon: Tag,
          build: () => ({
            id: makeSlideId('bdg'),
            kind: 'badge',
            x: 64,
            y: 12,
            w: 18,
            h: 7,
            text: 'NEW',
            bgColor: accentHex,
            color: '#FFFFFF',
            fontSize: 11,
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
            text: 'Type note…',
            bgColor: '#FFFFFF',
            color: '#0F172A',
            borderColor: accentHex,
            fontSize: 14,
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
      ],
    },
    {
      title: '2D Shapes & Connectors',
      items: [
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
            w: 24,
            h: 20,
            text: '',
            bgColor: accentHex,
            color: '#FFFFFF',
            opacity: 0.92,
          }),
        },
        {
          id: 'rect',
          label: 'Rect',
          icon: Square,
          build: () => ({
            id: makeSlideId('shp'),
            kind: 'shape',
            shape: 'rect',
            x: 56,
            y: 30,
            w: 24,
            h: 18,
            text: '',
            bgColor: accentHex,
            color: '#FFFFFF',
            opacity: 0.9,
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
            opacity: 0.92,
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
      ],
    },
    {
      title: '3D Shapes & Logos',
      items: [
        {
          id: '3d-text',
          label: '3D Text',
          icon: Type,
          tint: 'text-indigo-500 dark:text-indigo-400',
          build: () => ({
            id: makeSlideId('3dt'),
            kind: '3d-text',
            x: 18,
            y: 26,
            w: 64,
            h: 20,
            text: '3D Title',
            color: accentHex,
            fontSize: 40,
            fontWeight: 'bold',
            style3d: { depth: 10, rotateX: 12, rotateY: -12, finish: 'metallic' },
          }),
        },
        ...(
          [
            { id: '3d-cube', shape3d: 'cube', label: 'Cube' },
            { id: '3d-sphere', shape3d: 'sphere', label: 'Sphere' },
            { id: '3d-pyramid', shape3d: 'pyramid', label: 'Pyramid' },
            { id: '3d-cylinder', shape3d: 'cylinder', label: 'Cylinder' },
            { id: '3d-diamond', shape3d: 'diamond', label: 'Gem' },
            { id: '3d-torus', shape3d: 'torus', label: 'Torus' },
            { id: '3d-star', shape3d: 'star', label: 'Star' },
            { id: '3d-hex', shape3d: 'hex-logo', label: 'Hex Logo' },
            { id: '3d-shield', shape3d: 'shield-logo', label: 'Shield' },
          ] as const
        ).map((s) => ({
          id: s.id,
          label: s.label,
          icon: Box,
          tint: 'text-violet-500 dark:text-violet-400',
          build: (): SlideOverlayElement => ({
            id: makeSlideId('3ds'),
            kind: '3d-shape',
            x: 72,
            y: 16,
            w: 16,
            h: 26,
            text: s.label,
            color: accentHex,
            style3d: {
              shape3d: s.shape3d,
              finish: 'metallic',
              depth: 8,
              monogram: s.shape3d.includes('logo') ? 'L' : undefined,
            },
          }),
        })),
      ],
    },
  ];

  return createPortal(
    <div
      ref={menuRef}
      style={{ top: pos.top, left: pos.left, width: 336 }}
      className="fixed z-[160] rounded-xl bg-white/98 dark:bg-[#161B26]/98 border border-black/[0.09] dark:border-white/[0.11] shadow-[0_18px_44px_rgba(15,23,42,0.2)] dark:shadow-[0_20px_52px_rgba(0,0,0,0.65)] backdrop-blur-xl p-3 space-y-3 max-h-[70vh] overflow-y-auto"
    >
      <div className="flex items-center justify-between px-1 pb-1 border-b border-black/[0.06] dark:border-white/[0.07]">
        <span className="text-[12px] font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
          Shapes
        </span>
        <span className="text-[10.5px] text-[#64748B] dark:text-[#94A3B8]">
          Click or drag onto slide
        </span>
      </div>
      {sections.map((sec) => (
        <div key={sec.title} className="space-y-1.5">
          <div className="px-1 text-[10.5px] font-medium text-[#64748B] dark:text-[#94A3B8] text-center">
            {sec.title}
          </div>
          <div className="grid grid-cols-4 gap-1 justify-items-center">
            {sec.items.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData(
                      'application/x-lumina-slide-overlay',
                      JSON.stringify(item.build())
                    );
                    e.dataTransfer.effectAllowed = 'copy';
                    window.requestAnimationFrame(() => onClose());
                  }}
                  onClick={() => {
                    onInsertOverlay(item.build());
                    onClose();
                  }}
                  className="w-full h-[52px] flex flex-col items-center justify-center gap-1 px-1 rounded-lg hover:bg-black/[0.05] dark:hover:bg-white/[0.08] text-[#1E293B] dark:text-[#E2E8F0] transition-colors cursor-grab active:cursor-grabbing"
                >
                  <Icon className={`w-4 h-4 shrink-0 ${item.tint ?? 'text-[#2563EB] dark:text-[#60A5FA]'}`} />
                  <span className="text-[10px] font-medium leading-none truncate max-w-full text-center">
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ))}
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
