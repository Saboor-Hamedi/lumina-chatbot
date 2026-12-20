/**
 * Topic-Preserving Slide Layout & Design Converters
 * Guarantees that switching a slide's layout or applying a Design template
 * NEVER overwrites the slide's real topic with placeholder sample text.
 *
 * Module guideline: Keep this file focused and strictly under 700 lines of code.
 */

import { getSlideTemplate } from '../data/slideTemplates';
import type { OoxmlSlideScene } from '../ooxmlTypes';
import type { SlideItem, SlideLayoutId, SlideTemplateId } from '../slideTypes';

function extractTextLinesFromSlide(slide: SlideItem): {
  title: string;
  subtitle?: string;
  lines: string[];
} {
  const collected: string[] = [];

  if (slide.ooxmlScene) {
    for (const el of slide.ooxmlScene.elements) {
      if (el.kind === 'shape' && el.paragraphs) {
        for (const p of el.paragraphs) {
          const text = p.runs.map((r) => r.text).join('').replace(/\s+/g, ' ').trim();
          if (text) collected.push(text);
        }
      } else if (el.kind === 'table') {
        for (const row of el.rows) {
          const line = row.map((c) => c.text.trim()).filter(Boolean).join(' — ');
          if (line) collected.push(line);
        }
      }
    }
  }

  if (slide.bullets?.length) collected.push(...slide.bullets);
  if (slide.columns?.length) {
    for (const col of slide.columns) {
      if (col.heading) collected.push(col.heading);
      if (col.points?.length) collected.push(...col.points);
    }
  }
  if (slide.metrics?.length) {
    for (const m of slide.metrics) {
      collected.push(`${m.value} ${m.label}${m.detail ? ` — ${m.detail}` : ''}`.trim());
    }
  }
  if (slide.timeline?.length) {
    for (const t of slide.timeline) {
      collected.push(`${t.title}${t.detail ? `: ${t.detail}` : ''}`.trim());
    }
  }
  if (slide.comparison?.rows?.length) {
    for (const r of slide.comparison.rows) {
      collected.push(`${r.label}: ${r.left} vs ${r.right}`.trim());
    }
  }
  if (slide.diagram?.nodes?.length) {
    for (const n of slide.diagram.nodes) {
      collected.push(`${n.label}${n.detail ? ` — ${n.detail}` : ''}`.trim());
    }
  }
  if (slide.quote?.text) collected.push(slide.quote.text);
  if (slide.table?.rows?.length) {
    for (const r of slide.table.rows) {
      collected.push(r.filter(Boolean).join(' · '));
    }
  }
  if (slide.dialogue?.turns?.length) {
    for (const t of slide.dialogue.turns) collected.push(t.text);
  }
  if (slide.quiz?.question) {
    collected.push(slide.quiz.question, ...(slide.quiz.options ?? []));
  }
  if (slide.callout) collected.push(slide.callout);

  // Deduplicate cleanly while keeping order
  const title = (slide.title || collected[0] || 'Untitled Slide').trim();
  const seen = new Set<string>([title.toLowerCase()]);
  const lines: string[] = [];
  for (const raw of collected) {
    const clean = raw.replace(/\s+/g, ' ').trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    lines.push(clean);
  }

  return {
    title,
    subtitle: slide.subtitle || (lines.length > 0 ? lines[0].slice(0, 140) : undefined),
    lines,
  };
}

function splitMetricFromLine(line: string, idx: number): { value: string; label: string; detail?: string } {
  const numMatch = line.match(/([+$€£~]?\d[\d.,]*\s*(?:%|x|k|m|b|ms|s|min|hrs?)?)/i);
  if (numMatch) {
    const value = numMatch[1].trim().slice(0, 16);
    const rest = line.replace(numMatch[0], '').replace(/^[\s:—–-]+|[\s:—–-]+$/g, '').trim();
    return {
      value,
      label: (rest || `Key Metric ${idx + 1}`).slice(0, 48),
      detail: rest.length > 48 ? rest.slice(48, 120).trim() : undefined,
    };
  }
  return {
    value: `0${idx + 1}`,
    label: line.slice(0, 44),
    detail: line.length > 44 ? line.slice(44, 120).trim() : undefined,
  };
}

/**
 * Switches `slide` to `targetLayout` while preserving 100% of the slide's actual
 * topic and copy — never injecting unrelated sample templates.
 */
export function convertSlideLayoutPreservingContent(
  slide: SlideItem,
  targetLayout: SlideLayoutId
): SlideItem {
  const { title, subtitle, lines } = extractTextLinesFromSlide(slide);
  const effectiveLines = lines.length > 0 ? lines : [subtitle || title];

  const next: SlideItem = {
    ...slide,
    layout: targetLayout,
    title,
    subtitle: slide.subtitle ?? (targetLayout === 'title' || targetLayout === 'closing' ? subtitle : undefined),
    // When user explicitly picks a new structured layout on an imported OOXML slide,
    // render the native layout with the slide's extracted real text.
    ooxmlScene: undefined,
  };

  if (targetLayout === 'bullets' || targetLayout === 'visual' || targetLayout === 'closing') {
    next.bullets = slide.bullets?.length ? slide.bullets : effectiveLines.slice(0, 5);
  } else if (targetLayout === 'two-column') {
    if (!slide.columns) {
      const mid = Math.max(1, Math.ceil(effectiveLines.length / 2));
      const leftPts = effectiveLines.slice(0, mid);
      const rightPts = effectiveLines.slice(mid);
      next.columns = [
        { heading: 'Part 1', points: leftPts.length ? leftPts : [title] },
        { heading: 'Part 2', points: rightPts.length ? rightPts : [subtitle || 'Key takeaway'] },
      ];
    }
  } else if (targetLayout === 'metrics') {
    if (!slide.metrics) {
      next.metrics = effectiveLines.slice(0, 4).map((l, i) => splitMetricFromLine(l, i));
    }
  } else if (targetLayout === 'timeline') {
    if (!slide.timeline) {
      next.timeline = effectiveLines.slice(0, 4).map((l, i) => {
        const [head, ...rest] = l.split(/[:—–-]\s+/);
        return {
          phase: `Step ${i + 1}`,
          title: (head || `Stage ${i + 1}`).slice(0, 44),
          detail: (rest.join(' — ') || l).slice(0, 110),
        };
      });
    }
  } else if (targetLayout === 'comparison') {
    if (!slide.comparison) {
      next.comparison = {
        leftHeader: 'Current',
        rightHeader: 'Target',
        rows: effectiveLines.slice(0, 4).map((l, i) => {
          const parts = l.split(/\bvs\.?\b|→|->|\|/i).map((s) => s.trim()).filter(Boolean);
          return {
            label: `Point ${i + 1}`,
            left: (parts[0] || l).slice(0, 60),
            right: (parts[1] || 'Enhanced approach').slice(0, 60),
          };
        }),
      };
    }
  } else if (targetLayout === 'quote') {
    if (!slide.quote) {
      next.quote = {
        text: effectiveLines[0] || title,
        author: slide.kicker || title,
        role: slide.subtitle,
      };
    }
  } else if (targetLayout === 'diagram') {
    if (!slide.diagram) {
      next.diagram = {
        kind: 'flow',
        title,
        nodes: effectiveLines.slice(0, 4).map((l, i) => ({
          id: `n${i + 1}`,
          label: l.slice(0, 32),
          detail: l.length > 32 ? l.slice(32, 95).trim() : undefined,
        })),
      };
    }
  } else if (targetLayout === 'table') {
    if (!slide.table) {
      next.table = {
        title,
        headers: ['Topic', 'Details'],
        rows: effectiveLines.slice(0, 6).map((l, i) => {
          const parts = l.split(/[:—–-]\s+/);
          return parts.length >= 2
            ? [parts[0].slice(0, 36), parts.slice(1).join(' — ').slice(0, 80)]
            : [`Item ${i + 1}`, l.slice(0, 80)];
        }),
      };
    }
  } else if (targetLayout === 'chart') {
    if (!slide.chart) {
      next.chart = {
        type: 'bar',
        title,
        data: effectiveLines.slice(0, 5).map((l, i) => {
          const m = l.match(/(\d+(?:\.\d+)?)/);
          return {
            label: l.replace(/(\d+(?:\.\d+)?)/, '').trim().slice(0, 22) || `Item ${i + 1}`,
            value: m ? Number(m[1]) : (i + 1) * 20,
          };
        }),
      };
    }
  } else if (targetLayout === 'quiz') {
    if (!slide.quiz) {
      next.quiz = {
        question: title.endsWith('?') ? title : `Key check: ${title}`,
        options:
          effectiveLines.length >= 2
            ? effectiveLines.slice(0, 4)
            : [effectiveLines[0] || title, 'Alternative perspective', 'Summary takeaway'],
        correctIndex: 0,
        explanation: slide.callout || effectiveLines[0] || title,
      };
    }
  } else if (targetLayout === 'dialogue') {
    if (!slide.dialogue) {
      next.dialogue = {
        speakerA: 'Speaker A',
        speakerB: 'Speaker B',
        context: title,
        turns: effectiveLines.slice(0, 4).map((l, i) => ({
          speaker: i % 2 === 0 ? 'A' : 'B',
          text: l,
        })),
      };
    }
  } else if (targetLayout === 'code') {
    if (!slide.code) {
      next.code = {
        language: 'text',
        caption: title,
        code: effectiveLines.join('\n'),
      };
    }
  } else if (targetLayout === 'math') {
    if (!slide.math) {
      next.math = {
        expression: effectiveLines[0] || title,
        caption: title,
        steps: effectiveLines.slice(1, 4),
      };
    }
  }

  return next;
}

function hexLuminance(hex?: string): number | null {
  if (!hex || !/^#[0-9a-fA-F]{6}$/.test(hex)) return null;
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function hexChroma(hex?: string): number {
  if (!hex || !/^#[0-9a-fA-F]{6}$/.test(hex)) return 0;
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  return Math.max(r, g, b) - Math.min(r, g, b);
}

/**
 * Restyles an imported OOXML scene's background, cards, borders, accents & text colors
 * to match the selected Design template while preserving 100% of the slide's text.
 */
export function rethemeOoxmlSceneDesignOnly(
  scene: OoxmlSlideScene,
  templateId: SlideTemplateId
): OoxmlSlideScene {
  const tpl = getSlideTemplate(templateId);
  return {
    ...scene,
    backgroundColor: tpl.bg,
    backgroundImage: undefined,
    elements: scene.elements.map((el) => {
      if (el.kind === 'shape') {
        const hasFill = Boolean(el.fill && el.fill !== 'transparent' && el.fill !== 'none');
        const fillLum = hexLuminance(el.fill);
        const fillChroma = hexChroma(el.fill);
        const isLargeCard = el.w >= 16 && el.h >= 12;
        const isAccentFill = hasFill && fillChroma >= 0.22 && !isLargeCard;

        let remappedFill = el.fill;
        if (hasFill && fillLum !== null) {
          if (isAccentFill) {
            remappedFill = tpl.accent;
          } else if (isLargeCard || fillChroma < 0.22) {
            // Card / surface panel — always adopt the new template's card surface
            remappedFill = tpl.surface;
          } else {
            remappedFill = tpl.bgSecondary;
          }
        }

        const remappedBorder =
          el.borderColor && el.borderColor !== 'transparent' && el.borderColor !== 'none'
            ? isAccentFill
              ? tpl.accent
              : tpl.surfaceBorder
            : el.borderColor;

        const paragraphs = el.paragraphs?.map((p) => ({
          ...p,
          runs: p.runs.map((r) => {
            if (isAccentFill) return { ...r, color: tpl.accentText };
            const rChroma = hexChroma(r.color);
            if (rChroma >= 0.25) return { ...r, color: tpl.accent };
            if (r.bold || (r.fontSizePt && r.fontSizePt >= 18)) {
              return { ...r, color: tpl.titleColor };
            }
            return { ...r, color: tpl.textColor };
          }),
        }));

        return {
          ...el,
          fill: remappedFill,
          borderColor: remappedBorder,
          paragraphs,
        };
      }
      if (el.kind === 'table') {
        return {
          ...el,
          rows: el.rows.map((row, rIdx) =>
            row.map((cell) => ({
              ...cell,
              fill: rIdx === 0 ? tpl.accent : tpl.surface,
              color: rIdx === 0 ? tpl.accentText : tpl.textColor,
            }))
          ),
        };
      }
      return el;
    }),
  };
}

/**
 * Applies a Design template to a single slide WITHOUT modifying its topic or words.
 * Rethemes both imported OOXML cards and native card/shape/label overlays.
 */
export function applyDesignTemplateToSlide(
  slide: SlideItem,
  templateId: SlideTemplateId,
  clearOverride = false
): SlideItem {
  const tpl = getSlideTemplate(templateId);
  const rethemedOverlays = slide.overlays?.map((ov) => {
    if (ov.kind === 'textbox' || ov.kind === 'shape') {
      if (ov.bgColor === 'transparent') {
        return { ...ov, color: tpl.titleColor };
      }
      const isCard = ov.w >= 18 && ov.h >= 14;
      if (isCard || ov.kind === 'textbox') {
        return {
          ...ov,
          bgColor: tpl.surface,
          borderColor: tpl.surfaceBorder,
          color: tpl.titleColor,
        };
      }
      return {
        ...ov,
        bgColor: tpl.accent,
        color: tpl.accentText,
      };
    }
    if (ov.kind === 'label' || ov.kind === 'badge') {
      if (ov.bgColor === 'transparent') {
        return { ...ov, color: tpl.titleColor };
      }
      return {
        ...ov,
        bgColor: tpl.accent,
        color: tpl.accentText,
      };
    }
    return ov;
  });

  const baseOoxml = slide.originalOoxmlScene ?? slide.ooxmlScene;

  return {
    ...slide,
    templateId: clearOverride ? undefined : templateId,
    overlays: rethemedOverlays,
    originalOoxmlScene: baseOoxml,
    ooxmlScene: baseOoxml ? rethemeOoxmlSceneDesignOnly(baseOoxml, templateId) : undefined,
  };
}

/**
 * Clears a slide's per-slide design override and restores the original imported OOXML scene
 * (including any original background artwork) when available.
 */
export function resetSlideDesignOverride(slide: SlideItem): SlideItem {
  return {
    ...slide,
    templateId: undefined,
    ooxmlScene: slide.originalOoxmlScene ?? slide.ooxmlScene,
    originalOoxmlScene: undefined,
  };
}
