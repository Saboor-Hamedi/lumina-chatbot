import {
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Eraser,
  LayoutGrid,
  Loader2,
  PenLine,
  StickyNote,
  Video,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';

const PEN_COLORS = [
  { hex: '#F43F5E', label: 'Rose' },
  { hex: '#3B82F6', label: 'Blue' },
  { hex: '#F59E0B', label: 'Amber' },
  { hex: '#10B981', label: 'Emerald' },
  { hex: '#FFFFFF', label: 'White' },
];

interface SlidePresentDockProps {
  /** Zero-based index of the currently shown slide. */
  safeIdx: number;
  /** Total number of slides in the presentation. */
  total: number;
  /** Whether the dock is currently awake (non-dimmed). */
  dockAwake: boolean;
  /** Keeps the dock bright while hovering. */
  onMouseEnter: () => void;
  /** Starts the idle auto-dim timer when cursor leaves. */
  onMouseLeave: () => void;
  /** Steps to the previous slide. */
  onPrev: () => void;
  /** Steps to the next slide. */
  onNext: () => void;
  /** Whether narrated auto-play is active. */
  narratedAutoPlay: boolean;
  /** Whether neural narration audio is currently loading. */
  isLoadingAudio: boolean;
  /** Starts or stops neural voice narration. */
  onToggleNarrate: () => void;
  /** Whether the live annotation pen is enabled. */
  drawEnabled: boolean;
  /** Currently selected pen hex color. */
  penColor: string;
  /** Number of ink strokes drawn on the current slide. */
  strokeCount: number;
  /** Toggles the live draw pen on/off. */
  onToggleDraw: () => void;
  /** Changes the active ink color. */
  onSelectPenColor: (hex: string) => void;
  /** Clears ink strokes on the current slide. */
  onClearStrokes: () => void;
  /** Whether the laser pointer overlay is active. */
  laserEnabled: boolean;
  /** Toggles the laser pointer on/off. */
  onToggleLaser: () => void;
  /** Whether the full-screen slide overview grid is open. */
  showOverview: boolean;
  /** Toggles the slide overview grid overlay. */
  onToggleOverview: () => void;
  /** Whether the right-side presenter notes HUD is open. */
  showHud: boolean;
  /** Toggles the presenter notes HUD. */
  onToggleHud: () => void;
  /** Whether HD video export is in progress. */
  isExportingVideo: boolean;
  /** Optional short progress label shown during video export. */
  videoExportStatus: string | null;
  /** Triggers HD narrated video export. */
  onExportVideo: () => void;
  /** Closes Presentation Mode. */
  onExit: () => void;
}

/**
 * Compact glassmorphic presenter dock rendered cleanly UNDER the slide
 * (in normal flex flow so it never covers or overlaps slide content).
 */
export function SlidePresentDock({
  safeIdx,
  total,
  dockAwake,
  onMouseEnter,
  onMouseLeave,
  onPrev,
  onNext,
  narratedAutoPlay,
  isLoadingAudio,
  onToggleNarrate,
  drawEnabled,
  penColor,
  strokeCount,
  onToggleDraw,
  onSelectPenColor,
  onClearStrokes,
  laserEnabled,
  onToggleLaser,
  showOverview,
  onToggleOverview,
  showHud,
  onToggleHud,
  isExportingVideo,
  videoExportStatus,
  onExportVideo,
  onExit,
}: SlidePresentDockProps) {
  return (
    <div
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      className={`relative shrink-0 z-30 px-1.5 py-1 rounded-full bg-[#10141E]/85 backdrop-blur-xl border border-white/10 shadow-[0_8px_28px_rgba(0,0,0,0.45)] flex items-center justify-center gap-0.5 text-white/90 transition-opacity duration-300 ${
        dockAwake || showHud || drawEnabled || laserEnabled || narratedAutoPlay
          ? 'opacity-100'
          : 'opacity-40 hover:opacity-100'
      }`}
    >
      <button
        type="button"
        disabled={safeIdx <= 0}
        onClick={onPrev}
        title="Previous slide (←)"
        aria-label="Previous slide"
        className="h-7 w-7 rounded-full hover:bg-white/12 disabled:opacity-30 inline-flex items-center justify-center transition-colors cursor-pointer"
      >
        <ChevronLeft className="w-3.5 h-3.5" />
      </button>

      <span className="px-1.5 text-[11px] font-mono tabular-nums text-white/70">
        {safeIdx + 1}/{total}
      </span>

      <button
        type="button"
        disabled={safeIdx >= total - 1}
        onClick={onNext}
        title="Next slide (→)"
        aria-label="Next slide"
        className="h-7 w-7 rounded-full hover:bg-white/12 disabled:opacity-30 inline-flex items-center justify-center transition-colors cursor-pointer"
      >
        <ChevronRight className="w-3.5 h-3.5" />
      </button>

      <span aria-hidden="true" className="w-px h-3.5 bg-white/12 mx-1" />

      {/* Neural Voice Narrate pill */}
      <button
        type="button"
        onClick={onToggleNarrate}
        title="Read slides aloud and advance automatically"
        className={`h-7 px-2 rounded-full text-[11px] font-medium inline-flex items-center gap-1 transition-colors cursor-pointer ${
          narratedAutoPlay ? 'bg-emerald-600 text-white' : 'hover:bg-white/12 text-white/85'
        }`}
      >
        {isLoadingAudio ? (
          <Loader2 className="w-3 h-3 animate-spin" />
        ) : narratedAutoPlay ? (
          <VolumeX className="w-3 h-3" />
        ) : (
          <Volume2 className="w-3 h-3" />
        )}
        <span>{isLoadingAudio ? '…' : narratedAutoPlay ? 'Stop' : 'Narrate'}</span>
      </button>

      {/* Live Draw Pen toggle */}
      <button
        type="button"
        onClick={onToggleDraw}
        title="Draw Pen (D)"
        aria-label="Draw Pen"
        className={`h-7 w-7 rounded-full inline-flex items-center justify-center transition-colors cursor-pointer ${
          drawEnabled ? 'bg-[#2563EB] text-white' : 'hover:bg-white/12 text-white/80'
        }`}
      >
        <PenLine className="w-3 h-3" />
      </button>

      {/* Color swatches + Clear (visible only when Draw Pen is active) */}
      {drawEnabled && (
        <div className="inline-flex items-center gap-1 px-1.5 h-7 rounded-full bg-white/10">
          {PEN_COLORS.map((c) => (
            <button
              key={c.hex}
              type="button"
              title={c.label}
              onClick={() => onSelectPenColor(c.hex)}
              className={`w-3 h-3 rounded-full cursor-pointer transition-transform ${
                penColor === c.hex ? 'scale-125 ring-2 ring-white' : 'opacity-75 hover:opacity-100'
              }`}
              style={{ backgroundColor: c.hex }}
            />
          ))}
          {strokeCount > 0 && (
            <button
              type="button"
              title="Clear drawings on this slide"
              onClick={onClearStrokes}
              className="ml-0.5 w-5 h-5 rounded-full hover:bg-white/15 flex items-center justify-center text-white/80 cursor-pointer"
            >
              <Eraser className="w-3 h-3" />
            </button>
          )}
        </div>
      )}

      {/* Laser Pointer toggle */}
      <button
        type="button"
        onClick={onToggleLaser}
        title="Laser Pointer (L)"
        aria-label="Laser Pointer"
        className={`h-7 w-7 rounded-full inline-flex items-center justify-center transition-colors cursor-pointer ${
          laserEnabled ? 'bg-rose-600 text-white' : 'hover:bg-white/12 text-white/80'
        }`}
      >
        <Crosshair className="w-3 h-3" />
      </button>

      {/* Slide Overview Grid toggle */}
      <button
        type="button"
        onClick={onToggleOverview}
        title="Slide Overview (G)"
        aria-label="Slide Overview"
        className={`h-7 w-7 rounded-full inline-flex items-center justify-center transition-colors cursor-pointer ${
          showOverview ? 'bg-[#2563EB] text-white' : 'hover:bg-white/12 text-white/80'
        }`}
      >
        <LayoutGrid className="w-3 h-3" />
      </button>

      {/* Speaker Notes toggle */}
      <button
        type="button"
        onClick={onToggleHud}
        title="Speaker Notes & Timer (P)"
        aria-label="Speaker Notes"
        className={`h-7 w-7 rounded-full inline-flex items-center justify-center transition-colors cursor-pointer ${
          showHud ? 'bg-[#2563EB] text-white' : 'hover:bg-white/12 text-white/80'
        }`}
      >
        <StickyNote className="w-3 h-3" />
      </button>

      {/* Export Narrated Video button */}
      <button
        type="button"
        disabled={isExportingVideo}
        onClick={onExportVideo}
        title="Download narrated video"
        aria-label="Download video"
        className="h-7 px-2 rounded-full hover:bg-white/12 disabled:opacity-60 inline-flex items-center gap-1 text-[11px] font-medium text-white/85 transition-colors cursor-pointer"
      >
        {isExportingVideo ? (
          <Loader2 className="w-3 h-3 animate-spin text-sky-400" />
        ) : (
          <Video className="w-3 h-3 text-sky-400" />
        )}
        {videoExportStatus ? <span>{videoExportStatus}</span> : null}
      </button>

      <span aria-hidden="true" className="w-px h-3.5 bg-white/12 mx-0.5" />

      <button
        type="button"
        onClick={onExit}
        title="Exit (Esc)"
        aria-label="Exit presentation mode"
        className="h-7 w-7 rounded-full hover:bg-white/15 inline-flex items-center justify-center text-white/80 hover:text-white transition-colors cursor-pointer"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}
