import React, { memo, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Hash,
  Terminal,
  WrapText,
} from 'lucide-react';
import {
  getFileExtensionForLanguage,
  renderOfflineHighlightedLines,
} from '../lib/offlineSyntaxHighlighter';

interface CodeBlockWrapperProps {
  language: string;
  code: string;
}

const COLLAPSE_THRESHOLD_LINES = 22;

export const CodeBlockWrapper = memo(function CodeBlockWrapper({
  language,
  code,
}: CodeBlockWrapperProps) {
  const [copied, setCopied] = useState(false);
  const [showLineNumbers, setShowLineNumbers] = useState(() => code.split('\n').length >= 4);
  const [wrapLines, setWrapLines] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  const lines = useMemo(() => renderOfflineHighlightedLines(code, language), [code, language]);
  const lineCount = lines.length;
  const isLong = lineCount > COLLAPSE_THRESHOLD_LINES;

  const handleCopy = () => {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  const handleDownload = () => {
    try {
      const ext = getFileExtensionForLanguage(language);
      const blob = new Blob([code], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `lumina-snippet.${ext}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {
      // Ignore blob fallback errors
    }
  };

  const visibleLines = collapsed ? lines.slice(0, 10) : lines;

  return (
    <div className="my-3.5 rounded-xl border border-black/[0.09] dark:border-white/[0.09] bg-[#F8FAFC] dark:bg-[#0F131C] overflow-hidden shadow-xs">
      <div className="px-3.5 py-2 border-b border-black/[0.06] dark:border-white/[0.07] bg-[#F1F5F9] dark:bg-[#161B26] flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[#475569] dark:text-[#94A3B8]">
        <div className="flex items-center gap-2 min-w-0">
          <Terminal className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA] shrink-0" />
          <span className="font-semibold lowercase tracking-tight text-[#1E293B] dark:text-[#E2E8F0]">
            {language || 'text'}
          </span>
          <span className="text-[10px] text-[#64748B] dark:text-[#6B7280] tabular-nums">
            {lineCount} line{lineCount === 1 ? '' : 's'}
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setShowLineNumbers((v) => !v)}
            data-lumina-tooltip={showLineNumbers ? 'Hide line numbers' : 'Show line numbers'}
            className={`p-1 rounded-md transition-colors cursor-pointer ${
              showLineNumbers
                ? 'bg-black/[0.06] dark:bg-white/[0.09] text-[#1E293B] dark:text-[#E2E8F0]'
                : 'hover:bg-black/[0.05] dark:hover:bg-white/[0.07]'
            }`}
            aria-label="Toggle line numbers"
          >
            <Hash className="w-3 h-3" />
          </button>

          <button
            type="button"
            onClick={() => setWrapLines((v) => !v)}
            data-lumina-tooltip={wrapLines ? 'Disable line wrap' : 'Wrap long lines'}
            className={`p-1 rounded-md transition-colors cursor-pointer ${
              wrapLines
                ? 'bg-black/[0.06] dark:bg-white/[0.09] text-[#1E293B] dark:text-[#E2E8F0]'
                : 'hover:bg-black/[0.05] dark:hover:bg-white/[0.07]'
            }`}
            aria-label="Toggle line wrap"
          >
            <WrapText className="w-3 h-3" />
          </button>

          {isLong && (
            <button
              type="button"
              onClick={() => setCollapsed((v) => !v)}
              data-lumina-tooltip={collapsed ? 'Expand full snippet' : 'Collapse snippet'}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md hover:bg-black/[0.05] dark:hover:bg-white/[0.07] text-[#334155] dark:text-[#CBD5E1] transition-colors cursor-pointer"
            >
              {collapsed ? <ChevronDown className="w-3 h-3" /> : <ChevronUp className="w-3 h-3" />}
              <span>{collapsed ? 'Expand' : 'Fold'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleDownload}
            data-lumina-tooltip="Save snippet locally"
            className="p-1 rounded-md hover:bg-black/[0.05] dark:hover:bg-white/[0.07] text-[#334155] dark:text-[#CBD5E1] transition-colors cursor-pointer"
            aria-label="Download code snippet"
          >
            <Download className="w-3 h-3" />
          </button>

          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md hover:bg-black/[0.05] dark:hover:bg-white/[0.07] text-[#334155] dark:text-[#CBD5E1] transition-colors cursor-pointer"
          >
            {copied ? (
              <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <Copy className="w-3 h-3" />
            )}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <pre
          className={`py-3.5 px-3 text-[12.5px] font-mono leading-[1.6] text-[#0F172A] dark:text-[#E2E8F0] m-0 bg-transparent ${
            wrapLines ? 'whitespace-pre-wrap break-words' : 'whitespace-pre'
          }`}
        >
          <code className="block">
            {visibleLines.map((lineNode, idx) => (
              <div key={idx} className="flex items-start gap-3 px-1 hover:bg-black/[0.025] dark:hover:bg-white/[0.025] rounded-xs">
                {showLineNumbers && (
                  <span className="select-none text-right w-7 shrink-0 text-[11px] text-[#94A3B8] dark:text-[#4B5563] tabular-nums">
                    {idx + 1}
                  </span>
                )}
                <span className="min-w-0 flex-1">{lineNode}</span>
              </div>
            ))}
          </code>
        </pre>
      </div>

      {collapsed && (
        <button
          type="button"
          onClick={() => setCollapsed(false)}
          className="w-full py-1.5 border-t border-black/[0.06] dark:border-white/[0.07] bg-[#F1F5F9]/70 dark:bg-[#161B26]/70 text-[11px] font-mono text-[#2563EB] dark:text-[#60A5FA] hover:underline cursor-pointer"
        >
          Show remaining {lineCount - 10} lines…
        </button>
      )}
    </div>
  );
});
