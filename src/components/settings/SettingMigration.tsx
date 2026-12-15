import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Database,
  Plus,
  RefreshCw,
} from 'lucide-react';
import { apiJson } from '../../lib/apiClient';
import type { DatabaseMigrationReport, PostgresDatabasesPayload } from '../../types/lumina';

export interface SettingMigrationProps {
  onCorpusChanged: () => void;
  onNotify: (title: string, description: string, variant: 'info' | 'success' | 'warning' | 'error') => void;
}

/** Settings → Migration & Database: PostgreSQL connection, database existence check, switcher, create & migrate. */
export function SettingMigration({ onCorpusChanged, onNotify }: SettingMigrationProps) {
  const [pgHost, setPgHost] = useState('127.0.0.1');
  const [pgPort, setPgPort] = useState('5432');
  const [pgUser, setPgUser] = useState('postgres');
  const [pgPassword, setPgPassword] = useState('');
  const [dbNameInput, setDbNameInput] = useState('lumina_research');

  const [migrating, setMigrating] = useState(false);
  const [creatingDb, setCreatingDb] = useState(false);
  const [reindexing, setReindexing] = useState(false);
  const [checkingDbs, setCheckingDbs] = useState(false);

  const [dbReport, setDbReport] = useState<DatabaseMigrationReport | null>(null);
  const [dbListPayload, setDbListPayload] = useState<PostgresDatabasesPayload | null>(null);

  const fetchDatabases = useCallback(
    async (opts?: {
      host?: string;
      port?: string;
      user?: string;
      password?: string;
      databaseName?: string;
    }) => {
      setCheckingDbs(true);
      try {
        const res = await apiJson<PostgresDatabasesPayload>('/api/db/databases', {
          method: 'POST',
          body: JSON.stringify({
            host: (opts?.host ?? pgHost).trim() || '127.0.0.1',
            port: Number(opts?.port ?? pgPort) || 5432,
            user: (opts?.user ?? pgUser).trim() || 'postgres',
            password: (opts?.password ?? pgPassword) || undefined,
            databaseName: (opts?.databaseName ?? dbNameInput).trim() || 'lumina_research',
          }),
        });
        setDbListPayload(res);
      } catch {
        setDbListPayload(null);
      } finally {
        setCheckingDbs(false);
      }
    },
    [pgHost, pgPort, pgUser, pgPassword, dbNameInput]
  );

  useEffect(() => {
    void (async () => {
      try {
        const res = await apiJson<{ report: DatabaseMigrationReport }>('/api/db/status');
        setDbReport(res.report);
        if (res.report.databaseName) {
          setDbNameInput(res.report.databaseName);
        }
      } catch {
        // Triggered on Connect
      }
      await fetchDatabases();
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-check database existence when typed database name changes
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void fetchDatabases();
    }, 350);
    return () => window.clearTimeout(timer);
  }, [dbNameInput, pgHost, pgPort, pgUser, pgPassword, fetchDatabases]);

  const connectAndMigrateDatabase = async (targetDbName: string, createIfMissing = false) => {
    const trimmed = targetDbName.trim() || 'lumina_research';
    setMigrating(true);
    try {
      const res = await apiJson<{ report: DatabaseMigrationReport }>('/api/db/migrate', {
        method: 'POST',
        body: JSON.stringify({
          host: pgHost.trim() || '127.0.0.1',
          port: Number(pgPort) || 5432,
          user: pgUser.trim() || 'postgres',
          password: pgPassword || undefined,
          databaseName: trimmed,
          preferLocal: true,
          createIfMissing,
        }),
      });
      setDbReport(res.report);
      setDbNameInput(res.report.databaseName);
      onCorpusChanged();
      await fetchDatabases({ databaseName: res.report.databaseName });

      if (res.report.missingRequiredExtensions.length > 0) {
        const missingList = res.report.missingRequiredExtensions.join(', ');
        onNotify(
          `Missing PostgreSQL Extension: ${missingList}`,
          `Install ${missingList} on your local PostgreSQL host (CREATE EXTENSION IF NOT EXISTS vector;) to enable 384-d HNSW dense search.`,
          'warning'
        );
      } else {
        onNotify(
          'PostgreSQL Connected & Migrated',
          res.report.notice ||
            `Connected to "${res.report.databaseName}" and verified ${res.report.migrationsApplied.length} scripts in migration/.`,
          'success'
        );
      }
    } catch (err) {
      onNotify(
        'PostgreSQL connection failed',
        err instanceof Error ? err.message : 'Unable to connect to local PostgreSQL.',
        'error'
      );
    } finally {
      setMigrating(false);
    }
  };

  const handleSubmitConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    await connectAndMigrateDatabase(dbNameInput, !dbExists);
  };

  const handleCreateDatabase = async () => {
    const trimmed = dbNameInput.trim();
    if (!trimmed) {
      onNotify('Database name required', 'Enter a valid database name first.', 'warning');
      return;
    }
    setCreatingDb(true);
    try {
      const res = await apiJson<{
        created: boolean;
        report: DatabaseMigrationReport;
        databasesPayload: PostgresDatabasesPayload;
      }>('/api/db/create', {
        method: 'POST',
        body: JSON.stringify({
          host: pgHost.trim() || '127.0.0.1',
          port: Number(pgPort) || 5432,
          user: pgUser.trim() || 'postgres',
          password: pgPassword || undefined,
          databaseName: trimmed,
        }),
      });
      setDbReport(res.report);
      setDbListPayload(res.databasesPayload);
      setDbNameInput(res.report.databaseName);
      onCorpusChanged();
      onNotify(
        res.created ? 'Database Created & Connected' : 'Database Connected',
        `Switched to "${res.report.databaseName}" and verified ${res.report.migrationsApplied.length} migration scripts.`,
        'success'
      );
    } catch (err) {
      onNotify(
        'Create database failed',
        err instanceof Error ? err.message : 'Unable to create database.',
        'error'
      );
    } finally {
      setCreatingDb(false);
    }
  };

  const handleReindexFastLocal = async () => {
    setReindexing(true);
    try {
      const res = await apiJson<{ reembedded: number; elapsedMs: number }>('/api/db/reindex', {
        method: 'POST',
      });
      onNotify(
        'Noise Cleaned & Re-Embedded',
        `Cleaned and re-embedded ${res.reembedded} chunks with fast-local-384 in ${res.elapsedMs} ms.`,
        'success'
      );
      onCorpusChanged();
    } catch (err) {
      onNotify(
        'Re-index failed',
        err instanceof Error ? err.message : 'Unable to re-embed local corpus.',
        'error'
      );
    } finally {
      setReindexing(false);
    }
  };

  const normalizedTyped = dbNameInput.trim().toLowerCase();
  const matchingDb = dbListPayload?.databases.find((d) => d.name.toLowerCase() === normalizedTyped);
  const dbExists = Boolean(matchingDb || dbListPayload?.exists);
  const serverReachable = Boolean(dbListPayload?.reachable);

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h2 className="font-display font-semibold text-sm text-[#181B20] dark:text-[#ECEFF4]">
          PostgreSQL Connection &amp; Database Manager
        </h2>
        <p className="text-xs text-[#6B7280] dark:text-[#8E95A5] leading-relaxed">
          Connect to your local PostgreSQL server, check or create a database by name, switch between databases, and run <code className="font-mono">migration/</code> scripts.
        </p>
      </div>

      <form
        onSubmit={handleSubmitConnect}
        className="p-4 rounded-xl border border-black/[0.07] dark:border-white/[0.07] bg-[#F8F9FB] dark:bg-[#101218] space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-[#181B20] dark:text-[#ECEFF4]">
              Local PostgreSQL
            </p>
            <p className="text-[11px] font-mono text-[#6B7280] dark:text-[#8E95A5] truncate">
              {pgUser || 'postgres'}@{pgHost || '127.0.0.1'}:{pgPort || '5432'}/{dbNameInput || 'lumina_research'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              disabled={migrating || creatingDb || (serverReachable && !dbExists)}
              data-lumina-tooltip={
                serverReachable && !dbExists
                  ? 'Database does not exist yet — click Create & Connect'
                  : 'Connect and verify migrations'
              }
              className="px-4 py-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium disabled:opacity-40 inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer shadow-xs"
            >
              {migrating ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Database className="w-3.5 h-3.5" />
              )}
              <span>Connect</span>
            </button>

            <button
              type="button"
              disabled={reindexing}
              onClick={() => void handleReindexFastLocal()}
              className="px-3.5 py-2 rounded-lg border border-black/[0.1] dark:border-white/[0.1] bg-white dark:bg-[#1D2027] text-xs font-medium text-[#181B20] dark:text-[#ECEFF4] hover:border-[#2563EB] inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              {reindexing && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
              <span>Re-Embed</span>
            </button>
          </div>
        </div>

        {/* Direct Connection Fields (always visible, no dropdown) */}
        <div className="pt-3 border-t border-black/[0.06] dark:border-white/[0.06] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <label className="space-y-1">
            <span className="block text-[11px] font-medium text-[#6B7280] dark:text-[#8E95A5]">
              Host
            </span>
            <input
              type="text"
              value={pgHost}
              onChange={(e) => setPgHost(e.target.value)}
              placeholder="127.0.0.1"
              className="w-full px-3 py-1.5 text-xs font-mono rounded-lg bg-white dark:bg-[#1D2027] border border-black/[0.09] dark:border-white/[0.09] text-[#181B20] dark:text-[#ECEFF4] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30"
            />
          </label>

          <label className="space-y-1">
            <span className="block text-[11px] font-medium text-[#6B7280] dark:text-[#8E95A5]">
              Port
            </span>
            <input
              type="text"
              value={pgPort}
              onChange={(e) => setPgPort(e.target.value)}
              placeholder="5432"
              className="w-full px-3 py-1.5 text-xs font-mono rounded-lg bg-white dark:bg-[#1D2027] border border-black/[0.09] dark:border-white/[0.09] text-[#181B20] dark:text-[#ECEFF4] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30"
            />
          </label>

          <label className="space-y-1">
            <span className="block text-[11px] font-medium text-[#6B7280] dark:text-[#8E95A5]">
              User
            </span>
            <input
              type="text"
              value={pgUser}
              onChange={(e) => setPgUser(e.target.value)}
              placeholder="postgres"
              className="w-full px-3 py-1.5 text-xs font-mono rounded-lg bg-white dark:bg-[#1D2027] border border-black/[0.09] dark:border-white/[0.09] text-[#181B20] dark:text-[#ECEFF4] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30"
            />
          </label>

          <label className="space-y-1">
            <span className="block text-[11px] font-medium text-[#6B7280] dark:text-[#8E95A5]">
              Password
            </span>
            <input
              type="password"
              value={pgPassword}
              onChange={(e) => setPgPassword(e.target.value)}
              placeholder="Optional"
              className="w-full px-3 py-1.5 text-xs font-mono rounded-lg bg-white dark:bg-[#1D2027] border border-black/[0.09] dark:border-white/[0.09] text-[#181B20] dark:text-[#ECEFF4] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30"
            />
          </label>

          <label className="space-y-1">
            <span className="block text-[11px] font-medium text-[#6B7280] dark:text-[#8E95A5]">
              Database name
            </span>
            <input
              type="text"
              value={dbNameInput}
              onChange={(e) => setDbNameInput(e.target.value)}
              placeholder="lumina_research"
              className="w-full px-3 py-1.5 text-xs font-mono rounded-lg bg-white dark:bg-[#1D2027] border border-black/[0.09] dark:border-white/[0.09] text-[#181B20] dark:text-[#ECEFF4] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30"
            />
          </label>
        </div>

        {/* Existence Check & Create Action */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-2 text-[11.5px]">
            {checkingDbs ? (
              <span className="inline-flex items-center gap-1.5 text-[#6B7280] dark:text-[#8E95A5]">
                <RefreshCw className="w-3 h-3 animate-spin" />
                Checking PostgreSQL databases…
              </span>
            ) : serverReachable ? (
              dbExists ? (
                <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Database <code className="font-mono font-semibold">{normalizedTyped}</code> exists on server — ready to connect
                  </span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-amber-700 dark:text-amber-300">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Database <code className="font-mono font-semibold">{normalizedTyped || '(empty)'}</code> does not exist yet
                  </span>
                </span>
              )
            ) : (
              <span className="text-[#6B7280] dark:text-[#8E95A5]">
                {dbListPayload?.error || 'PostgreSQL server not reachable yet — enter credentials and click Refresh or Connect.'}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {serverReachable && !dbExists && normalizedTyped && (
              <button
                type="button"
                disabled={creatingDb || migrating}
                onClick={() => void handleCreateDatabase()}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11.5px] font-medium disabled:opacity-40 inline-flex items-center gap-1.5 cursor-pointer"
              >
                {creatingDb ? (
                  <RefreshCw className="w-3 h-3 animate-spin" />
                ) : (
                  <Plus className="w-3 h-3" />
                )}
                <span>Create &amp; Connect</span>
              </button>
            )}

            <button
              type="button"
              disabled={checkingDbs}
              onClick={() => void fetchDatabases()}
              data-lumina-tooltip="Refresh database list from PostgreSQL"
              className="px-2.5 py-1.5 rounded-lg border border-black/[0.09] dark:border-white/[0.1] bg-white dark:bg-[#1D2027] text-[11px] font-medium text-[#525A69] dark:text-[#9CA3B4] hover:text-[#181B20] dark:hover:text-[#ECEFF4] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3 h-3 ${checkingDbs ? 'animate-spin' : ''}`} />
              <span>Refresh List</span>
            </button>
          </div>
        </div>

        {/* Switchable Database List from PostgreSQL */}
        {serverReachable && dbListPayload && dbListPayload.databases.length > 0 && (
          <div className="pt-3 border-t border-black/[0.06] dark:border-white/[0.06] space-y-2">
            <div className="flex items-center justify-between text-[11px] text-[#6B7280] dark:text-[#8E95A5]">
              <span className="font-medium">
                Databases on {dbListPayload.hostLabel} (click any database to switch, connect &amp; migrate)
              </span>
              <span className="font-mono tabular-nums">{dbListPayload.databases.length} found</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {dbListPayload.databases.map((dbItem) => {
                const isActive = dbListPayload.activeDatabase === dbItem.name;
                const isSelected = normalizedTyped === dbItem.name.toLowerCase();
                return (
                  <button
                    key={dbItem.name}
                    type="button"
                    disabled={migrating || creatingDb}
                    onClick={() => {
                      setDbNameInput(dbItem.name);
                      void connectAndMigrateDatabase(dbItem.name, false);
                    }}
                    className={`px-3 py-2 rounded-lg border text-left transition-colors flex items-center justify-between gap-2 cursor-pointer disabled:opacity-50 ${
                      isActive
                        ? 'border-emerald-500/50 bg-emerald-500/[0.08] text-[#181B20] dark:text-[#ECEFF4]'
                        : isSelected
                          ? 'border-[#2563EB]/60 bg-[#2563EB]/[0.08] text-[#181B20] dark:text-[#ECEFF4]'
                          : 'border-black/[0.08] dark:border-white/[0.08] bg-white dark:bg-[#1D2027] hover:border-[#2563EB]/50 text-[#181B20] dark:text-[#ECEFF4]'
                    }`}
                  >
                    <div className="min-w-0 flex items-center gap-2">
                      <Database
                        className={`w-3.5 h-3.5 shrink-0 ${
                          isActive
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-[#6B7280] dark:text-[#8E95A5]'
                        }`}
                      />
                      <span className="text-xs font-mono font-medium truncate">{dbItem.name}</span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-[10px] font-mono text-[#8E95A5]">{dbItem.sizeLabel}</span>
                      {isActive && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-medium bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                          <Check className="w-2.5 h-2.5" />
                          Active
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </form>

      {dbReport && (
        <div className="space-y-4">
          {dbReport.notice && (
            <div className="p-3.5 rounded-[5px] border border-black/[0.07] dark:border-white/[0.07] bg-[#F8F9FB] dark:bg-[#15171C] text-xs text-[#525A69] dark:text-[#9CA3B4] leading-relaxed">
              {dbReport.notice}
            </div>
          )}

          <div className="rounded-[5px] border border-black/[0.07] dark:border-white/[0.07] divide-y divide-black/[0.05] dark:divide-white/[0.06]">
            <div className="px-4 py-2.5 bg-[#F8F9FB] dark:bg-[#15171C] flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[#181B20] dark:text-[#ECEFF4]">
                {dbReport.hostLabel} · db: <code className="font-mono">{dbReport.databaseName}</code>
              </span>
              <span className="font-mono tabular-nums text-[#6B7280] dark:text-[#8E95A5]">
                {dbReport.tablesVerified.length} tables · {dbReport.paperCount} papers · {dbReport.embeddingCount} vectors
              </span>
            </div>

            {dbReport.extensions.map((ext) => (
              <div key={ext.name} className="px-4 py-3 space-y-1">
                <div className="flex items-center gap-2 text-xs">
                  {ext.installed ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                  )}
                  <span className="font-mono font-semibold text-[#181B20] dark:text-[#ECEFF4]">
                    {ext.name}
                  </span>
                  <span className="text-[#6B7280] dark:text-[#8E95A5]">
                    {ext.installed
                      ? `Installed (v${ext.version})`
                      : ext.required
                        ? 'Missing — Required'
                        : 'Optional — Not installed'}
                  </span>
                </div>
                {!ext.installed && (
                  <p className="text-xs text-[#6B7280] dark:text-[#8E95A5] pl-6">
                    {ext.installHint}
                  </p>
                )}
              </div>
            ))}
          </div>

          <div className="rounded-[5px] border border-black/[0.07] dark:border-white/[0.07] divide-y divide-black/[0.05] dark:divide-white/[0.06] font-mono text-xs">
            {dbReport.migrationsApplied.map((file) => (
              <div
                key={file}
                className="px-4 py-2.5 flex items-center justify-between text-[#181B20] dark:text-[#ECEFF4]"
              >
                <span>migration/{file}</span>
                <span className="text-emerald-600 dark:text-emerald-400 font-sans">
                  Verified
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
