import React, { useMemo } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';

interface KatexMathBlockProps {
  expression: string;
  displayMode?: boolean;
  color?: string;
  className?: string;
}

/**
 * Renders LaTeX mathematical formulas using KaTeX with safe rendering (`trust: false`).
 * Falls back gracefully to clean monospace text if an expression is partially typed.
 */
export const KatexMathBlock: React.FC<KatexMathBlockProps> = ({
  expression,
  displayMode = true,
  color,
  className = '',
}) => {
  const html = useMemo(() => {
    const raw = String(expression ?? '').trim();
    if (!raw) return '';
    try {
      return katex.renderToString(raw, {
        displayMode,
        throwOnError: false,
        trust: false,
        strict: false,
        output: 'htmlAndMathml',
      });
    } catch {
      return '';
    }
  }, [expression, displayMode]);

  if (!html) {
    return (
      <code className={`font-mono text-sm ${className}`} style={color ? { color } : undefined}>
        {expression}
      </code>
    );
  }

  return (
    <div
      className={`katex-lumina-render overflow-x-auto max-w-full ${className}`}
      style={color ? { color } : undefined}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
};
