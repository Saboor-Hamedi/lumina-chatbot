import React, { useEffect, useState } from 'react';
import {
  Box,
  Hexagon,
  Laptop,
  Lightbulb,
  Plus,
  Replace,
  Type,
  X,
} from 'lucide-react';
import {
  FINISH_PRESETS,
  GRADIENT_PAIR_PRESETS,
  STUDIO3D_EMBLEMS,
  STUDIO3D_FONTS,
} from '../emblems3d';
import {
  createMockupObject,
  createObject3D,
  DEFAULT_SCENE_ENV,
} from '../data/sceneTemplates';
import type {
  MaterialFinishId,
  ObjectMotionId,
  Scene3DDocument,
  SceneObject3D,
  Studio3DFontId,
} from '../sceneTypes';

type QuickMode = 'logo' | 'text' | 'mockup' | 'icon' | 'blob';
type QuickMockupKind = 'laptop' | 'device' | 'tablet' | 'mug' | 'poster';

const QUICK_MODES: { id: QuickMode; label: string; icon: React.ReactNode }[] = [
  { id: 'logo', label: '3D Logo', icon: <Hexagon className="w-3.5 h-3.5" /> },
  { id: 'text', label: '3D Text', icon: <Type className="w-3.5 h-3.5" /> },
  { id: 'mockup', label: 'Mockup', icon: <Laptop className="w-3.5 h-3.5" /> },
  { id: 'icon', label: 'Glow Icon', icon: <Lightbulb className="w-3.5 h-3.5" /> },
  { id: 'blob', label: 'Blob Badge', icon: <Box className="w-3.5 h-3.5" /> },
];

const QUICK_FINISHES: MaterialFinishId[] = [
  'gloss',
  'metal',
  'gold',
  'chrome',
  'frosted',
  'hologram',
  'neon',
  'pearl',
];

const QUICK_MOTIONS: { id: ObjectMotionId; label: string }[] = [
  { id: 'none', label: 'Still' },
  { id: 'float', label: 'Float' },
  { id: 'spin', label: 'Spin' },
  { id: 'sway', label: 'Sway' },
  { id: 'pulse', label: 'Pulse' },
];

const QUICK_MOCKUPS: { id: QuickMockupKind; label: string }[] = [
  { id: 'laptop', label: 'Laptop' },
  { id: 'device', label: 'Phone' },
  { id: 'tablet', label: 'Tablet' },
  { id: 'mug', label: 'Mug' },
  { id: 'poster', label: 'Poster' },
];

const FEATURED_EMBLEM_IDS = [
  'prism',
  'bulb',
  'spark',
  'bolt',
  'crown',
  'rocket',
  'diamond',
  'flame',
  'sun',
  'moon',
  'cloud',
  'music',
  'heart',
  'trophy',
  'globe',
  'blob',
];

export interface Studio3DQuickCreateModalProps {
  open: boolean;
  onClose: () => void;
  onApply: (doc: Scene3DDocument, mode: 'insert' | 'replace') => void;
}

export const Studio3DQuickCreateModal: React.FC<Studio3DQuickCreateModalProps> = ({
  open,
  onClose,
  onApply,
}) => {
  const [mode, setMode] = useState<QuickMode>('logo');
  const [brandText, setBrandText] = useState('LUMINA');
  const [emblemId, setEmblemId] = useState('prism');
  const [mockupKind, setMockupKind] = useState<QuickMockupKind>('laptop');
  const [fontId, setFontId] = useState<Studio3DFontId>('geometric');
  const [finish, setFinish] = useState<MaterialFinishId>('gloss');
  const [gradientIdx, setGradientIdx] = useState(0);
  const [useGradient, setUseGradient] = useState(true);
  const [curvedText, setCurvedText] = useState(false);
  const [hollowText, setHollowText] = useState(false);
  const [motion, setMotion] = useState<ObjectMotionId>('float');

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const grad = GRADIENT_PAIR_PRESETS[gradientIdx] ?? GRADIENT_PAIR_PRESETS[0];
  const primaryColor = grad.from;
  const secondaryColor = useGradient ? grad.to : undefined;
  const cleanTitle = brandText.trim() || 'LUMINA';

  const buildScene = (): Scene3DDocument => {
    const objects: SceneObject3D[] = [];
    const isDarkStage = finish === 'neon' || finish === 'hologram' || mode === 'icon';

    if (mode === 'logo') {
      objects.push(
        createObject3D({
          kind: 'emblem',
          name: `${cleanTitle} Icon`,
          emblemId,
          color: primaryColor,
          gradientColor: secondaryColor,
          gradientAngle: grad.angle,
          sideColor: '#0F172A',
          finish,
          motion,
          motionSpeed: 0.9,
          position: [0, 2.02, 0.06],
          scale: [0.95, 0.95, 1],
          depth: 0.34,
        }),
        createObject3D({
          kind: 'text',
          name: `${cleanTitle} Wordmark`,
          text: cleanTitle,
          uppercase: true,
          fontId,
          textOutline: hollowText,
          curveArc: curvedText ? 0.24 : 0,
          color: primaryColor,
          gradientColor: secondaryColor,
          gradientAngle: grad.angle,
          sideColor: '#0F172A',
          finish,
          motion: motion === 'spin' ? 'none' : motion,
          motionSpeed: 0.9,
          position: [0, 0.72, 0],
          depth: 0.4,
          letterSpacing: 0.08,
        })
      );
    } else if (mode === 'text') {
      objects.push(
        createObject3D({
          kind: 'text',
          name: `${cleanTitle} 3D`,
          text: cleanTitle,
          uppercase: true,
          fontId,
          textOutline: hollowText,
          curveArc: curvedText ? 0.28 : 0,
          color: primaryColor,
          gradientColor: secondaryColor,
          gradientAngle: grad.angle,
          sideColor: '#1E293B',
          finish,
          lightOn: finish === 'neon',
          lightIntensity: finish === 'neon' ? 3.5 : undefined,
          motion,
          motionSpeed: 1,
          position: [0, 1.15, 0],
          scale: [1.08, 1.08, 1],
          depth: 0.42,
          letterSpacing: 0.08,
        })
      );
    } else if (mode === 'mockup') {
      objects.push({
        ...createMockupObject(mockupKind, {
          title: cleanTitle,
          accent: primaryColor,
          position: [0, mockupKind === 'laptop' ? 0.74 : 1.15, 0],
        }),
        motion,
        motionSpeed: 0.85,
      });
    } else if (mode === 'icon') {
      objects.push(
        createObject3D({
          kind: 'emblem',
          name: `${cleanTitle} Glow`,
          emblemId,
          color: primaryColor,
          gradientColor: secondaryColor,
          gradientAngle: grad.angle,
          finish: finish === 'matte' ? 'gloss' : finish,
          lightOn: true,
          lightIntensity: 3.8,
          lightRadius: 14,
          motion,
          motionSpeed: 1,
          position: [0, 1.35, 0],
          scale: [1.22, 1.22, 1],
          depth: 0.34,
        })
      );
    } else {
      objects.push(
        createObject3D({
          kind: 'shape',
          shape: 'blob',
          name: 'Liquid Blob',
          color: primaryColor,
          gradientColor: secondaryColor,
          gradientAngle: grad.angle,
          finish,
          blobMorph: 0.3,
          blobSeed: 18,
          motion,
          motionSpeed: 0.9,
          position: [0, 1.38, -0.18],
          scale: [1.2, 1.15, 0.72],
        }),
        createObject3D({
          kind: 'emblem',
          name: 'Center Mark',
          emblemId,
          color: '#F8FAFC',
          sideColor: primaryColor,
          finish: 'ceramic',
          motion,
          motionSpeed: 0.9,
          position: [0, 1.38, 0.54],
          scale: [0.76, 0.76, 1],
          depth: 0.24,
        })
      );
    }

    return {
      name: cleanTitle,
      env: {
        ...DEFAULT_SCENE_ENV,
        backdrop: isDarkStage ? 'midnight' : 'auto',
        lighting: isDarkStage ? 'dramatic' : 'studio',
        stageStyle: isDarkStage ? 'mirror' : 'shadow',
        showGrid: !isDarkStage,
        motionPlaying: true,
      },
      objects,
    };
  };

  const featuredEmblems = FEATURED_EMBLEM_IDS.map((id) =>
    STUDIO3D_EMBLEMS.find((e) => e.id === id)
  ).filter((x): x is (typeof STUDIO3D_EMBLEMS)[number] => Boolean(x));

  const pillCls = (active: boolean) =>
    `h-7 px-2 rounded-[7px] text-[11px] font-medium transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
      active
        ? 'bg-[#2563EB] text-white dark:bg-[#3B82F6] shadow-2xs'
        : 'text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.05] dark:hover:bg-white/[0.07]'
    }`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Quick Create 3D"
        className="w-full max-w-[520px] rounded-[16px] bg-white dark:bg-[#161a24] border border-black/[0.1] dark:border-white/[0.12] shadow-2xl text-[#181B20] dark:text-[#ECEFF4] overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-black/[0.06] dark:border-white/[0.08]">
          <div>
            <h2 className="text-[13.5px] font-semibold">Quick Create 3D</h2>
            <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
              Pick what you want to make — fully editable on the 3D stage afterward.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Quick Create"
            className="w-7 h-7 rounded-[7px] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] inline-flex items-center justify-center text-[#64748B] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 space-y-3.5 max-h-[72vh] overflow-y-auto">
          {/* Step 1: Creation Type */}
          <div className="grid grid-cols-5 gap-1 p-1 rounded-[10px] bg-black/[0.045] dark:bg-white/[0.06]">
            {QUICK_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setMode(m.id)}
                className={pillCls(mode === m.id)}
              >
                {m.icon}
                <span>{m.label}</span>
              </button>
            ))}
          </div>

          {/* Step 2: Text / Title input (for Logo, Text, Mockup) */}
          {(mode === 'logo' || mode === 'text' || mode === 'mockup') && (
            <div className="space-y-1.5">
              <label className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8]">
                {mode === 'mockup' ? 'Screen / Print Title' : '3D Brand Text'}
              </label>
              <input
                type="text"
                value={brandText}
                maxLength={28}
                onChange={(e) => setBrandText(e.target.value)}
                placeholder="Type your name or brand..."
                className="w-full h-9 px-3 rounded-[9px] text-[13px] font-semibold bg-black/[0.04] dark:bg-white/[0.06] border border-black/[0.08] dark:border-white/[0.1] outline-none focus:border-[#2563EB]"
              />
            </div>
          )}

          {/* Device selector for Mockup */}
          {mode === 'mockup' && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8]">
                Device / Product
              </div>
              <div className="grid grid-cols-5 gap-1 p-1 rounded-[9px] bg-black/[0.045] dark:bg-white/[0.06]">
                {QUICK_MOCKUPS.map((mk) => (
                  <button
                    key={mk.id}
                    type="button"
                    onClick={() => setMockupKind(mk.id)}
                    className={pillCls(mockupKind === mk.id)}
                  >
                    {mk.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Font + Curve/Outline options for Logo & Text */}
          {(mode === 'logo' || mode === 'text') && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8]">
                  Font Style
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setCurvedText((v) => !v)}
                    className={`h-6 px-2 rounded-[6px] border text-[10.5px] font-medium cursor-pointer transition-colors ${
                      curvedText
                        ? 'border-[#2563EB] bg-[#2563EB]/12 text-[#2563EB] dark:text-[#60A5FA]'
                        : 'border-black/[0.08] dark:border-white/[0.1] text-[#64748B]'
                    }`}
                  >
                    Curved Arc
                  </button>
                  <button
                    type="button"
                    onClick={() => setHollowText((v) => !v)}
                    className={`h-6 px-2 rounded-[6px] border text-[10.5px] font-medium cursor-pointer transition-colors ${
                      hollowText
                        ? 'border-[#2563EB] bg-[#2563EB]/12 text-[#2563EB] dark:text-[#60A5FA]'
                        : 'border-black/[0.08] dark:border-white/[0.1] text-[#64748B]'
                    }`}
                  >
                    Neon Outline
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-4 gap-1">
                {STUDIO3D_FONTS.slice(0, 8).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFontId(f.id)}
                    className={`h-7 px-2 rounded-[7px] border text-[11px] font-medium cursor-pointer transition-colors truncate ${
                      fontId === f.id
                        ? 'border-[#2563EB] bg-[#2563EB]/12 text-[#2563EB] dark:text-[#60A5FA]'
                        : 'border-black/[0.08] dark:border-white/[0.1] text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.04] dark:hover:bg-white/[0.05]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Icon picker (for Logo, Glow Icon, Blob Badge) */}
          {(mode === 'logo' || mode === 'icon' || mode === 'blob') && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8]">
                3D Icon
              </div>
              <div className="grid grid-cols-8 gap-1">
                {featuredEmblems.map((em) => (
                  <button
                    key={em.id}
                    type="button"
                    title={em.label}
                    onClick={() => setEmblemId(em.id)}
                    className={`h-9 rounded-[8px] border flex items-center justify-center cursor-pointer transition-colors ${
                      emblemId === em.id
                        ? 'border-[#2563EB] bg-[#2563EB]/12 text-[#2563EB] dark:text-[#60A5FA]'
                        : 'border-black/[0.08] dark:border-white/[0.09] text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                    }`}
                  >
                    <span
                      className="w-4 h-4 block [&>svg]:w-full [&>svg]:h-full [&>svg]:fill-current"
                      dangerouslySetInnerHTML={{ __html: em.svg }}
                    />
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Color / 2-Color Gradient Swatches */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8]">
                Color &amp; Gradient
              </span>
              <button
                type="button"
                onClick={() => setUseGradient((v) => !v)}
                className="text-[10.5px] font-medium text-[#2563EB] dark:text-[#60A5FA] hover:underline cursor-pointer"
              >
                {useGradient ? '2-Color Gradient ON' : 'Solid Color'}
              </button>
            </div>
            <div className="grid grid-cols-8 gap-1.5">
              {GRADIENT_PAIR_PRESETS.map((gp, idx) => (
                <button
                  key={gp.label}
                  type="button"
                  title={gp.label}
                  onClick={() => setGradientIdx(idx)}
                  className={`h-7 rounded-[7px] border-2 cursor-pointer transition-transform ${
                    gradientIdx === idx
                      ? 'border-[#181B20] dark:border-white scale-105'
                      : 'border-transparent hover:scale-105'
                  }`}
                  style={{
                    background: useGradient
                      ? `linear-gradient(135deg, ${gp.from}, ${gp.to})`
                      : gp.from,
                  }}
                />
              ))}
            </div>
          </div>

          {/* Material Finish + 3D Motion */}
          <div className="grid grid-cols-1 gap-2.5">
            {mode !== 'mockup' && (
              <div className="space-y-1">
                <div className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8]">
                  Material Finish
                </div>
                <div className="grid grid-cols-4 gap-1 p-1 rounded-[9px] bg-black/[0.045] dark:bg-white/[0.06]">
                  {QUICK_FINISHES.map((fid) => (
                    <button
                      key={fid}
                      type="button"
                      onClick={() => setFinish(fid)}
                      className={pillCls(finish === fid)}
                    >
                      {FINISH_PRESETS[fid].label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-1">
              <div className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8]">
                3D Motion (Loops cleanly in Video &amp; GIF)
              </div>
              <div className="grid grid-cols-5 gap-1 p-1 rounded-[9px] bg-black/[0.045] dark:bg-white/[0.06]">
                {QUICK_MOTIONS.map((mt) => (
                  <button
                    key={mt.id}
                    type="button"
                    onClick={() => setMotion(mt.id)}
                    className={pillCls(motion === mt.id)}
                  >
                    {mt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Footer Actions: Add to Scene or Replace Scene */}
        <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-black/[0.06] dark:border-white/[0.08] bg-black/[0.015] dark:bg-white/[0.02]">
          <button
            type="button"
            onClick={() => {
              onApply(buildScene(), 'replace');
              onClose();
            }}
            className="h-8 px-3 rounded-[9px] border border-black/[0.1] dark:border-white/[0.12] hover:bg-black/[0.05] dark:hover:bg-white/[0.06] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Replace className="w-3.5 h-3.5" />
            <span>Start Fresh</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onApply(buildScene(), 'insert');
              onClose();
            }}
            className="h-8 px-3.5 rounded-[9px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add to Stage</span>
          </button>
        </div>
      </div>
    </div>
  );
};
