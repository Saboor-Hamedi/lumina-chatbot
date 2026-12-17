import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

type TooltipSide = 'top' | 'bottom' | 'left' | 'right';

interface ActiveTooltip {
  text: string;
  shortcut?: string;
  x: number;
  y: number;
  side: TooltipSide;
  refined?: boolean;
}

const GAP = 8;
const VIEWPORT_PAD = 10;

function computeTooltipPosition(
  rect: DOMRect,
  preferredSide: TooltipSide,
  tipWidth: number,
  tipHeight: number
): { x: number; y: number; side: TooltipSide } {
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  let side = preferredSide;
  if (side === 'top' && rect.top - tipHeight - GAP < VIEWPORT_PAD) {
    side = 'bottom';
  } else if (side === 'bottom' && rect.bottom + tipHeight + GAP > vh - VIEWPORT_PAD) {
    side = 'top';
  } else if (side === 'left' && rect.left - tipWidth - GAP < VIEWPORT_PAD) {
    side = 'right';
  } else if (side === 'right' && rect.right + tipWidth + GAP > vw - VIEWPORT_PAD) {
    side = 'left';
  }

  let x = 0;
  let y = 0;

  if (side === 'top' || side === 'bottom') {
    x = rect.left + rect.width / 2 - tipWidth / 2;
    y = side === 'top' ? rect.top - tipHeight - GAP : rect.bottom + GAP;
    x = Math.max(VIEWPORT_PAD, Math.min(vw - tipWidth - VIEWPORT_PAD, x));
    y = Math.max(VIEWPORT_PAD, Math.min(vh - tipHeight - VIEWPORT_PAD, y));
  } else {
    x = side === 'left' ? rect.left - tipWidth - GAP : rect.right + GAP;
    y = rect.top + rect.height / 2 - tipHeight / 2;
    x = Math.max(VIEWPORT_PAD, Math.min(vw - tipWidth - VIEWPORT_PAD, x));
    y = Math.max(VIEWPORT_PAD, Math.min(vh - tipHeight - VIEWPORT_PAD, y));
  }

  return { x, y, side };
}

function findTooltipHost(start: EventTarget | null): HTMLElement | null {
  if (!(start instanceof Element)) return null;
  let node: Element | null = start;
  while (node && node !== document.body) {
    if (node instanceof HTMLElement) {
      const nativeTitle = node.getAttribute('title');
      if (nativeTitle && nativeTitle.trim()) {
        // Promote native title to data-lumina-tooltip so ugly OS tooltips never appear
        node.setAttribute('data-lumina-tooltip', nativeTitle.trim());
        node.removeAttribute('title');
        return node;
      }
      if (node.getAttribute('data-lumina-tooltip')) {
        return node;
      }
    }
    node = node.parentElement;
  }
  return null;
}

function getTopmostModal(): HTMLElement | null {
  const modals = document.querySelectorAll<HTMLElement>('[aria-modal="true"]');
  return modals.length > 0 ? modals[modals.length - 1] : null;
}

function isBlockedByModal(host: HTMLElement): boolean {
  const topModal = getTopmostModal();
  if (!topModal) return false;
  return !topModal.contains(host);
}

/**
 * App-wide theme-aware custom tooltip portal (Light, Dark, and System themes).
 * Automatically upgrades any native `title` or `data-lumina-tooltip` element
 * into a crisp, zero-clipping floating tooltip with optional keyboard shortcut keycaps.
 */
export function GlobalTooltipProvider() {
  const [tooltip, setTooltip] = useState<ActiveTooltip | null>(null);
  const hostRef = useRef<HTMLElement | null>(null);
  const showTimerRef = useRef<number | null>(null);
  const tipElRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const clearTimer = () => {
      if (showTimerRef.current !== null) {
        window.clearTimeout(showTimerRef.current);
        showTimerRef.current = null;
      }
    };

    const hide = () => {
      clearTimer();
      hostRef.current = null;
      setTooltip(null);
    };

    const showForHost = (host: HTMLElement, delayMs: number) => {
      if (isBlockedByModal(host)) {
        hide();
        return;
      }
      const text = (host.getAttribute('data-lumina-tooltip') || '').trim();
      if (!text) {
        hide();
        return;
      }
      const shortcut = host.getAttribute('data-tooltip-shortcut') || undefined;
      const sideAttr = (host.getAttribute('data-tooltip-side') as TooltipSide | null) || 'top';

      clearTimer();
      hostRef.current = host;

      const reveal = () => {
        if (hostRef.current !== host || !document.contains(host) || isBlockedByModal(host)) {
          hide();
          return;
        }
        const rect = host.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0) return;

        // Estimate dimensions first, then refine after portal mounts
        const estWidth = Math.min(280, text.length * 6.6 + (shortcut ? shortcut.length * 7 + 26 : 0) + 22);
        const estHeight = 28;
        const pos = computeTooltipPosition(rect, sideAttr, estWidth, estHeight);
        setTooltip({ text, shortcut, ...pos, refined: false });
      };

      if (delayMs <= 0) {
        reveal();
      } else {
        showTimerRef.current = window.setTimeout(reveal, delayMs);
      }
    };

    const onPointerOver = (e: MouseEvent) => {
      const host = findTooltipHost(e.target);
      if (!host || isBlockedByModal(host)) {
        if (hostRef.current) hide();
        return;
      }
      if (host === hostRef.current) return;
      showForHost(host, 240);
    };

    const onPointerOut = (e: MouseEvent) => {
      const related = e.relatedTarget;
      if (hostRef.current && related instanceof Node && hostRef.current.contains(related)) {
        return;
      }
      const nextHost = findTooltipHost(related);
      if (!nextHost || isBlockedByModal(nextHost)) {
        hide();
      }
    };

    const onFocusIn = (e: FocusEvent) => {
      const host = findTooltipHost(e.target);
      if (!host || isBlockedByModal(host)) {
        hide();
        return;
      }
      // Only trigger focus tooltips for keyboard navigation, never pointer clicks
      let keyboardFocus = false;
      try {
        keyboardFocus = host.matches(':focus-visible');
      } catch {
        keyboardFocus = false;
      }
      if (keyboardFocus) showForHost(host, 280);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') hide();
    };

    // Hide any background tooltip the instant a modal mounts into document.body
    const modalObserver =
      typeof MutationObserver !== 'undefined'
        ? new MutationObserver(() => {
            if (hostRef.current && isBlockedByModal(hostRef.current)) {
              hide();
            }
          })
        : null;
    modalObserver?.observe(document.body, { childList: true });

    document.addEventListener('mouseover', onPointerOver, true);
    document.addEventListener('mouseout', onPointerOut, true);
    document.addEventListener('focusin', onFocusIn, true);
    document.addEventListener('focusout', hide, true);
    document.addEventListener('pointerdown', hide, true);
    document.addEventListener('click', hide, true);
    window.addEventListener('scroll', hide, true);
    window.addEventListener('resize', hide);
    window.addEventListener('blur', hide);
    window.addEventListener('keydown', onKeyDown, true);

    return () => {
      clearTimer();
      modalObserver?.disconnect();
      document.removeEventListener('mouseover', onPointerOver, true);
      document.removeEventListener('mouseout', onPointerOut, true);
      document.removeEventListener('focusin', onFocusIn, true);
      document.removeEventListener('focusout', hide, true);
      document.removeEventListener('pointerdown', hide, true);
      document.removeEventListener('click', hide, true);
      window.removeEventListener('scroll', hide, true);
      window.removeEventListener('resize', hide);
      window.removeEventListener('blur', hide);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, []);

  // Watch attribute changes on hovered host so dynamic shortcut tooltips update instantaneously
  const isTooltipVisible = Boolean(tooltip);
  useEffect(() => {
    const host = hostRef.current;
    if (!isTooltipVisible || !host || typeof MutationObserver === 'undefined') return;
    const observer = new MutationObserver(() => {
      if (!document.contains(host)) return;
      const nextText = (host.getAttribute('data-lumina-tooltip') || '').trim();
      if (!nextText) {
        setTooltip(null);
        return;
      }
      const nextShortcut = host.getAttribute('data-tooltip-shortcut') || undefined;
      const rect = host.getBoundingClientRect();
      const sideAttr = (host.getAttribute('data-tooltip-side') as TooltipSide | null) || 'top';
      const tipWidth = tipElRef.current?.getBoundingClientRect().width ?? 180;
      const tipHeight = tipElRef.current?.getBoundingClientRect().height ?? 28;
      const pos = computeTooltipPosition(rect, sideAttr, tipWidth, tipHeight);
      setTooltip((prev) => {
        if (
          prev &&
          prev.text === nextText &&
          prev.shortcut === nextShortcut &&
          prev.side === pos.side &&
          Math.abs(prev.x - pos.x) <= 1 &&
          Math.abs(prev.y - pos.y) <= 1
        ) {
          return prev;
        }
        return { text: nextText, shortcut: nextShortcut, ...pos, refined: false };
      });
    });
    observer.observe(host, {
      attributes: true,
      attributeFilter: ['data-lumina-tooltip', 'data-tooltip-shortcut', 'data-tooltip-side'],
    });
    return () => observer.disconnect();
  }, [isTooltipVisible]);

  // Refine exact pixel position once per tooltip measurement (never loop on re-measures)
  useEffect(() => {
    if (!tooltip || tooltip.refined || !hostRef.current || !tipElRef.current) return;
    const hostRect = hostRef.current.getBoundingClientRect();
    const tipRect = tipElRef.current.getBoundingClientRect();
    const sideAttr =
      (hostRef.current.getAttribute('data-tooltip-side') as TooltipSide | null) || 'top';
    const refined = computeTooltipPosition(hostRect, sideAttr, tipRect.width, tipRect.height);
    setTooltip((prev) => {
      if (!prev || prev.refined) return prev;
      const nextX = Math.abs(refined.x - prev.x) > 1 ? refined.x : prev.x;
      const nextY = Math.abs(refined.y - prev.y) > 1 ? refined.y : prev.y;
      return {
        ...prev,
        x: nextX,
        y: nextY,
        side: refined.side,
        refined: true,
      };
    });
  }, [tooltip]);

  if (!tooltip || typeof document === 'undefined') return null;

  const shortcutTokens = tooltip.shortcut
    ? tooltip.shortcut.split(' + ').filter(Boolean)
    : [];

  return createPortal(
    <div
      ref={tipElRef}
      role="tooltip"
      style={{
        left: `${Math.round(tooltip.x)}px`,
        top: `${Math.round(tooltip.y)}px`,
      }}
      className="fixed z-[9999] pointer-events-none select-none max-w-[300px] px-2.5 py-1.5 rounded-lg text-[11.5px] leading-snug font-medium tracking-[-0.005em] flex items-center gap-2 backdrop-blur-md transition-opacity duration-120 bg-white/[0.96] text-[#181B20] border border-black/[0.09] shadow-[0_8px_24px_-6px_rgba(15,23,42,0.16)] dark:bg-[#1E2330]/[0.96] dark:text-[#F1F5F9] dark:border-white/[0.12] dark:shadow-[0_10px_28px_-6px_rgba(0,0,0,0.62)]"
    >
      <span className="break-words">{tooltip.text}</span>
      {shortcutTokens.length > 0 && (
        <span className="shrink-0 inline-flex items-center gap-0.5">
          {shortcutTokens.map((tok, idx) => (
            <span key={`${tok}-${idx}`} className="inline-flex items-center gap-0.5">
              {idx > 0 && (
                <span className="text-[9px] font-mono text-[#94A3B8] dark:text-[#64748B]">+</span>
              )}
              <kbd className="px-1.5 py-0.5 rounded-[5px] text-[10px] font-mono leading-none bg-black/[0.05] text-[#475569] border border-black/[0.09] dark:bg-white/[0.1] dark:text-[#CBD5E1] dark:border-white/[0.14]">
                {tok}
              </kbd>
            </span>
          ))}
        </span>
      )}
    </div>,
    document.body
  );
}
