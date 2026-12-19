import { useState, type MouseEvent } from 'react';
import { ArrowUpRight, Download, FileText, Loader2 } from 'lucide-react';
import { getSlideTemplate } from '../data/slideTemplates';
import type { SlideDeckDocument } from '../slideTypes';
import { exportSlideDeckToPdf } from '../utils/slidePdfExporter';
import { SlideCanvas } from './SlideCanvas';

interface SlideDeckChatCardProps {
  deck: SlideDeckDocument;
  onOpenStudio: (deck: SlideDeckDocument) => void;
}

/**
 * Clean, clickable PDF presentation document card rendered inside Chat responses.
 * Clicking anywhere on the PDF opens it immediately in the full-screen Slide Studio
 * modal over Chat, or exports the multi-page PDF directly in 1 click.
 */
export function SlideDeckChatCard({ deck, onOpenStudio }: SlideDeckChatCardProps) {
  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState('');
  const tpl = getSlideTemplate(deck.templateId);
  const previewSlides = deck.slides.slice(0, 3);

  const handleDirectPdf = async (e: MouseEvent) => {
    e.stopPropagation();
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
    <div
      role="button"
      tabIndex={0}
      onClick={() => onOpenStudio(deck)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpenStudio(deck);
        }
      }}
      className="group rounded-[12px] border border-black/[0.08] dark:border-white/[0.1] bg-white dark:bg-[#171B26] hover:border-[#2563EB]/45 dark:hover:border-[#60A5FA]/45 transition-colors overflow-hidden cursor-pointer"
    >
      <div className="px-3.5 py-3 flex items-center justify-between gap-3 border-b border-black/[0.06] dark:border-white/[0.07]">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-[9px] bg-rose-500/10 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 flex flex-col items-center justify-center shrink-0">
            <FileText className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-[13.5px] font-semibold text-[#181B20] dark:text-[#F8FAFC] truncate flex items-center gap-1.5">
              <span className="truncate">{deck.title}</span>
              <ArrowUpRight className="w-3.5 h-3.5 text-[#64748B] group-hover:text-[#2563EB] dark:group-hover:text-[#60A5FA] transition-colors shrink-0" />
            </div>
            <div className="text-[11.5px] text-[#64748B] dark:text-[#94A3B8] tabular-nums">
              PDF · {deck.slides.length} slides · {tpl.name}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={exporting}
            onClick={(e) => void handleDirectPdf(e)}
            className="h-8 px-3 rounded-[8px] border border-black/[0.09] dark:border-white/[0.11] text-[12px] font-medium text-[#181B20] dark:text-[#ECEFF4] hover:bg-black/[0.045] dark:hover:bg-white/[0.06] inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {exporting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span className="tabular-nums">{progress}</span>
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
            onClick={(e) => {
              e.stopPropagation();
              onOpenStudio(deck);
            }}
            className="h-8 px-3 rounded-[8px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[12px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>Open Slides</span>
          </button>
        </div>
      </div>

      {/* Live preview strip of the first 3 slides */}
      <div className="p-3 bg-[#F7F9FC] dark:bg-[#121620]">
        <div className="grid grid-cols-3 gap-2.5">
          {previewSlides.map((slide, idx) => (
            <div
              key={slide.id}
              className="rounded-[6px] overflow-hidden border border-black/[0.08] dark:border-white/[0.09] pointer-events-none"
            >
              <SlideCanvas
                slide={slide}
                deckTitle={deck.title}
                deckAuthor={deck.author}
                deckUpdatedAt={deck.updatedAt}
                templateId={deck.templateId}
                brand={deck.brand}
                slideIndex={idx}
                totalSlides={deck.slides.length}
              />
            </div>
          ))}
        </div>
        {deck.slides.length > 3 && (
          <div className="mt-2 flex items-center justify-between text-[11px] text-[#64748B] dark:text-[#8E95A5]">
            <span>Click to open in Slides Studio</span>
            <span className="tabular-nums font-medium">+{deck.slides.length - 3} more slides</span>
          </div>
        )}
      </div>
    </div>
  );
}
