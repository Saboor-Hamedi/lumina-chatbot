import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlignCenterHorizontal,
  AlignHorizontalSpaceAround,
  ArrowDown,
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Box,
  BringToFront,
  Check,
  ChevronDown,
  Circle,
  ClipboardCopy,
  ClipboardPaste,
  Compass,
  Copy,
  Cylinder,
  Download,
  Droplet,
  Edit3,
  Eye,
  EyeOff,
  FlipHorizontal2,
  Focus,
  FolderOpen,
  Globe,
  Grid,
  Group,
  Hand,
  HelpCircle,
  Hexagon,
  ImagePlus,
  Laptop,
  Layers,
  LayoutGrid,
  Lightbulb,
  Lock,
  LockOpen,
  Magnet,
  Menu,
  MousePointer,
  Move,
  Palette,
  Pause,
  PenTool,
  Play,
  Plus,
  Redo2,
  Replace,
  RotateCcw,
  RotateCw,
  Save,
  Scale3d,
  Search,
  SendToBack,
  Shapes,
  Shield,
  Shuffle,
  SlidersHorizontal,
  Smartphone,
  Square,
  Star,
  Sun,
  Tag,
  Trash2,
  Triangle,
  Type,
  Undo2,
  Ungroup,
  Upload,
  X,
} from 'lucide-react';
import { useTheme } from '../contexts/ThemeContext';
import { apiJson } from '../lib/apiClient';
import {
  DrawColorPicker,
  type DrawColorSwatch,
} from '../lumina-draw/components/DrawColorPicker';
import { Lumina3DCanvasEngine, type ObjectTransformSnapshot } from './canvas3dEngine';
import {
  FINISH_PRESETS,
  GRADIENT_PAIR_PRESETS,
  QUICK_PALETTE,
  STUDIO3D_EMBLEMS,
  STUDIO3D_FONTS,
} from './emblems3d';
import { ExportStudioPopover } from './ExportStudioPopover';
import { PhotoInspectorPanel } from './PhotoInspectorPanel';
import { readPhotoFileToDataUrl } from './photoProcessor';
import {
  createDefaultScene,
  createEmblemObject,
  createLabelBadgeCombo,
  createMockupObject,
  createObject3D,
  createPhotoObject,
  createShapeObject,
  createTextObject,
  next3DId,
  offsetObjectsForInsert,
  SCENE_3D_TEMPLATES,
} from './sceneTemplates';
import { sanitizeSceneDocument } from './sceneValidation';
import {
  applySceneTemplateLookToScene,
  applyStyleLookToScene,
  STYLE_LOOK_CATEGORIES,
  STYLE_LOOK_TEMPLATES,
  type StyleLookCategory,
  type StyleLookTemplate,
} from './styleLooks';
import { SceneTemplateThumbnail, StyleLookThumbnail } from './TemplateThumbnails';
import {
  Studio3DCommandPalette,
  type Studio3DCommandItem,
} from './Studio3DCommandPalette';
import { Studio3DErrorBoundary } from './Studio3DErrorBoundary';
import { Studio3DQuickCreateModal } from './Studio3DQuickCreateModal';
import { Studio3DShortcutsModal } from './Studio3DShortcutsModal';
import { Studio3DViewCube } from './Studio3DViewCube';
import type {
  BevelProfileId,
  CameraViewId,
  CustomFontAsset,
  ExportFormatId,
  ExportResolutionId,
  MaterialFinishId,
  ObjectMotionId,
  Scene3DDocument,
  Scene3DTemplate,
  SceneBackdropMode,
  SceneEnvConfig,
  SceneLightingMode,
  SceneObject3D,
  Shape3DPrimitive,
  StageFloorStyle,
  TemplateCategory,
  TransformToolMode,
} from './sceneTypes';
import type { LoadedVaultScene, VaultFileEntry, VaultSaveStatus } from '../types/vault';

const MAX_HISTORY = 45;

const STUDIO3D_SWATCHES: DrawColorSwatch[] = QUICK_PALETTE.map((hex) => ({
  value: hex,
  label: hex,
  kind: 'solid',
}));

const SMART_COLOR_HARMONIES: {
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

const BEVEL_PROFILE_OPTIONS: { id: BevelProfileId; label: string }[] = [
  { id: 'sharp', label: 'Sharp' },
  { id: 'chamfer', label: 'Chamfer' },
  { id: 'round', label: 'Round' },
  { id: 'stepped', label: 'Step' },
];

const SIDE_FINISH_OPTIONS: { id: '' | MaterialFinishId; label: string }[] = [
  { id: '', label: 'Match' },
  { id: 'metal', label: 'Metal' },
  { id: 'gold', label: 'Gold' },
  { id: 'chrome', label: 'Chrome' },
  { id: 'neon', label: 'Neon' },
  { id: 'matte', label: 'Matte' },
];

const BADGE_SHAPE_OPTIONS: { id: Shape3DPrimitive; label: string }[] = [
  { id: 'plate-square', label: 'Square' },
  { id: 'plate-circle', label: 'Coin' },
  { id: 'plate-hex', label: 'Hex' },
  { id: 'plate-shield', label: 'Shield' },
  { id: 'plate-octagon', label: 'Octa' },
  { id: 'plate-pill', label: 'Pill' },
];

const SOLID_SHAPE_OPTIONS: { id: Shape3DPrimitive; label: string }[] = [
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

const BLOB_QUICK_ICON_IDS = [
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

function supportsDualEdge(obj: SceneObject3D): boolean {
  if (obj.kind === 'text' || obj.kind === 'emblem' || obj.kind === 'svg') return true;
  if (obj.kind === 'shape') {
    return Boolean(
      obj.shape?.startsWith('plate-') || obj.shape === 'star3d' || obj.shape === 'arch'
    );
  }
  return false;
}

function supportsExtrudeBevel(obj: SceneObject3D): boolean {
  return supportsDualEdge(obj);
}

const SHAPE_FLYOUT_ITEMS: { id: Shape3DPrimitive; label: string; group: '3D Solids' | 'Logo Badges' }[] = [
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

const CAMERA_BUTTONS: { id: CameraViewId; label: string }[] = [
  { id: 'hero', label: 'Hero' },
  { id: 'front', label: 'Front' },
  { id: 'top', label: 'Top' },
  { id: 'side', label: 'Side' },
  { id: 'iso', label: 'Iso' },
];

const TEMPLATE_CATEGORIES: TemplateCategory[] = [
  'All',
  'Logos',
  'Photo',
  'Tech',
  'Gaming',
  'Badges',
  'Abstract',
];

const MOTION_OPTIONS: { id: ObjectMotionId; label: string }[] = [
  { id: 'none', label: 'Still' },
  { id: 'float', label: 'Float' },
  { id: 'spin', label: 'Spin' },
  { id: 'sway', label: 'Sway' },
  { id: 'pulse', label: 'Pulse' },
  { id: 'orbit', label: 'Orbit' },
  { id: 'bounce', label: 'Bounce' },
];

const MOCKUP_FLYOUT_ITEMS: {
  id: 'laptop' | 'device' | 'tablet' | 'mug' | 'poster';
  label: string;
}[] = [
  { id: 'laptop', label: '3D Laptop' },
  { id: 'device', label: '3D Phone' },
  { id: 'tablet', label: '3D Tablet' },
  { id: 'mug', label: 'Brand Mug' },
  { id: 'poster', label: 'Poster Stand' },
];

interface CopiedMaterialStyle {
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

interface InlineTextEditState {
  objectId: string;
  x: number;
  y: number;
}

interface ContextMenuState {
  objectId: string | null;
  clientX: number;
  clientY: number;
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function slugify(raw: string): string {
  const s = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return s || 'lumina-3d-scene';
}

function shapeIcon(shape: Shape3DPrimitive): React.ReactNode {
  switch (shape) {
    case 'blob':
      return <Droplet className="w-3.5 h-3.5" strokeWidth={1.8} />;
    case 'sphere':
    case 'torus':
    case 'plate-circle':
      return <Circle className="w-3.5 h-3.5" strokeWidth={1.8} />;
    case 'cylinder':
    case 'capsule':
    case 'pedestal':
      return <Cylinder className="w-3.5 h-3.5" strokeWidth={1.8} />;
    case 'cone':
    case 'octahedron':
      return <Triangle className="w-3.5 h-3.5" strokeWidth={1.8} />;
    case 'prism':
    case 'plate-hex':
    case 'plate-octagon':
      return <Hexagon className="w-3.5 h-3.5" strokeWidth={1.8} />;
    case 'plate-shield':
      return <Shield className="w-3.5 h-3.5" strokeWidth={1.8} />;
    case 'star3d':
      return <Star className="w-3.5 h-3.5" strokeWidth={1.8} />;
    case 'plate-square':
    case 'plate-pill':
      return <Square className="w-3.5 h-3.5" strokeWidth={1.8} />;
    default:
      return <Box className="w-3.5 h-3.5" strokeWidth={1.8} />;
  }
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
  onNotify?: (title: string, description: string, variant?: 'info' | 'warning' | 'error') => void;
}

const Lumina3DWorkspaceInner: React.FC<Lumina3DWorkspaceProps> = ({
  isActive,
  activeVaultFile = null,
  loadedVaultScene = null,
  vaultSaveStatus = 'unsaved',
  onMarkVaultDirty,
  onSaveToVault,
  flushVaultSaveRef,
  onCreateVault3DScene,
  onRenameActiveVaultFile,
  onSendToDraw,
  onNotify,
}) => {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';

  const [doc, setDoc] = useState<Scene3DDocument>(() => createDefaultScene());
  const [history, setHistory] = useState<Scene3DDocument[]>([]);
  const [future, setFuture] = useState<Scene3DDocument[]>([]);
  // Auto-select primary 3D Text on initial mount so text editing works immediately!
  const [selectedIds, setSelectedIds] = useState<string[]>(() => {
    const initial = createDefaultScene();
    return initial.objects[0] ? [initial.objects[0].id] : [];
  });
  const [toolMode, setToolMode] = useState<TransformToolMode>('select');
  const [gizmoSpace, setGizmoSpace] = useState<'world' | 'local'>('world');
  const [cameraView, setCameraView] = useState<CameraViewId>('hero');

  // Floating Lumina canvas overlays
  const [inspectorOpen, setInspectorOpen] = useState<boolean>(true);
  const [inspectorTab, setInspectorTab] = useState<'style' | 'edge' | 'move'>('style');
  const [showExactNumbers, setShowExactNumbers] = useState<boolean>(false);
  const [gizmoHud, setGizmoHud] = useState<string | null>(null);
  const [leftDrawer, setLeftDrawer] = useState<'none' | 'templates' | 'layers'>('none');
  const [templateDrawerTab, setTemplateDrawerTab] = useState<'looks' | 'scenes'>('looks');
  const [styleLookCategory, setStyleLookCategory] = useState<StyleLookCategory>('All');
  const [styleLookScope, setStyleLookScope] = useState<'all' | 'selected'>('all');
  const [styleLookIncludeStage, setStyleLookIncludeStage] = useState<boolean>(true);
  const [styleLookKeepShape, setStyleLookKeepShape] = useState<boolean>(false);
  const [activeStyleLookId, setActiveStyleLookId] = useState<string | null>(null);
  const [templateCategory, setTemplateCategory] = useState<TemplateCategory>('All');
  const [templateInsertMode, setTemplateInsertMode] = useState<'add' | 'replace'>('add');
  const [openMenu, setOpenMenu] = useState<
    null | 'canvas' | 'export' | 'shapes' | 'emblems'
  >(null);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number } | null>(null);
  const [renamingScene, setRenamingScene] = useState<boolean>(false);
  const [sceneNameDraft, setSceneNameDraft] = useState<string>('');
  const [inlineTextEdit, setInlineTextEdit] = useState<InlineTextEditState | null>(null);
  const [inlineDraft, setInlineDraft] = useState<string>('');
  const [inlineMultiline, setInlineMultiline] = useState<boolean>(false);
  const [selectionAnchor, setSelectionAnchor] = useState<{
    x: number;
    y: number;
    visible: boolean;
  } | null>(null);
  const [stageSize, setStageSize] = useState<{ width: number; height: number }>({
    width: 1120,
    height: 680,
  });
  const isCompactStage = stageSize.width < 980;
  const isNarrowStage = stageSize.width < 780;
  const isTightStage = stageSize.width < 620;
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [copiedStyle, setCopiedStyle] = useState<CopiedMaterialStyle | null>(null);
  const [contextLost, setContextLost] = useState<boolean>(false);
  const [exportBusy, setExportBusy] = useState<string | null>(null);
  const [exportResolution, setExportResolution] = useState<ExportResolutionId>('4k');
  const [exportFormat, setExportFormat] = useState<ExportFormatId>('png');
  const [exportTransparent, setExportTransparent] = useState<boolean>(false);
  const [exportTrimAlpha, setExportTrimAlpha] = useState<boolean>(true);
  const [showFrameGuide, setShowFrameGuide] = useState<boolean>(false);
  const [emblemCategory, setEmblemCategory] = useState<
    'all' | 'light' | 'brand' | 'media' | 'organic'
  >('all');
  const [blobIconMode, setBlobIconMode] = useState<'convert' | 'mount'>('convert');
  const [copiedExportOk, setCopiedExportOk] = useState<boolean>(false);
  const [videoProgress, setVideoProgress] = useState<number>(0);
  const [isDragOverPhoto, setIsDragOverPhoto] = useState<boolean>(false);
  const [cleanView, setCleanView] = useState<boolean>(false);
  const [shortcutsOpen, setShortcutsOpen] = useState<boolean>(false);
  const [quickCreateOpen, setQuickCreateOpen] = useState<boolean>(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState<boolean>(false);
  const [viewCubeOpen, setViewCubeOpen] = useState<boolean>(true);
  const [exportMotionMode, setExportMotionMode] = useState<'turntable' | 'motion'>('turntable');
  const [showBeginnerTip, setShowBeginnerTip] = useState<boolean>(true);
  const [cameraOrient, setCameraOrient] = useState<{ yaw: number; pitch: number }>({
    yaw: 20,
    pitch: 18,
  });
  const gizmoSpaceRef = useRef<'world' | 'local'>('world');
  gizmoSpaceRef.current = gizmoSpace;

  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<Lumina3DCanvasEngine | null>(null);
  const docRef = useRef<Scene3DDocument>(doc);
  docRef.current = doc;
  const selectedIdsRef = useRef<string[]>(selectedIds);
  selectedIdsRef.current = selectedIds;
  const lastHistoryAtRef = useRef<number>(0);
  const inlineSyncTimerRef = useRef<number | null>(null);
  const vaultSaveTimerRef = useRef<number | null>(null);
  const pendingVaultSaveRef = useRef<boolean>(false);
  const isHydratingVaultRef = useRef<boolean>(false);
  const activeVaultFileRef = useRef<VaultFileEntry | null>(activeVaultFile);
  activeVaultFileRef.current = activeVaultFile;
  const lastLoadedVaultVersionRef = useRef<number>(0);
  const harmonyIndexRef = useRef<number>(0);

  const menuBtnRef = useRef<HTMLButtonElement | null>(null);
  const exportBtnRef = useRef<HTMLButtonElement | null>(null);
  const shapesBtnRef = useRef<HTMLButtonElement | null>(null);
  const emblemsBtnRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const contextMenuRef = useRef<HTMLDivElement | null>(null);
  const inlineInputRef = useRef<HTMLInputElement | null>(null);
  const inlineTextAreaRef = useRef<HTMLTextAreaElement | null>(null);

  const svgInputRef = useRef<HTMLInputElement | null>(null);
  const replaceSvgTargetIdRef = useRef<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const replacePhotoTargetIdRef = useRef<string | null>(null);
  const projectInputRef = useRef<HTMLInputElement | null>(null);
  const fontInputRef = useRef<HTMLInputElement | null>(null);
  const altKeyDownRef = useRef<boolean>(false);
  const loadedFontFamiliesRef = useRef<Set<string>>(new Set());
  const prefsHydratedRef = useRef<boolean>(false);
  const prefsSaveTimerRef = useRef<number | null>(null);

  // Hydrate persistent 3D Studio preferences from local OS app-data (/api/settings)
  useEffect(() => {
    let cancelled = false;
    void apiJson<{
      settings?: {
        studio3dPrefs?: {
          inspectorOpen?: boolean;
          viewCubeOpen?: boolean;
          gizmoSpace?: 'world' | 'local';
          showBeginnerTip?: boolean;
          snapToGrid?: boolean;
          exportResolution?: ExportResolutionId;
          exportFormat?: ExportFormatId;
          exportTransparent?: boolean;
          exportTrimAlpha?: boolean;
          showFrameGuide?: boolean;
          templateInsertMode?: 'add' | 'replace';
        };
      };
    }>('/api/settings')
      .then((res) => {
        if (cancelled) return;
        const p = res.settings?.studio3dPrefs;
        if (p) {
          if (typeof p.inspectorOpen === 'boolean') setInspectorOpen(p.inspectorOpen);
          if (typeof p.viewCubeOpen === 'boolean') setViewCubeOpen(p.viewCubeOpen);
          if (p.gizmoSpace === 'world' || p.gizmoSpace === 'local') setGizmoSpace(p.gizmoSpace);
          if (typeof p.showBeginnerTip === 'boolean') setShowBeginnerTip(p.showBeginnerTip);
          if (typeof p.exportResolution === 'string') setExportResolution(p.exportResolution);
          if (p.exportFormat === 'png' || p.exportFormat === 'jpeg' || p.exportFormat === 'webp') {
            setExportFormat(p.exportFormat);
          }
          if (typeof p.exportTransparent === 'boolean') setExportTransparent(p.exportTransparent);
          if (typeof p.exportTrimAlpha === 'boolean') setExportTrimAlpha(p.exportTrimAlpha);
          if (typeof p.showFrameGuide === 'boolean') setShowFrameGuide(p.showFrameGuide);
          if (p.templateInsertMode === 'add' || p.templateInsertMode === 'replace') {
            setTemplateInsertMode(p.templateInsertMode);
          }
          if (typeof p.snapToGrid === 'boolean' && docRef.current.env.snapToGrid !== p.snapToGrid) {
            const nextDoc = {
              ...docRef.current,
              env: { ...docRef.current.env, snapToGrid: p.snapToGrid },
            };
            docRef.current = nextDoc;
            setDoc(nextDoc);
          }
        }
        prefsHydratedRef.current = true;
      })
      .catch(() => {
        prefsHydratedRef.current = true;
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Debounced persist of 3D Studio preferences to OS app-data (/api/settings)
  useEffect(() => {
    if (!prefsHydratedRef.current) return;
    if (prefsSaveTimerRef.current !== null) {
      window.clearTimeout(prefsSaveTimerRef.current);
    }
    prefsSaveTimerRef.current = window.setTimeout(() => {
      prefsSaveTimerRef.current = null;
      void apiJson('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          studio3dPrefs: {
            inspectorOpen,
            viewCubeOpen,
            gizmoSpace,
            showBeginnerTip,
            snapToGrid: doc.env.snapToGrid,
            exportResolution,
            exportFormat,
            exportTransparent,
            exportTrimAlpha,
            showFrameGuide,
            templateInsertMode,
          },
        }),
      }).catch(() => {
        // Non-fatal if server temporarily unavailable
      });
    }, 350);
    return () => {
      if (prefsSaveTimerRef.current !== null) {
        window.clearTimeout(prefsSaveTimerRef.current);
      }
    };
  }, [
    doc.env.snapToGrid,
    exportFormat,
    exportResolution,
    exportTransparent,
    exportTrimAlpha,
    gizmoSpace,
    inspectorOpen,
    showBeginnerTip,
    showFrameGuide,
    templateInsertMode,
    viewCubeOpen,
  ]);

  const serializeScenePayload = useCallback((scene: Scene3DDocument): string => {
    const liveThumb = engineRef.current?.captureThumbnailDataUrl(160, 100);
    const sceneWithThumb: Scene3DDocument = liveThumb
      ? { ...scene, thumbnail: liveThumb }
      : scene;
    return JSON.stringify(
      { format: 'lumina-3d-canvas', version: 3, scene: sceneWithThumb },
      null,
      2
    );
  }, []);

  const flushVaultSaveNow = useCallback(async () => {
    if (vaultSaveTimerRef.current !== null) {
      window.clearTimeout(vaultSaveTimerRef.current);
      vaultSaveTimerRef.current = null;
    }
    if (!pendingVaultSaveRef.current || !onSaveToVault || !activeVaultFileRef.current) return;
    pendingVaultSaveRef.current = false;
    const targetAbs = activeVaultFileRef.current.absPath;
    const current = docRef.current;
    await onSaveToVault(serializeScenePayload(current), current.name, targetAbs);
  }, [onSaveToVault, serializeScenePayload]);

  useEffect(() => {
    if (!flushVaultSaveRef) return;
    flushVaultSaveRef.current = flushVaultSaveNow;
    return () => {
      if (flushVaultSaveRef.current === flushVaultSaveNow) {
        flushVaultSaveRef.current = null;
      }
    };
  }, [flushVaultSaveNow, flushVaultSaveRef]);

  useEffect(() => {
    return () => {
      if (vaultSaveTimerRef.current !== null) {
        window.clearTimeout(vaultSaveTimerRef.current);
      }
    };
  }, []);

  const scheduleVaultAutoSave = useCallback(() => {
    if (isHydratingVaultRef.current || !onSaveToVault || !activeVaultFileRef.current) return;
    pendingVaultSaveRef.current = true;
    onMarkVaultDirty?.();
    if (vaultSaveTimerRef.current !== null) {
      window.clearTimeout(vaultSaveTimerRef.current);
    }
    const targetAbs = activeVaultFileRef.current.absPath;
    vaultSaveTimerRef.current = window.setTimeout(() => {
      vaultSaveTimerRef.current = null;
      if (!pendingVaultSaveRef.current) return;
      pendingVaultSaveRef.current = false;
      const current = docRef.current;
      void onSaveToVault(serializeScenePayload(current), current.name, targetAbs);
    }, 850);
  }, [onMarkVaultDirty, onSaveToVault, serializeScenePayload]);

  const handleSaveToVaultNow = useCallback(async () => {
    if (!onSaveToVault) {
      const payload = serializeScenePayload(docRef.current);
      downloadBlob(
        new Blob([payload], { type: 'application/json' }),
        `${slugify(docRef.current.name)}.lumina3d.json`
      );
      return;
    }
    if (vaultSaveTimerRef.current !== null) {
      window.clearTimeout(vaultSaveTimerRef.current);
      vaultSaveTimerRef.current = null;
    }
    pendingVaultSaveRef.current = false;
    const current = docRef.current;
    const hadFile = Boolean(activeVaultFileRef.current);
    await onSaveToVault(
      serializeScenePayload(current),
      current.name,
      activeVaultFileRef.current?.absPath
    );
    if (!hadFile) {
      onNotify?.('Saved to Vault', `${current.name} added to 3D Studio vault`, 'info');
    }
  }, [onNotify, onSaveToVault, serializeScenePayload]);

  // Hydrate 3D scene cleanly whenever a vault 3D project is opened or created
  useEffect(() => {
    if (!loadedVaultScene) return;
    if (loadedVaultScene.version === lastLoadedVaultVersionRef.current) return;
    lastLoadedVaultVersionRef.current = loadedVaultScene.version;

    if (vaultSaveTimerRef.current !== null) {
      window.clearTimeout(vaultSaveTimerRef.current);
      vaultSaveTimerRef.current = null;
    }
    pendingVaultSaveRef.current = false;
    isHydratingVaultRef.current = true;
    try {
      const parsed = JSON.parse(loadedVaultScene.content);
      const fallbackName =
        loadedVaultScene.file.displayName ||
        loadedVaultScene.file.name.replace(/\.lumina3d\.json$/i, '') ||
        '3D Scene';
      const cleanDoc = sanitizeSceneDocument(parsed, fallbackName);
      cleanDoc.name = fallbackName;
      docRef.current = cleanDoc;
      setDoc(cleanDoc);
      setHistory([]);
      setFuture([]);
      setInlineTextEdit(null);
      setRenamingScene(false);
      const first =
        cleanDoc.objects.find((o) => o.kind === 'photo' || o.kind === 'text') ??
        cleanDoc.objects[0];
      setSelectedIds(first ? [first.id] : []);
      window.requestAnimationFrame(() => {
        engineRef.current?.focusObject(null);
      });
    } catch (err) {
      onNotify?.(
        'Unable to open 3D project',
        err instanceof Error ? err.message : 'Invalid .lumina3d.json file.',
        'error'
      );
    } finally {
      window.setTimeout(() => {
        isHydratingVaultRef.current = false;
      }, 60);
    }
  }, [loadedVaultScene, onNotify]);

  // Keep scene title synced if the user renames the project from the left Sidebar
  useEffect(() => {
    if (!activeVaultFile?.displayName) return;
    if (docRef.current.name === activeVaultFile.displayName) return;
    const next = { ...docRef.current, name: activeVaultFile.displayName };
    docRef.current = next;
    setDoc(next);
  }, [activeVaultFile?.displayName]);

  // Sync initial selectedId cleanly with actual first object id of mounted doc
  useEffect(() => {
    setSelectedIds((prev) => {
      const valid = prev.filter((id) => doc.objects.some((o) => o.id === id));
      if (valid.length > 0) return valid;
      const firstText = doc.objects.find((o) => o.kind === 'text') ?? doc.objects[0];
      return firstText ? [firstText.id] : [];
    });
    // Only on first mount to align initial state with created doc IDs
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const primarySelectedId = selectedIds[0] ?? null;
  const selectedObj = useMemo(
    () => (primarySelectedId ? doc.objects.find((o) => o.id === primarySelectedId) ?? null : null),
    [doc.objects, primarySelectedId]
  );
  const selectedObjects = useMemo(
    () => doc.objects.filter((o) => selectedIds.includes(o.id)),
    [doc.objects, selectedIds]
  );
  const hasGroupedSelection = useMemo(
    () => selectedObjects.some((o) => Boolean(o.groupId)),
    [selectedObjects]
  );
  const isSingleCompleteGroup = useMemo(() => {
    if (selectedObjects.length < 2) return false;
    const gid = selectedObjects[0]?.groupId;
    if (!gid) return false;
    return selectedObjects.every((o) => o.groupId === gid);
  }, [selectedObjects]);
  const canGroupSelection = selectedObjects.length >= 2 && !isSingleCompleteGroup;
  const exportFrameMeta = useMemo(() => {
    const labels: Record<ExportResolutionId, string> = {
      hd: '1080p HD',
      '2k': '2K Studio',
      '4k': '4K Ultra',
      '4k-square': '4K Square',
      '4k-portrait': '4K Portrait',
      'viewport-3x': '3× Viewport',
      'social-avatar': '1:1 Avatar',
      'social-banner': '16:9 Banner',
      'social-reel': '9:16 Reel',
      'social-post': '4:5 Post',
      'app-icon': 'App Icon',
    };
    const dims = engineRef.current?.getExportDimensions(exportResolution) ?? {
      width: 3840,
      height: 2160,
    };
    const aspect = Math.max(0.2, dims.width / Math.max(1, dims.height));
    const padX = Math.min(72, stageSize.width * 0.08);
    const padY = Math.min(88, stageSize.height * 0.14);
    const availW = Math.max(120, stageSize.width - padX * 2);
    const availH = Math.max(120, stageSize.height - padY * 2);
    let boxW = availW;
    let boxH = boxW / aspect;
    if (boxH > availH) {
      boxH = availH;
      boxW = boxH * aspect;
    }
    return {
      label: labels[exportResolution] ?? exportResolution,
      width: dims.width,
      height: dims.height,
      boxW: Math.round(boxW),
      boxH: Math.round(boxH),
      isAppIcon: exportResolution === 'app-icon',
    };
  }, [exportResolution, stageSize.height, stageSize.width]);
  const inlineEditingObj = useMemo(
    () => (inlineTextEdit ? doc.objects.find((o) => o.id === inlineTextEdit.objectId) ?? null : null),
    [doc.objects, inlineTextEdit]
  );
  const hasSceneMotion = useMemo(
    () => doc.objects.some((o) => o.visible && o.motion && o.motion !== 'none'),
    [doc.objects]
  );

  // Clean, StrictMode-safe history commit (never calls setHistory inside setDoc updater!)
  const commitDoc = useCallback(
    (updater: (prev: Scene3DDocument) => Scene3DDocument, coalesce = false) => {
      const prev = docRef.current;
      const next = updater(prev);
      if (next === prev) return;
      const now = Date.now();
      if (!coalesce || now - lastHistoryAtRef.current > 450) {
        setHistory((h) => [...h.slice(-(MAX_HISTORY - 1)), prev]);
        setFuture([]);
        lastHistoryAtRef.current = now;
      }
      docRef.current = next;
      setDoc(next);
      scheduleVaultAutoSave();
    },
    [scheduleVaultAutoSave]
  );

  const updateObjectsByIds = useCallback(
    (ids: string[], patch: Partial<SceneObject3D>, coalesce = true) => {
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      commitDoc(
        (prev) => ({
          ...prev,
          objects: prev.objects.map((o) => (idSet.has(o.id) ? { ...o, ...patch } : o)),
        }),
        coalesce
      );
    },
    [commitDoc]
  );

  const updateSelected = useCallback(
    (patch: Partial<SceneObject3D>, coalesce = true) => {
      updateObjectsByIds(selectedIdsRef.current, patch, coalesce);
    },
    [updateObjectsByIds]
  );

  const updateEnv = useCallback(
    (patch: Partial<SceneEnvConfig>) => {
      commitDoc((prev) => ({ ...prev, env: { ...prev.env, ...patch } }), false);
    },
    [commitDoc]
  );

  const handleUndo = useCallback(() => {
    setHistory((h) => {
      if (h.length === 0) return h;
      const prevDoc = h[h.length - 1];
      setFuture((f) => [docRef.current, ...f.slice(0, MAX_HISTORY - 1)]);
      docRef.current = prevDoc;
      setDoc(prevDoc);
      return h.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setFuture((f) => {
      if (f.length === 0) return f;
      const nextDoc = f[0];
      setHistory((h) => [...h.slice(-(MAX_HISTORY - 1)), docRef.current]);
      docRef.current = nextDoc;
      setDoc(nextDoc);
      return f.slice(1);
    });
  }, []);

  const flushInlineTextDraft = useCallback(
    (objectId: string, val: string, immediate = false) => {
      if (inlineSyncTimerRef.current !== null) {
        window.clearTimeout(inlineSyncTimerRef.current);
        inlineSyncTimerRef.current = null;
      }
      const apply = () => {
        const firstLine = val.split('\n')[0]?.trim() || '3D';
        updateObjectsByIds(
          [objectId],
          { text: val, name: `Text "${firstLine.slice(0, 18)}"` },
          true
        );
      };
      if (immediate) apply();
      else inlineSyncTimerRef.current = window.setTimeout(apply, 35);
    },
    [updateObjectsByIds]
  );

  const closeInlineTextEditor = useCallback(() => {
    if (inlineTextEdit) {
      flushInlineTextDraft(inlineTextEdit.objectId, inlineDraft, true);
    }
    setInlineTextEdit(null);
  }, [flushInlineTextDraft, inlineDraft, inlineTextEdit]);

  const openInlineTextEditorFor = useCallback((objectId: string, screenPt?: { x: number; y: number }) => {
    const target = docRef.current.objects.find((o) => o.id === objectId);
    const currentText = target?.text ?? '';
    const stageW = stageRef.current?.clientWidth ?? 800;
    const stageH = stageRef.current?.clientHeight ?? 520;
    const projected = screenPt ?? engineRef.current?.getObjectTopScreenPos(objectId) ?? {
      x: stageW * 0.5,
      y: stageH * 0.36,
    };
    setSelectedIds([objectId]);
    setInlineDraft(currentText);
    setInlineMultiline(currentText.includes('\n'));
    setInlineTextEdit({
      objectId,
      x: Math.max(125, Math.min(stageW - 125, projected.x)),
      y: Math.max(92, Math.min(stageH - 64, projected.y)),
    });
    window.setTimeout(() => {
      const el = currentText.includes('\n') ? inlineTextAreaRef.current : inlineInputRef.current;
      if (el) {
        el.focus();
        el.select();
      }
    }, 16);
  }, []);

  const getSmartInsertOrigin = useCallback(
    (extraGap = 1.65): [number, number, number] => {
      if (docRef.current.objects.length === 0) return [0, 0.95, 0];
      const bounds = engineRef.current?.getSceneWorldBounds();
      if (!bounds) return [0, 0.95, 0];
      const x = Number(Math.min(5.5, bounds.maxX + extraGap).toFixed(2));
      return [x, 0.95, 0];
    },
    []
  );

  const handleAddObject = useCallback(
    (obj: SceneObject3D, autoEditText = false, keepExactPosition = false) => {
      let placed = obj;
      if (!keepExactPosition && docRef.current.objects.length > 0) {
        const origin = getSmartInsertOrigin(1.45);
        placed = {
          ...obj,
          position: [origin[0], obj.position[1], obj.position[2]],
        };
      }
      commitDoc((prev) => ({ ...prev, objects: [...prev.objects, placed] }), false);
      setSelectedIds([placed.id]);
      setToolMode('select');
      if (!isNarrowStage) setInspectorOpen(true);
      if (autoEditText && placed.kind === 'text') {
        window.setTimeout(() => openInlineTextEditorFor(placed.id), 32);
      }
    },
    [commitDoc, getSmartInsertOrigin, isNarrowStage, openInlineTextEditorFor]
  );

  const handleAddLabelBadge = useCallback(
    (origin?: [number, number, number]) => {
      const pos = origin ?? getSmartInsertOrigin(2.2);
      const combo = createLabelBadgeCombo('BRAND', [pos[0], 1.15, pos[2]]);
      commitDoc((prev) => ({ ...prev, objects: [...prev.objects, ...combo] }), false);
      const textObj = combo[0];
      setSelectedIds(combo.map((o) => o.id));
      setToolMode('select');
      window.setTimeout(() => {
        engineRef.current?.focusObjects(combo.map((o) => o.id));
        openInlineTextEditorFor(textObj.id);
      }, 40);
    },
    [commitDoc, getSmartInsertOrigin, openInlineTextEditorFor]
  );

  const handleApplyTemplate = useCallback(
    (tpl: Scene3DTemplate, modeOverride?: 'add' | 'replace') => {
      const mode = modeOverride ?? templateInsertMode;
      const built = tpl.build();
      setInlineTextEdit(null);

      // If canvas is empty OR explicit replace requested -> load cleanly as scene
      if (mode === 'replace' || docRef.current.objects.length === 0) {
        commitDoc(() => built, false);
        const firstText = built.objects.find((o) => o.kind === 'text') ?? built.objects[0];
        setSelectedIds(firstText ? [firstText.id] : []);
        if (tpl.camera) {
          setCameraView(tpl.camera);
          engineRef.current?.setCameraView(tpl.camera);
        }
        if (isNarrowStage) setLeftDrawer('none');
        return;
      }

      // Non-destructive ADD TO CANVAS: keep existing work, offset beside existing scene & select inserted group!
      const bounds = engineRef.current?.getSceneWorldBounds();
      const offsetX = bounds ? Number((bounds.maxX + 2.65).toFixed(2)) : 2.6;
      const inserted = offsetObjectsForInsert(built.objects, offsetX, 0);
      const insertedIds = inserted.map((o) => o.id);
      commitDoc(
        (prev) => ({
          ...prev,
          objects: [...prev.objects, ...inserted],
        }),
        false
      );
      setSelectedIds(insertedIds);
      setToolMode('translate');
      window.setTimeout(() => engineRef.current?.focusObjects(insertedIds), 35);
      onNotify?.(
        `Added "${tpl.name}"`,
        'Inserted beside your project. Drag the gizmo to move it together, or Ctrl+Z to undo.',
        'info'
      );
      if (isNarrowStage) setLeftDrawer('none');
    },
    [commitDoc, isNarrowStage, onNotify, templateInsertMode]
  );

  const handleApplyStyleLook = useCallback(
    (look: StyleLookTemplate) => {
      if (docRef.current.objects.length === 0) {
        onNotify?.('No objects yet', 'Add a logo, text, or shape first to apply a Style Template.', 'info');
        return;
      }
      const effectiveScope =
        styleLookScope === 'selected' && selectedIdsRef.current.length > 0 ? 'selected' : 'all';
      commitDoc(
        (prev) =>
          applyStyleLookToScene(prev, look, {
            scope: effectiveScope,
            selectedIds: selectedIdsRef.current,
            includeStage: styleLookIncludeStage,
            keepShape: styleLookKeepShape,
          }),
        false
      );
      setActiveStyleLookId(look.id);
    },
    [commitDoc, onNotify, styleLookIncludeStage, styleLookKeepShape, styleLookScope]
  );

  const handleApplySceneTemplateLook = useCallback(
    (tpl: Scene3DTemplate) => {
      if (docRef.current.objects.length === 0) {
        handleApplyTemplate(tpl, 'replace');
        return;
      }
      const effectiveScope =
        styleLookScope === 'selected' && selectedIdsRef.current.length > 0 ? 'selected' : 'all';
      commitDoc(
        (prev) =>
          applySceneTemplateLookToScene(prev, tpl, {
            scope: effectiveScope,
            selectedIds: selectedIdsRef.current,
            includeStage: styleLookIncludeStage,
            keepShape: styleLookKeepShape,
          }),
        false
      );
      setActiveStyleLookId(`tpl-look-${tpl.id}`);
      onNotify?.(
        `Applied "${tpl.name}" style`,
        'Transformed style, depth, bevel & lighting while keeping your design.',
        'info'
      );
    },
    [commitDoc, handleApplyTemplate, onNotify, styleLookIncludeStage, styleLookKeepShape, styleLookScope]
  );

  const handleDistributeX = useCallback(() => {
    const targets = docRef.current.objects.filter((o) => selectedIdsRef.current.includes(o.id));
    if (targets.length < 3) return;
    const sorted = [...targets].sort((a, b) => a.position[0] - b.position[0]);
    const minX = sorted[0].position[0];
    const maxX = sorted[sorted.length - 1].position[0];
    const span = maxX - minX;
    if (span < 0.05) return;
    const posMap = new Map<string, number>();
    sorted.forEach((o, i) => {
      posMap.set(o.id, Number((minX + (span * i) / (sorted.length - 1)).toFixed(2)));
    });
    commitDoc(
      (prev) => ({
        ...prev,
        objects: prev.objects.map((o) =>
          posMap.has(o.id)
            ? { ...o, position: [posMap.get(o.id)!, o.position[1], o.position[2]] }
            : o
        ),
      }),
      false
    );
  }, [commitDoc]);

  const handleDuplicateSelected = useCallback(() => {
    const targets = docRef.current.objects.filter((o) => selectedIdsRef.current.includes(o.id));
    if (targets.length === 0) return;
    const copies: SceneObject3D[] = targets.map((t) => ({
      ...t,
      id: next3DId(t.kind),
      name: `${t.name} Copy`,
      position: [
        Number((t.position[0] + 0.55).toFixed(2)),
        t.position[1],
        Number((t.position[2] + 0.25).toFixed(2)),
      ],
      rotation: [...t.rotation],
      scale: [...t.scale],
    }));
    commitDoc((prev) => ({ ...prev, objects: [...prev.objects, ...copies] }), false);
    setSelectedIds(copies.map((c) => c.id));
  }, [commitDoc]);

  const handleDeleteSelected = useCallback(() => {
    const ids = selectedIdsRef.current;
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    commitDoc(
      (prev) => ({
        ...prev,
        objects: prev.objects.filter((o) => !idSet.has(o.id)),
      }),
      false
    );
    setSelectedIds([]);
    setInlineTextEdit(null);
  }, [commitDoc]);

  const expandGroupIds = useCallback((id: string, bypassGroup = false): string[] => {
    const objs = docRef.current.objects;
    const clicked = objs.find((o) => o.id === id);
    if (!clicked || !clicked.groupId || bypassGroup) return [id];
    const members = objs
      .filter((o) => o.visible && !o.locked && o.groupId === clicked.groupId)
      .map((o) => o.id);
    return members.length > 0 ? members : [id];
  }, []);

  const handleGroupSelection = useCallback(() => {
    const ids = selectedIdsRef.current;
    if (ids.length < 2) return;
    const idSet = new Set(ids);
    const gid = `grp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
    commitDoc(
      (prev) => ({
        ...prev,
        objects: prev.objects.map((o) => (idSet.has(o.id) ? { ...o, groupId: gid } : o)),
      }),
      false
    );
    onNotify?.('Grouped', `${ids.length} objects linked. Alt+Click to pick a single part.`, 'info');
  }, [commitDoc, onNotify]);

  const handleUngroupSelection = useCallback(() => {
    const ids = selectedIdsRef.current;
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    const targetGroups = new Set<string>();
    for (const o of docRef.current.objects) {
      if (idSet.has(o.id) && o.groupId) targetGroups.add(o.groupId);
    }
    if (targetGroups.size === 0) return;
    commitDoc(
      (prev) => ({
        ...prev,
        objects: prev.objects.map((o) =>
          o.groupId && targetGroups.has(o.groupId) ? { ...o, groupId: undefined } : o
        ),
      }),
      false
    );
    onNotify?.('Ungrouped', 'Objects can now be selected individually.', 'info');
  }, [commitDoc, onNotify]);

  // Track Alt key globally so Alt+Click selects an individual member inside a group
  useEffect(() => {
    if (!isActive) return;
    const onDown = (e: KeyboardEvent) => {
      if (e.key === 'Alt') altKeyDownRef.current = true;
    };
    const onUp = (e: KeyboardEvent) => {
      if (e.key === 'Alt') altKeyDownRef.current = false;
    };
    const onBlur = () => {
      altKeyDownRef.current = false;
    };
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [isActive]);

  // Hydrate embedded custom fonts into browser document.fonts whenever a project loads or adds fonts
  useEffect(() => {
    const fonts = doc.customFonts;
    if (!fonts || fonts.length === 0 || typeof FontFace === 'undefined') return;
    let cancelled = false;
    const pending = fonts.filter((f) => !loadedFontFamiliesRef.current.has(f.family));
    if (pending.length === 0) return;

    void (async () => {
      let loadedAny = false;
      for (const f of pending) {
        try {
          const face = new FontFace(f.family, `url(${f.dataUrl})`);
          await face.load();
          if (cancelled) return;
          document.fonts.add(face);
          loadedFontFamiliesRef.current.add(f.family);
          loadedAny = true;
        } catch {
          // Ignore malformed font gracefully
        }
      }
      if (loadedAny && !cancelled && engineRef.current) {
        engineRef.current.invalidateTextGeometries();
        engineRef.current.syncScene(docRef.current.objects, docRef.current.env);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [doc.customFonts]);

  const handleUploadCustomFont = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      if (!/\.(ttf|otf|woff2?|TTF|OTF|WOFF2?)$/.test(file.name)) {
        onNotify?.('Unsupported font', 'Upload a .ttf, .otf, .woff, or .woff2 font file.', 'error');
        return;
      }
      if (file.size > 2_500_000) {
        onNotify?.('Font too large', 'Keep custom font files under 2.5 MB.', 'error');
        return;
      }
      const reader = new FileReader();
      reader.onload = async () => {
        const dataUrl = typeof reader.result === 'string' ? reader.result : '';
        if (!dataUrl.startsWith('data:')) return;
        const cleanLabel =
          file.name
            .replace(/\.(ttf|otf|woff2?)$/i, '')
            .replace(/[_-]+/g, ' ')
            .trim()
            .slice(0, 22) || 'Custom Font';
        const familySlug = cleanLabel.replace(/[^a-zA-Z0-9]/g, '').slice(0, 14) || 'Font';
        const family = `LuminaFont_${familySlug}_${Date.now().toString(36).slice(-4)}`;
        try {
          if (typeof FontFace !== 'undefined') {
            const face = new FontFace(family, `url(${dataUrl})`);
            await face.load();
            document.fonts.add(face);
            loadedFontFamiliesRef.current.add(family);
          }
          const newFont: CustomFontAsset = { family, name: cleanLabel, dataUrl };
          const activeSel = new Set(selectedIdsRef.current);
          commitDoc((prev) => {
            const existing = (prev.customFonts ?? []).filter((f) => f.name !== cleanLabel);
            const customFonts = [...existing, newFont].slice(-6);
            const objects = prev.objects.map((o) =>
              activeSel.has(o.id) && o.kind === 'text' ? { ...o, customFontFamily: family } : o
            );
            return { ...prev, customFonts, objects };
          }, false);
          engineRef.current?.invalidateTextGeometries();
          onNotify?.('Custom Font Loaded', `"${cleanLabel}" applied to 3D text.`, 'info');
        } catch {
          onNotify?.('Invalid font file', 'Browser could not parse this font file.', 'error');
        }
      };
      reader.readAsDataURL(file);
    },
    [commitDoc, onNotify]
  );

  const handleSitOnFloor = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      commitDoc(
        (prev) => ({
          ...prev,
          objects: prev.objects.map((o) => {
            if (!ids.includes(o.id)) return o;
            const newY = engineRef.current?.computeSitOnFloorY(o.id);
            if (newY === null || newY === undefined) return o;
            return { ...o, position: [o.position[0], newY, o.position[2]] };
          }),
        }),
        false
      );
    },
    [commitDoc]
  );

  const handleCopyStyle = useCallback(() => {
    if (!selectedObj) return;
    setCopiedStyle({
      color: selectedObj.color,
      gradientColor: selectedObj.gradientColor,
      gradientAngle: selectedObj.gradientAngle,
      sideColor: selectedObj.sideColor,
      sideFinish: selectedObj.sideFinish,
      bevelProfile: selectedObj.bevelProfile,
      finish: selectedObj.finish,
      metalness: selectedObj.metalness,
      roughness: selectedObj.roughness,
      clearcoat: selectedObj.clearcoat,
      iridescence: selectedObj.iridescence,
      emissiveIntensity: selectedObj.emissiveIntensity,
      brushed: selectedObj.brushed,
    });
    onNotify?.('Style copied', `Copied ${selectedObj.finish} material.`, 'info');
  }, [onNotify, selectedObj]);

  const handlePasteStyle = useCallback(() => {
    if (!copiedStyle || selectedIdsRef.current.length === 0) return;
    updateSelected(copiedStyle, false);
  }, [copiedStyle, updateSelected]);

  const handleAlignSelection = useCallback(
    (axis: 'x' | 'y' | 'z') => {
      const targets = docRef.current.objects.filter((o) => selectedIdsRef.current.includes(o.id));
      if (targets.length === 0) return;
      const idx = axis === 'x' ? 0 : axis === 'y' ? 1 : 2;
      const targetVal =
        targets.length === 1
          ? axis === 'y'
            ? 1.0
            : 0
          : Number(
              (targets.reduce((acc, o) => acc + o.position[idx], 0) / targets.length).toFixed(2)
            );
      commitDoc(
        (prev) => ({
          ...prev,
          objects: prev.objects.map((o) => {
            if (!selectedIdsRef.current.includes(o.id)) return o;
            const pos: [number, number, number] = [...o.position];
            pos[idx] = targetVal;
            return { ...o, position: pos };
          }),
        }),
        false
      );
    },
    [commitDoc]
  );

  const handleMirrorX = useCallback(() => {
    const targets = docRef.current.objects.filter((o) => selectedIdsRef.current.includes(o.id));
    if (targets.length === 0) return;
    if (targets.length === 1) {
      const t = targets[0];
      updateObjectsByIds(
        [t.id],
        {
          rotation: [t.rotation[0], Number((-t.rotation[1]).toFixed(1)), t.rotation[2]],
          position: [Number((-t.position[0]).toFixed(2)), t.position[1], t.position[2]],
        },
        false
      );
      return;
    }
    const centerX = targets.reduce((acc, o) => acc + o.position[0], 0) / targets.length;
    commitDoc(
      (prev) => ({
        ...prev,
        objects: prev.objects.map((o) =>
          selectedIdsRef.current.includes(o.id)
            ? {
                ...o,
                position: [
                  Number((centerX * 2 - o.position[0]).toFixed(2)),
                  o.position[1],
                  o.position[2],
                ],
              }
            : o
        ),
      }),
      false
    );
  }, [commitDoc, updateObjectsByIds]);

  const handleSpreadZ = useCallback(
    (factor: number) => {
      const targets = docRef.current.objects.filter((o) => selectedIdsRef.current.includes(o.id));
      if (targets.length < 2) return;
      const centerZ = targets.reduce((acc, o) => acc + o.position[2], 0) / targets.length;
      const sorted = [...targets].sort((a, b) => a.position[2] - b.position[2]);
      const allSameZ = sorted[sorted.length - 1].position[2] - sorted[0].position[2] < 0.04;
      const nextZMap = new Map<string, number>();
      if (allSameZ) {
        const step = factor > 1 ? 0.22 : 0.1;
        sorted.forEach((o, i) => {
          const offset = (i - (sorted.length - 1) / 2) * step;
          nextZMap.set(o.id, Number((centerZ + offset).toFixed(2)));
        });
      } else {
        sorted.forEach((o) => {
          nextZMap.set(o.id, Number((centerZ + (o.position[2] - centerZ) * factor).toFixed(2)));
        });
      }
      commitDoc(
        (prev) => ({
          ...prev,
          objects: prev.objects.map((o) =>
            nextZMap.has(o.id)
              ? { ...o, position: [o.position[0], o.position[1], nextZMap.get(o.id)!] }
              : o
          ),
        }),
        false
      );
    },
    [commitDoc]
  );

  // 1-Click Beginner-Friendly Auto-Arrange: Center Stage, Vertical Logo Stack, Horizontal Lockup, or Tidy Row/Grid
  const handleAutoLayout = useCallback(
    (mode: 'center' | 'stack' | 'row' | 'grid') => {
      const sel = selectedIdsRef.current;
      const allVisible = docRef.current.objects.filter((o) => o.visible && !o.locked);
      const targets =
        sel.length > 1
          ? allVisible.filter((o) => sel.includes(o.id))
          : allVisible.length > 0
            ? allVisible
            : [];
      if (targets.length === 0) return;

      const targetIds = new Set(targets.map((o) => o.id));
      const nextPos = new Map<string, [number, number, number]>();
      const nextRot = new Map<string, [number, number, number]>();

      if (mode === 'center') {
        const avgX = targets.reduce((acc, o) => acc + o.position[0], 0) / targets.length;
        const avgZ = targets.reduce((acc, o) => acc + o.position[2], 0) / targets.length;
        const minY = Math.min(...targets.map((o) => o.position[1]));
        const shiftY = minY < 0.55 ? 0.68 - minY : 0;
        targets.forEach((o) => {
          nextPos.set(o.id, [
            Number((o.position[0] - avgX).toFixed(2)),
            Number((o.position[1] + shiftY).toFixed(2)),
            Number((o.position[2] - avgZ).toFixed(2)),
          ]);
        });
      } else if (mode === 'stack') {
        // Put emblems/icons/shapes cleanly above text like a pro logo lockup
        const icons = targets.filter((o) => o.kind !== 'text');
        const texts = targets.filter((o) => o.kind === 'text');
        const ordered = [...texts, ...icons]; // bottom-to-top
        ordered.forEach((o, i) => {
          const y = Number((0.72 + i * 1.28).toFixed(2));
          nextPos.set(o.id, [0, y, Number((i * 0.04).toFixed(2))]);
          nextRot.set(o.id, [0, 0, 0]);
        });
      } else if (mode === 'row') {
        // Icon left of text, clean horizontal brand lockup
        const icons = targets.filter((o) => o.kind !== 'text');
        const texts = targets.filter((o) => o.kind === 'text');
        const ordered = [...icons, ...texts];
        const spacing = ordered.length === 2 ? 2.35 : 2.1;
        const startX = -((ordered.length - 1) * spacing) / 2;
        ordered.forEach((o, i) => {
          nextPos.set(o.id, [Number((startX + i * spacing).toFixed(2)), 0.95, 0]);
          nextRot.set(o.id, [0, 0, 0]);
        });
      } else if (mode === 'grid') {
        const cols = Math.max(2, Math.ceil(Math.sqrt(targets.length)));
        const spacingX = 2.25;
        const spacingY = 1.65;
        const rows = Math.ceil(targets.length / cols);
        targets.forEach((o, i) => {
          const col = i % cols;
          const row = Math.floor(i / cols);
          const x = (col - (cols - 1) / 2) * spacingX;
          const y = 0.8 + (rows - 1 - row) * spacingY;
          nextPos.set(o.id, [Number(x.toFixed(2)), Number(y.toFixed(2)), 0]);
          nextRot.set(o.id, [0, 0, 0]);
        });
      }

      commitDoc(
        (prev) => ({
          ...prev,
          objects: prev.objects.map((o) =>
            targetIds.has(o.id)
              ? {
                  ...o,
                  position: nextPos.get(o.id) ?? o.position,
                  rotation: nextRot.get(o.id) ?? o.rotation,
                }
              : o
          ),
        }),
        false
      );
      window.requestAnimationFrame(() => engineRef.current?.focusObject(null));
      const labels = {
        center: 'Centered on stage',
        stack: 'Stacked logo lockup',
        row: 'Side-by-side lockup',
        grid: 'Arranged in tidy grid',
      };
      setGizmoHud(labels[mode]);
      window.setTimeout(() => setGizmoHud(null), 1100);
    },
    [commitDoc]
  );

  // 1-Click Designer Color Harmony cycler for effortless pro palettes
  const handleCycleColorHarmony = useCallback(() => {
    if (selectedIdsRef.current.length === 0) return;
    const h = SMART_COLOR_HARMONIES[harmonyIndexRef.current % SMART_COLOR_HARMONIES.length];
    harmonyIndexRef.current += 1;
    const fp = FINISH_PRESETS[h.finish];
    updateSelected(
      {
        color: h.color,
        gradientColor: h.gradientColor,
        gradientAngle: h.gradientAngle,
        sideColor: h.sideColor,
        finish: h.finish,
        metalness: fp.metalness,
        roughness: fp.roughness,
        clearcoat: fp.clearcoat,
        iridescence: fp.iridescence,
        emissiveIntensity: fp.emissiveIntensity,
      },
      false
    );
    setGizmoHud(`Palette · ${h.name}`);
    window.setTimeout(() => setGizmoHud(null), 1100);
  }, [updateSelected]);

  // 1-Click Editable Logo Lockup (Icon + 3D Text)
  const handleAddLogoLockup = useCallback(() => {
    const emblem = createEmblemObject('prism', 'Logo Icon');
    emblem.position = [0, 2.02, 0.06];
    emblem.scale = [0.95, 0.95, 1];
    emblem.color = '#2563EB';
    emblem.sideColor = '#60A5FA';
    const wordmark = createTextObject('BRAND', 0.72);
    wordmark.name = 'Brand Name';
    wordmark.color = '#0F172A';
    wordmark.sideColor = '#2563EB';
    const shifted = offsetObjectsForInsert([wordmark, emblem], docRef.current.objects.length);
    commitDoc((prev) => ({ ...prev, objects: [...prev.objects, ...shifted] }), false);
    setSelectedIds(shifted.map((o) => o.id));
    setInspectorOpen(true);
    setInspectorTab('style');
    setGizmoHud('Added Logo Lockup');
    window.setTimeout(() => setGizmoHud(null), 1100);
  }, [commitDoc]);

  const applyTransformSnapshots = useCallback(
    (updates: ObjectTransformSnapshot[], coalesce = false) => {
      if (updates.length === 0) return;
      const byId = new Map(updates.map((u) => [u.id, u]));
      commitDoc(
        (prev) => ({
          ...prev,
          objects: prev.objects.map((o) => {
            const u = byId.get(o.id);
            return u
              ? { ...o, position: u.position, rotation: u.rotation, scale: u.scale }
              : o;
          }),
        }),
        coalesce
      );
    },
    [commitDoc]
  );

  const handleDepthStack = useCallback(
    (direction: 'front' | 'back') => {
      const updates =
        engineRef.current?.computeDepthStackZ(selectedIdsRef.current, direction) ?? [];
      applyTransformSnapshots(updates, false);
    },
    [applyTransformSnapshots]
  );

  const handleNudgeDepth = useCallback(
    (delta: number, coalesce = true) => {
      const updates =
        engineRef.current?.computeNudgeDepth(
          selectedIdsRef.current,
          delta,
          gizmoSpaceRef.current === 'local'
        ) ?? [];
      applyTransformSnapshots(updates, coalesce);
    },
    [applyTransformSnapshots]
  );

  const handleCameraNudge = useCallback(
    (dir: 'left' | 'right' | 'up' | 'down' | 'front' | 'back', step?: number, coalesce = false) => {
      const s = step ?? (docRef.current.env.snapToGrid ? 0.25 : 0.2);
      const updates =
        engineRef.current?.computeCameraNudge(selectedIdsRef.current, dir, s) ?? [];
      applyTransformSnapshots(updates, coalesce);
    },
    [applyTransformSnapshots]
  );

  const handleApplyQuickCreate = useCallback(
    (built: Scene3DDocument, mode: 'insert' | 'replace') => {
      setInlineTextEdit(null);
      if (mode === 'replace' || docRef.current.objects.length === 0) {
        commitDoc(() => built, false);
        const ids = built.objects.map((o) => o.id);
        setSelectedIds(ids.length > 0 ? [ids[0]] : []);
        setCameraView('hero');
        engineRef.current?.setCameraView('hero');
        return;
      }
      const bounds = engineRef.current?.getSceneWorldBounds();
      const offsetX = bounds ? Number((bounds.maxX + 2.4).toFixed(2)) : 0;
      const inserted = offsetObjectsForInsert(built.objects, offsetX, 0);
      const insertedIds = inserted.map((o) => o.id);
      commitDoc(
        (prev) => ({
          ...prev,
          objects: [...prev.objects, ...inserted],
        }),
        false
      );
      setSelectedIds(insertedIds);
      setToolMode('translate');
      window.setTimeout(() => engineRef.current?.focusObjects(insertedIds), 35);
    },
    [commitDoc]
  );

  const handleScaleDelta = useCallback(
    (factor: number) => {
      const ids = selectedIdsRef.current;
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      commitDoc(
        (prev) => ({
          ...prev,
          objects: prev.objects.map((o) =>
            idSet.has(o.id)
              ? {
                  ...o,
                  scale: [
                    Number(Math.max(0.15, Math.min(6, o.scale[0] * factor)).toFixed(2)),
                    Number(Math.max(0.15, Math.min(6, o.scale[1] * factor)).toFixed(2)),
                    Number(Math.max(0.15, Math.min(6, o.scale[2] * factor)).toFixed(2)),
                  ],
                }
              : o
          ),
        }),
        false
      );
    },
    [commitDoc]
  );

  const computeMenuPosition = useCallback(
    (menu: 'canvas' | 'export' | 'shapes' | 'emblems') => {
      const anchor =
        menu === 'canvas'
          ? menuBtnRef.current
          : menu === 'export'
            ? exportBtnRef.current
            : menu === 'shapes'
              ? shapesBtnRef.current
              : emblemsBtnRef.current;
      if (!anchor) return null;
      const rect = anchor.getBoundingClientRect();
      const popW =
        menu === 'emblems' ? 284 : menu === 'shapes' ? 262 : menu === 'export' ? 268 : 228;
      const desiredLeft =
        menu === 'export'
          ? rect.right - popW
          : menu === 'canvas'
            ? rect.left
            : rect.left + rect.width / 2 - popW / 2;
      return {
        top: Math.max(8, Math.round(rect.bottom + 8)),
        left: Math.round(Math.max(8, Math.min(window.innerWidth - popW - 8, desiredLeft))),
      };
    },
    []
  );

  const togglePopoverMenu = useCallback(
    (menu: 'canvas' | 'export' | 'shapes' | 'emblems') => {
      setContextMenu(null);
      setOpenMenu((prev) => {
        if (prev === menu) {
          setMenuPos(null);
          return null;
        }
        const pos = computeMenuPosition(menu);
        setMenuPos(pos);
        return menu;
      });
    },
    [computeMenuPosition]
  );

  const handleRotateDelta = useCallback(
    (deltaDeg: [number, number, number]) => {
      const updates =
        engineRef.current?.computeRotateSelection(selectedIdsRef.current, deltaDeg) ?? [];
      applyTransformSnapshots(updates, false);
    },
    [applyTransformSnapshots]
  );

  const handleToggleLight = useCallback(
    (targetIds?: string[]) => {
      const ids = targetIds ?? selectedIdsRef.current;
      if (ids.length === 0) return;
      const targets = docRef.current.objects.filter((o) => ids.includes(o.id));
      const anyOn = targets.some((o) => Boolean(o.lightOn));
      const nextOn = !anyOn;
      updateObjectsByIds(
        ids,
        nextOn
          ? { lightOn: true, lightIntensity: targets[0]?.lightIntensity ?? 3.4, lightRadius: 12 }
          : { lightOn: false },
        false
      );
    },
    [updateObjectsByIds]
  );

  const handleTurnBlobIntoIcon = useCallback(
    (emblemId: string, mode: 'convert' | 'mount') => {
      const target = docRef.current.objects.find((o) => o.id === selectedIdsRef.current[0]);
      const em = STUDIO3D_EMBLEMS.find((e) => e.id === emblemId);
      if (!target || !em) return;

      if (mode === 'convert') {
        updateObjectsByIds(
          [target.id],
          {
            kind: 'emblem',
            emblemId: em.id,
            shape: undefined,
            customSvg: undefined,
            name: em.label,
            depth: target.depth ?? 0.32,
            bevelThickness: target.bevelThickness ?? 0.045,
            bevelSize: target.bevelSize ?? 0.028,
            bevelSegments: target.bevelSegments ?? 4,
            ...(em.defaultLight
              ? { lightOn: true, lightIntensity: target.lightIntensity ?? 3.4, lightRadius: 12 }
              : {}),
          },
          false
        );
        return;
      }

      // Mount icon cleanly onto the front of the 3D Blob badge!
      const isLightIcon = Boolean(em.defaultLight);
      const mounted = createObject3D({
        kind: 'emblem',
        emblemId: em.id,
        name: em.label,
        color: isLightIcon ? em.defaultColor ?? '#FBBF24' : '#F8FAFC',
        sideColor: target.color,
        finish: isLightIcon ? 'gloss' : 'ceramic',
        lightOn: isLightIcon ? true : undefined,
        lightIntensity: isLightIcon ? 3.2 : undefined,
        lightRadius: isLightIcon ? 12 : undefined,
        position: [
          target.position[0],
          target.position[1],
          Number((target.position[2] + Math.max(0.55, target.scale[2] * 0.74)).toFixed(2)),
        ],
        rotation: [...target.rotation],
        scale: [
          Number((target.scale[0] * 0.62).toFixed(2)),
          Number((target.scale[1] * 0.62).toFixed(2)),
          1,
        ],
        depth: 0.22,
      });
      commitDoc((prev) => ({ ...prev, objects: [...prev.objects, mounted] }), false);
      setSelectedIds([mounted.id]);
    },
    [commitDoc, updateObjectsByIds]
  );

  const handleWrapIconInBlob = useCallback(() => {
    const target = docRef.current.objects.find((o) => o.id === selectedIdsRef.current[0]);
    if (!target) return;
    const blobBg = createObject3D({
      kind: 'shape',
      shape: 'blob',
      name: 'Blob Badge',
      color: target.color === '#F8FAFC' ? '#7C3AED' : '#1E293B',
      finish: 'pearl',
      blobMorph: 0.26,
      blobSeed: Math.floor(Math.random() * 80) + 5,
      position: [
        target.position[0],
        target.position[1],
        Number((target.position[2] - 0.56).toFixed(2)),
      ],
      rotation: [...target.rotation],
      scale: [
        Number((target.scale[0] * 1.25).toFixed(2)),
        Number((target.scale[1] * 1.22).toFixed(2)),
        0.58,
      ],
    });
    commitDoc((prev) => ({ ...prev, objects: [...prev.objects, blobBg] }), false);
    setSelectedIds([blobBg.id, target.id]);
  }, [commitDoc]);

  // Track responsive stage width & height so panels, toolbars, and popovers adapt smoothly
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    let rafId = 0;
    const ro = new ResizeObserver((entries) => {
      const cr = entries[0]?.contentRect;
      if (!cr) return;
      const w = Math.round(cr.width);
      const h = Math.round(cr.height);
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        setStageSize((prev) =>
          Math.abs(prev.width - w) < 2 && Math.abs(prev.height - h) < 2 ? prev : { width: w, height: h }
        );
      });
    });
    ro.observe(el);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, []);

  // Mount Three.js engine ONLY while tab is active (0 WebGL/GPU cost on other tabs)
  useEffect(() => {
    if (!isActive) return;
    const mount = canvasMountRef.current;
    if (!mount) return;

    const engine = new Lumina3DCanvasEngine(mount, {
      onSelectObject: (id, additive) => {
        setContextMenu(null);
        setInlineTextEdit(null);
        if (!id) {
          if (!additive) setSelectedIds([]);
          return;
        }
        const targetIds = expandGroupIds(id, altKeyDownRef.current);
        setSelectedIds((prev) => {
          if (!additive) return targetIds;
          const allSelected = targetIds.every((tid) => prev.includes(tid));
          if (allSelected) {
            const removeSet = new Set(targetIds);
            return prev.filter((x) => !removeSet.has(x));
          }
          const merged = new Set([...prev, ...targetIds]);
          return Array.from(merged);
        });
      },
      onDoubleClickObject: (id, screenPos) => {
        const obj = docRef.current.objects.find((o) => o.id === id);
        if (obj?.kind === 'text') {
          openInlineTextEditorFor(id, screenPos);
        } else {
          engine.focusObject(id);
        }
      },
      onDoubleClickEmpty: (worldPos, screenPos) => {
        // Double-clicking on the table/grid drops 3D Text right at that exact spot!
        const textObj = createTextObject('LABEL', worldPos[1], worldPos);
        commitDoc((prev) => ({ ...prev, objects: [...prev.objects, textObj] }), false);
        setSelectedIds([textObj.id]);
        setToolMode('select');
        window.setTimeout(() => openInlineTextEditorFor(textObj.id, screenPos), 24);
      },
      onContextMenuObject: (id, clientX, clientY) => {
        setOpenMenu(null);
        setInlineTextEdit(null);
        if (id && !selectedIdsRef.current.includes(id)) {
          setSelectedIds(expandGroupIds(id, altKeyDownRef.current));
        }
        setContextMenu({ objectId: id, clientX, clientY });
      },
      onTransformCommit: (id, tr) => {
        commitDoc(
          (prev) => ({
            ...prev,
            objects: prev.objects.map((o) =>
              o.id === id
                ? { ...o, position: tr.position, rotation: tr.rotation, scale: tr.scale }
                : o
            ),
          }),
          false
        );
      },
      onMultiTransformCommit: (updates: ObjectTransformSnapshot[]) => {
        const byId = new Map(updates.map((u) => [u.id, u]));
        commitDoc(
          (prev) => ({
            ...prev,
            objects: prev.objects.map((o) => {
              const u = byId.get(o.id);
              return u
                ? { ...o, position: u.position, rotation: u.rotation, scale: u.scale }
                : o;
            }),
          }),
          false
        );
      },
      onSelectionScreenChange: (anchor) => {
        setSelectionAnchor(anchor);
      },
      onGizmoHudChange: (label) => {
        setGizmoHud(label);
      },
      onCameraOrientationChange: (yaw, pitch) => {
        setCameraOrient({ yaw, pitch });
      },
      onWheelDepthNudge: (deltaZ) => {
        handleNudgeDepth(deltaZ, true);
      },
      onContextLost: () => setContextLost(true),
      onContextRestored: () => {
        setContextLost(false);
        engine.setTheme(isDark);
        engine.syncScene(docRef.current.objects, docRef.current.env);
      },
    });
    engineRef.current = engine;
    engine.setTheme(isDark);
    engine.syncScene(docRef.current.objects, docRef.current.env);
    engine.setToolMode(toolMode);
    engine.setGizmoSpace(gizmoSpace);
    engine.setSelectedObjects(selectedIdsRef.current);

    return () => {
      if (inlineSyncTimerRef.current !== null) {
        window.clearTimeout(inlineSyncTimerRef.current);
      }
      engine.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActive]);

  useEffect(() => {
    engineRef.current?.setTheme(isDark);
  }, [isDark, isActive]);

  useEffect(() => {
    if (!isActive) return;
    engineRef.current?.syncScene(doc.objects, doc.env);
  }, [doc.objects, doc.env, isActive]);

  useEffect(() => {
    if (!isActive) return;
    engineRef.current?.setToolMode(toolMode);
  }, [toolMode, isActive]);

  useEffect(() => {
    if (!isActive) return;
    engineRef.current?.setGizmoSpace(gizmoSpace);
  }, [gizmoSpace, isActive]);

  useEffect(() => {
    if (!isActive) return;
    engineRef.current?.setPhotoCompareOriginal(null);
    engineRef.current?.setSelectedObjects(selectedIds);
  }, [selectedIds, isActive]);

  // Keep open popover aligned on viewport resize (without first-paint jump)
  useLayoutEffect(() => {
    if (!openMenu) return;
    const syncPos = () => {
      const pos = computeMenuPosition(openMenu);
      if (pos) setMenuPos(pos);
    };
    syncPos();
    window.addEventListener('resize', syncPos);
    return () => window.removeEventListener('resize', syncPos);
  }, [openMenu, computeMenuPosition]);

  // Close popovers & context menu on outside pointerdown or Escape
  useEffect(() => {
    if (!openMenu && !contextMenu) return;

    const onDown = (e: PointerEvent) => {
      const t = e.target as Node | null;
      if (
        popoverRef.current?.contains(t) ||
        contextMenuRef.current?.contains(t) ||
        menuBtnRef.current?.contains(t) ||
        exportBtnRef.current?.contains(t) ||
        shapesBtnRef.current?.contains(t) ||
        emblemsBtnRef.current?.contains(t)
      ) {
        return;
      }
      setOpenMenu(null);
      setContextMenu(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenMenu(null);
        setContextMenu(null);
      }
    };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [openMenu, contextMenu]);

  // Scoped Lumina Draw-style keyboard shortcuts + arrow-key nudging
  useEffect(() => {
    if (!isActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;

      const mod = e.metaKey || e.ctrlKey;
      const k = e.key.toLowerCase();

      if (mod && k === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
        return;
      }
      if ((mod && k === 'y') || (mod && e.shiftKey && k === 'z')) {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (mod && k === 's') {
        e.preventDefault();
        void handleSaveToVaultNow();
        return;
      }
      if (mod && k === 'a') {
        e.preventDefault();
        setSelectedIds(docRef.current.objects.filter((o) => o.visible).map((o) => o.id));
        return;
      }
      if (mod && k === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((v) => !v);
        return;
      }
      if (mod && k === 'd' && selectedIdsRef.current.length > 0) {
        e.preventDefault();
        handleDuplicateSelected();
        return;
      }
      if (mod && k === 'g' && !e.shiftKey && selectedIdsRef.current.length >= 2) {
        e.preventDefault();
        handleGroupSelection();
        return;
      }
      if (mod && e.shiftKey && k === 'g' && selectedIdsRef.current.length > 0) {
        e.preventDefault();
        handleUngroupSelection();
        return;
      }
      if (e.altKey && k === 'c') {
        e.preventDefault();
        handleCopyStyle();
        return;
      }
      if (e.altKey && k === 'v') {
        e.preventDefault();
        handlePasteStyle();
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedIdsRef.current.length > 0) {
        e.preventDefault();
        handleDeleteSelected();
        return;
      }
      if (mod || e.altKey) return;

      if (e.key === '?' || (e.shiftKey && e.key === '/')) {
        e.preventDefault();
        setShortcutsOpen((v) => !v);
        return;
      }
      if (e.key === '/' && !e.shiftKey) {
        e.preventDefault();
        setCommandPaletteOpen(true);
        return;
      }
      if (e.shiftKey && k === 'm') {
        e.preventDefault();
        setViewCubeOpen((v) => !v);
        return;
      }

      // Camera-relative arrow-key nudging (Left/Right/Up/Down on screen; Shift+Up/Down = Push Back/Front!)
      if (
        selectedIdsRef.current.length > 0 &&
        ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)
      ) {
        e.preventDefault();
        const step = docRef.current.env.snapToGrid ? 0.25 : 0.15;
        let dir: 'left' | 'right' | 'up' | 'down' | 'front' | 'back' = 'right';
        if (e.key === 'ArrowLeft') dir = 'left';
        else if (e.key === 'ArrowRight') dir = 'right';
        else if (e.key === 'ArrowUp') dir = e.shiftKey ? 'back' : 'up';
        else if (e.key === 'ArrowDown') dir = e.shiftKey ? 'front' : 'down';
        handleCameraNudge(dir, step, true);
        return;
      }

      if (e.key === 'Enter' && selectedIdsRef.current.length === 1) {
        const obj = docRef.current.objects.find((o) => o.id === selectedIdsRef.current[0]);
        if (obj?.kind === 'text') {
          e.preventDefault();
          openInlineTextEditorFor(obj.id);
          return;
        }
      }

      if (k === 'v') {
        e.preventDefault();
        setToolMode('select');
      } else if (k === 'h') {
        e.preventDefault();
        setToolMode('orbit');
      } else if (k === 'g') {
        e.preventDefault();
        setToolMode('translate');
      } else if (k === 'r') {
        e.preventDefault();
        setToolMode('rotate');
      } else if (k === 's') {
        e.preventDefault();
        setToolMode('scale');
      } else if (k === 'q' && selectedIdsRef.current.length > 0) {
        e.preventDefault();
        handleRotateDelta([0, -15, 0]);
      } else if (k === 'e' && selectedIdsRef.current.length > 0) {
        e.preventDefault();
        handleRotateDelta([0, 15, 0]);
      } else if (e.key === '[' && selectedIdsRef.current.length > 0) {
        e.preventDefault();
        if (e.shiftKey) handleDepthStack('back');
        else handleNudgeDepth(-0.15, true);
      } else if (e.key === ']' && selectedIdsRef.current.length > 0) {
        e.preventDefault();
        if (e.shiftKey) handleDepthStack('front');
        else handleNudgeDepth(0.15, true);
      } else if (k === 'l') {
        e.preventDefault();
        setGizmoSpace((sp) => (sp === 'world' ? 'local' : 'world'));
      } else if (k === 'i') {
        e.preventDefault();
        setInspectorOpen((v) => !v);
      } else if (k === 'f') {
        e.preventDefault();
        engineRef.current?.focusObject(selectedIdsRef.current[0] ?? null);
      } else if (k === 'm') {
        e.preventDefault();
        updateEnv({ snapToGrid: !docRef.current.env.snapToGrid });
      } else if (k === 'w') {
        e.preventDefault();
        updateEnv({ showWireframe: !docRef.current.env.showWireframe });
      } else if (k === 't') {
        e.preventDefault();
        handleAddObject(createTextObject('YOUR TEXT', 0.9), true);
      } else if (k === 'p') {
        e.preventDefault();
        replacePhotoTargetIdRef.current = null;
        photoInputRef.current?.click();
      } else if (k === 'u') {
        e.preventDefault();
        setCleanView((v) => !v);
      } else if (k === 'b') {
        e.preventDefault();
        handleAddObject(createShapeObject('box', docRef.current.objects.length));
      } else if (k === 'o') {
        e.preventDefault();
        handleAddObject(createShapeObject('sphere', docRef.current.objects.length));
      } else if (e.key === 'Escape') {
        setCleanView(false);
        setShortcutsOpen(false);
        setCommandPaletteOpen(false);
        setSelectedIds([]);
        setOpenMenu(null);
        setContextMenu(null);
        setInlineTextEdit(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    isActive,
    commitDoc,
    handleUndo,
    handleRedo,
    handleDuplicateSelected,
    handleDeleteSelected,
    handleGroupSelection,
    handleUngroupSelection,
    handleCopyStyle,
    handlePasteStyle,
    handleAddObject,
    handleCameraNudge,
    handleDepthStack,
    handleNudgeDepth,
    handleRotateDelta,
    handleSaveToVaultNow,
    openInlineTextEditorFor,
    updateEnv,
  ]);

  const handleUploadSvg = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      const replaceTargetId = replaceSvgTargetIdRef.current;
      replaceSvgTargetIdRef.current = null;
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const text = typeof reader.result === 'string' ? reader.result : '';
        if (!text.includes('<svg')) {
          onNotify?.('Invalid SVG', 'Please choose a valid .svg vector file.', 'warning');
          return;
        }
        const cleanName = file.name.replace(/\.svg$/i, '') || 'SVG Logo';
        if (replaceTargetId) {
          updateObjectsByIds(
            [replaceTargetId],
            { kind: 'svg', customSvg: text, emblemId: undefined, name: cleanName },
            false
          );
          return;
        }
        const obj = createObject3D({
          kind: 'svg',
          name: cleanName,
          customSvg: text,
          color: '#2563EB',
          sideColor: '#1E293B',
          finish: 'gloss',
          position: [0, 1.0, 0],
          depth: 0.34,
        });
        handleAddObject(obj);
      };
      reader.readAsText(file);
      e.target.value = '';
    },
    [handleAddObject, onNotify, updateObjectsByIds]
  );

  const importPhotoBlob = useCallback(
    async (
      file: Blob,
      fileName?: string,
      replaceTargetId?: string | null,
      offsetX = 0,
      focusAfter = true
    ) => {
      try {
        const { dataUrl, aspect } = await readPhotoFileToDataUrl(file, 2560);
        const cleanName =
          (fileName || '3D Photo').replace(/\.(png|jpe?g|webp|gif|bmp|avif)$/i, '').slice(0, 26) ||
          '3D Photo';

        if (replaceTargetId) {
          updateObjectsByIds(
            [replaceTargetId],
            { photoSrc: dataUrl, photoAspect: Number(aspect.toFixed(3)), name: cleanName },
            false
          );
          return;
        }

        const photoObj = createPhotoObject({
          src: dataUrl,
          name: cleanName,
          aspect,
          frame: 'card',
          position: [Number(offsetX.toFixed(2)), 1.38, 0],
        });
        handleAddObject(photoObj);
        setInspectorTab('style');
        setInspectorOpen(true);
        if (focusAfter) {
          window.setTimeout(() => engineRef.current?.focusObject(photoObj.id), 45);
        }
      } catch (err) {
        onNotify?.(
          'Photo import failed',
          err instanceof Error ? err.message : 'Please choose a valid PNG, JPG, or WebP image.',
          'warning'
        );
      }
    },
    [handleAddObject, onNotify, updateObjectsByIds]
  );

  const handleUploadPhoto = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      const replaceTargetId = replacePhotoTargetIdRef.current;
      replacePhotoTargetIdRef.current = null;
      if (file) {
        void importPhotoBlob(file, file.name, replaceTargetId);
      }
      e.target.value = '';
    },
    [importPhotoBlob]
  );

  // Instant Clipboard Paste (Ctrl+V) for photos directly into 3D Studio!
  useEffect(() => {
    if (!isActive) return;
    const onPaste = (e: ClipboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      const items = e.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        if (items[i].type.startsWith('image/')) {
          const blob = items[i].getAsFile();
          if (blob) {
            e.preventDefault();
            void importPhotoBlob(blob, 'Pasted Photo', null);
            return;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [importPhotoBlob, isActive]);

  const handleSaveProject = useCallback(() => {
    const payload = JSON.stringify({ format: 'lumina-3d-canvas', version: 3, scene: doc }, null, 2);
    downloadBlob(new Blob([payload], { type: 'application/json' }), `${slugify(doc.name)}.lumina3d.json`);
  }, [doc]);

  const loadProjectFromText = useCallback(
    (rawText: string, fileName: string) => {
      try {
        const parsed = JSON.parse(rawText);
        const fallbackName = fileName.replace(/\.lumina3d\.json$/i, '').replace(/\.json$/i, '');
        const cleanDoc = sanitizeSceneDocument(parsed, fallbackName || '3D Scene');
        commitDoc(() => cleanDoc, false);
        const first =
          cleanDoc.objects.find((o) => o.kind === 'photo' || o.kind === 'text') ??
          cleanDoc.objects[0];
        setSelectedIds(first ? [first.id] : []);
        onNotify?.('3D Scene loaded', fileName, 'info');
      } catch (err) {
        onNotify?.(
          'Failed to open file',
          err instanceof Error ? err.message : 'Not a valid .lumina3d.json 3D canvas file.',
          'error'
        );
      }
    },
    [commitDoc, onNotify]
  );

  const handleLoadProject = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => loadProjectFromText(String(reader.result ?? '{}'), file.name);
      reader.readAsText(file);
      e.target.value = '';
    },
    [loadProjectFromText]
  );

  const handleSaveStudioImage = useCallback(
    async (override?: { transparent?: boolean; format?: ExportFormatId }) => {
      const engine = engineRef.current;
      if (!engine || exportBusy) return;
      const fmt = override?.format ?? exportFormat;
      const wantAlpha = (override?.transparent ?? exportTransparent) && fmt !== 'jpeg';
      setExportBusy('image');
      try {
        const res = await engine.exportStudioImage({
          resolution: exportResolution,
          format: fmt,
          transparent: wantAlpha,
          trimAlpha: exportTrimAlpha,
          quality: 0.98,
        });
        const ext = fmt === 'jpeg' ? 'jpg' : fmt;
        const suffix = wantAlpha ? '-transparent' : `-${exportResolution}`;
        downloadBlob(res.blob, `${slugify(doc.name)}${suffix}.${ext}`);
        setOpenMenu(null);
        onNotify?.(
          wantAlpha ? 'Saved Transparent Image' : 'Saved High-Res Image',
          `${res.width} × ${res.height} px (${ext.toUpperCase()})`,
          'info'
        );
      } catch (err) {
        onNotify?.('Export failed', err instanceof Error ? err.message : 'Image render error', 'error');
      } finally {
        setExportBusy(null);
      }
    },
    [doc.name, exportBusy, exportFormat, exportResolution, exportTransparent, exportTrimAlpha, onNotify]
  );

  const handleCopyStudioImage = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine || exportBusy) return;
    setExportBusy('copy');
    try {
      const res = await engine.exportStudioImage({
        resolution: exportResolution === '4k-square' ? '2k' : exportResolution,
        format: 'png',
        transparent: exportTransparent,
        trimAlpha: exportTrimAlpha,
      });
      if (navigator.clipboard && typeof ClipboardItem !== 'undefined') {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': res.blob })]);
        setCopiedExportOk(true);
        window.setTimeout(() => setCopiedExportOk(false), 1800);
      } else {
        downloadBlob(res.blob, `${slugify(doc.name)}.png`);
      }
    } catch (err) {
      onNotify?.('Copy failed', err instanceof Error ? err.message : 'Clipboard unavailable', 'warning');
    } finally {
      setExportBusy(null);
    }
  }, [doc.name, exportBusy, exportResolution, exportTransparent, exportTrimAlpha, onNotify]);

  const handleExportVideo = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine || exportBusy) return;
    setOpenMenu(null);
    setExportBusy('video');
    setVideoProgress(0);
    try {
      const blob = await engine.exportTurntableVideo({
        durationSec: 4,
        mode: exportMotionMode,
        onProgress: (pct) => setVideoProgress(pct),
      });
      const suffix = exportMotionMode === 'motion' ? 'motion' : '360';
      downloadBlob(blob, `${slugify(doc.name)}-${suffix}.webm`);
      onNotify?.('Saved 3D Video', 'Smooth 60fps looping showcase ready.', 'info');
    } catch (err) {
      onNotify?.(
        'Video export failed',
        err instanceof Error ? err.message : 'Unable to record 3D video.',
        'error'
      );
    } finally {
      setExportBusy(null);
      setVideoProgress(0);
    }
  }, [doc.name, exportBusy, exportMotionMode, onNotify]);

  const handleExportGif = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine || exportBusy) return;
    setOpenMenu(null);
    setExportBusy('gif');
    setVideoProgress(0);
    try {
      const blob = await engine.exportAnimatedGif({
        durationSec: 3.2,
        width: 480,
        fps: 15,
        mode: hasSceneMotion ? exportMotionMode : 'turntable',
        onProgress: (pct) => setVideoProgress(pct),
      });
      downloadBlob(blob, `${slugify(doc.name)}-loop.gif`);
      onNotify?.('Saved Animated GIF', 'Infinite-loop 3D GIF ready to share.', 'info');
    } catch (err) {
      onNotify?.(
        'GIF export failed',
        err instanceof Error ? err.message : 'Unable to encode animated GIF.',
        'error'
      );
    } finally {
      setExportBusy(null);
      setVideoProgress(0);
    }
  }, [doc.name, exportBusy, exportMotionMode, hasSceneMotion, onNotify]);

  const handleExportGlb = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine || exportBusy) return;
    setOpenMenu(null);
    setExportBusy('glb');
    try {
      const blob = await engine.exportGlbBlob();
      downloadBlob(blob, `${slugify(doc.name)}.glb`);
    } catch (err) {
      onNotify?.('Export failed', err instanceof Error ? err.message : 'GLB export error', 'error');
    } finally {
      setExportBusy(null);
    }
  }, [doc.name, exportBusy, onNotify]);

  const studioCommands = useMemo<Studio3DCommandItem[]>(() => {
    const applyFinishPreset = (fid: MaterialFinishId) => {
      const fp = FINISH_PRESETS[fid];
      updateSelected(
        {
          finish: fid,
          metalness: fp.metalness,
          roughness: fp.roughness,
          clearcoat: fp.clearcoat,
          iridescence: fp.iridescence,
          emissiveIntensity: fp.emissiveIntensity,
          brushed: Boolean(fp.brushed),
        },
        false
      );
    };

    return [
      {
        id: 'save-vault',
        label: 'Save 3D Project to Vault',
        category: 'Scene',
        shortcut: 'Ctrl+S',
        keywords: 'vault save project persist local',
        run: () => void handleSaveToVaultNow(),
      },
      {
        id: 'new-vault-3d',
        label: 'New 3D Project in Vault',
        category: 'Scene',
        keywords: 'create fresh new file vault project',
        run: () => void onCreateVault3DScene?.(),
      },
      {
        id: 'quick-create',
        label: 'Quick Create 3D Wizard',
        category: 'Create',
        keywords: 'beginner logo mockup text badge easy wizard',
        run: () => setQuickCreateOpen(true),
      },
      {
        id: 'add-logo-lockup',
        label: 'Add Logo Lockup (Icon + 3D Text)',
        category: 'Create',
        keywords: 'brand icon wordmark combo emblem lockup',
        run: handleAddLogoLockup,
      },
      {
        id: 'layout-stack',
        label: 'Auto-Arrange: Stack Icon Above Text',
        category: 'Move',
        keywords: 'align layout logo lockup vertical center',
        run: () => handleAutoLayout('stack'),
      },
      {
        id: 'layout-row',
        label: 'Auto-Arrange: Icon Left of Text',
        category: 'Move',
        keywords: 'align layout logo lockup horizontal row',
        run: () => handleAutoLayout('row'),
      },
      {
        id: 'layout-center',
        label: 'Auto-Center Scene on Stage',
        category: 'Move',
        keywords: 'center stage origin floor balance',
        run: () => handleAutoLayout('center'),
      },
      {
        id: 'smart-harmony',
        label: 'Shuffle Pro Color Harmony',
        category: 'Style',
        keywords: 'color palette gradient dual tone shuffle harmony',
        run: handleCycleColorHarmony,
      },
      {
        id: 'add-text',
        label: 'Add 3D Text',
        category: 'Create',
        shortcut: 'T',
        keywords: 'typography title logo headline',
        run: () => handleAddObject(createTextObject('YOUR TEXT', 0.9), true),
      },
      {
        id: 'add-laptop',
        label: 'Add 3D Laptop Mockup',
        category: 'Create',
        keywords: 'macbook computer device screen saas product',
        run: () => handleAddObject(createMockupObject('laptop')),
      },
      {
        id: 'add-phone',
        label: 'Add 3D Phone Mockup',
        category: 'Create',
        keywords: 'iphone smartphone mobile screen app',
        run: () => handleAddObject(createMockupObject('device')),
      },
      {
        id: 'add-mug',
        label: 'Add 3D Ceramic Mug Mockup',
        category: 'Create',
        keywords: 'coffee cup merch product',
        run: () => handleAddObject(createMockupObject('mug')),
      },
      {
        id: 'add-photo',
        label: 'Add 3D Photo',
        category: 'Create',
        shortcut: 'P',
        keywords: 'image picture mockup polaroid card',
        run: () => {
          replacePhotoTargetIdRef.current = null;
          photoInputRef.current?.click();
        },
      },
      {
        id: 'add-label',
        label: 'Add 3D Label Badge',
        category: 'Create',
        keywords: 'plate tag text combo',
        run: handleAddLabelBadge,
      },
      {
        id: 'add-bulb',
        label: 'Add Light Bulb (Live Light)',
        category: 'Create',
        keywords: 'lamp glow emitter icon neon bulb',
        run: () => handleAddObject(createEmblemObject('bulb', 'Light Bulb')),
      },
      {
        id: 'add-blob',
        label: 'Add Organic 3D Blob',
        category: 'Create',
        keywords: 'liquid morph shape organic fluid',
        run: () => handleAddObject(createShapeObject('blob', docRef.current.objects.length)),
      },
      {
        id: 'toggle-obj-light',
        label: 'Toggle Selected Light ON / OFF',
        category: 'Lighting',
        keywords: 'lamp glow turn on off bulb sun',
        run: () => handleToggleLight(),
      },
      {
        id: 'add-cube',
        label: 'Add 3D Cube',
        category: 'Create',
        shortcut: 'B',
        run: () => handleAddObject(createShapeObject('box', docRef.current.objects.length)),
      },
      {
        id: 'add-sphere',
        label: 'Add 3D Sphere',
        category: 'Create',
        shortcut: 'O',
        run: () => handleAddObject(createShapeObject('sphere', docRef.current.objects.length)),
      },
      {
        id: 'add-star',
        label: 'Add 3D Star',
        category: 'Create',
        run: () => handleAddObject(createShapeObject('star3d', docRef.current.objects.length)),
      },
      {
        id: 'add-shield',
        label: 'Add Shield Badge',
        category: 'Create',
        run: () => handleAddObject(createShapeObject('plate-shield', docRef.current.objects.length)),
      },
      {
        id: 'add-svg',
        label: 'Import Custom .SVG Logo',
        category: 'Create',
        run: () => svgInputRef.current?.click(),
      },
      {
        id: 'upload-font',
        label: 'Upload Custom Font (.ttf / .otf / .woff)',
        category: 'Create',
        keywords: 'typography font file custom ttf otf woff',
        run: () => fontInputRef.current?.click(),
      },
      {
        id: 'group-selection',
        label: 'Group Selected Objects',
        category: 'Arrange',
        shortcut: 'Ctrl+G',
        keywords: 'combine link multi-part group',
        run: handleGroupSelection,
      },
      {
        id: 'ungroup-selection',
        label: 'Ungroup Selected Objects',
        category: 'Arrange',
        shortcut: 'Ctrl+Shift+G',
        keywords: 'separate unlink split group',
        run: handleUngroupSelection,
      },
      {
        id: 'toggle-export-frame',
        label: 'Toggle Social Export Crop Frame Guide',
        category: 'Export',
        keywords: 'avatar banner reel post icon crop aspect frame',
        run: () => setShowFrameGuide((v) => !v),
      },
      {
        id: 'stage-podium',
        label: 'Stage Floor: Studio Podium',
        category: 'Stage',
        keywords: 'pedestal turntable product showcase',
        run: () => updateEnv({ stageStyle: 'podium', showFloor: true }),
      },
      {
        id: 'stage-mirror',
        label: 'Stage Floor: Reflective Mirror',
        category: 'Stage',
        keywords: 'glass glossy reflection table',
        run: () => updateEnv({ stageStyle: 'mirror', showFloor: true }),
      },
      {
        id: 'stage-shadow',
        label: 'Stage Floor: Soft Shadow',
        category: 'Stage',
        run: () => updateEnv({ stageStyle: 'shadow', showFloor: true }),
      },
      {
        id: 'light-studio',
        label: 'Lighting: Clean Studio',
        category: 'Lighting',
        run: () => updateEnv({ lighting: 'studio' }),
      },
      {
        id: 'light-product',
        label: 'Lighting: Soft Product Box',
        category: 'Lighting',
        keywords: 'softbox ecommerce clean product light',
        run: () => updateEnv({ lighting: 'product' }),
      },
      {
        id: 'light-gold',
        label: 'Lighting: Warm Gold',
        category: 'Lighting',
        run: () => updateEnv({ lighting: 'warm' }),
      },
      {
        id: 'light-rim',
        label: 'Lighting: Neon Rim Glow',
        category: 'Lighting',
        keywords: 'cyber neon edge backlight rim',
        run: () => updateEnv({ lighting: 'rim' }),
      },
      {
        id: 'light-dramatic',
        label: 'Lighting: Dramatic Contrast',
        category: 'Lighting',
        run: () => updateEnv({ lighting: 'dramatic' }),
      },
      {
        id: 'light-sunset',
        label: 'Lighting: Sunset Rim',
        category: 'Lighting',
        run: () => updateEnv({ lighting: 'sunset' }),
      },
      {
        id: 'mat-gold',
        label: 'Material: Brushed Gold',
        category: 'Material',
        run: () => applyFinishPreset('gold'),
      },
      {
        id: 'mat-chrome',
        label: 'Material: Mirror Chrome',
        category: 'Material',
        run: () => applyFinishPreset('chrome'),
      },
      {
        id: 'mat-glass',
        label: 'Material: Optical Glass',
        category: 'Material',
        run: () => applyFinishPreset('glass'),
      },
      {
        id: 'mat-neon',
        label: 'Material: Neon Glow',
        category: 'Material',
        run: () => applyFinishPreset('neon'),
      },
      {
        id: 'mat-matte',
        label: 'Material: Soft Matte',
        category: 'Material',
        run: () => applyFinishPreset('matte'),
      },
      {
        id: 'cam-hero',
        label: 'Camera: Hero 3/4 View',
        category: 'Camera',
        run: () => {
          setCameraView('hero');
          engineRef.current?.setCameraView('hero');
        },
      },
      {
        id: 'cam-front',
        label: 'Camera: Front View',
        category: 'Camera',
        run: () => {
          setCameraView('front');
          engineRef.current?.setCameraView('front');
        },
      },
      {
        id: 'cam-top',
        label: 'Camera: Top View',
        category: 'Camera',
        run: () => {
          setCameraView('top');
          engineRef.current?.setCameraView('top');
        },
      },
      {
        id: 'cam-iso',
        label: 'Camera: Isometric View',
        category: 'Camera',
        run: () => {
          setCameraView('iso');
          engineRef.current?.setCameraView('iso');
        },
      },
      {
        id: 'open-style-looks',
        label: 'Apply Style Look to Current Design',
        category: 'Scene',
        keywords: 'style look theme restyle vibe template color material',
        run: () => {
          setTemplateDrawerTab('looks');
          setLeftDrawer('templates');
          if (isCompactStage) setInspectorOpen(false);
        },
      },
      {
        id: 'export-transparent-png',
        label: 'Save Transparent PNG (No Background)',
        category: 'Export',
        keywords: 'alpha cutout no bg transparent png sticker',
        run: () => void handleSaveStudioImage({ transparent: true, format: 'png' }),
      },
      {
        id: 'export-4k',
        label: 'Save High-Res Image (4K)',
        category: 'Export',
        keywords: 'png jpg webp screenshot download',
        run: () => void handleSaveStudioImage(),
      },
      {
        id: 'export-video',
        label: 'Record 3D Showcase Video (.webm)',
        category: 'Export',
        keywords: 'spin mp4 animation showcase 360',
        run: () => void handleExportVideo(),
      },
      {
        id: 'export-gif',
        label: 'Export Looping Animated GIF (.gif)',
        category: 'Export',
        keywords: 'gif animation loop spin sticker',
        run: () => void handleExportGif(),
      },
      {
        id: 'export-glb',
        label: 'Export 3D Model (.GLB)',
        category: 'Export',
        run: () => void handleExportGlb(),
      },
      {
        id: 'toggle-viewcube',
        label: 'Toggle 3D ViewCube',
        category: 'View',
        shortcut: 'Shift + M',
        run: () => setViewCubeOpen((v) => !v),
      },
      {
        id: 'toggle-clean',
        label: 'Toggle Clean View (Hide UI)',
        category: 'View',
        shortcut: 'U',
        run: () => setCleanView((v) => !v),
      },
      {
        id: 'open-shortcuts',
        label: 'Show Keyboard Shortcuts',
        category: 'Help',
        shortcut: '?',
        run: () => setShortcutsOpen(true),
      },
    ];
  }, [
    handleAddLabelBadge,
    handleAddLogoLockup,
    handleAddObject,
    handleAutoLayout,
    handleCycleColorHarmony,
    handleExportGif,
    handleExportGlb,
    handleExportVideo,
    handleGroupSelection,
    handleSaveStudioImage,
    handleSaveToVaultNow,
    handleToggleLight,
    handleUngroupSelection,
    isCompactStage,
    onCreateVault3DScene,
    updateEnv,
    updateSelected,
  ]);

  const handleSendToWhiteboard = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine || !onSendToDraw || exportBusy) return;
    setExportBusy('draw');
    try {
      const res = await engine.exportStudioImage({
        resolution: '2k',
        format: 'png',
        transparent: true,
      });
      onSendToDraw(res.blob, doc.name || '3D Scene');
    } catch (err) {
      onNotify?.('Send failed', err instanceof Error ? err.message : 'Unable to capture 3D PNG', 'error');
    } finally {
      setExportBusy(null);
    }
  }, [doc.name, exportBusy, onNotify, onSendToDraw]);

  const filteredTemplates = useMemo(() => {
    if (templateCategory === 'All') return SCENE_3D_TEMPLATES;
    return SCENE_3D_TEMPLATES.filter((t) => t.category === templateCategory);
  }, [templateCategory]);

  const filteredStyleLooks = useMemo(() => {
    if (styleLookCategory === 'All') return STYLE_LOOK_TEMPLATES;
    return STYLE_LOOK_TEMPLATES.filter((l) => l.category === styleLookCategory);
  }, [styleLookCategory]);

  const emblemMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const em of STUDIO3D_EMBLEMS) map.set(em.id, em.svg);
    return map;
  }, []);

  // Exact Lumina Draw native theme classes (opaque over WebGL, zero backdrop-blur lag)
  const floatingCardCls =
    'bg-white dark:bg-[#151923] border border-black/[0.09] dark:border-white/[0.11] text-[#181B20] dark:text-[#ECEFF4] shadow-[0_12px_32px_-8px_rgba(15,23,42,0.14),0_2px_8px_-2px_rgba(15,23,42,0.06)] dark:shadow-[0_16px_38px_-8px_rgba(0,0,0,0.62)]';
  const headerBtnCls =
    'h-[30px] px-2.5 rounded-[8px] border border-black/[0.08] dark:border-white/[0.09] bg-white dark:bg-[#1B1F2A] hover:border-black/[0.16] dark:hover:border-white/[0.18] text-xs font-medium text-[#181B20] dark:text-[#ECEFF4] shadow-[0_1px_2px_rgba(15,23,42,0.035)] dark:shadow-[0_1px_2px_rgba(0,0,0,0.28)] inline-flex items-center gap-1.5 cursor-pointer transition-all duration-150 active:scale-[0.97] whitespace-nowrap shrink-0';
  const iconOnlyBtnCls =
    'h-[30px] w-[30px] rounded-[8px] border border-black/[0.08] dark:border-white/[0.09] bg-white dark:bg-[#1B1F2A] hover:border-black/[0.16] dark:hover:border-white/[0.18] text-[#475569] dark:text-[#CBD5E1] hover:text-[#181B20] dark:hover:text-[#ECEFF4] shadow-[0_1px_2px_rgba(15,23,42,0.035)] dark:shadow-[0_1px_2px_rgba(0,0,0,0.28)] inline-flex items-center justify-center cursor-pointer transition-all duration-150 active:scale-[0.95] shrink-0';
  const menuItemCls =
    'w-full px-2.5 py-1.5 rounded-[8px] flex items-center gap-2 text-xs text-[#181B20] dark:text-[#ECEFF4] hover:bg-black/[0.045] dark:hover:bg-white/[0.065] cursor-pointer text-left transition-colors';
  const toolBtnCls = (active: boolean) =>
    `relative w-8 h-8 shrink-0 rounded-[9px] flex items-center justify-center transition-[background-color,color,transform] duration-150 active:scale-[0.94] cursor-pointer ${
      active
        ? 'bg-[#2563EB] text-white dark:bg-[#3B82F6] shadow-xs ring-1 ring-inset ring-white/20'
        : 'text-[#475569] dark:text-[#CBD5E1] hover:text-[#181B20] dark:hover:text-[#F3F5FA] hover:bg-black/[0.05] dark:hover:bg-white/[0.07]'
    }`;
  const miniSegCls = (active: boolean) =>
    `h-[22px] px-1.5 rounded-[5px] text-[10px] font-medium whitespace-nowrap transition-colors inline-flex items-center justify-center cursor-pointer ${
      active
        ? 'bg-[#2563EB] text-white dark:bg-[#3B82F6] shadow-2xs'
        : 'text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.06] dark:hover:bg-white/[0.08]'
    }`;
  const numInputCls =
    'w-full h-[22px] pl-4 pr-1 rounded-[5px] border border-black/[0.08] dark:border-white/[0.1] bg-black/[0.025] dark:bg-white/[0.04] text-[10px] font-mono tabular-nums text-[#181B20] dark:text-[#ECEFF4] outline-none focus:border-[#2563EB] dark:focus:border-[#60A5FA] select-text';

  const effectiveBackdrop =
    doc.env.backdrop === 'auto' ? (isDark ? 'dark' : 'light') : doc.env.backdrop;

  return (
    <div className="relative w-full h-full flex flex-col overflow-hidden select-none bg-[#F4F6FA] dark:bg-[#131620]">
      <input
        ref={svgInputRef}
        type="file"
        accept=".svg,image/svg+xml"
        onChange={handleUploadSvg}
        className="hidden"
      />
      <input
        ref={photoInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
        onChange={handleUploadPhoto}
        className="hidden"
      />
      <input
        ref={projectInputRef}
        type="file"
        accept=".json,.lumina3d.json,application/json"
        onChange={handleLoadProject}
        className="hidden"
      />
      <input
        ref={fontInputRef}
        type="file"
        accept=".ttf,.otf,.woff,.woff2"
        onChange={handleUploadCustomFont}
        className="hidden"
      />

      {/* 1. Lumina-Native Top Studio Header */}
      <header className="relative z-30 shrink-0 h-11 px-2.5 sm:px-3 flex items-center justify-between gap-2 border-b border-black/[0.055] dark:border-white/[0.065] bg-[#F9FAFC] dark:bg-[#151821]">
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          <button
            ref={menuBtnRef}
            type="button"
            onClick={() => togglePopoverMenu('canvas')}
            data-lumina-tooltip="3D Canvas menu (open, save, grid, wireframe, clear)"
            aria-label="3D Canvas menu"
            className={`${iconOnlyBtnCls} ${
              openMenu === 'canvas'
                ? 'border-[#2563EB]/60 dark:border-[#60A5FA]/60 text-[#2563EB] dark:text-[#60A5FA]'
                : ''
            }`}
          >
            <Menu className="w-3.5 h-3.5" />
          </button>

          {renamingScene ? (
            <form
              className="flex items-center gap-1 min-w-0 max-w-[220px]"
              onSubmit={(e) => {
                e.preventDefault();
                const clean = sceneNameDraft.trim();
                if (clean) {
                  commitDoc((p) => ({ ...p, name: clean }), false);
                  if (activeVaultFile && clean !== activeVaultFile.displayName) {
                    onRenameActiveVaultFile?.(clean);
                  }
                }
                setRenamingScene(false);
              }}
            >
              <input
                autoFocus
                value={sceneNameDraft}
                onChange={(e) => setSceneNameDraft(e.target.value)}
                onBlur={() => {
                  const clean = sceneNameDraft.trim();
                  if (clean) {
                    commitDoc((p) => ({ ...p, name: clean }), false);
                    if (activeVaultFile && clean !== activeVaultFile.displayName) {
                      onRenameActiveVaultFile?.(clean);
                    }
                  }
                  setRenamingScene(false);
                }}
                className="h-[28px] px-2 rounded-[7px] border border-[#2563EB] bg-white dark:bg-[#10131A] text-xs font-medium text-[#181B20] dark:text-[#ECEFF4] outline-none w-full select-text"
              />
              <button type="submit" className="p-1 text-emerald-600 cursor-pointer">
                <Check className="w-3.5 h-3.5" />
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => {
                setSceneNameDraft(doc.name);
                setRenamingScene(true);
              }}
              data-lumina-tooltip="Click to rename 3D project"
              className="h-[30px] px-2 rounded-[8px] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] flex items-center gap-1.5 min-w-0 max-w-[210px] cursor-pointer transition-colors"
            >
              <Box className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA] shrink-0" />
              <span className="text-xs font-semibold tracking-[-0.01em] text-[#181B20] dark:text-[#ECEFF4] truncate">
                {doc.name}
              </span>
            </button>
          )}

          {onSaveToVault && (
            <button
              type="button"
              onClick={() => void handleSaveToVaultNow()}
              data-lumina-tooltip={
                activeVaultFile
                  ? `Saved in Vault (${activeVaultFile.relativePath}) · Click or press Ctrl+S to save now`
                  : 'Save this 3D project into your local Vault (Ctrl+S)'
              }
              className={`h-[26px] px-2 rounded-[7px] text-[11px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${
                !activeVaultFile
                  ? 'border border-black/[0.09] dark:border-white/[0.11] bg-white dark:bg-[#1B202C] hover:border-[#2563EB]/45 text-[#334155] dark:text-[#E2E8F0]'
                  : vaultSaveStatus === 'saving'
                    ? 'text-[#2563EB] dark:text-[#60A5FA] bg-[#2563EB]/10'
                    : vaultSaveStatus === 'dirty'
                      ? 'text-amber-700 dark:text-amber-300 bg-amber-500/12 hover:bg-amber-500/20'
                      : 'text-emerald-700 dark:text-emerald-400 hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
              }`}
            >
              {!activeVaultFile ? (
                <>
                  <Save className="w-3 h-3" />
                  <span className="hidden md:inline">Save to Vault</span>
                </>
              ) : vaultSaveStatus === 'saving' ? (
                <>
                  <span className="w-1.5 h-1.5 rounded-full bg-[#2563EB] animate-pulse" />
                  <span className="hidden md:inline">Saving…</span>
                </>
              ) : vaultSaveStatus === 'dirty' ? (
                <>
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                  <span className="hidden md:inline">Save</span>
                </>
              ) : (
                <>
                  <Check className="w-3 h-3" />
                  <span className="hidden md:inline">Saved</span>
                </>
              )}
            </button>
          )}
        </div>

        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setQuickCreateOpen(true)}
            data-lumina-tooltip="Quick Create 3D Logo, Text, Device Mockup, or Glowing Icon"
            className="h-[30px] px-2 sm:px-2.5 rounded-[8px] border border-[#2563EB]/35 bg-[#2563EB]/10 hover:bg-[#2563EB]/18 text-xs font-semibold text-[#2563EB] dark:text-[#60A5FA] inline-flex items-center gap-1.5 cursor-pointer transition-all duration-150 active:scale-[0.97] whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">Quick Create</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setLeftDrawer((d) => {
                const next = d === 'templates' ? 'none' : 'templates';
                if (next !== 'none' && isCompactStage) setInspectorOpen(false);
                return next;
              });
            }}
            data-lumina-tooltip="Style Looks (restyle your design) & 3D Scene Templates"
            className={`${headerBtnCls} ${
              leftDrawer === 'templates'
                ? 'border-[#2563EB]/50 bg-[#2563EB]/10 text-[#2563EB] dark:text-[#60A5FA]'
                : ''
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Templates</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setLeftDrawer((d) => {
                const next = d === 'layers' ? 'none' : 'layers';
                if (next !== 'none' && isCompactStage) setInspectorOpen(false);
                return next;
              });
            }}
            data-lumina-tooltip="Scene Objects & Layers"
            className={`${iconOnlyBtnCls} ${
              leftDrawer === 'layers'
                ? 'border-[#2563EB]/50 bg-[#2563EB]/10 text-[#2563EB] dark:text-[#60A5FA]'
                : ''
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => {
              setInspectorOpen((v) => {
                const next = !v;
                if (next && isCompactStage) setLeftDrawer('none');
                return next;
              });
            }}
            data-lumina-tooltip={inspectorOpen ? 'Hide inspector (I)' : 'Show inspector (I)'}
            className={`${iconOnlyBtnCls} ${
              inspectorOpen
                ? 'border-[#2563EB]/50 bg-[#2563EB]/10 text-[#2563EB] dark:text-[#60A5FA]'
                : ''
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
          </button>

          <button
            ref={exportBtnRef}
            type="button"
            onClick={() => togglePopoverMenu('export')}
            disabled={exportBusy !== null}
            data-lumina-tooltip="Save high-resolution PNG, No Background (Transparent), JPG, WebP, GIF or Video"
            className={`${headerBtnCls} ${
              openMenu === 'export'
                ? 'border-[#2563EB]/50 bg-[#2563EB]/10 text-[#2563EB] dark:text-[#60A5FA]'
                : ''
            }`}
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden md:inline">{exportBusy ? 'Saving…' : 'Save Image'}</span>
            <ChevronDown className="w-3 h-3 opacity-65" />
          </button>

          {onSendToDraw && (
            <button
              type="button"
              onClick={handleSendToWhiteboard}
              disabled={exportBusy !== null || doc.objects.length === 0}
              data-lumina-tooltip="Render hi-res transparent 3D PNG and place onto Whiteboard"
              className="h-[30px] px-2 sm:px-2.5 rounded-[8px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-all duration-150 active:scale-[0.97] disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <PenTool className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">Send to Canvas</span>
            </button>
          )}
        </div>
      </header>

      {/* 2. Main Interactive 3D Canvas Stage (supports Drag & Drop Photos!) */}
      <div
        ref={stageRef}
        onDragOver={(e) => {
          if (e.dataTransfer?.types?.includes('Files')) {
            e.preventDefault();
            if (!isDragOverPhoto) setIsDragOverPhoto(true);
          }
        }}
        onDragLeave={(e) => {
          if (e.currentTarget === e.target) setIsDragOverPhoto(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragOverPhoto(false);
          const files = Array.from(e.dataTransfer?.files ?? []);
          if (files.length === 0) return;

          const projectFile = files.find((f) => f.name.toLowerCase().endsWith('.json'));
          if (projectFile) {
            const reader = new FileReader();
            reader.onload = () => loadProjectFromText(String(reader.result ?? '{}'), projectFile.name);
            reader.readAsText(projectFile);
            return;
          }

          let importedCount = 0;
          const imageFiles = files.filter(
            (f) =>
              f.type.startsWith('image/') &&
              f.type !== 'image/svg+xml' &&
              !f.name.toLowerCase().endsWith('.svg')
          );
          if (imageFiles.length > 0) {
            const batch = imageFiles.slice(0, 6);
            batch.forEach((imgFile, idx) => {
              const spread = batch.length === 1 ? 0 : (idx - (batch.length - 1) / 2) * 2.75;
              void importPhotoBlob(imgFile, imgFile.name, null, spread, idx === 0);
            });
            importedCount += batch.length;
          }

          const svgFiles = files.filter(
            (f) => f.type === 'image/svg+xml' || f.name.toLowerCase().endsWith('.svg')
          );
          for (const svgFile of svgFiles.slice(0, 3)) {
            const reader = new FileReader();
            reader.onload = () => {
              const svg = typeof reader.result === 'string' ? reader.result : '';
              if (svg.includes('<svg')) {
                handleAddObject(
                  createObject3D({
                    kind: 'svg',
                    name: svgFile.name.replace(/\.svg$/i, '') || 'SVG Logo',
                    customSvg: svg,
                    color: '#2563EB',
                    sideColor: '#1E293B',
                    finish: 'gloss',
                    position: [0, 1.0, 0],
                    depth: 0.34,
                  })
                );
              }
            };
            reader.readAsText(svgFile);
            importedCount += 1;
          }

          if (importedCount === 0) {
            onNotify?.('Unsupported file', 'Drop PNG, JPG, WebP, SVG, or .lumina3d.json files.', 'warning');
          }
        }}
        className="relative flex-1 min-h-0 w-full overflow-hidden"
        style={{
          background:
            effectiveBackdrop === 'transparent'
              ? isDark
                ? 'repeating-conic-gradient(#1E2534 0% 25%, #141923 0% 50%) 50% / 20px 20px'
                : 'repeating-conic-gradient(#E2E8F0 0% 25%, #F8FAFC 0% 50%) 50% / 20px 20px'
              : undefined,
        }}
      >
        {/* Dedicated empty WebGL canvas mount */}
        <div
          ref={canvasMountRef}
          className={`absolute inset-0 w-full h-full ${
            toolMode === 'orbit' ? 'cursor-grab active:cursor-grabbing' : 'cursor-default'
          }`}
        />

        {/* Drag-and-Drop Photo Overlay */}
        {isDragOverPhoto && (
          <div className="pointer-events-none absolute inset-3 z-40 rounded-[16px] border-2 border-dashed border-[#2563EB] bg-[#2563EB]/10 flex items-center justify-center">
            <div className={`px-4 py-2.5 rounded-[12px] flex items-center gap-2 ${floatingCardCls}`}>
              <ImagePlus className="w-4 h-4 text-[#2563EB]" />
              <span className="text-xs font-semibold">Drop photo into 3D Studio</span>
            </div>
          </div>
        )}

        {/* Context lost fallback */}
        {contextLost && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/50">
            <div className={`max-w-xs rounded-[14px] p-4 text-center ${floatingCardCls}`}>
              <p className="text-xs font-semibold">3D Graphics Context Restoring…</p>
              <p className="mt-1 text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                Your 3D canvas objects are preserved safely.
              </p>
            </div>
          </div>
        )}

        {/* Razor-Thin Floating Inline 3D Text Bar (floats cleanly ABOVE the 3D text, never blocks it!) */}
        {inlineTextEdit && inlineEditingObj && inlineEditingObj.kind === 'text' && (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            style={{
              left: inlineTextEdit.x,
              top: inlineTextEdit.y,
              transform: 'translate(-50%, calc(-100% - 12px))',
            }}
            className={`absolute z-30 flex items-center gap-1 px-1.5 py-1 rounded-[10px] ${floatingCardCls} ring-1 ring-[#2563EB]/45`}
          >
            {inlineMultiline ? (
              <textarea
                ref={inlineTextAreaRef}
                rows={2}
                value={inlineDraft}
                maxLength={60}
                onChange={(e) => {
                  const val = e.target.value;
                  setInlineDraft(val);
                  flushInlineTextDraft(inlineEditingObj.id, val, false);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape' || ((e.metaKey || e.ctrlKey) && e.key === 'Enter')) {
                    e.preventDefault();
                    closeInlineTextEditor();
                  }
                }}
                placeholder="3D text…"
                className="w-[172px] px-1.5 py-0.5 rounded-[6px] bg-black/[0.03] dark:bg-white/[0.05] text-xs font-semibold text-[#181B20] dark:text-[#ECEFF4] outline-none resize-none select-text leading-snug"
              />
            ) : (
              <input
                ref={inlineInputRef}
                type="text"
                value={inlineDraft}
                maxLength={40}
                onChange={(e) => {
                  const val = e.target.value;
                  setInlineDraft(val);
                  flushInlineTextDraft(inlineEditingObj.id, val, false);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && e.shiftKey) {
                    e.preventDefault();
                    const nextVal = `${inlineDraft}\n`;
                    setInlineMultiline(true);
                    setInlineDraft(nextVal);
                    flushInlineTextDraft(inlineEditingObj.id, nextVal, true);
                    window.setTimeout(() => inlineTextAreaRef.current?.focus(), 16);
                    return;
                  }
                  if (e.key === 'Enter' || e.key === 'Escape') {
                    e.preventDefault();
                    closeInlineTextEditor();
                  }
                }}
                placeholder="Type 3D text…"
                className="w-[158px] h-7 px-2 rounded-[6px] bg-black/[0.03] dark:bg-white/[0.05] text-xs font-semibold text-[#181B20] dark:text-[#ECEFF4] outline-none select-text"
              />
            )}
            <button
              type="button"
              onClick={() =>
                updateObjectsByIds(
                  [inlineEditingObj.id],
                  { uppercase: !inlineEditingObj.uppercase },
                  false
                )
              }
              title="Toggle ALL CAPS"
              className={`h-7 px-1.5 rounded-[6px] text-[10px] font-semibold transition-colors cursor-pointer ${
                inlineEditingObj.uppercase
                  ? 'bg-[#2563EB] text-white'
                  : 'text-[#64748B] hover:bg-black/[0.06] dark:hover:bg-white/[0.08]'
              }`}
            >
              AA
            </button>
            <button
              type="button"
              onClick={closeInlineTextEditor}
              title="Done (Enter)"
              className="h-7 w-7 rounded-[6px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white inline-flex items-center justify-center cursor-pointer shrink-0"
            >
              <Check className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Live Transform HUD (appears ONLY while dragging / rotating / pushing depth) */}
        {gizmoHud && (
          <div className="pointer-events-none absolute bottom-14 left-1/2 -translate-x-1/2 z-30">
            <div
              className={`px-2.5 py-1 rounded-[9px] text-[11px] font-mono font-semibold tabular-nums text-[#2563EB] dark:text-[#60A5FA] ${floatingCardCls}`}
            >
              {gizmoHud}
            </div>
          </div>
        )}

        {/* Ultra-Slim Floating Quick-Action Bar above selected object(s) */}
        {!cleanView &&
          !inlineTextEdit &&
          !contextMenu &&
          selectedObjects.length > 0 &&
          selectionAnchor &&
          selectionAnchor.visible && (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              style={{
                left: Math.max(
                  Math.min(185, stageSize.width * 0.48),
                  Math.min(stageSize.width - Math.min(185, stageSize.width * 0.48), selectionAnchor.x)
                ),
                top: Math.max(88, Math.min(stageSize.height - 66, selectionAnchor.y)),
                transform: 'translate(-50%, calc(-100% - 10px))',
              }}
              className={`absolute z-20 h-7 px-1 rounded-[9px] max-w-[calc(100%-16px)] overflow-x-auto [scrollbar-width:none] flex items-center gap-0.5 ${floatingCardCls}`}
            >
              {selectedObjects.length === 1 && selectedObj?.kind === 'text' && (
                <>
                  <button
                    type="button"
                    onClick={() => openInlineTextEditorFor(selectedObj.id)}
                    className="h-5 px-1.5 rounded-[5px] bg-[#2563EB]/10 hover:bg-[#2563EB]/20 text-[#2563EB] dark:text-[#60A5FA] text-[10.5px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Edit3 className="w-3 h-3" />
                    <span>Edit</span>
                  </button>
                  <div className="w-px h-3.5 bg-black/[0.08] dark:bg-white/[0.1] mx-0.5" />
                </>
              )}
              {selectedObjects.length === 1 && selectedObj?.kind === 'photo' && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      replacePhotoTargetIdRef.current = selectedObj.id;
                      photoInputRef.current?.click();
                    }}
                    className="h-5 px-1.5 rounded-[5px] bg-[#2563EB]/10 hover:bg-[#2563EB]/20 text-[#2563EB] dark:text-[#60A5FA] text-[10.5px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Upload className="w-3 h-3" />
                    <span>Photo</span>
                  </button>
                  <div className="w-px h-3.5 bg-black/[0.08] dark:bg-white/[0.1] mx-0.5" />
                </>
              )}
              {selectedObjects.length > 1 && (
                <>
                  <span className="px-1 text-[10px] font-semibold text-[#2563EB] dark:text-[#60A5FA] tabular-nums whitespace-nowrap">
                    {selectedObjects.length}
                  </span>
                  {canGroupSelection && (
                    <button
                      type="button"
                      onClick={handleGroupSelection}
                      title="Group selected objects (Ctrl+G)"
                      className="h-5 px-1.5 rounded-[5px] bg-[#2563EB]/10 hover:bg-[#2563EB]/20 text-[#2563EB] dark:text-[#60A5FA] text-[10px] font-semibold inline-flex items-center gap-0.5 cursor-pointer"
                    >
                      <Group className="w-3 h-3" />
                      <span>Group</span>
                    </button>
                  )}
                  {hasGroupedSelection && (
                    <button
                      type="button"
                      onClick={handleUngroupSelection}
                      title="Ungroup objects (Ctrl+Shift+G)"
                      className="h-5 px-1.5 rounded-[5px] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] text-[#475569] dark:text-[#CBD5E1] text-[10px] font-medium inline-flex items-center gap-0.5 cursor-pointer"
                    >
                      <Ungroup className="w-3 h-3" />
                      <span>Ungroup</span>
                    </button>
                  )}
                  <div className="w-px h-3.5 bg-black/[0.08] dark:bg-white/[0.1] mx-0.5" />
                </>
              )}
              {/* 1-click Move / Rotate / Scale gizmo mode right above object */}
              <button
                type="button"
                onClick={() => setToolMode('translate')}
                title="Move (G · Drag object, Alt+Drag = Front/Back)"
                className={`h-5 w-5 rounded-[5px] inline-flex items-center justify-center cursor-pointer transition-colors ${
                  toolMode === 'translate' || toolMode === 'select'
                    ? 'bg-[#2563EB] text-white'
                    : 'hover:bg-black/[0.06] dark:hover:bg-white/[0.08] text-[#475569] dark:text-[#CBD5E1]'
                }`}
              >
                <Move className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => setToolMode('rotate')}
                title="Rotate (R · Drag object to turn & tilt)"
                className={`h-5 w-5 rounded-[5px] inline-flex items-center justify-center cursor-pointer transition-colors ${
                  toolMode === 'rotate'
                    ? 'bg-[#2563EB] text-white'
                    : 'hover:bg-black/[0.06] dark:hover:bg-white/[0.08] text-[#475569] dark:text-[#CBD5E1]'
                }`}
              >
                <RotateCw className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => setToolMode('scale')}
                title="Scale (S · Drag object to resize)"
                className={`h-5 w-5 rounded-[5px] inline-flex items-center justify-center cursor-pointer transition-colors ${
                  toolMode === 'scale'
                    ? 'bg-[#2563EB] text-white'
                    : 'hover:bg-black/[0.06] dark:hover:bg-white/[0.08] text-[#475569] dark:text-[#CBD5E1]'
                }`}
              >
                <Scale3d className="w-3 h-3" />
              </button>

              <div className="w-px h-3.5 bg-black/[0.08] dark:bg-white/[0.1] mx-0.5" />

              {/* Friendly Camera-Relative Push Back / Push Front + Left / Right nudges */}
              <button
                type="button"
                onClick={() => handleCameraNudge('left', 0.25, false)}
                title="Move Left (←)"
                className="h-5 w-5 rounded-[5px] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] text-[#475569] dark:text-[#CBD5E1] inline-flex items-center justify-center cursor-pointer"
              >
                <ArrowLeft className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => handleCameraNudge('right', 0.25, false)}
                title="Move Right (→)"
                className="h-5 w-5 rounded-[5px] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] text-[#475569] dark:text-[#CBD5E1] inline-flex items-center justify-center cursor-pointer"
              >
                <ArrowRight className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  if (e.shiftKey) handleDepthStack('back');
                  else handleCameraNudge('back', 0.25, false);
                }}
                title="Push Back ([ · Shift+Click = Send Behind)"
                className="h-5 w-5 rounded-[5px] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] text-[#475569] dark:text-[#CBD5E1] inline-flex items-center justify-center cursor-pointer"
              >
                <SendToBack className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  if (e.shiftKey) handleDepthStack('front');
                  else handleCameraNudge('front', 0.25, false);
                }}
                title="Push Front (] · Shift+Click = Bring in Front)"
                className="h-5 w-5 rounded-[5px] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] text-[#475569] dark:text-[#CBD5E1] inline-flex items-center justify-center cursor-pointer"
              >
                <BringToFront className="w-3 h-3" />
              </button>

              <div className="w-px h-3.5 bg-black/[0.08] dark:bg-white/[0.1] mx-0.5" />

              {selectedObj && (
                <DrawColorPicker
                  mode="fill"
                  variant="dot"
                  value={selectedObj.color}
                  isDark={isDark}
                  swatches={STUDIO3D_SWATCHES}
                  label="Face"
                  tooltip="Color"
                  closeTriggerKey={primarySelectedId ?? 'none'}
                  onChange={(hex, meta) => {
                    if (hex && hex !== 'transparent') {
                      if (meta?.kind === 'custom') {
                        engineRef.current?.previewColor(selectedIdsRef.current, 'color', hex);
                      }
                      updateSelected({ color: hex }, meta?.kind === 'custom');
                    }
                  }}
                />
              )}
              {selectedObj && selectedObj.kind !== 'photo' && (
                <button
                  type="button"
                  onClick={() => handleToggleLight()}
                  title={
                    selectedObj.lightOn
                      ? 'Turn Light OFF'
                      : 'Turn Light ON (illuminates nearby 3D objects)'
                  }
                  className={`h-5 w-5 rounded-[5px] inline-flex items-center justify-center cursor-pointer transition-colors ${
                    selectedObj.lightOn
                      ? 'bg-amber-400/25 text-amber-500 dark:text-amber-300'
                      : 'hover:bg-black/[0.06] dark:hover:bg-white/[0.08] text-[#475569] dark:text-[#CBD5E1]'
                  }`}
                >
                  <Lightbulb className="w-3 h-3" />
                </button>
              )}
              {selectedObjects.length === 1 &&
                selectedObj &&
                (selectedObj.shape === 'blob' ||
                  (selectedObj.kind === 'emblem' && selectedObj.emblemId === 'blob')) && (
                  <button
                    type="button"
                    onClick={() => {
                      setInspectorOpen(true);
                      setInspectorTab('style');
                    }}
                    title="Turn Blob into 3D Icon or mount icon on Blob"
                    className="h-5 px-1.5 rounded-[5px] bg-[#2563EB]/10 hover:bg-[#2563EB]/20 text-[#2563EB] dark:text-[#60A5FA] text-[10px] font-semibold inline-flex items-center gap-0.5 cursor-pointer whitespace-nowrap"
                  >
                    <Hexagon className="w-2.5 h-2.5" />
                    <span>Icon</span>
                  </button>
                )}
              <button
                type="button"
                onClick={() => handleSitOnFloor(selectedIds)}
                title="Sit on Floor"
                className="h-5 w-5 rounded-[5px] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] text-[#475569] dark:text-[#CBD5E1] inline-flex items-center justify-center cursor-pointer"
              >
                <ArrowDownToLine className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={handleDuplicateSelected}
                title="Duplicate (Ctrl+D)"
                className="h-5 w-5 rounded-[5px] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] text-[#475569] dark:text-[#CBD5E1] inline-flex items-center justify-center cursor-pointer"
              >
                <Copy className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={handleDeleteSelected}
                title="Delete (Del)"
                className="h-5 w-5 rounded-[5px] hover:bg-rose-500/15 text-rose-500 inline-flex items-center justify-center cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          )}

        {/* 3. Floating Top-Center Toolbar */}
        {!cleanView && (
        <div className="pointer-events-none absolute top-3 inset-x-3 z-20 flex justify-center">
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className={`pointer-events-auto flex items-center gap-0.5 px-1.5 py-1 rounded-[14px] overflow-x-auto max-w-full [scrollbar-width:none] ${floatingCardCls}`}
            role="toolbar"
            aria-label="3D Canvas tools"
          >
            <button
              type="button"
              onClick={() => setToolMode('select')}
              data-lumina-tooltip="Select (Shift+Click multi-select, Double-click text)"
              data-tooltip-shortcut="V"
              aria-label="Select"
              className={toolBtnCls(toolMode === 'select')}
            >
              <MousePointer className="w-4 h-4" strokeWidth={1.8} />
            </button>
            <button
              type="button"
              onClick={() => setToolMode('orbit')}
              data-lumina-tooltip="Orbit Camera Hand"
              data-tooltip-shortcut="H"
              aria-label="Orbit Hand"
              className={toolBtnCls(toolMode === 'orbit')}
            >
              <Hand className="w-4 h-4" strokeWidth={1.8} />
            </button>

            <div className="w-px h-5 shrink-0 bg-black/[0.08] dark:bg-white/[0.08] mx-0.5" />

            <button
              type="button"
              onClick={() => setToolMode('translate')}
              data-lumina-tooltip="Move (Drag object · Alt+Drag or Alt+Wheel = Forward/Back)"
              data-tooltip-shortcut="G"
              aria-label="Move"
              className={toolBtnCls(toolMode === 'translate')}
            >
              <Move className="w-4 h-4" strokeWidth={1.8} />
            </button>
            <button
              type="button"
              onClick={() => setToolMode('rotate')}
              data-lumina-tooltip="Rotate (Drag object to Turn & Tilt · Alt+Drag = Roll)"
              data-tooltip-shortcut="R"
              aria-label="Rotate"
              className={toolBtnCls(toolMode === 'rotate')}
            >
              <RotateCw className="w-4 h-4" strokeWidth={1.8} />
            </button>
            <button
              type="button"
              onClick={() => setToolMode('scale')}
              data-lumina-tooltip="Scale (Drag object to Resize)"
              data-tooltip-shortcut="S"
              aria-label="Scale"
              className={toolBtnCls(toolMode === 'scale')}
            >
              <Scale3d className="w-4 h-4" strokeWidth={1.8} />
            </button>

            <div className="w-px h-5 shrink-0 bg-black/[0.08] dark:bg-white/[0.08] mx-0.5" />

            <button
              type="button"
              onClick={() => handleAddObject(createShapeObject('box', doc.objects.length))}
              data-lumina-tooltip="Add 3D Cube"
              data-tooltip-shortcut="B"
              aria-label="Add 3D Cube"
              className={toolBtnCls(false)}
            >
              <Box className="w-4 h-4" strokeWidth={1.8} />
            </button>
            <button
              type="button"
              onClick={() => handleAddObject(createShapeObject('sphere', doc.objects.length))}
              data-lumina-tooltip="Add 3D Sphere"
              data-tooltip-shortcut="O"
              aria-label="Add 3D Sphere"
              className={toolBtnCls(false)}
            >
              <Circle className="w-4 h-4" strokeWidth={1.8} />
            </button>

            <button
              ref={shapesBtnRef}
              type="button"
              onClick={() => togglePopoverMenu('shapes')}
              data-lumina-tooltip="More 3D Shapes, Organic Blob & Badges"
              aria-label="More 3D shapes"
              className={`h-8 px-1.5 shrink-0 rounded-lg flex items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                openMenu === 'shapes'
                  ? 'bg-black/[0.07] dark:bg-white/[0.1] text-[#181B20] dark:text-[#ECEFF4]'
                  : 'text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.05] dark:hover:bg-white/[0.07]'
              }`}
            >
              <Shapes className="w-4 h-4" strokeWidth={1.8} />
              <ChevronDown className="w-2.5 h-2.5 opacity-75" />
            </button>

            <div className="w-px h-5 shrink-0 bg-black/[0.08] dark:bg-white/[0.08] mx-0.5" />

            <button
              type="button"
              onClick={() => handleAddObject(createTextObject('YOUR TEXT', 0.9), true)}
              data-lumina-tooltip="Add 3D Text (opens slim inline editor)"
              data-tooltip-shortcut="T"
              aria-label="Add 3D Text"
              className={toolBtnCls(false)}
            >
              <Type className="w-4 h-4" strokeWidth={1.8} />
            </button>

            <button
              type="button"
              onClick={() => {
                replacePhotoTargetIdRef.current = null;
                photoInputRef.current?.click();
              }}
              data-lumina-tooltip="Add 3D Photo (or Drop / Ctrl+V any image)"
              data-tooltip-shortcut="P"
              aria-label="Add 3D Photo"
              className={toolBtnCls(false)}
            >
              <ImagePlus className="w-4 h-4" strokeWidth={1.8} />
            </button>

            <button
              ref={emblemsBtnRef}
              type="button"
              onClick={() => togglePopoverMenu('emblems')}
              data-lumina-tooltip="3D Icons, Lights, Blobs & Upload SVG"
              aria-label="3D Icons, Lights, Blobs & SVG"
              className={`h-8 px-2 shrink-0 rounded-lg flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                openMenu === 'emblems'
                  ? 'bg-black/[0.07] dark:bg-white/[0.1] text-[#181B20] dark:text-[#ECEFF4]'
                  : 'text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.05] dark:hover:bg-white/[0.07]'
              }`}
            >
              <Hexagon className="w-4 h-4 shrink-0" strokeWidth={1.8} />
              <span className="text-[11px] font-medium hidden sm:inline">Icons</span>
              <ChevronDown className="w-2.5 h-2.5 opacity-75 shrink-0" />
            </button>

            <div className="w-px h-5 shrink-0 bg-black/[0.08] dark:bg-white/[0.08] mx-0.5" />

            <button
              type="button"
              onClick={() => updateEnv({ snapToGrid: !doc.env.snapToGrid })}
              data-lumina-tooltip={doc.env.snapToGrid ? 'Snap to Grid ON (0.25 / 15°)' : 'Snap to Grid OFF'}
              data-tooltip-shortcut="M"
              aria-label="Snap to Grid"
              className={toolBtnCls(doc.env.snapToGrid)}
            >
              <Magnet className="w-4 h-4" strokeWidth={1.8} />
            </button>

            <DrawColorPicker
              mode="fill"
              variant="icon"
              value={selectedObj?.color ?? '#2563EB'}
              isDark={isDark}
              swatches={STUDIO3D_SWATCHES}
              disabled={!selectedObj}
              label="Face"
              tooltip={selectedObj ? 'Color' : 'Select object'}
              closeTriggerKey={primarySelectedId ?? 'none'}
              onChange={(hex, meta) => {
                if (hex && hex !== 'transparent') {
                  if (meta?.kind === 'custom') {
                    engineRef.current?.previewColor(selectedIdsRef.current, 'color', hex);
                  }
                  updateSelected({ color: hex }, meta?.kind === 'custom');
                }
              }}
            />
          </div>
        </div>
        )}

        {/* 4. Floating Left Drawer (Style Looks & Templates OR Layers) */}
        {!cleanView && leftDrawer !== 'none' && (
          <aside
            onPointerDown={(e) => e.stopPropagation()}
            onWheel={(e) => e.stopPropagation()}
            className={`absolute left-3 top-[58px] bottom-[56px] z-20 w-[252px] sm:w-[264px] max-w-[calc(100vw-24px)] rounded-[14px] flex flex-col overflow-hidden ${floatingCardCls}`}
          >
            <div className="px-3 py-2 border-b border-black/[0.06] dark:border-white/[0.07] flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-1.5 min-w-0">
                {leftDrawer === 'templates' ? (
                  templateDrawerTab === 'looks' ? (
                    <Palette className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA] shrink-0" />
                  ) : (
                    <LayoutGrid className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA] shrink-0" />
                  )
                ) : (
                  <Layers className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA] shrink-0" />
                )}
                <span className="text-xs font-semibold truncate">
                  {leftDrawer === 'templates'
                    ? templateDrawerTab === 'looks'
                      ? 'Style Looks'
                      : 'Scene Templates'
                    : `Objects (${doc.objects.length})`}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setLeftDrawer('none')}
                className="h-6 w-6 rounded-md inline-flex items-center justify-center text-[#64748B] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {leftDrawer === 'templates' && (
              <div className="flex-1 min-h-0 flex flex-col">
                {/* Primary Tab: Style Looks (restyles your design!) vs Scene Templates */}
                <div className="px-2.5 pt-2 pb-1.5 space-y-1.5 border-b border-black/[0.05] dark:border-white/[0.06]">
                  <div className="grid grid-cols-2 gap-0.5 p-0.5 rounded-[8px] bg-black/[0.045] dark:bg-white/[0.06]">
                    <button
                      type="button"
                      onClick={() => setTemplateDrawerTab('looks')}
                      title="Restyle ONLY the look, colors, materials & lighting of your current design"
                      className={miniSegCls(templateDrawerTab === 'looks')}
                    >
                      Style Looks
                    </button>
                    <button
                      type="button"
                      onClick={() => setTemplateDrawerTab('scenes')}
                      title="Insert or replace with pre-built 3D scenes"
                      className={miniSegCls(templateDrawerTab === 'scenes')}
                    >
                      Scenes
                    </button>
                  </div>

                  {templateDrawerTab === 'looks' ? (
                    <>
                      <div className="flex items-center gap-1">
                        <div className="flex-1 grid grid-cols-2 gap-0.5 p-0.5 rounded-[7px] bg-black/[0.04] dark:bg-white/[0.05]">
                          <button
                            type="button"
                            onClick={() => setStyleLookKeepShape(false)}
                            title="Transforms full 3D style: font, depth, bevel, arch/outline, materials & stage"
                            className={miniSegCls(!styleLookKeepShape)}
                          >
                            Full Style
                          </button>
                          <button
                            type="button"
                            onClick={() => setStyleLookKeepShape(true)}
                            title="Keeps your current font, depth & curve — updates finish & lighting only"
                            className={miniSegCls(styleLookKeepShape)}
                          >
                            Finish Only
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setStyleLookScope((s) =>
                              s === 'all' && selectedIds.length > 0 ? 'selected' : 'all'
                            )
                          }
                          disabled={selectedIds.length === 0 && styleLookScope === 'all'}
                          title={
                            styleLookScope === 'selected'
                              ? 'Applying to selected object(s) only'
                              : 'Applying to entire design (click to switch to Selected)'
                          }
                          className={`h-[26px] px-1.5 rounded-[7px] border text-[10px] font-medium whitespace-nowrap cursor-pointer transition-colors disabled:opacity-45 ${
                            styleLookScope === 'selected'
                              ? 'border-[#2563EB]/45 bg-[#2563EB]/10 text-[#2563EB] dark:text-[#60A5FA]'
                              : 'border-black/[0.08] dark:border-white/[0.1] text-[#64748B] dark:text-[#94A3B8]'
                          }`}
                        >
                          {styleLookScope === 'selected' ? 'Sel' : 'All'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setStyleLookIncludeStage((v) => !v)}
                          title={
                            styleLookIncludeStage
                              ? 'Also updates studio stage floor & lighting'
                              : 'Keeps your current stage & lighting'
                          }
                          className={`h-[26px] px-1.5 rounded-[7px] border text-[10px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                            styleLookIncludeStage
                              ? 'border-[#2563EB]/45 bg-[#2563EB]/10 text-[#2563EB] dark:text-[#60A5FA]'
                              : 'border-black/[0.08] dark:border-white/[0.1] text-[#64748B] dark:text-[#94A3B8]'
                          }`}
                        >
                          Stage
                        </button>
                      </div>
                      <div className="flex items-center gap-1 flex-wrap">
                        {STYLE_LOOK_CATEGORIES.map((cat) => (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => setStyleLookCategory(cat)}
                            className={miniSegCls(styleLookCategory === cat)}
                          >
                            {cat}
                          </button>
                        ))}
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="grid grid-cols-2 gap-0.5 p-0.5 rounded-[7px] bg-black/[0.04] dark:bg-white/[0.05]">
                        <button
                          type="button"
                          onClick={() => setTemplateInsertMode('add')}
                          className={miniSegCls(templateInsertMode === 'add')}
                        >
                          + Add
                        </button>
                        <button
                          type="button"
                          onClick={() => setTemplateInsertMode('replace')}
                          className={miniSegCls(templateInsertMode === 'replace')}
                        >
                          Replace
                        </button>
                      </div>
                      <div className="flex items-center gap-1 flex-wrap">
                        {TEMPLATE_CATEGORIES.map((cat) => (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => setTemplateCategory(cat)}
                            className={miniSegCls(templateCategory === cat)}
                          >
                            {cat}
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </div>

                {templateDrawerTab === 'looks' ? (
                  <div className="flex-1 overflow-y-auto island-scroll p-2 grid grid-cols-2 gap-1.5 content-start">
                    {filteredStyleLooks.map((look) => {
                      const isActiveLook = activeStyleLookId === look.id;
                      return (
                        <button
                          key={look.id}
                          type="button"
                          onClick={() => handleApplyStyleLook(look)}
                          title={look.subtitle}
                          className={`group p-1 rounded-[10px] border text-left cursor-pointer transition-colors ${
                            isActiveLook
                              ? 'border-[#2563EB] bg-[#2563EB]/[0.07]'
                              : 'border-black/[0.07] dark:border-white/[0.08] bg-black/[0.015] dark:bg-white/[0.02] hover:border-[#2563EB]/45'
                          }`}
                        >
                          <div className="w-full h-[60px] rounded-[7px] mb-1 overflow-hidden border border-black/10 dark:border-white/10">
                            <StyleLookThumbnail variant={look.thumbnail} />
                          </div>
                          <div className="px-0.5 text-[11px] font-semibold truncate text-[#181B20] dark:text-[#ECEFF4]">
                            {look.name}
                          </div>
                          <div className="px-0.5 text-[9.5px] text-[#64748B] dark:text-[#94A3B8] truncate">
                            {look.badge}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="flex-1 overflow-y-auto island-scroll p-2 grid grid-cols-2 gap-1.5 content-start">
                    {filteredTemplates.map((tpl) => {
                      const emSvg = tpl.emblemId ? emblemMap.get(tpl.emblemId) : undefined;
                      return (
                        <div
                          key={tpl.id}
                          className="group relative p-1 rounded-[10px] border border-black/[0.07] dark:border-white/[0.08] bg-black/[0.015] dark:bg-white/[0.02] hover:border-[#2563EB]/45 transition-colors"
                        >
                          <button
                            type="button"
                            onClick={() => handleApplyTemplate(tpl)}
                            title={tpl.subtitle}
                            className="w-full text-left cursor-pointer"
                          >
                            <SceneTemplateThumbnail tpl={tpl} emblemSvg={emSvg} />
                            <div className="mt-1 px-0.5 text-[11px] font-semibold truncate text-[#181B20] dark:text-[#ECEFF4]">
                              {tpl.name}
                            </div>
                            <div className="px-0.5 text-[9.5px] text-[#64748B] dark:text-[#94A3B8] truncate">
                              {tpl.category}
                            </div>
                          </button>
                          {doc.objects.length > 0 && (
                            <div className="absolute top-1.5 right-1.5 flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                              <button
                                type="button"
                                onClick={() => handleApplySceneTemplateLook(tpl)}
                                title="Apply this template's 3D style onto your current design"
                                className="h-5 w-5 rounded-[6px] bg-white/95 dark:bg-[#151923]/95 border border-black/15 dark:border-white/15 text-[#2563EB] dark:text-[#60A5FA] inline-flex items-center justify-center cursor-pointer"
                              >
                                <Palette className="w-2.5 h-2.5" />
                              </button>
                              {templateInsertMode === 'add' && (
                                <button
                                  type="button"
                                  onClick={() => handleApplyTemplate(tpl, 'replace')}
                                  title="Replace entire scene"
                                  className="h-5 w-5 rounded-[6px] bg-white/95 dark:bg-[#151923]/95 border border-black/15 dark:border-white/15 text-[#475569] dark:text-[#CBD5E1] inline-flex items-center justify-center cursor-pointer"
                                >
                                  <Replace className="w-2.5 h-2.5" />
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {leftDrawer === 'layers' && (
              <div className="flex-1 overflow-y-auto island-scroll p-2 space-y-1">
                {(canGroupSelection || hasGroupedSelection) && (
                  <div className="flex items-center gap-1 pb-1.5 mb-1 border-b border-black/[0.06] dark:border-white/[0.07]">
                    {canGroupSelection && (
                      <button
                        type="button"
                        onClick={handleGroupSelection}
                        className="flex-1 h-6 px-2 rounded-[6px] bg-[#2563EB]/10 hover:bg-[#2563EB]/20 text-[#2563EB] dark:text-[#60A5FA] text-[10.5px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Group className="w-3 h-3" />
                        <span>Group ({selectedObjects.length})</span>
                      </button>
                    )}
                    {hasGroupedSelection && (
                      <button
                        type="button"
                        onClick={handleUngroupSelection}
                        className="flex-1 h-6 px-2 rounded-[6px] bg-black/[0.04] dark:bg-white/[0.06] hover:bg-black/[0.08] dark:hover:bg-white/[0.1] text-[#475569] dark:text-[#CBD5E1] text-[10.5px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Ungroup className="w-3 h-3" />
                        <span>Ungroup</span>
                      </button>
                    )}
                  </div>
                )}
                {doc.objects.length === 0 ? (
                  <p className="text-[11px] text-[#64748B] text-center py-6">No objects on canvas</p>
                ) : (
                  doc.objects.map((obj) => {
                    const isSel = selectedIds.includes(obj.id);
                    return (
                      <div
                        key={obj.id}
                        className={`group px-2 py-1.5 rounded-[8px] flex items-center gap-1.5 text-xs transition-colors ${
                          isSel
                            ? 'bg-[#2563EB]/12 text-[#2563EB] dark:text-[#60A5FA]'
                            : 'hover:bg-black/[0.04] dark:hover:bg-white/[0.05]'
                        }`}
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/15 dark:border-white/20"
                          style={{ backgroundColor: obj.color }}
                        />
                        <button
                          type="button"
                          onClick={(e) => {
                            const targetIds = expandGroupIds(obj.id, e.altKey);
                            setSelectedIds((prev) => {
                              if (!e.shiftKey) return targetIds;
                              const allIn = targetIds.every((id) => prev.includes(id));
                              if (allIn) {
                                const rm = new Set(targetIds);
                                return prev.filter((x) => !rm.has(x));
                              }
                              return Array.from(new Set([...prev, ...targetIds]));
                            });
                            setInspectorOpen(true);
                          }}
                          onDoubleClick={() => {
                            if (obj.kind === 'text') openInlineTextEditorFor(obj.id);
                            else engineRef.current?.focusObject(obj.id);
                          }}
                          className="flex-1 min-w-0 text-left truncate font-medium text-[11.5px] cursor-pointer inline-flex items-center gap-1"
                        >
                          <span className="truncate">{obj.name}</span>
                          {obj.groupId && (
                            <span
                              title="Grouped object (Alt+Click to select individually)"
                              className="shrink-0 px-1 py-px rounded bg-[#2563EB]/12 text-[#2563EB] dark:text-[#60A5FA] text-[8.5px] font-semibold uppercase"
                            >
                              Grp
                            </span>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => updateObjectsByIds([obj.id], { visible: !obj.visible }, false)}
                          className="p-0.5 opacity-70 hover:opacity-100 cursor-pointer"
                          title={obj.visible ? 'Hide' : 'Show'}
                        >
                          {obj.visible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => updateObjectsByIds([obj.id], { locked: !obj.locked }, false)}
                          className="p-0.5 opacity-70 hover:opacity-100 cursor-pointer"
                          title={obj.locked ? 'Unlock' : 'Lock'}
                        >
                          {obj.locked ? <Lock className="w-3 h-3" /> : <LockOpen className="w-3 h-3" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            commitDoc(
                              (p) => ({ ...p, objects: p.objects.filter((o) => o.id !== obj.id) }),
                              false
                            );
                            setSelectedIds((prev) => prev.filter((x) => x !== obj.id));
                          }}
                          className="p-0.5 text-rose-500 opacity-0 group-hover:opacity-100 cursor-pointer"
                          title="Delete"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </aside>
        )}

        {/* 5. Compact 3-Tab Floating Right Inspector (Style | Edge | Move) */}
        {!cleanView && inspectorOpen && (
          <aside
            aria-label="3D Properties"
            onPointerDown={(e) => e.stopPropagation()}
            onWheel={(e) => e.stopPropagation()}
            className={`absolute right-3 top-[58px] ${
              viewCubeOpen && !isNarrowStage
                ? 'max-h-[calc(100%-194px)]'
                : 'max-h-[calc(100%-74px)]'
            } z-20 w-[238px] sm:w-[248px] max-w-[calc(100vw-24px)] overflow-y-auto island-scroll rounded-[14px] p-3 space-y-2.5 ${floatingCardCls}`}
          >
            {selectedObj ? (
              <>
                {/* Header: Name + Actions */}
                <div className="flex items-center justify-between gap-1 pb-1.5 border-b border-black/[0.06] dark:border-white/[0.07]">
                  {selectedObjects.length > 1 ? (
                    <span className="flex-1 min-w-0 text-[11.5px] font-semibold text-[#2563EB] dark:text-[#60A5FA] truncate">
                      {selectedObjects.length} parts
                    </span>
                  ) : (
                    <input
                      value={selectedObj.name}
                      onChange={(e) => updateSelected({ name: e.target.value })}
                      className="flex-1 min-w-0 bg-transparent text-[11.5px] font-semibold tracking-[-0.01em] outline-none truncate select-text"
                    />
                  )}
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => engineRef.current?.focusObjects(selectedIds)}
                      title="Focus (F)"
                      className="h-6 w-6 rounded-md hover:bg-black/[0.06] dark:hover:bg-white/[0.09] text-[#475569] dark:text-[#CBD5E1] inline-flex items-center justify-center cursor-pointer"
                    >
                      <Focus className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={handleDuplicateSelected}
                      title="Duplicate (Ctrl+D)"
                      className="h-6 w-6 rounded-md hover:bg-black/[0.06] dark:hover:bg-white/[0.09] text-[#475569] dark:text-[#CBD5E1] inline-flex items-center justify-center cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={handleDeleteSelected}
                      title="Delete (Del)"
                      className="h-6 w-6 rounded-md hover:bg-rose-500/15 text-rose-500 inline-flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setInspectorOpen(false)}
                      title="Close (I)"
                      className="h-6 w-6 rounded-md hover:bg-black/[0.06] dark:hover:bg-white/[0.09] text-[#64748B] inline-flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                {/* Multi-Select Clickable Parts Strip (1-click isolate any bit of a template!) */}
                {selectedObjects.length > 1 && (
                  <div className="flex flex-wrap gap-1 pb-1.5 border-b border-black/[0.06] dark:border-white/[0.07]">
                    {selectedObjects.map((part) => (
                      <button
                        key={part.id}
                        type="button"
                        onClick={() => setSelectedIds([part.id])}
                        title={`Edit ${part.name}`}
                        className="h-5 px-1.5 rounded-[5px] border border-black/[0.08] dark:border-white/[0.1] hover:border-[#2563EB]/60 hover:bg-[#2563EB]/10 inline-flex items-center gap-1 max-w-[96px] cursor-pointer transition-colors"
                      >
                        <span
                          className="w-2 h-2 rounded-full shrink-0 border border-black/15"
                          style={{ backgroundColor: part.color }}
                        />
                        <span className="text-[10px] font-medium truncate">{part.name}</span>
                      </button>
                    ))}
                  </div>
                )}

                {/* 3-Tab Switcher: Style/Photo | Edge/Frame | Move */}
                <div className="grid grid-cols-3 gap-0.5 p-0.5 rounded-[8px] bg-black/[0.045] dark:bg-white/[0.06]">
                  {(
                    [
                      {
                        id: 'style',
                        label:
                          selectedObjects.length === 1 && selectedObj.kind === 'photo'
                            ? 'Photo'
                            : 'Style',
                      },
                      {
                        id: 'edge',
                        label:
                          selectedObjects.length === 1 && selectedObj.kind === 'photo'
                            ? 'Frame'
                            : 'Edge',
                      },
                      { id: 'move', label: 'Move' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setInspectorTab(tab.id)}
                      className={miniSegCls(inspectorTab === tab.id)}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {/* PHOTO INSPECTOR (Photo Filter/Grading & 3D Frame/Mockup Tabs) */}
                {selectedObjects.length === 1 &&
                  selectedObj.kind === 'photo' &&
                  (inspectorTab === 'style' || inspectorTab === 'edge') && (
                    <div className="space-y-3">
                      <PhotoInspectorPanel
                        tab={inspectorTab}
                        obj={selectedObj}
                        isDark={isDark}
                        swatches={STUDIO3D_SWATCHES}
                        onUpdate={updateSelected}
                        onReplacePhoto={() => {
                          replacePhotoTargetIdRef.current = selectedObj.id;
                          photoInputRef.current?.click();
                        }}
                        onCompareOriginal={(active) =>
                          engineRef.current?.setPhotoCompareOriginal(active ? selectedObj.id : null)
                        }
                      />
                      {inspectorTab === 'style' && (
                        <div className="space-y-1.5 pt-2 border-t border-black/[0.06] dark:border-white/[0.07]">
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
                              3D Motion
                            </span>
                            {selectedObj.motion && selectedObj.motion !== 'none' && (
                              <span className="text-[10px] font-mono tabular-nums text-[#2563EB] dark:text-[#60A5FA]">
                                {(selectedObj.motionSpeed ?? 1).toFixed(1)}×
                              </span>
                            )}
                          </div>
                          <div className="grid grid-cols-4 gap-0.5 p-0.5 rounded-[7px] bg-black/[0.04] dark:bg-white/[0.05]">
                            {MOTION_OPTIONS.map((m) => (
                              <button
                                key={m.id}
                                type="button"
                                onClick={() => {
                                  updateSelected({ motion: m.id }, false);
                                  if (m.id !== 'none' && doc.env.motionPlaying === false) {
                                    updateEnv({ motionPlaying: true });
                                  }
                                }}
                                className={miniSegCls((selectedObj.motion ?? 'none') === m.id)}
                              >
                                {m.label}
                              </button>
                            ))}
                          </div>
                          {selectedObj.motion && selectedObj.motion !== 'none' && (
                            <input
                              type="range"
                              min={0.3}
                              max={2.5}
                              step={0.1}
                              value={selectedObj.motionSpeed ?? 1}
                              onChange={(e) =>
                                updateSelected({ motionSpeed: parseFloat(e.target.value) })
                              }
                              title="Motion speed"
                              className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
                            />
                          )}
                        </div>
                      )}
                    </div>
                  )}

                {/* TAB 1: STYLE (Content + DrawColorPicker Face/Gradient/Edge + 12 Finishes + Motion) */}
                {inspectorTab === 'style' &&
                  !(selectedObjects.length === 1 && selectedObj.kind === 'photo') && (
                  <div className="space-y-2">
                    {/* 3D Text content + 12 Fonts + Hollow Neon Outline + Curve/Arch */}
                    {selectedObjects.length === 1 && selectedObj.kind === 'text' && (
                      <div className="space-y-1.5 pb-2 border-b border-black/[0.06] dark:border-white/[0.07]">
                        <div className="flex items-center gap-1">
                          <textarea
                            rows={2}
                            value={selectedObj.text ?? ''}
                            maxLength={60}
                            onChange={(e) => {
                              const val = e.target.value;
                              const first = val.split('\n')[0]?.trim() || '3D';
                              updateSelected(
                                { text: val, name: `Text "${first.slice(0, 18)}"` },
                                true
                              );
                            }}
                            placeholder="Text…"
                            className="flex-1 min-w-0 px-2 py-1 rounded-[7px] border border-black/[0.1] dark:border-white/[0.12] bg-black/[0.02] dark:bg-white/[0.04] text-xs font-medium text-[#181B20] dark:text-[#ECEFF4] outline-none focus:border-[#2563EB] resize-none select-text leading-snug"
                          />
                          <div className="flex flex-col gap-1 self-stretch">
                            <button
                              type="button"
                              onClick={() =>
                                updateSelected({ uppercase: !selectedObj.uppercase }, false)
                              }
                              title="ALL CAPS"
                              className={`flex-1 px-1.5 rounded-[6px] text-[10px] font-semibold cursor-pointer transition-colors ${
                                selectedObj.uppercase
                                  ? 'bg-[#2563EB] text-white'
                                  : 'bg-black/[0.04] dark:bg-white/[0.06] text-[#64748B] hover:text-[#181B20] dark:hover:text-[#ECEFF4]'
                              }`}
                            >
                              AA
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                updateSelected({ textOutline: !selectedObj.textOutline }, false)
                              }
                              title="Hollow Neon Tube Outline"
                              className={`flex-1 px-1.5 rounded-[6px] text-[9.5px] font-semibold cursor-pointer transition-colors ${
                                selectedObj.textOutline
                                  ? 'bg-[#2563EB] text-white'
                                  : 'bg-black/[0.04] dark:bg-white/[0.06] text-[#64748B] hover:text-[#181B20] dark:hover:text-[#ECEFF4]'
                              }`}
                            >
                              Line
                            </button>
                          </div>
                        </div>
                        <div className="grid grid-cols-4 gap-0.5 p-0.5 rounded-[7px] bg-black/[0.04] dark:bg-white/[0.05]">
                          {STUDIO3D_FONTS.map((f) => (
                            <button
                              key={f.id}
                              type="button"
                              onClick={() =>
                                updateSelected({ fontId: f.id, customFontFamily: undefined }, false)
                              }
                              className={miniSegCls(
                                !selectedObj.customFontFamily && selectedObj.fontId === f.id
                              )}
                            >
                              {f.label}
                            </button>
                          ))}
                        </div>
                        {/* Custom Font Upload (.ttf / .otf / .woff / .woff2) */}
                        <div className="flex flex-wrap items-center gap-1 pt-0.5">
                          <button
                            type="button"
                            onClick={() => fontInputRef.current?.click()}
                            title="Upload local .ttf, .otf, .woff, or .woff2 font"
                            className="h-[22px] px-1.5 rounded-[5px] bg-[#2563EB]/10 hover:bg-[#2563EB]/20 text-[#2563EB] dark:text-[#60A5FA] text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Upload className="w-2.5 h-2.5" />
                            <span>+ Font</span>
                          </button>
                          {(doc.customFonts ?? []).map((cf) => {
                            const activeCustom = selectedObj.customFontFamily === cf.family;
                            return (
                              <button
                                key={cf.family}
                                type="button"
                                onClick={() =>
                                  updateSelected({ customFontFamily: cf.family }, false)
                                }
                                title={`Use custom font "${cf.name}"`}
                                className={`h-[22px] px-1.5 rounded-[5px] text-[10px] font-medium max-w-[96px] truncate cursor-pointer transition-colors ${
                                  activeCustom
                                    ? 'bg-[#2563EB] text-white'
                                    : 'bg-black/[0.05] dark:bg-white/[0.07] text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.09] dark:hover:bg-white/[0.12]'
                                }`}
                              >
                                {cf.name}
                              </button>
                            );
                          })}
                        </div>
                        {/* Direct Curved, Arched & Wave 3D Text Sliders */}
                        <div className="grid grid-cols-3 gap-1.5 pt-0.5">
                          <label className="block space-y-0.5">
                            <div className="flex justify-between text-[9.5px] text-[#64748B]">
                              <span>Curve</span>
                              <span className="font-mono tabular-nums">
                                {(selectedObj.curveArc ?? 0).toFixed(2)}
                              </span>
                            </div>
                            <input
                              type="range"
                              min={-0.55}
                              max={0.55}
                              step={0.02}
                              value={selectedObj.curveArc ?? 0}
                              onChange={(e) =>
                                updateSelected({ curveArc: parseFloat(e.target.value) })
                              }
                              onDoubleClick={() => updateSelected({ curveArc: 0 }, false)}
                              title="Curved 3D arc (double-click to flatten)"
                              className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
                            />
                          </label>
                          <label className="block space-y-0.5">
                            <div className="flex justify-between text-[9.5px] text-[#64748B]">
                              <span>Arch</span>
                              <span className="font-mono tabular-nums">
                                {(selectedObj.verticalArch ?? 0).toFixed(2)}
                              </span>
                            </div>
                            <input
                              type="range"
                              min={-0.35}
                              max={0.35}
                              step={0.02}
                              value={selectedObj.verticalArch ?? 0}
                              onChange={(e) =>
                                updateSelected({ verticalArch: parseFloat(e.target.value) })
                              }
                              onDoubleClick={() => updateSelected({ verticalArch: 0 }, false)}
                              title="Vertical bridge arch (double-click to flatten)"
                              className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
                            />
                          </label>
                          <label className="block space-y-0.5">
                            <div className="flex justify-between text-[9.5px] text-[#64748B]">
                              <span>Wave</span>
                              <span className="font-mono tabular-nums">
                                {(selectedObj.textWave ?? 0).toFixed(2)}
                              </span>
                            </div>
                            <input
                              type="range"
                              min={-1}
                              max={1}
                              step={0.05}
                              value={selectedObj.textWave ?? 0}
                              onChange={(e) =>
                                updateSelected({ textWave: parseFloat(e.target.value) })
                              }
                              onDoubleClick={() => updateSelected({ textWave: 0 }, false)}
                              title="Sinusoidal wave bend (double-click to flatten)"
                              className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
                            />
                          </label>
                        </div>
                      </div>
                    )}

                    {/* All 36 Emblems Swapper + Blob Backing + Replace .SVG */}
                    {selectedObjects.length === 1 &&
                      (selectedObj.kind === 'emblem' || selectedObj.kind === 'svg') && (
                        <div className="space-y-1.5 pb-2 border-b border-black/[0.06] dark:border-white/[0.07]">
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
                              Icon
                            </span>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={handleWrapIconInBlob}
                                title="Place a sculpted 3D Organic Blob behind this icon"
                                className="h-5 px-1.5 rounded-[5px] bg-black/[0.05] dark:bg-white/[0.07] hover:bg-[#2563EB]/15 hover:text-[#2563EB] text-[10px] font-medium inline-flex items-center gap-0.5 cursor-pointer"
                              >
                                <Droplet className="w-2.5 h-2.5" />
                                <span>+ Blob</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  replaceSvgTargetIdRef.current = selectedObj.id;
                                  svgInputRef.current?.click();
                                }}
                                className="h-5 px-1.5 rounded-[5px] bg-[#2563EB]/10 hover:bg-[#2563EB]/20 text-[#2563EB] dark:text-[#60A5FA] text-[10px] font-medium inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Upload className="w-2.5 h-2.5" />
                                <span>.SVG</span>
                              </button>
                            </div>
                          </div>
                          <div className="grid grid-cols-6 gap-1 max-h-[126px] overflow-y-auto island-scroll pr-0.5">
                            {STUDIO3D_EMBLEMS.map((em) => (
                              <button
                                key={em.id}
                                type="button"
                                onClick={() =>
                                  updateSelected(
                                    {
                                      kind: 'emblem',
                                      emblemId: em.id,
                                      customSvg: undefined,
                                      name: em.label,
                                    },
                                    false
                                  )
                                }
                                title={em.defaultLight ? `${em.label} (Light ready)` : em.label}
                                className={`h-7 rounded-[6px] border flex items-center justify-center cursor-pointer transition-colors ${
                                  selectedObj.kind === 'emblem' && selectedObj.emblemId === em.id
                                    ? 'border-[#2563EB] bg-[#2563EB]/12 text-[#2563EB]'
                                    : 'border-black/[0.07] dark:border-white/[0.08] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                                }`}
                              >
                                <span
                                  className="w-3.5 h-3.5 block [&>svg]:w-full [&>svg]:h-full [&>svg]:fill-current"
                                  dangerouslySetInnerHTML={{ __html: em.svg }}
                                />
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                    {/* Shape / Badge Swapper (all 6 badges + all 13 solids incl. Organic Blob) */}
                    {selectedObjects.length === 1 && selectedObj.kind === 'shape' && (
                      <div className="space-y-1.5 pb-2 border-b border-black/[0.06] dark:border-white/[0.07]">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
                            {selectedObj.shape?.startsWith('plate-') ? 'Badge' : 'Solid'}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              updateSelected(
                                {
                                  shape: selectedObj.shape?.startsWith('plate-')
                                    ? 'box'
                                    : 'plate-hex',
                                },
                                false
                              )
                            }
                            className="text-[10px] font-medium text-[#2563EB] dark:text-[#60A5FA] hover:underline cursor-pointer"
                          >
                            {selectedObj.shape?.startsWith('plate-') ? 'Solids →' : 'Badges →'}
                          </button>
                        </div>
                        <div className="grid grid-cols-3 gap-0.5 p-0.5 rounded-[7px] bg-black/[0.04] dark:bg-white/[0.05]">
                          {(selectedObj.shape?.startsWith('plate-')
                            ? BADGE_SHAPE_OPTIONS
                            : SOLID_SHAPE_OPTIONS
                          ).map((sh) => (
                            <button
                              key={sh.id}
                              type="button"
                              onClick={() =>
                                updateSelected(
                                  {
                                    shape: sh.id,
                                    ...(sh.id === 'blob'
                                      ? {
                                          blobMorph: selectedObj.blobMorph ?? 0.28,
                                          blobSeed: selectedObj.blobSeed ?? 12,
                                        }
                                      : {}),
                                  },
                                  false
                                )
                              }
                              className={miniSegCls(selectedObj.shape === sh.id)}
                            >
                              {sh.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Turn Blob into Icon (OR Mount 3D Icon onto Blob front!) */}
                    {selectedObjects.length === 1 &&
                      (selectedObj.shape === 'blob' ||
                        (selectedObj.kind === 'emblem' && selectedObj.emblemId === 'blob')) && (
                        <div className="space-y-1.5 pb-2 border-b border-black/[0.06] dark:border-white/[0.07]">
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
                              Blob → Icon
                            </span>
                            <div className="grid grid-cols-2 gap-0.5 p-0.5 rounded-[6px] bg-black/[0.04] dark:bg-white/[0.05]">
                              <button
                                type="button"
                                onClick={() => setBlobIconMode('convert')}
                                className={`h-4 px-1.5 rounded-[4px] text-[9.5px] font-medium cursor-pointer transition-colors ${
                                  blobIconMode === 'convert'
                                    ? 'bg-[#2563EB] text-white'
                                    : 'text-[#64748B] dark:text-[#94A3B8]'
                                }`}
                              >
                                Convert
                              </button>
                              <button
                                type="button"
                                onClick={() => setBlobIconMode('mount')}
                                className={`h-4 px-1.5 rounded-[4px] text-[9.5px] font-medium cursor-pointer transition-colors ${
                                  blobIconMode === 'mount'
                                    ? 'bg-[#2563EB] text-white'
                                    : 'text-[#64748B] dark:text-[#94A3B8]'
                                }`}
                              >
                                + Mount
                              </button>
                            </div>
                          </div>
                          <div className="grid grid-cols-6 gap-1">
                            {BLOB_QUICK_ICON_IDS.map((id) => {
                              const em = STUDIO3D_EMBLEMS.find((e) => e.id === id);
                              if (!em) return null;
                              return (
                                <button
                                  key={em.id}
                                  type="button"
                                  onClick={() => handleTurnBlobIntoIcon(em.id, blobIconMode)}
                                  title={
                                    blobIconMode === 'convert'
                                      ? `Turn blob into ${em.label} icon`
                                      : `Mount ${em.label} icon onto blob`
                                  }
                                  className="h-7 rounded-[6px] border border-black/[0.07] dark:border-white/[0.08] hover:border-[#2563EB] hover:bg-[#2563EB]/10 hover:text-[#2563EB] flex items-center justify-center cursor-pointer transition-colors"
                                >
                                  <span
                                    className="w-3.5 h-3.5 block [&>svg]:w-full [&>svg]:h-full [&>svg]:fill-current"
                                    dangerouslySetInnerHTML={{ __html: em.svg }}
                                  />
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                    {/* Colors via Shared Canvas DrawColorPicker (Face + Edge/Rim) */}
                    <div className="space-y-1.5 pb-2 border-b border-black/[0.06] dark:border-white/[0.07]">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
                          Color
                        </span>
                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={handleCopyStyle}
                            title="Copy Style (Alt+C)"
                            className="h-5 w-5 rounded hover:bg-black/[0.06] dark:hover:bg-white/[0.08] text-[#64748B] inline-flex items-center justify-center cursor-pointer"
                          >
                            <ClipboardCopy className="w-3 h-3" />
                          </button>
                          {copiedStyle && (
                            <button
                              type="button"
                              onClick={handlePasteStyle}
                              title="Paste Style (Alt+V)"
                              className="h-5 w-5 rounded hover:bg-[#2563EB]/15 text-[#2563EB] inline-flex items-center justify-center cursor-pointer"
                            >
                              <ClipboardPaste className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>

                      <div
                        className={`grid gap-1.5 ${
                          supportsDualEdge(selectedObj) ? 'grid-cols-2' : 'grid-cols-1'
                        }`}
                      >
                        <DrawColorPicker
                          mode="fill"
                          variant="field"
                          value={selectedObj.color}
                          isDark={isDark}
                          swatches={STUDIO3D_SWATCHES}
                          label="Face"
                          tooltip="Face color"
                          closeTriggerKey={primarySelectedId ?? 'none'}
                          onChange={(hex, meta) => {
                            if (hex && hex !== 'transparent') {
                              if (meta?.kind === 'custom') {
                                engineRef.current?.previewColor(selectedIdsRef.current, 'color', hex);
                              }
                              updateSelected({ color: hex }, meta?.kind === 'custom');
                            }
                          }}
                        />
                        {supportsDualEdge(selectedObj) && (
                          <DrawColorPicker
                            mode="stroke"
                            variant="field"
                            value={selectedObj.sideColor ?? selectedObj.color}
                            isDark={isDark}
                            swatches={STUDIO3D_SWATCHES}
                            label={selectedObj.shape?.startsWith('plate-') ? 'Rim' : 'Edge'}
                            tooltip="Edge / Rim color"
                            closeTriggerKey={primarySelectedId ?? 'none'}
                            onChange={(hex, meta) => {
                              if (hex && hex !== 'transparent') {
                                if (meta?.kind === 'custom') {
                                  engineRef.current?.previewColor(selectedIdsRef.current, 'sideColor', hex);
                                }
                                updateSelected({ sideColor: hex }, meta?.kind === 'custom');
                              }
                            }}
                          />
                        )}
                      </div>

                      {/* 2-Color Gradient Strip + 1-Click Smart Harmony + 2nd Color Picker */}
                      <div className="space-y-1.5 pt-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] font-medium text-[#64748B] dark:text-[#94A3B8]">
                            2-Color Gradient
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={handleCycleColorHarmony}
                              title="Cycle curated Face + Edge + Finish color harmony"
                              className="inline-flex items-center gap-1 text-[10px] font-medium text-[#2563EB] dark:text-[#60A5FA] hover:underline cursor-pointer"
                            >
                              <Shuffle className="w-2.5 h-2.5" />
                              <span>Harmony</span>
                            </button>
                            {selectedObj.gradientColor ? (
                              <button
                                type="button"
                                onClick={() => updateSelected({ gradientColor: undefined }, false)}
                                className="text-[10px] font-medium text-rose-500 hover:underline cursor-pointer"
                              >
                                Clear
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  updateSelected(
                                    { gradientColor: '#38BDF8', gradientAngle: 45 },
                                    false
                                  )
                                }
                                className="text-[10px] font-medium text-[#2563EB] dark:text-[#60A5FA] hover:underline cursor-pointer"
                              >
                                + Enable
                              </button>
                            )}
                          </div>
                        </div>
                        <div className="grid grid-cols-8 gap-1">
                          {GRADIENT_PAIR_PRESETS.map((gp) => (
                            <button
                              key={gp.label}
                              type="button"
                              title={`Gradient: ${gp.label}`}
                              onClick={() =>
                                updateSelected(
                                  {
                                    color: gp.from,
                                    gradientColor: gp.to,
                                    gradientAngle: gp.angle,
                                  },
                                  false
                                )
                              }
                              className="h-4 rounded-[4px] border border-black/15 dark:border-white/15 cursor-pointer transition-transform hover:scale-110"
                              style={{
                                background: `linear-gradient(135deg, ${gp.from}, ${gp.to})`,
                              }}
                            />
                          ))}
                        </div>
                        {selectedObj.gradientColor && (
                          <div className="grid grid-cols-2 gap-1.5 items-center pt-0.5">
                            <DrawColorPicker
                              mode="fill"
                              variant="field"
                              value={selectedObj.gradientColor}
                              isDark={isDark}
                              swatches={STUDIO3D_SWATCHES}
                              label="To"
                              tooltip="Gradient second color"
                              closeTriggerKey={primarySelectedId ?? 'none'}
                              onChange={(hex, meta) => {
                                if (hex && hex !== 'transparent') {
                                  updateSelected({ gradientColor: hex }, meta?.kind === 'custom');
                                }
                              }}
                            />
                            <label className="block space-y-0.5">
                              <div className="flex justify-between text-[9.5px] text-[#64748B]">
                                <span>Angle</span>
                                <span className="font-mono tabular-nums">
                                  {Math.round(selectedObj.gradientAngle ?? 45)}°
                                </span>
                              </div>
                              <input
                                type="range"
                                min={0}
                                max={360}
                                step={5}
                                value={selectedObj.gradientAngle ?? 45}
                                onChange={(e) =>
                                  updateSelected({ gradientAngle: parseFloat(e.target.value) })
                                }
                                className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
                              />
                            </label>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* 12 Material Finish Presets (incl. Frosted Glass & Hologram) + PBR Sliders */}
                    <div className="space-y-2">
                      <div className="grid grid-cols-4 gap-0.5 p-0.5 rounded-[7px] bg-black/[0.04] dark:bg-white/[0.05]">
                        {(Object.keys(FINISH_PRESETS) as MaterialFinishId[]).map((fid) => {
                          const fp = FINISH_PRESETS[fid];
                          return (
                            <button
                              key={fid}
                              type="button"
                              onClick={() =>
                                updateSelected(
                                  {
                                    finish: fid,
                                    metalness: fp.metalness,
                                    roughness: fp.roughness,
                                    clearcoat: fp.clearcoat,
                                    iridescence: fp.iridescence,
                                    emissiveIntensity: fp.emissiveIntensity,
                                    brushed: Boolean(fp.brushed),
                                    ...(fp.defaultColor ? { color: fp.defaultColor } : {}),
                                    ...(fp.defaultGradientColor
                                      ? { gradientColor: fp.defaultGradientColor }
                                      : {}),
                                  },
                                  false
                                )
                              }
                              className={miniSegCls(selectedObj.finish === fid)}
                            >
                              {fp.label}
                            </button>
                          );
                        })}
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <label className="block space-y-0.5">
                          <div className="flex justify-between text-[10px] text-[#64748B]">
                            <span>Metal</span>
                            <span className="font-mono tabular-nums">
                              {Math.round(selectedObj.metalness * 100)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={1}
                            step={0.05}
                            value={selectedObj.metalness}
                            onChange={(e) =>
                              updateSelected({ metalness: parseFloat(e.target.value) })
                            }
                            className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
                          />
                        </label>
                        <label className="block space-y-0.5">
                          <div className="flex justify-between text-[10px] text-[#64748B]">
                            <span>Rough</span>
                            <span className="font-mono tabular-nums">
                              {Math.round(selectedObj.roughness * 100)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0.04}
                            max={0.95}
                            step={0.02}
                            value={selectedObj.roughness}
                            onChange={(e) =>
                              updateSelected({ roughness: parseFloat(e.target.value) })
                            }
                            className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
                          />
                        </label>
                        <label className="block space-y-0.5">
                          <div className="flex justify-between text-[10px] text-[#64748B]">
                            <span>Coat</span>
                            <span className="font-mono tabular-nums">
                              {Math.round(selectedObj.clearcoat * 100)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={1}
                            step={0.05}
                            value={selectedObj.clearcoat}
                            onChange={(e) =>
                              updateSelected({ clearcoat: parseFloat(e.target.value) })
                            }
                            className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
                          />
                        </label>
                        <label className="block space-y-0.5">
                          <div className="flex justify-between text-[10px] text-[#64748B]">
                            <span>Glow</span>
                            <span className="font-mono tabular-nums">
                              {selectedObj.emissiveIntensity.toFixed(1)}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={2}
                            step={0.1}
                            value={selectedObj.emissiveIntensity}
                            onChange={(e) =>
                              updateSelected({ emissiveIntensity: parseFloat(e.target.value) })
                            }
                            className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
                          />
                        </label>
                      </div>

                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleToggleLight()}
                          className={`h-6 rounded-[6px] border text-[10.5px] font-medium inline-flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                            selectedObj.lightOn
                              ? 'border-amber-400/70 bg-amber-400/18 text-amber-600 dark:text-amber-300'
                              : 'border-black/[0.08] dark:border-white/[0.1] text-[#64748B] hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
                          }`}
                        >
                          <Lightbulb className="w-3 h-3" />
                          <span>Light · {selectedObj.lightOn ? 'ON' : 'OFF'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => updateSelected({ brushed: !selectedObj.brushed }, false)}
                          className={`h-6 rounded-[6px] border text-[10.5px] font-medium transition-colors cursor-pointer ${
                            selectedObj.brushed
                              ? 'border-[#2563EB]/50 bg-[#2563EB]/10 text-[#2563EB] dark:text-[#60A5FA]'
                              : 'border-black/[0.08] dark:border-white/[0.1] text-[#64748B] hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
                          }`}
                        >
                          Brushed · {selectedObj.brushed ? 'ON' : 'OFF'}
                        </button>
                      </div>

                      {selectedObj.lightOn && (
                        <label className="block space-y-0.5 pt-1 border-t border-black/[0.06] dark:border-white/[0.07]">
                          <div className="flex justify-between text-[10px] text-amber-600 dark:text-amber-300 font-medium">
                            <span>Light Brightness</span>
                            <span className="font-mono tabular-nums">
                              {(selectedObj.lightIntensity ?? 3.4).toFixed(1)}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0.6}
                            max={7.5}
                            step={0.2}
                            value={selectedObj.lightIntensity ?? 3.4}
                            onChange={(e) =>
                              updateSelected({ lightIntensity: parseFloat(e.target.value) })
                            }
                            className="w-full h-1.5 accent-amber-500 cursor-pointer"
                          />
                        </label>
                      )}

                      {/* Per-Object 3D Motion Animation (Seamless Video & GIF Loops!) */}
                      <div className="space-y-1.5 pt-2 border-t border-black/[0.06] dark:border-white/[0.07]">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
                            3D Motion
                          </span>
                          {selectedObj.motion && selectedObj.motion !== 'none' && (
                            <span className="text-[10px] font-mono tabular-nums text-[#2563EB] dark:text-[#60A5FA]">
                              {(selectedObj.motionSpeed ?? 1).toFixed(1)}×
                            </span>
                          )}
                        </div>
                        <div className="grid grid-cols-4 gap-0.5 p-0.5 rounded-[7px] bg-black/[0.04] dark:bg-white/[0.05]">
                          {MOTION_OPTIONS.map((m) => (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => {
                                updateSelected({ motion: m.id }, false);
                                if (m.id !== 'none' && doc.env.motionPlaying === false) {
                                  updateEnv({ motionPlaying: true });
                                }
                              }}
                              className={miniSegCls((selectedObj.motion ?? 'none') === m.id)}
                            >
                              {m.label}
                            </button>
                          ))}
                        </div>
                        {selectedObj.motion && selectedObj.motion !== 'none' && (
                          <input
                            type="range"
                            min={0.3}
                            max={2.5}
                            step={0.1}
                            value={selectedObj.motionSpeed ?? 1}
                            onChange={(e) =>
                              updateSelected({ motionSpeed: parseFloat(e.target.value) })
                            }
                            title="Motion speed"
                            className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
                          />
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* TAB 2: EDGE & SHAPE (Every edge profile, rim finish, bevel, curve, arch & parametric solid!) */}
                {inspectorTab === 'edge' &&
                  !(selectedObjects.length === 1 && selectedObj.kind === 'photo') && (
                  <div className="space-y-2.5">
                    {supportsExtrudeBevel(selectedObj) && (
                      <>
                        {/* Edge Bevel Profile */}
                        <div className="space-y-1">
                          <div className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
                            Edge Profile
                          </div>
                          <div className="grid grid-cols-4 gap-0.5 p-0.5 rounded-[7px] bg-black/[0.04] dark:bg-white/[0.05]">
                            {BEVEL_PROFILE_OPTIONS.map((p) => (
                              <button
                                key={p.id}
                                type="button"
                                onClick={() => updateSelected({ bevelProfile: p.id }, false)}
                                className={miniSegCls(
                                  (selectedObj.bevelProfile ?? 'round') === p.id
                                )}
                              >
                                {p.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Independent Edge / Rim Material Finish */}
                        <div className="space-y-1">
                          <div className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
                            {selectedObj.shape?.startsWith('plate-') ? 'Rim Finish' : 'Edge Finish'}
                          </div>
                          <div className="grid grid-cols-3 gap-0.5 p-0.5 rounded-[7px] bg-black/[0.04] dark:bg-white/[0.05]">
                            {SIDE_FINISH_OPTIONS.map((sf) => (
                              <button
                                key={sf.id || 'match'}
                                type="button"
                                onClick={() =>
                                  updateSelected(
                                    { sideFinish: sf.id ? sf.id : undefined },
                                    false
                                  )
                                }
                                className={miniSegCls((selectedObj.sideFinish ?? '') === sf.id)}
                              >
                                {sf.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Independent Extrusion & Bevel Depth/Width/Smooth */}
                        <div className="grid grid-cols-2 gap-2 pt-1 border-t border-black/[0.06] dark:border-white/[0.07]">
                          <label className="block space-y-0.5">
                            <div className="flex justify-between text-[10px] text-[#64748B]">
                              <span>Depth</span>
                              <span className="font-mono tabular-nums">
                                {(selectedObj.depth ?? 0.34).toFixed(2)}
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0.08}
                              max={1.1}
                              step={0.02}
                              value={selectedObj.depth ?? 0.34}
                              onChange={(e) =>
                                updateSelected({ depth: parseFloat(e.target.value) })
                              }
                              className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
                            />
                          </label>
                          <label className="block space-y-0.5">
                            <div className="flex justify-between text-[10px] text-[#64748B]">
                              <span>Bevel Z</span>
                              <span className="font-mono tabular-nums">
                                {(selectedObj.bevelThickness ?? 0.045).toFixed(3)}
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={0.14}
                              step={0.005}
                              value={selectedObj.bevelThickness ?? 0.045}
                              onChange={(e) =>
                                updateSelected({ bevelThickness: parseFloat(e.target.value) })
                              }
                              className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
                            />
                          </label>
                          <label className="block space-y-0.5">
                            <div className="flex justify-between text-[10px] text-[#64748B]">
                              <span>Bevel W</span>
                              <span className="font-mono tabular-nums">
                                {(selectedObj.bevelSize ?? 0.028).toFixed(3)}
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={0.1}
                              step={0.004}
                              value={selectedObj.bevelSize ?? 0.028}
                              onChange={(e) =>
                                updateSelected({ bevelSize: parseFloat(e.target.value) })
                              }
                              className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
                            />
                          </label>
                          <label className="block space-y-0.5">
                            <div className="flex justify-between text-[10px] text-[#64748B]">
                              <span>Smooth</span>
                              <span className="font-mono tabular-nums">
                                {selectedObj.bevelSegments ?? 4}
                              </span>
                            </div>
                            <input
                              type="range"
                              min={1}
                              max={6}
                              step={1}
                              value={selectedObj.bevelSegments ?? 4}
                              onChange={(e) =>
                                updateSelected({
                                  bevelSegments: Math.round(parseFloat(e.target.value)),
                                })
                              }
                              className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
                            />
                          </label>
                        </div>
                      </>
                    )}

                    {/* Sculpt: Spacing (Text) + Curve & Arch (Text, Emblem, SVG) */}
                    {(selectedObj.kind === 'text' ||
                      selectedObj.kind === 'emblem' ||
                      selectedObj.kind === 'svg') && (
                      <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-black/[0.06] dark:border-white/[0.07]">
                        {selectedObj.kind === 'text' && (
                          <label className="block space-y-0.5 col-span-2">
                            <div className="flex justify-between text-[10px] text-[#64748B]">
                              <span>Spacing</span>
                              <span className="font-mono tabular-nums">
                                {(selectedObj.letterSpacing ?? 0.04).toFixed(2)}
                              </span>
                            </div>
                            <input
                              type="range"
                              min={-0.02}
                              max={0.22}
                              step={0.01}
                              value={selectedObj.letterSpacing ?? 0.04}
                              onChange={(e) =>
                                updateSelected({ letterSpacing: parseFloat(e.target.value) })
                              }
                              className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
                            />
                          </label>
                        )}
                        <label className="block space-y-0.5">
                          <div className="flex justify-between text-[10px] text-[#64748B]">
                            <span>Curve</span>
                            <span className="font-mono tabular-nums">
                              {(selectedObj.curveArc ?? 0).toFixed(2)}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={-0.55}
                            max={0.55}
                            step={0.02}
                            value={selectedObj.curveArc ?? 0}
                            onChange={(e) =>
                              updateSelected({ curveArc: parseFloat(e.target.value) })
                            }
                            className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
                          />
                        </label>
                        <label className="block space-y-0.5">
                          <div className="flex justify-between text-[10px] text-[#64748B]">
                            <span>Arch</span>
                            <span className="font-mono tabular-nums">
                              {(selectedObj.verticalArch ?? 0).toFixed(2)}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={-0.35}
                            max={0.35}
                            step={0.02}
                            value={selectedObj.verticalArch ?? 0}
                            onChange={(e) =>
                              updateSelected({ verticalArch: parseFloat(e.target.value) })
                            }
                            onDoubleClick={() => updateSelected({ verticalArch: 0 }, false)}
                            className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
                          />
                        </label>
                        <label className="block space-y-0.5 col-span-2">
                          <div className="flex justify-between text-[10px] text-[#64748B]">
                            <span>Wave Bend</span>
                            <span className="font-mono tabular-nums">
                              {(selectedObj.textWave ?? 0).toFixed(2)}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={-1}
                            max={1}
                            step={0.05}
                            value={selectedObj.textWave ?? 0}
                            onChange={(e) =>
                              updateSelected({ textWave: parseFloat(e.target.value) })
                            }
                            onDoubleClick={() => updateSelected({ textWave: 0 }, false)}
                            className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
                          />
                        </label>
                      </div>
                    )}

                    {/* Badge Rim Controls (plate-*) */}
                    {selectedObj.kind === 'shape' && selectedObj.shape?.startsWith('plate-') && (
                      <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-black/[0.06] dark:border-white/[0.07]">
                        <label className="block space-y-0.5">
                          <div className="flex justify-between text-[10px] text-[#64748B]">
                            <span>Rim W</span>
                            <span className="font-mono tabular-nums">
                              {(selectedObj.rimWidth ?? 0.14).toFixed(2)}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={0.34}
                            step={0.01}
                            value={selectedObj.rimWidth ?? 0.14}
                            onChange={(e) =>
                              updateSelected({ rimWidth: parseFloat(e.target.value) })
                            }
                            className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
                          />
                        </label>
                        <label className="block space-y-0.5">
                          <div className="flex justify-between text-[10px] text-[#64748B]">
                            <span>Rim Lift</span>
                            <span className="font-mono tabular-nums">
                              {(selectedObj.rimRaise ?? 0.08).toFixed(2)}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={0.28}
                            step={0.01}
                            value={selectedObj.rimRaise ?? 0.08}
                            onChange={(e) =>
                              updateSelected({ rimRaise: parseFloat(e.target.value) })
                            }
                            className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
                          />
                        </label>
                        {(selectedObj.shape === 'plate-square' ||
                          selectedObj.shape === 'plate-pill') && (
                          <label className="block space-y-0.5 col-span-2">
                            <div className="flex justify-between text-[10px] text-[#64748B]">
                              <span>Corner Radius</span>
                              <span className="font-mono tabular-nums">
                                {(selectedObj.cornerRadius ?? 0.32).toFixed(2)}
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0.02}
                              max={0.5}
                              step={0.02}
                              value={selectedObj.cornerRadius ?? 0.32}
                              onChange={(e) =>
                                updateSelected({ cornerRadius: parseFloat(e.target.value) })
                              }
                              className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
                            />
                          </label>
                        )}
                      </div>
                    )}

                    {/* Parametric Solid Shape Controls */}
                    {selectedObj.kind === 'shape' && !selectedObj.shape?.startsWith('plate-') && (
                      <div className="grid grid-cols-2 gap-2">
                        {selectedObj.shape === 'box' && (
                          <>
                            <label className="block space-y-0.5">
                              <div className="flex justify-between text-[10px] text-[#64748B]">
                                <span>Radius</span>
                                <span className="font-mono tabular-nums">
                                  {(selectedObj.cornerRadius ?? 0.16).toFixed(2)}
                                </span>
                              </div>
                              <input
                                type="range"
                                min={0}
                                max={0.45}
                                step={0.02}
                                value={selectedObj.cornerRadius ?? 0.16}
                                onChange={(e) =>
                                  updateSelected({ cornerRadius: parseFloat(e.target.value) })
                                }
                                className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
                              />
                            </label>
                            <label className="block space-y-0.5">
                              <div className="flex justify-between text-[10px] text-[#64748B]">
                                <span>Smooth</span>
                                <span className="font-mono tabular-nums">
                                  {selectedObj.bevelSegments ?? 4}
                                </span>
                              </div>
                              <input
                                type="range"
                                min={1}
                                max={6}
                                step={1}
                                value={selectedObj.bevelSegments ?? 4}
                                onChange={(e) =>
                                  updateSelected({
                                    bevelSegments: Math.round(parseFloat(e.target.value)),
                                  })
                                }
                                className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
                              />
                            </label>
                          </>
                        )}

                        {(selectedObj.shape === 'torus' ||
                          selectedObj.shape === 'torusKnot' ||
                          selectedObj.shape === 'capsule') && (
                          <>
                            <label className="block space-y-0.5">
                              <div className="flex justify-between text-[10px] text-[#64748B]">
                                <span>Tube</span>
                                <span className="font-mono tabular-nums">
                                  {(selectedObj.tubeThickness ?? 0.24).toFixed(2)}
                                </span>
                              </div>
                              <input
                                type="range"
                                min={0.08}
                                max={0.5}
                                step={0.02}
                                value={selectedObj.tubeThickness ?? 0.24}
                                onChange={(e) =>
                                  updateSelected({ tubeThickness: parseFloat(e.target.value) })
                                }
                                className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
                              />
                            </label>
                            <label className="block space-y-0.5">
                              <div className="flex justify-between text-[10px] text-[#64748B]">
                                <span>Sides</span>
                                <span className="font-mono tabular-nums">
                                  {selectedObj.radialSegments ?? 36}
                                </span>
                              </div>
                              <input
                                type="range"
                                min={8}
                                max={64}
                                step={4}
                                value={selectedObj.radialSegments ?? 36}
                                onChange={(e) =>
                                  updateSelected({
                                    radialSegments: Math.round(parseFloat(e.target.value)),
                                  })
                                }
                                className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
                              />
                            </label>
                            {selectedObj.shape === 'capsule' && (
                              <label className="block space-y-0.5 col-span-2">
                                <div className="flex justify-between text-[10px] text-[#64748B]">
                                  <span>Height</span>
                                  <span className="font-mono tabular-nums">
                                    {(selectedObj.depth ?? 0.65).toFixed(2)}
                                  </span>
                                </div>
                                <input
                                  type="range"
                                  min={0.2}
                                  max={1.6}
                                  step={0.05}
                                  value={selectedObj.depth ?? 0.65}
                                  onChange={(e) =>
                                    updateSelected({ depth: parseFloat(e.target.value) })
                                  }
                                  className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
                                />
                              </label>
                            )}
                          </>
                        )}

                        {selectedObj.shape === 'star3d' && (
                          <>
                            <label className="block space-y-0.5">
                              <div className="flex justify-between text-[10px] text-[#64748B]">
                                <span>Points</span>
                                <span className="font-mono tabular-nums">
                                  {selectedObj.starPoints ?? 5}
                                </span>
                              </div>
                              <input
                                type="range"
                                min={4}
                                max={12}
                                step={1}
                                value={selectedObj.starPoints ?? 5}
                                onChange={(e) =>
                                  updateSelected({
                                    starPoints: Math.round(parseFloat(e.target.value)),
                                  })
                                }
                                className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
                              />
                            </label>
                            <label className="block space-y-0.5">
                              <div className="flex justify-between text-[10px] text-[#64748B]">
                                <span>Inner</span>
                                <span className="font-mono tabular-nums">
                                  {(selectedObj.innerRadius ?? 0.45).toFixed(2)}
                                </span>
                              </div>
                              <input
                                type="range"
                                min={0.22}
                                max={0.78}
                                step={0.02}
                                value={selectedObj.innerRadius ?? 0.45}
                                onChange={(e) =>
                                  updateSelected({ innerRadius: parseFloat(e.target.value) })
                                }
                                className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
                              />
                            </label>
                          </>
                        )}

                        {selectedObj.shape === 'arch' && (
                          <label className="block space-y-0.5 col-span-2">
                            <div className="flex justify-between text-[10px] text-[#64748B]">
                              <span>Inner Cutout</span>
                              <span className="font-mono tabular-nums">
                                {(selectedObj.innerRadius ?? 0.62).toFixed(2)}
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0.25}
                              max={0.85}
                              step={0.02}
                              value={selectedObj.innerRadius ?? 0.62}
                              onChange={(e) =>
                                updateSelected({ innerRadius: parseFloat(e.target.value) })
                              }
                              className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
                            />
                          </label>
                        )}

                        {(selectedObj.shape === 'cylinder' ||
                          selectedObj.shape === 'cone' ||
                          selectedObj.shape === 'prism' ||
                          selectedObj.shape === 'pedestal') && (
                          <>
                            <label className="block space-y-0.5">
                              <div className="flex justify-between text-[10px] text-[#64748B]">
                                <span>Sides</span>
                                <span className="font-mono tabular-nums">
                                  {selectedObj.radialSegments ??
                                    (selectedObj.shape === 'prism' ? 6 : 32)}
                                </span>
                              </div>
                              <input
                                type="range"
                                min={3}
                                max={48}
                                step={1}
                                value={
                                  selectedObj.radialSegments ??
                                  (selectedObj.shape === 'prism' ? 6 : 32)
                                }
                                onChange={(e) =>
                                  updateSelected({
                                    radialSegments: Math.round(parseFloat(e.target.value)),
                                  })
                                }
                                className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
                              />
                            </label>
                            <label className="block space-y-0.5">
                              <div className="flex justify-between text-[10px] text-[#64748B]">
                                <span>Height</span>
                                <span className="font-mono tabular-nums">
                                  {(selectedObj.depth ?? 1.2).toFixed(2)}
                                </span>
                              </div>
                              <input
                                type="range"
                                min={0.2}
                                max={2.4}
                                step={0.05}
                                value={selectedObj.depth ?? 1.2}
                                onChange={(e) =>
                                  updateSelected({ depth: parseFloat(e.target.value) })
                                }
                                className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
                              />
                            </label>
                          </>
                        )}

                        {selectedObj.shape === 'sphere' && (
                          <label className="block space-y-0.5 col-span-2">
                            <div className="flex justify-between text-[10px] text-[#64748B]">
                              <span>Facets</span>
                              <span className="font-mono tabular-nums">
                                {selectedObj.radialSegments ?? 36}
                              </span>
                            </div>
                            <input
                              type="range"
                              min={6}
                              max={48}
                              step={2}
                              value={selectedObj.radialSegments ?? 36}
                              onChange={(e) =>
                                updateSelected({
                                  radialSegments: Math.round(parseFloat(e.target.value)),
                                })
                              }
                              className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
                            />
                          </label>
                        )}

                        {selectedObj.shape === 'blob' && (
                          <>
                            <label className="block space-y-0.5">
                              <div className="flex justify-between text-[10px] text-[#64748B]">
                                <span>Wobble</span>
                                <span className="font-mono tabular-nums">
                                  {Math.round((selectedObj.blobMorph ?? 0.28) * 100)}%
                                </span>
                              </div>
                              <input
                                type="range"
                                min={0.06}
                                max={0.58}
                                step={0.02}
                                value={selectedObj.blobMorph ?? 0.28}
                                onChange={(e) =>
                                  updateSelected({ blobMorph: parseFloat(e.target.value) })
                                }
                                className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
                              />
                            </label>
                            <label className="block space-y-0.5">
                              <div className="flex justify-between text-[10px] text-[#64748B]">
                                <span>Organic</span>
                                <span className="font-mono tabular-nums">
                                  #{Math.round(selectedObj.blobSeed ?? 12)}
                                </span>
                              </div>
                              <input
                                type="range"
                                min={0}
                                max={99}
                                step={1}
                                value={selectedObj.blobSeed ?? 12}
                                onChange={(e) =>
                                  updateSelected({
                                    blobSeed: Math.round(parseFloat(e.target.value)),
                                  })
                                }
                                className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
                              />
                            </label>
                            <button
                              type="button"
                              onClick={() =>
                                updateSelected(
                                  { blobSeed: Math.floor(Math.random() * 99) },
                                  false
                                )
                              }
                              className="col-span-2 h-6 rounded-[6px] border border-black/[0.08] dark:border-white/[0.1] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-[10.5px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer"
                            >
                              <Shuffle className="w-3 h-3 text-[#2563EB]" />
                              <span>Morph New Blob</span>
                            </button>
                          </>
                        )}

                        {selectedObj.shape === 'octahedron' && (
                          <label className="block space-y-0.5 col-span-2">
                            <div className="flex justify-between text-[10px] text-[#64748B]">
                              <span>Detail</span>
                              <span className="font-mono tabular-nums">
                                {selectedObj.radialSegments ?? 0}
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={2}
                              step={1}
                              value={selectedObj.radialSegments ?? 0}
                              onChange={(e) =>
                                updateSelected({
                                  radialSegments: Math.round(parseFloat(e.target.value)),
                                })
                              }
                              className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
                            />
                          </label>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* TAB 3: MOVE (Interactive Depth Forward/Back, Turn/Tilt/Roll Sliders, Size & Align) */}
                {inspectorTab === 'move' && (
                  <div className="space-y-2.5">
                    {/* Gizmo Mode + World/Local Space */}
                    <div className="flex items-center gap-1">
                      <div className="flex-1 grid grid-cols-3 gap-0.5 p-0.5 rounded-[7px] bg-black/[0.04] dark:bg-white/[0.05]">
                        <button
                          type="button"
                          onClick={() => setToolMode('translate')}
                          className={miniSegCls(
                            toolMode === 'translate' || toolMode === 'select'
                          )}
                        >
                          Move
                        </button>
                        <button
                          type="button"
                          onClick={() => setToolMode('rotate')}
                          className={miniSegCls(toolMode === 'rotate')}
                        >
                          Rotate
                        </button>
                        <button
                          type="button"
                          onClick={() => setToolMode('scale')}
                          className={miniSegCls(toolMode === 'scale')}
                        >
                          Scale
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setGizmoSpace((sp) => (sp === 'world' ? 'local' : 'world'))
                        }
                        title={
                          gizmoSpace === 'world'
                            ? 'World Axes (L · switch to Local)'
                            : 'Local Axes (L · follows rotated object)'
                        }
                        className={`h-6 w-6 shrink-0 rounded-[6px] border inline-flex items-center justify-center cursor-pointer transition-colors ${
                          gizmoSpace === 'local'
                            ? 'border-[#2563EB]/60 bg-[#2563EB]/12 text-[#2563EB] dark:text-[#60A5FA]'
                            : 'border-black/[0.08] dark:border-white/[0.1] text-[#64748B] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                        }`}
                      >
                        {gizmoSpace === 'local' ? (
                          <Compass className="w-3 h-3" />
                        ) : (
                          <Globe className="w-3 h-3" />
                        )}
                      </button>
                    </div>

                    {/* Friendly Camera-Relative 6-Way Move Pad (Left/Right, Up/Down, Push Front/Back) */}
                    <div className="space-y-1.5 pb-2 border-b border-black/[0.06] dark:border-white/[0.07]">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
                          Move &amp; Push
                        </span>
                        {selectedObjects.length === 1 && (
                          <span className="text-[10px] font-mono tabular-nums text-[#64748B]">
                            Z {selectedObj.position[2] >= 0 ? '+' : ''}
                            {selectedObj.position[2].toFixed(2)}
                          </span>
                        )}
                      </div>

                      {/* Tactile 6-Direction Buttons matching the user's camera view */}
                      <div className="grid grid-cols-3 gap-1">
                        <button
                          type="button"
                          onClick={() => handleCameraNudge('back', 0.25, false)}
                          title="Push Back deeper into scene (Shift+↑ or [)"
                          className="h-7 rounded-[6px] border border-black/[0.08] dark:border-white/[0.1] hover:border-[#2563EB]/50 hover:bg-[#2563EB]/[0.06] inline-flex items-center justify-center gap-0.5 text-[10px] font-medium cursor-pointer"
                        >
                          <SendToBack className="w-3 h-3 text-[#2563EB]" />
                          <span>Back</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCameraNudge('up', 0.25, false)}
                          title="Move Up (↑)"
                          className="h-7 rounded-[6px] border border-black/[0.08] dark:border-white/[0.1] hover:border-[#2563EB]/50 hover:bg-[#2563EB]/[0.06] inline-flex items-center justify-center gap-0.5 text-[10px] font-medium cursor-pointer"
                        >
                          <ArrowUp className="w-3 h-3" />
                          <span>Up</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCameraNudge('front', 0.25, false)}
                          title="Push Front closer to you (Shift+↓ or ])"
                          className="h-7 rounded-[6px] border border-black/[0.08] dark:border-white/[0.1] hover:border-[#2563EB]/50 hover:bg-[#2563EB]/[0.06] inline-flex items-center justify-center gap-0.5 text-[10px] font-medium cursor-pointer"
                        >
                          <BringToFront className="w-3 h-3 text-[#2563EB]" />
                          <span>Front</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCameraNudge('left', 0.25, false)}
                          title="Move Left (←)"
                          className="h-7 rounded-[6px] border border-black/[0.08] dark:border-white/[0.1] hover:border-[#2563EB]/50 hover:bg-[#2563EB]/[0.06] inline-flex items-center justify-center gap-0.5 text-[10px] font-medium cursor-pointer"
                        >
                          <ArrowLeft className="w-3 h-3" />
                          <span>Left</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCameraNudge('down', 0.25, false)}
                          title="Move Down (↓)"
                          className="h-7 rounded-[6px] border border-black/[0.08] dark:border-white/[0.1] hover:border-[#2563EB]/50 hover:bg-[#2563EB]/[0.06] inline-flex items-center justify-center gap-0.5 text-[10px] font-medium cursor-pointer"
                        >
                          <ArrowDown className="w-3 h-3" />
                          <span>Down</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCameraNudge('right', 0.25, false)}
                          title="Move Right (→)"
                          className="h-7 rounded-[6px] border border-black/[0.08] dark:border-white/[0.1] hover:border-[#2563EB]/50 hover:bg-[#2563EB]/[0.06] inline-flex items-center justify-center gap-0.5 text-[10px] font-medium cursor-pointer"
                        >
                          <span>Right</span>
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      </div>

                      {/* Layer Front/Back Snap + Smooth Depth Slider */}
                      <div className="grid grid-cols-2 gap-1">
                        <button
                          type="button"
                          onClick={() => handleDepthStack('back')}
                          title="Send Behind other objects (Shift+[)"
                          className="h-6 rounded-[6px] bg-black/[0.035] dark:bg-white/[0.05] hover:bg-[#2563EB]/12 text-[10px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <SendToBack className="w-3 h-3 text-[#2563EB]" />
                          <span>Send Behind</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDepthStack('front')}
                          title="Bring in Front of other objects (Shift+])"
                          className="h-6 rounded-[6px] bg-black/[0.035] dark:bg-white/[0.05] hover:bg-[#2563EB]/12 text-[10px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <BringToFront className="w-3 h-3 text-[#2563EB]" />
                          <span>Bring Front</span>
                        </button>
                      </div>
                      {selectedObjects.length === 1 && (
                        <input
                          type="range"
                          min={-3.5}
                          max={3.5}
                          step={0.05}
                          value={Math.max(-3.5, Math.min(3.5, selectedObj.position[2]))}
                          onChange={(e) => {
                            const z = Number(parseFloat(e.target.value).toFixed(2));
                            updateSelected({
                              position: [selectedObj.position[0], selectedObj.position[1], z],
                            });
                          }}
                          onDoubleClick={() =>
                            updateSelected(
                              {
                                position: [selectedObj.position[0], selectedObj.position[1], 0],
                              },
                              false
                            )
                          }
                          title="Slide Forward / Back (double-click to reset Z)"
                          className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
                        />
                      )}
                    </div>

                    {/* Interactive Rotation Controls (Turn Y, Tilt X, Roll Z + 1-click steps) */}
                    <div className="space-y-1.5 pb-2 border-b border-black/[0.06] dark:border-white/[0.07]">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
                          Rotate
                        </span>
                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => handleRotateDelta([0, -15, 0])}
                            title="Turn Left 15° (Q)"
                            className="h-5 px-1.5 rounded-[5px] bg-black/[0.04] dark:bg-white/[0.06] hover:bg-[#2563EB]/15 text-[10px] font-mono cursor-pointer"
                          >
                            -15°
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRotateDelta([0, 15, 0])}
                            title="Turn Right 15° (E)"
                            className="h-5 px-1.5 rounded-[5px] bg-black/[0.04] dark:bg-white/[0.06] hover:bg-[#2563EB]/15 text-[10px] font-mono cursor-pointer"
                          >
                            +15°
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (selectedObjects.length === 1) {
                                const isFlat = Math.abs(selectedObj.rotation[0] + 90) < 10;
                                updateSelected(
                                  {
                                    rotation: [
                                      isFlat ? 0 : -90,
                                      selectedObj.rotation[1],
                                      selectedObj.rotation[2],
                                    ],
                                  },
                                  false
                                );
                              } else {
                                handleRotateDelta([-90, 0, 0]);
                              }
                            }}
                            title="Toggle Lay Flat / Upright"
                            className="h-5 px-1.5 rounded-[5px] bg-black/[0.04] dark:bg-white/[0.06] hover:bg-[#2563EB]/15 text-[10px] font-medium cursor-pointer"
                          >
                            Flat
                          </button>
                          <button
                            type="button"
                            onClick={() => updateSelected({ rotation: [0, 0, 0] }, false)}
                            title="Reset Rotation"
                            className="h-5 px-1 rounded-[5px] text-[10px] text-[#2563EB] dark:text-[#60A5FA] hover:underline cursor-pointer"
                          >
                            0°
                          </button>
                        </div>
                      </div>

                      {selectedObjects.length === 1 ? (
                        <div className="space-y-1.5">
                          {(
                            [
                              { label: 'Turn', idx: 1 as const },
                              { label: 'Tilt', idx: 0 as const },
                              { label: 'Roll', idx: 2 as const },
                            ] as const
                          ).map(({ label, idx }) => {
                            const deg = Math.round(selectedObj.rotation[idx]);
                            return (
                              <label key={label} className="block space-y-0.5">
                                <div className="flex justify-between text-[10px] text-[#64748B]">
                                  <span>{label}</span>
                                  <span className="font-mono tabular-nums">{deg}°</span>
                                </div>
                                <input
                                  type="range"
                                  min={-180}
                                  max={180}
                                  step={1}
                                  value={Math.max(-180, Math.min(180, deg))}
                                  onChange={(e) => {
                                    const next: [number, number, number] = [
                                      ...selectedObj.rotation,
                                    ];
                                    next[idx] = Math.round(parseFloat(e.target.value));
                                    updateSelected({ rotation: next });
                                  }}
                                  onDoubleClick={() => {
                                    const next: [number, number, number] = [
                                      ...selectedObj.rotation,
                                    ];
                                    next[idx] = 0;
                                    updateSelected({ rotation: next }, false);
                                  }}
                                  title={`${label} (double-click to reset)`}
                                  className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
                                />
                              </label>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="grid grid-cols-4 gap-1">
                          <button
                            type="button"
                            onClick={() => handleRotateDelta([0, -45, 0])}
                            className="h-6 rounded-[6px] border border-black/[0.08] dark:border-white/[0.1] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-[10px] font-mono cursor-pointer"
                          >
                            -45°
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRotateDelta([0, 45, 0])}
                            className="h-6 rounded-[6px] border border-black/[0.08] dark:border-white/[0.1] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-[10px] font-mono cursor-pointer"
                          >
                            +45°
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRotateDelta([-15, 0, 0])}
                            className="h-6 rounded-[6px] border border-black/[0.08] dark:border-white/[0.1] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-[10px] cursor-pointer"
                          >
                            Tilt -
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRotateDelta([15, 0, 0])}
                            className="h-6 rounded-[6px] border border-black/[0.08] dark:border-white/[0.1] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-[10px] cursor-pointer"
                          >
                            Tilt +
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Uniform Size + Quick Scale Steps & Align */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
                          Size
                        </span>
                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => handleScaleDelta(0.9)}
                            title="Scale down 10%"
                            className="h-5 px-1.5 rounded-[5px] bg-black/[0.04] dark:bg-white/[0.06] hover:bg-[#2563EB]/15 text-[10px] font-mono cursor-pointer"
                          >
                            -10%
                          </button>
                          <button
                            type="button"
                            onClick={() => handleScaleDelta(1.1)}
                            title="Scale up 10%"
                            className="h-5 px-1.5 rounded-[5px] bg-black/[0.04] dark:bg-white/[0.06] hover:bg-[#2563EB]/15 text-[10px] font-mono cursor-pointer"
                          >
                            +10%
                          </button>
                          <button
                            type="button"
                            onClick={() => updateSelected({ scale: [1, 1, 1] }, false)}
                            title="Reset Size to 100%"
                            className="h-5 px-1 rounded-[5px] text-[10px] text-[#2563EB] dark:text-[#60A5FA] hover:underline cursor-pointer"
                          >
                            100%
                          </button>
                        </div>
                      </div>
                      {selectedObjects.length === 1 && (
                        <label className="block space-y-0.5">
                          <div className="flex justify-between text-[10px] text-[#64748B]">
                            <span>Uniform Scale</span>
                            <span className="font-mono tabular-nums">
                              {Math.round(selectedObj.scale[0] * 100)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0.2}
                            max={3.0}
                            step={0.05}
                            value={Math.max(0.2, Math.min(3.0, selectedObj.scale[0]))}
                            onChange={(e) => {
                              const nextVal = Number(parseFloat(e.target.value).toFixed(2));
                              const base = Math.max(0.05, selectedObj.scale[0]);
                              const ratio = nextVal / base;
                              updateSelected({
                                scale: [
                                  nextVal,
                                  Number(
                                    Math.max(0.1, selectedObj.scale[1] * ratio).toFixed(2)
                                  ),
                                  Number(
                                    Math.max(0.1, selectedObj.scale[2] * ratio).toFixed(2)
                                  ),
                                ],
                              });
                            }}
                            onDoubleClick={() => updateSelected({ scale: [1, 1, 1] }, false)}
                            title="Size (double-click to reset)"
                            className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
                          />
                        </label>
                      )}

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleSitOnFloor(selectedIds)}
                          title="Sit on Floor"
                          className="flex-1 h-7 rounded-[7px] border border-black/[0.08] dark:border-white/[0.1] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] inline-flex items-center justify-center text-[#475569] dark:text-[#CBD5E1] cursor-pointer"
                        >
                          <ArrowDownToLine className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAlignSelection('x')}
                          title={selectedObjects.length > 1 ? 'Align X' : 'Center X'}
                          className="flex-1 h-7 rounded-[7px] border border-black/[0.08] dark:border-white/[0.1] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] inline-flex items-center justify-center text-[#475569] dark:text-[#CBD5E1] cursor-pointer"
                        >
                          <AlignCenterHorizontal className="w-3.5 h-3.5" />
                        </button>
                        {selectedObjects.length >= 3 && (
                          <button
                            type="button"
                            onClick={handleDistributeX}
                            title="Distribute X"
                            className="flex-1 h-7 rounded-[7px] border border-black/[0.08] dark:border-white/[0.1] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] inline-flex items-center justify-center text-[#475569] dark:text-[#CBD5E1] cursor-pointer"
                          >
                            <AlignHorizontalSpaceAround className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={handleMirrorX}
                          title="Mirror X"
                          className="flex-1 h-7 rounded-[7px] border border-black/[0.08] dark:border-white/[0.1] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] inline-flex items-center justify-center text-[#475569] dark:text-[#CBD5E1] cursor-pointer"
                        >
                          <FlipHorizontal2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateSelected(
                              { position: [0, 1.0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
                              false
                            )
                          }
                          title="Reset Transform"
                          className="flex-1 h-7 rounded-[7px] border border-black/[0.08] dark:border-white/[0.1] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] inline-flex items-center justify-center text-[#475569] dark:text-[#CBD5E1] cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="space-y-1 pt-0.5">
                        <span className="text-[9.5px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
                          Quick Arrange
                        </span>
                        <div className="grid grid-cols-4 gap-1">
                          <button
                            type="button"
                            onClick={() => handleAutoLayout('center')}
                            title="Center scene cleanly on stage"
                            className="h-6 rounded-[6px] border border-black/[0.08] dark:border-white/[0.1] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-[10px] font-medium text-[#334155] dark:text-[#CBD5E1] cursor-pointer"
                          >
                            Center
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAutoLayout('stack')}
                            title="Stack icon neatly above 3D text"
                            className="h-6 rounded-[6px] border border-black/[0.08] dark:border-white/[0.1] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-[10px] font-medium text-[#334155] dark:text-[#CBD5E1] cursor-pointer"
                          >
                            Stack
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAutoLayout('row')}
                            title="Place icon neatly left of 3D text"
                            className="h-6 rounded-[6px] border border-black/[0.08] dark:border-white/[0.1] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-[10px] font-medium text-[#334155] dark:text-[#CBD5E1] cursor-pointer"
                          >
                            Row
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAutoLayout('grid')}
                            title="Arrange objects into a clean showcase grid"
                            className="h-6 rounded-[6px] border border-black/[0.08] dark:border-white/[0.1] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-[10px] font-medium text-[#334155] dark:text-[#CBD5E1] cursor-pointer"
                          >
                            Grid
                          </button>
                        </div>
                      </div>

                      {selectedObjects.length > 1 && (
                        <div className="grid grid-cols-2 gap-1">
                          <button
                            type="button"
                            onClick={() => handleSpreadZ(0.75)}
                            className="h-6 rounded-[6px] border border-black/[0.08] dark:border-white/[0.1] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-[10px] font-medium cursor-pointer"
                          >
                            Z Tighter
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSpreadZ(1.35)}
                            className="h-6 rounded-[6px] border border-black/[0.08] dark:border-white/[0.1] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-[10px] font-medium cursor-pointer"
                          >
                            Z Wider
                          </button>
                        </div>
                      )}

                      {selectedObjects.length === 1 && (
                        <div className="pt-1 border-t border-black/[0.06] dark:border-white/[0.07]">
                          <button
                            type="button"
                            onClick={() => setShowExactNumbers((v) => !v)}
                            className="w-full flex items-center justify-between text-[10px] font-medium text-[#64748B] hover:text-[#181B20] dark:hover:text-[#ECEFF4] py-0.5 cursor-pointer"
                          >
                            <span>Exact X / Y / Z</span>
                            <ChevronDown
                              className={`w-3 h-3 transition-transform ${
                                showExactNumbers ? 'rotate-180' : ''
                              }`}
                            />
                          </button>
                          {showExactNumbers && (
                            <div className="mt-1.5 space-y-1.5">
                              {(['position', 'rotation', 'scale'] as const).map((field) => {
                                const label =
                                  field === 'position'
                                    ? 'Pos'
                                    : field === 'rotation'
                                      ? 'Rot°'
                                      : 'Scale';
                                const step = field === 'rotation' ? 5 : 0.1;
                                const vec = selectedObj[field];
                                return (
                                  <div key={field} className="space-y-0.5">
                                    <div className="text-[10px] text-[#64748B] dark:text-[#94A3B8]">
                                      {label}
                                    </div>
                                    <div className="grid grid-cols-3 gap-1">
                                      {(['X', 'Y', 'Z'] as const).map((axis, idx) => (
                                        <div key={axis} className="relative">
                                          <span className="pointer-events-none absolute left-1.5 top-1/2 -translate-y-1/2 text-[9px] font-mono text-[#64748B]">
                                            {axis}
                                          </span>
                                          <input
                                            type="number"
                                            step={step}
                                            value={vec[idx]}
                                            onChange={(e) => {
                                              const val = parseFloat(e.target.value);
                                              if (Number.isNaN(val)) return;
                                              const next: [number, number, number] = [...vec];
                                              next[idx] = val;
                                              updateSelected({ [field]: next });
                                            }}
                                            className={numInputCls}
                                          />
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </>
            ) : (
              /* Clean Scene & Lighting Inspector when nothing is selected */
              <>
                <div className="flex items-center justify-between gap-1 pb-1.5 border-b border-black/[0.06] dark:border-white/[0.07]">
                  <div className="flex items-center gap-1.5">
                    <Sun className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                    <span className="text-[11.5px] font-semibold">Stage</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setInspectorOpen(false)}
                    className="h-6 w-6 rounded-md hover:bg-black/[0.06] dark:hover:bg-white/[0.09] text-[#64748B] inline-flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
                      Backdrop
                    </span>
                    <DrawColorPicker
                      mode="fill"
                      variant="dot"
                      value={doc.env.customBackdropColor ?? '#1E293B'}
                      isDark={isDark}
                      swatches={STUDIO3D_SWATCHES}
                      label="Backdrop"
                      tooltip="Custom studio backdrop color"
                      onChange={(hex) => {
                        if (hex && hex !== 'transparent') {
                          updateEnv({ backdrop: 'custom', customBackdropColor: hex });
                        }
                      }}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-0.5 p-0.5 rounded-[7px] bg-black/[0.04] dark:bg-white/[0.05]">
                    {(
                      [
                        { id: 'auto', label: 'Theme' },
                        { id: 'light', label: 'Light' },
                        { id: 'dark', label: 'Dark' },
                        { id: 'transparent', label: 'Clear' },
                      ] as { id: SceneBackdropMode; label: string }[]
                    ).map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => {
                          updateEnv({
                            backdrop: b.id,
                            ...(b.id === 'transparent' ? { showFloor: false } : {}),
                          });
                          if (b.id === 'transparent') {
                            setExportTransparent(true);
                            if (exportFormat === 'jpeg') setExportFormat('png');
                          }
                        }}
                        className={miniSegCls(doc.env.backdrop === b.id)}
                      >
                        {b.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
                    Light
                  </div>
                  <div className="grid grid-cols-2 gap-0.5 p-0.5 rounded-[7px] bg-black/[0.04] dark:bg-white/[0.05]">
                    {(
                      [
                        { id: 'studio', label: 'Studio' },
                        { id: 'product', label: 'Product' },
                        { id: 'warm', label: 'Gold' },
                        { id: 'cool', label: 'Cool' },
                        { id: 'rim', label: 'Neon Rim' },
                        { id: 'dramatic', label: 'Drama' },
                        { id: 'sunset', label: 'Sunset' },
                      ] as { id: SceneLightingMode; label: string }[]
                    ).map((l) => (
                      <button
                        key={l.id}
                        type="button"
                        onClick={() => updateEnv({ lighting: l.id })}
                        className={miniSegCls(doc.env.lighting === l.id)}
                      >
                        {l.label}
                      </button>
                    ))}
                  </div>
                  <label className="block space-y-0.5 pt-0.5">
                    <div className="flex justify-between text-[10px] text-[#64748B]">
                      <span>Exposure</span>
                      <span className="font-mono tabular-nums">
                        {Math.round((doc.env.exposure ?? 1) * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.6}
                      max={1.55}
                      step={0.05}
                      value={doc.env.exposure ?? 1}
                      onChange={(e) => updateEnv({ exposure: parseFloat(e.target.value) })}
                      onDoubleClick={() => updateEnv({ exposure: 1 })}
                      title="Studio exposure (double-click to reset)"
                      className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
                    />
                  </label>
                  <label className="block space-y-0.5 pt-0.5">
                    <div className="flex justify-between text-[10px] text-[#64748B]">
                      <span>Light Angle</span>
                      <span className="font-mono tabular-nums">
                        {Math.round(doc.env.lightAngle ?? 0)}°
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={360}
                      step={5}
                      value={doc.env.lightAngle ?? 0}
                      onChange={(e) => updateEnv({ lightAngle: parseFloat(e.target.value) })}
                      onDoubleClick={() => updateEnv({ lightAngle: 0 })}
                      title="Orbit studio lights 360° (double-click to reset)"
                      className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
                    />
                  </label>
                  <label className="block space-y-0.5 pt-0.5">
                    <div className="flex justify-between text-[10px] text-[#64748B]">
                      <span>Shadow Softness</span>
                      <span className="font-mono tabular-nums">
                        {Math.round((doc.env.shadowSoftness ?? 1) * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.2}
                      max={2}
                      step={0.1}
                      value={doc.env.shadowSoftness ?? 1}
                      onChange={(e) => updateEnv({ shadowSoftness: parseFloat(e.target.value) })}
                      onDoubleClick={() => updateEnv({ shadowSoftness: 1 })}
                      title="Adjust key-light shadow blur (double-click to reset)"
                      className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
                    />
                  </label>
                </div>

                {/* Pro Stage Floor / Pedestal Selector + Reflection Slider */}
                <div className="space-y-1.5 pt-1.5 border-t border-black/[0.06] dark:border-white/[0.07]">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
                    Stage Floor
                  </div>
                  <div className="grid grid-cols-4 gap-0.5 p-0.5 rounded-[7px] bg-black/[0.04] dark:bg-white/[0.05]">
                    {(
                      [
                        { id: 'shadow', label: 'Soft' },
                        { id: 'mirror', label: 'Mirror' },
                        { id: 'podium', label: 'Podium' },
                        { id: 'none', label: 'None' },
                      ] as { id: StageFloorStyle; label: string }[]
                    ).map((st) => {
                      const activeStage =
                        doc.env.stageStyle ?? (doc.env.showFloor ? 'shadow' : 'none');
                      return (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() =>
                            updateEnv({ stageStyle: st.id, showFloor: st.id !== 'none' })
                          }
                          className={miniSegCls(activeStage === st.id)}
                        >
                          {st.label}
                        </button>
                      );
                    })}
                  </div>
                  <label className="block space-y-0.5 pt-0.5">
                    <div className="flex justify-between text-[10px] text-[#64748B]">
                      <span>Floor Reflection</span>
                      <span className="font-mono tabular-nums">
                        {Math.round((doc.env.floorReflection ?? 0.45) * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={doc.env.floorReflection ?? 0.45}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value);
                        const curStage =
                          doc.env.stageStyle ?? (doc.env.showFloor ? 'shadow' : 'none');
                        updateEnv({
                          floorReflection: val,
                          ...(curStage !== 'mirror' && curStage !== 'podium' && val > 0.05
                            ? { stageStyle: 'mirror', showFloor: true }
                            : {}),
                        });
                      }}
                      onDoubleClick={() => updateEnv({ floorReflection: 0.45 })}
                      title="Tune studio floor reflectivity (double-click to reset)"
                      className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-3 gap-1 pt-1.5 border-t border-black/[0.06] dark:border-white/[0.07]">
                  <button
                    type="button"
                    onClick={() => updateEnv({ showGrid: !doc.env.showGrid })}
                    className={miniSegCls(doc.env.showGrid)}
                  >
                    Grid
                  </button>
                  <button
                    type="button"
                    onClick={() => updateEnv({ showWireframe: !doc.env.showWireframe })}
                    className={miniSegCls(doc.env.showWireframe)}
                  >
                    Wire
                  </button>
                  <button
                    type="button"
                    onClick={() => updateEnv({ autoSpin: !doc.env.autoSpin })}
                    className={miniSegCls(doc.env.autoSpin)}
                  >
                    Spin
                  </button>
                </div>
              </>
            )}
          </aside>
        )}

        {/* Live Social / Export Aspect Crop Frame Guide */}
        {showFrameGuide && !cleanView && (
          <div className="pointer-events-none absolute inset-0 z-[15] flex items-center justify-center overflow-hidden">
            <div
              style={{
                width: exportFrameMeta.boxW,
                height: exportFrameMeta.boxH,
                boxShadow: '0 0 0 9999px rgba(10, 14, 24, 0.34)',
                borderRadius: exportFrameMeta.isAppIcon
                  ? Math.round(exportFrameMeta.boxW * 0.22)
                  : 4,
              }}
              className="relative border border-[#3B82F6]/85 ring-1 ring-white/50"
            >
              <div
                onPointerDown={(e) => e.stopPropagation()}
                className="pointer-events-auto absolute -top-7 left-1/2 -translate-x-1/2 h-6 px-2 rounded-full bg-[#151923] border border-white/15 text-[10.5px] font-medium text-white shadow-md flex items-center gap-1.5 whitespace-nowrap"
              >
                <span className="text-[#60A5FA] font-semibold">{exportFrameMeta.label}</span>
                <span className="font-mono text-white/75 tabular-nums">
                  {exportFrameMeta.width}×{exportFrameMeta.height}
                </span>
                <button
                  type="button"
                  onClick={() => setShowFrameGuide(false)}
                  title="Hide export crop guide"
                  className="ml-0.5 text-white/70 hover:text-white cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Live Video / GIF Recording Indicator */}
        {(exportBusy === 'video' || exportBusy === 'gif') && (
          <div className="pointer-events-none absolute top-16 left-1/2 -translate-x-1/2 z-30">
            <div className={`px-3 py-1.5 rounded-[10px] text-xs font-medium tabular-nums flex items-center gap-2 ${floatingCardCls}`}>
              <span className="text-[#2563EB] dark:text-[#60A5FA] font-semibold">
                {exportBusy === 'gif' ? 'Encoding Looping GIF' : 'Recording 3D Video'}
              </span>
              <span className="font-mono">{videoProgress}%</span>
            </div>
          </div>
        )}

        {/* Quiet, Dismissible 1-Line Beginner Helper Tip */}
        {!cleanView && !gizmoHud && showBeginnerTip && !isNarrowStage && (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="pointer-events-none absolute bottom-14 left-1/2 -translate-x-1/2 z-20"
          >
            <div
              className={`pointer-events-auto flex items-center gap-2 px-2.5 py-1 rounded-[9px] text-[10.5px] text-[#64748B] dark:text-[#94A3B8] ${floatingCardCls}`}
            >
              <span>Drag any shape to move · Arrow keys nudge · Alt+Drag pushes Front/Back</span>
              <button
                type="button"
                onClick={() => setShowBeginnerTip(false)}
                aria-label="Dismiss tip"
                className="w-4 h-4 rounded hover:bg-black/[0.06] dark:hover:bg-white/[0.08] inline-flex items-center justify-center cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          </div>
        )}

        {/* Interactive 3D ViewCube Minimap (bottom-right directly above the dock, matching Canvas Minimap!) */}
        {!cleanView && viewCubeOpen && !isNarrowStage && (
          <div className="pointer-events-none absolute right-3 bottom-[52px] z-20">
            <Studio3DViewCube
              yawDeg={cameraOrient.yaw}
              pitchDeg={cameraOrient.pitch}
              activeView={cameraView}
              onSelectView={(v) => {
                setCameraView(v);
                engineRef.current?.setCameraView(v);
              }}
            />
          </div>
        )}

        {/* 6. Floating Bottom-Left Undo/Redo + Camera Dock (or Minimal Clean View Exit) */}
        {cleanView ? (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute bottom-3 right-3 z-20"
          >
            <button
              type="button"
              onClick={() => setCleanView(false)}
              className={`h-8 px-3 rounded-[10px] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${floatingCardCls}`}
            >
              <Eye className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
              <span>Show UI</span>
            </button>
          </div>
        ) : (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="pointer-events-none absolute bottom-3 left-3 right-3 z-20 flex items-center justify-between gap-2"
        >
          <div className={`pointer-events-auto flex items-center gap-0.5 px-1.5 py-1 rounded-[12px] ${floatingCardCls}`}>
            <button
              type="button"
              disabled={history.length === 0}
              onClick={handleUndo}
              data-lumina-tooltip="Undo (Ctrl+Z)"
              className="w-7 h-7 rounded-[7px] flex items-center justify-center text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] disabled:opacity-35 cursor-pointer"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={future.length === 0}
              onClick={handleRedo}
              data-lumina-tooltip="Redo (Ctrl+Y)"
              className="w-7 h-7 rounded-[7px] flex items-center justify-center text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] disabled:opacity-35 cursor-pointer"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>

            <div className="w-px h-4 bg-black/[0.08] dark:bg-white/[0.08] mx-1" />

            {(isTightStage
              ? CAMERA_BUTTONS.filter((c) => c.id === 'hero' || c.id === 'front')
              : CAMERA_BUTTONS
            ).map((cam) => (
              <button
                key={cam.id}
                type="button"
                onClick={() => {
                  setCameraView(cam.id);
                  engineRef.current?.setCameraView(cam.id);
                }}
                className={`h-7 px-1.5 sm:px-2 rounded-[7px] text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  cameraView === cam.id
                    ? 'bg-[#2563EB] text-white'
                    : 'text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.05] dark:hover:bg-white/[0.07]'
                }`}
              >
                {cam.label}
              </button>
            ))}

            <button
              type="button"
              onClick={() => {
                setCameraView('hero');
                engineRef.current?.setCameraView('hero');
              }}
              data-lumina-tooltip="Reset camera view"
              className="w-7 h-7 rounded-[7px] flex items-center justify-center text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className={`pointer-events-auto flex items-center gap-0.5 px-1 py-1 rounded-[11px] ${floatingCardCls}`}>
            <button
              type="button"
              onClick={() => setCommandPaletteOpen(true)}
              data-lumina-tooltip="Command Palette"
              data-tooltip-shortcut="/"
              aria-label="Command Palette"
              className="w-7 h-7 rounded-[7px] flex items-center justify-center text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer"
            >
              <Search className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                const order: SceneLightingMode[] = ['studio', 'warm', 'cool', 'dramatic', 'sunset'];
                const next = order[(order.indexOf(doc.env.lighting) + 1) % order.length];
                updateEnv({ lighting: next });
              }}
              data-lumina-tooltip={`Lighting: ${doc.env.lighting}`}
              aria-label="Cycle lighting"
              className="w-7 h-7 rounded-[7px] flex items-center justify-center text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer"
            >
              <Sun className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
            </button>
            {hasSceneMotion && (
              <button
                type="button"
                onClick={() => updateEnv({ motionPlaying: doc.env.motionPlaying === false })}
                data-lumina-tooltip={
                  doc.env.motionPlaying === false ? 'Play 3D Motion' : 'Pause 3D Motion'
                }
                aria-label="Play or Pause 3D Motion"
                className={`w-7 h-7 rounded-[7px] flex items-center justify-center cursor-pointer transition-colors ${
                  doc.env.motionPlaying !== false
                    ? 'bg-[#2563EB] text-white'
                    : 'text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.05] dark:hover:bg-white/[0.07]'
                }`}
              >
                {doc.env.motionPlaying === false ? (
                  <Play className="w-3.5 h-3.5" />
                ) : (
                  <Pause className="w-3.5 h-3.5" />
                )}
              </button>
            )}
            <button
              type="button"
              onClick={() => updateEnv({ autoSpin: !doc.env.autoSpin })}
              data-lumina-tooltip={doc.env.autoSpin ? 'Stop spin' : 'Turntable spin'}
              aria-label="Toggle spin"
              className={`w-7 h-7 rounded-[7px] flex items-center justify-center cursor-pointer transition-colors ${
                doc.env.autoSpin
                  ? 'bg-[#2563EB] text-white'
                  : 'text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.05] dark:hover:bg-white/[0.07]'
              }`}
            >
              <RotateCw className="w-3.5 h-3.5" />
            </button>
            {!isNarrowStage && (
              <button
                type="button"
                onClick={() => setViewCubeOpen((v) => !v)}
                data-lumina-tooltip={viewCubeOpen ? 'Hide 3D ViewCube' : 'Show 3D ViewCube'}
                data-tooltip-shortcut="Shift + M"
                aria-label="Toggle 3D ViewCube"
                aria-pressed={viewCubeOpen}
                className={`w-7 h-7 rounded-[7px] flex items-center justify-center cursor-pointer transition-colors ${
                  viewCubeOpen
                    ? 'bg-[#2563EB]/14 text-[#2563EB] dark:bg-[#60A5FA]/18 dark:text-[#60A5FA]'
                    : 'text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.05] dark:hover:bg-white/[0.07]'
                }`}
              >
                <Compass className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setCleanView(true)}
              data-lumina-tooltip="Clean View"
              data-tooltip-shortcut="U"
              aria-label="Clean View"
              className="w-7 h-7 rounded-[7px] flex items-center justify-center text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer"
            >
              <EyeOff className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setShortcutsOpen((v) => !v)}
              data-lumina-tooltip="3D Studio shortcuts"
              data-tooltip-shortcut="?"
              aria-label="3D Studio keyboard shortcuts"
              aria-pressed={shortcutsOpen}
              className={`w-7 h-7 rounded-[7px] flex items-center justify-center cursor-pointer transition-colors ${
                shortcutsOpen
                  ? 'bg-[#2563EB]/14 text-[#2563EB] dark:bg-[#60A5FA]/18 dark:text-[#60A5FA]'
                  : 'text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.05] dark:hover:bg-white/[0.07]'
              }`}
            >
              <HelpCircle className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
        )}
      </div>

      {/* Right-Click Context Menu Portal */}
      {contextMenu &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={contextMenuRef}
            onPointerDown={(e) => e.stopPropagation()}
            style={{
              position: 'fixed',
              left: Math.min(window.innerWidth - 210, Math.max(8, contextMenu.clientX)),
              top: Math.min(window.innerHeight - 280, Math.max(8, contextMenu.clientY)),
              zIndex: 9999,
              width: 200,
            }}
            className={`lumina-popover-enter rounded-[12px] p-1.5 space-y-0.5 ${floatingCardCls}`}
          >
            {contextMenu.objectId ? (
              (() => {
                const target = doc.objects.find((o) => o.id === contextMenu.objectId);
                if (!target) return null;
                return (
                  <>
                    {target.kind === 'text' && (
                      <button
                        type="button"
                        onClick={() => {
                          setContextMenu(null);
                          openInlineTextEditorFor(target.id);
                        }}
                        className={menuItemCls}
                      >
                        <Edit3 className="w-3.5 h-3.5 text-[#2563EB]" />
                        <span>Edit 3D Text</span>
                      </button>
                    )}
                    {target.kind === 'photo' && (
                      <button
                        type="button"
                        onClick={() => {
                          setContextMenu(null);
                          replacePhotoTargetIdRef.current = target.id;
                          photoInputRef.current?.click();
                        }}
                        className={menuItemCls}
                      >
                        <Upload className="w-3.5 h-3.5 text-[#2563EB]" />
                        <span>Replace Photo</span>
                      </button>
                    )}
                    {target.kind !== 'photo' && (
                      <button
                        type="button"
                        onClick={() => {
                          setContextMenu(null);
                          handleToggleLight([target.id]);
                        }}
                        className={menuItemCls}
                      >
                        <Lightbulb
                          className={`w-3.5 h-3.5 ${
                            target.lightOn ? 'text-amber-500' : 'text-[#64748B]'
                          }`}
                        />
                        <span>{target.lightOn ? 'Turn Light OFF' : 'Turn Light ON'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setContextMenu(null);
                        engineRef.current?.focusObject(target.id);
                      }}
                      className={menuItemCls}
                    >
                      <Focus className="w-3.5 h-3.5 text-[#64748B]" />
                      <span>Focus Camera</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setContextMenu(null);
                        setToolMode('rotate');
                      }}
                      className={menuItemCls}
                    >
                      <RotateCw className="w-3.5 h-3.5 text-[#2563EB]" />
                      <span>Rotate (R)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setContextMenu(null);
                        handleDepthStack('front');
                      }}
                      className={menuItemCls}
                    >
                      <BringToFront className="w-3.5 h-3.5 text-[#2563EB]" />
                      <span>Bring in Front</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setContextMenu(null);
                        handleDepthStack('back');
                      }}
                      className={menuItemCls}
                    >
                      <SendToBack className="w-3.5 h-3.5 text-[#64748B]" />
                      <span>Send Behind</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setContextMenu(null);
                        handleSitOnFloor([target.id]);
                      }}
                      className={menuItemCls}
                    >
                      <ArrowDownToLine className="w-3.5 h-3.5 text-[#64748B]" />
                      <span>Sit on Floor</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setContextMenu(null);
                        handleDuplicateSelected();
                      }}
                      className={menuItemCls}
                    >
                      <Copy className="w-3.5 h-3.5 text-[#64748B]" />
                      <span>Duplicate</span>
                    </button>
                    {canGroupSelection && (
                      <button
                        type="button"
                        onClick={() => {
                          setContextMenu(null);
                          handleGroupSelection();
                        }}
                        className={menuItemCls}
                      >
                        <Group className="w-3.5 h-3.5 text-[#2563EB]" />
                        <span>Group Selection</span>
                      </button>
                    )}
                    {hasGroupedSelection && (
                      <button
                        type="button"
                        onClick={() => {
                          setContextMenu(null);
                          handleUngroupSelection();
                        }}
                        className={menuItemCls}
                      >
                        <Ungroup className="w-3.5 h-3.5 text-[#64748B]" />
                        <span>Ungroup</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setContextMenu(null);
                        handleCopyStyle();
                      }}
                      className={menuItemCls}
                    >
                      <ClipboardCopy className="w-3.5 h-3.5 text-[#64748B]" />
                      <span>Copy Material</span>
                    </button>
                    {copiedStyle && (
                      <button
                        type="button"
                        onClick={() => {
                          setContextMenu(null);
                          handlePasteStyle();
                        }}
                        className={menuItemCls}
                      >
                        <ClipboardPaste className="w-3.5 h-3.5 text-[#2563EB]" />
                        <span>Paste Material</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setContextMenu(null);
                        updateObjectsByIds([target.id], { locked: !target.locked }, false);
                      }}
                      className={menuItemCls}
                    >
                      {target.locked ? (
                        <LockOpen className="w-3.5 h-3.5 text-[#64748B]" />
                      ) : (
                        <Lock className="w-3.5 h-3.5 text-[#64748B]" />
                      )}
                      <span>{target.locked ? 'Unlock' : 'Lock'}</span>
                    </button>
                    <div className="my-1 border-t border-black/[0.06] dark:border-white/[0.07]" />
                    <button
                      type="button"
                      onClick={() => {
                        setContextMenu(null);
                        handleDeleteSelected();
                      }}
                      className={`${menuItemCls} text-rose-600 dark:text-rose-400`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  </>
                );
              })()
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setContextMenu(null);
                    handleAddObject(createTextObject('YOUR TEXT', 0.9), true);
                  }}
                  className={menuItemCls}
                >
                  <Type className="w-3.5 h-3.5 text-[#2563EB]" />
                  <span>Add 3D Text</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setContextMenu(null);
                    replacePhotoTargetIdRef.current = null;
                    photoInputRef.current?.click();
                  }}
                  className={menuItemCls}
                >
                  <ImagePlus className="w-3.5 h-3.5 text-[#2563EB]" />
                  <span>Add 3D Photo</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setContextMenu(null);
                    handleAddLabelBadge();
                  }}
                  className={menuItemCls}
                >
                  <Tag className="w-3.5 h-3.5 text-[#64748B]" />
                  <span>Add 3D Label Badge</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setContextMenu(null);
                    handleAddObject(createShapeObject('box', doc.objects.length));
                  }}
                  className={menuItemCls}
                >
                  <Box className="w-3.5 h-3.5 text-[#64748B]" />
                  <span>Add Rounded Cube</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setContextMenu(null);
                    handleAddObject(createShapeObject('sphere', doc.objects.length));
                  }}
                  className={menuItemCls}
                >
                  <Circle className="w-3.5 h-3.5 text-[#64748B]" />
                  <span>Add Sphere</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setContextMenu(null);
                    svgInputRef.current?.click();
                  }}
                  className={menuItemCls}
                >
                  <Upload className="w-3.5 h-3.5 text-[#2563EB]" />
                  <span>Import .SVG Logo</span>
                </button>
                <div className="my-1 border-t border-black/[0.06] dark:border-white/[0.07]" />
                <button
                  type="button"
                  onClick={() => {
                    setContextMenu(null);
                    engineRef.current?.focusObject(null);
                  }}
                  className={menuItemCls}
                >
                  <Focus className="w-3.5 h-3.5 text-[#64748B]" />
                  <span>Frame All Objects</span>
                </button>
              </>
            )}
          </div>,
          document.body
        )}

      {/* Toolbar & Header Portal Flyout Popovers */}
      {openMenu &&
        menuPos &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            key={openMenu}
            ref={popoverRef}
            onPointerDown={(e) => e.stopPropagation()}
            style={{
              position: 'fixed',
              top: menuPos.top,
              left: menuPos.left,
              zIndex: 9999,
              width: Math.min(
                typeof window !== 'undefined' ? window.innerWidth - 16 : 284,
                openMenu === 'emblems'
                  ? 284
                  : openMenu === 'shapes'
                    ? 262
                    : openMenu === 'export'
                      ? 268
                      : 228
              ),
              maxHeight: Math.max(220, (typeof window !== 'undefined' ? window.innerHeight : 760) - menuPos.top - 12),
            }}
            className={`lumina-popover-enter rounded-[12px] p-1.5 overflow-y-auto island-scroll ${floatingCardCls}`}
          >
            {openMenu === 'canvas' && (
              <div className="space-y-0.5">
                {onCreateVault3DScene && (
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      void onCreateVault3DScene();
                    }}
                    className={menuItemCls}
                  >
                    <Plus className="w-3.5 h-3.5 text-[#2563EB]" />
                    <span>New 3D Project (Vault)</span>
                  </button>
                )}
                {onSaveToVault && (
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      void handleSaveToVaultNow();
                    }}
                    className={menuItemCls}
                  >
                    <Save className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span className="flex-1">Save to Vault</span>
                    <span className="text-[10px] font-mono text-[#94A3B8]">Ctrl+S</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    projectInputRef.current?.click();
                  }}
                  className={menuItemCls}
                >
                  <FolderOpen className="w-3.5 h-3.5 text-[#64748B]" />
                  <span>Open (.lumina3d.json)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    handleSaveProject();
                  }}
                  className={menuItemCls}
                >
                  <Download className="w-3.5 h-3.5 text-[#64748B]" />
                  <span>Download Backup File</span>
                </button>
                <div className="my-1 border-t border-black/[0.06] dark:border-white/[0.07]" />
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    handleAddLogoLockup();
                  }}
                  className={menuItemCls}
                >
                  <Shapes className="w-3.5 h-3.5 text-[#2563EB]" />
                  <span>Add Logo Lockup (Icon + Text)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    replacePhotoTargetIdRef.current = null;
                    photoInputRef.current?.click();
                  }}
                  className={menuItemCls}
                >
                  <ImagePlus className="w-3.5 h-3.5 text-[#2563EB]" />
                  <span>Import Photo (PNG/JPG)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    svgInputRef.current?.click();
                  }}
                  className={menuItemCls}
                >
                  <Upload className="w-3.5 h-3.5 text-[#64748B]" />
                  <span>Import Custom .SVG</span>
                </button>
                <div className="my-1 border-t border-black/[0.06] dark:border-white/[0.07]" />
                <button
                  type="button"
                  onClick={() => updateEnv({ showGrid: !doc.env.showGrid })}
                  className={menuItemCls}
                >
                  <Grid className="w-3.5 h-3.5 text-[#64748B]" />
                  <span className="flex-1">Show Grid</span>
                  <span className="text-[10.5px] font-mono text-[#2563EB]">
                    {doc.env.showGrid ? 'ON' : 'OFF'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => updateEnv({ showWireframe: !doc.env.showWireframe })}
                  className={menuItemCls}
                >
                  <Box className="w-3.5 h-3.5 text-[#64748B]" />
                  <span className="flex-1">Wireframe Overlay</span>
                  <span className="text-[10.5px] font-mono text-[#2563EB]">
                    {doc.env.showWireframe ? 'ON' : 'OFF'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    commitDoc((p) => ({ ...p, objects: [] }), false);
                    setSelectedIds([]);
                    setInlineTextEdit(null);
                  }}
                  className={`${menuItemCls} text-rose-600 dark:text-rose-400`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear 3D Canvas</span>
                </button>
              </div>
            )}

            {openMenu === 'export' && (
              <ExportStudioPopover
                resolution={exportResolution}
                format={exportFormat}
                transparent={exportTransparent}
                trimAlpha={exportTrimAlpha}
                showFrameGuide={showFrameGuide}
                pixelDimensions={
                  engineRef.current?.getExportDimensions(exportResolution) ?? {
                    width: 3840,
                    height: 2160,
                  }
                }
                exportBusy={exportBusy}
                videoProgress={videoProgress}
                copiedOk={copiedExportOk}
                motionMode={exportMotionMode}
                hasSceneMotion={hasSceneMotion}
                onChangeMotionMode={setExportMotionMode}
                onChangeResolution={(res) => {
                  setExportResolution(res);
                  if (res.startsWith('social-') || res === 'app-icon') {
                    setShowFrameGuide(true);
                  }
                }}
                onChangeFormat={setExportFormat}
                onChangeTransparent={setExportTransparent}
                onChangeTrimAlpha={setExportTrimAlpha}
                onToggleFrameGuide={() => setShowFrameGuide((v) => !v)}
                onSaveImage={() => void handleSaveStudioImage()}
                onCopyImage={() => void handleCopyStudioImage()}
                onExportVideo={() => void handleExportVideo()}
                onExportGif={() => void handleExportGif()}
                onExportGlb={() => void handleExportGlb()}
              />
            )}

            {openMenu === 'shapes' && (
              <div className="space-y-2 p-1 max-h-[380px] overflow-y-auto island-scroll">
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    handleAddLabelBadge();
                  }}
                  className="w-full px-2 py-1.5 rounded-[7px] bg-[#2563EB]/10 hover:bg-[#2563EB]/18 text-[#2563EB] dark:text-[#60A5FA] flex items-center gap-1.5 text-[11px] font-semibold cursor-pointer"
                >
                  <Tag className="w-3.5 h-3.5" />
                  <span>3D Label Badge (Text + Plate)</span>
                </button>

                {/* 1-Click 3D Device & Product Mockups */}
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] px-1 mb-1">
                    3D Device &amp; Product Mockups
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    {MOCKUP_FLYOUT_ITEMS.map((mk) => (
                      <button
                        key={mk.id}
                        type="button"
                        onClick={() => {
                          setOpenMenu(null);
                          handleAddObject(createMockupObject(mk.id));
                        }}
                        className="px-2 py-1.5 rounded-[7px] flex items-center gap-1.5 text-[11px] font-medium hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer text-left"
                      >
                        <span className="text-[#2563EB] dark:text-[#60A5FA]">
                          {mk.id === 'device' ? (
                            <Smartphone className="w-3.5 h-3.5" />
                          ) : (
                            <Laptop className="w-3.5 h-3.5" />
                          )}
                        </span>
                        <span className="truncate">{mk.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {(['3D Solids', 'Logo Badges'] as const).map((group) => (
                  <div key={group}>
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] px-1 mb-1">
                      {group}
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      {SHAPE_FLYOUT_ITEMS.filter((i) => i.group === group).map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            setOpenMenu(null);
                            handleAddObject(createShapeObject(item.id, doc.objects.length));
                          }}
                          className="px-2 py-1.5 rounded-[7px] flex items-center gap-1.5 text-[11px] font-medium hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer text-left"
                        >
                          <span className="text-[#2563EB] dark:text-[#60A5FA]">{shapeIcon(item.id)}</span>
                          <span className="truncate">{item.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {openMenu === 'emblems' && (
              <div className="space-y-2 p-1">
                <div className="flex items-center justify-between px-1">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
                    {STUDIO3D_EMBLEMS.length} Vector Icons
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      svgInputRef.current?.click();
                    }}
                    className="text-[10.5px] font-medium text-[#2563EB] dark:text-[#60A5FA] hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Upload .SVG</span>
                  </button>
                </div>
                <div className="grid grid-cols-5 gap-0.5 p-0.5 rounded-[7px] bg-black/[0.04] dark:bg-white/[0.05]">
                  {(
                    [
                      { id: 'all', label: 'All' },
                      { id: 'light', label: 'Lights' },
                      { id: 'brand', label: 'Brand' },
                      { id: 'media', label: 'Media' },
                      { id: 'organic', label: 'Blob' },
                    ] as const
                  ).map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setEmblemCategory(c.id)}
                      className={miniSegCls(emblemCategory === c.id)}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-4 gap-1 max-h-[268px] overflow-y-auto island-scroll">
                  {STUDIO3D_EMBLEMS.filter(
                    (em) => emblemCategory === 'all' || em.category === emblemCategory
                  ).map((em) => (
                    <button
                      key={em.id}
                      type="button"
                      onClick={() => {
                        setOpenMenu(null);
                        handleAddObject(createEmblemObject(em.id, em.label));
                      }}
                      title={
                        em.defaultLight
                          ? `${em.label} — live light icon (can turn ON/OFF)`
                          : em.label
                      }
                      className="relative h-12 rounded-[8px] border border-black/[0.06] dark:border-white/[0.08] hover:border-[#2563EB]/50 hover:bg-[#2563EB]/[0.06] flex flex-col items-center justify-center gap-1 cursor-pointer transition-colors"
                    >
                      {em.defaultLight && (
                        <Lightbulb className="w-2.5 h-2.5 text-amber-500 absolute top-1 right-1" />
                      )}
                      <span
                        className="w-4 h-4 text-[#181B20] dark:text-[#ECEFF4] [&>svg]:w-full [&>svg]:h-full [&>svg]:fill-current"
                        dangerouslySetInnerHTML={{ __html: em.svg }}
                      />
                      <span className="text-[9.5px] text-[#64748B] dark:text-[#94A3B8] truncate max-w-[90%]">
                        {em.label}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

          </div>,
          document.body
        )}

      {/* 3D Studio Keyboard Shortcuts Modal (exact Lumina Canvas modal convention) */}
      <Studio3DShortcutsModal
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />

      {/* Quick Create 3D Guided Wizard */}
      <Studio3DQuickCreateModal
        open={quickCreateOpen}
        onClose={() => setQuickCreateOpen(false)}
        onApply={handleApplyQuickCreate}
      />

      {/* 3D Studio Pro Command Palette (/ or Ctrl+K) */}
      <Studio3DCommandPalette
        open={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        commands={studioCommands}
      />
    </div>
  );
};

export const Lumina3DWorkspace: React.FC<Lumina3DWorkspaceProps> = (props) => (
  <Studio3DErrorBoundary>
    <Lumina3DWorkspaceInner {...props} />
  </Studio3DErrorBoundary>
);

export default Lumina3DWorkspace;
