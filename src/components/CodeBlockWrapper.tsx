import React, { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  Download,
  Hash,
  Loader2,
  Maximize2,
  Pencil,
  Play,
  RotateCcw,
  Terminal,
  WrapText,
  X,
  ZoomIn,
} from 'lucide-react';
import { apiJson } from '../lib/apiClient';
import {
  getFileExtensionForLanguage,
  renderOfflineHighlightedLines,
} from '../lib/offlineSyntaxHighlighter';

interface CodeRunFigure {
  name: string;
  mimeType: 'image/png' | 'image/svg+xml' | 'text/html';
  dataUrl?: string;
  html?: string;
  svg?: string;
}

interface CodeRunResult {
  ok: boolean;
  runtime: string;
  language: string;
  stdout: string;
  stderr: string;
  exitCode: number | null;
  timedOut: boolean;
  durationMs: number;
  figures: CodeRunFigure[];
  hint?: string;
}

interface CodeBlockWrapperProps {
  language: string;
  code: string;
  autoRun?: boolean;
}

const COLLAPSE_THRESHOLD_LINES = 22;

const LOCAL_EXEC_LANGS = new Set([
  'python',
  'py',
  'python3',
  'javascript',
  'js',
  'mjs',
  'cjs',
  'node',
  'typescript',
  'ts',
  'mts',
]);

const PREVIEW_EXEC_LANGS = new Set(['html', 'htm', 'svg']);

function getRunKind(langRaw: string, code: string): 'local' | 'html-preview' | 'svg-preview' | null {
  const lang = (langRaw || '').trim().toLowerCase();
  if (LOCAL_EXEC_LANGS.has(lang)) return 'local';
  if (lang === 'svg' || ((lang === 'xml' || lang === '') && /^\s*<svg[\s>]/i.test(code))) {
    return 'svg-preview';
  }
  if (PREVIEW_EXEC_LANGS.has(lang)) return 'html-preview';
  return null;
}

function buildHtmlPreviewDoc(raw: string, isSvg: boolean): string {
  if (isSvg) {
    return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  html, body { margin: 0; padding: 12px; background: #ffffff; display: flex; align-items: center; justify-content: center; min-height: 100%; box-sizing: border-box; font-family: system-ui, sans-serif; }
  svg { max-width: 100%; height: auto; }
</style>
</head>
<body>${raw}</body>
</html>`;
  }
  if (/<html[\s>]/i.test(raw) || /<!doctype/i.test(raw)) {
    return raw;
  }
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  html, body { margin: 0; padding: 12px; background: #ffffff; color: #0f172a; font-family: system-ui, -apple-system, sans-serif; box-sizing: border-box; }
  canvas { max-width: 100%; display: block; margin: 0 auto; }
  svg { max-width: 100%; height: auto; display: block; margin: 0 auto; }
</style>
</head>
<body>${raw}</body>
</html>`;
}

export const CodeBlockWrapper = memo(function CodeBlockWrapper({
  language,
  code,
  autoRun = false,
}: CodeBlockWrapperProps) {
  const [source, setSource] = useState(code);
  const [dirty, setDirty] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copiedOut, setCopiedOut] = useState(false);
  const [showLineNumbers, setShowLineNumbers] = useState(() => code.split('\n').length >= 4);
  const [wrapLines, setWrapLines] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  const [isRunning, setIsRunning] = useState(false);
  const [runResult, setRunResult] = useState<CodeRunResult | null>(null);
  const [previewDoc, setPreviewDoc] = useState<string | null>(null);
  const [previewTall, setPreviewTall] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const [zoomFigure, setZoomFigure] = useState<CodeRunFigure | null>(null);

  useEffect(() => {
    if (!dirty) {
      setSource(code);
    }
  }, [code, dirty]);

  const runKind = useMemo(() => getRunKind(language, source), [language, source]);
  const lines = useMemo(() => renderOfflineHighlightedLines(source, language), [source, language]);
  const lineCount = lines.length;
  const isLong = lineCount > COLLAPSE_THRESHOLD_LINES;

  const handleRun = useCallback(async () => {
    if (!runKind || isRunning) return;
    setRunError(null);

    if (runKind === 'svg-preview' || runKind === 'html-preview') {
      setPreviewDoc(buildHtmlPreviewDoc(source, runKind === 'svg-preview'));
      setRunResult(null);
      return;
    }

    setIsRunning(true);
    setPreviewDoc(null);
    try {
      const res = await apiJson<CodeRunResult>('/api/code/run', {
        method: 'POST',
        body: JSON.stringify({
          language: language || 'python',
          code: source,
          timeoutMs: 25_000,
        }),
      });
      setRunResult(res);
    } catch (err) {
      setRunResult(null);
      setRunError(err instanceof Error ? err.message : 'Unable to execute code locally.');
    } finally {
      setIsRunning(false);
    }
  }, [isRunning, language, runKind, source]);

  useEffect(() => {
    if (autoRun && (runKind === 'svg-preview' || runKind === 'html-preview')) {
      setPreviewDoc(buildHtmlPreviewDoc(source, runKind === 'svg-preview'));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoRun, runKind]);

  const handleCopy = () => {
    navigator.clipboard?.writeText(source).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  const handleCopyOutput = () => {
    if (!runResult) return;
    const text = [runResult.stdout, runResult.stderr].filter(Boolean).join('\n').trim();
    if (!text) return;
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedOut(true);
    window.setTimeout(() => setCopiedOut(false), 1600);
  };

  const handleDownload = () => {
    try {
      const ext = getFileExtensionForLanguage(language);
      const blob = new Blob([source], { type: 'text/plain;charset=utf-8' });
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

  const handleDownloadFigure = (fig: CodeRunFigure) => {
    try {
      if (fig.dataUrl) {
        const a = document.createElement('a');
        a.href = fig.dataUrl;
        a.download = fig.name || 'lumina-figure.png';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      } else if (fig.svg) {
        const blob = new Blob([fig.svg], { type: 'image/svg+xml;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fig.name || 'lumina-figure.svg';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      } else if (fig.html) {
        const blob = new Blob([fig.html], { type: 'text/html;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fig.name || 'lumina-figure.html';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }
    } catch {
      // Ignore download errors
    }
  };

  const handleEditorKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && runKind) {
      e.preventDefault();
      void handleRun();
    }
  };

  const visibleLines = collapsed ? lines.slice(0, 10) : lines;
  const editorRows = Math.min(24, Math.max(4, source.split('\n').length + 1));
  const hasOutput = Boolean(runResult || previewDoc || runError);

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
          {runResult && (
            <span
              className={`hidden sm:inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium ${
                runResult.ok
                  ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                  : 'bg-rose-500/12 text-rose-700 dark:text-rose-300'
              }`}
            >
              {runResult.ok ? 'OK' : `exit ${runResult.exitCode ?? '?'}`} · {runResult.durationMs}ms
            </span>
          )}
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          {runKind && (
            <button
              type="button"
              disabled={isRunning}
              onClick={() => void handleRun()}
              data-lumina-tooltip={
                runKind === 'local'
                  ? `Run ${language || 'code'} locally (captures stdout & figures)`
                  : 'Render live interactive preview'
              }
              className="h-6 mr-1 px-2.5 rounded-[6px] bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-55 text-white font-sans text-[11px] font-medium inline-flex items-center gap-1 transition-colors cursor-pointer"
            >
              {isRunning ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <Play className="w-2.5 h-2.5 fill-current" />
              )}
              <span>
                {isRunning
                  ? 'Running…'
                  : hasOutput
                    ? 'Re-run'
                    : runKind === 'local'
                      ? 'Run'
                      : 'Preview'}
              </span>
            </button>
          )}

          {runKind && (
            <button
              type="button"
              onClick={() => setIsEditing((v) => !v)}
              data-lumina-tooltip={isEditing ? 'Switch to highlighted view' : 'Edit & run code'}
              className={`w-6 h-6 rounded-[6px] inline-flex items-center justify-center transition-colors cursor-pointer ${
                isEditing
                  ? 'bg-black/[0.07] dark:bg-white/[0.1] text-[#181B20] dark:text-[#ECEFF4]'
                  : 'hover:bg-black/[0.05] dark:hover:bg-white/[0.07]'
              }`}
              aria-label="Toggle code editor"
            >
              {isEditing ? <Code2 className="w-3 h-3" /> : <Pencil className="w-3 h-3" />}
            </button>
          )}

          {!isEditing && (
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
          )}

          {!isEditing && (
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
          )}

          {isLong && !isEditing && (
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
            {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
            <span className="font-sans text-[11px] font-medium">{copied ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
      </div>

      {isEditing ? (
        <div className="bg-white dark:bg-[#0B0E15]">
          <textarea
            value={source}
            rows={editorRows}
            spellCheck={false}
            onKeyDown={handleEditorKeyDown}
            onChange={(e) => {
              setDirty(true);
              setSource(e.target.value);
            }}
            className="w-full p-3.5 text-[12.5px] font-mono leading-[1.6] text-[#0F172A] dark:text-[#E2E8F0] bg-transparent outline-none resize-y"
          />
          <div className="px-3.5 py-1.5 border-t border-black/[0.05] dark:border-white/[0.06] flex items-center justify-between text-[10.5px] text-[#64748B] dark:text-[#94A3B8]">
            <span>Press Ctrl+Enter (Cmd+Enter) to run</span>
            {dirty && (
              <button
                type="button"
                onClick={() => {
                  setDirty(false);
                  setSource(code);
                }}
                className="inline-flex items-center gap-1 text-[#2563EB] dark:text-[#60A5FA] hover:underline cursor-pointer"
              >
                <RotateCcw className="w-2.5 h-2.5" />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="overflow-x-auto island-scroll">
          <pre
            className={`py-3.5 px-3 text-[12.5px] font-mono leading-[1.62] text-[#0F172A] dark:text-[#E2E8F0] m-0 bg-transparent ${
              wrapLines ? 'whitespace-pre-wrap break-words' : 'whitespace-pre'
            }`}
          >
            <code className="block">
              {visibleLines.map((lineNode, idx) => (
                <div
                  key={idx}
                  className="flex items-start gap-3 px-1.5 hover:bg-black/[0.025] dark:hover:bg-white/[0.03] rounded-[4px]"
                >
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
      )}

      {collapsed && !isEditing && (
        <button
          type="button"
          onClick={() => setCollapsed(false)}
          className="w-full py-2 border-t border-black/[0.06] dark:border-white/[0.07] bg-[#F2F5FA]/80 dark:bg-[#161B26]/80 text-[11px] font-mono text-[#2563EB] dark:text-[#60A5FA] hover:underline cursor-pointer"
        >
          Show remaining {lineCount - 10} lines…
        </button>
      )}

      {/* Error banner if local runner call itself failed */}
      {runError && (
        <div className="px-3.5 py-2.5 border-t border-rose-500/20 bg-rose-500/[0.07] text-rose-700 dark:text-rose-300 text-xs flex items-start justify-between gap-2">
          <div className="flex items-start gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="font-mono break-words whitespace-pre-wrap">{runError}</span>
          </div>
          <button
            type="button"
            onClick={() => setRunError(null)}
            className="text-rose-600 dark:text-rose-300 hover:opacity-75 cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Live HTML / SVG Sandboxed Preview */}
      {previewDoc && (
        <div className="border-t border-black/[0.08] dark:border-white/[0.08] bg-white dark:bg-[#111520]">
          <div className="h-8 px-3 border-b border-black/[0.06] dark:border-white/[0.07] bg-[#F6F8FC] dark:bg-[#161B26] flex items-center justify-between text-[11px] font-mono text-[#525A69] dark:text-[#94A3B8]">
            <span>{runKind === 'svg-preview' ? 'SVG Figure Output' : 'Interactive Live Preview'}</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setPreviewTall((v) => !v)}
                className="h-5 px-1.5 rounded hover:bg-black/[0.06] dark:hover:bg-white/[0.08] text-[10.5px] font-sans inline-flex items-center gap-1 cursor-pointer"
              >
                <Maximize2 className="w-2.5 h-2.5" />
                <span>{previewTall ? 'Compact' : 'Expand'}</span>
              </button>
              <button
                type="button"
                onClick={() => setPreviewDoc(null)}
                className="w-5 h-5 rounded hover:bg-black/[0.06] dark:hover:bg-white/[0.08] inline-flex items-center justify-center cursor-pointer"
                aria-label="Close preview"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          </div>
          <iframe
            title="Lumina Live Code Preview"
            sandbox="allow-scripts"
            srcDoc={previewDoc}
            className={`w-full border-0 bg-white transition-all ${previewTall ? 'h-[520px]' : 'h-[340px]'}`}
          />
        </div>
      )}

      {/* Local Execution Output & Auto-Captured 2D/3D Figures */}
      {runResult && (
        <div className="border-t border-black/[0.08] dark:border-white/[0.08] bg-white dark:bg-[#0D111A]">
          <div className="h-8 px-3 border-b border-black/[0.06] dark:border-white/[0.07] bg-[#F6F8FC] dark:bg-[#161B26] flex items-center justify-between gap-2 text-[11px] font-mono text-[#525A69] dark:text-[#94A3B8]">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  runResult.ok ? 'bg-emerald-500' : 'bg-rose-500'
                }`}
              />
              <span className="font-medium text-[#181B20] dark:text-[#E6EAF2] truncate">
                {runResult.runtime}
              </span>
              <span className="text-[10.5px] opacity-75 tabular-nums">
                {runResult.durationMs}ms
                {runResult.figures.length > 0
                  ? ` · ${runResult.figures.length} ${runResult.figures.length === 1 ? 'figure' : 'figures'}`
                  : ''}
              </span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {(runResult.stdout || runResult.stderr) && (
                <button
                  type="button"
                  onClick={handleCopyOutput}
                  className="h-5 px-1.5 rounded hover:bg-black/[0.06] dark:hover:bg-white/[0.08] font-sans text-[10.5px] inline-flex items-center gap-1 cursor-pointer"
                >
                  {copiedOut ? (
                    <Check className="w-2.5 h-2.5 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <Copy className="w-2.5 h-2.5" />
                  )}
                  <span>{copiedOut ? 'Copied' : 'Copy'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setRunResult(null)}
                className="w-5 h-5 rounded hover:bg-black/[0.06] dark:hover:bg-white/[0.08] inline-flex items-center justify-center cursor-pointer"
                aria-label="Dismiss output"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          </div>

          {runResult.figures.length > 0 && (
            <div className="p-3.5 space-y-3 bg-[#F8FAFC] dark:bg-[#111622] border-b border-black/[0.06] dark:border-white/[0.07]">
              {runResult.figures.map((fig, idx) => (
                <div
                  key={`${fig.name}-${idx}`}
                  className="group relative rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-white overflow-hidden shadow-xs"
                >
                  {fig.mimeType === 'image/png' && fig.dataUrl ? (
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => setZoomFigure(fig)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setZoomFigure(fig);
                        }
                      }}
                      className="p-2 flex items-center justify-center cursor-zoom-in"
                    >
                      <img
                        src={fig.dataUrl}
                        alt={fig.name}
                        className="max-h-[460px] max-w-full object-contain"
                      />
                    </div>
                  ) : fig.mimeType === 'image/svg+xml' && fig.svg ? (
                    <div
                      className="p-3 flex items-center justify-center [&_svg]:max-w-full [&_svg]:h-auto"
                      dangerouslySetInnerHTML={{ __html: fig.svg }}
                    />
                  ) : fig.html ? (
                    <iframe
                      title={fig.name}
                      sandbox="allow-scripts"
                      srcDoc={fig.html}
                      className="w-full h-[420px] border-0 bg-white"
                    />
                  ) : null}

                  <div className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-1">
                    {fig.mimeType === 'image/png' && (
                      <button
                        type="button"
                        onClick={() => setZoomFigure(fig)}
                        data-lumina-tooltip="Zoom figure"
                        className="w-7 h-7 rounded-md bg-black/70 hover:bg-black/85 text-white flex items-center justify-center cursor-pointer"
                      >
                        <ZoomIn className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDownloadFigure(fig)}
                      data-lumina-tooltip="Download figure"
                      className="h-7 px-2 rounded-md bg-black/70 hover:bg-black/85 text-white text-[11px] font-sans inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Download className="w-3 h-3" />
                      <span>Save</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {runResult.stdout && (
            <pre className="p-3.5 text-[12px] font-mono leading-relaxed text-[#0F172A] dark:text-[#E2E8F0] whitespace-pre-wrap break-words overflow-x-auto max-h-80 m-0">
              {runResult.stdout}
            </pre>
          )}

          {runResult.stderr && (
            <pre className="p-3.5 border-t border-rose-500/15 bg-rose-500/[0.06] text-[12px] font-mono leading-relaxed text-rose-700 dark:text-rose-300 whitespace-pre-wrap break-words overflow-x-auto max-h-64 m-0">
              {runResult.stderr}
            </pre>
          )}

          {runResult.hint && (
            <div className="px-3.5 py-2 border-t border-amber-500/20 bg-amber-500/[0.08] text-[11.5px] text-amber-800 dark:text-amber-300">
              {runResult.hint}
            </div>
          )}

          {!runResult.stdout && !runResult.stderr && runResult.figures.length === 0 && (
            <div className="px-3.5 py-2.5 text-[11.5px] font-mono text-[#64748B] dark:text-[#8E95A5]">
              Finished with exit code {runResult.exitCode ?? 0} (no console output).
            </div>
          )}
        </div>
      )}

      {/* Lightbox for captured PNG figures */}
      {zoomFigure &&
        zoomFigure.dataUrl &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="lumina-backdrop-enter fixed inset-0 z-[110] bg-black/75 backdrop-blur-[4px] flex items-center justify-center p-6"
            onClick={() => setZoomFigure(null)}
            role="presentation"
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label={zoomFigure.name}
              className="lumina-modal-enter relative max-w-5xl w-full rounded-[16px] bg-white dark:bg-[#111520] border border-black/10 dark:border-white/10 shadow-2xl overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-4 py-2.5 border-b border-black/[0.08] dark:border-white/[0.08] flex items-center justify-between text-xs">
                <span className="font-mono font-medium text-[#181B20] dark:text-[#ECEFF4]">
                  {zoomFigure.name}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleDownloadFigure(zoomFigure)}
                    className="h-7 px-2.5 rounded-md bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Download className="w-3 h-3" />
                    <span>Download PNG</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setZoomFigure(null)}
                    className="p-1 rounded-md text-[#6B7280] hover:text-[#181B20] dark:hover:text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="p-4 flex items-center justify-center bg-white">
                <img
                  src={zoomFigure.dataUrl}
                  alt={zoomFigure.name}
                  className="max-h-[80vh] max-w-full object-contain"
                />
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
});
