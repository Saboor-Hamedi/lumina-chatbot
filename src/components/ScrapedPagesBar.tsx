import React, { useState } from 'react';
import {
  Check,
  Copy,
  Database,
  Download,
  Eye,
  EyeOff,
  Globe,
  Loader2,
  Table2,
} from 'lucide-react';
import { apiJson } from '../lib/apiClient';
import { CodeBlockWrapper } from './CodeBlockWrapper';
import type { ScrapedPageMeta } from '../types/lumina';

interface ScrapedPagesBarProps {
  pages: ScrapedPageMeta[];
  messageId?: number;
  onSaved?: (url: string, paperId: number) => void;
  onNotify?: (
    title: string,
    description: string,
    variant?: 'info' | 'success' | 'warning' | 'error'
  ) => void;
}

function slugifyTitle(title: string): string {
  const cleaned = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return cleaned || 'scraped-page';
}

function formatStrategyBadge(strategy?: string): string | null {
  if (!strategy) return null;
  switch (strategy) {
    case 'direct-json':
      return 'JSON';
    case 'direct-csv':
      return 'CSV';
    case 'direct-text':
      return 'Text';
    case 'reader-fallback':
      return 'Reader';
    case 'github-api':
      return 'GitHub';
    case 'arxiv-api':
      return 'arXiv';
    case 'wikipedia-api':
      return 'Wiki';
    default:
      return 'HTML';
  }
}

export function ScrapedPagesBar({
  pages,
  messageId,
  onSaved,
  onNotify,
}: ScrapedPagesBarProps) {
  const [savingUrl, setSavingUrl] = useState<string | null>(null);
  const [savedIds, setSavedIds] = useState<Record<string, number>>({});
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);

  if (!pages || pages.length === 0) return null;

  const buildFullMarkdown = (page: ScrapedPageMeta) =>
    [
      `# ${page.title}`,
      `> Source: ${page.finalUrl || page.url}`,
      page.siteName ? `> Site: ${page.siteName}` : '',
      '',
      page.cleanMarkdown,
    ]
      .filter(Boolean)
      .join('\n');

  const handleSaveToDb = async (page: ScrapedPageMeta) => {
    if (savingUrl) return;
    setSavingUrl(page.url);
    try {
      const resp = await apiJson<{
        saved: boolean;
        summary: { paperId: number; chunksCreated: number; title: string };
      }>('/api/scrape/save', {
        method: 'POST',
        body: JSON.stringify({
          url: page.finalUrl || page.url,
          title: page.title,
          siteName: page.siteName,
          cleanMarkdown: page.cleanMarkdown,
          messageId,
        }),
      });
      setSavedIds((prev) => ({ ...prev, [page.url]: resp.summary.paperId }));
      onSaved?.(page.url, resp.summary.paperId);
      onNotify?.(
        'Saved to local database',
        `"${resp.summary.title}" indexed (${resp.summary.chunksCreated} chunks).`,
        'info'
      );
    } catch (err) {
      onNotify?.(
        'Could not save scraped page',
        err instanceof Error ? err.message : 'Connect PostgreSQL in Settings → Migration & Database first.',
        'warning'
      );
    } finally {
      setSavingUrl(null);
    }
  };

  const handleDownloadMarkdown = (page: ScrapedPageMeta) => {
    try {
      const md = buildFullMarkdown(page);
      const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = `${slugifyTitle(page.title)}.md`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(blobUrl);
    } catch {
      // Ignore download failure
    }
  };

  const handleCopyMarkdown = (page: ScrapedPageMeta) => {
    const md = buildFullMarkdown(page);
    navigator.clipboard?.writeText(md).catch(() => {});
    setCopiedUrl(page.url);
    window.setTimeout(() => setCopiedUrl((prev) => (prev === page.url ? null : prev)), 1500);
  };

  return (
    <div className="mt-3 space-y-2">
      {pages.map((page) => {
        const paperId = page.savedPaperId ?? savedIds[page.url];
        const isSaving = savingUrl === page.url;
        const isPreviewOpen = previewUrl === page.url;
        const isCopied = copiedUrl === page.url;
        const strategyBadge = formatStrategyBadge(page.scrapeStrategy);

        return (
          <div
            key={page.url}
            className="rounded-xl border border-black/[0.08] dark:border-white/[0.09] bg-[#F8F9FB] dark:bg-[#141720] px-3.5 py-2.5 space-y-2 shadow-[0_1px_4px_-2px_rgba(15,23,42,0.06)] dark:shadow-[0_4px_14px_-4px_rgba(0,0,0,0.35)]"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0 flex items-center gap-2">
                <span className="w-6 h-6 rounded-md bg-[#2563EB]/10 dark:bg-[#60A5FA]/15 text-[#2563EB] dark:text-[#60A5FA] flex items-center justify-center shrink-0">
                  <Globe className="w-3.5 h-3.5" />
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-xs font-medium text-[#181B20] dark:text-[#ECEFF4] truncate">
                      {page.title}
                    </span>
                    {strategyBadge && (
                      <span className="shrink-0 px-1.5 py-0.5 rounded bg-black/[0.05] dark:bg-white/[0.07] text-[9.5px] font-mono uppercase tracking-wider text-[#525A69] dark:text-[#9CA3B4]">
                        {strategyBadge}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[10.5px] font-mono text-[#6B7280] dark:text-[#8E95A5]">
                    <span className="truncate max-w-[180px]">{page.siteName}</span>
                    <span>· {page.wordCount.toLocaleString()} words</span>
                    {page.tablesCount > 0 && (
                      <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                        <Table2 className="w-3 h-3" />
                        {page.tablesCount} {page.tablesCount === 1 ? 'table' : 'tables'}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setPreviewUrl(isPreviewOpen ? null : page.url)}
                  className="h-7 px-2 rounded-md border border-black/[0.09] dark:border-white/[0.1] bg-white dark:bg-[#1D2027] text-[11px] font-medium text-[#374151] dark:text-[#C5CBD8] hover:border-[#2563EB]/50 inline-flex items-center gap-1 cursor-pointer transition-colors"
                >
                  {isPreviewOpen ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                  <span>{isPreviewOpen ? 'Hide' : 'Preview'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleCopyMarkdown(page)}
                  data-lumina-tooltip="Copy cleaned Markdown"
                  className="h-7 px-2 rounded-md border border-black/[0.09] dark:border-white/[0.1] bg-white dark:bg-[#1D2027] text-[11px] font-medium text-[#374151] dark:text-[#C5CBD8] hover:border-[#2563EB]/50 inline-flex items-center gap-1 cursor-pointer transition-colors"
                >
                  {isCopied ? (
                    <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                  <span className="hidden sm:inline">{isCopied ? 'Copied' : 'Copy'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleDownloadMarkdown(page)}
                  data-lumina-tooltip="Download cleaned Markdown offline"
                  className="h-7 px-2 rounded-md border border-black/[0.09] dark:border-white/[0.1] bg-white dark:bg-[#1D2027] text-[11px] font-medium text-[#374151] dark:text-[#C5CBD8] hover:border-[#2563EB]/50 inline-flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <Download className="w-3 h-3" />
                  <span>Save .md</span>
                </button>

                {paperId ? (
                  <span className="h-7 px-2.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-[11px] font-medium inline-flex items-center gap-1">
                    <Check className="w-3 h-3" />
                    <span>Saved #{paperId}</span>
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => void handleSaveToDb(page)}
                    className="h-7 px-2.5 rounded-md bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
                  >
                    {isSaving ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Database className="w-3 h-3" />
                    )}
                    <span>{isSaving ? 'Saving…' : 'Save to DB'}</span>
                  </button>
                )}
              </div>
            </div>

            {isPreviewOpen && (
              <div className="pt-1">
                <CodeBlockWrapper language="markdown" code={page.cleanMarkdown} />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
