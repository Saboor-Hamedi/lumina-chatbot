import { useCallback, useEffect, useRef, useState } from 'react';
import { apiJson } from '../../lib/apiClient';
import type {
  ExportFormatId,
  ExportResolutionId,
  Scene3DDocument,
  SceneObject3D,
  Studio3DMaterialPreset,
} from '../sceneTypes';

export interface Studio3DPrefsState {
  inspectorOpen: boolean;
  viewCubeOpen: boolean;
  gizmoSpace: 'world' | 'local';
  showBeginnerTip: boolean;
  snapToGrid: boolean;
  exportResolution: ExportResolutionId;
  exportFormat: ExportFormatId;
  exportTransparent: boolean;
  exportTrimAlpha: boolean;
  showFrameGuide: boolean;
  templateInsertMode: 'add' | 'replace';
}

interface UseStudio3DSettingsArgs {
  prefs: Studio3DPrefsState;
  onHydratePrefs: (partial: Partial<Studio3DPrefsState>) => void;
  docRef: React.MutableRefObject<Scene3DDocument>;
  setDoc: React.Dispatch<React.SetStateAction<Scene3DDocument>>;
  onNotify?: (title: string, description: string, variant?: 'info' | 'warning' | 'error') => void;
}

/**
 * Hydrates and persists 3D Studio workspace preferences and reusable Brand Material Presets
 * in local OS app-data via `/api/settings` (never localStorage).
 */
export function useStudio3DSettings({
  prefs,
  onHydratePrefs,
  docRef,
  setDoc,
  onNotify,
}: UseStudio3DSettingsArgs) {
  const [materialPresets, setMaterialPresets] = useState<Studio3DMaterialPreset[]>([]);
  const materialPresetsRef = useRef<Studio3DMaterialPreset[]>(materialPresets);
  materialPresetsRef.current = materialPresets;
  const hydratedRef = useRef(false);
  const saveTimerRef = useRef<number | null>(null);
  const onHydrateRef = useRef(onHydratePrefs);
  onHydrateRef.current = onHydratePrefs;

  // Hydrate persistent preferences + saved Brand Material Presets on mount
  useEffect(() => {
    let cancelled = false;
    void apiJson<{
      settings?: {
        studio3dPrefs?: Partial<Studio3DPrefsState>;
        studio3dMaterialPresets?: Studio3DMaterialPreset[];
      };
    }>('/api/settings')
      .then((res) => {
        if (cancelled) return;
        const p = res.settings?.studio3dPrefs;
        if (p) {
          onHydrateRef.current(p);
          if (typeof p.snapToGrid === 'boolean' && docRef.current.env.snapToGrid !== p.snapToGrid) {
            const nextDoc = {
              ...docRef.current,
              env: { ...docRef.current.env, snapToGrid: p.snapToGrid },
            };
            docRef.current = nextDoc;
            setDoc(nextDoc);
          }
        }
        const savedPresets = res.settings?.studio3dMaterialPresets;
        if (Array.isArray(savedPresets)) {
          setMaterialPresets(savedPresets.slice(0, 24));
        }
        hydratedRef.current = true;
      })
      .catch(() => {
        hydratedRef.current = true;
      });
    return () => {
      cancelled = true;
    };
  }, [docRef, setDoc]);

  // Debounced persist of workspace preferences
  useEffect(() => {
    if (!hydratedRef.current) return;
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      void apiJson('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify({ studio3dPrefs: prefs }),
      }).catch(() => {
        // Non-fatal if local API is momentarily busy
      });
    }, 350);
    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, [
    prefs.inspectorOpen,
    prefs.viewCubeOpen,
    prefs.gizmoSpace,
    prefs.showBeginnerTip,
    prefs.snapToGrid,
    prefs.exportResolution,
    prefs.exportFormat,
    prefs.exportTransparent,
    prefs.exportTrimAlpha,
    prefs.showFrameGuide,
    prefs.templateInsertMode,
  ]);

  const persistMaterialPresets = useCallback((next: Studio3DMaterialPreset[]) => {
    void apiJson('/api/settings', {
      method: 'PATCH',
      body: JSON.stringify({ studio3dMaterialPresets: next }),
    }).catch(() => {
      // Non-fatal
    });
  }, []);

  const saveMaterialPreset = useCallback(
    (obj: SceneObject3D, customName?: string) => {
      const cleanName =
        customName?.trim().slice(0, 26) ||
        `${obj.finish.charAt(0).toUpperCase() + obj.finish.slice(1)} ${materialPresets.length + 1}`;
      const preset: Studio3DMaterialPreset = {
        id: `mat-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        name: cleanName,
        color: obj.color,
        gradientColor: obj.gradientColor,
        gradientAngle: obj.gradientAngle,
        sideColor: obj.sideColor,
        sideFinish: obj.sideFinish,
        finish: obj.finish,
        metalness: obj.metalness,
        roughness: obj.roughness,
        clearcoat: obj.clearcoat,
        iridescence: obj.iridescence,
        emissiveIntensity: obj.emissiveIntensity,
        brushed: obj.brushed,
      };
      const next = [preset, ...materialPresetsRef.current].slice(0, 24);
      materialPresetsRef.current = next;
      setMaterialPresets(next);
      persistMaterialPresets(next);
      onNotify?.('Material Saved', `"${cleanName}" saved to your Brand Materials.`, 'info');
    },
    [materialPresets.length, onNotify, persistMaterialPresets]
  );

  const deleteMaterialPreset = useCallback(
    (presetId: string) => {
      const next = materialPresetsRef.current.filter((p) => p.id !== presetId);
      materialPresetsRef.current = next;
      setMaterialPresets(next);
      persistMaterialPresets(next);
    },
    [persistMaterialPresets]
  );

  return {
    materialPresets,
    saveMaterialPreset,
    deleteMaterialPreset,
  };
}
