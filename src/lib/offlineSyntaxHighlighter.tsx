import React from 'react';
import hljs from 'highlight.js/lib/core';
import bash from 'highlight.js/lib/languages/bash';
import cpp from 'highlight.js/lib/languages/cpp';
import css from 'highlight.js/lib/languages/css';
import diff from 'highlight.js/lib/languages/diff';
import go from 'highlight.js/lib/languages/go';
import ini from 'highlight.js/lib/languages/ini';
import java from 'highlight.js/lib/languages/java';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import markdown from 'highlight.js/lib/languages/markdown';
import pgsql from 'highlight.js/lib/languages/pgsql';
import plaintext from 'highlight.js/lib/languages/plaintext';
import python from 'highlight.js/lib/languages/python';
import rust from 'highlight.js/lib/languages/rust';
import sql from 'highlight.js/lib/languages/sql';
import typescript from 'highlight.js/lib/languages/typescript';
import xml from 'highlight.js/lib/languages/xml';
import yaml from 'highlight.js/lib/languages/yaml';

let registered = false;

function ensureLanguagesRegistered() {
  if (registered) return;
  registered = true;

  hljs.registerLanguage('sql', sql);
  hljs.registerLanguage('pgsql', pgsql);
  hljs.registerLanguage('python', python);
  hljs.registerLanguage('typescript', typescript);
  hljs.registerLanguage('javascript', javascript);
  hljs.registerLanguage('bash', bash);
  hljs.registerLanguage('json', json);
  hljs.registerLanguage('xml', xml);
  hljs.registerLanguage('css', css);
  hljs.registerLanguage('markdown', markdown);
  hljs.registerLanguage('yaml', yaml);
  hljs.registerLanguage('rust', rust);
  hljs.registerLanguage('go', go);
  hljs.registerLanguage('cpp', cpp);
  hljs.registerLanguage('java', java);
  hljs.registerLanguage('diff', diff);
  hljs.registerLanguage('ini', ini);
  hljs.registerLanguage('plaintext', plaintext);

  hljs.registerAliases(['duckdb', 'sqlite', 'mysql'], { languageName: 'sql' });
  hljs.registerAliases(['postgres', 'postgresql'], { languageName: 'pgsql' });
  hljs.registerAliases(['py'], { languageName: 'python' });
  hljs.registerAliases(['ts', 'tsx'], { languageName: 'typescript' });
  hljs.registerAliases(['js', 'jsx', 'mjs', 'cjs'], { languageName: 'javascript' });
  hljs.registerAliases(['sh', 'shell', 'zsh', 'powershell', 'ps1'], { languageName: 'bash' });
  hljs.registerAliases(['html', 'htm', 'svg'], { languageName: 'xml' });
  hljs.registerAliases(['yml'], { languageName: 'yaml' });
  hljs.registerAliases(['rs'], { languageName: 'rust' });
  hljs.registerAliases(['c', 'h', 'hpp', 'cc'], { languageName: 'cpp' });
  hljs.registerAliases(['toml', 'conf', 'env'], { languageName: 'ini' });
  hljs.registerAliases(['md'], { languageName: 'markdown' });
  hljs.registerAliases(['text', 'txt', 'csv', 'log'], { languageName: 'plaintext' });
}

export function resolveHighlightLanguage(raw?: string): string {
  ensureLanguagesRegistered();
  const normalized = (raw || 'plaintext').trim().toLowerCase();
  if (hljs.getLanguage(normalized)) return normalized;
  return 'plaintext';
}

export function getFileExtensionForLanguage(raw?: string): string {
  const lang = (raw || '').trim().toLowerCase();
  const map: Record<string, string> = {
    duckdb: 'sql',
    sql: 'sql',
    pgsql: 'sql',
    postgresql: 'sql',
    postgres: 'sql',
    python: 'py',
    py: 'py',
    typescript: 'ts',
    ts: 'ts',
    tsx: 'tsx',
    javascript: 'js',
    js: 'js',
    jsx: 'jsx',
    bash: 'sh',
    sh: 'sh',
    shell: 'sh',
    json: 'json',
    xml: 'xml',
    html: 'html',
    css: 'css',
    markdown: 'md',
    md: 'md',
    yaml: 'yml',
    yml: 'yml',
    rust: 'rs',
    rs: 'rs',
    go: 'go',
    cpp: 'cpp',
    c: 'c',
    java: 'java',
    toml: 'toml',
    csv: 'csv',
  };
  return map[lang] || 'txt';
}

function classForScope(scope?: string): string {
  if (!scope) return '';
  const base = scope.split('.')[0];
  if (scope === 'title.function' || scope === 'title.function.invoke') {
    return 'text-[#2563EB] dark:text-[#60A5FA]';
  }
  if (scope === 'title.class' || scope === 'type' || base === 'built_in') {
    return 'text-[#0284C7] dark:text-[#38BDF8]';
  }
  switch (base) {
    case 'keyword':
    case 'selector-tag':
    case 'meta':
      return 'text-[#7C3AED] dark:text-[#C084FC] font-medium';
    case 'string':
    case 'regexp':
    case 'template-tag':
      return 'text-[#059669] dark:text-[#34D399]';
    case 'number':
    case 'literal':
    case 'symbol':
      return 'text-[#D97706] dark:text-[#FBBF24]';
    case 'comment':
    case 'quote':
      return 'text-[#64748B] dark:text-[#6B7280] italic';
    case 'attr':
    case 'attribute':
    case 'property':
    case 'variable':
    case 'params':
      return 'text-[#0F766E] dark:text-[#2DD4BF]';
    case 'operator':
    case 'punctuation':
      return 'text-[#475569] dark:text-[#94A3B8]';
    case 'addition':
      return 'text-[#059669] dark:text-[#34D399] bg-emerald-500/10';
    case 'deletion':
      return 'text-[#E11D48] dark:text-[#FB7185] bg-rose-500/10';
    default:
      return 'text-[#0F172A] dark:text-[#E2E8F0]';
  }
}

interface HljsNode {
  scope?: string;
  children?: Array<string | HljsNode>;
}

interface TokenRun {
  text: string;
  className: string;
}

function collectRuns(node: HljsNode, inheritedClass: string, out: TokenRun[]) {
  const activeClass = node.scope ? classForScope(node.scope) : inheritedClass;
  for (const child of node.children ?? []) {
    if (typeof child === 'string') {
      out.push({ text: child, className: activeClass });
    } else if (child && typeof child === 'object') {
      collectRuns(child, activeClass, out);
    }
  }
}

/**
 * Highlights code 100% offline using highlight.js core AST -> pure React spans
 * split cleanly by line so line numbers and multiline tokens always stay aligned.
 */
export function renderOfflineHighlightedLines(code: string, rawLanguage?: string): React.ReactNode[] {
  const safeCode = code ?? '';
  const lang = resolveHighlightLanguage(rawLanguage);

  let rootNode: HljsNode;
  try {
    const res = hljs.highlight(safeCode, { language: lang, ignoreIllegals: true }) as unknown as {
      _emitter?: { rootNode?: HljsNode };
    };
    rootNode = res._emitter?.rootNode ?? { children: [safeCode] };
  } catch {
    rootNode = { children: [safeCode] };
  }

  const flatRuns: TokenRun[] = [];
  collectRuns(rootNode, '', flatRuns);

  const lines: React.ReactNode[][] = [[]];
  let keySeq = 0;

  for (const run of flatRuns) {
    const parts = run.text.split('\n');
    for (let i = 0; i < parts.length; i++) {
      if (i > 0) {
        lines.push([]);
      }
      const chunk = parts[i];
      if (!chunk) continue;
      const currentLine = lines[lines.length - 1];
      if (run.className) {
        currentLine.push(
          <span key={keySeq++} className={run.className}>
            {chunk}
          </span>
        );
      } else {
        currentLine.push(chunk);
      }
    }
  }

  return lines.map((lineNodes, idx) => (
    <React.Fragment key={idx}>{lineNodes.length > 0 ? lineNodes : '\u200B'}</React.Fragment>
  ));
}
