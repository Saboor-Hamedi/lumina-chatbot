import { memo, useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Check, Database, Edit3, Pin, Plus, Search, Trash2, X } from 'lucide-react';
import { useShortcuts } from '../../contexts/ShortcutsContext';
import type { WorkspaceTab } from '../activitybar/Activitybar';
import type { ChatSessionRecord } from '../../types/lumina';

interface SidebarProps {
  activeTab: WorkspaceTab;
  sessions: ChatSessionRecord[];
  activeSessionId: number | null;
  activeDatabaseName?: string | null;
  developMode?: boolean;
  width?: number;
  isDragging?: boolean;
  onSelectTab: (tab: WorkspaceTab) => void;
  onSelectSession: (session: ChatSessionRecord) => void;
  onCreateSession: () => void;
  onRenameSession: (sessionId: number, newTitle: string) => void;
  onTogglePinSession: (session: ChatSessionRecord) => void;
  onDeleteSession: (sessionId: number) => void;
}

const MIN_INNER_WIDTH = 244;

function formatRelativeTime(iso: string): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d`;
  try {
    return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  } catch {
    return '';
  }
}

/**
 * Left history island — identical floating surface to the Chat and
 * Right Analytics islands. Inner content stays at a stable minimum
 * width so narrowing smoothly covers/clips instead of squishing text.
 */
export const Sidebar = memo(function Sidebar({
  activeTab,
  sessions,
  activeSessionId,
  activeDatabaseName = null,
  developMode = false,
  width = 248,
  isDragging = false,
  onSelectTab,
  onSelectSession,
  onCreateSession,
  onRenameSession,
  onTogglePinSession,
  onDeleteSession,
}: SidebarProps) {
  const { getShortcutLabel } = useShortcuts();
  const [filterText, setFilterText] = useState('');
  const [editingId, setEditingId] = useState<number | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const listParentRef = useRef<HTMLDivElement>(null);

  const filteredSessions = useMemo(() => {
    const needle = filterText.trim().toLowerCase();
    if (!needle) return sessions;
    return sessions.filter(
      (s) =>
        s.title.toLowerCase().includes(needle) ||
        s.searchAlgorithm.toLowerCase().includes(needle) ||
        s.model.toLowerCase().includes(needle)
    );
  }, [sessions, filterText]);

  const rowVirtualizer = useVirtualizer({
    count: filteredSessions.length,
    getScrollElement: () => listParentRef.current,
    estimateSize: () => 52,
    overscan: 12,
  });

  const innerWidth = Math.max(width, MIN_INNER_WIDTH);

  const beginRename = (session: ChatSessionRecord) => {
    setEditingId(session.id);
    setDraftTitle(session.title);
  };

  const commitRename = (session: ChatSessionRecord) => {
    const trimmed = draftTitle.trim();
    setEditingId(null);
    if (trimmed && trimmed !== session.title) {
      onRenameSession(session.id, trimmed);
    }
  };

  return (
    <aside
      style={{ width: `${width}px` }}
      className={`lumina-island shrink-0 h-full overflow-hidden select-none ${
        isDragging ? '' : 'transition-[width] duration-150 ease-out'
      }`}
      aria-label="Sidebar"
    >
      <div style={{ width: `${innerWidth}px` }} className="h-full flex flex-col">
        <div className="px-3 pt-3 pb-2 space-y-2">
          <button
            type="button"
            onClick={() => {
              onSelectTab('chat');
              onCreateSession();
            }}
            data-lumina-tooltip="New chat thread"
            data-tooltip-shortcut={getShortcutLabel('newThread')}
            data-tooltip-side="bottom"
            className="w-full py-2 px-3 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer shadow-xs"
          >
            <Plus className="w-3.5 h-3.5 shrink-0" strokeWidth={2.2} />
            <span>New thread</span>
          </button>

          <div
            className="px-2 py-1 rounded-md bg-black/[0.03] dark:bg-white/[0.04] flex items-center justify-between gap-2 text-[10.5px]"
            title={activeDatabaseName ? `Active database: ${activeDatabaseName}` : 'No database connected (temporary chat mode)'}
          >
            <span className="inline-flex items-center gap-1.5 min-w-0 text-[#525A69] dark:text-[#9CA3B4]">
              <Database className="w-3 h-3 shrink-0 text-[#2563EB] dark:text-[#60A5FA]" />
              <span className="font-mono truncate">
                {activeDatabaseName ?? 'Local temporary chat'}
              </span>
            </span>
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                activeDatabaseName ? 'bg-emerald-500' : 'bg-amber-500/80'
              }`}
            />
          </div>
        </div>

        <div className="flex-1 min-h-0 flex flex-col px-3 pt-0.5 pb-2">
          <div className="px-1 mb-1.5 flex items-center justify-between text-[11px] text-[#64748B] dark:text-[#8E95A5]">
            <span className="font-medium">Threads</span>
            <span className="font-mono tabular-nums">{filteredSessions.length}</span>
          </div>

          <div className="relative mb-2">
            <Search className="w-3.5 h-3.5 text-[#8E95A5] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="Filter threads…"
              aria-label="Filter threads"
              className="w-full pl-8 pr-7 py-1.5 text-xs rounded-lg bg-[#F4F6FA] dark:bg-[#101218] text-[#181B20] dark:text-[#ECEFF4] placeholder:text-[#8E95A5] focus:outline-none focus:ring-1 focus:ring-[#2563EB]/40"
            />
            {filterText && (
              <button
                type="button"
                onClick={() => setFilterText('')}
                aria-label="Clear filter"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4] cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          <div ref={listParentRef} className="flex-1 overflow-y-auto island-scroll">
            {filteredSessions.length === 0 ? (
              <div className="px-2 py-8 text-center text-[11px] text-[#6B7280] dark:text-[#8E95A5]">
                {sessions.length === 0 ? 'No threads in this workspace yet.' : 'No matching threads.'}
              </div>
            ) : (
              <div
                style={{
                  height: `${rowVirtualizer.getTotalSize()}px`,
                  width: '100%',
                  position: 'relative',
                }}
              >
                {rowVirtualizer.getVirtualItems().map((virtualRow) => {
                  const session = filteredSessions[virtualRow.index];
                  const isSelected = activeTab === 'chat' && activeSessionId === session.id;
                  const isEditing = editingId === session.id;
                  const relTime = formatRelativeTime(session.updatedAt);

                  return (
                    <div
                      key={session.id}
                      style={{
                        position: 'absolute',
                        top: 0,
                        left: 0,
                        width: '100%',
                        height: `${virtualRow.size}px`,
                        transform: `translateY(${virtualRow.start}px)`,
                      }}
                      className="py-0.5"
                    >
                      <div
                        onClick={() => {
                          if (isEditing) return;
                          onSelectTab('chat');
                          onSelectSession(session);
                        }}
                        onDoubleClick={() => beginRename(session)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (isEditing) return;
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onSelectTab('chat');
                            onSelectSession(session);
                          }
                        }}
                        className={`group relative h-full px-2.5 rounded-lg flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-[#2563EB]/[0.1] dark:bg-[#3B82F6]/[0.18] text-[#181B20] dark:text-[#ECEFF4]'
                            : 'hover:bg-black/[0.035] dark:hover:bg-white/[0.045] text-[#374151] dark:text-[#C5CBD8]'
                        }`}
                      >
                        {isSelected && (
                          <span
                            aria-hidden="true"
                            className="absolute left-0 top-2 bottom-2 w-[2.5px] rounded-full bg-[#2563EB] dark:bg-[#60A5FA]"
                          />
                        )}

                        {isEditing ? (
                          <div
                            className="flex-1 min-w-0 flex items-center gap-1"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <input
                              type="text"
                              autoFocus
                              value={draftTitle}
                              onChange={(e) => setDraftTitle(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  commitRename(session);
                                } else if (e.key === 'Escape') {
                                  e.preventDefault();
                                  setEditingId(null);
                                }
                              }}
                              onBlur={() => commitRename(session)}
                              className="flex-1 min-w-0 px-1.5 py-0.5 text-xs rounded bg-white dark:bg-[#101218] border border-[#2563EB]/60 text-[#181B20] dark:text-[#ECEFF4] focus:outline-none"
                            />
                            <button
                              type="button"
                              onMouseDown={(e) => {
                                e.preventDefault();
                                commitRename(session);
                              }}
                              title="Save title"
                              className="p-1 rounded text-emerald-600 dark:text-emerald-400 hover:bg-black/[0.05] dark:hover:bg-white/[0.07]"
                            >
                              <Check className="w-3 h-3" />
                            </button>
                          </div>
                        ) : (
                          <>
                            <div className="min-w-0 flex-1 pl-0.5">
                              <div className="flex items-center gap-1.5">
                                {session.pinned && (
                                  <Pin className="w-2.5 h-2.5 text-[#2563EB] dark:text-[#60A5FA] shrink-0" />
                                )}
                                <p className="text-[12px] font-medium truncate leading-snug">
                                  {session.title}
                                </p>
                              </div>
                              <p className="text-[10px] text-[#6B7280] dark:text-[#8E95A5] truncate tabular-nums mt-0.5">
                                {developMode ? (
                                  <span className="font-mono">
                                    {session.searchAlgorithm} · {session.messageCount}
                                    {relTime ? ` · ${relTime}` : ''}
                                  </span>
                                ) : (
                                  <span>
                                    {session.messageCount}{' '}
                                    {session.messageCount === 1 ? 'msg' : 'msgs'}
                                    {relTime ? ` · ${relTime}` : ''}
                                  </span>
                                )}
                              </p>
                            </div>

                            <div className="hidden group-hover:flex items-center gap-0.5 shrink-0">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  beginRename(session);
                                }}
                                title="Rename thread"
                                className="p-1 rounded-md text-[#8E95A5] hover:text-[#181B20] dark:hover:text-[#ECEFF4] cursor-pointer"
                              >
                                <Edit3 className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onTogglePinSession(session);
                                }}
                                title={session.pinned ? 'Unpin' : 'Pin'}
                                className="p-1 rounded-md text-[#8E95A5] hover:text-[#2563EB] dark:hover:text-[#60A5FA] cursor-pointer"
                              >
                                <Pin className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onDeleteSession(session.id);
                                }}
                                title="Delete"
                                className="p-1 rounded-md text-[#8E95A5] hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </aside>
  );
});
