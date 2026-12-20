import React from 'react';
import {
  Box,
  Check,
  ChevronDown,
  Download,
  Layers,
  LayoutGrid,
  Loader2,
  Menu,
  MessageSquare,
  PenTool,
  Plus,
  Presentation,
  Save,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import type { VaultFileEntry, VaultSaveStatus } from '../../types/vault';
import { HEADER_BTN_CLS, ICON_ONLY_BTN_CLS } from '../utils/workspaceHelpers';

export interface StudioHeaderProps {
  sceneName: string;
  renamingScene: boolean;
  sceneNameDraft: string;
  onStartRename: () => void;
  onChangeSceneNameDraft: (val: string) => void;
  onCommitRename: () => void;
  activeVaultFile: VaultFileEntry | null;
  vaultSaveStatus: VaultSaveStatus;
  hasVaultSave: boolean;
  onSaveToVaultNow: () => void;
  openMenu: null | 'canvas' | 'export' | 'shapes' | 'emblems';
  leftDrawer: 'none' | 'templates' | 'layers';
  inspectorOpen: boolean;
  aiDirectorOpen?: boolean;
  exportBusy: string | null;
  hasObjects: boolean;
  hasSendToDraw: boolean;
  hasSendToChat?: boolean;
  hasSendToSlide?: boolean;
  menuBtnRef: React.RefObject<HTMLButtonElement | null>;
  exportBtnRef: React.RefObject<HTMLButtonElement | null>;
  onToggleMenu: (menu: 'canvas' | 'export') => void;
  onOpenQuickCreate: () => void;
  onToggleAiDirector?: () => void;
  onToggleLeftDrawer: (tab: 'templates' | 'layers') => void;
  onToggleInspector: () => void;
  onSendToWhiteboard: () => void;
  onSendToChat?: () => void;
  onSendToSlide?: () => void;
}

export const StudioHeader: React.FC<StudioHeaderProps> = ({
  sceneName,
  renamingScene,
  sceneNameDraft,
  onStartRename,
  onChangeSceneNameDraft,
  onCommitRename,
  activeVaultFile,
  vaultSaveStatus,
  hasVaultSave,
  onSaveToVaultNow,
  openMenu,
  leftDrawer,
  inspectorOpen,
  aiDirectorOpen = false,
  exportBusy,
  hasObjects,
  hasSendToDraw,
  hasSendToChat = false,
  hasSendToSlide = false,
  menuBtnRef,
  exportBtnRef,
  onToggleMenu,
  onOpenQuickCreate,
  onToggleAiDirector,
  onToggleLeftDrawer,
  onToggleInspector,
  onSendToWhiteboard,
  onSendToChat,
  onSendToSlide,
}) => (
  <header className="relative z-30 shrink-0 h-11 px-2.5 sm:px-3 flex items-center justify-between gap-2 border-b border-black/[0.06] dark:border-white/[0.07] bg-[#F9FAFC]/88 dark:bg-[#151821]/88 backdrop-blur-md">
    <div className="flex items-center gap-1.5 min-w-0 flex-1">
      <button
        ref={menuBtnRef}
        type="button"
        onClick={() => onToggleMenu('canvas')}
        data-lumina-tooltip="3D Canvas menu (open, save, grid, wireframe, clear)"
        aria-label="3D Canvas menu"
        className={`${ICON_ONLY_BTN_CLS} ${
          openMenu === 'canvas'
            ? 'border-[#2563EB]/60 dark:border-[#60A5FA]/60 text-[#2563EB] dark:text-[#60A5FA]'
            : ''
        }`}
      >
        <Menu className="w-3.5 h-3.5" />
      </button>

      {renamingScene ? (
        <form
          className="flex items-center gap-1 min-w-0 max-w-[220px]"
          onSubmit={(e) => {
            e.preventDefault();
            onCommitRename();
          }}
        >
          <input
            autoFocus
            value={sceneNameDraft}
            onChange={(e) => onChangeSceneNameDraft(e.target.value)}
            onBlur={onCommitRename}
            className="h-[28px] px-2 rounded-[7px] border border-[#2563EB] bg-white dark:bg-[#10131A] text-xs font-medium text-[#181B20] dark:text-[#ECEFF4] outline-none w-full select-text"
          />
          <button type="submit" className="p-1 text-emerald-600 cursor-pointer">
            <Check className="w-3.5 h-3.5" />
          </button>
        </form>
      ) : (
        <button
          type="button"
          onClick={onStartRename}
          data-lumina-tooltip="Click to rename 3D project"
          className="h-[30px] px-2 rounded-[8px] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] flex items-center gap-1.5 min-w-0 max-w-[210px] cursor-pointer transition-colors"
        >
          <Box className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA] shrink-0" />
          <span className="text-xs font-semibold tracking-[-0.01em] text-[#181B20] dark:text-[#ECEFF4] truncate">
            {sceneName}
          </span>
        </button>
      )}

      {hasVaultSave && (
        <button
          type="button"
          onClick={onSaveToVaultNow}
          data-lumina-tooltip={
            activeVaultFile
              ? `Saved in Vault (${activeVaultFile.relativePath}) · Click or press Ctrl+S to save now`
              : 'Save this 3D project into your local Vault (Ctrl+S)'
          }
          className={`h-[26px] px-2 rounded-[7px] text-[11px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${
            !activeVaultFile
              ? 'border border-black/[0.09] dark:border-white/[0.11] bg-white dark:bg-[#1B202C] hover:border-[#2563EB]/45 text-[#334155] dark:text-[#E2E8F0]'
              : vaultSaveStatus === 'saving'
                ? 'text-[#2563EB] dark:text-[#60A5FA] bg-[#2563EB]/10'
                : vaultSaveStatus === 'dirty'
                  ? 'text-amber-700 dark:text-amber-300 bg-amber-500/12 hover:bg-amber-500/20'
                  : 'text-emerald-700 dark:text-emerald-400 hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
          }`}
        >
          {!activeVaultFile ? (
            <>
              <Save className="w-3 h-3" />
              <span className="hidden md:inline">Save to Vault</span>
            </>
          ) : vaultSaveStatus === 'saving' ? (
            <>
              <Loader2 className="w-3 h-3 animate-spin" />
              <span className="hidden md:inline">Saving…</span>
            </>
          ) : vaultSaveStatus === 'dirty' ? (
            <>
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
              <span className="hidden md:inline">Save</span>
            </>
          ) : (
            <>
              <Check className="w-3 h-3" />
              <span className="hidden md:inline">Saved</span>
            </>
          )}
        </button>
      )}
    </div>

    <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
      <button
        type="button"
        onClick={onOpenQuickCreate}
        data-lumina-tooltip="Quick Create 3D Logo, Text, Device Mockup, or Glowing Icon"
        className="h-[30px] px-2 sm:px-2.5 rounded-[8px] border border-[#2563EB]/35 bg-[#2563EB]/10 hover:bg-[#2563EB]/18 text-xs font-semibold text-[#2563EB] dark:text-[#60A5FA] inline-flex items-center gap-1.5 cursor-pointer transition-all duration-150 active:scale-[0.97] whitespace-nowrap shrink-0"
      >
        <Plus className="w-3.5 h-3.5" />
        <span className="hidden xl:inline">Quick Create</span>
      </button>

      {onToggleAiDirector && (
        <button
          type="button"
          onClick={onToggleAiDirector}
          data-lumina-tooltip="AI Scene & Lighting Director (Direct lighting, materials & layout by prompt)"
          className={`${HEADER_BTN_CLS} ${
            aiDirectorOpen
              ? 'border-violet-500/50 bg-violet-500/12 text-violet-600 dark:text-violet-300'
              : ''
          }`}
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span className="hidden lg:inline">AI Direct</span>
        </button>
      )}

      <button
        type="button"
        onClick={() => onToggleLeftDrawer('templates')}
        data-lumina-tooltip="Style Looks (restyle your design) & 3D Scene Templates"
        className={`${HEADER_BTN_CLS} ${
          leftDrawer === 'templates'
            ? 'border-[#2563EB]/50 bg-[#2563EB]/10 text-[#2563EB] dark:text-[#60A5FA]'
            : ''
        }`}
      >
        <LayoutGrid className="w-3.5 h-3.5" />
        <span className="hidden sm:inline">Templates</span>
      </button>

      <button
        type="button"
        onClick={() => onToggleLeftDrawer('layers')}
        data-lumina-tooltip="Scene Objects & Layers"
        className={`${ICON_ONLY_BTN_CLS} ${
          leftDrawer === 'layers'
            ? 'border-[#2563EB]/50 bg-[#2563EB]/10 text-[#2563EB] dark:text-[#60A5FA]'
            : ''
        }`}
      >
        <Layers className="w-3.5 h-3.5" />
      </button>

      <button
        type="button"
        onClick={onToggleInspector}
        data-lumina-tooltip={inspectorOpen ? 'Hide inspector (I)' : 'Show inspector (I)'}
        className={`${ICON_ONLY_BTN_CLS} ${
          inspectorOpen
            ? 'border-[#2563EB]/50 bg-[#2563EB]/10 text-[#2563EB] dark:text-[#60A5FA]'
            : ''
        }`}
      >
        <SlidersHorizontal className="w-3.5 h-3.5" />
      </button>

      <button
        ref={exportBtnRef}
        type="button"
        onClick={() => onToggleMenu('export')}
        disabled={exportBusy !== null}
        data-lumina-tooltip="Save high-resolution PNG, Brand Pack .ZIP, No Background, GIF or Video"
        className={`${HEADER_BTN_CLS} ${
          openMenu === 'export'
            ? 'border-[#2563EB]/50 bg-[#2563EB]/10 text-[#2563EB] dark:text-[#60A5FA]'
            : ''
        }`}
      >
        <Download className="w-3.5 h-3.5" />
        <span className="hidden md:inline">{exportBusy ? 'Saving…' : 'Save Image'}</span>
        <ChevronDown className="w-3 h-3 opacity-65" />
      </button>

      {hasSendToChat && onSendToChat && (
        <button
          type="button"
          onClick={onSendToChat}
          disabled={exportBusy !== null || !hasObjects}
          data-lumina-tooltip="Render 3D PNG and attach with scene summary directly into Lumina Chat"
          className={`${HEADER_BTN_CLS} disabled:opacity-50`}
        >
          <MessageSquare className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
          <span className="hidden 2xl:inline">To Chat</span>
        </button>
      )}

      {hasSendToSlide && onSendToSlide && (
        <button
          type="button"
          onClick={onSendToSlide}
          disabled={exportBusy !== null || !hasObjects}
          data-lumina-tooltip="Render transparent 2K 3D PNG and place onto active Slide"
          className={`${HEADER_BTN_CLS} disabled:opacity-50`}
        >
          <Presentation className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
          <span className="hidden 2xl:inline">To Slide</span>
        </button>
      )}

      {hasSendToDraw && (
        <button
          type="button"
          onClick={onSendToWhiteboard}
          disabled={exportBusy !== null || !hasObjects}
          data-lumina-tooltip="Render hi-res transparent 3D PNG and place onto Whiteboard"
          className="h-[30px] px-2 sm:px-2.5 rounded-[8px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-all duration-150 active:scale-[0.97] disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <PenTool className="w-3.5 h-3.5" />
          <span className="hidden xl:inline">Send to Canvas</span>
        </button>
      )}
    </div>
  </header>
);
