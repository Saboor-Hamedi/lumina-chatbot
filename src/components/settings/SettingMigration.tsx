import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronDown, Database, RefreshCw, Sparkles } from 'lucide-react';
import { apiJson } from '../../lib/apiClient';
import type { DatabaseMigrationReport } from '../../types/lumina';

export interface SettingMigrationProps {
  onCorpusChanged: () => void;
  onNotify: (title: string, description: string, variant: 'info' | 'success' | 'warning' | 'error') => void;
}

/** Settings → Migration & Database: one-click local PostgreSQL setup, migrations, re-index. */
export function SettingMigration({ onCorpusChanged, onNotify }: SettingMigrationProps) {
  // Local PostgreSQL One-Click Migration state
  const [pgHost, setPgHost] = useState('127.0.0.1');
  const [pgPort, setPgPort] = useState('5432');
  const [pgUser, setPgUser] = useState('postgres');
  const [pgPassword, setPgPassword] = useState('');
  const [dbNameInput, setDbNameInput] = useState('lumina_research');
  const [migrating, setMigrating] = useState(false);
  const [reindexing, setReindexing] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [dbReport, setDbReport] = useState<DatabaseMigrationReport | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        const res = await apiJson<{ report: DatabaseMigrationReport }>('/api/db/status');
        setDbReport(res.report);
      } catch {
        // Triggered on Connect & Migrate
      }
    })();
  }, []);

  const handleConnectAndMigrate = async (e: React.FormEvent) => {
    e.preventDefault();
    setMigrating(true);
    try {
      const res = await apiJson<{ report: DatabaseMigrationReport }>('/api/db/migrate', {
        method: 'POST',
        body: JSON.stringify({
          host: pgHost.trim() || '127.0.0.1',
          port: Number(pgPort) || 5432,
          user: pgUser.trim() || 'postgres',
          password: pgPassword || undefined,
          databaseName: dbNameInput.trim() || 'lumina_research',
          preferLocal: true,
        }),
      });
      setDbReport(res.report);
      onCorpusChanged();

      if (res.report.missingRequiredExtensions.length > 0) {
        const missingList = res.report.missingRequiredExtensions.join(', ');
        onNotify(
          `Missing PostgreSQL Extension: ${missingList}`,
          `Install ${missingList} on your local PostgreSQL host (CREATE EXTENSION IF NOT EXISTS vector;) to enable 384-d HNSW dense search.`,
          'warning'
        );
      } else {
        onNotify(
          'PostgreSQL Migrated & Verified',
          res.report.notice ||
            `Applied ${res.report.migrationsApplied.length} scripts in migration/ on "${res.report.databaseName}".`,
          'success'
        );
      }
    } catch (err) {
      onNotify(
        'Local PostgreSQL migration failed',
        err instanceof Error ? err.message : 'Unable to connect to local PostgreSQL.',
        'error'
      );
    } finally {
      setMigrating(false);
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

  return (
            <div className="space-y-6">
              <div className="space-y-1">
                <h2 className="font-display font-semibold text-sm text-[#181B20] dark:text-[#ECEFF4]">
                  One-Click Local PostgreSQL Setup &amp; Migration Runner
                </h2>
                <p className="text-xs text-[#6B7280] dark:text-[#8E95A5] leading-relaxed">
                  Point lumina-chatbot at your local PostgreSQL server. Clicking <strong>Connect &amp; Migrate</strong> creates the database if missing, runs all SQL files in <code className="font-mono">migration/</code>, and validates <code className="font-mono">pgvector</code> and <code className="font-mono">pg_trgm</code>.
                </p>
              </div>

              <form
                onSubmit={handleConnectAndMigrate}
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
                      disabled={migrating}
                      className="px-4 py-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium disabled:opacity-40 inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer shadow-xs"
                    >
                      {migrating ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Database className="w-3.5 h-3.5" />
                      )}
                      <span>One-Click Setup &amp; Migrate</span>
                    </button>

                    <button
                      type="button"
                      disabled={reindexing}
                      onClick={() => void handleReindexFastLocal()}
                      className="px-3.5 py-2 rounded-lg border border-black/[0.1] dark:border-white/[0.1] bg-white dark:bg-[#1D2027] text-xs font-medium text-[#181B20] dark:text-[#ECEFF4] hover:border-[#2563EB] inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      {reindexing ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                      )}
                      <span>Re-Embed</span>
                    </button>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setShowAdvanced((v) => !v)}
                  className="text-[11px] font-medium text-[#6B7280] dark:text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4] inline-flex items-center gap-1 cursor-pointer"
                >
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform ${showAdvanced ? 'rotate-180' : ''}`}
                  />
                  <span>{showAdvanced ? 'Hide connection details' : 'Customize host, port, or password'}</span>
                </button>

                {showAdvanced && (
                  <div className="pt-2 border-t border-black/[0.06] dark:border-white/[0.06] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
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
                        Database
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
