/**
 * Robust, zero-key online toolbelt for Smart RAG:
 *  - YouTube video search (with thumbnails)
 *  - Native GitHub repository search (stars + descriptions)
 *  - Native arXiv paper search
 *  - Universal site-targeted & open web search (Wikipedia + DuckDuckGo HTML + DuckDuckGo Lite fallback)
 *  - Direct URL reader (reads & summarizes any https:// link pasted by the user)
 *
 * All network calls have strict timeouts and fail silently when offline so local RAG never breaks.
 */

import {
  isPublicHttpUrl,
  scrapeWebsiteWithCheerio,
  type ScrapedPageResult,
} from './luminaAgentScraper.ts';

export interface FreeYouTubeVideo {
  videoId: string;
  title: string;
  channel: string;
  duration: string;
  url: string;
  thumbnailUrl: string;
}

export interface FreeWebResult {
  title: string;
  url: string;
  snippet: string;
  host: string;
}

export interface SmartOnlineContext {
  videos: FreeYouTubeVideo[];
  webResults: FreeWebResult[];
  pageExcerpt: string;
  scrapedPages: ScrapedPageResult[];
  duckdbTableSql: string;
  promptBlock: string;
  markdownAppendix: string;
}

const FETCH_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  'Accept-Language': 'en-US,en;q=0.9',
};

const SITE_ALIASES: Record<string, string> = {
  github: 'github.com',
  reddit: 'reddit.com',
  stackoverflow: 'stackoverflow.com',
  'stack overflow': 'stackoverflow.com',
  arxiv: 'arxiv.org',
  huggingface: 'huggingface.co',
  'hugging face': 'huggingface.co',
  wikipedia: 'en.wikipedia.org',
  wiki: 'en.wikipedia.org',
  medium: 'medium.com',
  devto: 'dev.to',
  kaggle: 'kaggle.com',
  npm: 'npmjs.com',
  pypi: 'pypi.org',
  mdn: 'developer.mozilla.org',
  scholar: 'scholar.google.com',
  paperswithcode: 'paperswithcode.com',
  hackernews: 'news.ycombinator.com',
  quora: 'quora.com',
  linkedin: 'linkedin.com',
  x: 'x.com',
  twitter: 'x.com',
};

const GREETING_RE =
  /^(hi+|hello+|hey+|yo+|salam|salaam|assalam[\w\s]*|good\s+(morning|afternoon|evening|night)|how\s+are\s+you|what'?s\s+up|thanks?|thank\s+you|ok(ay)?|cool|nice|great|bye|goodbye|who\s+are\s+you|help)[!?. ]*$/i;

const VIDEO_INTENT_RE =
  /\b(youtube|video|videos|watch|clip|clips|tutorial\s+video|lecture\s+video|show\s+me\s+a?\s*video|find\s+a?\s*video)\b/i;

const WEB_INTENT_RE =
  /\b(search\s+(online|the\s+web|google|internet|on|in|for)|web\s+search|website|websites|online\s+(article|articles|source|sources|link|links|resources)|scrape|crawl|fetch|bring|extract\s+from|parse\s+(?:this\s+)?url|read\s+(?:this\s+)?(?:link|page|site|website)|latest\s+news|current\s+(?:price|version|status|weather)|news\s+(?:about|on)|look\s+up\s+(online|on)|find\s+(online|on\s+the\s+web|websites?|links?|on\s+\w+))\b/i;

const RICH_FETCH_INTENT_RE =
  /\b(fetch|bring|show\s+me|display|render|view|present|quote|with\s+images?|include\s+images?|all\s+images?|photos?|pictures?|visuals?|full\s+content|page\s+content)\b/i;

const PLAIN_SCRAPE_ONLY_RE = /\b(scrape|clean\s+text|text\s+only|without\s+images?|ignore\s+images?)\b/i;

export function isCasualGreeting(query: string): boolean {
  const trimmed = query.trim();
  if (!trimmed) return true;
  return GREETING_RE.test(trimmed);
}

const CODE_FILE_EXT_RE =
  /\.(?:ts|tsx|js|jsx|mjs|cjs|py|rs|go|java|cpp|c|h|hpp|cs|rb|php|swift|kt|sql|md|txt|json|ya?ml|toml|xml|html?|css|scss|csv|tsv|pdf|docx?|pptx?|xlsx?|png|jpe?g|gif|webp|svg|mp4|webm|zip|tar|gz|env|lock|log|exe|dll|so|wasm)$/i;

export function extractDirectUrls(query: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();

  const pushUrl = (candidate: string) => {
    if (out.length >= 3) return;
    const cleaned = candidate.replace(/[.,;!?`'")\]]+$/, '');
    const parsed = isPublicHttpUrl(cleaned);
    if (parsed && !seen.has(parsed.href)) {
      seen.add(parsed.href);
      out.push(parsed.href);
    }
  };

  // 1. Explicit http(s):// URLs
  for (const m of query.match(/https?:\/\/[^\s<>()]+/gi) ?? []) {
    pushUrl(m);
  }

  // 2. Bare www.<domain> URLs
  for (const m of query.match(/\bwww\.[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:\/[^\s<>()]*)?/gi) ?? []) {
    pushUrl(`https://${m}`);
  }

  // 3. Bare domain+path URLs (e.g. github.com/owner/repo, en.wikipedia.org/wiki/AI, arxiv.org/abs/2401.12345)
  // Carefully avoids code filenames like app.ts, package.json, or foo.bar inside code blocks.
  const withoutFences = query.replace(/```[\s\S]*?```/g, ' ');
  for (const m of withoutFences.matchAll(
    /(?<![/@\w.-])([a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|org|net|io|dev|ai|edu|gov|co|app|info|me|uk|de|fr|jp|wiki|arxiv)(?:\/[^\s<>()]*)?)/gi
  )) {
    const raw = m[1] || '';
    if (!raw || CODE_FILE_EXT_RE.test(raw) && !raw.includes('/')) continue;
    // Skip if already part of an explicit http(s) URL
    if ([...seen].some((u) => u.includes(raw))) continue;
    pushUrl(`https://${raw}`);
  }

  return out;
}

function extractTargetSite(query: string): string | null {
  const explicitDomain = query.match(
    /\b(?:on|in|from|at|site:)\s*([a-z0-9-]+(?:\.[a-z0-9-]+)+\b)/i
  );
  if (explicitDomain?.[1]) {
    return explicitDomain[1].toLowerCase().replace(/^www\./, '');
  }
  const lower = query.toLowerCase();
  for (const [alias, domain] of Object.entries(SITE_ALIASES)) {
    const re = new RegExp(`\\b(?:on|in|from|search|find)\\s+${alias.replace(/\s+/g, '\\s+')}\\b`, 'i');
    if (re.test(lower)) return domain;
  }
  return null;
}

export function classifyOnlineSearchIntent(query: string): {
  wantVideos: boolean;
  wantWeb: boolean;
  wantRichFetch: boolean;
  targetSite: string | null;
  directUrl: string | null;
  directUrls: string[];
} {
  const trimmed = query.trim();
  if (trimmed.length < 4 || isCasualGreeting(trimmed)) {
    return {
      wantVideos: false,
      wantWeb: false,
      wantRichFetch: false,
      targetSite: null,
      directUrl: null,
      directUrls: [],
    };
  }
  const directUrls = extractDirectUrls(trimmed);
  const directUrl = directUrls[0] ?? null;
  const wantVideos = VIDEO_INTENT_RE.test(trimmed);
  const targetSite = extractTargetSite(trimmed);
  const wantWeb = Boolean(targetSite) || WEB_INTENT_RE.test(trimmed);
  const hasExplicitRichVerb = RICH_FETCH_INTENT_RE.test(trimmed);
  const isPlainScrapeOnly = PLAIN_SCRAPE_ONLY_RE.test(trimmed) && !hasExplicitRichVerb;
  const wantRichFetch = (directUrls.length > 0 || Boolean(targetSite)) && hasExplicitRichVerb && !isPlainScrapeOnly;
  return { wantVideos, wantWeb, wantRichFetch, targetSite, directUrl, directUrls };
}

/** Scrape public web pages with Cheerio (title, metadata, headings, text, HTML tables -> DuckDB SQL, links). */
async function scrapeUrls(urls: string[]): Promise<ScrapedPageResult[]> {
  const results = await Promise.all(urls.map((u) => scrapeWebsiteWithCheerio(u)));
  return results.filter((r): r is ScrapedPageResult => Boolean(r));
}

/** Search YouTube publicly (no API key needed) by parsing `ytInitialData`. */
export async function searchYouTubeFree(query: string, limit = 3): Promise<FreeYouTubeVideo[]> {
  try {
    const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
    const res = await fetch(url, {
      headers: FETCH_HEADERS,
      signal: AbortSignal.timeout(5500),
    });
    if (!res.ok) return [];
    const html = await res.text();

    const marker = 'var ytInitialData = ';
    const startIdx = html.indexOf(marker);
    if (startIdx === -1) return [];
    const jsonStart = startIdx + marker.length;
    const endIdx = html.indexOf(';</script>', jsonStart);
    if (endIdx === -1) return [];

    const data = JSON.parse(html.slice(jsonStart, endIdx));
    const videos: FreeYouTubeVideo[] = [];
    const seen = new Set<string>();

    const walk = (node: unknown): void => {
      if (!node || typeof node !== 'object' || videos.length >= limit) return;
      if (Array.isArray(node)) {
        for (const item of node) walk(item);
        return;
      }
      const obj = node as Record<string, unknown>;
      if (obj.videoRenderer && typeof obj.videoRenderer === 'object') {
        const vr = obj.videoRenderer as Record<string, unknown>;
        const videoId = typeof vr.videoId === 'string' ? vr.videoId : '';
        if (videoId && /^[a-zA-Z0-9_-]{11}$/.test(videoId) && !seen.has(videoId)) {
          const titleRuns = (vr.title as { runs?: { text?: string }[] } | undefined)?.runs;
          const title = titleRuns?.map((r) => r.text ?? '').join('').trim() || 'YouTube Video';
          const ownerRuns = (vr.ownerText as { runs?: { text?: string }[] } | undefined)?.runs;
          const channel = ownerRuns?.map((r) => r.text ?? '').join('').trim() || 'YouTube';
          const duration =
            (vr.lengthText as { simpleText?: string } | undefined)?.simpleText || '';
          seen.add(videoId);
          videos.push({
            videoId,
            title,
            channel,
            duration,
            url: `https://www.youtube.com/watch?v=${videoId}`,
            thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
          });
        }
        return;
      }
      for (const val of Object.values(obj)) {
        if (videos.length >= limit) break;
        walk(val);
      }
    };

    walk(data);
    return videos;
  } catch {
    return [];
  }
}

/** Native free GitHub repository search (zero API key). */
async function searchGitHubFree(query: string, limit = 4): Promise<FreeWebResult[]> {
  try {
    const res = await fetch(
      `https://api.github.com/search/repositories?q=${encodeURIComponent(query)}&sort=stars&order=desc&per_page=${limit}`,
      {
        headers: { ...FETCH_HEADERS, Accept: 'application/vnd.github+json' },
        signal: AbortSignal.timeout(5000),
      }
    );
    if (!res.ok) return [];
    const data = (await res.json()) as {
      items?: Array<{
        full_name?: string;
        html_url?: string;
        description?: string;
        stargazers_count?: number;
      }>;
    };
    return (data.items ?? [])
      .filter((r) => r.full_name && r.html_url)
      .map((r) => ({
        title: `${r.full_name} (★ ${Number(r.stargazers_count ?? 0).toLocaleString()})`,
        url: r.html_url!,
        snippet: r.description || '',
        host: 'github.com',
      }));
  } catch {
    return [];
  }
}

/** Native free arXiv paper search (zero API key). */
async function searchArxivFree(query: string, limit = 4): Promise<FreeWebResult[]> {
  try {
    const res = await fetch(
      `https://export.arxiv.org/api/query?search_query=all:${encodeURIComponent(query)}&start=0&max_results=${limit}`,
      { headers: FETCH_HEADERS, signal: AbortSignal.timeout(5500) }
    );
    if (!res.ok) return [];
    const xml = await res.text();
    const out: FreeWebResult[] = [];
    for (const m of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/gi)) {
      const entry = m[1] ?? '';
      const id = entry.match(/<id>([\s\S]*?)<\/id>/i)?.[1]?.trim() ?? '';
      const title = entry.match(/<title>([\s\S]*?)<\/title>/i)?.[1]?.replace(/\s+/g, ' ').trim() ?? '';
      const summary = entry.match(/<summary>([\s\S]*?)<\/summary>/i)?.[1]?.replace(/\s+/g, ' ').trim().slice(0, 180) ?? '';
      if (id && title) {
        out.push({ title, url: id, snippet: summary, host: 'arxiv.org' });
      }
    }
    return out;
  } catch {
    return [];
  }
}

/** Multi-engine web search (GitHub + Wikipedia Full-Text + DuckDuckGo JSON/HTML/Lite). */
export async function searchWebFree(query: string, limit = 5): Promise<FreeWebResult[]> {
  const results: FreeWebResult[] = [];
  const seen = new Set<string>();
  const isSiteScoped = /^site:/i.test(query.trim());

  const addResult = (href: string, title: string, snippet = '') => {
    if (!href || !/^https?:\/\//i.test(href) || seen.has(href) || href.includes('youtube.com')) return;
    try {
      const host = new URL(href).hostname.replace(/^www\./, '');
      seen.add(href);
      results.push({ title: title.trim() || host, url: href, snippet: snippet.trim(), host });
    } catch {}
  };

  // Run fast, bot-proof JSON APIs in parallel for open queries
  const tasks: Promise<void>[] = [];

  if (!isSiteScoped) {
    // 1. GitHub repos (finds projects & developers like "saboor lumina" immediately)
    tasks.push(
      searchGitHubFree(query, 2).then((gh) => {
        for (const r of gh) addResult(r.url, r.title, r.snippet);
      })
    );

    // 2. Wikipedia full-text search API (much stronger than prefix-only opensearch)
    tasks.push(
      fetch(
        `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
          query
        )}&srlimit=2&utf8=1&format=json`,
        { headers: FETCH_HEADERS, signal: AbortSignal.timeout(4500) }
      )
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { query?: { search?: Array<{ title?: string; snippet?: string }> } } | null) => {
          for (const item of data?.query?.search ?? []) {
            if (!item.title) continue;
            const slug = encodeURIComponent(item.title.replace(/ /g, '_'));
            const cleanSnip = (item.snippet ?? '').replace(/<[^>]+>/g, '');
            addResult(`https://en.wikipedia.org/wiki/${slug}`, item.title, cleanSnip);
          }
        })
        .catch(() => {})
    );

    // 3. DuckDuckGo Instant Answer JSON API
    tasks.push(
      fetch(
        `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`,
        { headers: FETCH_HEADERS, signal: AbortSignal.timeout(4000) }
      )
        .then((res) => (res.ok ? res.json() : null))
        .then(
          (
            data: {
              AbstractURL?: string;
              Heading?: string;
              AbstractText?: string;
              RelatedTopics?: Array<{ FirstURL?: string; Text?: string }>;
            } | null
          ) => {
            if (data?.AbstractURL && data.Heading) {
              addResult(data.AbstractURL, data.Heading, data.AbstractText ?? '');
            }
            for (const rt of (data?.RelatedTopics ?? []).slice(0, 2)) {
              if (rt.FirstURL && rt.Text) {
                addResult(rt.FirstURL, rt.Text.slice(0, 90), rt.Text);
              }
            }
          }
        )
        .catch(() => {})
    );
  }

  // 4. DuckDuckGo HTML (works for both open and site:<domain> queries)
  tasks.push(
    fetch(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`, {
      headers: FETCH_HEADERS,
      signal: AbortSignal.timeout(5000),
    })
      .then((res) => (res.ok ? res.text() : ''))
      .then((html) => {
        const linkRegex = /<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
        for (const m of html.matchAll(linkRegex)) {
          if (results.length >= limit * 2) break;
          let href = m[1] ?? '';
          const uddg = href.match(/uddg=([^&]+)/);
          if (uddg) {
            try {
              href = decodeURIComponent(uddg[1]);
            } catch {
              continue;
            }
          }
          addResult(href, (m[2] ?? '').replace(/<[^>]+>/g, ''));
        }
      })
      .catch(() => {})
  );

  await Promise.all(tasks);

  // 5. DuckDuckGo Lite fallback if still empty
  if (results.length === 0) {
    try {
      const res = await fetch(`https://lite.duckduckgo.com/lite/?q=${encodeURIComponent(query)}`, {
        headers: FETCH_HEADERS,
        signal: AbortSignal.timeout(5000),
      });
      if (res.ok) {
        const html = await res.text();
        const liteRegex = /<a[^>]+class="result-link"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
        for (const m of html.matchAll(liteRegex)) {
          if (results.length >= limit) break;
          let href = m[1] ?? '';
          const uddg = href.match(/uddg=([^&]+)/);
          if (uddg) {
            try {
              href = decodeURIComponent(uddg[1]);
            } catch {
              continue;
            }
          }
          addResult(href, (m[2] ?? '').replace(/<[^>]+>/g, ''));
        }
      }
    } catch {}
  }

  return results.slice(0, limit);
}

/**
 * Gather YouTube videos, native GitHub/arXiv results, universal site/web search,
 * or rich Cheerio-scraped webpage content ONLY when the user explicitly requests them.
 */
export async function gatherSmartOnlineContext(
  query: string,
  onStatus?: (label: string) => void,
  recentMessages?: Array<{ role: string; content: string }>
): Promise<SmartOnlineContext> {
  const cleanQuery = query.trim();
  const classified = classifyOnlineSearchIntent(cleanQuery);
  let { wantVideos, wantWeb, wantRichFetch, targetSite, directUrls } = classified;

  // Conversation coreference: if the user says "extract data from that website / analyze that url / do stats on it",
  // pull the most recent public URL from recent conversation turns automatically!
  if (
    directUrls.length === 0 &&
    Array.isArray(recentMessages) &&
    recentMessages.length > 1 &&
    /\b(that\s+(?:website|web\s*site|site|url|link|page|webpage)|the\s+(?:website|web\s*site|site|url|link|page|webpage)|this\s+(?:website|site|url|link|page)|from\s+there|from\s+that|about\s+that|not\s+like\s+that|i\s+meant|extract\s+(?:the\s+)?data|analyze\s+(?:it|that)|scrape\s+(?:it|that))\b/i.test(
      cleanQuery
    )
  ) {
    const priorWindow = recentMessages.slice(-10, -1);
    for (let i = priorWindow.length - 1; i >= 0; i--) {
      const found = extractDirectUrls(priorWindow[i]?.content ?? '');
      if (found.length > 0) {
        directUrls = found;
        break;
      }
    }
  }

  if (!wantVideos && !wantWeb && directUrls.length === 0) {
    return {
      videos: [],
      webResults: [],
      pageExcerpt: '',
      scrapedPages: [],
      duckdbTableSql: '',
      promptBlock: '',
      markdownAppendix: '',
    };
  }

  let searchTerms = cleanQuery
    .replace(/https?:\/\/[^\s<>()]+/gi, ' ')
    .replace(
      /\b(please|can you|could you|search|find|look up|show me|give me|fetch|bring|display|render|scrape|crawl|extract|content from|with images?|on youtube|youtube|videos?|online|on the web|web|websites?|links?)\b/gi,
      ' '
    )
    .replace(/\b(?:on|in|from|at)\s+[a-z0-9-]+(?:\.[a-z0-9-]+)+\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim() || cleanQuery;

  if (targetSite) {
    const aliasName = Object.entries(SITE_ALIASES).find(([, d]) => d === targetSite)?.[0];
    if (aliasName) {
      searchTerms =
        searchTerms
          .replace(new RegExp(`\\b(?:on|in|from)?\\s*${aliasName.replace(/\s+/g, '\\s+')}\\b`, 'gi'), ' ')
          .replace(/\s+/g, ' ')
          .trim() || cleanQuery;
    }
  }

  if (directUrls.length > 0) {
    onStatus?.(
      wantRichFetch
        ? 'Fetching website content & visuals…'
        : directUrls.length > 1
          ? 'Scraping websites…'
          : 'Scraping website…'
    );
  } else if (wantVideos) {
    onStatus?.('Searching YouTube…');
  } else if (wantWeb) {
    onStatus?.(targetSite ? `Searching ${targetSite}…` : 'Searching the web…');
  }

  // Only run extra open web search if user actually asked for web search (and did NOT supply a direct URL)
  const shouldRunWebSearch = wantWeb && directUrls.length === 0;
  const webSearchPromise = (() => {
    if (!shouldRunWebSearch) return Promise.resolve<FreeWebResult[]>([]);
    if (targetSite === 'github.com') return searchGitHubFree(searchTerms, 4);
    if (targetSite === 'arxiv.org') return searchArxivFree(searchTerms, 4);
    return searchWebFree(targetSite ? `site:${targetSite} ${searchTerms}` : searchTerms, 4);
  })();

  const [videos, webResults, initialScrapedPages] = await Promise.all([
    wantVideos ? searchYouTubeFree(searchTerms, 3) : Promise.resolve([]),
    webSearchPromise,
    directUrls.length > 0 ? scrapeUrls(directUrls) : Promise.resolve<ScrapedPageResult[]>([]),
  ]);

  let scrapedPages = initialScrapedPages;
  // If user asked to fetch/bring a website by name without pasting full URL, fetch the top matched page automatically
  if (scrapedPages.length === 0 && wantRichFetch && webResults.length > 0) {
    const fetchedTop = await scrapeUrls([webResults[0].url]);
    if (fetchedTop.length > 0) scrapedPages = fetchedTop;
  }

  const pageExcerpt = scrapedPages
    .map((p) => {
      if (!wantRichFetch) {
        return `${p.markdownSummary}\n\nIMAGE HANDLING: Plain scrape requested — ignore page images and focus cleanly on structured text, tables, code, and links.`;
      }
      const extra: string[] = [p.markdownSummary];
      if (p.quotes.length > 0) {
        extra.push(`VERBATIM PAGE QUOTES:\n${p.quotes.map((q) => `> "${q}"`).join('\n')}`);
      }
      if (p.images.length > 0) {
        extra.push(
          `EXTRACTED PAGE IMAGES (${p.images.length} — embed these exact Markdown images ![caption](url) when presenting this website):\n` +
            p.images.map((img) => `![${img.alt.replace(/[\[\]]/g, '')}](${img.url})`).join('\n')
        );
      }
      extra.push(
        'RICH PRESENTATION MODE: Present this fetched website like ChatGPT/Gemini — start with title + clickable source link, show extracted images as Markdown image embeds, quote key passages using Markdown blockquotes (> ...), preserve tables/code cleanly, and summarize clearly.'
      );
      return extra.join('\n\n');
    })
    .filter(Boolean)
    .join('\n\n---\n\n');

  const duckdbTableSql = scrapedPages.map((p) => p.duckdbTableSql).filter(Boolean).join('\n\n');

  if (videos.length === 0 && webResults.length === 0 && !pageExcerpt) {
    return {
      videos,
      webResults,
      pageExcerpt,
      scrapedPages,
      duckdbTableSql,
      promptBlock: '',
      markdownAppendix: '',
    };
  }

  const lines: string[] = [];
  if (pageExcerpt) lines.push(pageExcerpt);
  if (videos.length > 0) {
    lines.push('LIVE YOUTUBE VIDEOS:');
    for (const v of videos) {
      lines.push(`- ${v.title} (${v.channel}${v.duration ? `, ${v.duration}` : ''}): ${v.url}`);
    }
  }
  if (webResults.length > 0) {
    lines.push(targetSite ? `LIVE RESULTS FROM ${targetSite.toUpperCase()}:` : 'LIVE WEB REFERENCES:');
    for (const w of webResults) {
      lines.push(`- ${w.title} (${w.host}): ${w.url}${w.snippet ? ` — ${w.snippet}` : ''}`);
    }
  }

  const appendixParts: string[] = [];
  if (videos.length > 0) {
    appendixParts.push(
      '### Related Videos\n' +
        videos.map((v) => `- [${v.title.replace(/[\[\]]/g, '')}](${v.url})`).join('\n')
    );
  }
  if (wantRichFetch && scrapedPages.length > 0) {
    const imgs = scrapedPages.flatMap((p) => p.images).slice(0, 6);
    if (imgs.length > 0) {
      appendixParts.push(
        '### Page Images\n' +
          imgs.map((img) => `![${img.alt.replace(/[\[\]]/g, '')}](${img.url})`).join('\n')
      );
    }
  }
  if (webResults.length > 0) {
    appendixParts.push(
      '### Web References\n' +
        webResults.map((w) => `- [${w.title.replace(/[\[\]]/g, '')}](${w.url})`).join('\n')
    );
  } else if (scrapedPages.length > 0) {
    appendixParts.push(
      '### Scraped Sources\n' +
        scrapedPages.map((p) => `- [${p.title.replace(/[\[\]]/g, '')}](${p.finalUrl})`).join('\n')
    );
  }

  return {
    videos,
    webResults,
    pageExcerpt,
    scrapedPages,
    duckdbTableSql,
    promptBlock: lines.join('\n'),
    markdownAppendix: appendixParts.length > 0 ? `\n\n${appendixParts.join('\n\n')}` : '',
  };
}
