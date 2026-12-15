import { Fragment } from 'react';
import { formatShortcutTokens, isMacPlatform } from '../../shortcuts/shortcutRegistry';

interface ShortcutKeycapsProps {
  binding: string;
  size?: 'sm' | 'md';
  muted?: boolean;
}

/**
 * Renders VS Code-style individual keycap tokens (e.g. [Ctrl] + [,])
 * or an "Unbound" label when a command has no active shortcut.
 */
export function ShortcutKeycaps({ binding, size = 'sm', muted = false }: ShortcutKeycapsProps) {
  const tokens = formatShortcutTokens(binding, isMacPlatform());

  if (tokens.length === 0) {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10.5px] font-mono italic text-[#8E95A5] dark:text-[#6B7280] border border-dashed border-black/[0.1] dark:border-white/[0.1]">
        Unbound
      </span>
    );
  }

  const kbdClass =
    size === 'md'
      ? 'inline-flex items-center justify-center min-w-[26px] h-7 px-2 rounded-md text-xs font-mono font-medium bg-[#F4F6FA] dark:bg-[#1E222D] text-[#181B20] dark:text-[#ECEFF4] border border-black/[0.12] dark:border-white/[0.14] shadow-[0_1px_0_rgba(15,23,42,0.08)] dark:shadow-[0_1px_0_rgba(0,0,0,0.45)]'
      : 'inline-flex items-center justify-center min-w-[22px] h-[22px] px-1.5 rounded-[5px] text-[11px] font-mono font-medium bg-[#F4F6FA] dark:bg-[#1E222D] text-[#181B20] dark:text-[#ECEFF4] border border-black/[0.11] dark:border-white/[0.13] shadow-[0_1px_0_rgba(15,23,42,0.06)] dark:shadow-[0_1px_0_rgba(0,0,0,0.4)]';

  return (
    <span
      className={`inline-flex items-center gap-1 select-none ${muted ? 'opacity-60' : ''}`}
    >
      {tokens.map((tok, idx) => (
        <Fragment key={`${tok}-${idx}`}>
          {idx > 0 && (
            <span className="text-[10px] font-mono text-[#94A3B8] dark:text-[#64748B]">+</span>
          )}
          <kbd className={kbdClass}>{tok}</kbd>
        </Fragment>
      ))}
    </span>
  );
}
