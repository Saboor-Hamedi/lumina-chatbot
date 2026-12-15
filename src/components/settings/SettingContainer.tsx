import { useEffect, useState, type ReactNode } from 'react';
import { Bot, Cpu, Database, Keyboard, MonitorDown, User } from 'lucide-react';
import { useShortcuts } from '../../contexts/ShortcutsContext';
import { Titlebar } from '../titlebar/Titlebar';
import { useUpdater } from '../../contexts/UpdaterContext';
import { SettingAccount } from './SettingAccount';
import { SettingAi, type SettingAiProps } from './SettingAi';
import { SettingLocalModels, type SettingLocalModelsProps } from './SettingLocalModels';
import { SettingMigration, type SettingMigrationProps } from './SettingMigration';
import { SettingShortcuts } from './SettingShortcuts';
import { SettingUpdates } from './SettingUpdates';

export type SettingsSectionId = 'ai' | 'shortcuts' | 'migration' | 'localModels' | 'account' | 'updates';

export interface SettingContainerProps extends SettingAiProps, SettingMigrationProps, SettingLocalModelsProps {
  open: boolean;
  initialSection?: SettingsSectionId;
  onClose: () => void;
}

const SECTIONS: { id: SettingsSectionId; label: string; icon: ReactNode }[] = [
  { id: 'ai', label: 'AI & Retrieval', icon: <Bot className="w-4 h-4" strokeWidth={1.7} /> },
  { id: 'shortcuts', label: 'Keyboard Shortcuts', icon: <Keyboard className="w-4 h-4" strokeWidth={1.7} /> },
  { id: 'migration', label: 'Migration & Database', icon: <Database className="w-4 h-4" strokeWidth={1.7} /> },
  { id: 'localModels', label: 'Local Models', icon: <Cpu className="w-4 h-4" strokeWidth={1.7} /> },
  { id: 'account', label: 'Appearance', icon: <User className="w-4 h-4" strokeWidth={1.7} /> },
  { id: 'updates', label: 'App Update', icon: <MonitorDown className="w-4 h-4" strokeWidth={1.7} /> },
];

/**
 * Settings modal shell. The modal header is the main app Titlebar
 * (38px, close button the full height of the bar) — the same titlebar
 * as the main window, in `close-only` mode. Each feature lives in its
 * own `Setting*` component in this folder.
 */
export function SettingContainer(props: SettingContainerProps) {
  const { open, initialSection, onClose } = props;
  const [section, setSection] = useState<SettingsSectionId>(initialSection ?? 'ai');
  const updater = useUpdater();
  const { isRecording } = useShortcuts();
  const hasUpdate = updater.status === 'available' || updater.status === 'downloaded';

  useEffect(() => {
    if (open && initialSection) {
      setSection(initialSection);
    }
  }, [open, initialSection]);

  useEffect(() => {
    if (!open || isRecording) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, isRecording, onClose]);

  if (!open) return null;

  const activeLabel = SECTIONS.find((s) => s.id === section)?.label ?? 'Settings';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
      onClick={onClose}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Settings"
        className="lumina-shell w-full max-w-5xl h-[min(760px,92vh)] rounded-2xl flex flex-col border border-black/10 dark:border-white/10 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal titlebar = the main window titlebar (38px, close-only controls) */}
        <Titlebar title={`Settings — ${activeLabel}`} controls="close-only" onClose={onClose} />

        <div className="flex-1 min-h-0 flex gap-2 px-2 pb-2">
          <nav
            className="lumina-island w-52 shrink-0 flex flex-col gap-0.5 p-2.5 select-none"
            aria-label="Settings sections"
          >
            {SECTIONS.map((item) => {
              const isActive = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSection(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium text-left transition-colors whitespace-nowrap cursor-pointer ${
                    isActive
                      ? 'bg-[#2563EB]/[0.09] dark:bg-[#3B82F6]/[0.16] text-[#1D4ED8] dark:text-[#93C5FD]'
                      : 'text-[#525A69] dark:text-[#9CA3B4] hover:bg-black/[0.035] dark:hover:bg-white/[0.04] hover:text-[#181B20] dark:hover:text-[#ECEFF4]'
                  }`}
                >
                  <span className="shrink-0 opacity-85">{item.icon}</span>
                  <span className="truncate flex-1">{item.label}</span>
                  {item.id === 'updates' && hasUpdate && (
                    <span
                      className="w-2 h-2 rounded-full bg-[#2563EB] dark:bg-[#60A5FA] shrink-0"
                      aria-label="Update available"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          <div className="lumina-island flex-1 min-w-0 overflow-y-auto island-scroll p-6">
            {section === 'ai' && <SettingAi {...props} />}
            {section === 'shortcuts' && <SettingShortcuts onNotify={props.onNotify} />}
            {section === 'migration' && <SettingMigration {...props} />}
            {section === 'localModels' && <SettingLocalModels {...props} />}
            {section === 'account' && <SettingAccount />}
            {section === 'updates' && <SettingUpdates />}
          </div>
        </div>
      </div>
    </div>
  );
}
