export type ShortcutCategory = 'Navigation' | 'Panels' | 'Chat & Voice' | 'Research & Modes';

export type ShortcutCommandId =
  | 'openCommandPalette'
  | 'openSettings'
  | 'openShortcuts'
  | 'newThread'
  | 'focusComposer'
  | 'toggleLeftSidebar'
  | 'toggleRightSidebar'
  | 'switchTabChat'
  | 'switchTabLibrary'
  | 'switchTabDatabase'
  | 'switchTabSearch'
  | 'switchTabDraw'
  | 'switchTabStudio3d'
  | 'switchTabSlides'
  | 'cycleTheme'
  | 'toggleVoiceInput'
  | 'stopGeneration'
  | 'toggleRag'
  | 'toggleDevelopMode'
  | 'toggleZenMode';

export interface ShortcutDefinition {
  id: ShortcutCommandId;
  label: string;
  description: string;
  category: ShortcutCategory;
  defaultBinding: string;
  /** Whether the shortcut still fires when focus is inside an input/textarea (true for modifier combos). */
  allowInInputs?: boolean;
  /** Show badge indicating this command is mainly used in Develop Mode. */
  developOnly?: boolean;
}

export type ShortcutOverrideMap = Partial<Record<ShortcutCommandId, string>>;
export type ShortcutResolvedMap = Record<ShortcutCommandId, string>;

export const SHORTCUT_DEFINITIONS: ShortcutDefinition[] = [
  {
    id: 'openCommandPalette',
    label: 'Open Command Palette',
    description: 'Search chats, vault drawings, offline papers, tabs, and quick actions from anywhere.',
    category: 'Navigation',
    defaultBinding: 'Mod+K',
    allowInInputs: true,
  },
  {
    id: 'openSettings',
    label: 'Open Settings',
    description: 'Open the application preferences and configuration dialog.',
    category: 'Navigation',
    defaultBinding: 'Mod+,',
    allowInInputs: true,
  },
  {
    id: 'openShortcuts',
    label: 'Open Keyboard Shortcuts',
    description: 'Jump directly to the customizable Keyboard Shortcuts editor.',
    category: 'Navigation',
    defaultBinding: 'Mod+Shift+K',
    allowInInputs: true,
  },
  {
    id: 'newThread',
    label: 'New Chat Thread',
    description: 'Start a fresh conversation thread in the Chat workspace.',
    category: 'Chat & Voice',
    defaultBinding: 'Mod+N',
    allowInInputs: true,
  },
  {
    id: 'focusComposer',
    label: 'Focus Chat Composer',
    description: 'Switch to Chat and focus the message composer input.',
    category: 'Chat & Voice',
    defaultBinding: 'Mod+L',
    allowInInputs: true,
  },
  {
    id: 'toggleVoiceInput',
    label: 'Toggle Voice Input',
    description: 'Start or finish voice dictation in the active chat composer.',
    category: 'Chat & Voice',
    defaultBinding: 'Mod+Shift+V',
    allowInInputs: true,
  },
  {
    id: 'stopGeneration',
    label: 'Stop Generating Response',
    description: 'Abort the currently streaming AI response immediately.',
    category: 'Chat & Voice',
    defaultBinding: 'Mod+Shift+.',
    allowInInputs: true,
  },
  {
    id: 'toggleZenMode',
    label: 'Toggle Zen Mode',
    description: 'Hide sidebars, chrome, and canvas panels for an edge-to-edge distraction-free workspace.',
    category: 'Panels',
    defaultBinding: 'Mod+.',
    allowInInputs: true,
  },
  {
    id: 'toggleLeftSidebar',
    label: 'Toggle History Sidebar',
    description: 'Show or collapse the left conversation history island.',
    category: 'Panels',
    defaultBinding: 'Mod+\\',
    allowInInputs: true,
  },
  {
    id: 'toggleRightSidebar',
    label: 'Toggle Retrieval Analytics',
    description: 'Show or collapse the right Retrieval Analytics island (Develop Mode).',
    category: 'Panels',
    defaultBinding: 'Mod+B',
    allowInInputs: true,
    developOnly: true,
  },
  {
    id: 'switchTabChat',
    label: 'Switch to Chat',
    description: 'Open the primary Chat workspace tab.',
    category: 'Navigation',
    defaultBinding: 'Mod+1',
    allowInInputs: true,
  },
  {
    id: 'switchTabLibrary',
    label: 'Switch to arXiv & PDFs',
    description: 'Open the arXiv paper search and native PDF reader tab.',
    category: 'Navigation',
    defaultBinding: 'Mod+2',
    allowInInputs: true,
  },
  {
    id: 'switchTabDatabase',
    label: 'Switch to Database Explorer',
    description: 'Open the PostgreSQL document and vector explorer tab.',
    category: 'Navigation',
    defaultBinding: 'Mod+3',
    allowInInputs: true,
  },
  {
    id: 'switchTabSearch',
    label: 'Switch to Search Lab',
    description: 'Open the 4-algorithm Hybrid Search Lab tab (Develop Mode).',
    category: 'Navigation',
    defaultBinding: 'Mod+4',
    allowInInputs: true,
    developOnly: true,
  },
  {
    id: 'switchTabDraw',
    label: 'Switch to Whiteboard',
    description: 'Open the hand-drawn Excalidraw-style Whiteboard workspace tab.',
    category: 'Navigation',
    defaultBinding: 'Mod+5',
    allowInInputs: true,
  },
  {
    id: 'switchTabStudio3d',
    label: 'Switch to 3D Studio',
    description: 'Open the standalone 3D Logo & Text Studio workspace tab.',
    category: 'Navigation',
    defaultBinding: 'Mod+6',
    allowInInputs: true,
  },
  {
    id: 'switchTabSlides',
    label: 'Switch to Slides Studio',
    description: 'Open the PowerPoint-style AI Slide & PDF Presentation Studio.',
    category: 'Navigation',
    defaultBinding: 'Mod+7',
    allowInInputs: true,
  },
  {
    id: 'cycleTheme',
    label: 'Cycle Theme',
    description: 'Cycle appearance between System, Light, and Dark island themes.',
    category: 'Panels',
    defaultBinding: 'Mod+Shift+T',
    allowInInputs: true,
  },
  {
    id: 'toggleRag',
    label: 'Toggle RAG Mode',
    description: 'Switch between grounded AI RAG (ON) and pure local DB search (OFF).',
    category: 'Research & Modes',
    defaultBinding: 'Mod+Shift+R',
    allowInInputs: true,
    developOnly: true,
  },
  {
    id: 'toggleDevelopMode',
    label: 'Toggle Develop Mode',
    description: 'Show or hide thesis IR controls, Search Lab, and Retrieval Analytics.',
    category: 'Research & Modes',
    defaultBinding: 'Mod+Shift+D',
    allowInInputs: true,
  },
];

export const SHORTCUT_DEFINITION_MAP: Record<ShortcutCommandId, ShortcutDefinition> =
  SHORTCUT_DEFINITIONS.reduce(
    (acc, def) => {
      acc[def.id] = def;
      return acc;
    },
    {} as Record<ShortcutCommandId, ShortcutDefinition>
  );

export const DEFAULT_SHORTCUTS: ShortcutResolvedMap = SHORTCUT_DEFINITIONS.reduce(
  (acc, def) => {
    acc[def.id] = def.defaultBinding;
    return acc;
  },
  {} as ShortcutResolvedMap
);

export const VALID_SHORTCUT_IDS = new Set<ShortcutCommandId>(
  SHORTCUT_DEFINITIONS.map((d) => d.id)
);

const MODIFIER_ORDER = ['Mod', 'Ctrl', 'Alt', 'Shift'] as const;
const MODIFIER_SET = new Set<string>(MODIFIER_ORDER);

const KEY_ALIASES: Record<string, string> = {
  ' ': 'Space',
  space: 'Space',
  spacebar: 'Space',
  esc: 'Escape',
  escape: 'Escape',
  return: 'Enter',
  enter: 'Enter',
  tab: 'Tab',
  backspace: 'Backspace',
  del: 'Delete',
  delete: 'Delete',
  up: 'ArrowUp',
  arrowup: 'ArrowUp',
  down: 'ArrowDown',
  arrowdown: 'ArrowDown',
  left: 'ArrowLeft',
  arrowleft: 'ArrowLeft',
  right: 'ArrowRight',
  arrowright: 'ArrowRight',
  comma: ',',
  period: '.',
  slash: '/',
  backslash: '\\',
  semicolon: ';',
  quote: "'",
  bracketleft: '[',
  bracketright: ']',
  minus: '-',
  equal: '=',
  backquote: '`',
};

const CODE_TO_KEY: Record<string, string> = {
  Comma: ',',
  Period: '.',
  Slash: '/',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  BracketLeft: '[',
  BracketRight: ']',
  Minus: '-',
  Equal: '=',
  Backquote: '`',
  Space: 'Space',
  Enter: 'Enter',
  Tab: 'Tab',
  Backspace: 'Backspace',
  Delete: 'Delete',
  ArrowUp: 'ArrowUp',
  ArrowDown: 'ArrowDown',
  ArrowLeft: 'ArrowLeft',
  ArrowRight: 'ArrowRight',
};

function normalizePrimaryKey(rawKey: string, code?: string): string | null {
  const trimmed = rawKey.trim();
  if (!trimmed && !code) return null;

  if (code) {
    if (code.startsWith('Key') && code.length === 4) {
      return code.slice(3).toUpperCase();
    }
    if (code.startsWith('Digit') && code.length === 6) {
      return code.slice(5);
    }
    if (CODE_TO_KEY[code]) {
      return CODE_TO_KEY[code];
    }
    if (/^F([1-9]|1[0-2])$/.test(code)) {
      return code;
    }
  }

  const lower = trimmed.toLowerCase();
  if (KEY_ALIASES[lower]) return KEY_ALIASES[lower];
  if (/^f([1-9]|1[0-2])$/i.test(trimmed)) return trimmed.toUpperCase();
  if (trimmed.length === 1) {
    return /^[a-z]$/i.test(trimmed) ? trimmed.toUpperCase() : trimmed;
  }
  if (/^(ArrowUp|ArrowDown|ArrowLeft|ArrowRight|Home|End|PageUp|PageDown|Insert|Delete|Backspace|Tab|Enter|Space|Escape)$/i.test(trimmed)) {
    const found = KEY_ALIASES[lower];
    if (found) return found;
    return trimmed[0].toUpperCase() + trimmed.slice(1);
  }
  return null;
}

/**
 * Normalizes any user or stored shortcut string (e.g. "ctrl + ,", "Cmd+Shift+k")
 * into canonical portable notation (e.g. "Mod+,", "Mod+Shift+K").
 * Returns `""` when explicitly unbound, or `null` if invalid.
 */
export function normalizeBinding(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return '';

  // Support `+` as literal primary key (e.g., "Mod++" or "Mod+Plus")
  const tokens: string[] = [];
  let buf = '';
  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i];
    if (ch === '+') {
      if (buf.trim()) {
        tokens.push(buf.trim());
        buf = '';
      } else if (i === trimmed.length - 1 || trimmed[i + 1] === '+') {
        tokens.push('+');
      }
    } else {
      buf += ch;
    }
  }
  if (buf.trim()) tokens.push(buf.trim());
  if (tokens.length === 0) return '';

  const mods = new Set<string>();
  let primary: string | null = null;

  for (const tok of tokens) {
    const low = tok.toLowerCase();
    if (low === 'mod' || low === 'cmdorctrl' || low === 'ctrl' || low === 'control' || low === 'meta' || low === 'cmd' || low === 'command') {
      if (low === 'ctrl' || low === 'control' || low === 'mod' || low === 'cmdorctrl') {
        mods.add('Mod');
      } else {
        mods.add('Mod');
      }
    } else if (low === 'alt' || low === 'option' || low === 'opt') {
      mods.add('Alt');
    } else if (low === 'shift') {
      mods.add('Shift');
    } else if (low === 'plus') {
      primary = '+';
    } else {
      const normalized = normalizePrimaryKey(tok);
      if (!normalized) return null;
      primary = normalized;
    }
  }

  if (!primary) return null;
  const orderedMods = MODIFIER_ORDER.filter((m) => mods.has(m));
  return [...orderedMods, primary].join('+');
}

export function sanitizeShortcutMap(raw: unknown): ShortcutOverrideMap {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: ShortcutOverrideMap = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const id = k as ShortcutCommandId;
    if (!VALID_SHORTCUT_IDS.has(id)) continue;
    const normalized = normalizeBinding(v);
    if (normalized === null) continue;
    // Only store when different from default (or keep explicit unbind "")
    if (normalized !== DEFAULT_SHORTCUTS[id]) {
      out[id] = normalized;
    }
  }
  return out;
}

export function resolveShortcutMap(overrides?: ShortcutOverrideMap | null): ShortcutResolvedMap {
  const resolved: ShortcutResolvedMap = { ...DEFAULT_SHORTCUTS };
  if (!overrides) return resolved;
  for (const def of SHORTCUT_DEFINITIONS) {
    const val = overrides[def.id];
    if (typeof val === 'string') {
      const normalized = normalizeBinding(val);
      if (normalized !== null) {
        resolved[def.id] = normalized;
      }
    }
  }
  return resolved;
}

export interface ParsedBinding {
  mod: boolean;
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
  key: string;
}

export function parseBinding(binding: string): ParsedBinding | null {
  const normalized = normalizeBinding(binding);
  if (!normalized) return null;
  const parts = normalized.split('+');
  // Handle literal '+' key if binding ended with '+'
  let key = parts[parts.length - 1];
  let modParts = parts.slice(0, -1);
  if (normalized.endsWith('++')) {
    key = '+';
    modParts = normalized.slice(0, -2).split('+').filter(Boolean);
  }
  if (!key || MODIFIER_SET.has(key)) return null;
  return {
    mod: modParts.includes('Mod'),
    ctrl: modParts.includes('Ctrl'),
    alt: modParts.includes('Alt'),
    shift: modParts.includes('Shift'),
    key,
  };
}

export function isMacPlatform(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /mac|iphone|ipad|ipod/i.test(navigator.platform || navigator.userAgent || '');
}

export function formatShortcutTokens(binding: string, mac = isMacPlatform()): string[] {
  const parsed = parseBinding(binding);
  if (!parsed) return [];
  const tokens: string[] = [];
  if (parsed.mod) tokens.push(mac ? '⌘' : 'Ctrl');
  if (parsed.ctrl) tokens.push('Ctrl');
  if (parsed.alt) tokens.push(mac ? '⌥' : 'Alt');
  if (parsed.shift) tokens.push(mac ? '⇧' : 'Shift');
  tokens.push(formatKeyToken(parsed.key, mac));
  return tokens;
}

function formatKeyToken(key: string, mac: boolean): string {
  switch (key) {
    case 'ArrowUp':
      return '↑';
    case 'ArrowDown':
      return '↓';
    case 'ArrowLeft':
      return '←';
    case 'ArrowRight':
      return '→';
    case 'Escape':
      return 'Esc';
    case 'Backspace':
      return mac ? '⌫' : 'Backspace';
    case 'Delete':
      return 'Del';
    default:
      return key;
  }
}

export function formatShortcutForDisplay(binding: string, mac = isMacPlatform()): string | undefined {
  const tokens = formatShortcutTokens(binding, mac);
  if (tokens.length === 0) return undefined;
  return tokens.join(' + ');
}

export function bindingFromKeyboardEvent(e: {
  key: string;
  code?: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}): { binding: string; isModifierOnly: boolean } | null {
  const rawKey = e.key;
  if (
    rawKey === 'Control' ||
    rawKey === 'Shift' ||
    rawKey === 'Alt' ||
    rawKey === 'Meta' ||
    rawKey === 'OS' ||
    rawKey === 'Dead'
  ) {
    return { binding: '', isModifierOnly: true };
  }

  const primary = normalizePrimaryKey(rawKey, e.code);
  if (!primary) return null;

  const mods: string[] = [];
  if (e.ctrlKey || e.metaKey) mods.push('Mod');
  if (e.altKey) mods.push('Alt');
  if (e.shiftKey) mods.push('Shift');

  return {
    binding: [...mods, primary].join('+'),
    isModifierOnly: false,
  };
}

export function matchesShortcutEvent(
  e: {
    key: string;
    code?: string;
    ctrlKey: boolean;
    metaKey: boolean;
    altKey: boolean;
    shiftKey: boolean;
  },
  binding: string
): boolean {
  const parsed = parseBinding(binding);
  if (!parsed) return false;

  const hasMod = e.ctrlKey || e.metaKey;
  if (parsed.mod !== hasMod) return false;
  if (parsed.alt !== e.altKey) return false;
  if (parsed.shift !== e.shiftKey) return false;

  const eventKey = normalizePrimaryKey(e.key, e.code);
  return eventKey === parsed.key;
}

export function findShortcutConflicts(
  map: ShortcutResolvedMap
): Record<ShortcutCommandId, ShortcutCommandId[]> {
  const byBinding = new Map<string, ShortcutCommandId[]>();
  for (const def of SHORTCUT_DEFINITIONS) {
    const binding = map[def.id];
    if (!binding) continue;
    const list = byBinding.get(binding) ?? [];
    list.push(def.id);
    byBinding.set(binding, list);
  }

  const conflicts = {} as Record<ShortcutCommandId, ShortcutCommandId[]>;
  for (const def of SHORTCUT_DEFINITIONS) {
    const binding = map[def.id];
    const group = binding ? byBinding.get(binding) ?? [] : [];
    conflicts[def.id] = group.filter((otherId) => otherId !== def.id);
  }
  return conflicts;
}
