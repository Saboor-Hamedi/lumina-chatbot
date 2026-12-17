import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { apiJson } from '../../lib/apiClient';
import { ConfirmModal } from '../ConfirmModal';
import { LuminaSelect, type LuminaSelectOption } from '../LuminaSelect';
import type { DatabaseMigrationReport, PostgresDatabasesPayload } from '../../types/lumina';

export interface SettingMigrationProps {
  onCorpusChanged: () => void;
  onNotify: (title: string, description: string, variant: 'info' | 'success' | 'warning' | 'error') => void;
}

const PROTECTED_SYSTEM_DBS = new Set(['postgres', 'template0', 'template1']);

// Module-level cache so closing and reopening Settings shows database status & list instantly
// without hitting PostgreSQL again on every open.
let cachedMigrationState: {
  pgHost: string;
  pgPort: string;
  pgUser: string;
  dbNameInput: string;
  dbReport: DatabaseMigrationReport | null;
  dbListPayload: PostgresDatabasesPayload | null;
} | null = null;

/** Settings → Migration & Database: PostgreSQL connection, database dropdown, existence check, create, switch & delete. */
export function SettingMigration({ onCorpusChanged, onNotify }: SettingMigrationProps) {
  const [pgHost, setPgHost] = useState(() => cachedMigrationState?.pgHost ?? '127.0.0.1');
  const [pgPort, setPgPort] = useState(() => cachedMigrationState?.pgPort ?? '5432');
  const [pgUser, setPgUser] = useState(() => cachedMigrationState?.pgUser ?? 'postgres');
  const [pgPassword, setPgPassword] = useState('');
  const [dbNameInput, setDbNameInput] = useState(() => cachedMigrationState?.dbNameInput ?? 'lumina_research');

  const [migrating, setMigrating] = useState(false);
  const [creatingDb, setCreatingDb] = useState(false);
  const [deletingDb, setDeletingDb] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [reindexing, setReindexing] = useState(false);
  const [checkingDbs, setCheckingDbs] = useState(false);

  const [dbReport, setDbReport] = useState<DatabaseMigrationReport | null>(
    () => cachedMigrationState?.dbReport ?? null
  );
  const [dbListPayload, setDbListPayload] = useState<PostgresDatabasesPayload | null>(
    () => cachedMigrationState?.dbListPayload ?? null
  );

  const skipDebounceRef = useRef(true);

  useEffect(() => {
    cachedMigrationState = {
      pgHost,
      pgPort,
      pgUser,
      dbNameInput,
      dbReport,
      dbListPayload,
    };
  }, [pgHost, pgPort, pgUser, dbNameInput, dbReport, dbListPayload]);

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
        return res;
      } catch {
        setDbListPayload(null);
        return null;
      } finally {
        setCheckingDbs(false);
      }
    },
    [pgHost, pgPort, pgUser, pgPassword, dbNameInput]
  );

  useEffect(() => {
    if (cachedMigrationState?.dbReport && cachedMigrationState?.dbListPayload) {
      return;
    }
    void (async () => {
      let initialDb = dbNameInput || 'lumina_research';
      try {
        const res = await apiJson<{ report: DatabaseMigrationReport }>('/api/db/status');
        setDbReport(res.report);
        if (res.report.databaseName) {
          initialDb = res.report.databaseName;
          setDbNameInput(res.report.databaseName);
        }
      } catch {
        // Triggered on Connect
      }
      const listRes = await fetchDatabases({ databaseName: initialDb });
      if (listRes?.activeHost && !listRes.activeHost.startsWith('/')) {
        setPgHost(listRes.activeHost);
      }
      if (listRes?.activePort) setPgPort(String(listRes.activePort));
      if (listRes?.activeUser) setPgUser(listRes.activeUser);
      if (listRes?.activeDatabase && initialDb === 'lumina_research') {
        setDbNameInput(listRes.activeDatabase);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-check database existence only when the user edits connection/database fields
  useEffect(() => {
    if (skipDebounceRef.current) {
      skipDebounceRef.current = false;
      return;
    }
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

  const handleConfirmDeleteDatabase = async () => {
    const targetDb = dbNameInput.trim().toLowerCase();
    if (!targetDb) return;
    setDeletingDb(true);
    try {
      const res = await apiJson<{
        deleted: boolean;
        databaseName: string;
        databasesPayload: PostgresDatabasesPayload;
      }>('/api/db/delete', {
        method: 'POST',
        body: JSON.stringify({
          host: pgHost.trim() || '127.0.0.1',
          port: Number(pgPort) || 5432,
          user: pgUser.trim() || 'postgres',
          password: pgPassword || undefined,
          databaseName: targetDb,
        }),
      });

      setShowDeleteConfirm(false);
      setDbListPayload(res.databasesPayload);

      // Update active report & selected input to remaining/active database
      const fallbackDb =
        res.databasesPayload.activeDatabase ||
        res.databasesPayload.databases.find((d) => d.name !== res.databaseName)?.name ||
        'postgres';
      if (dbReport?.databaseName.toLowerCase() === res.databaseName.toLowerCase()) {
        setDbReport(null);
      }
      setDbNameInput(fallbackDb);
      onCorpusChanged();
      onNotify(
        'Database Deleted',
        `Permanently dropped PostgreSQL database "${res.databaseName}".`,
        'success'
      );
    } catch (err) {
      onNotify(
        'Delete database failed',
        err instanceof Error ? err.message : 'Unable to delete PostgreSQL database.',
        'error'
      );
    } finally {
      setDeletingDb(false);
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
  const activeDbName = dbListPayload?.activeDatabase || dbReport?.databaseName || null;
  const isProtectedDb = PROTECTED_SYSTEM_DBS.has(normalizedTyped);
  const canDeleteSelectedDb = serverReachable && dbExists && Boolean(normalizedTyped) && !isProtectedDb;

  const databaseDropdownOptions: LuminaSelectOption<string>[] = useMemo(() => {
    const list = dbListPayload?.databases ?? [];
    return list.map((dbItem) => ({
      value: dbItem.name,
      label: dbItem.name,
      meta: dbItem.name === activeDbName ? `Active · ${dbItem.sizeLabel}` : dbItem.sizeLabel,
    }));
  }, [dbListPayload?.databases, activeDbName]);

  const dropdownValue = matchingDb ? matchingDb.name : activeDbName && dbListPayload?.databases.some((d) => d.name === activeDbName) ? activeDbName : '';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h2 className="font-display font-semibold text-[14px] text-[#111318] dark:text-[#F1F3F8]">
            PostgreSQL Connection &amp; Database Manager
          </h2>
          <p className="text-[12px] text-[#6B7280] dark:text-[#8E95A5] leading-relaxed">
            Connect to PostgreSQL, pick an existing database from the dropdown or enter a new database name to create, switch, migrate, or delete it.
          </p>
        </div>

        <div className="inline-flex items-center gap-2 px-3 h-[32px] rounded-[9px] border border-black/[0.07] dark:border-white/[0.08] bg-[#F7F8FB] dark:bg-[#11131A] text-[11.5px]">
          <span
            className={`w-2 h-2 rounded-full ${
              activeDbName ? 'bg-emerald-500' : 'bg-amber-500'
            }`}
          />
          <span className="text-[#6B7280] dark:text-[#8E95A5]">Current DB:</span>
          <span className="font-mono font-semibold text-[#111318] dark:text-[#F1F3F8]">
            {activeDbName || 'Not connected'}
          </span>
        </div>
      </div>

      <form
        onSubmit={handleSubmitConnect}
        className="p-4.5 rounded-[12px] border border-black/[0.07] dark:border-white/[0.08] bg-[#F7F8FB] dark:bg-[#11131A] space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[12.5px] font-semibold text-[#111318] dark:text-[#F1F3F8]">
              Local PostgreSQL
            </p>
            <p className="text-[11px] font-mono text-[#6B7280] dark:text-[#8E95A5] truncate mt-0.5">
              {pgUser || 'postgres'}@{pgHost || '127.0.0.1'}:{pgPort || '5432'}/{dbNameInput || 'lumina_research'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              disabled={migrating || creatingDb || deletingDb || (serverReachable && !dbExists)}
              data-lumina-tooltip={
                serverReachable && !dbExists
                  ? 'Database does not exist yet — click Create & Connect'
                  : 'Connect and verify migrations'
              }
              className="h-[34px] px-4 rounded-[9px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[12px] font-medium disabled:opacity-40 inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer shadow-[0_1px_2px_rgba(37,99,235,0.22)] transition-colors"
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
              className="h-[34px] px-3.5 rounded-[9px] border border-black/[0.09] dark:border-white/[0.1] bg-white dark:bg-[#181C26] text-[12px] font-medium text-[#181B20] dark:text-[#ECEFF4] hover:border-[#2563EB] inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
            >
              {reindexing && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
              <span>Re-Embed</span>
            </button>

            <button
              type="button"
              disabled={!canDeleteSelectedDb || deletingDb || migrating}
              onClick={() => setShowDeleteConfirm(true)}
              data-lumina-tooltip={
                isProtectedDb
                  ? 'System PostgreSQL databases cannot be deleted'
                  : !serverReachable
                    ? 'Connect to PostgreSQL first to delete a database'
                    : !dbExists
                      ? 'Selected database does not exist on server'
                      : `Delete database "${normalizedTyped}"`
              }
              className="h-[34px] px-3 rounded-[9px] border border-rose-500/25 bg-rose-500/[0.07] hover:bg-rose-500/[0.14] text-rose-700 dark:text-rose-300 text-[12px] font-medium disabled:opacity-35 disabled:cursor-not-allowed inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete Database</span>
            </button>
          </div>
        </div>

        {/* Direct Connection Fields (always visible, no collapse dropdown) */}
        <div className="pt-3.5 border-t border-black/[0.06] dark:border-white/[0.07] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <label className="space-y-1">
            <span className="block text-[11px] font-medium text-[#6B7280] dark:text-[#8E95A5]">
              Host
            </span>
            <input
              type="text"
              value={pgHost}
              onChange={(e) => setPgHost(e.target.value)}
              placeholder="127.0.0.1"
              className="w-full h-[34px] px-3 text-[12px] font-mono rounded-[9px] bg-white dark:bg-[#181C26] border border-black/[0.09] dark:border-white/[0.1] text-[#111318] dark:text-[#F1F3F8] focus:outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20 transition-colors"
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
              className="w-full h-[34px] px-3 text-[12px] font-mono rounded-[9px] bg-white dark:bg-[#181C26] border border-black/[0.09] dark:border-white/[0.1] text-[#111318] dark:text-[#F1F3F8] focus:outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20 transition-colors"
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
              className="w-full h-[34px] px-3 text-[12px] font-mono rounded-[9px] bg-white dark:bg-[#181C26] border border-black/[0.09] dark:border-white/[0.1] text-[#111318] dark:text-[#F1F3F8] focus:outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20 transition-colors"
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
              className="w-full h-[34px] px-3 text-[12px] font-mono rounded-[9px] bg-white dark:bg-[#181C26] border border-black/[0.09] dark:border-white/[0.1] text-[#111318] dark:text-[#F1F3F8] focus:outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20 transition-colors"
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
              className="w-full h-[34px] px-3 text-[12px] font-mono rounded-[9px] bg-white dark:bg-[#181C26] border border-black/[0.09] dark:border-white/[0.1] text-[#111318] dark:text-[#F1F3F8] focus:outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20 transition-colors"
            />
          </label>
        </div>

        {/* Database Dropdown Selector + Live Existence Status */}
        <div className="pt-3.5 border-t border-black/[0.06] dark:border-white/[0.07] grid grid-cols-1 md:grid-cols-2 gap-3 items-end">
          <div className="space-y-1">
            <span className="block text-[11px] font-medium text-[#6B7280] dark:text-[#8E95A5]">
              Databases on PostgreSQL server ({databaseDropdownOptions.length})
            </span>
            <LuminaSelect
              ariaLabel="Select PostgreSQL database"
              value={dropdownValue}
              options={databaseDropdownOptions}
              searchable={databaseDropdownOptions.length > 6}
              placeholder={
                checkingDbs
                  ? 'Loading databases…'
                  : serverReachable
                    ? 'Select a database to switch & migrate'
                    : 'PostgreSQL unreachable'
              }
              onChange={(nextDb) => {
                setDbNameInput(nextDb);
                void connectAndMigrateDatabase(nextDb, false);
              }}
              className="w-full"
              menuClassName="w-80"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 min-h-[34px]">
            <div className="flex items-center gap-2 text-[11.5px]">
              {checkingDbs ? (
                <span className="inline-flex items-center gap-1.5 text-[#6B7280] dark:text-[#8E95A5]">
                  <RefreshCw className="w-3 h-3 animate-spin" />
                  Checking databases…
                </span>
              ) : serverReachable ? (
                dbExists ? (
                  <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      <code className="font-mono font-semibold">{normalizedTyped}</code> exists on server
                      {matchingDb?.sizeLabel ? ` (${matchingDb.sizeLabel})` : ''}
                    </span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-amber-700 dark:text-amber-300">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      <code className="font-mono font-semibold">{normalizedTyped || '(empty)'}</code> does not exist yet
                    </span>
                  </span>
                )
              ) : (
                <span className="text-[#6B7280] dark:text-[#8E95A5]">
                  {dbListPayload?.error || 'PostgreSQL server not reachable — check host/port/user.'}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              {serverReachable && !dbExists && normalizedTyped && (
                <button
                  type="button"
                  disabled={creatingDb || migrating}
                  onClick={() => void handleCreateDatabase()}
                  className="h-[32px] px-3 rounded-[8px] bg-emerald-600 hover:bg-emerald-700 text-white text-[11.5px] font-medium disabled:opacity-40 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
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
                className="h-[32px] px-2.5 rounded-[8px] border border-black/[0.09] dark:border-white/[0.1] bg-white dark:bg-[#181C26] text-[11.5px] font-medium text-[#525A69] dark:text-[#9CA3B4] hover:text-[#111318] dark:hover:text-[#F1F3F8] hover:border-black/[0.16] dark:hover:border-white/[0.18] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <RefreshCw className={`w-3 h-3 ${checkingDbs ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            </div>
          </div>
        </div>
      </form>

      {dbReport && (
        <div className="space-y-4">
          {dbReport.notice && (
            <div className="p-3.5 rounded-[12px] border border-black/[0.07] dark:border-white/[0.08] bg-[#F7F8FB] dark:bg-[#11131A] text-[12px] text-[#525A69] dark:text-[#9CA3B4] leading-relaxed">
              {dbReport.notice}
            </div>
          )}

          <div className="rounded-[12px] border border-black/[0.07] dark:border-white/[0.08] bg-white dark:bg-[#151820] overflow-hidden divide-y divide-black/[0.05] dark:divide-white/[0.06]">
            <div className="px-4 py-2.5 bg-[#F7F8FB] dark:bg-[#11131A] flex flex-wrap items-center justify-between gap-2 text-[12px]">
              <span className="font-semibold text-[#111318] dark:text-[#F1F3F8]">
                {dbReport.hostLabel} · db: <code className="font-mono">{dbReport.databaseName}</code>
              </span>
              <span className="font-mono tabular-nums text-[#6B7280] dark:text-[#8E95A5]">
                {dbReport.tablesVerified.length} tables · {dbReport.paperCount} papers · {dbReport.embeddingCount} vectors
              </span>
            </div>

            {dbReport.extensions.map((ext) => (
              <div key={ext.name} className="px-4 py-3 space-y-1">
                <div className="flex items-center gap-2 text-[12px]">
                  {ext.installed ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                  )}
                  <span className="font-mono font-semibold text-[#111318] dark:text-[#F1F3F8]">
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
                  <p className="text-[12px] text-[#6B7280] dark:text-[#8E95A5] pl-6">
                    {ext.installHint}
                  </p>
                )}
              </div>
            ))}
          </div>

          <div className="rounded-[12px] border border-black/[0.07] dark:border-white/[0.08] bg-white dark:bg-[#151820] overflow-hidden divide-y divide-black/[0.05] dark:divide-white/[0.06] font-mono text-[12px]">
            {dbReport.migrationsApplied.map((file) => (
              <div
                key={file}
                className="px-4 py-2.5 flex items-center justify-between text-[#111318] dark:text-[#F1F3F8]"
              >
                <span>migration/{file}</span>
                <span className="text-emerald-600 dark:text-emerald-400 font-sans font-medium">
                  Verified
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      <ConfirmModal
        open={showDeleteConfirm}
        title={`Delete database "${normalizedTyped}"?`}
        description={
          <>
            This permanently executes <code className="font-mono">DROP DATABASE</code> on{' '}
            <code className="font-mono font-semibold">{pgHost}:{pgPort}</code> and erases every table, paper, embedding, and chat thread inside{' '}
            <strong className="text-[#181B20] dark:text-[#ECEFF4]">{normalizedTyped}</strong>. This action cannot be undone.
          </>
        }
        confirmLabel="Delete Whole Database"
        cancelLabel="Cancel"
        variant="danger"
        requireMatchText={normalizedTyped}
        busy={deletingDb}
        onConfirm={handleConfirmDeleteDatabase}
        onCancel={() => setShowDeleteConfirm(false)}
      />
    </div>
  );
}
