import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useShortcuts } from '../../contexts/ShortcutsContext';
import { TOOL_LIST } from '../constants/defaults';

interface DrawShortcutsPopoverProps {
  open: boolean;
  onClose: () => void;
}

const CANVAS_ACTIONS: { label: string; keys: string }[] = [
  { label: 'Present Frames (Slideshow)', keys: 'Shift + P' },
  { label: 'Icons & Reusable Stamps Library', keys: 'Shift + L' },
  { label: 'Command Palette', keys: '/  or  Ctrl + Shift + K' },
  { label: 'Toggle Style Inspector', keys: 'I' },
  { label: 'Add / remove arrow waypoint', keys: 'Drag + / 2×Click ◇' },
  { label: 'Cycle canvas surface', keys: "'" },
  { label: 'Toggle minimap', keys: 'Shift + M' },
  { label: 'Zoom to fit / selection', keys: 'Shift + 1 / Shift + 2' },
  { label: 'Copy / Paste style', keys: 'Ctrl + Alt + C / V' },
  { label: 'Flip horizontal / vertical', keys: 'Shift + H / Shift + V' },
  { label: 'Touchscreen zoom & pan', keys: '2-Finger Pinch & Drag' },
  { label: 'Pan canvas', keys: 'Space + Drag / Middle Mouse' },
  { label: 'Zoom in / out', keys: 'Ctrl + Wheel' },
  { label: 'Rename element or group', keys: 'F2' },
  { label: 'Group / Ungroup selection', keys: 'Ctrl + G / Ctrl + Shift + G' },
  { label: 'Edit inside group / Exit', keys: 'Double-click / Esc' },
  { label: 'Deep-select inside group', keys: 'Ctrl + Click' },
  { label: 'Layers & groups drawer', keys: 'Ctrl + Shift + O' },
  { label: 'Lock / Unlock selection', keys: 'Ctrl + Shift + L' },
  { label: 'Undo / Redo', keys: 'Ctrl + Z / Ctrl + Y' },
  { label: 'Duplicate while dragging', keys: 'Alt + Drag' },
  { label: 'Axis-lock drag / 15° snap', keys: 'Hold Shift' },
  { label: 'Copy / Paste (incl. Images)', keys: 'Ctrl + C / Ctrl + V' },
  { label: 'Delete selection', keys: 'Del / Backspace' },
  { label: 'Keep tool locked', keys: 'Q' },
  { label: 'Find node, frame, or card', keys: 'Ctrl + F' },
  { label: 'Edit shape / card / frame text', keys: 'Double-click / Enter' },
  { label: 'Layer order (step / front-back)', keys: '] / [ · Ctrl+] / Ctrl+[' },
];

export function DrawShortcutsPopover({ open, onClose }: DrawShortcutsPopoverProps) {
  const { getShortcutLabel } = useShortcuts();
  const zenShortcutLabel = getShortcutLabel('toggleZenMode') ?? 'Unbound';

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

  if (!open) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
      onClick={onClose}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Whiteboard shortcuts"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl rounded-2xl bg-white dark:bg-[#171A21] border border-black/[0.1] dark:border-white/[0.12] shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-black/[0.07] dark:border-white/[0.08]">
          <h3 className="font-display font-semibold text-sm text-[#181B20] dark:text-[#ECEFF4]">
            Whiteboard Shortcuts & Gestures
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

        <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-6 max-h-[70vh] overflow-y-auto">
          <div className="space-y-2">
            <h4 className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
              Tools
            </h4>
            <div className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
              {TOOL_LIST.map((tool) => (
                <div key={tool.id} className="py-1.5 flex items-center justify-between text-xs">
                  <span className="text-[#181B20] dark:text-[#ECEFF4]">{tool.label}</span>
                  <kbd className="px-1.5 py-0.5 rounded bg-black/[0.05] dark:bg-white/[0.08] font-mono text-[10.5px] text-[#475569] dark:text-[#CBD5E1]">
                    {tool.numericKey ? `${tool.numericKey} / ${tool.shortcut}` : tool.shortcut}
                  </kbd>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <h4 className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
              Touch, Stylus & Editing
            </h4>
            <div className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
              <div className="py-1.5 flex items-center justify-between gap-2 text-xs">
                <span className="text-[#181B20] dark:text-[#ECEFF4]">Toggle Zen Mode</span>
                <kbd className="px-1.5 py-0.5 rounded bg-black/[0.05] dark:bg-white/[0.08] font-mono text-[10.5px] text-[#475569] dark:text-[#CBD5E1] whitespace-nowrap">
                  {zenShortcutLabel}
                </kbd>
              </div>
              {CANVAS_ACTIONS.map((item) => (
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
