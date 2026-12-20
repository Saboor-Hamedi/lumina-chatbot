import React from 'react';
import {
  Box,
  Circle,
  Cylinder,
  Droplet,
  Hexagon,
  Shield,
  Square,
  Star,
  Triangle,
} from 'lucide-react';
import type { DrawColorSwatch } from '../../lumina-draw/components/DrawColorPicker';
import { QUICK_PALETTE } from '../emblems3d';
import type {
  BevelProfileId,
  CameraViewId,
  ExportResolutionId,
  MaterialFinishId,
  ObjectMotionId,
  SceneObject3D,
  Shape3DPrimitive,
  TemplateCategory,
} from '../sceneTypes';
import type { LoadedVaultScene, VaultFileEntry, VaultSaveStatus } from '../../types/vault';

export const MAX_HISTORY = 45;

export const STUDIO3D_SWATCHES: DrawColorSwatch[] = QUICK_PALETTE.map((hex) => ({
  value: hex,
  label: hex,
  kind: 'solid',
}));

export const SMART_COLOR_HARMONIES: {
  name: string;
  color: string;
  gradientColor: string;
  gradientAngle: number;
  sideColor: string;
  finish: MaterialFinishId;
}[] = [
  { name: 'Cobalt Luxe', color: '#1E3A8A', gradientColor: '#38BDF8', gradientAngle: 45, sideColor: '#60A5FA', finish: 'gloss' },
  { name: 'Sunset Coral', color: '#F43F5E', gradientColor: '#FB923C', gradientAngle: 35, sideColor: '#FDBA74', finish: 'gloss' },
  { name: 'Royal Gold', color: '#FDE68A', gradientColor: '#D97706', gradientAngle: 55, sideColor: '#B45309', finish: 'gold' },
  { name: 'Emerald Mint', color: '#059669', gradientColor: '#34D399', gradientAngle: 40, sideColor: '#A7F3D0', finish: 'gloss' },
  { name: 'Electric Violet', color: '#6D28D9', gradientColor: '#EC4899', gradientAngle: 50, sideColor: '#C084FC', finish: 'gloss' },
  { name: 'Cyber Cyan', color: '#06B6D4', gradientColor: '#3B82F6', gradientAngle: 30, sideColor: '#22D3EE', finish: 'neon' },
  { name: 'Obsidian Chrome', color: '#0F172A', gradientColor: '#334155', gradientAngle: 60, sideColor: '#E2E8F0', finish: 'chrome' },
  { name: 'Candy Rose', color: '#FB7185', gradientColor: '#F472B6', gradientAngle: 45, sideColor: '#FDE047', finish: 'ceramic' },
  { name: 'Arctic Ice', color: '#E0F2FE', gradientColor: '#93C5FD', gradientAngle: 45, sideColor: '#38BDF8', finish: 'frosted' },
  { name: 'Solar Lime', color: '#84CC16', gradientColor: '#10B981', gradientAngle: 40, sideColor: '#BEF264', finish: 'gloss' },
];

export const BEVEL_PROFILE_OPTIONS: { id: BevelProfileId; label: string }[] = [
  { id: 'sharp', label: 'Sharp' },
  { id: 'chamfer', label: 'Chamfer' },
  { id: 'round', label: 'Round' },
  { id: 'stepped', label: 'Step' },
];

export const SIDE_FINISH_OPTIONS: { id: '' | MaterialFinishId; label: string }[] = [
  { id: '', label: 'Match' },
  { id: 'metal', label: 'Metal' },
  { id: 'gold', label: 'Gold' },
  { id: 'chrome', label: 'Chrome' },
  { id: 'neon', label: 'Neon' },
  { id: 'matte', label: 'Matte' },
];

export const BADGE_SHAPE_OPTIONS: { id: Shape3DPrimitive; label: string }[] = [
  { id: 'plate-square', label: 'Square' },
  { id: 'plate-circle', label: 'Coin' },
  { id: 'plate-hex', label: 'Hex' },
  { id: 'plate-shield', label: 'Shield' },
  { id: 'plate-octagon', label: 'Octa' },
  { id: 'plate-pill', label: 'Pill' },
];

export const SOLID_SHAPE_OPTIONS: { id: Shape3DPrimitive; label: string }[] = [
  { id: 'box', label: 'Cube' },
  { id: 'sphere', label: 'Sphere' },
  { id: 'blob', label: 'Blob' },
  { id: 'cylinder', label: 'Cyl' },
  { id: 'cone', label: 'Cone' },
  { id: 'torus', label: 'Ring' },
  { id: 'torusKnot', label: 'Knot' },
  { id: 'octahedron', label: 'Gem' },
  { id: 'prism', label: 'Prism' },
  { id: 'capsule', label: 'Pill' },
  { id: 'star3d', label: 'Star' },
  { id: 'arch', label: 'Arch' },
  { id: 'pedestal', label: 'Base' },
];

export const BLOB_QUICK_ICON_IDS = [
  'bulb',
  'spark',
  'sun',
  'moon',
  'bolt',
  'heart',
  'music',
  'play',
  'cloud',
  'crown',
  'rocket',
  'trophy',
];

export const SHAPE_FLYOUT_ITEMS: {
  id: Shape3DPrimitive;
  label: string;
  group: '3D Solids' | 'Logo Badges';
}[] = [
  { id: 'blob', label: 'Organic Blob', group: '3D Solids' },
  { id: 'box', label: 'Rounded Cube', group: '3D Solids' },
  { id: 'sphere', label: 'Sphere', group: '3D Solids' },
  { id: 'cylinder', label: 'Cylinder', group: '3D Solids' },
  { id: 'cone', label: 'Cone', group: '3D Solids' },
  { id: 'torus', label: 'Ring / Torus', group: '3D Solids' },
  { id: 'torusKnot', label: 'Sculpt Knot', group: '3D Solids' },
  { id: 'octahedron', label: 'Crystal', group: '3D Solids' },
  { id: 'prism', label: 'Hex Prism', group: '3D Solids' },
  { id: 'capsule', label: 'Capsule', group: '3D Solids' },
  { id: 'star3d', label: '3D Star', group: '3D Solids' },
  { id: 'arch', label: 'Studio Arch', group: '3D Solids' },
  { id: 'pedestal', label: 'Pedestal', group: '3D Solids' },
  { id: 'plate-square', label: 'Square Badge', group: 'Logo Badges' },
  { id: 'plate-circle', label: 'Coin Medallion', group: 'Logo Badges' },
  { id: 'plate-hex', label: 'Hex Badge', group: 'Logo Badges' },
  { id: 'plate-shield', label: 'Shield Crest', group: 'Logo Badges' },
  { id: 'plate-octagon', label: 'Octagon Crest', group: 'Logo Badges' },
  { id: 'plate-pill', label: 'Capsule Bar', group: 'Logo Badges' },
];

export const CAMERA_BUTTONS: { id: CameraViewId; label: string }[] = [
  { id: 'hero', label: 'Hero' },
  { id: 'front', label: 'Front' },
  { id: 'top', label: 'Top' },
  { id: 'side', label: 'Side' },
  { id: 'iso', label: 'Iso' },
];

export const TEMPLATE_CATEGORIES: TemplateCategory[] = [
  'All',
  'Logos',
  'Photo',
  'Tech',
  'Gaming',
  'Badges',
  'Abstract',
];

export const MOTION_OPTIONS: { id: ObjectMotionId; label: string }[] = [
  { id: 'none', label: 'Still' },
  { id: 'float', label: 'Float' },
  { id: 'spin', label: 'Spin' },
  { id: 'sway', label: 'Sway' },
  { id: 'pulse', label: 'Pulse' },
  { id: 'orbit', label: 'Orbit' },
  { id: 'bounce', label: 'Bounce' },
];

export const MOCKUP_FLYOUT_ITEMS: {
  id: 'laptop' | 'device' | 'tablet' | 'mug' | 'poster';
  label: string;
}[] = [
  { id: 'laptop', label: '3D Laptop' },
  { id: 'device', label: '3D Phone' },
  { id: 'tablet', label: '3D Tablet' },
  { id: 'mug', label: 'Brand Mug' },
  { id: 'poster', label: 'Poster Stand' },
];

export interface CopiedMaterialStyle {
  color: string;
  gradientColor?: string;
  gradientAngle?: number;
  sideColor?: string;
  sideFinish?: MaterialFinishId;
  bevelProfile?: BevelProfileId;
  finish: MaterialFinishId;
  metalness: number;
  roughness: number;
  clearcoat: number;
  iridescence?: number;
  emissiveIntensity: number;
  brushed?: boolean;
}

export interface InlineTextEditState {
  objectId: string;
  x: number;
  y: number;
}

export interface ContextMenuState {
  objectId: string | null;
  clientX: number;
  clientY: number;
}

export interface SendToChat3DPayload {
  label: string;
  content: string;
  promptHint: string;
  imageDataUrl?: string;
  imageName?: string;
}

export interface Lumina3DWorkspaceProps {
  isActive: boolean;
  activeVaultFile?: VaultFileEntry | null;
  loadedVaultScene?: LoadedVaultScene | null;
  vaultSaveStatus?: VaultSaveStatus;
  onMarkVaultDirty?: () => void;
  onSaveToVault?: (
    content: string,
    fallbackName?: string,
    targetAbsPath?: string
  ) => Promise<void> | void;
  flushVaultSaveRef?: React.MutableRefObject<(() => Promise<void>) | null>;
  onCreateVault3DScene?: (options?: {
    name?: string;
    initialContent?: string;
  }) => Promise<void> | void;
  onRenameActiveVaultFile?: (newName: string) => void;
  onSendToDraw?: (blob: Blob, label: string) => void;
  onSendToChat?: (payload: SendToChat3DPayload) => void;
  onSendToSlide?: (imageDataUrl: string, label: string) => void;
  onNotify?: (title: string, description: string, variant?: 'info' | 'warning' | 'error') => void;
}

export function supportsDualEdge(obj: SceneObject3D): boolean {
  if (obj.kind === 'text' || obj.kind === 'emblem' || obj.kind === 'svg') return true;
  if (obj.kind === 'shape') {
    return Boolean(
      obj.shape?.startsWith('plate-') || obj.shape === 'star3d' || obj.shape === 'arch'
    );
  }
  return false;
}

export function supportsExtrudeBevel(obj: SceneObject3D): boolean {
  return supportsDualEdge(obj);
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function slugify(raw: string): string {
  const s = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return s || 'lumina-3d-scene';
}

export function shapeIcon(shape: Shape3DPrimitive): React.ReactNode {
  const iconProps = { className: 'w-3.5 h-3.5', strokeWidth: 1.8 };
  switch (shape) {
    case 'blob':
      return React.createElement(Droplet, iconProps);
    case 'sphere':
    case 'torus':
    case 'plate-circle':
      return React.createElement(Circle, iconProps);
    case 'cylinder':
    case 'capsule':
    case 'pedestal':
      return React.createElement(Cylinder, iconProps);
    case 'cone':
    case 'octahedron':
      return React.createElement(Triangle, iconProps);
    case 'prism':
    case 'plate-hex':
    case 'plate-octagon':
      return React.createElement(Hexagon, iconProps);
    case 'plate-shield':
      return React.createElement(Shield, iconProps);
    case 'star3d':
      return React.createElement(Star, iconProps);
    case 'plate-square':
    case 'plate-pill':
      return React.createElement(Square, iconProps);
    default:
      return React.createElement(Box, iconProps);
  }
}

export function getExportFrameMeta(
  exportResolution: ExportResolutionId,
  stageSize: { width: number; height: number }
): { label: string; width: number; height: number; rounded: boolean } {
  switch (exportResolution) {
    case 'hd':
      return { label: '1080p · 16:9', width: 1920, height: 1080, rounded: false };
    case '2k':
      return { label: '2K QHD · 16:9', width: 2560, height: 1440, rounded: false };
    case '4k':
      return { label: '4K UHD · 16:9', width: 3840, height: 2160, rounded: false };
    case '4k-square':
      return { label: '4K Square · 1:1', width: 4096, height: 4096, rounded: false };
    case '4k-portrait':
      return { label: '4K Vertical · 9:16', width: 2160, height: 3840, rounded: false };
    case 'social-avatar':
      return { label: 'Avatar · 1:1', width: 1080, height: 1080, rounded: false };
    case 'social-banner':
      return { label: 'Banner · 16:9', width: 2560, height: 1440, rounded: false };
    case 'social-reel':
      return { label: 'Reel / Story · 9:16', width: 1080, height: 1920, rounded: false };
    case 'social-post':
      return { label: 'Feed Post · 4:5', width: 1440, height: 1800, rounded: false };
    case 'app-icon':
      return { label: 'App Icon · 1:1', width: 1024, height: 1024, rounded: true };
    default:
      return {
        label: 'Viewport 3×',
        width: Math.max(1200, Math.round(stageSize.width * 3)),
        height: Math.max(800, Math.round(stageSize.height * 3)),
        rounded: false,
      };
  }
}

export const FLOATING_CARD_CLS =
  'bg-white dark:bg-[#151923] border border-black/[0.09] dark:border-white/[0.11] text-[#181B20] dark:text-[#ECEFF4] shadow-[0_12px_32px_-8px_rgba(15,23,42,0.14),0_2px_8px_-2px_rgba(15,23,42,0.06)] dark:shadow-[0_16px_38px_-8px_rgba(0,0,0,0.62)]';

export const HEADER_BTN_CLS =
  'h-[30px] px-2.5 rounded-[8px] border border-black/[0.08] dark:border-white/[0.09] bg-white dark:bg-[#1B1F2A] hover:border-black/[0.16] dark:hover:border-white/[0.18] text-xs font-medium text-[#181B20] dark:text-[#ECEFF4] shadow-[0_1px_2px_rgba(15,23,42,0.035)] dark:shadow-[0_1px_2px_rgba(0,0,0,0.28)] inline-flex items-center gap-1.5 cursor-pointer transition-all duration-150 active:scale-[0.97] whitespace-nowrap shrink-0';

export const ICON_ONLY_BTN_CLS =
  'h-[30px] w-[30px] rounded-[8px] border border-black/[0.08] dark:border-white/[0.09] bg-white dark:bg-[#1B1F2A] hover:border-black/[0.16] dark:hover:border-white/[0.18] text-[#475569] dark:text-[#CBD5E1] hover:text-[#181B20] dark:hover:text-[#ECEFF4] shadow-[0_1px_2px_rgba(15,23,42,0.035)] dark:shadow-[0_1px_2px_rgba(0,0,0,0.28)] inline-flex items-center justify-center cursor-pointer transition-all duration-150 active:scale-[0.95] shrink-0';

export const MENU_ITEM_CLS =
  'w-full px-2.5 py-1.5 rounded-[8px] flex items-center gap-2 text-xs text-[#181B20] dark:text-[#ECEFF4] hover:bg-black/[0.045] dark:hover:bg-white/[0.065] cursor-pointer text-left transition-colors';

export const toolBtnCls = (active: boolean): string =>
  `relative w-8 h-8 shrink-0 rounded-[9px] flex items-center justify-center transition-[background-color,color,transform] duration-150 active:scale-[0.94] cursor-pointer ${
    active
      ? 'bg-[#2563EB] text-white dark:bg-[#3B82F6] shadow-xs ring-1 ring-inset ring-white/20'
      : 'text-[#475569] dark:text-[#CBD5E1] hover:text-[#181B20] dark:hover:text-[#F3F5FA] hover:bg-black/[0.05] dark:hover:bg-white/[0.07]'
  }`;

export const miniSegCls = (active: boolean): string =>
  `h-[22px] px-1.5 rounded-[5px] text-[10px] font-medium whitespace-nowrap transition-colors inline-flex items-center justify-center cursor-pointer ${
    active
      ? 'bg-[#2563EB] text-white dark:bg-[#3B82F6] shadow-2xs'
      : 'text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.06] dark:hover:bg-white/[0.08]'
  }`;

export const NUM_INPUT_CLS =
  'w-full h-[22px] pl-4 pr-1 rounded-[5px] border border-black/[0.08] dark:border-white/[0.1] bg-black/[0.025] dark:bg-white/[0.04] text-[10px] font-mono tabular-nums text-[#181B20] dark:text-[#ECEFF4] outline-none focus:border-[#2563EB] dark:focus:border-[#60A5FA] select-text';
