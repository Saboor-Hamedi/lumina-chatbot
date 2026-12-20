import { SLIDE_TEMPLATES } from '../data/slideTemplates';
import type { SlideTemplateId, SlideTemplateSpec } from '../slideTypes';
import { TemplateThumbnailPreview } from './TemplateThumbnailPreview';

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
      <TemplateThumbnailPreview tpl={tpl} size="card" active={active} />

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
