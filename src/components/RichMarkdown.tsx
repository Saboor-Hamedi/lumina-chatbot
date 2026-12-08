import React, { memo, useEffect, useId, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import mermaid from 'mermaid';
import {
  Check,
  Code2,
  Copy,
  ExternalLink,
  Film,
  Image as ImageIcon,
  Maximize2,
  X,
} from 'lucide-react';
import { useTheme } from '../contexts/ThemeContext';

interface ExtractedMediaItem {
  kind: 'image' | 'video' | 'youtube';
  url: string;
  embedUrl?: string;
  title: string;
  host: string;
}

interface ExtractedLinkItem {
  url: string;
  title: string;
  host: string;
}

function safeParseHttpUrl(raw: string): URL | null {
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return u;
  } catch {
    return null;
  }
}

function getYouTubeId(url: URL): string | null {
  const host = url.hostname.replace(/^www\./, '');
  if (host === 'youtu.be') {
    const id = url.pathname.slice(1).split('/')[0];
    return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
  }
  if (host === 'youtube.com' || host === 'm.youtube.com') {
    const v = url.searchParams.get('v');
    if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
    const match = url.pathname.match(/^\/(?:embed|shorts)\/([a-zA-Z0-9_-]{11})/);
    if (match) return match[1];
  }
  return null;
}

function isDirectVideoPath(pathname: string): boolean {
  return /\.(mp4|webm|ogg|mov)$/i.test(pathname);
}

function isDirectImagePath(pathname: string): boolean {
  return /\.(png|jpe?g|webp|gif|svg|avif)$/i.test(pathname);
}

/**
 * Extracts images, videos (direct + YouTube), and external links from Markdown
 * so they can be showcased in clean max-3-column architectural grids.
 */
function extractRichAssets(markdown: string): {
  media: ExtractedMediaItem[];
  links: ExtractedLinkItem[];
} {
  const media: ExtractedMediaItem[] = [];
  const links: ExtractedLinkItem[] = [];
  const seenMedia = new Set<string>();
  const seenLinks = new Set<string>();

  // 1. Markdown Images ![alt](url)
  const imgRegex = /!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
  for (const match of markdown.matchAll(imgRegex)) {
    const alt = match[1]?.trim() || 'Visual reference';
    const parsed = safeParseHttpUrl(match[2] ?? '');
    if (!parsed || seenMedia.has(parsed.href)) continue;
    seenMedia.add(parsed.href);
    media.push({
      kind: 'image',
      url: parsed.href,
      title: alt,
      host: parsed.hostname.replace(/^www\./, ''),
    });
  }

  // 2. Markdown Links [label](url) (excluding images prefixed with !)
  const linkRegex = /(?<!!)\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
  for (const match of markdown.matchAll(linkRegex)) {
    const label = match[1]?.trim() || 'Reference';
    const parsed = safeParseHttpUrl(match[2] ?? '');
    if (!parsed) continue;
    const host = parsed.hostname.replace(/^www\./, '');

    const ytId = getYouTubeId(parsed);
    if (ytId) {
      if (!seenMedia.has(parsed.href)) {
        seenMedia.add(parsed.href);
        media.push({
          kind: 'youtube',
          url: parsed.href,
          embedUrl: `https://www.youtube-nocookie.com/embed/${ytId}`,
          title: label,
          host: 'youtube.com',
        });
      }
      continue;
    }

    if (isDirectVideoPath(parsed.pathname)) {
      if (!seenMedia.has(parsed.href)) {
        seenMedia.add(parsed.href);
        media.push({
          kind: 'video',
          url: parsed.href,
          title: label,
          host,
        });
      }
      continue;
    }

    if (isDirectImagePath(parsed.pathname)) {
      if (!seenMedia.has(parsed.href)) {
        seenMedia.add(parsed.href);
        media.push({
          kind: 'image',
          url: parsed.href,
          title: label,
          host,
        });
      }
      continue;
    }

    if (!seenLinks.has(parsed.href)) {
      seenLinks.add(parsed.href);
      links.push({
        url: parsed.href,
        title: label,
        host,
      });
    }
  }

  return {
    media: media.slice(0, 9),
    links: links.slice(0, 9),
  };
}

const MermaidDiagram = memo(function MermaidDiagram({
  code,
  isStreaming,
}: {
  code: string;
  isStreaming?: boolean;
}) {
  const { resolvedTheme } = useTheme();
  const uniqueId = useId().replace(/:/g, '');
  const containerRef = useRef<HTMLDivElement>(null);
  const [showSource, setShowSource] = useState(false);
  const [copied, setCopied] = useState(false);
  const [renderError, setRenderError] = useState<string | null>(null);

  useEffect(() => {
    if (showSource || isStreaming) return;
    let cancelled = false;

    const renderGraph = async () => {
      try {
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: 'strict',
          theme: resolvedTheme === 'dark' ? 'dark' : 'neutral',
          fontFamily: 'DM Sans, sans-serif',
          flowchart: { curve: 'linear', htmlLabels: false },
        });

        const { svg } = await mermaid.render(`lumina-mmd-${uniqueId}`, code.trim());
        if (!cancelled && containerRef.current) {
          // Safely parse SVG document without raw HTML injection
          const parser = new DOMParser();
          const doc = parser.parseFromString(svg, 'image/svg+xml');
          const svgEl = doc.documentElement;
          if (svgEl && svgEl.tagName.toLowerCase() === 'svg') {
            svgEl.setAttribute('class', 'max-w-full h-auto mx-auto');
            containerRef.current.replaceChildren(document.importNode(svgEl, true));
            setRenderError(null);
          } else {
            setRenderError('Invalid diagram output');
          }
        }
      } catch (err) {
        if (!cancelled) {
          setRenderError(err instanceof Error ? err.message : 'Unable to render diagram');
        }
      }
    };

    void renderGraph();
    return () => {
      cancelled = true;
    };
  }, [code, resolvedTheme, showSource, uniqueId, isStreaming]);

  const copyCode = () => {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div className="my-3.5 rounded-[5px] border border-[#D9DEE6] dark:border-[#262B36] bg-[#F8F9FB] dark:bg-[#11141A] overflow-hidden">
      <div className="px-3 py-1.5 border-b border-[#E3E7EE] dark:border-[#222732] flex items-center justify-between text-[11px] font-mono text-[#525A69] dark:text-[#8B94A7]">
        <span>mermaid diagram</span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowSource((v) => !v)}
            className="inline-flex items-center gap-1 hover:text-[#111318] dark:hover:text-[#ECEFF4] cursor-pointer"
          >
            <Code2 className="w-3 h-3" />
            <span>{showSource ? 'Diagram' : 'Source'}</span>
          </button>
          <button
            type="button"
            onClick={copyCode}
            className="inline-flex items-center gap-1 hover:text-[#111318] dark:hover:text-[#ECEFF4] cursor-pointer"
          >
            {copied ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
      </div>

      {showSource || isStreaming || renderError ? (
        <pre className="p-3.5 text-xs font-mono text-[#1E2430] dark:text-[#D7DCE5] overflow-x-auto leading-relaxed">
          <code>{code}</code>
        </pre>
      ) : (
        <div ref={containerRef} className="p-4 overflow-x-auto flex items-center justify-center min-h-[96px]" />
      )}
    </div>
  );
});

const CodeFence = memo(function CodeFence({
  language,
  code,
}: {
  language: string;
  code: string;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div className="my-3.5 rounded-[5px] border border-[#262B36] bg-[#11141A] overflow-hidden">
      <div className="px-3 py-1.5 border-b border-[#222732] flex items-center justify-between text-[11px] font-mono text-[#8B94A7]">
        <span>{language || 'code'}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 hover:text-white transition-colors cursor-pointer"
        >
          {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre className="p-3.5 text-xs font-mono text-[#E2E8F0] overflow-x-auto leading-relaxed">
        <code>{code}</code>
      </pre>
    </div>
  );
});

function ResilientMediaTile({
  item,
  onExpandImage,
}: {
  item: ExtractedMediaItem;
  onExpandImage: (item: ExtractedMediaItem) => void;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  if (item.kind === 'youtube' && item.embedUrl) {
    return (
      <div className="rounded-[5px] border border-[#D9DEE6] dark:border-[#262B36] bg-[#F5F6F8] dark:bg-[#11141A] overflow-hidden flex flex-col">
        <div className="aspect-video bg-black">
          <iframe
            src={item.embedUrl}
            title={item.title}
            className="w-full h-full border-0"
            allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
          />
        </div>
        <div className="px-2.5 py-2 flex items-center justify-between gap-2 text-xs">
          <span className="font-medium text-[#111318] dark:text-[#ECEFF4] truncate">{item.title}</span>
          <a
            href={item.url}
            target="_blank"
            rel="noreferrer"
            className="text-[#525A69] dark:text-[#8B94A7] hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] shrink-0"
            aria-label={`Open ${item.title}`}
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>
    );
  }

  if (item.kind === 'video') {
    return (
      <div className="rounded-[5px] border border-[#D9DEE6] dark:border-[#262B36] bg-[#F5F6F8] dark:bg-[#11141A] overflow-hidden flex flex-col">
        <div className="aspect-video bg-black flex items-center justify-center">
          <video controls preload="metadata" className="w-full h-full object-contain">
            <source src={item.url} />
          </video>
        </div>
        <div className="px-2.5 py-2 flex items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 font-medium text-[#111318] dark:text-[#ECEFF4] truncate">
            <Film className="w-3.5 h-3.5 text-[#525A69] shrink-0" />
            <span className="truncate">{item.title}</span>
          </span>
          <span className="font-mono text-[10px] text-[#525A69] dark:text-[#8B94A7] shrink-0">
            {item.host}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="group rounded-[5px] border border-[#D9DEE6] dark:border-[#262B36] bg-[#F5F6F8] dark:bg-[#11141A] overflow-hidden flex flex-col">
      <div className="aspect-video relative bg-[#EAECEF] dark:bg-[#0E1014] overflow-hidden">
        {imgFailed ? (
          <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 px-3 text-center text-[#525A69] dark:text-[#8B94A7]">
            <ImageIcon className="w-5 h-5 opacity-60" />
            <span className="text-[11px] truncate max-w-full">{item.title}</span>
          </div>
        ) : (
          <img
            src={item.url}
            alt={item.title}
            referrerPolicy="no-referrer"
            loading="lazy"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover"
          />
        )}
        {!imgFailed && (
          <button
            type="button"
            onClick={() => onExpandImage(item)}
            className="opacity-0 group-hover:opacity-100 absolute top-2 right-2 p-1.5 rounded-[5px] bg-[#111318]/80 text-white transition-opacity cursor-pointer"
            aria-label="Preview image"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
      <div className="px-2.5 py-2 flex items-center justify-between gap-2 text-xs">
        <span className="font-medium text-[#111318] dark:text-[#ECEFF4] truncate">{item.title}</span>
        <span className="font-mono text-[10px] text-[#525A69] dark:text-[#8B94A7] shrink-0">
          {item.host}
        </span>
      </div>
    </div>
  );
}

export const RichMarkdown = memo(function RichMarkdown({
  content,
  isStreaming = false,
}: {
  content: string;
  isStreaming?: boolean;
}) {
  const [lightboxItem, setLightboxItem] = useState<ExtractedMediaItem | null>(null);

  const { media, links } = useMemo(() => extractRichAssets(content), [content]);

  return (
    <div className="space-y-4">
      <div className="lumina-prose text-[#1E2430] dark:text-[#DCE1EA]">
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          components={{
            code({ className, children, ...props }) {
              const match = /language-([\w-]+)/.exec(className || '');
              const text = String(children).replace(/\n$/, '');
              const isBlock = Boolean(match) || text.includes('\n');

              if (match?.[1] === 'mermaid') {
                return <MermaidDiagram code={text} isStreaming={isStreaming} />;
              }

              if (isBlock) {
                return <CodeFence language={match?.[1] || 'text'} code={text} />;
              }

              return (
                <code className={className} {...props}>
                  {children}
                </code>
              );
            },
            pre({ children }) {
              return <>{children}</>;
            },
            // Suppress raw inline <img> duplicates when already showcased in the 3-column visual grid
            img({ src, alt }) {
              const parsed = src ? safeParseHttpUrl(src) : null;
              if (!parsed) return null;
              return (
                <span className="inline-flex items-center gap-1 text-xs font-mono text-[#525A69] dark:text-[#8B94A7] px-1.5 py-0.5 rounded-[5px] bg-[#F5F6F8] dark:bg-[#11141A] border border-[#D9DEE6] dark:border-[#262B36]">
                  <ImageIcon className="w-3 h-3" />
                  <span>{alt || parsed.hostname}</span>
                </span>
              );
            },
            a({ href, children }) {
              const parsed = href ? safeParseHttpUrl(href) : null;
              if (!parsed) return <span>{children}</span>;
              return (
                <a href={parsed.href} target="_blank" rel="noreferrer">
                  {children}
                </a>
              );
            },
          }}
        >
          {content}
        </ReactMarkdown>
      </div>

      {/* Max 3-Column Visual Media Grid (Images & Videos) */}
      {media.length > 0 && (
        <div className="space-y-2 pt-1">
          <p className="text-[11px] font-medium text-[#525A69] dark:text-[#8B94A7]">
            Media ({media.length})
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {media.map((item) => (
              <ResilientMediaTile
                key={item.url}
                item={item}
                onExpandImage={setLightboxItem}
              />
            ))}
          </div>
        </div>
      )}

      {/* Max 3-Column Reference Links Grid */}
      {links.length > 0 && (
        <div className="space-y-2 pt-1">
          <p className="text-[11px] font-medium text-[#525A69] dark:text-[#8B94A7]">
            Referenced Links ({links.length})
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {links.map((lnk) => (
              <a
                key={lnk.url}
                href={lnk.url}
                target="_blank"
                rel="noreferrer"
                className="group p-2.5 rounded-[5px] border border-[#D9DEE6] dark:border-[#262B36] bg-[#F8F9FB] dark:bg-[#11141A] hover:border-[#1D4ED8] dark:hover:border-[#3B82F6] transition-colors flex flex-col justify-between gap-1.5 min-w-0"
              >
                <span className="text-xs font-medium text-[#111318] dark:text-[#ECEFF4] group-hover:text-[#1D4ED8] dark:group-hover:text-[#60A5FA] line-clamp-2 leading-snug">
                  {lnk.title}
                </span>
                <span className="flex items-center justify-between gap-2 text-[11px] font-mono text-[#525A69] dark:text-[#8B94A7]">
                  <span className="truncate">{lnk.host}</span>
                  <ExternalLink className="w-3 h-3 shrink-0 opacity-70 group-hover:opacity-100" />
                </span>
              </a>
            ))}
          </div>
        </div>
      )}

      {/* Lightbox Modal for Images */}
      {lightboxItem && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-6"
          onClick={() => setLightboxItem(null)}
        >
          <div
            className="max-w-4xl w-full rounded-[5px] bg-[#161920] border border-[#262B36] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-2.5 border-b border-[#262B36] flex items-center justify-between text-xs text-[#ECEFF4]">
              <span className="truncate font-medium">{lightboxItem.title}</span>
              <button
                type="button"
                onClick={() => setLightboxItem(null)}
                className="p-1 rounded-[5px] text-[#8B94A7] hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 flex items-center justify-center bg-[#0E1014]">
              <img
                src={lightboxItem.url}
                alt={lightboxItem.title}
                referrerPolicy="no-referrer"
                className="max-h-[75vh] max-w-full object-contain rounded-[5px]"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
});
