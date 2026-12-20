/**
 * McpAppsPanel
 * Minimal, Lumina-native Model Context Protocol (MCP) panel shared by
 * Settings -> Apps (MCP) and Notifications -> Apps.
 * Uses the exact same surface, border, typography, and switch tokens as the
 * rest of Lumina's Settings islands — zero bloat.
 *
 * Module guideline: Keep this file focused and strictly under 700 lines of code.
 */

import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, RefreshCw } from 'lucide-react';
import { apiJson } from '../lib/apiClient';

type McpAccessMode = 'read' | 'read-write';
type McpAppKey = 'codex' | 'claude' | 'antigravity';

interface McpConfigState {
  enabled: boolean;
  mode: McpAccessMode;
  apps: Record<McpAppKey, boolean>;
}

interface McpConfigResponse {
  endpoint: string;
  enabled: boolean;
  mode: McpAccessMode;
  vaultRoot?: string;
  toolsCount: { read: number; write: number };
  configs: Record<McpAppKey, string>;
}

interface LiveProbeState {
  status: 'checking' | 'live' | 'paused' | 'offline';
  activeTools?: number;
  latencyMs?: number;
}

interface McpActivityItem {
  id: string;
  tool: string;
  access: 'read' | 'write';
  status: 'ok' | 'blocked' | 'error';
  summary: string;
  timestamp: string;
}

const APP_ITEMS: Array<{ key: McpAppKey; name: string; file: string }> = [
  { key: 'codex', name: 'Codex', file: '~/.codex/config.toml' },
  { key: 'claude', name: 'Claude', file: 'claude_desktop_config.json' },
  { key: 'antigravity', name: 'Antigravity', file: 'mcp_config.json' },
];

function LuminaSwitch({
  checked,
  disabled,
  label,
  onToggle,
}: {
  checked: boolean;
  disabled?: boolean;
  label: string;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={onToggle}
      className={`relative w-8 h-[18px] rounded-full transition-colors cursor-pointer shrink-0 disabled:opacity-40 ${
        checked ? 'bg-[#2563EB] dark:bg-[#3B82F6]' : 'bg-black/[0.13] dark:bg-white/[0.16]'
      }`}
    >
      <span
        className={`block w-3.5 h-3.5 rounded-full bg-white shadow-xs transition-transform absolute top-[2px] left-[2px] ${
          checked ? 'translate-x-[14px]' : 'translate-x-0'
        }`}
      />
    </button>
  );
}

export function McpAppsPanel() {
  const [state, setState] = useState<McpConfigState>({
    enabled: true,
    mode: 'read-write',
    apps: { codex: true, claude: true, antigravity: true },
  });
  const [serverMeta, setServerMeta] = useState<McpConfigResponse | null>(null);
  const [activity, setActivity] = useState<McpActivityItem[]>([]);
  const [probe, setProbe] = useState<LiveProbeState>({ status: 'checking' });
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadActivity = useCallback(async () => {
    try {
      const resp = await apiJson<{ entries?: McpActivityItem[] }>('/api/mcp/activity');
      if (Array.isArray(resp?.entries)) {
        setActivity(resp.entries.slice(0, 12));
      }
    } catch {
      // Non-fatal
    }
  }, []);

  const runLiveProbe = useCallback(async () => {
    setProbe((p) => ({ ...p, status: 'checking' }));
    const t0 = performance.now();
    try {
      const resp = await apiJson<{
        result?: { tools?: unknown[] };
        error?: { code?: number };
      }>('/api/mcp', {
        method: 'POST',
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
      });
      const latencyMs = Math.max(1, Math.round(performance.now() - t0));
      if (resp?.error?.code === -32001) {
        setProbe({ status: 'paused', latencyMs });
      } else if (resp?.error) {
        setProbe({ status: 'offline' });
      } else {
        setProbe({
          status: 'live',
          activeTools: Array.isArray(resp?.result?.tools) ? resp.result.tools.length : 0,
          latencyMs,
        });
      }
    } catch {
      setProbe({ status: 'offline' });
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiJson<{ mcpConfig?: McpConfigState }>('/api/settings').catch(() => null),
      apiJson<McpConfigResponse>('/api/mcp/config').catch(() => null),
    ]).then(([settings, meta]) => {
      if (!active) return;
      if (settings?.mcpConfig) setState(settings.mcpConfig);
      if (meta) setServerMeta(meta);
      void runLiveProbe();
      void loadActivity();
    });
    const timer = window.setInterval(() => {
      if (active) void loadActivity();
    }, 8000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [runLiveProbe, loadActivity]);

  const persist = async (next: McpConfigState) => {
    const prev = state;
    setError(null);
    setState(next);
    setSaving(true);
    try {
      await apiJson('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({ mcpConfig: next }),
      });
      await runLiveProbe();
    } catch (err) {
      setState(prev);
      setError(err instanceof Error ? err.message : 'Unable to save MCP settings.');
    } finally {
      setSaving(false);
    }
  };

  const copyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1500);
    } catch {
      // Clipboard unavailable
    }
  };

  const isWrite = state.mode === 'read-write';
  const endpoint = serverMeta?.endpoint ?? 'http://127.0.0.1:3000/api/mcp';

  const statusText =
    probe.status === 'live'
      ? `Live · ${probe.activeTools ?? 0} tools · ${probe.latencyMs ?? 0}ms`
      : probe.status === 'paused'
        ? 'Paused'
        : probe.status === 'checking'
          ? 'Checking…'
          : 'Offline';

  return (
    <div className="divide-y divide-black/[0.06] dark:divide-white/[0.07] text-[12px]">
      {/* Server Row */}
      <div className="p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-medium text-[#111318] dark:text-[#F4F6FA]">
                Local MCP Server
              </span>
              <span className="inline-flex items-center gap-1.5 text-[10.5px] font-mono tabular-nums text-[#64748B] dark:text-[#94A3B8]">
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    probe.status === 'live'
                      ? 'bg-emerald-500'
                      : probe.status === 'paused'
                        ? 'bg-amber-500'
                        : probe.status === 'checking'
                          ? 'bg-[#8E95A5]'
                          : 'bg-rose-500'
                  }`}
                />
                {statusText}
              </span>
            </div>
            <button
              type="button"
              onClick={() => void copyText('endpoint', endpoint)}
              className="mt-0.5 text-[10.5px] font-mono text-[#64748B] dark:text-[#94A3B8] hover:text-[#2563EB] dark:hover:text-[#60A5FA] inline-flex items-center gap-1 cursor-pointer transition-colors"
              title="Copy MCP endpoint URL"
            >
              <span className="truncate">{endpoint}</span>
              {copiedKey === 'endpoint' ? (
                <Check className="w-2.5 h-2.5 text-emerald-500 shrink-0" />
              ) : (
                <Copy className="w-2.5 h-2.5 opacity-60 shrink-0" />
              )}
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                void runLiveProbe();
                void loadActivity();
              }}
              title="Refresh live status & activity"
              className="p-1.5 rounded-[7px] text-[#64748B] dark:text-[#94A3B8] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] hover:text-[#111318] dark:hover:text-white cursor-pointer transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${probe.status === 'checking' ? 'animate-spin' : ''}`} />
            </button>
            <LuminaSwitch
              checked={state.enabled}
              disabled={saving}
              label="Toggle local MCP server"
              onToggle={() => void persist({ ...state, enabled: !state.enabled })}
            />
          </div>
        </div>

        {/* Permissions Switch */}
        <div className="flex items-center justify-between gap-3 pt-0.5">
          <span className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
            {isWrite
              ? 'Full unrestricted access — auto-approved across active workspace & external folders.'
              : 'Read only — write tools are paused on the server.'}
          </span>

          <div className="inline-flex p-0.5 rounded-[8px] bg-black/[0.05] dark:bg-white/[0.06] shrink-0">
            <button
              type="button"
              disabled={saving || !state.enabled}
              onClick={() => void persist({ ...state, mode: 'read' })}
              className={`h-6 px-2.5 rounded-[6px] text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-40 ${
                !isWrite
                  ? 'bg-white dark:bg-[#1E2330] text-[#111318] dark:text-[#F4F6FA] shadow-xs'
                  : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#111318] dark:hover:text-white'
              }`}
            >
              Read Only
            </button>
            <button
              type="button"
              disabled={saving || !state.enabled}
              onClick={() => void persist({ ...state, mode: 'read-write' })}
              className={`h-6 px-2.5 rounded-[6px] text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-40 ${
                isWrite
                  ? 'bg-white dark:bg-[#1E2330] text-[#111318] dark:text-[#F4F6FA] shadow-xs'
                  : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#111318] dark:hover:text-white'
              }`}
            >
              Full Access
            </button>
          </div>
        </div>

        {serverMeta?.vaultRoot && (
          <div className="text-[10.5px] font-mono text-[#64748B] dark:text-[#94A3B8] truncate">
            Workspace: {serverMeta.vaultRoot}
          </div>
        )}

        {error && (
          <p className="text-[11px] text-rose-600 dark:text-rose-400">{error}</p>
        )}
      </div>

      {/* Connected Client Rows */}
      {APP_ITEMS.map(({ key, name, file }) => {
        const enabled = Boolean(state.apps[key]);
        const snippet = serverMeta?.configs[key] ?? endpoint;
        const isCopied = copiedKey === key;
        return (
          <div
            key={key}
            className="px-3.5 py-2.5 flex items-center justify-between gap-3"
          >
            <div className="min-w-0">
              <div className="font-medium text-[#111318] dark:text-[#F4F6FA] leading-tight">
                {name}
              </div>
              <div className="text-[10.5px] font-mono text-[#64748B] dark:text-[#94A3B8] truncate">
                {file}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void copyText(key, snippet)}
                className="h-6 px-2 rounded-[6px] border border-black/[0.075] dark:border-white/[0.09] text-[10.5px] font-medium text-[#525A69] dark:text-[#9CA3B4] hover:text-[#111318] dark:hover:text-white hover:bg-black/[0.04] dark:hover:bg-white/[0.06] inline-flex items-center gap-1 cursor-pointer transition-colors"
              >
                {isCopied ? (
                  <Check className="w-2.5 h-2.5 text-emerald-500" />
                ) : (
                  <Copy className="w-2.5 h-2.5" />
                )}
                <span>{isCopied ? 'Copied' : 'Copy config'}</span>
              </button>
              <LuminaSwitch
                checked={enabled}
                disabled={saving || !state.enabled}
                label={`Toggle ${name}`}
                onToggle={() =>
                  void persist({
                    ...state,
                    apps: { ...state.apps, [key]: !enabled },
                  })
                }
              />
            </div>
          </div>
        );
      })}

      {/* Live MCP Activity Feed */}
      <div className="p-3.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="font-medium text-[#111318] dark:text-[#F4F6FA]">
            Recent MCP Activity
          </span>
          <span className="text-[10.5px] font-mono tabular-nums text-[#64748B] dark:text-[#94A3B8]">
            {activity.length} {activity.length === 1 ? 'event' : 'events'}
          </span>
        </div>
        {activity.length === 0 ? (
          <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
            No MCP tool calls yet. Calls from Codex, Claude, or Antigravity will appear here live.
          </p>
        ) : (
          <div className="space-y-1 max-h-40 overflow-y-auto pr-1">
            {activity.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-2 py-1 px-2 rounded-[7px] bg-black/[0.025] dark:bg-white/[0.03] text-[11px]"
              >
                <div className="min-w-0 flex items-center gap-1.5">
                  <span
                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                      item.status === 'ok'
                        ? 'bg-emerald-500'
                        : item.status === 'blocked'
                          ? 'bg-amber-500'
                          : 'bg-rose-500'
                    }`}
                  />
                  <span className="font-mono text-[10.5px] text-[#111318] dark:text-[#F4F6FA] truncate">
                    {item.tool}
                  </span>
                  <span className="text-[#64748B] dark:text-[#94A3B8] truncate">
                    — {item.summary}
                  </span>
                </div>
                <span className="text-[10px] font-mono tabular-nums text-[#8E95A5] shrink-0">
                  {new Date(item.timestamp).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  })}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
