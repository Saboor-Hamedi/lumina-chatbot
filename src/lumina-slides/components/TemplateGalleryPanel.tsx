import { useMemo, useState } from 'react';
import { Check } from 'lucide-react';
import { SLIDE_TEMPLATES, SLIDE_TEMPLATE_CATEGORIES } from '../data/slideTemplates';
import type { SlideTemplateCategory, SlideTemplateId, SlideTemplateSpec } from '../slideTypes';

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
      className={`group w-full text-left rounded-[8px] p-1 transition-all cursor-pointer ${
        active
          ? 'bg-[#2563EB]/[0.08] dark:bg-[#3B82F6]/[0.15] ring-1.5 ring-[#2563EB] dark:ring-[#60A5FA]'
          : 'hover:bg-black/[0.035] dark:hover:bg-white/[0.04]'
      }`}
    >
      <div
        className="relative w-full aspect-video rounded-[6px] overflow-hidden border p-2.5 flex flex-col justify-between"
        style={{
          background: `linear-gradient(135deg, ${tpl.bg} 0%, ${tpl.bgSecondary} 100%)`,
          borderColor: tpl.surfaceBorder,
        }}
      >
        <div className="flex items-center justify-between">
          <span className="w-5 h-[2px] rounded-full" style={{ backgroundColor: tpl.accent }} />
          {active && (
            <span
              className="w-3.5 h-3.5 rounded-full flex items-center justify-center"
              style={{ backgroundColor: tpl.accent, color: tpl.accentText }}
            >
              <Check className="w-2.5 h-2.5" strokeWidth={2.75} />
            </span>
          )}
        </div>

        <div className="space-y-1">
          <div
            className="text-[10.5px] font-bold leading-tight truncate"
            style={{ color: tpl.titleColor, fontFamily: tpl.displayFont }}
          >
            {tpl.name}
          </div>
          <div className="flex items-center gap-1">
            <div className="h-1 rounded-full w-8" style={{ backgroundColor: tpl.accent, opacity: 0.9 }} />
            <div className="h-1 rounded-full flex-1" style={{ backgroundColor: tpl.mutedColor, opacity: 0.35 }} />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-1">
          <div
            className="h-2.5 rounded-[2.5px]"
            style={{ backgroundColor: tpl.surface, border: `1px solid ${tpl.surfaceBorder}` }}
          />
          <div
            className="h-2.5 rounded-[2.5px]"
            style={{ backgroundColor: tpl.surface, border: `1px solid ${tpl.surfaceBorder}` }}
          />
          <div
            className="h-2.5 rounded-[2.5px]"
            style={{ backgroundColor: tpl.surface, border: `1px solid ${tpl.surfaceBorder}` }}
          />
        </div>
      </div>

      <div className="mt-1 px-0.5 flex items-center justify-between gap-1.5">
        <span className="text-[11px] font-medium text-[#181B20] dark:text-[#ECEFF4] truncate">
          {tpl.name}
        </span>
        <span className="text-[9.5px] text-[#7A8291] dark:text-[#7D8596] shrink-0">
          {tpl.category}
        </span>
      </div>
    </button>
  );
}

/**
 * Slim right panel displaying 20 visual presentation templates with
 * compact category filtering and instant 1-click deck restyling.
 */
export function TemplateGalleryPanel({
  activeTemplateId,
  onSelectTemplate,
}: TemplateGalleryPanelProps) {
  const [category, setCategory] = useState<'All' | SlideTemplateCategory>('All');

  const visibleTemplates = useMemo(
    () =>
      category === 'All'
        ? SLIDE_TEMPLATES
        : SLIDE_TEMPLATES.filter((t) => t.category === category),
    [category]
  );

  return (
    <aside
      className="w-[228px] shrink-0 h-full flex flex-col border-l border-black/[0.06] dark:border-white/[0.07] bg-[#F7F9FC] dark:bg-[#12161F]"
      aria-label="Presentation templates"
    >
      <div className="px-3 pt-2.5 pb-2 border-b border-black/[0.05] dark:border-white/[0.06] space-y-2">
        <div className="text-[11.5px] font-medium text-[#525A69] dark:text-[#94A3B8] tabular-nums">
          Templates · {SLIDE_TEMPLATES.length}
        </div>

        <div className="flex items-center gap-0.5 overflow-x-auto pb-0.5">
          {SLIDE_TEMPLATE_CATEGORIES.map((cat) => {
            const active = category === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`px-2 py-0.5 rounded-[5px] text-[10.5px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#2563EB] text-white'
                    : 'text-[#64748B] dark:text-[#8E95A5] hover:bg-black/[0.05] dark:hover:bg-white/[0.07]'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-2 py-2.5 space-y-2">
        {visibleTemplates.map((tpl) => (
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
