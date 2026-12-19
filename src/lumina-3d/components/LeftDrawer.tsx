import React from 'react';
import { Layers, LayoutGrid, Palette, Replace, X } from 'lucide-react';
import {
  STYLE_LOOK_CATEGORIES,
  type StyleLookCategory,
  type StyleLookTemplate,
} from '../data/styleLooks';
import type { Scene3DTemplate, SceneObject3D, TemplateCategory } from '../sceneTypes';
import { FLOATING_CARD_CLS, miniSegCls, TEMPLATE_CATEGORIES } from '../utils/workspaceHelpers';
import { LayersPanel } from './LayersPanel';
import { SceneTemplateThumbnail, StyleLookThumbnail } from './TemplateThumbnails';

export interface LeftDrawerProps {
  mode: 'templates' | 'layers';
  templateDrawerTab: 'looks' | 'scenes';
  styleLookCategory: StyleLookCategory;
  styleLookScope: 'all' | 'selected';
  styleLookIncludeStage: boolean;
  styleLookKeepShape: boolean;
  activeStyleLookId: string | null;
  templateCategory: TemplateCategory;
  templateInsertMode: 'add' | 'replace';
  filteredStyleLooks: StyleLookTemplate[];
  filteredTemplates: Scene3DTemplate[];
  emblemMap: Map<string, string>;
  objects: SceneObject3D[];
  selectedIds: string[];
  soloId: string | null;
  canGroupSelection: boolean;
  hasGroupedSelection: boolean;
  onClose: () => void;
  onChangeTemplateDrawerTab: (tab: 'looks' | 'scenes') => void;
  onChangeStyleLookCategory: (cat: StyleLookCategory) => void;
  onToggleStyleLookScope: () => void;
  onToggleStyleLookIncludeStage: () => void;
  onChangeStyleLookKeepShape: (keep: boolean) => void;
  onChangeTemplateCategory: (cat: TemplateCategory) => void;
  onChangeTemplateInsertMode: (mode: 'add' | 'replace') => void;
  onApplyStyleLook: (look: StyleLookTemplate) => void;
  onApplyTemplate: (tpl: Scene3DTemplate, modeOverride?: 'add' | 'replace') => void;
  onApplySceneTemplateLook: (tpl: Scene3DTemplate) => void;
  onSelectLayer: (id: string, additive: boolean, bypassGroup: boolean) => void;
  onFocusLayer: (id: string) => void;
  onRenameLayer: (id: string, newName: string) => void;
  onToggleVisible: (id: string, visible: boolean) => void;
  onToggleLocked: (id: string, locked: boolean) => void;
  onToggleSolo: (id: string) => void;
  onDeleteLayer: (id: string) => void;
  onGroupSelection: () => void;
  onUngroupSelection: () => void;
  onReorderLayer: (sourceId: string, targetId: string, place: 'before' | 'after') => void;
  onDragGroupLayers: (sourceId: string, targetId: string) => void;
}

export const LeftDrawer: React.FC<LeftDrawerProps> = ({
  mode,
  templateDrawerTab,
  styleLookCategory,
  styleLookScope,
  styleLookIncludeStage,
  styleLookKeepShape,
  activeStyleLookId,
  templateCategory,
  templateInsertMode,
  filteredStyleLooks,
  filteredTemplates,
  emblemMap,
  objects,
  selectedIds,
  soloId,
  canGroupSelection,
  hasGroupedSelection,
  onClose,
  onChangeTemplateDrawerTab,
  onChangeStyleLookCategory,
  onToggleStyleLookScope,
  onToggleStyleLookIncludeStage,
  onChangeStyleLookKeepShape,
  onChangeTemplateCategory,
  onChangeTemplateInsertMode,
  onApplyStyleLook,
  onApplyTemplate,
  onApplySceneTemplateLook,
  onSelectLayer,
  onFocusLayer,
  onRenameLayer,
  onToggleVisible,
  onToggleLocked,
  onToggleSolo,
  onDeleteLayer,
  onGroupSelection,
  onUngroupSelection,
  onReorderLayer,
  onDragGroupLayers,
}) => (
  <aside
    onPointerDown={(e) => e.stopPropagation()}
    onWheel={(e) => e.stopPropagation()}
    className={`absolute left-3 top-[58px] bottom-[56px] z-20 w-[252px] sm:w-[264px] max-w-[calc(100vw-24px)] rounded-[14px] flex flex-col overflow-hidden ${FLOATING_CARD_CLS}`}
  >
    <div className="px-3 py-2 border-b border-black/[0.06] dark:border-white/[0.07] flex items-center justify-between gap-2 shrink-0">
      <div className="flex items-center gap-1.5 min-w-0">
        {mode === 'templates' ? (
          templateDrawerTab === 'looks' ? (
            <Palette className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA] shrink-0" />
          ) : (
            <LayoutGrid className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA] shrink-0" />
          )
        ) : (
          <Layers className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA] shrink-0" />
        )}
        <span className="text-xs font-semibold truncate">
          {mode === 'templates'
            ? templateDrawerTab === 'looks'
              ? 'Style Looks'
              : 'Scene Templates'
            : `Layers (${objects.length})`}
        </span>
      </div>
      <button
        type="button"
        onClick={onClose}
        className="h-6 w-6 rounded-md inline-flex items-center justify-center text-[#64748B] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] cursor-pointer"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>

    {mode === 'templates' && (
      <div className="flex-1 min-h-0 flex flex-col">
        <div className="px-2.5 pt-2 pb-1.5 space-y-1.5 border-b border-black/[0.05] dark:border-white/[0.06]">
          <div className="grid grid-cols-2 gap-0.5 p-0.5 rounded-[8px] bg-black/[0.045] dark:bg-white/[0.06]">
            <button
              type="button"
              onClick={() => onChangeTemplateDrawerTab('looks')}
              title="Restyle ONLY the look, colors, materials & lighting of your current design"
              className={miniSegCls(templateDrawerTab === 'looks')}
            >
              Style Looks
            </button>
            <button
              type="button"
              onClick={() => onChangeTemplateDrawerTab('scenes')}
              title="Insert or replace with pre-built 3D scenes"
              className={miniSegCls(templateDrawerTab === 'scenes')}
            >
              Scenes
            </button>
          </div>

          {templateDrawerTab === 'looks' ? (
            <>
              <div className="flex items-center gap-1">
                <div className="flex-1 grid grid-cols-2 gap-0.5 p-0.5 rounded-[7px] bg-black/[0.04] dark:bg-white/[0.05]">
                  <button
                    type="button"
                    onClick={() => onChangeStyleLookKeepShape(false)}
                    title="Transforms full 3D style: font, depth, bevel, arch/outline, materials & stage"
                    className={miniSegCls(!styleLookKeepShape)}
                  >
                    Full Style
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeStyleLookKeepShape(true)}
                    title="Keeps your current font, depth & curve — updates finish & lighting only"
                    className={miniSegCls(styleLookKeepShape)}
                  >
                    Finish Only
                  </button>
                </div>
                <button
                  type="button"
                  onClick={onToggleStyleLookScope}
                  disabled={selectedIds.length === 0 && styleLookScope === 'all'}
                  title={
                    styleLookScope === 'selected'
                      ? 'Applying to selected object(s) only'
                      : 'Applying to entire design (click to switch to Selected)'
                  }
                  className={`h-[26px] px-1.5 rounded-[7px] border text-[10px] font-medium whitespace-nowrap cursor-pointer transition-colors disabled:opacity-45 ${
                    styleLookScope === 'selected'
                      ? 'border-[#2563EB]/45 bg-[#2563EB]/10 text-[#2563EB] dark:text-[#60A5FA]'
                      : 'border-black/[0.08] dark:border-white/[0.1] text-[#64748B] dark:text-[#94A3B8]'
                  }`}
                >
                  {styleLookScope === 'selected' ? 'Sel' : 'All'}
                </button>
                <button
                  type="button"
                  onClick={onToggleStyleLookIncludeStage}
                  title={
                    styleLookIncludeStage
                      ? 'Also updates studio stage floor & lighting'
                      : 'Keeps your current stage & lighting'
                  }
                  className={`h-[26px] px-1.5 rounded-[7px] border text-[10px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                    styleLookIncludeStage
                      ? 'border-[#2563EB]/45 bg-[#2563EB]/10 text-[#2563EB] dark:text-[#60A5FA]'
                      : 'border-black/[0.08] dark:border-white/[0.1] text-[#64748B] dark:text-[#94A3B8]'
                  }`}
                >
                  Stage
                </button>
              </div>
              <div className="flex items-center gap-1 flex-wrap">
                {STYLE_LOOK_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => onChangeStyleLookCategory(cat)}
                    className={miniSegCls(styleLookCategory === cat)}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-0.5 p-0.5 rounded-[7px] bg-black/[0.04] dark:bg-white/[0.05]">
                <button
                  type="button"
                  onClick={() => onChangeTemplateInsertMode('add')}
                  className={miniSegCls(templateInsertMode === 'add')}
                >
                  + Add
                </button>
                <button
                  type="button"
                  onClick={() => onChangeTemplateInsertMode('replace')}
                  className={miniSegCls(templateInsertMode === 'replace')}
                >
                  Replace
                </button>
              </div>
              <div className="flex items-center gap-1 flex-wrap">
                {TEMPLATE_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => onChangeTemplateCategory(cat)}
                    className={miniSegCls(templateCategory === cat)}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>

        {templateDrawerTab === 'looks' ? (
          <div className="flex-1 overflow-y-auto island-scroll p-2 grid grid-cols-2 gap-1.5 content-start">
            {filteredStyleLooks.map((look) => {
              const isActiveLook = activeStyleLookId === look.id;
              return (
                <button
                  key={look.id}
                  type="button"
                  onClick={() => onApplyStyleLook(look)}
                  title={look.subtitle}
                  className={`group p-1 rounded-[10px] border text-left cursor-pointer transition-colors ${
                    isActiveLook
                      ? 'border-[#2563EB] bg-[#2563EB]/[0.07]'
                      : 'border-black/[0.07] dark:border-white/[0.08] bg-black/[0.015] dark:bg-white/[0.02] hover:border-[#2563EB]/45'
                  }`}
                >
                  <div className="w-full h-[60px] rounded-[7px] mb-1 overflow-hidden border border-black/10 dark:border-white/10">
                    <StyleLookThumbnail variant={look.thumbnail} />
                  </div>
                  <div className="px-0.5 text-[11px] font-semibold truncate text-[#181B20] dark:text-[#ECEFF4]">
                    {look.name}
                  </div>
                  <div className="px-0.5 text-[9.5px] text-[#64748B] dark:text-[#94A3B8] truncate">
                    {look.badge}
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto island-scroll p-2 grid grid-cols-2 gap-1.5 content-start">
            {filteredTemplates.map((tpl) => {
              const emSvg = tpl.emblemId ? emblemMap.get(tpl.emblemId) : undefined;
              return (
                <div
                  key={tpl.id}
                  className="group relative p-1 rounded-[10px] border border-black/[0.07] dark:border-white/[0.08] bg-black/[0.015] dark:bg-white/[0.02] hover:border-[#2563EB]/45 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => onApplyTemplate(tpl)}
                    title={tpl.subtitle}
                    className="w-full text-left cursor-pointer"
                  >
                    <SceneTemplateThumbnail tpl={tpl} emblemSvg={emSvg} />
                    <div className="mt-1 px-0.5 text-[11px] font-semibold truncate text-[#181B20] dark:text-[#ECEFF4]">
                      {tpl.name}
                    </div>
                    <div className="px-0.5 text-[9.5px] text-[#64748B] dark:text-[#94A3B8] truncate">
                      {tpl.category}
                    </div>
                  </button>
                  {objects.length > 0 && (
                    <div className="absolute top-1.5 right-1.5 flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                      <button
                        type="button"
                        onClick={() => onApplySceneTemplateLook(tpl)}
                        title="Apply this template's 3D style onto your current design"
                        className="h-5 w-5 rounded-[6px] bg-white/95 dark:bg-[#151923]/95 border border-black/15 dark:border-white/15 text-[#2563EB] dark:text-[#60A5FA] inline-flex items-center justify-center cursor-pointer"
                      >
                        <Palette className="w-2.5 h-2.5" />
                      </button>
                      {templateInsertMode === 'add' && (
                        <button
                          type="button"
                          onClick={() => onApplyTemplate(tpl, 'replace')}
                          title="Replace entire scene"
                          className="h-5 w-5 rounded-[6px] bg-white/95 dark:bg-[#151923]/95 border border-black/15 dark:border-white/15 text-[#475569] dark:text-[#CBD5E1] inline-flex items-center justify-center cursor-pointer"
                        >
                          <Replace className="w-2.5 h-2.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    )}

    {mode === 'layers' && (
      <LayersPanel
        objects={objects}
        selectedIds={selectedIds}
        soloId={soloId}
        canGroupSelection={canGroupSelection}
        hasGroupedSelection={hasGroupedSelection}
        selectedCount={selectedIds.length}
        onSelectLayer={onSelectLayer}
        onFocusLayer={onFocusLayer}
        onRenameLayer={onRenameLayer}
        onToggleVisible={onToggleVisible}
        onToggleLocked={onToggleLocked}
        onToggleSolo={onToggleSolo}
        onDeleteLayer={onDeleteLayer}
        onGroupSelection={onGroupSelection}
        onUngroupSelection={onUngroupSelection}
        onReorderLayer={onReorderLayer}
        onDragGroupLayers={onDragGroupLayers}
      />
    )}
  </aside>
);
