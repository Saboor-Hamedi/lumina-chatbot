import { LocalModelsDashboard } from '../LocalModelsDashboard';
import type {
  LocalDownloadJob,
  LocalEngineConfig,
  LocalModelSpec,
} from '../../types/lumina';

export interface SettingLocalModelsProps {
  localModels: LocalModelSpec[];
  localConfig: LocalEngineConfig;
  downloads: LocalDownloadJob[];
  onRefreshProviders: () => Promise<unknown>;
  onSelectLocalModelForChat: (modelId: string) => void;
  onNotify: (title: string, description: string, variant: 'info' | 'success' | 'warning' | 'error') => void;
}

/** Settings → Local Models: GGUF model management dashboard. */
export function SettingLocalModels({
  localModels,
  localConfig,
  downloads,
  onRefreshProviders,
  onSelectLocalModelForChat,
  onNotify,
}: SettingLocalModelsProps) {
  return (
    <LocalModelsDashboard
      localModels={localModels}
      localConfig={localConfig}
      downloads={downloads}
      onUpdated={onRefreshProviders}
      onSelectLocalModelForChat={onSelectLocalModelForChat}
      onNotify={onNotify}
    />
  );
}
