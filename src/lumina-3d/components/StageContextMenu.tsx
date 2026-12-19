import React from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDownToLine,
  Box,
  BringToFront,
  Circle,
  ClipboardCopy,
  ClipboardPaste,
  Copy,
  Edit3,
  Focus,
  Group,
  ImagePlus,
  Lightbulb,
  Lock,
  LockOpen,
  RotateCw,
  SendToBack,
  Tag,
  Trash2,
  Type,
  Ungroup,
  Upload,
} from 'lucide-react';
import type { SceneObject3D, Shape3DPrimitive } from '../sceneTypes';
import {
  type ContextMenuState,
  type CopiedMaterialStyle,
  FLOATING_CARD_CLS,
  MENU_ITEM_CLS,
} from '../utils/workspaceHelpers';

export interface StageContextMenuProps {
  contextMenu: ContextMenuState | null;
  contextMenuRef: React.RefObject<HTMLDivElement | null>;
  objects: SceneObject3D[];
  canGroupSelection: boolean;
  hasGroupedSelection: boolean;
  copiedStyle: CopiedMaterialStyle | null;
  onCloseContextMenu: () => void;
  onEditText: (id: string) => void;
  onReplacePhoto: (id: string) => void;
  onToggleLight: (ids?: string[]) => void;
  onFocusObject: (id: string | null) => void;
  onSetToolModeRotate: () => void;
  onDepthStack: (dir: 'front' | 'back') => void;
  onSitOnFloor: (ids: string[]) => void;
  onDuplicate: () => void;
  onGroupSelection: () => void;
  onUngroupSelection: () => void;
  onCopyStyle: () => void;
  onPasteStyle: () => void;
  onToggleLock: (id: string, locked: boolean) => void;
  onDeleteSelected: () => void;
  onAddText: () => void;
  onTriggerPhotoUpload: () => void;
  onAddLabelBadge: () => void;
  onAddShape: (shape: Shape3DPrimitive) => void;
  onTriggerSvgUpload: () => void;
}

export const StageContextMenu: React.FC<StageContextMenuProps> = ({
  contextMenu,
  contextMenuRef,
  objects,
  canGroupSelection,
  hasGroupedSelection,
  copiedStyle,
  onCloseContextMenu,
  onEditText,
  onReplacePhoto,
  onToggleLight,
  onFocusObject,
  onSetToolModeRotate,
  onDepthStack,
  onSitOnFloor,
  onDuplicate,
  onGroupSelection,
  onUngroupSelection,
  onCopyStyle,
  onPasteStyle,
  onToggleLock,
  onDeleteSelected,
  onAddText,
  onTriggerPhotoUpload,
  onAddLabelBadge,
  onAddShape,
  onTriggerSvgUpload,
}) => {
  if (!contextMenu || typeof document === 'undefined') return null;

  const target = contextMenu.objectId
    ? objects.find((o) => o.id === contextMenu.objectId) ?? null
    : null;

  return createPortal(
    <div
      ref={contextMenuRef}
      onPointerDown={(e) => e.stopPropagation()}
      style={{
        position: 'fixed',
        left: Math.min(window.innerWidth - 210, Math.max(8, contextMenu.clientX)),
        top: Math.min(window.innerHeight - 280, Math.max(8, contextMenu.clientY)),
        zIndex: 9999,
        width: 200,
      }}
      className={`lumina-popover-enter rounded-[12px] p-1.5 space-y-0.5 ${FLOATING_CARD_CLS}`}
    >
      {contextMenu.objectId ? (
        target ? (
          <>
            {target.kind === 'text' && (
              <button
                type="button"
                onClick={() => {
                  onCloseContextMenu();
                  onEditText(target.id);
                }}
                className={MENU_ITEM_CLS}
              >
                <Edit3 className="w-3.5 h-3.5 text-[#2563EB]" />
                <span>Edit 3D Text</span>
              </button>
            )}
            {target.kind === 'photo' && (
              <button
                type="button"
                onClick={() => {
                  onCloseContextMenu();
                  onReplacePhoto(target.id);
                }}
                className={MENU_ITEM_CLS}
              >
                <Upload className="w-3.5 h-3.5 text-[#2563EB]" />
                <span>Replace Photo</span>
              </button>
            )}
            {target.kind !== 'photo' && (
              <button
                type="button"
                onClick={() => {
                  onCloseContextMenu();
                  onToggleLight([target.id]);
                }}
                className={MENU_ITEM_CLS}
              >
                <Lightbulb
                  className={`w-3.5 h-3.5 ${target.lightOn ? 'text-amber-500' : 'text-[#64748B]'}`}
                />
                <span>{target.lightOn ? 'Turn Light OFF' : 'Turn Light ON'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onCloseContextMenu();
                onFocusObject(target.id);
              }}
              className={MENU_ITEM_CLS}
            >
              <Focus className="w-3.5 h-3.5 text-[#64748B]" />
              <span>Focus Camera</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onCloseContextMenu();
                onSetToolModeRotate();
              }}
              className={MENU_ITEM_CLS}
            >
              <RotateCw className="w-3.5 h-3.5 text-[#2563EB]" />
              <span>Rotate (R)</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onCloseContextMenu();
                onDepthStack('front');
              }}
              className={MENU_ITEM_CLS}
            >
              <BringToFront className="w-3.5 h-3.5 text-[#2563EB]" />
              <span>Bring in Front</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onCloseContextMenu();
                onDepthStack('back');
              }}
              className={MENU_ITEM_CLS}
            >
              <SendToBack className="w-3.5 h-3.5 text-[#64748B]" />
              <span>Send Behind</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onCloseContextMenu();
                onSitOnFloor([target.id]);
              }}
              className={MENU_ITEM_CLS}
            >
              <ArrowDownToLine className="w-3.5 h-3.5 text-[#64748B]" />
              <span>Sit on Floor</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onCloseContextMenu();
                onDuplicate();
              }}
              className={MENU_ITEM_CLS}
            >
              <Copy className="w-3.5 h-3.5 text-[#64748B]" />
              <span>Duplicate</span>
            </button>
            {canGroupSelection && (
              <button
                type="button"
                onClick={() => {
                  onCloseContextMenu();
                  onGroupSelection();
                }}
                className={MENU_ITEM_CLS}
              >
                <Group className="w-3.5 h-3.5 text-[#2563EB]" />
                <span>Group Selection</span>
              </button>
            )}
            {hasGroupedSelection && (
              <button
                type="button"
                onClick={() => {
                  onCloseContextMenu();
                  onUngroupSelection();
                }}
                className={MENU_ITEM_CLS}
              >
                <Ungroup className="w-3.5 h-3.5 text-[#64748B]" />
                <span>Ungroup</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onCloseContextMenu();
                onCopyStyle();
              }}
              className={MENU_ITEM_CLS}
            >
              <ClipboardCopy className="w-3.5 h-3.5 text-[#64748B]" />
              <span>Copy Material</span>
            </button>
            {copiedStyle && (
              <button
                type="button"
                onClick={() => {
                  onCloseContextMenu();
                  onPasteStyle();
                }}
                className={MENU_ITEM_CLS}
              >
                <ClipboardPaste className="w-3.5 h-3.5 text-[#2563EB]" />
                <span>Paste Material</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onCloseContextMenu();
                onToggleLock(target.id, !target.locked);
              }}
              className={MENU_ITEM_CLS}
            >
              {target.locked ? (
                <LockOpen className="w-3.5 h-3.5 text-[#64748B]" />
              ) : (
                <Lock className="w-3.5 h-3.5 text-[#64748B]" />
              )}
              <span>{target.locked ? 'Unlock' : 'Lock'}</span>
            </button>
            <div className="my-1 border-t border-black/[0.06] dark:border-white/[0.07]" />
            <button
              type="button"
              onClick={() => {
                onCloseContextMenu();
                onDeleteSelected();
              }}
              className={`${MENU_ITEM_CLS} text-rose-600 dark:text-rose-400`}
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete</span>
            </button>
          </>
        ) : null
      ) : (
        <>
          <button
            type="button"
            onClick={() => {
              onCloseContextMenu();
              onAddText();
            }}
            className={MENU_ITEM_CLS}
          >
            <Type className="w-3.5 h-3.5 text-[#2563EB]" />
            <span>Add 3D Text</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onCloseContextMenu();
              onTriggerPhotoUpload();
            }}
            className={MENU_ITEM_CLS}
          >
            <ImagePlus className="w-3.5 h-3.5 text-[#2563EB]" />
            <span>Add 3D Photo</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onCloseContextMenu();
              onAddLabelBadge();
            }}
            className={MENU_ITEM_CLS}
          >
            <Tag className="w-3.5 h-3.5 text-[#64748B]" />
            <span>Add 3D Label Badge</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onCloseContextMenu();
              onAddShape('box');
            }}
            className={MENU_ITEM_CLS}
          >
            <Box className="w-3.5 h-3.5 text-[#64748B]" />
            <span>Add Rounded Cube</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onCloseContextMenu();
              onAddShape('sphere');
            }}
            className={MENU_ITEM_CLS}
          >
            <Circle className="w-3.5 h-3.5 text-[#64748B]" />
            <span>Add Sphere</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onCloseContextMenu();
              onTriggerSvgUpload();
            }}
            className={MENU_ITEM_CLS}
          >
            <Upload className="w-3.5 h-3.5 text-[#2563EB]" />
            <span>Import .SVG Logo</span>
          </button>
          <div className="my-1 border-t border-black/[0.06] dark:border-white/[0.07]" />
          <button
            type="button"
            onClick={() => {
              onCloseContextMenu();
              onFocusObject(null);
            }}
            className={MENU_ITEM_CLS}
          >
            <Focus className="w-3.5 h-3.5 text-[#64748B]" />
            <span>Frame All Objects</span>
          </button>
        </>
      )}
    </div>,
    document.body
  );
};
