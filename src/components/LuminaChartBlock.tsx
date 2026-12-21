import React, { memo, useMemo, useState } from 'react';
import { BarChart3, Check, Code2, Copy, Download } from 'lucide-react';
import { useTheme } from '../contexts/ThemeContext';

type ChartKind = 'bar' | 'horizontal-bar' | 'line' | 'area' | 'scatter' | 'donut' | 'pie';

interface ChartPoint {
  label?: string;
  x?: number;
  y?: number;
  value?: number;
}

interface ChartSeries {
  name: string;
  color?: string;
  values?: number[];
  data?: ChartPoint[];
}

interface ChartSpec {
  type?: ChartKind;
  title?: string;
  subtitle?: string;
  unit?: string;
  xLabel?: string;
  yLabel?: string;
  source?: string;
  labels?: string[];
  data?: ChartPoint[];
  series?: ChartSeries[];
}

const PALETTE_LIGHT = [
  '#2563EB',
  '#059669',
  '#7C3AED',
  '#D97706',
  '#DB2777',
  '#0891B2',
  '#EA580C',
  '#65A30D',
];

const PALETTE_DARK = [
  '#60A5FA',
  '#34D399',
  '#A78BFA',
  '#FBBF24',
  '#F472B6',
  '#22D3EE',
  '#FB923C',
  '#A3E635',
];

function formatNum(n: number, unit?: string): string {
  if (!Number.isFinite(n)) return '0';
  const abs = Math.abs(n);
  let body: string;
  if (abs >= 1e9) body = `${(n / 1e9).toFixed(2)}B`;
  else if (abs >= 1e6) body = `${(n / 1e6).toFixed(2)}M`;
  else if (abs >= 1e4) body = `${(n / 1e3).toFixed(1)}K`;
  else if (Number.isInteger(n)) body = String(n);
  else body = String(Math.round(n * 100) / 100);
  if (!unit) return body;
  if (unit === '%') return `${body}%`;
  if (/^[$€£¥]$/.test(unit)) return `${unit}${body}`;
  return `${body} ${unit}`;
}

export const LuminaChartBlock = memo(function LuminaChartBlock({ code }: { code: string }) {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';
  const palette = isDark ? PALETTE_DARK : PALETTE_LIGHT;

  const [showSource, setShowSource] = useState(false);
  const [copied, setCopied] = useState(false);
  const [hoverInfo, setHoverInfo] = useState<{ label: string; value: string; series?: string } | null>(null);

  const spec = useMemo<ChartSpec | null>(() => {
    try {
      const parsed = JSON.parse(code) as ChartSpec;
      if (!parsed || typeof parsed !== 'object') return null;
      return parsed;
    } catch {
      return null;
    }
  }, [code]);

  if (!spec) {
    return (
      <pre className="my-3 p-3.5 rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-[#FAFBFD] dark:bg-[#0F121B] text-xs font-mono overflow-x-auto">
        <code>{code}</code>
      </pre>
    );
  }

  const kind: ChartKind = spec.type || 'bar';
  const fg = isDark ? '#E2E8F0' : '#0F172A';
  const muted = isDark ? '#94A3B8' : '#64748B';
  const grid = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)';
  const bgCard = isDark ? '#0F121B' : '#FAFBFD';

  const simplePoints = (spec.data || [])
    .map((p, i) => ({
      label: String(p.label ?? p.x ?? `#${i + 1}`),
      value: Number(p.value ?? p.y ?? 0),
    }))
    .filter((p) => Number.isFinite(p.value));

  const multiSeries = (spec.series || []).map((s, sIdx) => ({
    name: s.name || `Series ${sIdx + 1}`,
    color: s.color || palette[sIdx % palette.length],
    values: s.values
      ? s.values.map((v) => Number(v))
      : (s.data || []).map((d) => Number(d.value ?? d.y ?? 0)),
    points: s.data || [],
  }));

  const labels =
    spec.labels && spec.labels.length > 0
      ? spec.labels
      : simplePoints.length > 0
        ? simplePoints.map((p) => p.label)
        : multiSeries[0]?.points.map((p, i) => String(p.label ?? p.x ?? `#${i + 1}`)) || [];

  const handleCopy = () => {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };

  const handleDownloadSvg = () => {
    const el = document.getElementById(`lumina-chart-svg-${code.length}-${(spec.title || 'c').replace(/[^a-z0-9]/gi, '').slice(0, 10)}`);
    if (!el) return;
    try {
      const serializer = new XMLSerializer();
      const svgStr = serializer.serializeToString(el);
      const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${(spec.title || 'lumina-chart').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 48)}.svg`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {
      // Ignore
    }
  };

  const svgId = `lumina-chart-svg-${code.length}-${(spec.title || 'c').replace(/[^a-z0-9]/gi, '').slice(0, 10)}`;

  const renderChartSvg = () => {
    const W = 680;
    const H = 340;
    const padL = 62;
    const padR = 24;
    const padT = 26;
    const padB = 56;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    // 1. Donut / Pie chart
    if (kind === 'donut' || kind === 'pie') {
      const items =
        simplePoints.length > 0
          ? simplePoints.filter((p) => p.value > 0)
          : multiSeries[0]?.values
              .map((v, i) => ({ label: labels[i] || `#${i + 1}`, value: v }))
              .filter((p) => p.value > 0) || [];
      const total = items.reduce((acc, p) => acc + p.value, 0) || 1;
      const cx = 210;
      const cy = 165;
      const rOuter = 112;
      const rInner = kind === 'donut' ? 66 : 0;

      let angle = -Math.PI / 2;
      const slices = items.map((item, idx) => {
        const frac = item.value / total;
        const nextAngle = angle + frac * Math.PI * 2;
        const largeArc = frac > 0.5 ? 1 : 0;
        const x1 = cx + rOuter * Math.cos(angle);
        const y1 = cy + rOuter * Math.sin(angle);
        const x2 = cx + rOuter * Math.cos(nextAngle);
        const y2 = cy + rOuter * Math.sin(nextAngle);
        const x3 = cx + rInner * Math.cos(nextAngle);
        const y3 = cy + rInner * Math.sin(nextAngle);
        const x4 = cx + rInner * Math.cos(angle);
        const y4 = cy + rInner * Math.sin(angle);

        const d =
          rInner > 0
            ? `M ${x1} ${y1} A ${rOuter} ${rOuter} 0 ${largeArc} 1 ${x2} ${y2} L ${x3} ${y3} A ${rInner} ${rInner} 0 ${largeArc} 0 ${x4} ${y4} Z`
            : `M ${cx} ${cy} L ${x1} ${y1} A ${rOuter} ${rOuter} 0 ${largeArc} 1 ${x2} ${y2} Z`;
        angle = nextAngle;
        return { item, d, pct: (frac * 100).toFixed(1), color: palette[idx % palette.length] };
      });

      return (
        <svg id={svgId} viewBox={`0 0 ${W} ${H}`} className="w-full h-auto max-h-[380px]">
          <rect width={W} height={H} fill={bgCard} rx={8} />
          {slices.map((s, idx) => (
            <path
              key={idx}
              d={s.d}
              fill={s.color}
              stroke={bgCard}
              strokeWidth={2}
              className="transition-opacity hover:opacity-85 cursor-pointer"
              onMouseEnter={() =>
                setHoverInfo({ label: s.item.label, value: `${formatNum(s.item.value, spec.unit)} (${s.pct}%)` })
              }
              onMouseLeave={() => setHoverInfo(null)}
            />
          ))}
          {kind === 'donut' && (
            <text x={cx} y={cy - 4} textAnchor="middle" fill={muted} fontSize={11} fontFamily="system-ui">
              Total
            </text>
          )}
          {kind === 'donut' && (
            <text x={cx} y={cy + 16} textAnchor="middle" fill={fg} fontSize={16} fontWeight={700} fontFamily="system-ui">
              {formatNum(total, spec.unit)}
            </text>
          )}
          <g transform="translate(360, 56)">
            {slices.slice(0, 10).map((s, idx) => (
              <g key={idx} transform={`translate(0, ${idx * 24})`}>
                <rect width={11} height={11} rx={3} fill={s.color} y={-9} />
                <text x={18} y={0} fill={fg} fontSize={12} fontFamily="system-ui">
                  {s.item.label.length > 22 ? `${s.item.label.slice(0, 21)}…` : s.item.label}
                </text>
                <text x={285} y={0} textAnchor="end" fill={muted} fontSize={11.5} fontFamily="ui-monospace, monospace">
                  {s.pct}%
                </text>
              </g>
            ))}
          </g>
        </svg>
      );
    }

    // 2. Horizontal Bar Chart
    if (kind === 'horizontal-bar') {
      const items =
        simplePoints.length > 0
          ? simplePoints.slice(0, 12)
          : multiSeries[0]?.values.slice(0, 12).map((v, i) => ({ label: labels[i] || `#${i + 1}`, value: v })) || [];
      const maxVal = Math.max(...items.map((i) => Math.abs(i.value)), 1);
      const labelW = 152;
      const barMaxW = W - labelW - 86;
      const rowH = Math.min(34, Math.max(22, (H - 40) / Math.max(1, items.length)));
      const dynH = Math.max(180, items.length * rowH + 40);

      return (
        <svg id={svgId} viewBox={`0 0 ${W} ${dynH}`} className="w-full h-auto max-h-[420px]">
          <rect width={W} height={dynH} fill={bgCard} rx={8} />
          {items.map((item, idx) => {
            const y = 20 + idx * rowH;
            const bw = Math.max(2, (Math.abs(item.value) / maxVal) * barMaxW);
            const color = palette[idx % palette.length];
            return (
              <g
                key={idx}
                className="cursor-pointer"
                onMouseEnter={() => setHoverInfo({ label: item.label, value: formatNum(item.value, spec.unit) })}
                onMouseLeave={() => setHoverInfo(null)}
              >
                <text x={labelW - 10} y={y + rowH / 2 + 4} textAnchor="end" fill={fg} fontSize={11.5} fontFamily="system-ui">
                  {item.label.length > 22 ? `${item.label.slice(0, 21)}…` : item.label}
                </text>
                <rect x={labelW} y={y + 4} width={barMaxW} height={rowH - 8} rx={4} fill={grid} />
                <rect x={labelW} y={y + 4} width={bw} height={rowH - 8} rx={4} fill={color} className="hover:opacity-85" />
                <text x={labelW + bw + 8} y={y + rowH / 2 + 4} fill={muted} fontSize={11} fontFamily="ui-monospace, monospace">
                  {formatNum(item.value, spec.unit)}
                </text>
              </g>
            );
          })}
        </svg>
      );
    }

    // 3. Scatter Plot
    if (kind === 'scatter') {
      const sPoints = (spec.data || [])
        .map((p, i) => ({
          x: Number(p.x ?? i),
          y: Number(p.y ?? p.value ?? 0),
          label: p.label || `(${p.x}, ${p.y})`,
        }))
        .filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
      const xs = sPoints.map((p) => p.x);
      const ys = sPoints.map((p) => p.y);
      const minX = Math.min(...xs, 0);
      const maxX = Math.max(...xs, 1);
      const minY = Math.min(...ys, 0);
      const maxY = Math.max(...ys, 1);
      const rx = maxX - minX || 1;
      const ry = maxY - minY || 1;
      const sx = (x: number) => padL + ((x - minX) / rx) * plotW;
      const sy = (y: number) => padT + plotH - ((y - minY) / ry) * plotH;

      return (
        <svg id={svgId} viewBox={`0 0 ${W} ${H}`} className="w-full h-auto max-h-[380px]">
          <rect width={W} height={H} fill={bgCard} rx={8} />
          {[0, 0.25, 0.5, 0.75, 1].map((t) => {
            const gy = padT + plotH - t * plotH;
            return (
              <g key={t}>
                <line x1={padL} y1={gy} x2={padL + plotW} y2={gy} stroke={grid} strokeDasharray="3 3" />
                <text x={padL - 8} y={gy + 4} textAnchor="end" fill={muted} fontSize={10.5} fontFamily="ui-monospace, monospace">
                  {formatNum(minY + t * ry, spec.unit)}
                </text>
              </g>
            );
          })}
          {sPoints.map((p, idx) => (
            <circle
              key={idx}
              cx={sx(p.x)}
              cy={sy(p.y)}
              r={5.5}
              fill={palette[0]}
              fillOpacity={0.85}
              stroke={bgCard}
              strokeWidth={1.5}
              className="cursor-pointer hover:opacity-100"
              onMouseEnter={() => setHoverInfo({ label: p.label, value: `x=${p.x}, y=${formatNum(p.y, spec.unit)}` })}
              onMouseLeave={() => setHoverInfo(null)}
            />
          ))}
          {spec.xLabel && (
            <text x={padL + plotW / 2} y={H - 12} textAnchor="middle" fill={muted} fontSize={11} fontFamily="system-ui">
              {spec.xLabel}
            </text>
          )}
        </svg>
      );
    }

    // 4. Bar, Line, or Area (single or multi-series)
    const activeSeries =
      multiSeries.length > 0
        ? multiSeries
        : [{ name: spec.title || 'Value', color: palette[0], values: simplePoints.map((p) => p.value), points: [] }];
    const allVals = activeSeries.flatMap((s) => s.values).filter((v) => Number.isFinite(v));
    const maxVal = Math.max(...allVals, 1);
    const minVal = Math.min(...allVals, 0);
    const span = maxVal - minVal || 1;
    const n = Math.max(labels.length, ...activeSeries.map((s) => s.values.length), 1);
    const toY = (v: number) => padT + plotH - ((v - minVal) / span) * plotH;

    return (
      <svg id={svgId} viewBox={`0 0 ${W} ${H}`} className="w-full h-auto max-h-[380px]">
        <rect width={W} height={H} fill={bgCard} rx={8} />
        {[0, 0.25, 0.5, 0.75, 1].map((t) => {
          const val = minVal + t * span;
          const gy = toY(val);
          return (
            <g key={t}>
              <line x1={padL} y1={gy} x2={padL + plotW} y2={gy} stroke={grid} strokeDasharray="3 3" />
              <text x={padL - 8} y={gy + 4} textAnchor="end" fill={muted} fontSize={10.5} fontFamily="ui-monospace, monospace">
                {formatNum(val, spec.unit)}
              </text>
            </g>
          );
        })}

        {kind === 'bar'
          ? Array.from({ length: n }, (_, i) => {
              const groupW = plotW / n;
              const barW = Math.min(46, (groupW * 0.72) / activeSeries.length);
              const groupStart = padL + i * groupW + (groupW - barW * activeSeries.length) / 2;
              const baseLine = toY(Math.max(0, minVal));
              return (
                <g key={i}>
                  {activeSeries.map((s, sIdx) => {
                    const val = s.values[i] ?? 0;
                    const y = Math.min(toY(val), baseLine);
                    const bh = Math.max(2, Math.abs(baseLine - toY(val)));
                    return (
                      <rect
                        key={sIdx}
                        x={groupStart + sIdx * barW}
                        y={y}
                        width={Math.max(4, barW - 2)}
                        height={bh}
                        rx={3}
                        fill={s.color}
                        className="cursor-pointer hover:opacity-80 transition-opacity"
                        onMouseEnter={() =>
                          setHoverInfo({
                            label: labels[i] || `#${i + 1}`,
                            value: formatNum(val, spec.unit),
                            series: activeSeries.length > 1 ? s.name : undefined,
                          })
                        }
                        onMouseLeave={() => setHoverInfo(null)}
                      />
                    );
                  })}
                  <text
                    x={padL + i * groupW + groupW / 2}
                    y={padT + plotH + 18}
                    textAnchor="middle"
                    fill={muted}
                    fontSize={10.5}
                    fontFamily="system-ui"
                  >
                    {(labels[i] || `#${i + 1}`).slice(0, 12)}
                  </text>
                </g>
              );
            })
          : activeSeries.map((s, sIdx) => {
              const pts = s.values.map((v, i) => ({
                x: n === 1 ? padL + plotW / 2 : padL + (i / (n - 1)) * plotW,
                y: toY(v),
                v,
                label: labels[i] || `#${i + 1}`,
              }));
              const linePath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
              const areaPath =
                pts.length > 1
                  ? `${linePath} L ${pts[pts.length - 1].x} ${padT + plotH} L ${pts[0].x} ${padT + plotH} Z`
                  : '';
              return (
                <g key={sIdx}>
                  {kind === 'area' && areaPath && <path d={areaPath} fill={s.color} fillOpacity={0.14} />}
                  <path d={linePath} fill="none" stroke={s.color} strokeWidth={2.5} strokeLinejoin="round" />
                  {pts.map((p, i) => (
                    <g key={i}>
                      <circle
                        cx={p.x}
                        cy={p.y}
                        r={4}
                        fill={bgCard}
                        stroke={s.color}
                        strokeWidth={2.2}
                        className="cursor-pointer"
                        onMouseEnter={() =>
                          setHoverInfo({
                            label: p.label,
                            value: formatNum(p.v, spec.unit),
                            series: activeSeries.length > 1 ? s.name : undefined,
                          })
                        }
                        onMouseLeave={() => setHoverInfo(null)}
                      />
                      {sIdx === 0 && (n <= 12 || i % Math.ceil(n / 10) === 0) && (
                        <text
                          x={p.x}
                          y={padT + plotH + 18}
                          textAnchor="middle"
                          fill={muted}
                          fontSize={10.5}
                          fontFamily="system-ui"
                        >
                          {p.label.slice(0, 12)}
                        </text>
                      )}
                    </g>
                  ))}
                </g>
              );
            })}

        {activeSeries.length > 1 && (
          <g transform={`translate(${padL}, ${H - 14})`}>
            {activeSeries.slice(0, 5).map((s, idx) => (
              <g key={idx} transform={`translate(${idx * 116}, 0)`}>
                <rect width={10} height={10} rx={2.5} fill={s.color} y={-8} />
                <text x={14} y={0} fill={muted} fontSize={11} fontFamily="system-ui">
                  {s.name.slice(0, 14)}
                </text>
              </g>
            ))}
          </g>
        )}
      </svg>
    );
  };

  return (
    <div className="my-4 rounded-[13px] border border-black/[0.085] dark:border-white/[0.085] bg-[#FAFBFD] dark:bg-[#0F121B] overflow-hidden shadow-[0_2px_10px_-4px_rgba(15,23,42,0.06)] dark:shadow-[0_8px_22px_-8px_rgba(0,0,0,0.5)]">
      <div className="h-9 px-3.5 border-b border-black/[0.06] dark:border-white/[0.07] bg-[#F2F5FA] dark:bg-[#161B26] flex items-center justify-between gap-2 text-[11px] font-mono text-[#525A69] dark:text-[#94A3B8]">
        <span className="inline-flex items-center gap-1.5 font-sans font-medium text-[#181B20] dark:text-[#E6EAF2] truncate">
          <BarChart3 className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA] shrink-0" />
          <span className="truncate">{spec.title || 'Data Chart'}</span>
        </span>
        <div className="flex items-center gap-1 shrink-0">
          {hoverInfo && (
            <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#2563EB]/10 dark:bg-[#60A5FA]/15 text-[#1D4ED8] dark:text-[#93C5FD] text-[10.5px] tabular-nums">
              {hoverInfo.series ? `${hoverInfo.series} · ` : ''}
              {hoverInfo.label}: <strong>{hoverInfo.value}</strong>
            </span>
          )}
          <button
            type="button"
            onClick={handleDownloadSvg}
            data-lumina-tooltip="Download SVG chart"
            className="w-6 h-6 rounded-[6px] inline-flex items-center justify-center hover:bg-black/[0.055] dark:hover:bg-white/[0.08] text-[#374151] dark:text-[#CBD5E1] cursor-pointer"
          >
            <Download className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => setShowSource((v) => !v)}
            className="h-6 px-2 rounded-[6px] inline-flex items-center gap-1 hover:bg-black/[0.055] dark:hover:bg-white/[0.08] text-[#374151] dark:text-[#CBD5E1] font-sans text-[11px] font-medium cursor-pointer"
          >
            <Code2 className="w-3 h-3" />
            <span>{showSource ? 'Chart' : 'Data'}</span>
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="h-6 px-2 rounded-[6px] inline-flex items-center gap-1 hover:bg-black/[0.055] dark:hover:bg-white/[0.08] text-[#374151] dark:text-[#CBD5E1] font-sans text-[11px] font-medium cursor-pointer"
          >
            {copied ? <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3 h-3" />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
      </div>

      {showSource ? (
        <pre className="p-3.5 text-xs font-mono text-[#1E2430] dark:text-[#D7DCE5] overflow-x-auto leading-relaxed m-0">
          <code>{code}</code>
        </pre>
      ) : (
        <div className="p-3 space-y-1.5">
          {spec.subtitle && (
            <p className="text-[11.5px] text-[#525A69] dark:text-[#94A3B8] px-1">{spec.subtitle}</p>
          )}
          {renderChartSvg()}
          {spec.source && (
            <p className="text-[10.5px] font-mono text-[#6B7280] dark:text-[#7D8596] px-1">
              Source: {spec.source}
            </p>
          )}
        </div>
      )}
    </div>
  );
});
