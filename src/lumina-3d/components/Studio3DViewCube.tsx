import React from 'react';
import type { CameraViewId } from '../sceneTypes';

interface Studio3DViewCubeProps {
  yawDeg: number;
  pitchDeg: number;
  activeView: CameraViewId;
  onSelectView: (view: CameraViewId) => void;
}

const HALF = 24; // 48px cube

export const Studio3DViewCube: React.FC<Studio3DViewCubeProps> = ({
  yawDeg,
  pitchDeg,
  activeView,
  onSelectView,
}) => {
  const faceBase =
    'absolute inset-0 flex items-center justify-center text-[8.5px] font-semibold tracking-tight select-none cursor-pointer border border-black/[0.14] dark:border-white/[0.16] transition-colors bg-white/95 dark:bg-[#1B202C]/95 text-[#334155] dark:text-[#CBD5E1] hover:bg-[#2563EB] hover:text-white dark:hover:bg-[#3B82F6] dark:hover:text-white';

  const activeFaceCls = '!bg-[#2563EB] !text-white dark:!bg-[#3B82F6]';

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      className="pointer-events-auto rounded-[12px] bg-white dark:bg-[#151923] border border-black/[0.09] dark:border-white/[0.11] shadow-[0_12px_32px_-8px_rgba(15,23,42,0.14),0_2px_8px_-2px_rgba(15,23,42,0.06)] dark:shadow-[0_16px_38px_-8px_rgba(0,0,0,0.62)] p-2 flex flex-col items-center gap-1.5 w-[108px]"
    >
      {/* Interactive CSS-3D Orientation Cube (synced live to Three.js camera) */}
      <div
        className="w-[74px] h-[68px] flex items-center justify-center"
        style={{ perspective: '260px' }}
      >
        <div
          className="relative w-12 h-12"
          style={{
            transformStyle: 'preserve-3d',
            transform: `rotateX(${-pitchDeg}deg) rotateY(${-yawDeg}deg)`,
            transition: 'transform 60ms linear',
          }}
        >
          <button
            type="button"
            onClick={() => onSelectView('front')}
            title="Front view"
            className={`${faceBase} ${activeView === 'front' ? activeFaceCls : ''}`}
            style={{ transform: `translateZ(${HALF}px)` }}
          >
            FRONT
          </button>
          <button
            type="button"
            onClick={() => onSelectView('back')}
            title="Back view"
            className={`${faceBase} ${activeView === 'back' ? activeFaceCls : ''}`}
            style={{ transform: `rotateY(180deg) translateZ(${HALF}px)` }}
          >
            BACK
          </button>
          <button
            type="button"
            onClick={() => onSelectView('side')}
            title="Right view"
            className={`${faceBase} ${activeView === 'side' ? activeFaceCls : ''}`}
            style={{ transform: `rotateY(90deg) translateZ(${HALF}px)` }}
          >
            RIGHT
          </button>
          <button
            type="button"
            onClick={() => onSelectView('left')}
            title="Left view"
            className={`${faceBase} ${activeView === 'left' ? activeFaceCls : ''}`}
            style={{ transform: `rotateY(-90deg) translateZ(${HALF}px)` }}
          >
            LEFT
          </button>
          <button
            type="button"
            onClick={() => onSelectView('top')}
            title="Top view"
            className={`${faceBase} ${activeView === 'top' ? activeFaceCls : ''}`}
            style={{ transform: `rotateX(90deg) translateZ(${HALF}px)` }}
          >
            TOP
          </button>
          <div
            className="absolute inset-0 bg-[#E2E8F0] dark:bg-[#0F131C] border border-black/[0.1] dark:border-white/[0.12]"
            style={{ transform: `rotateX(-90deg) translateZ(${HALF}px)` }}
          />
        </div>
      </div>

      {/* Quick Hero / Iso angle snaps */}
      <div className="w-full grid grid-cols-2 gap-1 pt-1 border-t border-black/[0.06] dark:border-white/[0.07]">
        <button
          type="button"
          onClick={() => onSelectView('hero')}
          className={`h-5 rounded-[5px] text-[10px] font-medium cursor-pointer transition-colors ${
            activeView === 'hero'
              ? 'bg-[#2563EB] text-white'
              : 'text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.05] dark:hover:bg-white/[0.07]'
          }`}
        >
          Hero
        </button>
        <button
          type="button"
          onClick={() => onSelectView('iso')}
          className={`h-5 rounded-[5px] text-[10px] font-medium cursor-pointer transition-colors ${
            activeView === 'iso'
              ? 'bg-[#2563EB] text-white'
              : 'text-[#475569] dark:text-[#CBD5E1] hover:bg-black/[0.05] dark:hover:bg-white/[0.07]'
          }`}
        >
          Iso
        </button>
      </div>
    </div>
  );
};
