/**
 * useSlideDeckExports
 * Centralizes cross-platform PDF, PPTX, DOCX, XLSX, Study Handout, and JSON import/export handlers with progress feedback.
 *
 * Module guideline: Keep this file focused and strictly under 700 lines of code
 * (comments excluded). Split into a sibling module if it grows.
 */

import { useState, type ChangeEvent } from 'react';
import {
  sanitizeSlideDeck,
  type SlideDeckDocument,
} from '../slideTypes';
import {
  exportSlideDeckToJson,
  exportSlideDeckToPdf,
} from '../utils/slidePdfExporter';
import { exportSlideDeckToPptx } from '../utils/slidePptxExporter';
import { exportSlideDeckToDocx } from '../utils/slideDocxExporter';
import { exportSlideDeckToXlsx } from '../utils/slideSpreadsheetUtils';
import { exportSlideHandoutPdf } from '../utils/slideHandoutExporter';

interface UseSlideDeckExportsOptions {
  deck: SlideDeckDocument;
  commitDeck: (next: SlideDeckDocument, pushUndo?: boolean) => void;
  setActiveIndex: (index: number) => void;
  setLastAgentSummary: (summary: string | null) => void;
  setShowExportMenu: (open: boolean) => void;
  setShowMoreMenu: (open: boolean) => void;
  onNotify?: (title: string, message: string, type?: 'success' | 'error' | 'info') => void;
}

export function useSlideDeckExports({
  deck,
  commitDeck,
  setActiveIndex,
  setLastAgentSummary,
  setShowExportMenu,
  setShowMoreMenu,
  onNotify,
}: UseSlideDeckExportsOptions) {
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState('');

  const handleExportPdf = async () => {
    if (isExporting) return;
    setIsExporting(true);
    setShowExportMenu(false);
    setShowMoreMenu(false);
    try {
      const result = await exportSlideDeckToPdf(deck, (cur, total) => setExportProgress(`PDF ${cur}/${total}`));
      if (result.canceled) return;
      onNotify?.(
        'PDF exported',
        result.path ? `Saved to ${result.path}` : `${deck.title} (${deck.slides.length} slides) saved as 16:9 PDF.`,
        'success'
      );
    } catch (err) {
      onNotify?.(
        'PDF export failed',
        err instanceof Error ? err.message : 'Unable to export presentation PDF.',
        'error'
      );
    } finally {
      setIsExporting(false);
      setExportProgress('');
    }
  };

  const handleExportPptx = async () => {
    if (isExporting) return;
    setIsExporting(true);
    setShowExportMenu(false);
    setShowMoreMenu(false);
    try {
      const result = await exportSlideDeckToPptx(deck, (cur, total) => setExportProgress(`PPTX ${cur}/${total}`));
      if (result.canceled) return;
      onNotify?.(
        'PowerPoint exported',
        result.path ? `Saved to ${result.path}` : `${deck.title} (${deck.slides.length} editable slides) saved as .pptx.`,
        'success'
      );
    } catch (err) {
      onNotify?.(
        'PowerPoint export failed',
        err instanceof Error ? err.message : 'Unable to export .pptx file.',
        'error'
      );
    } finally {
      setIsExporting(false);
      setExportProgress('');
    }
  };

  const handleExportDocx = async () => {
    if (isExporting) return;
    setIsExporting(true);
    setShowExportMenu(false);
    setShowMoreMenu(false);
    try {
      await exportSlideDeckToDocx(deck, (cur, total) => setExportProgress(`DOCX ${cur}/${total}`));
      onNotify?.(
        'Word document exported',
        `${deck.title} (${deck.slides.length} sections) saved as .docx.`,
        'success'
      );
    } catch (err) {
      onNotify?.(
        'Word export failed',
        err instanceof Error ? err.message : 'Unable to export .docx file.',
        'error'
      );
    } finally {
      setIsExporting(false);
      setExportProgress('');
    }
  };

  const handleExportXlsx = async () => {
    if (isExporting) return;
    setIsExporting(true);
    setShowExportMenu(false);
    setShowMoreMenu(false);
    setExportProgress('XLSX');
    try {
      await exportSlideDeckToXlsx(deck);
      onNotify?.(
        'Excel workbook exported',
        `${deck.title} saved as .xlsx with structured data sheets.`,
        'success'
      );
    } catch (err) {
      onNotify?.(
        'Excel export failed',
        err instanceof Error ? err.message : 'Unable to export .xlsx workbook.',
        'error'
      );
    } finally {
      setIsExporting(false);
      setExportProgress('');
    }
  };

  const handleExportHandout = async () => {
    if (isExporting) return;
    setIsExporting(true);
    setShowExportMenu(false);
    setShowMoreMenu(false);
    try {
      await exportSlideHandoutPdf(deck, (cur, total) => setExportProgress(`Handout ${cur}/${total}`));
      onNotify?.(
        'Study handout exported',
        `${deck.title} saved as printable 2-slides-per-page A4 handout PDF.`,
        'success'
      );
    } catch (err) {
      onNotify?.(
        'Handout export failed',
        err instanceof Error ? err.message : 'Unable to export study handout PDF.',
        'error'
      );
    } finally {
      setIsExporting(false);
      setExportProgress('');
    }
  };

  const handleImportJson = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result ?? '{}'));
        const loaded = sanitizeSlideDeck(parsed, file.name.replace(/\.json$/i, ''));
        commitDeck(loaded);
        setActiveIndex(0);
        onNotify?.('Deck imported', `Loaded "${loaded.title}" (${loaded.slides.length} slides).`, 'success');
      } catch {
        onNotify?.('Invalid deck file', 'Select a valid .lumina-slides.json presentation file.', 'error');
      }
    };
    reader.readAsText(file);
  };

  return {
    isExporting,
    exportProgress,
    handleExportPdf,
    handleExportPptx,
    handleExportDocx,
    handleExportXlsx,
    handleExportHandout,
    handleImportJson,
  };
}
