import { useCallback, useEffect, useRef, useState } from 'react';
import { MAX_ZOOM, MIN_ZOOM } from '../constants/defaults';
import { clamp, getSelectionBounds } from '../geometry/math';
import type { Bounds, Camera, DrawElement, Point } from '../types/draw';

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function useCanvasViewport() {
  const [camera, setCamera] = useState<Camera>({ x: 0, y: 0, zoom: 1 });
  const cameraRef = useRef<Camera>(camera);
  cameraRef.current = camera;
  const animRafRef = useRef<number | null>(null);

  const cancelAnimation = useCallback(() => {
    if (animRafRef.current !== null) {
      cancelAnimationFrame(animRafRef.current);
      animRafRef.current = null;
    }
  }, []);

  useEffect(() => cancelAnimation, [cancelAnimation]);

  const animateCameraTo = useCallback(
    (targetCam: Camera, durationMs = 190) => {
      cancelAnimation();
      const startCam = { ...cameraRef.current };
      const delta =
        Math.abs(targetCam.x - startCam.x) +
        Math.abs(targetCam.y - startCam.y) +
        Math.abs(targetCam.zoom - startCam.zoom) * 200;

      if (durationMs <= 16 || delta < 0.5 || prefersReducedMotion()) {
        setCamera(targetCam);
        return;
      }

      const startTime = performance.now();
      const tick = (now: number) => {
        const rawT = clamp((now - startTime) / durationMs, 0, 1);
        const eased = 1 - Math.pow(1 - rawT, 3);
        setCamera({
          x: startCam.x + (targetCam.x - startCam.x) * eased,
          y: startCam.y + (targetCam.y - startCam.y) * eased,
          zoom: startCam.zoom + (targetCam.zoom - startCam.zoom) * eased,
        });
        if (rawT < 1) {
          animRafRef.current = requestAnimationFrame(tick);
        } else {
          animRafRef.current = null;
        }
      };
      animRafRef.current = requestAnimationFrame(tick);
    },
    [cancelAnimation]
  );

  const screenToScene = useCallback((sx: number, sy: number, cam = cameraRef.current): Point => {
    return {
      x: (sx - cam.x) / cam.zoom,
      y: (sy - cam.y) / cam.zoom,
    };
  }, []);

  const sceneToScreen = useCallback((px: number, py: number, cam = cameraRef.current): Point => {
    return {
      x: px * cam.zoom + cam.x,
      y: py * cam.zoom + cam.y,
    };
  }, []);

  const panBy = useCallback(
    (dx: number, dy: number) => {
      cancelAnimation();
      setCamera((prev) => {
        const next = {
          ...prev,
          x: prev.x + dx,
          y: prev.y + dy,
        };
        cameraRef.current = next;
        return next;
      });
    },
    [cancelAnimation]
  );

  const zoomAtPoint = useCallback(
    (screenX: number, screenY: number, nextZoomRaw: number) => {
      cancelAnimation();
      setCamera((prev) => {
        const nextZoom = clamp(nextZoomRaw, MIN_ZOOM, MAX_ZOOM);
        if (Math.abs(nextZoom - prev.zoom) < 1e-4) return prev;
        const sceneX = (screenX - prev.x) / prev.zoom;
        const sceneY = (screenY - prev.y) / prev.zoom;
        const next = {
          x: screenX - sceneX * nextZoom,
          y: screenY - sceneY * nextZoom,
          zoom: nextZoom,
        };
        cameraRef.current = next;
        return next;
      });
    },
    [cancelAnimation]
  );

  /**
   * Atomic simultaneous two-finger pan + zoom around the live pinch midpoint.
   * Uses functional previous state so 120Hz dual-touch events never overwrite each other.
   */
  const pinchTransform = useCallback(
    (dx: number, dy: number, screenX: number, screenY: number, scaleFactor: number) => {
      cancelAnimation();
      setCamera((prev) => {
        const pannedX = prev.x + dx;
        const pannedY = prev.y + dy;
        const nextZoom = clamp(prev.zoom * scaleFactor, MIN_ZOOM, MAX_ZOOM);
        if (Math.abs(nextZoom - prev.zoom) < 1e-5) {
          if (dx === 0 && dy === 0) return prev;
          const next = { x: pannedX, y: pannedY, zoom: prev.zoom };
          cameraRef.current = next;
          return next;
        }
        const sceneX = (screenX - pannedX) / prev.zoom;
        const sceneY = (screenY - pannedY) / prev.zoom;
        const next = {
          x: screenX - sceneX * nextZoom,
          y: screenY - sceneY * nextZoom,
          zoom: nextZoom,
        };
        cameraRef.current = next;
        return next;
      });
    },
    [cancelAnimation]
  );

  const computeSteppedZoom = (currentZoom: number, deltaPct: number): number => {
    const minPct = Math.round(MIN_ZOOM * 100);
    const maxPct = Math.round(MAX_ZOOM * 100);
    const step = Math.max(1, Math.abs(Math.round(deltaPct)));
    const currentPct = Math.round(currentZoom * 100);
    const nextPct =
      deltaPct > 0
        ? Math.min(maxPct, Math.floor(currentPct / step) * step + step)
        : Math.max(minPct, Math.ceil(currentPct / step) * step - step);
    return clamp(nextPct / 100, MIN_ZOOM, MAX_ZOOM);
  };

  const stepZoom = useCallback(
    (deltaPct: number, screenX: number, screenY: number) => {
      cancelAnimation();
      setCamera((prev) => {
        const nextZoom = computeSteppedZoom(prev.zoom, deltaPct);
        if (Math.abs(nextZoom - prev.zoom) < 1e-4) return prev;
        const sceneX = (screenX - prev.x) / prev.zoom;
        const sceneY = (screenY - prev.y) / prev.zoom;
        const next = {
          x: screenX - sceneX * nextZoom,
          y: screenY - sceneY * nextZoom,
          zoom: nextZoom,
        };
        cameraRef.current = next;
        return next;
      });
    },
    [cancelAnimation]
  );

  const stepZoomCenter = useCallback(
    (deltaPct: number, viewW: number, viewH: number) => {
      const curr = cameraRef.current;
      const nextZoom = computeSteppedZoom(curr.zoom, deltaPct);
      if (Math.abs(nextZoom - curr.zoom) < 1e-4) return;
      const cx = viewW / 2;
      const cy = viewH / 2;
      const sceneX = (cx - curr.x) / curr.zoom;
      const sceneY = (cy - curr.y) / curr.zoom;
      animateCameraTo(
        {
          x: cx - sceneX * nextZoom,
          y: cy - sceneY * nextZoom,
          zoom: nextZoom,
        },
        130
      );
    },
    [animateCameraTo]
  );

  const zoomByFactor = useCallback(
    (factor: number, viewW: number, viewH: number) => {
      const curr = cameraRef.current;
      const nextZoom = clamp(curr.zoom * factor, MIN_ZOOM, MAX_ZOOM);
      if (Math.abs(nextZoom - curr.zoom) < 1e-4) return;
      const cx = viewW / 2;
      const cy = viewH / 2;
      const sceneX = (cx - curr.x) / curr.zoom;
      const sceneY = (cy - curr.y) / curr.zoom;
      animateCameraTo(
        {
          x: cx - sceneX * nextZoom,
          y: cy - sceneY * nextZoom,
          zoom: nextZoom,
        },
        150
      );
    },
    [animateCameraTo]
  );

  const resetZoom = useCallback(
    (viewW: number, viewH: number) => {
      const curr = cameraRef.current;
      const cx = (viewW / 2 - curr.x) / curr.zoom;
      const cy = (viewH / 2 - curr.y) / curr.zoom;
      animateCameraTo(
        {
          x: viewW / 2 - cx,
          y: viewH / 2 - cy,
          zoom: 1,
        },
        180
      );
    },
    [animateCameraTo]
  );

  const zoomToFit = useCallback(
    (elements: DrawElement[], viewW: number, viewH: number, durationMs = 210) => {
      if (viewW <= 0 || viewH <= 0) return;
      const bounds = getSelectionBounds(elements);
      if (!bounds) {
        animateCameraTo({ x: 0, y: 0, zoom: 1 }, durationMs);
        return;
      }
      const pad = 72;
      const availW = Math.max(80, viewW - pad * 2);
      const availH = Math.max(80, viewH - pad * 2);
      const fitZoom = clamp(Math.min(availW / bounds.width, availH / bounds.height), MIN_ZOOM, 1.8);
      const centerX = bounds.x + bounds.width / 2;
      const centerY = bounds.y + bounds.height / 2;
      animateCameraTo(
        {
          x: viewW / 2 - centerX * fitZoom,
          y: viewH / 2 - centerY * fitZoom,
          zoom: fitZoom,
        },
        durationMs
      );
    },
    [animateCameraTo]
  );

  /** Smoothly animate camera to frame a target scene bounds (used by Interactive Presentation Mode). */
  const animateToBounds = useCallback(
    (bounds: Bounds, viewW: number, viewH: number, pad = 56, durationMs = 400) => {
      if (viewW <= 0 || viewH <= 0) return;
      const availW = Math.max(80, viewW - pad * 2);
      const availH = Math.max(80, viewH - pad * 2);
      const targetZoom = clamp(
        Math.min(availW / Math.max(1, bounds.width), availH / Math.max(1, bounds.height)),
        MIN_ZOOM,
        2.2
      );
      const centerX = bounds.x + bounds.width / 2;
      const centerY = bounds.y + bounds.height / 2;
      animateCameraTo(
        {
          x: viewW / 2 - centerX * targetZoom,
          y: viewH / 2 - centerY * targetZoom,
          zoom: targetZoom,
        },
        durationMs
      );
    },
    [animateCameraTo]
  );

  const centerOnPoint = useCallback(
    (sceneX: number, sceneY: number, viewW: number, viewH: number) => {
      const curr = cameraRef.current;
      animateCameraTo(
        {
          ...curr,
          x: viewW / 2 - sceneX * curr.zoom,
          y: viewH / 2 - sceneY * curr.zoom,
        },
        190
      );
    },
    [animateCameraTo]
  );

  return {
    camera,
    cameraRef,
    setCamera,
    screenToScene,
    sceneToScreen,
    panBy,
    pinchTransform,
    centerOnPoint,
    zoomAtPoint,
    stepZoom,
    stepZoomCenter,
    zoomByFactor,
    resetZoom,
    zoomToFit,
    animateToBounds,
  };
}
