import { useState } from 'react';
import { BarChart3, PieChart, Plus, SlidersHorizontal, Trash2, TrendingUp } from 'lucide-react';
import type { SlideChartSpec, SlideChartType, SlideTemplateSpec } from '../slideTypes';

interface SlideChartViewProps {
  chart: SlideChartSpec;
  tpl: SlideTemplateSpec;
  editable?: boolean;
  onChangeChart?: (next: SlideChartSpec) => void;
}

const CHART_TYPE_OPTIONS: Array<{ id: SlideChartType; label: string }> = [
  { id: 'bar', label: 'Bar' },
  { id: 'horizontal-bar', label: 'H-Bar' },
  { id: 'line', label: 'Line' },
  { id: 'donut', label: 'Donut' },
];

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const num = parseInt(full, 16);
  if (!Number.isFinite(num)) return `rgba(59,130,246,${alpha})`;
  return `rgba(${(num >> 16) & 255},${(num >> 8) & 255},${num & 255},${alpha})`;
}

function getSeriesColor(tpl: SlideTemplateSpec, idx: number, explicit?: string): string {
  if (explicit) return explicit;
  const palette = [
    tpl.accent,
    tpl.accentSecondary,
    hexToRgba(tpl.accent, 0.72),
    hexToRgba(tpl.accentSecondary, 0.72),
    hexToRgba(tpl.titleColor, 0.55),
    hexToRgba(tpl.accent, 0.48),
  ];
  return palette[idx % palette.length];
}

function formatVal(value: number, unit?: string): string {
  const formatted = Number.isInteger(value) ? String(value) : value.toFixed(1);
  if (!unit) return formatted;
  if (unit === '$' || unit === '€' || unit === '£') return `${unit}${formatted}`;
  return `${formatted}${unit}`;
}

export function SlideChartView({
  chart,
  tpl,
  editable = false,
  onChangeChart,
}: SlideChartViewProps) {
  const [editorOpen, setEditorOpen] = useState(false);

  const data = chart.data.length > 0 ? chart.data : [{ label: 'Q1', value: 40 }, { label: 'Q2', value: 75 }];
  const maxVal = Math.max(...data.map((d) => Math.max(0, d.value)), 1);
  const totalVal = Math.max(
    data.reduce((sum, d) => sum + Math.max(0, d.value), 0),
    1
  );

  const updateDatum = (idx: number, patch: { label?: string; value?: number }) => {
    if (!onChangeChart) return;
    const next = data.map((d, i) => (i === idx ? { ...d, ...patch } : d));
    onChangeChart({ ...chart, data: next });
  };

  const addDatum = () => {
    if (!onChangeChart || data.length >= 8) return;
    onChangeChart({
      ...chart,
      data: [...data, { label: `Item ${data.length + 1}`, value: Math.round(maxVal * 0.6) }],
    });
  };

  const removeDatum = (idx: number) => {
    if (!onChangeChart || data.length <= 2) return;
    onChangeChart({
      ...chart,
      data: data.filter((_, i) => i !== idx),
    });
  };

  return (
    <div
      className="group/chart relative rounded-xl p-5 flex flex-col h-full min-h-[248px]"
      style={{
        backgroundColor: tpl.surface,
        border: `1px solid ${tpl.surfaceBorder}`,
      }}
    >
      {/* Top row: chart title & inline edit button */}
      <div className="flex items-center justify-between gap-3 mb-2">
        <div className="min-w-0 flex items-center gap-2">
          {chart.type === 'line' ? (
            <TrendingUp className="w-4 h-4 shrink-0" style={{ color: tpl.accent }} />
          ) : chart.type === 'donut' ? (
            <PieChart className="w-4 h-4 shrink-0" style={{ color: tpl.accent }} />
          ) : (
            <BarChart3 className="w-4 h-4 shrink-0" style={{ color: tpl.accent }} />
          )}
          <span
            className="text-[13px] font-semibold truncate"
            style={{ color: tpl.titleColor, fontFamily: tpl.displayFont }}
          >
            {chart.title || 'Data Breakdown'}
          </span>
          {chart.unit && (
            <span className="text-[11px] font-medium" style={{ color: tpl.mutedColor }}>
              ({chart.unit})
            </span>
          )}
        </div>

        {editable && (
          <button
            type="button"
            onClick={() => setEditorOpen((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 h-7 rounded-[7px] text-[11px] font-medium transition-opacity cursor-pointer ${
              editorOpen
                ? 'opacity-100 bg-[#2563EB] text-white'
                : 'opacity-0 group-hover/chart:opacity-100 focus:opacity-100 bg-[#0F131B]/80 text-white border border-white/15'
            }`}
          >
            <SlidersHorizontal className="w-3 h-3" />
            <span>{editorOpen ? 'Done' : 'Edit data'}</span>
          </button>
        )}
      </div>

      {/* Visual SVG Chart Area */}
      <div className="flex-1 min-h-0 flex items-center justify-center">
        {chart.type === 'bar' && (
          <svg viewBox="0 0 760 215" className="w-full h-full max-h-[215px]">
            {[0, 0.25, 0.5, 0.75, 1].map((t, i) => {
              const y = 176 - t * 142;
              return (
                <line
                  key={i}
                  x1="36"
                  y1={y}
                  x2="736"
                  y2={y}
                  stroke={hexToRgba(tpl.titleColor, 0.1)}
                  strokeWidth="1"
                  strokeDasharray={t === 0 ? undefined : '4 4'}
                />
              );
            })}
            {data.map((d, i) => {
              const slotW = 680 / data.length;
              const barW = Math.min(68, Math.max(24, slotW * 0.54));
              const x = 44 + i * slotW + (slotW - barW) / 2;
              const h = Math.max(4, (Math.max(0, d.value) / maxVal) * 142);
              const y = 176 - h;
              const fill = getSeriesColor(tpl, i, d.color);
              return (
                <g key={i}>
                  <rect x={x} y={y} width={barW} height={h} rx="6" fill={fill} />
                  <text
                    x={x + barW / 2}
                    y={y - 8}
                    textAnchor="middle"
                    fill={tpl.titleColor}
                    fontSize="12"
                    fontWeight="700"
                    fontFamily={tpl.bodyFont}
                  >
                    {formatVal(d.value, chart.unit)}
                  </text>
                  <text
                    x={x + barW / 2}
                    y={198}
                    textAnchor="middle"
                    fill={tpl.mutedColor}
                    fontSize="12"
                    fontWeight="500"
                    fontFamily={tpl.bodyFont}
                  >
                    {d.label.slice(0, 14)}
                  </text>
                </g>
              );
            })}
          </svg>
        )}

        {chart.type === 'horizontal-bar' && (
          <div className="w-full space-y-2.5 px-1">
            {data.map((d, i) => {
              const pct = Math.max(4, Math.round((Math.max(0, d.value) / maxVal) * 100));
              const fill = getSeriesColor(tpl, i, d.color);
              return (
                <div key={i} className="grid grid-cols-[120px_1fr_64px] items-center gap-3">
                  <span className="text-[12px] font-medium truncate" style={{ color: tpl.textColor }}>
                    {d.label}
                  </span>
                  <div
                    className="h-5 rounded-[6px] overflow-hidden"
                    style={{ backgroundColor: hexToRgba(tpl.titleColor, 0.08) }}
                  >
                    <div
                      className="h-full rounded-[6px] transition-all"
                      style={{ width: `${pct}%`, backgroundColor: fill }}
                    />
                  </div>
                  <span
                    className="text-[12px] font-bold tabular-nums text-right"
                    style={{ color: tpl.titleColor }}
                  >
                    {formatVal(d.value, chart.unit)}
                  </span>
                </div>
              );
            })}
          </div>
        )}

        {chart.type === 'line' && (
          <svg viewBox="0 0 760 215" className="w-full h-full max-h-[215px]">
            <defs>
              <linearGradient id={`area-${tpl.id}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={tpl.accent} stopOpacity="0.28" />
                <stop offset="100%" stopColor={tpl.accent} stopOpacity="0" />
              </linearGradient>
            </defs>
            {[0, 0.33, 0.66, 1].map((t, i) => {
              const y = 176 - t * 140;
              return (
                <line
                  key={i}
                  x1="44"
                  y1={y}
                  x2="720"
                  y2={y}
                  stroke={hexToRgba(tpl.titleColor, 0.1)}
                  strokeWidth="1"
                  strokeDasharray={t === 0 ? undefined : '4 4'}
                />
              );
            })}
            {(() => {
              const pts = data.map((d, i) => {
                const x =
                  data.length === 1
                    ? 382
                    : 64 + (i / (data.length - 1)) * 636;
                const y = 176 - (Math.max(0, d.value) / maxVal) * 136;
                return { x, y, d };
              });
              const linePath = pts
                .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
                .join(' ');
              const areaPath = `${linePath} L ${pts[pts.length - 1].x.toFixed(1)} 176 L ${pts[0].x.toFixed(
                1
              )} 176 Z`;
              return (
                <>
                  <path d={areaPath} fill={`url(#area-${tpl.id})`} />
                  <path
                    d={linePath}
                    fill="none"
                    stroke={tpl.accent}
                    strokeWidth="3.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  {pts.map((p, i) => (
                    <g key={i}>
                      <circle cx={p.x} cy={p.y} r="5.5" fill={tpl.bg} stroke={tpl.accent} strokeWidth="3" />
                      <text
                        x={p.x}
                        y={p.y - 12}
                        textAnchor="middle"
                        fill={tpl.titleColor}
                        fontSize="12"
                        fontWeight="700"
                        fontFamily={tpl.bodyFont}
                      >
                        {formatVal(p.d.value, chart.unit)}
                      </text>
                      <text
                        x={p.x}
                        y={198}
                        textAnchor="middle"
                        fill={tpl.mutedColor}
                        fontSize="12"
                        fontWeight="500"
                        fontFamily={tpl.bodyFont}
                      >
                        {p.d.label.slice(0, 12)}
                      </text>
                    </g>
                  ))}
                </>
              );
            })()}
          </svg>
        )}

        {chart.type === 'donut' && (
          <div className="w-full flex items-center justify-center gap-10 px-4">
            <svg viewBox="0 0 210 210" className="w-[192px] h-[192px] shrink-0">
              {(() => {
                const r = 72;
                const c = 2 * Math.PI * r;
                let offset = 0;
                return data.map((d, i) => {
                  const frac = Math.max(0, d.value) / totalVal;
                  const len = frac * c;
                  const dash = `${Math.max(1, len - 2)} ${c}`;
                  const el = (
                    <circle
                      key={i}
                      cx="105"
                      cy="105"
                      r={r}
                      fill="none"
                      stroke={getSeriesColor(tpl, i, d.color)}
                      strokeWidth="26"
                      strokeDasharray={dash}
                      strokeDashoffset={-offset}
                      transform="rotate(-90 105 105)"
                    />
                  );
                  offset += len;
                  return el;
                });
              })()}
              <text
                x="105"
                y="100"
                textAnchor="middle"
                fill={tpl.titleColor}
                fontSize="22"
                fontWeight="700"
                fontFamily={tpl.displayFont}
              >
                {formatVal(Number(totalVal.toFixed(1)), chart.unit)}
              </text>
              <text
                x="105"
                y="120"
                textAnchor="middle"
                fill={tpl.mutedColor}
                fontSize="11"
                fontWeight="500"
                fontFamily={tpl.bodyFont}
              >
                Total
              </text>
            </svg>

            <div className="flex-1 max-w-[320px] space-y-2.5">
              {data.map((d, i) => {
                const pct = Math.round((Math.max(0, d.value) / totalVal) * 100);
                return (
                  <div key={i} className="flex items-center justify-between gap-3 text-[12.5px]">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-[3px] shrink-0"
                        style={{ backgroundColor: getSeriesColor(tpl, i, d.color) }}
                      />
                      <span className="truncate font-medium" style={{ color: tpl.textColor }}>
                        {d.label}
                      </span>
                    </div>
                    <span className="font-bold tabular-nums shrink-0" style={{ color: tpl.titleColor }}>
                      {formatVal(d.value, chart.unit)} · {pct}%
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Inline Floating Data Editor Popover (Editable Mode Only) */}
      {editable && editorOpen && onChangeChart && (
        <div
          className="absolute right-3 top-12 z-30 w-[300px] rounded-[12px] p-3.5 shadow-2xl border border-white/15 bg-[#12151E]/96 backdrop-blur-md text-white"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center gap-1 mb-2.5">
            {CHART_TYPE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangeChart({ ...chart, type: opt.id })}
                className={`flex-1 h-7 rounded-[6px] text-[11px] font-medium transition-colors cursor-pointer ${
                  chart.type === opt.id
                    ? 'bg-[#2563EB] text-white'
                    : 'bg-white/8 text-white/75 hover:bg-white/14'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-[1fr_70px] gap-1.5 mb-2.5">
            <input
              type="text"
              value={chart.title ?? ''}
              placeholder="Chart title"
              onChange={(e) => onChangeChart({ ...chart, title: e.target.value })}
              className="h-7 px-2 rounded-[6px] bg-white/10 border border-white/15 text-[11.5px] text-white focus:outline-none focus:border-[#60A5FA]"
            />
            <input
              type="text"
              value={chart.unit ?? ''}
              placeholder="Unit (%)"
              onChange={(e) => onChangeChart({ ...chart, unit: e.target.value })}
              className="h-7 px-2 rounded-[6px] bg-white/10 border border-white/15 text-[11.5px] text-white focus:outline-none focus:border-[#60A5FA]"
            />
          </div>

          <div className="space-y-1.5 max-h-[155px] overflow-y-auto pr-0.5">
            {data.map((d, i) => (
              <div key={i} className="grid grid-cols-[1fr_72px_24px] gap-1.5 items-center">
                <input
                  type="text"
                  value={d.label}
                  onChange={(e) => updateDatum(i, { label: e.target.value })}
                  className="h-7 px-2 rounded-[6px] bg-white/10 border border-white/10 text-[11.5px] text-white focus:outline-none focus:border-[#60A5FA]"
                />
                <input
                  type="number"
                  value={d.value}
                  onChange={(e) => updateDatum(i, { value: Number(e.target.value) || 0 })}
                  className="h-7 px-2 rounded-[6px] bg-white/10 border border-white/10 text-[11.5px] text-white tabular-nums focus:outline-none focus:border-[#60A5FA]"
                />
                <button
                  type="button"
                  disabled={data.length <= 2}
                  onClick={() => removeDatum(i)}
                  className="w-6 h-7 rounded-[6px] flex items-center justify-center text-white/55 hover:text-rose-300 disabled:opacity-25 cursor-pointer"
                  title="Remove row"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>

          {data.length < 8 && (
            <button
              type="button"
              onClick={addDatum}
              className="mt-2 w-full h-7 rounded-[6px] bg-white/10 hover:bg-white/15 text-[11px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              <span>Add data point</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
