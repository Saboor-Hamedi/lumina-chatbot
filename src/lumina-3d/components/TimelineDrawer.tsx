import React, { useMemo, useRef } from 'react';
import {
  Diamond,
  Film,
  Pause,
  Play,
  Plus,
  Repeat,
  SkipBack,
  Trash2,
  X,
} from 'lucide-react';
import type { KeyframeEasing, SceneObject3D } from '../sceneTypes';

export interface TimelineDrawerProps {
  open: boolean;
  objects: SceneObject3D[];
  selectedIds: string[];
  currentTime: number;
  duration: number;
  playing: boolean;
  loop: boolean;
  easing: KeyframeEasing;
  onClose: () => void;
  onScrub: (timeSec: number) => void;
  onTogglePlay: () => void;
  onToggleLoop: () => void;
  onChangeDuration: (durationSec: number) => void;
  onChangeEasing: (easing: KeyframeEasing) => void;
  onAddKeyframe: () => void;
  onDeleteKeyframe: (objectId: string, timeSec: number) => void;
  onClearObjectKeyframes: (objectId: string) => void;
  onSelectObject: (objectId: string) => void;
}

const DURATION_PRESETS = [3, 5, 8, 12];

export const TimelineDrawer: React.FC<TimelineDrawerProps> = ({
  open,
  objects,
  selectedIds,
  currentTime,
  duration,
  playing,
  loop,
  easing,
  onClose,
  onScrub,
  onTogglePlay,
  onToggleLoop,
  onChangeDuration,
  onChangeEasing,
  onAddKeyframe,
  onDeleteKeyframe,
  onClearObjectKeyframes,
  onSelectObject,
}) => {
  const trackBarRef = useRef<HTMLDivElement | null>(null);

  const visibleTracks = useMemo(() => {
    const selectedSet = new Set(selectedIds);
    return objects.filter(
      (o) => selectedSet.has(o.id) || (o.keyframes && o.keyframes.length > 0)
    );
  }, [objects, selectedIds]);

  const rulerTicks = useMemo(() => {
    const step = duration <= 5 ? 0.5 : 1;
    const ticks: number[] = [];
    for (let t = 0; t <= duration + 0.001; t += step) {
      ticks.push(Number(t.toFixed(1)));
    }
    return ticks;
  }, [duration]);

  if (!open) return null;

  const pct = Math.max(0, Math.min(100, (currentTime / Math.max(0.1, duration)) * 100));

  const scrubFromPointer = (clientX: number) => {
    const el = trackBarRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const u = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    const snapped = Math.round(u * duration * 20) / 20; // 0.05s snap
    onScrub(snapped);
  };

  const handleRulerPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    scrubFromPointer(e.clientX);
  };

  const handleRulerPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.buttons !== 1) return;
    scrubFromPointer(e.clientX);
  };

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      className="absolute left-3 right-3 bottom-[54px] z-20 rounded-xl bg-white/95 dark:bg-[#171B26]/95 border border-black/[0.08] dark:border-white/[0.1] shadow-xl overflow-hidden flex flex-col"
      style={{ maxHeight: 204 }}
    >
      {/* Top Transport Bar */}
      <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-black/[0.06] dark:border-white/[0.07] shrink-0">
        <div className="flex items-center gap-1.5">
          <Film className="w-3.5 h-3.5 text-blue-500" />
          <span className="text-[11px] font-semibold text-gray-800 dark:text-gray-100">
            Animation Timeline
          </span>
          <span className="text-[10px] font-mono text-gray-500 dark:text-gray-400 tabular-nums px-1.5 py-0.5 rounded bg-black/[0.04] dark:bg-white/[0.06]">
            {currentTime.toFixed(2)}s / {duration.toFixed(1)}s
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onScrub(0)}
            title="Jump to start (0.0s)"
            className="w-6 h-6 rounded-md flex items-center justify-center text-gray-600 dark:text-gray-300 hover:bg-black/[0.06] dark:hover:bg-white/[0.08]"
          >
            <SkipBack className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onTogglePlay}
            title={playing ? 'Pause Timeline (Space)' : 'Play Timeline (Space)'}
            className={`px-2.5 h-6 rounded-md flex items-center gap-1 text-[11px] font-semibold transition-colors ${
              playing
                ? 'bg-amber-500 text-white hover:bg-amber-600'
                : 'bg-blue-600 text-white hover:bg-blue-700'
            }`}
          >
            {playing ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
            <span>{playing ? 'Pause' : 'Play'}</span>
          </button>
          <button
            type="button"
            onClick={onToggleLoop}
            title={loop ? 'Looping ON' : 'Looping OFF'}
            className={`w-6 h-6 rounded-md flex items-center justify-center transition-colors ${
              loop
                ? 'bg-blue-500/15 text-blue-600 dark:text-blue-400'
                : 'text-gray-500 hover:bg-black/[0.06] dark:hover:bg-white/[0.08]'
            }`}
          >
            <Repeat className="w-3.5 h-3.5" />
          </button>

          <div className="h-3.5 w-px bg-black/10 dark:bg-white/10 mx-1" />

          <button
            type="button"
            onClick={onAddKeyframe}
            disabled={selectedIds.length === 0}
            title="Record keyframe for selected object(s) at current time (K)"
            className="px-2 h-6 rounded-md flex items-center gap-1 text-[11px] font-semibold bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            <Plus className="w-3 h-3" />
            <span>Keyframe</span>
          </button>

          <div className="hidden sm:flex items-center gap-0.5 ml-1 p-0.5 rounded-md bg-black/[0.04] dark:bg-white/[0.05]">
            {(['easeInOut', 'linear', 'spring'] as KeyframeEasing[]).map((ez) => (
              <button
                key={ez}
                type="button"
                onClick={() => onChangeEasing(ez)}
                className={`px-1.5 py-0.5 rounded text-[10px] font-medium transition-colors ${
                  easing === ez
                    ? 'bg-white dark:bg-[#2A3142] text-gray-900 dark:text-white shadow-sm'
                    : 'text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200'
                }`}
              >
                {ez === 'easeInOut' ? 'Smooth' : ez === 'spring' ? 'Spring' : 'Linear'}
              </button>
            ))}
          </div>

          <div className="hidden md:flex items-center gap-0.5 ml-1">
            {DURATION_PRESETS.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => onChangeDuration(d)}
                className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${
                  Math.abs(duration - d) < 0.1
                    ? 'bg-blue-500/15 text-blue-600 dark:text-blue-400'
                    : 'text-gray-500 hover:bg-black/[0.05] dark:hover:bg-white/[0.06]'
                }`}
              >
                {d}s
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onClose}
            title="Close Timeline"
            className="w-6 h-6 ml-1 rounded-md flex items-center justify-center text-gray-500 hover:text-gray-800 dark:hover:text-gray-200 hover:bg-black/[0.05] dark:hover:bg-white/[0.06]"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Ruler + Keyframe Track Lanes */}
      <div className="flex-1 min-h-0 overflow-y-auto">
        {/* Scrub Ruler Row */}
        <div className="flex items-center border-b border-black/[0.05] dark:border-white/[0.06] bg-black/[0.02] dark:bg-white/[0.02] sticky top-0 z-10">
          <div className="w-36 shrink-0 px-3 py-1 text-[10px] font-medium text-gray-500 dark:text-gray-400 border-r border-black/[0.06] dark:border-white/[0.07]">
            Tracks ({visibleTracks.length})
          </div>
          <div
            ref={trackBarRef}
            onPointerDown={handleRulerPointerDown}
            onPointerMove={handleRulerPointerMove}
            className="relative flex-1 h-6 cursor-ew-resize select-none"
          >
            {rulerTicks.map((t) => {
              const leftPct = (t / Math.max(0.1, duration)) * 100;
              return (
                <div
                  key={t}
                  className="absolute top-0 bottom-0 flex flex-col justify-between pointer-events-none"
                  style={{ left: `${leftPct}%` }}
                >
                  <span className="text-[9px] font-mono text-gray-400 dark:text-gray-500 -translate-x-1/2 pl-1">
                    {t}s
                  </span>
                  <div className="w-px h-1.5 bg-gray-300 dark:bg-gray-600" />
                </div>
              );
            })}
            {/* Playhead Knob */}
            <div
              className="absolute top-0 bottom-0 w-0.5 bg-blue-500 pointer-events-none"
              style={{ left: `${pct}%` }}
            >
              <div className="w-2.5 h-2.5 -ml-[4px] rounded-sm bg-blue-500 border border-white dark:border-[#171B26] shadow-sm" />
            </div>
          </div>
        </div>

        {/* Object Lanes */}
        {visibleTracks.length === 0 ? (
          <div className="px-4 py-4 text-center text-[11px] text-gray-500 dark:text-gray-400">
            Select any 3D object or light, move it, scrub the timeline, and click{' '}
            <span className="font-semibold text-emerald-600 dark:text-emerald-400">+ Keyframe</span>{' '}
            (or press <kbd className="px-1 py-0.5 rounded bg-black/[0.06] dark:bg-white/[0.1] font-mono text-[10px]">K</kbd>) to animate it.
          </div>
        ) : (
          visibleTracks.map((obj) => {
            const isSel = selectedIds.includes(obj.id);
            const kfs = obj.keyframes ?? [];
            return (
              <div
                key={obj.id}
                className={`flex items-center border-b border-black/[0.04] dark:border-white/[0.04] last:border-b-0 ${
                  isSel ? 'bg-blue-500/[0.06] dark:bg-blue-500/[0.1]' : ''
                }`}
              >
                <div className="w-36 shrink-0 px-2.5 py-1.5 flex items-center justify-between gap-1 border-r border-black/[0.06] dark:border-white/[0.07]">
                  <button
                    type="button"
                    onClick={() => onSelectObject(obj.id)}
                    className="truncate text-left text-[11px] font-medium text-gray-700 dark:text-gray-200 hover:text-blue-600 dark:hover:text-blue-400"
                    title={obj.name}
                  >
                    {obj.name}
                  </button>
                  {kfs.length > 0 && (
                    <button
                      type="button"
                      onClick={() => onClearObjectKeyframes(obj.id)}
                      title="Clear all keyframes on this track"
                      className="p-0.5 rounded text-gray-400 hover:text-red-500 transition-colors shrink-0"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>

                <div
                  className="relative flex-1 h-7 cursor-pointer"
                  onClick={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const u = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
                    onScrub(Math.round(u * duration * 20) / 20);
                  }}
                >
                  {/* Active Playhead Line */}
                  <div
                    className="absolute top-0 bottom-0 w-px bg-blue-500/45 pointer-events-none"
                    style={{ left: `${pct}%` }}
                  />

                  {/* Connecting Bar Between First & Last Keyframe */}
                  {kfs.length >= 2 && (
                    <div
                      className="absolute top-1/2 -translate-y-1/2 h-1 rounded-full bg-emerald-500/30 pointer-events-none"
                      style={{
                        left: `${(kfs[0].time / Math.max(0.1, duration)) * 100}%`,
                        width: `${((kfs[kfs.length - 1].time - kfs[0].time) / Math.max(0.1, duration)) * 100}%`,
                      }}
                    />
                  )}

                  {/* Keyframe Diamond Markers */}
                  {kfs.map((kf) => {
                    const leftPct = Math.max(0, Math.min(100, (kf.time / Math.max(0.1, duration)) * 100));
                    const isAtPlayhead = Math.abs(kf.time - currentTime) < 0.06;
                    return (
                      <button
                        key={kf.time}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectObject(obj.id);
                          onScrub(kf.time);
                        }}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          onDeleteKeyframe(obj.id, kf.time);
                        }}
                        title={`Keyframe @ ${kf.time.toFixed(2)}s (${kf.easing ?? 'easeInOut'}) — Click to jump, Right-click to remove`}
                        className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 p-1 group"
                        style={{ left: `${leftPct}%` }}
                      >
                        <Diamond
                          className={`w-3 h-3 transition-transform group-hover:scale-125 ${
                            isAtPlayhead
                              ? 'text-amber-500 fill-amber-400'
                              : 'text-emerald-600 dark:text-emerald-400 fill-emerald-500/80'
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
