/**
 * SlideWorkspaceModals
 * Renders the studio overlay modals: presentation player, deck generator, vault snapshots, brand kit, master theme, media picker, study mode, and AI coach review.
 *
 * Module guideline: Keep this file focused and strictly under 700 lines of code
 * (comments excluded). Split into a sibling module if it grows.
 */

import type { Dispatch, SetStateAction } from 'react';
import type { AIProviderId } from '../../types/lumina';
import {
  createStarterSlideDeck,
  sanitizeSlideDeck,
  type SlideBrandKit,
  type SlideDeckDocument,
  type SlideItem,
  type SlideMasterTheme,
  type SlideOutlineItem,
  type SlideTemplateId,
  type SlideTransitionId,
  type SlideAgentScope,
} from '../slideTypes';
import { resolveSlideTemplate } from '../data/slideTemplates';
import { SlidePresentModal } from './SlidePresentModal';
import { SlideGenerateModal } from './SlideGenerateModal';
import { SlideVaultModal } from './SlideVaultModal';
import { SlideBrandModal } from './SlideBrandModal';
import { SlideMasterModal } from './SlideMasterModal';
import { SlideMediaPickerModal } from './SlideMediaPickerModal';
import { SlideStudyModal } from './SlideStudyModal';
import { SlideReviewModal } from './SlideReviewModal';

interface SlideWorkspaceModalsProps {
  deck: SlideDeckDocument;
  activeSlide: SlideItem;
  safeIndex: number;
  activeProvider?: AIProviderId;
  activeModel?: string;
  isAgentBusy: boolean;
  isGeneratingImage: boolean;
  isPresenting: boolean;
  generateModalState: { open: boolean; mode: 'prompt' | 'import' };
  showVaultModal: boolean;
  showBrandModal: boolean;
  showMasterModal: boolean;
  showMediaModal: boolean;
  showStudyModal: boolean;
  showReviewModal: boolean;
  setActiveIndex: (index: number) => void;
  setStudioView: (view: 'slides' | 'document') => void;
  setIsPresenting: (open: boolean) => void;
  setGenerateModalState: Dispatch<SetStateAction<{ open: boolean; mode: 'prompt' | 'import' }>>;
  setShowVaultModal: (open: boolean) => void;
  setShowBrandModal: (open: boolean) => void;
  setShowMasterModal: (open: boolean) => void;
  setShowMediaModal: (open: boolean) => void;
  setShowStudyModal: (open: boolean) => void;
  setShowReviewModal: (open: boolean) => void;
  setLastAgentSummary: (summary: string | null) => void;
  commitDeck: (next: SlideDeckDocument, pushUndo?: boolean) => void;
  handleChangeTransition: (transition: SlideTransitionId) => void;
  handleGenerateNewDeck: (params: {
    prompt: string;
    slideCount: number;
    templateId: SlideTemplateId;
    outline?: SlideOutlineItem[];
  }) => Promise<void>;
  handleImportExternalPresentation: (params: {
    fileName: string;
    contentBase64?: string;
    rawText?: string;
    templateId: SlideTemplateId;
    restyleWithAi: boolean;
  }) => Promise<void>;
  handleSaveSnapshot: (label: string) => Promise<void>;
  handleSaveBrandKit: (brand: SlideBrandKit | undefined) => void;
  handleSaveMaster: (master: SlideMasterTheme | undefined) => void;
  handleUpdateActiveSlide: (patch: Partial<SlideItem>, pushUndo?: boolean) => void;
  handleGenerateAiSlideImage: (promptOverride?: string, positionOverride?: SlideItem['image'] extends infer T ? T extends { position?: infer P } ? P : undefined : undefined) => Promise<void>;
  handleUploadImageFile: (file: File) => Promise<void>;
  handleAgentUpdate: (
    instruction: string,
    scope: SlideAgentScope,
    targetIndexOverride?: number,
    range?: { start: number; end: number }
  ) => Promise<void>;
}

export function SlideWorkspaceModals({
  deck,
  activeSlide,
  safeIndex,
  activeProvider,
  activeModel,
  isAgentBusy,
  isGeneratingImage,
  isPresenting,
  generateModalState,
  showVaultModal,
  showBrandModal,
  showMasterModal,
  showMediaModal,
  showStudyModal,
  showReviewModal,
  setActiveIndex,
  setStudioView,
  setIsPresenting,
  setGenerateModalState,
  setShowVaultModal,
  setShowBrandModal,
  setShowMasterModal,
  setShowMediaModal,
  setShowStudyModal,
  setShowReviewModal,
  setLastAgentSummary,
  commitDeck,
  handleChangeTransition,
  handleGenerateNewDeck,
  handleImportExternalPresentation,
  handleSaveSnapshot,
  handleSaveBrandKit,
  handleSaveMaster,
  handleUpdateActiveSlide,
  handleGenerateAiSlideImage,
  handleUploadImageFile,
  handleAgentUpdate,
}: SlideWorkspaceModalsProps) {
  return (
    <>
      {isPresenting && (
        <SlidePresentModal
          deck={deck}
          activeIndex={safeIndex}
          activeProvider={activeProvider}
          onChangeIndex={setActiveIndex}
          onChangeTransition={handleChangeTransition}
          onClose={() => setIsPresenting(false)}
        />
      )}

      {generateModalState.open && (
        <SlideGenerateModal
          initialTemplateId={deck.templateId}
          initialMode={generateModalState.mode}
          isBusy={isAgentBusy}
          activeProvider={activeProvider}
          activeModel={activeModel}
          onGenerate={handleGenerateNewDeck}
          onImportFile={handleImportExternalPresentation}
          onClose={() => setGenerateModalState((s) => ({ ...s, open: false }))}
        />
      )}

      {showVaultModal && (
        <SlideVaultModal
          currentDeck={deck}
          onSelectDeck={(loaded) => {
            commitDeck(sanitizeSlideDeck(loaded, loaded.title));
            setStudioView(loaded.outputFormat === 'docx' ? 'document' : 'slides');
            setActiveIndex(0);
            setLastAgentSummary(`Opened "${loaded.title}".`);
          }}
          onCreateBlankDeck={() => {
            const fresh = createStarterSlideDeck('Untitled Presentation', deck.templateId);
            commitDeck(fresh);
            setStudioView('slides');
            setActiveIndex(0);
            setLastAgentSummary('Started a fresh deck.');
          }}
          onSaveSnapshot={handleSaveSnapshot}
          onClose={() => setShowVaultModal(false)}
        />
      )}

      {showBrandModal && (
        <SlideBrandModal
          brand={deck.brand}
          onSave={handleSaveBrandKit}
          onClose={() => setShowBrandModal(false)}
        />
      )}

      {showMasterModal && (
        <SlideMasterModal
          master={deck.master}
          defaultAccent={resolveSlideTemplate(deck.templateId, deck.brand).accent}
          onSave={handleSaveMaster}
          onClose={() => setShowMasterModal(false)}
        />
      )}

      {showMediaModal && (
        <SlideMediaPickerModal
          slide={activeSlide}
          accentColor={resolveSlideTemplate(deck.templateId, deck.brand, deck.master).accent}
          onUpdateSlide={(patch) => handleUpdateActiveSlide(patch, true)}
          onGenerateAiVisual={handleGenerateAiSlideImage}
          onUploadLocalFile={(file) => void handleUploadImageFile(file)}
          isGeneratingImage={isGeneratingImage}
          onClose={() => setShowMediaModal(false)}
        />
      )}

      {showStudyModal && (
        <SlideStudyModal
          deck={deck}
          onClose={() => setShowStudyModal(false)}
        />
      )}

      {showReviewModal && (
        <SlideReviewModal
          deck={deck}
          activeProvider={activeProvider}
          activeModel={activeModel}
          isBusy={isAgentBusy}
          onFixSlide={async (slideIdx, fixInstruction) => {
            setActiveIndex(slideIdx);
            await handleAgentUpdate(fixInstruction, 'single', slideIdx);
          }}
          onGenerateAllNotes={async () => {
            await handleAgentUpdate(
              'Write concise, natural 2-sentence speaker notes for every slide while preserving all existing slide text and layouts.',
              'all'
            );
          }}
          onSelectSlide={(idx) => {
            setActiveIndex(idx);
            setShowReviewModal(false);
          }}
          onClose={() => setShowReviewModal(false)}
        />
      )}
    </>
  );
}
