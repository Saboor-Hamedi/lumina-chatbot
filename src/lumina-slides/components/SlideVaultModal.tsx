import { useCallback, useEffect, useState } from 'react';
import { Clock, FolderOpen, History, Loader2, Plus, RotateCcw, Search, Trash2, X } from 'lucide-react';
import { apiJson } from '../../lib/apiClient';
import type { SlideDeckDocument, SlideDeckSnapshot, SlideVaultSummary } from '../slideTypes';
import { SlideCanvas } from './SlideCanvas';

interface SlideVaultModalProps {
  currentDeck: SlideDeckDocument;
  onSelectDeck: (deck: SlideDeckDocument) => void;
  onCreateBlankDeck: () => void;
  onSaveSnapshot: (label: string) => Promise<void>;
  onClose: () => void;
}

export function SlideVaultModal({
  currentDeck,
  onSelectDeck,
  onCreateBlankDeck,
  onSaveSnapshot,
  onClose,
}: SlideVaultModalProps) {
  const [tab, setTab] = useState<'decks' | 'history'>('decks');
  const [decks, setDecks] = useState<SlideVaultSummary[]>([]);
  const [snapshots, setSnapshots] = useState<SlideDeckSnapshot[]>([]);
  const [search, setSearch] = useState('');
  const [snapshotLabel, setSnapshotLabel] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isSavingSnap, setIsSavingSnap] = useState(false);

  const loadVault = useCallback(async () => {
    setIsLoading(true);
    try {
      const [listResp, curResp] = await Promise.all([
        apiJson<{ decks: SlideVaultSummary[] }>('/api/slides/vault'),
        apiJson<{ deck: SlideDeckDocument; snapshots: SlideDeckSnapshot[] }>(
          `/api/slides/vault/${encodeURIComponent(currentDeck.id)}`
        ).catch(() => null),
      ]);
      setDecks(listResp?.decks ?? []);
      setSnapshots(curResp?.snapshots ?? []);
    } catch {
      setDecks([]);
    } finally {
      setIsLoading(false);
    }
  }, [currentDeck.id]);

  useEffect(() => {
    void loadVault();
  }, [loadVault]);

  const handleOpenDeck = async (id: string) => {
    try {
      const resp = await apiJson<{ deck: SlideDeckDocument }>(
        `/api/slides/vault/${encodeURIComponent(id)}`
      );
      if (resp?.deck) {
        onSelectDeck(resp.deck);
        onClose();
      }
    } catch {
      // ignore
    }
  };

  const handleDeleteDeck = async (id: string) => {
    try {
      await apiJson(`/api/slides/vault/${encodeURIComponent(id)}`, { method: 'DELETE' });
      setDecks((prev) => prev.filter((d) => d.id !== id));
    } catch {
      // ignore
    }
  };

  const handleCreateSnapshot = async () => {
    if (isSavingSnap) return;
    setIsSavingSnap(true);
    try {
      const label = snapshotLabel.trim() || `Version ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
      await onSaveSnapshot(label);
      setSnapshotLabel('');
      await loadVault();
    } finally {
      setIsSavingSnap(false);
    }
  };

  const filteredDecks = decks.filter((d) =>
    !search.trim() || d.title.toLowerCase().includes(search.trim().toLowerCase())
  );

  return (
    <div
      className="fixed inset-0 z-[130] bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Presentations Vault"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[740px] max-h-[82vh] flex flex-col rounded-[14px] bg-white dark:bg-[#171B26] border border-black/[0.09] dark:border-white/[0.1] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 flex items-center justify-between border-b border-black/[0.06] dark:border-white/[0.08]">
          <div className="flex items-center gap-3">
            <h2 className="text-[15px] font-semibold text-[#181B20] dark:text-[#F8FAFC]">
              Presentations Vault
            </h2>
            <div className="inline-flex items-center p-0.5 rounded-[8px] bg-black/[0.045] dark:bg-white/[0.06]">
              <button
                type="button"
                onClick={() => setTab('decks')}
                className={`h-7 px-2.5 rounded-[6px] text-[11.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                  tab === 'decks'
                    ? 'bg-white dark:bg-[#242B3D] text-[#181B20] dark:text-white shadow-xs'
                    : 'text-[#64748B] dark:text-[#94A3B8]'
                }`}
              >
                <FolderOpen className="w-3.5 h-3.5" />
                <span>Saved Decks ({decks.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setTab('history')}
                className={`h-7 px-2.5 rounded-[6px] text-[11.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                  tab === 'history'
                    ? 'bg-white dark:bg-[#242B3D] text-[#181B20] dark:text-white shadow-xs'
                    : 'text-[#64748B] dark:text-[#94A3B8]'
                }`}
              >
                <History className="w-3.5 h-3.5" />
                <span>Snapshots ({snapshots.length})</span>
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-[8px] flex items-center justify-center text-[#64748B] hover:text-[#181B20] dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.07] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {tab === 'decks' ? (
          <div className="flex-1 min-h-0 flex flex-col p-5 gap-4 overflow-hidden">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#64748B]" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search saved local decks…"
                  className="w-full h-9 pl-8 pr-3 rounded-[9px] text-[12.5px] bg-[#F8FAFC] dark:bg-[#11151E] border border-black/[0.09] dark:border-white/[0.1] focus:outline-none focus:border-[#2563EB]"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  onCreateBlankDeck();
                  onClose();
                }}
                className="h-9 px-3.5 rounded-[9px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New Deck</span>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto pr-1">
              {isLoading ? (
                <div className="h-44 flex items-center justify-center text-[12.5px] text-[#64748B] gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Loading local vault…</span>
                </div>
              ) : filteredDecks.length === 0 ? (
                <div className="h-44 flex flex-col items-center justify-center text-center text-[#64748B] dark:text-[#94A3B8]">
                  <p className="text-[13px] font-medium">No saved presentations match yet.</p>
                  <p className="text-[12px] mt-1 opacity-80">
                    Your active deck auto-saves locally to desktop app storage.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
                  {filteredDecks.map((item) => {
                    const isCurrent = item.id === currentDeck.id;
                    return (
                      <div
                        key={item.id}
                        onClick={() => void handleOpenDeck(item.id)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void handleOpenDeck(item.id);
                        }}
                        className={`group rounded-[10px] p-2 border transition-all cursor-pointer ${
                          isCurrent
                            ? 'border-[#2563EB] bg-[#2563EB]/[0.05] dark:bg-[#3B82F6]/[0.12]'
                            : 'border-black/[0.08] dark:border-white/[0.09] hover:border-black/[0.18] dark:hover:border-white/[0.2]'
                        }`}
                      >
                        <div className="rounded-[6px] overflow-hidden border border-black/[0.06] dark:border-white/[0.08] pointer-events-none">
                          {item.coverSlide ? (
                            <SlideCanvas
                              slide={item.coverSlide}
                              deckTitle={item.title}
                              templateId={item.templateId}
                              slideIndex={0}
                              totalSlides={item.slideCount}
                            />
                          ) : (
                            <div className="aspect-video bg-[#141821]" />
                          )}
                        </div>
                        <div className="mt-2 flex items-start justify-between gap-1">
                          <div className="min-w-0">
                            <div className="text-[12px] font-semibold truncate text-[#181B20] dark:text-[#F8FAFC]">
                              {item.title}
                            </div>
                            <div className="text-[10.5px] text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                              {item.slideCount} slides · {new Date(item.updatedAt).toLocaleDateString()}
                            </div>
                          </div>
                          {!isCurrent && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleDeleteDeck(item.id);
                              }}
                              title="Delete deck from local vault"
                              className="opacity-0 group-hover:opacity-100 p-1 rounded text-[#64748B] hover:text-rose-500 transition-opacity cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="flex-1 min-h-0 flex flex-col p-5 gap-4 overflow-hidden">
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={snapshotLabel}
                onChange={(e) => setSnapshotLabel(e.target.value)}
                placeholder="Snapshot label (e.g., Before investor edits)…"
                className="flex-1 h-9 px-3 rounded-[9px] text-[12.5px] bg-[#F8FAFC] dark:bg-[#11151E] border border-black/[0.09] dark:border-white/[0.1] focus:outline-none focus:border-[#2563EB]"
              />
              <button
                type="button"
                disabled={isSavingSnap}
                onClick={() => void handleCreateSnapshot()}
                className="h-9 px-3.5 rounded-[9px] bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 text-white text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                {isSavingSnap ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Clock className="w-3.5 h-3.5" />}
                <span>Save Snapshot</span>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2 pr-1">
              {snapshots.length === 0 ? (
                <div className="h-44 flex flex-col items-center justify-center text-center text-[#64748B] dark:text-[#94A3B8]">
                  <p className="text-[13px] font-medium">No version snapshots saved yet.</p>
                  <p className="text-[12px] mt-1 opacity-80">
                    Save checkpoints before major AI rewrites so you can restore in one click.
                  </p>
                </div>
              ) : (
                snapshots.map((snap) => (
                  <div
                    key={snap.id}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-[10px] border border-black/[0.07] dark:border-white/[0.08] bg-[#F8FAFC] dark:bg-[#12161F]"
                  >
                    <div className="min-w-0">
                      <div className="text-[12.5px] font-semibold truncate text-[#181B20] dark:text-[#F8FAFC]">
                        {snap.label}
                      </div>
                      <div className="text-[11px] text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                        {snap.slideCount} slides · {new Date(snap.createdAt).toLocaleString()}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectDeck(snap.deck);
                        onClose();
                      }}
                      className="h-7 px-2.5 rounded-[7px] border border-black/[0.1] dark:border-white/[0.12] hover:bg-black/[0.04] dark:hover:bg-white/[0.07] text-[11.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Restore</span>
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
