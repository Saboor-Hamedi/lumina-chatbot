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
    <div className="my-4 rounded-[13px] border border-black/[0.085] dark:border-white/[0.085] bg-[#FAFBFD] dark:bg-[#0F121B] overflow-hidden shadow-[0_2px_10px_-4px_rgba(15,23,42,0.06)] dark:shadow-[0_8px_22px_-8px_rgba(0,0,0,0.5)]">
      <div className="h-9 px-3.5 border-b border-black/[0.06] dark:border-white/[0.07] bg-[#F2F5FA] dark:bg-[#161B26] flex items-center justify-between gap-2 text-[11px] font-mono text-[#525A69] dark:text-[#94A3B8]">
        <div className="flex items-center gap-2 min-w-0">
          <Terminal className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA] shrink-0" />
          <span className="font-semibold lowercase tracking-tight text-[#181B20] dark:text-[#E6EAF2]">
            {language || 'text'}
          </span>
          <span className="opacity-35">·</span>
          <span className="text-[10.5px] text-[#6B7280] dark:text-[#7D8596] tabular-nums">
            {lineCount} {lineCount === 1 ? 'line' : 'lines'}
          </span>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowLineNumbers((v) => !v)}
            data-lumina-tooltip={showLineNumbers ? 'Hide line numbers' : 'Show line numbers'}
            className={`w-6 h-6 rounded-[6px] inline-flex items-center justify-center transition-colors cursor-pointer ${
              showLineNumbers
                ? 'bg-black/[0.07] dark:bg-white/[0.1] text-[#181B20] dark:text-[#ECEFF4]'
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
            className={`w-6 h-6 rounded-[6px] inline-flex items-center justify-center transition-colors cursor-pointer ${
              wrapLines
                ? 'bg-black/[0.07] dark:bg-white/[0.1] text-[#181B20] dark:text-[#ECEFF4]'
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
              className="h-6 px-1.5 rounded-[6px] inline-flex items-center gap-1 hover:bg-black/[0.05] dark:hover:bg-white/[0.07] text-[#374151] dark:text-[#CBD5E1] transition-colors cursor-pointer"
            >
              {collapsed ? <ChevronDown className="w-3 h-3" /> : <ChevronUp className="w-3 h-3" />}
              <span>{collapsed ? 'Expand' : 'Fold'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleDownload}
            data-lumina-tooltip="Save snippet locally"
            className="w-6 h-6 rounded-[6px] inline-flex items-center justify-center hover:bg-black/[0.05] dark:hover:bg-white/[0.07] text-[#374151] dark:text-[#CBD5E1] transition-colors cursor-pointer"
            aria-label="Download code snippet"
          >
            <Download className="w-3 h-3" />
          </button>

          <button
            type="button"
            onClick={handleCopy}
            className={`h-6 ml-0.5 px-2 rounded-[6px] inline-flex items-center gap-1 transition-colors cursor-pointer ${
              copied
                ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400'
                : 'hover:bg-black/[0.055] dark:hover:bg-white/[0.08] text-[#374151] dark:text-[#CBD5E1]'
            }`}
          >
            {copied ? (
              <Check className="w-3 h-3" />
            ) : (
              <Copy className="w-3 h-3" />
            )}
            <span className="font-sans text-[11px] font-medium">{copied ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
      </div>

      <div className="overflow-x-auto island-scroll">
        <pre
          className={`py-3.5 px-3 text-[12.5px] font-mono leading-[1.62] text-[#0F172A] dark:text-[#E2E8F0] m-0 bg-transparent ${
            wrapLines ? 'whitespace-pre-wrap break-words' : 'whitespace-pre'
          }`}
        >
          <code className="block">
            {visibleLines.map((lineNode, idx) => (
              <div key={idx} className="flex items-start gap-3 px-1.5 hover:bg-black/[0.025] dark:hover:bg-white/[0.03] rounded-[4px]">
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
          className="w-full py-2 border-t border-black/[0.06] dark:border-white/[0.07] bg-[#F2F5FA]/80 dark:bg-[#161B26]/80 text-[11px] font-mono text-[#2563EB] dark:text-[#60A5FA] hover:underline cursor-pointer"
        >
          Show remaining {lineCount - 10} lines…
        </button>
      )}
    </div>
  );
});
