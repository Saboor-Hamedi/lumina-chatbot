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
      className={`group w-full text-left rounded-[10px] p-1.5 transition-all cursor-pointer ${
        active
          ? 'bg-[#2563EB]/[0.09] dark:bg-[#3B82F6]/[0.16] ring-1.5 ring-[#2563EB] dark:ring-[#60A5FA]'
          : 'hover:bg-black/[0.04] dark:hover:bg-white/[0.05]'
      }`}
    >
      {/* Live visual mini-slide preview */}
      <div
        className="relative w-full aspect-video rounded-[7px] overflow-hidden border p-2.5 flex flex-col justify-between"
        style={{
          background: `linear-gradient(135deg, ${tpl.bg} 0%, ${tpl.bgSecondary} 100%)`,
          borderColor: tpl.surfaceBorder,
        }}
      >
        <div className="flex items-center justify-between">
          <span
            className="w-6 h-[2.5px] rounded-full"
            style={{ backgroundColor: tpl.accent }}
          />
          {active && (
            <span
              className="w-4 h-4 rounded-full flex items-center justify-center"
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
          <div className="flex items-center gap-1.5">
            <div
              className="h-1.5 rounded-full w-10"
              style={{ backgroundColor: tpl.accent, opacity: 0.9 }}
            />
            <div
              className="h-1.5 rounded-full flex-1"
              style={{ backgroundColor: tpl.mutedColor, opacity: 0.35 }}
            />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-1 pt-0.5">
          <div
            className="h-3 rounded-[3px]"
            style={{ backgroundColor: tpl.surface, border: `1px solid ${tpl.surfaceBorder}` }}
          />
          <div
            className="h-3 rounded-[3px]"
            style={{ backgroundColor: tpl.surface, border: `1px solid ${tpl.surfaceBorder}` }}
          />
          <div
            className="h-3 rounded-[3px]"
            style={{ backgroundColor: tpl.surface, border: `1px solid ${tpl.surfaceBorder}` }}
          />
        </div>
      </div>

      <div className="mt-1.5 px-0.5 flex items-baseline justify-between gap-2">
        <span className="text-[11.5px] font-semibold text-[#181B20] dark:text-[#ECEFF4] truncate">
          {tpl.name}
        </span>
        <span className="text-[10px] text-[#64748B] dark:text-[#8E95A5] shrink-0">
          {tpl.category}
        </span>
      </div>
      <div className="px-0.5 text-[10.5px] text-[#64748B] dark:text-[#8E95A5] truncate">
        {tpl.tagline}
      </div>
    </button>
  );
}

/**
 * Right panel displaying all 20 curated presentation templates with
 * category filtering and instant 1-click deck restyling.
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
      className="w-[272px] shrink-0 h-full flex flex-col border-l border-black/[0.07] dark:border-white/[0.08] bg-[#F8FAFC] dark:bg-[#141821]"
      aria-label="Presentation templates"
    >
      <div className="px-3.5 py-2.5 border-b border-black/[0.06] dark:border-white/[0.07]">
        <div className="flex items-center justify-between mb-2">
          <div className="text-[12px] font-semibold text-[#181B20] dark:text-[#ECEFF4]">
            Templates
            <span className="text-[#64748B] dark:text-[#8E95A5] font-normal tabular-nums ml-1.5">
              · {SLIDE_TEMPLATES.length}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
          {SLIDE_TEMPLATE_CATEGORIES.map((cat) => {
            const active = category === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`px-2 py-1 rounded-[6px] text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#2563EB] text-white'
                    : 'text-[#525A69] dark:text-[#94A3B8] hover:bg-black/[0.05] dark:hover:bg-white/[0.07]'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-2.5 py-2.5 space-y-2">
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
