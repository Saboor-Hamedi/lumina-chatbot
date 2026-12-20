import React from 'react';
import { BottomDock } from './components/BottomDock';
import { FlyoutPortals } from './components/FlyoutPortals';
import { LeftDrawer } from './components/LeftDrawer';
import { RightInspector } from './components/RightInspector';
import { SelectionQuickBar } from './components/SelectionQuickBar';
import { StageOverlays } from './components/StageOverlays';
import { Studio3DAIDirectorBar } from './components/Studio3DAIDirectorBar';
import { Studio3DCommandPalette } from './components/Studio3DCommandPalette';
import { Studio3DErrorBoundary } from './components/Studio3DErrorBoundary';
import { Studio3DQuickCreateModal } from './components/Studio3DQuickCreateModal';
import { Studio3DShortcutsModal } from './components/Studio3DShortcutsModal';
import { Studio3DViewCube } from './components/Studio3DViewCube';
import { StudioHeader } from './components/StudioHeader';
import { StudioToolbar } from './components/StudioToolbar';
import { TimelineDrawer } from './components/TimelineDrawer';
import {
  createEmblemObject,
  createMockupObject,
  createShapeObject,
  createStudioLightObject,
  createTextObject,
} from './data/sceneTemplates';
import { LIGHTING_ORDER, useStudio3DWorkspaceState } from './hooks/useStudio3DWorkspaceState';
import type { Lumina3DWorkspaceProps } from './utils/workspaceHelpers';

export type { Lumina3DWorkspaceProps } from './utils/workspaceHelpers';

const Lumina3DWorkspaceInner: React.FC<Lumina3DWorkspaceProps> = (props) => {
  const {
    activeVaultFile = null,
    vaultSaveStatus = 'saved',
    onSaveToVault,
    onCreateVault3DScene,
    onSendToDraw,
    onSendToChat,
    onSendToSlide,
  } = props;

  const s = useStudio3DWorkspaceState(props);
  const { doc, actions, media, vp } = s;

  return (
    <div className="relative flex flex-col w-full h-full min-h-0 min-w-0 bg-[#F4F6FA] dark:bg-[#131620] select-none overflow-hidden">
      <input
        ref={media.svgInputRef}
        type="file"
        accept=".svg,image/svg+xml"
        onChange={media.handleUploadSvg}
        className="hidden"
      />
      <input
        ref={media.photoInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        onChange={media.handleUploadPhoto}
        className="hidden"
      />
      <input
        ref={media.projectInputRef}
        type="file"
        accept=".json,.lumina3d.json,application/json"
        onChange={media.handleLoadProject}
        className="hidden"
      />
      <input
        ref={media.fontInputRef}
        type="file"
        accept=".ttf,.otf,.woff,.woff2"
        onChange={media.handleUploadCustomFont}
        className="hidden"
      />
      <input
        ref={media.modelInputRef}
        type="file"
        accept=".glb,.gltf,model/gltf-binary,model/gltf+json"
        onChange={media.handleUploadModel}
        className="hidden"
      />
      <input
        ref={media.textureInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        onChange={media.handleUploadCustomTexture}
        className="hidden"
      />

      {!s.cleanView && (
        <StudioHeader
          sceneName={doc.name}
          renamingScene={s.renamingScene}
          sceneNameDraft={s.sceneNameDraft}
          onStartRename={() => {
            s.setSceneNameDraft(doc.name);
            s.setRenamingScene(true);
          }}
          onChangeSceneNameDraft={s.setSceneNameDraft}
          onCommitRename={s.handleCommitSceneRename}
          activeVaultFile={activeVaultFile}
          vaultSaveStatus={vaultSaveStatus}
          hasVaultSave={Boolean(onSaveToVault)}
          onSaveToVaultNow={() => void media.handleSaveToVaultNow()}
          openMenu={s.openMenu}
          leftDrawer={s.leftDrawer}
          inspectorOpen={s.inspectorOpen}
          aiDirectorOpen={s.aiDirectorOpen}
          exportBusy={media.exportBusy}
          hasObjects={doc.objects.length > 0}
          hasSendToDraw={Boolean(onSendToDraw)}
          hasSendToChat={Boolean(onSendToChat)}
          hasSendToSlide={Boolean(onSendToSlide)}
          menuBtnRef={s.menuBtnRef}
          exportBtnRef={s.exportBtnRef}
          onToggleMenu={vp.toggleMenu}
          onOpenQuickCreate={() => s.setQuickCreateOpen(true)}
          onToggleAiDirector={() => s.setAiDirectorOpen((v) => !v)}
          onToggleLeftDrawer={(tab) => {
            s.setLeftDrawer((d) => (d === tab ? 'none' : tab));
            if (s.isCompactStage) s.setInspectorOpen(false);
          }}
          onToggleInspector={() => {
            s.setInspectorOpen((v) => !v);
            if (s.isCompactStage) s.setLeftDrawer('none');
          }}
          onSendToWhiteboard={() => void media.handleSendToWhiteboard()}
          onSendToChat={() => void media.handleSendToChat()}
          onSendToSlide={() => void media.handleSendToSlide()}
        />
      )}

      <div
        ref={s.stageRef}
        onDragEnter={vp.handleStageDragEnter}
        onDragOver={(e) => e.preventDefault()}
        onDragLeave={vp.handleStageDragLeave}
        onDrop={vp.handleStageDrop}
        className="relative flex-1 min-h-0 min-w-0 overflow-hidden"
        style={
          doc.env.backdrop === 'transparent'
            ? {
                backgroundImage: vp.isDark
                  ? 'linear-gradient(45deg,#1d2230 25%,transparent 25%),linear-gradient(-45deg,#1d2230 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#1d2230 75%),linear-gradient(-45deg,transparent 75%,#1d2230 75%)'
                  : 'linear-gradient(45deg,#e5e9f2 25%,transparent 25%),linear-gradient(-45deg,#e5e9f2 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#e5e9f2 75%),linear-gradient(-45deg,transparent 75%,#e5e9f2 75%)',
                backgroundSize: '20px 20px',
                backgroundPosition: '0 0,0 10px,10px -10px,-10px 0',
              }
            : undefined
        }
      >
        <div ref={s.mountRef} className="w-full h-full" />

        <StageOverlays
          dragOverCanvas={vp.dragOverCanvas}
          contextLost={vp.contextLost}
          cleanView={s.cleanView}
          marqueeRect={s.marqueeRect}
          inlineTextEdit={vp.inlineTextEdit}
          inlineDraft={vp.inlineDraft}
          inlineMultiline={vp.inlineMultiline}
          inlineInputRef={vp.inlineInputRef}
          stageSize={vp.stageSize}
          gizmoHud={s.gizmoHud}
          showFrameGuide={s.showFrameGuide}
          exportFrameMeta={s.exportFrameMeta}
          exportBusy={media.exportBusy}
          videoProgress={media.videoProgress}
          brandPackLabel={media.brandPackLabel}
          showBeginnerTip={s.showBeginnerTip}
          isNarrowStage={s.isNarrowStage}
          sceneStats={s.sceneStats}
          timelineOpen={s.timelineOpen}
          onReloadViewport={vp.handleReloadViewport}
          onChangeInlineDraft={vp.handleChangeInlineDraft}
          onToggleInlineMultiline={() => vp.setInlineMultiline(true)}
          onCloseInlineEditor={vp.closeInlineTextEditor}
          onDismissBeginnerTip={() => s.setShowBeginnerTip(false)}
        />

        {!s.cleanView && (
          <StudioToolbar
            toolMode={s.toolMode}
            boxSelectMode={s.boxSelectMode}
            snapToGrid={doc.env.snapToGrid}
            openMenu={s.openMenu}
            selectedObj={s.selectedObj}
            primarySelectedId={s.primarySelectedId}
            isDark={vp.isDark}
            shapesBtnRef={s.shapesBtnRef}
            emblemsBtnRef={s.emblemsBtnRef}
            onSetToolMode={(mode) => {
              s.setBoxSelectMode(false);
              s.setToolMode(mode);
            }}
            onToggleBoxSelectMode={() => {
              s.setToolMode('select');
              s.setBoxSelectMode((v) => !v);
            }}
            onAddBox={() => actions.handleAddObject(createShapeObject('box', doc.objects.length))}
            onAddSphere={() =>
              actions.handleAddObject(createShapeObject('sphere', doc.objects.length))
            }
            onAddText={() => actions.handleAddObject(createTextObject('YOUR TEXT', 0.9), true)}
            onAddLight={() =>
              actions.handleAddObject(
                createStudioLightObject('point', doc.objects.length),
                false,
                true
              )
            }
            onTriggerPhotoUpload={() => {
              media.replacePhotoTargetIdRef.current = null;
              media.photoInputRef.current?.click();
            }}
            onTriggerModelUpload={() => {
              media.replaceModelTargetIdRef.current = null;
              media.modelInputRef.current?.click();
            }}
            onToggleMenu={vp.toggleMenu}
            onToggleSnapToGrid={() => s.updateEnv({ snapToGrid: !doc.env.snapToGrid })}
            onPreviewFaceColor={(hex) =>
              s.engineRef.current?.previewColor(s.selectedIdsRef.current, 'color', hex)
            }
            onChangeFaceColor={(hex, coalesce) => s.updateSelected({ color: hex }, coalesce)}
          />
        )}

        {!s.cleanView && (
          <Studio3DAIDirectorBar
            open={s.aiDirectorOpen}
            doc={doc}
            selectedIds={s.selectedIds}
            onApplyPlan={s.handleApplyDirectorPlan}
            onUndo={s.handleUndo}
            onClose={() => s.setAiDirectorOpen(false)}
          />
        )}

        {!s.cleanView &&
          vp.selectionAnchor?.visible &&
          s.selectedObjects.length > 0 &&
          !vp.inlineTextEdit && (
            <SelectionQuickBar
              selectedObj={s.selectedObj}
              selectedObjects={s.selectedObjects}
              primarySelectedId={s.primarySelectedId}
              canGroupSelection={s.canGroupSelection}
              hasGroupedSelection={s.hasGroupedSelection}
              selectionAnchor={vp.selectionAnchor}
              stageSize={vp.stageSize}
              toolMode={s.toolMode}
              isDark={vp.isDark}
              onEditText={(id) => vp.openInlineTextEditorFor(id)}
              onReplacePhoto={(id) => {
                media.replacePhotoTargetIdRef.current = id;
                media.photoInputRef.current?.click();
              }}
              onGroupSelection={actions.handleGroupSelection}
              onUngroupSelection={actions.handleUngroupSelection}
              onSetToolMode={s.setToolMode}
              onCameraNudge={(dir) => actions.handleCameraNudge(dir)}
              onDepthStack={actions.handleDepthStack}
              onPreviewColor={(hex) =>
                s.engineRef.current?.previewColor(s.selectedIdsRef.current, 'color', hex)
              }
              onChangeColor={(hex, coalesce) => s.updateSelected({ color: hex }, coalesce)}
              onToggleLight={() => actions.handleToggleLight()}
              onOpenBlobIconStyle={() => {
                s.setInspectorOpen(true);
                s.setInspectorTab('style');
              }}
              onSitOnFloor={() => actions.handleSitOnFloor(s.selectedIdsRef.current)}
              onDuplicate={actions.handleDuplicateSelected}
              onDelete={actions.handleDeleteSelected}
            />
          )}

        {!s.cleanView && s.leftDrawer !== 'none' && (
          <LeftDrawer
            mode={s.leftDrawer}
            templateDrawerTab={s.templateDrawerTab}
            styleLookCategory={s.styleLookCategory}
            styleLookScope={s.styleLookScope}
            styleLookIncludeStage={s.styleLookIncludeStage}
            styleLookKeepShape={s.styleLookKeepShape}
            activeStyleLookId={s.activeStyleLookId}
            templateCategory={s.templateCategory}
            templateInsertMode={s.templateInsertMode}
            filteredStyleLooks={s.filteredStyleLooks}
            filteredTemplates={s.filteredTemplates}
            emblemMap={s.emblemMap}
            objects={doc.objects}
            selectedIds={s.selectedIds}
            soloId={actions.soloId}
            canGroupSelection={s.canGroupSelection}
            hasGroupedSelection={s.hasGroupedSelection}
            onClose={() => s.setLeftDrawer('none')}
            onChangeTemplateDrawerTab={s.setTemplateDrawerTab}
            onChangeStyleLookCategory={s.setStyleLookCategory}
            onToggleStyleLookScope={() =>
              s.setStyleLookScope((sc) => (sc === 'all' ? 'selected' : 'all'))
            }
            onToggleStyleLookIncludeStage={() => s.setStyleLookIncludeStage((v) => !v)}
            onChangeStyleLookKeepShape={s.setStyleLookKeepShape}
            onChangeTemplateCategory={s.setTemplateCategory}
            onChangeTemplateInsertMode={s.setTemplateInsertMode}
            onApplyStyleLook={actions.handleApplyStyleLook}
            onApplyTemplate={actions.handleApplyTemplate}
            onApplySceneTemplateLook={actions.handleApplySceneTemplateLook}
            onSelectLayer={(id, additive, bypassGroup) => {
              const ids = actions.expandGroupIds(id, bypassGroup);
              s.setSelectedIds((prev) =>
                additive ? Array.from(new Set([...prev, ...ids])) : ids
              );
            }}
            onFocusLayer={(id) => s.engineRef.current?.focusObject(id)}
            onRenameLayer={(id, newName) => s.updateObjectsByIds([id], { name: newName }, false)}
            onToggleVisible={(id, visible) => s.updateObjectsByIds([id], { visible }, false)}
            onToggleLocked={(id, locked) => s.updateObjectsByIds([id], { locked }, false)}
            onToggleSolo={actions.handleToggleSolo}
            onDeleteLayer={(id) => {
              s.commitDoc(
                (prev) => ({ ...prev, objects: prev.objects.filter((o) => o.id !== id) }),
                false
              );
              s.setSelectedIds((prev) => prev.filter((sid) => sid !== id));
            }}
            onGroupSelection={actions.handleGroupSelection}
            onUngroupSelection={actions.handleUngroupSelection}
            onReorderLayer={actions.handleReorderLayer}
            onDragGroupLayers={actions.handleDragGroupLayers}
          />
        )}

        {!s.cleanView && s.inspectorOpen && (
          <RightInspector
            viewCubeOpen={s.viewCubeOpen}
            isNarrowStage={s.isNarrowStage}
            selectedObj={s.selectedObj}
            selectedObjects={s.selectedObjects}
            primarySelectedId={s.primarySelectedId}
            inspectorTab={s.inspectorTab}
            env={doc.env}
            customFonts={doc.customFonts ?? []}
            isDark={vp.isDark}
            toolMode={s.toolMode}
            gizmoSpace={s.gizmoSpace}
            showExactNumbers={s.showExactNumbers}
            blobIconMode={s.blobIconMode}
            copiedStyle={actions.copiedStyle}
            materialPresets={s.materialPresets}
            onClose={() => s.setInspectorOpen(false)}
            onSelectSingleId={(id) => s.setSelectedIds([id])}
            onSetInspectorTab={s.setInspectorTab}
            onFocusSelection={() => s.engineRef.current?.focusObjects(s.selectedIdsRef.current)}
            onDuplicate={actions.handleDuplicateSelected}
            onDelete={actions.handleDeleteSelected}
            onUpdateSelected={s.updateSelected}
            onUpdateEnv={s.updateEnv}
            onSelectTransparentBackdrop={() => {
              s.updateEnv({ backdrop: 'transparent' });
              s.setExportTransparent(true);
            }}
            onReplacePhoto={(id) => {
              media.replacePhotoTargetIdRef.current = id;
              media.photoInputRef.current?.click();
            }}
            onComparePhotoOriginal={(active) =>
              s.engineRef.current?.setPhotoCompareOriginal(
                active && s.selectedObj ? s.selectedObj.id : null
              )
            }
            onSetBlobIconMode={s.setBlobIconMode}
            onPreviewColor={(field, hex) =>
              s.engineRef.current?.previewColor(s.selectedIdsRef.current, field, hex)
            }
            onTriggerFontUpload={() => media.fontInputRef.current?.click()}
            onTriggerReplaceSvg={(targetId) => {
              media.replaceSvgTargetIdRef.current = targetId;
              media.svgInputRef.current?.click();
            }}
            onTriggerReplaceModel={(targetId) => {
              media.replaceModelTargetIdRef.current = targetId;
              media.modelInputRef.current?.click();
            }}
            onTriggerCustomTextureUpload={() => media.textureInputRef.current?.click()}
            onWrapIconInBlob={actions.handleWrapIconInBlob}
            onTurnBlobIntoIcon={actions.handleTurnBlobIntoIcon}
            onCopyStyle={actions.handleCopyStyle}
            onPasteStyle={actions.handlePasteStyle}
            onCycleColorHarmony={actions.handleCycleColorHarmony}
            onToggleLight={() => actions.handleToggleLight()}
            onSaveMaterialPreset={s.saveMaterialPreset}
            onApplyMaterialPreset={s.handleApplyMaterialPreset}
            onDeleteMaterialPreset={s.deleteMaterialPreset}
            onSetToolMode={s.setToolMode}
            onToggleGizmoSpace={() =>
              s.setGizmoSpace((sp) => (sp === 'world' ? 'local' : 'world'))
            }
            onToggleExactNumbers={() => s.setShowExactNumbers((v) => !v)}
            onCameraNudge={(dir) => actions.handleCameraNudge(dir)}
            onDepthStack={actions.handleDepthStack}
            onRotateDelta={actions.handleRotateDelta}
            onScaleDelta={actions.handleScaleDelta}
            onSitOnFloor={() => actions.handleSitOnFloor(s.selectedIdsRef.current)}
            onAlignX={() => actions.handleAlignSelection('x')}
            onDistributeX={actions.handleDistributeX}
            onMirrorX={actions.handleMirrorX}
            onAutoLayout={actions.handleAutoLayout}
            onSpreadZ={actions.handleSpreadZ}
            onBakeCloner={actions.handleBakeCloner}
          />
        )}

        {!s.cleanView && s.viewCubeOpen && !s.isNarrowStage && (
          <div
            className={`pointer-events-none absolute right-3 ${
              s.timelineOpen ? 'bottom-[266px]' : 'bottom-[56px]'
            } z-20 transition-all`}
          >
            <Studio3DViewCube
              yawDeg={vp.camOrient.yaw}
              pitchDeg={vp.camOrient.pitch}
              activeView={s.cameraView}
              onSelectView={s.handleSelectCameraView}
            />
          </div>
        )}

        {!s.cleanView && (
          <TimelineDrawer
            open={s.timelineOpen}
            objects={doc.objects}
            selectedIds={s.selectedIds}
            currentTime={s.timelineTime}
            duration={doc.env.timelineDuration ?? 5}
            playing={s.timelinePlaying}
            loop={s.timelineLoop}
            easing={s.timelineEasing}
            onClose={() => s.setTimelineOpen(false)}
            onScrub={s.handleScrubTimeline}
            onTogglePlay={s.handleToggleTimelinePlay}
            onToggleLoop={s.handleToggleTimelineLoop}
            onChangeDuration={(d) => s.updateEnv({ timelineDuration: d })}
            onChangeEasing={s.setTimelineEasing}
            onAddKeyframe={s.handleAddKeyframeNow}
            onDeleteKeyframe={actions.handleDeleteKeyframe}
            onClearObjectKeyframes={actions.handleClearObjectKeyframes}
            onSelectObject={(id) => s.setSelectedIds([id])}
          />
        )}

        <BottomDock
          cleanView={s.cleanView}
          isTightStage={s.isTightStage}
          isNarrowStage={s.isNarrowStage}
          canUndo={s.history.length > 0}
          canRedo={s.future.length > 0}
          cameraView={s.cameraView}
          cameraMode={doc.env.cameraMode ?? 'perspective'}
          activeBookmarkId={s.activeBookmarkId}
          cameraBookmarks={doc.cameraBookmarks ?? []}
          reelPlaying={s.reelPlaying}
          lighting={doc.env.lighting}
          shadingMode={doc.env.shadingMode ?? 'rendered'}
          hasSceneMotion={s.hasSceneMotion}
          hasKeyframes={s.hasKeyframes}
          motionPlaying={doc.env.motionPlaying !== false}
          autoSpin={doc.env.autoSpin}
          timelineOpen={s.timelineOpen}
          viewCubeOpen={s.viewCubeOpen}
          shortcutsOpen={s.shortcutsOpen}
          onUndo={s.handleUndo}
          onRedo={s.handleRedo}
          onSelectCameraView={s.handleSelectCameraView}
          onToggleCameraMode={s.handleToggleCameraMode}
          onSaveCameraBookmark={actions.handleSaveCameraBookmark}
          onSelectCameraBookmark={actions.handleSelectCameraBookmark}
          onDeleteCameraBookmark={actions.handleDeleteCameraBookmark}
          onTogglePreviewReel={s.handleToggleReelPreview}
          onOpenCommandPalette={() => s.setCommandPaletteOpen(true)}
          onCycleLighting={() => {
            const idx = LIGHTING_ORDER.indexOf(doc.env.lighting);
            s.updateEnv({ lighting: LIGHTING_ORDER[(idx + 1) % LIGHTING_ORDER.length] });
          }}
          onCycleShadingMode={s.handleCycleShadingMode}
          onToggleTimeline={() => s.setTimelineOpen((v) => !v)}
          onToggleMotionPlaying={() =>
            s.updateEnv({ motionPlaying: doc.env.motionPlaying === false })
          }
          onToggleAutoSpin={() => s.updateEnv({ autoSpin: !doc.env.autoSpin })}
          onToggleViewCube={() => s.setViewCubeOpen((v) => !v)}
          onSetCleanView={s.setCleanView}
          onToggleShortcuts={() => s.setShortcutsOpen((v) => !v)}
        />
      </div>

      <FlyoutPortals
        contextMenu={s.contextMenu}
        openMenu={s.openMenu}
        menuPos={vp.menuPos}
        popoverRef={s.popoverRef}
        contextMenuRef={s.contextMenuRef}
        objects={doc.objects}
        env={doc.env}
        canGroupSelection={s.canGroupSelection}
        hasGroupedSelection={s.hasGroupedSelection}
        copiedStyle={actions.copiedStyle}
        hasCreateVault3DScene={Boolean(onCreateVault3DScene)}
        hasSaveToVault={Boolean(onSaveToVault)}
        exportResolution={s.exportResolution}
        exportFormat={s.exportFormat}
        exportTransparent={s.exportTransparent}
        exportTrimAlpha={s.exportTrimAlpha}
        showFrameGuide={s.showFrameGuide}
        exportDimensions={s.exportDimensions}
        exportBusy={media.exportBusy}
        videoProgress={media.videoProgress}
        brandPackLabel={media.brandPackLabel}
        bookmarkCount={(doc.cameraBookmarks ?? []).length}
        copiedExportOk={media.copiedExportOk}
        exportMotionMode={s.exportMotionMode}
        hasSceneMotion={s.hasSceneMotion}
        emblemCategory={s.emblemCategory}
        onCloseContextMenu={() => s.setContextMenu(null)}
        onCloseMenu={() => s.setOpenMenu(null)}
        onEditText={(id) => vp.openInlineTextEditorFor(id)}
        onReplacePhoto={(id) => {
          media.replacePhotoTargetIdRef.current = id;
          media.photoInputRef.current?.click();
        }}
        onToggleLight={actions.handleToggleLight}
        onFocusObject={(id) => s.engineRef.current?.focusObject(id)}
        onSetToolModeRotate={() => s.setToolMode('rotate')}
        onDepthStack={actions.handleDepthStack}
        onSitOnFloor={actions.handleSitOnFloor}
        onDuplicate={actions.handleDuplicateSelected}
        onGroupSelection={actions.handleGroupSelection}
        onUngroupSelection={actions.handleUngroupSelection}
        onCopyStyle={actions.handleCopyStyle}
        onPasteStyle={actions.handlePasteStyle}
        onToggleLock={(id, locked) => s.updateObjectsByIds([id], { locked }, false)}
        onDeleteSelected={actions.handleDeleteSelected}
        onAddText={() => actions.handleAddObject(createTextObject('YOUR TEXT', 0.9), true)}
        onTriggerPhotoUpload={() => {
          media.replacePhotoTargetIdRef.current = null;
          media.photoInputRef.current?.click();
        }}
        onAddLabelBadge={() => actions.handleAddLabelBadge()}
        onAddShape={(shape) =>
          actions.handleAddObject(createShapeObject(shape, doc.objects.length))
        }
        onAddMockup={(kind) => actions.handleAddObject(createMockupObject(kind))}
        onAddEmblem={(id, label) => actions.handleAddObject(createEmblemObject(id, label))}
        onAddLogoLockup={actions.handleAddLogoLockup}
        onTriggerSvgUpload={() => {
          media.replaceSvgTargetIdRef.current = null;
          media.svgInputRef.current?.click();
        }}
        onTriggerModelUpload={() => {
          media.replaceModelTargetIdRef.current = null;
          media.modelInputRef.current?.click();
        }}
        onCreateVault3DScene={() => void onCreateVault3DScene?.()}
        onSaveToVaultNow={() => void media.handleSaveToVaultNow()}
        onTriggerOpenProject={() => media.projectInputRef.current?.click()}
        onSaveProjectBackup={media.handleSaveProject}
        onUpdateEnv={s.updateEnv}
        onClearCanvas={() => {
          s.commitDoc((p) => ({ ...p, objects: [] }), false);
          s.setSelectedIds([]);
        }}
        onChangeMotionMode={s.setExportMotionMode}
        onChangeResolution={s.setExportResolution}
        onChangeFormat={s.setExportFormat}
        onChangeTransparent={s.setExportTransparent}
        onChangeTrimAlpha={s.setExportTrimAlpha}
        onToggleFrameGuide={() => s.setShowFrameGuide((v) => !v)}
        onSaveStudioImage={() => void media.handleSaveStudioImage()}
        onCopyStudioImage={() => void media.handleCopyStudioImage()}
        onExportBrandPack={() => void media.handleExportBrandPack()}
        onExportVideo={() => void media.handleExportVideo()}
        onExportGif={() => void media.handleExportGif()}
        onExportGlb={() => void media.handleExportGlb()}
        onSendToChat={onSendToChat ? () => void media.handleSendToChat() : undefined}
        onChangeEmblemCategory={s.setEmblemCategory}
      />

      <Studio3DShortcutsModal open={s.shortcutsOpen} onClose={() => s.setShortcutsOpen(false)} />
      <Studio3DQuickCreateModal
        open={s.quickCreateOpen}
        onClose={() => s.setQuickCreateOpen(false)}
        onApply={actions.handleApplyQuickCreate}
      />
      <Studio3DCommandPalette
        open={s.commandPaletteOpen}
        onClose={() => s.setCommandPaletteOpen(false)}
        commands={s.commandItems}
      />
    </div>
  );
};

export const Lumina3DWorkspace: React.FC<Lumina3DWorkspaceProps> = (props) => (
  <Studio3DErrorBoundary>
    <Lumina3DWorkspaceInner {...props} />
  </Studio3DErrorBoundary>
);

export default Lumina3DWorkspace;
