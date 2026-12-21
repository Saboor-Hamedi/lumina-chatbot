import * as cheerio from 'cheerio';
import {
  analyzeScrapedDataScience,
  type ScrapedDataScienceReport,
} from './luminaDataScience.ts';

export interface ScrapedTable {
  index: number;
  tableName: string;
  headers: string[];
  rows: string[][];
  markdown: string;
  duckdbSql: string;
}

export interface ScrapedImage {
  url: string;
  alt: string;
}

export interface ScrapedPageResult {
  url: string;
  finalUrl: string;
  contentType: string;
  title: string;
  description: string;
  siteName: string;
  headings: string[];
  textExcerpt: string;
  codeBlocks: string[];
  tables: ScrapedTable[];
  links: Array<{ text: string; url: string }>;
  quotes: string[];
  images: ScrapedImage[];
  jsonLdTypes: string[];
  markdownSummary: string;
  cleanMarkdown: string;
  wordCount: number;
  duckdbTableSql: string;
  dataScience?: ScrapedDataScienceReport;
  scrapeStrategy?:
    | 'direct-html'
    | 'direct-json'
    | 'direct-csv'
    | 'direct-text'
    | 'reader-fallback'
    | 'github-api'
    | 'arxiv-api'
    | 'wikipedia-api';
}

const SCRAPE_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/json,text/csv,text/plain;q=0.9,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9',
};

/**
 * Strictly validates that a URL uses http(s) and points to a public external host
 * (blocks localhost, loopback, link-local metadata, private IPv4/IPv6 ranges, and numeric IP obfuscation).
 */
export function isPublicHttpUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;

    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (!host) return null;

    // Block localhost, internal TLDs, and metadata hostnames
    if (
      host === 'localhost' ||
      host === '0.0.0.0' ||
      host === '::' ||
      host === '::1' ||
      host === 'metadata.google.internal' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host.endsWith('.localhost')
    ) {
      return null;
    }

    // Block raw numeric/hex/octal single-integer IPs (e.g., 2130706433, 0x7f000001)
    if (/^(?:0x[0-9a-f]+|\d+)$/i.test(host)) {
      return null;
    }

    // Block IPv6 private/ULA/link-local & IPv4-mapped IPv6
    if (host.includes(':')) {
      if (
        host.startsWith('fe80:') ||
        host.startsWith('fc') ||
        host.startsWith('fd') ||
        host.startsWith('::ffff:') ||
        /^0*:0*:0*:0*:0*:0*:0*:[01]$/.test(host)
      ) {
        return null;
      }
    }

    // Block private, loopback, CGNAT, and link-local IPv4 addresses (including octal-prefixed octets)
    const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (ipv4Match) {
      const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
      if (
        a === 0 ||
        a === 10 ||
        a === 127 ||
        (a === 100 && b >= 64 && b <= 127) ||
        (a === 169 && b === 254) ||
        (a === 172 && b >= 16 && b <= 31) ||
        (a === 192 && b === 168)
      ) {
        return null;
      }
    }

    return parsed;
  } catch {
    return null;
  }
}

function sanitizeIdentifier(raw: string, fallback: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 36);
  if (!cleaned) return fallback;
  return /^[0-9]/.test(cleaned) ? `c_${cleaned}` : cleaned;
}

function formatSqlCell(value: string, numericCol: boolean): string {
  const trimmed = value.trim();
  if (!trimmed || /^[-–—]$/.test(trimmed)) return 'NULL';
  if (numericCol) {
    const normalizedNum = trimmed.replace(/,/g, '').replace(/[$€£¥%]/g, '');
    if (/^-?\d+(?:\.\d+)?$/.test(normalizedNum)) {
      return normalizedNum;
    }
  }
  return `'${trimmed.replace(/'/g, "''").slice(0, 240)}'`;
}

function buildTableDuckDbSql(tableName: string, rawHeaders: string[], rows: string[][]): string {
  if (rows.length === 0 || rawHeaders.length === 0) return '';
  const seen = new Set<string>();
  const cols = rawHeaders.map((h, i) => {
    let base = sanitizeIdentifier(h, `col_${i + 1}`);
    while (seen.has(base)) {
      base = `${base}_${i + 1}`;
    }
    seen.add(base);
    return base;
  });

  const numericCols = cols.map((_, colIdx) => {
    const nonEmpty = rows.map((r) => (r[colIdx] ?? '').trim()).filter((v) => v && !/^[-–—]$/.test(v));
    if (nonEmpty.length === 0) return false;
    return nonEmpty.every((v) => /^-?[$€£¥]?[\d,]+(?:\.\d+)?%?$/.test(v));
  });

  const limitedRows = rows.slice(0, 40);
  const valueLines = limitedRows.map((row) => {
    const cells = cols.map((_, idx) => formatSqlCell(row[idx] ?? '', numericCols[idx]));
    return `  (${cells.join(', ')})`;
  });

  return [
    `CREATE OR REPLACE TEMP TABLE ${tableName} AS`,
    `SELECT * FROM (VALUES`,
    valueLines.join(',\n'),
    `) AS t(${cols.join(', ')});`,
    `SELECT * FROM ${tableName} LIMIT 25;`,
  ].join('\n');
}

function buildTableMarkdown(headers: string[], rows: string[][]): string {
  if (headers.length === 0) return '';
  const esc = (s: string) => s.replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();
  const head = `| ${headers.map(esc).join(' | ')} |`;
  const sep = `| ${headers.map(() => '---').join(' | ')} |`;
  const body = rows
    .slice(0, 15)
    .map((r) => `| ${headers.map((_, idx) => esc(r[idx] ?? '')).join(' | ')} |`);
  return [head, sep, ...body].join('\n');
}

function buildScrapedTable(index: number, rawHeaders: string[], rawRows: string[][]): ScrapedTable | null {
  const maxCols = Math.min(14, Math.max(rawHeaders.length, ...rawRows.map((r) => r.length), 0));
  if (maxCols < 2 || rawRows.length === 0) return null;
  const headers = Array.from({ length: maxCols }, (_, i) => (rawHeaders[i] || `Col ${i + 1}`).slice(0, 80));
  const rows = rawRows.slice(0, 80).map((r) =>
    Array.from({ length: maxCols }, (_, i) => String(r[i] ?? '').replace(/\s+/g, ' ').trim().slice(0, 160))
  );
  const tableName = `web_table_${index}`;
  return {
    index,
    tableName,
    headers,
    rows,
    markdown: buildTableMarkdown(headers, rows),
    duckdbSql: buildTableDuckDbSql(tableName, headers, rows),
  };
}

/** Parse RFC-4180 CSV or TSV text into a ScrapedTable. */
function parseCsvOrTsvToTable(rawText: string, delimiter: ',' | '\t'): ScrapedTable | null {
  const lines = rawText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 120);
  if (lines.length < 2) return null;

  const parseLine = (line: string): string[] => {
    if (delimiter === '\t') return line.split('\t').map((c) => c.trim());
    const out: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (inQuotes) {
        if (ch === '"' && line[i + 1] === '"') {
          cur += '"';
          i += 1;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          cur += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };

  const headers = parseLine(lines[0]);
  if (headers.length < 2) return null;
  const rows = lines.slice(1, 81).map(parseLine).filter((r) => r.some(Boolean));
  return buildScrapedTable(1, headers, rows);
}

/** Find homogeneous arrays of objects inside a JSON response or hydrated __NEXT_DATA__ payload. */
function extractTablesFromJsonValue(root: unknown, startIndex = 1, maxTables = 4): ScrapedTable[] {
  const tables: ScrapedTable[] = [];
  const queue: unknown[] = [root];
  let visited = 0;

  while (queue.length > 0 && tables.length < maxTables && visited < 220) {
    visited += 1;
    const node = queue.shift();
    if (!node || typeof node !== 'object') continue;

    if (Array.isArray(node)) {
      if (
        node.length >= 2 &&
        node.every((item) => item && typeof item === 'object' && !Array.isArray(item))
      ) {
        const objs = node.slice(0, 80) as Array<Record<string, unknown>>;
        const keyFreq = new Map<string, number>();
        for (const obj of objs.slice(0, 20)) {
          for (const [k, v] of Object.entries(obj)) {
            if (
              typeof v === 'string' ||
              typeof v === 'number' ||
              typeof v === 'boolean' ||
              v === null
            ) {
              keyFreq.set(k, (keyFreq.get(k) ?? 0) + 1);
            }
          }
        }
        const headers = [...keyFreq.entries()]
          .filter(([, count]) => count >= Math.max(2, Math.floor(Math.min(objs.length, 20) * 0.5)))
          .sort((a, b) => b[1] - a[1])
          .slice(0, 12)
          .map(([k]) => k);

        if (headers.length >= 2) {
          const rows = objs.map((obj) =>
            headers.map((h) => {
              const v = obj[h];
              if (v === null || v === undefined) return '';
              return String(v);
            })
          );
          const tbl = buildScrapedTable(startIndex + tables.length, headers, rows);
          if (tbl) tables.push(tbl);
          continue;
        }
      }
      for (const child of node.slice(0, 12)) {
        if (child && typeof child === 'object') queue.push(child);
      }
    } else {
      for (const val of Object.values(node as Record<string, unknown>)) {
        if (val && typeof val === 'object') queue.push(val);
      }
    }
  }

  return tables;
}

/** Extract Markdown pipe tables from rendered Markdown (used by reader fallback & README scrapes). */
function extractMarkdownTables(md: string, startIndex = 1): ScrapedTable[] {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const tables: ScrapedTable[] = [];
  let i = 0;

  while (i < lines.length - 2 && tables.length < 6) {
    const headerLine = lines[i].trim();
    const sepLine = lines[i + 1].trim();
    if (
      headerLine.includes('|') &&
      /^\|?[\s:|-]+\|[\s:|-]*$/.test(sepLine) &&
      sepLine.includes('---')
    ) {
      const splitPipe = (line: string) =>
        line
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim());
      const headers = splitPipe(headerLine);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].trim().includes('|') && rows.length < 80) {
        const cells = splitPipe(lines[i].trim());
        if (cells.some(Boolean)) rows.push(cells);
        i += 1;
      }
      const tbl = buildScrapedTable(startIndex + tables.length, headers, rows);
      if (tbl) tables.push(tbl);
      continue;
    }
    i += 1;
  }

  return tables;
}

function finalizeScrapedResult(base: Omit<ScrapedPageResult, 'dataScience' | 'markdownSummary' | 'duckdbTableSql'>): ScrapedPageResult {
  const dataScience = analyzeScrapedDataScience({
    title: base.title,
    url: base.finalUrl,
    tables: base.tables.map((t) => ({
      tableName: t.tableName,
      headers: t.headers,
      rows: t.rows,
    })),
    textExcerpt: base.textExcerpt,
  });

  const duckdbParts = [
    ...base.tables.map((t) => t.duckdbSql).filter(Boolean),
    dataScience.analyticalDuckDbSql,
  ].filter(Boolean);
  const duckdbTableSql = duckdbParts.join('\n\n');

  const parts: string[] = [
    `SCRAPED WEBPAGE (${base.title} — ${base.finalUrl})`,
    base.siteName
      ? `Site: ${base.siteName}${base.jsonLdTypes.length ? ` | Schema: ${base.jsonLdTypes.join(', ')}` : ''}`
      : '',
    base.description ? `Meta description: ${base.description}` : '',
    base.headings.length > 0 ? `Outline headings: ${base.headings.join(' | ')}` : '',
    base.textExcerpt ? `Extracted content:\n${base.textExcerpt}` : '',
  ];

  if (base.tables.length > 0) {
    parts.push(
      `EXTRACTED DATA TABLES (${base.tables.length}):\n` +
        base.tables.map((t) => `Table "${t.tableName}" (${t.rows.length} rows):\n${t.markdown}`).join('\n\n')
    );
  }
  if (dataScience.markdownSummary) {
    parts.push(dataScience.markdownSummary);
  }
  if (base.links.length > 0) {
    parts.push('KEY PAGE LINKS:\n' + base.links.map((l) => `- [${l.text}](${l.url})`).join('\n'));
  }

  return {
    ...base,
    duckdbTableSql,
    dataScience,
    markdownSummary: parts.filter(Boolean).join('\n\n'),
  };
}

/**
 * Fallback reader for JS-rendered SPAs or bot-walled pages using r.jina.ai Markdown renderer.
 * Only called after strict public-URL validation.
 */
async function scrapeWithReaderFallback(validUrl: URL): Promise<ScrapedPageResult | null> {
  try {
    const readerUrl = `https://r.jina.ai/${validUrl.href}`;
    const res = await fetch(readerUrl, {
      headers: {
        'User-Agent': SCRAPE_HEADERS['User-Agent'],
        Accept: 'text/plain, text/markdown;q=0.9, */*;q=0.8',
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(11_000),
    });
    if (!res.ok) return null;

    const rawMd = (await res.text()).slice(0, 350_000).trim();
    if (rawMd.length < 120) return null;

    const titleMatch = rawMd.match(/^Title:\s*(.+)$/m);
    const mdHeadingMatch = rawMd.match(/^#\s+(.+)$/m);
    const title = (titleMatch?.[1] || mdHeadingMatch?.[1] || validUrl.hostname).trim().slice(0, 160);

    // Strip Jina header preamble ("Title:", "URL Source:", "Markdown Content:")
    const bodyStart = rawMd.indexOf('Markdown Content:');
    const cleanBody = (bodyStart !== -1 ? rawMd.slice(bodyStart + 'Markdown Content:'.length) : rawMd).trim();
    const headings: string[] = [];
    for (const m of cleanBody.matchAll(/^#{1,3}\s+(.+)$/gm)) {
      const h = m[1].replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').trim();
      if (h && !headings.includes(h)) headings.push(h.slice(0, 140));
      if (headings.length >= 20) break;
    }

    const tables = extractMarkdownTables(cleanBody, 1);
    const codeBlocks: string[] = [];
    for (const m of cleanBody.matchAll(/```[\w-]*\n([\s\S]*?)```/g)) {
      const snip = m[1].trim();
      if (snip.length >= 20 && codeBlocks.length < 4) codeBlocks.push(snip.slice(0, 800));
    }

    const links: Array<{ text: string; url: string }> = [];
    const seenLinks = new Set<string>();
    for (const m of cleanBody.matchAll(/\[([^\]]{3,80})\]\((https?:\/\/[^)\s]+)\)/g)) {
      if (links.length >= 12) break;
      const href = m[2];
      if (!seenLinks.has(href) && isPublicHttpUrl(href)) {
        seenLinks.add(href);
        links.push({ text: m[1].trim(), url: href });
      }
    }

    const plainExcerpt = cleanBody
      .replace(/!\[[^\]]*\]\([^)]+\)/g, '')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
      .slice(0, 9000);
    const wordCount = plainExcerpt.split(/\s+/).filter(Boolean).length;

    return finalizeScrapedResult({
      url: validUrl.href,
      finalUrl: validUrl.href,
      contentType: 'text/markdown',
      title,
      description: headings.slice(0, 3).join(' · '),
      siteName: validUrl.hostname.replace(/^www\./, ''),
      headings,
      textExcerpt: plainExcerpt,
      codeBlocks,
      tables,
      links,
      quotes: [],
      images: [],
      jsonLdTypes: [],
      cleanMarkdown: `# ${title}\n\nSource: ${validUrl.href}\n\n${cleanBody}`.slice(0, 22_000),
      wordCount,
      scrapeStrategy: 'reader-fallback',
    });
  } catch {
    return null;
  }
}

/**
 * Specialized adapter for GitHub repositories: fetches exact metadata + README markdown via public GitHub API.
 */
async function scrapeGitHubRepo(validUrl: URL): Promise<ScrapedPageResult | null> {
  if (!/^(?:www\.)?github\.com$/i.test(validUrl.hostname)) return null;
  const parts = validUrl.pathname.replace(/^\/+|\/+$/g, '').split('/');
  if (parts.length < 2) return null;
  const [owner, rawRepo] = parts;
  const repo = rawRepo.replace(/\.git$/i, '');
  if (!owner || !repo || /^(?:search|topics|explore|orgs|users|settings|marketplace|features|pricing|about)$/i.test(owner)) {
    return null;
  }
  try {
    const [metaRes, readmeRes] = await Promise.all([
      fetch(`https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`, {
        headers: { ...SCRAPE_HEADERS, Accept: 'application/vnd.github+json' },
        signal: AbortSignal.timeout(8000),
      }),
      fetch(`https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/readme`, {
        headers: { ...SCRAPE_HEADERS, Accept: 'application/vnd.github.raw+json' },
        signal: AbortSignal.timeout(8000),
      }),
    ]);
    if (!metaRes.ok) return null;
    const meta = (await metaRes.json()) as {
      full_name?: string;
      html_url?: string;
      description?: string;
      stargazers_count?: number;
      forks_count?: number;
      open_issues_count?: number;
      watchers_count?: number;
      language?: string;
      topics?: string[];
      license?: { spdx_id?: string; name?: string } | null;
      updated_at?: string;
      default_branch?: string;
      homepage?: string;
    };
    const readmeText = readmeRes.ok ? (await readmeRes.text()).slice(0, 18_000) : '';
    const statsTable = buildScrapedTable(
      1,
      ['Metric', 'Value'],
      [
        ['Repository', meta.full_name || `${owner}/${repo}`],
        ['Stars', String(meta.stargazers_count ?? 0)],
        ['Forks', String(meta.forks_count ?? 0)],
        ['Open Issues', String(meta.open_issues_count ?? 0)],
        ['Primary Language', meta.language || 'Unknown'],
        ['License', meta.license?.spdx_id || meta.license?.name || 'None'],
        ['Default Branch', meta.default_branch || 'main'],
        ['Updated', meta.updated_at ? meta.updated_at.slice(0, 10) : ''],
      ]
    );
    const mdTables = extractMarkdownTables(readmeText, 2);
    const tables = [statsTable, ...mdTables].filter((t): t is ScrapedTable => Boolean(t));
    const headings: string[] = [];
    for (const m of readmeText.matchAll(/^#{1,3}\s+(.+)$/gm)) {
      const h = m[1].trim().slice(0, 120);
      if (h && !headings.includes(h)) headings.push(h);
      if (headings.length >= 16) break;
    }
    const title = meta.full_name || `${owner}/${repo}`;
    const finalUrl = meta.html_url || validUrl.href;
    const cleanMarkdown = [
      `# ${title}`,
      meta.description ? `> ${meta.description}` : '',
      statsTable ? statsTable.markdown : '',
      meta.topics?.length ? `**Topics:** ${meta.topics.join(', ')}` : '',
      readmeText ? `---\n\n${readmeText}` : '',
    ]
      .filter(Boolean)
      .join('\n\n')
      .slice(0, 24_000);
    const excerpt = `${meta.description || ''}\n\n${readmeText}`.trim().slice(0, 9000);
    return finalizeScrapedResult({
      url: validUrl.href,
      finalUrl,
      contentType: 'application/vnd.github+json',
      title,
      description: meta.description || `GitHub repository (${meta.stargazers_count ?? 0} stars)`,
      siteName: 'github.com',
      headings,
      textExcerpt: excerpt,
      codeBlocks: [],
      tables,
      links: meta.homepage ? [{ text: 'Homepage', url: meta.homepage }] : [],
      quotes: [],
      images: [],
      jsonLdTypes: ['SoftwareSourceCode'],
      cleanMarkdown,
      wordCount: excerpt.split(/\s+/).filter(Boolean).length,
      scrapeStrategy: 'github-api',
    });
  } catch {
    return null;
  }
}

/**
 * Specialized adapter for arXiv paper URLs (/abs/<id> or /pdf/<id>).
 */
async function scrapeArxivPaper(validUrl: URL): Promise<ScrapedPageResult | null> {
  if (!/^(?:www\.|export\.)?arxiv\.org$/i.test(validUrl.hostname)) return null;
  const m = validUrl.pathname.match(/^\/(?:abs|pdf|html)\/([0-9]{4}\.[0-9]{4,5}(?:v\d+)?|[a-z-]+\/[0-9]{7}(?:v\d+)?)/i);
  if (!m?.[1]) return null;
  const arxivId = m[1].replace(/\.pdf$/i, '');
  try {
    const res = await fetch(`https://export.arxiv.org/api/query?id_list=${encodeURIComponent(arxivId)}`, {
      headers: SCRAPE_HEADERS,
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const xml = await res.text();
    const entry = xml.match(/<entry>([\s\S]*?)<\/entry>/i)?.[1];
    if (!entry) return null;
    const title = entry.match(/<title>([\s\S]*?)<\/title>/i)?.[1]?.replace(/\s+/g, ' ').trim() || `arXiv:${arxivId}`;
    const abstract = entry.match(/<summary>([\s\S]*?)<\/summary>/i)?.[1]?.replace(/\s+/g, ' ').trim() || '';
    const published = entry.match(/<published>([\s\S]*?)<\/published>/i)?.[1]?.slice(0, 10) || '';
    const authors = [...entry.matchAll(/<name>([\s\S]*?)<\/name>/gi)].map((a) => a[1].trim()).filter(Boolean);
    const categories = [...entry.matchAll(/<category[^>]+term="([^"]+)"/gi)].map((c) => c[1].trim()).filter(Boolean);
    const pdfUrl = `https://arxiv.org/pdf/${arxivId}.pdf`;
    const absUrl = `https://arxiv.org/abs/${arxivId}`;
    const metaTable = buildScrapedTable(
      1,
      ['Field', 'Value'],
      [
        ['arXiv ID', arxivId],
        ['Authors', authors.slice(0, 12).join(', ')],
        ['Published', published],
        ['Categories', categories.join(', ')],
        ['PDF', pdfUrl],
      ]
    );
    const cleanMarkdown = [
      `# ${title}`,
      metaTable ? metaTable.markdown : '',
      `## Abstract\n\n${abstract}`,
    ]
      .filter(Boolean)
      .join('\n\n');
    return finalizeScrapedResult({
      url: validUrl.href,
      finalUrl: absUrl,
      contentType: 'application/atom+xml',
      title,
      description: abstract.slice(0, 220),
      siteName: 'arxiv.org',
      headings: ['Abstract'],
      textExcerpt: `${title}\nAuthors: ${authors.join(', ')}\nPublished: ${published}\n\n${abstract}`,
      codeBlocks: [],
      tables: metaTable ? [metaTable] : [],
      links: [{ text: 'Download PDF', url: pdfUrl }],
      quotes: [],
      images: [],
      jsonLdTypes: ['ScholarlyArticle'],
      cleanMarkdown,
      wordCount: abstract.split(/\s+/).filter(Boolean).length,
      scrapeStrategy: 'arxiv-api',
    });
  } catch {
    return null;
  }
}

/**
 * Specialized fallback adapter for Wikipedia articles via REST summary API.
 */
async function scrapeWikipediaSummary(validUrl: URL): Promise<ScrapedPageResult | null> {
  const m = validUrl.hostname.match(/^([a-z]{2,3})\.wikipedia\.org$/i);
  const pathMatch = validUrl.pathname.match(/^\/wiki\/([^?#]+)/);
  if (!m || !pathMatch) return null;
  const lang = m[1].toLowerCase();
  const slug = pathMatch[1];
  try {
    const res = await fetch(`https://${lang}.wikipedia.org/api/rest_v1/page/summary/${slug}`, {
      headers: SCRAPE_HEADERS,
      signal: AbortSignal.timeout(7000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      title?: string;
      description?: string;
      extract?: string;
      thumbnail?: { source?: string };
      content_urls?: { desktop?: { page?: string } };
    };
    if (!data.extract) return null;
    const title = data.title || decodeURIComponent(slug).replace(/_/g, ' ');
    const finalUrl = data.content_urls?.desktop?.page || validUrl.href;
    const cleanMarkdown = [
      `# ${title}`,
      data.description ? `> ${data.description}` : '',
      data.extract,
    ]
      .filter(Boolean)
      .join('\n\n');
    return finalizeScrapedResult({
      url: validUrl.href,
      finalUrl,
      contentType: 'application/json',
      title,
      description: data.description || '',
      siteName: `${lang}.wikipedia.org`,
      headings: [title],
      textExcerpt: data.extract,
      codeBlocks: [],
      tables: [],
      links: [{ text: 'Wikipedia Article', url: finalUrl }],
      quotes: [],
      images: data.thumbnail?.source ? [{ url: data.thumbnail.source, alt: title }] : [],
      jsonLdTypes: ['Article'],
      cleanMarkdown,
      wordCount: data.extract.split(/\s+/).filter(Boolean).length,
      scrapeStrategy: 'wikipedia-api',
    });
  } catch {
    return null;
  }
}

export async function scrapeWebsiteWithCheerio(rawUrl: string): Promise<ScrapedPageResult | null> {
  const validUrl = isPublicHttpUrl(rawUrl);
  if (!validUrl) return null;

  // Fast specialized zero-key API adapters for GitHub repos & arXiv papers
  const [ghResult, arxivResult] = await Promise.all([
    scrapeGitHubRepo(validUrl),
    scrapeArxivPaper(validUrl),
  ]);
  if (ghResult) return ghResult;
  if (arxivResult) return arxivResult;

  let directResult: ScrapedPageResult | null = null;

  try {
    const res = await fetch(validUrl.href, {
      headers: SCRAPE_HEADERS,
      redirect: 'follow',
      signal: AbortSignal.timeout(9500),
    });

    if (res.ok) {
      const finalUrl = res.url || validUrl.href;
      // Re-validate redirect target to prevent redirect-based access to private/loopback hosts
      if (!isPublicHttpUrl(finalUrl)) return null;

      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (
        contentType.includes('text/') ||
        contentType.includes('json') ||
        contentType.includes('xml') ||
        contentType.includes('xhtml') ||
        contentType.includes('csv') ||
        !contentType
      ) {
        const rawBody = (await res.text()).slice(0, 1_400_000);

        // 1. Direct JSON API / dataset endpoints
        if (
          contentType.includes('application/json') ||
          contentType.includes('+json') ||
          validUrl.pathname.toLowerCase().endsWith('.json')
        ) {
          let tables: ScrapedTable[] = [];
          try {
            const parsed = JSON.parse(rawBody);
            tables = extractTablesFromJsonValue(parsed, 1, 5);
          } catch {
            // Fall back to raw JSON text
          }
          const pretty = rawBody.slice(0, 6000);
          const host = new URL(finalUrl).hostname;
          const docTitle = new URL(finalUrl).pathname.split('/').pop() || host;
          return finalizeScrapedResult({
            url: validUrl.href,
            finalUrl,
            contentType: contentType || 'application/json',
            title: docTitle,
            description: `JSON dataset (${tables.length} structured table${tables.length === 1 ? '' : 's'} detected)`,
            siteName: host.replace(/^www\./, ''),
            headings: tables.map((t) => `${t.tableName} (${t.rows.length} rows)`),
            textExcerpt: pretty,
            codeBlocks: [pretty.slice(0, 1600)],
            tables,
            links: [],
            quotes: [],
            images: [],
            jsonLdTypes: [],
            cleanMarkdown: `# ${docTitle}\n\nSource: ${finalUrl}\n\n\`\`\`json\n${pretty}\n\`\`\``,
            wordCount: pretty.split(/\s+/).filter(Boolean).length,
            scrapeStrategy: 'direct-json',
          });
        }

        // 2. Direct CSV / TSV datasets
        if (
          contentType.includes('text/csv') ||
          contentType.includes('tab-separated') ||
          /\.(csv|tsv)$/i.test(validUrl.pathname)
        ) {
          const isTsv = contentType.includes('tab-separated') || /\.tsv$/i.test(validUrl.pathname);
          const parsedTable = parseCsvOrTsvToTable(rawBody, isTsv ? '\t' : ',');
          const host = new URL(finalUrl).hostname;
          const docTitle = new URL(finalUrl).pathname.split('/').pop() || host;
          const textExcerpt = rawBody.replace(/\r\n/g, '\n').trim().slice(0, 6000);
          return finalizeScrapedResult({
            url: validUrl.href,
            finalUrl,
            contentType: contentType || 'text/csv',
            title: docTitle,
            description: parsedTable
              ? `Tabular dataset (${parsedTable.rows.length} rows × ${parsedTable.headers.length} columns)`
              : 'CSV dataset',
            siteName: host.replace(/^www\./, ''),
            headings: parsedTable ? parsedTable.headers : [],
            textExcerpt,
            codeBlocks: [],
            tables: parsedTable ? [parsedTable] : [],
            links: [],
            quotes: [],
            images: [],
            jsonLdTypes: [],
            cleanMarkdown: parsedTable
              ? `# ${docTitle}\n\nSource: ${finalUrl}\n\n${parsedTable.markdown}`
              : `# ${docTitle}\n\nSource: ${finalUrl}\n\n${textExcerpt}`,
            wordCount: textExcerpt.split(/\s+/).filter(Boolean).length,
            scrapeStrategy: 'direct-csv',
          });
        }

        // 3. Plain text / Markdown
        if (contentType && !contentType.includes('html') && !contentType.includes('xml')) {
          const textExcerpt = rawBody.replace(/\r\n/g, '\n').trim().slice(0, 8000);
          const docTitle = new URL(finalUrl).pathname.split('/').pop() || new URL(finalUrl).hostname;
          const mdTables = extractMarkdownTables(rawBody, 1);
          return finalizeScrapedResult({
            url: validUrl.href,
            finalUrl,
            contentType,
            title: docTitle,
            description: contentType,
            siteName: new URL(finalUrl).hostname.replace(/^www\./, ''),
            headings: [],
            textExcerpt,
            codeBlocks: [],
            tables: mdTables,
            links: [],
            quotes: [],
            images: [],
            jsonLdTypes: [],
            cleanMarkdown: `# ${docTitle}\n\nSource: ${finalUrl}\n\n${textExcerpt}`,
            wordCount: textExcerpt.split(/\s+/).filter(Boolean).length,
            scrapeStrategy: 'direct-text',
          });
        }

        // 4. Full HTML / SPA-hydrated DOM + JSON-LD + __NEXT_DATA__ extraction
        const $ = cheerio.load(rawBody);

        const jsonLdTypes: string[] = [];
        const hydratedTables: ScrapedTable[] = [];
        const hydratedSnippets: string[] = [];

        $('script[type="application/ld+json"]').each((_, el) => {
          try {
            const parsed = JSON.parse($(el).text());
            const items = Array.isArray(parsed) ? parsed : [parsed];
            for (const item of items) {
              if (!item || typeof item !== 'object') continue;
              const rec = item as Record<string, unknown>;
              if ('@type' in rec) {
                const t = rec['@type'];
                if (typeof t === 'string') jsonLdTypes.push(t);
                else if (Array.isArray(t)) {
                  for (const x of t) if (typeof x === 'string') jsonLdTypes.push(x);
                }
              }
              if (typeof rec.articleBody === 'string' && rec.articleBody.length > 100) {
                hydratedSnippets.push(rec.articleBody.slice(0, 3000));
              }
              if (hydratedTables.length < 3) {
                hydratedTables.push(...extractTablesFromJsonValue(rec, hydratedTables.length + 1, 2));
              }
            }
          } catch {
            // Ignore malformed JSON-LD
          }
        });

        // Inspect Next.js / SPA hydrated JSON data before removing <script>
        const nextDataRaw = $('script#__NEXT_DATA__').text().trim();
        if (nextDataRaw && nextDataRaw.length < 600_000) {
          try {
            const parsedNext = JSON.parse(nextDataRaw);
            const found = extractTablesFromJsonValue(parsedNext?.props?.pageProps ?? parsedNext, hydratedTables.length + 1, 3);
            hydratedTables.push(...found);
          } catch {
            // Ignore malformed __NEXT_DATA__
          }
        }

        const title =
          $('meta[property="og:title"]').attr('content')?.trim() ||
          $('h1').first().text().replace(/\s+/g, ' ').trim() ||
          $('title').first().text().replace(/\s+/g, ' ').trim() ||
          finalUrl;

        const description =
          $('meta[name="description"]').attr('content')?.trim() ||
          $('meta[property="og:description"]').attr('content')?.trim() ||
          '';

        const siteName =
          $('meta[property="og:site_name"]').attr('content')?.trim() ||
          new URL(finalUrl).hostname.replace(/^www\./, '');

        // Remove visual/script/ad/cookie boilerplate before DOM extraction
        $(
          'script, style, noscript, svg, template, iframe, nav, footer, aside, [role="navigation"], [role="banner"], [role="contentinfo"], .cookie-banner, #cookie-banner, [class*="cookie-"], [class*="advertisement"], [class*="share-bar"], .mw-editsection, .navbox, .reflist'
        ).remove();

        const headings: string[] = [];
        $('h1, h2, h3').each((_, el) => {
          if (headings.length >= 22) return;
          const text = $(el).text().replace(/\s+/g, ' ').trim();
          if (text && text.length >= 2 && !headings.includes(text)) {
            headings.push(text.slice(0, 140));
          }
        });

        const codeBlocks: string[] = [];
        $('pre code, pre').each((_, el) => {
          if (codeBlocks.length >= 4) return;
          const snippet = $(el).text().trim();
          if (snippet.length >= 20 && !codeBlocks.some((c) => c.includes(snippet.slice(0, 40)))) {
            codeBlocks.push(snippet.slice(0, 700));
          }
        });

        // Extract structured HTML tables (up to 8 tables, 60 rows each)
        const tables: ScrapedTable[] = [];
        $('table').each((_, tableEl) => {
          if (tables.length >= 8) return;
          const headerCells: string[] = [];
          $(tableEl)
            .find('thead tr')
            .first()
            .find('th, td')
            .each((__, cell) => {
              headerCells.push($(cell).text().replace(/\s+/g, ' ').trim());
            });

          const bodyRows: string[][] = [];
          const trSelector = headerCells.length > 0 ? 'tbody tr, tr' : 'tr';
          $(tableEl)
            .find(trSelector)
            .each((rowIdx, tr) => {
              if (bodyRows.length >= 60) return;
              const cells: string[] = [];
              $(tr)
                .find('th, td')
                .each((__, cell) => {
                  cells.push($(cell).text().replace(/\s+/g, ' ').trim().slice(0, 160));
                });
              if (cells.length === 0) return;

              if (headerCells.length === 0 && rowIdx === 0) {
                headerCells.push(...cells);
                return;
              }
              if (
                rowIdx === 0 &&
                cells.length === headerCells.length &&
                cells.every((c, idx) => c === headerCells[idx])
              ) {
                return;
              }
              if (cells.some(Boolean)) {
                bodyRows.push(cells);
              }
            });

          const tbl = buildScrapedTable(tables.length + 1, headerCells, bodyRows);
          if (tbl) tables.push(tbl);
        });

        // Extract definition lists (<dl>) as key-value table when present and tables are scarce
        if (tables.length < 4) {
          const kvRows: string[][] = [];
          $('dl').each((_, dlEl) => {
            $(dlEl)
              .find('dt')
              .each((__, dtEl) => {
                if (kvRows.length >= 30) return;
                const key = $(dtEl).text().replace(/\s+/g, ' ').trim();
                const val = $(dtEl).next('dd').text().replace(/\s+/g, ' ').trim();
                if (key && val) kvRows.push([key, val]);
              });
          });
          if (kvRows.length >= 3) {
            const dlTable = buildScrapedTable(tables.length + 1, ['Attribute', 'Value'], kvRows);
            if (dlTable) tables.push(dlTable);
          }
        }

        // Merge hydrated JSON tables if HTML tables were absent
        if (tables.length === 0 && hydratedTables.length > 0) {
          for (const ht of hydratedTables.slice(0, 4)) {
            const reindexed = buildScrapedTable(tables.length + 1, ht.headers, ht.rows);
            if (reindexed) tables.push(reindexed);
          }
        }

        // Extract top resolved hyperlinks
        const links: Array<{ text: string; url: string }> = [];
        const seenLinks = new Set<string>();
        $('main a[href], article a[href], body a[href]').each((_, aEl) => {
          if (links.length >= 12) return;
          const href = $(aEl).attr('href')?.trim();
          const linkText = $(aEl).text().replace(/\s+/g, ' ').trim();
          if (!href || !linkText || linkText.length < 3 || href.startsWith('#') || href.startsWith('javascript:')) {
            return;
          }
          try {
            const resolved = new URL(href, finalUrl);
            if (isPublicHttpUrl(resolved.href) && !seenLinks.has(resolved.href)) {
              seenLinks.add(resolved.href);
              links.push({ text: linkText.slice(0, 90), url: resolved.href });
            }
          } catch {
            // Ignore malformed relative href
          }
        });

        // Main readable content
        const mainEl = $('main').first().length
          ? $('main').first()
          : $('article').first().length
            ? $('article').first()
            : $('[role="main"]').first().length
              ? $('[role="main"]').first()
              : $('body');

        const images: ScrapedImage[] = [];
        const seenImgs = new Set<string>();
        const SKIP_IMG_RE =
          /favicon|sprite|avatar|logo|badge|emoji|1x1|pixel|spacer|tracker|analytics|doubleclick|adsense|gravatar|\.ico(?:\?|$)/i;
        const addPageImage = (rawSrc: string | undefined, altRaw: string | undefined) => {
          if (images.length >= 6 || !rawSrc) return;
          const trimmedSrc = rawSrc.trim();
          if (!trimmedSrc || trimmedSrc.startsWith('data:')) return;
          try {
            const resolved = new URL(trimmedSrc, finalUrl);
            if (!isPublicHttpUrl(resolved.href) || seenImgs.has(resolved.href)) return;
            if (SKIP_IMG_RE.test(resolved.pathname + resolved.search)) return;
            seenImgs.add(resolved.href);
            const cleanAlt = (altRaw || title || resolved.hostname).replace(/\s+/g, ' ').trim().slice(0, 120);
            images.push({ url: resolved.href, alt: cleanAlt || 'Page visual' });
          } catch {
            // Ignore malformed image URL
          }
        };

        addPageImage($('meta[property="og:image"]').attr('content'), $('meta[property="og:image:alt"]').attr('content') || title);
        addPageImage($('meta[name="twitter:image"]').attr('content'), title);
        mainEl.find('figure img, img').each((_, imgEl) => {
          if (images.length >= 6) return;
          const wAttr = Number($(imgEl).attr('width'));
          const hAttr = Number($(imgEl).attr('height'));
          if ((Number.isFinite(wAttr) && wAttr > 0 && wAttr < 72) || (Number.isFinite(hAttr) && hAttr > 0 && hAttr < 72)) {
            return;
          }
          const src =
            $(imgEl).attr('src') ||
            $(imgEl).attr('data-src') ||
            $(imgEl).attr('data-original') ||
            $(imgEl).attr('srcset')?.split(',')[0]?.trim().split(/\s+/)[0];
          const figCaption = $(imgEl).closest('figure').find('figcaption').text().replace(/\s+/g, ' ').trim();
          const alt = $(imgEl).attr('alt') || figCaption || $(imgEl).attr('title') || title;
          addPageImage(src, alt);
        });

        const quotes: string[] = [];
        const seenQuotes = new Set<string>();
        mainEl.find('blockquote, p').each((_, el) => {
          if (quotes.length >= 5) return;
          if ($(el).closest('pre').length > 0) return;
          const text = $(el).text().replace(/\s+/g, ' ').trim();
          if (text.length < 60 || text.length > 420 || seenQuotes.has(text)) return;
          const tag = (el as { tagName?: string }).tagName?.toLowerCase();
          if (tag === 'blockquote' || quotes.length < 3) {
            seenQuotes.add(text);
            quotes.push(text);
          }
        });

        const mdLines: string[] = [`# ${title}`, `Source: ${finalUrl}`];
        if (description) mdLines.push(`> ${description}`);

        const seenBlocks = new Set<string>();
        mainEl.find('h1, h2, h3, h4, p, li, blockquote, pre').each((_, el) => {
          const tag = (el as { tagName?: string }).tagName?.toLowerCase() || '';
          if (tag === 'pre') {
            const codeText = $(el).text().trim();
            if (codeText.length >= 10 && !seenBlocks.has(codeText)) {
              seenBlocks.add(codeText);
              const cls = $(el).find('code').attr('class') || $(el).attr('class') || '';
              const langMatch = cls.match(/language-([\w-]+)/i);
              mdLines.push(`\`\`\`${langMatch?.[1] || ''}\n${codeText.slice(0, 1200)}\n\`\`\``);
            }
            return;
          }
          if ($(el).closest('pre').length > 0) return;
          if (tag === 'p' && $(el).closest('li, blockquote').length > 0) return;

          const text = $(el).text().replace(/\s+/g, ' ').trim();
          if (!text || text.length < 3 || seenBlocks.has(text)) return;
          seenBlocks.add(text);

          if (tag === 'h1') mdLines.push(`# ${text}`);
          else if (tag === 'h2') mdLines.push(`## ${text}`);
          else if (tag === 'h3') mdLines.push(`### ${text}`);
          else if (tag === 'h4') mdLines.push(`#### ${text}`);
          else if (tag === 'blockquote') mdLines.push(`> ${text}`);
          else if (tag === 'li') mdLines.push(`- ${text}`);
          else mdLines.push(text);
        });

        if (tables.length > 0) {
          mdLines.push('## Extracted Tables');
          for (const tbl of tables) {
            mdLines.push(`### ${tbl.tableName}\n\n${tbl.markdown}`);
          }
        }

        const cleanMarkdown = mdLines.join('\n\n').slice(0, 22_000);
        const domText = mainEl
          .text()
          .replace(/[ \t]+/g, ' ')
          .replace(/\n\s*\n+/g, '\n')
          .trim();
        const combinedText = [domText, ...hydratedSnippets].filter(Boolean).join('\n\n').slice(0, 9000);
        const wordCount = combinedText ? combinedText.split(/\s+/).filter(Boolean).length : 0;

        directResult = finalizeScrapedResult({
          url: validUrl.href,
          finalUrl,
          contentType: contentType || 'text/html',
          title,
          description,
          siteName,
          headings,
          textExcerpt: combinedText,
          codeBlocks,
          tables,
          links,
          quotes,
          images,
          jsonLdTypes: [...new Set(jsonLdTypes)],
          cleanMarkdown,
          wordCount,
          scrapeStrategy: 'direct-html',
        });
      }
    }
  } catch {
    // Fall through to resilient reader fallback below
  }

  // If direct fetch failed OR returned thin JS-rendered SPA shell (< 130 words and 0 tables),
  // automatically retry via Wikipedia REST API (when applicable) or rendered Markdown reader fallback!
  if (!directResult || (directResult.wordCount < 130 && directResult.tables.length === 0)) {
    const wikiFallback = await scrapeWikipediaSummary(validUrl);
    if (wikiFallback && (!directResult || wikiFallback.wordCount > directResult.wordCount)) {
      return wikiFallback;
    }
    const readerResult = await scrapeWithReaderFallback(validUrl);
    if (
      readerResult &&
      (!directResult ||
        readerResult.wordCount > directResult.wordCount + 80 ||
        readerResult.tables.length > directResult.tables.length)
    ) {
      // Preserve any OG/page images discovered by the direct HTML pass
      if (directResult?.images.length && readerResult.images.length === 0) {
        readerResult.images = directResult.images;
      }
      return readerResult;
    }
  }

  return directResult;
}
