/**
 * Deterministic Data Science Profiling & Analytics Engine
 * Runs exact statistical profiling, data quality auditing, outlier detection (1.5×IQR),
 * categorical frequency distributions, Pearson correlation + OLS regression,
 * prose KPI extraction, chart-ready series synthesis, and analytical DuckDB SQL generation
 * on any scraped webpage, HTML table, CSV, or JSON dataset.
 */

export interface TabularInput {
  tableName: string;
  headers: string[];
  rows: string[][];
}

export type InferredColumnType =
  | 'numeric'
  | 'currency'
  | 'percentage'
  | 'date'
  | 'categorical'
  | 'text';

export interface NumericColumnStats {
  column: string;
  unitHint?: string;
  count: number;
  missing: number;
  min: number;
  q1: number;
  median: number;
  mean: number;
  q3: number;
  max: number;
  stdDev: number;
  iqr: number;
  skewness: number;
  outlierCount: number;
  outlierSamples: string[];
}

export interface CategoricalColumnStats {
  column: string;
  count: number;
  missing: number;
  uniqueCount: number;
  topValues: Array<{ value: string; count: number; sharePct: number }>;
}

export interface CorrelationPair {
  colA: string;
  colB: string;
  r: number;
  n: number;
  strength: 'strong' | 'moderate' | 'weak';
  direction: 'positive' | 'negative';
  slope?: number;
  intercept?: number;
  rSquared?: number;
}

export interface ChartRecommendation {
  tableName: string;
  type: 'bar' | 'horizontal-bar' | 'line' | 'donut';
  title: string;
  unit?: string;
  data: Array<{ label: string; value: number }>;
}

export interface TableDataScienceProfile {
  tableName: string;
  rowCount: number;
  colCount: number;
  completenessPct: number;
  duplicateRowCount: number;
  columnTypes: Array<{ name: string; type: InferredColumnType; missing: number }>;
  numericStats: NumericColumnStats[];
  categoricalStats: CategoricalColumnStats[];
  correlations: CorrelationPair[];
  recommendedCharts: ChartRecommendation[];
  analyticalDuckDbSql: string;
}

export interface ExtractedProseMetric {
  value: string;
  context: string;
}

export interface ScrapedDataScienceReport {
  tableProfiles: TableDataScienceProfile[];
  proseMetrics: ExtractedProseMetric[];
  recommendedCharts: ChartRecommendation[];
  analyticalDuckDbSql: string;
  markdownSummary: string;
  slideReadyBrief: string;
}

function parseNumericToken(raw: string): { value: number; unitHint?: string } | null {
  const s = raw.trim();
  if (!s || /^[-–—n/a|null|none]+$/i.test(s)) return null;
  // Ignore years/dates like 2024-05-01 or 01/05/2024
  if (/^\d{4}[-/]\d{1,2}[-/]\d{1,2}/.test(s) || /^\d{1,2}[-/]\d{1,2}[-/]\d{2,4}$/.test(s)) {
    return null;
  }

  let unitHint: string | undefined;
  let cleaned = s;
  if (/^[$€£¥]/.test(cleaned)) {
    unitHint = cleaned[0];
    cleaned = cleaned.slice(1).trim();
  } else if (/usd|eur|gbp/i.test(cleaned)) {
    unitHint = '$';
    cleaned = cleaned.replace(/\b(?:usd|eur|gbp)\b/gi, '').trim();
  }

  let isPct = false;
  if (cleaned.endsWith('%')) {
    isPct = true;
    unitHint = '%';
    cleaned = cleaned.slice(0, -1).trim();
  }

  // Handle accounting negatives like "(12.5)"
  let sign = 1;
  if (/^\(([^)]+)\)$/.test(cleaned)) {
    sign = -1;
    cleaned = cleaned.slice(1, -1).trim();
  }

  // Handle suffix multipliers: K, M, B, T
  let mult = 1;
  const multMatch = cleaned.match(/^(-?[\d,]+(?:\.\d+)?)\s*([KMBT])$/i);
  if (multMatch) {
    cleaned = multMatch[1];
    const suffix = multMatch[2].toUpperCase();
    if (suffix === 'K') mult = 1e3;
    else if (suffix === 'M') mult = 1e6;
    else if (suffix === 'B') mult = 1e9;
    else if (suffix === 'T') mult = 1e12;
  }

  const normalized = cleaned.replace(/,/g, '').replace(/^\+/, '');
  if (!/^-?\d+(?:\.\d+)?$/.test(normalized)) return null;
  const num = Number(normalized) * sign * mult;
  if (!Number.isFinite(num)) return null;
  if (isPct && !unitHint) unitHint = '%';
  return { value: num, unitHint };
}

function isDateLike(raw: string): boolean {
  const s = raw.trim();
  if (!s) return false;
  if (/^\d{4}[-/]\d{1,2}(?:[-/]\d{1,2})?$/.test(s)) return true;
  if (/^(?:19|20)\d{2}$/.test(s)) return true;
  if (/^(?:Q[1-4]\s*['’]?\d{2,4}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2},?\s*\d{2,4})$/i.test(s)) {
    return true;
  }
  return false;
}

function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  if (sorted.length === 1) return sorted[0];
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  const next = sorted[base + 1];
  return next !== undefined ? sorted[base] + rest * (next - sorted[base]) : sorted[base];
}

function roundStat(n: number): number {
  if (!Number.isFinite(n)) return 0;
  if (Math.abs(n) >= 1000) return Math.round(n * 10) / 10;
  if (Math.abs(n) >= 10) return Math.round(n * 100) / 100;
  return Math.round(n * 1000) / 1000;
}

function formatCompactNum(n: number, unitHint?: string): string {
  const abs = Math.abs(n);
  let body: string;
  if (abs >= 1e9) body = `${(n / 1e9).toFixed(2)}B`;
  else if (abs >= 1e6) body = `${(n / 1e6).toFixed(2)}M`;
  else if (abs >= 1e4) body = `${(n / 1e3).toFixed(1)}K`;
  else body = String(roundStat(n));
  if (unitHint === '%') return `${body}%`;
  if (unitHint && /^[$€£¥]$/.test(unitHint)) return `${unitHint}${body}`;
  return body;
}

function sanitizeSqlIdent(raw: string, fallback: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 36);
  if (!cleaned) return fallback;
  return /^[0-9]/.test(cleaned) ? `c_${cleaned}` : cleaned;
}

export function profileTableForDataScience(table: TabularInput): TableDataScienceProfile {
  const rowCount = table.rows.length;
  const colCount = table.headers.length;
  const totalCells = Math.max(1, rowCount * colCount);

  let nonEmptyCells = 0;
  const rowKeys = new Set<string>();
  let duplicateRowCount = 0;

  for (const row of table.rows) {
    const normalizedRow = table.headers.map((_, idx) => (row[idx] ?? '').trim());
    for (const cell of normalizedRow) {
      if (cell && !/^[-–—]$/.test(cell)) nonEmptyCells += 1;
    }
    const sig = normalizedRow.join('\u0001').toLowerCase();
    if (rowKeys.has(sig)) duplicateRowCount += 1;
    else rowKeys.add(sig);
  }

  const completenessPct = Math.round((nonEmptyCells / totalCells) * 1000) / 10;

  const columnTypes: TableDataScienceProfile['columnTypes'] = [];
  const numericStats: NumericColumnStats[] = [];
  const categoricalStats: CategoricalColumnStats[] = [];
  const numericSeriesByCol = new Map<string, Array<number | null>>();
  const dateColIndices: number[] = [];
  const labelColIndices: number[] = [];

  const sqlColNames: string[] = [];
  const seenSqlCols = new Set<string>();
  table.headers.forEach((h, i) => {
    let base = sanitizeSqlIdent(h, `col_${i + 1}`);
    while (seenSqlCols.has(base)) base = `${base}_${i + 1}`;
    seenSqlCols.add(base);
    sqlColNames.push(base);
  });

  table.headers.forEach((header, colIdx) => {
    const rawVals = table.rows.map((r) => (r[colIdx] ?? '').trim());
    const nonEmpty = rawVals.filter((v) => v.length > 0 && !/^[-–—]$/.test(v));
    const missing = rowCount - nonEmpty.length;

    const dateHits = nonEmpty.filter(isDateLike).length;
    const parsedNums = rawVals.map((v) => parseNumericToken(v));
    const validNumCount = parsedNums.filter((p) => p !== null).length;

    let colType: InferredColumnType = 'text';
    if (nonEmpty.length > 0 && dateHits / nonEmpty.length >= 0.75) {
      colType = 'date';
      dateColIndices.push(colIdx);
      labelColIndices.push(colIdx);
    } else if (nonEmpty.length >= 2 && validNumCount / nonEmpty.length >= 0.7) {
      const unitCounts = new Map<string, number>();
      for (const p of parsedNums) {
        if (p?.unitHint) unitCounts.set(p.unitHint, (unitCounts.get(p.unitHint) ?? 0) + 1);
      }
      const dominantUnit = [...unitCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
      colType = dominantUnit === '%' ? 'percentage' : dominantUnit && /^[$€£¥]$/.test(dominantUnit) ? 'currency' : 'numeric';

      const series = parsedNums.map((p) => (p ? p.value : null));
      numericSeriesByCol.set(header, series);

      const vals = series.filter((v): v is number => v !== null);
      const sorted = [...vals].sort((a, b) => a - b);
      const n = vals.length;
      const mean = vals.reduce((a, b) => a + b, 0) / Math.max(1, n);
      const q1 = quantile(sorted, 0.25);
      const median = quantile(sorted, 0.5);
      const q3 = quantile(sorted, 0.75);
      const iqr = q3 - q1;
      const variance =
        n > 1 ? vals.reduce((acc, v) => acc + (v - mean) ** 2, 0) / (n - 1) : 0;
      const stdDev = Math.sqrt(variance);
      const skewness =
        n > 2 && stdDev > 0
          ? vals.reduce((acc, v) => acc + ((v - mean) / stdDev) ** 3, 0) / n
          : 0;

      const lowerFence = q1 - 1.5 * iqr;
      const upperFence = q3 + 1.5 * iqr;
      const outlierSamples: string[] = [];
      let outlierCount = 0;
      if (iqr > 0 && n >= 4) {
        series.forEach((v, rIdx) => {
          if (v !== null && (v < lowerFence || v > upperFence)) {
            outlierCount += 1;
            if (outlierSamples.length < 3) {
              const rowLabel = (table.rows[rIdx]?.[0] ?? `Row ${rIdx + 1}`).trim().slice(0, 28);
              outlierSamples.push(`${rowLabel}: ${formatCompactNum(v, dominantUnit)}`);
            }
          }
        });
      }

      numericStats.push({
        column: header,
        unitHint: dominantUnit,
        count: n,
        missing,
        min: roundStat(sorted[0] ?? 0),
        q1: roundStat(q1),
        median: roundStat(median),
        mean: roundStat(mean),
        q3: roundStat(q3),
        max: roundStat(sorted[sorted.length - 1] ?? 0),
        stdDev: roundStat(stdDev),
        iqr: roundStat(iqr),
        skewness: roundStat(skewness),
        outlierCount,
        outlierSamples,
      });
    } else {
      const freq = new Map<string, number>();
      for (const v of nonEmpty) {
        const key = v.slice(0, 60);
        freq.set(key, (freq.get(key) ?? 0) + 1);
      }
      const uniqueCount = freq.size;
      const avgLen =
        nonEmpty.length > 0
          ? nonEmpty.reduce((sum, s) => sum + s.length, 0) / nonEmpty.length
          : 0;
      colType = uniqueCount <= Math.max(12, Math.round(rowCount * 0.75)) && avgLen <= 48 ? 'categorical' : 'text';
      labelColIndices.push(colIdx);

      const topValues = [...freq.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([value, count]) => ({
          value,
          count,
          sharePct: Math.round((count / Math.max(1, nonEmpty.length)) * 1000) / 10,
        }));

      categoricalStats.push({
        column: header,
        count: nonEmpty.length,
        missing,
        uniqueCount,
        topValues,
      });
    }

    columnTypes.push({ name: header, type: colType, missing });
  });

  // Pairwise Pearson correlations & OLS linear regression for numeric columns
  const correlations: CorrelationPair[] = [];
  const numCols = [...numericSeriesByCol.keys()];
  for (let i = 0; i < numCols.length; i++) {
    for (let j = i + 1; j < numCols.length; j++) {
      const colA = numCols[i];
      const colB = numCols[j];
      const sA = numericSeriesByCol.get(colA)!;
      const sB = numericSeriesByCol.get(colB)!;
      const xs: number[] = [];
      const ys: number[] = [];
      for (let k = 0; k < Math.min(sA.length, sB.length); k++) {
        const a = sA[k];
        const b = sB[k];
        if (a !== null && b !== null) {
          xs.push(a);
          ys.push(b);
        }
      }
      if (xs.length < 3) continue;
      const meanX = xs.reduce((s, v) => s + v, 0) / xs.length;
      const meanY = ys.reduce((s, v) => s + v, 0) / ys.length;
      let cov = 0;
      let varX = 0;
      let varY = 0;
      for (let k = 0; k < xs.length; k++) {
        const dx = xs[k] - meanX;
        const dy = ys[k] - meanY;
        cov += dx * dy;
        varX += dx * dx;
        varY += dy * dy;
      }
      if (varX <= 0 || varY <= 0) continue;
      const r = cov / Math.sqrt(varX * varY);
      if (!Number.isFinite(r)) continue;
      const absR = Math.abs(r);
      const slope = cov / varX;
      const intercept = meanY - slope * meanX;
      correlations.push({
        colA,
        colB,
        r: Math.round(r * 1000) / 1000,
        n: xs.length,
        strength: absR >= 0.7 ? 'strong' : absR >= 0.4 ? 'moderate' : 'weak',
        direction: r >= 0 ? 'positive' : 'negative',
        slope: roundStat(slope),
        intercept: roundStat(intercept),
        rSquared: Math.round(r * r * 1000) / 1000,
      });
    }
  }
  correlations.sort((a, b) => Math.abs(b.r) - Math.abs(a.r));

  // Build chart-ready series directly from verified numeric columns
  const recommendedCharts: ChartRecommendation[] = [];
  const primaryLabelIdx = dateColIndices[0] ?? labelColIndices[0] ?? 0;
  const isTimeSeries = dateColIndices.includes(primaryLabelIdx);

  for (const stat of numericStats.slice(0, 2)) {
    const valIdx = table.headers.indexOf(stat.column);
    if (valIdx === -1 || valIdx === primaryLabelIdx) continue;
    const points: Array<{ label: string; value: number }> = [];
    for (let r = 0; r < table.rows.length; r++) {
      const label = (table.rows[r][primaryLabelIdx] ?? '').trim().slice(0, 26);
      const parsed = parseNumericToken(table.rows[r][valIdx] ?? '');
      if (label && parsed) {
        points.push({ label, value: roundStat(parsed.value) });
      }
    }
    if (points.length >= 2) {
      const topPoints = isTimeSeries
        ? points.slice(0, 8)
        : [...points].sort((a, b) => b.value - a.value).slice(0, 7);
      const allPositive = topPoints.every((p) => p.value >= 0);
      const chartType: ChartRecommendation['type'] = isTimeSeries
        ? 'line'
        : stat.unitHint === '%' && topPoints.length <= 5 && allPositive
          ? 'donut'
          : topPoints.some((p) => p.label.length > 14)
            ? 'horizontal-bar'
            : 'bar';
      recommendedCharts.push({
        tableName: table.tableName,
        type: chartType,
        title: `${stat.column} by ${table.headers[primaryLabelIdx] || 'Category'}`,
        unit: stat.unitHint,
        data: topPoints,
      });
    }
  }

  // Analytical DuckDB summary SQL (works alongside the table's CREATE TEMP TABLE SQL)
  const sqlLines: string[] = [];
  const firstNum = numericStats[0];
  const firstNumIdx = firstNum ? table.headers.indexOf(firstNum.column) : -1;
  const firstCatIdx = labelColIndices[0] ?? -1;
  if (firstNum && firstNumIdx >= 0) {
    const numCol = sqlColNames[firstNumIdx];
    sqlLines.push(
      `-- Descriptive statistics for ${table.tableName}.${numCol}`,
      `SELECT COUNT(${numCol}) AS n, ROUND(AVG(${numCol}), 2) AS mean_val, MEDIAN(${numCol}) AS median_val, MIN(${numCol}) AS min_val, MAX(${numCol}) AS max_val, ROUND(STDDEV_SAMP(${numCol}), 2) AS std_dev FROM ${table.tableName};`
    );
    if (firstCatIdx >= 0 && firstCatIdx !== firstNumIdx) {
      const catCol = sqlColNames[firstCatIdx];
      sqlLines.push(
        `-- Top ranked breakdown by ${catCol}`,
        `SELECT ${catCol}, COUNT(*) AS rows_n, ROUND(AVG(${numCol}), 2) AS avg_val, SUM(${numCol}) AS total_val FROM ${table.tableName} GROUP BY ${catCol} ORDER BY total_val DESC LIMIT 10;`
      );
    }
  }

  return {
    tableName: table.tableName,
    rowCount,
    colCount,
    completenessPct,
    duplicateRowCount,
    columnTypes,
    numericStats,
    categoricalStats,
    correlations: correlations.slice(0, 5),
    recommendedCharts,
    analyticalDuckDbSql: sqlLines.join('\n'),
  };
}

/**
 * Extracts quantitative KPIs / statistics directly from scraped article prose
 * so even non-tabular webpages yield concrete data points for analysis & slides.
 */
export function extractProseMetrics(text: string): ExtractedProseMetric[] {
  if (!text.trim()) return [];
  const sentences = text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter((s) => s.length >= 24 && s.length <= 240);

  const metricRe =
    /(?:[$€£¥]\s*\d[\d,]*(?:\.\d+)?\s*(?:trillion|billion|million|thousand|[TBMK])?|\b\d[\d,]*(?:\.\d+)?%|\b\d[\d,]*(?:\.\d+)?\s*(?:trillion|billion|million|thousand|x\b|fold\b|times\b|users\b|customers\b|countries\b|ms\b|seconds\b|GW\b|MW\b|km\b|tons\b))/i;

  const out: ExtractedProseMetric[] = [];
  const seenVal = new Set<string>();

  for (const sent of sentences) {
    if (out.length >= 8) break;
    const m = sent.match(metricRe);
    if (!m) continue;
    const val = m[0].trim();
    if (seenVal.has(val.toLowerCase())) continue;
    seenVal.add(val.toLowerCase());
    out.push({
      value: val,
      context: sent.slice(0, 140),
    });
  }

  return out;
}

export function analyzeScrapedDataScience(params: {
  title: string;
  url: string;
  tables: TabularInput[];
  textExcerpt: string;
}): ScrapedDataScienceReport {
  const tableProfiles = params.tables.slice(0, 6).map(profileTableForDataScience);
  const proseMetrics = extractProseMetrics(params.textExcerpt);
  const recommendedCharts = tableProfiles.flatMap((tp) => tp.recommendedCharts).slice(0, 4);
  const analyticalDuckDbSql = tableProfiles
    .map((tp) => tp.analyticalDuckDbSql)
    .filter(Boolean)
    .join('\n\n');

  const mdParts: string[] = [];
  if (tableProfiles.length > 0) {
    mdParts.push(`DATA SCIENCE PROFILE (${tableProfiles.length} dataset${tableProfiles.length === 1 ? '' : 's'} extracted from ${params.url}):`);
    for (const tp of tableProfiles) {
      mdParts.push(
        `• Table "${tp.tableName}": ${tp.rowCount} rows × ${tp.colCount} cols | Completeness: ${tp.completenessPct}% | Duplicates: ${tp.duplicateRowCount}`
      );
      mdParts.push(
        `  Schema: ${tp.columnTypes.map((c) => `${c.name} (${c.type}${c.missing > 0 ? `, ${c.missing} missing` : ''})`).join(', ')}`
      );
      for (const ns of tp.numericStats.slice(0, 5)) {
        const u = ns.unitHint;
        mdParts.push(
          `  Stats [${ns.column}]: n=${ns.count}, mean=${formatCompactNum(ns.mean, u)}, median=${formatCompactNum(ns.median, u)}, std=${formatCompactNum(ns.stdDev, u)}, min=${formatCompactNum(ns.min, u)}, max=${formatCompactNum(ns.max, u)}, IQR=${formatCompactNum(ns.iqr, u)}, skew=${ns.skewness}${ns.outlierCount > 0 ? `, outliers=${ns.outlierCount} (${ns.outlierSamples.join('; ')})` : ''}`
        );
      }
      for (const cs of tp.categoricalStats.slice(0, 3)) {
        const tops = cs.topValues
          .slice(0, 3)
          .map((t) => `${t.value} (${t.count}, ${t.sharePct}%)`)
          .join(', ');
        mdParts.push(`  Categories [${cs.column}]: ${cs.uniqueCount} unique | Top: ${tops}`);
      }
      for (const corr of tp.correlations.slice(0, 3)) {
        mdParts.push(
          `  Correlation [${corr.colA} vs ${corr.colB}]: r=${corr.r} (${corr.strength} ${corr.direction}, R²=${corr.rSquared ?? 0}, n=${corr.n})`
        );
      }
    }
  }

  if (proseMetrics.length > 0) {
    mdParts.push(
      `EXTRACTED QUANTITATIVE METRICS FROM PAGE TEXT (${proseMetrics.length}):\n` +
        proseMetrics.map((m) => `- **${m.value}** — ${m.context}`).join('\n')
    );
  }

  if (recommendedCharts.length > 0) {
    mdParts.push(
      `CHART-READY VERIFIED SERIES (use these exact real numbers for "chart" slides or visualizations):\n` +
        recommendedCharts
          .map(
            (c) =>
              `- [${c.type}] "${c.title}"${c.unit ? ` (unit: ${c.unit})` : ''}: ${c.data
                .map((d) => `${d.label}=${d.value}`)
                .join(', ')}`
          )
          .join('\n')
    );
  }

  const markdownSummary = mdParts.join('\n');

  // Compact slide-ready brief emphasizing verified facts, stats, charts, and tables
  const slideParts: string[] = [
    `SOURCE WEBSITE: "${params.title}" (${params.url})`,
  ];
  if (markdownSummary) slideParts.push(markdownSummary);

  return {
    tableProfiles,
    proseMetrics,
    recommendedCharts,
    analyticalDuckDbSql,
    markdownSummary,
    slideReadyBrief: slideParts.join('\n\n'),
  };
}
