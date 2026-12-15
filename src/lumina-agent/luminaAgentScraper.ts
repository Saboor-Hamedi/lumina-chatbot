import * as cheerio from 'cheerio';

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
}

const SCRAPE_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/json,text/plain;q=0.9,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9',
};

export function isPublicHttpUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host === '[::1]' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return null;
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
  if (!trimmed) return 'NULL';
  if (numericCol) {
    const normalizedNum = trimmed.replace(/,/g, '').replace(/[$%]/g, '');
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
    const nonEmpty = rows.map((r) => (r[colIdx] ?? '').trim()).filter(Boolean);
    if (nonEmpty.length === 0) return false;
    return nonEmpty.every((v) => /^-?[$]?[\d,]+(?:\.\d+)?%?$/.test(v));
  });

  const limitedRows = rows.slice(0, 25);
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
    .slice(0, 12)
    .map((r) => `| ${headers.map((_, idx) => esc(r[idx] ?? '')).join(' | ')} |`);
  return [head, sep, ...body].join('\n');
}

export async function scrapeWebsiteWithCheerio(rawUrl: string): Promise<ScrapedPageResult | null> {
  const validUrl = isPublicHttpUrl(rawUrl);
  if (!validUrl) return null;

  try {
    const res = await fetch(validUrl.href, {
      headers: SCRAPE_HEADERS,
      redirect: 'follow',
      signal: AbortSignal.timeout(7000),
    });
    if (!res.ok) return null;

    const finalUrl = res.url || validUrl.href;
    const contentType = res.headers.get('content-type') || '';
    if (
      !contentType.includes('text/') &&
      !contentType.includes('json') &&
      !contentType.includes('xml') &&
      !contentType.includes('xhtml')
    ) {
      return null;
    }

    const rawBody = (await res.text()).slice(0, 800_000);

    // Handle direct JSON endpoints cleanly
    if (contentType.includes('application/json') || contentType.includes('+json')) {
      const pretty = rawBody.slice(0, 3500);
      return {
        url: validUrl.href,
        finalUrl,
        contentType,
        title: new URL(finalUrl).hostname,
        description: 'JSON API response',
        siteName: new URL(finalUrl).hostname,
        headings: [],
        textExcerpt: pretty,
        codeBlocks: [pretty.slice(0, 1400)],
        tables: [],
        links: [],
        quotes: [],
        images: [],
        jsonLdTypes: [],
        markdownSummary: `JSON response from ${finalUrl} (${rawBody.length} chars)`,
        cleanMarkdown: `# ${new URL(finalUrl).hostname}\n\nSource: ${finalUrl}\n\n\`\`\`json\n${pretty}\n\`\`\``,
        wordCount: pretty.split(/\s+/).filter(Boolean).length,
        duckdbTableSql: '',
      };
    }

    // Plain text / CSV / Markdown
    if (!contentType.includes('html') && !contentType.includes('xml')) {
      const textExcerpt = rawBody.replace(/\r\n/g, '\n').trim().slice(0, 6000);
      const docTitle = new URL(finalUrl).pathname.split('/').pop() || new URL(finalUrl).hostname;
      return {
        url: validUrl.href,
        finalUrl,
        contentType,
        title: docTitle,
        description: contentType,
        siteName: new URL(finalUrl).hostname,
        headings: [],
        textExcerpt,
        codeBlocks: [],
        tables: [],
        links: [],
        quotes: [],
        images: [],
        jsonLdTypes: [],
        markdownSummary: `Plain document (${contentType || 'text'}) from ${finalUrl}`,
        cleanMarkdown: `# ${docTitle}\n\nSource: ${finalUrl}\n\n${textExcerpt}`,
        wordCount: textExcerpt.split(/\s+/).filter(Boolean).length,
        duckdbTableSql: '',
      };
    }

    const $ = cheerio.load(rawBody);

    // Collect JSON-LD @type hints before stripping <script>
    const jsonLdTypes: string[] = [];
    $('script[type="application/ld+json"]').each((_, el) => {
      try {
        const parsed = JSON.parse($(el).text());
        const items = Array.isArray(parsed) ? parsed : [parsed];
        for (const item of items) {
          if (item && typeof item === 'object' && '@type' in item) {
            const t = (item as Record<string, unknown>)['@type'];
            if (typeof t === 'string') jsonLdTypes.push(t);
            else if (Array.isArray(t)) {
              for (const x of t) if (typeof x === 'string') jsonLdTypes.push(x);
            }
          }
        }
      } catch {
        // Ignore malformed JSON-LD
      }
    });

    const title =
      $('meta[property="og:title"]').attr('content')?.trim() ||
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
      'script, style, noscript, svg, template, iframe, nav, footer, aside, [role="navigation"], [role="banner"], [role="contentinfo"], .cookie-banner, #cookie-banner, [class*="cookie-"], [class*="advertisement"], [class*="share-bar"]'
    ).remove();

    const headings: string[] = [];
    $('h1, h2, h3').each((_, el) => {
      if (headings.length >= 16) return;
      const text = $(el).text().replace(/\s+/g, ' ').trim();
      if (text && text.length >= 2 && !headings.includes(text)) {
        headings.push(text.slice(0, 140));
      }
    });

    const codeBlocks: string[] = [];
    $('pre code, pre').each((_, el) => {
      if (codeBlocks.length >= 3) return;
      const snippet = $(el).text().trim();
      if (snippet.length >= 20 && !codeBlocks.some((c) => c.includes(snippet.slice(0, 40)))) {
        codeBlocks.push(snippet.slice(0, 600));
      }
    });

    // Extract structured HTML tables & synthesize DuckDB SQL
    const tables: ScrapedTable[] = [];
    $('table').each((_, tableEl) => {
      if (tables.length >= 3) return;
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
          if (bodyRows.length >= 25) return;
          const cells: string[] = [];
          $(tr)
            .find('th, td')
            .each((__, cell) => {
              cells.push($(cell).text().replace(/\s+/g, ' ').trim().slice(0, 140));
            });
          if (cells.length === 0) return;

          if (headerCells.length === 0 && rowIdx === 0) {
            headerCells.push(...cells);
            return;
          }
          // Skip duplicated thead row if both thead and fallback tr matched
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

      const maxCols = Math.min(
        10,
        Math.max(headerCells.length, ...bodyRows.map((r) => r.length), 0)
      );
      if (maxCols < 2 || bodyRows.length === 0) return;

      const normalizedHeaders = Array.from({ length: maxCols }, (_, i) => headerCells[i] || `Col ${i + 1}`);
      const normalizedRows = bodyRows.map((r) =>
        Array.from({ length: maxCols }, (_, i) => r[i] ?? '')
      );
      const index = tables.length + 1;
      const tableName = `web_table_${index}`;
      tables.push({
        index,
        tableName,
        headers: normalizedHeaders,
        rows: normalizedRows,
        markdown: buildTableMarkdown(normalizedHeaders, normalizedRows),
        duckdbSql: buildTableDuckDbSql(tableName, normalizedHeaders, normalizedRows),
      });
    });

    // Extract top resolved hyperlinks
    const links: Array<{ text: string; url: string }> = [];
    const seenLinks = new Set<string>();
    $('main a[href], article a[href], body a[href]').each((_, aEl) => {
      if (links.length >= 10) return;
      const href = $(aEl).attr('href')?.trim();
      const linkText = $(aEl).text().replace(/\s+/g, ' ').trim();
      if (!href || !linkText || linkText.length < 3 || href.startsWith('#') || href.startsWith('javascript:')) {
        return;
      }
      try {
        const resolved = new URL(href, finalUrl);
        if ((resolved.protocol === 'http:' || resolved.protocol === 'https:') && !seenLinks.has(resolved.href)) {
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

    // Collect meaningful page images for explicit rich-fetch requests (ignored during plain scrapes)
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

    // Collect verbatim key quotes (preferring blockquotes, then crisp lead paragraphs)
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

    // Structured Markdown extraction preserving headings, paragraphs, bullets, blockquotes, and code blocks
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
      // Skip elements nested inside pre or already handled list/paragraph duplicates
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

    const cleanMarkdown = mdLines.join('\n\n').slice(0, 18000);
    const textExcerpt = mainEl
      .text()
      .replace(/[ \t]+/g, ' ')
      .replace(/\n\s*\n+/g, '\n')
      .trim()
      .slice(0, 4200);
    const wordCount = textExcerpt ? textExcerpt.split(/\s+/).filter(Boolean).length : 0;

    const duckdbTableSql = tables
      .map((t) => t.duckdbSql)
      .filter(Boolean)
      .join('\n\n');

    const parts: string[] = [
      `SCRAPED WEBPAGE (${title} — ${finalUrl})`,
      siteName ? `Site: ${siteName}${jsonLdTypes.length ? ` | Schema: ${[...new Set(jsonLdTypes)].join(', ')}` : ''}` : '',
      description ? `Meta description: ${description}` : '',
      headings.length > 0 ? `Outline headings: ${headings.join(' | ')}` : '',
      textExcerpt ? `Extracted content:\n${textExcerpt}` : '',
    ];

    if (tables.length > 0) {
      parts.push(
        `EXTRACTED HTML TABLES (${tables.length}):\n` +
          tables.map((t) => `Table "${t.tableName}":\n${t.markdown}`).join('\n\n')
      );
    }
    if (links.length > 0) {
      parts.push(
        'KEY PAGE LINKS:\n' + links.map((l) => `- [${l.text}](${l.url})`).join('\n')
      );
    }

    return {
      url: validUrl.href,
      finalUrl,
      contentType,
      title,
      description,
      siteName,
      headings,
      textExcerpt,
      codeBlocks,
      tables,
      links,
      quotes,
      images,
      jsonLdTypes: [...new Set(jsonLdTypes)],
      markdownSummary: parts.filter(Boolean).join('\n\n'),
      cleanMarkdown,
      wordCount,
      duckdbTableSql,
    };
  } catch {
    return null;
  }
}
