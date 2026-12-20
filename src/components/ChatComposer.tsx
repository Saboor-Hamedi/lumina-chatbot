import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  AtSign,
  BookOpen,
  ChevronDown,
  ChevronUp,
  CornerDownRight,
  FileCode2,
  FileText,
  PenTool,
  Presentation,
  Square,
  X,
} from 'lucide-react';
import { apiJson } from '../lib/apiClient';
import { useShortcuts } from '../contexts/ShortcutsContext';
import {
  ComposerQuickMenu,
  formatPaperContextBlock,
  SLASH_COMMANDS,
  summarizeVaultCanvasJson,
  type ComposerQuickItem,
} from './ComposerQuickMenu';
import { summarizeVault3DJson } from '../lumina-3d/utils/sceneAIDirector';
import { LuminaSelect, type LuminaSelectOption } from './LuminaSelect';
import { VoiceInputButton } from './VoiceInputButton';
import type {
  AIProviderId,
  AttachedImageInput,
  MediaGenerationRequest,
  PaperRecord,
  SearchAlgorithm,
} from '../types/lumina';
import type { VaultFileEntry } from '../types/vault';
import type { SlideVaultSummary } from '../lumina-slides/slideTypes';

export interface ComposerAttachment {
  id: string;
  label: string;
  content: string;
  kind: 'paste' | 'file' | 'canvas' | 'pdf' | 'ppt';
  lang?: string;
  lineCount: number;
  charCount: number;
}

interface ThreadDraft {
  input: string;
  attachments: ComposerAttachment[];
}

interface ChatComposerProps {
  threadKey: string;
  sentHistory: string[];
  isStreaming: boolean;
  selectedProvider: AIProviderId;
  searchAlgorithm: SearchAlgorithm;
  algorithmOptions: LuminaSelectOption<SearchAlgorithm>[];
  useRag: boolean;
  developMode?: boolean;
  vaultFiles?: VaultFileEntry[];
  slideVaultDecks?: SlideVaultSummary[];
  onSelectMentionDeck?: (deckId: string) => void;
  libraryPapers?: PaperRecord[];
  quotedSelection: string;
  onClearQuotedSelection: () => void;
  onChangeAlgorithm: (alg: SearchAlgorithm) => void;
  onToggleRag: (enabled: boolean) => void;
  onSendPrompt: (
    prompt: string,
    quotedText?: string,
    mediaRequest?: MediaGenerationRequest,
    attachedImages?: AttachedImageInput[]
  ) => void;
  onStopStreaming: () => void;
  onNotify?: (
    title: string,
    description: string,
    variant?: 'info' | 'success' | 'warning' | 'error'
  ) => void;
  composerRef?: React.RefObject<HTMLTextAreaElement | null>;
}

const LARGE_PASTE_CHARS = 1100;
const LARGE_PASTE_LINES = 14;
const MAX_ATTACHMENTS = 4;
const MAX_FILE_BYTES = 250 * 1024;
const TEXT_FILE_EXT_RE =
  /\.(txt|md|markdown|csv|tsv|json|jsonl|sql|py|ts|tsx|js|jsx|mjs|cjs|rs|toml|yaml|yml|xml|html|css|scss|sh|bash|zsh|log|tex|bib|env|ini|cfg)$/i;

function detectSnippetLanguage(text: string, fileName?: string): { lang: string; label: string } {
  if (fileName) {
    const ext = fileName.split('.').pop()?.toLowerCase() ?? '';
    if (ext === 'sql') return { lang: 'sql', label: 'SQL' };
    if (ext === 'csv' || ext === 'tsv') return { lang: ext, label: ext.toUpperCase() };
    if (ext === 'json' || ext === 'jsonl') return { lang: 'json', label: 'JSON' };
    if (ext === 'py') return { lang: 'python', label: 'Python' };
    if (ext === 'ts' || ext === 'tsx') return { lang: 'typescript', label: 'TypeScript' };
    if (ext === 'js' || ext === 'jsx') return { lang: 'javascript', label: 'JavaScript' };
    if (ext === 'rs') return { lang: 'rust', label: 'Rust' };
    if (ext === 'md' || ext === 'markdown') return { lang: 'markdown', label: 'Markdown' };
    return { lang: '', label: 'Text' };
  }

  const trimmed = text.trim();
  if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
    try {
      JSON.parse(trimmed);
      return { lang: 'json', label: 'JSON' };
    } catch {
      // Not valid JSON
    }
  }
  if (/^\s*(SELECT|WITH|INSERT|UPDATE|DELETE|CREATE|ALTER|EXPLAIN)\b/i.test(trimmed)) {
    return { lang: 'sql', label: 'SQL' };
  }
  const lines = trimmed.split('\n');
  if (lines.length >= 3 && lines[0].includes(',') && lines[1].includes(',')) {
    const c0 = lines[0].split(',').length;
    const c1 = lines[1].split(',').length;
    if (c0 >= 2 && c0 === c1) return { lang: 'csv', label: 'CSV' };
  }
  if (
    /^(import\s+|export\s+|const\s+|let\s+|function\s+|def\s+|class\s+|fn\s+|pub\s+)/m.test(trimmed)
  ) {
    return { lang: '', label: 'Code' };
  }
  return { lang: '', label: 'Text' };
}

function formatByteEstimate(chars: number): string {
  if (chars < 1000) return `${chars} chars`;
  return `${(chars / 1000).toFixed(1)}k chars`;
}

function isInsideOpenCodeFence(textBeforeCursor: string): boolean {
  const matches = textBeforeCursor.match(/```/g);
  return Boolean(matches && matches.length % 2 === 1);
}

export function ChatComposer({
  threadKey,
  sentHistory,
  isStreaming,
  selectedProvider,
  searchAlgorithm,
  algorithmOptions,
  useRag,
  developMode = false,
  vaultFiles = [],
  slideVaultDecks = [],
  onSelectMentionDeck,
  libraryPapers = [],
  quotedSelection,
  onClearQuotedSelection,
  onChangeAlgorithm,
  onToggleRag,
  onSendPrompt,
  onStopStreaming,
  onNotify,
  composerRef: externalComposerRef,
}: ChatComposerProps) {
  const { getShortcutLabel } = useShortcuts();
  const focusShortcut = getShortcutLabel('focusComposer');

  const formRef = useRef<HTMLFormElement | null>(null);
  const internalRef = useRef<HTMLTextAreaElement | null>(null);
  const textareaRef = externalComposerRef ?? internalRef;

  const draftsRef = useRef<Map<string, ThreadDraft>>(new Map());
  const prevThreadKeyRef = useRef<string>(threadKey);

  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<ComposerAttachment[]>([]);
  const [attachedImages, setAttachedImages] = useState<AttachedImageInput[]>([]);
  const [expandedAttachmentId, setExpandedAttachmentId] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [quickMenu, setQuickMenu] = useState<{
    mode: 'slash' | 'mention';
    query: string;
    tokenStart: number;
    tokenEnd: number;
  } | null>(null);
  const [quickMenuIndex, setQuickMenuIndex] = useState(0);

  // Prompt history navigation via ArrowUp / ArrowDown
  const historyIdxRef = useRef<number>(-1);
  const draftBeforeHistoryRef = useRef<string>('');
  const isComposingRef = useRef(false);

  const latestDraftRef = useRef<ThreadDraft>({ input, attachments });
  latestDraftRef.current = { input, attachments };

  // Preserve per-thread drafts when switching between threads or tabs
  useEffect(() => {
    const prevKey = prevThreadKeyRef.current;
    if (prevKey !== threadKey) {
      draftsRef.current.set(prevKey, latestDraftRef.current);
      const restored = draftsRef.current.get(threadKey);
      setInput(restored?.input ?? '');
      setAttachments(restored?.attachments ?? []);
      setExpandedAttachmentId(null);
      historyIdxRef.current = -1;
      draftBeforeHistoryRef.current = '';
      prevThreadKeyRef.current = threadKey;
    }
  }, [threadKey]);

  useEffect(() => {
    draftsRef.current.set(threadKey, { input, attachments });
  }, [threadKey, input, attachments]);

  const adjustTextareaHeight = useCallback(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const nextHeight = Math.min(Math.max(el.scrollHeight, 44), 240);
    el.style.height = `${nextHeight}px`;
    el.style.overflowY = el.scrollHeight > 240 ? 'auto' : 'hidden';
  }, [textareaRef]);

  useLayoutEffect(() => {
    adjustTextareaHeight();
  }, [input, attachments.length, quotedSelection, adjustTextareaHeight]);

  useEffect(() => {
    window.addEventListener('resize', adjustTextareaHeight);
    return () => window.removeEventListener('resize', adjustTextareaHeight);
  }, [adjustTextareaHeight]);

  const addAttachment = useCallback(
    (att: Omit<ComposerAttachment, 'id' | 'lineCount' | 'charCount'>) => {
      const normalized = att.content.replace(/\r\n/g, '\n');
      const lineCount = normalized.split('\n').length;
      const charCount = normalized.length;
      setAttachments((prev) => {
        if (prev.length >= MAX_ATTACHMENTS) {
          onNotify?.(
            'Attachment limit reached',
            `You can attach up to ${MAX_ATTACHMENTS} snippets or text files per message.`,
            'warning'
          );
          return prev;
        }
        return [
          ...prev,
          {
            ...att,
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            content: normalized,
            lineCount,
            charCount,
          },
        ];
      });
    },
    [onNotify]
  );

  useEffect(() => {
    const onAttachDiagram = (event: Event) => {
      const detail = (
        event as CustomEvent<{
          label?: string;
          content?: string;
          promptHint?: string;
          imageDataUrl?: string;
          imageName?: string;
        }>
      ).detail;
      if (!detail?.content) return;
      addAttachment({
        label: detail.label || 'Whiteboard Diagram',
        content: detail.content,
        kind: 'file',
        lang: 'markdown',
      });
      if (detail.imageDataUrl && detail.imageDataUrl.startsWith('data:image/')) {
        setAttachedImages((prev) => {
          if (prev.length >= MAX_ATTACHMENTS) return prev;
          return [
            ...prev,
            {
              id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              name: detail.imageName || '3d-render.png',
              mimeType: 'image/png',
              dataUrl: detail.imageDataUrl!,
            },
          ];
        });
      }
      if (detail.promptHint) {
        setInput((prev) => (prev.trim() ? prev : detail.promptHint!));
      }
      window.setTimeout(() => textareaRef.current?.focus(), 40);
    };
    window.addEventListener('lumina:attach-diagram', onAttachDiagram);
    return () => window.removeEventListener('lumina:attach-diagram', onAttachDiagram);
  }, [addAttachment, textareaRef]);

  const ingestTextFiles = useCallback(
    async (files: FileList | File[]) => {
      for (const file of Array.from(files)) {
        if (file.type.startsWith('image/')) {
          if (file.size > 6 * 1024 * 1024) {
            onNotify?.(
              'Image too large',
              `"${file.name}" exceeds 6 MB. Use a smaller image or screenshot.`,
              'warning'
            );
            continue;
          }
          try {
            const dataUrl = await new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => resolve(String(reader.result || ''));
              reader.onerror = () => reject(new Error('read failed'));
              reader.readAsDataURL(file);
            });
            if (!dataUrl.startsWith('data:image/')) continue;
            setAttachedImages((prev) => {
              if (prev.length >= MAX_ATTACHMENTS) {
                onNotify?.(
                  'Image limit reached',
                  `You can attach up to ${MAX_ATTACHMENTS} images per message.`,
                  'warning'
                );
                return prev;
              }
              return [
                ...prev,
                {
                  id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                  name: file.name || 'pasted-image.png',
                  mimeType: file.type || 'image/png',
                  dataUrl,
                },
              ];
            });
          } catch {
            onNotify?.('Unable to read image', `Could not read "${file.name}".`, 'error');
          }
          continue;
        }

        const isText =
          file.type.startsWith('text/') ||
          file.type === 'application/json' ||
          file.type === 'application/sql' ||
          file.type === 'application/xml' ||
          TEXT_FILE_EXT_RE.test(file.name);

        if (!isText) {
          onNotify?.(
            'Unsupported file type',
            `"${file.name}" is not an image, plain-text, code, Markdown, JSON, SQL, or CSV file.`,
            'warning'
          );
          continue;
        }
        if (file.size > MAX_FILE_BYTES) {
          onNotify?.(
            'File too large',
            `"${file.name}" exceeds 250 KB. Paste the relevant section or ingest it in arXiv & PDFs.`,
            'warning'
          );
          continue;
        }
        try {
          const text = await file.text();
          if (!text.trim()) continue;
          const { lang } = detectSnippetLanguage(text, file.name);
          addAttachment({
            label: file.name,
            content: text,
            kind: 'file',
            lang,
          });
        } catch {
          onNotify?.('Unable to read file', `Could not read "${file.name}".`, 'error');
        }
      }
      window.requestAnimationFrame(() => textareaRef.current?.focus());
    },
    [addAttachment, onNotify, textareaRef]
  );

  const buildCombinedPrompt = (): string => {
    const typed = input.trim();
    if (attachments.length === 0) return typed;

    const blocks = attachments.map((att) => {
      const header =
        att.kind === 'ppt'
          ? `Presentation Context (@ppt): ${att.label}`
          : att.kind === 'canvas'
          ? `Canvas Context: ${att.label}`
          : att.kind === 'pdf'
            ? `Paper Context: ${att.label}`
            : att.kind === 'file'
              ? `File: ${att.label}`
              : `Pasted ${att.label} (${att.lineCount} lines)`;
      const fence = att.lang ? att.lang : att.kind === 'file' ? 'text' : '';
      if (fence || att.kind === 'file' || att.kind === 'canvas' || att.kind === 'pdf' || att.kind === 'ppt') {
        return `${header}:\n\`\`\`${fence || 'markdown'}\n${att.content.trim()}\n\`\`\``;
      }
      return `${header}:\n"""\n${att.content.trim()}\n"""`;
    });

    if (!typed) {
      return attachments.length === 1 && attachments[0].kind === 'paste'
        ? attachments[0].content.trim()
        : blocks.join('\n\n');
    }
    return `${typed}\n\n${blocks.join('\n\n')}`;
  };

  const canSubmit = Boolean(input.trim() || attachments.length > 0 || attachedImages.length > 0);

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!canSubmit || isStreaming) return;
    const finalPrompt =
      buildCombinedPrompt() ||
      (attachedImages.length > 0
        ? 'Analyze the attached image(s) and explain any charts, graphs, or key details.'
        : '');
    if (!finalPrompt) return;

    const quoteToSend = quotedSelection.trim() || undefined;
    const imagesToSend = attachedImages.length > 0 ? [...attachedImages] : undefined;
    setInput('');
    setAttachments([]);
    setAttachedImages([]);
    setExpandedAttachmentId(null);
    historyIdxRef.current = -1;
    draftBeforeHistoryRef.current = '';
    draftsRef.current.delete(threadKey);
    onClearQuotedSelection();
    onSendPrompt(finalPrompt, quoteToSend, undefined, imagesToSend);
  };

  const insertAtSelection = (insertText: string) => {
    const el = textareaRef.current;
    if (!el) {
      setInput((prev) => `${prev}${insertText}`);
      return;
    }
    const start = el.selectionStart ?? input.length;
    const end = el.selectionEnd ?? input.length;
    const nextValue = `${input.slice(0, start)}${insertText}${input.slice(end)}`;
    const nextCaret = start + insertText.length;
    setInput(nextValue);
    window.requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(nextCaret, nextCaret);
      adjustTextareaHeight();
    });
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const clipboard = e.clipboardData;
    if (!clipboard) return;

    if (clipboard.files && clipboard.files.length > 0) {
      e.preventDefault();
      void ingestTextFiles(clipboard.files);
      return;
    }

    const raw = clipboard.getData('text/plain');
    if (!raw) return;

    const normalized = raw.replace(/\r\n/g, '\n');
    const lineCount = normalized.split('\n').length;

    // Large multi-line pastes become neat removable attachment chips so the composer stays clean
    if (normalized.length >= LARGE_PASTE_CHARS || lineCount >= LARGE_PASTE_LINES) {
      e.preventDefault();
      const { lang, label } = detectSnippetLanguage(normalized);
      addAttachment({
        label,
        content: normalized,
        kind: 'paste',
        lang,
      });
      return;
    }

    // Normalize Windows CRLF on inline pastes cleanly
    if (raw.includes('\r\n')) {
      e.preventDefault();
      insertAtSelection(normalized);
    }
  };

  const handleMoveAttachmentInline = (att: ComposerAttachment) => {
    setAttachments((prev) => prev.filter((item) => item.id !== att.id));
    setExpandedAttachmentId((curr) => (curr === att.id ? null : curr));
    const snippet = att.content.trim();
    const prefix = input.trim().length > 0 && !input.endsWith('\n') ? '\n\n' : '';
    insertAtSelection(`${prefix}${snippet}`);
  };

  const quickMenuItems = useMemo<ComposerQuickItem[]>(() => {
    if (!quickMenu) return [];
    const q = quickMenu.query.trim().toLowerCase();
    if (quickMenu.mode === 'slash') {
      return SLASH_COMMANDS.filter(
        (cmd) =>
          !q ||
          cmd.command.toLowerCase().includes(q) ||
          cmd.label.toLowerCase().includes(q) ||
          cmd.description.toLowerCase().includes(q)
      ).map((command) => ({ kind: 'slash' as const, command }));
    }

    const pptMatches: ComposerQuickItem[] = slideVaultDecks
      .filter((d) => {
        if (!q) return true;
        return (
          d.title.toLowerCase().includes(q) ||
          'ppt'.includes(q) ||
          'pptx'.includes(q) ||
          'slides'.includes(q) ||
          'presentation'.includes(q)
        );
      })
      .slice(0, 6)
      .map((deck) => ({ kind: 'ppt' as const, deck }));

    const canvasMatches: ComposerQuickItem[] = vaultFiles
      .filter((f) => {
        if (!q) return true;
        const is3D = f.relativePath.toLowerCase().endsWith('.lumina3d.json');
        return (
          f.displayName.toLowerCase().includes(q) ||
          f.folder.toLowerCase().includes(q) ||
          'canvas'.includes(q) ||
          (is3D && ('3d'.includes(q) || 'studio'.includes(q)))
        );
      })
      .slice(0, 6)
      .map((file) => ({ kind: 'canvas' as const, file }));

    const paperMatches: ComposerQuickItem[] = libraryPapers
      .filter(
        (p) =>
          !q ||
          p.title.toLowerCase().includes(q) ||
          (p.authors || '').toLowerCase().includes(q) ||
          (p.arxivId || '').toLowerCase().includes(q) ||
          'pdf'.includes(q)
      )
      .slice(0, 6)
      .map((paper) => ({ kind: 'paper' as const, paper }));

    return [...pptMatches, ...canvasMatches, ...paperMatches];
  }, [quickMenu, slideVaultDecks, vaultFiles, libraryPapers]);

  useEffect(() => {
    setQuickMenuIndex(0);
  }, [quickMenu?.mode, quickMenu?.query]);

  const detectQuickTrigger = useCallback((value: string, caret: number) => {
    const beforeCaret = value.slice(0, caret);
    const match = beforeCaret.match(/(?:^|\s)([/@])([^\s]*)$/);
    if (!match) {
      setQuickMenu(null);
      return;
    }
    const triggerChar = match[1];
    const queryText = match[2] ?? '';
    const tokenStart = caret - queryText.length - 1;
    // Slash commands only trigger at the very start of the message (or after newline)
    if (triggerChar === '/' && tokenStart > 0 && value[tokenStart - 1] !== '\n') {
      setQuickMenu(null);
      return;
    }
    setQuickMenu({
      mode: triggerChar === '/' ? 'slash' : 'mention',
      query: queryText,
      tokenStart,
      tokenEnd: caret,
    });
  }, []);

  const handleSelectQuickItem = useCallback(
    async (item: ComposerQuickItem) => {
      const active = quickMenu;
      setQuickMenu(null);

      const stripToken = (replacement = '') => {
        if (!active) {
          if (replacement) setInput((prev) => `${prev}${replacement}`);
          return;
        }
        const before = input.slice(0, active.tokenStart);
        const after = input.slice(active.tokenEnd);
        const nextVal = `${before}${replacement}${after}`;
        const nextCaret = before.length + replacement.length;
        setInput(nextVal);
        window.requestAnimationFrame(() => {
          const el = textareaRef.current;
          if (el) {
            el.focus();
            el.setSelectionRange(nextCaret, nextCaret);
            adjustTextareaHeight();
          }
        });
      };

      if (item.kind === 'slash') {
        if (item.command.action === 'clear') {
          setInput('');
          setAttachments([]);
          setExpandedAttachmentId(null);
          draftsRef.current.delete(threadKey);
          window.requestAnimationFrame(() => textareaRef.current?.focus());
          return;
        }
        stripToken(item.command.template);
        return;
      }

      if (item.kind === 'ppt') {
        stripToken('@ppt ');
        onSelectMentionDeck?.(item.deck.id);
        addAttachment({
          label: item.deck.title,
          content: `Target Presentation: "${item.deck.title}" (${item.deck.slideCount} slides, id=${item.deck.id}). Update this active presentation directly.`,
          kind: 'ppt',
          lang: 'markdown',
        });
        return;
      }

      if (item.kind === 'paper') {
        stripToken('');
        addAttachment({
          label: item.paper.title,
          content: formatPaperContextBlock(item.paper),
          kind: 'pdf',
          lang: 'markdown',
        });
        return;
      }

      // item.kind === 'canvas' (covers both 2D .canvas and 3D .lumina3d.json vault files)
      stripToken('');
      try {
        const res = await apiJson<{ content: string }>(
          `/api/vault/file?path=${encodeURIComponent(item.file.relativePath)}`
        );
        const is3D = item.file.relativePath.toLowerCase().endsWith('.lumina3d.json');
        const summary = is3D
          ? summarizeVault3DJson(item.file.displayName, res.content || '{}')
          : summarizeVaultCanvasJson(item.file.displayName, res.content || '{}');
        addAttachment({
          label: is3D ? `${item.file.displayName}.3d` : `${item.file.displayName}.canvas`,
          content: summary,
          kind: 'canvas',
          lang: 'markdown',
        });
      } catch {
        onNotify?.(
          'Could not attach vault file',
          `Unable to read "${item.file.displayName}" from your local vault.`,
          'warning'
        );
      }
    },
    [quickMenu, input, textareaRef, adjustTextareaHeight, threadKey, addAttachment, onNotify]
  );

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // Never submit while an IME composition (CJK, accented chars) is active
    if (
      isComposingRef.current ||
      e.nativeEvent.isComposing ||
      e.keyCode === 229
    ) {
      return;
    }

    if (quickMenu) {
      if (e.key === 'ArrowDown' && quickMenuItems.length > 0) {
        e.preventDefault();
        setQuickMenuIndex((i) => (i + 1) % quickMenuItems.length);
        return;
      }
      if (e.key === 'ArrowUp' && quickMenuItems.length > 0) {
        e.preventDefault();
        setQuickMenuIndex((i) => (i - 1 + quickMenuItems.length) % quickMenuItems.length);
        return;
      }
      if ((e.key === 'Enter' || e.key === 'Tab') && quickMenuItems.length > 0) {
        e.preventDefault();
        const chosen = quickMenuItems[quickMenuIndex] ?? quickMenuItems[0];
        if (chosen) void handleSelectQuickItem(chosen);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setQuickMenu(null);
        return;
      }
    }

    if (e.key === 'Enter' && (!e.shiftKey || e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      handleSubmit();
      return;
    }

    if (e.key === 'Escape') {
      if (expandedAttachmentId) {
        e.preventDefault();
        setExpandedAttachmentId(null);
      } else if (quotedSelection) {
        e.preventDefault();
        onClearQuotedSelection();
      }
      return;
    }

    const el = e.currentTarget;
    const selStart = el.selectionStart ?? 0;
    const selEnd = el.selectionEnd ?? 0;

    // Indent inside open ``` code fences without stealing Tab navigation elsewhere
    if (e.key === 'Tab' && !e.shiftKey && isInsideOpenCodeFence(input.slice(0, selStart))) {
      e.preventDefault();
      insertAtSelection('  ');
      return;
    }

    // Terminal-style prompt history recall when cursor is at start and input is empty or browsing history
    if (
      e.key === 'ArrowUp' &&
      !e.shiftKey &&
      !e.altKey &&
      !e.metaKey &&
      !e.ctrlKey &&
      selStart === 0 &&
      selEnd === 0 &&
      sentHistory.length > 0 &&
      (input === '' || historyIdxRef.current >= 0)
    ) {
      e.preventDefault();
      if (historyIdxRef.current === -1) {
        draftBeforeHistoryRef.current = input;
      }
      const nextIdx = Math.min(historyIdxRef.current + 1, sentHistory.length - 1);
      historyIdxRef.current = nextIdx;
      const recalled = sentHistory[sentHistory.length - 1 - nextIdx] ?? '';
      setInput(recalled);
      window.requestAnimationFrame(() => {
        el.setSelectionRange(0, 0);
      });
      return;
    }

    if (
      e.key === 'ArrowDown' &&
      !e.shiftKey &&
      !e.altKey &&
      !e.metaKey &&
      !e.ctrlKey &&
      historyIdxRef.current >= 0 &&
      selStart === input.length &&
      selEnd === input.length
    ) {
      e.preventDefault();
      const nextIdx = historyIdxRef.current - 1;
      historyIdxRef.current = nextIdx;
      const nextVal =
        nextIdx < 0
          ? draftBeforeHistoryRef.current
          : sentHistory[sentHistory.length - 1 - nextIdx] ?? '';
      setInput(nextVal);
      window.requestAnimationFrame(() => {
        el.setSelectionRange(nextVal.length, nextVal.length);
      });
    }
  };

  const totalChars =
    input.length + attachments.reduce((sum, att) => sum + att.charCount, 0);
  const estTokens = Math.max(1, Math.round(totalChars / 4));
  const showFooterCounter = input.length >= 240 || attachments.length > 0;

  return (
    <div className="relative px-6 pb-4 pt-3 shrink-0">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-7 inset-x-0 h-7 bg-gradient-to-t from-white/95 dark:from-[#161922]/95 to-transparent"
      />
      <form
        ref={formRef}
        onSubmit={handleSubmit}
        onDragOver={(e) => {
          if (e.dataTransfer?.types?.includes('Files')) {
            e.preventDefault();
            setIsDragOver(true);
          }
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setIsDragOver(false);
          }
        }}
        onDrop={(e) => {
          setIsDragOver(false);
          if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
            e.preventDefault();
            void ingestTextFiles(e.dataTransfer.files);
          }
        }}
        className={`max-w-[740px] mx-auto rounded-[20px] bg-white dark:bg-[#1B1F2B] shadow-[0_8px_28px_-10px_rgba(15,23,42,0.12),0_1px_3px_rgba(15,23,42,0.045),inset_0_1px_0_rgba(255,255,255,0.92)] dark:shadow-[0_14px_38px_-10px_rgba(0,0,0,0.68),inset_0_1px_0_rgba(255,255,255,0.06)] px-3.5 py-2.5 transition-all duration-150 border ${
          isDragOver
            ? 'border-[#2563EB] dark:border-[#60A5FA] ring-[3px] ring-[#2563EB]/20'
            : 'border-black/[0.095] dark:border-white/[0.1] hover:border-black/[0.14] dark:hover:border-white/[0.14] focus-within:border-[#2563EB]/55 dark:focus-within:border-[#60A5FA]/55 focus-within:ring-[3px] focus-within:ring-[#2563EB]/[0.08] dark:focus-within:ring-[#60A5FA]/[0.12]'
        }`}
      >
        {quotedSelection && (
          <div className="mb-2 px-3 py-2 rounded-[12px] border border-black/[0.07] dark:border-white/[0.08] bg-[#F5F7FB] dark:bg-[#13161E] flex items-start justify-between gap-2.5">
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="flex items-center gap-1 text-[10.5px] font-semibold text-[#2563EB] dark:text-[#60A5FA]">
                <CornerDownRight className="w-3 h-3 shrink-0" />
                <span>Replying to selection</span>
              </div>
              <p className="text-xs text-[#374151] dark:text-[#C5CBD8] line-clamp-2 leading-snug">
                “{quotedSelection}”
              </p>
            </div>
            <button
              type="button"
              onClick={onClearQuotedSelection}
              aria-label="Clear quoted selection"
              className="w-5 h-5 rounded-md text-[#6B7280] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] flex items-center justify-center shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {attachedImages.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-2">
            {attachedImages.map((img) => (
              <div
                key={img.id}
                className="relative group/thumb w-14 h-14 rounded-[10px] overflow-hidden border border-black/[0.08] dark:border-white/[0.1] bg-[#0B0E17] shrink-0"
              >
                <img
                  src={img.dataUrl}
                  alt={img.name}
                  className="w-full h-full object-cover block"
                />
                <button
                  type="button"
                  onClick={() => setAttachedImages((prev) => prev.filter((x) => x.id !== img.id))}
                  aria-label={`Remove ${img.name}`}
                  className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-black/70 hover:bg-rose-600 text-white flex items-center justify-center cursor-pointer"
                >
                  <X className="w-2.5 h-2.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Smart Pasted Snippets, Dropped Text Files & @ Workspace Context Chips */}
        {attachments.length > 0 && (
          <div className="mb-2 space-y-1.5">
            <div className="flex flex-wrap gap-1.5">
              {attachments.map((att) => {
                const isExpanded = expandedAttachmentId === att.id;
                return (
                  <div
                    key={att.id}
                    className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-[9px] bg-[#F5F7FB] dark:bg-[#13161E] border border-black/[0.07] dark:border-white/[0.08] text-[11px] text-[#181B20] dark:text-[#ECEFF4] max-w-full"
                  >
                    {att.kind === 'ppt' ? (
                      <Presentation className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400 shrink-0" />
                    ) : att.kind === 'canvas' ? (
                      <PenTool className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA] shrink-0" />
                    ) : att.kind === 'pdf' ? (
                      <BookOpen className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                    ) : att.kind === 'file' ? (
                      <FileCode2 className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA] shrink-0" />
                    ) : (
                      <FileText className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA] shrink-0" />
                    )}
                    <span className="font-medium truncate max-w-[160px]">{att.label}</span>
                    <span className="text-[10px] font-mono text-[#6B7280] dark:text-[#8E95A5] shrink-0">
                      {att.lineCount}L · {formatByteEstimate(att.charCount)}
                    </span>
                    <button
                      type="button"
                      onClick={() => setExpandedAttachmentId(isExpanded ? null : att.id)}
                      title={isExpanded ? 'Hide preview' : 'Preview pasted content'}
                      className="p-0.5 rounded text-[#6B7280] hover:text-[#181B20] dark:text-[#8E95A5] dark:hover:text-[#ECEFF4] cursor-pointer"
                    >
                      {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMoveAttachmentInline(att)}
                      title="Insert into message box"
                      className="px-1 py-0.5 rounded text-[10px] font-medium text-[#2563EB] dark:text-[#60A5FA] hover:bg-[#2563EB]/10 cursor-pointer"
                    >
                      Inline
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAttachments((prev) => prev.filter((item) => item.id !== att.id));
                        if (isExpanded) setExpandedAttachmentId(null);
                      }}
                      aria-label={`Remove ${att.label}`}
                      className="p-0.5 rounded text-[#6B7280] hover:text-rose-600 dark:text-[#8E95A5] dark:hover:text-rose-400 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}
            </div>

            {expandedAttachmentId && (() => {
              const target = attachments.find((a) => a.id === expandedAttachmentId);
              if (!target) return null;
              return (
                <textarea
                  rows={6}
                  value={target.content}
                  onChange={(e) => {
                    const updated = e.target.value.replace(/\r\n/g, '\n');
                    setAttachments((prev) =>
                      prev.map((item) =>
                        item.id === target.id
                          ? {
                              ...item,
                              content: updated,
                              lineCount: updated.split('\n').length,
                              charCount: updated.length,
                            }
                          : item
                      )
                    );
                  }}
                  aria-label={`Edit ${target.label}`}
                  className="w-full p-2.5 rounded-xl bg-white/95 dark:bg-[#11131A] border border-black/[0.07] dark:border-white/[0.08] text-[11px] font-mono text-[#374151] dark:text-[#C5CBD8] max-h-40 overflow-auto resize-y leading-relaxed focus:outline-none focus:ring-1 focus:ring-[#2563EB]/40"
                />
              );
            })()}
          </div>
        )}

        <textarea
          ref={textareaRef}
          rows={1}
          value={input}
          onChange={(e) => {
            historyIdxRef.current = -1;
            const nextVal = e.target.value;
            setInput(nextVal);
            detectQuickTrigger(nextVal, e.target.selectionStart ?? nextVal.length);
          }}
          onClick={(e) => {
            detectQuickTrigger(
              e.currentTarget.value,
              e.currentTarget.selectionStart ?? e.currentTarget.value.length
            );
          }}
          onBlur={() => {
            window.setTimeout(() => setQuickMenu(null), 120);
          }}
          onPaste={handlePaste}
          onKeyDown={handleKeyDown}
          onCompositionStart={() => {
            isComposingRef.current = true;
          }}
          onCompositionEnd={() => {
            isComposingRef.current = false;
          }}
          placeholder={
            isDragOver
              ? 'Drop text, code, CSV, or Markdown files here…'
              : quotedSelection
                ? 'Ask or reply based on the selected text…'
                : attachments.length > 0
                  ? 'Add instructions for your attached context (or press Enter to send)…'
                  : focusShortcut
                    ? `Ask anything, type / for commands or @ for context… (${focusShortcut})`
                    : 'Ask anything, type / for commands or @ for context…'
          }
          className="w-full resize-none bg-transparent px-1 py-1.5 text-sm text-[#181B20] dark:text-[#ECEFF4] placeholder:text-[#8E95A5] focus:outline-none min-h-[44px] max-h-[240px] leading-relaxed [&::-webkit-scrollbar]:hidden [scrollbar-width:none]"
        />

        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
          {/* Context trigger + Developer controls */}
          <div className="flex flex-wrap items-center gap-1.5">

            {(vaultFiles.length > 0 || libraryPapers.length > 0) && (
              <button
                type="button"
                onClick={() => {
                  if (quickMenu?.mode === 'mention') {
                    setQuickMenu(null);
                    return;
                  }
                  const el = textareaRef.current;
                  const caret = el?.selectionStart ?? input.length;
                  const needsSpace = caret > 0 && !/\s/.test(input[caret - 1] ?? '');
                  const insert = `${needsSpace ? ' ' : ''}@`;
                  const nextVal = `${input.slice(0, caret)}${insert}${input.slice(caret)}`;
                  const nextCaret = caret + insert.length;
                  setInput(nextVal);
                  setQuickMenu({
                    mode: 'mention',
                    query: '',
                    tokenStart: nextCaret - 1,
                    tokenEnd: nextCaret,
                  });
                  window.requestAnimationFrame(() => {
                    el?.focus();
                    el?.setSelectionRange(nextCaret, nextCaret);
                  });
                }}
                data-lumina-tooltip="Attach a Canvas or PDF (@)"
                aria-label="Attach workspace context"
                className={`h-[30px] px-2 rounded-[8px] text-[11.5px] font-medium inline-flex items-center gap-1 transition-all active:scale-[0.96] cursor-pointer ${
                  quickMenu?.mode === 'mention'
                    ? 'bg-[#2563EB]/[0.1] dark:bg-[#60A5FA]/[0.16] text-[#2563EB] dark:text-[#60A5FA]'
                    : 'text-[#64748B] dark:text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#F3F5FA] hover:bg-black/[0.045] dark:hover:bg-white/[0.065]'
                }`}
              >
                <AtSign className="w-3.5 h-3.5" strokeWidth={1.9} />
                <span className="hidden sm:inline">Context</span>
              </button>
            )}
            {developMode && (
              <>
                <LuminaSelect
                  ariaLabel="Search Algorithm"
                  size="sm"
                  direction="up"
                  value={searchAlgorithm}
                  options={algorithmOptions}
                  onChange={onChangeAlgorithm}
                  className="w-[144px]"
                  menuClassName="w-64"
                />

                <button
                  type="button"
                  onClick={() => onToggleRag(!useRag)}
                  aria-pressed={useRag}
                  data-lumina-tooltip={
                    useRag
                      ? 'RAG is ON: fetches DB results and evaluates them with AI'
                      : 'RAG is OFF: fetches matching results directly from PostgreSQL only'
                  }
                  data-tooltip-shortcut={getShortcutLabel('toggleRag')}
                  className={`h-[30px] px-2.5 rounded-[8px] text-[11.5px] font-medium border transition-all active:scale-[0.97] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                    useRag
                      ? 'bg-[#2563EB]/[0.09] dark:bg-[#3B82F6]/[0.16] border-[#2563EB]/35 dark:border-[#60A5FA]/40 text-[#1D4ED8] dark:text-[#93C5FD]'
                      : 'bg-black/[0.03] dark:bg-white/[0.04] border-black/[0.08] dark:border-white/[0.09] text-[#6B7280] dark:text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4]'
                  }`}
                >
                  <span>RAG</span>
                  <span className="font-mono text-[10px] opacity-80">{useRag ? 'On' : 'Off'}</span>
                </button>
              </>
            )}

            {showFooterCounter && (
              <div className="inline-flex items-center gap-2 text-[10.5px] font-mono tabular-nums text-[#6B7280] dark:text-[#8E95A5]">
                <span>
                  {formatByteEstimate(totalChars)} · ~{estTokens} tok
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setInput('');
                    setAttachments([]);
                    setExpandedAttachmentId(null);
                    draftsRef.current.delete(threadKey);
                    window.requestAnimationFrame(() => textareaRef.current?.focus());
                  }}
                  className="text-[#6B7280] hover:text-[#181B20] dark:text-[#8E95A5] dark:hover:text-[#ECEFF4] underline underline-offset-2 cursor-pointer"
                >
                  Clear
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {!isStreaming && (
              <VoiceInputButton
                provider={selectedProvider}
                disabled={isStreaming}
                onTranscribed={(polished) => {
                  setInput((prev) => (prev.trim() ? `${prev.trim()} ${polished}` : polished));
                  window.requestAnimationFrame(() => {
                    const el = textareaRef.current;
                    if (el) {
                      el.focus();
                      const len = el.value.length;
                      el.setSelectionRange(len, len);
                    }
                  });
                }}
              />
            )}
            {isStreaming ? (
              <button
                type="button"
                onClick={onStopStreaming}
                data-lumina-tooltip="Stop generating"
                data-tooltip-shortcut={getShortcutLabel('stopGeneration')}
                aria-label="Stop generating"
                className="w-8 h-8 rounded-[10px] bg-rose-600 hover:bg-rose-700 active:scale-[0.94] text-white shadow-[0_2px_6px_rgba(225,29,72,0.32),inset_0_1px_0_rgba(255,255,255,0.2)] inline-flex items-center justify-center transition-all cursor-pointer"
              >
                <Square className="w-3 h-3 fill-current" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={!canSubmit}
                data-lumina-tooltip="Send message"
                data-tooltip-shortcut="Enter"
                aria-label="Send message"
                className="w-8 h-8 rounded-[10px] bg-[#181B20] dark:bg-[#F3F5FA] hover:bg-[#2563EB] dark:hover:bg-[#60A5FA] hover:scale-[1.03] active:scale-[0.94] text-white dark:text-[#0F1218] shadow-[0_2px_6px_rgba(15,23,42,0.18),inset_0_1px_0_rgba(255,255,255,0.16)] dark:shadow-[0_2px_8px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.7)] disabled:opacity-25 disabled:hover:scale-100 disabled:cursor-not-allowed inline-flex items-center justify-center transition-all cursor-pointer"
              >
                <ArrowUp className="w-4 h-4" strokeWidth={2.2} />
              </button>
            )}
          </div>
        </div>
      </form>

      <ComposerQuickMenu
        open={Boolean(quickMenu)}
        mode={quickMenu?.mode ?? 'slash'}
        query={quickMenu?.query ?? ''}
        items={quickMenuItems}
        activeIndex={quickMenuIndex}
        anchorRef={formRef}
        onHoverIndex={setQuickMenuIndex}
        onSelect={(item) => void handleSelectQuickItem(item)}
        onClose={() => setQuickMenu(null)}
      />
    </div>
  );
}
