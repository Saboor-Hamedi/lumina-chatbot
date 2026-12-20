/**
 * useStudio3DBridgeSend
 * Cross-workspace render & handoff actions from 3D Studio to Whiteboard, Lumina Chat, and Slides.
 *
 * Module guideline: Keep this file focused and strictly under 700 lines of code.
 */

import { useCallback } from 'react';
import type { Lumina3DCanvasEngine } from '../engine/canvas3dEngine';
import type { Scene3DDocument } from '../sceneTypes';
import { summarizeScene3DForChat } from '../utils/sceneAIDirector';
import { type SendToChat3DPayload, slugify } from '../utils/workspaceHelpers';

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise<string>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => resolve('');
    reader.readAsDataURL(blob);
  });
}

export interface UseStudio3DBridgeSendArgs {
  docName: string;
  docRef: React.MutableRefObject<Scene3DDocument>;
  engineRef: React.MutableRefObject<Lumina3DCanvasEngine | null>;
  exportBusy: string | null;
  setExportBusy: React.Dispatch<React.SetStateAction<string | null>>;
  setOpenMenu: React.Dispatch<
    React.SetStateAction<null | 'canvas' | 'export' | 'shapes' | 'emblems'>
  >;
  onSendToDraw?: (blob: Blob, label: string) => void;
  onSendToChat?: (payload: SendToChat3DPayload) => void;
  onSendToSlide?: (imageDataUrl: string, label: string) => void;
  onNotify?: (title: string, description: string, variant?: 'info' | 'warning' | 'error') => void;
}

export function useStudio3DBridgeSend({
  docName,
  docRef,
  engineRef,
  exportBusy,
  setExportBusy,
  setOpenMenu,
  onSendToDraw,
  onSendToChat,
  onSendToSlide,
  onNotify,
}: UseStudio3DBridgeSendArgs) {
  const handleSendToWhiteboard = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine || !onSendToDraw || exportBusy) return;
    setExportBusy('draw');
    try {
      const res = await engine.exportStudioImage({
        resolution: '2k',
        format: 'png',
        transparent: true,
      });
      onSendToDraw(res.blob, docName || '3D Scene');
    } catch (err) {
      onNotify?.(
        'Send failed',
        err instanceof Error ? err.message : 'Unable to capture 3D PNG',
        'error'
      );
    } finally {
      setExportBusy(null);
    }
  }, [docName, engineRef, exportBusy, onNotify, onSendToDraw, setExportBusy]);

  const handleSendToChat = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine || !onSendToChat || exportBusy) return;
    setOpenMenu(null);
    setExportBusy('chat');
    try {
      const res = await engine.exportStudioImage({
        resolution: 'hd',
        format: 'png',
        transparent: false,
      });
      const imageDataUrl = await blobToDataUrl(res.blob);
      const currentDoc = docRef.current;
      onSendToChat({
        label: currentDoc.name || '3D Scene',
        content: summarizeScene3DForChat(currentDoc),
        promptHint: 'Review this 3D Studio render and scene setup:',
        imageDataUrl: imageDataUrl || undefined,
        imageName: `${slugify(currentDoc.name || '3d-scene')}.png`,
      });
    } catch (err) {
      onNotify?.(
        'Send to Chat failed',
        err instanceof Error ? err.message : 'Unable to capture 3D render',
        'error'
      );
    } finally {
      setExportBusy(null);
    }
  }, [docRef, engineRef, exportBusy, onNotify, onSendToChat, setExportBusy, setOpenMenu]);

  const handleSendToSlide = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine || !onSendToSlide || exportBusy) return;
    setOpenMenu(null);
    setExportBusy('slide');
    try {
      const res = await engine.exportStudioImage({
        resolution: '2k',
        format: 'png',
        transparent: true,
      });
      const imageDataUrl = await blobToDataUrl(res.blob);
      if (!imageDataUrl) {
        throw new Error('Unable to encode 3D render as PNG.');
      }
      onSendToSlide(imageDataUrl, docRef.current.name || '3D Visual');
    } catch (err) {
      onNotify?.(
        'Send to Slide failed',
        err instanceof Error ? err.message : 'Unable to capture 3D render for slide',
        'error'
      );
    } finally {
      setExportBusy(null);
    }
  }, [docRef, engineRef, exportBusy, onNotify, onSendToSlide, setExportBusy, setOpenMenu]);

  return {
    handleSendToWhiteboard,
    handleSendToChat,
    handleSendToSlide,
  };
}
