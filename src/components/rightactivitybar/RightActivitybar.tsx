import { memo } from 'react';
import { BarChart2 } from 'lucide-react';
import { useShortcuts } from '../../contexts/ShortcutsContext';

interface RightActivitybarProps {
  /** Whether the right sidebar (Retrieval Analytics) is shown. */
  active: boolean;
  onToggle: () => void;
  /** The analytics panel only applies to the chat workspace in Develop Mode. */
  disabled?: boolean;
  developMode?: boolean;
}

/**
 * Right activity bar — 44px transparent icon rail mirroring the left
 * activity bar, Titlebar, and Statusbar over the unified gradient shell.
 */
export const RightActivitybar = memo(function RightActivitybar({
  active,
  disabled = false,
  developMode = false,
  onToggle,
}: RightActivitybarProps) {
  const { getShortcutLabel } = useShortcuts();

  return (
    <div
      className="w-11 shrink-0 h-full flex flex-col items-center py-1 gap-1 select-none bg-transparent"
      role="toolbar"
      aria-label="Right activity bar"
      aria-orientation="vertical"
    >
      {developMode && (
        <button
          type="button"
          onClick={onToggle}
          disabled={disabled}
          data-lumina-tooltip={disabled ? 'Retrieval Analytics is available in Chat' : 'Toggle Retrieval Analytics'}
          data-tooltip-shortcut={disabled ? undefined : getShortcutLabel('toggleRightSidebar')}
          data-tooltip-side="left"
          aria-label="Toggle Retrieval Analytics"
          aria-pressed={active}
          className={`relative w-9 h-9 rounded-lg flex items-center justify-center transition-colors ${
            disabled
              ? 'text-[#B6BCC9] dark:text-[#4B5563] cursor-not-allowed'
              : active
                ? 'text-[#2563EB] dark:text-[#60A5FA] bg-white/80 dark:bg-white/[0.1] shadow-xs cursor-pointer'
                : 'text-[#64748B] dark:text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.04] dark:hover:bg-white/[0.05] cursor-pointer'
          }`}
        >
          <BarChart2 className="w-[18px] h-[18px]" strokeWidth={1.7} />
        </button>
      )}
    </div>
  );
});
