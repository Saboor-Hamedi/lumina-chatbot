import React, { useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  BookOpen,
  FlaskConical,
  LogIn,
  LogOut,
  MessageSquare,
  Monitor,
  Moon,
  Pin,
  Plus,
  Search,
  Settings,
  Sun,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import type { ChatSessionRecord } from '../types/lumina';

export type WorkspaceTab = 'chat' | 'search' | 'library' | 'settings';

interface SidebarIslandProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  sessions: ChatSessionRecord[];
  activeSessionId: number | null;
  onSelectSession: (session: ChatSessionRecord) => void;
  onCreateSession: () => void;
  onTogglePinSession: (session: ChatSessionRecord) => void;
  onDeleteSession: (sessionId: number) => void;
  corpusPapersCount: number;
  corpusChunksCount: number;
}

export function SidebarIsland({
  activeTab,
  onSelectTab,
  sessions,
  activeSessionId,
  onSelectSession,
  onCreateSession,
  onTogglePinSession,
  onDeleteSession,
  corpusPapersCount,
  corpusChunksCount,
}: SidebarIslandProps) {
  const { user, signInWithGoogle, signOutUser } = useAuth();
  const { theme, setTheme } = useTheme();
  const [filterText, setFilterText] = useState('');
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
    estimateSize: () => 46,
    overscan: 12,
  });

  const navItems: { id: WorkspaceTab; label: string; icon: React.ReactNode }[] = [
    { id: 'chat', label: 'Chat', icon: <MessageSquare className="w-3.5 h-3.5" /> },
    { id: 'search', label: 'Search Lab', icon: <FlaskConical className="w-3.5 h-3.5" /> },
    { id: 'library', label: 'arXiv & PDFs', icon: <BookOpen className="w-3.5 h-3.5" /> },
    { id: 'settings', label: 'Settings', icon: <Settings className="w-3.5 h-3.5" /> },
  ];

  const cycleTheme = () => {
    if (theme === 'system') setTheme('light');
    else if (theme === 'light') setTheme('dark');
    else setTheme('system');
  };

  return (
    <aside className="w-[248px] shrink-0 h-full flex flex-col island-panel overflow-hidden select-none">
      {/* Quiet Brand Header: lumina-chatbot */}
      <div className="px-3.5 pt-3.5 pb-2.5 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => onSelectTab('chat')}
          className="flex items-center gap-2 text-left rounded-[5px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/30 cursor-pointer"
        >
          <span className="w-5 h-5 rounded-[5px] bg-[#2563EB]/10 dark:bg-[#3B82F6]/20 text-[#2563EB] dark:text-[#60A5FA] font-mono font-semibold text-[11px] flex items-center justify-center shrink-0">
            λ
          </span>
          <span className="font-mono font-semibold text-[13px] tracking-tight text-[#181B20] dark:text-[#ECEFF4] whitespace-nowrap">
            lumina-chatbot
          </span>
        </button>

        <button
          type="button"
          onClick={cycleTheme}
          title={`Theme: ${theme}`}
          className="p-1.5 rounded-[5px] text-[#6B7280] hover:text-[#181B20] dark:text-[#8E95A5] dark:hover:text-[#ECEFF4] hover:bg-black/[0.04] dark:hover:bg-white/[0.05] transition-colors cursor-pointer"
          aria-label={`Switch theme (current: ${theme})`}
        >
          {theme === 'dark' ? (
            <Moon className="w-3.5 h-3.5" />
          ) : theme === 'light' ? (
            <Sun className="w-3.5 h-3.5" />
          ) : (
            <Monitor className="w-3.5 h-3.5" />
          )}
        </button>
      </div>

      {/* Calm New Thread Action */}
      <div className="px-2.5 pb-2">
        <button
          type="button"
          onClick={() => {
            onSelectTab('chat');
            onCreateSession();
          }}
          className="w-full py-1.5 px-2.5 rounded-[5px] bg-[#F4F5F8] dark:bg-[#23262E] hover:bg-[#EAECEF] dark:hover:bg-[#2A2E38] text-[#181B20] dark:text-[#ECEFF4] text-xs font-medium transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA] shrink-0" />
          <span>New thread</span>
        </button>
      </div>

      {/* Quiet Primary Navigation */}
      <nav className="px-2.5 pb-2.5 space-y-0.5">
        {navItems.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-[5px] text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                isActive
                  ? 'bg-[#2563EB]/[0.09] dark:bg-[#3B82F6]/[0.16] text-[#1D4ED8] dark:text-[#93C5FD]'
                  : 'text-[#525A69] dark:text-[#9CA3B4] hover:bg-black/[0.035] dark:hover:bg-white/[0.04] hover:text-[#181B20] dark:hover:text-[#ECEFF4]'
              }`}
            >
              <span className="shrink-0 opacity-85">{item.icon}</span>
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="mx-3 border-t border-black/[0.05] dark:border-white/[0.06]" />

      {/* Virtualized Thread History */}
      <div className="flex-1 min-h-0 flex flex-col px-2.5 pt-2.5">
        <div className="px-1.5 mb-2 flex items-center justify-between text-[11px] text-[#6B7280] dark:text-[#8E95A5]">
          <span className="font-medium">History</span>
          <span className="font-mono tabular-nums">{filteredSessions.length}</span>
        </div>

        <div className="relative mb-2">
          <Search className="w-3 h-3 text-[#8E95A5] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="Filter threads…"
            className="w-full pl-7 pr-2.5 py-1.5 text-xs rounded-[5px] bg-[#F5F6F9] dark:bg-[#15171C] text-[#181B20] dark:text-[#ECEFF4] placeholder:text-[#8E95A5] focus:outline-none focus:ring-1 focus:ring-[#2563EB]/35"
          />
        </div>

        <div ref={listParentRef} className="flex-1 overflow-y-auto island-scroll">
          {filteredSessions.length === 0 ? (
            <div className="px-2 py-8 text-center text-[11px] text-[#6B7280] dark:text-[#8E95A5]">
              {sessions.length === 0 ? 'No threads yet.' : 'No matching threads.'}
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
                        onSelectTab('chat');
                        onSelectSession(session);
                      }}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onSelectTab('chat');
                          onSelectSession(session);
                        }
                      }}
                      className={`group h-full px-2.5 rounded-[5px] flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-[#2563EB]/[0.08] dark:bg-[#3B82F6]/[0.15] text-[#181B20] dark:text-[#ECEFF4]'
                          : 'hover:bg-black/[0.035] dark:hover:bg-white/[0.04] text-[#374151] dark:text-[#C5CBD8]'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          {session.pinned && (
                            <Pin className="w-2.5 h-2.5 text-[#2563EB] dark:text-[#60A5FA] shrink-0" />
                          )}
                          <p className="text-xs truncate">{session.title}</p>
                        </div>
                        <p className="text-[10px] text-[#6B7280] dark:text-[#8E95A5] truncate font-mono tabular-nums">
                          {session.searchAlgorithm} · {session.messageCount}
                        </p>
                      </div>

                      <div className="hidden group-hover:flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onTogglePinSession(session);
                          }}
                          title={session.pinned ? 'Unpin' : 'Pin'}
                          className="p-1 rounded-[5px] text-[#8E95A5] hover:text-[#2563EB] dark:hover:text-[#60A5FA]"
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
                          className="p-1 rounded-[5px] text-[#8E95A5] hover:text-rose-600 dark:hover:text-rose-400"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Minimal Corpus & Optional Account Footer */}
      <div className="px-3 py-2.5 border-t border-black/[0.05] dark:border-white/[0.06] space-y-2">
        <div className="flex items-center justify-between px-1 text-[11px] text-[#6B7280] dark:text-[#8E95A5] font-mono tabular-nums">
          <span>{corpusPapersCount} papers</span>
          <span>{corpusChunksCount} vectors</span>
        </div>

        {user ? (
          <div className="flex items-center justify-between gap-2 px-1.5 py-1 rounded-[5px]">
            <p className="text-xs text-[#374151] dark:text-[#C5CBD8] truncate">
              {user.displayName || user.email}
            </p>
            <button
              type="button"
              onClick={() => void signOutUser()}
              title="Sign out"
              className="p-1 rounded-[5px] text-[#6B7280] hover:text-[#181B20] dark:hover:text-white cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => void signInWithGoogle()}
            className="w-full py-1.5 px-2 rounded-[5px] text-[11px] font-medium text-[#525A69] dark:text-[#9CA3B4] hover:text-[#181B20] dark:hover:text-[#ECEFF4] hover:bg-black/[0.035] dark:hover:bg-white/[0.04] transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <LogIn className="w-3 h-3" />
            <span>Sign in (optional)</span>
          </button>
        )}
      </div>
    </aside>
  );
}
