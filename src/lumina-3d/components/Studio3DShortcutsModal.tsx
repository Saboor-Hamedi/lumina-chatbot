import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

interface Studio3DShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const TOOL_AND_CREATE_SHORTCUTS: { label: string; keys: string }[] = [
  { label: 'Select / Direct Drag', keys: 'V' },
  { label: 'Orbit Camera Hand', keys: 'H' },
  { label: 'Move Gizmo', keys: 'G' },
  { label: 'Rotate Gizmo', keys: 'R' },
  { label: 'Scale Gizmo', keys: 'S' },
  { label: 'Add 3D Text', keys: 'T' },
  { label: 'Add 3D Photo', keys: 'P' },
  { label: 'Add 3D Cube', keys: 'B' },
  { label: 'Add 3D Sphere', keys: 'O' },
  { label: 'Command Palette', keys: '/  or  Ctrl + K' },
  { label: 'Edit 3D Text inline', keys: 'Double-click / Enter' },
  { label: 'Paste Photo from clipboard', keys: 'Ctrl + V' },
  { label: 'Multi-select parts', keys: 'Shift + Click' },
  { label: 'Box (Marquee) multi-select', keys: 'Shift + Drag' },
  { label: 'Select item inside group', keys: 'Alt + Click' },
  { label: 'Context menu', keys: 'Right-click' },
];

const PRECISION_AND_STUDIO_SHORTCUTS: { label: string; keys: string }[] = [
  { label: 'Turn Left / Right (15°)', keys: 'Q / E' },
  { label: 'Push Back / Forward (Depth)', keys: '[ / ]' },
  { label: 'Send Behind / Bring in Front', keys: 'Shift + [ / ]' },
  { label: 'Push Depth while dragging', keys: 'Alt + Drag / Wheel' },
  { label: 'Slide flat on floor (XZ)', keys: 'Ctrl + Drag' },
  { label: 'Roll while rotating', keys: 'Alt + Drag (Rotate)' },
  { label: 'Nudge X / Z (Y with Shift)', keys: 'Arrow Keys' },
  { label: 'Toggle World / Local axes', keys: 'L' },
  { label: 'Snap to Grid (0.25 / 15°)', keys: 'M' },
  { label: 'Focus camera on selection', keys: 'F' },
  { label: 'Perspective / Orthographic lens', keys: '5' },
  { label: 'Toggle Properties Inspector', keys: 'I' },
  { label: 'Toggle 3D ViewCube', keys: 'Shift + M' },
  { label: 'Clean View (Hide UI)', keys: 'U' },
  { label: 'Cycle Shading (Render / Clay / Wire / Norm)', keys: 'Z' },
  { label: 'Toggle Wireframe overlay', keys: 'W' },
  { label: 'Record Keyframe at current time', keys: 'K' },
  { label: 'Play / Pause Timeline (when open)', keys: 'Space' },
  { label: 'Copy / Paste material style', keys: 'Alt + C / V' },
  { label: 'Group / Ungroup selection', keys: 'Ctrl + G / Ctrl + Shift + G' },
  { label: 'Duplicate / Select All', keys: 'Ctrl + D / Ctrl + A' },
  { label: 'Save 3D Project to Vault', keys: 'Ctrl + S' },
  { label: 'Undo / Redo', keys: 'Ctrl + Z / Ctrl + Y' },
  { label: 'Delete selection', keys: 'Del / Backspace' },
  { label: 'Show 3D Shortcuts', keys: '?' },
];

export function Studio3DShortcutsModal({ open, onClose }: Studio3DShortcutsModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="lumina-backdrop-enter fixed inset-0 z-[75] flex items-center justify-center bg-black/50 p-4"
      onClick={onClose}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="3D Studio shortcuts"
        onClick={(e) => e.stopPropagation()}
        className="lumina-modal-enter w-full max-w-2xl rounded-2xl bg-white dark:bg-[#171A21] border border-black/[0.1] dark:border-white/[0.12] shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-black/[0.07] dark:border-white/[0.08]">
          <h3 className="font-display font-semibold text-sm text-[#181B20] dark:text-[#ECEFF4]">
            3D Studio Shortcuts &amp; Gestures
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close shortcuts dialog"
            className="p-1 rounded-lg text-[#64748B] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-6 max-h-[70vh] overflow-y-auto island-scroll">
          <div className="space-y-2">
            <h4 className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
              Tools &amp; Creation
            </h4>
            <div className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
              {TOOL_AND_CREATE_SHORTCUTS.map((item) => (
                <div key={item.label} className="py-1.5 flex items-center justify-between gap-2 text-xs">
                  <span className="text-[#181B20] dark:text-[#ECEFF4]">{item.label}</span>
                  <kbd className="px-1.5 py-0.5 rounded bg-black/[0.05] dark:bg-white/[0.08] font-mono text-[10.5px] text-[#475569] dark:text-[#CBD5E1] whitespace-nowrap">
                    {item.keys}
                  </kbd>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <h4 className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
              3D Precision, Photo &amp; View
            </h4>
            <div className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
              {PRECISION_AND_STUDIO_SHORTCUTS.map((item) => (
                <div key={item.label} className="py-1.5 flex items-center justify-between gap-2 text-xs">
                  <span className="text-[#181B20] dark:text-[#ECEFF4]">{item.label}</span>
                  <kbd className="px-1.5 py-0.5 rounded bg-black/[0.05] dark:bg-white/[0.08] font-mono text-[10.5px] text-[#475569] dark:text-[#CBD5E1] whitespace-nowrap">
                    {item.keys}
                  </kbd>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
