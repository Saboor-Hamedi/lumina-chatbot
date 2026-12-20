import { useEffect, useRef, useState, type MouseEvent } from 'react';
import {
  ArrowUpRight,
  ChevronDown,
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
  Presentation,
} from 'lucide-react';
import { getSlideTemplate } from '../data/slideTemplates';
import type { SlideDeckDocument } from '../slideTypes';
import { exportSlideDeckToDocx } from '../utils/slideDocxExporter';
import { exportSlideDeckToPdf } from '../utils/slidePdfExporter';
import { exportSlideDeckToPptx } from '../utils/slidePptxExporter';
import { exportSlideDeckToXlsx } from '../utils/slideSpreadsheetUtils';
import { SlideCanvas } from './SlideCanvas';

interface SlideDeckChatCardProps {
  deck: SlideDeckDocument;
  onOpenStudio: (deck: SlideDeckDocument) => void;
}

type ExportKind = 'pptx' | 'pdf' | 'docx' | 'xlsx';

/**
 * Clean, format-aware document/presentation card rendered inside Chat responses.
 * Automatically adapts to PowerPoint (.pptx), Word (.docx), or PDF based on what
 * the user asked for, with 1-click download in any format and instant Slide Studio access.
 */
export function SlideDeckChatCard({ deck, onOpenStudio }: SlideDeckChatCardProps) {
  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const tpl = getSlideTemplate(deck.templateId);
  const previewSlides = deck.slides.slice(0, 3);

  const primaryFormat: ExportKind =
    deck.outputFormat === 'docx'
      ? 'docx'
      : deck.outputFormat === 'xlsx'
        ? 'xlsx'
        : deck.outputFormat === 'pdf'
          ? 'pdf'
          : 'pptx';

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (ev: globalThis.MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(ev.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [menuOpen]);

  const handleExport = async (kind: ExportKind, e: MouseEvent) => {
    e.stopPropagation();
    setMenuOpen(false);
    if (exporting) return;
    setExporting(true);
    try {
      if (kind === 'pptx') {
        await exportSlideDeckToPptx(deck, (cur, total) => setProgress(`${cur}/${total}`));
      } else if (kind === 'docx') {
        await exportSlideDeckToDocx(deck, (cur, total) => setProgress(`${cur}/${total}`));
      } else if (kind === 'xlsx') {
        await exportSlideDeckToXlsx(deck);
      } else {
        await exportSlideDeckToPdf(deck, (cur, total) => setProgress(`${cur}/${total}`));
      }
    } finally {
      setExporting(false);
      setProgress('');
    }
  };

  const formatMeta =
    primaryFormat === 'docx'
      ? {
          badgeBg: 'bg-blue-500/10 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400',
          subtitle: `Word (.docx) · ${deck.slides.length} sections · ${tpl.name}`,
          downloadLabel: 'Download .docx',
          icon: <FileText className="w-4 h-4" />,
        }
      : primaryFormat === 'xlsx'
        ? {
            badgeBg: 'bg-emerald-500/10 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
            subtitle: `Excel (.xlsx) · ${deck.slides.length} sheets · ${tpl.name}`,
            downloadLabel: 'Download .xlsx',
            icon: <FileSpreadsheet className="w-4 h-4" />,
          }
        : primaryFormat === 'pdf'
          ? {
              badgeBg: 'bg-rose-500/10 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400',
              subtitle: `PDF · ${deck.slides.length} pages · ${tpl.name}`,
              downloadLabel: 'Download PDF',
              icon: <FileText className="w-4 h-4" />,
            }
          : {
              badgeBg: 'bg-amber-500/10 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400',
              subtitle: `PowerPoint (.pptx) · ${deck.slides.length} slides · ${tpl.name}`,
              downloadLabel: 'Download .pptx',
              icon: <Presentation className="w-4 h-4" />,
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
      className="group rounded-[12px] border border-black/[0.08] dark:border-white/[0.1] bg-white dark:bg-[#171B26] hover:border-[#2563EB]/45 dark:hover:border-[#60A5FA]/45 transition-colors cursor-pointer"
    >
      <div className="px-3.5 py-3 flex items-center justify-between gap-3 border-b border-black/[0.06] dark:border-white/[0.07]">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={`w-9 h-9 rounded-[9px] flex flex-col items-center justify-center shrink-0 ${formatMeta.badgeBg}`}
          >
            {formatMeta.icon}
          </div>
          <div className="min-w-0">
            <div className="text-[13.5px] font-semibold text-[#181B20] dark:text-[#F8FAFC] truncate flex items-center gap-1.5">
              <span className="truncate">{deck.title}</span>
              <ArrowUpRight className="w-3.5 h-3.5 text-[#64748B] group-hover:text-[#2563EB] dark:group-hover:text-[#60A5FA] transition-colors shrink-0" />
            </div>
            <div className="text-[11.5px] text-[#64748B] dark:text-[#94A3B8] tabular-nums">
              {formatMeta.subtitle}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {/* Split format download button (.pptx / .pdf / .docx) */}
          <div className="relative inline-flex items-center" ref={menuRef}>
            <button
              type="button"
              disabled={exporting}
              onClick={(e) => void handleExport(primaryFormat, e)}
              className="h-8 pl-3 pr-2 rounded-l-[8px] border border-r-0 border-black/[0.09] dark:border-white/[0.11] text-[12px] font-medium text-[#181B20] dark:text-[#ECEFF4] hover:bg-black/[0.045] dark:hover:bg-white/[0.06] inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {exporting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span className="tabular-nums">{progress}</span>
                </>
              ) : (
                <>
                  <Download className="w-3.5 h-3.5" />
                  <span>{formatMeta.downloadLabel}</span>
                </>
              )}
            </button>
            <button
              type="button"
              disabled={exporting}
              onClick={(e) => {
                e.stopPropagation();
                setMenuOpen((v) => !v);
              }}
              title="Download in another format (.pptx, .pdf, .docx)"
              className="h-8 w-6 rounded-r-[8px] border border-black/[0.09] dark:border-white/[0.11] text-[#64748B] hover:text-[#181B20] dark:hover:text-white hover:bg-black/[0.045] dark:hover:bg-white/[0.06] flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <ChevronDown className="w-3.5 h-3.5" />
            </button>

            {menuOpen && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="absolute right-0 top-9 z-40 w-48 p-1 rounded-[10px] bg-white dark:bg-[#1B202C] border border-black/[0.09] dark:border-white/[0.11] shadow-xl"
              >
                <button
                  type="button"
                  onClick={(e) => void handleExport('pptx', e)}
                  className="w-full px-2.5 py-1.5 rounded-[7px] text-left text-[12px] text-[#181B20] dark:text-[#ECEFF4] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] flex items-center gap-2 cursor-pointer"
                >
                  <Presentation className="w-3.5 h-3.5 text-amber-500" />
                  <span>PowerPoint (.pptx)</span>
                </button>
                <button
                  type="button"
                  onClick={(e) => void handleExport('pdf', e)}
                  className="w-full px-2.5 py-1.5 rounded-[7px] text-left text-[12px] text-[#181B20] dark:text-[#ECEFF4] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] flex items-center gap-2 cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5 text-rose-500" />
                  <span>PDF (16:9)</span>
                </button>
                <button
                  type="button"
                  onClick={(e) => void handleExport('docx', e)}
                  className="w-full px-2.5 py-1.5 rounded-[7px] text-left text-[12px] text-[#181B20] dark:text-[#ECEFF4] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] flex items-center gap-2 cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5 text-blue-500" />
                  <span>Word Document (.docx)</span>
                </button>
                <button
                  type="button"
                  onClick={(e) => void handleExport('xlsx', e)}
                  className="w-full px-2.5 py-1.5 rounded-[7px] text-left text-[12px] text-[#181B20] dark:text-[#ECEFF4] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] flex items-center gap-2 cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Excel Workbook (.xlsx)</span>
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenStudio(deck);
            }}
            className="h-8 px-3 rounded-[8px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[12px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>Open Studio</span>
          </button>
        </div>
      </div>

      {/* Live preview strip of the first 3 slides */}
      <div className="p-3 bg-[#F7F9FC] dark:bg-[#121620] rounded-b-[12px]">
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
                master={deck.master}
                direction={deck.direction}
                slideIndex={idx}
                totalSlides={deck.slides.length}
              />
            </div>
          ))}
        </div>
        {deck.slides.length > 3 && (
          <div className="mt-2 flex items-center justify-between text-[11px] text-[#64748B] dark:text-[#8E95A5]">
            <span>Click to edit in Slide Studio</span>
            <span className="tabular-nums font-medium">+{deck.slides.length - 3} more slides</span>
          </div>
        )}
      </div>
    </div>
  );
}
