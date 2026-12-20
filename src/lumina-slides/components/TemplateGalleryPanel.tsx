import { Check } from 'lucide-react';
import { SLIDE_TEMPLATES } from '../data/slideTemplates';
import type { SlideTemplateId, SlideTemplateSpec } from '../slideTypes';

interface TemplateGalleryPanelProps {
  activeTemplateId: SlideTemplateId;
  onSelectTemplate: (templateId: SlideTemplateId) => void;
}

function TemplateMiniCard({
  tpl,
  active,
  onClick,
}: {
  tpl: SlideTemplateSpec;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`group w-full text-left rounded-[9px] p-1 transition-all cursor-pointer ${
        active
          ? 'bg-[#2563EB]/[0.09] dark:bg-[#3B82F6]/[0.16] ring-1.5 ring-[#2563EB] dark:ring-[#60A5FA]'
          : 'hover:bg-black/[0.035] dark:hover:bg-white/[0.04]'
      }`}
    >
      <div
        className="relative w-full aspect-video rounded-[7px] overflow-hidden border p-2.5 flex flex-col justify-between shadow-[0_1px_4px_rgba(15,23,42,0.06)] group-hover:shadow-[0_4px_12px_rgba(15,23,42,0.12)] transition-shadow"
        style={{
          background: `linear-gradient(135deg, ${tpl.bg} 0%, ${tpl.bgSecondary} 100%)`,
          borderColor: tpl.surfaceBorder,
        }}
      >
        <div className="flex items-center justify-between">
          <span className="w-6 h-[2.5px] rounded-full" style={{ backgroundColor: tpl.accent }} />
          {active && (
            <span
              className="w-4 h-4 rounded-full flex items-center justify-center shadow-xs"
              style={{ backgroundColor: tpl.accent, color: tpl.accentText }}
            >
              <Check className="w-2.5 h-2.5" strokeWidth={2.75} />
            </span>
          )}
        </div>

        <div className="space-y-1">
          <div
            className="text-[11px] font-bold leading-tight truncate"
            style={{ color: tpl.titleColor, fontFamily: tpl.displayFont }}
          >
            {tpl.name}
          </div>
          <div className="flex items-center gap-1">
            <div className="h-1 rounded-full w-9" style={{ backgroundColor: tpl.accent, opacity: 0.92 }} />
            <div className="h-1 rounded-full flex-1" style={{ backgroundColor: tpl.mutedColor, opacity: 0.35 }} />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-1">
          <div
            className="h-2.5 rounded-[3px]"
            style={{ backgroundColor: tpl.surface, border: `1px solid ${tpl.surfaceBorder}` }}
          />
          <div
            className="h-2.5 rounded-[3px]"
            style={{ backgroundColor: tpl.surface, border: `1px solid ${tpl.surfaceBorder}` }}
          />
          <div
            className="h-2.5 rounded-[3px]"
            style={{ backgroundColor: tpl.surface, border: `1px solid ${tpl.surfaceBorder}` }}
          />
        </div>
      </div>

      <div className="mt-1.5 px-1 flex items-center justify-between gap-1.5">
        <span className="text-[11.5px] font-medium text-[#181B20] dark:text-[#ECEFF4] truncate">
          {tpl.name}
        </span>
        <span className="flex items-center gap-0.5 shrink-0" aria-hidden="true">
          <span
            className="w-2 h-2 rounded-full border border-black/10 dark:border-white/15"
            style={{ backgroundColor: tpl.bg }}
          />
          <span
            className="w-2 h-2 rounded-full border border-black/10 dark:border-white/15"
            style={{ backgroundColor: tpl.accent }}
          />
        </span>
      </div>
    </button>
  );
}

/**
 * Clean right panel showcasing all presentation templates with zero
 * category clutter and instant 1-click deck restyling.
 */
export function TemplateGalleryPanel({
  activeTemplateId,
  onSelectTemplate,
}: TemplateGalleryPanelProps) {
  return (
    <aside
      className="w-[228px] shrink-0 h-full flex flex-col border-l border-black/[0.06] dark:border-white/[0.07] bg-[#F7F9FC] dark:bg-[#12161F]"
      aria-label="Presentation templates"
    >
      <div className="px-3 py-2.5 border-b border-black/[0.05] dark:border-white/[0.06]">
        <div className="text-[11.5px] font-medium text-[#525A69] dark:text-[#94A3B8] tabular-nums">
          Templates · {SLIDE_TEMPLATES.length}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto island-scroll px-2 py-2.5 space-y-2.5">
        {SLIDE_TEMPLATES.map((tpl) => (
          <TemplateMiniCard
            key={tpl.id}
            tpl={tpl}
            active={tpl.id === activeTemplateId}
            onClick={() => onSelectTemplate(tpl.id)}
          />
        ))}
      </div>
    </aside>
  );
}
