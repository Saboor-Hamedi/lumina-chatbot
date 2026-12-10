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
  /\b(search\s+(online|the\s+web|google|internet|on|in|for)|web\s+search|website|websites|online\s+(article|articles|source|sources|link|links|resources)|latest\s+news|look\s+up\s+(online|on)|find\s+(online|on\s+the\s+web|websites?|links?|on\s+\w+))\b/i;

export function isCasualGreeting(query: string): boolean {
  const trimmed = query.trim();
  if (!trimmed) return true;
  return GREETING_RE.test(trimmed);
}

function extractDirectUrl(query: string): string | null {
  const match = query.match(/https?:\/\/[^\s<>()]+/i);
  if (!match) return null;
  const raw = match[0].replace(/[.,;!?]+$/, '');
  try {
    const u = new URL(raw);
    if (u.hostname === 'localhost' || u.hostname === '127.0.0.1' || u.hostname.startsWith('192.168.') || u.hostname.startsWith('10.')) {
      return null;
    }
    return u.href;
  } catch {
    return null;
  }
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
  targetSite: string | null;
  directUrl: string | null;
} {
  const trimmed = query.trim();
  if (trimmed.length < 4 || isCasualGreeting(trimmed)) {
    return { wantVideos: false, wantWeb: false, targetSite: null, directUrl: null };
  }
  const directUrl = extractDirectUrl(trimmed);
  const wantVideos = VIDEO_INTENT_RE.test(trimmed);
  const targetSite = extractTargetSite(trimmed);
  const wantWeb = Boolean(targetSite) || WEB_INTENT_RE.test(trimmed);
  return { wantVideos, wantWeb, targetSite, directUrl };
}

/** Read a user-provided public web page and return a clean text excerpt. */
async function fetchPageSummary(url: string): Promise<string> {
  try {
    const res = await fetch(url, {
      headers: FETCH_HEADERS,
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return '';
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('text/') && !ct.includes('json') && !ct.includes('xml')) return '';
    const raw = await res.text();
    const titleMatch = raw.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = titleMatch ? titleMatch[1].replace(/\s+/g, ' ').trim() : url;
    const cleaned = raw
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 1800);
    return `PAGE CONTENT (${title} — ${url}):\n${cleaned}`;
  } catch {
    return '';
  }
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
 * or direct URL page content ONLY when the user explicitly requests them.
 */
export async function gatherSmartOnlineContext(query: string): Promise<SmartOnlineContext> {
  const cleanQuery = query.trim();
  const { wantVideos, wantWeb, targetSite, directUrl } = classifyOnlineSearchIntent(cleanQuery);
  if (!wantVideos && !wantWeb && !directUrl) {
    return { videos: [], webResults: [], pageExcerpt: '', promptBlock: '', markdownAppendix: '' };
  }

  let searchTerms = cleanQuery
    .replace(/https?:\/\/[^\s<>()]+/gi, ' ')
    .replace(
      /\b(please|can you|could you|search|find|look up|show me|give me|on youtube|youtube|videos?|online|on the web|web|websites?|links?)\b/gi,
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

  const webSearchPromise = (() => {
    if (!wantWeb) return Promise.resolve<FreeWebResult[]>([]);
    if (targetSite === 'github.com') return searchGitHubFree(searchTerms, 4);
    if (targetSite === 'arxiv.org') return searchArxivFree(searchTerms, 4);
    return searchWebFree(targetSite ? `site:${targetSite} ${searchTerms}` : searchTerms, 4);
  })();

  const [videos, webResults, pageExcerpt] = await Promise.all([
    wantVideos ? searchYouTubeFree(searchTerms, 3) : Promise.resolve([]),
    webSearchPromise,
    directUrl ? fetchPageSummary(directUrl) : Promise.resolve(''),
  ]);

  if (videos.length === 0 && webResults.length === 0 && !pageExcerpt) {
    return { videos, webResults, pageExcerpt, promptBlock: '', markdownAppendix: '' };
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
  if (webResults.length > 0) {
    appendixParts.push(
      '### Web References\n' +
        webResults.map((w) => `- [${w.title.replace(/[\[\]]/g, '')}](${w.url})`).join('\n')
    );
  }

  return {
    videos,
    webResults,
    pageExcerpt,
    promptBlock: lines.join('\n'),
    markdownAppendix: appendixParts.length > 0 ? `\n\n${appendixParts.join('\n\n')}` : '',
  };
}
