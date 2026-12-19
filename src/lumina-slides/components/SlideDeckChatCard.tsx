import { useState } from 'react';
import { Download, ExternalLink, FileText, Loader2 } from 'lucide-react';
import { getSlideTemplate } from '../data/slideTemplates';
import type { SlideDeckDocument } from '../slideTypes';
import { exportSlideDeckToPdf } from '../utils/slidePdfExporter';
import { SlideCanvas } from './SlideCanvas';

interface SlideDeckChatCardProps {
  deck: SlideDeckDocument;
  onOpenStudio: (deck: SlideDeckDocument) => void;
}

/**
 * Interactive presentation / PDF card rendered inside Chat responses whenever
 * Lumina Agent generates a slide deck. Clicking opens the full Slide Studio
 * workspace cleanly over the chat, or exports the multi-page PDF directly.
 */
export function SlideDeckChatCard({ deck, onOpenStudio }: SlideDeckChatCardProps) {
  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState('');
  const tpl = getSlideTemplate(deck.templateId);
  const previewSlides = deck.slides.slice(0, 3);

  const handleDirectPdf = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      await exportSlideDeckToPdf(deck, (cur, total) => setProgress(`${cur}/${total}`));
    } finally {
      setExporting(false);
      setProgress('');
    }
  };

  return (
    <div className="rounded-[12px] border border-black/[0.08] dark:border-white/[0.1] bg-white dark:bg-[#171B26] overflow-hidden">
      <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.06] dark:border-white/[0.07]">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-[8px] bg-[#2563EB]/10 dark:bg-[#3B82F6]/15 text-[#2563EB] dark:text-[#60A5FA] flex items-center justify-center shrink-0">
            <FileText className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-[13.5px] font-semibold text-[#181B20] dark:text-[#F8FAFC] truncate">
              {deck.title}
            </div>
            <div className="text-[11.5px] text-[#64748B] dark:text-[#94A3B8] tabular-nums">
              {deck.slides.length} slides · {tpl.name} · 16:9 PDF Ready
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={exporting}
            onClick={() => void handleDirectPdf()}
            className="h-8 px-3 rounded-[8px] border border-black/[0.1] dark:border-white/[0.12] text-[12px] font-medium text-[#181B20] dark:text-[#ECEFF4] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {exporting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span className="tabular-nums">PDF {progress}</span>
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5" />
                <span>Download PDF</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => onOpenStudio(deck)}
            className="h-8 px-3.5 rounded-[8px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[12px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Open Slide Studio</span>
          </button>
        </div>
      </div>

      {/* Live preview strip of the first 3 slides */}
      <button
        type="button"
        onClick={() => onOpenStudio(deck)}
        className="w-full text-left p-3 bg-[#F8FAFC] dark:bg-[#121620] hover:bg-[#F1F5F9] dark:hover:bg-[#151A26] transition-colors cursor-pointer block"
      >
        <div className="grid grid-cols-3 gap-2.5">
          {previewSlides.map((slide, idx) => (
            <div
              key={slide.id}
              className="rounded-[7px] overflow-hidden border border-black/[0.08] dark:border-white/[0.09] shadow-xs pointer-events-none"
            >
              <SlideCanvas
                slide={slide}
                deckTitle={deck.title}
                deckAuthor={deck.author}
                deckUpdatedAt={deck.updatedAt}
                templateId={deck.templateId}
                slideIndex={idx}
                totalSlides={deck.slides.length}
              />
            </div>
          ))}
        </div>
        <div className="mt-2 flex items-center justify-between text-[11px] text-[#64748B] dark:text-[#8E95A5]">
          <span>Click to edit slides, switch between 20 templates, or update any slide with AI</span>
          {deck.slides.length > 3 && (
            <span className="tabular-nums font-medium">+{deck.slides.length - 3} more slides</span>
          )}
        </div>
      </button>
    </div>
  );
}
