import { memo, useState } from 'react';
import { BookmarkPlus, History, Loader2, RotateCcw, Trash2, X } from 'lucide-react';
import type { VaultScenePreview, VaultSnapshotMeta } from '../../types/vault';

interface DrawHistoryPanelProps {
  open: boolean;
  snapshots: VaultSnapshotMeta[];
  loading: boolean;
  saving: boolean;
  restoringId: string | null;
  elementCount: number;
  onClose: () => void;
  onSaveCheckpoint: (label: string) => void;
  onRestoreSnapshot: (snapshot: VaultSnapshotMeta) => void;
  onDeleteSnapshot: (snapshotId: string) => void;
}

function formatRelativeTime(ts: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 45) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const d = new Date(ts);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function SnapshotMiniPreview({ preview }: { preview?: VaultScenePreview }) {
  if (!preview || preview.items.length === 0) {
    return (
      <div className="h-14 w-full rounded-lg bg-[#F1F5F9] dark:bg-[#10141D] border border-black/[0.05] dark:border-white/[0.06] flex items-center justify-center text-[10px] text-[#94A3B8]">
        Empty canvas
      </div>
    );
  }
  const pad = Math.max(12, Math.round(Math.max(preview.width, preview.height) * 0.08));
  const vx = preview.minX - pad;
  const vy = preview.minY - pad;
  const vw = Math.max(40, preview.width + pad * 2);
  const vh = Math.max(40, preview.height + pad * 2);
  const sw = Math.max(1.5, Math.min(vw, vh) * 0.015);

  return (
    <div className="h-14 w-full rounded-lg bg-[#F8FAFC] dark:bg-[#10141D] border border-black/[0.06] dark:border-white/[0.07] overflow-hidden">
      <svg
        viewBox={`${vx} ${vy} ${vw} ${vh}`}
        preserveAspectRatio="xMidYMid meet"
        className="w-full h-full"
      >
        {preview.items.map((item, idx) => {
          const stroke = item.stroke || '#475569';
          const fill = item.bg && item.bg !== 'transparent' ? item.bg : 'none';
          if (item.type === 'line' && item.pts && item.pts.length >= 2) {
            const d = item.pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x} ${y}`).join(' ');
            return <path key={idx} d={d} fill="none" stroke={stroke} strokeWidth={sw} strokeLinecap="round" />;
          }
          if (item.type === 'ellipse') {
            return (
              <ellipse
                key={idx}
                cx={item.x + item.w / 2}
                cy={item.y + item.h / 2}
                rx={item.w / 2}
                ry={item.h / 2}
                fill={fill}
                stroke={stroke}
                strokeWidth={sw}
              />
            );
          }
          if (item.type === 'diamond') {
            const cx = item.x + item.w / 2;
            const cy = item.y + item.h / 2;
            const pts = `${cx},${item.y} ${item.x + item.w},${cy} ${cx},${item.y + item.h} ${item.x},${cy}`;
            return <polygon key={idx} points={pts} fill={fill} stroke={stroke} strokeWidth={sw} />;
          }
          return (
            <rect
              key={idx}
              x={item.x}
              y={item.y}
              width={item.w}
              height={item.h}
              rx={item.type === 'text' ? 2 : sw * 1.5}
              fill={item.type === 'text' ? stroke : fill}
              fillOpacity={item.type === 'text' ? 0.35 : 0.85}
              stroke={item.type === 'text' ? 'none' : stroke}
              strokeWidth={sw}
            />
          );
        })}
      </svg>
    </div>
  );
}

export const DrawHistoryPanel = memo(function DrawHistoryPanel({
  open,
  snapshots,
  loading,
  saving,
  restoringId,
  elementCount,
  onClose,
  onSaveCheckpoint,
  onRestoreSnapshot,
  onDeleteSnapshot,
}: DrawHistoryPanelProps) {
  const [label, setLabel] = useState('');

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveCheckpoint(label.trim() || `Checkpoint ${snapshots.length + 1}`);
    setLabel('');
  };

  return (
    <aside
      aria-label="Version history"
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      className="pointer-events-auto lumina-popover w-[228px] max-h-full overflow-y-auto island-scroll rounded-[14px] p-2.5 space-y-2.5 select-none"
    >
      <div className="flex items-center justify-between gap-1.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <History className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA] shrink-0" />
          <span className="text-[11.5px] font-semibold text-[#181B20] dark:text-[#ECEFF4] truncate">
            Version History
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          title="Close version history"
          aria-label="Close version history"
          className="h-6 w-6 rounded-md inline-flex items-center justify-center text-[#64748B] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Save new named checkpoint */}
      <form onSubmit={handleSubmit} className="space-y-1.5">
        <input
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder="Checkpoint name…"
          maxLength={64}
          className="w-full h-7 px-2 rounded-lg border border-black/[0.09] dark:border-white/[0.11] bg-white dark:bg-[#11151E] text-[11px] text-[#181B20] dark:text-[#ECEFF4] placeholder-[#8E95A5] outline-none focus:border-[#2563EB]"
        />
        <button
          type="submit"
          disabled={saving || elementCount === 0}
          className="w-full h-7 px-2.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[11px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
        >
          {saving ? <Loader2 className="w-3 h-3 animate-spin" /> : <BookmarkPlus className="w-3 h-3" />}
          <span>Save Checkpoint</span>
        </button>
      </form>

      {/* Snapshots list */}
      <div className="pt-1.5 border-t border-black/[0.07] dark:border-white/[0.08] space-y-2">
        <div className="flex items-center justify-between text-[10px] font-medium text-[#64748B] dark:text-[#94A3B8]">
          <span>Snapshots ({snapshots.length})</span>
          <span className="text-[9.5px] opacity-80">Local vault</span>
        </div>

        {loading ? (
          <div className="py-6 flex items-center justify-center text-[#64748B]">
            <Loader2 className="w-4 h-4 animate-spin" />
          </div>
        ) : snapshots.length === 0 ? (
          <p className="text-[10.5px] text-[#8E95A5] dark:text-[#7E8696] leading-snug py-2">
            No snapshots yet. Save a checkpoint anytime to restore earlier diagram versions with 1 click.
          </p>
        ) : (
          <div className="space-y-2">
            {snapshots.map((snap) => {
              const isRestoring = restoringId === snap.id;
              return (
                <div
                  key={snap.id}
                  className="rounded-xl border border-black/[0.07] dark:border-white/[0.08] bg-[#F8FAFC]/75 dark:bg-[#1E232E]/75 p-2 space-y-1.5"
                >
                  <SnapshotMiniPreview preview={snap.preview} />
                  <div className="flex items-start justify-between gap-1">
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold text-[#181B20] dark:text-[#ECEFF4] truncate">
                        {snap.label}
                      </div>
                      <div className="flex items-center gap-1 text-[9.5px] text-[#64748B] dark:text-[#94A3B8]">
                        <span>{formatRelativeTime(snap.createdAt)}</span>
                        <span>·</span>
                        <span>{snap.elementCount} items</span>
                        {snap.source !== 'manual' && (
                          <span className="px-1 rounded bg-black/[0.06] dark:bg-white/[0.08] text-[9px]">
                            {snap.source === 'auto' ? 'Auto' : 'Backup'}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={Boolean(restoringId)}
                      onClick={() => onRestoreSnapshot(snap)}
                      className="flex-1 h-6 px-2 rounded-md border border-[#2563EB]/35 bg-[#2563EB]/10 hover:bg-[#2563EB]/18 text-[#2563EB] dark:text-[#60A5FA] text-[10.5px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-45"
                    >
                      {isRestoring ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <RotateCcw className="w-3 h-3" />
                      )}
                      <span>Restore</span>
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(restoringId)}
                      onClick={() => onDeleteSnapshot(snap.id)}
                      title="Delete snapshot"
                      aria-label={`Delete snapshot ${snap.label}`}
                      className="h-6 w-6 rounded-md inline-flex items-center justify-center text-[#8E95A5] hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </aside>
  );
});
