import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { AIProviderId, FontScale, JudgeMode, SearchAlgorithm, ShellAccent, ThemeMode, UiDensity } from '../types/lumina.ts';
import { sanitizeShortcutMap, type ShortcutOverrideMap } from '../shortcuts/shortcutRegistry.ts';

export type McpAccessMode = 'read' | 'read-write';

export interface McpAppConnections {
  codex: boolean;
  claude: boolean;
  antigravity: boolean;
}

export interface McpSettingsConfig {
  enabled: boolean;
  mode: McpAccessMode;
  apps: McpAppConnections;
}

export type CloudProviderKeyId = 'gemini' | 'openai' | 'deepseek' | 'anthropic' | 'openrouter';
export type DrawGridMode = 'dots' | 'lines' | 'clean';

export interface RecentDrawingRecord {
  absPath: string;
  name: string;
  format: 'lumina' | 'excalidraw' | 'lumina3d';
  openedAt: number;
}

export interface StoredDrawStylePreset {
  id: string;
  name: string;
  style: Record<string, unknown>;
  createdAt: number;
}

export interface Studio3DPreferences {
  inspectorOpen: boolean;
  viewCubeOpen: boolean;
  gizmoSpace: 'world' | 'local';
  showBeginnerTip: boolean;
  snapToGrid: boolean;
  exportResolution: string;
  exportFormat: 'png' | 'jpeg' | 'webp';
  exportTransparent: boolean;
  exportTrimAlpha: boolean;
  showFrameGuide: boolean;
  templateInsertMode: 'add' | 'replace';
}

export interface StoredStudio3DMaterialPreset {
  id: string;
  name: string;
  color: string;
  gradientColor?: string;
  gradientAngle?: number;
  sideColor?: string;
  sideFinish?: string;
  bevelProfile?: string;
  finish: string;
  metalness: number;
  roughness: number;
  clearcoat: number;
  iridescence?: number;
  emissiveIntensity: number;
  brushed?: boolean;
}

export interface AppSettingsPayload {
  theme: ThemeMode;
  uiDensity: UiDensity;
  fontScale: FontScale;
  shellAccent: ShellAccent;
  selectedProvider: AIProviderId;
  selectedModel: string;
  searchAlgorithm: SearchAlgorithm;
  alpha: number;
  useRag: boolean;
  developMode: boolean;
  resultCount: number;
  judgeMode: JudgeMode;
  drawGridMode: DrawGridMode;
  slidesRibbonPinned?: boolean;
  mcpConfig?: McpSettingsConfig;
  shortcuts: ShortcutOverrideMap;
  vaultPath?: string;
  recentVaults?: string[];
  recentDrawings?: RecentDrawingRecord[];
  drawStylePresets?: StoredDrawStylePreset[];
  studio3dPrefs?: Studio3DPreferences;
  studio3dMaterialPresets?: StoredStudio3DMaterialPreset[];
  apiKeys: Record<CloudProviderKeyId, string>;
}

interface StoredEncryptedBlob {
  iv: string;
  tag: string;
  data: string;
}

interface StoredSettingsFile {
  version: 1;
  theme: ThemeMode;
  uiDensity?: UiDensity;
  fontScale?: FontScale;
  shellAccent?: ShellAccent;
  selectedProvider: AIProviderId;
  selectedModel: string;
  searchAlgorithm: SearchAlgorithm;
  alpha: number;
  useRag: boolean;
  developMode: boolean;
  resultCount: number;
  judgeMode: JudgeMode;
  drawGridMode?: DrawGridMode;
  slidesRibbonPinned?: boolean;
  mcpConfig?: McpSettingsConfig;
  shortcuts?: ShortcutOverrideMap;
  vaultPath?: string;
  recentVaults?: string[];
  recentDrawings?: RecentDrawingRecord[];
  drawStylePresets?: StoredDrawStylePreset[];
  studio3dPrefs?: Partial<Studio3DPreferences>;
  studio3dMaterialPresets?: StoredStudio3DMaterialPreset[];
  encryptedKeys: Partial<Record<CloudProviderKeyId, StoredEncryptedBlob>>;
}

const ENV_KEY_MAP: Record<CloudProviderKeyId, string> = {
  gemini: 'GEMINI_API_KEY',
  openai: 'OPENAI_API_KEY',
  deepseek: 'DEEPSEEK_API_KEY',
  anthropic: 'ANTHROPIC_API_KEY',
  openrouter: 'OPENROUTER_API_KEY',
};

function resolveAppDataDir(): string {
  if (process.env.LUMINA_DATA_DIR) return process.env.LUMINA_DATA_DIR;
  const home = os.homedir();
  if (process.platform === 'win32') {
    const base = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');
    return path.join(base, 'ai.lumina.chatbot');
  }
  if (process.platform === 'darwin') {
    return path.join(home, 'Library', 'Application Support', 'ai.lumina.chatbot');
  }
  const xdg = process.env.XDG_CONFIG_HOME || path.join(home, '.config');
  return path.join(xdg, 'ai.lumina.chatbot');
}

const DATA_DIR = resolveAppDataDir();
const SETTINGS_PATH = path.join(DATA_DIR, 'settings.json');
const KEY_PATH = path.join(DATA_DIR, '.keystore.bin');

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

/**
 * Loads or generates a 32-byte local master key stored in app-data
 * (restricted to user-only permissions on POSIX) for AES-256-GCM encryption
 * of API keys at rest.
 */
function getMasterKey(): Buffer {
  ensureDir();
  if (fs.existsSync(KEY_PATH)) {
    const existing = fs.readFileSync(KEY_PATH);
    if (existing.length === 32) return existing;
  }
  const key = crypto.randomBytes(32);
  fs.writeFileSync(KEY_PATH, key, { mode: 0o600 });
  return key;
}

function encryptSecret(plaintext: string): StoredEncryptedBlob {
  const key = getMasterKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    data: encrypted.toString('base64'),
  };
}

function decryptSecret(blob?: StoredEncryptedBlob): string {
  if (!blob?.iv || !blob?.tag || !blob?.data) return '';
  try {
    const key = getMasterKey();
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      key,
      Buffer.from(blob.iv, 'base64')
    );
    decipher.setAuthTag(Buffer.from(blob.tag, 'base64'));
    const plain = Buffer.concat([
      decipher.update(Buffer.from(blob.data, 'base64')),
      decipher.final(),
    ]);
    return plain.toString('utf8');
  } catch {
    return '';
  }
}

const DEFAULT_STUDIO3D_PREFS: Studio3DPreferences = {
  inspectorOpen: true,
  viewCubeOpen: true,
  gizmoSpace: 'world',
  showBeginnerTip: true,
  snapToGrid: false,
  exportResolution: '4k',
  exportFormat: 'png',
  exportTransparent: false,
  exportTrimAlpha: true,
  showFrameGuide: false,
  templateInsertMode: 'add',
};

const VALID_EXPORT_RES = new Set([
  'hd',
  '2k',
  '4k',
  '4k-square',
  '4k-portrait',
  'viewport-3x',
  'social-avatar',
  'social-banner',
  'social-reel',
  'social-post',
  'app-icon',
]);

function sanitizeStudio3DPrefs(
  raw?: Partial<Studio3DPreferences> | null,
  base: Studio3DPreferences = DEFAULT_STUDIO3D_PREFS
): Studio3DPreferences {
  if (!raw || typeof raw !== 'object') return { ...base };
  return {
    inspectorOpen: typeof raw.inspectorOpen === 'boolean' ? raw.inspectorOpen : base.inspectorOpen,
    viewCubeOpen: typeof raw.viewCubeOpen === 'boolean' ? raw.viewCubeOpen : base.viewCubeOpen,
    gizmoSpace: raw.gizmoSpace === 'local' || raw.gizmoSpace === 'world' ? raw.gizmoSpace : base.gizmoSpace,
    showBeginnerTip: typeof raw.showBeginnerTip === 'boolean' ? raw.showBeginnerTip : base.showBeginnerTip,
    snapToGrid: typeof raw.snapToGrid === 'boolean' ? raw.snapToGrid : base.snapToGrid,
    exportResolution:
      typeof raw.exportResolution === 'string' && VALID_EXPORT_RES.has(raw.exportResolution)
        ? raw.exportResolution
        : base.exportResolution,
    exportFormat:
      raw.exportFormat === 'png' || raw.exportFormat === 'jpeg' || raw.exportFormat === 'webp'
        ? raw.exportFormat
        : base.exportFormat,
    exportTransparent:
      typeof raw.exportTransparent === 'boolean' ? raw.exportTransparent : base.exportTransparent,
    exportTrimAlpha:
      typeof raw.exportTrimAlpha === 'boolean' ? raw.exportTrimAlpha : base.exportTrimAlpha,
    showFrameGuide:
      typeof raw.showFrameGuide === 'boolean' ? raw.showFrameGuide : base.showFrameGuide,
    templateInsertMode:
      raw.templateInsertMode === 'add' || raw.templateInsertMode === 'replace'
        ? raw.templateInsertMode
        : base.templateInsertMode,
  };
}

function sanitizeStudio3DMaterialPresets(
  raw?: unknown
): StoredStudio3DMaterialPreset[] {
  if (!Array.isArray(raw)) return [];
  const out: StoredStudio3DMaterialPreset[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    if (typeof r.id !== 'string' || typeof r.name !== 'string' || typeof r.color !== 'string') {
      continue;
    }
    const cleanName = r.name.trim().slice(0, 32);
    if (!cleanName) continue;
    out.push({
      id: r.id.slice(0, 48),
      name: cleanName,
      color: r.color.slice(0, 24),
      gradientColor: typeof r.gradientColor === 'string' ? r.gradientColor.slice(0, 24) : undefined,
      gradientAngle:
        typeof r.gradientAngle === 'number' && Number.isFinite(r.gradientAngle)
          ? Math.max(0, Math.min(360, Math.round(r.gradientAngle)))
          : undefined,
      sideColor: typeof r.sideColor === 'string' ? r.sideColor.slice(0, 24) : undefined,
      sideFinish: typeof r.sideFinish === 'string' ? r.sideFinish.slice(0, 24) : undefined,
      bevelProfile: typeof r.bevelProfile === 'string' ? r.bevelProfile.slice(0, 24) : undefined,
      finish: typeof r.finish === 'string' ? r.finish.slice(0, 24) : 'gloss',
      metalness:
        typeof r.metalness === 'number' && Number.isFinite(r.metalness)
          ? Math.max(0, Math.min(1, r.metalness))
          : 0.1,
      roughness:
        typeof r.roughness === 'number' && Number.isFinite(r.roughness)
          ? Math.max(0, Math.min(1, r.roughness))
          : 0.3,
      clearcoat:
        typeof r.clearcoat === 'number' && Number.isFinite(r.clearcoat)
          ? Math.max(0, Math.min(1, r.clearcoat))
          : 0.2,
      iridescence:
        typeof r.iridescence === 'number' && Number.isFinite(r.iridescence)
          ? Math.max(0, Math.min(1, r.iridescence))
          : undefined,
      emissiveIntensity:
        typeof r.emissiveIntensity === 'number' && Number.isFinite(r.emissiveIntensity)
          ? Math.max(0, Math.min(3, r.emissiveIntensity))
          : 0,
      brushed: typeof r.brushed === 'boolean' ? r.brushed : undefined,
    });
    if (out.length >= 24) break;
  }
  return out;
}

const DEFAULT_STORED: StoredSettingsFile = {
  version: 1,
  theme: 'system',
  uiDensity: 'comfortable',
  fontScale: 'md',
  shellAccent: 'ocean',
  selectedProvider: 'deepseek',
  selectedModel: 'deepseek-flash',
  searchAlgorithm: 'hybrid',
  alpha: 0.5,
  useRag: true,
  developMode: false,
  resultCount: 5,
  judgeMode: 'ai',
  drawGridMode: 'dots',
  slidesRibbonPinned: true,
  mcpConfig: {
    enabled: true,
    mode: 'read-write',
    apps: { codex: true, claude: true, antigravity: true },
  },
  shortcuts: {},
  studio3dPrefs: { ...DEFAULT_STUDIO3D_PREFS },
  encryptedKeys: {},
};

function readRawFile(): StoredSettingsFile {
  ensureDir();
  if (!fs.existsSync(SETTINGS_PATH)) {
    return { ...DEFAULT_STORED, encryptedKeys: {} };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(SETTINGS_PATH, 'utf8')) as Partial<StoredSettingsFile>;
    return {
      ...DEFAULT_STORED,
      ...parsed,
      encryptedKeys: { ...(parsed.encryptedKeys ?? {}) },
    };
  } catch {
    return { ...DEFAULT_STORED, encryptedKeys: {} };
  }
}

function writeRawFile(file: StoredSettingsFile) {
  ensureDir();
  const payload = `${JSON.stringify(file, null, 2)}\n`;
  const tmpPath = path.join(DATA_DIR, `.settings.${process.pid}.tmp`);
  try {
    fs.writeFileSync(tmpPath, payload, { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmpPath, SETTINGS_PATH);
  } catch {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // Ignore temp cleanup failure
    }
    fs.writeFileSync(SETTINGS_PATH, payload, { encoding: 'utf8', mode: 0o600 });
  }
}

export function getAppSettings(): AppSettingsPayload {
  const raw = readRawFile();
  const apiKeys: Record<CloudProviderKeyId, string> = {
    gemini: decryptSecret(raw.encryptedKeys.gemini) || (process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY' ? process.env.GEMINI_API_KEY : ''),
    openai: decryptSecret(raw.encryptedKeys.openai) || process.env.OPENAI_API_KEY || '',
    deepseek: decryptSecret(raw.encryptedKeys.deepseek) || process.env.DEEPSEEK_API_KEY || '',
    anthropic: decryptSecret(raw.encryptedKeys.anthropic) || process.env.ANTHROPIC_API_KEY || '',
    openrouter: decryptSecret(raw.encryptedKeys.openrouter) || process.env.OPENROUTER_API_KEY || '',
  };
  return {
    theme: raw.theme,
    uiDensity: raw.uiDensity === 'compact' ? 'compact' : 'comfortable',
    fontScale: raw.fontScale === 'sm' || raw.fontScale === 'lg' ? raw.fontScale : 'md',
    shellAccent:
      raw.shellAccent === 'indigo' ||
      raw.shellAccent === 'emerald' ||
      raw.shellAccent === 'amber' ||
      raw.shellAccent === 'slate'
        ? raw.shellAccent
        : 'ocean',
    selectedProvider: raw.selectedProvider,
    selectedModel: raw.selectedModel,
    searchAlgorithm: raw.searchAlgorithm,
    alpha: raw.alpha,
    useRag: raw.useRag,
    developMode: Boolean(raw.developMode),
    resultCount: raw.resultCount,
    judgeMode: raw.judgeMode,
    drawGridMode:
      raw.drawGridMode === 'dots' || raw.drawGridMode === 'lines' || raw.drawGridMode === 'clean'
        ? raw.drawGridMode
        : 'dots',
    slidesRibbonPinned: raw.slidesRibbonPinned !== false,
    mcpConfig: {
      enabled: raw.mcpConfig?.enabled !== false,
      mode: raw.mcpConfig?.mode === 'read' ? 'read' : 'read-write',
      apps: {
        codex: raw.mcpConfig?.apps?.codex !== false,
        claude: raw.mcpConfig?.apps?.claude !== false,
        antigravity: raw.mcpConfig?.apps?.antigravity !== false,
      },
    },
    shortcuts: sanitizeShortcutMap(raw.shortcuts),
    vaultPath: typeof raw.vaultPath === 'string' && raw.vaultPath.trim() ? raw.vaultPath.trim() : undefined,
    recentVaults: Array.isArray(raw.recentVaults)
      ? raw.recentVaults.filter((p): p is string => typeof p === 'string' && p.trim().length > 0).slice(0, 10)
      : [],
    recentDrawings: Array.isArray(raw.recentDrawings)
      ? raw.recentDrawings
          .filter(
            (r): r is RecentDrawingRecord =>
              Boolean(r && typeof r.absPath === 'string' && typeof r.name === 'string')
          )
          .slice(0, 20)
      : [],
    drawStylePresets: Array.isArray(raw.drawStylePresets)
      ? raw.drawStylePresets
          .filter(
            (p): p is StoredDrawStylePreset =>
              Boolean(
                p &&
                  typeof p.id === 'string' &&
                  typeof p.name === 'string' &&
                  p.name.trim().length > 0 &&
                  p.style &&
                  typeof p.style === 'object'
              )
          )
          .slice(0, 24)
      : [],
    studio3dPrefs: sanitizeStudio3DPrefs(raw.studio3dPrefs),
    studio3dMaterialPresets: sanitizeStudio3DMaterialPresets(raw.studio3dMaterialPresets),
    apiKeys,
  };
}

export function hydrateEnvFromAppSettings(): void {
  const settings = getAppSettings();
  for (const [provider, envName] of Object.entries(ENV_KEY_MAP) as [CloudProviderKeyId, string][]) {
    const val = settings.apiKeys[provider];
    if (val) process.env[envName] = val;
  }
}

export function saveProviderApiKey(provider: CloudProviderKeyId, apiKey: string): AppSettingsPayload {
  const raw = readRawFile();
  const trimmed = apiKey.trim();
  const envName = ENV_KEY_MAP[provider];
  if (trimmed) {
    raw.encryptedKeys[provider] = encryptSecret(trimmed);
    process.env[envName] = trimmed;
  } else {
    delete raw.encryptedKeys[provider];
    delete process.env[envName];
  }
  writeRawFile(raw);
  return getAppSettings();
}

export function updateAppSettings(patch: Partial<AppSettingsPayload>): AppSettingsPayload {
  const raw = readRawFile();
  if (patch.theme === 'system' || patch.theme === 'light' || patch.theme === 'dark') {
    raw.theme = patch.theme;
  }
  if (patch.uiDensity === 'comfortable' || patch.uiDensity === 'compact') {
    raw.uiDensity = patch.uiDensity;
  }
  if (patch.fontScale === 'sm' || patch.fontScale === 'md' || patch.fontScale === 'lg') {
    raw.fontScale = patch.fontScale;
  }
  if (
    patch.shellAccent === 'ocean' ||
    patch.shellAccent === 'indigo' ||
    patch.shellAccent === 'emerald' ||
    patch.shellAccent === 'amber' ||
    patch.shellAccent === 'slate'
  ) {
    raw.shellAccent = patch.shellAccent;
  }
  if (
    patch.selectedProvider === 'gemini' ||
    patch.selectedProvider === 'openai' ||
    patch.selectedProvider === 'openrouter' ||
    patch.selectedProvider === 'deepseek' ||
    patch.selectedProvider === 'anthropic' ||
    patch.selectedProvider === 'local'
  ) {
    raw.selectedProvider = patch.selectedProvider;
  }
  if (typeof patch.selectedModel === 'string' && patch.selectedModel.trim()) {
    raw.selectedModel = patch.selectedModel.trim().slice(0, 140);
  }
  if (
    patch.searchAlgorithm === 'hybrid' ||
    patch.searchAlgorithm === 'rrf' ||
    patch.searchAlgorithm === 'semantic' ||
    patch.searchAlgorithm === 'bm25' ||
    patch.searchAlgorithm === 'keyword'
  ) {
    raw.searchAlgorithm = patch.searchAlgorithm;
  }
  if (typeof patch.alpha === 'number' && Number.isFinite(patch.alpha)) {
    raw.alpha = Math.min(1, Math.max(0, patch.alpha));
  }
  if (typeof patch.useRag === 'boolean') {
    raw.useRag = patch.useRag;
  }
  if (typeof patch.developMode === 'boolean') {
    raw.developMode = patch.developMode;
  }
  if (typeof patch.resultCount === 'number' && Number.isFinite(patch.resultCount)) {
    raw.resultCount = Math.min(10, Math.max(1, Math.round(patch.resultCount)));
  }
  if (patch.judgeMode === 'ai' || patch.judgeMode === 'human') {
    raw.judgeMode = patch.judgeMode;
  }
  if (
    patch.drawGridMode === 'dots' ||
    patch.drawGridMode === 'lines' ||
    patch.drawGridMode === 'clean'
  ) {
    raw.drawGridMode = patch.drawGridMode;
  }
  if (typeof patch.slidesRibbonPinned === 'boolean') {
    raw.slidesRibbonPinned = patch.slidesRibbonPinned;
  }
  if (patch.mcpConfig && typeof patch.mcpConfig === 'object') {
    const prev = raw.mcpConfig ?? {
      enabled: true,
      mode: 'read-write' as McpAccessMode,
      apps: { codex: true, claude: true, antigravity: true },
    };
    raw.mcpConfig = {
      enabled:
        typeof patch.mcpConfig.enabled === 'boolean' ? patch.mcpConfig.enabled : prev.enabled,
      mode:
        patch.mcpConfig.mode === 'read' || patch.mcpConfig.mode === 'read-write'
          ? patch.mcpConfig.mode
          : prev.mode,
      apps: {
        codex:
          typeof patch.mcpConfig.apps?.codex === 'boolean'
            ? patch.mcpConfig.apps.codex
            : prev.apps.codex,
        claude:
          typeof patch.mcpConfig.apps?.claude === 'boolean'
            ? patch.mcpConfig.apps.claude
            : prev.apps.claude,
        antigravity:
          typeof patch.mcpConfig.apps?.antigravity === 'boolean'
            ? patch.mcpConfig.apps.antigravity
            : prev.apps.antigravity,
      },
    };
  }
  if (patch.shortcuts !== undefined) {
    raw.shortcuts = sanitizeShortcutMap(patch.shortcuts);
  }
  if (typeof patch.vaultPath === 'string' && patch.vaultPath.trim()) {
    raw.vaultPath = patch.vaultPath.trim();
  }
  if (Array.isArray(patch.recentVaults)) {
    raw.recentVaults = patch.recentVaults
      .filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
      .slice(0, 10);
  }
  if (Array.isArray(patch.recentDrawings)) {
    raw.recentDrawings = patch.recentDrawings
      .filter(
        (r): r is RecentDrawingRecord =>
          Boolean(r && typeof r.absPath === 'string' && typeof r.name === 'string')
      )
      .slice(0, 20);
  }
  if (Array.isArray(patch.drawStylePresets)) {
    raw.drawStylePresets = patch.drawStylePresets
      .filter(
        (p): p is StoredDrawStylePreset =>
          Boolean(
            p &&
              typeof p.id === 'string' &&
              typeof p.name === 'string' &&
              p.name.trim().length > 0 &&
              p.style &&
              typeof p.style === 'object'
          )
      )
      .slice(0, 24)
      .map((p) => ({
        id: p.id.slice(0, 64),
        name: p.name.trim().slice(0, 48),
        style: p.style,
        createdAt: typeof p.createdAt === 'number' ? p.createdAt : Date.now(),
      }));
  }
  if (patch.studio3dPrefs && typeof patch.studio3dPrefs === 'object') {
    const currentPrefs = sanitizeStudio3DPrefs(raw.studio3dPrefs);
    raw.studio3dPrefs = sanitizeStudio3DPrefs(patch.studio3dPrefs, currentPrefs);
  }
  if (patch.studio3dMaterialPresets !== undefined) {
    raw.studio3dMaterialPresets = sanitizeStudio3DMaterialPresets(patch.studio3dMaterialPresets);
  }
  if (patch.apiKeys) {
    for (const provider of Object.keys(ENV_KEY_MAP) as CloudProviderKeyId[]) {
      if (typeof patch.apiKeys[provider] === 'string') {
        const val = patch.apiKeys[provider].trim();
        const envName = ENV_KEY_MAP[provider];
        if (val) {
          raw.encryptedKeys[provider] = encryptSecret(val);
          process.env[envName] = val;
        } else {
          delete raw.encryptedKeys[provider];
          delete process.env[envName];
        }
      }
    }
  }
  writeRawFile(raw);
  return getAppSettings();
}
