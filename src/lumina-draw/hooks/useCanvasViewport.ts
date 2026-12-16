import { useCallback, useEffect, useRef, useState } from 'react';
import { MAX_ZOOM, MIN_ZOOM } from '../constants/defaults';
import { clamp, getSelectionBounds } from '../geometry/math';
import type { Bounds, Camera, DrawElement, Point } from '../types/draw';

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

  const panBy = useCallback((dx: number, dy: number) => {
    cancelAnimation();
    setCamera((prev) => ({
      ...prev,
      x: prev.x + dx,
      y: prev.y + dy,
    }));
  }, [cancelAnimation]);

  const zoomAtPoint = useCallback((screenX: number, screenY: number, nextZoomRaw: number) => {
    cancelAnimation();
    setCamera((prev) => {
      const nextZoom = clamp(nextZoomRaw, MIN_ZOOM, MAX_ZOOM);
      if (Math.abs(nextZoom - prev.zoom) < 1e-4) return prev;
      const sceneX = (screenX - prev.x) / prev.zoom;
      const sceneY = (screenY - prev.y) / prev.zoom;
      return {
        x: screenX - sceneX * nextZoom,
        y: screenY - sceneY * nextZoom,
        zoom: nextZoom,
      };
    });
  }, [cancelAnimation]);

  const zoomByFactor = useCallback(
    (factor: number, viewW: number, viewH: number) => {
      const curr = cameraRef.current;
      zoomAtPoint(viewW / 2, viewH / 2, curr.zoom * factor);
    },
    [zoomAtPoint]
  );

  const resetZoom = useCallback((viewW: number, viewH: number) => {
    cancelAnimation();
    setCamera((prev) => {
      const cx = (viewW / 2 - prev.x) / prev.zoom;
      const cy = (viewH / 2 - prev.y) / prev.zoom;
      return {
        x: viewW / 2 - cx,
        y: viewH / 2 - cy,
        zoom: 1,
      };
    });
  }, [cancelAnimation]);

  const zoomToFit = useCallback((elements: DrawElement[], viewW: number, viewH: number) => {
    cancelAnimation();
    if (viewW <= 0 || viewH <= 0) return;
    const bounds = getSelectionBounds(elements);
    if (!bounds) {
      setCamera({ x: 0, y: 0, zoom: 1 });
      return;
    }
    const pad = 72;
    const availW = Math.max(80, viewW - pad * 2);
    const availH = Math.max(80, viewH - pad * 2);
    const fitZoom = clamp(Math.min(availW / bounds.width, availH / bounds.height), MIN_ZOOM, 1.8);
    const centerX = bounds.x + bounds.width / 2;
    const centerY = bounds.y + bounds.height / 2;
    setCamera({
      x: viewW / 2 - centerX * fitZoom,
      y: viewH / 2 - centerY * fitZoom,
      zoom: fitZoom,
    });
  }, [cancelAnimation]);

  /** Smoothly animate camera to frame a target scene bounds (used by Interactive Presentation Mode). */
  const animateToBounds = useCallback(
    (bounds: Bounds, viewW: number, viewH: number, pad = 56, durationMs = 400) => {
      cancelAnimation();
      if (viewW <= 0 || viewH <= 0) return;
      const availW = Math.max(80, viewW - pad * 2);
      const availH = Math.max(80, viewH - pad * 2);
      const targetZoom = clamp(Math.min(availW / Math.max(1, bounds.width), availH / Math.max(1, bounds.height)), MIN_ZOOM, 2.2);
      const centerX = bounds.x + bounds.width / 2;
      const centerY = bounds.y + bounds.height / 2;
      const targetCam: Camera = {
        x: viewW / 2 - centerX * targetZoom,
        y: viewH / 2 - centerY * targetZoom,
        zoom: targetZoom,
      };

      const startCam = { ...cameraRef.current };
      if (durationMs <= 16) {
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

  const centerOnPoint = useCallback((sceneX: number, sceneY: number, viewW: number, viewH: number) => {
    cancelAnimation();
    setCamera((prev) => ({
      ...prev,
      x: viewW / 2 - sceneX * prev.zoom,
      y: viewH / 2 - sceneY * prev.zoom,
    }));
  }, [cancelAnimation]);

  return {
    camera,
    cameraRef,
    setCamera,
    screenToScene,
    sceneToScreen,
    panBy,
    centerOnPoint,
    zoomAtPoint,
    zoomByFactor,
    resetZoom,
    zoomToFit,
    animateToBounds,
  };
}
