import { useCallback, useRef, useState } from 'react';
import type React from 'react';

interface UseIslandResizeOptions {
  storageKey: string;
  defaultWidth: number;
  minWidth: number;
  maxWidth: number;
  /** 'left' grows when dragging right; 'right' grows when dragging left. */
  side: 'left' | 'right';
  /** Optional threshold below which releasing the drag collapses the island. */
  collapseThreshold?: number;
  onCollapse?: () => void;
}

export function useIslandResize({
  storageKey,
  defaultWidth,
  minWidth,
  maxWidth,
  side,
  collapseThreshold,
  onCollapse,
}: UseIslandResizeOptions) {
  const [width, setWidth] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem(storageKey));
      if (Number.isFinite(saved) && saved >= minWidth && saved <= maxWidth) return saved;
    } catch {
      // ignore storage errors
    }
    return defaultWidth;
  });

  const [isDragging, setIsDragging] = useState(false);
  const startXRef = useRef(0);
  const startWidthRef = useRef(width);
  const latestWidthRef = useRef(width);

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      startXRef.current = e.clientX;
      startWidthRef.current = width;
      latestWidthRef.current = width;
      setIsDragging(true);
      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';
    },
    [width]
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!isDragging) return;
      const delta = side === 'left' ? e.clientX - startXRef.current : startXRef.current - e.clientX;
      const raw = startWidthRef.current + delta;
      const floor = collapseThreshold ? Math.min(minWidth, collapseThreshold - 20) : minWidth;
      const next = Math.max(floor, Math.min(maxWidth, Math.round(raw)));
      latestWidthRef.current = next;
      setWidth(next);
    },
    [isDragging, side, minWidth, maxWidth, collapseThreshold]
  );

  const finishDrag = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!isDragging) return;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      setIsDragging(false);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';

      const finalWidth = latestWidthRef.current;
      if (collapseThreshold && onCollapse && finalWidth < collapseThreshold) {
        setWidth(defaultWidth);
        onCollapse();
        return;
      }

      const clamped = Math.max(minWidth, Math.min(maxWidth, finalWidth));
      setWidth(clamped);
      try {
        localStorage.setItem(storageKey, String(clamped));
      } catch {
        // ignore storage errors
      }
    },
    [isDragging, collapseThreshold, onCollapse, defaultWidth, minWidth, maxWidth, storageKey]
  );

  const onDoubleClick = useCallback(() => {
    setWidth(defaultWidth);
    try {
      localStorage.setItem(storageKey, String(defaultWidth));
    } catch {
      // ignore
    }
  }, [defaultWidth, storageKey]);

  return {
    width,
    isDragging,
    handleProps: {
      onPointerDown,
      onPointerMove,
      onPointerUp: finishDrag,
      onPointerCancel: finishDrag,
      onDoubleClick,
      'data-dragging': isDragging ? 'true' : 'false',
    },
  };
}
