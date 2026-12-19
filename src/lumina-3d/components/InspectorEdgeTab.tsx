import React from 'react';
import { Shuffle } from 'lucide-react';
import type { SceneObject3D } from '../sceneTypes';
import {
  BEVEL_PROFILE_OPTIONS,
  miniSegCls,
  SIDE_FINISH_OPTIONS,
  supportsExtrudeBevel,
} from '../utils/workspaceHelpers';

export interface InspectorEdgeTabProps {
  selectedObj: SceneObject3D;
  onUpdateSelected: (patch: Partial<SceneObject3D>, coalesce?: boolean) => void;
}

export const InspectorEdgeTab: React.FC<InspectorEdgeTabProps> = ({
  selectedObj,
  onUpdateSelected,
}) => (
  <div className="space-y-2.5">
    {supportsExtrudeBevel(selectedObj) && (
      <>
        <div className="space-y-1">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
            Edge Profile
          </div>
          <div className="grid grid-cols-4 gap-0.5 p-0.5 rounded-[7px] bg-black/[0.04] dark:bg-white/[0.05]">
            {BEVEL_PROFILE_OPTIONS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => onUpdateSelected({ bevelProfile: p.id }, false)}
                className={miniSegCls((selectedObj.bevelProfile ?? 'round') === p.id)}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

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
                  onUpdateSelected({ sideFinish: sf.id ? sf.id : undefined }, false)
                }
                className={miniSegCls((selectedObj.sideFinish ?? '') === sf.id)}
              >
                {sf.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 pt-1 border-t border-black/[0.06] dark:border-white/[0.07]">
          <label className="block space-y-0.5">
            <div className="flex justify-between text-[10px] text-[#64748B]">
              <span>Depth</span>
              <span className="font-mono tabular-nums">{(selectedObj.depth ?? 0.34).toFixed(2)}</span>
            </div>
            <input
              type="range"
              min={0.08}
              max={1.1}
              step={0.02}
              value={selectedObj.depth ?? 0.34}
              onChange={(e) => onUpdateSelected({ depth: parseFloat(e.target.value) })}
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
              onChange={(e) => onUpdateSelected({ bevelThickness: parseFloat(e.target.value) })}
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
              onChange={(e) => onUpdateSelected({ bevelSize: parseFloat(e.target.value) })}
              className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
            />
          </label>
          <label className="block space-y-0.5">
            <div className="flex justify-between text-[10px] text-[#64748B]">
              <span>Smooth</span>
              <span className="font-mono tabular-nums">{selectedObj.bevelSegments ?? 4}</span>
            </div>
            <input
              type="range"
              min={1}
              max={6}
              step={1}
              value={selectedObj.bevelSegments ?? 4}
              onChange={(e) =>
                onUpdateSelected({ bevelSegments: Math.round(parseFloat(e.target.value)) })
              }
              className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
            />
          </label>
        </div>
      </>
    )}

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
              onChange={(e) => onUpdateSelected({ letterSpacing: parseFloat(e.target.value) })}
              className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
            />
          </label>
        )}
        <label className="block space-y-0.5">
          <div className="flex justify-between text-[10px] text-[#64748B]">
            <span>Curve</span>
            <span className="font-mono tabular-nums">{(selectedObj.curveArc ?? 0).toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={-0.55}
            max={0.55}
            step={0.02}
            value={selectedObj.curveArc ?? 0}
            onChange={(e) => onUpdateSelected({ curveArc: parseFloat(e.target.value) })}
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
            onChange={(e) => onUpdateSelected({ verticalArch: parseFloat(e.target.value) })}
            onDoubleClick={() => onUpdateSelected({ verticalArch: 0 }, false)}
            className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
          />
        </label>
        <label className="block space-y-0.5 col-span-2">
          <div className="flex justify-between text-[10px] text-[#64748B]">
            <span>Wave Bend</span>
            <span className="font-mono tabular-nums">{(selectedObj.textWave ?? 0).toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={-1}
            max={1}
            step={0.05}
            value={selectedObj.textWave ?? 0}
            onChange={(e) => onUpdateSelected({ textWave: parseFloat(e.target.value) })}
            onDoubleClick={() => onUpdateSelected({ textWave: 0 }, false)}
            className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
          />
        </label>
      </div>
    )}

    {selectedObj.kind === 'shape' && selectedObj.shape?.startsWith('plate-') && (
      <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-black/[0.06] dark:border-white/[0.07]">
        <label className="block space-y-0.5">
          <div className="flex justify-between text-[10px] text-[#64748B]">
            <span>Rim W</span>
            <span className="font-mono tabular-nums">{(selectedObj.rimWidth ?? 0.14).toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={0}
            max={0.34}
            step={0.01}
            value={selectedObj.rimWidth ?? 0.14}
            onChange={(e) => onUpdateSelected({ rimWidth: parseFloat(e.target.value) })}
            className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
          />
        </label>
        <label className="block space-y-0.5">
          <div className="flex justify-between text-[10px] text-[#64748B]">
            <span>Rim Lift</span>
            <span className="font-mono tabular-nums">{(selectedObj.rimRaise ?? 0.08).toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={0}
            max={0.28}
            step={0.01}
            value={selectedObj.rimRaise ?? 0.08}
            onChange={(e) => onUpdateSelected({ rimRaise: parseFloat(e.target.value) })}
            className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
          />
        </label>
        {(selectedObj.shape === 'plate-square' || selectedObj.shape === 'plate-pill') && (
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
              onChange={(e) => onUpdateSelected({ cornerRadius: parseFloat(e.target.value) })}
              className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
            />
          </label>
        )}
      </div>
    )}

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
                onChange={(e) => onUpdateSelected({ cornerRadius: parseFloat(e.target.value) })}
                className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
              />
            </label>
            <label className="block space-y-0.5">
              <div className="flex justify-between text-[10px] text-[#64748B]">
                <span>Smooth</span>
                <span className="font-mono tabular-nums">{selectedObj.bevelSegments ?? 4}</span>
              </div>
              <input
                type="range"
                min={1}
                max={6}
                step={1}
                value={selectedObj.bevelSegments ?? 4}
                onChange={(e) =>
                  onUpdateSelected({ bevelSegments: Math.round(parseFloat(e.target.value)) })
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
                onChange={(e) => onUpdateSelected({ tubeThickness: parseFloat(e.target.value) })}
                className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
              />
            </label>
            <label className="block space-y-0.5">
              <div className="flex justify-between text-[10px] text-[#64748B]">
                <span>Sides</span>
                <span className="font-mono tabular-nums">{selectedObj.radialSegments ?? 36}</span>
              </div>
              <input
                type="range"
                min={8}
                max={64}
                step={4}
                value={selectedObj.radialSegments ?? 36}
                onChange={(e) =>
                  onUpdateSelected({ radialSegments: Math.round(parseFloat(e.target.value)) })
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
                  onChange={(e) => onUpdateSelected({ depth: parseFloat(e.target.value) })}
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
                <span className="font-mono tabular-nums">{selectedObj.starPoints ?? 5}</span>
              </div>
              <input
                type="range"
                min={4}
                max={12}
                step={1}
                value={selectedObj.starPoints ?? 5}
                onChange={(e) =>
                  onUpdateSelected({ starPoints: Math.round(parseFloat(e.target.value)) })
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
                onChange={(e) => onUpdateSelected({ innerRadius: parseFloat(e.target.value) })}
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
              onChange={(e) => onUpdateSelected({ innerRadius: parseFloat(e.target.value) })}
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
                  {selectedObj.radialSegments ?? (selectedObj.shape === 'prism' ? 6 : 32)}
                </span>
              </div>
              <input
                type="range"
                min={3}
                max={48}
                step={1}
                value={selectedObj.radialSegments ?? (selectedObj.shape === 'prism' ? 6 : 32)}
                onChange={(e) =>
                  onUpdateSelected({ radialSegments: Math.round(parseFloat(e.target.value)) })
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
                onChange={(e) => onUpdateSelected({ depth: parseFloat(e.target.value) })}
                className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
              />
            </label>
          </>
        )}

        {selectedObj.shape === 'sphere' && (
          <label className="block space-y-0.5 col-span-2">
            <div className="flex justify-between text-[10px] text-[#64748B]">
              <span>Facets</span>
              <span className="font-mono tabular-nums">{selectedObj.radialSegments ?? 36}</span>
            </div>
            <input
              type="range"
              min={6}
              max={48}
              step={2}
              value={selectedObj.radialSegments ?? 36}
              onChange={(e) =>
                onUpdateSelected({ radialSegments: Math.round(parseFloat(e.target.value)) })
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
                onChange={(e) => onUpdateSelected({ blobMorph: parseFloat(e.target.value) })}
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
                  onUpdateSelected({ blobSeed: Math.round(parseFloat(e.target.value)) })
                }
                className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
              />
            </label>
            <button
              type="button"
              onClick={() =>
                onUpdateSelected({ blobSeed: Math.floor(Math.random() * 99) }, false)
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
              <span className="font-mono tabular-nums">{selectedObj.radialSegments ?? 0}</span>
            </div>
            <input
              type="range"
              min={0}
              max={2}
              step={1}
              value={selectedObj.radialSegments ?? 0}
              onChange={(e) =>
                onUpdateSelected({ radialSegments: Math.round(parseFloat(e.target.value)) })
              }
              className="w-full h-1.5 accent-[#2563EB] cursor-pointer"
            />
          </label>
        )}
      </div>
    )}
  </div>
);
